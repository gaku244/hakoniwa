// The first minutes in a new folder, typed as a person (or an AI for them) would. No AI is started.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const HAKO = path.join(import.meta.dirname, '..', 'hako.mjs');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'hako-初めて-'));
test.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 }));
const env = { ...process.env, HAKO_LOCAL: path.join(base, 'local'), HAKO_QUIET: '1', HAKO_FRESH: '1' };
const at = (...p) => path.join(base, '原稿 1', ...p);
fs.mkdirSync(at(), { recursive: true });
fs.writeFileSync(at('本文.md'), '下書き');
const hako = (...list) => spawnSync(process.execPath, [HAKO, ...list], { cwd: at(), env, encoding: 'utf8' }).stdout;

test('紙を作り、書くまでは始めず、何をするかを言ってから始める', () => {
  assert.match(hako('--start'), /まだゴールがありません/);
  assert.match(hako('--new'), /ゴールを書く紙を作りました/);
  assert.match(hako('--start'), /ゴールがまだ書かれていません/);
  assert.match(hako('--new'), /もうゴールがあります/);
  assert.match(fs.readFileSync(at('箱庭', 'ゴール.md'), 'utf8'), /^# 原稿 1\n[\s\S]*## GitHubへ送る\nいいえ/);
});
test('新しいゴールにするたびに、前の紙は別の所に残る', () => {
  const goal = at('箱庭', 'ゴール.md');
  for (const text of ['1つめ', '2つめ']) { fs.writeFileSync(goal, `# ${text}\n`); hako('--new', '--put-away'); }
  const old = fs.readdirSync(at('箱庭', '昔'));
  assert.equal(old.length, 2);
  assert.deepEqual(old.map((d) => fs.readFileSync(at('箱庭', '昔', d, 'ゴール.md'), 'utf8').trim()).sort(), ['# 1つめ', '# 2つめ']);
});
test('ひとことと、止める合図が届く', () => {
  assert.match(hako('--say', 'もっと短く'), /「もっと短く」/);
  assert.match(fs.readFileSync(at('箱庭', 'ひとこと.md'), 'utf8'), /- もっと短く/);
  assert.match(hako('--stop'), /いまは動いていません/);
});
