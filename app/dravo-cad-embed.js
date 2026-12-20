/* Dravo CAD: runs first inside the Dravo BIM drawing studio page served under /cad/ (inlined by devshell/serve.mjs; its code is the 3dgen-ai folder).
   The studio becomes Dravo CAD: Dravo's accent and theme, Dravo's name, its header hidden (Dravo's own switcher drives it).
   The Dravo page drives it only by messages (the bridge, version PROTO), never by reaching into this page, so the studio
   can be served from an origin of its own later:
     from Dravo:  { dravoCad: 1, cmd: 'show', sub } · { cmd: 'tool', sub, act, id } · { cmd: 'theme', theme } · { cmd: 'reload', sub }
     to Dravo:    { dravoCad: 1, type: 'ready' | 'state', view, active } · { type: 'changed' } · { type: 'reply', id, ok }
   The page's address carries the first view and the theme: /cad/#plan&theme=dark. */
(function () {
  var PROTO = 1;
  var PARENT = location.origin;   // the Dravo page (the same origin today)
  var root = document.documentElement;
  root.classList.add('dravo-cad');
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
  function rename(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      var t = node.nodeValue, n = named(t);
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

  // a change the studio made (a drawing edit, the AI): the Dravo page re-imports the model
  var post = window.fetch;
  window.fetch = function (input, init) {
    var p = post.apply(this, arguments);
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var method = (init && init.method) || (input && input.method) || 'GET';
    if (!ready && /\/api\/state$/.test(url)) p.then(function () { setTimeout(markReady, 350); }, function () { setTimeout(markReady, 350); });
    if (method !== 'GET' && /\/api\/(cad|element|opening|chat|plan|house|concept|interior)/.test(url)) {
      p.then(function (r) {
        if (r.ok) send({ type: 'changed' });
      }, function () {});
    }
    return p;
  };
})();
