// How the three are started. This is the fence, so every change of it should fail here first. Nobody is started.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { RUNNERS, START, backAt, clock, fit, folder, noteCost, play, say, tell } from './stage.mjs';

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hako-copy-'));
test.after(() => { fs.rmSync(cwd, { recursive: true, force: true }); fs.rmSync(`${cwd}.json`, { force: true }); });
const call = (model, wide) => { const [file, list] = RUNNERS[model](cwd, wide, []); return { file, text: list.join(' '), list }; };

for (const model of ['Codex', 'Gemini', 'Claude']) {
  test(`${model}を呼ぶ形が正しく、囲いを外す言葉が無い`, () => {
    for (const wide of [true, false]) {
      const { file, list, text } = call(model, wide);
      assert.equal(typeof file, 'string');
      assert.ok(list.length > 5 && list.every((a) => typeof a === 'string' && a));
      assert.match(list.at(-1), /RELAY\.md/);
      assert.doesNotMatch(text, /dangerously|bypass|danger-full-access|yolo/i);
    }
  });
}
test('ネットを読む回は、プログラムを動かせない', () => {
  assert.match(call('Codex', true).text, /-s read-only/);
  assert.match(call('Codex', false).text, /-s workspace-write/);
  assert.doesNotMatch(call('Codex', false).text, /--search/);
  assert.doesNotMatch(call('Claude', true).text, /Bash/);
  assert.doesNotMatch(call('Claude', false).text, /Web/);
  call('Gemini', true);
  assert.deepEqual(JSON.parse(fs.readFileSync(`${cwd}.json`, 'utf8')).permissions.deny, ['command(*)']);
});
test('この仕組み自体の不具合は、その番だけを休みにして続ける', async () => {
  const r = await play({ answer(m, n) { if (n === 2) throw new TypeError('こわれた'); return say(false); } }, { root: folder(), turns: 4 });
  assert.match(r.order, /^Codex Gemini\*? Claude/);
  assert.match(r.trouble.join(), /第2回 Gemini：箱庭のプログラムの不具合（こわれた）/);
  assert.match(r.end.text, /頼まれた4回が終わりました/);
});
test('前の番で使った量から、足りそうもない番は始めない', () => {
  folder();
  clock.now = () => START;
  const plan = (day, week) => [{ name: '5時間', left: day, reset: START + 3600000 }, { name: '週', left: week, reset: START + 9e8 }];
  const now = (day, week) => tell('quota', 'Codex', { at: START, windows: plan(day, week) });
  now(30, 80); assert.equal(fit('Codex'), true); // nothing is known yet: 25 is enough
  noteCost('Codex', plan(90, 80), plan(60, 75)); // a turn took 30 of the day and 5 of the week
  assert.equal(fit('Codex'), false);
  assert.equal(backAt('Codex'), START + 3600000);
  now(46, 80); assert.equal(fit('Codex'), true);
  now(46, 26); assert.equal(fit('Codex'), true); // the week is counted by itself
  now(46, 20); assert.equal(backAt('Codex'), START + 9e8);
});
