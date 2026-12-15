// Difficulty changes gap size and scroll speed. The TIME between obstacles is
// set by the player's own repetition pace, so progress never demands speed.
import { clamp, CFG } from './config.js';

export const STAGES = [
  { name: 'Easy', from: 0, gap: 0.28, speed: 0.25 },
  { name: 'Normal', from: 8, gap: 0.26, speed: 0.27 },
  { name: 'Hard', from: 18, gap: 0.24, speed: 0.29 },
  { name: 'Expert', from: 32, gap: 0.225, speed: 0.31 },
  { name: 'Endless Challenge', from: 50, gap: 0.21, speed: 0.33 },
];

export const MAX_DEPTH = 0.85; // deepest gap, as a fraction of the calibrated range
const MIN_CHANGE = 0.22; // neighbouring pipes always differ visibly in height

export const stageFor = (score) => [...STAGES].reverse().find((s) => score >= s.from);

export function intervalFor(repMs) {
  return clamp((repMs / 1000) * 0.7, 2.2, 4.5);
}

export class PipeGenerator {
  constructor(repMs, random = Math.random) {
    this.interval = intervalFor(repMs);
    // How far the player can comfortably travel between two pipes, at their pace.
    this.maxChange = clamp((this.interval / (repMs / 2000)) * 0.7, 0.35, MAX_DEPTH);
    this.random = random;
    this.count = 0;
    this.depth = 0;
  }
  next(score, x) {
    const stage = stageFor(score);
    this.count++;
    const rest = this.count % 7 === 0;
    const lo = Math.max(0, this.depth - this.maxChange);
    const hi = Math.min(MAX_DEPTH, this.depth + this.maxChange);
    // Pick a random height in reach, skipping those too close to the last one.
    const below = Math.max(0, this.depth - MIN_CHANGE - lo);
    const above = Math.max(0, hi - this.depth - MIN_CHANGE);
    const r = this.random() * (below + above);
    let depth = r < below ? lo + r : this.depth + MIN_CHANGE + (r - below);
    if (this.count === 1 || rest) depth = Math.max(lo, 0.05); // start and rest up high
    this.depth = depth;
    return {
      x,
      gap: stage.gap,
      gapY: CFG.bird.topY + 0.02 + depth * CFG.bird.range,
      rest,
      passed: false,
    };
  }
  // Distance to the following pipe. Longer before and after a rest pipe.
  spacing(score) {
    const nextIsRest = (this.count + 1) % 7 === 0;
    return stageFor(score).speed * this.interval * (nextIsRest ? 1.5 : 1);
  }
}
