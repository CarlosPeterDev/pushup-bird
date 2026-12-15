import test from 'node:test';
import assert from 'node:assert/strict';
import { simPose, cycle } from './pose-sim.js';
import { extractFeatures } from '../js/features.js';
import { Calibrator } from '../js/calibration.js';
import { PushupDetector } from '../js/pushup-detector.js';
import { BirdController } from '../js/bird-controller.js';
import { TrackingMonitor } from '../js/tracking.js';
import { SafetyManager } from '../js/safety-manager.js';
import { Game } from '../js/game-engine.js';
import { hitsPipe } from '../js/collision.js';
import { PipeGenerator, STAGES, intervalFor } from '../js/pipe-generator.js';
import { analyzeSession, progression, feedback } from '../js/player-analytics.js';
import { Store } from '../js/storage.js';

const DT = 40;
const feat = (o) => extractFeatures(simPose(o), 0.75);

function calibrate() {
  const c = new Calibrator();
  let t = 0, result = null;
  for (; t < 2000; t += DT) result = c.update(feat({ p: 0 }), t);
  assert.equal(c.stage, 'lower');
  for (let s = 0; s <= 3200 && !result; s += DT) result = c.update(feat({ p: cycle(s) }), t + s);
  assert.ok(result, 'calibration finished');
  return result;
}
const cal = calibrate();

// Feed frames for `ms`, building each pose from the elapsed time.
function run(target, make, ms, from = 100000) {
  const events = [];
  for (let s = 0; s <= ms; s += DT) {
    const e = target.update(feat(make(s)), from + s);
    if (e) events.push(e);
  }
  return events;
}

test('features report why a pose is unusable', () => {
  assert.equal(feat({ visible: false }).reason, 'nobody');
  assert.equal(feat({ armsVisible: false }).reason, 'arms');
  assert.ok(feat({}).elbow > 160);
});

test('calibration records the comfortable range', () => {
  assert.ok(cal.top.ext > cal.low.ext);
  assert.ok(cal.low.noseY > cal.top.noseY);
  assert.ok(cal.top.knee);
});

test('calibration survives a dropped frame but restarts after a real gap', () => {
  const c = new Calibrator();
  for (let t = 0; t < 2000; t += DT) c.update(feat({ p: 0 }), t);
  c.update(feat({ visible: false }), 2000);
  c.update(feat({ p: 0 }), 2040);
  assert.equal(c.stage, 'lower');
  for (let t = 2080; t < 3200; t += DT) c.update(feat({ visible: false }), t);
  assert.equal(c.stage, 'position');
});

test('three full cycles count exactly three repetitions', () => {
  const d = new PushupDetector(cal);
  run(d, (s) => ({ p: cycle(s) }), 9100);
  assert.equal(d.reps.length, 3);
  assert.equal(d.incomplete, 0);
  assert.ok(Math.abs(d.reps[1].duration - 2200) < 700);
});

test('head movement alone never counts', () => {
  const d = new PushupDetector(cal);
  run(d, (s) => ({ headOnly: 0.2 * cycle(s) }), 12000);
  assert.equal(d.reps.length, 0);
  assert.equal(d.incomplete, 0);
});

test('a half movement is incomplete, not a repetition', () => {
  const d = new PushupDetector(cal);
  run(d, (s) => ({ p: 0.55 * cycle(s) }), 3200);
  assert.equal(d.reps.length, 0);
  assert.equal(d.incomplete, 1);
});

test('jitter at the bottom does not double count', () => {
  const d = new PushupDetector(cal);
  run(d, (s) => ({ p: s < 1000 ? s / 1000 : s < 3000 ? 0.85 + 0.1 * Math.sin(s / 60) : Math.max(0, 1 - (s - 3000) / 1000) }), 4600);
  assert.equal(d.reps.length, 1);
});

test('losing tracking mid-repetition discards it', () => {
  const d = new PushupDetector(cal);
  run(d, (s) => (s > 900 && s < 2100 ? { visible: false } : { p: cycle(s) }), 3200);
  assert.equal(d.reps.length, 0);
});

test('bird follows the head within the calibrated range', () => {
  const c = new BirdController(cal);
  for (let t = 0; t < 1000; t += DT) c.update(feat({ p: 0 }), t);
  const high = c.targetY();
  for (let t = 1000; t < 2000; t += DT) c.update(feat({ p: 1 }), t);
  assert.ok(c.targetY() > high + 0.4);
});

test('the bird is equally quick up and down', () => {
  const travel = (from, to) => {
    const g = new Game({ mode: 'practice' });
    g.bird.y = from;
    let t = 0;
    while (Math.abs(g.bird.y - to) > 0.05 && t < 2) { g.step(1 / 60, to); t += 1 / 60; }
    return t;
  };
  assert.ok(Math.abs(travel(0.25, 0.7) - travel(0.7, 0.25)) < 0.02);
  assert.ok(travel(0.7, 0.25) < 0.3);
});

test('tracking loss freezes, then resumes by itself after verification', () => {
  const m = new TrackingMonitor(cal);
  let t = 0;
  const feed = (o, ms) => { for (const end = t + ms; t < end; t += DT) m.update(feat(o), t); };
  feed({}, 500);
  assert.equal(m.state, 'ok');
  feed({ visible: false }, 1000);
  assert.equal(m.state, 'lost');
  feed({}, 500);
  assert.equal(m.state, 'verifying');
  feed({}, 1000);
  assert.equal(m.state, 'countdown');
  feed({}, 2500);
  assert.equal(m.state, 'ok');
  assert.equal(m.interruptions, 1);
});

test('a one-frame flicker resumes quickly and is not an interruption', () => {
  const m = new TrackingMonitor(cal);
  m.update(feat({}), 0);
  m.update(feat({ visible: false }), 40);
  for (let t = 80; t < 300; t += DT) m.update(feat({}), t);
  assert.equal(m.state, 'ok');
  assert.equal(m.interruptions, 0);
});

test('knee warnings: one per event, recovery required, ends at three', () => {
  const s = new SafetyManager(cal);
  let t = 0;
  const feed = (o, ms) => {
    const out = [];
    for (const end = t + ms; t < end; t += DT) { const e = s.update(feat(o), t); if (e) out.push(e); }
    return out;
  };
  assert.equal(feed({ knees: 'up' }, 2000).length, 0);
  assert.equal(feed({ knees: 'down' }, 5000).length, 1);
  feed({ knees: 'up' }, 500);
  assert.equal(feed({ knees: 'down' }, 2000).length, 0, 'no recovery, no new warning');
  feed({ knees: 'up' }, 2500);
  assert.equal(feed({ knees: 'down' }, 2000).length, 1);
  feed({ knees: 'up' }, 2500);
  assert.equal(feed({ knees: 'down' }, 2000)[0].end, true);
});

test('hidden knees never produce a warning', () => {
  const s = new SafetyManager(cal);
  for (let t = 0; t < 5000; t += DT) assert.equal(s.update(feat({ knees: 'hidden' }), t), null);
  assert.equal(s.status, 'unverified');
});

test('normal push-ups do not trigger knee warnings', () => {
  const s = new SafetyManager(cal);
  run(s, (ms) => ({ p: cycle(ms) }), 12000);
  assert.equal(s.warnings, 0);
});

// Feed one pose for `ms` and collect warnings.
function watcher(options) {
  const s = new SafetyManager(cal, options);
  let t = 0;
  const feed = (o, ms) => {
    const out = [];
    for (const end = t + ms; t < end; t += DT) {
      const e = s.update(feat(typeof o === 'function' ? o(t) : o), t);
      if (e) out.push(e.kind);
    }
    return out;
  };
  return { s, feed };
}

test('cheats are detected, one warning per event', () => {
  assert.deepEqual(watcher().feed({ handUp: true }, 4000), ['hand']);
  assert.deepEqual(watcher().feed({ headOnly: 0.12 }, 4000), ['head']);
  assert.deepEqual(watcher().feed({ p: 0.9, straightArms: true }, 4000), ['arms']);
});

test('honest push-ups and shifting on the mat give no warnings', () => {
  const { s, feed } = watcher();
  feed((t) => ({ p: cycle(t) }), 12000);
  feed((t) => ({ p: cycle(t, 1600), dx: 0.05 * Math.sin(t / 900) }), 6000);
  assert.equal(s.warnings, 0);
});

test('a hand out of the picture is never a warning', () => {
  const { s, feed } = watcher();
  feed({ handOut: true }, 6000);
  assert.equal(s.warnings, 0);
  assert.equal(feat({ handOut: true }).hands[1], null);
});

test('knees and cheats share one counter that ends at three', () => {
  const { s, feed } = watcher();
  feed({ handUp: true }, 1500);
  feed({}, 2500);
  feed({ headOnly: 0.12 }, 1500);
  feed({}, 2500);
  assert.deepEqual(feed({ knees: 'down' }, 1500), ['knee']);
  assert.equal(s.warnings, 3);
  assert.deepEqual(s.kinds, ['hand', 'head', 'knee']);
});

test('anti-cheat can be switched off', () => {
  assert.deepEqual(watcher({ cheats: false }).feed({ handUp: true }, 4000), []);
});

test('pipe collision', () => {
  const pipe = { x: 0.3, gapY: 0.4, gap: 0.3 };
  assert.equal(hitsPipe(0.3, 0.4, pipe), false);
  assert.equal(hitsPipe(0.3, 0.1, pipe), true);
  assert.equal(hitsPipe(0.3, 0.8, pipe), true);
  assert.equal(hitsPipe(0.9, 0.1, pipe), false);
});

test('a bird following the gaps scores; a still bird crashes', () => {
  const smart = new Game({ repMs: 3000, width: 0.56, random: () => 0.5 });
  let y = 0.25;
  for (let i = 0; i < 60 * 60; i++) {
    const next = smart.pipes.find((p) => !p.passed);
    if (next) y = next.gapY;
    smart.step(1 / 60, y);
  }
  assert.equal(smart.over, false);
  assert.ok(smart.score >= 10, `score ${smart.score}`);
  const still = new Game({ repMs: 3000, width: 0.56, random: () => 0.9 });
  for (let i = 0; i < 60 * 60; i++) still.step(1 / 60, 0.25);
  assert.equal(still.over, true);
});

test('pipe heights vary but stay reachable at the player pace', () => {
  for (const repMs of [1500, 3000, 8000]) {
    let seed = 7;
    const gen = new PipeGenerator(repMs, () => (seed = (seed * 48271) % 2147483647) / 2147483647);
    const depths = [];
    for (let i = 0; i < 300; i++) { gen.next(i, 1); depths.push(gen.depth); }
    assert.ok(depths.every((d) => d >= 0 && d <= 0.85));
    for (let i = 1; i < depths.length; i++) {
      assert.ok(Math.abs(depths[i] - depths[i - 1]) <= gen.maxChange + 1e-9);
    }
    assert.ok(new Set(depths.map((d) => Math.round(d * 10))).size >= 8, 'many different heights');
  }
});

test('harder stages never require a faster exercise pace', () => {
  const gen = new PipeGenerator(3000);
  const times = STAGES.map((s) => { gen.count = 1; return gen.spacing(s.from) / s.speed; });
  for (const t of times) assert.ok(Math.abs(t - intervalFor(3000)) < 1e-9);
});

const rep = (o = {}) => ({ duration: 3000, depth: 1, minElbow: 80, elbowRange: 85, symmetry: 4, sway: 0.02, tilt: 2, hipVariation: null, ...o });
const session = (o = {}) => analyzeSession({ reps: Array.from({ length: 6 }, () => rep()), incomplete: 0, goodMs: 950, totalMs: 1000, interruptions: 0, score: 6, warnings: 0, mode: 'classic', durationMs: 20000, ...o });

test('analytics refuse to invent values without reliable data', () => {
  const poor = session({ goodMs: 300 });
  assert.equal(poor.consistency, null);
  assert.equal(poor.symmetry, null);
  assert.equal(session({ reps: [rep()] }).consistency, null);
  assert.equal(session().alignment, null, 'hips not observed');
  assert.match(feedback(poor, [])[0], /too unreliable/);
});

test('analytics calculations', () => {
  const s = session();
  assert.equal(s.consistency, 100);
  assert.equal(s.symmetry, 90);
  assert.equal(s.avgRepMs, 3000);
  assert.equal(session({ incomplete: 2 }).completionRate, 0.75);
  const uneven = session({ reps: [1500, 4000, 2000, 5000].map((duration) => rep({ duration })) });
  assert.ok(uneven.paceConsistency < 60);
});

test('a level needs three qualifying sessions', () => {
  assert.equal(progression([session()]).level, null);
  assert.equal(progression([session(), session()]).level, null);
  assert.equal(progression([session(), session(), session()]).level, 'Intermediate');
  assert.equal(progression(Array.from({ length: 5 }, () => session())).level, 'Advanced');
});

test('storage persists, reports records, exports and deletes', () => {
  const mem = new Map();
  const backend = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const a = new Store(backend);
  assert.equal(a.addSession(session()).newRecord, true);
  assert.equal(a.addSession(session({ mode: 'practice', score: 99 })).newRecord, false);
  const b = new Store(backend);
  assert.equal(b.data.best, 6);
  assert.equal(b.data.totalReps, 12);
  assert.ok(JSON.parse(b.export()).history.length === 2);
  b.clear();
  assert.equal(new Store(backend).data.history.length, 0);
});

test('blocked or corrupt storage does not break the game', () => {
  const broken = new Store({ getItem: () => '{oops', setItem: () => { throw new Error('quota'); } });
  broken.addSession(session());
  assert.equal(broken.persistent, false);
});
