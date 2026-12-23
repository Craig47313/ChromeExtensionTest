// Which build of Timecheck this is. The source has everything; scripts/build-store.js overwrites this file in the store
// build with { onitry: false }, which turns the Onitry connection off and hides it (settings, chip, AI review, docs).
(function (g) {
  'use strict';
  if (!g.TC_EDITION) g.TC_EDITION = { onitry: true };
  g.TC_ONITRY = g.TC_EDITION.onitry !== false;
  if (!g.TC_ONITRY && g.document) g.document.documentElement.classList.add('no-onitry');
})(globalThis);
