/* Dravo CAD: runs first inside the Dravo BIM drawing studio page served under /cad/ (inlined by devshell/serve.mjs; its code is the 3dgen-ai folder).
   The studio becomes Dravo CAD: Dravo's accent and theme, Dravo's name, its header hidden (Dravo's own switcher drives it).
   The Dravo page drives it only by messages (the bridge, version PROTO), never by reaching into this page, so the studio
   can be served from an origin of its own later:
     from Dravo:  { dravoCad: 1, cmd: 'show', sub } · { cmd: 'tool', sub, act, id } · { cmd: 'theme', theme } · { cmd: 'reload', sub }
     to Dravo:    { dravoCad: 1, type: 'ready' | 'state', view, active } · { type: 'changed' } · { type: 'touched' } ·
                  { type: 'lost', hold } · { type: 'reply', id, ok }
   The page's address carries the hold on the open file's building (building.js), the first view and the theme:
   /cad/?hold=…#plan&theme=dark. The hold goes with every request, so this page never shows or changes another file's building. */
(function () {
  var PROTO = 1;
  var PARENT = location.origin;   // the Dravo page (the same origin today)
  var root = document.documentElement;
  root.classList.add('dravo-cad');
  var HOLD = new URLSearchParams(location.search).get('hold') || '';
  var hashParts = (location.hash || '').slice(1).split('&');
  var themeArg = (hashParts.filter(function (p) { return p.indexOf('theme=') === 0; })[0] || '').slice(6);
  function setTheme(theme) {
    if (theme !== 'dark' && theme !== 'light') return;
    root.dataset.theme = theme;
    try { localStorage.setItem('3dgen.landing.theme', theme); } catch (e) {}
  }
  try { localStorage.setItem('3dgen.accent', 'orange'); } catch (e) {}
  root.dataset.accent = 'orange';
  setTheme(themeArg || 'light');
  function send(msg) {
    msg.dravoCad = PROTO;
    try { if (window.parent !== window) window.parent.postMessage(msg, PARENT); } catch (e) {}
  }

  // the studio's old name is Dravo in everything it writes on screen
  var NAMES = [[/3DGEN\.studio/gi, 'Dravo CAD'], [/\bAI memar\b/g, 'Dravo memar'], [/\b3DGEN\b/gi, 'Dravo']];
  var ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip'];
  function named(t) {
    var n = t;
    for (var i = 0; i < NAMES.length; i++) n = n.replace(NAMES[i][0], NAMES[i][1]);
    return n;
  }
  function renameAttrs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var v = el.getAttribute(ATTRS[i]);
      if (v) { var n = named(v); if (n !== v) el.setAttribute(ATTRS[i], n); }
    }
  }
  // the studio's loader keeps its ripple, with Dravo's mark and name in it (the colour: cad-embed.css)
  var MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="3350 1600 4910 3500" class="svg dv-mark" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M3453.94 2744.83l2035.73 2055.08c49.29,179.89 1343.61,541.49 1369.56,-595.4l0.04 -154.65 0.37 -1175.28 810.71 1.04c-31.23,68.49 -433.23,450.67 -538.03,556.56 -173.16,174.97 -150.33,132.39 -144.02,481.35 64.48,-35.91 1135.5,-1107.18 1170.17,-1168.71 -158.35,-178.55 -354.72,-354.96 -527.34,-529.28 -579.56,-585.35 -419.67,-520.02 -839.48,-520.04l-2262.53 -0.28c-54.31,-0.02 -469.28,442.99 -538.59,510.92 -179.78,176.2 -368.02,355.89 -536.59,538.68zm1788 -114.69c376.17,-27.11 426.83,114.69 564.41,206.28 74.07,-48.94 107.58,-110.85 222.23,-161.35 118.23,-52.09 201.58,-55.56 341.66,-44.56 -32.41,-63.85 -497.34,-527.45 -563.89,-565.94 -64.09,36.38 -532.51,503.85 -564.41,565.57zm2426.46 -10.71c-48.38,-78.49 -455.08,-467.84 -577.7,-593.33 -106.14,-108.57 -119.45,-76.61 -317.31,-76.46l-701.32 0.52 550.66 562.19c150.92,150.62 111.57,108.83 460.86,108.81 194.06,0 391.23,3.88 584.81,-1.72zm-3726.34 -0.3l696.53 2.18c184.39,-0.22 215.83,32.37 315.11,-72.47 155.55,-164.3 482.97,-462.74 586.93,-596.63l-830.26 -3.28c-139.26,-1.27 -127.09,12.78 -196.91,86.65 -105.56,111.7 -524.22,503.33 -571.41,583.54zm1991.59 1994.91c157.88,164.07 511.45,92.31 650.92,-171.78 14.4,-27.26 14.82,-64.38 20.11,-102.72 22.98,-166.48 20.07,-402.67 0.44,-609.41 0.47,-348.84 75.08,-756.06 -248.61,-841.74 -149.48,-39.59 -297.4,29.35 -364.01,133.89 -80.56,126.42 -58.96,320.31 -58.92,488.9l0.06 1102.87zm-255.24 -0.58l-2.05 -1429.88c-36.94,-374.87 -669.47,-506.83 -668.93,145.12l-2.41 431.09c-355.13,-322.63 -235.18,-215.59 -251.52,-814.26l-3.84 -69.59 -807.24 -0.71c32.76,69.2 1253.76,1277.3 1504.63,1524.44 40.34,39.74 68.64,54.96 112.6,106.14 44.18,51.42 57.15,76.4 118.74,107.65z"/></svg>';
  function dravoLoader(el) {
    if (!el || el.nodeType !== 1 || !el.querySelectorAll) return;
    var logos = [].slice.call(el.querySelectorAll('.tdg-loader .logo'));
    var up = el.closest && el.closest('.tdg-loader .logo');
    if (up) logos.push(up);
    for (var i = 0; i < logos.length; i++) if (!logos[i].querySelector('svg.dv-mark')) logos[i].innerHTML = MARK;
    var brands = [].slice.call(el.querySelectorAll('.tdg-preloader-brand'));
    var upBrand = el.closest && el.closest('.tdg-preloader-brand');
    if (upBrand) brands.push(upBrand);
    for (var j = 0; j < brands.length; j++) if (brands[j].textContent !== 'Dravo CAD') brands[j].innerHTML = 'Dravo<b> CAD</b>';
    var marks = [].slice.call(el.querySelectorAll('.tdg-loader[aria-label]'));
    for (var k = 0; k < marks.length; k++) marks[k].setAttribute('aria-label', 'Dravo yüklənir');
  }
  function rename(node) {
    if (!node) return;
    if (node.nodeType === 1) dravoLoader(node);
    if (node.nodeType === 3) {
      if (node.parentElement) dravoLoader(node.parentElement);
      var t = node.nodeValue, n = named(t);
      if (!node.parentNode) return;   // the loader's name was written anew around it
      if (n !== t) node.nodeValue = n;
      return;
    }
    if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
    renameAttrs(node);
    var all = node.querySelectorAll('[' + ATTRS.join('],[') + ']');
    for (var j = 0; j < all.length; j++) renameAttrs(all[j]);
    var w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    var x;
    while ((x = w.nextNode())) rename(x);
  }

  var want = decodeURIComponent(hashParts[0] || '');
  var ready = false;
  function apply(sub) {
    var b = document.querySelector('#model-subbar [data-subview="' + sub + '"], #docs-subbar [data-subview="' + sub + '"]');
    if (b) b.click();
  }
  function view() { var b = document.querySelector('#model-subbar button.is-on, #docs-subbar button.is-on'); return b ? b.dataset.subview : null; }
  function active() { return Array.prototype.map.call(document.querySelectorAll('#toolbar [data-act].is-on'), function (b) { return b.dataset.act; }); }
  function toolBtn(act) {
    var all = document.querySelectorAll('#toolbar [data-act]');
    for (var i = 0; i < all.length; i++) if (all[i].dataset.act === act) return all[i];
    return null;
  }

  // what Dravo shows (the view, the tool that is on) follows this page by its own changes, not by asking
  var last = '';
  var stateQueued = false;
  function sendState(force) {
    stateQueued = false;
    if (!ready) return;
    var now = { view: view(), active: active() };
    var key = JSON.stringify(now);
    if (!force && key === last) return;
    last = key;
    send({ type: 'state', view: now.view, active: now.active });
  }
  function queueState() {
    if (stateQueued) return;
    stateQueued = true;
    setTimeout(function () { sendState(false); }, 30);   // a burst of changes is one message; still sent in a background tab
  }

  /**
   * Switch a tool on in a view. The studio draws the view, then its dock, then may set a tool of its own: the tool is clicked
   * whenever it is there and off, and counts as taken once it stays on for a moment. Answers { ok } within 6 s.
   */
  function toolOn(sub, act, id) {
    var deadline, settle, mo, finished = false;
    function isOn() { var b = toolBtn(act); return !!(b && b.classList.contains('is-on')); }
    function finish(ok) {
      if (finished) return;
      finished = true;
      clearTimeout(deadline); clearTimeout(settle);
      if (mo) mo.disconnect();
      send({ type: 'reply', id: id, ok: ok });
      queueState();
    }
    function check() {
      if (finished) return;
      if (sub && view() !== sub) return;
      if (isOn()) {
        if (!settle) settle = setTimeout(function () { settle = 0; if (isOn()) finish(true); else check(); }, 700);
        return;
      }
      clearTimeout(settle); settle = 0;
      var b = toolBtn(act);
      if (b && !b.disabled) b.click();
    }
    if (sub && view() !== sub) apply(sub);
    mo = new MutationObserver(check);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled'] });
    deadline = setTimeout(function () { finish(isOn()); }, 6000);
    check();
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.origin !== PARENT || e.source !== window.parent || !d || d.dravoCad !== PROTO) return;
    if (d.cmd === 'show' && typeof d.sub === 'string') { want = d.sub; if (ready) apply(d.sub); }
    else if (d.cmd === 'tool' && typeof d.act === 'string') toolOn(typeof d.sub === 'string' ? d.sub : null, d.act, d.id);
    else if (d.cmd === 'theme') setTheme(d.theme);
    else if (d.cmd === 'reload') {
      var sub = typeof d.sub === 'string' ? d.sub : (view() || 'plan');
      location.hash = encodeURIComponent(sub) + '&theme=' + (root.dataset.theme || 'light');
      location.reload();
    }
  });

  document.addEventListener('DOMContentLoaded', function () {
    rename(document.body);
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'characterData') rename(m.target);
        else if (m.type === 'attributes') renameAttrs(m.target);
        for (var j = 0; j < m.addedNodes.length; j++) rename(m.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    if (document.title !== named(document.title)) document.title = named(document.title);
    new MutationObserver(queueState).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    setTimeout(markReady, 9000);   // the studio did not answer: show what there is
  });
  // the studio opens on its own page once /api/state is read (fetch below); then Dravo's choice
  function markReady() {
    if (ready) return;
    ready = true;
    if (want) apply(want);
    var now = { view: view(), active: active() };
    last = JSON.stringify(now);
    send({ type: 'ready', view: now.view, active: now.active });
  }

  // file links (a plan's PDF, the IFC) carry the hold in their address, set as they are followed
  function held(url) {
    if (!HOLD || !url) return url;
    try {
      var u = new URL(url, location.href);
      if (u.origin !== location.origin || u.pathname.indexOf('/api/') !== 0) return url;
      u.searchParams.set('hold', HOLD);
      return u.href;
    } catch (e) { return url; }
  }
  function holdLink(a) { if (a && a.href) { var h = held(a.href); if (h !== a.href) a.href = h; } }
  document.addEventListener('click', function (e) { holdLink(e.target && e.target.closest && e.target.closest('a[href]')); }, true);
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { holdLink(this); return click.apply(this, arguments); };
  var openWindow = window.open;
  window.open = function (url) { var args = [].slice.call(arguments); if (url) args[0] = held(String(url)); return openWindow.apply(window, args); };

  // a change the studio made (a drawing edit, the AI): the Dravo page re-imports the model; what else may have changed in the
  // project (sheets, the brief) it only keeps in the file
  var ASKS = /\/api\/(ai|voice|cost|render|hatch|interior\/ai|house\/design|chat\/stop|plans\/(preview|design)$|plan\/(upload|read|json|revise)|site\/(locate|check|sun))/;
  // the engine says no to a drawing edit in a good answer ({ ok: false, error }): then nothing changed
  var done = function (r) {
    if (!r.ok) return Promise.resolve(false);
    if (!/json/.test(r.headers.get('content-type') || '')) return Promise.resolve(true);
    return r.clone().json().then(function (j) { return !(j && j.ok === false); }, function () { return true; });
  };
  var post = window.fetch;
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && (input.url || input.href)) || '';
    var method = (init && init.method) || (input && input.method) || 'GET';
    var mine = HOLD && held(url) !== url;
    if (mine) {
      var headers = new Headers((init && init.headers) || (input instanceof Request ? input.headers : undefined));
      headers.set('X-Dravo-Hold', HOLD);
      init = Object.assign({}, init, { headers: headers });
    }
    var p = post.call(this, input, init);
    var changes = method !== 'GET' && !ASKS.test(url);
    if (mine) p.then(function (r) { if (r.status === 409) send({ type: 'lost', hold: HOLD }); }, function () {});
    if (!ready && /\/api\/state$/.test(url)) p.then(function () { setTimeout(markReady, 350); }, function () { setTimeout(markReady, 350); });
    if (changes) {
      var building = /\/api\/(cad|element|opening|chat|plan|house|concept|interior|exterior|site\/(apply|neighbours))/.test(url);
      p.then(done).then(function (yes) { if (yes && (building || mine)) send({ type: building ? 'changed' : 'touched' }); }, function () {});
    }
    return p;
  };
})();
