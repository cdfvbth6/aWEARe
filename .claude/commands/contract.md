---
description: Change the api contract the right way (models, generated types, fixtures, i18n, checks)
---

Change the api contract: $ARGUMENTS

Do all of it on one branch and in one PR (contract changes never mix with other work):

1. Edit `api/models.py`, the only definition of every shape.
2. Update `contracts/fixtures/` so they validate (they are loaded at api startup) and still cover the demo
   case: two near-identical shirts, one stained, the other chosen.
3. Run the api with `MOCK=1` (see CLAUDE.md Commands) and regenerate the web types: `cd web && npm run gen:api`.
4. For every new enum value (`FrameIssue`, `ErrorCode`, `Zone`, `Category`…) add the phrase in both
   `web/src/i18n/el.ts` and `web/src/i18n/en.ts`; typecheck fails until you do.
5. Fix what the typecheck reports in `web/`, and update tests in `api/tests/` and `web/src/`.
6. Run `python scripts/check.py` until it passes.
7. Record it with `/progress`.
