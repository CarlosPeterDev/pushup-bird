// Menu and report screens. All numbers come from storage or the last session.
import { feedback, progression, ACHIEVEMENTS } from './player-analytics.js';
import { drawBird } from './renderer.js';

const $ = (id) => document.getElementById(id);
const NA = 'not enough data';
const pct = (v) => (v === null || v === undefined ? NA : `${Math.round(v * 100)}%`);
const score100 = (v) => (v === null || v === undefined ? NA : `${v}/100`);
const secs = (ms) => (ms ? `${(ms / 1000).toFixed(1)} s` : NA);
const row = (k, v) => `<div class="row"><span>${k}</span><b>${v}</b></div>`;
const card = (title, body) => `<section class="card"><h3>${title}</h3>${body}</section>`;
const list = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const back = '<button class="btn" data-go="menu">Back</button>';

export function show(html, actions = {}) {
  const el = $('screen');
  el.innerHTML = html ? `<div class="col">${html}</div>` : '';
  el.scrollTop = 0;
  el.onclick = (e) => {
    const b = e.target.closest('[data-go]');
    if (b) actions[b.dataset.go]?.();
  };
}

export function menu(store, actions) {
  show(`
    <canvas id="logo-bird" width="128" height="96"></canvas>
    <div class="logo">Push-up<span>Bird</span></div>
    <p class="center">Best score: <b>${store.data.best}</b></p>
    <button class="btn primary" data-go="play">▶ Play</button>
    <button class="btn" data-go="practice">Practice Mode</button>
    <div class="pair"><button class="btn" data-go="analysis">Player Analysis</button><button class="btn" data-go="stats">Statistics</button></div>
    <button class="btn" data-go="settings">Settings</button>
    <p class="small center">Put your phone upright on the floor, low, facing you. Your head moves the bird. Video never leaves this device.</p>
    <p class="small center">Stop if anything hurts. This is a game, not medical or training advice.</p>
  `, actions);
  drawBird($('logo-bird').getContext('2d'), 64, 48, 84);
}

const sessionCard = (s) => card('This session', [
  row('Valid push-ups', s.reps),
  row('Incomplete', s.incomplete),
  row('Completion rate', pct(s.completionRate)),
  row('Pipes passed', s.pipes ?? '—'),
  row('Average rep', secs(s.avgRepMs)),
  row('Movement consistency', score100(s.consistency)),
  row('Tracking quality', pct(s.tracking)),
  row('Interruptions', s.interruptions),
  row('Warnings', s.mode === 'classic' ? `${s.warnings}/3` : '—'),
].join(''));

const movementCard = (s) => card('Movement detail', [
  row('Depth consistency', score100(s.headConsistency)),
  row('Elbow consistency', score100(s.elbowConsistency)),
  row('Pace consistency', score100(s.paceConsistency)),
  row('Side-to-side stability', score100(s.stability)),
  row('Left/right symmetry', score100(s.symmetry)),
  row('Body alignment (hips)', score100(s.alignment)),
  row('Shoulder tilt', s.shoulderTilt === null ? NA : `${s.shoulderTilt}°`),
].join('') + '<p class="small">Camera estimates for comparing your own sessions, not exact measurements.</p>');

export function results(s, outcome, store, reason, actions) {
  const history = store.data.history.slice(0, -1);
  const best = outcome.newRecord ? `New record! Previous best ${outcome.previousBest}.` : `Best score: ${store.data.best}`;
  const prog = progression(store.data.history);
  show(`
    <h1 class="center">${s.mode === 'practice' ? 'Practice done' : 'Game over'}</h1>
    ${reason ? `<p class="center">${reason}</p>` : ''}
    ${s.mode === 'classic' ? `<div class="big center">${s.score}</div><p class="center">${best}</p>` : ''}
    <button class="btn primary" data-go="again">Play again</button>
    ${sessionCard(s)}
    ${card('Feedback', list(feedback(s, history)) || '')}
    ${card('Your progress', `<p>${prog.level ?? 'No level yet'}</p><p class="small">${prog.explanation[0]}</p>`)}
    ${movementCard(s)}
    ${outcome.unlocked.length ? card('Achievements unlocked', list(outcome.unlocked.map((a) => `<b>${a.name}</b>: ${a.text}`))) : ''}
    ${s.warningKinds.includes('knee') ? '<p class="small">Modified (knee) push-ups are a valid exercise variation and are not wrong. Knee detection here is a camera estimate and can be mistaken.</p>' : ''}
    <button class="btn" data-go="menu">Main menu</button>
  `, actions);
}

export function analysis(store, actions) {
  const h = store.data.history;
  const prog = progression(h);
  const last = h[h.length - 1];
  const trend = h.filter((s) => s.consistency !== null).slice(-12);
  const bars = trend.length < 2 ? '<p class="small">A trend appears after two sessions with enough data.</p>'
    : `<div class="bars"><svg viewBox="0 0 ${trend.length * 10} 100" preserveAspectRatio="none">${trend
      .map((s, i) => `<rect x="${i * 10 + 1}" y="${100 - s.consistency}" width="8" height="${s.consistency}" fill="#ffd23f"/>`).join('')}</svg></div><p class="small">Oldest to newest, 0–100.</p>`;
  show(`
    <h1>Player Analysis</h1>
    ${card('Level', `<p class="big">${prog.level ?? '—'}</p>${list(prog.explanation)}`)}
    ${card('Consistency over time', bars)}
    ${last ? card('Last session feedback', list(feedback(last, h.slice(0, -1))) || '<p>Nothing to report.</p>') + movementCard(last) : ''}
    ${back}
  `, actions);
}

export function statistics(store, actions) {
  const d = store.data;
  const recent = d.history.slice(-10).reverse();
  show(`
    <h1>Statistics</h1>
    ${card('All time', [row('Best score', d.best), row('Valid push-ups', d.totalReps), row('Sessions', d.history.length)].join(''))}
    ${card('Recent sessions', recent.length ? recent.map((s) => row(
      `${new Date(s.when).toLocaleDateString()} ${s.mode}`,
      `${s.mode === 'classic' ? `${s.score} pts · ` : ''}${s.reps} reps`)).join('') : '<p>No sessions yet.</p>')}
    ${card('Achievements', ACHIEVEMENTS.map((a) => row(`${d.achievements[a.id] ? '★' : '☆'} ${a.name}`, `<span class="small">${a.text}</span>`)).join(''))}
    <button class="btn" data-go="export">Export my data</button>
    <button class="btn danger" data-go="wipe">Delete my statistics</button>
    ${store.persistent ? '' : '<p class="small">This browser is blocking storage, so records will be lost when you close the page.</p>'}
    ${back}
  `, actions);
}

export function settings(store, onChange, actions) {
  const s = store.settings;
  const range = (k, label, min, max, step) => `<label class="set">${label}<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></label>`;
  const check = (k, label) => `<label class="set">${label}<input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}></label>`;
  show(`
    <h1>Settings</h1>
    ${card('Audio', range('music', 'Music', 0, 1, 0.05) + range('sfx', 'Effects', 0, 1, 0.05) + check('muted', 'Mute all'))}
    ${card('Control', range('sensitivity', 'Head sensitivity', 0.8, 1.4, 0.05) + '<p class="small">Higher means less head movement for the same bird movement.</p>')}
    ${card('Camera', check('kneeWarnings', 'Knee warnings') + check('cheatWarnings', 'Anti-cheat warnings') + check('skeleton', 'Show tracking points') + '<p class="small">Turn knee warnings off if you do modified push-ups. Turn anti-cheat off if it warns you wrongly.</p>')}
    ${back}
  `, actions);
  $('screen').oninput = (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    onChange(k, e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value));
  };
}
