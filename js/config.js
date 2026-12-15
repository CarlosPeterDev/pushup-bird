export const LM = {
  NOSE: 0, L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14,
  L_WRIST: 15, R_WRIST: 16, L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26,
};

export const CFG = {
  minVisibility: 0.5,
  kneeVisibility: 0.7,
  bird: { x: 0.3, radius: 0.028, topY: 0.22, range: 0.56 },
  pipeWidth: 0.11,
  floorY: 0.97,
  maxWarnings: 3,
  inferenceFps: 24,
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
export const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const std = (a) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((v) => (v - m) ** 2)));
};
