// A folder with a history, runners who say what a test wants, and a clock that does not wait.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HAKO_LOCAL = fs.mkdtempSync(path.join(os.tmpdir(), 'hako-test-'));
process.env.HAKO_QUIET = '1';
const project = await import('../lib/project.mjs');
const lively = await import('../lib/live.mjs');
const ais = await import('../lib/ais.mjs');
const { relay, work } = await import('../lib/work.mjs');
if (project.LOCAL !== process.env.HAKO_LOCAL) throw new Error('A test must import the program only through stage.mjs, or it writes into the real folder of the diorama.');
export const copy = await import('../lib/copy.mjs');
export const { openProject, problems, readGoal, load, save, register, short } = project;
export const { clock, live, running, tell, use } = lively;
export const { RUNNERS, ai, backAt, fit, left, noteCost, pause } = ais;

export const here = () => lively.P;

export const START = 1.8e12;
export const HOUR = 3600000;
export const git = (root, ...list) => spawnSync('git', ['-c', 'core.quotepath=false', ...list], { cwd: root, encoding: 'utf8' }).stdout;
const made = [process.env.HAKO_LOCAL];
process.on('exit', () => made.forEach((f) => { try { fs.rmSync(f, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system cleans its temporary folder */ } }));

export function folder(files = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hako-箱 庭-')));
  made.push(root);
  git(root, 'init', '-q', '-b', 'main');
  for (const [name, text] of Object.entries({ '箱庭/ゴール.md': GOAL(), ...files })) save(path.join(root, name), text);
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'first');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', 't@t');
  use(openProject(root));
  return root;
}
export const GOAL = ({ products = '', change = '', more = '' } = {}) => `# ためしの箱庭\n\nよくする\n\n## できあがるもの\n${products}\n\n## 変えてよい所\n${change}\n\n## だれのため\n- 初めて読む人\n${more}`;

export const full = () => ({ at: 1, windows: [{ name: '5時間', left: 80, reset: 9e15 }] });
export const lowUntil = (hours) => (m, t) => ({ at: 1, windows: [{ name: '5時間', left: t < START + hours * HOUR ? 10 : 80, reset: t < START + hours * HOUR ? START + hours * HOUR : 9e15 }] });
export const say = (yes, { baton = 'わたし', more = '' } = {}) => ({ answer: `# 題\n${more}\n## バトン\n${baton}\n\n収束: ${yes ? 'はい（見た所は3つ）' : 'いいえ'}\n`, problem: null });
export const ballot = (yes, why = '動かして確かめた') => ({ answer: `投票: ${yes ? '終わってよい' : 'まだ直す'}\n理由: ${why}\n直す所: ${yes ? '' : '最初の画面'}\n`, problem: null });

// Plays a relay in a folder. `plan` says what every runner answers and what is left of every quota.
export async function play(plan, { turns = Infinity, root = folder(), notes = '' } = {}) {
  let t = START;
  const order = [];
  const briefs = [];
  clock.now = () => t;
  clock.wait = async (ms) => { t += ms; plan.onWait?.(t); };
  for (const k of Object.keys(pause)) delete pause[k];
  Object.assign(live, { status: '休み', done: [], trouble: [], ending: null, vote: null, goal: [], helpers: {} });
  ai.order = plan.who ?? ['Codex', 'Gemini', 'Claude'];
  ai.askAll = async () => { for (const m of ai.order) { const q = (plan.quota ?? full)(m, t); tell('quota', m, q && { ...q, at: q.at === 1 ? t : q.at }); } };
  ai.run = async (model, cwd, { wide }) => {
    const paper = load(path.join(cwd, 'RELAY.md'));
    const kind = { '# 投票': 'v:', '# 相談': 'q:' }[paper.slice(0, 4)] ?? '';
    briefs.push(paper);
    order.push(`${kind}${model}${wide && !kind ? '*' : ''}`);
    t += 60000;
    const said = kind === 'v:' ? plan.ballot?.(model, cwd) ?? ballot(true) : kind === 'q:' ? plan.advice(model, cwd) : plan.answer(model, order.length, { wide, cwd, paper });
    return { used: [120000, 8000], problem: null, answer: '', ...said };
  };
  const project = openProject(root);
  use(project);
  work.products = plan.products ?? copy.goalNow;
  work.photograph = async () => [];
  if (notes) save(project.notes, notes);
  fs.rmSync(project.stop, { force: true });
  const log = console.log;
  console.log = () => {};
  try { await relay(turns); } finally { console.log = log; }
  return { order: order.join(' '), briefs, end: live.ending, vote: live.vote, trouble: live.trouble, hours: (t - START) / HOUR, project, root, count: (w) => order.filter((x) => x === w).length };
}
