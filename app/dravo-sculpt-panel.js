/* SPDX-License-Identifier: Apache-2.0 */
/* Dravo Sculpt: the one panel over the Mesh Editor (devshell/sculpt/index.html; the bridge is app/dravo-sculpt-host.js).
   Dravo Sculpt is for decoration only — sculpting and painting a form; modelling is the Dravo model's and Dravo Factory's
   work, so the Mesh Editor's own menus, docks and windows are hidden (app/dravo-sculpt.css) and this panel is all there is:
     Yon (sculpt): six brushes, add / take away, size, strength, X symmetry, more detail
     Boya (paint): colours, brush / eraser / smudge, size, opacity, softness, X symmetry, paint it all
   plus the start shapes, Dravo AI and the way back to Dravo, and a small bar (name, undo, redo, frame).
   It drives the Mesh Editor's own controllers through window.__dravoSculpt.
   Keys (while drawing): 1–6 brush · [ ] size · Shift+[ ] strength · X symmetry · Q draw on/off · Alt (held) take away ·
   Tab sculpt ↔ paint · Ctrl+Z / Ctrl+Y undo / redo (the Mesh Editor's). */
(function () {
  'use strict';
  var root = document.documentElement;
  var W = {
    az: { nav: { select: 'Seç', move: 'Daşı', rotate: 'Fırlat', orbit: 'Ətrafında fırlan', pan: 'Sürüşdür' }, send3: '3DGEN-ə göndər', cm: 'sm', sculpt: 'Yon', paint: 'Boya', draw: 'Çək', on: 'AÇIQ', off: 'BAĞLI', drawHint: 'Bağlı olanda: kameranı fırladın və yaxınlaşdırın', add: 'Əlavə et', sub: 'Götür', size: 'Ölçü', strength: 'Güc', opacity: 'Şəffaflıq', soft: 'Sərtlik', sym: 'X simmetriya', detail: 'Detal artır', detailHint: 'Formanı daha çox üzə bölür: incə detal üçün', fill: 'Hamısını boya', start: 'Başla', ai: 'Dravo AI', back: 'Dravo-ya göndər', none: 'Səhnə boşdur: başlanğıc forma seçin və ya Dravo-dan obyekt göndərin (sağ klik › Dravo Sculpt-da yon).', undo: 'Geri al', redo: 'İrəli', frame: 'Formaya bax', base: 'Mesh Editor (Apache-2.0) əsasında', keys: '1–6 fırça · [ ] ölçü · Shift+[ ] güc · X simmetriya · Q çək · Alt götür · Tab yon/boya', tris: 'üçbucaq',
      brush: { clay: 'Gil', grab: 'Tut-çək', smooth: 'Hamarla', flatten: 'Düzlə', inflate: 'Şişir', pinch: 'Sıx' },
      tip: { clay: 'Səthə gil qatı qoyur (Götür: oyur)', grab: 'Bir hissəni tutub dartır: burun, çənə, buynuz, əl-ayaq', smooth: 'Kələ-kötürlüyü yumşaldır, tikişləri hamarlayır', flatten: 'Səthi müstəviyə çəkir: yanaq, alın, kəsik', inflate: 'Həcmi şişirir (Götür: kiçildir)', pinch: 'Qırış və kənarı itiləşdirir: dodaq, göz qapağı' },
      pmode: { brush: 'Fırça', eraser: 'Pozan', smudge: 'Yaxma' },
      shapes: { sculpt_sphere: 'Gil kürə', head_bust: 'Baş', humanoid: 'Fiqur', chibi: 'Cizgi fiqur', quadruped: 'Heyvan', creature: 'Məxluq' } },
    en: { nav: { select: 'Select', move: 'Move', rotate: 'Rotate', orbit: 'Orbit', pan: 'Pan' }, send3: 'Send to 3DGEN', cm: 'cm', sculpt: 'Sculpt', paint: 'Paint', draw: 'Draw', on: 'ON', off: 'OFF', drawHint: 'Off: orbit and zoom the camera', add: 'Add', sub: 'Take away', size: 'Size', strength: 'Strength', opacity: 'Opacity', soft: 'Hardness', sym: 'X symmetry', detail: 'More detail', detailHint: 'Splits the form into more faces, for fine detail', fill: 'Paint it all', start: 'Start', ai: 'Dravo AI', back: 'Send to Dravo', none: 'The scene is empty: pick a start shape or send an object from Dravo (right-click › Dravo Sculpt).', undo: 'Undo', redo: 'Redo', frame: 'Frame the form', base: 'Built on Mesh Editor (Apache-2.0)', keys: '1–6 brush · [ ] size · Shift+[ ] strength · X symmetry · Q draw · Alt take away · Tab sculpt/paint', tris: 'triangles',
      brush: { clay: 'Clay', grab: 'Grab', smooth: 'Smooth', flatten: 'Flatten', inflate: 'Inflate', pinch: 'Pinch' },
      tip: { clay: 'Lays a strip of clay (Take away: carves)', grab: 'Pulls a region: nose, jaw, horns, limbs', smooth: 'Relaxes bumps and seams', flatten: 'Planes the surface: cheeks, brow, cuts', inflate: 'Swells the volume (Take away: shrinks)', pinch: 'Sharpens creases and edges: lips, eyelids' },
      pmode: { brush: 'Brush', eraser: 'Eraser', smudge: 'Smudge' },
      shapes: { sculpt_sphere: 'Clay sphere', head_bust: 'Head', humanoid: 'Figure', chibi: 'Cartoon', quadruped: 'Animal', creature: 'Creature' } },
    ru: { nav: { select: 'Выбор', move: 'Переместить', rotate: 'Повернуть', orbit: 'Орбита', pan: 'Панорама' }, send3: 'Отправить в 3DGEN', cm: 'см', sculpt: 'Лепка', paint: 'Краска', draw: 'Рисовать', on: 'ВКЛ', off: 'ВЫКЛ', drawHint: 'Выкл: вращение и зум камеры', add: 'Добавить', sub: 'Убрать', size: 'Размер', strength: 'Сила', opacity: 'Непрозрачность', soft: 'Жёсткость', sym: 'Симметрия X', detail: 'Больше деталей', detailHint: 'Делит форму на больше граней', fill: 'Залить всё', start: 'Начать', ai: 'Dravo AI', back: 'Отправить в Dravo', none: 'Сцена пуста: выберите форму или отправьте объект из Dravo.', undo: 'Отменить', redo: 'Повторить', frame: 'Показать форму', base: 'На основе Mesh Editor (Apache-2.0)', keys: '1–6 кисть · [ ] размер · Shift+[ ] сила · X симметрия · Q рисовать · Alt убрать · Tab лепка/краска', tris: 'треуг.',
      brush: { clay: 'Глина', grab: 'Захват', smooth: 'Сгладить', flatten: 'Выровнять', inflate: 'Надуть', pinch: 'Сжать' },
      tip: { clay: 'Кладёт слой глины (Убрать: вырезает)', grab: 'Тянет область: нос, челюсть, рога', smooth: 'Сглаживает неровности', flatten: 'Выравнивает поверхность', inflate: 'Раздувает объём', pinch: 'Заостряет складки и края' },
      pmode: { brush: 'Кисть', eraser: 'Ластик', smudge: 'Размазать' },
      shapes: { sculpt_sphere: 'Шар глины', head_bust: 'Голова', humanoid: 'Фигура', chibi: 'Мульт', quadruped: 'Животное', creature: 'Существо' } },
    fa: { nav: { select: 'انتخاب', move: 'جابه‌جایی', rotate: 'چرخش', orbit: 'گردش دوربین', pan: 'جابه‌جایی دید' }, send3: 'ارسال به 3DGEN', cm: 'cm', sculpt: 'تراش', paint: 'رنگ', draw: 'ترسیم', on: 'روشن', off: 'خاموش', drawHint: 'خاموش: چرخش و بزرگ‌نمایی دوربین', add: 'افزودن', sub: 'برداشتن', size: 'اندازه', strength: 'قدرت', opacity: 'کدری', soft: 'سختی', sym: 'تقارن X', detail: 'جزئیات بیشتر', detailHint: 'شکل را به وجه‌های بیشتر تقسیم می‌کند', fill: 'رنگ کردن همه', start: 'شروع', ai: 'Dravo AI', back: 'ارسال به Dravo', none: 'صحنه خالی است: یک شکل آغازین انتخاب کنید یا از Dravo بفرستید.', undo: 'واگرد', redo: 'ازنو', frame: 'نمایش شکل', base: 'بر پایهٔ Mesh Editor (Apache-2.0)', keys: '۱–۶ قلم · [ ] اندازه · Shift+[ ] قدرت · X تقارن · Q ترسیم · Alt برداشتن · Tab تراش/رنگ', tris: 'مثلث',
      brush: { clay: 'گل', grab: 'کشیدن', smooth: 'نرم کردن', flatten: 'صاف کردن', inflate: 'باد کردن', pinch: 'فشردن' },
      tip: { clay: 'لایهٔ گل می‌گذارد', grab: 'بخشی را می‌کشد', smooth: 'ناهمواری را نرم می‌کند', flatten: 'سطح را صاف می‌کند', inflate: 'حجم را باد می‌کند', pinch: 'لبه‌ها را تیز می‌کند' },
      pmode: { brush: 'قلم', eraser: 'پاک‌کن', smudge: 'مالیدن' },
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
  var PMODES = ['brush', 'eraser', 'smudge'];
  var PICON = { brush: 'brush', eraser: 'eraser', smudge: 'droplet-half' };
  var COLOURS = ['#f4efe6', '#d1c2b3', '#e9c2a6', '#c68863', '#8a5a3b', '#3b2a22', '#e0503f', '#f2a13b', '#f4d35e', '#6bb36b', '#2f7de1', '#7b5cd6', '#e96fa6', '#7d8590', '#1f2328'];
  var SHAPES = ['sculpt_sphere', 'head_bust', 'humanoid', 'chibi', 'quadruped', 'creature'];
  var SHAPE_ICON = { sculpt_sphere: 'circle-fill', head_bust: 'person-bounding-box', humanoid: 'person-standing', chibi: 'emoji-smile', quadruped: 'piggy-bank', creature: 'bug' };

  var S = function () { return window.__dravoSculpt; };
  var panel, bar, last = '', lastBar = '', lastN = -1, altHeld = false, altWas = null, busy = false;

  function svc() { var e = document.getElementById('dv-sculpt'); return e && e.service; }
  function state() { try { return window.__dravoSculptState ? window.__dravoSculptState() : null; } catch (e) { return null; } }
  function set(o) { return S().call('set_brush', o).then(paint, function (e) { console.warn('Dravo Sculpt:', e); }); }
  function list() { var s = svc(); return s && s.importedMeshes ? s.importedMeshes.filter(function (m) { return m && !(m.isDisposed && m.isDisposed()) && m.getTotalVertices && m.getTotalVertices(); }) : []; }
  function tris() { return list().reduce(function (n, m) { return n + Math.round((m.getTotalIndices ? m.getTotalIndices() : 0) / 3); }, 0); }
  function fmtSize(r) { return r < 1 ? Math.round(r * 100) + ' ' + t().cm : (Math.round(r * 100) / 100) + ' m'; }
  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function build() {
    panel = el('aside', 'dv-sc-panel');
    panel.setAttribute('aria-label', 'Dravo Sculpt');
    bar = el('div', 'dv-sc-bar');
    document.body.appendChild(bar);
    document.body.appendChild(panel);
    panel.addEventListener('click', onClick);
    panel.addEventListener('input', onInput);
    bar.addEventListener('click', onClick);
    window.addEventListener('dravo-sculpt-lang', function () { last = ''; lastBar = ''; paint(); });
    window.addEventListener('dravo-sculpt-brush', paint);
    setInterval(paint, 400);   // the AI changes it too
    paint();
  }

  // the hand with the brushes put down: picked here, done by the host (nav)
  var NAVS = ['select', 'rotate', 'move', 'orbit', 'pan'];
  var NAVICON = { select: 'cursor', rotate: 'arrow-repeat', move: 'arrows-move', orbit: 'globe2', pan: 'hand-index' };
  var NAVKEY = { select: 'V', rotate: 'R', move: 'G', orbit: 'O', pan: 'H' };
  function setNav(k) { return S().call('nav', { mode: k }).then(function () { lastBar = ''; last = ''; paint(); }); }
  function paintBar() {
    var w = t(), m = list(), n = tris();
    var name = m.length === 1 ? m[0].name : m.length ? m.length + ' ×' : '';
    var st = state(), nav = st && !(st.tool === 'paint' ? st.paint && st.paint.active : st.sculpt.active) ? st.nav : '';
    var key = JSON.stringify([root.lang, name, n, nav]);
    if (key === lastBar) return;
    lastBar = key;
    bar.innerHTML = '<img src="/@dravo/mark.svg" alt=""><b>Dravo <span>Sculpt</span></b>'
      + (name ? '<em title="' + esc(name) + '">' + esc(name) + '</em><small>' + n.toLocaleString() + ' ' + w.tris + '</small>' : '')
      + '<i class="dv-sc-sep"></i>'
      + '<button type="button" data-act="undo" title="' + w.undo + ' (Ctrl+Z)"><i class="bi bi-arrow-counterclockwise"></i></button>'
      + '<button type="button" data-act="redo" title="' + w.redo + ' (Ctrl+Y)"><i class="bi bi-arrow-clockwise"></i></button>'
      + '<i class="dv-sc-sep"></i>'
      + NAVS.map(function (k) { return '<button type="button" data-nav="' + k + '" class="' + (nav === k ? 'is-on' : '') + '" aria-pressed="' + (nav === k) + '" title="' + w.nav[k] + ' (' + NAVKEY[k] + ')"><i class="bi bi-' + NAVICON[k] + '"></i></button>'; }).join('')
      + '<button type="button" data-act="frame" title="' + w.frame + ' (F)"><i class="bi bi-bullseye"></i></button>'
      + '<i class="dv-sc-sep"></i>'
      + '<button type="button" class="dv-sc-send" data-act="back" title="' + w.send3 + '"><i class="bi bi-send"></i><span>3DGEN</span></button>';
  }

  function paint() {
    if (!panel) return;
    paintBar();
    var s = state(), w = t(), n = list().length;
    var key = JSON.stringify([s, root.lang, n, busy]);
    if (key === last) return;
    var focused = document.activeElement && panel.contains(document.activeElement) && document.activeElement.type === 'range';
    last = key;
    if (focused) return;   // a slider being dragged keeps its element (its value is already there)
    if (!s) { panel.innerHTML = '<p class="dv-sc-note">…</p>'; return; }
    var tool = s.tool, p = s.paint, b = s.sculpt, on = tool === 'paint' ? p.active : b.active;
    var h = '<div class="dv-sc-tabs" role="tablist">'
      + tab('sculpt', 'bi-brush', w.sculpt, tool) + tab('paint', 'bi-palette', w.paint, tool)
      + '<button type="button" class="dv-sc-draw' + (on ? ' is-on' : '') + '" data-act="draw" title="' + w.drawHint + ' (Q)">' + w.draw + ': <span>' + (on ? w.on : w.off) + '</span></button></div>';
    if (!n) {
      h += '<p class="dv-sc-note">' + w.none + '</p>';
    } else if (tool === 'sculpt') {
      h += '<div class="dv-sc-brushes" role="radiogroup">';
      BRUSHES.forEach(function (k, i) {
        h += '<button type="button" role="radio" aria-checked="' + (b.brush === k) + '" class="dv-sc-brush' + (b.brush === k ? ' is-on' : '') + '" data-brush="' + k + '" title="' + w.tip[k] + ' (' + (i + 1) + ')">'
          + '<svg viewBox="0 0 64 44" aria-hidden="true">' + ART[k] + '</svg><span>' + w.brush[k] + '</span><kbd>' + (i + 1) + '</kbd></button>';
      });
      h += '</div>';
      h += '<div class="dv-sc-seg" role="group"><button type="button" data-act="add" class="' + (!b.invert ? 'is-on' : '') + '"><i class="bi bi-plus-lg"></i>' + w.add + '</button>'
        + '<button type="button" data-act="sub" class="' + (b.invert ? 'is-on is-sub' : '') + '"><i class="bi bi-dash-lg"></i>' + w.sub + ' <kbd>Alt</kbd></button></div>';
      h += slider('radius', w.size, b.radius, 0.02, 2, 0.01, fmtSize(b.radius), '[ ]');
      h += slider('strength', w.strength, b.strength, 0.05, 1, 0.01, Math.round(b.strength * 100) + '%', 'Shift+[ ]');
      h += '<div class="dv-sc-row">' + sym(b.symmetryX, w) + '<button type="button" class="dv-sc-mini" data-act="detail" title="' + w.detailHint + '"' + (busy ? ' disabled' : '') + '><i class="bi bi-grid-3x3"></i>' + w.detail + '</button></div>';
    } else {
      h += '<div class="dv-sc-colours">';
      COLOURS.forEach(function (c) { h += '<button type="button" data-colour="' + c + '" style="--c:' + c + '" class="' + (p.color.toLowerCase() === c ? 'is-on' : '') + '" title="' + c + '"></button>'; });
      h += '<label class="dv-sc-pick" title="' + p.color + '" style="--c:' + p.color + '"><input type="color" data-act="colour" value="' + p.color + '"><i class="bi bi-eyedropper"></i></label></div>';
      h += '<div class="dv-sc-seg dv-sc-seg3" role="group">';
      PMODES.forEach(function (k) { h += '<button type="button" data-pmode="' + k + '" class="' + (p.mode === k ? 'is-on' : '') + '"><i class="bi bi-' + PICON[k] + '"></i>' + w.pmode[k] + '</button>'; });
      h += '</div>';
      h += slider('pradius', w.size, p.radius, 0.01, 1, 0.005, fmtSize(p.radius), '[ ]');
      h += slider('opacity', w.opacity, p.opacity, 0.05, 1, 0.01, Math.round(p.opacity * 100) + '%', 'Shift+[ ]');
      h += slider('hardness', w.soft, p.hardness, 0, 1, 0.01, Math.round(p.hardness * 100) + '%', '');
      h += '<div class="dv-sc-row">' + sym(p.symmetryX, w) + '<button type="button" class="dv-sc-mini" data-act="fill"' + (busy ? ' disabled' : '') + '><i class="bi bi-paint-bucket"></i>' + w.fill + '</button></div>';
    }
    h += '<details class="dv-sc-start"' + (n ? '' : ' open') + '><summary>' + w.start + '</summary><div class="dv-sc-shapes">';
    SHAPES.forEach(function (k) { h += '<button type="button" data-shape="' + k + '"' + (busy ? ' disabled' : '') + '><i class="bi bi-' + SHAPE_ICON[k] + '"></i>' + w.shapes[k] + '</button>'; });
    h += '</div></details>';
    h += '<p class="dv-sc-keys">' + w.keys + '</p>';
    h += '<footer class="dv-sc-foot"><button type="button" data-act="ai" class="dv-sc-ai"><i class="bi bi-stars"></i>' + w.ai + '</button>'
      + '<button type="button" data-act="back" class="dv-sc-back"' + (n ? '' : ' disabled') + '><i class="bi bi-box-arrow-in-left"></i>' + w.back + '</button></footer>';
    h += '<p class="dv-sc-credit">' + w.base + '</p>';
    // the start shapes stay open on an empty scene and fold away once there is a form (unless the user opened them again)
    var keepOpen = panel.querySelector('.dv-sc-start');
    var wasOpen = keepOpen && !!lastN === !!n ? keepOpen.open : null;
    lastN = n;
    panel.innerHTML = h;
    if (wasOpen !== null) panel.querySelector('.dv-sc-start').open = wasOpen;
    root.classList.toggle('dv-sc-drawing', !!on);
  }
  function tab(k, icon, label, tool) {
    return '<button type="button" role="tab" aria-selected="' + (tool === k) + '" data-tool="' + k + '" class="dv-sc-tab' + (tool === k ? ' is-on' : '') + '" title="' + label + ' (Tab)"><i class="bi ' + icon + '"></i>' + label + '</button>';
  }
  function sym(on, w) { return '<label class="dv-sc-chk"><input type="checkbox" data-act="sym"' + (on ? ' checked' : '') + '><span class="dv-sc-sw"></span>' + w.sym + ' <kbd>X</kbd></label>'; }
  function slider(k, label, v, lo, hi, step, shown, keys) {
    var pct = Math.round(((v - lo) / (hi - lo)) * 100);
    return '<label class="dv-sc-range"><span class="dv-sc-rl">' + label + (keys ? ' <kbd>' + keys + '</kbd>' : '') + '<output data-out="' + k + '">' + shown + '</output></span>'
      + '<input type="range" data-range="' + k + '" min="' + lo + '" max="' + hi + '" step="' + step + '" value="' + v + '" style="--p:' + pct + '%"></label>';
  }

  function work(fn) {
    busy = true; paint();
    return Promise.resolve().then(fn).catch(function (x) { console.warn('Dravo Sculpt:', x); }).then(function () { busy = false; last = ''; paint(); });
  }
  function target() { var s = svc(), m = s && s.selectedMesh; return (m && m.name) || (list()[0] && list()[0].name) || ''; }
  function onClick(e) {
    var b = e.target.closest('button');
    if (!b || b.disabled) return;
    var s = state();
    if (b.dataset.nav) return setNav(b.dataset.nav);
    if (b.dataset.tool) return set({ tool: b.dataset.tool });
    if (b.dataset.brush) return set({ tool: 'sculpt', brush: b.dataset.brush, active: true });
    if (b.dataset.pmode) return set({ tool: 'paint', paintMode: b.dataset.pmode, active: true });
    if (b.dataset.colour) return set({ tool: 'paint', color: b.dataset.colour, active: true });
    if (b.dataset.shape) {
      var kind = b.dataset.shape;
      return work(function () {
        return S().call('tool', { name: 'modeler_spawn_base_mesh', args: { type: kind, materialStyle: 'clay', style: 'organic' } })
          .then(function () { return S().call('frame'); }).then(function () { return set({ tool: 'sculpt', active: true }); });
      });
    }
    switch (b.dataset.act) {
      case 'draw': return set({ active: !(s.tool === 'paint' ? s.paint.active : s.sculpt.active) });
      case 'add': return set({ invert: false });
      case 'sub': return set({ invert: true });
      case 'detail': return work(function () { return S().call('tool', { name: 'modeler_subdivide_mesh', args: { meshName: target(), iterations: 1 } }); });
      case 'fill': return work(function () { return S().call('tool', { name: 'modeler_paint_texture', args: { action: 'fill', targetMesh: target(), color: s.paint.color, opacity: s.paint.opacity } }); });
      case 'undo': return S().call('undo');
      case 'redo': return S().call('redo');
      case 'frame': return S().call('frame');
      case 'ai': return window.__dravoSculptAsk && window.__dravoSculptAsk('ai');
      case 'back': return window.__dravoSculptAsk && window.__dravoSculptAsk('back');
    }
  }
  var KEY = { radius: 'radius', strength: 'strength', pradius: 'paintRadius', opacity: 'opacity', hardness: 'hardness' };
  function onInput(e) {
    var i = e.target;
    if (i.dataset.act === 'sym') return set({ symmetryX: i.checked });
    if (i.dataset.act === 'colour') return set({ tool: 'paint', color: i.value, active: true });
    var k = i.dataset.range;
    if (!k) return;
    var v = Number(i.value), lo = Number(i.min), hi = Number(i.max);
    i.style.setProperty('--p', Math.round(((v - lo) / (hi - lo)) * 100) + '%');
    var out = panel.querySelector('[data-out="' + k + '"]');
    if (out) out.textContent = /radius/.test(k) ? fmtSize(v) : Math.round(v * 100) + '%';
    var o = {}; o[KEY[k]] = v;
    set(o);
  }

  // ---- keys: only while drawing (the Mesh Editor's own keys stay as they are otherwise) ----
  function typing(e) { var x = e.target; return x && (x.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName)) && x.type !== 'range' && x.type !== 'checkbox' && x.type !== 'color'; }
  document.addEventListener('keydown', function (e) {
    var s = state();
    if (!s || typing(e) || e.ctrlKey || e.metaKey) return;
    var k = e.key, hit = true, paintOn = s.tool === 'paint', cur = paintOn ? s.paint : s.sculpt;
    if (k === 'Alt') { if (cur.active && !paintOn && !altHeld) { altHeld = true; altWas = s.sculpt.invert; set({ invert: !s.sculpt.invert }); } e.preventDefault(); return; }
    if (k === 'q' || k === 'Q') set({ active: !cur.active });
    else if (k === 'Tab') set({ tool: paintOn ? 'sculpt' : 'paint' });
    else if (k === 'f' || k === 'F') S().call('frame');
    else if (!e.altKey && !e.shiftKey && /^[vrgoh]$/i.test(k)) setNav({ v: 'select', r: 'rotate', g: 'move', o: 'orbit', h: 'pan' }[k.toLowerCase()]);
    else if (!cur.active) hit = false;
    else if (/^[1-6]$/.test(k) && !paintOn) set({ brush: BRUSHES[Number(k) - 1] });
    else if (/^[1-3]$/.test(k) && paintOn) set({ paintMode: PMODES[Number(k) - 1] });
    else if (k === '[' || k === ']' || k === '{' || k === '}') {
      var up = k === ']' || k === '}', strong = e.shiftKey || k === '{' || k === '}';
      if (strong) { var a = paintOn ? 'opacity' : 'strength', o1 = {}; o1[a] = Math.round(Math.max(0.05, Math.min(1, cur[a] + (up ? 0.05 : -0.05))) * 100) / 100; set(o1); }
      else { var o2 = {}; o2[paintOn ? 'paintRadius' : 'radius'] = Math.round(Math.max(0.01, Math.min(2, cur.radius * (up ? 1.15 : 1 / 1.15))) * 1000) / 1000; set(o2); }
    }
    else if (k === 'x' || k === 'X') set({ symmetryX: !cur.symmetryX });
    else hit = false;
    if (hit) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener('keyup', function (e) { if (e.key === 'Alt' && altHeld) { altHeld = false; set({ invert: !!altWas }); } }, true);
  window.addEventListener('blur', function () { if (altHeld) { altHeld = false; set({ invert: !!altWas }); } });

  window.addEventListener('dravo-sculpt-ready', build);
})();
