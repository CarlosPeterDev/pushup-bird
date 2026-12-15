// One Euro filter: smooth when still, responsive when moving.
export class OneEuro {
  constructor(minCutoff = 1.4, beta = 4) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.reset();
  }
  reset() { this.x = null; this.dx = 0; this.t = null; }
  filter(value, t) {
    if (this.x === null) { this.x = value; this.t = t; return value; }
    const dt = Math.max((t - this.t) / 1000, 1 / 120);
    this.t = t;
    const a = (cut) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
    this.dx += a(1) * ((value - this.x) / dt - this.dx);
    this.x += a(this.minCutoff + this.beta * Math.abs(this.dx)) * (value - this.x);
    return this.x;
  }
}
