// Records the front page clips from the running app. Usage: node scripts/record-clips.mjs http://localhost:3100
// Needs playwright-core, Chrome and ffmpeg, which the app itself does not.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright-core');
const url = process.argv[2] || 'http://localhost:3100', out = 'public/clips', tmp = '/tmp/clips';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1040, height: 650 }, deviceScaleFactor: 1.25 });
let frames = [], dir = '', n = 0, mx = 700, my = 420;
const shot = async (ms) => { const f = `${dir}/${String(n++).padStart(4, '0')}.png`; await p.screenshot({ path: f }); frames.push([f, ms]); };
const cursor = (x, y, down) => p.evaluate(([x, y, down]) => { let c = document.getElementById('cur'); if (!c) { c = document.createElement('div'); c.id = 'cur'; c.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M3 2v21l5.5-5 3.6 8.4 4-1.7-3.6-8.2H20z" fill="#1b1b22" stroke="#fff" stroke-width="2"/></svg>'; document.body.append(c); } c.style.cssText = `position:fixed;z-index:99;pointer-events:none;left:${x - 3}px;top:${y - 2}px;transform:scale(${down ? 0.8 : 1});transform-origin:3px 2px`; }, [x, y, down]);
const moveTo = async (x, y) => { const sx = mx, sy = my; for (let i = 1; i <= 7; i++) { const t = i / 7, e = t * t * (3 - 2 * t); await cursor(sx + (x - sx) * e, sy + (y - sy) * e); await shot(45); } mx = x; my = y; };
const scrollTo = async (loc, block = 'center') => { const to = await loc.evaluate((e, block) => { const r = e.getBoundingClientRect(), y = scrollY + (block === 'top' ? r.top - 90 : r.top + r.height / 2 - innerHeight / 2); return Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight)); }, block), from = await p.evaluate(() => scrollY); if (Math.abs(to - from) < 20) return; for (let i = 1; i <= 6; i++) { const t = i / 6; await p.evaluate((y) => window.scrollTo(0, y), from + (to - from) * t * t * (3 - 2 * t)); await shot(55); } };
const click = async (loc, hold = 500) => { const r = await loc.boundingBox(); if (r.y < 70 || r.y + r.height > 640) await scrollTo(loc); const q = await loc.boundingBox(); await moveTo(q.x + Math.min(q.width / 2, 120), q.y + q.height / 2); await cursor(mx, my, true); await shot(120); await loc.click(); await cursor(mx, my); await p.waitForTimeout(250); await shot(hold); };
const btn = (name) => p.getByRole('button', { name }).first();
const watch = async () => { for (let i = 0; i < 60; i++) { const s = await p.locator('.pill').first().textContent(); await cursor(mx, my); await shot(180); if (s !== 'Checking' && await p.locator('.stages').count()) break; await p.waitForTimeout(120); } };
const settle = async () => { await p.waitForFunction(() => document.querySelector('.stages') && document.querySelector('.pill')?.textContent !== 'Checking', null, { timeout: 60000 }); await p.waitForTimeout(300); };
const fill = async (key) => { await btn('Check a vendor').click(); await p.locator('.mock select').selectOption(key); await btn('Fill mock info').click(); await p.getByText('Mock details and documents added').waitFor(); await p.waitForTimeout(900); };
const start = async (name) => { dir = `${tmp}/${name}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); frames = []; n = 0; mx = 640; my = 420; await cursor(mx, my); };
const save = (name) => {
  writeFileSync(`${dir}/list.txt`, frames.map(([f, ms]) => `file '${f}'\nduration ${ms / 1000}`).join('\n') + `\nfile '${frames.at(-1)[0]}'\n`);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', 'fps=20,mpdecimate=hi=64:lo=64:frac=0,split[a][b];[a]palettegen=max_colors=96:stats_mode=full[c];[b][c]paletteuse=dither=none:diff_mode=rectangle', '-fps_mode', 'vfr', '-final_delay', '280', '-loop', '0', `${out}/${name}.gif`]);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', frames.at(-1)[0], '-vf', 'palettegen=max_colors=128', `${dir}/pal.png`]);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', frames.at(-1)[0], '-i', `${dir}/pal.png`, '-lavfi', 'paletteuse=dither=none', `${out}/${name}.png`]);
  console.log(name, frames.length, 'frames', (frames.reduce((s, f) => s + f[1], 0) / 1000).toFixed(1) + 's');
};
await p.goto(url + '/#dashboard'); await p.locator('.tiles').waitFor(); await btn('Reset demo').click(); await p.waitForTimeout(900);

await btn('Check a vendor').click(); await p.waitForTimeout(400); await start('clean'); await shot(700);
await click(btn('Fill mock info'), 100); await p.getByText('Mock details and documents added').waitFor(); await p.waitForTimeout(900); await cursor(mx, my); await shot(1000);
await click(p.getByRole('button', { name: 'Cheque', exact: true }), 100); await p.waitForTimeout(700); await shot(1100);
await click(btn('Check this vendor'), 100); await watch(); await shot(2600); save('clean');

await fill('3-personal-account'); await btn('Check this vendor').click(); await settle(); await start('asks'); await shot(1500);
await scrollTo(p.locator('.card.ask')); await shot(1500); await click(btn('Confirm'), 200); await btn('Use this limit').waitFor(); await scrollTo(p.locator('.card.ask')); await shot(1000);
await click(btn('Use this limit'), 100); await btn('Approve rule').waitFor(); await scrollTo(p.locator('.card.ask')); await shot(2200);
await click(btn('Approve rule'), 100); await p.waitForFunction(() => document.querySelector('.pill')?.textContent === 'Approved'); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await cursor(mx, my); await shot(2600); save('asks');

await btn('Dashboard').click(); await p.getByRole('button', { name: 'Green Valley' }).click(); await p.waitForTimeout(400); await start('change'); await shot(1100);
await click(btn('Add vendor reply'), 500); const words = 'We changed our bank branch.'; for (let i = 3; i <= words.length + 2; i += 3) { await p.locator('[name=message]').fill(words.slice(0, i)); await shot(90); } await shot(500);
await click(p.getByText('Correct the form details'), 200); const code = p.locator('#reply [name=ifsc]'); await scrollTo(code); await click(code, 200); await code.fill('TEST0000123'); await shot(900);
await click(btn('Save and check again'), 100); await watch(); await shot(2800); save('change');
await btn('Reset demo').click(); await p.waitForTimeout(900); await btn('Rulebook').click(); await p.waitForTimeout(500); await p.evaluate(() => window.scrollTo(0, 9999)); await start('rulebook'); await shot(1300);
await click(btn('Use a mock rulebook'), 100); await btn('Add 3 rules').waitFor(); await p.getByText('These 3 rules').waitFor(); await scrollTo(p.locator('.card.ask'), 'top'); await shot(3000);
await scrollTo(p.getByRole('heading', { name: 'Not added' }), 'top'); await shot(2800);
await click(btn('Add 3 rules'), 100); await p.locator('.note').waitFor(); await p.waitForTimeout(400); await scrollTo(p.locator('h2.big'), 'top'); await cursor(mx, my); await shot(2600); save('rulebook');
await b.close();
