/* SketchGen — Tabler Icons bridge, Left 2-Column Modeling Tool Rail, & Universal Tabbed Panels */
(function () {
  const BI_TO_TI = {
    'bi-app': 'ti-square-rounded',
    'bi-arrow-90deg-up': 'ti-corner-up-left',
    'bi-arrow-clockwise': 'ti-rotate-clockwise',
    'bi-arrow-counterclockwise': 'ti-arrow-back-up',
    'bi-arrow-down-right-square': 'ti-square-arrow-down',
    'bi-arrow-left-right': 'ti-arrows-left-right',
    'bi-arrow-repeat': 'ti-refresh',
    'bi-arrows-angle-expand': 'ti-arrows-maximize',
    'bi-arrows-fullscreen': 'ti-maximize',
    'bi-arrows-move': 'ti-arrows-move',
    'bi-arrow-up-left': 'ti-arrow-up-left',
    'bi-arrow-up-right': 'ti-arrow-up-right',
    'bi-arrow-up-right-square': 'ti-external-link',
    'bi-aspect-ratio': 'ti-aspect-ratio',
    'bi-badge-3d': 'ti-cube-3d-sphere',
    'bi-balloon': 'ti-balloon',
    'bi-bezier': 'ti-vector-bezier',
    'bi-bezier2': 'ti-vector-bezier-2',
    'bi-bookmark-plus': 'ti-bookmark-plus',
    'bi-border-inner': 'ti-border-inner',
    'bi-bounding-box': 'ti-box',
    'bi-bounding-box-circles': 'ti-box-model-2',
    'bi-box': 'ti-cube',
    'bi-box-arrow-in-down': 'ti-download',
    'bi-box-arrow-in-down-right': 'ti-file-import',
    'bi-box-arrow-left': 'ti-logout',
    'bi-box-arrow-up': 'ti-upload',
    'bi-box-arrow-up-right': 'ti-file-export',
    'bi-boxes': 'ti-packages',
    'bi-camera': 'ti-camera',
    'bi-camera-reels': 'ti-video',
    'bi-card-text': 'ti-file-text',
    'bi-caret-down-fill': 'ti-chevron-down',
    'bi-chat-left-text': 'ti-message-2',
    'bi-check2-circle': 'ti-circle-check',
    'bi-check-lg': 'ti-check',
    'bi-chevron-left': 'ti-chevron-left',
    'bi-chevron-right': 'ti-chevron-right',
    'bi-circle': 'ti-circle',
    'bi-circle-half': 'ti-contrast',
    'bi-clipboard-plus': 'ti-clipboard-plus',
    'bi-collection': 'ti-stack-2',
    'bi-columns-gap': 'ti-layout-grid',
    'bi-compass': 'ti-compass',
    'bi-controller': 'ti-device-gamepad-2',
    'bi-copy': 'ti-copy',
    'bi-crop': 'ti-crop',
    'bi-crosshair': 'ti-crosshair',
    'bi-cup': 'ti-cup',
    'bi-cursor': 'ti-pointer',
    'bi-diagram-3': 'ti-hierarchy-2',
    'bi-distribute-horizontal': 'ti-layout-distribute-horizontal',
    'bi-distribute-vertical': 'ti-layout-distribute-vertical',
    'bi-download': 'ti-download',
    'bi-eraser': 'ti-eraser',
    'bi-eye': 'ti-eye',
    'bi-eye-slash': 'ti-eye-off',
    'bi-file-earmark-arrow-down': 'ti-file-download',
    'bi-file-earmark-plus': 'ti-file-plus',
    'bi-folder2-open': 'ti-folder-open',
    'bi-fonts': 'ti-typography',
    'bi-fullscreen': 'ti-maximize',
    'bi-fullscreen-exit': 'ti-minimize',
    'bi-gear': 'ti-settings',
    'bi-globe2': 'ti-world',
    'bi-grid': 'ti-grid-dots',
    'bi-grid-1x2': 'ti-layout-rows',
    'bi-grid-3x2-gap': 'ti-layout-grid',
    'bi-grid-3x3': 'ti-grid-3x3',
    'bi-grid-3x3-gap': 'ti-grid-dots',
    'bi-hand-index': 'ti-hand-finger',
    'bi-hexagon': 'ti-hexagon',
    'bi-image': 'ti-photo',
    'bi-info-circle': 'ti-info-circle',
    'bi-lamp': 'ti-lamp',
    'bi-layout-sidebar': 'ti-layout-sidebar',
    'bi-layout-sidebar-inset': 'ti-layout-sidebar-left-collapse',
    'bi-layout-sidebar-inset-reverse': 'ti-layout-sidebar-right-collapse',
    'bi-layout-split': 'ti-layout-columns',
    'bi-layout-text-window': 'ti-layout-sidebar',
    'bi-layout-text-window-reverse': 'ti-layout-sidebar-right',
    'bi-layout-three-columns': 'ti-columns-3',
    'bi-lightbulb': 'ti-bulb',
    'bi-lightning-charge': 'ti-bolt',
    'bi-lock': 'ti-lock',
    'bi-unlock': 'ti-lock-open',
    'bi-magic': 'ti-wand',
    'bi-moon': 'ti-moon',
    'bi-mouse': 'ti-mouse',
    'bi-paint-bucket': 'ti-bucket-droplet',
    'bi-palette': 'ti-palette',
    'bi-pencil': 'ti-pencil',
    'bi-pencil-square': 'ti-edit',
    'bi-person-check': 'ti-user-check',
    'bi-pie-chart': 'ti-chart-pie',
    'bi-pin': 'ti-pin',
    'bi-pin-angle': 'ti-pin',
    'bi-play-fill': 'ti-player-play',
    'bi-plus': 'ti-plus',
    'bi-plus-lg': 'ti-plus',
    'bi-question-circle': 'ti-help-circle',
    'bi-record-circle': 'ti-circle-dot',
    'bi-rulers': 'ti-ruler-2',
    'bi-save': 'ti-device-floppy',
    'bi-scissors': 'ti-scissors',
    'bi-search': 'ti-search',
    'bi-shapes': 'ti-category',
    'bi-signpost-2': 'ti-sign-right',
    'bi-slash-circle': 'ti-ban',
    'bi-slash-lg': 'ti-line',
    'bi-square': 'ti-square',
    'bi-sun': 'ti-sun',
    'bi-text-wrap': 'ti-text-wrap',
    'bi-three-dots': 'ti-dots',
    'bi-tools': 'ti-tools',
    'bi-trash': 'ti-trash',
    'bi-tree': 'ti-trees',
    'bi-triangle': 'ti-triangle',
    'bi-union': 'ti-layers-union',
    'bi-vector-pen': 'ti-vector-bezier',
    'bi-volume-up': 'ti-volume',
    'bi-window': 'ti-app-window',
    'bi-window-desktop': 'ti-device-desktop',
    'bi-window-split': 'ti-layout-columns',
    'bi-x-lg': 'ti-x',
    'bi-x-square': 'ti-square-x',
    'bi-zoom-in': 'ti-zoom-in',
    'bi-zoom-out': 'ti-zoom-out',
  };

  const ICON_BASE = '/assets/dravo-icons';

  const TOOL_TO_SVG = {
    select: 'select',
    line: 'line',
    rect: 'rectangle',
    circle: 'circle',
    polygon: 'polygon',
    arc: 'arc',
    arcc: 'arc-center',
    curve: 'curve',
    freehand: 'freehand',
    shapes: 'shapes',
    push: 'push-pull',
    follow: 'follow-me',
    paint: 'paint-bucket',
    offset: 'offset',
    divide: 'divide',
    loopcut: 'loop-cut',
    faceangle: 'face-angle',
    move: 'move',
    rotate: 'rotate',
    scale: 'scale',
    erase: 'eraser',
    tape: 'tape-measure',
    protractor: 'protractor',
    dim: 'dimension',
    leader: 'leader-text',
    orbit: 'orbit',
    pan: 'pan',
    zoom: 'zoom-in',
    section: 'section-plane',
    sectionbox: 'section-box',
  };

  const ACT_TO_SVG = {
    new: 'new-file',
    open: 'open',
    save: 'save',
    saveas: 'save-as',
    close: 'close',
    import: 'import',
    'import-sketch': 'sketch-photo',
    undo: 'undo',
    redo: 'redo',
    copy: 'copy',
    paste: 'paste',
    extents: 'zoom-extents',
    text3d: 'text-3d',
    'picture-solid': 'picture-solid',
    vase: 'vase',
    'picture-frame': 'picture-frame',
    'grid-bin': 'grid-bin',
    inflate: 'inflate',
    component: 'component',
    group: 'group',
    furnish: 'furnish',
    explode: 'explode',
    'scale-by': 'scale-by',
    'scale-each': 'scale-each',
    'scatter-copies': 'scatter',
    'game-set': 'game-set',
    wrap: 'wrap',
  };

  const MENU_TEXT_TO_SVG = {
    export: 'export',
    model: 'model-info',
    more: 'more',
    views: 'camera',
    'arc methods': 'arc',
    grow: 'grow',
    solids: 'solid-tools',
  };

  function makeSvgIcon(name) {
    const s = document.createElement('span');
    s.className = 'sg-ico';
    s.dataset.sgIcon = name;
    s.setAttribute('aria-hidden', 'true');
    s.style.setProperty('--ico-mb', `url("${ICON_BASE}/monochrome-black/${name}.svg")`);
    s.style.setProperty('--ico-mw', `url("${ICON_BASE}/monochrome-white/${name}.svg")`);
    s.style.setProperty('--ico-ob', `url("${ICON_BASE}/orange-black/${name}.svg")`);
    s.style.setProperty('--ico-ow', `url("${ICON_BASE}/orange-white/${name}.svg")`);
    return s;
  }

  function replaceButtonIcon(btn, iconName) {
    if (!btn || !iconName) return;
    const existingSvg = btn.querySelector(':scope > .sg-ico');
    if (existingSvg) {
      if (existingSvg.dataset.sgIcon === iconName) return;
      existingSvg.replaceWith(makeSvgIcon(iconName));
      return;
    }
    const oldI = btn.querySelector(':scope > i.ti, :scope > i.bi');
    if (oldI) {
      oldI.replaceWith(makeSvgIcon(iconName));
    }
  }

  function applyCustomIcons(root) {
    if (!root || root.nodeType !== 1) return;
    const visitBtn = (el) => {
      if (el.dataset?.tool && TOOL_TO_SVG[el.dataset.tool]) {
        replaceButtonIcon(el, TOOL_TO_SVG[el.dataset.tool]);
        return;
      }
      if (el.dataset?.act && ACT_TO_SVG[el.dataset.act]) {
        replaceButtonIcon(el, ACT_TO_SVG[el.dataset.act]);
        return;
      }
      if (el.tagName === 'SUMMARY' && el.classList.contains('mc-tool')) {
        const label = (el.textContent || '').trim().toLowerCase();
        const mapped = MENU_TEXT_TO_SVG[label];
        if (mapped) replaceButtonIcon(el, mapped);
        return;
      }
      if (el.classList.contains('sg-home-btn') || el.hasAttribute('data-dravo-home') || el.querySelector(':scope > i.ti-home')) {
        replaceButtonIcon(el, 'home');
        return;
      }
      if (el.classList.contains('sg-rt-toggle') || el.hasAttribute('data-dravo-realistic') || el.id === 'dravo-rt-btn') {
        replaceButtonIcon(el, 'realistic');
        return;
      }
      if (el.hasAttribute('data-ai-send')) {
        replaceButtonIcon(el, 'send');
        return;
      }
      if (el.hasAttribute('data-ai-close')) {
        replaceButtonIcon(el, 'close');
        return;
      }
    };
    if (root.matches?.('button, summary')) visitBtn(root);
    if (root.querySelectorAll) {
      root.querySelectorAll('button.mc-tool, summary.mc-tool, button[data-tool], button[data-act], .sg-home-btn, .sg-rt-toggle, [data-dravo-home], [data-dravo-realistic], [data-ai-send], [data-ai-close]').forEach(visitBtn);
      root.querySelectorAll('.sg-ai-head-title > i.ti-sparkles').forEach((ic) => ic.replaceWith(makeSvgIcon('dravo-ai')));
      // Also upgrade the Home button created by dravo-welcome.js and Realistic button by dravo-realistic.js
      root.querySelectorAll('header.app-bar button').forEach((b) => {
        if (b.querySelector(':scope > i.ti-home')) replaceButtonIcon(b, 'home');
        if (b.textContent?.toLowerCase().includes('realistik') && b.querySelector(':scope > i.ti-sparkles')) {
          replaceButtonIcon(b, 'realistic');
        }
      });
    }
  }

  function convertNode(el) {
    if (!el || el.nodeType !== 1) return;
    const cl = el.classList;
    if (cl && cl.contains('bi')) {
      for (const cls of Array.from(cl)) {
        if (cls.startsWith('bi-') && BI_TO_TI[cls]) {
          cl.remove('bi', cls);
          cl.add('ti', BI_TO_TI[cls]);
          break;
        }
      }
    }
    if (el.querySelectorAll) {
      el.querySelectorAll('.bi').forEach((child) => {
        for (const cls of Array.from(child.classList)) {
          if (cls.startsWith('bi-') && BI_TO_TI[cls]) {
            child.classList.remove('bi', cls);
            child.classList.add('ti', BI_TO_TI[cls]);
            break;
          }
        }
      });
    }
    applyCustomIcons(el);
  }

  /* 1. Split modeling tool groups:
   *    - Left 2-column Tool Rail (.sg-tool-rail): Draw & Organize
   *    - Bottom-Center Floating Dock (.sg-bottom-dock): Top 5 Modify tools + "More" popover + Dravo AI button
   */
  function buildLeftModelingRail() {
    const main = document.querySelector('main.mc');
    const toolbar = document.querySelector('.mc-tools');
    if (!main || !toolbar || main.querySelector('.sg-tool-rail')) return;

    const rail = document.createElement('nav');
    rail.className = 'sg-tool-rail';
    rail.setAttribute('aria-label', 'Draw & Organize tools');

    const RAIL_GROUPS = new Set(['draw', 'organize']);
    const groups = Array.from(toolbar.querySelectorAll(':scope > .mc-tool-group'));
    let modifyGroup = null;

    for (const grp of groups) {
      grp.querySelectorAll('.mc-tool').forEach((btn) => {
        if (!btn.getAttribute('title')) {
          const txt = (btn.textContent || '').trim();
          if (txt) btn.setAttribute('title', txt);
        }
      });
      const label = (grp.getAttribute('aria-label') || '').trim().toLowerCase();
      if (RAIL_GROUPS.has(label)) {
        rail.appendChild(grp);
      } else if (label === 'modify') {
        modifyGroup = grp;
      }
    }

    if (rail.children.length > 0) {
      // 3rd Section in Left Sidebar: VIEW / CAMERA (Orbit, Pan, Zoom, Extents, Camera Back History + 3 Standard Views: Top, Front, Iso)
      const viewGroup = document.createElement('div');
      viewGroup.className = 'mc-tool-group sg-view-group';
      viewGroup.setAttribute('role', 'group');
      viewGroup.setAttribute('aria-label', 'View');

      const vLabel = document.createElement('span');
      vLabel.className = 'mc-tool-label';
      vLabel.textContent = 'View';

      const vRow = document.createElement('div');
      vRow.className = 'mc-tool-row';

      const makeRailBtn = (iconName, title, onClick, toolId = null, shortLabel = null) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mc-tool';
        b.title = title;
        b.setAttribute('aria-label', title);
        if (toolId) b.dataset.tool = toolId;
        b.appendChild(makeSvgIcon(iconName));
        const sp = document.createElement('span');
        sp.textContent = shortLabel || title.replace(/\s*\([^)]*\)$/, '');
        b.appendChild(sp);
        b.addEventListener('click', onClick);
        return b;
      };

      // Camera History stack (SketchUp Previous View)
      const camHistory = [];
      let restoringCam = false;
      const snapCam = () => {
        const cam = window.modelcraft?.cam;
        if (!cam || !cam.eye || !cam.target) return null;
        return { eye: cam.eye.slice(), target: cam.target.slice(), up: cam.up ? cam.up.slice() : [0, 0, 1], persp: cam.persp };
      };
      const sameCam = (a, b) =>
        a && b &&
        Math.hypot(a.eye[0] - b.eye[0], a.eye[1] - b.eye[1], a.eye[2] - b.eye[2]) < 1e-3 &&
        Math.hypot(a.target[0] - b.target[0], a.target[1] - b.target[1], a.target[2] - b.target[2]) < 1e-3;

      const recordCam = () => {
        if (restoringCam) return;
        const cur = snapCam();
        if (!cur) return;
        const last = camHistory[camHistory.length - 1];
        if (!sameCam(cur, last)) {
          camHistory.push(cur);
          if (camHistory.length > 25) camHistory.shift();
        }
      };

      // Record camera whenever user finishes dragging/wheeling or switches standard views
      setTimeout(() => {
        recordCam();
        const over = window.modelcraft?.ui?.over;
        if (over) {
          over.addEventListener('pointerup', () => setTimeout(recordCam, 80));
          let wheelT = 0;
          over.addEventListener('wheel', () => {
            clearTimeout(wheelT);
            wheelT = setTimeout(recordCam, 250);
          }, { passive: true });
        }
      }, 600);

      const triggerView = (viewName) => {
        recordCam();
        const mc = window.modelcraft;
        if (!mc?.cam) return;
        const bb = mc.model?.bbox?.();
        if (mc.cam.standard) {
          mc.cam.standard(viewName, bb);
        } else {
          const btn = document.querySelector(`[data-view="${viewName}"]`);
          if (btn) btn.click();
        }
        mc.view?.invalidate?.();
        setTimeout(recordCam, 50);
      };

      const btnOrbit = makeRailBtn('orbit', 'Orbit (O)', () => window.modelcraft?.tools?.set('orbit'), 'orbit');
      const btnPan = makeRailBtn('pan', 'Pan (H)', () => window.modelcraft?.tools?.set('pan'), 'pan');
      const btnZoom = makeRailBtn('zoom-in', 'Zoom (Z)', () => window.modelcraft?.tools?.set('zoom'), 'zoom');
      const btnExtents = makeRailBtn('zoom-extents', 'Extents', () => {
        recordCam();
        const btn = document.querySelector('[data-act="extents"]');
        if (btn) btn.click();
      });
      const btnPrevCam = makeRailBtn('previous-view', 'Previous view', () => {
        const mc = window.modelcraft;
        if (!mc?.cam || camHistory.length < 2) {
          mc?.print?.('No previous camera view.');
          return;
        }
        restoringCam = true;
        camHistory.pop(); // drop current
        const prev = camHistory[camHistory.length - 1];
        if (prev) {
          mc.cam.eye = prev.eye.slice();
          mc.cam.target = prev.target.slice();
          if (prev.up) mc.cam.up = prev.up.slice();
          mc.view?.invalidate?.();
          mc.print?.('Restored previous camera view.');
        }
        setTimeout(() => { restoringCam = false; }, 100);
      });
      const btnTop = makeRailBtn('view-top', 'Top', () => triggerView('top'));
      const btnFront = makeRailBtn('view-front', 'Front', () => triggerView('front'));
      const btnIso = makeRailBtn('view-iso', 'Iso', () => triggerView('iso'));

      vRow.append(btnOrbit, btnPan, btnZoom, btnExtents, btnPrevCam, btnTop, btnFront, btnIso);
      viewGroup.append(vLabel, vRow);
      rail.appendChild(viewGroup);

      main.appendChild(rail);
    }

    // Build Bottom-Center Floating Dock from Modify tools
    if (modifyGroup && !main.querySelector('.sg-bottom-dock')) {
      const dock = document.createElement('div');
      dock.className = 'sg-bottom-dock';
      dock.setAttribute('role', 'toolbar');
      dock.setAttribute('aria-label', 'Quick Modify tools and Dravo AI');

      const primaryWrap = document.createElement('div');
      primaryWrap.className = 'sg-dock-primary';

      const morePopover = document.createElement('div');
      morePopover.className = 'sg-more-popover';
      morePopover.hidden = true;
      morePopover.setAttribute('role', 'region');
      morePopover.setAttribute('aria-label', 'More Modify tools');

      const TOP_FIVE = ['select', 'push', 'move', 'rotate', 'offset', 'erase'];
      const allModifyItems = Array.from(
        modifyGroup.querySelectorAll(':scope > .mc-tool-row > *')
      );

      // Place top 5 in exact order
      const placed = new Set();
      for (const toolId of TOP_FIVE) {
        const el = allModifyItems.find(
          (item) => item.dataset?.tool === toolId || item.querySelector?.(`[data-tool="${toolId}"]`)
        );
        if (el) {
          primaryWrap.appendChild(el);
          placed.add(el);
        }
      }

      // Place remaining Modify tools into the "More" popover above the dock
      for (const el of allModifyItems) {
        if (!placed.has(el)) {
          morePopover.appendChild(el);
        }
      }

      // Remove empty original Modify group from .mc-tools
      modifyGroup.remove();

      // "More Tools" toggle button
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'sg-dock-btn sg-dock-more';
      moreBtn.title = 'More Modify tools (Follow Me, Paint, Scale, Erase, Tape, Dim...)';
      moreBtn.setAttribute('aria-expanded', 'false');
      moreBtn.appendChild(makeSvgIcon('more-tools'));
      const moreLbl = document.createElement('span');
      moreLbl.textContent = 'More';
      moreBtn.appendChild(moreLbl);
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = morePopover.hidden;
        morePopover.hidden = !open;
        moreBtn.classList.toggle('is-open', open);
        moreBtn.setAttribute('aria-expanded', String(open));
        if (open) window.dispatchEvent(new CustomEvent('dravo-close-ai'));
      });

      // Close More popover when any tool inside it is clicked or clicking outside
      morePopover.addEventListener('click', (e) => {
        if (e.target.closest('.mc-tool, button')) {
          morePopover.hidden = true;
          moreBtn.classList.remove('is-open');
          moreBtn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('pointerdown', (e) => {
        if (!morePopover.hidden && !morePopover.contains(e.target) && !moreBtn.contains(e.target)) {
          morePopover.hidden = true;
          moreBtn.classList.remove('is-open');
          moreBtn.setAttribute('aria-expanded', 'false');
        }
      });

      const sep = document.createElement('div');
      sep.className = 'sg-dock-sep';

      // Dravo AI Command Chatbot button at the end of the dock
      const aiBtn = document.createElement('button');
      aiBtn.type = 'button';
      aiBtn.className = 'sg-dock-ai-btn';
      aiBtn.dataset.dravoAiToggle = '';
      aiBtn.title = 'Dravo AI Command Assistant (Claude)';
      aiBtn.appendChild(makeSvgIcon('dravo-ai'));
      const aiLbl = document.createElement('span');
      aiLbl.textContent = 'Dravo AI';
      aiBtn.appendChild(aiLbl);
      aiBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        morePopover.hidden = true;
        moreBtn.classList.remove('is-open');
        moreBtn.setAttribute('aria-expanded', 'false');
        window.dispatchEvent(new CustomEvent('dravo-toggle-ai'));
      });

      dock.append(morePopover, primaryWrap, moreBtn, sep, aiBtn);
      main.appendChild(dock);
    }
  }

  /* 2. Upgrade Left & Right panels into Fixed Universal Multi-Purpose Tabbed Panels */
  function setupUniversalPanel(panelSelector, storageKey, tabs) {
    const panel = document.querySelector(panelSelector);
    if (!panel || panel.querySelector('.sg-panel-tabs')) return;

    const sections = Array.from(panel.querySelectorAll(':scope > section.mc-sec'));
    if (sections.length <= 1) return;

    const tabBar = document.createElement('div');
    tabBar.className = 'sg-panel-tabs';
    tabBar.setAttribute('role', 'tablist');

    let activeTab = tabs[0].id;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved && tabs.some((t) => t.id === saved)) activeTab = saved;
    } catch {}

    const classifySection = (sec) => {
      const h = sec.querySelector('.mc-h');
      const id = (h?.id || '').toLowerCase();
      const text = (h?.textContent || '').trim().toLowerCase();
      for (const t of tabs) {
        if (t.match && t.match(text, id, sec)) return t.id;
      }
      return tabs[tabs.length - 1].id;
    };

    const applyTab = (tabId) => {
      activeTab = tabId;
      try {
        localStorage.setItem(storageKey, tabId);
      } catch {}
      tabBar.querySelectorAll('.sg-panel-tab').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.tab === tabId);
        b.setAttribute('aria-selected', String(b.dataset.tab === tabId));
      });
      // Re-scan sections each time in case plugins/features added new sections dynamically
      const allSecs = Array.from(panel.querySelectorAll(':scope > section.mc-sec'));
      for (const sec of allSecs) {
        if (tabId === 'all') {
          sec.classList.remove('sg-sec-hidden');
        } else {
          const belongs = classifySection(sec);
          sec.classList.toggle('sg-sec-hidden', belongs !== tabId);
        }
      }
    };

    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sg-panel-tab';
      btn.dataset.tab = t.id;
      btn.setAttribute('role', 'tab');
      btn.title = t.title || t.label;
      if (t.svg) {
        btn.appendChild(makeSvgIcon(t.svg));
        const sp = document.createElement('span');
        sp.textContent = t.label;
        btn.appendChild(sp);
      } else {
        btn.innerHTML = `<i class="ti ${t.icon}" aria-hidden="true"></i><span>${t.label}</span>`;
      }
      btn.addEventListener('click', () => applyTab(t.id));
      tabBar.appendChild(btn);
    }

    panel.prepend(tabBar);
    applyTab(activeTab);

    return {
      current: () => activeTab,
      openTab: (tabId, focusHeadingId, autoReveal = true) => {
        if (!tabs.some((t) => t.id === tabId)) return;
        // Reveal right panel automatically when a tool needs its right-panel palette (e.g. Paint, Section, Curve)
        if (autoReveal && panelSelector === '.mc-right') {
          document.body.classList.remove('sg-hide-right');
          const rightBtn = document.querySelector('.sg-quick-controls .sg-chip-btn:nth-child(2)');
          if (rightBtn) rightBtn.classList.remove('is-off');
          if (panel.classList.contains('shell-pinned') && !panel.classList.contains('is-open')) {
            const tabBtn = document.querySelector('header.app-bar .shell-pintabs[data-shell-dock="right"] .shell-pintab');
            if (tabBtn) tabBtn.click();
          }
        }
        applyTab(tabId);
        // Auto-expand the target section if collapsed
        if (focusHeadingId) {
          const h = document.getElementById(focusHeadingId);
          const sec = h?.closest('section.mc-sec');
          if (sec) {
            const toggleBtn = sec.querySelector('.mc-sec-head[aria-expanded="false"], .mc-sec-head button[aria-expanded="false"]');
            if (toggleBtn) toggleBtn.click();
            sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }
        }
      },
    };
  }

  function buildUniversalPanels() {
    // Left Universal Panel: Outliner | Library | All
    setupUniversalPanel('.mc-left', 'sg-left-tab', [
      {
        id: 'tree',
        label: 'Tree',
        title: 'Outliner & Hierarchy',
        icon: 'ti-hierarchy-2',
        svg: 'outliner',
        match: (txt) => txt.includes('outliner') || txt.includes('tree'),
      },
      {
        id: 'library',
        label: 'Library',
        title: 'Components & Object Sets',
        icon: 'ti-packages',
        svg: 'component',
        match: (txt) => txt.includes('component') || txt.includes('set') || txt.includes('object'),
      },
      {
        id: 'all',
        label: 'All',
        title: 'Show all left sections',
        icon: 'ti-layout-list',
        svg: 'list-all',
      },
    ]);

    // Right Universal Panel: Info | Material | Style | Scenes | Pro
    const rightCtrl = setupUniversalPanel('.mc-right', 'sg-right-tab', [
      {
        id: 'info',
        label: 'Info',
        title: 'Entity Info, Tags & Issues',
        icon: 'ti-info-circle',
        svg: 'model-info',
        match: (txt, id, sec) =>
          sec.querySelector('[data-info-h]') !== null ||
          id === 'mc-tags-h' ||
          id === 'mc-issues-h' ||
          txt.includes('entity') ||
          txt.includes('tag') ||
          txt.includes('issue') ||
          txt.includes('attach'),
      },
      {
        id: 'materials',
        label: 'Material',
        title: 'Materials and colors',
        icon: 'ti-palette',
        svg: 'material',
        match: (txt, id, sec) => sec.dataset.dravoMaterials !== undefined || id === 'mc-colors-h' || id === 'mc-mats-h',   // Dravo's own (dravo-materials.js), or the core's two while it is not there
      },
      {
        id: 'style',
        label: 'Style',
        title: 'Style & Lights',
        icon: 'ti-brush',
        svg: 'picture-frame',
        match: (txt, id) =>
          id === 'mc-lights-h' ||
          txt.includes('style') ||
          txt.includes('color') ||
          txt.includes('light'),
      },
      {
        id: 'scenes',
        label: 'Scenes',
        title: 'Scenes & Reference Pictures',
        icon: 'ti-camera',
        svg: 'camera',
        match: (txt, id) =>
          id === 'mc-refpic-h' || txt.includes('scene') || txt.includes('reference'),
      },
      {
        id: 'pro',
        label: 'Pro',
        title: 'NURBS, Nodes, Section & Advanced Tools',
        icon: 'ti-sparkles',
        svg: 'dravo-ai',
        match: (txt, id) =>
          id === 'mc-nurbs-h' ||
          id === 'mc-nodes-h' ||
          txt.includes('nurbs') ||
          txt.includes('node') ||
          txt.includes('section'),
      },
    ]);

    if (rightCtrl) {
      window.dravoRightPanel = rightCtrl;
      wireToolToRightPanel(rightCtrl);
    }
  }

  /* Auto-open the matching Right Panel tab & section whenever a sidebar tool is activated */
  function wireToolToRightPanel(rightCtrl) {
    const TOOL_TO_TAB = {
      paint: ['materials', null, true],
      section: ['pro', null, true],
      sbox: ['pro', null, true],
      curve: ['pro', 'mc-nurbs-h', true],
      select: ['info', null, false],
      circle: ['info', null, false],
      polygon: ['info', null, false],
      arc: ['info', null, false],
      arcc: ['info', null, false],
      rect: ['info', null, false],
      push: ['info', null, false],
      offset: ['info', null, false],
      move: ['info', null, false],
      rotate: ['info', null, false],
      scale: ['info', null, false],
    };

    const attach = () => {
      const mc = window.modelcraft;
      if (!mc || !mc.tools) {
        setTimeout(attach, 150);
        return;
      }
      const origSet = mc.tools.set.bind(mc.tools);
      mc.tools.set = function (name, ...rest) {
        const res = origSet(name, ...rest);
        const mapping = TOOL_TO_TAB[name];
        if (mapping && !(name === 'select' && rightCtrl.current() === 'materials')) {   // choosing what to paint next keeps the materials open
          rightCtrl.openTab(mapping[0], mapping[1], mapping[2]);
        }
        return res;
      };
    };
    attach();
  }

  /* 3. Move ModelCraft's collapsed panel tabs (.shell-pintabs) into the top Header bar */
  function dockPintabsInHeader() {
    const bar = document.querySelector('header.app-bar');
    if (!bar) return;

    let slot = bar.querySelector('.sg-header-panels');
    if (!slot) {
      slot = document.createElement('div');
      slot.className = 'sg-header-panels';
      const brand = bar.querySelector('.app-bar-name');
      if (brand && brand.nextSibling) {
        bar.insertBefore(slot, brand.nextSibling);
      } else {
        bar.appendChild(slot);
      }
    }

    document.querySelectorAll('.shell-pintabs').forEach((pt) => {
      if (pt.parentNode !== slot) {
        slot.appendChild(pt);
      }
    });
  }

  /* 4. Top Header Quick Controls (Panel collapse + Light/Dark theme) */
  function addQuickControls() {
    const bar = document.querySelector('header.app-bar');
    if (!bar || bar.querySelector('.sg-quick-controls')) return;

    const wrap = document.createElement('div');
    wrap.className = 'sg-quick-controls';

    const makeBtn = (iconName, title, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sg-chip-btn';
      b.title = title;
      b.setAttribute('aria-label', title);
      b.appendChild(makeSvgIcon(iconName));
      b.addEventListener('click', onClick);
      return b;
    };

    const leftBtn = makeBtn('sidebar-left', 'Toggle left universal panel', () => {
      const hidden = document.body.classList.toggle('sg-hide-left');
      leftBtn.classList.toggle('is-off', hidden);
      window.dispatchEvent(new Event('resize'));
    });

    const rightBtn = makeBtn('sidebar-right', 'Toggle right universal panel', () => {
      const hidden = document.body.classList.toggle('sg-hide-right');
      rightBtn.classList.toggle('is-off', hidden);
      window.dispatchEvent(new Event('resize'));
    });
    leftBtn.dataset.dvPanel = 'left';     // Dravo's shell folds them on a small screen (dravo-shell.js)
    rightBtn.dataset.dvPanel = 'right';

    const isDark = () => document.documentElement.getAttribute('data-space') === 'model';
    const themeBtn = makeBtn(
      isDark() ? 'sun' : 'moon',
      'Toggle Light / Dark theme',
      () => {
        const next = isDark() ? 'paper' : 'model';
        document.documentElement.setAttribute('data-space', next);
        try {
          localStorage.setItem('cc-space', next);
        } catch {}
        themeBtn.replaceChildren(makeSvgIcon(next === 'model' ? 'sun' : 'moon'));
        window.dispatchEvent(new CustomEvent('cc-space-change', { detail: { space: next } }));
      }
    );

    themeBtn.dataset.dvTheme = '';   // the start screen's Light / Dark buttons press this one
    window.addEventListener('cc-space-change', () => themeBtn.replaceChildren(makeSvgIcon(isDark() ? 'sun' : 'moon')));
    const labelsBtn = document.createElement('button');
    labelsBtn.type = 'button';
    labelsBtn.className = 'sg-chip-btn sg-labels-toggle';
    labelsBtn.title = 'Toolbar mode: Icons only / Icons + Labels';
    labelsBtn.setAttribute('aria-label', 'Toggle toolbar labels');
    labelsBtn.appendChild(makeSvgIcon('text-3d'));
    const applyLabelsMode = (on) => {
      document.body.classList.toggle('sg-labels-on', on);
      labelsBtn.classList.toggle('is-active', on);
      labelsBtn.setAttribute('aria-pressed', String(on));
      try {
        localStorage.setItem('sg-toolbar-labels', on ? '1' : '0');
      } catch {}
      window.dispatchEvent(new Event('resize'));
    };
    let savedLabels = false;
    try {
      savedLabels = localStorage.getItem('sg-toolbar-labels') === '1';
    } catch {}
    applyLabelsMode(savedLabels);
    labelsBtn.addEventListener('click', () => {
      applyLabelsMode(!document.body.classList.contains('sg-labels-on'));
    });

    wrap.append(labelsBtn, leftBtn, rightBtn, themeBtn);
    bar.appendChild(wrap);
  }

  function boot() {
    convertNode(document.body);
    buildLeftModelingRail();
    buildUniversalPanels();
    dockPintabsInHeader();
    addQuickControls();

    // Prevent native browser context menu over the 3D stage & SketchGen context menus
    document.addEventListener(
      'contextmenu',
      (e) => {
        const tgt = e.target;
        if (tgt && tgt.closest && tgt.closest('input, textarea, [contenteditable]')) return;
        if (tgt && tgt.closest && tgt.closest('.mc-stage, .mc-ctx, .shell-ctx, canvas')) {
          e.preventDefault();
        }
      },
      true
    );

    const mo = new MutationObserver((mutations) => {
      let needDock = false;
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          convertNode(node);
          if (
            node.nodeType === 1 &&
            (node.classList?.contains('shell-pintabs') || node.querySelector?.('.shell-pintabs'))
          ) {
            needDock = true;
          }
        }
      }
      if (needDock) dockPintabsInHeader();
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
