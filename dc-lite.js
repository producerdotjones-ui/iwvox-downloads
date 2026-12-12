/* dc-lite: runs the IW VOX site's page templates in a normal browser.
   Supports {{holes}} in text and attributes, <sc-if>, <sc-for>, ref= and on*= handlers,
   and nested components mounted with data-dc-mount. No dependencies. */
(function () {
  'use strict';
  const defs = {};

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; this._render = () => {}; }
    setState(patch) { this.state = Object.assign({}, this.state, typeof patch === 'function' ? patch(this.state) : patch); this._render(); }
    forceUpdate() { this._render(); }
    renderVals() { return {}; }
  }

  const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  const ONLY = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function look(expr, scope) {
    if (expr === 'true') return true;
    if (expr === 'false') return false;
    let v = scope;
    for (const k of expr.split('.')) { if (v == null) return undefined; v = v[k]; }
    return v;
  }
  const str = (v) => (v == null || v === false ? '' : String(v));

  function expand(node, scope, fns) {
    if (node.nodeType === 3) return esc(node.nodeValue.replace(HOLE, (_, e) => str(look(e, scope))));
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    const kids = (sc) => Array.from(node.childNodes).map((c) => expand(c, sc, fns)).join('');
    if (tag === 'sc-if') {
      const m = (node.getAttribute('value') || '').match(ONLY);
      return m && look(m[1], scope) ? kids(scope) : '';
    }
    if (tag === 'sc-for') {
      const m = (node.getAttribute('list') || '').match(ONLY);
      const list = (m && look(m[1], scope)) || [];
      const as = node.getAttribute('as') || 'item';
      return list.map((item) => kids(Object.assign({}, scope, { [as]: item }))).join('');
    }
    let attrs = '';
    for (const a of Array.from(node.attributes)) {
      const name = a.name.toLowerCase();
      if (name.startsWith('hint-')) continue;
      const m = a.value.match(ONLY);
      if (m) {
        const v = look(m[1], scope);
        if (typeof v === 'function') {
          fns.push(v);
          attrs += name === 'ref' ? ` data-dc-ref="${fns.length - 1}"` : ` data-dc-${name.replace(/^on/, 'on-')}="${fns.length - 1}"`;
          continue;
        }
      }
      attrs += ` ${a.name}="${esc(a.value.replace(HOLE, (_, e) => str(look(e, scope))))}"`;
    }
    const VOID = /^(img|br|hr|input|meta|link|source|area|col|embed|param|track|wbr)$/;
    if (VOID.test(tag)) return `<${tag}${attrs}>`;
    if (node.hasAttribute('data-dc-mount')) return `<${tag}${attrs}></${tag}>`;
    return `<${tag}${attrs}>${kids(scope)}</${tag}>`;
  }

  // patch the live DOM to match the new one, keeping elements (canvases, videos, inputs) alive
  function morph(oldP, newP) {
    const oc = Array.from(oldP.childNodes), nc = Array.from(newP.childNodes);
    for (let i = 0; i < nc.length; i++) {
      const o = oc[i], n = nc[i];
      if (!o) { oldP.appendChild(n); continue; }
      if (o.nodeType !== n.nodeType || (o.nodeType === 1 && o.tagName !== n.tagName)) { oldP.replaceChild(n, o); continue; }
      if (o.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; continue; }
      if (o.nodeType !== 1) continue;
      for (const a of Array.from(o.attributes)) if (!n.hasAttribute(a.name) && !(a.name === 'open' && o.tagName === 'DETAILS')) o.removeAttribute(a.name); // keep FAQ items open across re-renders
      for (const a of Array.from(n.attributes)) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
      if (!o.hasAttribute('data-dc-mount')) morph(o, n);
    }
    for (let i = oc.length - 1; i >= nc.length; i--) oldP.removeChild(oc[i]);
  }

  function mount(root, name, props) {
    const def = defs[name];
    const tpl = document.getElementById('dc-tpl-' + name);
    if (!def || !tpl) return;
    const Comp = def(DCLogic);
    const inst = new Comp(Object.assign({}, def.defaults || {}, props || {}));
    const seenRefs = new WeakSet();
    let first = true;
    inst._render = () => {
      const fns = [];
      const vals = inst.renderVals() || {};
      const html = Array.from(tpl.content.childNodes).map((c) => expand(c, vals, fns)).join('');
      const t = document.createElement('template');
      t.innerHTML = html;
      morph(root, t.content);
      root.querySelectorAll('*').forEach((el) => {
        for (const a of Array.from(el.attributes)) {
          if (a.name.startsWith('data-dc-on-')) el['on' + a.name.slice(11)] = fns[+a.value];
        }
      });
      root.querySelectorAll('[data-dc-ref]').forEach((el) => {
        if (!seenRefs.has(el)) { seenRefs.add(el); fns[+el.getAttribute('data-dc-ref')](el); }
      });
      root.querySelectorAll('[data-dc-mount]').forEach((el) => {
        if (!el._dcMounted) { el._dcMounted = true; mount(el, el.getAttribute('data-dc-mount'), {}); }
      });
      if (first) { first = false; if (inst.componentDidMount) inst.componentDidMount(); }
    };
    inst._render();
  }

  window.DCLite = {
    define(name, factory, defaults) { factory.defaults = defaults || {}; defs[name] = factory; },
    mount,
  };
})();

/* copy buttons: any <button class="iw-copy" data-copy="..."> copies its text and says "Copied" */
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('.iw-copy');
  if (!b) return;
  var text = b.getAttribute('data-copy') || '';
  var done = function (ok) {
    b.textContent = ok ? 'Copied ✓' : 'Press Ctrl/Cmd+C';
    clearTimeout(b._t);
    b._t = setTimeout(function () { b.textContent = 'Copy'; }, 2000);
  };
  var fallback = function () {
    var t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (err) {}
    document.body.removeChild(t); done(ok);
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
  else fallback();
});

/* v12: launch-list signup (Kit form 10244698). The form lives inside a data-dc-mount box, which
   the re-render never touches, so typing and the thank-you message stay put. */
(function () {
  var ACTION = 'https://app.kit.com/forms/10244698/subscriptions';
  var CSS = 'min-height:48px;box-sizing:border-box;border-radius:999px;font:inherit;font-size:16px;';
  function fill(box) {
    if (!box || box.firstChild) return;
    box.innerHTML =
      '<form novalidate style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">' +
      '<label for="' + box.id + '-email" style="position:absolute;left:-9999px">Email address</label>' +
      '<input id="' + box.id + '-email" name="email_address" type="email" autocomplete="email" required placeholder="you@example.com" style="' + CSS + 'flex:1 1 220px;padding:0 18px;border:1px solid #3a2e78;background:#0a081e;color:#e9e6ff">' +
      '<button type="submit" style="' + CSS + 'flex:0 0 auto;padding:0 24px;border:0;background:#ff3cac;color:#0a081e;font-weight:700;cursor:pointer">Join the list</button>' +
      '</form><p class="kit-msg" role="status" aria-live="polite" style="margin:12px 0 0;font-size:14px;color:#8d86b8"></p>';
    var form = box.querySelector('form'), input = box.querySelector('input'), btn = box.querySelector('button'), msg = box.querySelector('.kit-msg');
    input.addEventListener('input', function () { if (msg.style.color !== 'rgb(45, 226, 230)') msg.textContent = ''; });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (input.value || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        msg.style.color = '#ffb347';
        msg.textContent = 'Please enter a full email address, like you@example.com.';
        input.focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Sending…';
      var body = new URLSearchParams();
      body.append('email_address', email);
      var done = function () {
        form.style.display = 'none';
        msg.style.color = '#2de2e6';
        msg.textContent = "You're on the list! Check your inbox (and spam) for a confirmation email from IW VOX and click the pink button in it. Then you'll get IW VOX news, tips and a heads-up before the launch price ends.";
      };
      var fail = function () {
        btn.disabled = false;
        btn.textContent = 'Join the list';
        msg.style.color = '#ffb347';
        msg.textContent = "That didn't go through. Check your connection and try again, or email support@iwvox.com.";
      };
      // Kit accepts a plain form post from any site; no-cors keeps the browser from blocking it
      fetch(ACTION, { method: 'POST', mode: 'no-cors', body: body }).then(done, fail);
    });
  }
  setInterval(function () { var b = document.querySelectorAll('[data-dc-mount="KitSignup"]'); for (var i = 0; i < b.length; i++) fill(b[i]); }, 300);
})();

/* v12: thank-you page. Dodo sends buyers back with ?status=...; if the payment didn't go
   through, say so at the top instead of letting them think the order worked. */
(function () {
  function fill(box) {
    if (!box || box.firstChild) return;
    var st = (new URLSearchParams(location.search).get('status') || '').toLowerCase();
    if (!st || st === 'succeeded' || st === 'active') { box.setAttribute('data-checked', '1'); box.appendChild(document.createComment('ok')); return; }
    if (!document.getElementById('pay-failed-css')) {
      var css = document.createElement('style');
      css.id = 'pay-failed-css';
      css.textContent = 'html.pay-failed main > *:not(#pay-status){display:none !important}';
      document.head.appendChild(css);
    }
    document.documentElement.classList.add('pay-failed');
    box.innerHTML = '<div role="alert" style="margin:0 0 28px;background:#2a1020;border:1px solid #ff3cac;border-radius:16px;padding:20px 22px">' +
      '<p style="margin:0;font-weight:700;color:#ffb3d9;font-size:18px">Your payment didn\'t go through, so no order was placed.</p>' +
      '<p style="margin:8px 0 0;color:#e9e6ff">You haven\'t been charged. <a href="/#pricing">Go back to pricing</a> to try again, or email <a href="mailto:support@iwvox.com">support@iwvox.com</a> and we\'ll help.</p></div>';
  }
  setInterval(function () { fill(document.getElementById('pay-status')); }, 300);
})();

/* v34: free-trial download form. On the trial page, a Windows/Mac download first asks for an
   email and first name (required) and last name (optional), saves them to Kit form 10265141
   ("IW VOX trial downloads"), then starts the download. Someone who already filled it in on
   this browser goes straight to the download. Buyers' download links (install, thank-you)
   are not touched. */
(function () {
  var ACTION = 'https://app.kit.com/forms/10265141/subscriptions';
  var KEY = 'iwvox_trial_lead';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function onTrialPage() { return /^\/trial(\.html)?\/?$/.test(location.pathname); }
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  var INPUT = 'width:100%;min-height:48px;box-sizing:border-box;border-radius:12px;font:inherit;font-size:16px;padding:0 16px;border:1px solid #3a2e78;background:#0a081e;color:#e9e6ff;margin-top:6px';
  var LABEL = 'display:block;margin-top:14px;font-size:14px;color:#b8b2e0';

  function open(link) {
    var os = /mac/i.test(link.href) ? 'Mac' : 'Windows';
    var old = document.getElementById('iw-dl'); if (old) old.remove();
    var wrap = document.createElement('div');
    wrap.id = 'iw-dl';
    wrap.setAttribute('style', 'position:fixed;inset:0;z-index:9999;background:rgba(5,4,15,.78);display:flex;align-items:center;justify-content:center;padding:16px');
    wrap.innerHTML =
      '<div role="dialog" aria-modal="true" aria-labelledby="iw-dl-h" style="position:relative;width:100%;max-width:440px;max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;background:#130e2c;border:1px solid #2a2160;border-radius:18px;padding:26px 24px;color:#e9e6ff;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif">' +
      '<button type="button" class="iw-x" aria-label="Close" style="position:absolute;top:10px;right:12px;background:none;border:0;color:#b8b2e0;font-size:26px;line-height:1;cursor:pointer">&times;</button>' +
      '<h2 id="iw-dl-h" style="margin:0;font-family:Unbounded,sans-serif;font-size:20px;color:#2de2e6">Get your free trial</h2>' +
      '<p style="margin:10px 0 0;color:#b8b2e0;font-size:15px">Where should we send install help and your trial tips? Your download starts right after.</p>' +
      '<form novalidate>' +
      '<label for="iw-dl-email" style="' + LABEL + '">Email <span style="color:#ff3cac">*</span></label>' +
      '<input id="iw-dl-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com" style="' + INPUT + '">' +
      '<label for="iw-dl-first" style="' + LABEL + '">First name <span style="color:#ff3cac">*</span></label>' +
      '<input id="iw-dl-first" name="first" type="text" required autocomplete="given-name" style="' + INPUT + '">' +
      '<label for="iw-dl-last" style="' + LABEL + '">Last name <span style="color:#8d86b8">(optional)</span></label>' +
      '<input id="iw-dl-last" name="last" type="text" autocomplete="family-name" style="' + INPUT + '">' +
      '<p class="iw-msg" role="status" aria-live="polite" style="margin:12px 0 0;font-size:14px;color:#ffb347;min-height:1em"></p>' +
      '<button type="submit" style="width:100%;min-height:50px;margin-top:6px;border:0;border-radius:999px;background:#ff3cac;color:#0a081e;font:inherit;font-weight:700;font-size:16px;cursor:pointer">Download for ' + os + '</button>' +
      '<p style="margin:12px 0 0;font-size:13px;color:#8d86b8">Tip: start your trial in IW VOX with this same email. Unsubscribe anytime. <a href="/privacy" style="color:#2de2e6">Privacy</a></p>' +
      '</form></div>';
    document.body.appendChild(wrap);
    var form = wrap.querySelector('form'), email = wrap.querySelector('#iw-dl-email'),
        first = wrap.querySelector('#iw-dl-first'), last = wrap.querySelector('#iw-dl-last'),
        msg = wrap.querySelector('.iw-msg'), btn = wrap.querySelector('button[type=submit]');
    var prevFocus = document.activeElement;
    function close() { wrap.remove(); document.removeEventListener('keydown', onKey, true); if (prevFocus && prevFocus.focus) prevFocus.focus(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    wrap.querySelector('.iw-x').addEventListener('click', close);
    email.addEventListener('input', function () { msg.textContent = ''; });
    first.addEventListener('input', function () { msg.textContent = ''; });
    setTimeout(function () { email.focus(); }, 30);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var em = (email.value || '').trim();
      if (!EMAIL_RE.test(em)) { msg.textContent = 'Please enter a full email address, like you@example.com.'; email.focus(); return; }
      if (!(first.value || '').trim()) { msg.textContent = 'Please enter your first name.'; first.focus(); return; }
      btn.disabled = true; btn.textContent = 'Starting your download…';
      var body = new URLSearchParams();
      body.append('email_address', em);
      var f = (first.value || '').trim().slice(0, 60), l = (last.value || '').trim().slice(0, 60);
      body.append('first_name', f);
      if (l) body.append('fields[last_name]', l);
      // Kit accepts a plain form post from any site; no-cors keeps the browser from blocking it.
      // Never hold the download hostage to Kit: go after the post or 2.5 s, whichever is first.
      var done = false, t;
      var go = function () {
        if (done) return;
        done = true; clearTimeout(t);
        save(em);
        try { if (window.fbq) fbq('track', 'Lead', { content_name: 'IW VOX trial download', content_category: os }); } catch (err) {}
        close();
        link.__iwOk = true;
        link.click();            // the site's normal download (and its StartTrial event) happens now
        link.__iwOk = false;
      };
      t = setTimeout(go, 2500);
      fetch(ACTION, { method: 'POST', mode: 'no-cors', body: body }).then(go, go);
    });
  }

  // window capture runs before the site's other click handlers, so nothing else fires until the form is done
  window.addEventListener('click', function (e) {
    if (!onTrialPage() || saved() || window.__iwIsPhone && window.__iwIsPhone()) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href*="api.iwvox.com/download/"]') : null;
    if (!a || a.__iwOk) return;
    e.preventDefault(); e.stopPropagation();
    open(a);
  }, true);
})();

/* v38: phones and tablets can't run IW VOX, and most visitors arrive on one from a Facebook or
   Instagram ad. On the trial page they get a "send the free trial to my computer" card: email +
   first name go to Kit form 10322467, whose email ("Your IW VOX free trial link (open on your
   computer)") has a button to iwvox.com/trial. Download buttons on a phone scroll to the card
   instead of starting a download the phone can't use. Computers see no change. */
(function () {
  var ACTION = 'https://app.kit.com/forms/10322467/subscriptions';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var KEY = 'iwvox_phone_sent';
  function isPhone() {
    var ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|FBAN|FBAV|Instagram/i.test(ua)) return true;
    // iPadOS reports itself as a Mac; a Mac has no touch screen
    return /Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  }
  window.__iwIsPhone = isPhone;
  function sent() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  var INPUT = 'width:100%;min-height:48px;box-sizing:border-box;border-radius:12px;font:inherit;font-size:16px;padding:0 16px;border:1px solid #3a2e78;background:#0a081e;color:#e9e6ff;margin-top:6px';
  var LABEL = 'display:block;margin-top:12px;font-size:14px;color:#b8b2e0';
  function done(box, em) {
    box.querySelector('.iw-ph-body').innerHTML =
      '<p style="margin:12px 0 0;color:#2de2e6;font-weight:600">Sent! Check your email on your computer.</p>' +
      '<p style="margin:8px 0 0;color:#d8d3f5">Look for <strong style="color:#e9e6ff">"Your IW VOX free trial link"</strong> from IW VOX' +
      (em ? ' at <strong style="color:#e9e6ff">' + em.replace(/[<>&"]/g, '') + '</strong>' : '') +
      ' and click <strong style="color:#e9e6ff">Get my free trial</strong>. Not there? Check spam or promotions.</p>';
  }
  function fill(box) {
    if (!box || box.firstChild) return;
    if (!isPhone()) { box.appendChild(document.createComment('computer')); return; }
    box.setAttribute('style', 'margin-top:22px;background:linear-gradient(135deg,#1d1046,#130e2c);border:1px solid #ff3cac;border-radius:16px;padding:22px 24px;scroll-margin-top:90px');
    box.innerHTML =
      '<p style="margin:0;font-family:Unbounded,sans-serif;font-weight:700;font-size:19px;color:#ff3cac">On your phone?</p>' +
      '<div class="iw-ph-body">' +
      '<p style="margin:10px 0 0;color:#d8d3f5">IW VOX runs on Windows and Mac computers. We\'ll email you the free-trial link so you can open it on your computer.</p>' +
      '<form novalidate>' +
      '<label for="iw-ph-email" style="' + LABEL + '">Email <span style="color:#ff3cac">*</span></label>' +
      '<input id="iw-ph-email" type="email" autocomplete="email" required placeholder="you@example.com" style="' + INPUT + '">' +
      '<label for="iw-ph-first" style="' + LABEL + '">First name <span style="color:#ff3cac">*</span></label>' +
      '<input id="iw-ph-first" type="text" autocomplete="given-name" required style="' + INPUT + '">' +
      '<p class="iw-ph-msg" role="status" aria-live="polite" style="margin:10px 0 0;font-size:14px;color:#ffb347;min-height:1em"></p>' +
      '<button type="submit" style="width:100%;min-height:50px;margin-top:4px;border:0;border-radius:999px;background:#ff3cac;color:#0a081e;font:inherit;font-weight:700;font-size:16px;cursor:pointer">Send the trial to my computer</button>' +
      '<p style="margin:10px 0 0;font-size:13px;color:#8d86b8">We\'ll email you the link, plus IW VOX news now and then. Unsubscribe anytime. <a href="/privacy" style="color:#2de2e6">Privacy</a></p>' +
      '</form></div>';
    var prev = sent();
    if (prev) { done(box, prev); return; }
    var form = box.querySelector('form'), email = box.querySelector('#iw-ph-email'), first = box.querySelector('#iw-ph-first'),
        msg = box.querySelector('.iw-ph-msg'), btn = box.querySelector('button[type=submit]');
    email.addEventListener('input', function () { msg.textContent = ''; });
    first.addEventListener('input', function () { msg.textContent = ''; });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var em = (email.value || '').trim(), fn = (first.value || '').trim().slice(0, 60);
      if (!EMAIL_RE.test(em)) { msg.textContent = 'Please enter a full email address, like you@example.com.'; email.focus(); return; }
      if (!fn) { msg.textContent = 'Please enter your first name.'; first.focus(); return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      var body = new URLSearchParams();
      body.append('email_address', em);
      body.append('first_name', fn);
      var ok = function () {
        save(em);
        try { if (window.fbq) fbq('track', 'Lead', { content_name: 'IW VOX trial - send to computer', content_category: 'phone' }); } catch (err) {}
        done(box, em);
      };
      var fail = function () {
        btn.disabled = false; btn.textContent = 'Send the trial to my computer';
        msg.textContent = "That didn't go through. Check your connection and try again, or email support@iwvox.com.";
      };
      // Kit accepts a plain form post from any site; no-cors keeps the browser from blocking it
      fetch(ACTION, { method: 'POST', mode: 'no-cors', body: body }).then(ok, fail);
    });
  }
  setInterval(function () { var b = document.querySelectorAll('[data-dc-mount="PhoneTrial"]'); for (var i = 0; i < b.length; i++) fill(b[i]); }, 300);

  // on a phone, the trial page's download buttons point to the card (buyers' pages are not touched)
  window.addEventListener('click', function (e) {
    if (!isPhone() || !/^\/trial(\.html)?\/?$/.test(location.pathname)) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href*="api.iwvox.com/download/"]') : null;
    if (!a) return;
    var box = document.querySelector('[data-dc-mount="PhoneTrial"]');
    if (!box || !box.querySelector('.iw-ph-body')) return;
    e.preventDefault(); e.stopImmediatePropagation();
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    var em = box.querySelector('#iw-ph-email'); if (em) setTimeout(function () { em.focus({ preventScroll: true }); }, 400);
  }, true);
})();
