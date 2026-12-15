// Browser test of the whole app with SIMULATED poses (no real person).
// Run: npm start (port 8080), then: URL=http://localhost:8080/ node tests/e2e.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const URL_ = process.env.URL || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS;

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => {
    window.__sim = { mode: 'cycle', opts: {}, since: performance.now() };
    let mod;
    window.__testDetector = {
      async init() { mod = await import('./tests/pose-sim.js'); },
      detect(_v, now) {
        const s = window.__sim;
        let p = s.mode === 'cycle' ? mod.cycle(now - s.since, 3600) : 0;
        if (s.mode === 'follow') { // steer through the next gap
          const next = window.__peek?.()?.game?.pipes.find((q) => !q.passed);
          if (next) p = Math.max(0, Math.min(1, (next.gapY - 0.22) / 0.56));
        }
        return mod.simPose({ p, ...s.opts });
      },
    };
  });
  const sim = (v) => page.evaluate((x) => { window.__sim = { opts: {}, ...x, since: performance.now() }; }, v);
  const text = (sel) => page.textContent(sel);
  const shot = async (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` });
  const waitText = (sel, re, timeout = 15000) => page.waitForFunction(([s, r]) => new RegExp(r).test(document.querySelector(s).textContent), [sel, re.source], { timeout });
  const step = (s) => console.log('ok -', s);
  const calibrate = async () => {
    await sim({ mode: 'top' });
    await waitText('#notice-text', /lower only as far/);
    await sim({ mode: 'cycle' });
    await waitText('#notice-title', /Get ready/);
  };

  await page.goto(URL_);
  await shot('1-menu');
  await page.click('[data-go=play]');
  await calibrate();
  step('calibration completes and countdown starts');
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('camera')).objectFit), 'cover');
  const box = await page.locator('#camera').boundingBox();
  assert.deepEqual([box.width, box.height], [390, 844]);
  step('camera video covers the whole viewport');

  await sim({ mode: 'top' });
  await page.waitForTimeout(3200);
  // This section checks counting and freezing, not aiming: switch collisions off.
  await page.evaluate(() => { window.__peek().game.grace = 1e9; });
  await sim({ mode: 'cycle' });
  await waitText('#reps', /^[2-9]/, 20000);
  step('repetitions are counted in play');
  await shot('2-play');

  await sim({ mode: 'top', opts: { visible: false } });
  await waitText('#notice-title', /Tracking lost/);
  const pixels = () => page.evaluate(() => document.getElementById('stage').toDataURL()); // game layer only
  const frozen = await pixels();
  await page.waitForTimeout(900);
  assert.ok(frozen === (await pixels()), 'canvas unchanged while lost');
  step('tracking loss freezes the game');
  await shot('3-lost');
  await sim({ mode: 'top' });
  await waitText('#notice-title', /Found you/);
  await page.waitForFunction(() => document.getElementById('notice').hidden, null, { timeout: 8000 });
  step('game resumes by itself, with no button');

  await page.click('#btn-mute');
  assert.match(await text('#btn-mute'), /Off/);
  await page.click('#btn-mute');
  await page.click('#btn-pause');
  await waitText('#notice-title', /Paused/);
  await page.click('#btn-pause');
  await page.waitForFunction(() => document.getElementById('notice').hidden, null, { timeout: 8000 });
  step('mute and pause work');

  await page.click('#btn-exit');
  await waitText('#screen', /Game over/);
  await page.click('[data-go=again]');
  await calibrate();
  await sim({ mode: 'follow' });
  await waitText('#score', /^[1-9]/, 30000);
  step('pipes are passed and scored');
  await shot('2b-scored');
  await sim({ mode: 'follow', opts: { handOut: true } });
  await waitText('#notice-title', /Hand out of view/, 5000);
  assert.match(await text('#warnings'), /^0\/3/);
  step('a hand out of view gives a hint without a warning');
  await sim({ mode: 'follow' });
  await page.waitForTimeout(500);
  const breaches = [{ handUp: true }, { headOnly: 0.12 }, { knees: 'down' }];
  for (let i = 0; i < 3; i++) {
    await sim({ mode: 'follow', opts: breaches[i] });
    await waitText('#warnings', new RegExp(`^${i + 1}/3`), 8000);
    await shot(`2c-warning-${i + 1}`);
    await sim({ mode: 'follow' });
    if (i < 2) await page.waitForTimeout(2600);
  }
  await waitText('#screen', /Game over/);
  assert.match(await text('#screen'), /three warnings: hand off the floor, only your head moved, possible knee contact/);
  assert.match(await text('#screen'), /Modified \(knee\) push-ups are a valid/);
  step('knee and cheat warnings share a counter; the third ends the session with an explanation');
  await shot('4-results');
  assert.equal(await page.evaluate(() => document.getElementById('camera').srcObject), null);
  step('camera is released after the session');

  await page.click('[data-go=again]');
  await calibrate();
  await sim({ mode: 'top' });
  await waitText('#screen', /Game over/, 40000);
  assert.match(await text('#screen'), /You hit a pipe/);
  step('pipe collision ends a classic game');
  await page.click('[data-go=menu]');

  await page.click('[data-go=practice]');
  await calibrate();
  await sim({ mode: 'top', opts: { knees: 'down' } });
  await page.waitForTimeout(9000);
  assert.ok(await page.locator('#hud').isVisible(), 'practice never ends by itself');
  await sim({ mode: 'cycle' });
  await waitText('#reps', /^[1-9]/, 20000);
  await shot('5-practice');
  await page.click('#btn-exit');
  await waitText('#screen', /Practice done/);
  step('practice mode has no pipes or game over and saves its reps');
  await page.click('[data-go=menu]');

  await page.reload();
  await page.click('[data-go=stats]');
  assert.match(await text('#screen'), /Sessions[2-9]/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-go=export]')]);
  assert.equal(download.suggestedFilename(), 'pushup-bird-data.json');
  await shot('6-stats');
  step('records persist across reload and export');
  await page.click('[data-go=menu]');
  await page.click('[data-go=analysis]');
  assert.match(await text('#screen'), /Player Analysis/);
  await shot('7-analysis');
  await page.click('[data-go=menu]');
  await page.click('[data-go=settings]');
  await page.locator('[data-k=music]').fill('0.1');
  await page.locator('[data-k=muted]').check();
  await page.reload();
  await page.click('[data-go=settings]');
  assert.equal(await page.locator('[data-k=music]').inputValue(), '0.1');
  assert.ok(await page.locator('[data-k=muted]').isChecked());
  step('audio settings persist');
  await page.click('[data-go=menu]');
  await page.click('[data-go=stats]');
  page.once('dialog', (d) => d.accept());
  await page.click('[data-go=wipe]');
  await waitText('#screen', /No sessions yet/);
  step('statistics can be deleted');

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.click('[data-go=menu]');
  await page.click('[data-go=play]');
  await calibrate();
  await sim({ mode: 'top' });
  await page.waitForTimeout(6500);
  await shot('8-desktop');
  step('desktop layout runs');

  const denied = await browser.newPage();
  await denied.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
  await denied.goto(URL_);
  await denied.click('[data-go=play]');
  await denied.waitForSelector('[data-go=retry]');
  assert.match(await denied.textContent('#screen'), /permission was denied/);
  step('camera permission denial is explained');

  assert.deepEqual(errors, []);
  step('no page errors');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
