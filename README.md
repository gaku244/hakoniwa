<h1 align="center">箱庭 Hakoniwa</h1>

<p align="center">
  Codex, Gemini and Claude take turns polishing one goal.<br>
  You watch them in a pixel-art diorama.
</p>

<p align="center">
  <a href="https://github.com/gaku244/hakoniwa/actions/workflows/test.yml"><img src="https://github.com/gaku244/hakoniwa/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-5f8f7b" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2024-5f8f7b" alt="Node 24 or newer">
  <img src="https://img.shields.io/badge/dependencies-0-5f8f7b" alt="No dependencies">
</p>

<p align="center">English | <a href="README.ja.md">日本語</a></p>

<p align="center"><img src="docs/diorama.gif" width="704" alt="A robot, a jellyfish and a fox work in a small room, hand a baton to each other, vote, and finish"></p>

Give Hakoniwa a goal: a design document, a prototype, a paper, a program. One AI works on it for a while in a fresh conversation, checks what the one before it did, improves one or two things, and hands over a short baton. Then it is the next one's turn.

They stop only when everything you asked for exists, passes your checks, **and** a majority votes that it is good enough.

## Highlights

- **No history to pay for.** Every turn is a new conversation that starts from a one-page baton, so a long run does not eat your plan with its own past.
- **It looks up from its work.** After three ordinary turns comes one from outside: what do people who used similar things complain about, what does research say about how people feel, which of our assumptions is wrong?
- **Questions stay among the models.** When one is unsure, the others look into it without seeing who asked or what the asker prefers, and the majority decides. You are asked only if all of them think it is up to you.
- **It ends by sealed vote.** Whoever has just changed something cannot call it, and nobody sees another vote before all are in.
- **It rests before your plan runs out.** It reads what is left of each plan, sits out when a turn would not fit, and goes on by itself after the reset.
- **Your files stay yours.** The AIs work in throw-away copies. Only the paths you list come back, always into git, and a turn that breaks something which was already finished does not come back at all.
- **One copy for every folder.** Improve it once and every project has it at the next start.

## Getting started

You need [Node.js](https://nodejs.org/) 24 or newer, git, and at least one of these, logged in with your own plan. Two or more make it worthwhile.

| AI | Install | Log in |
| :--- | :--- | :--- |
| [Codex CLI](https://github.com/openai/codex) | `npm install -g @openai/codex` | `codex login` |
| [Claude Code](https://code.claude.com/docs) | `npm install -g @anthropic-ai/claude-code` | `claude` |
| [Antigravity CLI](https://antigravity.google/) (Gemini) | see its site | `agy` |

```sh
git clone https://github.com/gaku244/hakoniwa
cd hakoniwa
node hako.mjs --setup    # teaches your AIs what "箱庭やりたい" (I want a hakoniwa) means
node hako.mjs --check    # is everybody there, and how much of each plan is left?
```

Then open the folder you want to polish and tell any of the three, in its own chat:

> 箱庭やりたい。The goal is …

It writes your words into a goal sheet, asks what it cannot decide by itself, starts the relay in the background and opens the diorama in your browser. Without a chat, do the same by hand:

```sh
cd path/to/your-project
node path/to/hakoniwa/hako.mjs --new --en    # writes 箱庭/ゴール.md; fill it in
node path/to/hakoniwa/hako.mjs --start
```

## The goal

One text, written for people. The headings are read by the program, everything else goes to the AIs word for word.

```md
# Rooftop Garden

A small puzzle game about watering plants. My sister, who never plays games, should want a second round.

## Deliverables
- Design: design.md (2000 characters)
- Prototype: prototype/game.html (check node scripts/check.mjs)

## May change
- design.md
- prototype

## For whom
- someone who never plays games

## Push
no
```

A check is any command that ends with 0 when all is well. The file it runs cannot be changed by the AIs. You can rewrite the goal at any time; the next turn follows it, and the vote starts over.

## While it runs

| You want to | In the diorama | In a chat | As a command |
| :--- | :--- | :--- | :--- |
| add a wish | ひとこと言う | "tell the hakoniwa …" | `--say "…"` |
| change the goal | ゴール | "add … to the goal" | edit `箱庭/ゴール.md` |
| see what they made (texts can be read right there) | できた物を開く | | |
| stop after this turn | この番で終える | "リレー止めて" | `--stop` |
| let the others look for bugs | | "have the other models debug this" | `--debug "what is new"` |
| ask the others something | | "ask the other models …" | `--ask "…"` |

`node hako.mjs` alone runs the relay in the foreground; `--turns 3` limits it. The other commands stand at the top of [hako.mjs](hako.mjs).

**From your phone:** forward the port at the end of the diorama's address (usually 4321) with [VS Code's port forwarding](https://code.visualstudio.com/docs/debugtest/port-forwarding) and open the address with the same GitHub account. Keep it *private*: whoever can open the diorama can also start and stop it. (The tests imitate the tunnel; with a real phone this is still untried.)

## How it works

1. **Copy.** One AI gets a fresh copy of the folder, a fresh conversation and the baton. It works for 5–20 minutes.
2. **Check.** Only the files you allow come back, as a commit. What is not finished yet may come back half done, so that the next one can go on with it. If something that passed its check no longer does, the work of that turn is not taken over but kept as a draft beside the records.
3. **Baton.** One page for the next AI, which begins by looking for mistakes in what is new. Back to 1.
4. **Vote.** Once somebody who has changed nothing finds nothing left to improve, the others vote without seeing each other's vote. "Go on" leads back to 1.
5. **Your turn.** When most say "done", you get a notice and judge for yourself.

Nothing changes for two turns: the next one looks from outside. Four turns: everybody rests for two hours and you get a notice. Nine turns without a vote: all are asked. Whatever was tried in vain is written down, so that nobody pays for it twice. All records are plain Markdown in the `箱庭` folder of your project.

## Safety and limits

- It starts the official command-line tools under your own login and never reads your credentials. No mode that switches off their permission checks is used.
- A turn that reads the web cannot run programs, and a turn that runs programs is told not to use the web. **But a program an AI has written can reach the network**: on Windows neither Codex's sandbox nor Node's permission model stops that. List what must stay private under `## Hidden`. Files that look like keys (`.env` and the like) never get into a copy.
- It works while you are away and uses your plans. A turn starts only with at least 25% of a plan left, more if its last turns took more, and is broken off when it falls below 15%. When an AI does not tell what is left, a turn may start without knowing. In our runs a turn took 5–20 minutes and between 5% and 30% of a five-hour window. Whether unattended use is fine is up to the terms of each provider.
- `箱庭/` contains your own words. In a public repository, put it into `.gitignore` **before the first start**; the relay goes on working. What is already in git needs `git rm -r --cached 箱庭` (older commits still contain it).
- Used on Windows 11 with Codex CLI 0.177, Claude Code 2.1 and Antigravity CLI 1.6. The tests also run on Linux; with real AIs, Linux and macOS are untried.
- The diorama and the texts for the AIs are in Japanese. The AIs answer in the language of your goal.
- It updates itself at every start (`git merge --ff-only`). Set `HAKO_NO_UPDATE=1` to stay on your version.

## Questions

**Do more turns make it better?** Not necessarily. In the [Self-Refine](https://arxiv.org/abs/2303.17651) study most of the gain came in the first rounds. Every turn is a commit, so compare an early version with the last one, blind, before you believe the vote.

**Why several companies' models?** Language models tend to [prefer their own writing](https://arxiv.org/abs/2404.13076) (why they do is [still debated](https://arxiv.org/abs/2410.21819)). Here nobody has the last word on their own work.

**So if all three agree, it is good?** No. It means that three models have nothing left to say. Whether people like it, only people can tell; that is why it ends with "your turn".

**Can I use it with one AI?** Yes. It then looks at its own work once more with fresh eyes before it may end.

## Similar projects

[Ralph](https://github.com/snarktank/ralph) runs one agent in a loop with a fresh context each time. [LLM Council](https://github.com/karpathy/llm-council) lets several models answer a question and rank each other. [LoopTroop](https://github.com/looptroop-ai/LoopTroop), [multi-review](https://github.com/metavert-io/multi-review) and [model-crosscheck](https://github.com/SameerKhan/model-crosscheck) let models check each other's work. [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents), [Star-Office-UI](https://github.com/ringhyacinth/Star-Office-UI) and [agent-virtual-office](https://github.com/KbWen/agent-virtual-office) show agents at work in a pixel-art office. Hakoniwa learned from the ideas of all of them; code and pictures are its own.

## Contributing

Bug reports and ideas are welcome in English or Japanese: see [CONTRIBUTING.md](CONTRIBUTING.md). For security matters, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Not affiliated with OpenAI, Google or Anthropic; product names belong to their owners.
