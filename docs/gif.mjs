// Draws the moving picture of the README from the real page: node docs/gif.mjs   (needs Edge or Chrome, no AI)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const HERE = import.meta.dirname;
const BROWSER = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((b) => fs.existsSync(b));
const STEP = 110; // milliseconds between two frames
const ZOOM = 2;

// ---- The story: [seconds, what changes] ------------------------------------------------------------------------
const plan = (left) => ({ at: 1, windows: [{ name: '5時間', left, reset: 0 }] });
const goal = (a, b) => [{ name: '企画書', done: a }, { name: '試作', done: b }];
const work = (turn, model, next, place) => ({ status: '考え中', turn, model, next, doing: { place, text: '' } });
const hand = (turn, model, next, title) => ({ status: '受け渡し', turn, model, next, done: [{ turn, model, title }] });
const vote = (open, codex, gemini, claude) => ({ status: '投票', model: null, helpers: open ? {} : { Gemini: { place: '実験台', text: '' } }, vote: { turn: 9, open, over: open, result: '', ballots: { Codex: codex, Gemini: gemini, Claude: claude } } });
const STORY = [
  [2.4, { hasGoal: true, running: true, asks: [], helpers: {}, brains: { Codex: 'GPT-6.3 Astra', Gemini: 'Neon (High)', Claude: 'Opus 5.6' }, quota: { Codex: plan(62), Gemini: plan(81), Claude: plan(74) }, goal: goal(false, false), ...work(7, 'Codex', 'Gemini', '実験台') }],
  [4.6, hand(7, 'Codex', 'Gemini', '計算したら、前の人の案には穴があった')],
  [3.2, { goal: goal(true, false), ...work(8, 'Gemini', 'Claude', '望遠鏡') }],
  [4.8, hand(8, 'Gemini', 'Claude', '使った人の声では、最初の3分で迷っている')],
  [3.2, work(9, 'Claude', 'Codex', '机')],
  [1.8, { goal: goal(true, true), ...vote(false, { in: true }, { in: false }, { in: true }) }],
  [1.4, vote(false, { in: true }, { in: true }, { in: true })],
  [2.6, vote(true, { yes: true }, { yes: false }, { yes: true })],
  [2.6, { status: '休み', helpers: {}, model: null, running: false, ending: { done: true, text: '' } }],
];

// ---- The page, moved by hand instead of by the clock ---------------------------------------------------------------
const server = http.createServer((req, res) => (req.url === '/' ? res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(fs.readFileSync(path.join(HERE, '..', 'page.html'))) : res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')));
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hako-gif-'));
const child = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=900,700', `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
const portFile = path.join(profile, 'DevToolsActivePort');
for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100));
const [port] = fs.readFileSync(portFile, 'utf8').split('\n');
let page;
for (let i = 0; i < 50 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.startsWith('http://127')); await new Promise((r) => setTimeout(r, 100)); }
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done) => { socket.onopen = done; });
let id = 0;
const run = (expression) => new Promise((done, fail) => {
  const mine = ++id;
  const hear = ({ data }) => { const m = JSON.parse(data); if (m.id !== mine) return; socket.removeEventListener('message', hear); if (m.result?.exceptionDetails) fail(new Error(m.result.exceptionDetails.exception?.description)); else done(m.result.result.value); };
  socket.addEventListener('message', hear);
  socket.send(JSON.stringify({ id: mine, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
});
await new Promise((r) => setTimeout(r, 800));
await run(`window.requestAnimationFrame = () => 0; window.fetch = () => new Promise(() => {});
  canvas.width = VIEW.w; canvas.height = VIEW.h; g.imageSmoothingEnabled = false; g.setTransform(1, 0, 0, 1, -VIEW.x, -VIEW.y);
  var shades = new Map(), clockNow = 0;
  var look = () => { const d = new Uint32Array(g.getImageData(0, 0, VIEW.w, VIEW.h).data.buffer); let s = ''; for (const c of d) { if (!shades.has(c)) shades.set(c, shades.size); s += String.fromCharCode(48 + shades.get(c)); } return s; }; 0`);
const [width, height] = await run('[VIEW.w, VIEW.h]');
const frames = [];
let first = true;
for (const [seconds, change] of STORY) {
  await run(`state = { ...state, ...${JSON.stringify(change)} }; direct(); ${first ? 'for (const c of Object.values(cast)) [c.x, c.y] = c.goal;' : ''} 0`);
  first = false;
  for (let t = 0; t < seconds * 1000; t += STEP) frames.push(await run(`frame(clockNow += ${STEP}); look()`));
}
const shades = await run('[...shades.keys()]');
socket.close();
child.kill();
server.close();

// ---- GIF ----------------------------------------------------------------------------------------------------------
// The faint colours of shadows and sleep are many; the 255 most frequent stay, the others become the nearest of these.
const NONE = 255;
const rgb = (c) => [c & 255, (c >> 8) & 255, (c >> 16) & 255];
const often = new Map();
for (const f of frames) for (const c of f) { const i = c.charCodeAt(0) - 48; often.set(i, (often.get(i) ?? 0) + 1); }
const kept = [...often].sort((a, b) => b[1] - a[1]).slice(0, 255).map(([i]) => i);
const near = shades.map((c, i) => { if (kept.includes(i)) return kept.indexOf(i); const [r, g, b] = rgb(c); const far = kept.map((k) => { const [x, y, z] = rgb(shades[k]); return (x - r) ** 2 + (y - g) ** 2 + (z - b) ** 2; }); return far.indexOf(Math.min(...far)); });
const u16 = (n) => [n & 255, n >> 8];
const table = Array.from({ length: 256 }, (_, i) => rgb(shades[kept[i]] ?? 0)).flat();
function lzw(data) {
  const out = [];
  let [bits, held, size, next, book] = [0, 0, 9, 258, new Map()];
  const put = (code) => { held |= code << bits; bits += size; while (bits >= 8) { out.push(held & 255); held >>>= 8; bits -= 8; } };
  put(256);
  let word = data[0];
  for (let i = 1; i < data.length; i++) {
    const key = word * 256 + data[i];
    if (book.has(key)) { word = book.get(key); continue; }
    put(word);
    if (next < 4096) { book.set(key, next); if (next === 1 << size && size < 12) size++; next++; } else { put(256); [size, next, book] = [9, 258, new Map()]; }
    word = data[i];
  }
  put(word); put(257);
  if (bits) out.push(held & 255);
  return out;
}
const parts = [Buffer.from('GIF89a'), Buffer.from([...u16(width * ZOOM), ...u16(height * ZOOM), 0xf7, 0, 0, ...table, 0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0])];
let old = null;
const flush = [];
for (const text of frames) {
  const now = Uint8Array.from(text, (c) => near[c.charCodeAt(0) - 48]);
  if (old && now.every((v, i) => v === old[i])) { flush.at(-1).time += STEP; continue; }
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  now.forEach((v, i) => { if (old && v === old[i]) return; const [x, y] = [i % width, Math.floor(i / width)]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  const cut = [];
  for (let y = y0; y <= y1; y++) for (let a = 0; a < ZOOM; a++) for (let x = x0; x <= x1; x++) { const i = y * width + x; const v = old && now[i] === old[i] ? NONE : now[i]; for (let b = 0; b < ZOOM; b++) cut.push(v); }
  flush.push({ time: STEP, x: x0 * ZOOM, y: y0 * ZOOM, w: (x1 - x0 + 1) * ZOOM, h: (y1 - y0 + 1) * ZOOM, cut });
  old = now;
}
for (const { time, x, y, w, h, cut } of flush) {
  const code = lzw(cut);
  parts.push(Buffer.from([0x21, 0xf9, 4, 0b101, ...u16(Math.round(time / 10)), NONE, 0, 0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), 0, 8]));
  for (let i = 0; i < code.length; i += 255) { const block = code.slice(i, i + 255); parts.push(Buffer.from([block.length, ...block])); }
  parts.push(Buffer.from([0]));
}
parts.push(Buffer.from([0x3b]));
const file = path.join(HERE, 'diorama.gif');
fs.writeFileSync(file, Buffer.concat(parts));
console.log(`${file}: ${flush.length} pictures, ${shades.length} colours, ${Math.round(fs.statSync(file).size / 1024)} KB`);
setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the system cleans its temporary folder */ } }, 500);
