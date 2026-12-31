/**
 * Shared project identity detector for Plasticity PCMC mods.
 * Exposes window.__PL_PROJECT__ID, window.__PL_PROJECT__DISPLAY,
 * window.setPlasticityProjectKey(key), and dispatches `pl-project-changed`.
 */
(function () {
  'use strict';

  const W = window;
  const MOD_VERSION = '1.3.0';
  if (W.__PL_PROJECT_ID_INIT__) return;
  W.__PL_PROJECT_ID_INIT__ = true;

  const PROJECT_EXT_RE = /\.(plasticity|plasticitye|3dm|step|stp|obj|fbx)$/i;
  const UNSAVED_RE = /\bunsaved\b/i;
  const GENERIC_TITLE_RE = /^plasticity$/i;
  const MOD_UI_SELECTOR = '.pcmc-window, #tt-panel, #tt-widget, #mod-master-panel, #pcmc-toast-container, [data-pcmc-mod-ui]';
  const SCAN_LIMIT = 400;
  const MAX_LABEL_LEN = 200;
  const TOP_BAND_PX = 180;
  const DEBOUNCE_MS = 350;
  const FALLBACK_POLL_MS = 5000;

  /**
   * Normalizes a raw project label or path into a stable lowercase basename key.
   * @param {string} raw
   * @returns {string}
   */
  function normBase(raw) {
    if (!raw) return 'unsaved';
    const base = String(raw).trim().split(/[\\/]/).pop() || '';
    const cleaned = base.replace(/\s+/g, ' ').trim().toLowerCase();
    return cleaned || 'unsaved';
  }

  /**
   * Returns true if the node belongs to injected mod UI rather than the host header.
   * @param {Node|null} node
   * @returns {boolean}
   */
  function isModUiNode(node) {
    const el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    return Boolean(el && el.closest && el.closest(MOD_UI_SELECTOR));
  }

  /**
   * Checks whether a candidate string represents a real file/project label.
   * @param {string} text
   * @returns {boolean}
   */
  function needsHeaderScan(text) {
    if (!text) return true;
    return UNSAVED_RE.test(text) || GENERIC_TITLE_RE.test(text);
  }

  /**
   * Scans top-band host DOM elements for a project filename when document.title is generic.
   * Regex filtering runs before getBoundingClientRect() to avoid forced reflow on every node.
   * @returns {string}
   */
  function scanHeaderLabel() {
    try {
      const nodes = document.querySelectorAll('div, span');
      const limit = Math.min(nodes.length, SCAN_LIMIT);
      let unsavedMatch = '';
      for (let i = 0; i < limit; i++) {
        const el = nodes[i];
        if (el.childElementCount > 2 || isModUiNode(el)) continue;
        const txt = (el.textContent || '').trim();
        if (!txt || txt.length > MAX_LABEL_LEN) continue;
        const isProject = PROJECT_EXT_RE.test(txt);
        const isUnsaved = !unsavedMatch && UNSAVED_RE.test(txt);
        if (!isProject && !isUnsaved) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top > TOP_BAND_PX || (rect.width === 0 && rect.height === 0)) continue;
        if (isProject) return txt;
        unsavedMatch = txt;
      }
      return unsavedMatch;
    } catch (_) {
      return '';
    }
  }

  /**
   * Picks the best display name for the currently open project.
   * @returns {string}
   */
  function pickDisplay() {
    const title = (document.title || '').trim();
    if (!needsHeaderScan(title)) return title;
    return scanHeaderLabel() || title || 'UNSAVED';
  }

  /**
   * Computes a stable project identifier without appending volatile timestamps to saved files.
   * @param {string} display
   * @param {string} prevId
   * @returns {string}
   */
  function resolveProjectId(display, prevId) {
    if (!UNSAVED_RE.test(display) && !GENERIC_TITLE_RE.test(display)) {
      return normBase(display);
    }
    if (prevId && /^unsaved($|#)/.test(prevId)) return prevId;
    return 'unsaved#' + Date.now();
  }

  /**
   * Updates global project identity fields and notifies subscribers on change.
   * @param {string} display
   * @param {string} id
   */
  function setIdentity(display, id) {
    const disp = String(display || 'UNSAVED');
    const ident = String(id || normBase(disp));
    if (W.__PL_PROJECT__DISPLAY === disp && W.__PL_PROJECT__ID === ident) return;
    const prev = { display: W.__PL_PROJECT__DISPLAY, id: W.__PL_PROJECT__ID };
    W.__PL_PROJECT__DISPLAY = disp;
    W.__PL_PROJECT__ID = ident;
    try {
      W.dispatchEvent(new CustomEvent('pl-project-changed', {
        detail: { prev, current: { display: disp, id: ident } }
      }));
    } catch (_) {}
  }

  let curDisplay = pickDisplay();
  let curId = resolveProjectId(curDisplay, W.__PL_PROJECT__ID || '');
  let debounceTimer = 0;

  setIdentity(curDisplay, curId);

  /**
   * Compares current host label with cached identity and emits changes when needed.
   */
  function checkProjectChange() {
    debounceTimer = 0;
    const nextDisplay = pickDisplay();
    if (!nextDisplay || nextDisplay === curDisplay) return;
    const nextId = resolveProjectId(nextDisplay, curId);
    curDisplay = nextDisplay;
    curId = nextId;
    setIdentity(curDisplay, curId);
  }

  /**
   * Debounces identity checks to prevent DOM mutation storms from triggering layout scans.
   */
  function scheduleCheck() {
    if (debounceTimer) return;
    debounceTimer = setTimeout(checkProjectChange, DEBOUNCE_MS);
  }

  /**
   * Filters out mutation batches originating solely inside injected mod UI.
   * @param {MutationRecord[]} mutations
   * @returns {boolean}
   */
  function hasRelevantMutation(mutations) {
    for (let i = 0; i < mutations.length; i++) {
      if (!isModUiNode(mutations[i].target)) return true;
    }
    return false;
  }

  const observer = new MutationObserver((mutations) => {
    if (!hasRelevantMutation(mutations)) return;
    scheduleCheck();
  });

  if (document.documentElement) {
    try {
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        characterData: true
      });
    } catch (_) {}
  }

  const pollTimer = setInterval(checkProjectChange, FALLBACK_POLL_MS);
  W.addEventListener('focus', scheduleCheck, { passive: true });
  document.addEventListener('visibilitychange', scheduleCheck, { passive: true });

  /**
   * Allows external callers or tests to override the active project key explicitly.
   * @param {string} key
   */
  W.setPlasticityProjectKey = function (key) {
    if (!key) return;
    curDisplay = String(key);
    curId = normBase(curDisplay);
    setIdentity(curDisplay, curId);
  };

  /**
   * Detaches observer, timers, and listeners for clean teardown or hot reload tests.
   */
  W.__PL_PROJECT_ID_CLEANUP__ = function () {
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = 0; }
    clearInterval(pollTimer);
    observer.disconnect();
    W.removeEventListener('focus', scheduleCheck);
    document.removeEventListener('visibilitychange', scheduleCheck);
    W.__PL_PROJECT_ID_INIT__ = false;
  };

  W.__PL_PROJECT_ID_VERSION__ = MOD_VERSION;
})();
