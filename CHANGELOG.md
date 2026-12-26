# Changelog / 変更の記録

The newest first. One line for each change, in English or Japanese.

## 1.1.3 — 2026-12-27

Codex looked for bugs in 1.1.1 and 1.1.2. Eight are mended, each with a test that fails on the old version.

- When bringing a turn back fails half-way, a file that was becoming a folder is put back as well. It was lost from the folder until now, though the report said that nothing had changed. If something cannot be put back, the report names it.
- Tidying away an old record no longer writes over another one of the same name.
- "Hidden" also counts for names with brackets in them, for other ways to write the same path, and for what the diorama reads out to the AIs from its own papers (what was decided, what you have said, what was tried in vain).
- A new file that an AI makes in a hidden place, or one that is named like a key, does not come back. The record says so.
- A key that once lay in a folder which is now a file no longer shows in the list of changes.
- Whoever is asked for advice no longer finds the name of the one who asks in 状態.json, or the opinion in a file that is not Markdown. Hiding the whole folder of the diorama no longer stops the advice.
- A record or paper that you delete yourself waits for you to commit it.
- The page: the "!" above your head can be pressed; while everybody rests it says that it goes on by itself, and why a turn stopped is in the records; it no longer shows names of program files; on a phone you see what can be pressed.
- 直した：書き戻しに失敗した時に原稿が元に戻らないこと、「見せない所」の書き方によって中身が見えることがあった。「！」を押すと質問が開く。

Not changed: what you have not committed is still kept in the history before an AI's change to the same file is brought back. Otherwise that change could not be undone.

## 1.1.2 — 2026-12-26

Gemini looked for bugs in 1.1.1. Five are mended, each with a test that fails on the old version.

- When a runner turned a folder into a file of the same name, whatever lay in that folder on this computer only, such as a `.env`, was put among the things to be committed. It no longer is, and the change is refused as long as something is left in the folder.
- A file that became a folder of the same name could not be committed, and everything after it waited as well.
- A folder that is kept from the runners stays hidden even if the goal spells it with other capitals.
- A record the director has removed with `git rm` waits for the director again; 1.1.1 committed it with the next turn.
- Whoever is asked for advice can read the goal and what was decided, also when the question stands in them word for word.
- 直した：見せない決まりの所が、大文字と小文字のちがいだけで見えてしまうことがあった。フォルダをファイルに替える番で、鍵のファイルが履歴に入りかけることがあった。

Known: a file whose name changes only in its capitals is still refused on Windows; the draft is kept.

## 1.1.1 — 2026-12-26

- When a file goes to another place, the history now also learns that the old one is gone: records that are tidied away, and files a runner has renamed. Until now that half stayed behind, waiting to be committed for ever. What 1.1.0 has left waiting is committed with the next turn.
- What is kept from the runners stays hidden when it is moved. Its old name and the lines taken out of it could be read in the list of changes.
- 直した：記録を「昔」へ移した時や、番の中でファイルの名前を変えた時に、「元の場所から消えた」が履歴に入らず残り続けていた。

## 1.1.0 — 2026-12-26

Codex looked for bugs in 1.0.0 and found twelve. All are mended, each with a test that fails on the old version.

- What you write in the diorama goes to the folder you began to write for, even if another one wakes up meanwhile. A goal that was changed elsewhere is not overwritten.
- A finished text stays protected when you raise the bar for it.
- Names with brackets are understood as deliverables, and lines that cannot be read are shown before the start.
- The vote needs a real majority of those who take part; one against one is not enough. Wishes and goals that arrive while the result is shown still count, and open questions are answered before anybody votes.
- Two deliverables or two drafts with similar names are no longer mixed up.
- Whoever is asked for advice can no longer find out who asked and what they prefer.
- The diorama keeps its address when it renews itself, says why somebody is resting, and shows "?" instead of an old number.
- 新しく：「できた物を開く」で、企画書などの文章を箱庭の中で読める（スマホからも）。
- Up to twelve pictures of a page are taken for the next one, instead of seven.

## 1.0.0 — 2026-12-26

First public version.

- Codex, Gemini and Claude take turns on the files of any folder, each in a fresh conversation and a throw-away copy.
- A goal sheet in Japanese or English says what must exist, how it is checked, and what may be changed.
- Questions are settled among the models; the end is decided by a sealed vote.
- The relay knows what is left of each plan, rests, and goes on by itself.
- What was tried in vain and the drafts of broken-off turns are handed on.
- The diorama: who works on what, the vote, the goal, what is left; start, stop and talk to them from there, also from a phone.
