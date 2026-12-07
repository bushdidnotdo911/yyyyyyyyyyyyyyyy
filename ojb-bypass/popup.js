const $ = (id) => document.getElementById(id);
const logEl = $('log');

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function log(msg, kind = 'info') {
  const d = document.createElement('div');
  d.className = 'line ' + kind;
  const t = new Date().toLocaleTimeString([], { hour12: false });
  d.innerHTML = `<span class="t">${t}</span>${escapeHtml(msg)}`;
  logEl.appendChild(d);
  logEl.scrollTop = logEl.scrollHeight;
}

let tabId = null;
let onSite = false;

function send(msg) {
  return new Promise((resolve) => {
    if (tabId == null) return resolve(null);
    chrome.tabs.sendMessage(tabId, msg, (resp) => {
      if (chrome.runtime.lastError || !resp) resolve(null);
      else resolve(resp);
    });
  });
}

async function injectFallback() {
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ['sniffer.js'], world: 'MAIN' }); } catch (e) {}
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] }); return true; } catch (e) { return false; }
}

function updateStatus() {
  const dot = $('dot'), st = $('statusText');
  if (onSite) { dot.className = 'dot ok'; st.textContent = 'connected'; }
  else { dot.className = 'dot bad'; st.textContent = 'not on ojailbreaks.com'; }
}

function renderLinks(links) {
  const box = $('links');
  box.innerHTML = '';
  $('linkCount').textContent = links.length ? `(${links.length})` : '';
  if (!links.length) { box.innerHTML = '<div class="empty">Nothing captured yet — browse the page.</div>'; return; }
  for (const l of links) {
    const url = typeof l === 'string' ? l : l.url;
    const star = l && l.script;
    const row = document.createElement('div');
    row.className = 'linkrow' + (star ? ' star' : '');
    const a = document.createElement('span');
    a.className = 'url';
    a.textContent = (star ? '★ ' : '') + url;
    a.title = url;
    const btn = document.createElement('button');
    btn.className = 'copy';
    btn.textContent = 'COPY';
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); btn.textContent = 'COPIED'; setTimeout(() => (btn.textContent = 'COPY'), 1200); }
      catch (e) { log('clipboard blocked', 'err'); }
    });
    row.append(a, btn);
    box.appendChild(row);
  }
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab && tab.id != null ? tab.id : null;
  onSite = !!(tab && tab.url && /^https?:\/\/([a-z0-9-]+\.)*ojailbreaks\.com\//i.test(tab.url));
  updateStatus();

  chrome.storage.sync.get({ autoReveal: true, autoClick: false, keepForcing: true }, (o) => {
    $('optReveal').checked = o.autoReveal;
    $('optClick').checked = o.autoClick;
    $('optForce').checked = o.keepForcing;
  });

  if (onSite) {
    let r = await send({ type: 'OJB_STATUS' });
    if (!r) {
      const ok = await injectFallback();
      if (ok) r = await send({ type: 'OJB_STATUS' });
    }
    if (r) {
      log(`active · flags: ${r.flagsSet} · revealed: ${r.revealed} · overlays: ${r.overlaysRemoved}`, 'ok');
      renderLinks(r.links || []);
    } else {
      log('no contact — reload the ojailbreaks page', 'err');
    }
    setInterval(async () => {
      const r = await send({ type: 'OJB_LINKS' });
      if (r && r.links) renderLinks(r.links);
    }, 2000);
  }
}

$('bypassBtn').addEventListener('click', async () => {
  if (!onSite) { log('open an ojailbreaks.com tab first', 'err'); return; }
  log('running bypass…');
  const opts = { autoClick: $('optClick').checked };
  let r = await send({ type: 'OJB_BYPASS', options: opts });
  if (!r) {
    const ok = await injectFallback();
    if (ok) r = await send({ type: 'OJB_BYPASS', options: opts });
  }
  if (r) {
    log(`✓ verification flags set (${r.flagsSet})`, 'ok');
    log(`✓ hidden elements revealed (${r.revealed})`, 'ok');
    log(`✓ lock overlays removed (${r.overlaysRemoved})`, 'ok');
    if (r.clicked) log(`✓ buttons auto-clicked (${r.clicked})`, 'ok');
    renderLinks(r.links || []);
  } else {
    log('bypass failed — reload the page and retry', 'err');
  }
});

$('revealAllBtn').addEventListener('click', async () => {
  if (!onSite) { log('open an ojailbreaks.com tab first', 'err'); return; }
  let r = await send({ type: 'OJB_REVEAL_ALL' });
  if (!r) {
    const ok = await injectFallback();
    if (ok) r = await send({ type: 'OJB_REVEAL_ALL' });
  }
  if (r) log(`✓ force-showed ${r.revealed} hidden elements (page may look messy)`, 'ok');
  else log('failed — reload the page and retry', 'err');
});

const OPT_MAP = { optReveal: 'autoReveal', optClick: 'autoClick', optForce: 'keepForcing' };
for (const [elId, key] of Object.entries(OPT_MAP)) {
  $(elId).addEventListener('change', (e) => {
    chrome.storage.sync.set({ [key]: e.target.checked });
    send({ type: 'OJB_OPTIONS', options: { [key]: e.target.checked } });
    log(`${key}: ${e.target.checked ? 'ON' : 'OFF'}`);
  });
}

init();
