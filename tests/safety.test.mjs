// What leaves the folder, what comes back, and what never does.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { GOAL, copy, folder, here, load, play, save, say } from './stage.mjs';

const goal = GOAL({ products: '- 本文：本文.md（3字以上）\n- 計算：code/a.mjs（検査 node check.mjs）', change: '- 本文.md\n- code' });
const CHECK = "import fs from 'node:fs';\nconst t = fs.readFileSync('code/a.mjs', 'utf8');\nif (t.includes('だめ')) { console.log('だめと書いてある'); process.exit(1); }\nawait import(new URL('./code/a.mjs', import.meta.url));\nconsole.log('よし');\n";
const files = { '箱庭/ゴール.md': goal, '本文.md': 'はじめ\nの文\n', 'code/a.mjs': 'export const a = 1;\n', 'check.mjs': CHECK, 'AGENTS.md': '決まり\n', '.gitignore': 'code/private.txt\n' };
const turn = (root, write) => save(path.join(root, '箱庭', '状態.json'), '{"turn":0,"at":0,"narrow":0}') ?? play({ answer(m, n, { cwd }) { write(cwd); return say(false); } }, { turns: 1, root });

test('できあがっていた物は、空にも、短くも、消すこともできない', async () => {
  const root = folder(files);
  let r = await turn(root, (cwd) => save(path.join(cwd, '本文.md'), ''));
  assert.match(load(r.project.baton), /できあがっていた本文が、まだ空/);
  r = await turn(root, (cwd) => fs.rmSync(path.join(cwd, 'code', 'a.mjs')));
  assert.match(load(r.project.baton), /できあがっていた計算が、まだない/);
  assert.equal(load(path.join(root, 'code', 'a.mjs')), 'export const a = 1;\n');
});
test('まだ検査に通らない物は、途中でも受け取って次の人に任せる', async () => {
  const root = folder({ ...files, 'code/a.mjs': '// だめ\n' });
  const r = await turn(root, (cwd) => { save(path.join(cwd, 'code', 'a.mjs'), '// だめ だけど前より良い\n'); save(path.join(cwd, '本文.md'), '直した文\n'); });
  assert.match(load(r.project.baton), /取り込んだ変更: .*。まだ：計算は検査に落ちる（だめと書いてある）/);
  assert.match(load(path.join(root, 'code', 'a.mjs')), /前より良い/);
});
test('検査が書いた物は、本人のフォルダに出ない', async () => {
  const root = folder({ ...files, 'check.mjs': "import fs from 'node:fs';\nfs.writeFileSync('結果.txt', 'x');\nfs.writeFileSync('本文.md', '検査が壊した');\n" });
  await turn(root, () => {});
  assert.ok(!fs.existsSync(path.join(root, '結果.txt')));
  assert.equal(load(path.join(root, '本文.md')), 'はじめ\nの文\n');
});
test('検査の間に本人が保存した文も、上書きしない', () => {
  const root = folder(files);
  const at = copy.copyFolder();
  const before = copy.snapshot(at);
  save(path.join(at, '本文.md'), 'AIの文\n');
  const { goal: real } = here();
  let saved = false;
  Object.defineProperty(here(), 'goal', { get() { if (!saved && new Error().stack.includes('examine')) { saved = true; save(path.join(root, '本文.md'), '本人の文\n'); } return real; } });
  assert.match(copy.bringBack(at, before).note, /番の間にほかの人が書き換えていた/);
  assert.ok(saved);
  assert.equal(load(path.join(root, '本文.md')), '本人の文\n');
  copy.throwAway(at);
});
test('途中で書けなくなったら、全部もとに戻す', () => {
  const root = folder(files);
  const at = copy.copyFolder();
  const before = copy.snapshot(at);
  save(path.join(at, '本文.md'), 'AIの文\n');
  save(path.join(at, 'code', 'z.txt'), 'x');
  fs.mkdirSync(path.join(root, 'code', 'z.txt')); // something stands in the way
  assert.match(copy.bringBack(at, before).note, /書き戻せなかったので、元のままにした/);
  assert.equal(load(path.join(root, '本文.md')), 'はじめ\nの文\n');
  copy.throwAway(at);
});
test('フォルダを消して、同じ名前のファイルにできる', async () => {
  const root = folder({ ...files, 'code/old/x.txt': 'x' });
  await turn(root, (cwd) => { fs.rmSync(path.join(cwd, 'code', 'old'), { recursive: true }); save(path.join(cwd, 'code', 'old'), 'いまはファイル'); });
  assert.equal(load(path.join(root, 'code', 'old')), 'いまはファイル');
});
test('検査に使うファイルは変えられない。検査される物は変えられる', () => {
  folder({ ...files, '箱庭/ゴール.md': GOAL({ products: '- 計算：code/a.mjs（検査 node code\\\\check.mjs code/a.mjs）', change: '- code' }) });
  assert.equal(copy.mayChange('code/check.mjs'), false);
  assert.equal(copy.mayChange('code/a.mjs'), true);
});
test('node --test も検査に使える', () => {
  const root = folder({ 'a.test.mjs': "import test from 'node:test';\ntest('x', () => {});\n", 'b.test.mjs': "import test from 'node:test';\ntest('y', () => { throw new Error('ここが違う'); });\n" });
  assert.equal(copy.runCheck('node --test a.test.mjs', root).ok, true);
  assert.equal(copy.runCheck('node --test b.test.mjs', root).ok, false);
});
test('作業くずが混じっても、残りの成果は入る', async () => {
  const root = folder({ ...files, '.gitignore': '*.log\n' });
  const r = await turn(root, (cwd) => {
    save(path.join(cwd, 'code', '新しい.mjs'), 'export const b = 2;\n');
    save(path.join(cwd, 'code', 'x.log'), 'くず');
    save(path.join(cwd, 'code', '.edge-preview', 'Default', '000003.dat'), 'くず');
    save(path.join(cwd, 'code', '.gitignore'), '# mine\n/preview/\n');
    save(path.join(cwd, 'code', 'preview', 'a.txt'), 'くず');
  });
  assert.match(load(r.project.baton), /取り込んだ変更: code\/\.gitignore、code\/新しい\.mjs/);
  assert.deepEqual(fs.readdirSync(path.join(root, 'code')).sort(), ['.gitignore', 'a.mjs', '新しい.mjs']);
});
test('取り込めなかった下書きは、読める文だけ残す', async () => {
  const root = folder(files);
  const r = await turn(root, (cwd) => {
    save(path.join(cwd, 'code', 'a.mjs'), '// だめ\n');
    fs.writeFileSync(path.join(cwd, 'code', 'dump.bin'), Buffer.from([0, 1, 2]));
  });
  assert.match(load(r.project.baton), /取り込まなかった/);
  assert.deepEqual(fs.readdirSync(r.project.extras), ['001_取り込めなかった_a.mjs']);
});
test('空白のある名前の検査も、検査される側は書き換えられない', async () => {
  const spaced = goal.replace('検査 node check.mjs', '検査 node "code/my check.mjs"');
  const root = folder({ ...files, '箱庭/ゴール.md': spaced, 'code/my check.mjs': 'console.log("よし");\n' });
  await turn(root, (cwd) => { save(path.join(cwd, 'code', 'my check.mjs'), 'process.exit(0);\n'); save(path.join(cwd, 'code', 'a.mjs'), 'export const a = 3;\n'); });
  assert.match(load(path.join(root, 'code', 'my check.mjs')), /よし/);
  assert.match(load(path.join(root, 'code', 'a.mjs')), /a = 3/);
});
test('使い捨てのコピーの場所は、利用者名に空白があっても記録に残らない', () => {
  const program = "const { clean } = await import(process.argv[1]); const { COPIES } = await import(process.argv[2]); const at = COPIES + (process.platform === 'win32' ? '\\\\' : '/') + 'copy-Ab12'; const slash = at.replaceAll('\\\\', '/'); console.log(JSON.stringify([at + '/本文.md', 'file:///' + slash.replaceAll(' ', '%20') + '/a.html', 'x ' + slash + '/b.md を直した'].map(clean)));";
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'John Doe-'));
  const at = (f) => pathToFileURL(path.join(import.meta.dirname, '..', 'lib', f)).href;
  const { stdout, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', program, at('copy.mjs'), at('project.mjs')], { encoding: 'utf8', env: { ...process.env, TEMP: home, TMP: home, TMPDIR: home } });
  fs.rmSync(home, { recursive: true, force: true });
  assert.deepEqual(JSON.parse(stdout || JSON.stringify(stderr)), ['本文.md', 'a.html', 'x b.md を直した']);
});
test('番の間に基準が上がっても、できあがっていた物は消せないし、短くもできない。良くした物は入る', async () => {
  const raised = files['箱庭/ゴール.md'].replace('3字以上', '100字以上');
  for (const [write, kept] of [[(at) => fs.rmSync(at), 'はじめ\nの文\n'], [(at) => save(at, 'あ'), 'はじめ\nの文\n'], [(at) => save(at, 'はじめより長い文\n'), 'はじめより長い文\n']]) {
    const root = folder(files);
    await turn(root, (cwd) => { save(path.join(root, '箱庭', 'ゴール.md'), raised); write(path.join(cwd, '本文.md')); });
    assert.equal(load(path.join(root, '本文.md')), kept);
  }
});
test('検査の名前を一重の引用符で囲んでも、同じ1つの名前として守り、動かす', async () => {
  const root = folder({ ...files, '箱庭/ゴール.md': goal.replace('検査 node check.mjs', "検査 node 'code/my check.mjs'"), 'code/my check.mjs': 'console.log("よし");\n' });
  const r = await turn(root, (cwd) => { save(path.join(cwd, 'code', 'my check.mjs'), 'process.exit(0);\n'); save(path.join(cwd, 'code', 'a.mjs'), 'export const a = 3;\n'); });
  assert.match(load(path.join(root, 'code', 'my check.mjs')), /よし/);
  assert.match(load(path.join(root, 'code', 'a.mjs')), /a = 3/);
  assert.doesNotMatch(load(r.project.baton), /検査に落ちる/);
});
test('一番上に書かれた .gitignore も、くずを外す', async () => {
  const root = folder({ ...files, '箱庭/ゴール.md': GOAL({ products: '- 本文：本文.md（3字以上）', change: '- .' }) });
  await turn(root, (cwd) => { save(path.join(cwd, '.gitignore'), 'code/private.txt\n*.log\n'); save(path.join(cwd, 'code', 'x.log'), 'くず'); save(path.join(cwd, 'code', 'b.mjs'), 'export const b = 2;\n'); });
  assert.deepEqual(fs.readdirSync(path.join(root, 'code')).sort(), ['a.mjs', 'b.mjs']);
});
test('同じ名前の下書きは、どちらも残る', async () => {
  const root = folder({ '箱庭/ゴール.md': GOAL({ change: '- a\n- b' }) });
  save(path.join(root, '箱庭', '状態.json'), '{"turn":0,"at":0,"narrow":0}');
  const r = await play({ answer(m, n, { cwd }) { save(path.join(cwd, 'a', 'index.md'), 'Aの原稿\n'); save(path.join(cwd, 'b', 'index.md'), 'Bの原稿\n'); return { problem: '時間切れ' }; } }, { turns: 1, root });
  const kept = fs.readdirSync(r.project.extras).map((f) => load(path.join(r.project.extras, f))).join('');
  assert.match(kept, /Aの原稿[\s\S]*Bの原稿|Bの原稿[\s\S]*Aの原稿/);
});
