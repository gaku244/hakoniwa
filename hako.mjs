#!/usr/bin/env node
// 箱庭: Codex, Gemini and Claude take turns polishing whatever the goal of a folder asks for, until the wanted things are there,
// pass their checks, and more than half of the three vote that they are good enough. Run it inside the folder to be polished.
//
//   node hako.mjs --new                 write a goal for this folder (箱庭/ゴール.md; --en: with English headings); --put-away keeps an old one aside first
//   node hako.mjs --start               go on in the background and open the diorama (http://127.0.0.1:4321)
//   node hako.mjs [--turns 3]           the same in this window, at most so many turns
//   node hako.mjs --say "…"             a word to the runners; the next one reads it first and all remember it
//   node hako.mjs --stop                stop after the current turn
//   node hako.mjs --open                only open the diorama
//   node hako.mjs --debug "…"           something new was built: the others look for bugs in it and suggest improvements
//   node hako.mjs --ask "…"             the others answer any question (both: --who Codex,Gemini,Claude   --since <commit>)
//   node hako.mjs --consult             the others settle what is waiting in 仲間への質問.md
//   node hako.mjs --check               is everything ready? asks each AI for one word
//   node hako.mjs --setup               teach the AIs on this computer what 「箱庭やりたい」 means
//   node hako.mjs --tidy | --rehearse | --pictures <folder>     no AI, so no quota
//   … --in <folder>                     for another folder than this one

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LOGIN, ai } from './lib/ais.mjs';
import { git, history, throwAway, tidy } from './lib/copy.mjs';
import { P, REST, live, remindMe, running, show, use } from './lib/live.mjs';
import { COPIES, TOOL, load, openProject, problems, register, rootOf, save, short } from './lib/project.mjs';
import { away, openPage, pictures, quoted, rehearse, view } from './lib/view.mjs';
import { DEBUG } from './lib/words.mjs';
import { askOthers, check, consult, relay } from './lib/work.mjs';

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const after = (flag) => { const next = args[args.indexOf(flag) + 1]; return has(flag) && next && !next.startsWith('--') ? next : undefined; };

// There is one program for all folders, so an improvement made anywhere reaches every folder at its next start.
function update() {
  if (process.env.HAKO_FRESH || process.env.HAKO_NO_UPDATE || process.env.HAKO_LOCAL) return;
  const run = (...list) => spawnSync('git', list, { cwd: TOOL, encoding: 'utf8', timeout: 20000, windowsHide: true });
  const head = () => run('rev-parse', 'HEAD').stdout;
  const before = head();
  if (run('fetch', '-q').status !== 0 || run('status', '--porcelain').stdout.trim()) return; // offline, or being worked on
  if (run('merge', '-q', '--ff-only', '@{u}').status !== 0 || head() === before) return;
  console.log('箱庭の新しい版を取り込みました。');
  process.exit(spawnSync(process.execPath, [path.join(TOOL, 'hako.mjs'), ...args], { stdio: 'inherit', env: { ...process.env, HAKO_FRESH: '1' } }).status ?? 1);
}

// One relay at a time in a folder, and the computer stays awake as long as it runs.
async function alone(work) {
  if (running()) return console.log('この箱庭はもう動いています。終わるのを待つか、--stop で止めてください。');
  const beat = () => save(P.lock, String(process.pid));
  const free = () => { fs.rmSync(P.lock, { force: true }); fs.rmSync(P.awake, { force: true }); };
  beat();
  save(P.awake, '');
  process.once('exit', free);
  fs.rmSync(P.stop, { force: true });
  // What a crash has left behind.
  if (fs.existsSync(COPIES)) for (const f of fs.readdirSync(COPIES)) { const at = path.join(COPIES, f); if (/^(copy|shot)-/.test(f) && Date.now() - fs.statSync(at).mtimeMs > 6 * 3600000) throwAway(at); }
  const timer = setInterval(beat, 20000);
  if (process.platform === 'win32') { // the helper ends together with this program
    const script = `$p = Add-Type -PassThru -Name Power -Namespace Relay -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
      while (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue) { if (Test-Path -LiteralPath ${quoted(P.awake)}) { [void]$p::SetThreadExecutionState(1) }; Start-Sleep 20 }`;
    spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  }
  show({ ...REST, trouble: [], ending: null });
  ai.findThem();
  await openPage(P, true);
  try {
    return await work();
  } catch (error) {
    console.error(error);
    show({ ending: { done: false, text: `プログラムの不具合で止まりました（${short(error.message, 120)}）。もう一度始めると、続きから動きます` } });
  } finally {
    clearInterval(timer);
    show(REST);
    free();
  }
}

// ---- A new goal --------------------------------------------------------------------------------------------------------

function begin() {
  const { root } = P;
  if (running()) return console.log('この箱庭はいま動いています。--stop で止めて、番が終わってから、もう一度どうぞ。');
  if (fs.existsSync(P.goalFile)) {
    if (!has('--put-away')) return console.log(`もうゴールがあります：${P.goalFile}\n続きは --start。まったく新しいゴールにする時は --new --put-away（今までの物は「昔」へ移すだけで、消えません）。`);
    const day = path.join(P.home, '昔', new Date().toISOString().slice(0, 16).replace(/\D/g, ''));
    let old = day;
    for (let i = 2; fs.existsSync(old); i++) old = `${day}_${i}`;
    fs.mkdirSync(old, { recursive: true });
    for (const f of fs.readdirSync(P.home).filter((x) => x !== '昔' && !/\.html$/.test(x))) fs.renameSync(path.join(P.home, f), path.join(old, f));
    fs.rmSync(P.live, { force: true }); // the diorama begins anew as well
  }
  history();
  const seen = spawnSync('gh', ['repo', 'view', '--json', 'visibility', '-q', '.visibility'], { cwd: root, encoding: 'utf8', timeout: 20000, windowsHide: true, shell: false });
  const hidden = seen.status === 0 && seen.stdout.trim() === 'PRIVATE';
  save(P.goalFile, load(path.join(TOOL, has('--en') ? 'goal-template.en.md' : 'ゴールのひな形.md')).replace('{{名前}}', path.basename(root)).replace('{{送る}}', has('--en') ? (hidden ? 'yes' : 'no') : hidden ? 'はい' : `いいえ（${seen.status === 0 ? '公開のリポジトリなので' : 'GitHubにつながっていないか、公開かどうか分からないので'}）`));
  register(P);
  return console.log(`ゴールを書く紙を作りました：${P.goalFile}\n中の（…）を埋めてから、--start で始めてください。`);
}
// What the program has understood, before anything starts: this is what it will hold on to.
function ready() {
  const why = problems(P);
  if (why.length) { console.log(`始められません（${P.root}）：\n${why.map((w) => `- ${w}`).join('\n')}${fs.existsSync(P.goalFile) ? `\nゴール：${P.goalFile}` : '\n紙は --new で作れます。'}`); return false; }
  const { products, mayChange, push, hidden } = P.goal;
  console.log(`「${P.name}」の箱庭（${P.root}）
- 終わる時：${products.length ? `${products.map((p) => `${p.name}（${p.file}${p.least > 1 ? `・${p.least}字以上` : ''}${p.check ? `・検査 ${p.check}` : ''}）`).join('と')}がそろい、` : ''}3人のうち2人が「終わってよい」に投票した時
- 書き換える所：${mayChange.join('、') || 'なし（案と指摘だけを出す）'}${hidden.length ? `\n- AIに見せない所：${hidden.join('、')}` : ''}
- GitHubへ：${push ? '毎回送る' : '送らない'}`);
  return true;
}

// ---- Teaching the AIs the words ------------------------------------------------------------------------------------------

function setup() {
  const home = os.homedir();
  const words = `---
name: hakoniwa
description: 本人が「箱庭やりたい」「箱庭で磨いて」「リレーして」「リレー止めて」「箱庭を見せて」「ほかのモデルにデバッグさせて」「3つのAIで磨いて」などと言った時に必ず使う。Codex・Gemini・Claude が交代でゴールに向けて磨く仕組み「箱庭」を、始める・見せる・止める・直す手順。
---

# 箱庭

手順は \`${path.join(TOOL, '手順.md')}\` にある。**先にそれを読んで、そのとおりにする。**
仕組みの本体は \`${TOOL}\` に1つだけある。ほかのフォルダに写しを作らない。
`;
  for (const [who, tool, folder] of [['Claude', '.claude', '.claude/skills'], ['Codex', '.codex', '.agents/skills'], ['Gemini（Antigravity）', '.gemini', '.gemini/config/skills'], ['Gemini（Antigravity IDE）', '.gemini/antigravity', '.gemini/antigravity/skills'], ['Gemini（agy）', '.gemini/antigravity-cli', '.gemini/antigravity-cli/skills']]) {
    if (!fs.existsSync(path.join(home, tool))) { console.log(`${who}：このパソコンには無いようです`); continue; }
    const file = path.join(home, folder, 'hakoniwa', 'SKILL.md');
    save(file, words);
    console.log(`${who}：合言葉を教えました（${file}）`);
  }
}

// ---- Commands --------------------------------------------------------------------------------------------------------------

process.on('SIGINT', () => process.exit(130)); // so that a running AI is stopped too
const leave = () => setTimeout(() => process.exit(), 300); // at once, Node on Windows may complain about connections that are just closing
if (!['--view', '--setup', '--open', '--stop', '--say', '--tidy', '--pictures'].some(has)) update(); // those should answer at once
use(openProject(rootOf(path.resolve(after('--in') ?? process.cwd()))));
// Opened with a double click it runs in its own folder; that is not the one somebody wants to see.
const byClick = has('--open') && P.root === TOOL;
if (fs.existsSync(P.goalFile) && !byClick) register(P);
remindMe();
const who = after('--who')?.split(',');

if (has('--setup')) setup();
else if (has('--new')) begin();
else if (has('--view')) await view(Number(after('--view')));
else if (has('--open')) { await openPage(fs.existsSync(P.goalFile) && !byClick ? P : null); leave(); }
else if (has('--stop')) { save(P.stop, ''); console.log(running() ? 'いまの番が終わったら止まります。' : 'いまは動いていません。'); }
else if (has('--say')) {
  const text = short(after('--say'), 2000);
  if (text) save(P.notes, `${load(P.notes)}- ${text}\n`);
  console.log(text ? `伝えました：「${text}」　次の番のモデルが最初に読みます。` : '言葉がありません。');
} else if (has('--tidy')) { if (running()) console.log('動いているので、終わってから片づけます（自分で片づけます）。'); else tidy(); }
else if (has('--pictures')) console.log((await pictures(path.resolve(after('--pictures') ?? path.join(COPIES, 'pictures')))).join('\n') || 'Edge か Chrome が見つかりません。');
else if (has('--check')) {
  const here = ai.findThem();
  for (const m of ['Codex', 'Gemini', 'Claude'].filter((x) => !here.includes(x))) console.log(`${m}：このパソコンに入っていません。`);
  await check();
  console.log(`つながらない時は、ログインし直してください：${Object.entries(LOGIN).map(([m, c]) => `${m} は「${c}」`).join('、')}`);
  process.exit();
} else if (has('--rehearse')) { await alone(rehearse); leave(); }
else if (ready()) {
  if (has('--start')) {
    if (running()) console.log('この箱庭はもう動いています。');
    else { away(P.root, ...(after('--turns') ? ['--turns', after('--turns')] : [])); console.log('始めました。この窓は閉じてもかまいません。'); }
    await openPage(P);
    leave();
  } else await workHere().catch((error) => { // nobody reads this window when it was started from the diorama
    console.error(error);
    show({ ...REST, ending: { done: false, at: Date.now(), text: `始められませんでした（${short(error.message, 120)}）` } });
    leave();
  });
}
async function workHere() {
  history();
  const shots = () => (P.root === TOOL ? pictures(path.join(COPIES, 'pictures')) : []);
  // By itself: everything since the others last looked at something.
  const seen = path.join(P.here, 'last-look');
  const there = (commit) => { try { return commit && git(['rev-parse', '-q', '--verify', `${commit}^{commit}`]).trim(); } catch { return ''; } };
  const lastLook = () => there(load(seen).trim()) || git(['log', '-1', '--format=%H', '--', path.relative(P.root, P.answers).replaceAll('\\', '/')]).trim() || git(['rev-list', '--max-count=6', 'HEAD']).trim().split('\n').at(-1);
  await alone(has('--debug') ? async () => {
    const now = there('HEAD');
    if (await askOthers({ title: '新しい仕組みの点検', task: DEBUG(after('--debug') ?? '（変更.txt を見てください）'), wanted: who, shots: await shots(), since: after('--since') ?? lastLook() })) save(seen, now);
  }
    : has('--ask') ? () => askOthers({ title: '頼まれごと', task: after('--ask') ?? '', wanted: who, since: after('--since') })
    : has('--consult') ? consult
    : () => relay(has('--turns') ? Number(after('--turns')) || 1 : Infinity));
  leave();
}
