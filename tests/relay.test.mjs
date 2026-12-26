// Who is next, when it waits, when it may end. No AI, no real time.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ballot, play, say } from './stage.mjs';

test('全員がはい → 外を見る回のあとで投票し、終わる', async () => {
  const r = await play({ answer: () => say(true) });
  assert.equal(r.order, 'Codex Gemini* v:Codex v:Claude');
  assert.match(r.end.text, /3対0/);
  assert.equal(r.end.done, true);
});
test('1人が反対 → 2対1で終わり、反対の理由が残る', async () => {
  const r = await play({ answer: () => say(true), ballot: (m) => ballot(m === 'Codex', m) });
  assert.match(r.end.text, /2対1/);
  assert.equal(r.vote.ballots.Claude.fix, '最初の画面'); // the diorama shows it first
});
test('2人が反対 → 続け、理由が次の人へ渡り、次の投票で終わる', async () => {
  let votes = 0;
  const r = await play({ answer: () => say(true), ballot: () => { votes += 1; return ballot(votes > 2); } });
  assert.equal(votes, 4);
  assert.ok(r.briefs.some((b) => /投票は1対2/.test(b) && /直す所：最初の画面/.test(b)));
  assert.match(r.end.text, /3対0/);
});
test('頼まれた回数で止まった時は、完成とは言わない', async () => {
  const r = await play({ answer: () => say(false) }, { turns: 3 });
  assert.equal(r.end.done, false);
  assert.match(r.end.text, /頼まれた3回が終わりました。完成はまだです/);
});
test('ずっといいえ → 自分からは終わらず、4回に1回は外を見る', async () => {
  const r = await play({ answer: () => say(false), ballot: () => ballot(false) }, { turns: 10 });
  assert.equal(r.end.done, false);
  assert.equal(r.order.match(/\*/g).length, 3);
  // After nine turns all three are asked, although nobody has proposed to end.
  assert.match(r.order, /^(\S+ ){9}v:Codex v:Gemini v:Claude \S+$/);
});
test('投票の答えが読めなければ数えない', async () => {
  const r = await play({ answer: () => say(true), ballot: () => ({ answer: 'よいと思います' }) }, { turns: 5 });
  assert.equal(r.end.done, false);
});
test('太字で書かれた票も読める', async () => {
  const r = await play({ answer: () => say(true), ballot: () => ({ answer: '**投票: 終わってよい**\n**理由:** 見た\n' }) });
  assert.match(r.end.text, /3対0/);
  assert.equal(r.vote.ballots.Claude.why, '見た');
});
