// The Inkwell guide page (guide.html): theme, contents highlighting, and "Open in a calculator" buttons that make a
// calculator note of a section's examples and show it in an Inkwell tab.
(async () => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const settings = await Store.getSettings();
  const darkQuery = matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    const t = settings.theme || 'system';
    const dark = t === 'dark' || (t === 'system' && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    InkPalettes.apply(document.documentElement, settings.palette || InkPalettes.DEFAULT, dark);
  }
  applyTheme();
  darkQuery.addEventListener('change', applyTheme);

  for (const n of $$('[data-icon]')) n.insertAdjacentHTML('afterbegin', InkIcons.svg(n.dataset.icon, 18));
  $('#version').textContent = `v${chrome.runtime.getManifest().version}`;

  // ---------- contents: highlight the section in view, collapsible on narrow screens ----------

  const links = new Map($$('#nav a').map((a) => [a.getAttribute('href').slice(1), a]));
  const spy = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        for (const a of links.values()) a.classList.remove('on');
        const a = links.get(e.target.id);
        if (a) a.classList.add('on');
      }
    },
    { rootMargin: '-20% 0px -70% 0px' }
  );
  $$('.d-sec').forEach((s) => spy.observe(s));

  const menu = $('#menuBtn');
  menu.addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    menu.setAttribute('aria-expanded', String(open));
  });
  $('#nav').addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      document.body.classList.remove('nav-open');
      menu.setAttribute('aria-expanded', 'false');
    }
  });

  // ---------- examples ----------

  let toastTimer = 0;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  // Show the note in an Inkwell tab: the one already open if there is one (runtime.getContexts needs no permission),
  // else a new one. Open Inkwell pages pick the note up from the openRequest key (Store.requestOpen).
  async function showInTab() {
    const tabUrl = chrome.runtime.getURL('app.html?tab=1');
    let open = [];
    try {
      open = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
    } catch (_) {
      /* older Chrome */
    }
    const tab = open.find((c) => c.documentUrl && c.documentUrl.startsWith(chrome.runtime.getURL('app.html')) && c.tabId >= 0);
    if (tab) {
      await chrome.tabs.update(tab.tabId, { active: true });
      if (tab.windowId >= 0) chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    } else await chrome.tabs.create({ url: tabUrl });
  }

  for (const b of $$('[data-calc]')) {
    const rows = b.dataset.rows.split('\n').map((s) => s.trim()).filter(Boolean);
    b.textContent = 'Open in a calculator';
    b.title = `A new calculator note with: ${rows.join(' · ')}`;
    b.addEventListener('click', async () => {
      const note = Store.createNote({ type: 'calc', title: b.dataset.calc, calc: { v: 2, rows: [...rows, ''].map((text) => ({ text })) } });
      await Store.put(note);
      await Store.requestOpen(note.id);
      toast(`Made the note “${b.dataset.calc}”`);
      await showInTab();
    });
  }
})();
