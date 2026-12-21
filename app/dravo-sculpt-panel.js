/* SPDX-License-Identifier: Apache-2.0 */
/* Dravo Sculpt: the brush panel over the Mesh Editor (devshell/sculpt/index.html; the bridge is app/dravo-sculpt-host.js).
   Big brush cards that show what each brush does, size and strength sliders, add / take away, X symmetry, the start
   shapes, Dravo AI and the way back to Dravo. It drives the Mesh Editor's own sculpt controller (window.__dravoSculpt),
   and follows it when its own Figure Sculpt panel changes something.
   Keys (while drawing): 1–6 brush · [ ] size · Shift+[ ] strength · X symmetry · Q draw on/off · Alt (held) take away. */
(function () {
  'use strict';
  var root = document.documentElement;
  var W = {
    az: { cm: 'sm', title: 'Fırçalar', draw: 'Çək', on: 'AÇIQ', off: 'BAĞLI', drawHint: 'Bağlı olanda: seçmək, fırlatmaq, köçürmək', add: 'Əlavə et', sub: 'Götür', size: 'Ölçü', strength: 'Güc', sym: 'X simmetriya', start: 'Başla', ai: 'Dravo AI', back: 'Dravo-ya göndər', none: 'Səhnədə forma yoxdur: aşağıdan birini yaradın və ya Dravo-dan göndərin.', base: 'Mesh Editor (Apache-2.0) əsasında', keys: '1–6 fırça · [ ] ölçü · Shift+[ ] güc · X simmetriya · Q çək · Alt götür',
      brush: { clay: 'Gil', grab: 'Tut-çək', smooth: 'Hamarla', flatten: 'Düzlə', inflate: 'Şişir', pinch: 'Sıx' },
      tip: { clay: 'Səthə gil qatı qoyur (Götür: oyur)', grab: 'Bir hissəni tutub dartır: burun, çənə, buynuz, əl-ayaq', smooth: 'Kələ-kötürlüyü yumşaldır, tikişləri hamarlayır', flatten: 'Səthi müstəviyə çəkir: yanaq, alın, kəsik', inflate: 'Həcmi şişirir (Götür: kiçildir)', pinch: 'Qırış və kənarı itiləşdirir: dodaq, göz qapağı' },
      shapes: { sculpt_sphere: 'Gil kürə', head_bust: 'Baş', humanoid: 'Fiqur', chibi: 'Cizgi fiqur', quadruped: 'Heyvan', creature: 'Məxluq' } },
    en: { cm: 'cm', title: 'Brushes', draw: 'Draw', on: 'ON', off: 'OFF', drawHint: 'Off: select, orbit, move', add: 'Add', sub: 'Take away', size: 'Size', strength: 'Strength', sym: 'X symmetry', start: 'Start', ai: 'Dravo AI', back: 'Send to Dravo', none: 'No shape in the scene: make one below or send one from Dravo.', base: 'Built on Mesh Editor (Apache-2.0)', keys: '1–6 brush · [ ] size · Shift+[ ] strength · X symmetry · Q draw · Alt take away',
      brush: { clay: 'Clay', grab: 'Grab', smooth: 'Smooth', flatten: 'Flatten', inflate: 'Inflate', pinch: 'Pinch' },
      tip: { clay: 'Lays a strip of clay (Take away: carves)', grab: 'Pulls a region: nose, jaw, horns, limbs', smooth: 'Relaxes bumps and seams', flatten: 'Planes the surface: cheeks, brow, cuts', inflate: 'Swells the volume (Take away: shrinks)', pinch: 'Sharpens creases and edges: lips, eyelids' },
      shapes: { sculpt_sphere: 'Clay sphere', head_bust: 'Head', humanoid: 'Figure', chibi: 'Cartoon', quadruped: 'Animal', creature: 'Creature' } },
    ru: { cm: 'см', title: 'Кисти', draw: 'Рисовать', on: 'ВКЛ', off: 'ВЫКЛ', drawHint: 'Выкл: выбор, вращение, перемещение', add: 'Добавить', sub: 'Убрать', size: 'Размер', strength: 'Сила', sym: 'Симметрия X', start: 'Начать', ai: 'Dravo AI', back: 'Отправить в Dravo', none: 'В сцене нет формы: создайте ниже или отправьте из Dravo.', base: 'На основе Mesh Editor (Apache-2.0)', keys: '1–6 кисть · [ ] размер · Shift+[ ] сила · X симметрия · Q рисовать · Alt убрать',
      brush: { clay: 'Глина', grab: 'Захват', smooth: 'Сгладить', flatten: 'Выровнять', inflate: 'Надуть', pinch: 'Сжать' },
      tip: { clay: 'Кладёт слой глины (Убрать: вырезает)', grab: 'Тянет область: нос, челюсть, рога, конечности', smooth: 'Сглаживает неровности и швы', flatten: 'Выравнивает поверхность', inflate: 'Раздувает объём (Убрать: сжимает)', pinch: 'Заостряет складки и края' },
      shapes: { sculpt_sphere: 'Шар глины', head_bust: 'Голова', humanoid: 'Фигура', chibi: 'Мульт-фигура', quadruped: 'Животное', creature: 'Существо' } },
    fa: { cm: 'cm', title: 'قلم‌ها', draw: 'ترسیم', on: 'روشن', off: 'خاموش', drawHint: 'خاموش: انتخاب، چرخش، جابه‌جایی', add: 'افزودن', sub: 'برداشتن', size: 'اندازه', strength: 'قدرت', sym: 'تقارن X', start: 'شروع', ai: 'Dravo AI', back: 'ارسال به Dravo', none: 'شکلی در صحنه نیست: یکی بسازید یا از Dravo بفرستید.', base: 'بر پایهٔ Mesh Editor (Apache-2.0)', keys: '۱–۶ قلم · [ ] اندازه · Shift+[ ] قدرت · X تقارن · Q ترسیم · Alt برداشتن',
      brush: { clay: 'گل', grab: 'کشیدن', smooth: 'نرم کردن', flatten: 'صاف کردن', inflate: 'باد کردن', pinch: 'فشردن' },
      tip: { clay: 'لایهٔ گل می‌گذارد', grab: 'بخشی را می‌کشد', smooth: 'ناهمواری را نرم می‌کند', flatten: 'سطح را صاف می‌کند', inflate: 'حجم را باد می‌کند', pinch: 'لبه‌ها را تیز می‌کند' },
      shapes: { sculpt_sphere: 'کرهٔ گل', head_bust: 'سر', humanoid: 'پیکره', chibi: 'کارتونی', quadruped: 'حیوان', creature: 'موجود' } },
  };
  function t() { return W[root.lang] || W.en; }

  // what each brush does, drawn: the surface before (dashed) and after (the accent)
  var ART = {
    clay: '<path class="b" d="M4 30H60"/><path class="a" d="M4 30H18C22 30 22 22 27 22H37C42 22 42 30 46 30H60"/><path class="f" d="M18 30C22 30 22 22 27 22H37C42 22 42 30 46 30Z"/>',
    grab: '<path class="b" d="M4 32H60"/><path class="a" d="M4 32C20 32 24 10 32 10S44 32 60 32"/><path class="k" d="M32 30V14M27 19L32 13L37 19"/>',
    smooth: '<path class="b" d="M4 26L10 20L15 29L21 18L27 28L33 19L39 29L45 20L51 28L60 22"/><path class="a" d="M4 26C20 21 40 27 60 23"/>',
    flatten: '<path class="b" d="M4 32C14 32 18 12 32 12S50 32 60 32"/><path class="a" d="M4 32C10 32 14 20 20 20H44C50 20 54 32 60 32"/><path class="k" d="M20 16H44"/>',
    inflate: '<circle class="b" cx="32" cy="22" r="8"/><circle class="a" cx="32" cy="22" r="13"/><path class="k" d="M32 6V3M32 38V41M16 22H13M48 22H51"/>',
    pinch: '<path class="b" d="M4 18C20 18 26 30 32 30S44 18 60 18"/><path class="a" d="M4 18C24 18 30 34 32 34S40 18 60 18"/><path class="k" d="M18 28L25 31M46 28L39 31"/>',
  };
  var BRUSHES = ['clay', 'grab', 'smooth', 'flatten', 'inflate', 'pinch'];
  var SHAPES = ['sculpt_sphere', 'head_bust', 'humanoid', 'chibi', 'quadruped', 'creature'];
  var SHAPE_ICON = { sculpt_sphere: 'circle-fill', head_bust: 'person-bounding-box', humanoid: 'person-standing', chibi: 'emoji-smile', quadruped: 'piggy-bank', creature: 'bug' };

  var S = function () { return window.__dravoSculpt; };
  var panel, last = '', altHeld = false, altWas = null;

  function svc() { var e = document.getElementById('dv-sculpt'); return e && e.service; }
  function ctl() { var s = svc(); return s && s.sculptController; }
  function state() {
    var c = ctl();
    return c ? { active: !!c.isActive, brush: c.brushType, radius: c.radius, strength: c.strength, symmetryX: !!c.symmetryX, invert: !!c.invert } : null;
  }
  function set(o) { return S().call('set_brush', o).then(paint, function (e) { console.warn('Dravo Sculpt:', e); }); }
  function meshCount() { var s = svc(); return s && s.importedMeshes ? s.importedMeshes.filter(function (m) { return !m.isDisposed || !m.isDisposed(); }).length : 0; }
  function fmtSize(r) { return r < 1 ? Math.round(r * 100) + ' ' + t().cm : (Math.round(r * 100) / 100) + ' m'; }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  function build() {
    panel = el('aside', 'dv-sc-panel');
    panel.setAttribute('aria-label', 'Dravo Sculpt');
    document.body.appendChild(panel);
    panel.addEventListener('click', onClick);
    panel.addEventListener('input', onInput);
    window.addEventListener('dravo-sculpt-lang', function () { last = ''; paint(); });
    window.addEventListener('dravo-sculpt-brush', paint);
    setInterval(paint, 400);   // the Mesh Editor's own panel and the AI change it too
    window.addEventListener('resize', place);
    place();
    paint();
  }
  function place() {
    var dock = document.getElementById('dockToolBar'), r = dock && dock.getBoundingClientRect();
    var top = r && r.height ? Math.round(r.bottom + 8) : 56;
    panel.style.top = Math.min(top, innerHeight - 360) + 'px';
    if (r && r.width) { panel.style.right = Math.max(8, Math.round(innerWidth - r.right)) + 'px'; panel.style.width = Math.round(r.width) + 'px'; }
  }
  function paint() {
    if (!panel) return;
    var s = state(), w = t(), n = meshCount();
    var key = JSON.stringify([s, root.lang, n, panel.dataset.min || '']);
    if (key === last) return;
    var focused = document.activeElement && panel.contains(document.activeElement) && document.activeElement.type === 'range';
    last = key;
    if (focused) { sync(s); return; }   // a slider being dragged keeps its element
    if (!s) { panel.innerHTML = '<p class="dv-sc-note">…</p>'; return; }
    var min = panel.dataset.min === '1';
    var h = '';
    h += '<header class="dv-sc-head"><img src="/@dravo/mark.svg" alt=""><b>' + w.title + '</b>'
      + '<button type="button" class="dv-sc-draw' + (s.active ? ' is-on' : '') + '" data-act="draw" title="' + w.drawHint + ' (Q)"><i class="bi bi-brush"></i>' + w.draw + ': <span>' + (s.active ? w.on : w.off) + '</span></button>'
      + '<button type="button" class="dv-sc-x" data-act="min" title="' + (min ? '+' : '−') + '"><i class="bi bi-chevron-' + (min ? 'down' : 'up') + '"></i></button></header>';
    if (!min) {
      h += '<div class="dv-sc-brushes" role="radiogroup">';
      BRUSHES.forEach(function (b, i) {
        h += '<button type="button" role="radio" aria-checked="' + (s.brush === b) + '" class="dv-sc-brush' + (s.brush === b ? ' is-on' : '') + '" data-brush="' + b + '" title="' + w.tip[b] + ' (' + (i + 1) + ')">'
          + '<svg viewBox="0 0 64 44" aria-hidden="true">' + ART[b] + '</svg><span>' + w.brush[b] + '</span><kbd>' + (i + 1) + '</kbd></button>';
      });
      h += '</div>';
      h += '<div class="dv-sc-seg" role="group"><button type="button" data-act="add" class="' + (!s.invert ? 'is-on' : '') + '"><i class="bi bi-plus-lg"></i>' + w.add + '</button>'
        + '<button type="button" data-act="sub" class="' + (s.invert ? 'is-on is-sub' : '') + '"><i class="bi bi-dash-lg"></i>' + w.sub + ' <kbd>Alt</kbd></button></div>';
      h += slider('radius', w.size, s.radius, 0.02, 2, 0.01, fmtSize(s.radius), '[ ]');
      h += slider('strength', w.strength, s.strength, 0.05, 1, 0.01, Math.round(s.strength * 100) + '%', 'Shift+[ ]');
      h += '<label class="dv-sc-chk"><input type="checkbox" data-act="sym"' + (s.symmetryX ? ' checked' : '') + '><span class="dv-sc-sw"></span><i class="bi bi-symmetry-vertical"></i>' + w.sym + ' <kbd>X</kbd></label>';
      h += '<div class="dv-sc-sub">' + w.start + '</div>';
      if (!n) h += '<p class="dv-sc-note">' + w.none + '</p>';
      h += '<div class="dv-sc-shapes">';
      SHAPES.forEach(function (k) { h += '<button type="button" data-shape="' + k + '"><i class="bi bi-' + SHAPE_ICON[k] + '"></i>' + w.shapes[k] + '</button>'; });
      h += '</div>';
      h += '<p class="dv-sc-keys">' + w.keys + '</p>';
    }
    h += '<footer class="dv-sc-foot"><button type="button" data-act="ai" class="dv-sc-ai"><i class="bi bi-stars"></i>' + w.ai + '</button>'
      + '<button type="button" data-act="back" class="dv-sc-back"' + (n ? '' : ' disabled') + '><i class="bi bi-box-arrow-in-left"></i>' + w.back + '</button></footer>';
    if (!min) h += '<p class="dv-sc-credit">' + w.base + '</p>';
    panel.innerHTML = h;
    root.classList.toggle('dv-sc-drawing', s.active);
    ring(s);
  }
  function slider(k, label, v, lo, hi, step, shown, keys) {
    var pct = Math.round(((v - lo) / (hi - lo)) * 100);
    return '<label class="dv-sc-range"><span class="dv-sc-rl">' + label + ' <kbd>' + keys + '</kbd><output data-out="' + k + '">' + shown + '</output></span>'
      + '<input type="range" data-range="' + k + '" min="' + lo + '" max="' + hi + '" step="' + step + '" value="' + v + '" style="--p:' + pct + '%"></label>';
  }
  function sync(s) {
    var r = panel.querySelector('[data-out="radius"]'), g = panel.querySelector('[data-out="strength"]');
    if (r) r.textContent = fmtSize(s.radius);
    if (g) g.textContent = Math.round(s.strength * 100) + '%';
  }
  // the brush ring on the model: Dravo's accent adding, a cool blue taking away
  function ring(s) {
    var c = ctl();
    if (!c) return;
    var col = s.invert ? [0.36, 0.62, 0.95] : [0.875, 0.5, 0.37];
    [c.cursorRing].forEach(function (m) { try { if (m && m.color && m.color.copyFromFloats) m.color.copyFromFloats(col[0], col[1], col[2]); } catch (e) {} });
  }

  function onClick(e) {
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    var s = state() || {};
    if (b.dataset.brush) return set({ brush: b.dataset.brush, active: true });
    if (b.dataset.shape) {
      b.disabled = true;
      return S().call('tool', { name: 'modeler_spawn_base_mesh', args: { type: b.dataset.shape, materialStyle: 'clay', style: 'organic' } })
        .then(function () { return set({ active: true }); }, function (x) { console.warn(x); }).then(function () { b.disabled = false; });
    }
    switch (b.dataset.act) {
      case 'draw': return set({ active: !s.active });
      case 'add': return set({ invert: false });
      case 'sub': return set({ invert: true });
      case 'min': panel.dataset.min = panel.dataset.min === '1' ? '' : '1'; last = ''; return paint();
      case 'ai': return window.__dravoSculptAsk && window.__dravoSculptAsk('ai');
      case 'back': return window.__dravoSculptAsk && window.__dravoSculptAsk('back');
    }
  }
  function onInput(e) {
    var i = e.target;
    if (i.dataset.act === 'sym') return set({ symmetryX: i.checked });
    var k = i.dataset.range;
    if (!k) return;
    var v = Number(i.value), lo = Number(i.min), hi = Number(i.max);
    i.style.setProperty('--p', Math.round(((v - lo) / (hi - lo)) * 100) + '%');
    var o = {}; o[k] = v;
    set(o);
  }

  // ---- keys: only while drawing (the Mesh Editor's own keys stay as they are otherwise) ----
  function typing(e) { var x = e.target; return x && (x.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName)) && x.type !== 'range' && x.type !== 'checkbox'; }
  document.addEventListener('keydown', function (e) {
    var s = state();
    if (!s || typing(e) || e.ctrlKey || e.metaKey) return;
    var k = e.key, hit = true;
    if (e.altKey && k === 'Alt') { if (s.active && !altHeld) { altHeld = true; altWas = s.invert; set({ invert: !s.invert }); } return; }
    if (k === 'q' || k === 'Q') set({ active: !s.active });
    else if (!s.active) hit = false;
    else if (/^[1-6]$/.test(k)) set({ brush: BRUSHES[Number(k) - 1] });
    else if (k === '[' || k === ']' || k === '{' || k === '}') {
      var up = k === ']' || k === '}';
      if (e.shiftKey || k === '{' || k === '}') set({ strength: Math.round(Math.max(0.05, Math.min(1, s.strength + (up ? 0.05 : -0.05))) * 100) / 100 });
      else set({ radius: Math.round(Math.max(0.02, Math.min(2, s.radius * (up ? 1.15 : 1 / 1.15))) * 1000) / 1000 });
    }
    else if (k === 'x' || k === 'X') set({ symmetryX: !s.symmetryX });
    else hit = false;
    if (hit) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('keyup', function (e) { if (e.key === 'Alt' && altHeld) { altHeld = false; set({ invert: !!altWas }); } }, true);
  window.addEventListener('blur', function () { if (altHeld) { altHeld = false; set({ invert: !!altWas }); } });

  // ---- the Mesh Editor's AI agent is Dravo AI here: its dock button opens Dravo's ----
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-dialog-id="dialog-ai-agent"]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (window.__dravoSculptAsk) window.__dravoSculptAsk('ai');
  }, true);

  window.addEventListener('dravo-sculpt-ready', function () {
    var a = document.getElementById('dialog-ai-agent');
    if (a) a.style.display = 'none';
    build();
  });
})();
