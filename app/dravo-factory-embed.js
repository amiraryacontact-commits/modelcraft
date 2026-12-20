/* SPDX-License-Identifier: Apache-2.0 */
/* Dravo Factory / Dravo Kitchen: runs first inside the 3DGEN-Factory studio page (served by its own Vite on its own
   origin; devshell/factory/vite.dravo.mjs adds this file). The studio becomes Dravo: Dravo's name everywhere it writes
   on screen, Dravo's mark (the logo files are Dravo's, served by the same config), Dravo's loader shapes and colours
   (dravo-factory-embed.css). The Dravo page drives it only by messages (the bridge, version PROTO):
     from Dravo:  { dravoFactory: 1, cmd: 'theme', theme: 'dark' | 'light' } · { cmd: 'lang', lang: 'az' | 'en' | 'ru' | 'fa' }
                  { cmd: 'call', id, name, input }: one of the studio's own commands (window.__dravoStudio, which the
                  studio sets up in src/host/dravoBridge.js only when it runs in Dravo)
     to Dravo:    { dravoFactory: 1, type: 'ready' | 'state', studio: 'factory' | 'kitchen', theme, lang }
                  { type: 'result', id, ok, result | error }
   Messages are taken only from the Dravo pages named in HOSTS (filled in by the server). */
(function () {
  var PROTO = 1;
  var HOSTS = __DRAVO_HOSTS__;
  var root = document.documentElement;
  if (window.parent !== window) root.classList.add('in-dravo');   // inside Dravo: Dravo's own header and studios list are on screen
  var me = document.currentScript;
  var STUDIO = (me && me.dataset.studio) || (/kitchen/i.test(location.pathname) ? 'kitchen' : 'factory');
  var WORDS = { factory: 'Factory', kitchen: 'Kitchen', render: 'Render' };
  var WORD = WORDS[STUDIO] || 'Factory';
  var NAME = 'Dravo ' + WORD;
  var parentOrigin = null;
  try { parentOrigin = document.referrer ? new URL(document.referrer).origin : null; } catch (e) {}
  if (HOSTS.indexOf(parentOrigin) < 0) parentOrigin = HOSTS[0] || null;

  function send(msg) {
    msg.dravoFactory = PROTO;
    try { if (window.parent !== window && parentOrigin) window.parent.postMessage(msg, parentOrigin); return true; } catch (e) { return false; }
  }

  // ---- the studio's old name is Dravo in everything it writes on screen ----
  var NAMES = [
    [/3DGEN\.studio-factory/gi, 'Dravo Factory'],
    [/3DGEN\s+Render\s+Studio/gi, 'Dravo Render'],
    [/Kitchen Studio\s*·\s*3DGEN/gi, 'Dravo Kitchen'],
    [/3DGEN\s+(Mətbəx|Kitchen)/gi, 'Dravo Kitchen'],
    [/3DGEN\s+(Fabrik|Factory)/gi, 'Dravo Factory'],
    [/3DGEN\.studio/gi, NAME],
    [/\b3DGEN\b/gi, 'Dravo'],
  ];
  var ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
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
  // the header's brand and the loader's: "Dravo" + the studio's name in the accent
  function brands(el) {
    var list = [].slice.call(el.querySelectorAll('.brand > span, .preloader-brand'));
    if (el.matches && el.matches('.brand > span, .preloader-brand')) list.push(el);
    for (var i = 0; i < list.length; i++) {
      if (list[i].getAttribute('data-dravo') === '1') continue;
      list[i].innerHTML = 'Dravo<b> ' + WORD + '</b>';
      list[i].setAttribute('data-dravo', '1');
    }
  }
  function rename(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      var t = node.nodeValue, n = named(t);
      if (n !== t) node.nodeValue = n;
      if (node.parentElement) brands(node.parentElement);
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
    renameAttrs(node);
    brands(node);
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    var cur;
    while ((cur = walker.nextNode())) {
      if (cur.nodeType === 3) { var v = cur.nodeValue, w = named(v); if (w !== v) cur.nodeValue = w; }
      else if (cur.tagName !== 'SCRIPT' && cur.tagName !== 'STYLE') renameAttrs(cur);
    }
  }
  function retitle() { if (document.title !== NAME) document.title = NAME; }

  // ---- theme and language: the studio's own controls, so its state follows ----
  function theme() { return root.dataset.theme === 'light' ? 'light' : 'dark'; }
  function lang() { return root.lang || 'az'; }
  function setTheme(want) {
    if (want !== 'dark' && want !== 'light' || theme() === want) return;
    var b = document.querySelector('header.top button[aria-label="Tema"]');
    if (b) b.click();
    else root.dataset.theme = want;   // Dravo Kitchen alone has no theme switch: its page takes the attribute
  }
  function setLang(want) {
    if (!/^(az|en|ru|fa)$/.test(want || '')) return;
    var b = document.querySelector('[data-i18n-switch] button[data-lang="' + want + '"]');
    if (!b) {   // Dravo Kitchen alone: its AZ / EN buttons
      var all = document.querySelectorAll('#root button');
      for (var i = 0; i < all.length; i++) if (all[i].textContent.trim().toLowerCase() === want) { b = all[i]; break; }
    }
    if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
  }

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || HOSTS.indexOf(e.origin) < 0) return;
    var d = e.data;
    if (!d || d.dravoFactory !== PROTO) return;
    parentOrigin = e.origin;
    if (d.cmd === 'theme') setTheme(d.theme);
    else if (d.cmd === 'lang') setLang(d.lang);
    else if (d.cmd === 'hello') send({ type: 'state', studio: STUDIO, theme: theme(), lang: lang() });
    else if (d.cmd === 'call') call(d.id, String(d.name || ''), d.input || {});
  });

  // ---- the studio's commands (its bridge comes up with its first screen) ----
  function host() {
    if (window.__dravoStudio) return Promise.resolve(window.__dravoStudio);
    return new Promise(function (ok, fail) {
      // (Dravo Render's commands come once its world is built: that takes longer than a page)
      var t = setTimeout(function () { window.removeEventListener('dravo-studio', on); fail(new Error(NAME + ' has no commands for Dravo (its src/host/dravoBridge.js is missing, or it is still loading)')); }, STUDIO === 'render' ? 180000 : 15000);
      function on() { clearTimeout(t); window.removeEventListener('dravo-studio', on); ok(window.__dravoStudio); }
      window.addEventListener('dravo-studio', on);
    });
  }
  function call(id, name, input) {
    host().then(function (h) { return h.call(name, input); }).then(function (result) {
      if (!send({ type: 'result', id: id, ok: true, result: result })) send({ type: 'result', id: id, ok: false, error: NAME + "'s answer could not be sent" });
    }, function (e) { send({ type: 'result', id: id, ok: false, error: String((e && e.message) || e) }); });
  }

  // the studio asks Dravo for something (its AI button: Dravo AI)
  window.addEventListener('dravo-ask', function (e) { var w = e.detail && e.detail.what; if (/^[a-z]+$/.test(w || '')) send({ type: 'ask', studio: STUDIO, what: w }); });
  // the studio's commands are there (Dravo Render: once its world is up)
  window.addEventListener('dravo-studio', function () { send({ type: 'commands', studio: STUDIO }); });

  // ---- start: rename what is there and what comes; say when the studio is on screen and when it changes ----
  var said = '';
  function state() {
    var now = theme() + '|' + lang();
    if (now === said) return;
    said = now;
    send({ type: 'state', studio: STUDIO, theme: theme(), lang: lang() });
  }
  function go() {
    retitle();
    rename(document.body);
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        if (r.type === 'characterData') rename(r.target);
        else if (r.type === 'attributes') renameAttrs(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) rename(r.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    var t = document.querySelector('title');
    if (t) new MutationObserver(retitle).observe(t, { childList: true, characterData: true, subtree: true });
    new MutationObserver(state).observe(root, { attributes: true, attributeFilter: ['data-theme', 'lang'] });
    // ready once the studio has drawn its first screen (its root has children)
    var appRoot = STUDIO === 'render' ? null : document.getElementById('root');
    var ready = function () { said = theme() + '|' + lang(); send({ type: 'ready', studio: STUDIO, theme: theme(), lang: lang() }); };
    if (!appRoot || appRoot.children.length) ready();   // Dravo Render: its page is its own loader
    else if (appRoot) {
      var mo = new MutationObserver(function () { if (appRoot.children.length) { mo.disconnect(); ready(); } });
      mo.observe(appRoot, { childList: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
})();
