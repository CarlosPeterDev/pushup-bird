// Canvas 2D overlay. The camera <video> stays visible underneath.
import { CFG, LM } from './config.js';

// Original pixel bird. . clear  k outline  y body  o beak  w white  r cheek
const BIRD = [
  '......kkkkkk....',
  '....kkyyyykwwk..',
  '...kyyyyykwwwwk.',
  '..kyyyyyykwwkwk.',
  '.kkkkyyyykwwkwk.',
  'kwwwwkyyyykwwwk.',
  'kwwwwwkyyyyykkkk',
  'kwwwwkyyyykooook',
  '.kkkkyyyyyykkkkk',
  '..kyyyyrryykoook',
  '...kkyyyyyyykkk.',
  '.....kkkkkkk....',
];
const COLORS = { k: '#21160f', y: '#ffd23f', o: '#ff7a2f', w: '#ffffff', r: '#ff8f8f' };

export function drawBird(g, x, y, size, tilt = 0, flap = 0) {
  const s = size / 12;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  for (let r = 0; r < BIRD.length; r++) {
    for (let c = 0; c < BIRD[r].length; c++) {
      const ch = BIRD[r][c];
      if (ch === '.') continue;
      // wing columns bob up and down
      const bob = c < 6 && r >= 4 && r <= 8 ? flap * s : 0;
      g.fillStyle = COLORS[ch];
      g.fillRect(Math.floor((c - 8) * s), Math.floor((r - 6) * s + bob), Math.ceil(s), Math.ceil(s));
    }
  }
  g.restore();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.g.imageSmoothingEnabled = false;
  }

  get aspect() { return this.w / this.h; }
  clear() { this.g.clearRect(0, 0, this.w, this.h); }

  pipe(p) {
    const { g, h } = this;
    const w = CFG.pipeWidth * h, x = p.x * h - w / 2, lip = 0.035 * h;
    const gapTop = (p.gapY - p.gap / 2) * h, gapBottom = (p.gapY + p.gap / 2) * h;
    const block = (bx, by, bw, bh) => {
      g.fillStyle = '#16350f'; g.fillRect(bx, by, bw, bh);
      g.fillStyle = '#5fbf2f'; g.fillRect(bx + 3, by + 3, bw - 6, bh - 6);
      g.fillStyle = '#a5e65a'; g.fillRect(bx + bw * 0.14, by + 3, bw * 0.16, bh - 6);
      g.fillStyle = '#3d8a22'; g.fillRect(bx + bw * 0.7, by + 3, bw * 0.2, bh - 6);
    };
    block(x, -10, w, gapTop + 10 - lip);
    block(x - 6, gapTop - lip, w + 12, lip);
    block(x - 6, gapBottom, w + 12, lip);
    block(x, gapBottom + lip, w, h - gapBottom - lip);
  }

  ground(scroll) {
    const { g, w, h } = this;
    const y = CFG.floorY * h, tile = 24;
    g.fillStyle = '#21160f'; g.fillRect(0, y, w, 3);
    g.fillStyle = '#d9b35c'; g.fillRect(0, y + 3, w, h - y - 3);
    g.fillStyle = '#7fcf3f';
    for (let x = -((scroll * h) % tile); x < w; x += tile) g.fillRect(x, y + 3, tile / 2, 7);
  }

  game(game) {
    for (const p of game.pipes) this.pipe(p);
    if (game.mode === 'classic') this.ground(game.scroll);
    const { h } = this;
    const flap = Math.round(Math.sin(game.bird.time * (game.bird.vy < 0 ? 22 : 11)));
    drawBird(this.g, game.birdX * h, game.bird.y * h, CFG.bird.radius * 2.3 * h, game.bird.tilt, flap);
  }

  // Draws the tracked landmarks, matching the mirrored, object-fit: cover video.
  skeleton(landmarks, video) {
    if (!landmarks || !video.videoWidth) return;
    const { g, w, h } = this;
    const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
    const vw = video.videoWidth * scale, vh = video.videoHeight * scale;
    const pt = (i) => ({
      x: w - ((w - vw) / 2 + landmarks[i].x * vw),
      y: (h - vh) / 2 + landmarks[i].y * vh,
      v: landmarks[i].visibility ?? 0,
    });
    const bones = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26]];
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(120,255,220,.8)';
    for (const [a, b] of bones) {
      const p = pt(a), q = pt(b);
      if (p.v < 0.5 || q.v < 0.5) continue;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
    }
    g.fillStyle = '#fff';
    for (const i of Object.values(LM)) {
      const p = pt(i);
      if (p.v >= 0.5) g.fillRect(p.x - 4, p.y - 4, 8, 8);
    }
  }
}
