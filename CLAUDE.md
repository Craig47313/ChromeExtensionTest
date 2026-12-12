# Instructions for Claude and other agents working in this repo

## Documentation rule (permanent)

**Every change that adds, changes or removes behaviour must update the agent documentation in `docs/` in the same
session, before you finish.** Write it for the next agent, not for an end user: what has been done, and the specifics of
how things work. (End-user text lives in `README.md`, `timecheck/README.md` and `timecheck/docs.html`; don't confuse the two.)

What to update, and how:

1. **`docs/PROGRESS.md`**: add a dated entry at the top (newest first). Say what was done and why, which files, how it
   was verified (the exact commands and the result, e.g. "71 unit tests pass, e2e `calc` 8/8"), what was **not** verified,
   known issues, and what is left. Entries are history: never delete or rewrite old ones; correct a wrong statement by
   adding a note under it.
2. **`docs/ARCHITECTURE.md`**: the current truth about how things work. If you change an internal (a storage key, a message
   type, a data shape, an algorithm, an invariant, a build step), change this file so it matches the code. Out-of-date
   architecture notes are worse than none.
3. **`docs/DECISIONS.md`**: when you choose between approaches, record the choice, the reason, and what you rejected.
4. Be **specific**: file paths, function names, storage keys, message types, constants, commands, numbers, invariants,
   gotchas and how you found them. Prefer a short precise fact to a paragraph of description. No marketing, no hype.
5. Be **honest**: mark anything you did not test or could not verify ("not verified: needs a real Mac"). Don't write
   that something works unless you ran it.
6. Read `docs/ARCHITECTURE.md` and the top of `docs/PROGRESS.md` **before** you start work, so you build on what exists.
7. Commit the docs with the code they describe.

`docs/PLAN.md` is the current work plan (now / queued / done this session): update it when a task starts or finishes.

If a task is only research or a question, no docs change is needed unless you learned something a future agent would
otherwise have to rediscover; then add it to `docs/ARCHITECTURE.md` or `docs/PROGRESS.md`.

## Hard constraints (do not break these)

- **Never change the `"key"` in `timecheck/manifest.json`.** It fixes Timecheck's extension ID
  (`dadagbofodnllhcohbhmjkdolklihcgn`); Inkwell's `externally_connectable` and the Onitry native host depend on it.
- **Never rename storage keys.** Timecheck uses `pl:*` keys, Inkwell uses `note:<id>` and `settings`. Renaming loses user
  data. Adding new keys is fine (document them in `docs/ARCHITECTURE.md`).
- `shared/` is the single source for files used by both extensions. Edit `shared/`, run `sh scripts/sync-shared.sh`,
  commit the copies. `tests/shared.test.js` fails if a copy drifts.
- Don't open a pull request unless the user asks. Develop on the branch you were given and push to it.
- Don't add network calls or analytics. Everything stays on the user's machine.

## How to check your work

```bash
node --test tests/*.test.js timecheck/tests/planner.test.js   # unit tests, fast, no browser
node tests/e2e/run.js [name-filter]                           # both extensions in real Chromium (Playwright)
```

Run the unit tests after every change and the matching e2e file for UI changes. Details and pitfalls are in
`docs/ARCHITECTURE.md` ("Testing").
