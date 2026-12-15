// Pure game state, in screen-height units. No DOM, no camera.
import { CFG } from './config.js';
import { stepBird, fallBird } from './physics.js';
import { hitsPipe } from './collision.js';
import { PipeGenerator, stageFor } from './pipe-generator.js';

export class Game {
  constructor({ mode = 'classic', repMs = 3500, width = 0.56, random } = {}) {
    this.mode = mode;
    this.width = width;
    this.gen = new PipeGenerator(repMs, random);
    this.bird = { y: CFG.bird.topY, vy: 0, tilt: 0, time: 0 };
    this.pipes = [];
    this.score = 0;
    this.over = false;
    this.reason = '';
    this.untilNext = 0.2;
    this.grace = 0;
    this.scroll = 0;
  }

  get birdX() { return Math.min(this.width * CFG.bird.x, 0.45); }
  get stage() { return stageFor(this.score); }

  end(reason) { if (!this.over) { this.over = true; this.reason = reason; this.bird.vy = 0; } }

  step(dt, targetY) {
    const events = [];
    if (this.over) { fallBird(this.bird, dt); return events; }
    this.bird.time += dt;
    this.grace = Math.max(0, this.grace - dt);
    // Softer follow right after a resume so the bird never jumps.
    stepBird(this.bird, targetY, dt, this.grace > 0 ? 18 : 320);
    this.bird.tilt = Math.max(-0.5, Math.min(0.9, this.bird.vy * 1.1));
    if (this.mode === 'practice') { this.scroll += 0.08 * dt; return events; }

    const speed = this.stage.speed;
    this.scroll += speed * dt;
    this.untilNext -= speed * dt;
    if (this.untilNext <= 0) {
      this.pipes.push(this.gen.next(this.score, this.width + CFG.pipeWidth));
      this.untilNext = this.gen.spacing(this.score);
    }
    for (const p of this.pipes) {
      p.x -= speed * dt;
      if (!p.passed && p.x + CFG.pipeWidth / 2 < this.birdX - CFG.bird.radius) { // tail clear too
        p.passed = true;
        this.score++;
        events.push({ type: 'score', score: this.score });
      }
      if (this.grace === 0 && hitsPipe(this.birdX, this.bird.y, p)) {
        this.end('You hit a pipe');
        events.push({ type: 'hit' });
        break;
      }
    }
    this.pipes = this.pipes.filter((p) => p.x > -CFG.pipeWidth);
    return events;
  }
}
