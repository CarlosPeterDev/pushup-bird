// Learns the player's own comfortable range: hold the top, lower, push back up.
import { median, std } from './config.js';

export class Calibrator {
  constructor() { this.reset(); }

  reset() {
    this.stage = 'position'; // position -> top -> lower -> done
    this.samples = [];
    this.top = null;
    this.low = null;
    this.lowSince = null;
    this.startedDown = null;
    this.result = null;
    this.badSince = null;
    this.message = 'Show your head, shoulders and hands to the camera';
  }

  update(f, t) {
    if (this.stage === 'done') return this.result;
    if (!f.ok) {
      // A few dropped frames are normal; only a real gap restarts calibration.
      this.badSince ??= t;
      if (t - this.badSince > 700) {
        this.reset();
        this.badSince = t;
        this.message = guidance(f);
      }
      return null;
    }
    this.badSince = null;
    const hint = guidance(f);
    if (this.stage === 'position' || this.stage === 'top') {
      if (hint) { this.samples = []; this.stage = 'position'; this.message = hint; return null; }
      this.stage = 'top';
      if (f.elbow < 135) {
        this.samples = [];
        this.message = 'Start at the top with your arms extended';
        return null;
      }
      this.message = 'Hold the top position still…';
      this.samples.push({ t, ...f });
      this.samples = this.samples.filter((s) => t - s.t <= 1600);
      const span = t - this.samples[0].t;
      if (span >= 1300 && std(this.samples.map((s) => s.noseY)) < 0.025) {
        const m = (k) => median(this.samples.map((s) => s[k]));
        this.top = { noseY: m('noseY'), ext: m('ext'), elbow: m('elbow'), sw: m('sw'), shoulderY: m('shoulderY'), neck: m('neck') };
        this.top.wristY = [0, 1].map((side) => median(this.samples.filter((s) => s.hands[side]).map((s) => s.hands[side].y)));
        const knees = this.samples.filter((s) => s.knees.length);
        this.top.knee = knees.length > this.samples.length * 0.7
          ? {
              aboveFloor: median(knees.map((s) => Math.min(...s.knees.map((k) => k.aboveFloor)))),
              belowHip: median(knees.map((s) => Math.max(...s.knees.map((k) => k.belowHip)))),
              bodyAngle: median(knees.map((s) => Math.min(...s.knees.map((k) => k.bodyAngle)))),
            }
          : null;
        this.stage = 'lower';
        this.message = 'Now lower only as far as is comfortable, then push up';
      }
      return null;
    }

    // stage === 'lower'
    const drop = this.top.ext - f.ext;
    const bend = this.top.elbow - f.elbow;
    const headDrop = f.noseY - this.top.noseY;
    if (drop > 0.2 && bend > 30 && headDrop > 0.03) {
      this.startedDown ??= t;
      if (!this.low || f.ext < this.low.ext) this.low = { noseY: f.noseY, ext: f.ext, elbow: f.elbow, neck: f.neck };
      this.message = 'Good — push back up when ready';
    } else if (this.low && drop < (this.top.ext - this.low.ext) * 0.25 && bend < (this.top.elbow - this.low.elbow) * 0.35) {
      this.stage = 'done';
      const repMs = Math.min(8000, Math.max(1500, t - this.startedDown + 500));
      this.result = { top: this.top, low: this.low, repMs };
      this.message = 'Calibrated!';
      return this.result;
    }
    return null;
  }
}

export function guidance(f) {
  if (!f.ok) {
    return {
      nobody: 'No one detected — get in front of the camera',
      'upper-body': 'Show your head and both shoulders',
      'too-far': 'Move closer to the camera',
      arms: 'Your hands are out of the picture — move back or bring them closer',
    }[f.reason] || 'Adjust your position';
  }
  if (f.hands.some((h) => !h)) return 'Both hands must be in the picture — move back or bring them closer';
  if (f.sw > 0.5) return 'Move a little farther from the camera';
  if (f.sw < 0.1) return 'Move closer to the camera';
  if (f.centerX < 0.25 || f.centerX > 0.75) return 'Move to the middle of the picture';
  if (f.torsoDrop !== null && f.torsoDrop > 1.2) return 'Get down into push-up position';
  return '';
}
