// What leaves the folder, what comes back, and what never does.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { GOAL, copy, folder, git, here, load, play, save, say } from './stage.mjs';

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
// Git calls a file that went elsewhere one change and names only the new place.
const long = (word) => Array.from({ length: 30 }, (_, i) => `${word}の${i}行目\n`).join('');
const manyRecords = () => {
  const root = folder(files);
  for (let i = 1; i <= 14; i++) save(path.join(here().records, `${String(i).padStart(3, '0')}_202601010000_Codex.md`), long(`第${i}回`));
  copy.store('fourteen turns');
  return root;
};
test('古い記録を「昔」へ移すと、元の場所から消えたことも履歴に入る', () => {
  const root = manyRecords();
  copy.tidy();
  copy.store('tidy');
  assert.equal(git(root, 'status', '--porcelain', '-uall'), '');
  assert.equal(git(root, 'ls-files').match(/00[12]_\d+_Codex\.md/g).length, 2);
});
test('前の版が残した「消した」も、次の回に履歴へ入る', () => {
  const root = manyRecords();
  copy.tidy();
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'only the new places', '--', '箱庭/記録/昔');
  assert.match(git(root, 'status', '--porcelain'), /^D /m);
  copy.store('next');
  assert.equal(git(root, 'status', '--porcelain', '-uall'), '');
});
test('番の中で名前を変えたファイルは、元の名前が消えたことも履歴に入る', async () => {
  const root = folder({ ...files, 'code/古い名前.txt': long('話') });
  await turn(root, (cwd) => fs.renameSync(path.join(cwd, 'code', '古い名前.txt'), path.join(cwd, 'code', '新しい名前.txt')));
  assert.equal(fs.existsSync(path.join(root, 'code', '新しい名前.txt')), true);
  assert.equal(git(root, 'status', '--porcelain', '-uall'), '');
});
test('見せないファイルが別の名前に移っても、変更の一覧に元の中身は出ない', () => {
  const root = folder({ ...files, 'my_token.txt': `${long('話')}ひみつの行\n` });
  const since = git(root, 'rev-parse', 'HEAD').trim();
  fs.rmSync(path.join(root, 'my_token.txt'));
  save(path.join(root, 'code', '話.txt'), long('話'));
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'moved');
  const at = copy.copyFolder();
  copy.news(at, since);
  assert.match(load(path.join(at, '変更.txt')), /話の3行目/);
  assert.doesNotMatch(load(path.join(at, '変更.txt')), /ひみつ|my_token/);
  copy.throwAway(at);
});
// What Gemini found in 1.1.1.
test('フォルダを同じ名前のファイルに替える番で、中の鍵や外した物が履歴の待ち列に入らない', async () => {
  const root = folder({ ...files, '.gitignore': 'ignored.txt\n', 'code/item/inside.txt': 'なか\n' });
  save(path.join(root, 'code', 'item', '.env'), 'KEY=1');
  save(path.join(root, 'code', 'item', 'ignored.txt'), '外した物');
  const r = await turn(root, (cwd) => { fs.rmSync(path.join(cwd, 'code', 'item'), { recursive: true }); save(path.join(cwd, 'code', 'item'), 'ファイルになった\n'); });
  assert.doesNotMatch(git(root, 'ls-files'), /\.env|ignored\.txt/);
  assert.doesNotMatch(git(root, 'log', '--name-only', '--format='), /\.env|ignored\.txt/);
  assert.equal(load(path.join(root, 'code', 'item', '.env')), 'KEY=1');
  assert.equal(git(root, 'status', '--porcelain', '--', 'code'), '?? code/item/.env\n');
  const record = load(path.join(here().records, fs.readdirSync(here().records).at(-1)));
  assert.ok(!record.includes(path.basename(root)), 'the record names the folder of this computer');
  assert.match(record, /code\/item/);
  assert.ok(r);
});
test('ファイルを同じ名前のフォルダに替えた番も、履歴に入る', async () => {
  const root = folder({ ...files, 'code/item': 'ファイル\n' });
  await turn(root, (cwd) => { fs.rmSync(path.join(cwd, 'code', 'item')); save(path.join(cwd, 'code', 'item', 'inside.txt'), 'なか\n'); });
  assert.equal(load(path.join(root, 'code', 'item', 'inside.txt')), 'なか\n');
  assert.equal(git(root, 'status', '--porcelain', '-uall'), '');
  assert.match(git(root, 'ls-files'), /code\/item\/inside\.txt/);
});
test('本人が自分で消すと決めた記録を、先回りして履歴に入れない', () => {
  const root = manyRecords();
  git(root, 'rm', '-q', '箱庭/記録/005_202601010000_Codex.md');
  save(path.join(root, '箱庭', 'バトン.md'), '次');
  copy.store('next');
  assert.equal(git(root, 'status', '--porcelain', '-uall'), 'D  箱庭/記録/005_202601010000_Codex.md\n');
});
test('見せない所は、大文字と小文字がちがっても見せない', () => {
  const root = folder({ ...files, 'Private/note.txt': 'まえ\n', '箱庭/ゴール.md': `${goal}\n## 見せない所\n- private\n` });
  const since = git(root, 'rev-parse', 'HEAD').trim();
  save(path.join(root, 'Private', 'note.txt'), 'ひみつの中身');
  save(path.join(root, 'Private', 'new.txt'), 'ひみつの中身');
  const at = copy.copyFolder();
  copy.news(at, since);
  assert.equal(fs.existsSync(path.join(at, 'Private')), false);
  assert.doesNotMatch(load(path.join(at, '変更.txt')), /ひみつ|まえ/);
  copy.news(at, since, ['Private/note.txt']);
  assert.doesNotMatch(load(path.join(at, '変更.txt')), /ひみつ|まえ/);
  copy.throwAway(at);
});
// What Codex found in 1.1.2.
const record = () => load(path.join(here().records, fs.readdirSync(here().records).filter((f) => f.endsWith('.md')).at(-1)));
test('書き戻しの途中で失敗したら、フォルダに替わりかけたファイルも元に戻る', async () => {
  const root = folder({ ...files, 'code/item': 'もとの原稿\n', 'code/z': 'z'.repeat(3 << 20) }); // z is too big for a copy, so a runner cannot know of it
  await turn(root, (cwd) => {
    fs.rmSync(path.join(cwd, 'code', 'item'));
    save(path.join(cwd, 'code', 'item', 'inside.txt'), 'なか\n');
    save(path.join(cwd, 'code', 'z', 'new.txt'), '入らない\n');
  });
  assert.equal(fs.statSync(path.join(root, 'code', 'item')).isFile(), true);
  assert.equal(load(path.join(root, 'code', 'item')), 'もとの原稿\n');
  assert.equal(git(root, 'status', '--porcelain', '-uall', '--', 'code'), '');
  assert.match(record(), /元のままにした/);
});
test('「昔」に同じ名前の記録があっても、両方が残る', () => {
  const root = manyRecords();
  const name = '001_202601010000_Codex.md';
  save(path.join(here().records, '昔', name), '前からあった記録\n');
  copy.tidy();
  const old = path.join(here().records, '昔');
  const texts = fs.readdirSync(old).map((f) => load(path.join(old, f)));
  assert.ok(texts.includes('前からあった記録\n'));
  assert.ok(texts.includes(long('第1回')));
  copy.store('tidy');
  assert.equal(git(root, 'status', '--porcelain', '-uall'), '');
});
test('見せない所は、括弧のある名前でも、書き方がちがっても見せない', () => {
  const hide = (...list) => `${goal.replace('- 本文：本文.md（3字以上）', '- 本文：本文.md（3字以上）\n- メモ：code//private/memo.txt')}\n## 見せない所\n${list.map((l) => `- ${l}\n`).join('')}`;
  const root = folder({ ...files, '下書き（未公開）/秘.md': 'ひみつ', '日記/秘.md': 'ひみつ', 'code/private/memo.txt': 'ひみつ', 'か\u3099/秘.md': 'ひみつ', '（未公開）案/秘.md': 'ひみつ', '箱庭/ゴール.md': hide('（ここに書いた物は見せない）', '（未公開）案', '下書き（未公開）', '日記（まだ見せない）', 'code/./private/', 'が') });
  const at = copy.copyFolder();
  const there = fs.readdirSync(at, { recursive: true }).filter((f) => fs.statSync(path.join(at, f)).isFile() && load(path.join(at, f)).includes('ひみつ'));
  assert.deepEqual(there, []);
  copy.throwAway(at);
  assert.ok(root);
});
test('AIが、見せない所や鍵の名前に新しいファイルを作っても、取り込まず、そう知らせる', async () => {
  const root = folder({ ...files, 'code/private/memo.txt': 'わたしのメモ\n', '箱庭/ゴール.md': `${goal}\n## 見せない所\n- code/private\n` });
  const first = git(root, 'rev-parse', 'HEAD').trim();
  await turn(root, (cwd) => {
    for (const f of ['code/private/new.txt', 'code/private/memo.txt', 'code/item/.env']) save(path.join(cwd, f), 'AIが作った\n');
    save(path.join(cwd, 'code', 'b.txt'), 'よい物\n');
  });
  for (const f of ['code/private/new.txt', 'code/item/.env']) assert.equal(fs.existsSync(path.join(root, f)), false, f);
  assert.equal(load(path.join(root, 'code', 'private', 'memo.txt')), 'わたしのメモ\n');
  assert.equal(load(path.join(root, 'code', 'b.txt')), 'よい物\n');
  assert.doesNotMatch(git(root, 'log', '--name-only', '--format=', `${first}..HEAD`), /private|\.env/);
  assert.match(record(), /取り込まなかった物.*code\/item\/\.env/);
});
test('本人がふつうに消した記録や資料を、先回りして履歴に入れない', () => {
  const root = manyRecords();
  const [a, b] = ['箱庭/記録/005_202601010000_Codex.md', '箱庭/資料/001_202601010000_Codex.md'];
  save(path.join(root, b), '資料\n');
  copy.store('one more');
  copy.tidy();
  copy.store('tidy');
  for (const f of [a, b]) fs.rmSync(path.join(root, f));
  save(path.join(root, '箱庭', 'バトン.md'), '次');
  copy.store('next');
  assert.equal(git(root, 'status', '--porcelain', '-uall'), ` D ${a}\n D ${b}\n`);
});
test('フォルダがファイルに替わった時、前にそこにあった鍵は変更の一覧に出ない', () => {
  const root = folder({ ...files, 'code/item/my_token.txt': 'ひみつ\n', 'code/item/話.txt': '話\n' });
  const since = git(root, 'rev-parse', 'HEAD').trim();
  fs.rmSync(path.join(root, 'code', 'item'), { recursive: true });
  save(path.join(root, 'code', 'item'), 'ファイルになった\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'a file now');
  const at = copy.copyFolder();
  copy.news(at, since, ['code/item', 'code/item/話.txt']);
  assert.match(load(path.join(at, '変更.txt')), /ファイルになった/);
  assert.doesNotMatch(load(path.join(at, '変更.txt')), /ひみつ|my_token/);
  copy.news(at, since, ['code/item/my_token.txt']);
  assert.doesNotMatch(load(path.join(at, '変更.txt')), /ひみつ|my_token|ファイルになった/);
  copy.throwAway(at);
});
