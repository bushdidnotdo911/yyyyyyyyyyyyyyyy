/* content.js — runs on ojailbreaks.com at document_start (isolated world) */
(() => {
  if (window.__ojbInit) return;
  window.__ojbInit = true;

  const STORE = { flagsSet: 0, revealed: 0, overlaysRemoved: 0, clicked: 0, lastRun: 0 };
  let options = { autoReveal: true, autoClick: false, keepForcing: true };

  /* ---------- 1) make the site think you're verified ---------- */

  const BASE_FLAGS = [
    'verified','isVerified','hasVerified','didVerify','verifiedTrue','verified-true',
    'verifiedUser','userVerified','verifiedDiscord','discordVerified','discord-verified',
    'discordJoined','joinedDiscord','joined_discord','hasJoinedDiscord','discordDone','discordCheck',
    'joined','isJoined','hasJoined','didJoin',
    'checked','hasChecked','didCheck','isChecked',
    'unlocked','isUnlocked','hasUnlocked','didUnlock','scriptUnlocked','downloadUnlocked',
    'completed','isComplete','hasCompleted','didComplete','done','finished',
    'allStepsDone','stepsDone','stepsCompleted',
    'accessGranted','hasAccess','canDownload','canView','allowed','isAllowed',
    'gatePassed','passedGate','barrierPassed',
    'ojbVerified','ojb_verified','oj_verified','ojailbreaks_verified','ojailbreaksVerified',
    'keyVerified','verifiedKey','hasKey','gotKey','keyObtained','obtainedKey','hasScript','gotScript'
  ];

  const FALSE_FLAGS = ['adblock','adBlock','adblockDetected','adBlockDetected','adsBlocked','usingAdblock','adblockOn','isBlocked','blocked'];

  const KEY_RE = /(verif|discord|join|unlock|gate|barrier|access|complet|done|finish|checked|allowed|granted|passed)/i;
  const FALSY = new Set(['', 'false', '0', 'no', 'null', 'undefined']);

  function suspiciousKeys() {
    const keys = new Set(BASE_FLAGS);
    const scan = (store) => {
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (!k || !KEY_RE.test(k)) continue;
          const v = store.getItem(k);
          if (v === null || FALSY.has(String(v).trim())) keys.add(k);
        }
      } catch (e) {}
    };
    scan(localStorage);
    scan(sessionStorage);
    return [...keys];
  }

  function setFlags() {
    const keys = suspiciousKeys();
    for (const k of keys) {
      try { if (localStorage.getItem(k) !== 'true') localStorage.setItem(k, 'true'); } catch (e) {}
      try { if (sessionStorage.getItem(k) !== 'true') sessionStorage.setItem(k, 'true'); } catch (e) {}
    }
    for (const k of ['verified','discordVerified','joinedDiscord','unlocked','checked','completed','accessGranted']) {
      try { document.cookie = k + '=true; path=/; max-age=31536000; SameSite=Lax'; } catch (e) {}
    }
    for (const k of FALSE_FLAGS) {
      try { if (localStorage.getItem(k) !== 'false') localStorage.setItem(k, 'false'); } catch (e) {}
      try { if (sessionStorage.getItem(k) !== 'false') sessionStorage.setItem(k, 'false'); } catch (e) {}
    }
    STORE.flagsSet = keys.length;
    return keys.length;
  }

  /* ---------- 2) reveal hidden / locked content ---------- */

  const HIDE_TOKENS = /^(hidden|hide|hid|locked|blurred|blur|gated|disabled|concealed|obscured|masked|invisible)$/i;
  const SCRIPT_URL_RE = /(pastebin\.com\/raw|raw\.githubusercontent|gist\.githubusercontent|\.lua(\?|#|$)|\.txt(\?|#|$)|drive\.google|\/raw\/|script|key|download)/i;
  const CONTENT_TEXT_RE = /(loadstring|script|download|copy|get\s*key|verify|continue|unlock|raw\.|claim)/i;

  function computedHidden(el) {
    const cs = getComputedStyle(el);
    return el.hidden || cs.display === 'none' || cs.visibility === 'hidden' ||
      parseFloat(cs.opacity || '1') < 0.05 || String(cs.filter || '').includes('blur');
  }

  function forceVisible(el) {
    let changed = false;
    if (el.hasAttribute('hidden')) { el.removeAttribute('hidden'); changed = true; }
    const cls = el.getAttribute('class');
    if (cls) {
      const tokens = cls.split(/\s+/).filter(Boolean);
      const kept = tokens.filter(t => !HIDE_TOKENS.test(t));
      if (kept.length !== tokens.length) { el.setAttribute('class', kept.join(' ')); changed = true; }
    }
    const cs = getComputedStyle(el);
    if (cs.display === 'none') { el.style.setProperty('display', 'block', 'important'); changed = true; }
    if (cs.visibility === 'hidden') { el.style.setProperty('visibility', 'visible', 'important'); changed = true; }
    if (parseFloat(cs.opacity || '1') < 0.05) { el.style.setProperty('opacity', '1', 'important'); changed = true; }
    if (String(cs.filter || '').includes('blur')) { el.style.setProperty('filter', 'none', 'important'); changed = true; }
    if (cs.pointerEvents === 'none') { el.style.setProperty('pointer-events', 'auto', 'important'); changed = true; }
    return changed;
  }

  function stripBlur(el) {
    const cs = getComputedStyle(el);
    let changed = false;
    const bf = String(cs.backdropFilter || '') + String(cs.webkitBackdropFilter || '');
    if (bf.includes('blur')) {
      el.style.setProperty('backdrop-filter', 'none', 'important');
      el.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
      changed = true;
    }
    if (String(cs.filter || '').includes('blur')) { el.style.setProperty('filter', 'none', 'important'); changed = true; }
    return changed;
  }

  function looksLikeContent(el) {
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') return true;
    if (tag === 'A' && el.href && /^https?:/i.test(el.href)) {
      if (SCRIPT_URL_RE.test(el.href) || CONTENT_TEXT_RE.test(el.textContent || '')) return true;
    }
    if (tag === 'BUTTON' || tag === 'INPUT') {
      if (/(download|copy|get|load|script|key|view|show|claim)/i.test(el.textContent || el.value || '')) return true;
    }
    const idc = (el.id || '') + ' ' + (el.getAttribute('class') || '');
    if (/(script|download|loadstring|keybox|key-box|rawkey|raw-key)/i.test(idc) && (el.textContent || '').trim().length > 3) return true;
    return false;
  }

  function reveal() {
    let count = 0;
    const sel = 'textarea,code,pre,a[href],button,input,[class*="script"],[class*="Script"],[class*="download"],[class*="key"],[id*="script"],[id*="Script"],[id*="download"],[id*="key"]';
    const seen = new Set();
    for (const el of document.querySelectorAll(sel)) {
      if (!(el instanceof HTMLElement)) continue;
      if (!looksLikeContent(el)) continue;
      let node = el;
      while (node && node !== document.documentElement && !node.hasAttribute('data-ojb-killed')) {
        if (seen.has(node)) break;
        seen.add(node);
        if (computedHidden(node) && forceVisible(node)) count++;
        node = node.parentElement;
      }
      if (/^(TEXTAREA|CODE|PRE)$/.test(el.tagName)) {
        if (el.hasAttribute('readonly')) el.removeAttribute('readonly');
        if (getComputedStyle(el).userSelect === 'none') el.style.setProperty('user-select', 'text', 'important');
      }
    }
    document.querySelectorAll('button:disabled,input:disabled').forEach(b => {
      if (/(download|copy|get|script|key|view|load|verify|continue|claim)/i.test(b.textContent || b.value || '')) {
        b.removeAttribute('disabled');
        count++;
      }
    });
    STORE.revealed = count;
    return count;
  }

  function removeOverlays() {
    let n = 0;
    const vw = Math.max(window.innerWidth * window.innerHeight, 1);
    for (const el of document.querySelectorAll('div,section,main,aside,form')) {
      if (el.hasAttribute('data-ojb-killed')) continue;
      const idc = (el.id || '') + ' ' + (el.getAttribute('class') || '');
      if (!/(overlay|backdrop|lock|gate|paywall|barrier|shield|blur|verify|premium|locked)/i.test(idc)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      const r = el.getBoundingClientRect();
      const big = (r.width * r.height) > 0.35 * vw;
      const blurred = String(cs.backdropFilter || '').includes('blur') || String(cs.webkitBackdropFilter || '').includes('blur') || String(cs.filter || '').includes('blur');
      if (!big && !blurred) continue;
      if (el.querySelector('textarea,code,pre,a[href],button')) {
        if (stripBlur(el)) n++;
      } else {
        el.setAttribute('data-ojb-killed', '1');
        el.style.setProperty('display', 'none', 'important');
        n++;
      }
    }
    STORE.overlaysRemoved = n;
    return n;
  }

  /* ---------- 3) optional auto-click of verify buttons ---------- */

  const CLICK_TEXT_RE = /^(verify|continue|proceed|confirm|next|claim|unlock|get|done|finish|access|reveal|show|copy|download)/i;

  function autoClick() {
    let n = 0;
    for (const b of document.querySelectorAll('button,[role="button"],input[type="button"],input[type="submit"]')) {
      if (b.disabled || b.dataset.ojbClicked) continue;
      const t = (b.textContent || b.value || '').trim();
      if (!t || !CLICK_TEXT_RE.test(t)) continue;
      b.dataset.ojbClicked = '1';
      try { b.click(); n++; } catch (e) {}
    }
    STORE.clicked = n;
    return n;
  }

  /* ---------- 4) nuclear: show EVERY hidden element ---------- */

  const SKIP_TAGS = /^(SCRIPT|STYLE|LINK|META|TITLE|HEAD|NOSCRIPT|TEMPLATE|BASE|SVG)$/i;

  function revealEverything() {
    let n = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (!(el instanceof HTMLElement) || SKIP_TAGS.test(el.tagName)) continue;
      if (el.hasAttribute('data-ojb-killed')) continue;
      if (computedHidden(el) && forceVisible(el)) n++;
    }
    return n;
  }

  /* ---------- orchestration & messaging ---------- */

  function runFull() {
    setFlags();
    removeOverlays();
    reveal();
    if (options.autoClick) autoClick();
    STORE.lastRun = Date.now();
  }

  function getLinks() {
    try { return JSON.parse(document.documentElement.getAttribute('data-ojb-net') || '[]'); }
    catch (e) { return []; }
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type || window.top !== window) return;
    switch (msg.type) {
      case 'OJB_STATUS':
        sendResponse({ ok: true, ...STORE, links: getLinks() });
        break;
      case 'OJB_BYPASS':
        if (msg.options && typeof msg.options.autoClick === 'boolean') options.autoClick = msg.options.autoClick;
        runFull();
        sendResponse({ ok: true, ...STORE, links: getLinks() });
        break;
      case 'OJB_REVEAL_ALL':
        sendResponse({ ok: true, revealed: revealEverything() });
        break;
      case 'OJB_OPTIONS':
        if (msg.options) Object.assign(options, msg.options);
        sendResponse({ ok: true });
        break;
      case 'OJB_LINKS':
        sendResponse({ ok: true, links: getLinks() });
        break;
    }
  });

  function init() {
    setFlags(); // runs BEFORE the page's own scripts, so they read our "verified" state
    try {
      chrome.storage.sync.get({ autoReveal: true, autoClick: false, keepForcing: true }, (o) => {
        Object.assign(options, o);
        if (document.readyState !== 'loading' && options.autoReveal) { removeOverlays(); reveal(); }
      });
    } catch (e) {}

    const onReady = () => {
      setFlags();
      if (options.autoReveal) { removeOverlays(); reveal(); }
      if (options.autoClick) autoClick();
      let queued = false;
      const mo = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        setTimeout(() => {
          queued = false;
          setFlags();
          if (options.autoReveal) { removeOverlays(); reveal(); }
        }, 400);
      });
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady, { once: true });
    else onReady();

    window.addEventListener('load', () => { setFlags(); if (options.autoReveal) reveal(); });
    setInterval(() => { if (options.keepForcing) setFlags(); }, 2500);
  }

  init();
})();
