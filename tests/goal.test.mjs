// The goal: what is read from it, that nothing ends before it is met, and that questions go to the others first.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { GOAL, ballot, folder, full, load, lowUntil, openProject, play, problems, readGoal, save, say } from './stage.mjs';

test('ゴールの紙を読む', () => {
  const g = readGoal('# 論文の下書き\n\n## できあがるもの\n（例：- だめ：だめ.md）\n- 企画書：企画書_まだ.md（2000字以上）\n- prototype/まだ やれる.html（検査 node scripts/check.mjs --all）\n- 図\n\n## 変えてよい所\n- 企画書_まだ.md\n- ./prototype/\n- ../外\n- C:\\Users\\x\n\n## だれのため\n査読する人\n\n## 見せない所\n- data\\raw\n\n## 資料の地図\n- a.md：大事な表\n- b.md\n\n## GitHubへ送る\nはい\n');
  assert.equal(g.name, '論文の下書き');
  assert.deepEqual(g.products, [{ name: '企画書', file: '企画書_まだ.md', least: 2000, check: null, scenes: [] }, { name: 'まだ やれる', file: 'prototype/まだ やれる.html', least: 1, check: 'node scripts/check.mjs --all', scenes: [] }, { name: '図', file: '図', least: 1, check: null, scenes: [] }]);
  assert.deepEqual(g.mayChange, ['企画書_まだ.md', 'prototype']);
  assert.equal(g.reader, '査読する人');
  assert.deepEqual(g.hidden, ['data/raw']);
  assert.deepEqual(g.shelf, [{ file: 'a.md', what: '大事な表' }, { file: 'b.md', what: '' }]);
  assert.equal(g.push, true);
});
test('ゴールの書き方が少しゆれても読める', () => {
  const g = readGoal('# x\n\n## できあがるもの\n企画書：`企画書.md`（800字以上）\n* 試作：./a/b.html（検査 node check.mjs a.mjs、800字以上｜写真 #はじめ #崖）\n\n## 変えてよい所\n- `README.md`\n- 原稿.md（本文だけ）\nprototype\\src\n- ./\n（ここは注）\n');
  assert.deepEqual(g.products, [{ name: '企画書', file: '企画書.md', least: 800, check: null, scenes: [] }, { name: '試作', file: 'a/b.html', least: 800, check: 'node check.mjs a.mjs', scenes: ['#はじめ', '#崖'] }]);
  assert.deepEqual(g.mayChange, ['README.md', '原稿.md', 'prototype/src', '.']);
});
test('英語の見出しでも書ける', () => {
  const g = readGoal('# My game\n\nMake it fun\n\n## Deliverables\n- Plan: plan.md (2000 characters)\n- Prototype: out/game.html (check node check.mjs, pictures #start)\n\n## May change\n- plan.md\n- out\n\n## For whom\n- a beginner\n\n## Hidden\n- private\n\n## Map\n- notes.md: old notes\n\n## Push\nyes\n');
  assert.deepEqual(g, { name: 'My game', products: [{ name: 'Plan', file: 'plan.md', least: 2000, check: null, scenes: [] }, { name: 'Prototype', file: 'out/game.html', least: 1, check: 'node check.mjs', scenes: ['#start'] }], mayChange: ['plan.md', 'out'], hidden: ['private'], shelf: [{ file: 'notes.md', what: 'old notes' }], reader: 'a beginner', push: true });
});
test('始める前に、終われないゴールを知らせる', () => {
  const why = (goal, files = {}) => problems(openProject(folder({ ...files, '箱庭/ゴール.md': goal }))).join('');
  assert.equal(why(GOAL({ products: '- 企画書：企画書.md', change: '- 企画書.md' })), '');
  assert.equal(why(GOAL({ products: '- 企画書：企画書.md', change: '- .' })), '');
  assert.match(why(GOAL({ products: '- 企画書：企画書.md' })), /「企画書」を作る場所が「変えてよい所」にない/);
  assert.equal(why(GOAL({ products: '- 企画書：企画書.md' }), { '企画書.md': 'ある' }), '');
  assert.match(why(GOAL({ products: '企画書を作ってほしい', change: '- .' })), /どのファイルか分かりません/);
  for (const paper of ['ゴールのひな形.md', 'goal-template.en.md']) assert.match(why(load(path.join(import.meta.dirname, '..', paper))), /まだ書かれていません/);
});
test('ひな形のままなら、勝手に何かを始めない', () => {
  const g = readGoal(load(path.join(import.meta.dirname, '..', 'ゴールのひな形.md')));
  assert.deepEqual([g.products, g.mayChange, g.hidden, g.shelf, g.push, g.reader], [[], [], [], [], false, '初めて使う人']);
});
test('できあがる物がそろうまで、投票は始まらない', async () => {
  let made = false;
  const r = await play({ products: () => [{ name: '企画書', done: made, why: 'まだない' }], answer: (m, n) => { if (n === 6) made = true; return say(true); } });
  const [before, after] = r.order.split(/ (?=v:)/);
  assert.equal(before.split(' ').length, 6);
  assert.ok(after);
  assert.match(r.briefs[0], /企画書：まだない。これを先に/);
  assert.equal(r.end.done, true);
});
test('途中でゴールが変わったら、次の人から新しいゴールで動き、投票はやり直す', async () => {
  const root = folder();
  const r = await play({ answer(m, n) { if (n === 2) save(path.join(root, '箱庭', 'ゴール.md'), GOAL({ more: '\n## 追加\n英語版も作る\n' })); return say(true); } }, { root });
  assert.match(r.briefs[2], /英語版も作る/);
  assert.equal(r.order.split(' ')[2], 'Claude'); // no vote right after the change
  assert.match(r.end.text, /3対0/);
});

const QUESTION = '## 相談したいこと\n質問: 赤と青のどちらにするか\nA: 赤にする\nB: 青にする\n推し: A。目立つから\n';
const advice = (pick, him = 'いいえ') => ({ answer: `## 質問1\n選ぶ: ${pick}\n本人に聞くべき: ${him}\n理屈: 調べたら${pick}がよかった\n人の心: https://example.com\n` });
test('質問はほかの2人に聞き、多い方に決まり、次の人に伝わる', async () => {
  const r = await play({ answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice: () => advice('B') }, { turns: 2 });
  assert.equal(r.order, 'Codex q:Gemini q:Claude Gemini*');
  assert.match(load(r.project.decided), /赤と青のどちらにするか → 青にする（2対1）/);
  assert.match(r.briefs.at(-1), /もう決まったこと[\s\S]*青にする/);
  const paper = r.briefs.find((b) => b.startsWith('# 相談'));
  assert.doesNotMatch(paper, /推し: A。目立つから|仲間（Codex）|聞いた人: /); // who asks, and what that one would like, stays hidden
  assert.equal(load(r.project.friends), '');
  assert.equal(load(r.project.asks), '');
});
test('意見が割れたら、聞いた人の推しで仮決めする', async () => {
  const r = await play({ answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice: (m) => advice(m === 'Gemini' ? 'B' : '別案（紫にする）') }, { turns: 1 });
  const s = await play({ answer: () => say(false), advice: (m) => advice(m === 'Gemini' ? 'B' : '別案（紫にする）') }, { turns: 1, root: r.root });
  assert.match(load(s.project.decided), /赤にする（割れたので、聞いた人の推しで仮決め。GeminiはB、Claudeは別案「紫にする/);
});
test('全員が「本人に聞くべき」と言った時だけ、本人への質問になる', async () => {
  const once = (him) => play({ answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice: (m) => advice('A', him(m)) }, { turns: 2 });
  assert.match(load((await once(() => 'はい。好みなので')).project.asks), /赤と青のどちらにするか（A：赤にする／B：青にする）/);
  assert.equal(load((await once((m) => (m === 'Gemini' ? 'はい' : 'いいえ'))).project.asks), '');
});
test('答えられる人が休みなら、待ってから聞く', async () => {
  const r = await play({ quota: (m, t) => (m === 'Codex' ? full() : lowUntil(0.9)(m, t)), answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice: () => advice('A') }, { turns: 2 });
  assert.ok(r.hours >= 0.9);
  assert.match(load(r.project.decided), /赤にする（3対0）/);
});
test('変えてよい所があれば作る回になり、投票の紙にもゴールが載る', async () => {
  const root = folder({ '箱庭/ゴール.md': GOAL({ change: '- 本文.md' }), '本文.md': 'a\n' });
  const r = await play({ answer: () => say(true), ballot: () => ballot(true) }, { root });
  assert.match(r.briefs[0], /変えてよいのは 本文\.md だけ/);
  assert.match(r.briefs.find((b) => b.startsWith('# 投票')), /よくする/);
  assert.ok(fs.existsSync(path.join(root, '箱庭', '記録')));
});
test('英語でよくある書き方の、どれでも読める', () => {
  const g = readGoal('# x\n\n## DELIVERABLES\n- Design document: design.md (2,000 characters)\n- plan.md: the plan (300 chars)\n- Game: out/game.html (Pictures: #start #end, check node check.mjs)\n- 絵：絵.html（写真 #はじめ、#おわり、検査 node a.mjs）\n\n## May Change\n- out\n\n## For Whom\n- my sister\n\n## push\nYes\n');
  assert.deepEqual(g.products.map((p) => [p.name, p.file, p.least, p.check, p.scenes.join(' ')]), [['Design document', 'design.md', 2000, null, ''], ['the plan', 'plan.md', 300, null, ''], ['Game', 'out/game.html', 1, 'node check.mjs', '#start #end'], ['絵', '絵.html', 1, 'node a.mjs', '#はじめ #おわり']]);
  assert.deepEqual([g.mayChange, g.reader, g.push], [['out'], 'my sister', true]);
});
test('短い下書きがあるだけの物や、触れない場所の物も、終われないと知らせる', () => {
  const why = (goal, files = {}) => problems(openProject(folder({ ...files, '箱庭/ゴール.md': goal }))).join('');
  const short = { '企画書.md': 'まだ5字' };
  assert.match(why(GOAL({ products: '- 企画書：企画書.md（2000字以上）' }), short), /「企画書」を作る場所が「変えてよい所」にない/);
  assert.equal(why(GOAL({ products: '- 企画書：企画書.md（2000字以上）', change: '- 企画書.md' }), short), '');
  assert.match(why(GOAL({ products: '- まとめ：箱庭/まとめ.md（100字以上）', change: '- .' })), /箱庭が書きかえない場所/);
  assert.match(why(GOAL({ change: '- .github' })), /\.github は、安全のため/);
});
test('括弧のある名前の物も数え、読めない行は始める前に見せる', () => {
  const g = readGoal(GOAL({ products: '- 企画：企画書（最新版）.md（2000字以上）\n- Draft: draft (1).md\n- 絵（表紙）：表紙.png' }));
  assert.deepEqual(g.products.map((p) => [p.name, p.file, p.least]), [['企画', '企画書（最新版）.md', 2000], ['Draft', 'draft (1).md', 1], ['絵（表紙）', '表紙.png', 1]]);
  const why = problems(openProject(folder({ '企画書.md': 'ある', '箱庭/ゴール.md': GOAL({ products: '- 企画書：企画書.md\n- よい絵（たくさん）をかく', change: '- .' }) })));
  assert.equal(why.length, 1);
  assert.match(why[0], /よい絵（たくさん）をかく/);
});
test('名前の頭が同じ物を、取り違えない', async () => {
  const products = '- chapter-1-the-beginning.md\n- chapter-2-the-beginning.md\n- a/index.md\n- b/index.md';
  const names = readGoal(GOAL({ products })).products.map((p) => p.name);
  assert.equal(new Set(names).size, 4);
  const root = folder({ '箱庭/ゴール.md': GOAL({ products, change: '- .' }), 'chapter-1-the-beginning.md': '1章\n' });
  save(path.join(root, '箱庭', '状態.json'), '{"turn":0,"at":0,"narrow":0}');
  await play({ answer(m, n, { cwd }) { save(path.join(cwd, 'chapter-1-the-beginning.md'), '1章を直した\n'); return say(false); } }, { root, turns: 1 });
  assert.equal(load(path.join(root, 'chapter-1-the-beginning.md')), '1章を直した\n'); // the second chapter does not exist yet
});
test('空の原稿は、始める前も「まだない」と同じに見る', () => {
  const why = (text) => problems(openProject(folder({ '企画書.md': text, '箱庭/ゴール.md': GOAL({ products: '- 企画書：企画書.md' }) }))).join('');
  assert.match(why(''), /いつまでも完成しません/);
  assert.equal(why('ある'), '');
});
test('相談された人には、だれが聞いたかも推しも、どこからも見えない', async () => {
  const seen = [];
  const all = (at) => fs.readdirSync(at, { recursive: true }).filter((f) => f.endsWith('.md')).map((f) => load(path.join(at, f))).join('\n');
  await play({ answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice(m, cwd) { seen.push(all(cwd)); return advice('B'); } }, { turns: 1, root: folder({ '箱庭/決まったこと.md': '- 前に決めたこと\n' }) }).then((r) => play({ answer: () => say(false), advice(m, cwd) { seen.push(all(cwd)); return advice('B'); } }, { turns: 1, root: r.root }));
  assert.equal(seen.length, 2);
  for (const text of seen) {
    assert.match(text, /赤と青のどちらにするか/);
    assert.match(text, /前に決めたこと/);
    assert.doesNotMatch(text, /目立つから|聞いた人/);
  }
});
test('相談の質問と同じ文がゴールや決まったことにあっても、相談された人はそれを読める', async () => {
  const seen = [];
  const root = folder({ '箱庭/ゴール.md': GOAL({ more: '\n## 迷っていること\n- 赤と青のどちらにするか\n' }), '箱庭/決まったこと.md': '赤と青のどちらにするか → まだ\n' });
  await play({ answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice(m, cwd) { seen.push(['ゴール.md', '決まったこと.md', 'バトン.md'].map((f) => fs.existsSync(path.join(cwd, '箱庭', f)))); return { answer: '## 質問1\n選ぶ: A\n本人に聞くべき: いいえ\n理屈: x\n' }; } }, { turns: 1, root });
  await play({ answer: () => say(false), advice(m, cwd) { seen.push(['ゴール.md', '決まったこと.md', 'バトン.md'].map((f) => fs.existsSync(path.join(cwd, '箱庭', f)))); return advice('B'); } }, { turns: 1, root });
  assert.ok(seen.length);
  for (const s of seen) assert.deepEqual(s, [true, true, false]);
});
test('見せない所にした「決まったこと」や「監督の言葉」は、渡す指示の中にも出ない', async () => {
  const papers = [];
  const root = folder({ '箱庭/ゴール.md': GOAL({ more: '\n## 見せない所\n- 箱庭/決まったこと.md\n- 箱庭/監督の言葉.md\n- 箱庭/だめだった方法.md\n' }), '箱庭/決まったこと.md': '- ひみつの決定\n', '箱庭/監督の言葉.md': '- ひみつの言葉\n', '箱庭/だめだった方法.md': '- ひみつの失敗\n' });
  const r = await play({ answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice: () => advice('B') }, { turns: 2, root });
  papers.push(...r.briefs);
  assert.ok(papers.some((p) => p.startsWith('# 相談')));
  for (const p of papers) assert.doesNotMatch(p, /ひみつ/);
});
test('相談された人には、資料に残した推しも、状態の中の名前も見えない', async () => {
  const seen = [];
  const texts = (at) => fs.readdirSync(at, { recursive: true }).filter((f) => !/^\.git[\\/]/.test(f) && fs.statSync(path.join(at, f)).isFile()).map((f) => [f, load(path.join(at, f))]);
  const answer = (m, n, { cwd }) => { if (n === 1) save(path.join(cwd, 'relay_out', 'memo.txt'), '赤と青のどちらにするか。わたしは青を推す\n'); return say(n === 1, { more: n === 1 ? QUESTION : '' }); };
  const root = folder();
  await play({ answer, advice(m, cwd) { seen.push(texts(cwd)); return advice('B'); } }, { turns: 1, root });
  await play({ answer: () => say(false), advice(m, cwd) { seen.push(texts(cwd)); return advice('B'); } }, { turns: 1, root });
  assert.equal(seen.length, 2);
  for (const all of seen) {
    assert.equal(all.some(([f]) => /状態\.json|memo\.txt/.test(f)), false);
    assert.doesNotMatch(all.map(([, t]) => t).join('\n'), /わたしは青を推す/);
  }
});
test('箱庭のフォルダを丸ごと「見せない所」にしても、相談は止まらない', async () => {
  const root = folder({ '箱庭/ゴール.md': GOAL({ more: '\n## 見せない所\n- 箱庭\n' }) });
  const plan = { answer: (m, n) => say(false, { more: n === 1 ? QUESTION : '' }), advice: () => advice('B') };
  await play(plan, { turns: 1, root });
  const r = await play({ ...plan, answer: () => say(false) }, { turns: 1, root });
  assert.equal(r.count('q:Gemini') + r.count('q:Claude') + r.count('q:Codex'), 2);
  assert.match(load(path.join(root, '箱庭', '決まったこと.md')), /赤と青/);
});
