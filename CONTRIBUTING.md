# Contributing

Thank you for helping. English and Japanese are both fine. 日本語でもどうぞ。

## Reporting a bug

Open an [issue](https://github.com/gaku244/hakoniwa/issues/new/choose) with what you did, what happened, and the last lines of the log (`hakoniwa/log.txt` in your system's temporary folder). Read them first: they may contain names of your files.

## Changing something

```sh
node --test                      # no AI, no network, about half a minute
node hako.mjs --pictures out     # every scene of the diorama as a picture
node hako.mjs --rehearse         # the diorama in motion, without any AI
```

- **No dependencies.** Node's own modules only.
- **A bug fix brings a test** that fails without it.
- **Everything around `RUNNERS` in `lib/ais.mjs` is the fence.** A change there needs a reason in the pull request.
- **If it can be seen, look at it.** Add a picture to the pull request. `node docs/gif.mjs` draws the moving picture of the README anew.
- **Somebody other than the author looks for bugs**, a person or another model (`node hako.mjs --debug "what is new"`).
- The diorama speaks to people who do not write programs: short, plain words.
- Add a line to [CHANGELOG.md](CHANGELOG.md).

## Where things are

| File | What it does |
| :--- | :--- |
| `hako.mjs` | the commands |
| `lib/project.mjs` | reads the goal, knows where everything is kept |
| `lib/copy.mjs` | throw-away copies, what comes back, git |
| `lib/ais.mjs` | how each AI is started, what is left of its plan |
| `lib/words.mjs` | everything the AIs are told |
| `lib/work.mjs` | turns, questions, votes, and their order |
| `lib/view.mjs`, `page.html` | the diorama |
| `手順.md` | what an AI follows when somebody says 「箱庭やりたい」 |
