// Difficulty changes gap size and scroll speed. The TIME between obstacles is
// set by the player's own repetition pace, so progress never demands speed.
import { clamp, CFG } from './config.js';

export const STAGES = [
  { name: 'Easy', from: 0, gap: 0.36, speed: 0.16 },
  { name: 'Normal', from: 8, gap: 0.33, speed: 0.175 },
  { name: 'Hard', from: 18, gap: 0.3, speed: 0.19 },
  { name: 'Expert', from: 32, gap: 0.275, speed: 0.205 },
  { name: 'Endless Challenge', from: 50, gap: 0.26, speed: 0.215 },
];

export const stageFor = (score) => [...STAGES].reverse().find((s) => score >= s.from);

export function intervalFor(repMs) {
  return clamp((repMs / 1000) * 1.0, 3.6, 7);
}

export class PipeGenerator {
  constructor(repMs, random = Math.random) {
    this.interval = intervalFor(repMs);
    this.random = random;
    this.count = 0;
  }
  next(score, x) {
    const stage = stageFor(score);
    this.count++;
    const rest = this.count % 7 === 0;
    const high = rest || this.count % 2 === 1;
    const depth = high ? this.random() * 0.15 : 0.6 + this.random() * 0.2;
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
    return stageFor(score).speed * this.interval * (nextIsRest ? 1.6 : 1);
  }
}
