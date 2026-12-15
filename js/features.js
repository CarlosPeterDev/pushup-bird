// Turns raw MediaPipe landmarks into the few measurements the game needs.
// Image coordinates are converted so x and y share one unit (video height).
import { LM, CFG, mean, clamp } from './config.js';

const vis = (p) => (p ? p.visibility ?? 0 : 0);
const seen = (p, min = CFG.minVisibility) =>
  vis(p) >= min && p.x > -0.02 && p.x < 1.02 && p.y > -0.02 && p.y < 1.02;

export function angle3(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)];
  const v = [c.x - b.x, c.y - b.y, (c.z || 0) - (b.z || 0)];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const n = Math.hypot(...u) * Math.hypot(...v);
  if (!n) return 180;
  return (Math.acos(clamp(dot / n, -1, 1)) * 180) / Math.PI;
}

export function extractFeatures(pose, aspect = 0.75) {
  if (!pose || !pose.landmarks || pose.landmarks.length < 27) return { ok: false, reason: 'nobody' };
  const L = pose.landmarks;
  const W = pose.world && pose.world.length >= 27 ? pose.world : L;
  const px = (i) => ({ x: L[i].x * aspect, y: L[i].y });
  const nose = L[LM.NOSE];
  if (!seen(nose) || !seen(L[LM.L_SHOULDER]) || !seen(L[LM.R_SHOULDER])) {
    return { ok: false, reason: 'upper-body' };
  }
  const ls = px(LM.L_SHOULDER), rs = px(LM.R_SHOULDER);
  const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (sw < 0.06) return { ok: false, reason: 'too-far' };
  const shoulderY = (ls.y + rs.y) / 2;

  const arm = (s, e, w) => {
    if (!seen(L[s]) || !seen(L[e]) || !seen(L[w])) return null;
    return { angle: angle3(W[s], W[e], W[w]), ext: (L[w].y - shoulderY) / sw };
  };
  const left = arm(LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST);
  const right = arm(LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST);
  const arms = [left, right].filter(Boolean);
  if (!arms.length) return { ok: false, reason: 'arms' };

  const hipsSeen = seen(L[LM.L_HIP]) && seen(L[LM.R_HIP]);
  const hipY = hipsSeen ? (L[LM.L_HIP].y + L[LM.R_HIP].y) / 2 : null;
  const torsoDrop = hipsSeen ? (hipY - shoulderY) / sw : null;

  // [left, right] wrists; null when that hand is not in the picture.
  const hands = [LM.L_WRIST, LM.R_WRIST].map((i) => (seen(L[i]) ? { y: L[i].y, below: (L[i].y - shoulderY) / sw } : null));

  const knees = [];
  for (const [k, h, s] of [[LM.L_KNEE, LM.L_HIP, LM.L_SHOULDER], [LM.R_KNEE, LM.R_HIP, LM.R_SHOULDER]]) {
    if (seen(L[k], CFG.kneeVisibility) && seen(L[h], CFG.minVisibility) && (left || right)) {
      const wristY = mean([LM.L_WRIST, LM.R_WRIST].filter((i) => seen(L[i])).map((i) => L[i].y));
      knees.push({
        aboveFloor: (wristY - L[k].y) / sw, // wrists rest on the floor
        belowHip: (L[k].y - L[h].y) / sw,
        bodyAngle: angle3(W[s], W[h], W[k]),
      });
    }
  }

  return {
    ok: true,
    noseX: nose.x * aspect,
    noseY: nose.y,
    centerX: (ls.x + rs.x) / 2 / aspect, // 0..1 across the video
    shoulderY,
    neck: (shoulderY - nose.y) / sw, // head height above the shoulders
    hands,
    sw,
    elbow: mean(arms.map((a) => a.angle)),
    ext: mean(arms.map((a) => a.ext)),
    leftElbow: left ? left.angle : null,
    rightElbow: right ? right.angle : null,
    tilt: (Math.atan2(Math.abs(ls.y - rs.y), Math.abs(ls.x - rs.x)) * 180) / Math.PI,
    torsoDrop,
    knees,
  };
}
