// Wires camera -> pose -> features -> detector/controller/safety -> game -> screen.
import { CFG } from './config.js';
import { Camera } from './camera.js';
import { PoseDetector } from './pose-detection.js';
import { extractFeatures } from './features.js';
import { Calibrator } from './calibration.js';
import { PushupDetector } from './pushup-detector.js';
import { BirdController } from './bird-controller.js';
import { TrackingMonitor } from './tracking.js';
import { SafetyManager, WARNINGS } from './safety-manager.js';
import { Game } from './game-engine.js';
import { analyzeSession } from './player-analytics.js';
import { Store } from './storage.js';
import { Audio8 } from './audio.js';
import { Renderer } from './renderer.js';
import * as ui from './ui.js';

const $ = (id) => document.getElementById(id);
const video = $('camera');
const camera = new Camera(video);
const store = new Store();
const audio = new Audio8();
const renderer = new Renderer($('stage'));
// Automated tests replace the model with scripted poses through this hook.
const detector = window.__testDetector ?? new PoseDetector();
if (window.__testDetector) window.__peek = () => S;

let S = null; // the active session, or null while in menus
let generation = 0;
let wakeLock = null;

const LOST_TEXT = {
  nobody: 'No one detected. Get back into push-up position.',
  'upper-body': 'Show your head and both shoulders.',
  arms: 'Your hands are out of the picture. Move back or bring them closer.',
  'too-far': 'Come a little closer.',
  'too-close': 'Move a little farther back.',
  'off-center': 'Move to the middle of the picture.',
  'not-in-position': 'Get back into push-up position.',
  camera: 'The camera stopped. Trying to reconnect…',
  hidden: 'Welcome back. Get into position.',
  rotate: 'Turn the phone upright.',
  paused: 'Get into position.',
};
const PHASES = { ready: 'Top', down: 'Lowering', bottom: 'Bottom', up: 'Pushing up' };

audio.apply(store.settings);
camera.onEnded = () => { S?.monitor?.force('camera', performance.now()); if (S) S.pose = null; };

function goMenu() {
  teardown();
  ui.menu(store, {
    play: () => start('classic'),
    practice: () => start('practice'),
    analysis: () => ui.analysis(store, { menu: goMenu }),
    stats: showStats,
    settings: () => ui.settings(store, (k, v) => { store.setSetting(k, v); audio.apply(store.settings); }, { menu: goMenu }),
  });
}

function showStats() {
  ui.statistics(store, {
    menu: goMenu,
    export: () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([store.export()], { type: 'application/json' }));
      a.download = 'pushup-bird-data.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    wipe: () => {
      if (confirm('Delete all scores, history and achievements on this device?')) { store.clear(); showStats(); }
    },
  });
}

function notice(title, text = '', big = '', corner = false) {
  const el = $('notice');
  el.hidden = !title;
  el.classList.toggle('corner', corner);
  if ($('notice-title').textContent !== title) $('notice-title').textContent = title;
  if ($('notice-text').textContent !== text) $('notice-text').textContent = text;
  if ($('notice-big').textContent !== String(big)) $('notice-big').textContent = big;
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

function enterFullscreen() {
  // Optional everywhere: the layout already fills the viewport without it.
  try {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      ?.then(() => screen.orientation?.lock?.('portrait'))
      ?.catch(() => {});
  } catch { /* unsupported */ }
}

async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { wakeLock = null; }
}

async function start(mode) {
  teardown();
  const mine = ++generation;
  audio.unlock();
  enterFullscreen();
  ui.show('');
  notice('Starting…', 'Opening the camera and loading pose detection (first time: about 15 MB).');
  try {
    await camera.start();
    if (mine !== generation) return camera.stop();
    document.body.classList.add('live');
    await detector.init();
  } catch (e) {
    if (mine !== generation) return;
    teardown();
    ui.show(`<h1>Can't start</h1><p class="card">${e.message}</p>
      <button class="btn primary" data-go="retry">Try again</button><button class="btn" data-go="menu">Back</button>`,
    { retry: () => start(mode), menu: goMenu });
    return;
  }
  if (mine !== generation) return;
  keepAwake();
  S = { mode, phase: 'calibrating', calibrator: new Calibrator(), pose: null, f: { ok: false, reason: 'nobody' }, nextInfer: 0, inferGap: 1000 / CFG.inferenceFps, lastPose: performance.now(), lastFrame: -1 };
  $('hud').hidden = false;
  $('btn-pause').style.visibility = 'hidden';
  $('btn-recal').hidden = true;
  updateHud();
}

function beginPlay(cal) {
  const now = performance.now();
  S.cal = cal;
  S.detector = new PushupDetector(cal);
  S.controller = new BirdController(cal, store.settings.sensitivity);
  S.monitor = new TrackingMonitor(cal);
  S.safety = new SafetyManager(cal, { knees: store.settings.kneeWarnings, cheats: store.settings.cheatWarnings });
  S.game = new Game({ mode: S.mode, repMs: cal.repMs, width: renderer.aspect });
  Object.assign(S, { phase: 'countdown', countFrom: now, lastCount: 4, goodMs: 0, totalMs: 0, playMs: 0, wasLost: false, paused: false });
  $('btn-pause').style.visibility = '';
  $('btn-recal').hidden = S.mode !== 'practice';
  audio.startMusic();
}

function onPose(pose, now) {
  S.pose = pose;
  S.lastPose = now;
  const f = (S.f = extractFeatures(pose, camera.aspect));

  if (S.phase === 'calibrating') {
    const result = S.calibrator.update(f, now);
    notice(S.calibrator.stage === 'lower' ? 'Step 2 of 2' : 'Step 1 of 2', S.calibrator.message, '', true);
    if (result) { audio.play('restored'); beginPlay(result); }
    return;
  }
  if (S.phase !== 'playing' || S.paused) return;

  const state = S.monitor.update(f, now);
  const event = S.detector.update(f, now);
  if (event?.type === 'rep') audio.play('rep');
  if (state !== 'ok') { S.safety.interrupt(); return; }

  S.controller.update(f, now, S.detector.phase === 'ready');
  const warning = S.safety.update(f, now);
  if (!warning) return;
  const { title, advice } = WARNINGS[warning.kind];
  if (S.mode !== 'classic') return toast(`Practice, not counted: ${title}. ${advice}`);
  audio.play('warning');
  S.detector.interrupt(); // nothing done while breaking a rule counts as a rep
  toast(`Warning ${warning.count} of 3: ${title}. ${advice}`);
  if (warning.end) {
    const list = S.safety.kinds.map((k) => WARNINGS[k].title).join(', ');
    S.game.end(`Session ended after three warnings: ${list}.`);
    finishSoon();
  }
}

function updateTracking(now) {
  const m = S.monitor;
  if (now - S.lastPose > 700) m.force(camera.live ? 'nobody' : 'camera', now);
  const lost = m.state !== 'ok';
  if (lost && m.counted && !S.wasLost) {
    S.wasLost = true;
    S.detector.interrupt();
    audio.play('lost');
  }
  if (!lost && S.wasLost) {
    S.wasLost = false;
    S.controller.reset();
    S.game.grace = 1.5;
    audio.play('restored');
  }
  // One hand missing: advice only. Never a warning.
  S.handGoneSince = !lost && S.f.ok && S.f.hands.some((h) => !h) ? (S.handGoneSince ?? now) : null;
  if (S.handGoneSince !== null && now - S.handGoneSince > 700) {
    notice('Hand out of view', 'Move back or bring your hands closer. No warning counted.', '', true);
  } else if (!lost) notice('');
  else if (m.state === 'countdown') notice('Found you', 'Hold still', m.countdown(now));
  else if (m.state === 'verifying') notice('Found you', 'Hold your position for a moment…');
  else if (m.counted || now - m.lostAt > 250) notice(m.reason === 'paused' ? 'Resuming' : 'Tracking lost', `${LOST_TEXT[m.reason] || ''} Your game is frozen.`);
}

function updateHud() {
  if (!S) return;
  const g = S.game;
  $('score').textContent = S.mode === 'practice' || !g ? '' : g.score;
  $('stage-name').textContent = S.mode === 'practice' ? 'Practice' : g?.stage.name ?? 'Calibration';
  const good = S.f.ok && (!S.monitor || S.monitor.state === 'ok');
  $('track-dot').classList.toggle('bad', !good);
  $('track-text').textContent = good ? 'Tracking' : 'Not tracking';
  $('warn-chip').hidden = S.mode === 'practice';
  $('warnings').textContent = `${S.safety?.warnings ?? 0}/3`;
  $('warn-chip').classList.toggle('hot', !!S.safety?.warnings);
  $('phase').textContent = S.detector ? PHASES[S.detector.phase] : 'Calibrating';
  const n = S.detector?.reps.length ?? 0;
  $('reps').textContent = `${n} rep${n === 1 ? '' : 's'}`;
  $('knee-status').textContent = !S.safety ? '' : { unverified: 'Knees: not visible', clear: 'Knees: ok', suspect: 'Knees: check', off: '' }[S.safety.status];
  $('btn-mute').textContent = store.settings.muted ? '♪ Off' : '♪ On';
  $('btn-pause').textContent = S.paused ? '▶' : '❚❚';
}

function frame(now, dt) {
  if (!S) return;
  if (!camera.live && now > (S.retryAt ?? 0)) {
    S.retryAt = now + 2500;
    camera.start().then(() => { if (!S) camera.stop(); }).catch(() => {});
  }
  if (now >= S.nextInfer && video.currentTime !== S.lastFrame && !document.hidden) {
    S.lastFrame = video.currentTime;
    const t0 = performance.now();
    const pose = detector.detect(video, now);
    const cost = performance.now() - t0;
    // Slow devices infer less often so drawing stays smooth.
    S.inferGap = Math.min(100, Math.max(1000 / CFG.inferenceFps, S.inferGap * 0.9 + cost * 1.8 * 0.1));
    S.nextInfer = now + S.inferGap - 4;
    if (pose) onPose(pose, now);
  }
  if (!S) return;
  if (S.phase === 'calibrating' && now - S.lastPose > 700) {
    S.calibrator.reset();
    notice('Step 1 of 2', 'Waiting for the camera…', '', true);
  }

  if (S.phase === 'countdown') {
    const left = 3 - Math.floor((now - S.countFrom) / 1000);
    if (left > 0) {
      notice('Get ready', 'Start at the top', left);
      if (left !== S.lastCount) { S.lastCount = left; audio.play('count'); }
    } else {
      notice('');
      audio.play('go');
      S.phase = 'playing';
      S.lastPose = now;
    }
  } else if (S.phase === 'playing' && !S.paused) {
    updateTracking(now);
    S.totalMs += dt * 1000;
    if (S.monitor.state === 'ok') {
      S.goodMs += S.f.ok ? dt * 1000 : 0;
      S.playMs += dt * 1000;
      S.game.width = renderer.aspect;
      for (const e of S.game.step(dt, S.controller.targetY())) {
        if (e.type === 'score') audio.play('score');
        if (e.type === 'hit') finishSoon();
      }
    }
  } else if (S.phase === 'ending') {
    S.game.step(dt, 0);
    if (now >= S.endAt) return finish(S.game.reason);
  }

  renderer.clear();
  if (S.game) renderer.game(S.game);
  if (store.settings.skeleton || S.phase === 'calibrating' || S.mode === 'practice') renderer.skeleton(S.pose?.landmarks, video);
  updateHud();
}

function finishSoon() {
  S.phase = 'ending';
  S.endAt = performance.now() + 1400;
  notice('');
  audio.stopMusic();
}

function finish(reason) {
  const s = S;
  const summary = analyzeSession({
    reps: s.detector.reps, incomplete: s.detector.incomplete, goodMs: s.goodMs, totalMs: s.totalMs,
    interruptions: s.monitor.interruptions, score: s.game.score, warnings: s.mode === 'classic' ? s.safety.warnings : 0,
    warningKinds: s.mode === 'classic' ? s.safety.kinds : [], mode: s.mode, durationMs: Math.round(s.playMs),
  });
  teardown();
  const worthSaving = summary.reps > 0 || summary.score > 0 || summary.durationMs > 15000;
  const outcome = worthSaving ? store.addSession(summary) : { previousBest: store.data.best, newRecord: false, unlocked: [] };
  audio.play(outcome.newRecord ? 'record' : 'over');
  if (!worthSaving) return goMenu();
  ui.results(summary, outcome, store, reason, { again: () => start(s.mode), menu: goMenu });
}

function teardown() {
  generation++;
  S = null;
  camera.stop();
  audio.stopMusic();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  document.body.classList.remove('live');
  $('hud').hidden = true;
  $('toast').hidden = true;
  notice('');
  renderer.clear();
}

$('btn-exit').onclick = () => (S && S.game ? finish('') : goMenu());
$('btn-pause').onclick = () => {
  if (!S?.monitor || S.phase !== 'playing') return;
  S.paused = !S.paused;
  const now = performance.now();
  if (S.paused) {
    S.detector.interrupt();
    S.safety.interrupt();
    audio.stopMusic();
    notice('Paused', 'Tap ▶ when you want to continue.');
  } else {
    S.lastPose = now;
    S.monitor.force('paused', now);
    // Not a tracking failure: leave it out of the interruption count.
    S.monitor.counted = true;
    S.wasLost = true;
    audio.startMusic();
  }
  updateHud();
};
$('btn-mute').onclick = () => {
  store.setSetting('muted', !store.settings.muted);
  audio.unlock();
  audio.apply(store.settings);
  updateHud();
};
$('btn-recal').onclick = () => {
  if (!S) return;
  audio.stopMusic();
  S.phase = 'calibrating';
  S.calibrator = new Calibrator();
  S.monitor = S.game = S.detector = S.safety = null;
  $('btn-pause').style.visibility = 'hidden';
  $('btn-recal').hidden = true;
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    S?.monitor?.force('hidden', performance.now());
    audio.ctx?.suspend();
  } else {
    audio.ctx?.resume();
    if (S) { S.lastPose = performance.now(); keepAwake(); }
  }
});

const sideways = matchMedia('(orientation: landscape) and (pointer: coarse) and (max-height: 600px)');
const onRotate = () => {
  $('rotate').hidden = !sideways.matches;
  if (sideways.matches) S?.monitor?.force('rotate', performance.now());
};
sideways.addEventListener('change', onRotate);
onRotate();

let last = performance.now();
requestAnimationFrame(function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  frame(now, dt);
  requestAnimationFrame(loop);
});

goMenu();
