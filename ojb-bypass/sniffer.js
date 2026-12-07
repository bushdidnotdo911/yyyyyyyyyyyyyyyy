/* sniffer.js — runs in the PAGE's main world, catches script/key URLs */
(() => {
  if (window.__ojbSniffer) return;
  window.__ojbSniffer = true;

  const URL_RE = /(pastebin\.com\/raw|raw\.githubusercontent|gist\.githubusercontent|\.lua(\?|#|$)|\.txt(\?|#|$)|\/raw\/|get-?key|key=|\/scripts?\/|loadstring)/i;
  const BODY_RE = /(loadstring|HttpGet|game:HttpGet)/i;

  const push = (url, isScript) => {
    try {
      if (!url || !/^https?:/i.test(String(url))) return;
      url = String(url);
      if (!isScript && !URL_RE.test(url)) return;
      const root = document.documentElement;
      let arr = [];
      try { arr = JSON.parse(root.getAttribute('data-ojb-net') || '[]'); } catch (e) {}
      const found = arr.find(x => x.url === url);
      if (found) { if (isScript) found.script = true; }
      else arr.push({ url, script: !!isScript });
      root.setAttribute('data-ojb-net', JSON.stringify(arr.slice(-60)));
    } catch (e) {}
  };

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function () {
      const url = typeof arguments[0] === 'string' ? arguments[0] : (arguments[0] && arguments[0].url);
      const p = origFetch.apply(this, arguments);
      try {
        if (url) p.then(r => {
          try { r.clone().text().then(t => { if (BODY_RE.test(t)) push(url, true); }).catch(() => {}); } catch (e) {}
        }).catch(() => {});
      } catch (e) {}
      return p;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function () {
    try { this.__ojbUrl = String(arguments[1] || ''); if (URL_RE.test(this.__ojbUrl)) push(this.__ojbUrl, false); } catch (e) {}
    return origOpen.apply(this, arguments);
  };
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    try {
      this.addEventListener('load', () => {
        try { if (BODY_RE.test(String(this.responseText || ''))) push(this.__ojbUrl || this.responseURL, true); } catch (e) {}
      });
    } catch (e) {}
    return origSend.apply(this, arguments);
  };
})();
