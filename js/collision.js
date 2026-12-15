import { clamp, CFG } from './config.js';

// Circle against the two rectangles of a pipe pair. Units: screen heights.
export function hitsPipe(bx, by, pipe, r = CFG.bird.radius * 0.85) {
  const half = CFG.pipeWidth / 2;
  const nx = clamp(bx, pipe.x - half, pipe.x + half);
  const hit = (top, bottom) => (bx - nx) ** 2 + (by - clamp(by, top, bottom)) ** 2 < r * r;
  return hit(-1, pipe.gapY - pipe.gap / 2) || hit(pipe.gapY + pipe.gap / 2, 2);
}
