// The diorama: one small web server on this computer for all folders, and pictures of it for those who cannot open it.
import { execFile, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ai, needed, old } from './ais.mjs';
import { clean, throwAway } from './copy.mjs';
import { P, REST, live, picture, running, show } from './live.mjs';
import { COPIES, LOCAL, TOOL, known, lines, load, problems, save, short } from './project.mjs';

const PORTS = [4321, 4322, 4323];
const PAGE = path.join(TOOL, 'page.html');
const HAKO = path.join(TOOL, 'hako.mjs');
const PROGRAM = [HAKO, ...fs.readdirSync(path.join(TOOL, 'lib')).map((f) => path.join(TOOL, 'lib', f))];
const version = () => Math.max(...PROGRAM.map((f) => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0));

// Starts this program again for a folder, on its own, so that it goes on when the window it was started from is closed.
export function away(root, ...list) {
  fs.mkdirSync(COPIES, { recursive: true });
  const noise = fs.openSync(path.join(COPIES, 'log.txt'), 'a');
  spawn(process.execPath, [HAKO, ...list], { cwd: root, detached: true, stdio: ['ignore', noise, noise], windowsHide: true, env: { ...process.env, HAKO_FRESH: '' } }).unref();
  fs.closeSync(noise);
}

let list = { at: 0, projects: [] };
const projects = () => {
  if (Date.now() - list.at > 3000) list = { at: Date.now(), projects: known() };
  return list.projects;
};
const wanted = (id) => projects().find((p) => p.id === id) ?? projects().find((p) => running(p)) ?? projects()[0];
const state = (id) => {
  const project = wanted(id);
  if (!project) return { hasGoal: false, projects: [] };
  const seen = picture(project);
  // With what each of them needs before it starts a turn, and whether that is too long ago to be believed, so that the page can say why
  // somebody sleeps.
  const quota = Object.fromEntries(Object.entries(seen.quota).map(([m, q]) => [m, { ...q, old: old(m), windows: q.windows.map((w) => ({ ...w, need: needed(m, w.name) })) }]));
  const goal = seen.goal.map((x) => ({ file: project.goal.products.find((p) => p.name === x.name)?.file, ...x }));
  return { ...seen, goal, quota, projects: projects().map((p) => ({ id: p.id, name: p.name, running: running(p) })) };
};

// Opens a file or an address with whatever this computer uses for it.
function openIt(target) {
  const [file, ...rest] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler'] : [process.platform === 'darwin' ? 'open' : 'xdg-open'];
  spawn(file, [...rest, target], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}
// PowerShell ends a text at curly quotes as well.
export const quoted = (text) => `'${text.replace(/['‘’‚‛]/g, '$&$&')}'`;
// A small notice of this computer itself; nothing leaves it. Only for the three things worth getting up for: it is finished, there is
// a question, or nobody can go on.
export function tellPerson(text) {
  console.log(`【お知らせ】${text}`);
  if (process.env.HAKO_QUIET) return;
  const body = short(text, 200);
  const [file, list] = process.platform === 'win32'
    ? ['powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true; $n.ShowBalloonTip(15000, ${quoted(`${P.name}の箱庭`)}, ${quoted(body)}, 'Info'); Start-Sleep 16; $n.Dispose()`, 'utf16le').toString('base64')]]
    : process.platform === 'darwin' ? ['osascript', ['-e', `display notification ${JSON.stringify(body)} with title "箱庭"`]] : ['notify-send', ['箱庭', body]];
  spawn(file, list, { stdio: 'ignore', windowsHide: true, detached: true }).on('error', () => {}).unref();
}

// Every button. A returned text says why it was not done.
const LONGEST_GOAL = 60000;
let wish = { id: '', at: 0 }; // the folder an open page should turn to
const POSTS = {
  '/look': (project) => { wish = { id: project.id, at: Date.now() }; },
  '/stop': (project) => save(project.stop, ''),
  '/goon': (project) => fs.rmSync(project.stop, { force: true }),
  '/start'(project) {
    const [why] = problems(project);
    if (!why && !running(project)) away(project.root);
    return why;
  },
  // `was`: the goal as it stood when the writing began. If another one is there now, neither of the two is lost.
  '/goal'(project, { text, was }) {
    if (String(text).length > LONGEST_GOAL) return `長すぎるので、保存していません（${String(text).length}字。${LONGEST_GOAL}字まで）`;
    if (was !== undefined && load(project.goalFile) !== String(was).replaceAll('\r\n', '\n')) return '書いている間に、ゴールがほかの所で変わりました。まだ保存していません。書いた文を写してから、「ゴール」を開き直してください';
    return save(project.goalFile, clean(String(text).replaceAll('\r\n', '\n')));
  },
  // What was made is opened by the computer itself, not inside this page: a page written by an AI must not get at these buttons.
  '/open'(project, { text }) {
    const file = project.goal.products.find((p) => p.file === text)?.file;
    const at = file && path.join(project.root, file);
    if (!at || !fs.existsSync(at)) return 'まだありません';
    return openIt(at);
  },
  '/say'(project, { text, about }) {
    const [said, question] = [short(text, 1000), short(about, 400)];
    if (question && !lines(project.asks).some((l) => short(l, 400) === question)) return 'その質問には、もう答えがあります。言い足したい時は「ひとこと言う」でどうぞ';
    save(project.notes, `${load(project.notes)}- ${question ? `「${question}」への答え：` : ''}${said}\n`);
    if (question) save(project.asks, lines(project.asks).filter((l) => short(l, 400) !== question).map((l) => `- ${l}\n`).join(''));
  },
};
// A private tunnel (VS Code's port forwarding) calls itself localhost, with or without a port, or by its own name. Nobody else can
// point a name that ends like this at a computer.
const TUNNEL = /^[\w.-]+\.devtunnels\.ms(:443)?$/;
// A request that goes wrong is told so; the page stays for all the others.
const safely = (res, work) => { try { return work(); } catch (error) { console.error(error); if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(`うまくいきませんでした（${short(error.message, 120)}）`); } };
function answer(req, res, source) {
  const host = `127.0.0.1:${req.socket.localPort}`;
  const url = new URL(req.url, `http://${host}`);
  const send = (code, type, body) => res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' }).end(body);
  // Only this page may read or say anything: not other sites, not even one that points its own name at this computer.
  if (![host, host.replace('127.0.0.1', 'localhost'), 'localhost'].includes(req.headers.host) && !TUNNEL.test(req.headers.host ?? '')) return send(403, 'text/plain', '');
  const id = url.searchParams.get('p') ?? '';
  if (req.method === 'POST') {
    // No other site can send this header without asking first, and nobody here says yes.
    const from = req.headers.origin ?? '';
    const own = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(from) || (from.startsWith('https://') && TUNNEL.test(from.slice(8)) && req.headers['sec-fetch-site'] === 'same-origin');
    if (req.headers['x-hako'] !== 'yes' || !own) return send(403, 'text/plain', '');
    const project = projects().find((p) => p.id === id);
    if (!POSTS[url.pathname] || !project) return send(404, 'text/plain', '');
    let body = '';
    req.setEncoding('utf8').on('data', (part) => { if (body.length < 2000000) body += part; });
    req.on('end', () => safely(res, () => {
      let said = {};
      try { said = JSON.parse(body || '{}'); } catch { return send(400, 'text/plain', ''); }
      if (/say|goal/.test(url.pathname) && !String(said.text ?? '').trim()) return send(400, 'text/plain', '何も書かれていません');
      const why = POSTS[url.pathname](project, said);
      return why ? send(409, 'text/plain', why) : send(200, 'text/plain', short(said.text ?? '', 1000));
    }));
    return undefined;
  }
  if (url.pathname === '/') return send(200, 'text/html', load(PAGE));
  if (url.pathname === '/state') return send(200, 'application/json', JSON.stringify(source(id, url.searchParams.has('page'))));
  const project = wanted(id);
  if (url.pathname === '/goal') return send(200, 'text/plain', project ? load(project.goalFile) : '');
  if (url.pathname === '/made') { // read in the page itself, so that it can be read on a phone as well
    const file = project?.goal.products.find((p) => p.file === url.searchParams.get('file') && /\.(md|txt)$/i.test(p.file))?.file;
    return send(200, 'text/plain', file ? load(path.join(project.root, file), '（まだありません）') : '（見つかりません）');
  }
  if (url.pathname === '/report') {
    const name = path.basename(url.searchParams.get('name') ?? '');
    const at = project && [project.records, path.join(project.records, '昔'), project.answers].map((d) => path.join(d, name)).find((f) => name && fs.existsSync(f));
    return send(200, 'text/plain', at ? load(at) : '（見つかりません）');
  }
  return send(404, 'text/plain', '');
}
const listen = (port, source) => new Promise((done) => {
  const server = http.createServer((req, res) => { server.last = Date.now(); safely(res, () => answer(req, res, source)); });
  server.on('error', () => done(null));
  server.listen(port, '127.0.0.1', () => done(server));
});

const askPort = (port) => fetch(`http://127.0.0.1:${port}/state`, { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).catch(() => null);
// Where this diorama is open already (a test has its own), and whether somebody is looking at it.
async function find() {
  for (const port of PORTS) {
    const open = await askPort(port);
    if (open?.home === LOCAL) return { port, ...open };
  }
  return null;
}

// The server runs as a program of its own, so the diorama can still be read when a relay is over. It leaves when nobody looks for
// half an hour, and starts anew when the program has changed.
export async function view(before) {
  const born = version();
  const open = await find();
  if (open) return console.log(`箱庭：http://127.0.0.1:${open.port}（もう開いています）`);
  let [looked, asked, shown] = [0, 0, null];
  // What is left is asked again while somebody looks and no relay does it.
  const ask = () => { if (process.env.HAKO_QUIET || Date.now() - asked < 10 * 60000 || projects().some((p) => running(p))) return; asked = Date.now(); ai.askAll(); };
  const settle = async (port, source) => { // the one before may still be leaving this address, and a page that is open knows no other
    for (let i = 0; ; i++) {
      const server = await listen(port, source);
      if (server || i === 12 || await askPort(port)) return server;
      await new Promise((r) => setTimeout(r, 300));
    }
  };
  // The page that is open already knows only the address of the one before.
  for (const port of new Set([...PORTS.filter((p) => p === before), ...PORTS])) {
    const server = await settle(port, (id, page) => {
      if (page) { looked = Date.now(); shown = wanted(id)?.id; ask(); }
      const turn = Date.now() - wish.at < 5000 && wish.id !== id ? { go: wish.id } : {};
      return { ...state(id), ...turn, home: LOCAL, page: fs.statSync(PAGE).mtimeMs, watched: Date.now() - looked < 5000, shown };
    });
    if (!server) continue;
    server.last = Date.now();
    console.log(`箱庭：http://127.0.0.1:${port}`);
    setInterval(() => {
      if (Date.now() - server.last > 30 * 60000) process.exit();
      if (version() === born || PROGRAM.some((f) => spawnSync(process.execPath, ['--check', f], { windowsHide: true }).status !== 0)) return;
      server.close();
      server.closeAllConnections();
      away(TOOL, '--view', String(port));
      setTimeout(() => process.exit(), 300);
    }, 3000);
    ai.findThem();
    ask();
    return undefined;
  }
  return console.log('箱庭を開けませんでした（使える番号がありません）。');
}

// Opens it in the browser, unless somebody is looking at it already. `polite`: nobody has asked to see it, so a page that shows another
// folder at work stays there.
export async function openPage(project, polite = false) {
  let open = await find();
  if (!open) away(project?.root ?? TOOL, '--view');
  for (let i = 0; i < 20 && !open; i++) { await new Promise((r) => setTimeout(r, 400)); open = await find(); }
  if (!open) return console.log('箱庭を開けませんでした。');
  const base = `http://127.0.0.1:${open.port}`;
  const url = `${base}/${project ? `?p=${project.id}` : ''}`;
  console.log(`箱庭：${url}`);
  // A page that is open already turns to this folder by itself.
  const busy = polite && open.shown !== project?.id && projects().some((p) => p.id === open.shown && running(p));
  if (open.watched) { if (project && !busy) await fetch(`${base}/look?p=${project.id}`, { method: 'POST', headers: { 'x-hako': 'yes', origin: base }, body: '{}' }).catch(() => {}); return undefined; }
  if (!process.env.HAKO_QUIET) openIt(url);
  return undefined;
}

// ---- Pictures and a rehearsal (no AI) ----------------------------------------------------------------------------------

const BROWSERS = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
const browser = () => BROWSERS.find((b) => fs.existsSync(b));
async function shoot(url, file, [width, height], more = []) {
  fs.mkdirSync(COPIES, { recursive: true });
  const profile = fs.mkdtempSync(path.join(COPIES, 'shot-'));
  await new Promise((done) => {
    execFile(browser(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--run-all-compositor-stages-before-draw', `--user-data-dir=${profile}`, '--virtual-time-budget=2500', `--window-size=${width},${height}`, `--screenshot=${file}`, ...more, url], { timeout: 40000, windowsHide: true }, done);
  });
  throwAway(profile);
  return fs.existsSync(file) ? file : null;
}
// Pages among the wanted things are photographed, so that whoever goes on can see what the others have made. The page is an AI's work:
// it runs without any network. A goal may ask for more scenes: （写真 #start #end） opens the page at these addresses.
export async function photograph(folder) {
  const pages = P.goal.products.filter((p) => /\.html?$/i.test(p.file) && fs.existsSync(path.join(P.root, p.file)));
  if (!pages.length || !browser()) return [];
  fs.mkdirSync(folder, { recursive: true });
  const jobs = pages.flatMap((p) => ['', ...p.scenes].slice(0, 12).map((scene) => ({ url: `${pathToFileURL(path.join(P.root, p.file)).href}${encodeURI(scene)}`, file: path.join(folder, `${`${p.name}${scene.replace(/^#/, '_')}`.replace(/[^\p{L}\p{N}_ -]/gu, '')}.png`) })));
  const shots = [];
  while (jobs.length) shots.push(...await Promise.all(jobs.splice(0, 6).map(({ url, file }) => shoot(url, file, [1280, 720], ['--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=127.0.0.1:9']))));
  return shots.filter(Boolean);
}
function scenes() {
  const hour = 3600000;
  const base = { ...live, ...REST, id: 'x', project: 'ためしのゲーム', projects: [{ id: 'x', name: 'ためしのゲーム', running: true }, { id: 'y', name: '研究の下書き', running: false }], hasGoal: true, running: true,
    turn: 5, since: Date.now() - 7 * 60000, trouble: [], ending: null, vote: null, asks: ['試合の画面を、横から見る形にしてよいですか？'], decided: ['負けた敵だけが宿敵として残る'],
    done: [{ turn: 3, model: 'Claude', name: 'x', title: '最初の1試合を、そのまま説明の代わりにする' }, { turn: 4, model: 'Codex', name: 'x', title: '練習相手は「次の敵に似た子」を選ぶ遊びにする' }],
    goal: [{ name: '企画書', file: '企画書.md', done: true }, { name: '試作', file: 'game.html', done: false }], brains: { Codex: 'GPT-6.3 Astra', Gemini: 'Neon (High)', Claude: 'Opus 5.6' },
    quota: Object.fromEntries([['Codex', 62, 90], ['Gemini', 71, 74], ['Claude', 18, 55]].map(([m, a, b]) => [m, { at: Date.now(), windows: [{ name: '5時間', left: a, reset: Date.now() + hour }, { name: '週', left: b, reset: Date.now() + 90 * hour }] }])) };
  const both = base.goal.map((x) => ({ ...x, done: true }));
  return [
    ['1_仕事中', 1100, 800, { ...base, status: '考え中', model: 'Gemini', next: 'Claude', kind: '視野を広げる回', doing: { place: '望遠鏡', text: '「自動で戦うゲームの不評レビュー」を調べている' } }],
    ['2_バトンを渡す', 1100, 800, { ...base, status: '受け渡し', model: 'Gemini', next: 'Claude', kind: 'ふつうの回' }],
    ['3_回復を待つ', 1100, 800, { ...base, asks: [], stopping: false, trouble: ['第5回 Claude：残り使用量が14%になったので、途中で止めた'], resting: '18:40', restWhy: 'Claudeの投票を待っています' }],
    ['4_せまい画面', 500, 900, { ...base, status: '考え中', model: 'Codex', next: 'Gemini', kind: '作る回', doing: { place: '実験台', text: 'lab.mjs 21 を動かしている' } }],
    ['5_みんなで点検', 1100, 800, { ...base, status: 'みんなで', kind: '新しい仕組みの点検', helpers: { Codex: { place: '本棚', text: 'work.mjs を読んでいる' }, Gemini: { place: '本棚', text: 'page.html を読んでいる' } } }],
    ['6_投票中', 1100, 800, { ...base, goal: both, status: '投票', kind: '投票', helpers: { Gemini: { place: '実験台', text: '試作を動かしている' } }, vote: { turn: 9, open: false, ballots: { Codex: { in: true }, Gemini: { in: false }, Claude: { in: true } } } }],
    ['7_投票の結果', 1100, 800, { ...base, goal: both, status: '投票', kind: '投票', vote: { turn: 9, open: true, over: true, result: '2対1で「終わってよい」', ballots: { Codex: { yes: true, why: '最初の3分で迷う所がなかった' }, Gemini: { yes: false, why: '初めての人が2つ目の画面で止まる', fix: '練習相手の選び方を1つの絵で見せる' }, Claude: { yes: true, why: '検査が全部通った' } } } }],
    ['8_まだ途中', 1100, 800, { ...base, running: false, asks: [], ending: { done: false, text: '頼まれた3回が終わりました。完成はまだです（残り：試作）。続きは、いつでも始められます' } }],
    ['9_完成', 1100, 800, { ...base, running: false, asks: [], goal: both, ending: { done: true, text: '完成です。投票の結果、2対1で「終わってよい」と決まりました' }, vote: { open: true, over: true, result: '2対1で「終わってよい」', ballots: { Codex: { yes: true }, Gemini: { yes: false, why: '2つ目の画面で止まる' }, Claude: { yes: true } } } }],
  ];
}
export async function pictures(folder, only = null) {
  if (!browser()) return [];
  fs.mkdirSync(folder, { recursive: true });
  const files = await Promise.all(scenes().filter(([name]) => !only || name.startsWith(only)).map(async ([name, width, height, scene]) => {
    const server = await listen(0, () => scene);
    const file = await shoot(`http://127.0.0.1:${server.address().port}/`, path.join(folder, `${name}.png`), [width, height]);
    server.close();
    server.closeAllConnections();
    return file;
  }));
  return files.filter(Boolean);
}

export async function rehearse() {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const { done } = live;
  const script = [
    ['Codex', false, [['本棚', '資料を読んでいる'], ['実験台', 'ためしの計算を動かしている'], ['机', '結果をまとめている']], 'いちばん大事な主張を、自分で確かめ直した'],
    ['Gemini', true, [['机', '初めての人になったつもりで書いている'], ['望遠鏡', '「似たものの不評の声」を調べている'], ['望遠鏡', '「人が間違える理由の研究」を調べている'], ['机', '前提を3つ疑っている']], '全員が当たり前と思っていた所が、いちばん弱かった'],
    ['Claude', false, [['本棚', 'バトンを読んでいる'], ['実験台', '反対の案を計算している'], ['机', '直した所を書いている']], '足した仕組みのバグを1つ直し、説明を1つ減らした'],
  ];
  for (const [i, [model, wide, steps, title]] of script.entries()) {
    show({ status: '考え中', turn: i + 1, model, next: ai.order[(i + 1) % ai.order.length], wide, kind: `予行演習・${wide ? '視野を広げる回' : 'ふつうの回'}`, since: Date.now(), doing: { place: '机', text: 'バトンを読んでいる' } });
    for (const [place, text] of steps) {
      await wait(4500);
      show({ doing: { place, text } });
    }
    await wait(4500);
    show({ status: '受け渡し', done: [...live.done, { turn: i + 1, model, title, name: '' }] });
    await wait(2500);
  }
  show({ ...REST, done, ending: { done: false, text: '予行演習が終わりました。AIは使っていません' } });
}
