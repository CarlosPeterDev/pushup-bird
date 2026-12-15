// Decides when the game freezes and when it may safely continue by itself.
import { std } from './config.js';

export class TrackingMonitor {
  constructor(cal) {
    this.cal = cal;
    this.state = 'ok'; // ok | lost | verifying | countdown
    this.lostAt = null;
    this.since = null;
    this.recent = [];
    this.interruptions = 0;
    this.reason = '';
    this.counted = false;
  }

  suitable(f) {
    if (!f.ok) return f.reason;
    const scale = f.sw / this.cal.top.sw;
    if (scale < 0.65) return 'too-far';
    if (scale > 1.5) return 'too-close';
    if (f.torsoDrop !== null && f.torsoDrop > 1.2) return 'not-in-position';
    if (f.centerX < 0.15 || f.centerX > 0.85) return 'off-center';
    return '';
  }

  force(reason, t) {
    if (this.state === 'ok') { this.lostAt = t; this.counted = false; }
    this.state = 'lost';
    this.reason = reason;
    this.recent = [];
  }

  // Returns the state after this frame. Gameplay only advances in 'ok'.
  update(f, t) {
    const problem = this.suitable(f);
    if (problem) {
      this.force(problem, t);
    } else if (this.state === 'lost') {
      this.state = 'verifying';
      this.since = t;
      this.recent = [];
    }
    if (this.state !== 'ok' && !this.counted && t - this.lostAt > 400) {
      this.counted = true;
      this.interruptions++;
    }
    if (this.state === 'verifying' || this.state === 'countdown') {
      this.recent.push({ t, y: f.noseY });
      this.recent = this.recent.filter((s) => t - s.t <= 700);
      // A flicker of a few frames resumes at once; longer gaps are verified.
      if (!this.counted && t - this.lostAt < 400) {
        if (this.recent.length >= 3) this.state = 'ok';
      } else if (this.state === 'verifying') {
        const still = std(this.recent.map((s) => s.y)) < 0.035;
        if (!still) this.since = t;
        if (t - this.since >= 1000) { this.state = 'countdown'; this.since = t; }
      } else if (t - this.since >= 2000) {
        this.state = 'ok';
        this.resumed = true;
      }
    }
    return this.state;
  }

  countdown(t) {
    return this.state === 'countdown' ? Math.max(1, Math.ceil((2000 - (t - this.since)) / 667)) : 0;
  }
}
