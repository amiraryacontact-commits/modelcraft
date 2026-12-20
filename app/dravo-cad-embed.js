/* Dravo CAD: runs first inside the 3DGEN studio page served under /cad/ (inlined by devshell/serve.mjs).
   The studio becomes Dravo CAD: Dravo's accent and theme, Dravo's name, its header hidden (Dravo's own switcher drives it),
   and a small API the Dravo page calls: dravoCad.show(subview), dravoCad.tool(act), dravoCad.version(). */
(function () {
  var root = document.documentElement;
  root.classList.add('dravo-cad');
  var host = null;
  try { host = window.parent !== window ? window.parent.document.documentElement : null; } catch (e) { host = null; }
  var themeOf = function () { return host && host.dataset.space === 'model' ? 'dark' : 'light'; };
  try {
    localStorage.setItem('3dgen.accent', 'orange');
    localStorage.setItem('3dgen.landing.theme', themeOf());
  } catch (e) {}
  root.dataset.accent = 'orange';
  root.dataset.theme = themeOf();
  if (host) {
    try {
      new window.parent.MutationObserver(function () { root.dataset.theme = themeOf(); })
        .observe(host, { attributes: true, attributeFilter: ['data-space'] });
    } catch (e) {}
  }

  // the studio's name in what it writes on screen
  var NAMES = [[/3DGEN\.studio/g, 'Dravo CAD'], [/\bAI memar\b/g, 'Dravo memar'], [/\b3DGEN\b/g, 'Dravo']];
  function rename(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      var t = node.nodeValue, n = t;
      for (var i = 0; i < NAMES.length; i++) n = n.replace(NAMES[i][0], NAMES[i][1]);
      if (n !== t) node.nodeValue = n;
      return;
    }
    if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;
    var w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    var x;
    while ((x = w.nextNode())) rename(x);
  }

  var want = (location.hash || '').slice(1) || '';
  var ready = false;
  function apply(sub) {
    var b = document.querySelector('#model-subbar [data-subview="' + sub + '"], #docs-subbar [data-subview="' + sub + '"]');
    if (b) b.click();
  }
  window.dravoCad = {
    show: function (sub) { want = sub; if (ready) apply(sub); },
    tool: function (act) {
      var b = document.querySelector('#toolbar [data-act="' + act + '"]');
      if (b && !b.disabled) { b.click(); return true; }
      return false;
    },
    tools: function () { return Array.prototype.map.call(document.querySelectorAll('#toolbar [data-act]'), function (b) { return b.dataset.act; }); },
    view: function () { var b = document.querySelector('#model-subbar button.is-on, #docs-subbar button.is-on'); return b ? b.dataset.subview : null; },
    isReady: function () { return ready; },
  };

  document.addEventListener('DOMContentLoaded', function () {
    rename(document.body);
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'characterData') rename(m.target);
        for (var j = 0; j < m.addedNodes.length; j++) rename(m.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    setTimeout(markReady, 9000);   // the studio did not answer: show what there is
  });
  // the studio opens on its own page once /api/state is read (fetch below); then Dravo's choice
  function markReady() {
    if (ready) return;
    ready = true;
    if (want) apply(want);
    try { window.parent.postMessage({ dravoCad: 'ready' }, location.origin); } catch (e) {}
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
        if (r.ok) try { window.parent.postMessage({ dravoCad: 'changed' }, location.origin); } catch (e) {}
      }, function () {});
    }
    return p;
  };
})();
