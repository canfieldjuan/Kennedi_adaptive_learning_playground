// Learning Runner v2 probes: one check per item of CONTRACT.md "Settling evidence".
// Run: NODE_PATH=<dir with playwright> node probe.js [outdir]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const URL = 'file://' + path.resolve(__dirname, 'index.html');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'playtest', 'learning-runner-v2'));
fs.mkdirSync(OUT, { recursive: true });
const out = {}; const fails = [];
const ok = (name, cond, info) => { out[name] = { pass: !!cond, info }; if (!cond) fails.push(name); };
const SIZES = { phone: { width: 390, height: 844 }, tabletPortrait: { width: 768, height: 1024 },
  tabletLandscape: { width: 1024, height: 768 }, desktop: { width: 1280, height: 720 } };

(async () => {
  const br = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const open = async (vp, seed = 7, init) => {
    const ctx = await br.newContext({ viewport: vp, hasTouch: false });
    if (init) await ctx.addInitScript(init);
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errors.push(String(e)));
    pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await pg.goto(URL + '?seed=' + seed); await pg.waitForTimeout(250);
    return pg;
  };
  // tap Play for real (unlocks sound), then hold the clock so the probe drives time
  const startHeld = async pg => {
    const vp = pg.viewportSize(); await pg.mouse.click(vp.width / 2, vp.height / 2);
    await pg.evaluate(() => { __game.hold = true; });
  };
  const toReady = pg => pg.evaluate(() => { const g = __game; g.untilStop();
    for (let i = 0; i < 60 * 30 && !(g.state.stop && g.state.stop.phase === 'ready'); i++) g.advance(1 / 60);
    return g.state; });

  // A. generator: 500 questions per ladder step
  let pg = await open(SIZES.desktop);
  const qa = await pg.evaluate(() => {
    const g = __game, bad = [], byStep = {};
    for (let st = 0; st < g.kinds.length; st++) {
      const qs = g.genQuestions(500, st, 1000 + st); let run = 1; const kinds = {};
      qs.forEach((q, i) => {
        kinds[q.kind] = (kinds[q.kind] || 0) + 1;
        const allowed = st === 0 ? ['pic'] : g.kinds.slice(0, st + 1);
        if (!allowed.includes(q.kind)) bad.push(['kind', st, i, q.kind]);
        if (q.choices.length !== 3 || new Set(q.choices.map(String)).size !== 3) bad.push(['distinct', st, i, q.choices]);
        if (q.choices.filter(c => c === q.answer).length !== 1 || q.choices[q.correctIdx] !== q.answer) bad.push(['one', st, i]);
        const pool = g.pool(q.kind); if (q.choices.some(c => !pool.includes(c))) bad.push(['pool', st, i, q.choices]);
        for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++)
          if (g.lookalike(String(q.choices[a]), String(q.choices[b]))) bad.push(['lookalike', st, i, q.choices]);
        if (i > 0 && qs[i - 1].correctIdx === q.correctIdx) run++; else run = 1;
        if (run >= 3) bad.push(['lane3', st, i]);
        if (i > 0 && qs[i - 1].kind === q.kind && qs[i - 1].answer === q.answer) bad.push(['sameTwice', st, i]);
      });
      byStep[st] = { kinds, newKindShare: (kinds[g.kinds[st]] || 0) / 500, lanes: [0, 1, 2].map(l => qs.filter(q => q.correctIdx === l).length) };
    }
    const ladder = [0, 4, 5, 9, 10, 15, 20, 25, 30, 34, 35, 60].map(n => { g.setRight(n); return [n, g.state.step]; });
    g.setRight(0);
    return { badCount: bad.length, bad: bad.slice(0, 8), byStep, ladder };
  });
  ok('A_generator_500_per_step', qa.badCount === 0 && Object.values(qa.byStep).every((s, i) => i === 0 || s.newKindShare >= 0.5), qa);
  ok('A_ladder_by_right_answers', JSON.stringify(qa.ladder) === JSON.stringify([[0, 0], [4, 0], [5, 1], [9, 1], [10, 2], [15, 3], [20, 4], [25, 5], [30, 6], [34, 6], [35, 6], [60, 6]]), qa.ladder);

  // A2. ladder in play: 5 right answers -> celebration, "five" line, next kind introduced
  const lad = await pg.evaluate(() => {
    const g = __game; g.start(); g.hold = true; g.autopilot = 'right';
    const kinds = [];
    for (let i = 0; i < 60 * 200 && g.state.right < 11; i++) { g.advance(1 / 60); const s = g.state; if (s.stop && s.stop.phase === 'ready' && kinds[kinds.length - 1] !== s.stop.q.answer + s.right) kinds.push(s.stop.q.answer + s.right); }
    const prompts = g.events.filter(e => e.kind === 'prompt').map(e => e.keys.join('+'));
    return { right: g.state.right, step: g.state.step, stars: g.state.stars, prompts, said: g.said.slice(), stops: g.events.filter(e => e.kind === 'stop').map(e => e.qkind) };
  });
  ok('A2_ladder_in_play', lad.right >= 11 && lad.step === 2 && lad.said.filter(s => s.endsWith('+five')).length === 2
    && lad.prompts[0].startsWith('intro.pic+') && lad.prompts.some(p => p.startsWith('intro.color+'))
    && lad.stops.slice(0, 5).every(k => k === 'pic'), { right: lad.right, step: lad.step, stops: lad.stops, prompts: lad.prompts.slice(0, 8), fives: lad.said.filter(s => s.endsWith('+five')) });
  await pg.close();

  // B. stop and wait 60 s with no input
  pg = await open(SIZES.tabletLandscape);
  await startHeld(pg);
  const wait = await pg.evaluate(() => {
    const g = __game; g.autopilot = 'idle'; g.untilStop();
    for (let i = 0; i < 60 * 10 && !(g.state.stop && g.state.stop.phase === 'ready'); i++) g.advance(1 / 60);
    const s0 = g.state, z0 = s0.objs.map(o => o.z.toFixed(3)).join();
    let maxSpeed = 0, maxDrift = 0, minStars = s0.stars;
    // let the first prompt finish, then 60 s of nothing
    const evStart = g.events.length;
    for (let i = 0; i < 60 * 63; i++) { g.advance(1 / 60); const s = g.state; maxSpeed = Math.max(maxSpeed, s.speed); maxDrift = Math.max(maxDrift, Math.abs(s.dist - s0.dist)); minStars = Math.min(minStars, s.stars); }
    const s1 = g.state, ev = g.events.slice(evStart);
    return { phase0: s0.stop.phase, phase1: s1.stop && s1.stop.phase, state: s1.state, gameOver: s1.gameOver, stars0: s0.stars, stars1: s1.stars, minStars,
      maxSpeed, maxDrift, objsStill: z0 === s1.objs.map(o => o.z.toFixed(3)).join(),
      repeats: ev.filter(e => e.kind === 'repeat').map(e => +e.waitT.toFixed(2)), hints: ev.filter(e => e.kind === 'hint').map(e => +e.waitT.toFixed(2)), hint: s1.stop.hint, waitT: s1.stop.waitT };
  });
  const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05);
  ok('B_stop_and_wait_60s', wait.phase1 === 'ready' && wait.state === 'run' && !wait.gameOver && wait.stars1 === wait.stars0 && wait.minStars === wait.stars0
    && wait.maxSpeed < 0.06 && wait.maxDrift < 0.05 && wait.objsStill && near(wait.repeats, [8, 20, 32, 44, 56]) && near(wait.hints, [16]) && wait.hint, wait);
  await pg.screenshot({ path: path.join(OUT, 'wait-hint-glow-tablet-landscape.png') });
  await pg.close();

  // C. tap on each wall at four sizes; wall size; nothing overlaps the walls
  for (const [name, vp] of Object.entries(SIZES)) {
    pg = await open(vp, 11);
    await startHeld(pg);
    const res = { picks: [], sizes: null, overlaps: [] };
    for (let i = 0; i < 3; i++) {
      const s = await toReady(pg);
      const R = s.stop.rects[i], W = vp.width, H = vp.height;
      if (i === 0) {
        res.sizes = s.stop.rects.map(r => ({ wPct: +(r.w / W * 100).toFixed(1), hPct: +(r.h / H * 100).toFixed(1), inside: r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H }));
        // buttons, speaker and HUD panel must not sit on a wall
        const btnR = Math.max(42, Math.min(56, Math.min(W, H) * 0.065)), m = 14;
        const circles = [[m + btnR, H - m - btnR, btnR], [W - m - btnR, H - m - btnR, btnR], [W - m - btnR, H - m - 3 * btnR - 12, btnR], [W - 52, 52, 40]];
        for (const r of s.stop.rects) {
          for (const [cx, cy, cr] of circles) { const nx = Math.max(r.x, Math.min(cx, r.x + r.w)), ny = Math.max(r.y, Math.min(cy, r.y + r.h)); if (Math.hypot(cx - nx, cy - ny) < cr) res.overlaps.push(['button', cx, cy]); }
          const pw = W < 900 ? 120 : 170; if (r.y < 96 && r.x < 12 + pw) res.overlaps.push(['panel']);
        }
      }
      // tap near a corner of wall i: the whole wall is the target
      await pg.mouse.click(R.x + R.w * 0.12, R.y + R.h * 0.88);
      const after = await pg.evaluate(() => { const g = __game, e = g.events.filter(e => e.kind === 'pick').pop(); g.advance(0.6); return { pick: e && e.i, phase: g.state.stop && g.state.stop.phase, lanes: g.state.stop && g.state.stop.lanes }; });
      res.picks.push({ tapped: i, picked: after.pick, right: s.stop.q.correctIdx === i });
      // finish this stop with the right wall
      // finish this stop with a real tap on the right wall
      const st = await pg.evaluate(() => { const g = __game; for (let k = 0; k < 120 && g.state.stop && g.state.stop.phase !== 'ready'; k++) g.advance(1 / 60); return g.state.stop; });
      if (st) {
        const C = st.rects[st.q.correctIdx], s0 = await pg.evaluate(() => __game.state.stars);
        await pg.mouse.click(C.x + C.w * 0.85, C.y + C.h * 0.15);
        const fin = await pg.evaluate(() => { const g = __game; g.advance(0.6); return { lane: g.state.stop && g.state.stop.lanes, stars: g.state.stars }; });
        res.rightTaps = (res.rightTaps || []).concat([{ ok: fin.stars === s0 + 1 && fin.lane[st.q.correctIdx] === 'gone' }]);
      }
      await pg.evaluate(() => __game.advance(2));
    }
    ok(`C_tap_walls_${name}`, res.picks.every(p => p.picked === p.tapped) && (res.rightTaps || []).length >= 1 && res.rightTaps.every(r => r.ok) && res.sizes.every(z => z.wPct >= 28 && z.hPct >= 30 && z.inside) && res.overlaps.length === 0, res);
    const s = await toReady(pg); await pg.waitForTimeout(120);
    await pg.screenshot({ path: path.join(OUT, `stop-${name}.png`) });
    await pg.close();
  }

  // C2. rotation mid-question: walls re-fit and stay tappable
  pg = await open(SIZES.tabletPortrait, 5);
  await startHeld(pg);
  await toReady(pg);
  await pg.setViewportSize(SIZES.tabletLandscape); await pg.waitForTimeout(150);
  const rot = await pg.evaluate(() => __game.state.stop.rects);
  const tgt = rot[2]; await pg.mouse.click(tgt.x + tgt.w / 2, tgt.y + tgt.h / 2);
  const rotPick = await pg.evaluate(() => { const e = __game.events.filter(e => e.kind === 'pick').pop(); return e && e.i; });
  ok('C2_rotate_mid_question', rotPick === 2 && rot.every(r => r.w >= 0.28 * 1024 && r.h >= 0.3 * 768 && r.x >= 0 && r.x + r.w <= 1024 && r.y + r.h <= 768), { rotPick, rot });
  await pg.close();

  // D. wrong pick: bounce, dimmed wall can't be re-picked, stars unchanged, correction, right pick works
  pg = await open(SIZES.tabletLandscape, 3);
  await startHeld(pg);
  // earn some stars first (running + one right answer) so a lost star would show
  await pg.evaluate(() => { const g = __game; g.autopilot = 'right'; for (let i = 0; i < 60 * 12 && !(g.state.stars >= 3 && !g.state.stop); i++) g.advance(1 / 60); g.autopilot = null; });
  await toReady(pg);
  const wr = await pg.evaluate(() => {
    const g = __game, s0 = g.state, q = s0.stop.q, w = [0, 1, 2].find(i => i !== q.correctIdx);
    g.choose(w); g.advance(0.5);                       // runs into it, bounces
    const s1 = g.state;
    const duringBounce = g.choose(q.correctIdx);        // ignored during bounce
    const r = s1.stop.rects[q.correctIdx];
    g.advance(0.7);
    const again = g.choose(w);                          // the dimmed wall can't be picked again
    const s2 = g.state;
    const said = g.said.slice(-2);
    const right = g.choose(q.correctIdx); g.advance(0.6); const s3 = g.state;
    return { w, correct: q.correctIdx, answer: q.answer, wrongVal: q.choices[w], kind: q.kind, phase1: s1.stop.phase, lanes1: s1.stop.lanes,
      duringBounce, again, phase2: s2.stop.phase, lanes2: s2.stop.lanes, stars0: s0.stars, stars1: s1.stars, stars2: s2.stars, stars3: s3.stars, said, right,
      wrongs: s3.wrongs, ev: g.events.filter(e => e.kind === 'wrong').pop() };
  });
  const grp = k => k.startsWith('dots') ? 'dots' : k;
  ok('D_wrong_pick', wr.phase1 === 'bounce' && wr.lanes1[wr.w] === 'out' && wr.duringBounce === false && wr.again === false && wr.phase2 === 'ready'
    && wr.lanes2[wr.w] === 'out' && wr.stars0 > 0 && wr.stars1 === wr.stars0 && wr.stars2 === wr.stars0 && wr.right === true && wr.stars3 === wr.stars0 + 1 && wr.wrongs === 1
    && wr.ev.keys[0] === `that.${grp(wr.kind)}.${wr.wrongVal}` && wr.ev.keys[1] === `find.${grp(wr.kind)}.${wr.answer}`, wr);
  await pg.close();

  // E. every line has a clip; the game speaks from clips with device voices removed
  pg = await open(SIZES.tabletLandscape, 9, () => { try { delete window.speechSynthesis; Object.defineProperty(window, 'speechSynthesis', { value: undefined }); } catch (e) {} });
  const vc = await pg.evaluate(async () => {
    const g = __game, keys = g.lineKeys(), clips = new Set(g.clipKeys());
    const noLine = keys.filter(k => !(k in g.lines)), noClip = keys.filter(k => !clips.has(k));
    const unused = Object.keys(g.lines).filter(k => !keys.includes(k));
    const durs = keys.filter(k => clips.has(k)).map(k => [k, g.clipDur(k)]);
    return { lines: Object.keys(g.lines).length, keys: keys.length, clips: clips.size, noLine, noClip, unused, minDur: Math.min(...durs.map(d => d[1])), maxDur: Math.max(...durs.map(d => d[1])), deviceSpeech: typeof window.speechSynthesis };
  });
  await startHeld(pg);
  const dec = await pg.evaluate(() => __game.decodeAll());
  await pg.evaluate(() => { const g = __game; g.untilStop(); for (let i = 0; i < 60 * 3; i++) g.advance(1 / 60); });
  await pg.waitForTimeout(400);
  const spoke = await pg.evaluate(() => ({ log: __game.voiceLog.slice(-4), sources: __game.voiceSources, audio: __game.audioState }));
  ok('E_every_line_has_a_clip', vc.noLine.length === 0 && vc.noClip.length === 0 && vc.unused.length === 0 && vc.clips === vc.keys && dec.decoded === vc.clips && dec.failed.length === 0 && vc.minDur > 0.4 && vc.maxDur < 6, { ...vc, dec });
  ok('E_speaks_without_device_voices', vc.deviceSpeech === 'undefined' && spoke.log.length > 0 && spoke.log.every(l => l.via === 'clip') && spoke.sources > 0 && spoke.audio === 'running', spoke);
  // clip text matches its line (no stale clip)
  const stale = await pg.evaluate(() => { const v = JSON.parse(document.getElementById('voice').textContent); return Object.keys(v).filter(k => v[k].t !== __game.lines[k]); });
  ok('E_clips_match_line_text', stale.length === 0, stale);
  await pg.close();

  // F. running: stars by steering, one-lane blocks never near a stop, bumps cost nothing
  pg = await open(SIZES.desktop, 21);
  const run = await pg.evaluate(() => {
    const g = __game; g.start(); g.hold = true; g.setRight(10); g.autopilot = 'right';
    let lastStars = g.state.stars, starDrops = 0, nearAtStop = [], blocksSeen = new Set(), stops = 0, wasStop = false, spawnedDuringStop = 0, nLog = g.spawnLog.length;
    for (let i = 0; i < 60 * 240; i++) {
      g.advance(1 / 60); const s = g.state;
      if (s.stars < lastStars) starDrops++; lastStars = s.stars;
      if (s.stop && !wasStop) { stops++; const nb = s.objs.filter(o => o.type === 'block' && !o.resolved && o.z > -1); if (nb.length) nearAtStop.push(nb.map(o => o.z)); }
      if (s.stop && wasStop) spawnedDuringStop += g.spawnLog.slice(nLog).filter(e => e.kind === 'block').length;
      nLog = g.spawnLog.length; wasStop = !!s.stop;
      s.objs.filter(o => o.type === 'block').forEach(o => blocksSeen.add(o.lane));
    }
    const steerStars = g.state.stars - g.state.right + 10; // stars from running (right answers add 1 each; setRight changed count only)
    const blockLog = g.spawnLog.filter(e => e.kind === 'block');
    // "none just before a stop": every block passed her at least 8 track units (~1 s) before each stop began
    const stopsAt = g.spawnLog.filter(e => e.kind === 'stop').map(e => e.at);
    const justBefore = stopsAt.flatMap(sa => blockLog.filter(b => b.at > sa - 8 && b.at <= sa).map(b => +(sa - b.at).toFixed(2)));
    return { stars: g.state.stars, right: g.state.right, starDrops, nearAtStop, justBefore, spawnedDuringStop, stops, blocks: blockLog.length, blockLanes: [...blocksSeen], oneLane: blockLog.every(b => [-1, 0, 1].includes(b.lane)), state: g.state.state, steerStars };
  });
  ok('F_running_stars_and_blocks', run.starDrops === 0 && run.nearAtStop.length === 0 && run.justBefore.length === 0 && run.spawnedDuringStop === 0 && run.blocks > 0 && run.oneLane && run.stops > 5 && run.steerStars > 20 && run.state === 'run', run);
  const bump = await pg.evaluate(() => {
    const g = __game; g.autopilot = 'bump'; const s0 = g.state; let minStars = s0.stars, minSpeed = 99, sawSlow = false;
    for (let i = 0; i < 60 * 90 && g.state.bumps === s0.bumps; i++) { g.advance(1 / 60); minStars = Math.min(minStars, g.state.stars); }
    const sb = g.state; const sp0 = sb.speed, slow0 = sb.slowT;
    for (let i = 0; i < 60 * 0.8; i++) { g.advance(1 / 60); minSpeed = Math.min(minSpeed, g.state.speed); minStars = Math.min(minStars, g.state.stars); }
    for (let i = 0; i < 60 * 0.25; i++) g.advance(1 / 60);
    const slow1 = g.state.slowT;
    return { bumps: g.state.bumps - s0.bumps, starsBefore: s0.stars, minStars, speedAtBump: sp0, minSpeed, slowAtBump: slow0, slowAfter1s: slow1, state: g.state.state };
  });
  ok('F_bump_costs_nothing', bump.bumps >= 1 && bump.minStars >= bump.starsBefore && bump.minSpeed < 6 && Math.abs(bump.slowAtBump - 1) < 0.02 && bump.slowAfter1s === 0 && bump.state === 'run', bump);
  await pg.close();

  // G. hidden tab pauses; coming back does not skip time
  pg = await open(SIZES.desktop, 4);
  await pg.mouse.click(640, 360); await pg.waitForTimeout(300);
  const hid = await pg.evaluate(async () => {
    const g = __game, t0 = g.state.t;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 1000)); const t1 = g.state.t;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 300)); const t2 = g.state.t;
    return { pausedAdvance: t1 - t0, resumedAdvance: t2 - t1 };
  });
  ok('G_hidden_tab_pauses', hid.pausedAdvance < 0.05 && hid.resumedAdvance > 0.1 && hid.resumedAdvance < 0.5, hid);
  await pg.close();

  // H. screenshots of each question kind at tablet size, plus running with blocks
  for (const [name, vp] of [['tabletPortrait', SIZES.tabletPortrait], ['tabletLandscape', SIZES.tabletLandscape]]) {
    pg = await open(vp, 13);
    await startHeld(pg);
    for (const kind of ['pic', 'color', 'shape', 'dots3', 'letter', 'dots5', 'num']) {
      await pg.evaluate(k => { __game.forceKind = k; }, kind);
      await toReady(pg); await pg.evaluate(() => __game.advance(0.4)); await pg.waitForTimeout(120);
      await pg.screenshot({ path: path.join(OUT, `kind-${kind}-${name}.png`) });
      await pg.evaluate(() => { const g = __game; g.choose(g.state.stop.q.correctIdx); g.advance(2.2); });
    }
    await pg.close();
  }
  pg = await open(SIZES.tabletLandscape, 17);
  await startHeld(pg);
  await pg.evaluate(() => { const g = __game; g.setRight(12); g.autopilot = 'right'; for (let i = 0; i < 60 * 40; i++) { g.advance(1 / 60); const s = g.state; if (!s.stop && s.objs.some(o => o.type === 'block' && o.z > 4 && o.z < 14)) break; } });
  await pg.waitForTimeout(120);
  await pg.screenshot({ path: path.join(OUT, 'running-block-tablet-landscape.png') });
  await pg.close();

  ok('Z_no_page_errors', errors.length === 0, errors.slice(0, 5));
  await br.close();
  fs.writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.pass]))));
  console.log(fails.length ? 'FAIL: ' + fails.join(', ') : `PASS ${Object.keys(out).length}/${Object.keys(out).length}`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
