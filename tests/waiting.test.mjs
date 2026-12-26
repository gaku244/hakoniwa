// Low on quota, out of order, missing: it only means waiting. No AI, no real time.
import assert from 'node:assert/strict';
import test from 'node:test';
import { HOUR, START, ballot, clock, folder, full, here, left, lowUntil, play, save, say, tell } from './stage.mjs';

test('全員が90時間足りない → 終わらずに待ち、そのあと動く', async () => {
  const r = await play({ quota: lowUntil(90), answer: () => say(true) });
  assert.ok(r.hours >= 90);
  assert.match(r.end.text, /3対0/);
});
test('Geminiが90時間休み → 残りの1人と投票して2対0で終わる', async () => {
  const r = await play({ quota: (m, t) => (m === 'Gemini' ? lowUntil(90)(m, t) : full()), answer: () => say(true) });
  assert.doesNotMatch(r.order, /Gemini/);
  assert.match(r.end.text, /2対0/);
});
test('Geminiが毎回失敗 → 間をあけて何度か試し、ほかは進む', async () => {
  const r = await play({ answer: (m) => (m === 'Gemini' ? { problem: 'だめ' } : say(false)) }, { turns: 14 });
  const tries = r.count('Gemini') + r.count('Gemini*');
  assert.ok(tries >= 2 && tries <= 4, `${tries}回`);
});
test('全員が失敗 → 終わらず、間をのばして待つ', async () => {
  const r = await play({ answer: () => ({ problem: 'だめ' }) }, { turns: 9 });
  assert.equal(r.order.split(' ').length, 9);
  assert.ok(r.hours > 0.3);
  assert.equal(r.trouble.length, 3);
});
test('残量が分からないCodexは休み、ほかで進む', async () => {
  const r = await play({ quota: (m) => (m === 'Codex' ? undefined : full()), answer: () => say(false) }, { turns: 5 });
  assert.doesNotMatch(r.order, /Codex/);
});
test('2人しかいないパソコンでも、2人ともよければ終わる', async () => {
  const r = await play({ who: ['Codex', 'Claude'], answer: () => say(true) });
  assert.match(r.end.text, /2対0/);
  const split = await play({ who: ['Codex', 'Claude'], answer: () => say(true), ballot: () => ballot(false) }, { turns: 4 });
  assert.equal(split.end.done, false);
});
test('待っている間に止めると、もう1回走らずに終わる', async () => {
  const r = await play({ quota: lowUntil(2), answer: () => say(false), onWait: () => save(here().stop, '') });
  assert.equal(r.order, '');
  assert.match(r.end.text, /あなたの合図/);
  assert.ok(r.hours < 1);
});
test('つながらない人しか残っていなければ、完成とは言わず、理由を出して止まる', async () => {
  const r = await play({ quota: (m) => (m === 'Claude' ? full() : undefined), answer: () => say(true) });
  assert.equal(r.end.done, false);
  assert.match(r.end.text, /CodexとGeminiにつながらないので、投票できません/);
  assert.ok(r.hours < 1);
});
test('相談の相手がつながらなければ、待ち続けずに仮で決める', async () => {
  const more = '## 相談したいこと\n質問: 赤と青のどちらか\nA: 赤にする\nB: 青にする\n推し: B。目立つ\n';
  const r = await play({ quota: (m) => (m === 'Claude' ? full() : undefined), answer: (m, n) => say(false, { more: n === 1 ? more : '' }) }, { turns: 2 });
  assert.ok(r.hours < 1);
  assert.match(r.briefs.at(-1), /青にする（聞ける仲間がいなかったので、聞いた人の推しで仮決め/);
});
test('相談の相手を待っている間に止めると、もう1回走らずに終わる', async () => {
  const more = '## 相談したいこと\n質問: 赤と青のどちらか\nA: 赤にする\nB: 青にする\n推し: B。目立つ\n';
  const r = await play({ quota: (m, t) => (m === 'Codex' ? full() : lowUntil(0.9)(m, t)), answer: (m, n) => say(false, { more: n === 1 ? more : '' }), onWait: (t) => { if (t > START + 1800000) save(here().stop, ''); } });
  assert.equal(r.order, 'Codex');
});
test('相談の相手がしばらく戻らなければ、先に次の番へ進み、戻ってから聞く', async () => {
  const more = '## 相談したいこと\n質問: 赤と青のどちらか\nA: 赤にする\nB: 青にする\n推し: B。目立つ\n';
  const r = await play({
    quota: (m, t) => (m === 'Codex' ? full() : lowUntil(9)(m, t)),
    answer: (m, n) => { if (n === 3) clock.wait(9 * HOUR); return say(false, { more: n === 1 ? more : '' }); },
    advice: () => ({ answer: '### 質問1\n選ぶ: A\n理屈: 赤が見やすい\n本人に聞くべき: いいえ\n' }),
  }, { turns: 4 });
  assert.match(r.order, /^Codex Codex\*? Codex\*? q:Gemini q:Claude/);
  assert.match(r.briefs[1], /まだ答えの出ていない相談[\s\S]*赤と青のどちらか/);
  assert.doesNotMatch(r.briefs.at(-1), /まだ答えの出ていない相談/);
});
test('古い残量や、いつ戻るか分からない残量を信じない', () => {
  folder();
  clock.now = () => START;
  const told = (at, reset, share = 70) => tell('quota', 'Codex', { at, windows: [{ name: '5時間', left: share, reset }] });
  told(START, START + 1); assert.equal(left('Codex'), 70);
  told(START - 3 * 3600000, START - 1); assert.equal(left('Codex'), null);
  told(START, START - 1); assert.equal(left('Codex'), 100);
  told(START, 0, 0); assert.equal(left('Codex'), 0);
});
test('全員が休みで、聞いた人が先に戻るなら、相談を待たずにその人から動く', async () => {
  const more = '## 相談したいこと\n質問: 赤と青のどちらか\nA: 赤にする\nB: 青にする\n推し: B。目立つ\n';
  let tired = false;
  let back = 0;
  const r = await play({
    quota: (m, t) => (tired ? lowUntil(m === 'Codex' ? 0.5 : 9)(m, t) : full()),
    answer(m, n) { tired = true; if (n === 2) back = (clock.now() - START) / HOUR; return say(false, { more: n === 1 ? more : '' }); },
    advice: () => ({ answer: '### 質問1\n選ぶ: A\n理屈: 赤が見やすい\n本人に聞くべき: いいえ\n' }),
  }, { turns: 2 });
  assert.match(r.order, /^Codex Codex/);
  assert.ok(back < 1.5, `${back}時間`);
});
