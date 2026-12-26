// Which folder is being polished, what its goal is, and where everything is kept.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// What the program itself needs to trust stays here, where no AI may write. Their copies are in the system's temporary folder.
export const LOCAL = process.env.HAKO_LOCAL ?? path.join(TOOL, '.local');
export const COPIES = path.join(os.tmpdir(), 'hakoniwa');
const REGISTER = path.join(LOCAL, 'projects.json');

export const load = (file, fallback = '') => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n') : fallback);
export const save = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
export const readJson = (file) => { try { return JSON.parse(load(file, '{}')); } catch { return {}; } }; // may be caught half-written
export const lines = (file) => load(file).split('\n').map((l) => l.replace(/^-\s*/, '').trim()).filter(Boolean);
export const short = (value, max = 70) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};
export const fileName = (value) => String(value ?? '').split(/[\\/]/).pop() || '資料';
// Nothing there is an answer, also where a folder has become a file (only Windows says so by itself).
export const look = (file, how = fs.statSync) => { try { return how(file, { throwIfNoEntry: false }); } catch (error) { if (error.code === 'ENOTDIR') return undefined; throw error; } };
// How much there is of a wanted thing: characters of a text, bytes of anything else, what lies in a folder. Null: it does not exist.
export const amount = (at) => { const info = look(at); return !info ? null : info.isDirectory() ? fs.readdirSync(at).length : /\.(md|txt|html|tex|csv|json|\w?js|py)$/i.test(at) ? load(at).length : info.size; };
// The words of a command, whatever marks hold them together.
export const wordsOf = (command) => (command.match(/(?:"[^"]*"|'[^']*'|\S)+/g) ?? []).map((w) => w.replace(/"([^"]*)"|'([^']*)'/g, '$1$2'));

// What no turn may touch, whatever the goal says: the relay's own papers, rules for other programs, keys, and what runs with the rights of the director.
export const NEVER = /^(箱庭|docs\/relay|\.git[^/]*|\.env[^/]*|\.vscode|\.claude|\.codex|\.gemini|\.agents|(AGENTS|CLAUDE|GEMINI)(_全文)?\.md|RELAY\.md|変更\.txt|大きいファイル\.txt|relay_out|pictures|node_modules)(\/|$)/;
export const under = (file, folder) => folder === '.' || file === folder || file.startsWith(`${folder}/`);

// ゴール.md is written for people. These parts of it are read by the program as well; everything else goes to the AIs as it is.
// The headings may be English as well. Lines in （brackets） are remarks. A line may begin with a dash or not, and a path may stand in quotes or carry a remark.
export function readGoal(text) {
  const part = (name) => text.match(new RegExp(`^##\\s*${name}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, 'mi'))?.[1].trim() ?? '';
  const all = (name) => part(name).split('\n').map((l) => l.trim().replace(/^[-*・]\s*/, '').trim()).filter(Boolean);
  const list = (name) => all(name).filter((l) => !/^[（(]/.test(l));
  const tidyPath = (p) => p.trim().replace(/^[`"'「]+|[`"'」]+$/g, '').replaceAll('\\', '/').replace(/^.+$/, (at) => path.posix.normalize(at)).replace(/(?<=.)\/+$/, '');
  const noRemark = (l) => l.replace(/^(.+?)\s*[（(][^（()）]*[）)]$/, '$1');
  return {
    name: short(text.match(/^#\s+(.+)$/m)?.[1].replace(/^ゴール\s*[:：]\s*/, ''), 18),
    // - 企画書：企画書.md（2000字以上）      - 試作：prototype/game.html（検査 node scripts/check.mjs）
    // A name may hold brackets itself: 企画書（最新版）.md. What cannot be read is kept as it stands, so that problems() can show it.
    products: list('(?:できあがるもの|Deliverables)').map((line) => {
      let [, label, rest] = line.match(/^((?:[^：:（(]|[（(][^（()）]*[）)]){1,30})[：:]\s*(.+)$/) ?? [null, undefined, line];
      let [, file, more = ''] = rest.match(/^(.+?\.\w+[`"'」]?)\s*(?:[（(](.*)[）)])?$/) ?? rest.match(/^([^（(]+?)\s*(?:[（(](.*)[）)])?$/) ?? [null, rest];
      if (/\.\w+$/.test(tidyPath(label ?? '')) && !/\.\w+$/.test(tidyPath(file))) [label, file] = [file, label]; // plan.md: the plan
      return { name: label ?? short(path.basename(tidyPath(file)).replace(/\.\w+$/, ''), 12), file: tidyPath(file), least: Number(more.match(/(\d[\d,]*)\s*(?:字|char)/i)?.[1].replaceAll(',', '') ?? 1), check: more.match(/(?:検査|check)\s*[:：]?\s*(.+?)\s*(?=[、｜|]|,\s|$)/i)?.[1].replace(/^[`「]+|[`」]+$/g, '') ?? null, scenes: more.match(/(?:写真|pictures?)\s*[:：]?\s*((?:#[^\s、,｜|]+[\s、,]*)+)/i)?.[1].split(/[\s、,]+/).filter(Boolean) ?? [] };
    }).map((p, _, all) => (all.filter((q) => q.name === p.name).length > 1 ? { ...p, name: `${p.name}（${p.file}）` } : p)),
    mayChange: list('(?:変えてよい所|May change)').map((l) => tidyPath(noRemark(l))).filter((p) => p && !p.startsWith('..') && !path.isAbsolute(p) && !/^[a-z]:/i.test(p)),
    // （brackets） may be a remark or part of the name: nobody asks which, so both are kept from view.
    // Only a line that is nothing but a remark is none.
    hidden: [...new Set(all('(?:見せない所|Hidden)').filter((l) => !/^[（(][^（()）]*[）)]$/.test(l)).flatMap((l) => [tidyPath(l), tidyPath(noRemark(l))]))].filter(Boolean),
    shelf: list('(?:資料の地図|Map)').map((line) => { const [, file, what = ''] = line.match(/^(.+?)(?:[：:]\s*(.*))?$/); return { file: tidyPath(file), what }; }),
    reader: list('(?:だれのため|For whom)')[0] ?? '初めて使う人',
    push: /^[-*・\s]*(はい|yes)/i.test(part('(?:GitHubへ送る|Push)')),
  };
}

// Why a relay cannot start here, or could never end: said before anything runs.
export function problems(project) {
  const text = load(project.goalFile);
  if (!text) return ['このフォルダには、まだゴールがありません。チャットで「箱庭やりたい」と言うと作れます'];
  if (/（ここに、やりたいことを書く|\(Write here what you want/.test(text)) return ['ゴールがまだ書かれていません。「ゴール」を開いて、やりたいことを書いてください'];
  const { products, mayChange } = project.goal;
  const closed = mayChange.filter((p) => NEVER.test(p)).map((p) => `「変えてよい所」の ${p} は、安全のため箱庭が書きかえない場所です。ゴールから消してください`);
  return closed.concat(products.flatMap(({ name, file, least }) => {
    const at = path.join(project.root, file);
    const there = fs.existsSync(at);
    if (amount(at) >= Math.max(1, least)) return [];
    if (NEVER.test(file)) return [`「${name}」の場所（${file}）は、箱庭が書きかえない場所なので、いつまでも完成しません。ほかの場所にしてください`];
    if (!there && !/\.\w+$/.test(file)) return [`できあがるもの「${short(file, 30)}」が、どのファイルか分かりません（書き方の例：- 企画書：企画書.md（2000字以上））`];
    return mayChange.some((p) => under(file, p)) ? [] : [`「${name}」を作る場所が「変えてよい所」にないので、いつまでも完成しません（${file} を足してください）`];
  }));
}

export const rootOf = (folder) => {
  const { status, stdout } = spawnSync('git', ['-c', 'core.quotepath=false', 'rev-parse', '--show-toplevel'], { cwd: folder, encoding: 'utf8' });
  return path.resolve(status === 0 ? stdout.trim() : folder);
};

export function openProject(root) {
  const home = ['箱庭', path.join('docs', 'relay')].map((d) => path.join(root, d)).find((d) => fs.existsSync(path.join(d, 'ゴール.md'))) ?? path.join(root, '箱庭');
  const id = createHash('sha1').update(root.toLowerCase()).digest('hex').slice(0, 8);
  const at = (name) => path.join(home, name);
  const here = path.join(LOCAL, id);
  return {
    root, id, home, here,
    goalFile: at('ゴール.md'),
    get goal() { return readGoal(load(this.goalFile)); },
    get name() { return this.goal.name || path.basename(root); },
    notes: at('ひとこと.md'), // what the director has just said; the next runner reads it first
    words: at('監督の言葉.md'), // everything the director has said here; every runner gets the latest of it
    baton: at('バトン.md'),
    friends: at('仲間への質問.md'), // questions of one runner; the two others look into them and the majority decides
    decided: at('決まったこと.md'),
    dead: at('だめだった方法.md'), // what somebody has tried in vain, so that nobody pays for it twice
    asks: at('本人への質問.md'), // only what all three want to leave to the director; an answer removes the question
    state: at('状態.json'),
    records: at('記録'),
    answers: at('点検'), // answers to --debug, --ask and --consult
    extras: at('資料'),
    log: path.join(root, 'docs', 'agent_handoff.md'), // a log shared with other sessions, where a folder has one
    oldLog: path.join(root, 'docs', 'agent_handoff_昔.md'),
    live: path.join(here, 'live.json'),
    stop: path.join(here, 'stop'),
    lock: path.join(here, 'running'),
    awake: path.join(here, 'awake'), // while this exists the computer does not go to sleep by itself
    noise: path.join(here, 'log.txt'),
  };
}

export const known = () => Object.values(readJson(REGISTER)).filter((p) => fs.existsSync(p.root)).sort((a, b) => b.at - a.at).map((p) => openProject(p.root));
export function register(project) {
  save(REGISTER, JSON.stringify({ ...readJson(REGISTER), [project.id]: { root: project.root, at: Date.now() } }, null, 1));
}
