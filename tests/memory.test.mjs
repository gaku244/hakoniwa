// Who is next, when it waits, when it may end. No AI, no real time.
import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { GOAL, ballot, folder, here, load, play, save, say } from './stage.mjs';

test('投票中にひとことが来たら、終わらずにそれを先にやる', async () => {
  let first = true;
  const r = await play({ answer: () => say(true), ballot() { if (first) { first = false; save(here().notes, '- かわいくして\n'); } return ballot(true); } });
  assert.ok(r.briefs.some((b) => b.startsWith('# リレー') && /新しいひとこと：\n- かわいくして/.test(b)));
  assert.match(r.end.text, /3対0/);
});
test('ひとことは最初の人が読み、次の人も覚えている', async () => {
  const r = await play({ answer: () => say(false) }, { turns: 2, notes: '- もっと短く\n' });
  assert.match(r.briefs[0], /新しいひとこと：\n- もっと短く/);
  assert.match(r.briefs[1], /今も有効）：\n.*もっと短く/);
  assert.equal(load(r.project.notes), '');
});
test('バトンを書き忘れたら、前のを残す', async () => {
  const r = await play({ answer: (m, n) => (n === 1 ? say(false, { baton: '1つめ' }) : { answer: '# 題だけ' }) }, { turns: 2 });
  assert.match(load(r.project.baton), /1つめ[\s\S]*書かなかった/);
});
test('鍵らしい文字は伏せる', async () => {
  const r = await play({ answer: () => say(false, { baton: `鍵は AIza${'A'.repeat(35)} です` }) }, { turns: 1 });
  assert.match(load(r.project.baton), /伏せました/);
  assert.doesNotMatch(load(r.project.baton), /AIzaA/);
});

test('だめだった方法は次の人に渡り、くり返さない', async () => {
  const root = folder({ '箱庭/状態.json': '{"turn":0,"at":0,"narrow":0}' });
  const r = await play({ answer: (m, n) => say(false, { more: n === 1 ? '## 確かめたこと\n- だめ: 文字を大きくすると、下がはみ出すのでやめた\n' : '' }) }, { root, turns: 2 });
  assert.match(r.briefs[1], /だめだった方法[\s\S]*Codex：文字を大きくすると/);
  assert.doesNotMatch(r.briefs[0], /試して、だめだった方法（/);
});
test('途中で止まった番の下書きと理由は、次の人に渡る', async () => {
  const root = folder({ '箱庭/ゴール.md': GOAL({ change: '- 本文.md' }), '本文.md': 'a\n' });
  const r = await play({ answer(m, n, { cwd }) { if (n > 1) return say(false); save(path.join(cwd, '本文.md'), '途中まで\n'); return { answer: 'x'.repeat(300), problem: '時間切れ' }; } }, { root, turns: 2 });
  assert.match(r.briefs[1], /Codexは「時間切れ」で途中で止まった。そこまでの下書き：\S*001_途中_Codex\.md、\S*001_途中_本文\.md/);
  assert.equal(load(path.join(root, '本文.md')), 'a\n');
});
test('何も変わらない番が続いたら、外を見て、それでもだめなら休む', async () => {
  const root = folder({ '箱庭/ゴール.md': GOAL({ change: '- 本文.md' }), '本文.md': 'a\n' });
  save(path.join(root, '箱庭', '状態.json'), '{"turn":0,"at":0,"narrow":0}');
  const r = await play({ answer: () => say(false), ballot: () => ballot(false) }, { root, turns: 6 });
  assert.match(r.order, /^Codex Gemini Claude\* /);
  assert.ok(r.hours >= 2, `${r.hours}`);
});
test('使い捨てフォルダの住所は、記録に残さない', async () => {
  const r = await play({ answer: (m, n, { cwd }) => say(false, { baton: `[本文](file:///${cwd.replaceAll('\\\\', '/')}/本文.md) と ${path.join(cwd, 'code', 'a.mjs')} を見た` }) }, { turns: 1 });
  assert.match(load(r.project.baton), /\[本文\]\(本文\.md\) と code[\\/]a\.mjs を見た/);
});
