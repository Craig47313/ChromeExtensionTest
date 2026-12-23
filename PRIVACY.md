# Privacy policy: Inkwell and Timecheck

_Last updated: 23 December 2026_

Inkwell (notes, drawing and a graphing calculator) and Timecheck (a planner and focus timer) are free Chrome extensions.
This policy covers both.

## The short version

They collect nothing. There is no account, no server, no analytics and no advertising. What you type, draw and plan
stays in your own browser.

## What is stored, and where

- **Inkwell** keeps your notes, drawings, calculator notes, images you paste in, drawings you make on web pages, pictures
  of a page you take with the 📷 button while drawing on it, and your settings.
- **Timecheck** keeps your tasks, focus blocks and breaks, the log of what you did, your class schedule, your list of
  distracting sites, and your settings. An off-switch code, if you set one, is stored only as a salted hash.

All of it is kept in `chrome.storage.local`, which is part of your Chrome profile on your computer. Neither extension
sends it anywhere. Chrome does not sync `chrome.storage.local` between devices. If you use **Back up** in either
extension, the file is saved where you choose, and it goes nowhere else unless you send it somewhere yourself.

## What the extensions can see

- When you use Inkwell's right-click menu or its shortcut on a page, Inkwell reads what it needs from **that tab, at that
  moment**: the selected text, a link, or the page's title and address (to save a clip), or it adds its drawing layer to
  the page (to draw on it). If you turn on "Notes for the site you're on", Inkwell reads the address of the tab you're
  looking at to show your clips and drawings for it. It doesn't read pages otherwise.
- While a Timecheck focus block runs, Chrome redirects visits to the sites on your distraction list to Timecheck's own
  gate page. Timecheck sets the rule; it doesn't read the pages or your browsing history.
- The two extensions can talk to each other once you approve it in Timecheck: Inkwell can ask Timecheck for how long
  you've spent on an activity and add a block to your queue. That stays on your computer.

## Sharing

Nothing is sold, shared or transferred to anyone. Nothing is used for advertising, credit or any purpose other than the
features described above.

## Removing your data

Uninstalling an extension deletes everything it stored. You can also delete notes, drawings and tasks one by one inside
each extension.

## Children

Students of any age can use them. Since no personal information is collected, none is collected from children
either.

## Changes and contact

If this policy changes, the new version will be posted here with a new date. Questions: open an issue at
https://github.com/Craig47313/ChromeExtensionTest/issues.
