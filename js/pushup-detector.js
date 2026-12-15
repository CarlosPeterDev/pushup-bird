// Finite-state machine with hysteresis. A repetition needs elbows, shoulders
// AND head to move down and come back; head movement alone never counts.
import { mean, std, clamp } from './config.js';

export class PushupDetector {
  constructor(cal) {
    this.cal = cal;
    this.reps = [];
    this.incomplete = 0;
    this.phase = 'ready'; // ready(top) -> down -> bottom -> up
    this.rep = null;
    this.needTop = false;
    this.bottomFrames = 0;
  }

  depth(f) {
    const { top, low } = this.cal;
    return (top.ext - f.ext) / Math.max(0.15, top.ext - low.ext);
  }

  // Tracking was interrupted: drop the current repetition, never count it.
  interrupt() {
    this.rep = null;
    this.phase = 'ready';
    this.needTop = true;
    this.bottomFrames = 0;
  }

  update(f, t) {
    if (!f.ok) {
      // Skip a flicker; a real gap drops the repetition. Never count blind.
      this.badSince ??= t;
      if (t - this.badSince > 400) this.interrupt();
      return null;
    }
    this.badSince = null;
    const { top, low } = this.cal;
    const d = this.depth(f);
    const bend = (top.elbow - f.elbow) / Math.max(25, top.elbow - low.elbow);
    const head = (f.noseY - top.noseY) / Math.max(0.03, low.noseY - top.noseY);
    const upright = f.torsoDrop !== null && f.torsoDrop > 1.2;
    const atTop = d <= 0.25 && bend <= 0.4;

    if (upright) { this.interrupt(); return null; }
    if (this.needTop) {
      if (atTop) this.needTop = false;
      return null;
    }

    if (!this.rep) {
      if (d > 0.3 && bend > 0.3) {
        this.rep = { start: t, maxDepth: 0, minElbow: 180, maxElbow: f.elbow, diffs: [], xs: [], tilts: [], hips: [], reached: false };
        this.phase = 'down';
      } else return null;
    }

    const r = this.rep;
    r.maxDepth = Math.max(r.maxDepth, d);
    r.minElbow = Math.min(r.minElbow, f.elbow);
    r.maxElbow = Math.max(r.maxElbow, f.elbow);
    r.xs.push(f.noseX / f.sw);
    r.tilts.push(f.tilt);
    if (f.torsoDrop !== null) r.hips.push(f.torsoDrop);
    if (f.leftElbow !== null && f.rightElbow !== null) r.diffs.push(Math.abs(f.leftElbow - f.rightElbow));

    if (!r.reached) {
      this.bottomFrames = d >= 0.7 && bend >= 0.6 && head >= 0.4 ? this.bottomFrames + 1 : 0;
      if (this.bottomFrames >= 2) { r.reached = true; this.phase = 'bottom'; }
    } else if (d < 0.6) this.phase = 'up';

    if (atTop) {
      const duration = t - r.start;
      this.rep = null;
      this.phase = 'ready';
      this.bottomFrames = 0;
      if (r.reached && duration >= 700 && duration <= 20000) {
        const rep = {
          duration,
          depth: clamp(r.maxDepth, 0, 2),
          minElbow: r.minElbow,
          elbowRange: r.maxElbow - r.minElbow,
          symmetry: r.diffs.length >= 3 && r.diffs.length >= r.xs.length * 0.7 ? mean(r.diffs) : null,
          sway: std(r.xs),
          tilt: mean(r.tilts),
          hipVariation: r.hips.length >= r.xs.length * 0.7 && r.hips.length >= 3 ? std(r.hips) : null,
        };
        this.reps.push(rep);
        return { type: 'rep', rep };
      }
      if (r.maxDepth >= 0.4) { this.incomplete++; return { type: 'incomplete' }; }
    }
    return null;
  }
}
