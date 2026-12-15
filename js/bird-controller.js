// Head position is the continuous vertical target (0 = top of the player's
// range, 1 = their comfortable bottom).
import { clamp, CFG } from './config.js';
import { OneEuro } from './filters.js';

export class BirdController {
  constructor(cal, sensitivity = 1) {
    this.top = cal.top.noseY;
    this.span = Math.max(0.03, cal.low.noseY - cal.top.noseY);
    this.sensitivity = sensitivity;
    this.filter = new OneEuro(3, 10); // light smoothing: quick to react
    this.value = 0;
  }
  reset() { this.filter.reset(); }
  // `atTop` lets the baseline follow slow drift (player shifting on the mat).
  update(f, t, atTop = false) {
    if (!f.ok) return this.value;
    const y = this.filter.filter(f.noseY, t);
    let v = ((y - this.top) / this.span) * this.sensitivity;
    if (atTop && Math.abs(v) < 0.25) this.top += (y - this.top) * 0.01;
    this.value = clamp(v, -0.2, 1.2);
    return this.value;
  }
  targetY() { return CFG.bird.topY + this.value * CFG.bird.range; }
}
