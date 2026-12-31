/**
 * TimeTracker mod for Plasticity.
 * Tracks active modeling time per project with blur/focus auto-pause, floating widget, and CSV export.
 *
 * @data-map
 * - localStorage['tt.byProject.v4'] (personal): per-project totalMs and bounded session history (max 1000/project)
 * - localStorage['pls_boot_lang'] (read-only): shared UI language code ('ru' | 'en')
 * - localStorage['pcmc_ghost_mode'] (read-only): Ghost Mode guard ('1' disables UI injection)
 */
(function () {
  'use strict';

  const DOC = document;
  const W = window;
  const LS = W.localStorage;
  const MOD_VERSION = '1.3.0';

  if (W.__TT_INIT__) return;
  if (isGhostMode()) return;
  W.__TT_INIT__ = true;
  W.__TT_VERSION__ = MOD_VERSION;

  const STORAGE_KEY = 'tt.byProject.v4';
  const MAX_STORED_SESSIONS = 1000;
  const VISIBLE_SESSIONS = 100;
  const TICK_MS = 90;
  const LANG_CODE_RE = /^[a-z]{2}(-[a-z]{2})?$/i;
  const UNSAVED_ID_RE = /^unsaved($|#)/;
  const UNSAVED_PLAIN_RE = /^unsaved$/;
  const CSV_FORMULA_RE = /^[=+\-@\t\r]/;
  const now = () => Date.now();

  const I18N_DICT = {
    en: {
      title: 'Time tracker',
      btn_min: 'Minimize',
      btn_close: 'Close',
      btn_start: 'Start',
      btn_pause: 'Pause',
      btn_reset: 'Reset',
      btn_cancel: 'Cancel',
      btn_ok: 'OK',
      btn_export: 'Export CSV',
      lbl_curr_proj: 'Current project',
      tip_drag: 'Drag',
      tip_toggle: 'Start / Pause',
      tip_expand: 'Expand',
      stat_restore: 'Restore Focus',
      stat_lost: 'Lost Focus',
      stat_recovered: 'Recovered',
      stat_unload: 'Closed',
      msg_reset: 'Reset tracked time for the current project?',
      toast_csv_exported: 'CSV exported'
    },
    ru: {
      title: 'Трекер времени',
      btn_min: 'Свернуть',
      btn_close: 'Закрыть',
      btn_start: 'Старт',
      btn_pause: 'Пауза',
      btn_reset: 'Сброс',
      btn_cancel: 'Отмена',
      btn_ok: 'ОК',
      btn_export: 'Экспорт CSV',
      lbl_curr_proj: 'Текущий проект',
      tip_drag: 'Перетащить',
      tip_toggle: 'Старт / Пауза',
      tip_expand: 'Развернуть',
      stat_restore: 'Возврат фокуса',
      stat_lost: 'Потеря фокуса',
      stat_recovered: 'Восстановлено',
      stat_unload: 'Закрытие окна',
      msg_reset: 'Сбросить время текущего проекта?',
      toast_csv_exported: 'CSV экспортирован'
    }
  };

  const ICON_FALLBACKS = {
    tt_main: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    tt_play: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    tt_pause: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
    tt_expand: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z"/><path d="M0 0h24v24H0z" fill="none"/></svg>',
    minimize: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="12" x2="20" y2="12"/></svg>',
    cross: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    reset: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
    export: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>'
  };

  const REASON_LABELS = {
    focus: 'stat_restore',
    blur: 'stat_lost',
    recovered: 'stat_recovered',
    unload: 'stat_unload'
  };

  /**
   * Detects whether Ghost Mode is active so no UI is injected in clean mode.
   * @returns {boolean}
   */
  function isGhostMode() {
    if (W.__pcmc_ghost_mode === true) return true;
    try { return Boolean(LS && LS.getItem('pcmc_ghost_mode') === '1'); } catch (_) { return false; }
  }

  /**
   * Resolves active UI language from shared pls_boot_lang with strict code validation.
   * @returns {'ru'|'en'}
   */
  function resolveLangCode() {
    try {
      const raw = LS ? String(LS.getItem('pls_boot_lang') || '').trim() : '';
      if (!raw || !LANG_CODE_RE.test(raw)) return 'en';
      return raw.toLowerCase().startsWith('ru') ? 'ru' : 'en';
    } catch (_) {
      return 'en';
    }
  }

  /**
   * Copies only known string keys from an optional external translation override object.
   * @param {Record<string, string>} target
   * @param {unknown} source
   */
  function applyLangOverrides(target, source) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return;
    Object.keys(I18N_DICT.en).forEach((key) => {
      if (typeof source[key] === 'string' && source[key]) target[key] = source[key];
    });
  }

  /**
   * Builds the active translation dictionary using pls_boot_lang and optional JSON override.
   * @returns {Record<string, string>}
   */
  function loadTranslations() {
    const code = resolveLangCode();
    const dict = Object.assign({}, I18N_DICT.en, I18N_DICT[code] || {});
    try {
      const api = W.__plasticity_mods_api;
      const baseDir = typeof __dirname !== 'undefined' ? __dirname : (api && api.env && api.env.mods);
      if (!api || !api.fs || !api.path || !baseDir) return dict;
      const langPath = api.path.join(baseDir, 'Time-tracker_lang.json');
      if (!api.fs.existsSync(langPath)) return dict;
      const parsed = JSON.parse(api.fs.readFileSync(langPath, 'utf-8'));
      const scoped = parsed && typeof parsed === 'object' ? (parsed[code] || parsed) : null;
      applyLangOverrides(dict, scoped);
    } catch (_) {}
    return dict;
  }

  const langData = loadTranslations();
  const t = (key) => langData[key] || key;
  const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

  /**
   * Loads icons via PCMC_IconManager when present, falling back to bundled inline SVGs.
   * @returns {Record<string, string>}
   */
  function loadIcons() {
    const result = {};
    Object.keys(ICON_FALLBACKS).forEach((key) => {
      if (W.PCMC_IconManager && typeof W.PCMC_IconManager.getIcon === 'function') {
        result[key] = W.PCMC_IconManager.getIcon(key, modDir, ICON_FALLBACKS[key]);
      } else {
        result[key] = ICON_FALLBACKS[key];
      }
    });
    return result;
  }

  const ICONS = loadIcons();

  /**
   * Dynamically loads sibling Project_id.js using absolute filesystem path (eval lacks currentScript).
   */
  function ensureProjectIdScript() {
    if (W.__PL_PROJECT__ID || DOC.getElementById('project-id-mod-loader')) return;
    const api = W.__plasticity_mods_api;
    const baseDir = typeof __dirname !== 'undefined' ? __dirname : '';
    let src = '';
    if (api && api.path && api.fs && baseDir) {
      const fullPath = api.path.join(baseDir, 'Project_id.js');
      if (api.fs.existsSync(fullPath)) {
        src = 'file:///' + fullPath.replace(/\\/g, '/');
      }
    } else if (DOC.currentScript && DOC.currentScript.src) {
      src = DOC.currentScript.src.replace(/[^\\/]*$/, 'Project_id.js');
    }
    if (!src) return;
    const script = DOC.createElement('script');
    script.id = 'project-id-mod-loader';
    script.src = src;
    (DOC.head || DOC.documentElement).appendChild(script);
  }

  ensureProjectIdScript();

  /**
   * Writes JSON payload to localStorage safely.
   * @param {string} key
   * @param {unknown} value
   */
  function writeJson(key, value) {
    try { LS.setItem(key, JSON.stringify(value)); } catch (_) {}
  }

  /**
   * Reads a plain object from localStorage, returning an empty object on null or corrupt JSON.
   * @param {string} key
   * @returns {Record<string, any>}
   */
  function readStore(key) {
    try {
      const raw = LS.getItem(key);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  /**
   * Normalizes a single session entry and discards malformed entries.
   * @param {unknown} entry
   * @returns {object|null}
   */
  function sanitizeSession(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const start = Number(entry.start);
    if (!Number.isFinite(start) || start < 0) return null;
    const end = entry.end == null ? null : Number(entry.end);
    const validEnd = end !== null && Number.isFinite(end) ? Math.max(start, end) : null;
    const rawDur = entry.dur == null ? null : Number(entry.dur);
    const validDur = rawDur !== null && Number.isFinite(rawDur) ? Math.max(0, rawDur) : null;
    return {
      start,
      end: validEnd,
      dur: validDur,
      startReason: typeof entry.startReason === 'string' ? entry.startReason : null,
      endReason: typeof entry.endReason === 'string' ? entry.endReason : null
    };
  }

  /**
   * Normalizes a project record and recovers any session left running across restart/crash.
   * @param {string} id
   * @param {unknown} raw
   * @param {string} fallbackName
   * @returns {{ record: object, dirty: boolean }}
   */
  function sanitizeRecord(id, raw, fallbackName) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    let dirty = !raw || typeof raw !== 'object' || Array.isArray(raw);
    const totalMs = Number.isFinite(Number(src.totalMs)) ? Math.max(0, Number(src.totalMs)) : 0;
    const rawSessions = Array.isArray(src.sessions) ? src.sessions : [];
    const sessions = [];
    for (let i = 0; i < rawSessions.length; i++) {
      const clean = sanitizeSession(rawSessions[i]);
      if (!clean) { dirty = true; continue; }
      if (clean.end === null) {
        clean.end = clean.start;
        clean.dur = 0;
        clean.endReason = clean.endReason || 'recovered';
        dirty = true;
      }
      sessions.push(clean);
    }
    if (sessions.length > MAX_STORED_SESSIONS) {
      sessions.splice(0, sessions.length - MAX_STORED_SESSIONS);
      dirty = true;
    }
    if (src.running || src.lastStartAt != null || 'autoPaused' in src) dirty = true;
    const name = typeof src.name === 'string' && src.name ? src.name : String(fallbackName || id);
    return {
      record: { id, name, totalMs, lastStartAt: null, running: false, sessions },
      dirty
    };
  }

  /**
   * Loads and sanitizes the entire store, closing orphaned sessions once on startup.
   * @returns {Record<string, object>}
   */
  function loadAndRecoverStore() {
    const rawStore = readStore(STORAGE_KEY);
    const cleanStore = {};
    let dirty = false;
    Object.keys(rawStore).forEach((id) => {
      const res = sanitizeRecord(id, rawStore[id], id);
      cleanStore[id] = res.record;
      if (res.dirty) dirty = true;
    });
    if (dirty) writeJson(STORAGE_KEY, cleanStore);
    return cleanStore;
  }

  /**
   * Strips volatile `#timestamp` suffixes from saved project IDs while keeping unsaved IDs intact.
   * @param {string} rawId
   * @returns {string}
   */
  function normalizeProjectId(rawId) {
    const str = String(rawId || 'unsaved').trim() || 'unsaved';
    if (UNSAVED_ID_RE.test(str)) return str;
    return str.split('#')[0] || 'unsaved';
  }

  /**
   * Reads the currently active project identity from Project_id.js or document.title fallback.
   * @returns {{ id: string, display: string }}
   */
  function currentProject() {
    const rawId = W.__PL_PROJECT__ID || (DOC.title || 'unsaved').toLowerCase();
    const display = W.__PL_PROJECT__DISPLAY || W.__PL_PROJECT__ || DOC.title || 'UNSAVED';
    return { id: normalizeProjectId(rawId), display: String(display) };
  }

  const store = loadAndRecoverStore();
  let autoPausedProjectId = null;

  /**
   * Persists the full time-tracking store to localStorage.
   */
  function persist() {
    writeJson(STORAGE_KEY, store);
  }

  /**
   * Returns the record for a project ID, writing to localStorage only when created or renamed.
   * @param {string} id
   * @param {string} display
   * @returns {object}
   */
  function getRecord(id, display) {
    let dirty = false;
    if (!store[id]) {
      store[id] = { id, name: display, totalMs: 0, lastStartAt: null, running: false, sessions: [] };
      dirty = true;
    } else if (display && store[id].name !== display) {
      store[id].name = display;
      dirty = true;
    }
    if (dirty) persist();
    return store[id];
  }

  let proj = currentProject();
  let rec = getRecord(proj.id, proj.display);

  /**
   * Closes the currently running session and accumulates elapsed duration.
   * @param {string|null} reason
   * @returns {boolean}
   */
  function finishActiveSession(reason) {
    if (!rec.running) return false;
    const tEnd = now();
    const tStart = rec.lastStartAt || tEnd;
    rec.totalMs += Math.max(0, tEnd - tStart);
    rec.lastStartAt = null;
    rec.running = false;
    for (let i = rec.sessions.length - 1; i >= 0; i--) {
      const s = rec.sessions[i];
      if (s && s.end === null) {
        s.end = tEnd;
        s.dur = Math.max(0, tEnd - s.start);
        if (typeof reason === 'string' && reason) s.endReason = reason;
        break;
      }
    }
    return true;
  }

  /**
   * Switches active record when Project_id.js reports a different project.
   */
  function switchIfNeeded() {
    const next = currentProject();
    if (next.id === proj.id) return;
    if (finishActiveSession('switch')) persist();
    autoPausedProjectId = null;
    proj = next;
    rec = getRecord(proj.id, proj.display);
    render();
  }

  let els = {};
  let lastSec = -1;
  let ticker = 0;

  /**
   * Injects stylesheet with low-specificity standalone fallbacks when _PCMC_Core is absent.
   */
  function injectStyles() {
    if (DOC.getElementById('tt-styles')) return;
    const st = DOC.createElement('style');
    st.id = 'tt-styles';
    st.textContent = [
      ':where(#tt-panel){position:fixed;z-index:9001;background:rgb(32,34,38);color:rgb(235,237,240);border:1px solid rgb(70,74,82);border-radius:8px;flex-direction:column;font-family:sans-serif}',
      ':where(#tt-panel .pcmc-window-header){display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid rgb(60,64,72);cursor:move}',
      ':where(#tt-panel .pcmc-btn,#tt-panel .pcmc-icon-btn){background:rgb(52,56,64);color:rgb(230,232,236);border:1px solid rgb(82,86,96);border-radius:4px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:4px 6px}',
      ':where(#tt-panel .pcmc-btn-primary){background:rgb(59,130,246);border-color:rgb(59,130,246);color:#fff}',
      ':where(#tt-panel .pcmc-btn-danger){background:rgb(185,28,28);border-color:rgb(185,28,28);color:#fff}',
      ':where(#tt-panel .pcmc-scroll-area){overflow-y:auto}',
      '.tt-title{font-size:14px;font-weight:bold;color:rgb(var(--neutral-50))}',
      '.tt-row{display:flex;align-items:center;justify-content:space-between;gap:10px}',
      '.tt-timer{font-size:32px;font-weight:bold;display:flex;align-items:baseline;color:rgb(var(--neutral-50))}',
      '.tt-subsec{font-size:16px;color:rgb(var(--neutral-400));margin-left:4px}',
      '.tt-dot{width:8px;height:8px;border-radius:50%;background:rgb(var(--accent-500));opacity:0.3;margin-left:8px}',
      '.tt-projname{font-size:13px;color:rgb(var(--neutral-300));padding:6px 10px;background:rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity,1));border:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity,1));border-radius:4px;max-width:250px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-block}',
      '.tt-sessions{margin-top:5px;border-top:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity,1));padding-top:10px;flex:1;font-size:12px;color:rgb(var(--neutral-300));min-height:100px}',
      '.tt-session-row{display:flex;justify-content:space-between;padding:6px 8px;border-radius:4px;border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity,1))}',
      '.tt-session-row:last-child{border-bottom:none}',
      '.tt-session-row:hover{background:rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity,0.5))}',
      '.tt-session-note{color:rgb(var(--neutral-400));font-style:italic;font-size:10px}',
      '.tt-widget{position:fixed;bottom:20px;right:20px;z-index:9000;background:rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity,0.9));backdrop-filter:blur(var(--pcmc-blur,10px));border:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity,1));border-radius:6px;padding:4px 8px;display:flex;align-items:center;gap:8px;box-shadow:0 5px 15px rgba(0,0,0,0.5);color:rgb(var(--neutral-50));font-family:sans-serif;font-size:13px;user-select:none}',
      '.tt-widget-drag{cursor:move;padding:2px 4px;font-weight:bold;font-variant-numeric:tabular-nums;min-width:60px;text-align:center}',
      '.tt-widget-btn{background:transparent;border:none;color:rgb(var(--neutral-400));cursor:pointer;padding:4px;border-radius:4px;display:flex;align-items:center;justify-content:center}',
      '.tt-widget-btn:hover{background:rgba(255,255,255,0.1);color:rgb(var(--neutral-50))}',
      '.tt-widget-btn svg,.tt-widget-btn .pcmc-icon-mask{width:14px;height:14px;display:inline-block;flex-shrink:0}',
      '.tt-widget-btn svg{fill:currentColor}'
    ].join('\n');
    (DOC.head || DOC.documentElement).appendChild(st);
  }

  /**
   * Creates an element with optional class, attributes, and textContent.
   * @param {string} tag
   * @param {object} opts
   * @returns {HTMLElement}
   */
  function makeEl(tag, opts = {}) {
    const node = DOC.createElement(tag);
    if (opts.id) node.id = opts.id;
    if (opts.className) node.className = opts.className;
    if (opts.text != null) node.textContent = opts.text;
    if (opts.title) node.setAttribute('title', opts.title);
    if (opts.style) node.style.cssText = opts.style;
    if (opts.attrs) {
      Object.keys(opts.attrs).forEach((k) => node.setAttribute(k, opts.attrs[k]));
    }
    if (opts.icon) node.innerHTML = opts.icon;
    return node;
  }

  /**
   * Builds the main TimeTracker window DOM and returns its element references.
   * @returns {object}
   */
  function buildPanel() {
    const panel = makeEl('div', {
      id: 'tt-panel',
      className: 'pcmc-window',
      style: 'width:520px;max-height:80vh;box-shadow:0 30px 70px rgba(0,0,0,0.8);display:none;top:50%;left:50%;transform:translate(-50%,-50%);'
    });
    const header = makeEl('div', { className: 'pcmc-window-header' });
    const headerBtns = makeEl('div', { style: 'display:flex;gap:4px;' });
    const btnMin = makeEl('button', { id: 'tt-min', className: 'pcmc-icon-btn', title: t('btn_min'), icon: ICONS.minimize });
    const btnClose = makeEl('button', { id: 'tt-close', className: 'pcmc-icon-btn', title: t('btn_close'), icon: ICONS.cross });
    headerBtns.append(btnMin, btnClose);
    header.append(makeEl('div', { className: 'tt-title', text: t('title') }), headerBtns);

    const body = makeEl('div', { style: 'padding:15px 20px;display:flex;flex-direction:column;gap:15px;flex:1;min-height:0;' });
    const row1 = makeEl('div', { className: 'tt-row' });
    const timer = makeEl('div', { className: 'tt-timer' });
    const display = makeEl('span', { id: 'tt-display', text: '00:00:00' });
    const sub = makeEl('span', { id: 'tt-sub', className: 'tt-subsec', text: '.0' });
    const dot = makeEl('span', { id: 'tt-dot', className: 'tt-dot' });
    timer.append(display, sub, dot);

    const ctrls1 = makeEl('div', { style: 'display:flex;gap:8px;' });
    const btnStart = makeEl('button', { id: 'tt-start', className: 'pcmc-btn pcmc-btn-primary', title: t('btn_start'), style: 'padding:6px 10px;', icon: ICONS.tt_play });
    const btnPause = makeEl('button', { id: 'tt-pause', className: 'pcmc-btn', title: t('btn_pause'), style: 'padding:6px 10px;', icon: ICONS.tt_pause });
    const btnReset = makeEl('button', { id: 'tt-reset', className: 'pcmc-btn pcmc-btn-danger', title: t('btn_reset'), style: 'padding:6px 10px;', icon: ICONS.reset });
    ctrls1.append(btnStart, btnPause, btnReset);
    row1.append(timer, ctrls1);

    const row2 = makeEl('div', { className: 'tt-row' });
    const projName = makeEl('span', { id: 'tt-projname', className: 'tt-projname', title: t('lbl_curr_proj') });
    const btnExport = makeEl('button', { id: 'tt-export', className: 'pcmc-icon-btn', title: t('btn_export'), icon: ICONS.export });
    row2.append(projName, btnExport);

    const sessions = makeEl('div', { id: 'tt-sessions', className: 'tt-sessions pcmc-scroll-area' });
    body.append(row1, row2, sessions);
    panel.append(header, body);
    panel.addEventListener('wheel', (e) => e.stopPropagation());
    (DOC.body || DOC.documentElement).appendChild(panel);
    if (W.PCMC_UI && typeof W.PCMC_UI.makeDraggable === 'function') W.PCMC_UI.makeDraggable(panel, header);

    return { panel, btnMin, btnClose, display, sub, dot, btnStart, btnPause, btnReset, projName, btnExport, sessions };
  }

  /**
   * Builds the compact floating widget DOM and configures drag anchoring.
   * @returns {object}
   */
  function buildWidget() {
    const widget = makeEl('div', { id: 'tt-widget', className: 'tt-widget', style: 'display:none;' });
    const wTime = makeEl('div', { id: 'tt-widget-time', className: 'tt-widget-drag', title: t('tip_drag'), text: '00:00:00' });
    const wPause = makeEl('button', { id: 'tt-widget-pause', className: 'tt-widget-btn', title: t('tip_toggle'), icon: ICONS.tt_play });
    const wExpand = makeEl('button', { id: 'tt-widget-expand', className: 'tt-widget-btn', title: t('tip_expand'), icon: ICONS.tt_expand });
    widget.append(wTime, wPause, wExpand);
    (DOC.body || DOC.documentElement).appendChild(widget);

    wTime.addEventListener('mousedown', () => {
      if (widget.style.right === 'auto') return;
      const rect = widget.getBoundingClientRect();
      widget.style.right = 'auto';
      widget.style.bottom = 'auto';
      widget.style.left = rect.left + 'px';
      widget.style.top = rect.top + 'px';
    }, { once: true });
    if (W.PCMC_UI && typeof W.PCMC_UI.makeDraggable === 'function') W.PCMC_UI.makeDraggable(widget, wTime);
    return { widget, wTime, wPause, wExpand };
  }

  /**
   * Builds the ModPanel-compatible launcher button with explicit data-pcmc-panel-btn flag.
   * @returns {HTMLButtonElement}
   */
  function buildMainButton() {
    const btn = makeEl('button', {
      id: 'time-tracker-button',
      title: t('title'),
      attrs: { 'data-pcmc-panel-btn': 'true', type: 'button' },
      style: 'position:fixed;bottom:120px;right:20px;z-index:9000;width:32px;height:32px;background:rgb(var(--neutral-800));color:rgb(var(--neutral-200));border:1px solid rgb(var(--neutral-600));border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:all 0.2s;',
      icon: ICONS.tt_main
    });
    (DOC.body || DOC.documentElement).appendChild(btn);
    return btn;
  }

  /**
   * Removes any stale DOM elements left from a prior load attempt before rebuilding UI.
   */
  function removeExistingUi() {
    ['tt-panel', 'tt-widget', 'time-tracker-button'].forEach((id) => {
      const node = DOC.getElementById(id);
      if (node) node.remove();
    });
  }

  /**
   * Attaches click handlers for panel, widget, and launcher button.
   */
  function bindUiEvents() {
    els.mainBtn.addEventListener('click', () => {
      const willOpen = els.panel.style.display !== 'flex';
      els.panel.style.display = willOpen ? 'flex' : 'none';
      els.widget.style.display = 'none';
      if (!willOpen) return;
      update();
      if (W.PCMC_UI && typeof W.PCMC_UI.bringWindowToFront === 'function') W.PCMC_UI.bringWindowToFront(els.panel);
    });
    els.btnMin.addEventListener('click', () => {
      els.panel.style.display = 'none';
      els.widget.style.display = 'flex';
      update();
    });
    els.btnClose.addEventListener('click', () => {
      els.panel.style.display = 'none';
      els.widget.style.display = 'none';
    });
    els.wExpand.addEventListener('click', () => {
      els.widget.style.display = 'none';
      els.panel.style.display = 'flex';
      update();
      if (W.PCMC_UI && typeof W.PCMC_UI.bringWindowToFront === 'function') W.PCMC_UI.bringWindowToFront(els.panel);
    });
    els.btnStart.addEventListener('click', () => start(null));
    els.btnPause.addEventListener('click', () => { autoPausedProjectId = null; pause('manual'); });
    els.btnReset.addEventListener('click', reset);
    els.btnExport.addEventListener('click', exportCSV);
    els.wPause.addEventListener('click', () => {
      if (rec.running) { autoPausedProjectId = null; pause('manual'); }
      else start(null);
    });
  }

  /**
   * Creates all UI components, binds events, and performs the initial render.
   */
  function initUi() {
    removeExistingUi();
    els = Object.assign({}, buildPanel(), buildWidget(), { mainBtn: buildMainButton() });
    bindUiEvents();
    render();
  }

  /**
   * Formats milliseconds as HH:MM:SS.
   * @param {number} ms
   * @returns {string}
   */
  function formatDuration(ms) {
    const pad = (n) => String(n).padStart(2, '0');
    const secTotal = Math.floor(Math.max(0, ms) / 1000);
    return `${pad(Math.floor(secTotal / 3600))}:${pad(Math.floor((secTotal % 3600) / 60))}:${pad(secTotal % 60)}`;
  }

  /**
   * Renders a single session log row safely using textContent.
   * @param {object} session
   * @returns {HTMLElement}
   */
  function createSessionRow(session) {
    const end = session.end || now();
    const dur = session.dur != null ? session.dur : Math.max(0, end - session.start);
    const row = makeEl('div', { className: 'tt-session-row' });

    const left = makeEl('span', { text: new Date(session.start).toLocaleString() });
    if (session.startReason && REASON_LABELS[session.startReason]) {
      left.append(DOC.createElement('br'), makeEl('span', { className: 'tt-session-note', text: t(REASON_LABELS[session.startReason]) }));
    }

    const right = makeEl('span', { style: 'text-align:right;', text: formatDuration(dur) });
    if (session.endReason && REASON_LABELS[session.endReason]) {
      right.append(DOC.createElement('br'), makeEl('span', { className: 'tt-session-note', text: t(REASON_LABELS[session.endReason]) }));
    }

    row.append(left, right);
    return row;
  }

  /**
   * Updates controls, project label, recent session list, and ticker state.
   */
  function render() {
    switchIfNeeded();
    els.projName.textContent = (store[proj.id] && store[proj.id].name) || proj.display;
    els.btnStart.disabled = Boolean(rec.running);
    els.btnPause.disabled = !rec.running;
    if (els.wPause) {
      els.wPause.innerHTML = rec.running ? ICONS.tt_pause : ICONS.tt_play;
      els.wPause.style.color = rec.running ? 'rgb(var(--accent-500))' : 'rgb(var(--neutral-400))';
    }
    const frag = DOC.createDocumentFragment();
    const recent = rec.sessions.slice(-VISIBLE_SESSIONS).reverse();
    recent.forEach((s) => frag.appendChild(createSessionRow(s)));
    els.sessions.textContent = '';
    els.sessions.appendChild(frag);
    syncTicker();
  }

  /**
   * Assigns an unsaved timestamp ID only once so Pause/Start preserves the active unsaved timer.
   */
  function ensureUnsavedId() {
    const idNow = String(W.__PL_PROJECT__ID || 'unsaved');
    if (!UNSAVED_PLAIN_RE.test(idNow)) return;
    const disp = W.__PL_PROJECT__DISPLAY || 'UNSAVED';
    const newId = 'unsaved#' + now();
    W.__PL_PROJECT__ID = newId;
    W.__PL_PROJECT__DISPLAY = disp;
    try {
      W.dispatchEvent(new CustomEvent('pl-project-changed', {
        detail: { prev: { id: idNow, display: disp }, current: { id: newId, display: disp } }
      }));
    } catch (_) {}
  }

  /**
   * Starts tracking time for the active project.
   * @param {string|null} reason
   */
  function start(reason) {
    ensureUnsavedId();
    switchIfNeeded();
    if (rec.running) return;
    autoPausedProjectId = null;
    rec.running = true;
    rec.lastStartAt = now();
    rec.sessions.push({
      start: rec.lastStartAt,
      end: null,
      dur: null,
      startReason: typeof reason === 'string' ? reason : null,
      endReason: null
    });
    if (rec.sessions.length > MAX_STORED_SESSIONS) {
      rec.sessions.splice(0, rec.sessions.length - MAX_STORED_SESSIONS);
    }
    persist();
    render();
  }

  /**
   * Pauses tracking time for the active project.
   * @param {string|null} reason
   */
  function pause(reason) {
    switchIfNeeded();
    if (!finishActiveSession(reason)) return;
    persist();
    render();
  }

  /**
   * Prompts the user and clears tracked duration and session history for the current project.
   */
  function reset() {
    switchIfNeeded();
    const doReset = () => {
      autoPausedProjectId = null;
      rec.totalMs = 0;
      rec.lastStartAt = null;
      rec.running = false;
      rec.sessions = [];
      persist();
      render();
    };
    if (W.PCMC_UI && typeof W.PCMC_UI.showDialog === 'function') {
      W.PCMC_UI.showDialog(t('title'), t('msg_reset'), [
        { label: t('btn_ok'), primary: true, danger: true, action: doReset },
        { label: t('btn_cancel') }
      ]);
      return;
    }
    if (confirm(t('msg_reset'))) doReset();
  }

  /**
   * Escapes a CSV cell and neutralizes spreadsheet formula injection prefixes.
   * @param {unknown} value
   * @returns {string}
   */
  function csvCell(value) {
    const str = String(value == null ? '' : value);
    const safe = CSV_FORMULA_RE.test(str) ? "'" + str : str;
    return '"' + safe.replace(/"/g, '""') + '"';
  }

  /**
   * Exports current project sessions to a UTF-8 BOM CSV file with real CRLF/LF newlines.
   */
  function exportCSV() {
    switchIfNeeded();
    const projName = (store[proj.id] && store[proj.id].name) || proj.display;
    const rows = [['project_id', 'project_name', 'start_iso', 'end_iso', 'duration_seconds']];
    rec.sessions.forEach((s) => {
      const end = s.end || now();
      const dur = s.dur != null ? s.dur : Math.max(0, end - s.start);
      rows.push([proj.id, projName, new Date(s.start).toISOString(), new Date(end).toISOString(), Math.round(dur / 1000)]);
    });
    const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = DOC.createElement('a');
    a.href = url;
    a.download = 'time-tracker.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    if (W.PCMC_UI && typeof W.PCMC_UI.showToast === 'function') W.PCMC_UI.showToast(t('toast_csv_exported'), 'success');
  }

  function setTextIfChanged(el, value) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  function setStyleIfChanged(el, prop, value) {
    if (el && el.style[prop] !== value) el.style[prop] = value;
  }

  function isVisible(el) {
    return Boolean(el && el.style.display !== 'none');
  }

  /**
   * Updates visible clock readouts and launcher state without triggering redundant DOM mutations.
   */
  function update() {
    try {
      const isRunning = Boolean(rec && rec.running);
      const ms = rec ? rec.totalMs + (isRunning && rec.lastStartAt ? Math.max(0, now() - rec.lastStartAt) : 0) : 0;
      const timeStr = formatDuration(ms);

      if (isVisible(els.panel)) {
        setTextIfChanged(els.display, timeStr);
        setTextIfChanged(els.sub, '.' + Math.floor((ms % 1000) / 100));
        const secWhole = Math.floor(ms / 1000);
        if (isRunning && els.dot && secWhole !== lastSec) {
          els.dot.style.opacity = '1';
          requestAnimationFrame(() => { els.dot.style.opacity = '0.3'; });
          lastSec = secWhole;
        }
      }
      if (isVisible(els.widget)) setTextIfChanged(els.wTime, timeStr);
      if (els.mainBtn) {
        setStyleIfChanged(els.mainBtn, 'color', isRunning ? 'rgb(var(--accent-500))' : 'rgb(var(--neutral-200))');
        setStyleIfChanged(els.mainBtn, 'borderColor', isRunning ? 'rgb(var(--accent-500))' : 'rgb(var(--neutral-600))');
      }
    } catch (_) {}
  }

  function stopTicker() {
    if (!ticker) return;
    clearInterval(ticker);
    ticker = 0;
  }

  function startTicker() {
    if (ticker) return;
    ticker = setInterval(update, TICK_MS);
  }

  function syncTicker() {
    if (rec && rec.running) startTicker();
    else stopTicker();
    update();
  }

  function handleWindowBlur() {
    if (!rec.running) return;
    autoPausedProjectId = proj.id;
    pause('blur');
  }

  function handleWindowFocus() {
    if (!autoPausedProjectId || autoPausedProjectId !== proj.id) return;
    start('focus');
  }

  function handleBeforeUnload() {
    stopTicker();
    if (finishActiveSession('unload')) persist();
  }

  /**
   * Initializes styles, UI, and lifecycle listeners.
   */
  function boot() {
    injectStyles();
    initUi();
    syncTicker();
    W.addEventListener('pl-project-changed', () => { switchIfNeeded(); syncTicker(); });
    W.addEventListener('blur', handleWindowBlur);
    W.addEventListener('focus', handleWindowFocus);
    W.addEventListener('beforeunload', handleBeforeUnload);
  }

  if (DOC.readyState === 'loading') DOC.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();