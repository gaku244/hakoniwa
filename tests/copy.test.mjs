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

test('コピーに入る物と入らない物', () => {
  const root = folder({ ...files, '.env': 'KEY=1', 'my_credentials.json': '{}', 'data/raw/x.csv': '1', '箱庭/ゴール.md': `${goal}\n## 見せない所\n- data/raw\n` });
  save(path.join(root, 'まだ保存していない.md'), '下書き');
  save(path.join(root, 'big.txt'), 'x'.repeat(3 << 20));
  const at = copy.copyFolder();
  copy.lighten(at);
  const has = (f) => fs.existsSync(path.join(at, f));
  assert.deepEqual(['本文.md', 'まだ保存していない.md', '大きいファイル.txt', 'AGENTS_全文.md'].filter((f) => !has(f)), []);
  assert.deepEqual(['.env', 'my_credentials.json', 'data/raw/x.csv', 'big.txt'].filter(has), []);
  assert.match(load(path.join(at, 'AGENTS.md')), /RELAY\.md/);
  copy.throwAway(at);
  assert.ok(!fs.existsSync(at));
});
test('変えてよい所だけ戻り、履歴に残る。行の終わりの形は、もとのまま', async () => {
  const root = folder(files);
  fs.writeFileSync(path.join(root, '本文.md'), 'はじめ\r\nの文\r\n');
  const r = await turn(root, (cwd) => { save(path.join(cwd, '本文.md'), 'はじめ\n直した文\n'); save(path.join(cwd, 'code', 'new.mjs'), 'export default 2;\n'); save(path.join(cwd, 'check.mjs'), 'process.exit(0)\n'); save(path.join(cwd, 'AGENTS.md'), '乗っ取り\n'); });
  assert.equal(fs.readFileSync(path.join(root, '本文.md'), 'utf8'), 'はじめ\r\n直した文\r\n');
  assert.equal(load(path.join(root, 'code', 'new.mjs')), 'export default 2;\n');
  assert.equal(load(path.join(root, 'check.mjs')), CHECK);
  assert.equal(load(path.join(root, 'AGENTS.md')), '決まり\n');
  assert.match(load(r.project.baton), /取り込んだ変更: .*本文\.md/);
  assert.equal(git(root, 'status', '--porcelain').trim(), '');
});
test('検査に落ちた変更は戻らず、下書きとして残る', async () => {
  const root = folder(files);
  const r = await turn(root, (cwd) => save(path.join(cwd, 'code', 'a.mjs'), '// だめ\nexport const a = 2;\n'));
  assert.equal(load(path.join(root, 'code', 'a.mjs')), 'export const a = 1;\n');
  assert.match(load(r.project.baton), /できあがっていた計算が、検査に落ちる（だめと書いてある）/);
  assert.ok(fs.readdirSync(r.project.extras).some((f) => /取り込めなかった_a\.mjs/.test(f)));
});
test('文法のまちがいと、囲いの外に手を出すプログラムは戻らない', async () => {
  const root = folder(files);
  let r = await turn(root, (cwd) => save(path.join(cwd, 'code', 'b.mjs'), 'export const = 1;\n'));
  assert.match(load(r.project.baton), /文法が正しくない/);
  const out = path.join(root, '..', 'hako-escaped.txt').replaceAll('\\', '/');
  r = await turn(root, (cwd) => save(path.join(cwd, 'code', 'a.mjs'), `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(out)}, 'x');\n`));
  assert.match(load(r.project.baton), /計算が、検査に落ちる/);
  assert.ok(!fs.existsSync(out));
});
test('番の間に本人が書き換えたファイルは、上書きしない', async () => {
  const root = folder(files);
  const r = await turn(root, (cwd) => { save(path.join(cwd, '本文.md'), 'AIの文\n'); save(path.join(root, '本文.md'), '本人の文\n'); });
  assert.equal(load(path.join(root, '本文.md')), '本人の文\n');
  assert.match(load(r.project.baton), /番の間にほかの人が書き換えていた/);
});
test('番の間に本人がゴールを書きかえても、その番の仕事は無駄にならない', async () => {
  const root = folder(files);
  save(path.join(root, 'more', 'c.md'), 'c');
  const wider = await turn(root, (cwd) => { save(path.join(cwd, '本文.md'), '直した文\n'); save(path.join(root, '箱庭', 'ゴール.md'), goal.replace('- code', '- code\n- more')); });
  assert.equal(load(path.join(root, '本文.md')), '直した文\n');
  assert.match(load(wider.project.baton), /取り込んだ変更: 本文\.md/);
  const narrower = await turn(root, (cwd) => { save(path.join(cwd, '本文.md'), 'また直した文\n'); save(path.join(cwd, 'code', 'a.mjs'), 'export const a = 5;\n'); save(path.join(root, '箱庭', 'ゴール.md'), goal.replace('- 本文.md\n- code', '- code')); });
  assert.equal(load(path.join(root, '本文.md')), '直した文\n');
  assert.match(load(narrower.project.baton), /取り込んだ変更: code\/a\.mjs/);
});
test('保存していなかった本人の文も、履歴に残してから直す', async () => {
  const root = folder(files);
  save(path.join(root, '本文.md'), '本人の下書き\n');
  await turn(root, (cwd) => save(path.join(cwd, '本文.md'), 'AIが直した文\n'));
  assert.equal(load(path.join(root, '本文.md')), 'AIが直した文\n');
  assert.match(git(root, 'log', '-p', '--', '本文.md'), /\+本人の下書き/);
});
test('秘密らしい物と、.gitignore で外した物は戻らない', async () => {
  const root = folder(files);
  let r = await turn(root, (cwd) => save(path.join(cwd, '本文.md'), `鍵 ghp_${'a'.repeat(36)}\n`));
  assert.match(load(r.project.baton), /秘密らしい文字列/);
  r = await turn(root, (cwd) => save(path.join(cwd, 'code', 'private.txt'), 'x\n'));
  assert.doesNotMatch(load(r.project.baton), /取り込んだ変更/);
  assert.ok(!fs.existsSync(path.join(root, 'code', 'private.txt')));
});
test('次の人には、前の人が変えた所が渡る', async () => {
  const root = folder(files);
  let seen = '';
  await play({ answer(m, n, { cwd }) { if (n === 1) save(path.join(cwd, '本文.md'), '前の人の文\n'); else seen = load(path.join(cwd, '変更.txt')); return say(false); } }, { turns: 2, root });
  assert.match(seen, /\+前の人の文/);
});
test('番の間に本人が基準を上げても、その番の仕事は無駄にならない', async () => {
  const root = folder(files);
  const r = await turn(root, (cwd) => {
    save(path.join(cwd, '本文.md'), '前より長い文\n');
    save(path.join(cwd, 'code', 'a.mjs'), 'export const a = 7;\n');
    save(path.join(root, '箱庭', 'ゴール.md'), goal.replace('3字以上', '200字以上'));
  });
  assert.match(load(r.project.baton), /取り込んだ変更: .*。まだ：本文はまだ短い/);
  assert.match(load(path.join(root, 'code', 'a.mjs')), /a = 7/);
});
test('AIが自分で書いた .gitignore の「*」も効く。前からある点つきフォルダの仕事は戻る', async () => {
  const root = folder({ ...files, 'code/.theme/a.md': '前からある\n' });
  const r = await turn(root, (cwd) => {
    save(path.join(cwd, 'code', '.gitignore'), '*.log\n');
    save(path.join(cwd, 'code', 'debug.log'), 'x\n');
    save(path.join(cwd, 'code', '.profile', 'cache.txt'), 'x\n');
    save(path.join(cwd, 'code', '.theme', 'a.md'), '直した\n');
  });
  assert.ok(!fs.existsSync(path.join(root, 'code', 'debug.log')));
  assert.ok(!fs.existsSync(path.join(root, 'code', '.profile')));
  assert.equal(load(path.join(root, 'code', '.theme', 'a.md')), '直した\n');
  assert.match(load(r.project.baton), /取り込んだ変更/);
});
test('途中で止まった番の下書きにも、外した物と鍵は残らない', async () => {
  const root = folder(files);
  await play({ answer(m, n, { cwd }) {
    if (n > 1) return say(false);
    for (const [f, text] of [['private.txt', 'x\n'], ['token.json', '{}\n'], ['b.mjs', 'export const b = 1;\n']]) save(path.join(cwd, 'code', f), text);
    return { problem: '時間切れ' };
  } }, { turns: 1, root });
  const kept = fs.readdirSync(path.join(root, '箱庭', '資料')).join(' ');
  assert.match(kept, /途中_b\.mjs/);
  assert.doesNotMatch(kept, /private|token/);
});
test('箱庭のフォルダを .gitignore に入れても、ほかの成果は履歴に残る', async () => {
  const root = folder(files); // the goal is in the history already
  save(path.join(root, '.gitignore'), 'code/private.txt\n箱庭/\n');
  git(root, 'commit', '-q', '-am', 'ignore');
  const said = [];
  const log = console.log;
  console.log = (t) => said.push(t);
  try { copy.store('ためし', ['本文.md', '箱庭/ゴール.md']); } finally { console.log = log; }
  save(path.join(root, '本文.md'), '直した文\n');
  save(path.join(root, '箱庭', 'ゴール.md'), `${goal}\nもっと\n`);
  save(path.join(root, '箱庭', '点検', '202601010000_Codex.md'), '新しい\n');
  console.log = (t) => said.push(t);
  try { copy.store('ためし2', ['本文.md']); } finally { console.log = log; }
  assert.deepEqual(said, []);
  const last = git(root, 'show', '--name-only', '--format=%s', 'HEAD');
  assert.match(last, /ためし2[\s\S]*本文\.md/);
  assert.doesNotMatch(last, /点検/);
});
