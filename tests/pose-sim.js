// SIMULATED poses for automated tests only. Never loaded by the game itself.
export function simPose({ p = 0, headOnly = 0, visible = true, knees = 'up', hipsVisible = true, armsVisible = true, dx = 0, handUp = false, handOut = false, straightArms = false } = {}) {
  if (!visible) return { landmarks: null, world: null };
  const L = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
  const set = (i, x, y, visibility = 0.99, z = 0) => { L[i] = { x: x + dx, y, z, visibility }; };
  const sy = 0.45 + 0.18 * p; // shoulders drop as the elbows bend
  set(0, 0.5, sy - 0.1 + headOnly);
  set(11, 0.62, sy);
  set(12, 0.38, sy);
  const armV = armsVisible ? 0.99 : 0.1;
  // hands stay planted; elbows travel outwards
  set(13, 0.65 + 0.1 * p, (sy + 0.8) / 2, armV);
  set(14, 0.35 - 0.1 * p, (sy + 0.8) / 2, armV);
  set(15, 0.65, handUp ? sy - 0.03 : 0.8, armV);
  set(16, 0.35, handOut ? 1.1 : 0.8, handOut ? 0.1 : armV);
  const hv = hipsVisible ? 0.9 : 0.1;
  set(23, 0.57, sy + 0.03, hv);
  set(24, 0.43, sy + 0.03, hv);
  const ky = knees === 'down' ? 0.79 : 0.6 + 0.06 * p;
  const kv = knees === 'hidden' ? 0.2 : 0.95;
  set(25, 0.55, ky, kv);
  set(26, 0.45, ky, kv);
  // world landmarks: metres, giving a clean elbow angle from 170 to 80 degrees
  const W = L.map((l) => ({ x: l.x - 0.5, y: l.y - 0.5, z: 0, visibility: l.visibility }));
  const elbow = ((170 - (straightArms ? 0 : 90 * p)) * Math.PI) / 180;
  for (const [s, e, w, side] of [[11, 13, 15, 1], [12, 14, 16, -1]]) {
    W[e] = { x: 0.2 * side, y: 0, z: 0, visibility: armV };
    W[s] = { x: 0.2 * side, y: -0.3, z: 0, visibility: 0.99 };
    W[w] = { x: 0.2 * side, y: -0.3 * Math.cos(elbow), z: 0.3 * Math.sin(elbow), visibility: armV };
  }
  const bend = knees === 'down' ? 0.35 : 0;
  for (const [s, h, k, side] of [[11, 23, 25, 1], [12, 24, 26, -1]]) {
    W[h] = { x: 0.15 * side, y: 0, z: 0.5, visibility: hv };
    W[s] = { x: 0.2 * side, y: -0.3, z: 0, visibility: 0.99 };
    W[k] = { x: 0.15 * side, y: 0.24 + bend, z: 0.9 - bend, visibility: kv };
  }
  return { landmarks: L, world: W };
}

// Smooth 0 -> 1 -> 0 cycle.
export const cycle = (ms, period = 3000) => (1 - Math.cos((2 * Math.PI * ms) / period)) / 2;
