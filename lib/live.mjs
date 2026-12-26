// What the diorama shows, the clock, and the lock that keeps two relays apart.
import fs from 'node:fs';
import path from 'node:path';
import { LOCAL, lines, load, readJson, save } from './project.mjs';

export const clock = { now: () => Date.now(), wait: (ms) => new Promise((done) => setTimeout(done, ms)) }; // tests put their own in

export let P; // the folder this program works on
export const use = (project) => { P = project; };

export const live = { status: '休み', turn: 0, model: null, next: null, wide: false, since: 0, doing: null, helpers: {}, done: [], trouble: [], ending: null, vote: null, goal: [] };
export const show = (change) => save(P.live, JSON.stringify(Object.assign(live, change)));
export const REST = { status: '休み', model: null, doing: null, helpers: {}, resting: null, restWhy: null };
export const trouble = (text) => show({ trouble: [...live.trouble, text].slice(-3) });
export function remindMe() {
  const { done = [], trouble: old = [], ending = null, vote = null, goal = [] } = readJson(P.live);
  Object.assign(live, { done: done.filter((d) => d.name), trouble: old, ending, vote, goal });
}

// The lock is touched while a relay lives, so a crash or a power cut frees it by itself. While a long check keeps the relay from
// touching it, the number of its program counts.
const alive = (pid) => { try { return pid > 0 && process.kill(pid, 0); } catch (error) { return error.code === 'EPERM'; } };
export function running(project = P) {
  const age = Date.now() - (fs.statSync(project.lock, { throwIfNoEntry: false })?.mtimeMs ?? 0);
  return age < 90000 || (age < 15 * 60000 && alive(Number(load(project.lock))));
}

// What is left of every plan and which model answers is the same for all folders on this computer.
const SHARED = path.join(LOCAL, 'shared.json');
export const shared = () => ({ quota: {}, brains: {}, ...readJson(SHARED) });
export const tell = (part, model, value) => { const all = shared(); save(SHARED, JSON.stringify({ ...all, [part]: { ...all[part], [model]: value } })); };

export const picture = (project) => ({
  id: project.id, project: project.name, ...live, ...readJson(project.live), ...(running(project) ? { running: true } : REST), ...shared(),
  asks: lines(project.asks), decided: lines(project.decided), hasGoal: fs.existsSync(project.goalFile), stopping: running(project) && fs.existsSync(project.stop),
});
