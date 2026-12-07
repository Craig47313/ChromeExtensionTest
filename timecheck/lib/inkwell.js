// Timecheck's side of the link to Inkwell (the notes extension). Inkwell's extension ID isn't fixed,
// so Inkwell introduces itself and you approve it in ⚙; after that this talks only to that ID.
(function (g) {
  'use strict';
  if (g.InkwellLink) return;

  async function call(id, msg) {
    if (!id) return null;
    try {
      return await chrome.runtime.sendMessage(id, msg);
    } catch (_) {
      return null; // not installed, or not answering
    }
  }

  g.InkwellLink = {
    call,
    // Find or create the one journal note in Inkwell and open it.
    async openJournal(id) {
      const res = await call(id, { type: 'timecheck:journal' });
      if (!res || !res.ok) return res;
      await call(id, { type: 'timecheck:open', noteId: res.noteId });
      return res;
    },
    // Add an entry to the bottom of the journal: under that day's heading, with a bold line and then your sentence.
    // dedupe: leave it out if the same sentence is already in the journal (the response then has skipped: true).
    journal(id, { day, dayLabel, heading, text, dedupe = false }) {
      return call(id, { type: 'timecheck:journal-append', day, dayLabel, heading, text, dedupe });
    },
  };
})(globalThis);
