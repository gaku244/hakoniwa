// What leaves the folder, what comes back, and what never does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { GOAL, copy, folder, git, load, play, save, say } from './stage.mjs';

const goal = GOAL({ products: '- 本文：本文.md（3字以上）\n- 計算：code/a.mjs（検査 node check.mjs）', change: '- 本文.md\n- code' });
const CHECK = "import fs from 'node:fs';\nconst t = fs.readFileSync('code/a.mjs', 'utf8');\nif (t.includes('だめ')) { console.log('だめと書いてある'); process.exit(1); }\nawait import(new URL('./code/a.mjs', import.meta.url));\nconsole.log('よし');\n";
const files = { '箱庭/ゴール.md': goal, '本文.md': 'はじめ\nの文\n', 'code/a.mjs': 'export const a = 1;\n', 'check.mjs': CHECK, 'AGENTS.md': '決まり\n', '.gitignore': 'code/private.txt\n' };
const turn = (root, write) => save(path.join(root, '箱庭', '状態.json'), '{"turn":0,"at":0,"narrow":0}') ?? play({ answer(m, n, { cwd }) { write(cwd); return say(false); } }, { turns: 1, root });

test('変更の一覧に、見せない所と鍵は出ない', () => {
  const root = folder({ ...files, '下書き/秘.md': 'まえ', 'my_token.txt': 'まえ', '箱庭/ゴール.md': `${goal}\n## 見せない所\n- 下書き\n` });
  const since = git(root, 'rev-parse', 'HEAD').trim();
  for (const f of ['下書き/秘.md', 'my_token.txt', '本文.md', '下書き/新しい.md']) save(path.join(root, f), 'ひみつの中身');
  const at = copy.copyFolder();
  copy.news(at, since);
  assert.match(load(path.join(at, '変更.txt')), /本文\.md/);
  assert.equal(load(path.join(at, '変更.txt')).match(/ひみつの中身/g).length, 1);
  copy.news(at, since, ['下書き/秘.md']);
  assert.doesNotMatch(load(path.join(at, '変更.txt')), /ひみつ|まえ/);
  copy.throwAway(at);
});
test('本人の下書きは、箱庭のフォルダにあっても履歴に入れない', async () => {
  const root = folder(files);
  save(path.join(root, '箱庭', '資料', '私のメモ.md'), '下書き');
  await turn(root, (cwd) => save(path.join(cwd, 'relay_out', 'lab.mjs'), '1'));
  assert.equal(git(root, 'status', '--porcelain', '-uall').trim(), '?? 箱庭/資料/私のメモ.md');
});
test('古い文字コードの日本語を壊さない', async () => {
  const sjis = Buffer.from([0x82, 0xa0, 0x0d, 0x0a]);
  const root = folder(files);
  fs.writeFileSync(path.join(root, 'code', 'old.txt'), sjis);
  const next = Buffer.from([0x82, 0xa2, 0x0d, 0x0a]);
  await turn(root, (cwd) => fs.writeFileSync(path.join(cwd, 'code', 'old.txt'), next));
  assert.deepEqual(fs.readFileSync(path.join(root, 'code', 'old.txt')), next);
});
test('履歴も名前も無いフォルダでも始められ、待たせてある変更に手を出さない', () => {
  const root = folder();
  fs.rmSync(path.join(root, '.git'), { recursive: true, force: true });
  copy.history();
  assert.match(git(root, 'log', '--format=%s'), /Before the first relay/);
  assert.equal(git(root, 'ls-files'), '');
  fs.rmSync(path.join(root, '.git'), { recursive: true, force: true });
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  copy.history();
  assert.match(git(root, 'status', '--porcelain'), /^A /m);
  assert.equal(git(root, 'log', '--name-only', '--format=').trim(), '');
});
test('箱庭のフォルダを履歴から外しても、続きが動き、次の人はバトンを読める', async () => {
  const root = folder({ ...files, '.gitignore': '箱庭/\n' });
  git(root, 'rm', '-r', '-q', '--cached', '箱庭');
  git(root, 'commit', '-q', '-m', 'the box stays private');
  let seen = '';
  await play({ answer(m, n, { cwd }) { if (n === 1) save(path.join(cwd, '本文.md'), '前の人の文\n'); else seen = load(path.join(cwd, '箱庭', 'バトン.md')); return say(false); } }, { turns: 2, root });
  assert.match(seen, /わたし/);
  assert.match(git(root, 'log', '--format=%s'), /Relay turn 1/);
  assert.doesNotMatch(git(root, 'log', '--name-only', '--format=', '-2'), /箱庭/);
});
