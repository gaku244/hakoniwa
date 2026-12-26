// The only command Claude may start in a turn: a script of its own copy, behind Node's fence (it reads and writes only there).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const [file = '', ...rest] = process.argv.slice(2);
const cwd = process.cwd();
const check = file === '--check';
const script = path.resolve(cwd, check ? rest[0] ?? '' : file);
if (!script.startsWith(cwd + path.sep) || !/\.m?js$/.test(script)) { console.error('この中の .mjs か .js だけを動かせます'); process.exit(1); }
const here = cwd.replaceAll('\\', '/');
const { status } = spawnSync(process.execPath, check ? ['--check', script] : ['--permission', `--allow-fs-read=${here}`, `--allow-fs-write=${here}`, script, ...rest], { stdio: 'inherit' });
process.exit(status ?? 1);
