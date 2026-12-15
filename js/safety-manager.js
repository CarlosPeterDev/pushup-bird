// Camera-only rule checks sharing one three-warning counter: knees on the
// floor, a hand off the floor, moving only the head, and dipping with straight
// arms. Every check must hold for a while, and one continuous event counts once.
import { CFG, clamp } from './config.js';

export const WARNINGS = {
  knee: { title: 'possible knee contact', advice: 'Lift your knees off the floor.' },
  hand: { title: 'hand off the floor', advice: 'Keep both hands on the floor, below your body.' },
  head: { title: 'only your head moved', advice: 'Move your whole body by bending your elbows.' },
  arms: { title: 'elbows not bending', advice: 'Bend your elbows as you go down.' },
};
const HOLD_MS = { knee: 900, hand: 700, head: 1000, arms: 1300 };

export class SafetyManager {
  constructor(cal, { knees = true, cheats = true } = {}) {
    this.cal = cal;
    this.base = cal.top.knee; // knee measurements from the calibrated top position
    this.checkKnees = knees;
    this.checkCheats = cheats;
    this.warnings = 0;
    this.kinds = [];
    this.since = {};
    this.clearSince = null;
    this.latched = false;
    this.status = knees ? 'unverified' : 'off'; // knee check state, for the HUD
  }

  kneeSignals(k) {
    const b = this.base;
    return [
      k.aboveFloor < b.aboveFloor - 0.35, // knee moved down toward the hands
      k.belowHip > b.belowHip + 0.3, // knee dropped relative to the hip
      k.bodyAngle < b.bodyAngle - 28, // shoulder-hip-knee line broke
    ].filter(Boolean).length;
  }

  // Which rules does this single frame break?
  inspect(f) {
    const found = [];
    const { top, low } = this.cal;

    if (!this.checkKnees) this.status = 'off';
    else if (!this.base || !f.knees.length) this.status = 'unverified';
    else if (f.knees.some((k) => this.kneeSignals(k) >= 2)) { this.status = 'suspect'; found.push('knee'); }
    else this.status = 'clear';

    if (!this.checkCheats) return found;

    // A planted hand stays well below the shoulders and near where it started.
    const lifted = f.hands.some((h, side) => {
      if (!h) return false; // out of the picture: a hint, never a warning
      const rose = top.wristY[side] !== null ? (top.wristY[side] - h.y) / f.sw : 0;
      return h.below < Math.max(0.15, low.ext * 0.45) || (rose > 0.55 && h.below < top.ext - 0.4);
    });
    if (lifted) { found.push('hand'); return found; }

    const depth = (top.ext - f.ext) / Math.max(0.15, top.ext - low.ext);
    const bend = (top.elbow - f.elbow) / Math.max(25, top.elbow - low.elbow);
    // Head height measured from the shoulders, so shifting on the mat is fine.
    const expected = top.neck + (low.neck - top.neck) * clamp(depth, 0, 1);
    if (Math.abs(f.neck - expected) > 0.35) found.push('head');
    else if (depth > 0.6 && bend < 0.15) found.push('arms');
    return found;
  }

  interrupt() { this.since = {}; this.clearSince = null; }

  update(f, t) {
    if (!f.ok) { this.interrupt(); return null; }
    const found = this.inspect(f);
    for (const kind of Object.keys(HOLD_MS)) {
      if (found.includes(kind)) this.since[kind] ??= t;
      else delete this.since[kind];
    }
    if (this.latched) {
      // A clear recovery period is required before anything counts again.
      if (found.length) this.clearSince = null;
      else {
        this.clearSince ??= t;
        if (t - this.clearSince >= 2000) this.latched = false;
      }
      return null;
    }
    const kind = found.find((k) => t - this.since[k] >= HOLD_MS[k]);
    if (!kind) return null;
    this.latched = true;
    this.clearSince = null;
    this.warnings++;
    this.kinds.push(kind);
    return { type: 'warning', kind, count: this.warnings, end: this.warnings >= CFG.maxWarnings };
  }
}
