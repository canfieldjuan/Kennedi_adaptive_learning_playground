// Run against the isolated production preview. No debug hooks in the game.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { join } from 'node:path';

const url = new URL(process.argv[2] || 'http://localhost:4478/');
const full = process.argv.includes('--round');
const browser = await chromium.launch(
  process.env.SNAKES_GL === 'desktop' ? { channel: 'chrome', args: ['--use-angle=gl'] } : {},
);
const errors = [];
try {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 1024, height: 768 } });
  const capture = async (name) => {
    if (process.env.CAPTURES)
      await page.screenshot({ path: join(process.env.CAPTURES, name + '.png') });
  };
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (!r.ok() && r.status() !== 304) errors.push([r.status(), r.url()]);
  });
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== url.origin) errors.push(r.url());
  });
  await page.goto(url.href);
  const ready = () => page.locator('#notice').waitFor({ state: 'hidden' });
  await ready();
  await page.evaluate(() => document.fonts.ready);
  await capture('picker');
  await page.tap('[aria-label="Orchid"]');
  await page.goto(new URL('?perf', url).href);
  await ready();
  assert.equal(await page.getAttribute('[aria-label="Orchid"]', 'aria-pressed'), 'true');
  const gpu = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  });
  console.log(gpu);
  async function checkLevels() {
    await page.locator('#levels .player:visible').waitFor();
    const snapshot = await page.evaluate(() => {
      const tags = Array.from(document.querySelectorAll('#levels span:not([hidden])'));
      return {
        own: document.getElementById('points').textContent,
        levels: tags.map((tag) => {
          const box = tag.getBoundingClientRect();
          return {
            text: tag.textContent,
            role: tag.className,
            inside:
              box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
            passesTouch: getComputedStyle(tag).pointerEvents === 'none',
          };
        }),
      };
    });
    const { own, levels } = snapshot;
    assert.equal(levels[0].text, 'Lv. ' + own);
    assert.equal(levels[0].role, 'player');
    assert.ok(levels.some((label) => label.role === 'edible'));
    for (const label of levels) {
      assert.ok(label.inside && label.passesTouch, JSON.stringify(label));
      if (label.role === 'player') continue;
      const score = Number(label.text.slice('Lv. '.length));
      assert.ok(Number.isInteger(score));
      assert.equal(
        label.role,
        score < Number(own) ? 'edible' : score > Number(own) ? 'danger' : 'equal',
      );
    }
    console.log('Level tags', levels.length, 'player', own);
  }
  await page.tap('#play');
  await checkLevels();
  // Hold a real touch on the thumbstick and check for visual feedback.
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator('#stick').boundingBox();
  const finger = { x: box.x + box.width * 0.21, y: box.y + box.height * 0.5 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] });
  assert.ok(
    await page.locator('#stick i').evaluate((i) => i.style.transform.includes('translate')),
  );
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.tap('#pause');
  const clock = await page.innerText('#timer');
  await page.waitForTimeout(1100);
  assert.equal(await page.innerText('#timer'), clock);
  await page.tap('#resume');
  await page.waitForTimeout(1900);
  await capture('arena');
  console.log(await page.innerText('output'));
  if (full) {
    const report = await page.evaluate(async () => {
      let prev = performance.now();
      const start = prev,
        intervals = [];
      while (!document.querySelector('#arena').hidden) {
        await new Promise((r) => requestAnimationFrame(r));
        const now = performance.now();
        intervals.push(now - prev);
        prev = now;
      }
      intervals.sort((a, b) => a - b);
      const duration = (prev - start) / 1000;
      return {
        duration,
        frames: intervals.length,
        fps: intervals.length / duration,
        p95ms: intervals[Math.ceil(0.95 * intervals.length) - 1],
      };
    });
    console.log('Unassisted timer expiry', report);
  } else await page.tap('#skip');
  assert.ok(await page.isVisible('#battle'));
  assert.equal(await page.locator('#levels span:visible').count(), 0);
  // Pooled tags must stay hidden on replay until its first rendered frame.
  assert.ok(await page.locator('#levels').evaluate((layer) => layer.hidden));
  const frozen = await page.innerText('#total');
  await capture('showdown');
  await page.locator('#done').waitFor();
  assert.equal(await page.innerText('#total'), frozen);
  console.log('Frozen score', frozen, await page.innerText('#outcome'));
  await capture('finish');
  await page.tap('#again');
  assert.ok(await page.isVisible('#arena'));
  await checkLevels();
  await page.keyboard.press('ArrowRight');
  await page.tap('#pause');
  await page.tap('#home');
  assert.ok(await page.locator('#levels').evaluate((layer) => layer.hidden));
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(300);
  await capture('portrait');
  await page.tap('#play');
  await checkLevels();
  await capture('portrait-arena');
  await page.tap('#skip');
  await page.locator('#done').waitFor();
  await capture('reduced');
  await page.evaluate(() => {
    localStorage.setItem('lp_parent_settings', JSON.stringify({ session_limit_minutes: 0.05 }));
    localStorage.removeItem('lp_session_clock');
  });
  await page.reload();
  await ready();
  await page.tap('#play');
  await page.waitForTimeout(1700);
  await page.tap('#skip');
  await page.locator('#notice').waitFor();
  assert.equal(await page.innerText('#notice'), 'Time for a break');
  assert.ok(!(await page.isVisible('#again')));
  assert.deepEqual(errors, []);
  console.log(
    'PASS picker, persistence, touch, pause, boss, replay, portrait, reduced motion, parent break, local resources',
  );
} finally {
  await browser.close();
}
