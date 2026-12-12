/* v12.1: Meta Pixel for the IW VOX website (dataset "IW VOX Website", ID 1169898112167418).
   - Visitors whose time zone is in Europe are asked first; nothing loads until they allow it.
   - Anyone can turn it off on the privacy page; browsers sending Global Privacy Control are treated as "off".
   Events: PageView (every page), ViewContent (home page), Lead (launch-list signup),
   InitiateCheckout (a Buy button), StartTrial (a free-trial download), Purchase (thank-you page after a successful payment),
   CompleteRegistration (v14: the launch-list confirmation page). */
(function () {
  'use strict';
  var PIXEL = '1169898112167418';
  var KEY = 'iwvox_px_consent'; // 'yes' | 'no'
  var CART = 'iwvox_px_cart';

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  var tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  var askFirst = /^Europe\//.test(tz) || /^Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe)$/.test(tz);
  var gpc = navigator.globalPrivacyControl === true;

  // fbq queue (standard Meta stub). Calls wait here until the pixel script is loaded.
  if (!window.fbq) {
    var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!window._fbq) window._fbq = n;
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
  }
  var started = false;
  function start() {
    if (started) return;
    started = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
  }

  // Product info for event values (prices switch at the end of the launch sale).
  var after = function () { return Date.now() > Date.UTC(2027, 0, 1, 4, 59, 59); };
  var PRODUCTS = {
    pdt_0Nsksp3L3C0TjA8EOtsmg: { name: 'IW VOX', price: function () { return after() ? 115.99 : 75.99; } },
    pdt_0Nsksol3rLGKsDzgufLgF: { name: 'IW VOX + IW FLAT Bundle', price: function () { return after() ? 140.99 : 85.99; } },
    pdt_0NsksoK8HvnMyWl2Xosk5: { name: 'IW FLAT', price: function () { return 29.99; } }
  };
  function productData(id) {
    var p = PRODUCTS[id];
    if (!p) return {};
    return { content_ids: [id], content_name: p.name, content_type: 'product', value: p.price(), currency: 'USD' };
  }

  fbq('init', PIXEL);
  fbq('track', 'PageView');

  var path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/index.html') {
    fbq('track', 'ViewContent', { content_name: 'IW VOX', content_type: 'product' });
  }

  // v14: the launch-list confirmation page (they clicked the link in Kit's email): CompleteRegistration, once per browser
  if (/^\/confirmed(\.html)?$/.test(path) && !lsGet('iwvox_px_confirmed')) {
    lsSet('iwvox_px_confirmed', '1');
    fbq('track', 'CompleteRegistration', { content_name: 'Launch list', status: 'confirmed' });
  }

  // Launch-list signup (the Kit form inside #kit-signup)
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.closest || !f.closest('#kit-signup')) return;
    var input = f.querySelector('input[type=email]');
    var email = input ? (input.value || '').trim() : '';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fbq('track', 'Lead', { content_name: 'Launch list' });
  }, true);

  // Buy buttons
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href*="checkout.dodopayments.com/buy/"]') : null;
    if (!a) return;
    var m = a.href.match(/\/buy\/(pdt_\w+)/);
    if (!m) return;
    fbq('track', 'InitiateCheckout', productData(m[1]));
    lsSet(CART, JSON.stringify({ id: m[1], t: Date.now() }));
  }, true);

  // Free-trial downloads (trial page and anywhere else that links to them): StartTrial
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href*="api.iwvox.com/download/"]') : null;
    if (!a) return;
    var os = /mac/i.test(a.href) ? 'macOS' : 'Windows';
    fbq('track', 'StartTrial', { content_name: 'IW VOX free trial', content_category: os, value: 0, currency: 'USD' });
  }, true);

  // Thank-you page: Purchase, once per payment
  if (/^\/thank-you(\.html)?$/.test(path)) {
    var q = new URLSearchParams(location.search);
    var st = (q.get('status') || '').toLowerCase();
    var pay = q.get('payment_id') || '';
    if (!st || st === 'succeeded' || st === 'active') {
      var cart = null;
      try { cart = JSON.parse(lsGet(CART) || 'null'); } catch (e) {}
      if (cart && Date.now() - cart.t > 6 * 3600 * 1000) cart = null;
      var doneKey = 'iwvox_px_paid_' + (pay || (cart ? cart.t : ''));
      if ((pay || cart) && !lsGet(doneKey)) {
        lsSet(doneKey, '1');
        var data = cart ? productData(cart.id) : { currency: 'USD' };
        fbq('track', 'Purchase', data, pay ? { eventID: pay } : undefined);
        try { localStorage.removeItem(CART); } catch (e) {}
      }
    }
  }

  // Privacy page: let anyone switch it on or off for this browser
  window.iwvoxPixel = function (on) { lsSet(KEY, on ? 'yes' : 'no'); location.reload(); };
  window.iwvoxPixelState = function () { return lsGet(KEY) || (askFirst ? 'not asked' : (gpc ? 'no' : 'yes')); };

  // Privacy page: show the current setting next to the on/off buttons (the page is drawn by dc-lite, so check now and then)
  setInterval(function () {
    var el = document.getElementById('px-state');
    if (!el || el.textContent) return;
    var v = window.iwvoxPixelState();
    el.textContent = 'On this browser it is ' + (v === 'yes' ? 'on' : v === 'no' ? 'off' : 'waiting for your choice') + '.';
  }, 400);

  var choice = lsGet(KEY);
  if (choice === 'yes') return start();
  if (choice === 'no') return;
  if (gpc) return;
  if (!askFirst) return start();

  // Europe: ask first
  function banner() {
    if (document.getElementById('px-consent')) return;
    var b = document.createElement('div');
    b.id = 'px-consent';
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-label', 'Privacy choice');
    b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:50;max-width:620px;margin:0 auto;background:rgba(10,8,30,.97);border:1px solid #3a2e78;border-radius:16px;padding:16px 18px;color:#e9e6ff;font:15px/1.45 Inter,system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5)';
    b.innerHTML = '<p style="margin:0">We\'d like to use the Meta Pixel to measure our ads and show IW VOX to people who visited. Nothing is sent unless you allow it. <a href="/privacy" style="color:#2de2e6">Privacy policy</a></p>' +
      '<div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap">' +
      '<button type="button" data-px="yes" style="min-height:44px;padding:0 20px;border:0;border-radius:999px;background:#ff3cac;color:#0a081e;font:inherit;font-weight:700;cursor:pointer">Allow</button>' +
      '<button type="button" data-px="no" style="min-height:44px;padding:0 20px;border:1px solid #3a2e78;border-radius:999px;background:transparent;color:#e9e6ff;font:inherit;cursor:pointer">No thanks</button></div>';
    b.addEventListener('click', function (e) {
      var v = e.target.getAttribute && e.target.getAttribute('data-px');
      if (!v) return;
      lsSet(KEY, v);
      b.remove();
      if (v === 'yes') start();
    });
    document.body.appendChild(b);
  }
  if (document.body) banner(); else document.addEventListener('DOMContentLoaded', banner);
})();
