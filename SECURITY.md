# Security

Please report a hole [privately on GitHub](https://github.com/gaku244/hakoniwa/security/advisories/new), not in an issue. Only the newest version is looked after.

## What it protects, and what it does not

| | |
| :--- | :--- |
| Your files | The AIs work in a throw-away copy. Only paths under "May change" come back, never `.git`, `.env`, settings of the AIs, or the checks themselves. |
| Your keys | Files that look like keys are not copied. Text that looks like a key is blanked in all records and keeps a change from coming back. |
| Traps on web pages | A turn that reads the web cannot run programs. Everything read there is treated as material, not as an instruction. |
| The diorama | Listens on `127.0.0.1` only, answers only its own page and a private VS Code tunnel, and opens files made by an AI outside its own page. |
| **Not protected** | A program written by an AI can send what is in the copy over the network. Use "Hidden" for what must not be seen. |
| **Not protected** | Whoever you give a forwarded address can start and stop the relay. Keep it private. |
