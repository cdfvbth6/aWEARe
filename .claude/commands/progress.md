---
description: Record the change just made in CHANGELOG.md and PROGRESS.md
---

Record the change that was just made (or: $ARGUMENTS).

1. Read the role from CLAUDE.local.md and the current branch from `git branch --show-current`.
2. Append one line at the end of CHANGELOG.md: `YYYY-MM-DD · role · branch · what changed and why`
   (today's date, one sentence or two, no em dashes or double hyphens).
3. In PROGRESS.md update only what changed: the role's Status board row (and the "updated" date),
   Next up, Roadmap boxes (tick only if the CLAUDE.md definition of done is met), Open questions.
4. Show the diff of both files. Do not commit unless asked.
