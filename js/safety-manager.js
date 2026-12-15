// Possible knee-contact warnings. Heuristic and camera-only: it needs two
// independent signals, held over time, with the knees clearly visible.
import { CFG } from './config.js';

export class SafetyManager {
  constructor(baseline, enabled = true) {
    this.base = baseline; // knee measurements from the calibrated top position
    this.enabled = enabled;
    this.warnings = 0;
    this.since = null;
    this.clearSince = null;
    this.latched = false;
    this.status = 'unverified';
  }

  signals(k) {
    const b = this.base;
    return [
      k.aboveFloor < b.aboveFloor - 0.35, // knee moved down toward the hands
      k.belowHip > b.belowHip + 0.3, // knee dropped relative to the hip
      k.bodyAngle < b.bodyAngle - 28, // shoulder-hip-knee line broke
    ].filter(Boolean).length;
  }

  interrupt() { this.since = null; this.clearSince = null; }

  update(f, t) {
    if (!this.enabled) { this.status = 'off'; return null; }
    if (!this.base || !f.ok || !f.knees.length) {
      this.status = 'unverified';
      this.interrupt();
      return null;
    }
    const contact = f.knees.some((k) => this.signals(k) >= 2);
    if (contact) {
      this.clearSince = null;
      this.since ??= t;
      this.status = 'suspect';
      if (!this.latched && t - this.since >= 900) {
        this.latched = true;
        this.warnings++;
        return { type: 'warning', count: this.warnings, end: this.warnings >= CFG.maxWarnings };
      }
    } else {
      this.since = null;
      this.status = 'clear';
      if (this.latched) {
        this.clearSince ??= t;
        if (t - this.clearSince >= 2000) this.latched = false;
      }
    }
    return null;
  }
}
