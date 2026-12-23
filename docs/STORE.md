# Chrome Web Store: packages and listings

What to upload and what to type into the Chrome Web Store developer dashboard for **Timecheck** (without Onitry) and
**Inkwell**. Everything here is true of the code on this branch (checked 2026-12-23). Dashboard field names are from
memory of the dashboard and may be worded a little differently; the facts to enter are what matter.

## Build the packages

```bash
node scripts/build-store.js                      # build/store/timecheck-<v>.zip and inkwell-<v>.zip
node scripts/store-shots.js                      # build/store/shots/: 1280×800 screenshots and 440×280 promo tiles
node scripts/build-store.js --timecheck-id <id>  # after Timecheck has its store ID: Inkwell that trusts it
```

`build/` is git-ignored. What the build changes, and why, is in `docs/ARCHITECTURE.md` ("Store builds").

### Order matters (extension IDs)

Inkwell talks to Timecheck by Timecheck's extension ID (hardcoded in `app.js`, `background.js` and Inkwell's
`externally_connectable`). The store gives an item its own ID when you create it, and the development ID
(`dadagbofodnllhcohbhmjkdolklihcgn`, from the manifest `key`) can't be used because there is no private key (`.pem`) for
it in the repo and the store build drops `key`. So:

1. Create the **Timecheck** item, upload `timecheck-<v>.zip`. The dashboard shows its ID straight away (before review).
2. `node scripts/build-store.js --timecheck-id <that ID>`, then create the **Inkwell** item and upload `inkwell-<v>.zip`.
3. Timecheck learns Inkwell's ID by itself (Inkwell says hello; you press Connect in Timecheck), so nothing else changes.

If Inkwell goes up with the development ID by mistake, everything except the Timecheck link works; fix it with a new
upload built with `--timecheck-id`.

### Each later release

Bump `version` in the manifest (the store refuses a version it already has), rebuild (keep passing `--timecheck-id` for
Inkwell), upload the zip to the existing item, submit.

## Account and costs

- A Chrome Web Store developer account: a Google account with 2-step verification, a **one-time US$5 registration fee**,
  a contact email that gets verified, and the developer name shown on the listing. Since 2024 the dashboard also asks if
  you are a **trader** (EU Digital Services Act): someone publishing free extensions as a hobby/student project normally
  answers non-trader; if you say trader, your address and phone become public on the listing.
- Review: usually one to a few days; it can take longer, especially for a new account and for items with host
  permissions on specific sites (Timecheck). **Nothing is guaranteed before Christmas**: submit as early as possible. You
  can choose "publish automatically after review" or publish by hand.
- Visibility: Public, Unlisted (only people with the link), or Private (test users). Unlisted is a good first step if you
  want to try the store build on your own machine before telling anyone.

## Timecheck

**Name**: Timecheck
**Summary (manifest description, 132 max)**: Plan your school day, run focus blocks and gate distracting sites. A/B/C/D
block days, nudges and a weekly review.
**Category**: Productivity → Workflow & Planning (or "Productivity")
**Language**: English

**Description** (paste as is):

```
Timecheck is a planner and focus timer that lives in Chrome's side panel.

PLAN THE DAY
• A queue for today: type what you need to do, and how long it takes. Timecheck lays it out around your classes and shows when each thing will start and finish.
• A/B/C/D block days: tell it your rotation once and it knows which classes you have today, skipping holidays.
• Week view, due dates, and a list of things to do when there's "nothing" to do.

FOCUS
• Start a focus block on any task. The timer runs in the toolbar and the side panel, rings when it ends, and moves to the next thing.
• While a block runs, distracting sites (YouTube, Reddit, Instagram, TikTok, X, Netflix, Twitch, Facebook, and any you add) are gated: you see what you should be doing instead. Allow one video or page when you need it.
• Breaks with a daily budget, and an off-switch code if you really need out.

LOOK BACK
• Done today, a log of every block, and a weekly review with your hours by subject, your streak, and what you said about each block.
• Nudges when you've been away from your plan for a while, only during your work hours.

PRIVATE BY DESIGN
• No account, no server, no analytics. Everything stays in your browser (chrome.storage). Back up to a file and restore whenever you like.

Works with Inkwell (notes and graphing calculator, also free): send a block from your notes to the queue.
```

**Single purpose** (Privacy practices tab):

> Timecheck helps the user plan their day and stay focused: a task queue with times, focus blocks with a timer, and a
> gate that keeps chosen distracting sites closed while a focus block runs.

**Permission justifications**:

| Permission | Why |
| --- | --- |
| `storage`, `unlimitedStorage` | Tasks, focus sessions, the log and settings are kept in `chrome.storage.local` on the user's computer. The log grows over a school year. |
| `sidePanel` | The planner opens in Chrome's side panel. |
| `alarms` | Focus blocks end, breaks end and nudges fire on time even when no Timecheck page is open. |
| `notifications` | Tells the user when a focus block ends and asks if the task is done; reminders to plan the day. |
| `declarativeNetRequest` | While a focus block runs, requests to the user's distracting sites are redirected to Timecheck's own gate page. No request is read or changed otherwise, and nothing is sent anywhere. |
| `idle` | Nudges ("no focus block is running") are only shown while the user is at the computer. |
| `offscreen` | Plays the end-of-block sound (a service worker can't play audio). |
| Host permissions (youtube.com, reddit.com, instagram.com, tiktok.com, x.com, twitter.com, netflix.com, twitch.tv, facebook.com, youtube-nocookie.com, youtubekids.com) | The gate's redirect rule only works on sites the extension may access. These are the default distracting sites; the extension never reads or changes their pages. |
| Optional host permissions (`*://*/*`) | Asked for one site at a time, only when the user adds a site of their own to the gate list. |
| Optional `tabs` | Asked for only if the user chooses to show the planner on every new tab. |

**Remote code**: No, I am not using remote code. (All scripts are in the package; no `eval` of downloaded code.)

**Data usage**: tick nothing; the extension does not collect or transmit user data. Certify the three statements (not
sold, not used for unrelated purposes, not used for creditworthiness). Privacy policy URL: see below.

**Screenshots** (1280×800): `build/store/shots/timecheck-1.png` (planner in a tab with a block running),
`timecheck-2.png` (side panel next to a page), `timecheck-3.png` (the gate page), `timecheck-4.png` (class blocks).
**Small promo tile** (440×280): `build/store/shots/promo-timecheck.png`. **Store icon**: `timecheck/icons/icon-128.png`.

## Inkwell

**Name**: Inkwell — Notes & Drawing
**Summary**: Rich notes, sketches, a graphing calculator and page annotations in Chrome's side panel. Clip text from any
site and draw right on top of web pages.
**Category**: Productivity → Tools (or "Productivity"); "Education" also fits
**Language**: English

**Description**:

```
Inkwell is a notebook in Chrome's side panel, next to whatever you're reading.

NOTES
• Rich text with headings, lists, checklists, quotes, code and links; Markdown shortcuts as you type.
• Clip a selection, a link or a whole page from the right-click menu.
• Export a note to Markdown.

DRAWING
• Drawing notes on an infinite canvas: pen, highlighter, shapes, arrows, text and images. A stylus's eraser end erases.
• Stickies: small sketches you can drop into any note.
• Draw right on top of any web page; your drawings for a page are kept with your notes.

GRAPHING CALCULATOR
• Type math the way it looks: fractions, powers, roots and integrals, with a live graph beside it.
• Graph functions, equations like x² + y² = 9, inequalities, polar and parametric curves, slope fields and solution curves.
• Sliders, tables, lists and regression; derivatives, integrals, limits, sums, Taylor polynomials.
• Solves equations and systems, with exact answers like √2/2 or π/6; complex numbers, matrices and eigenvalues.
• Statistics with TI-84 names: normalcdf, invNorm, binompdf, t-tests, confidence intervals, χ² tests, ANOVA.
• A periodic table with element and isotope data you can use in calculations, like molar(H2SO4).

PRIVATE BY DESIGN
• No account, no server, no analytics. Notes stay in your browser (chrome.storage). Back up to a file whenever you like.

Works with Timecheck (planner and focus timer, also free).
```

**Single purpose**:

> Inkwell is a note-taking tool in the side panel: text notes, drawings and calculator notes, with clipping from and
> drawing on the page the user is reading.

**Permission justifications**:

| Permission | Why |
| --- | --- |
| `storage`, `unlimitedStorage` | Notes, drawings and images are kept in `chrome.storage.local` on the user's computer; pasted images can be large. |
| `sidePanel` | Inkwell opens in Chrome's side panel. |
| `contextMenus` | Right-click "Save selection / link / page to Inkwell" and "Draw on this page". |
| `activeTab` | When the user picks a menu item or the shortcut, read the selection or the page title and address of that tab, or start drawing on it. Only the tab the user acted on, only then. |
| `scripting` | Injects the drawing layer (`content/annotate.js`) into the tab the user chose to draw on, and reads the selected text for clipping. |
| Optional `tabs` | Asked for only if the user turns on "Notes for the site you're on" in the side panel (clips and drawings from the current page), which needs the current tab's address. |
| Optional host permissions (`<all_urls>`) | Asked for only when the user starts drawing on a page from the side panel and `activeTab` doesn't cover it (no click on the page or menu first): Chrome then needs site access to inject the drawing layer. |

**Remote code**: No. MathQuill 0.10.1 and jQuery 3.7.1 are bundled in `lib/vendor/` (licenses in `lib/vendor/LICENSES.md`).

**Data usage**: nothing collected or transmitted; certify the three statements.

**Screenshots**: `build/store/shots/inkwell-1.png` (calculator), `inkwell-2.png` (side panel note next to a page),
`inkwell-3.png` (drawing), `inkwell-4.png` (statistics). **Promo tile**: `build/store/shots/promo-inkwell.png`.
**Store icon**: `icons/icon-128.png`.

## Privacy policy

Both items need a privacy policy URL in the dashboard (the store asks for one when an item handles user content, and
notes are user content even when they never leave the computer). The text is `PRIVACY.md` at the repo root. Public URL
options, simplest first:

1. `https://github.com/Craig47313/ChromeExtensionTest/blob/main/PRIVACY.md` once this branch is merged to `main` (the
   repository is public), or the same path on this branch until then.
2. A page on the suite's website once that is deployed (`/privacy` on the Onitry site in the Monitry repo, which would
   then need a section for the extensions).

## Not verified

- That the store accepts both zips as built (it can only be checked by uploading). Both load unpacked in Chromium 1xx
  without errors and pass the e2e suite (see `docs/PROGRESS.md`, 2026-12-23).
- Exact dashboard wording and current review times.
- Whether the store's automated review flags Timecheck's `externally_connectable: {ids: ["*"]}`. It only lets other
  extensions send messages; everything but an `inkwell:hello` from an unknown ID is ignored (`planner-bg.js`
  `handleInkwell`). If it is a problem, narrow it to Inkwell's store ID in the Timecheck build.
