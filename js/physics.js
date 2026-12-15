// Critically damped follow toward the head target: same speed up and down.
import { clamp, CFG } from './config.js';

export function stepBird(bird, targetY, dt, stiffness = 320) {
  const k = stiffness;
  const c = 2 * Math.sqrt(k);
  bird.vy += (k * (targetY - bird.y) - c * bird.vy) * dt;
  bird.y += bird.vy * dt;
  const min = CFG.bird.radius, max = CFG.floorY - CFG.bird.radius;
  if (bird.y < min || bird.y > max) { bird.y = clamp(bird.y, min, max); bird.vy = 0; }
}

export function fallBird(bird, dt) {
  bird.vy += 2.2 * dt;
  bird.y = Math.min(CFG.floorY - CFG.bird.radius, bird.y + bird.vy * dt);
}
