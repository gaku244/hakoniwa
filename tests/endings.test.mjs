// Who is next, when it waits, when it may end. No AI, no real time.
import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { GOAL, ballot, folder, full, here, live, lowUntil, play, save, say } from './stage.mjs';

test('自分で直した番では、「もう直す所がない」と言えない', async () => {
  const root = folder({ '箱庭/ゴール.md': GOAL({ change: '- 本文.md' }), '本文.md': 'a\n' });
  const r = await play({ answer(m, n, { cwd }) { if (n !== 2) save(path.join(cwd, '本文.md'), `${n}\n`); return say(true); }, ballot: () => ballot(false) }, { root, turns: 3 });
  assert.equal(r.order.split(' v:')[0], 'Codex Gemini*'); // the first one has changed something; the second one only looked
});
test('投票の間にゴールが変わったら、完成にしない', async () => {
  const root = folder();
  let first = true;
  const r = await play({ answer: () => say(true), ballot() { if (first) { first = false; save(path.join(root, '箱庭', 'ゴール.md'), GOAL({ more: '\n英語版も作る\n' })); } return ballot(true); } }, { root });
  assert.ok(r.briefs.some((b) => b.startsWith('# リレー') && /英語版も作る/.test(b)));
  assert.equal(r.order.match(/v:/g).length, 4);
});
test('AIが1つだけのパソコンでは、同じAIがもう一度まっさらな目で見てから終わる', async () => {
  const r = await play({ who: ['Codex'], answer: () => say(true), ballot: (m, cwd) => ballot(!!cwd) });
  assert.match(r.order, /v:Codex$/);
  assert.equal(r.end.done, true);
  assert.equal((await play({ who: ['Codex'], answer: () => say(true), ballot: () => ballot(false) }, { turns: 3 })).end.done, false);
});
test('1回ずつ頼んでも、投票待ちは次に引きつがれる', async () => {
  const root = folder();
  const orders = [];
  for (let i = 0; i < 3; i++) orders.push((await play({ answer: () => say(true) }, { root, turns: 1 })).order);
  assert.match(orders.join(' '), /v:/);
});
test('投票が終わった直後に止めても、同じ投票をくり返さない', async () => {
  const root = folder();
  const plan = { answer: () => say(true), ballot: () => ballot(false) };
  const first = await play({ ...plan, onWait: () => { if (/投票の結果|まだ直す/.test(live.vote?.result ?? '')) save(here().stop, ''); } }, { root });
  assert.match(first.order, /v:\w+$/);
  const again = await play(plan, { root, turns: 1 });
  assert.doesNotMatch(again.order, /^v:/);
});
test('票が足りない時は、むだな投票をせずに次の番へ進む', async () => {
  const r = await play({ quota: (m, t) => (m === 'Codex' ? full() : lowUntil(90)(m, t)), answer: () => say(false) }, { turns: 11 });
  assert.doesNotMatch(r.order, /v:/);
  assert.ok(r.hours < 1);
});
test('AIが1つだけでも、残りが少なければ回復してから投票する', async () => {
  let low = false;
  const r = await play({ who: ['Codex'], quota: (m, t) => (low ? lowUntil(3)(m, t) : full()), answer(m, n) { if (n === 2) low = true; return say(n > 1); } });
  assert.match(r.order, /v:Codex$/);
  assert.ok(r.hours >= 3);
});
test('前の回と参加する人が違えば、前の「終わってよい」は使わない', async () => {
  const root = folder();
  const first = await play({ answer: () => say(true) }, { root, turns: 2 });
  assert.doesNotMatch(first.order, /v:/); // the vote is still to come
  const r = await play({ who: ['Codex'], answer: () => say(false), ballot: () => ballot(false) }, { root, turns: 2 });
  assert.equal(r.end.done, false);
  assert.doesNotMatch(r.order, /v:/);
});
test('結果を見ている12秒の間のひとことやゴールの変更も、完成より先', async () => {
  for (const change of [() => save(here().notes, '- やっぱりここも\n'), () => save(here().goalFile, GOAL({ more: '\n英語版も作る\n' }))]) {
    let told = false;
    const r = await play({ answer: () => say(true), onWait() { if (!told && live.vote?.over) { told = true; change(); } } }, { turns: 5 });
    assert.ok(told);
    assert.match(r.briefs.filter((b) => b.startsWith('# リレー')).join('\n'), /やっぱりここも|英語版も作る/);
    assert.ok(r.order.match(/v:/g).length > 2, r.order);
  }
});
test('答えの出ていない相談があれば、投票より先に答えてもらう', async () => {
  const more = '## 相談したいこと\n質問: 赤と青のどちらか\nA: 赤にする\nB: 青にする\n推し: B。目立つ\n';
  const r = await play({
    quota: (m, t) => (m === 'Codex' ? full() : lowUntil(9)(m, t)),
    answer: (m, n) => say(n > 1, { more: n === 1 ? more : '' }),
    advice: () => ({ answer: '### 質問1\n選ぶ: A\n理屈: 赤が見やすい\n本人に聞くべき: いいえ\n' }),
  });
  assert.equal(r.end.done, true);
  assert.ok(r.order.indexOf('q:Gemini') > 0 && r.order.indexOf('q:Gemini') < r.order.indexOf('v:'), r.order);
});
