// ==UserScript==
// @name         Yaoniplan Sidebar
// @namespace    https://github.com/yaoniplan/dotfiles/tree/master/.local/src/userscript
// @version      1.1.0
// @description  Minimal sidebar — local-first list, optional remote, fzf search
// @match        https://yaoniplan.eu.org/*
// @icon         data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MTIgNTEyIiB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIj4KICA8IS0tIENpcmNsZSAoTWF4aW1pemVkIHNpemUpIC0tPgogIDxjaXJjbGUgY3g9IjI1NiIgY3k9IjI1NiIgcj0iMjM2IiBmaWxsPSJub25lIiBzdHJva2U9ImJsYWNrIiBzdHJva2Utd2lkdGg9IjM0IiAvPgogIAogIDwhLS0gVXBwZXIgTGluZSAoRmxhdCBlbmRzLCBsZWZ0LWFsaWduZWQpIC0tPgogIDxsaW5lIHgxPSIxNDgiIHkxPSIyMDAiIHgyPSIzNTgiIHkyPSIyMDAiIHN0cm9rZT0iYmxhY2siIHN0cm9rZS13aWR0aD0iMzQiIHN0cm9rZS1saW5lY2FwPSJidXR0IiAvPgogIAogIDwhLS0gTG93ZXIgTGluZSAoRmxhdCBlbmRzLCBsZWZ0LWFsaWduZWQpIC0tPgogIDxsaW5lIHgxPSIxNDgiIHkxPSIzMjAiIHgyPSIyNjgiIHkyPSIzMjAiIHN0cm9rZT0iYmxhY2siIHN0cm9rZS13aWR0aD0iMzQiIHN0cm9rZS1saW5lY2FwPSJidXR0IiAvPgo8L3N2Zz4K
// @author       yaoniplan
// @license      MIT
// @grant        GM_xmlhttpRequest
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  // Leave empty for local-only storage. The endpoint must support GET and PUT.
  const REMOTE_URL = '';
  const CACHE_KEY = 'yp-sidebar-urls';
  const content = document.querySelector('#markdown-content');
  if (!content || document.getElementById('yp-sidebar-toggle')) return;

  const validUrl = value => { try { return /^https?:$/.test(new URL(value).protocol); } catch { return false; } };
  const pathUrl = () => {
    let path = location.pathname.slice(1);
    try { path = decodeURIComponent(path); } catch {}
    if (validUrl(path)) return path;
    const query = new URLSearchParams(location.search).get('url');
    return validUrl(query) ? query : '';
  };
  const defaultUrl = location.origin + '/assets/profile.md';
  let currentUrl = pathUrl() || defaultUrl, urls = [], filtered = [];
  let requestNumber = 0, listVersion = 0, lastSync = 0, syncing = false;
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    if (Array.isArray(saved)) urls = [...new Set(saved.filter(v => typeof v === 'string' && validUrl(v)))];
  } catch {}
  filtered = urls.slice();

  const style = document.createElement('style');
  style.textContent = `
    html { --yp-panel-width:min(280px, 85vw); }
    @media (min-width:768px) { html { --yp-panel-width:min(280px, 45vw); } }
    #yp-sidebar, #yp-sidebar *, #yp-sidebar::before, #yp-sidebar::after,
    #yp-sidebar *::before, #yp-sidebar *::after, #yp-sidebar-toggle, body { transition:none !important; animation:none !important; }
    html, body, #yp-sidebar, #yp-list { scroll-behavior:auto !important; }
    #yp-sidebar-toggle, #yp-sidebar { --yp-bg:#fff; --yp-text:#24292f; --yp-muted:#57606a; --yp-border:#d0d7de; --yp-hover:#f6f8fa; --yp-danger:#cf222e; --yp-accent:#0969da; --yp-selected:rgba(175,184,193,.2); }
    @media (prefers-color-scheme:dark) { #yp-sidebar-toggle, #yp-sidebar { --yp-bg:#0d1117; --yp-text:#c9d1d9; --yp-muted:#8b949e; --yp-border:#21262d; --yp-hover:#161b22; --yp-danger:#f85149; --yp-accent:#58a6ff; --yp-selected:rgba(110,118,129,.4); } }
    #yp-sidebar-toggle[hidden] { display:none !important; }
    #yp-sidebar-toggle { position:fixed; top:max(14px, env(safe-area-inset-top)); left:max(14px, env(safe-area-inset-left)); z-index:21; width:36px; height:36px; margin:0; padding:0; appearance:none !important; -webkit-appearance:none !important; border:1px solid transparent !important; border-radius:10px !important; background:transparent !important; color:transparent !important; box-shadow:none !important; outline:none !important; text-shadow:none !important; overflow:hidden; cursor:pointer; -webkit-tap-highlight-color:transparent; }
    #yp-sidebar-toggle:hover, #yp-sidebar-toggle:focus-visible { background:var(--yp-bg) !important; border-color:var(--yp-border) !important; color:var(--yp-text) !important; }
    #yp-sidebar-toggle:focus-visible { outline:2px solid var(--yp-text) !important; outline-offset:1px !important; }
    #yp-sidebar-toggle::before, #yp-sidebar-toggle::after { content:none !important; display:none !important; }
    #yp-sidebar { box-sizing:border-box; position:fixed; top:0; bottom:0; left:0; width:var(--yp-panel-width); z-index:20; transform:translateX(-100%); visibility:hidden; display:flex; flex-direction:column; background:var(--yp-bg); color:var(--yp-text); border-right:1px solid var(--yp-border); font:13px -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; }
    #yp-sidebar.open { transform:translateX(0); visibility:visible; }
    @media (max-width:767px) {
      body.yp-shifted { transform:translateX(var(--yp-panel-width)) !important; }
      html.yp-shifted, html.yp-shifted body { overflow-x:hidden !important; overflow-x:clip !important; overscroll-behavior-x:none !important; }
      /* Fix the document at its existing scroll position only during search focus.
         The sidebar is a sibling of body and remains independently scrollable. */
      html.yp-focus-lock { overflow:hidden !important; overscroll-behavior:none !important; }
      html.yp-focus-lock body { position:fixed !important; top:var(--yp-scroll-top) !important; left:var(--yp-scroll-left) !important; right:0 !important; width:auto !important; }
    }
    @media (min-width:768px) { body.yp-shifted { box-sizing:border-box; margin-left:var(--yp-panel-width) !important; margin-right:0 !important; width:calc(100% - var(--yp-panel-width)) !important; transform:none !important; } }
    #yp-sidebar-header { position:relative; z-index:2; padding:14px 12px 10px; }
    #yp-sidebar #yp-search { box-sizing:border-box; width:100%; padding:9px 14px; appearance:none; -webkit-appearance:none; border:0 !important; border-radius:10px !important; outline:none !important; background:var(--yp-hover) !important; box-shadow:none !important; color:var(--yp-text); font-size:16px; -webkit-tap-highlight-color:transparent; }
    #yp-search::placeholder { color:var(--yp-muted); font-size:13px; }
    #yp-list { flex:1; min-width:0; min-height:0; overflow-x:hidden; overflow-y:auto; padding:6px 0; -webkit-overflow-scrolling:touch; overscroll-behavior-y:contain; }
    #yp-sidebar .yp-item { position:relative; display:flex; align-items:center; margin:0 6px; padding:2px 8px; border-radius:6px; }
    #yp-sidebar .yp-item:hover { background:transparent; }
    #yp-sidebar .yp-open { box-sizing:border-box; flex:1 1 0; min-width:0; padding:7px 8px; text-align:left; overflow-wrap:anywhere; appearance:none; -webkit-appearance:none; background:transparent !important; border:0; border-radius:6px; box-shadow:none !important; color:inherit; cursor:pointer; font:inherit; touch-action:manipulation; -webkit-tap-highlight-color:transparent; }
    #yp-sidebar .yp-item.yp-hovered .yp-open, #yp-sidebar .yp-open:focus-visible { background:var(--color-canvas-subtle, var(--yp-hover)) !important; }
    #yp-sidebar .yp-item .yp-open[aria-current="page"] { color:var(--color-accent-fg, var(--yp-accent)); background:var(--color-neutral-muted, var(--yp-selected)) !important; font-weight:600; }
    #yp-sidebar .yp-open:focus:not(:focus-visible) { outline:none; }
    #yp-sidebar .yp-open:focus-visible { outline:2px solid var(--yp-text); outline-offset:2px; }
    #yp-sidebar .yp-delete { position:absolute; z-index:1; right:8px; top:50%; transform:translateY(-50%); display:flex; align-items:center; justify-content:center; width:24px; height:28px; padding:0; appearance:none; -webkit-appearance:none; border:0 !important; border-radius:6px; background:transparent !important; color:transparent !important; box-shadow:none !important; cursor:pointer; -webkit-tap-highlight-color:transparent; }
    #yp-sidebar .yp-delete::before, #yp-sidebar .yp-delete::after { content:none !important; display:none !important; }
    #yp-sidebar .yp-delete svg { display:block; width:14px; height:14px; fill:none; stroke:currentColor; pointer-events:none; }
    #yp-sidebar .yp-item.yp-hovered .yp-delete, #yp-sidebar .yp-open:focus-visible + .yp-delete, #yp-sidebar .yp-delete:focus-visible { color:var(--yp-danger) !important; }
    #yp-sidebar .yp-delete:focus-visible { outline:2px solid var(--yp-text); outline-offset:1px; }
    #yp-status { position:absolute; z-index:1; top:100%; left:12px; right:12px; padding:4px 6px; border-radius:6px; background:var(--yp-bg); color:var(--yp-muted); font-size:11px; text-align:center; overflow-wrap:anywhere; pointer-events:none; }
    #yp-status:empty { display:none; } #yp-status.yp-error { color:var(--yp-danger); }
  `;
  document.head.appendChild(style);
  const toggle = document.createElement('button');
  toggle.id = 'yp-sidebar-toggle'; toggle.type = 'button'; toggle.textContent = '\u2630';
  toggle.setAttribute('aria-label', 'Open sidebar'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-controls', 'yp-sidebar');
  const sidebar = document.createElement('aside');
  sidebar.id = 'yp-sidebar'; sidebar.setAttribute('aria-label', 'Markdown sidebar'); sidebar.setAttribute('aria-hidden', 'true'); sidebar.inert = true;
  sidebar.innerHTML = '<div id="yp-sidebar-header"><input type="search" id="yp-search" placeholder="Filter or paste URL" autocomplete="off" enterkeyhint="go"><div id="yp-status" role="status" aria-live="polite"></div></div><div id="yp-list"></div>';
  document.body.append(toggle); document.documentElement.append(sidebar);
  const search = sidebar.querySelector('#yp-search'), list = sidebar.querySelector('#yp-list'), status = sidebar.querySelector('#yp-status');

  // Do not follow visualViewport.offsetTop: moving the focused input in response
  // to Safari's focus scrolling makes WebKit scroll again in a feedback loop.
  // Only resize the sidebar's own list; never scale the document or its scrollbar.
  let searchFocused = false, savedScroll = null, pointerScroll = null, blurFrame = 0;
  function lockPage() {
    if (savedScroll || !matchMedia('(max-width:767px)').matches) return;
    const recent = pointerScroll && performance.now() - pointerScroll.time < 1500;
    savedScroll = recent ? {x:pointerScroll.x, y:pointerScroll.y} : {x:window.scrollX, y:window.scrollY};
    pointerScroll = null;
    const root = document.documentElement;
    root.style.setProperty('--yp-scroll-top', -savedScroll.y + 'px');
    root.style.setProperty('--yp-scroll-left', -savedScroll.x + 'px');
    root.classList.add('yp-focus-lock');
  }
  function unlockPage() {
    if (!savedScroll) return;
    const pos = savedScroll; savedScroll = null;
    const root = document.documentElement;
    root.classList.remove('yp-focus-lock');
    root.style.removeProperty('--yp-scroll-top'); root.style.removeProperty('--yp-scroll-left');
    window.scrollTo(pos.x, pos.y);
  }
  function fitSidebarToViewport() {
    if (!sidebar.classList.contains('open') || !searchFocused) return;
    const v = window.visualViewport;
    if (v && v.height > 0) {
      // CSS pixels only. Do not apply v.scale to either scrollbar.
      sidebar.style.height = Math.min(window.innerHeight, v.height) + 'px';
      sidebar.style.bottom = 'auto';
    }
  }
  function restoreSidebarBounds() {
    sidebar.style.removeProperty('height'); sidebar.style.removeProperty('bottom');
  }
  search.addEventListener('pointerdown', () => {
    if (!searchFocused) pointerScroll = {x:window.scrollX, y:window.scrollY, time:performance.now()};
  }, {passive:true});
  search.addEventListener('focus', () => {
    if (blurFrame) { cancelAnimationFrame(blurFrame); blurFrame = 0; }
    searchFocused = true; lockPage(); fitSidebarToViewport();
  });
  search.addEventListener('blur', () => {
    searchFocused = false; unlockPage();
    // Keep the list in place until the tap which dismissed the keyboard ends.
    if (blurFrame) cancelAnimationFrame(blurFrame);
    blurFrame = requestAnimationFrame(() => { blurFrame = 0; if (!searchFocused) restoreSidebarBounds(); });
  });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitSidebarToViewport, {passive:true});
  window.addEventListener('resize', () => {
    if (savedScroll && !matchMedia('(max-width:767px)').matches) unlockPage();
    else if (searchFocused && !savedScroll) lockPage();
    fitSidebarToViewport();
  }, {passive:true});
  document.addEventListener('touchmove', e => {
    if (!sidebar.classList.contains('open') || !searchFocused) return;
    const el = e.target instanceof Element ? e.target : null;
    if (el && list.contains(el)) return;
    if (e.cancelable) e.preventDefault();
  }, {passive:false});
  let touchY = null, listScrolling = false;
  list.addEventListener('touchstart', e => { listScrolling = false; touchY = e.touches.length === 1 ? e.touches[0].clientY : null; }, {passive:true});
  list.addEventListener('touchmove', e => {
    if (touchY === null || e.touches.length !== 1) { touchY = null; return; }
    const y = e.touches[0].clientY, delta = y - touchY; touchY = y;
    if (Math.abs(delta) > 2) listScrolling = true;
    const max = Math.max(0, list.scrollHeight - list.clientHeight);
    if (e.cancelable && ((delta > 0 && list.scrollTop <= 0) || (delta < 0 && list.scrollTop >= max - 1))) e.preventDefault();
  }, {passive:false});
  list.addEventListener('touchend', () => { touchY = null; }, {passive:true});
  list.addEventListener('touchcancel', () => { touchY = null; listScrolling = false; }, {passive:true});

  let lastTriggerUrl = '', lastTriggerAt = 0;
  function triggerNavigate(url) {
    const now = Date.now();
    if (url === lastTriggerUrl && now - lastTriggerAt < 400) return;
    lastTriggerUrl = url; lastTriggerAt = now; navigate(url);
  }
  let hoverTarget = null;
  function setHoverTarget(target) {
    if (target === hoverTarget) return;
    if (hoverTarget) hoverTarget.classList.remove('yp-hovered');
    hoverTarget = target; if (target) target.classList.add('yp-hovered');
  }
  function trackSidebarTarget(e) {
    const el = e.target instanceof Element ? e.target : null, target = el && el.closest('.yp-item, #yp-search');
    if (target && sidebar.contains(target)) setHoverTarget(target);
  }
  sidebar.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') trackSidebarTarget(e); });
  sidebar.addEventListener('touchstart', trackSidebarTarget, {passive:true});
  toggle.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') setHoverTarget(null); });
  toggle.addEventListener('touchstart', () => setHoverTarget(null), {passive:true});
  function trackOutsideTarget(e) {
    const el = e.target instanceof Element ? e.target : null;
    if (el && !sidebar.contains(el) && !toggle.contains(el) && el.closest('a, button, input, select, textarea, [role="button"], [role="link"]')) setHoverTarget(null);
  }
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') trackOutsideTarget(e); });
  document.addEventListener('touchstart', trackOutsideTarget, {passive:true});
  function setStatus(message, error = false) { status.textContent = message; status.classList.toggle('yp-error', error); }
  function openSidebar() {
    setHoverTarget(null); sidebar.inert = false; sidebar.setAttribute('aria-hidden', 'false'); sidebar.classList.add('open');
    document.body.classList.add('yp-shifted'); document.documentElement.classList.add('yp-shifted');
    toggle.setAttribute('aria-expanded', 'true'); toggle.hidden = true;
    search.focus({preventScroll:true});
    const selected = list.querySelector('.yp-open[aria-current="page"]');
    if (selected) {
      const panel = list.getBoundingClientRect(), item = selected.getBoundingClientRect();
      if (item.top < panel.top) list.scrollTop += item.top - panel.top - 8;
      else if (item.bottom > panel.bottom) list.scrollTop += item.bottom - panel.bottom + 8;
    }
    syncRemote();
  }
  function closeSidebar() {
    if (sidebar.contains(document.activeElement)) document.activeElement.blur();
    sidebar.inert = true; sidebar.setAttribute('aria-hidden', 'true'); sidebar.classList.remove('open');
    searchFocused = false; if (blurFrame) { cancelAnimationFrame(blurFrame); blurFrame = 0; }
    unlockPage(); restoreSidebarBounds(); pointerScroll = null;
    document.body.classList.remove('yp-shifted'); document.documentElement.classList.remove('yp-shifted');
    toggle.setAttribute('aria-expanded', 'false'); toggle.hidden = false; setHoverTarget(null);
  }
  function label(url) {
    try { const u = new URL(url), parts = u.pathname.split('/').filter(Boolean); return parts.length ? parts.slice(-2).join('/') : u.hostname; } catch { return url; }
  }
  function filterList() {
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    filtered = urls.filter(url => terms.every(term => url.toLowerCase().includes(term))); renderList();
  }
  function renderList() {
    const hoveredUrl = hoverTarget && hoverTarget.classList.contains('yp-item') ? hoverTarget.dataset.url : null;
    if (hoveredUrl) setHoverTarget(null);
    list.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement('div'); empty.style.cssText = 'padding:24px 14px;text-align:center;color:var(--yp-muted)';
      empty.textContent = urls.length ? 'No matches' : 'Empty'; list.append(empty); return;
    }
    for (const url of filtered) {
      const row = document.createElement('div'); row.className = 'yp-item' + (url === currentUrl ? ' active' : ''); row.dataset.url = url;
      if (url === hoveredUrl) setHoverTarget(row);
      const open = document.createElement('button'); open.type = 'button'; open.className = 'yp-open'; open.textContent = label(url); open.title = url;
      if (url === currentUrl) open.setAttribute('aria-current', 'page');
      let tapStartY = null, tapMoved = false;
      open.addEventListener('touchstart', e => { if (e.touches.length === 1) { tapStartY = e.touches[0].clientY; tapMoved = listScrolling; } }, {passive:true});
      open.addEventListener('touchmove', e => { if (tapStartY !== null && e.touches.length === 1 && Math.abs(e.touches[0].clientY - tapStartY) > 8) tapMoved = true; }, {passive:true});
      open.addEventListener('touchend', e => {
        const moved = tapMoved || listScrolling; tapStartY = null; tapMoved = false;
        if (moved || !e.cancelable) return;
        e.preventDefault(); triggerNavigate(url);
      }, {passive:false});
      open.addEventListener('click', () => triggerNavigate(url));
      const del = document.createElement('button'); del.type = 'button'; del.className = 'yp-delete'; del.title = 'Delete'; del.setAttribute('aria-label', 'Delete ' + url);
      del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke-width="2" stroke-linecap="round"/></svg>';
      del.addEventListener('click', () => deleteUrl(url)); row.append(open, del); list.append(row);
    }
  }
  function request(method, url, data) {
    return new Promise((resolve, reject) => GM_xmlhttpRequest({ method, url, data, timeout:30000,
      headers:method === 'PUT' ? {'Content-Type':'text/plain'} : {},
      onload:res => res.status >= 200 && res.status < 300 ? resolve(res.responseText || '') : reject(new Error('HTTP ' + res.status)),
      onerror:() => reject(new Error('Network error')), ontimeout:() => reject(new Error('Request timed out')), onabort:() => reject(new Error('Request aborted'))
    }));
  }
  function looksLikeMarkdown(text) {
    const t = text.trim();
    return t.length >= 2 && !/^\s*<(!doctype|html|head|body)\b/i.test(t) && !(/<html[\s>]/i.test(t) && /<\/html>/i.test(t)) && (/^#{1,6}\s+\S|^\s*[-*+]\s+\S|^\s*\d+\.\s+\S|^```|^>\s+\S/m.test(t) || /\[[^\]]+\]\([^)]+\)|`[^`]+`/.test(t) || !/<[a-z][\s\S]*>/i.test(t));
  }
  function saveLocal() { localStorage.setItem(CACHE_KEY, JSON.stringify(urls)); }
  async function persist() { saveLocal(); if (REMOTE_URL) await request('PUT', REMOTE_URL, urls.join('\n')); }
  async function syncRemote() {
    if (!REMOTE_URL || syncing || Date.now() - lastSync < 30000) return;
    syncing = true; lastSync = Date.now(); const version = listVersion;
    try {
      const u = new URL(REMOTE_URL); u.searchParams.set('t', String(Date.now()));
      const fresh = (await request('GET', u.href)).split(/\r?\n/).map(s => s.trim()).filter(validUrl);
      if (version !== listVersion) return;
      urls = [...new Set(fresh)]; saveLocal(); filterList();
    } catch { setStatus('Remote sync failed', true); } finally { syncing = false; }
  }

  // Render using the page's own loader, with the already fetched response.
  const bridge = document.createElement('div'); bridge.hidden = true; document.documentElement.appendChild(bridge);
  const bridgeScript = document.createElement('script');
  bridgeScript.textContent = '(' + function () {
    const node = document.currentScript.previousElementSibling;
    if (!node) return;
    node.addEventListener('yp-load', async function () {
      const url = node.dataset.url, text = node.textContent, serial = node.dataset.serial;
      const content = document.querySelector('#markdown-content'), loader = window.loadMarkdownUrl;
      let observer;
      try {
        if (!content || typeof loader !== 'function') throw new Error('Page Markdown loader unavailable');
        let rendered = false, usedResponse = false;
        observer = new MutationObserver(records => { if (records.some(record => record.type === 'childList')) rendered = true; });
        observer.observe(content, {childList:true});
        const originalFetch = window.fetch;
        const temporaryFetch = function (input, ...args) {
          const requested = typeof input === 'string' ? input : input && input.url;
          if (!usedResponse && requested === url) { usedResponse = true; return Promise.resolve({ok:true, text:() => Promise.resolve(text)}); }
          return originalFetch.call(this, input, ...args);
        };
        let pending;
        try { window.fetch = temporaryFetch; pending = loader.call(window, url, true); }
        finally { if (window.fetch === temporaryFetch) window.fetch = originalFetch; }
        await pending;
        if (!usedResponse || !(rendered || observer.takeRecords().some(record => record.type === 'childList'))) throw new Error('Page Markdown loader did not render the requested URL');
        node.dataset.result = 'ok';
      } catch (err) { node.dataset.result = err && err.message ? err.message : 'Page Markdown load failed'; }
      finally { if (observer) observer.disconnect(); node.dataset.done = serial; node.dispatchEvent(new Event('yp-loaded')); }
    });
    node.dataset.ready = '1';
  }.toString() + ')();';
  bridge.after(bridgeScript); bridgeScript.remove();
  let bridgeSerial = 0, renderQueue = Promise.resolve();
  function loadWindowUrl(url, text, id) {
    const operation = renderQueue.catch(() => {}).then(() => {
      if (id !== requestNumber) return;
      if (bridge.dataset.ready !== '1') throw new Error('Page bridge blocked by the site or browser');
      return new Promise((resolve, reject) => {
        const serial = String(++bridgeSerial);
        const cleanup = () => { clearTimeout(timer); bridge.removeEventListener('yp-loaded', finish); };
        const finish = () => { if (bridge.dataset.done !== serial) return; cleanup(); if (bridge.dataset.result === 'ok') resolve(); else reject(new Error(bridge.dataset.result || 'Page Markdown load failed')); };
        const timer = setTimeout(() => { cleanup(); reject(new Error('Page Markdown loader timed out')); }, 15000);
        bridge.addEventListener('yp-loaded', finish); bridge.dataset.url = url; bridge.dataset.serial = serial; bridge.textContent = text; bridge.dispatchEvent(new Event('yp-load'));
      });
    });
    renderQueue = operation; return operation;
  }
  async function navigate(url, options = {}) {
    if (!validUrl(url)) return;
    const id = ++requestNumber; setStatus('Loading...');
    try {
      const text = options.text === undefined ? await request('GET', url) : options.text;
      if (id !== requestNumber) return;
      if (!looksLikeMarkdown(text)) throw new Error('Not valid Markdown');
      await loadWindowUrl(url, text, id); if (id !== requestNumber) return;
      currentUrl = url;
      if (!options.history) history.pushState({ypSidebarUrl:url}, '', location.origin + '/' + encodeURI(url).replace(/[?#]/g, ch => ch === '?' ? '%3F' : '%23'));
      search.value = ''; filterList(); setStatus(''); closeSidebar(); window.scrollTo(0, 0);
    } catch (err) { if (id !== requestNumber) return; console.error('Sidebar Markdown load failed:', err); setStatus('Load failed: ' + (err.message || 'unknown error'), true); }
  }
  async function tryAddOrOpen() {
    const value = search.value.trim();
    if (validUrl(value) && !urls.includes(value)) {
      const id = ++requestNumber; setStatus('Validating...');
      try {
        const text = await request('GET', value); if (id !== requestNumber) return;
        if (!looksLikeMarkdown(text)) throw new Error('Not valid Markdown');
        if (!urls.includes(value)) { urls.unshift(value); listVersion++; }
        try { await persist(); } catch (err) { console.error('Sidebar save failed:', err); setStatus('Save failed; URL remains in memory', true); }
        if (id !== requestNumber) return;
        filterList(); await navigate(value, {text});
      } catch (err) { if (id === requestNumber) setStatus(err.message || 'Add failed', true); }
      return;
    }
    if (validUrl(value) && urls.includes(value)) navigate(value);
    else if (filtered.length) navigate(filtered[0]); else if (value) setStatus('No match', true);
  }
  async function deleteUrl(url) {
    if (!confirm('Delete?\n\n' + url)) return;
    urls = urls.filter(item => item !== url); listVersion++; filterList();
    try { await persist(); setStatus('Deleted'); } catch (err) { console.error('Sidebar save failed:', err); setStatus('Delete saved locally; remote sync failed', true); }
  }
  toggle.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); sidebar.classList.contains('open') ? closeSidebar() : openSidebar(); });
  search.addEventListener('input', filterList);
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tryAddOrOpen(); } });
  document.addEventListener('click', e => { if (sidebar.classList.contains('open') && !sidebar.contains(e.target) && !toggle.contains(e.target)) closeSidebar(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sidebar.classList.contains('open')) closeSidebar(); });
  document.addEventListener('touchstart', e => {
    if (sidebar.classList.contains('open') || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX < 70 && t.clientY < 70) { if (e.cancelable) e.preventDefault(); openSidebar(); }
  }, {passive:false});
  window.addEventListener('popstate', e => { e.stopImmediatePropagation(); navigate(pathUrl() || defaultUrl, {history:true}); }, true);
  window.addEventListener('pageshow', e => { if (e.persisted) { search.value = ''; filterList(); closeSidebar(); } });
  renderList();
})();
