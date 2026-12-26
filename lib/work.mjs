// One turn, questions among the runners, the vote, and the order in which all of it happens.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ai, backAt, brain, cost, fit, left, noteCost, pause, reachable, takeBreak, windowsNow } from './ais.mjs';
import { bringBack, clean, copyFolder, git, goalNow, isText, lighten, news, snapshot, store, throwAway, tidy, walk, worthKeeping } from './copy.mjs';
import { P, REST, clock, live, show, trouble } from './live.mjs';
import { COPIES, lines, load, readJson, save, short } from './project.mjs';
import { photograph, tellPerson } from './view.mjs';
import { answerTo, ballotPaper, brief, consultation, errand, failures, field, letter, readQuestions, section, writeQuestion } from './words.mjs';

const enough = () => Math.floor(ai.order.length / 2) + 1; // votes that end the relay: more than half
const stampOf = () => { const date = new Date(clock.now()); return new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' '); };
const flat = (stamp) => stamp.replace(/[-: ]/g, '');
const number = (turn) => String(turn).padStart(3, '0');
const beginning = (who) => Object.fromEntries(who.map((m) => [m, { place: '本棚', text: '頼まれたことを読んでいる' }]));
const stopped = () => fs.existsSync(P.stop);
const readable = (file) => fs.statSync(file).size < 200000 && !/[\\/]\.[^\\/]+[\\/]/.test(file.slice(COPIES.length)) && isText(file); // worth keeping as a draft

export const lookAtGoal = () => show({ goal: work.products() });
const missing = () => live.goal.filter((g) => !g.done).map((g) => g.name);
const asking = () => readQuestions(load(P.friends)).length > 0;
// Two of them may have the same name in different folders.
const named = (files) => files.map((f) => [f, files.filter((g) => path.basename(g) === path.basename(f)).length > 1 ? f.replaceAll('/', '_') : path.basename(f)]);
const themeNow = () => createHash('sha1').update(load(P.goalFile)).digest('hex').slice(0, 8);

// ---- One turn ------------------------------------------------------------------------------------------------

// The next in line who has enough left.
const choose = (at) => ai.order.map((_, i) => ai.order[(at + i) % ai.order.length]).find(fit);

async function takeTurn(state, model) {
  const turn = state.turn + 1;
  const at = ai.order.indexOf(model) + 1;
  const wide = state.narrow >= 3; // after three ordinary turns that were really finished; so it goes round all three runners
  const making = !wide && P.goal.mayChange.length > 0;
  const notes = load(P.notes).trim();
  const kind = wide ? '視野を広げる回' : making ? '作る回' : 'ふつうの回';
  show({ status: '考え中', turn, model, next: choose(at) ?? null, wide, kind, since: clock.now(), doing: { place: '机', text: 'バトンを読んでいる' } });
  console.log(`\n第${turn}回 ${model}（${kind}）が考えています…`);

  const copy = copyFolder();
  try {
    if (state.change) try { news(copy, ...state.change); } catch { /* that commit is not here */ }
    lighten(copy);
    const before = making ? snapshot(copy) : null;
    const pictures = wide ? [] : await work.photograph(path.join(copy, 'pictures'));
    save(path.join(copy, 'RELAY.md'), brief({ turn, model, wide, making, copy, pictures }));
    let last = '';
    const quotas = windowsNow(model);
    const { answer, problem, used, denied } = await ai.run(model, copy, { wide, pictures, onStep(doing) {
      if (doing.text === last) return;
      last = doing.text;
      show({ doing });
      console.log(`  ${doing.place}：${doing.text}`);
    } });
    if (problem) {
      trouble(`第${turn}回 ${model}：${problem}`);
      console.log(`  → 止まりました：${problem}`);
      takeBreak(model);
      // What was there already is not lost: the next one is told where it lies.
      const drafts = [];
      const draft = (name, text) => { const file = path.join(P.extras, `${number(turn)}_途中_${name}`); save(file, clean(text)); drafts.push(path.relative(P.root, file).replaceAll('\\', '/')); };
      if (answer.length > 200) draft(`${model}.md`, answer);
      if (before) for (const [f, as] of named(worthKeeping(copy, [...snapshot(copy, before.only)].filter(([f, h]) => h && before.get(f) !== h).map(([f]) => f)).filter((f) => readable(path.join(copy, f))).slice(0, 12))) draft(as, load(path.join(copy, f)));
      if (drafts.length) save(P.baton, `${load(P.baton).trimEnd()}\n\n（第${turn}回の${model}は「${problem}」で途中で止まった。そこまでの下書き：${drafts.join('、')}。使える所だけ使う）\n`);
      return { ...state, turn, at, failed: true };
    }

    const stamp = stampOf();
    const title = short(answer.match(/^#\s+(.+)$/m)?.[1] ?? answer, 90);
    const name = `${number(turn)}_${flat(stamp)}_${model}.md`;
    const { note: brought, files, refused = [] } = making ? bringBack(copy, before) : { note: '', files: [] };
    // Work that could not be taken in is kept beside the record, so nobody has to do it again.
    for (const [f, as] of named(refused.filter((x) => readable(path.join(copy, x))).slice(0, 12))) save(path.join(P.extras, `${number(turn)}_取り込めなかった_${as}`), clean(load(path.join(copy, f))));
    save(path.join(P.records, name), `<!-- リレー第${turn}回 ${model}（${brain(model)}） ${kind} ${stamp} -->\n${notes ? `> 監督のひとこと：${short(notes, 500)}\n\n` : ''}${clean(answer.trim())}\n${brought ? `\n---\n${brought}\n` : ''}${denied ? `\n（許可されずに動かせなかった命令が${denied}個ある）\n` : ''}`);
    const vain = failures(answer).map((l) => `- ${stamp.slice(0, 10)} ${model}：${l}\n`);
    if (vain.length) save(P.dead, `${load(P.dead)}${vain.join('')}`);
    const baton = clean(section(answer, 'バトン'));
    save(P.baton, `${baton || `${load(P.baton).trim()}\n\n（${model}は新しいバトンを書かなかったので、上は1つ前のもの。）`}\n\n${brought ? `${brought}\n` : ''}（第${turn}回 ${model}、${stamp}。全文は ${path.relative(P.root, path.join(P.records, name)).replaceAll('\\', '/')}）\n`);
    if (notes) {
      const read = notes.split('\n').map((l) => l.replace(/^-\s*/, '').trim()).filter(Boolean);
      save(P.words, `${load(P.words)}${read.map((l) => `- ${stamp.slice(0, 10)} ${l}\n`).join('')}`);
      save(P.notes, lines(P.notes).filter((l) => !read.includes(l)).map((l) => `- ${l}\n`).join(''));
    }
    const extra = path.join(copy, 'relay_out');
    if (fs.existsSync(extra)) {
      for (const f of fs.readdirSync(extra, { withFileTypes: true }).filter((x) => x.isFile() && /\.(md|mjs|js|py|json|csv|txt)$/.test(x.name)).slice(0, 5)) {
        const from = path.join(extra, f.name);
        if (fs.statSync(from).size < 200000) save(path.join(P.extras, `${number(turn)}_${f.name}`), clean(load(from)));
      }
    }
    await ai.askAll();
    const spent = cost(quotas, windowsNow(model), used);
    noteCost(model, quotas, windowsNow(model));
    const [question] = readQuestions(section(answer, '相談したいこと'));
    if (question) save(P.friends, `${load(P.friends).trimEnd()}\n\n${writeQuestion({ ...question, 聞いた人: model })}\n`.trimStart());
    show({ status: '受け渡し', done: [...live.done, { turn, model, title, name, brain: brain(model), spent }].slice(-12) });
    console.log(`  → ${title}\n  （${brain(model)}。使った量：${spent}）${brought ? `\n  ${brought}` : ''}`);
    if (question) console.log(`  → 仲間に相談：${question.質問}`);
    const last3 = answer.match(/^[*\s]*収束[*\s]*[:：][*\s]*(.+)$/m)?.[1] ?? '';
    // Whoever has just changed something cannot judge it.
    const yes = /^はい/.test(last3) && !files.length;
    delete pause[model];
    // Two turns that changed nothing: look from outside. More of them: everybody rests for a while, or the plans are used up for nothing.
    const idle = !making ? (wide ? state.idle ?? 0 : 0) : files.length ? 0 : (state.idle ?? 0) + 1;
    // Nobody ends the relay alone. Whoever finds nothing more to improve calls a vote, but only after somebody has looked from outside.
    return { ...state, turn, at, failed: false, idle, since: (state.since ?? 0) + 1, narrow: wide ? 0 : (yes && !state.widened) || idle === 2 ? 3 : state.narrow + 1, widened: wide || state.widened, proposer: yes ? { model, why: short(last3, 200) } : null,
      titles: [...state.titles, { turn, model, title, name }], stamp, files };
  } finally {
    throwAway(copy);
  }
}

// ---- Several at once ------------------------------------------------------------------------------------------------

// They do not see each other's answers.
const together = (who, paper, { shots = [], since = null, wide = false, hide = () => {}, handIn = () => ({}) } = {}) => Promise.all(who.map(async (model) => {
  const copy = copyFolder();
  hide(copy);
  if (since) news(copy, since);
  lighten(copy);
  const pictures = shots.map((f) => { const to = path.join(copy, 'pictures', path.basename(f)); save(to, fs.readFileSync(f)); return to; });
  save(path.join(copy, 'RELAY.md'), paper({ model, copy, pictures }));
  const result = await ai.run(model, copy, { wide, pictures, onStep(doing) { show({ helpers: { ...live.helpers, [model]: doing } }); } });
  throwAway(copy);
  const { [model]: gone, ...helpers } = live.helpers;
  show({ helpers, ...handIn(model, result) });
  if (result.problem) {
    trouble(`${live.kind} ${model}：${result.problem}`);
    takeBreak(model);
    console.log(`${model}：止まりました（${result.problem}）`);
  }
  return { model, ...result };
}));

export async function askOthers({ title, task, wanted = ['Codex', 'Gemini'], shots = [], since = null }) {
  await ai.askAll();
  const who = wanted.filter((m) => ai.order.includes(m) && fit(m));
  for (const m of wanted.filter((x) => !who.includes(x))) console.log(`${m}は${ai.order.includes(m) ? '残り使用量が少ないか、分からないので休ませます' : 'このパソコンにありません'}。`);
  if (!who.length) return false;
  const stamp = stampOf();
  show({ ...REST, status: 'みんなで', kind: title, since: clock.now(), helpers: beginning(who) });
  const answers = await together(who, ({ model, copy, pictures }) => errand({ model, title, task, pictures, copy }), { shots, since });
  for (const { model, answer, problem, used } of answers) {
    if (problem) continue;
    const name = `${flat(stamp)}_${model}.md`;
    save(path.join(P.answers, name), `<!-- ${title} ${model}（${brain(model)}） ${stamp} -->\n${clean(answer.trim())}\n`);
    show({ done: [...live.done, { model, title: short(`${title}：${answer.match(/^#\s+(.+)$/m)?.[1] ?? answer}`, 90), name, brain: brain(model), spent: cost([], [], used) }].slice(-12) });
    console.log(`${model}（${brain(model)}）：${path.relative(P.root, path.join(P.answers, name)).replaceAll('\\', '/')}`);
  }
  await ai.askAll();
  const heard = answers.some((a) => !a.problem);
  if (heard) store(`Relay: ${who.join(' and ')} answer a question`);
  return heard;
}

// One runner asks, the two others look into it (theory, research on people, the director's words, the strongest objection) without
// seeing each other's answer, and the majority decides. Only if all of them think it is up to the director, the director is asked.
export async function consult() {
  const all = readQuestions(load(P.friends));
  if (!all.length) return console.log('相談したいことは、いまはありません。');
  const asker = all[0].聞いた人 ?? 'Claude';
  const now = all.filter((q) => (q.聞いた人 ?? 'Claude') === asker).slice(0, 3);
  const others = ai.order.filter((m) => m !== asker);
  const able = () => others.filter(reachable);
  while (able().length && !able().some(fit) && !stopped()) {
    // Worth an hour of waiting, not days: meanwhile somebody can do what does not depend on the answer.
    if (ai.order.some(fit) && Math.min(...able().map(backAt)) > clock.now() + 3600000) return console.log(`（${asker}の質問に答えられる仲間が、しばらく戻りません。先に次の番へ進み、あとで聞きます）`);
    // While nobody at all can go on, the first who comes back decides anew what to do.
    await (ai.order.some(fit) ? recover(able(), undefined, `${able().join('と')}の答えを待っています`) : recover(ai.order.filter(reachable)));
  }
  if (stopped()) return undefined;
  const who = able().filter(fit);
  const stamp = stampOf();
  console.log(`\n相談：${asker}の質問に、${who.length ? `${who.join('と')}が調べて答えます…` : '答えられる仲間がいないので、聞いた人の推しで仮に決めます。'}\n${now.map((q) => `- ${q.質問}`).join('\n')}`);
  show({ ...REST, status: 'みんなで', kind: `相談「${short(now[0].質問, 34)}」`, since: clock.now(), helpers: beginning(who) });
  const questions = now.map((q, i) => `### 質問${i + 1}\n${writeQuestion({ 質問: q.質問, A: q.A, B: q.B })}`).join('\n\n');
  // Who asks, and what that one would like, stands in the papers of the relay as well.
  const hide = (copy) => {
    const home = path.join(copy, path.relative(P.root, P.home));
    if (!fs.existsSync(home)) return; // the goal keeps all of it from them
    const papers = [P.records, P.answers, P.extras].map((p) => path.join(copy, path.relative(P.root, p)) + path.sep); // not the goal or what is decided: those they need
    const told = (file) => [P.friends, P.baton, P.state].some((p) => path.basename(p) === path.basename(file)) || (papers.some((p) => file.startsWith(p)) && now.some((q) => load(file).includes(q.質問)));
    for (const f of walk(home).map((x) => path.join(home, x))) if (told(f)) fs.rmSync(f);
  };
  const answers = await together(who, ({ model, copy }) => consultation({ model, questions, copy }), { wide: true, hide });
  const good = answers.filter((a) => !a.problem);
  if (who.length && !good.length) return undefined; // asked again later
  const name = `${flat(stamp)}_相談.md`;
  const results = now.map((q, i) => {
    const views = good.map(({ model, answer }) => {
      const part = answerTo(answer, i + 1);
      const chosen = field(part, '選ぶ');
      return { model, pick: letter(chosen) ?? '別案', other: chosen.replace(/^別案\s*[（(:：]?/, ''), him: /^はい/.test(field(part, '本人に聞くべき')), why: field(part, '理屈') };
    });
    if (views.length === others.length && views.length > 1 && views.every((v) => v.him)) return { q, him: true, text: '全員が「本人に聞くべき」' };
    const own = letter(q.推し) ?? 'A';
    const count = (x) => (own === x) + views.filter((v) => v.pick === x).length;
    const pick = count('A') >= 2 ? 'A' : count('B') >= 2 ? 'B' : null;
    const against = views.filter((v) => v.pick !== (pick ?? own)).map((v) => `${v.model}は${v.pick === '別案' ? `別案「${short(v.other, 80)}」` : v.pick}`).join('、');
    return { q, text: `${q[pick ?? own]}（${pick ? `${count(pick)}対${views.length + 1 - count(pick)}` : `${views.length ? '割れた' : '聞ける仲間がいなかった'}ので、聞いた人の推しで仮決め`}${against ? `。${against}` : ''}）`, why: short(views.find((v) => v.pick === (pick ?? own))?.why || q.推し, 160) };
  });
  save(path.join(P.answers, name), `<!-- 相談 ${asker}から ${stamp} -->\n${results.map((r) => `# ${r.q.質問}\n→ ${r.text}\n`).join('\n')}\n${good.map((a) => `---\n\n**${a.model}（${brain(a.model)}）の答え**\n\n${clean(a.answer.trim())}\n`).join('\n')}`);
  const settled = results.filter((r) => !r.him);
  if (settled.length) save(P.decided, `${load(P.decided)}${settled.map((r) => `- ${stamp.slice(0, 10)} ${r.q.質問} → ${r.text} 理由：${r.why}\n`).join('')}`);
  const him = results.filter((r) => r.him).map((r) => `${r.q.質問}（A：${r.q.A}／B：${r.q.B}）`);
  if (him.length) tellPerson(`あなたに聞きたいことがあります：${him[0]}`);
  if (him.length) save(P.asks, [...new Set([...lines(P.asks), ...him])].slice(-8).map((a) => `- ${a}\n`).join(''));
  save(P.friends, readQuestions(load(P.friends)).filter((q) => !now.some((n) => n.質問 === q.質問)).map((q) => `${writeQuestion(q)}\n`).join('\n'));
  show({ done: [...live.done, ...results.map((r) => ({ model: '相談', title: short(`${r.q.質問} → ${r.text}`, 90), name }))].slice(-12) });
  console.log(`相談の結果：\n${results.map((r) => `- ${r.q.質問}\n  → ${r.text}`).join('\n')}`);
  await ai.askAll();
  store('Relay: the runners settle a question among themselves');
  return true;
}

// Everybody judges the same version and nobody sees another ballot before all are in. Whoever called the vote has said yes already.
// Where there is only one AI, it looks once more with fresh eyes. Where the others cannot be reached, nobody says it is finished.
async function vote(state) {
  const { model: caller, why } = state.proposer; // nobody: it is simply time to ask all of them
  const others = ai.order.filter((m) => m !== caller);
  const asked = others.length ? others : [caller];
  const able = () => asked.filter(reachable);
  const least = Math.max(1, enough() - (caller && others.length ? 1 : 0)); // fewer could not end it, whatever they say
  while (able().length >= least && able().filter(fit).length < least && !stopped()) {
    const late = able().filter((m) => !fit(m));
    await recover(late, undefined, `${late.join('と')}の投票を待っています`);
    if (asking()) return null; // nobody could answer that before; it comes first
  }
  if (stopped()) return null;
  if (able().length < least) return { over: false, stuck: `${caller ? `${caller}は「もう直す所がない」と言っていますが、` : ''}${asked.filter((m) => !reachable(m)).join('と')}につながらないので、投票できません。ログインを確かめてください` };
  const voters = able().filter(fit);
  const stamp = stampOf();
  const ballots = caller && others.length ? { [caller]: { yes: true, why } } : {};
  const hidden = () => ({ vote: { turn: state.turn, open: false, ballots: Object.fromEntries([...new Set([caller, ...voters])].filter(Boolean).map((m) => [m, { in: m in ballots }])) } });
  console.log(`\n投票：${caller ? `${caller}が「もう直す所がない」と言ったので、${voters.join('と')}にも聞きます` : `${VOTE_AFTER}回進んだので、ここで終わってよいかを${voters.join('と')}に聞きます`}…`);
  show({ ...REST, status: '投票', kind: '投票', turn: state.turn, since: clock.now(), helpers: beginning(voters), ...hidden() });
  await together(voters, ballotPaper, { handIn(model, { answer, problem }) {
    if (!problem && field(answer, '投票')) ballots[model] = { yes: /^「?終わってよい/.test(field(answer, '投票')), why: short(field(answer, '理由'), 200), fix: short(field(answer, '直す所'), 200) };
    return hidden();
  } });
  const yes = Object.values(ballots).filter((b) => b.yes).length;
  const no = Object.keys(ballots).length - yes;
  // The director may have said something or changed the goal meanwhile: go on with that first.
  const nothingNew = () => { lookAtGoal(); return !load(P.notes).trim() && themeNow() === state.theme && !missing().length && !asking(); };
  const passed = yes >= enough() && yes > no;
  let over = passed && nothingNew();
  const result = passed ? `${yes}対${no}で「終わってよい」` : no ? `${yes}対${no}で「まだ直す」` : '票がそろわなかったので、続けます';
  const list = Object.entries(ballots).map(([m, b]) => `- ${m}（${brain(m)}）：${b.yes ? '○ 終わってよい' : '× まだ直す'}。${b.why}${b.fix && !b.yes ? ` → 直す所：${b.fix}` : ''}`).join('\n');
  const name = `${number(state.turn)}_${flat(stamp)}_投票.md`;
  save(path.join(P.records, name), `<!-- 投票 第${state.turn}回のあと ${stamp} -->\n# 投票：${result}\n\n${list}\n`);
  show({ vote: { turn: state.turn, open: true, over, result, ballots }, done: [...live.done, { turn: state.turn, model: '投票', title: result, name }].slice(-12) });
  console.log(`投票の結果：${result}\n${list}`);
  const against = Object.entries(ballots).filter(([, b]) => !b.yes);
  if (!over && against.length) save(P.baton, `**投票は${result}。次の人は、まず反対の理由に答える。**\n${against.map(([m, b]) => `- ${m}：${b.why}${b.fix ? ` → 直す所：${b.fix}` : ''}`).join('\n')}\n\n${load(P.baton)}`);
  await ai.askAll();
  store(`Relay vote after turn ${state.turn}`);
  await clock.wait(12000); // time to look at the cards, and to say something after all
  if (over && !nothingNew()) {
    over = false;
    show({ vote: { ...live.vote, over } });
    console.log('（投票のあとに新しい望みが届いたので、続けます）');
  }
  return { over, result };
}

// ---- The relay -------------------------------------------------------------------------------------------------------

// Nobody can go on right now: sleep until the first of them can. Waiting is not stopping, however long it takes.
async function recover(models, at = Math.min(...models.map(backAt)), restWhy = null) {
  const until = Math.max(clock.now() + 60000, at);
  const far = until - clock.now() > 6 * 3600000;
  const time = new Date(until).toLocaleString('ja-JP', { ...(far ? { month: 'numeric', day: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' });
  show({ ...REST, resting: time, restWhy });
  console.log(`\n${restWhy ?? `${models.join('・')}が動けるようになるまで待ちます`}（${time}ごろ再開）。`);
  if (far) fs.rmSync(P.awake, { force: true }); // the computer may sleep; the relay goes on when it wakes up
  while (clock.now() < until && !stopped()) await clock.wait(5000);
  save(P.awake, '');
  show({ resting: null, restWhy: null });
  await ai.askAll();
}

const VOTE_AFTER = 9; // turns after which all are asked whether it is good enough, even if nobody has proposed it
const REST_HOURS = 2;
export async function relay(turns = Infinity) {
  await ai.askAll();
  if (P.goal.push) try { git(['pull', '-q', '--ff-only']); } catch (error) { console.log(`（最新を取り込めませんでした。手元の内容で続けます：${error.message}）`); }
  const kept = readJson(P.state);
  let state = { turn: kept.turn ?? 0, at: kept.at ?? 0, narrow: kept.narrow ?? 2, widened: kept.widened ?? false, theme: kept.theme, change: kept.change ?? null, proposer: kept.proposer ?? null, idle: kept.idle ?? 0, since: kept.since ?? 0, failed: false, titles: [] };
  const who = ai.order.join(' ');
  const keep = () => { const { turn, at, narrow, widened, theme, change, proposer, idle, since } = state; save(P.state, `${JSON.stringify({ turn, at, narrow, widened, theme, change, proposer, idle, since, who })}\n`); };
  if (kept.who && kept.who !== who) state.proposer = null; // a vote is held among those who are here now
  lookAtGoal();
  let end = null;
  for (let i = 0; i < turns;) {
    if (stopped()) { end = { done: false, text: 'あなたの合図で止まりました' }; break; }
    // The director may rewrite the goal at any time: then everything is looked at anew before anybody can call a vote.
    const theme = themeNow();
    if (state.theme !== theme) {
      if (state.theme) { console.log('ゴールが変わったので、新しいゴールで続けます。'); state.proposer = null; lookAtGoal(); }
      Object.assign(state, { theme, widened: false });
    }
    if (asking() && (await consult() || stopped())) continue;
    // Nobody has proposed it: then only once enough of them can vote, or if too few ever will.
    if (!state.proposer && state.since >= VOTE_AFTER && state.widened && !missing().length && (ai.order.filter(fit).length >= enough() || ai.order.filter(reachable).length < enough())) state.proposer = {};
    if (state.proposer && missing().length) {
      if (state.proposer.model) console.log(`（${state.proposer.model}は「もう直す所がない」と言いましたが、${missing().join('と')}がまだなので続けます）`);
      state.proposer = null;
    }
    if (state.proposer && state.widened) {
      const held = await vote(state);
      if (!held) continue; // stopped before all were in: taken up again next time
      const { over, result, stuck } = held;
      if (stuck) { end = { done: false, text: stuck }; break; }
      Object.assign(state, { proposer: null, since: 0 });
      if (over) {
        end = { done: true, text: `完成です。投票の結果、${result}と決まりました` };
        state.widened = false; // the next relay starts looking again
      }
      keep(); // or the same vote would be held once more after a stop
      if (over) break;
      continue;
    }
    if (state.idle >= 4) { // nothing has changed for a long time
      state.idle = 0;
      keep();
      tellPerson(`4回続けて何も変わらなかったので、${REST_HOURS}時間休みます${missing().length ? `（まだ：${missing().join('と')}）` : ''}。気になることがあれば「ひとこと」で伝えてください`);
      await recover(ai.order, clock.now() + REST_HOURS * 3600000, '4回続けて何も変わらなかったので、ひと休みしています');
      continue;
    }
    const model = choose(state.at);
    if (!model) { await recover(ai.order); continue; }
    i += 1;
    state = await takeTurn(state, model).catch((error) => { // a mistake in this program costs one turn, not the relay
      console.error(error);
      trouble(`第${state.turn + 1}回 ${model}：箱庭のプログラムの不具合（${short(error.message, 80)}）`);
      takeBreak(model);
      return { ...state, turn: state.turn + 1, at: ai.order.indexOf(model) + 1, failed: true };
    });
    if (!state.failed) {
      if (state.files.length) state.change = [git(['rev-parse', 'HEAD']).trim(), state.files];
      lookAtGoal();
    }
    await ai.askAll();
    keep();
    if (!state.failed) {
      store(`Relay turn ${state.turn}: ${model}`, state.files);
      await clock.wait(6000); // time to hand over the baton
    }
  }
  const rest = missing().join('と');
  end ??= { done: false, text: `頼まれた${turns}回が終わりました` };
  if (!end.done) end.text += `。完成はまだです${rest ? `（残り：${rest}）` : ''}。続きは、いつでも始められます`;
  show({ ending: end });
  if (end.done || end.text.includes('つながらない')) tellPerson(end.text);
  if (state.titles.length) {
    const link = (t) => (fs.existsSync(P.log) ? `[${t.title}](${path.relative(path.dirname(P.log), path.join(P.records, t.name)).replaceAll('\\', '/')})` : t.title);
    if (fs.existsSync(P.log)) save(P.log, `${load(P.log).trimEnd()}\n\n---\n\n## ${state.stamp} 自動リレー — 第${state.titles[0].turn}〜${state.titles.at(-1).turn}回\n\n${state.titles.map((t) => `- 第${t.turn}回 ${t.model}：${link(t)}`).join('\n')}\n- 結果：${end.text}。\n- 本人に聞くこと：${lines(P.asks).join(' ／ ') || 'なし'}\n- 確認の範囲：各回の「確かめたこと」を参照。AI同士の合意は、良さの証拠ではない。\n`);
    tidy();
    store('Relay: share the results and tidy old records');
  }
  console.log(`\n${end.text}。`);
  if (live.trouble.length) console.log(`止まった回：\n${live.trouble.map((x) => `- ${x}`).join('\n')}`);
  if (lines(P.asks).length) console.log(`あなたに決めてほしいこと：\n${lines(P.asks).map((a) => `- ${a}`).join('\n')}`);
}

export async function check() {
  await ai.askAll();
  await Promise.all(ai.order.map(async (model) => {
    const cwd = copyFolderless();
    const { answer, problem } = await ai.run(model, cwd);
    throwAway(cwd);
    console.log(`${model}（${brain(model) || 'モデル名は不明'}）：${problem ? `つながりません（${problem}）` : short(answer, 40)}／${windowsNow(model).map((w) => `${w.name}の枠 残り${w.left}%`).join('・') || '残り使用量は不明'}${left(model) === null && model !== 'Claude' ? '（分からない間は休みます）' : ''}`);
  }));
}
function copyFolderless() {
  fs.mkdirSync(COPIES, { recursive: true });
  const cwd = fs.mkdtempSync(path.join(COPIES, 'copy-hello-'));
  git(['init', '-q'], { cwd });
  save(path.join(cwd, 'RELAY.md'), '「接続OK」とだけ答えてください。\n');
  return cwd;
}

export const work = { products: goalNow, photograph }; // a test may put its own in
