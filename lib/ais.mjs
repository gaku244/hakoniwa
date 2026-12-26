// The three AIs: how each is started, what its progress means, what is left of its plan, and which model answers.
import { execFile, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clock, shared, tell } from './live.mjs';
import { COPIES, TOOL, fileName, load, save, short } from './project.mjs';

const CLAUDE = 'claude-opus-5-6'; // by its full name: the short word "opus" can mean an older one
const START_FROM = 25; // a turn only starts with at least this much of the plan left (in %) …
const KEEP_FREE = 15; // … and is broken off here, so the director always keeps some of every plan
const TURN_MINUTES = 40;
const WINDOWS = process.platform === 'win32';
const AGY = [path.join(os.homedir(), '.gemini', 'bin', WINDOWS ? 'agy.exe' : 'agy')].find((f) => fs.existsSync(f)) ?? 'agy';
// Claude may only call this one program. A space in its path would spoil the permission, so then it lies beside the copies.
export const RUN = /\s/.test(TOOL) ? '../run.mjs' : path.join(TOOL, 'lib', 'run.mjs').replaceAll('\\', '/');
export const LOGIN = { Codex: 'codex login', Gemini: 'agy', Claude: 'claude' };

const SAY = 'Read RELAY.md in the current folder and follow it to the end. Your final message must be the full report, in the language the goal is written in.';
// Whoever reads the open web in a turn cannot run code in it, and the other way round, so that a trap on a web page finds no hands.
// Code an AI runs can write only in its own copy, but it can reach the network: on Windows Codex's sandbox and Node's fence do not
// stop that (tried: 2026-12-26). Gemini's web search cannot be switched off either; RELAY.md asks it not to search in such a turn.
export const RUNNERS = {
  Codex: (cwd, wide, pictures) => ['codex', [...(wide ? ['--search'] : []), 'exec', '--json', '--ephemeral', ...pictures.flatMap((p) => ['-i', p]), '--color', 'never', '-s', wide ? 'read-only' : 'workspace-write',
    '-c', 'sandbox_workspace_write.exclude_tmpdir_env_var=true', '-c', 'sandbox_workspace_write.exclude_slash_tmp=true', SAY]],
  Gemini(cwd, wide) {
    const settings = `${cwd}.json`;
    save(settings, JSON.stringify({ permissions: { deny: wide ? ['command(*)'] : [] } }));
    return [AGY, ['--settings', settings, '--sandbox', '--mode', 'auto', '--output-format', 'stream-json', '--print-timeout', `${TURN_MINUTES}m`, '-p', SAY]];
  },
  Claude(cwd, wide) {
    if (RUN.startsWith('..')) save(path.join(cwd, RUN), load(path.join(TOOL, 'lib', 'run.mjs')));
    return ['claude', ['-p', '--tools', wide ? 'Read,Glob,Grep,Write,Edit,WebSearch,WebFetch' : 'Read,Glob,Grep,Write,Edit,Bash',
    '--allowedTools', wide ? 'WebSearch,WebFetch' : `Bash(node ${RUN} *)`, '--permission-mode', 'acceptEdits', '--model', CLAUDE,
    '--no-session-persistence', '--setting-sources', 'project', '--strict-mcp-config', '--output-format', 'stream-json', '--verbose', SAY]];
  },
};

// ---- What a line of progress means -----------------------------------------------------------------------------

const look = (what) => ({ place: '本棚', text: `${fileName(what)} を読んでいる` });
const search = (what) => ({ place: '望遠鏡', text: `「${short(what, 44)}」を調べている` });
const write = (what) => ({ place: '机', text: `${fileName(what)} を書いている` });
const command = (text) => {
  const run = String(text).replace(RUN, '').match(/(?:node|python3?|py)\s+(?:--\S+\s+)*["']?([^\s"']+\.(?:m?js|py))["']?([^"'|;&]*)/);
  return run ? { place: '実験台', text: `${fileName(run[1])}${short(run[2], 30) && ` ${short(run[2], 30)}`} を動かしている` } : { place: '本棚', text: 'ファイルを探している' };
};
export const UNDERSTAND = {
  Codex(e) {
    if (e.type === 'turn.failed' || e.type === 'error') return { problem: e.error?.message ?? e.message };
    if (e.type === 'turn.completed') return { finished: true, used: [e.usage?.input_tokens, e.usage?.output_tokens] };
    const item = e.item ?? {};
    if (item.type === 'agent_message') return { place: '机', text: short(item.text), answer: item.phase === 'commentary' ? undefined : item.text };
    if (item.type === 'web_search') return search(item.query);
    if (item.type === 'file_change') return write(item.changes?.[0]?.path);
    return item.type === 'command_execution' && e.type === 'item.started' ? command(item.command) : null;
  },
  Gemini(e) {
    if (e.event === 'result') {
      const good = e.result.status === 'SUCCESS';
      return { finished: good, answer: e.result.response, chat: e.result.conversation_id, used: [e.result.usage?.input_tokens, e.result.usage?.output_tokens], problem: good ? undefined : e.result.error ?? e.result.status };
    }
    const step = e.step_update ?? {};
    if (step.step_type !== 'tool' || step.state !== 'ACTIVE') return { chat: e.conversation_id ?? step.conversation_id };
    const input = step.tool_info?.parameters ?? {};
    const first = Object.values(input).find((v) => typeof v === 'string');
    if (/command/.test(step.tool_name)) return command(input.CommandLine ?? first);
    if (/web|url|browser/.test(step.tool_name)) return search(input.query ?? input.Query ?? input.Url ?? first);
    return /write|edit|replace|create/.test(step.tool_name) ? write(input.TargetFile ?? input.Path ?? first) : look(input.Path ?? first);
  },
  Claude(e) {
    if (e.subtype === 'init') return { brain: e.model };
    if (e.type === 'result') {
      const { input_tokens: a = 0, cache_creation_input_tokens: b = 0, cache_read_input_tokens: c = 0, output_tokens: out } = e.usage ?? {};
      return e.is_error ? { problem: e.result ?? e.subtype } : { finished: true, answer: e.result, used: [a + b + c, out], denied: e.permission_denials?.length };
    }
    const { five_hour: day, seven_day: week } = e.rate_limit_info?.unifiedWindows ?? {};
    if (day || week) return { quota: [['5時間', day], ['週', week]].filter(([, w]) => w).map(([name, w]) => ({ name, left: Math.round(100 - 100 * w.utilization), reset: w.resetsAt * 1000 })) };
    const part = e.type === 'assistant' ? e.message.content.find((c) => c.type === 'tool_use' || c.type === 'text') : null;
    if (!part) return null;
    if (part.type === 'text') return { place: '机', text: short(part.text) };
    const { name, input } = part;
    if (name === 'Bash') return command(input.command);
    if (name.startsWith('Web')) return search(input.query ?? input.url);
    return /Write|Edit/.test(name) ? write(input.file_path) : look(input.file_path ?? input.path ?? input.pattern);
  },
};

// Calls `onRow` with every JSON line of a stream and ignores everything else.
function jsonLines(stream, onRow) {
  let rest = '';
  const read = (rows) => {
    for (const row of rows) {
      let value;
      try { value = JSON.parse(row); } catch { continue; }
      onRow(value);
    }
  };
  stream.setEncoding('utf8').on('data', (part) => {
    const rows = (rest + part).split('\n');
    rest = rows.pop();
    read(rows);
  }).on('end', () => read([rest]));
}
const stop = (child) => (WINDOWS ? spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }) : child.kill());

// ---- What is left of each plan (asking uses none of it, or next to none) ------------------------------------------

const ASK = {
  Codex: () => new Promise((done) => {
    const child = spawn('codex app-server', { shell: true, windowsHide: true });
    const finish = (windows) => { clearTimeout(timer); stop(child); done(windows); };
    const timer = setTimeout(finish, 20000);
    const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
    jsonLines(child.stdout, ({ id, result }) => {
      if (id === 1) { send({ method: 'initialized' }); send({ id: 2, method: 'account/rateLimits/read' }); }
      if (id !== 2) return;
      const { primary, secondary } = result?.rateLimits ?? {};
      finish([['5時間', primary], ['週', secondary]].filter(([, w]) => w).map(([name, w]) => ({ name, left: 100 - w.usedPercent, reset: w.resetsAt * 1000 })));
    });
    child.on('error', () => finish());
    child.stdin.on('error', () => {});
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'relay', version: '1' } } });
  }),
  Gemini: () => new Promise((done) => {
    execFile(AGY, ['usage', '--json'], { timeout: 30000, windowsHide: true }, (error, out) => {
      try {
        const { buckets } = JSON.parse(error ? '' : out).command.data.groups.find((x) => x.name.startsWith('Gemini'));
        done(buckets.map((b) => ({ name: b.window === '5h' ? '5時間' : '週', left: Math.round(100 * b.remaining_fraction), reset: Date.parse(b.reset_time) || 0 })).reverse());
      } catch { done(); }
    }).stdin?.end();
  }),
  // Claude tells only while it works. A dot for its smallest model is enough, and it is asked for that at most every 20 minutes.
  Claude: () => new Promise((done) => {
    if (clock.now() - (shared().quota.Claude?.at ?? 0) < 20 * 60000) return done();
    const child = spawn('claude -p --model haiku --tools "" --system-prompt "." --no-session-persistence --setting-sources "" --strict-mcp-config --output-format stream-json --verbose "."', { cwd: os.tmpdir(), shell: true, windowsHide: true, env: { ...process.env, MAX_THINKING_TOKENS: '0' } });
    const finish = (windows) => { clearTimeout(timer); stop(child); done(windows); };
    const timer = setTimeout(finish, 30000);
    jsonLines(child.stdout, (row) => { const windows = UNDERSTAND.Claude(row)?.quota; if (windows) finish(windows); });
    child.on('error', () => finish()).on('close', () => finish());
    child.stdin.on('error', () => {}).end();
    return undefined;
  }),
};
export const remember = (model, windows) => windows?.length && windows.every((w) => Number.isFinite(w.left)) && tell('quota', model, { at: clock.now(), windows });
export const windowsNow = (model) => shared().quota[model]?.windows ?? [];
// Null: unknown, also when the last word is too old to be believed. Whoever is unknown sits out, except Claude: it tells with its first words.
const TOO_OLD = 45 * 60000;
const leftOf = (w) => (w.reset && w.reset <= clock.now() ? 100 : w.left);
export const old = (model) => model !== 'Claude' && clock.now() - (shared().quota[model]?.at ?? 0) > TOO_OLD;
export const left = (model) => {
  const windows = windowsNow(model);
  if (!windows.length || old(model)) return null;
  return Math.min(...windows.map(leftOf));
};
// What a turn has cost lately, so that none begins that would only be broken off half-way.
export function noteCost(model, before, after) {
  const costs = { ...shared().costs?.[model] };
  for (const w of after) { const was = before.find((b) => b.name === w.name && b.reset === w.reset); if (was && was.left > w.left) costs[w.name] = [...(costs[w.name] ?? []), was.left - w.left].slice(-3); }
  tell('costs', model, costs);
}
export const needed = (model, name) => { const list = shared().costs?.[model]?.[name] ?? []; return Math.max(START_FROM, Math.min(60, KEEP_FREE + Math.max(0, ...list))); };
const lacking = (model) => windowsNow(model).filter((w) => leftOf(w) < needed(model, w.name));
// "5時間枠の5%・週の1%、読んだ量12.3万・書いた量0.8万"
export function cost(before, after, used) {
  const parts = after.flatMap((w) => { const was = before.find((b) => b.name === w.name && b.reset === w.reset); return was && was.left > w.left ? [`${w.name}枠の${was.left - w.left}%`] : []; });
  const many = (n) => `${(n / 10000).toFixed(1)}万`;
  return [parts.join('・') || '枠は1%未満か不明', used ? `読んだ量${many(used[0])}・書いた量${many(used[1])}` : ''].filter(Boolean).join('、');
}

export const pause = {}; // whoever gave no answer tries again later, each time after a longer break
export const takeBreak = (model) => { const times = (pause[model]?.times ?? 0) + 1; pause[model] = { times, until: clock.now() + Math.min(360, 5 * 3 ** (times - 1)) * 60000 }; };
export const fit = (model) => clock.now() >= (pause[model]?.until ?? 0) && (left(model) === null ? model === 'Claude' : !lacking(model).length);
// Somebody who can be waited for: not one that has not been logged in, or that has failed again and again.
export const reachable = (model) => (left(model) !== null || model === 'Claude') && (pause[model]?.times ?? 0) < 4;
// When it can go on: after its break and when what is short has been refilled; if nobody knows, ask again in half an hour.
export const backAt = (model) => Math.max(pause[model]?.until ?? 0, left(model) === null && model !== 'Claude' ? clock.now() + 30 * 60000 : 0, ...lacking(model).map((w) => w.reset || clock.now() + 30 * 60000));

// ---- Which model really answers ------------------------------------------------------------------------------------

// Claude says so in its first line; the other two leave it in their own settings and log.
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const plain = (id) => String(id ?? '').replace(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/, (_, name, a, b) => `${capital(name)} ${a}${b ? `.${b}` : ''}`)
  .replace(/^gpt-([\d.]+)-([a-z]+)$/i, (_, version, name) => `GPT-${version} ${capital(name)}`).replace(/^Gemini\s+/, '');
const knowBrain = (model, id) => id && shared().brains[model] !== plain(id) && tell('brains', model, plain(id));
export const brain = (model) => shared().brains[model] ?? '';

// ---- Everything a test may want to replace ------------------------------------------------------------------------

const onPath = (name) => spawnSync(WINDOWS ? 'where' : 'which', [name], { stdio: 'ignore', windowsHide: true }).status === 0;
export const ai = {
  order: ['Codex', 'Gemini', 'Claude'],
  // Only those that are on this computer take part.
  findThem() {
    const here = ai.order.filter((m) => (m === 'Gemini' ? AGY !== 'agy' || onPath('agy') : onPath(m.toLowerCase())));
    if (here.length) ai.order = here;
    knowBrain('Codex', load(path.join(os.homedir(), '.codex', 'config.toml')).match(/^model\s*=\s*"([^"]+)"/m)?.[1]);
    knowBrain('Gemini', load(path.join(os.homedir(), '.gemini', 'antigravity-cli', 'cli.log')).match(/label="[^"\n]+"/g)?.at(-1).slice(7, -1));
    if (!brain('Claude')) knowBrain('Claude', CLAUDE);
    return here;
  },
  askAll: () => Promise.all(Object.entries(ASK).filter(([m]) => ai.order.includes(m)).map(async ([model, ask]) => remember(model, await ask().catch(() => null)))),
  // Runs one of them in `cwd`; resolves to { answer } or { problem }.
  run(model, cwd, { wide = false, pictures = [], onStep = () => {} } = {}) {
    const [file, list] = RUNNERS[model](cwd, wide, pictures);
    const viaShell = WINDOWS && !file.endsWith('.exe'); // npm installs .cmd files, which need a shell
    const child = viaShell
      ? spawn([file, ...list.map((a) => (/^[\w-]+$/.test(a) ? a : `"${a}"`))].join(' '), { cwd, shell: true, windowsHide: true })
      : spawn(file, list, { cwd, windowsHide: true });
    child.stdin.on('error', () => {}).end();
    const result = { answer: '', problem: null, chat: null };
    let finished = false;
    let errors = '';
    jsonLines(child.stdout, (row) => {
      let step;
      try { step = UNDERSTAND[model](row); } catch { /* a kind of line this version does not know */ }
      if (!step) return;
      if (step.answer) result.answer = step.answer;
      if (step.used?.every(Number.isFinite)) result.used = step.used;
      if (step.denied) result.denied = step.denied;
      if (step.brain) knowBrain(model, step.brain);
      if (step.chat) result.chat = step.chat;
      if (step.problem) result.problem = short(step.problem, 300);
      if (step.finished) finished = true;
      if (step.quota) {
        remember(model, step.quota);
        if (left(model) < KEEP_FREE) breakOff(`残り使用量が${left(model)}%なので、途中で止めた`);
      }
      if (step.text) onStep({ place: step.place, text: step.text });
    });
    child.stderr.setEncoding('utf8').on('data', (part) => { errors = (errors + part).slice(-600); });
    const kill = () => stop(child);
    const breakOff = (why) => { finished = false; result.problem = why; kill(); };
    const timer = setTimeout(() => breakOff(`${TURN_MINUTES}分で終わらなかった`), TURN_MINUTES * 60000);
    const meter = setInterval(async () => {
      await ai.askAll();
      if (left(model) !== null && left(model) < KEEP_FREE) breakOff(`残り使用量が${left(model)}%になったので、途中で止めた`);
    }, 4 * 60000);
    process.once('exit', kill);
    return new Promise((done) => {
      child.on('error', (error) => { errors = error.message; });
      child.on('close', () => {
        clearTimeout(timer);
        clearInterval(meter);
        process.off('exit', kill);
        // Antigravity always keeps the chat; remove exactly the one this turn made.
        if (model === 'Gemini' && result.chat) spawnSync(file, ['conversations', 'clean', '--yes', result.chat], { windowsHide: true });
        // Half-finished words are not an answer.
        if (finished && result.answer) result.problem = null;
        else result.problem ??= short(errors, 300) || '答えが空だった';
        done(result);
      });
    });
  },
};
