// Who may look at the diorama and talk to it, and that its buttons do what they say.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { GOAL, folder, load, openProject, register, running, save, tell } from './stage.mjs';

const { openPage, quoted } = await import('../lib/view.mjs');
const TOOL = path.join(import.meta.dirname, '..');
const root = folder();
const project = openProject(root);
register(project);
const start = (more, env = process.env) => spawn(process.execPath, [path.join(TOOL, 'hako.mjs'), '--view', ...more], { cwd: root, env });
const address = (child) => new Promise((done, fail) => {
  let said = '';
  const timer = setTimeout(() => fail(new Error(said)), 15000);
  const hear = (d) => { said += d; const m = said.match(/127\.0\.0\.1:(\d+)/); if (m) { clearTimeout(timer); done(Number(m[1])); } };
  child.stdout.setEncoding('utf8').on('data', hear);
  child.stderr.setEncoding('utf8').on('data', hear);
});
const child = start([]);
const port = await address(child);
test.after(() => child.kill());
const ask = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((done, fail) => {
  http.request({ host: '127.0.0.1', port, path, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => { let text = ''; res.setEncoding('utf8').on('data', (d) => { text += d; }).on('end', () => done({ code: res.statusCode, text })); }).on('error', fail).end(body);
});
const mine = { 'x-hako': 'yes', origin: `http://127.0.0.1:${port}` };
const post = (path, body, headers = mine) => ask(path, { method: 'POST', headers, body: JSON.stringify(body ?? {}) });

test('自分のパソコンと、非公開の転送からだけ見える', async () => {
  assert.equal((await ask('/state')).code, 200);
  assert.equal((await ask('/', { headers: { Host: 'localhost' } })).code, 200);
  assert.equal((await ask('/state', { headers: { Host: 'evil.example' } })).code, 403);
  assert.equal((await ask('/state', { headers: { Host: 'localhost.evil.example' } })).code, 403);
});
test('ほかのサイトからは、何も押せない', async () => {
  assert.equal((await post(`/say?p=${project.id}`, { text: 'x' }, {})).code, 403);
  assert.equal((await post(`/say?p=${project.id}`, { text: 'x' }, { ...mine, origin: 'https://evil.example' })).code, 403);
  assert.equal((await post(`/start?p=${project.id}`, {}, { origin: mine.origin })).code, 403);
  assert.equal((await post('/start?p=nobody')).code, 404);
  assert.equal((await post(`/run?p=${project.id}`)).code, 404);
  assert.equal(load(project.notes), '');
});
test('ひとこと・止める・ゴールの書き直しが、そのフォルダに届く', async () => {
  assert.equal((await post(`/say?p=${project.id}`, { text: 'もっと<b>短く</b>' })).code, 200);
  assert.equal(load(project.notes), '- もっと<b>短く</b>\n');
  assert.equal((await post(`/stop?p=${project.id}`)).code, 200);
  assert.ok(fs.existsSync(project.stop));
  assert.equal((await post(`/goal?p=${project.id}`, { text: '  ' })).code, 400);
  assert.match(load(project.goalFile), /よくする/);
  assert.equal((await post(`/goal?p=${project.id}`, { text: '# 新しい名前\r\nやること\n' })).code, 200);
  assert.equal(load(project.goalFile), '# 新しい名前\nやること\n');
  assert.equal((await ask(`/goal?p=${project.id}`)).text, '# 新しい名前\nやること\n');
});
test('記録の外のファイルは読めない', async () => {
  fs.mkdirSync(project.records, { recursive: true });
  fs.writeFileSync(path.join(project.records, '001.md'), '見つけたこと');
  assert.equal((await ask(`/report?p=${project.id}&name=001.md`)).text, '見つけたこと');
  for (const name of ['..%2F..%2F.git%2Fconfig', '..%5C%E3%82%B4%E3%83%BC%E3%83%AB.md', 'C:%5CWindows%5Cwin.ini', '']) assert.equal((await ask(`/report?p=${project.id}&name=${name}`)).text, '（見つかりません）');
});
test('箱庭には、フォルダの名前とゴールが出る', async () => {
  const s = JSON.parse((await ask(`/state?p=${project.id}`)).text);
  assert.equal(s.id, project.id);
  assert.equal(s.hasGoal, true);
  assert.equal(s.projects.length, 1);
  assert.equal(s.status, '休み');
});
test('始められない時は、理由を返す。長すぎるゴールは保存しない', async () => {
  const before = load(project.goalFile);
  const long = await post(`/goal?p=${project.id}`, { text: 'あ'.repeat(60001) });
  assert.equal(long.code, 409);
  assert.match(long.text, /長すぎる/);
  assert.equal(load(project.goalFile), before);
  assert.equal((await post(`/goal?p=${project.id}`, { text: '# x\n（ここに、やりたいことを書く' })).code, 200);
  const no = await post(`/start?p=${project.id}`);
  assert.equal(no.code, 409);
  assert.match(no.text, /まだ書かれていません/);
  await post(`/goal?p=${project.id}`, { text: before });
});
test('開けるのは、ゴールに書いた物だけ', async () => {
  const r = await post(`/open?p=${project.id}`, { text: '../../secret.txt' });
  assert.deepEqual([r.code, r.text], [409, 'まだありません']);
});
test('開いているページは、始めたフォルダへ自分で切りかわる', async () => {
  await post(`/look?p=${project.id}`);
  assert.equal(JSON.parse((await ask('/state?p=other&page=1')).text).go, project.id);
  assert.equal(JSON.parse((await ask(`/state?p=${project.id}&page=1`)).text).go, undefined);
});
test('動いている箱庭を見ている時は、頼まれていない画面へ切りかえない', async () => {
  const other = openProject(folder());
  register(other);
  save(other.lock, String(process.pid));
  const goes = async () => JSON.parse((await ask(`/state?p=${other.id}&page=1`)).text).go;
  await new Promise((r) => setTimeout(r, 5100)); // the wish of the test before is over
  assert.equal(await goes(), undefined);
  await openPage(project, true);
  assert.equal(await goes(), undefined);
  await openPage(project); // the person has asked for it
  assert.equal(await goes(), project.id);
  fs.rmSync(other.lock);
});
test('検査が長引いても、動いている箱庭を止まったと思わない', () => {
  save(project.lock, String(process.pid));
  const old = (minutes) => fs.utimesSync(project.lock, new Date(), new Date(Date.now() - minutes * 60000));
  old(5); assert.equal(running(project), true);
  save(project.lock, '999999'); old(1); assert.equal(running(project), true);
  old(5); assert.equal(running(project), false); // that program is gone
  fs.rmSync(project.lock);
  assert.equal(running(project), false);
});
test('非公開の転送（スマホ）からもボタンが押せる。よく似た名前のサイトからは押せない', async () => {
  const phone = 'abc123-4321.inc1.devtunnels.ms';
  const press = (headers) => ask(`/goon?p=${project.id}`, { method: 'POST', headers: { 'x-hako': 'yes', Host: 'localhost', ...headers }, body: '{}' }).then((r) => r.code);
  assert.equal(await press({ origin: `https://${phone}`, 'sec-fetch-site': 'same-origin' }), 200);
  assert.equal(await press({ origin: `https://${phone}`, 'sec-fetch-site': 'same-origin', Host: phone }), 200);
  assert.equal(await press({ origin: `https://${phone}`, 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await press({ origin: `https://${phone}.evil.example`, 'sec-fetch-site': 'same-origin' }), 403);
  assert.equal((await ask('/state', { headers: { Host: `${phone}.evil.example` } })).code, 403);
});
test('書いている間にゴールがほかで変わったら、どちらも消さない', async () => {
  const before = load(project.goalFile);
  save(project.goalFile, '# ほかの人が直した\n');
  const no = await post(`/goal?p=${project.id}`, { text: '# 自分が直した\n', was: before });
  assert.equal(no.code, 409);
  assert.match(no.text, /ほかの所で変わりました/);
  assert.equal(load(project.goalFile), '# ほかの人が直した\n');
  assert.equal((await post(`/goal?p=${project.id}`, { text: before, was: '# ほかの人が直した\r\n' })).code, 200);
  assert.equal(load(project.goalFile), before);
});
test('質問への答えは、その質問があるフォルダにだけ届く', async () => {
  save(project.asks, '- 赤にしますか\n- 音を付けますか\n');
  assert.equal((await post(`/say?p=${project.id}`, { text: 'はい', about: 'ほかのフォルダの質問' })).code, 409);
  assert.doesNotMatch(load(project.notes), /ほかのフォルダの質問/);
  assert.equal((await post(`/say?p=${project.id}`, { text: 'はい', about: '赤にしますか' })).code, 200);
  assert.match(load(project.notes), /「赤にしますか」への答え：はい/);
  assert.equal(load(project.asks), '- 音を付けますか\n');
  fs.rmSync(project.asks);
});
test('できた文は画面の中で読める。ゴールに書いていない物と、文でない物は出さない', async () => {
  const other = openProject(folder({ '企画書.md': '# 企画\n本文\n', 'メモ.md': 'ひみつ', 'game.html': '<p>x</p>', '箱庭/ゴール.md': GOAL({ products: '- 企画書：企画書.md\n- 試作：game.html' }) }));
  register(other);
  await new Promise((r) => setTimeout(r, 3100)); // the list of folders is read again
  const read = async (file) => (await ask(`/made?p=${other.id}&file=${encodeURIComponent(file)}`)).text;
  assert.equal(await read('企画書.md'), '# 企画\n本文\n');
  for (const file of ['メモ.md', 'game.html', '../x.md', '箱庭/ゴール.md', '']) assert.equal(await read(file), '（見つかりません）');
});
test('古くて信じられない残量は、そう分かるように届く', async () => {
  tell('quota', 'Codex', { at: Date.now() - 3600000, windows: [{ name: '5時間', left: 75, reset: Date.now() + 3600000 }] });
  assert.equal(JSON.parse((await ask(`/state?p=${project.id}`)).text).quota.Codex.old, true);
  tell('quota', 'Codex', { at: Date.now(), windows: [{ name: '5時間', left: 75, reset: Date.now() + 3600000 }] });
  assert.equal(JSON.parse((await ask(`/state?p=${project.id}`)).text).quota.Codex.old, false);
});
test('だれが、残り何%から動けるかが画面に届く', async () => {
  tell('quota', 'Codex', { at: Date.now(), windows: [{ name: '5時間', left: 40, reset: Date.now() + 3600000 }] });
  tell('costs', 'Codex', { '5時間': [30] });
  const [w] = JSON.parse((await ask(`/state?p=${project.id}`)).text).quota.Codex.windows;
  assert.deepEqual([w.left, w.need], [40, 45]);
});
test('作業の表示に、ファイルの名前や命令は出ない', () => {
  const code = load(path.join(TOOL, 'page.html')).match(/const plain = [\s\S]*?\n};/)[0];
  const plain = new Function(`${code} return plain;`)();
  const said = { 'lab.mjs 21 を動かしている': '動かして確かめている', '試作_崖.png を読んでいる': '画面の写真を見ている', 'core.mjs を書いている': 'プログラムを書いている', '設計メモ.md を読んでいる': '「設計メモ」を読んでいる', '「格闘ゲーム」を調べている': '「格闘ゲーム」を調べている', 'バトンを読んでいる': 'バトンを読んでいる' };
  for (const [text, want] of Object.entries(said)) assert.equal(plain({ text }), want);
  assert.equal(plain(), '');
});
test('お知らせの言葉に曲がった引用符があっても、PowerShell の文がこわれない', () => {
  assert.equal(quoted("It’s 'done' ‘now’"), "'It’’s ''done'' ‘‘now’’'");
});
test('プログラムが入れかわっても、前と同じ番号で開く', async (t) => {
  const free = (n) => new Promise((done) => { const s = http.createServer().on('error', () => done(false)); s.listen(n, '127.0.0.1', () => s.close(() => done(true))); });
  const before = await free(4323) ? 4323 : null;
  if (!before || (!await free(4322) && !await free(4321))) return t.skip('空いた番号が足りない');
  const next = start([String(before)], { ...process.env, HAKO_LOCAL: folder() });
  try { assert.equal(await address(next), before); } finally { next.kill(); }
});

test('1つの頼みが失敗しても、画面のプログラムは落ちない', async () => {
  tell('quota', 'Codex', { at: Date.now(), windows: 5 });
  assert.equal((await ask(`/state?p=${project.id}`)).code, 500);
  fs.rmSync(project.notes, { force: true });
  fs.mkdirSync(project.notes); // a folder where a file should be
  assert.equal((await post(`/say?p=${project.id}`, { text: 'x' })).code, 500);
  fs.rmdirSync(project.notes);
  tell('quota', 'Codex', undefined);
  assert.equal((await ask(`/state?p=${project.id}`)).code, 200);
});
