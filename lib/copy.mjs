// Every runner works in a throw-away copy of the folder. What it changed comes back only where the goal allows it, only if the
// checks pass, and never over somebody's newer work. No git command ever runs in a copy after an AI had it.
import { isUtf8 } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { P, live } from './live.mjs';
import { COPIES, NEVER, amount, load, look, save, short, under, wordsOf } from './project.mjs';

export function git(list, { cwd = P.root, input, literal = false } = {}) {
  for (let left = 5; ; left--) {
    const out = spawnSync('git', ['-c', 'core.quotepath=false', ...(literal ? ['--literal-pathspecs'] : []), ...list], { cwd, encoding: 'utf8', input, maxBuffer: 1 << 28, windowsHide: true });
    if (out.status === 0) return out.stdout;
    if (!left || !/index\.lock/.test(out.stderr)) throw new Error(`git ${list[0]}: ${short(out.stderr, 300)}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  }
}

// Everything the relay changes must be possible to undo, also in a folder without a history or where git has not been told a name.
export function history() {
  const ask = (...list) => spawnSync('git', list, { cwd: P.root, encoding: 'utf8', windowsHide: true });
  if (ask('rev-parse', '--git-dir').status !== 0) {
    git(['init', '-q']);
    console.log('このフォルダには変更の履歴が無かったので、git を作りました（元に戻せるようにするため。どこにも送りません）。');
  }
  for (const [key, value] of [['user.name', 'hakoniwa'], ['user.email', 'hakoniwa@localhost']]) if (!ask('config', key).stdout.trim()) git(['config', key, value]);
  // An empty beginning, made without touching what may be waiting to be committed.
  if (ask('rev-parse', '-q', '--verify', 'HEAD').status !== 0) git(['update-ref', 'HEAD', git(['commit-tree', git(['mktree'], { input: '' }).trim(), '-m', 'Before the first relay']).trim()]);
}

// ---- The copy ------------------------------------------------------------------------------------------------

const TOO_BIG = 2 << 20;
const SECRET_FILE = /(^|\/)(\.env[^/]*|\.npmrc|\.netrc|\.pypirc|id_(rsa|dsa|ecdsa|ed25519)[^/]*|[^/]*\.(pem|key|p12|pfx|ppk|kdbx)|[^/]*(credential|secret|service.?account|token)[^/]*\.(json|txt|ya?ml|toml|ini|cfg|csv))$/i;
const SECRET = /AIza[\w-]{30,}|sk-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{20,}|xox[abprs]-[\w-]{10,}|AKIA[A-Z0-9]{16}|ya29\.[\w-]{20,}|eyJ[\w-]{20,}\.[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/g;
// A path into a throw-away copy means nothing once the copy is gone, and it carries the name of whoever uses this computer.
// First as this computer spells it (the name may hold a space), then as others may.
const spelled = (folder) => folder.split(/[\\/]+/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '(?: |%20|\\\\ )').replace(/^([A-Za-z]):$/, '(?:$1:|/$1)')).join('[\\\\/]+');
const HERE = [...new Set([COPIES, path.join(fs.realpathSync.native(os.tmpdir()), path.basename(COPIES))])].map(spelled).join('|');
const COPY_PATHS = [new RegExp(`(?:file:/{2,3})?(?:${HERE})[\\\\/]+copy-\\w+[\\\\/]*`, 'gi'), /(?:file:\/\/\/?)?(?:[A-Za-z]:)?[\\/][^\s()[\]"'`<>|*?]*?[\\/]hakoniwa[\\/]copy-\w+[\\/]?/g];
export const clean = (text) => COPY_PATHS.reduce((t, path) => t.replace(path, ''), String(text).replace(SECRET, '（秘密らしい文字列なので伏せました）'));
// Where capitals make no difference to the computer, a folder must not be seen because the goal spells it differently.
const alike = (f) => f.normalize('NFC').toLowerCase();
export const mayBeSeen = (f) => !SECRET_FILE.test(f) && !P.goal.hidden.some((h) => under(alike(f), alike(h)));

// The folder as it is now, committed or not, without what .gitignore, the goal, its size or its name leaves out.
export function copyFolder() {
  fs.mkdirSync(COPIES, { recursive: true });
  const copy = fs.mkdtempSync(path.join(COPIES, 'copy-'));
  const inside = (p) => path.relative(P.root, p).replaceAll('\\', '/');
  // These come along whatever .gitignore says and whatever their size, or nobody could see that they are there.
  const wanted = [...P.goal.products.map((p) => p.file), ...(fs.existsSync(P.home) ? walk(P.home).map((f) => `${inside(P.home)}/${f}`) : [])];
  const big = [];
  const made = new Set(['.']);
  for (const f of new Set([...git(['ls-files', '-z', '-c', '-o', '--exclude-standard']).split('\0').filter(Boolean), ...wanted])) {
    if (!mayBeSeen(f)) continue;
    const from = path.join(P.root, f);
    const info = look(from, fs.lstatSync);
    if (!info?.isFile()) continue; // deleted, a link, or another repository
    if (info.size > TOO_BIG && !wanted.includes(f)) { big.push(`${f}（${Math.round(info.size / (1 << 20))}MB）`); continue; }
    const home = path.posix.dirname(f);
    if (!made.has(home)) { fs.mkdirSync(path.join(copy, home), { recursive: true }); made.add(home); }
    fs.copyFileSync(from, path.join(copy, f));
  }
  if (big.length) save(path.join(copy, '大きいファイル.txt'), `大きいので、このコピーには入れていないファイル。\n${big.join('\n')}\n`);
  return copy;
}
export function throwAway(copy) {
  for (const f of [copy, `${copy}.json`]) {
    try { fs.rmSync(f, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* still in use; the next run removes it */ }
  }
}

// Every AI opens these files by itself, before it does anything, and they were written for long sessions. In a copy they only
// point to RELAY.md. The whole texts stay beside them, so nothing is out of reach.
const GUIDES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
const whole = (f) => f.replace(/\.md$/, '_全文.md');
export function lighten(copy) {
  spawnSync('git', ['init', '-q'], { cwd: copy, windowsHide: true }); // Codex works only inside a repository
  for (const f of GUIDES) {
    const file = path.join(copy, f);
    if (fs.existsSync(file)) fs.renameSync(file, whole(file));
    save(file, 'この回は RELAY.md だけ読めば始められます。決まりの要点と、資料の地図が入っています。\nほかの文書は、必要になった時に語で検索して、必要な所だけ開いてください。\n');
  }
  const log = path.join(copy, 'docs', 'agent_handoff.md');
  if (load(log).length > 6000) {
    const [head, ...entries] = load(log).trimEnd().split(/\n+---\n+(?=## )/);
    save(whole(log), load(log));
    save(log, `${short(head, 400)}\n\n（ここには最新の2件の見出しだけ。全文は docs/agent_handoff_全文.md。大きいので、語で検索して必要な所だけ読む）\n\n${entries.slice(-2).map((e) => e.split('\n')[0]).join('\n')}\n`);
  }
}
const size = (file) => `${Math.max(1, Math.round(fs.statSync(file).size / 1024))}KB`;
// What there is to read: as the goal says, or simply what lies in the folder.
export function shelf(copy) {
  const row = (f, what) => `- ${f}（${size(path.join(copy, f))}）${what ? `：${what}` : ''}`;
  const told = P.goal.shelf.filter(({ file }) => fs.existsSync(path.join(copy, file)));
  const rows = told.length ? told.map(({ file, what }) => row(file, what))
    : fs.readdirSync(copy, { withFileTypes: true }).filter((e) => !/^\.git$|^RELAY\.md$|_全文\.md$/.test(e.name) && !GUIDES.includes(e.name)).slice(0, 60)
      .map((e) => (e.isDirectory() ? `- ${e.name}/（${fs.readdirSync(path.join(copy, e.name)).length}個）` : row(e.name)));
  const rules = GUIDES.map(whole).filter((f) => fs.existsSync(path.join(copy, f)));
  if (rules.length) rows.push(`- ${rules.join('、')}：このフォルダのもとの決まり。何かを書き換える前に、関係する所を語で探して読む。「push する」などの保存の決まりは、この回には当てはまらない`);
  if (fs.existsSync(path.join(copy, 'docs', 'agent_handoff_全文.md'))) rows.push(row('docs/agent_handoff_全文.md', 'これまでの作業記録'));
  return rows.join('\n');
}

// Everything that is new since a commit, in one file, because not every runner may use git.
export function news(copy, since, only = []) {
  const out = (p) => `:(exclude,literal,icase)${p}`;
  const own = [P.records, P.answers, P.state, P.log, P.oldLog].map((p) => path.relative(P.root, p).replaceAll('\\', '/'));
  const all = ['.', ...[...own, ...P.goal.hidden].map(out)];
  const wanted = only.filter(mayBeSeen).map((f) => `:(literal)${f}`);
  const names = (...list) => git([...list, '--', ...all]).split('\0').filter(Boolean);
  // The name of a file may once have been that of a folder, with a key in it.
  const what = ['--', ...(only.length ? [...wanted, ...P.goal.hidden.map(out)] : all), ...names('diff', '--name-only', '--no-renames', '-z', since).filter((f) => !mayBeSeen(f)).map(out)];
  let text = !only.length || wanted.length ? `${git(['diff', '--stat=160', since, ...what])}\n${git(['diff', since, ...what])}` : '（見せられる変更はありません）';
  for (const f of only.length ? [] : names('ls-files', '-z', '-o', '--exclude-standard').filter(mayBeSeen)) {
    const file = path.join(copy, f);
    if (fs.existsSync(file) && fs.statSync(file).size < 200000) text += `\n新しいファイル: ${f}\n${load(file)}\n`;
  }
  save(path.join(copy, '変更.txt'), clean(text).slice(0, 300000));
}

// ---- Bringing changes back -------------------------------------------------------------------------------------

// A check may not be rewritten by those who are checked.
const judges = () => {
  const made = P.goal.products.map((p) => p.file);
  return P.goal.products.flatMap((p) => wordsOf(p.check ?? '')).map((w) => w.replace(/[\\/]+/g, '/').replace(/^\.\//, '')).filter((w) => /\.\w+$/.test(w) && !made.includes(w));
};
export const mayChange = (f) => P.goal.mayChange.some((p) => under(f, p)) && !NEVER.test(f) && !judges().includes(f);

export function walk(folder, inside = '', worth = () => true) {
  return fs.readdirSync(path.join(folder, inside), { withFileTypes: true }).flatMap((e) => {
    const f = inside ? `${inside}/${e.name}` : e.name;
    if (e.isDirectory()) return e.name === '.git' || e.name === 'node_modules' || !worth(f) ? [] : walk(folder, f, worth);
    return e.isFile() ? [f] : [];
  });
}
// The same text counts as the same, whatever its line ends are. Anything that is not plain UTF-8 text is only compared and moved as it is.
const plain = (raw) => !raw.includes(0) && isUtf8(raw);
export const isText = (file) => { const raw = fs.readFileSync(file); return raw.length > 0 && plain(raw); };
const hash = (file) => {
  if (!look(file)?.isFile()) return null;
  const raw = fs.readFileSync(file);
  return createHash('sha1').update(plain(raw) ? raw.toString('utf8').replaceAll('\r\n', '\n') : raw).digest('hex');
};
// `only`: what could be changed when the turn began; the director may rewrite the goal meanwhile. `fine`: what was finished then, and
// what was asked of it.
export const snapshot = (copy, only = P.goal.mayChange) => {
  const files = only.length ? walk(copy, '', (d) => only.some((p) => under(d, p) || under(p, d))).filter((f) => mayChange(f) && only.some((p) => under(f, p))) : [];
  return Object.assign(new Map(files.map((f) => [f, hash(path.join(copy, f))])), { only, fine: P.goal.products.filter((p) => live.goal.some((g) => g.file === p.file && g.done)).map((p) => ({ ...p, judge: judgeOf(p) })) });
};
// A check as it is now: its command and the files it names. Once the director has changed it, nobody has passed it yet.
const judgeOf = (p) => (p?.check ? JSON.stringify([p.check, ...wordsOf(p.check).map((w) => hash(path.resolve(P.root, w)))]) : null);

// Runs a check of the goal. It may start programs an AI has written, so it always runs behind a fence and in a throw-away copy.
export function runCheck(command, folder) {
  const words = wordsOf(command);
  if (words.includes('--test') && !/isolation/.test(command)) words.splice(1, 0, '--test-isolation=none'); // no other programs behind the fence
  const here = folder.replaceAll('\\', '/');
  const options = { cwd: folder, encoding: 'utf8', timeout: 180000, windowsHide: true, maxBuffer: 1 << 26 };
  const { status, stdout, stderr } = words[0] === 'node'
    ? spawnSync(process.execPath, ['--permission', `--allow-fs-read=${here}`, `--allow-fs-write=${here}`, ...words.slice(1)], options)
    : spawnSync(`codex sandbox -c "sandbox_mode='workspace-write'" -- ${words.map((w) => (/^[\w./:=-]+$/.test(w) ? w : `"${w}"`)).join(' ')}`, { ...options, shell: true });
  const said = (text) => (text ?? '').split('\n').map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]{2}/u.test(l) && !/^at |^Node\.js v/.test(l));
  if (status !== 0 && words[0] !== 'node' && spawnSync(process.platform === 'win32' ? 'where' : 'which', ['codex'], { windowsHide: true }).status !== 0) return { ok: false, word: `${words[0]} の検査を囲いの中で動かすには Codex CLI が要る` };
  return { ok: status === 0, word: short(said(stdout).at(-1) ?? said(stderr).find((l) => /Error/.test(l)) ?? said(stderr).at(-1) ?? '時間切れか、動かせなかった', 160) };
}
const lacks = (at, least) => { const size = amount(at); return size === null ? 'まだない' : !size ? 'まだ空' : size < least ? `まだ短い（${size}字。${least}字以上）` : ''; };
const fails = (checked) => (checked && !checked.ok ? `検査に落ちる（${checked.word}）` : '');
const examine = (folder) => P.goal.products.map(({ name, file, least, check }) => {
  const short = lacks(path.join(folder, file), least);
  const checked = !short && check ? runCheck(check, folder) : null;
  const why = short || fails(checked);
  return { name, file, done: !why, why, checked };
});
export const productsNow = (folder) => examine(folder).map(({ checked, ...p }) => p);
export function goalNow() {
  if (!P.goal.products.some((p) => p.check && fs.existsSync(path.join(P.root, p.file)))) return productsNow(P.root);
  const trial = copyFolder();
  try { return productsNow(trial); } finally { throwAway(trial); }
}

// What .gitignore leaves out here or in the copy: the profile of a browser, a cache. It is nobody's work and stays behind. A new folder
// with a dot in front of its name is of the same kind.
function leftOut(copy, files) {
  if (!files.length) return [];
  const ask = (cwd) => spawnSync('git', ['-c', 'core.quotepath=false', 'check-ignore', '--no-index', '-z', '--stdin'], { cwd, input: files.join('\0'), encoding: 'utf8', maxBuffer: 1 << 26, windowsHide: true }).stdout.split('\0').filter(Boolean);
  const out = new Set(ask(P.root));
  const folders = new Set(files.flatMap((f) => f.split('/').map((_, i, parts) => parts.slice(0, i).map((part) => `${part}/`).join(''))));
  const rules = [...folders].map((d) => `${d}.gitignore`).filter((f) => look(path.join(copy, f))?.isFile() && load(path.join(copy, f)) !== load(path.join(P.root, f)));
  if (rules.length) { // rules a runner has written are read in an empty folder: no git command runs where an AI could have changed git itself
    const empty = fs.mkdtempSync(path.join(COPIES, 'copy-'));
    git(['init', '-q'], { cwd: empty });
    for (const f of rules) save(path.join(empty, f), load(path.join(copy, f)));
    ask(empty).forEach((f) => out.add(f));
    throwAway(empty);
  }
  const hiding = (f) => { const dot = f.match(/^(?:.*?\/)?\.[^/]+(?=\/)/)?.[0]; return dot && !fs.existsSync(path.join(P.root, dot)); };
  return files.filter((f) => out.has(f) || hiding(f));
}
export const worthKeeping = (copy, files) => { const junk = leftOut(copy, files); return files.filter((f) => !junk.includes(f) && mayBeSeen(f)); };
// Leaves no empty folder behind, so that a file may take its place.
function dropEmpty(folder, top) {
  for (let at = folder; at !== top && at.startsWith(top) && fs.existsSync(at) && !fs.readdirSync(at).length; at = path.dirname(at)) fs.rmdirSync(at);
}
// Records do not say where on this computer the folder lies.
const inHere = (text) => [P.root, P.root.replaceAll('\\', '/')].reduce((t, root) => t.replaceAll(root, '…'), String(text));
export function bringBack(copy, before) {
  const after = snapshot(copy, before.only);
  const wanted = P.goal.products.map((p) => p.file);
  const all = [...after].filter(([f, h]) => before.get(f) !== h).map(([f]) => f);
  const junk = leftOut(copy, all).filter((f) => !wanted.includes(f));
  // Whoever cannot see a place cannot know what lies there, and a key is nothing for the history.
  const barred = all.filter((f) => !junk.includes(f) && !mayBeSeen(f));
  const aside = barred.length ? `取り込まなかった物（見せない所か、鍵らしい名前）：${short(barred.join('、'), 200)}` : '';
  const changed = all.filter((f) => !junk.includes(f) && !barred.includes(f));
  const gone = [...before.keys()].filter((f) => mayChange(f) && !after.has(f));
  const files = [...changed, ...gone];
  if (!files.length) return { note: aside || (junk.length ? `戻す物はなかった（.gitignore で外れた物だけ：${short(junk.join('、'), 120)}）。` : ''), files: [] };
  const no = (why) => ({ note: `変更は取り込まなかった。${why}。`, files: [], refused: changed });
  if (files.length > 200) return no(`一度に${files.length}個も変わっている`);
  for (const f of changed) {
    const file = path.join(copy, f);
    if (fs.statSync(file).size > TOO_BIG * (wanted.includes(f) ? 10 : 1)) return no(`${f} が大きすぎる`);
    if (load(file).search(SECRET) >= 0) return no(`${f} に、秘密らしい文字列がある`);
  }
  const taken = () => { const theirs = files.filter((f) => hash(path.join(P.root, f)) !== (before.get(f) ?? null)); return theirs.length ? no(`${theirs.join('、')} は、番の間にほかの人が書き換えていた`) : null; };
  const early = taken();
  if (early) return early;

  // All of it or nothing.
  const put = (folder) => {
    const at = (f) => path.join(folder, f);
    const old = files.map((f) => [f, look(at(f))?.isFile() ? fs.readFileSync(at(f)) : null]);
    try {
      for (const f of gone) { fs.rmSync(at(f), { force: true }); dropEmpty(path.dirname(at(f)), folder); }
      for (const f of changed) {
        const raw = fs.readFileSync(path.join(copy, f));
        const was = old.find(([g]) => g === f)[1];
        const windows = was && plain(was) && was.includes('\r\n');
        save(at(f), windows && plain(raw) ? raw.toString('utf8').replaceAll('\r\n', '\n').replaceAll('\n', '\r\n') : raw);
      }
    } catch (error) {
      const attempt = (what) => { try { what(); } catch { /* looked at below */ } };
      // The new ones go first: an old file may have to stand where a new folder is now.
      for (const [f, raw] of old) if (!raw) attempt(() => { fs.rmSync(at(f), { force: true }); dropEmpty(path.dirname(at(f)), folder); });
      for (const [f, raw] of old) if (raw) attempt(() => save(at(f), raw));
      error.lost = old.filter(([f, raw]) => raw && !(look(at(f))?.isFile() && fs.readFileSync(at(f)).equals(raw))).map(([f]) => f);
      throw error;
    }
  };
  // The checks see this change and nothing else that happened in the runner's copy. What was finished has to stay finished;
  // what was not may come in unfinished, so that the next one can go on with it.
  const trial = copyFolder();
  let open = [];
  try {
    put(trial);
    for (const f of changed.filter((x) => /\.[mc]?js$/.test(x))) {
      const { status, stderr } = spawnSync(process.execPath, ['--check', path.join(trial, f)], { encoding: 'utf8', timeout: 20000, windowsHide: true });
      if (status !== 0) return no(`${f} の文法が正しくない（${short(stderr.split('\n').find((l) => /Error/.test(l)), 120)}）`);
    }
    const now = examine(trial);
    open = now.filter((p) => !p.done);
    // It stays at least as good as it was when the turn began, whatever more the director may ask for meanwhile.
    for (const p of before.fine) {
      const same = p.judge && judgeOf(P.goal.products.find((q) => q.file === p.file)) === p.judge;
      const why = (files.some((f) => under(f, p.file)) ? lacks(path.join(trial, p.file), p.least) : '') || (same ? fails(now.find((q) => q.file === p.file).checked ?? runCheck(p.check, trial)) : '');
      if (why) return no(`できあがっていた${p.name}が、${why}`);
    }
  } catch (error) {
    return no(`ためしに入れた所で失敗した（${short(inHere(error.message), 120)}）`);
  } finally {
    throwAway(trial);
  }
  const late = taken(); // somebody may have saved while the checks ran
  if (late) return late;
  // A folder gives way to a file only when nothing is left in it, such as a key that no copy ever holds.
  const full = changed.find((f) => look(path.join(P.root, f))?.isDirectory() && fs.readdirSync(path.join(P.root, f), { recursive: true, withFileTypes: true }).some((e) => !e.isDirectory() && !gone.includes(path.relative(P.root, path.join(e.parentPath, e.name)).replaceAll('\\', '/'))));
  if (full) return no(`${full} は、もとのフォルダにほかの物が残っているので、ファイルに替えられない`);
  try {
    // Whatever nobody has committed yet is kept in the history first, so everything can be undone.
    commit('Keep the state before the next relay change', files.filter((f) => look(path.join(P.root, f))?.isFile()));
    put(P.root);
  } catch (error) {
    const why = short(inHere(error.message), 120);
    return no(error.lost?.length ? `書き戻しに失敗し、${error.lost.join('、')} は元に戻せなかった（git の履歴に入れているファイルなら、そこから戻せる。${why}）` : `書き戻せなかったので、元のままにした（${why}）`);
  }
  return { note: `取り込んだ変更: ${files.join('、')}${open.length ? `。まだ：${open.map((p) => `${p.name}は${p.why}`).join('、')}` : ''}${aside && `。${aside}`}`, files };
}

// ---- Keeping it ------------------------------------------------------------------------------------------------

// Commits exactly these files. True: there was something to commit.
function commit(message, wanted) {
  const out = wanted.length ? spawnSync('git', ['-c', 'core.quotepath=false', 'check-ignore', '-z', '--stdin'], { cwd: P.root, input: wanted.join('\0'), encoding: 'utf8', windowsHide: true }).stdout.split('\0') : [];
  const files = wanted.filter((f) => !out.includes(f)); // the director wants these kept out of the history
  if (!files.length) return false;
  const these = (list) => [{ input: list.join('\0'), literal: true }, '--pathspec-from-file=-', '--pathspec-file-nul'];
  const [, ...from] = these([]);
  // A file that is gone from the folder and from the index already waits to be committed, and `git add` would stop at its name.
  const tracked = new Set(git(['ls-files', '-z']).split('\0'));
  const at = new Map(files.map((f) => [f, look(path.join(P.root, f), fs.lstatSync)]));
  // Where a file has become a folder, `git add` would take everything in it, also a key. Only the old file goes; the new ones have names of their own.
  const folders = files.filter((f) => at.get(f)?.isDirectory());
  if (folders.length) git(['update-index', '--force-remove', '-z', '--stdin'], { input: folders.join('\0') });
  const there = files.filter((f) => !folders.includes(f) && (tracked.has(f) || at.get(f)));
  if (there.length) git(['add', '-A', '-f', ...from], these(there)[0]); // by force: some may have been in the history before .gitignore spoke of them
  // Without --no-renames a file that went elsewhere is named only by its new place, and nobody commits that the old one is gone.
  const waiting = new Set(git(['diff', '--cached', '--name-only', '--no-renames', '-z']).split('\0'));
  const mine = files.filter((f) => waiting.has(f) && !folders.includes(f));
  if (!mine.length) return false;
  git(['commit', '-q', '-m', message, ...from], these(mine)[0]);
  return true;
}
// Only what this program has written itself (its names begin with a number) and what it has brought back; drafts of the director stay as they are.
const OWN = /^(\d{3}|\d{12})_/;
function ownFiles() {
  const inside = (p) => path.relative(P.root, p).replaceAll('\\', '/');
  const folders = [P.records, path.join(P.records, '昔'), P.answers, P.extras];
  const there = folders.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => OWN.test(f)).map((f) => inside(path.join(d, f))) : []));
  const missing = (...list) => git([...list, '-z', '--', ...folders.map(inside)], { literal: true }).split('\0').filter((f) => OWN.test(path.basename(f)));
  // What is gone is ours only if it is a record that lies in 昔 now; anything else the director has taken away and will commit in person.
  const moved = [...missing('ls-files', '-d'), ...missing('diff', '--cached', '--name-only', '--no-renames', '--diff-filter=D')]
    .filter((f) => path.posix.dirname(f) === inside(P.records) && fs.existsSync(path.join(P.records, '昔', path.basename(f))));
  return [...[P.goalFile, P.baton, P.state, P.friends, P.decided, P.dead, P.asks, P.words, P.log, P.oldLog].filter((p) => fs.existsSync(p)).map(inside), ...there, ...moved];
}
export function store(message, files = []) {
  try {
    if (!commit(message, [...new Set([...ownFiles(), ...files])])) return;
  } catch (error) {
    console.log(`  （履歴に残せませんでした。ファイルはそのままあります：${error.message}）`);
    return;
  }
  if (!P.goal.push) return;
  try {
    git(['push', '-q']);
  } catch (error) {
    console.log(`  （GitHub へ送れませんでした。手元には保存済みです：${error.message}）`);
  }
}

// A name that is still free, so that nothing is written over.
const free = (file) => { let at = file; for (let i = 2; fs.existsSync(at); i++) at = file.replace(/(\.\w+)$/, `_${i}$1`); return at; };
const KEEP_RECORDS = 12;
const KEEP_LOG = 10;
export function tidy() {
  const records = fs.existsSync(P.records) ? fs.readdirSync(P.records).filter((f) => f.endsWith('.md')).sort() : [];
  for (const f of records.slice(0, -KEEP_RECORDS)) {
    fs.mkdirSync(path.join(P.records, '昔'), { recursive: true });
    fs.renameSync(path.join(P.records, f), free(path.join(P.records, '昔', f)));
  }
  const [head, ...entries] = load(P.log).trimEnd().split(/\n+---\n+(?=## )/);
  const old = entries.slice(0, -KEEP_LOG);
  if (old.length) {
    const before = load(P.oldLog, '# 変更の共有ログ（昔のぶん）\n\n[今のログ](agent_handoff.md) から、古い記録を自動で移したものです。上が古い順。').trimEnd();
    save(P.oldLog, `${[before, ...old].join('\n\n---\n\n')}\n`);
    save(P.log, `${[head, ...entries.slice(-KEEP_LOG)].join('\n\n---\n\n')}\n`);
  }
  console.log(`片づけ：記録 ${Math.max(0, records.length - KEEP_RECORDS)}件・共有ログ ${old.length}件を「昔」へ移しました（消してはいません。AIは使っていません）。`);
}
