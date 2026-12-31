/**
 * @data-map Plasticity_AutosaveManager_allpc Storage Architecture
 * - Storage: Mods_data/Storage/pcmc_autosave_manager.json (neutral UI state: windowPos, filters)
 * - LocalStorage (Personal/Sensitive): 'pcmc_autosave_roots' (personal scan folder paths on PC)
 */

;(function () {
  'use strict';

  const api = window.__plasticity_mods_api;
  if (!api) return;

  const MOD_ID = 'pcmc_autosave_manager';
  const MOD_VERSION = '1.1.1';
  const ROOTS_LS_KEY = 'pcmc_autosave_roots';
  const COMMAND_ID = 'command:pcmc-mod:autosave-manager';
  const TOGGLE_BTN_ID = 'pcmc-autosave-manager-toggle-btn';
  const CLEANUP_KEY = '__pcmc_autosave_manager_cleanup';
  const VALID_SORTS = new Set(['newest', 'oldest', 'largest', 'smallest']);
  const VALID_AGES = new Set([0, 1, 7, 30, 90]);
  const SKIP_DIRS = new Set([
    'node_modules', '.git', '.svn',
    'windows', 'program files', 'program files (x86)', 'winsxs',
    'system32', 'syswow64', 'windowsapps', 'msocache', 'programdata',
    '$recycle.bin', 'system volume information',
    'steamapps', 'steam', 'epic games', 'riot games'
  ]);
  const AUTOSAVE_DIR_NAMES = new Set([
    'autosave', 'autosaves', 'auto-save',
    'recovery', 'backup', 'backups', 'crash', 'crashes'
  ]);
  const AUTOSAVE_PATH_TOKENS = ['autosave', 'auto-save', 'recovery', 'backup', 'backups', 'crash'];
  const DEFAULT_WINDOW_POS = { top: 100, left: 150, width: 920, height: 600 };
  const DEFAULT_FILTERS = { query: '', onlyAutosaveFolders: true, olderThanDays: 0, sort: 'newest' };
  const TICK_BUDGET_MS = 10;

  if (typeof window[CLEANUP_KEY] === 'function') {
    try { window[CLEANUP_KEY](); } catch (_) {}
  }

  /**
   * Checks own property safely without prototype lookup.
   * @param {Object} obj
   * @param {string} key
   * @returns {boolean}
   */
  function hasOwn(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  /**
   * Detects active Ghost Mode flag.
   * @returns {boolean}
   */
  function isGhostMode() {
    if (window.__pcmc_ghost_mode === true) return true;
    try { return localStorage.getItem('pcmc_ghost_mode') === '1'; } catch (_) { return false; }
  }

  /**
   * Requires a Node module preferring injector API over global require.
   * @param {string} name
   * @returns {*|null}
   */
  function safeRequire(name) {
    if (api && typeof api.require === 'function') {
      try { return api.require(name); } catch (_) {}
    }
    if (typeof require === 'function') {
      try { return require(name); } catch (_) {}
    }
    return null;
  }

  const fs = (api && api.fs) || safeRequire('fs');
  const path = (api && api.path) || safeRequire('path');
  const os = safeRequire('os');
  const proc = (api && api.process) || (typeof process !== 'undefined' ? process : null);
  const childProc = safeRequire('child_process');
  const electronMod = safeRequire('electron');
  const electronShell = electronMod && electronMod.shell ? electronMod.shell : null;
  const hasNodeFS = !!(fs && path);

  // --- SVG Icons ---
  const FALLBACK_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>';
  const CROSS_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

  // --- Localization ---
  const langData = {
    en: {
      mod_title: 'Autosave Manager',
      search_placeholder: 'Search (name / path / project)...',
      only_autosaves: 'Autosave folders only',
      older_than: 'Older than',
      any: 'Any',
      '1_day': '1 day',
      '7_days': '7 days',
      '30_days': '30 days',
      '90_days': '90 days',
      sort: 'Sort',
      sort_newest: 'Newest',
      sort_oldest: 'Oldest',
      sort_largest: 'Largest',
      sort_smallest: 'Smallest',
      sel_all: 'All',
      sel_none: 'None',
      roots_header: 'Search roots',
      fast_roots: 'Fast',
      all_pc_roots: 'All PC',
      add_root: 'Add root',
      remove_root: 'Remove root',
      no_roots: 'No roots configured.',
      scan: 'Scan',
      stop: 'Stop',
      delete_selected: 'Delete selected',
      delete_btn: 'Delete',
      cancel: 'Cancel',
      confirm_delete_title: 'Confirm Deletion',
      found: 'Found',
      selected: 'Selected',
      details: 'Details',
      select_item_hint: 'Select an item from the list.',
      no_files: 'No files found. Click Scan.',
      hidden_by_filters: 'All found files ({count}) are hidden by filters.',
      show_in_folder: 'Show in folder',
      delete: 'Delete',
      name_label: 'Name',
      modified_label: 'Modified',
      size_label: 'Size',
      path_label: 'Path',
      unknown_project: 'Unknown',
      ready: 'Ready',
      no_fs_access: 'No filesystem access in this Plasticity build.',
      trash_unavailable: 'Recycle Bin/Trash API is unavailable; permanent deletion is disabled.',
      core_required: 'PCMC_UI Core is required to open Autosave Manager.',
      scanning: 'Scanning...',
      deleting: 'Deleting...',
      confirm_delete: 'Move {count} autosave file(s) ({size}) to Recycle Bin/Trash?',
      delete_success: 'Deleted: {count}',
      delete_errors: 'Failed to delete: {count}',
      nothing_selected: 'Nothing selected',
      scan_complete: 'Scan complete: {count} found',
      scan_complete_filtered: 'Scan complete: showing {visible} of {count}',
      scan_canceled: 'Scan canceled',
      roots_reset_fast: 'Roots reset to Fast',
      roots_reset_all_pc: 'Roots reset to All PC',
      folder_not_found: 'Folder does not exist: {path}',
      no_roots_configured: 'No scan roots configured.',
      enter_path_hint: 'Enter or paste a folder path:',
      dialog_error: 'Could not open folder picker.'
    }
  };

  let currentLang = 'en';

  /**
   * Validates a BCP-47 language tag to prevent path traversal.
   * @param {string|null} raw
   * @returns {string}
   */
  function normalizeLangTag(raw) {
    if (typeof raw !== 'string') return 'en';
    const trimmed = raw.trim();
    return /^[a-z]{2}(-[a-z]{2})?$/i.test(trimmed) ? trimmed.toLowerCase() : 'en';
  }

  /**
   * Builds ordered list of localization file candidates.
   * @param {string} langTag
   * @returns {string[]}
   */
  function getLangFileCandidates(langTag) {
    const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
    if (!baseDir || !hasNodeFS) return [];
    const modsRoot = path.dirname(baseDir);
    const versionDirs = fs.existsSync(modsRoot)
      ? fs.readdirSync(modsRoot, { withFileTypes: true })
          .filter(d => d.isDirectory() && /^Mods_\d/i.test(d.name))
          .map(d => d.name)
          .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      : [];
    const baseCode = langTag.split('-')[0];
    const tags = baseCode !== langTag ? [langTag, baseCode] : [langTag];
    const out = [];
    tags.forEach(tag => {
      const fileName = `Plasticity_AutosaveManager_allpc_lang_${tag}.json`;
      out.push(path.join(baseDir, fileName), path.join(modsRoot, 'localization', fileName));
      versionDirs.forEach(dir => out.push(path.join(modsRoot, dir, 'localization', fileName)));
    });
    return out;
  }

  /**
   * Loads translations for the active language if available.
   * @returns {void}
   */
  function loadTranslations() {
    const sysRaw = (navigator.language || 'en').toLowerCase();
    let bootRaw = null;
    try { bootRaw = localStorage.getItem('pls_boot_lang'); } catch (_) {}
    currentLang = normalizeLangTag(bootRaw || sysRaw);
    if (currentLang === 'en' || !hasNodeFS) return;

    try {
      const candidates = getLangFileCandidates(currentLang);
      const found = candidates.find(p => fs.existsSync(p));
      if (!found) return;
      const parsed = JSON.parse(fs.readFileSync(found, 'utf-8'));
      const baseCode = currentLang.split('-')[0];
      const target = (parsed[currentLang] && typeof parsed[currentLang] === 'object')
        ? parsed[currentLang]
        : (parsed[baseCode] && typeof parsed[baseCode] === 'object' ? parsed[baseCode] : parsed);
      langData[currentLang] = Object.assign({}, langData.en, target);
    } catch (e) {
      console.error('[PCMC] [AutosaveManager] I18N Error:', e);
    }
  }

  loadTranslations();

  /**
   * Translates a key using the loaded language dictionary.
   * @param {string} key
   * @returns {string}
   */
  function t(key) {
    const dict = hasOwn(langData, currentLang) ? langData[currentLang] : langData.en;
    if (hasOwn(dict, key)) return dict[key];
    return hasOwn(langData.en, key) ? langData.en[key] : key;
  }

  /**
   * Formats a localized string with placeholder substitution.
   * @param {string} key
   * @param {Object} params
   * @returns {string}
   */
  function tFormat(key, params = {}) {
    let str = t(key);
    Object.keys(params).forEach(p => {
      str = str.replace(`{${p}}`, String(params[p]));
    });
    return str;
  }

  // --- Utilities ---
  function nowMs() { return Date.now(); }

  function pad2(n) {
    const v = n || 0;
    return v < 10 ? `0${v}` : String(v);
  }

  function fmtBytes(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let n = Math.max(0, Number(bytes) || 0);
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${i === 0 ? Math.round(n) : Math.round(n * 10) / 10} ${units[i]}`;
  }

  function fmtDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getPlatform() {
    return (proc && proc.platform) ? String(proc.platform) : '';
  }

  function getEnv(name) {
    return (proc && proc.env && proc.env[name]) ? String(proc.env[name]) : null;
  }

  function normPath(p) {
    if (!p) return '';
    const s = String(p);
    try { return (path && path.normalize) ? path.normalize(s) : s; } catch (_) { return s; }
  }

  function pathKey(p) {
    const n = normPath(p);
    return getPlatform() === 'win32' ? n.toLowerCase() : n;
  }

  function joinPath(a, b) {
    if (path && path.join) return path.join(a, b);
    if (!a) return b;
    if (!b) return a;
    const sep = a.includes('\\') ? '\\' : '/';
    return a.endsWith(sep) ? a + b : a + sep + b;
  }

  function basename(p) {
    try { if (path && path.basename) return path.basename(p); } catch (_) {}
    const s = String(p || '');
    const idx = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
    return idx >= 0 ? s.slice(idx + 1) : s;
  }

  function dirname(p) {
    try { if (path && path.dirname) return path.dirname(p); } catch (_) {}
    const s = String(p || '');
    const idx = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
    return idx >= 0 ? s.slice(0, idx) : '';
  }

  function existsDir(p) {
    if (!hasNodeFS || !p) return false;
    try {
      const st = fs.statSync(p);
      return !!(st && typeof st.isDirectory === 'function' && st.isDirectory());
    } catch (_) {
      return false;
    }
  }

  function addUniqueDir(list, candidate) {
    const p = normPath(candidate);
    if (!p || !existsDir(p)) return;
    const key = pathKey(p);
    if (!list.some(item => pathKey(item) === key)) list.push(p);
  }

  /**
   * Reads directory entries preferring Dirent objects without relying on function arity.
   * @param {string} dir
   * @returns {Array|null}
   */
  function safeReaddir(dir) {
    if (!hasNodeFS) return null;
    try { return fs.readdirSync(dir, { withFileTypes: true }); } catch (_) {}
    try { return fs.readdirSync(dir); } catch (_) { return null; }
  }

  function isDirent(obj) {
    return !!(obj && typeof obj === 'object' && typeof obj.name === 'string' && typeof obj.isDirectory === 'function');
  }

  function isAutosaveDirName(name) {
    return AUTOSAVE_DIR_NAMES.has(String(name || '').toLowerCase());
  }

  function isProbablyAutosavePath(p) {
    const lp = String(p || '').toLowerCase();
    return AUTOSAVE_PATH_TOKENS.some(tok => lp.includes(tok));
  }

  /**
   * Checks strict .plasticity extension to avoid matching sidecar JSON/backup files.
   * @param {string} name
   * @returns {boolean}
   */
  function isProjectFileName(name) {
    return String(name || '').toLowerCase().endsWith('.plasticity');
  }

  function guessProjectName(filePath) {
    const baseName = basename(filePath);
    const cleaned = baseName
      .replace(/\.plasticity$/i, '')
      .replace(/\s*\(?autosave\)?$/i, '')
      .replace(/[_\-\s]+autosave$/i, '')
      .replace(/[_\-\s]+recovery$/i, '')
      .replace(/[_\-\s]+backup$/i, '')
      .replace(/\s*\(\d+\)$/i, '')
      .trim();
    if (cleaned) return cleaned;
    return basename(dirname(filePath)) || t('unknown_project');
  }

  function shouldSkipDir(dirName) {
    const n = String(dirName || '').toLowerCase();
    if (SKIP_DIRS.has(n)) return true;
    if (n === '.cache' || n === 'cache' || n === 'caches') return !n.includes('plasticity');
    return false;
  }

  function isWindowsDriveRoot(p) {
    let s = String(p || '').replace(/\//g, '\\');
    if (s.length === 2 && s.charAt(1) === ':') s += '\\';
    return /^[a-z]:\\$/i.test(s);
  }

  function isWideRoot(p) {
    if (getPlatform() === 'win32') return isWindowsDriveRoot(p);
    return ['/', '/Users', '/home', '/Volumes', '/mnt', '/media'].includes(String(p || ''));
  }

  // --- Root Discovery ---
  /**
   * Returns fast default directories where Plasticity stores saves/autosaves.
   * @returns {string[]}
   */
  function getFastRoots() {
    const roots = [];
    if (!hasNodeFS) return roots;
    const home = getEnv('USERPROFILE') || getEnv('HOME') || (os && os.homedir ? os.homedir() : null);
    const appdata = getEnv('APPDATA');
    const localappdata = getEnv('LOCALAPPDATA');
    const temp = getEnv('TEMP') || getEnv('TMP') || (os && os.tmpdir ? os.tmpdir() : null);

    if (home) {
      ['.plasticity', '.plasticity/autosave', 'Documents/Plasticity', 'Documents/Plasticity/Autosave',
        'Documents/Plasticity/Autosaves', 'Documents/Plasticity/Backups',
        'AppData/Roaming/Plasticity', 'AppData/Roaming/Plasticity/Autosave',
        'AppData/Local/Plasticity', 'AppData/Local/Plasticity/Autosave'].forEach(rel => {
        addUniqueDir(roots, joinPath(home, rel));
      });
    }
    if (appdata) {
      ['Plasticity', 'Plasticity/Autosave'].forEach(rel => addUniqueDir(roots, joinPath(appdata, rel)));
    }
    if (localappdata) {
      ['Plasticity', 'Plasticity/Autosave'].forEach(rel => addUniqueDir(roots, joinPath(localappdata, rel)));
    }
    if (temp) {
      ['plasticity', 'plasticity-backup', 'plasticity/autosave', 'plasticity/autosaves',
        'plasticity-backup/autosave', 'plasticity-backup/autosaves',
        'plasticity/backups', 'plasticity-backup/backups',
        'plasticity/recovery', 'plasticity-backup/recovery'].forEach(rel => {
        addUniqueDir(roots, joinPath(temp, rel));
      });
    }
    if (!roots.length && home) addUniqueDir(roots, joinPath(home, 'Documents'));
    return roots;
  }

  /**
   * Returns full-PC root directories (only used when explicitly requested).
   * @returns {string[]}
   */
  function getAllPcRoots() {
    const roots = [];
    if (!hasNodeFS) return roots;
    if (getPlatform() === 'win32') {
      for (let c = 65; c <= 90; c++) addUniqueDir(roots, `${String.fromCharCode(c)}:\\`);
      return roots;
    }
    addUniqueDir(roots, '/');
    return roots;
  }

  // --- State & Storage ---
  function clampWindowPos(pos) {
    const src = (pos && typeof pos === 'object') ? pos : {};
    const vw = (typeof window.innerWidth === 'number' && window.innerWidth > 300) ? window.innerWidth : 1280;
    const vh = (typeof window.innerHeight === 'number' && window.innerHeight > 300) ? window.innerHeight : 720;
    const num = (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
    const width = Math.min(Math.max(600, num(src.width, DEFAULT_WINDOW_POS.width)), vw - 20);
    const height = Math.min(Math.max(400, num(src.height, DEFAULT_WINDOW_POS.height)), vh - 20);
    const left = Math.min(Math.max(0, num(src.left, DEFAULT_WINDOW_POS.left)), Math.max(0, vw - width));
    const top = Math.min(Math.max(0, num(src.top, DEFAULT_WINDOW_POS.top)), Math.max(0, vh - height));
    return { top, left, width, height };
  }

  function normalizeFilters(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const age = parseInt(src.olderThanDays, 10);
    return {
      query: typeof src.query === 'string' ? src.query : DEFAULT_FILTERS.query,
      onlyAutosaveFolders: typeof src.onlyAutosaveFolders === 'boolean'
        ? src.onlyAutosaveFolders
        : DEFAULT_FILTERS.onlyAutosaveFolders,
      olderThanDays: VALID_AGES.has(age) ? age : DEFAULT_FILTERS.olderThanDays,
      sort: VALID_SORTS.has(src.sort) ? src.sort : DEFAULT_FILTERS.sort
    };
  }

  function sanitizeRoots(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(item => typeof item === 'string' && item.trim().length > 0)
      .map(item => normPath(item.trim()));
  }

  function loadInitialState() {
    const rawState = api.storage ? api.storage.get(MOD_ID) : null;
    const src = (rawState && typeof rawState === 'object') ? rawState : {};
    const result = {
      windowPos: clampWindowPos(src.windowPos),
      filters: normalizeFilters(src.filters),
      roots: []
    };
    let migrated = false;
    try {
      const rawRoots = localStorage.getItem(ROOTS_LS_KEY);
      if (rawRoots) result.roots = sanitizeRoots(JSON.parse(rawRoots));
    } catch (_) {}
    if (!result.roots.length) {
      const legacy = sanitizeRoots(src.roots);
      if (legacy.length) {
        result.roots = legacy;
        migrated = true;
      } else {
        result.roots = getFastRoots();
      }
    }
    return { state: result, migrated };
  }

  const initLoad = loadInitialState();
  const state = initLoad.state;

  /**
   * Persists neutral UI state to api.storage and personal roots to localStorage.
   * @returns {void}
   */
  function saveState() {
    try { localStorage.setItem(ROOTS_LS_KEY, JSON.stringify(state.roots || [])); } catch (_) {}
    if (api.storage) {
      api.storage.set(MOD_ID, {
        windowPos: state.windowPos,
        filters: state.filters
      });
    }
  }

  if (initLoad.migrated) saveState();

  // --- Runtime State ---
  const runtime = {
    scanning: false,
    cancelScan: false,
    deleting: false,
    scanTimer: null,
    results: [],
    selected: {},
    selectedCount: 0,
    selectedBytes: 0,
    activePath: null,
    progress: { dirsSeen: 0, filesSeen: 0, matches: 0, startedAt: 0 }
  };

  // --- Notifications ---
  function showToast(msg, type = 'info') {
    if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
      window.PCMC_UI.showToast(msg, type);
      return;
    }
    const toast = document.createElement('div');
    toast.textContent = msg;
    const bg = type === 'error' ? '#b91c1c' : (type === 'warning' ? '#a16207' : '#27272a');
    toast.style.cssText = `position:fixed;bottom:18px;right:18px;z-index:100200;padding:8px 14px;border-radius:6px;background:${bg};color:#f4f4f5;font-size:12px;box-shadow:0 6px 24px rgba(0,0,0,0.45);`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
  }

  // --- OS Integration ---
  /**
   * Reveals a file in the OS file manager without invoking a shell.
   * @param {string} filePath
   * @returns {void}
   */
  function showItemInFolder(filePath) {
    if (!filePath) return;
    if (electronShell && typeof electronShell.showItemInFolder === 'function') {
      try { electronShell.showItemInFolder(filePath); return; } catch (_) {}
    }
    if (!childProc || typeof childProc.execFile !== 'function') return;
    const plat = getPlatform();
    try {
      if (plat === 'win32') {
        childProc.execFile('explorer.exe', [`/select,${filePath}`], { windowsHide: false }, () => {});
      } else if (plat === 'darwin') {
        childProc.execFile('open', ['-R', filePath], () => {});
      } else {
        childProc.execFile('xdg-open', [dirname(filePath)], () => {});
      }
    } catch (_) {}
  }

  /**
   * Moves a target file to OS Recycle Bin/Trash. Never falls back to permanent deletion.
   * @param {string} targetPath
   * @param {Function} cb
   * @returns {void}
   */
  function moveToTrash(targetPath, cb) {
    if (!electronShell || typeof electronShell.trashItem !== 'function') {
      cb(new Error(t('trash_unavailable')));
      return;
    }
    try {
      const p = electronShell.trashItem(targetPath);
      if (p && typeof p.then === 'function') {
        p.then(() => cb(null)).catch(err => cb(err || new Error('trashItem failed')));
        return;
      }
      cb(new Error(t('trash_unavailable')));
    } catch (e) {
      cb(e || new Error('trashItem failed'));
    }
  }

  // --- UI Helpers ---
  let mainWindowRef = null;

  function makeEl(tag, className, cssText, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (cssText) el.style.cssText = cssText;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function injectToggleButton() {
    if (document.getElementById(TOGGLE_BTN_ID)) return;
    const btn = makeEl('button', 'pcmc-icon-btn');
    btn.id = TOGGLE_BTN_ID;
    btn.setAttribute('data-pcmc-panel-btn', '1');
    btn.setAttribute('data-pcmc-title', t('mod_title'));
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';
    btn.innerHTML = window.PCMC_IconManager
      ? window.PCMC_IconManager.getIcon('save.svg', modDir, FALLBACK_SVG)
      : FALLBACK_SVG;
    btn.onclick = (e) => {
      if (e) e.stopPropagation();
      toggleMainWindow();
    };
    document.body.appendChild(btn);
  }

  function toggleMainWindow() {
    if (mainWindowRef && document.body.contains(mainWindowRef)) {
      closeMainWindow();
    } else {
      openMainWindow();
    }
  }

  function closeMainWindow() {
    if (!mainWindowRef) return;
    if (runtime.scanning) cancelScan();
    const rect = mainWindowRef.getBoundingClientRect();
    if (rect.width >= 200 && rect.height >= 200) {
      state.windowPos = clampWindowPos({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height
      });
      saveState();
    }
    mainWindowRef.remove();
    mainWindowRef = null;
  }

  function buildHeader() {
    const header = makeEl('div', 'pcmc-window-header', 'padding:10px 15px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgb(var(--neutral-700) / 0.5);');
    const titleBox = makeEl('div', '', 'display:flex;align-items:center;gap:8px;font-weight:600;font-size:14px;');
    titleBox.append(
      makeEl('span', '', '', t('mod_title')),
      Object.assign(makeEl('span', 'pcmc-badge', 'font-size:11px;padding:2px 8px;border-radius:999px;background:rgb(var(--accent-500) / 0.2);color:rgb(var(--accent-400));', '0'), { id: 'pcmc-as-badge' })
    );
    const controls = makeEl('div', '', 'display:flex;align-items:center;gap:6px;');
    const btnScan = makeEl('button', 'pcmc-btn pcmc-btn-primary', '', t('scan'));
    btnScan.id = 'pcmc-as-btn-scan';
    btnScan.onclick = () => (runtime.scanning ? cancelScan() : startScan());
    const btnDelete = makeEl('button', 'pcmc-btn pcmc-btn-danger', '', t('delete_selected'));
    btnDelete.onclick = () => { if (!runtime.deleting && !runtime.scanning) deleteSelected(); };
    const closeBtn = makeEl('button', 'pcmc-icon-btn');
    closeBtn.setAttribute('data-pcmc-title', t('cancel'));
    closeBtn.innerHTML = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('cross', '', CROSS_SVG) : CROSS_SVG;
    closeBtn.onclick = closeMainWindow;
    controls.append(btnScan, btnDelete, closeBtn);
    header.append(titleBox, controls);
    return header;
  }

  function buildFilterCard() {
    const card = makeEl('div', '', 'display:flex;flex-direction:column;gap:8px;padding:8px;background:rgb(var(--neutral-800) / 0.4);border-radius:6px;flex-shrink:0;');
    const searchInput = window.PCMC_UI.createSearchInput({
      placeholder: t('search_placeholder'),
      value: state.filters.query,
      variant: 'contained',
      onChange: (val) => { state.filters.query = val; saveState(); renderList(); },
      onClear: () => { state.filters.query = ''; saveState(); renderList(); }
    });
    const row = makeEl('div', '', 'display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;flex-wrap:wrap;');
    const onlyAutos = window.PCMC_UI.createSwitchRow({
      label: t('only_autosaves'),
      checked: state.filters.onlyAutosaveFolders,
      size: 'sm',
      onChange: (val) => { state.filters.onlyAutosaveFolders = val; saveState(); renderList(); }
    });
    onlyAutos.wrapper.style.marginBottom = '0';

    const ageSelect = window.PCMC_UI.createSelectRow({
      label: t('older_than'),
      value: String(state.filters.olderThanDays),
      options: [
        { value: '0', text: t('any') },
        { value: '1', text: t('1_day') },
        { value: '7', text: t('7_days') },
        { value: '30', text: t('30_days') },
        { value: '90', text: t('90_days') }
      ],
      onChange: (val) => {
        const parsed = parseInt(val, 10);
        state.filters.olderThanDays = VALID_AGES.has(parsed) ? parsed : 0;
        saveState();
        renderList();
      }
    });
    ageSelect.wrapper.style.marginBottom = '0';

    const sortSelect = window.PCMC_UI.createSelectRow({
      label: t('sort'),
      value: state.filters.sort,
      options: [
        { value: 'newest', text: t('sort_newest') },
        { value: 'oldest', text: t('sort_oldest') },
        { value: 'largest', text: t('sort_largest') },
        { value: 'smallest', text: t('sort_smallest') }
      ],
      onChange: (val) => { state.filters.sort = VALID_SORTS.has(val) ? val : 'newest'; saveState(); renderList(); }
    });
    sortSelect.wrapper.style.marginBottom = '0';

    const selRow = makeEl('div', '', 'display:flex;gap:6px;align-items:center;');
    const btnAll = makeEl('button', 'pcmc-btn', 'padding:2px 8px;', t('sel_all'));
    btnAll.onclick = selectAllFiltered;
    const btnNone = makeEl('button', 'pcmc-btn', 'padding:2px 8px;', t('sel_none'));
    btnNone.onclick = clearSelection;
    selRow.append(btnAll, btnNone);

    row.append(onlyAutos.wrapper, ageSelect.wrapper, sortSelect.wrapper, selRow);
    card.append(searchInput, row);
    return card;
  }

  function buildRootsCard() {
    const card = makeEl('div', '', 'display:flex;flex-direction:column;gap:6px;padding:8px;background:rgb(var(--neutral-800) / 0.4);border-radius:6px;flex-shrink:0;');
    const hdr = makeEl('div', '', 'display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:600;');
    hdr.appendChild(makeEl('span', '', '', t('roots_header')));
    const btnRow = makeEl('div', '', 'display:flex;gap:4px;');
    const btnFast = makeEl('button', 'pcmc-btn', 'padding:2px 6px;', t('fast_roots'));
    btnFast.onclick = () => { state.roots = getFastRoots(); saveState(); renderRoots(); showToast(t('roots_reset_fast')); };
    const btnAllPc = makeEl('button', 'pcmc-btn', 'padding:2px 6px;', t('all_pc_roots'));
    btnAllPc.onclick = () => { state.roots = getAllPcRoots(); saveState(); renderRoots(); showToast(t('roots_reset_all_pc')); };
    const btnAdd = makeEl('button', 'pcmc-btn pcmc-btn-primary', 'padding:2px 6px;', t('add_root'));
    btnAdd.onclick = addRootFlow;
    btnRow.append(btnFast, btnAllPc, btnAdd);
    hdr.appendChild(btnRow);
    const box = makeEl('div', '', 'display:flex;flex-wrap:wrap;gap:4px;max-height:70px;overflow-y:auto;');
    box.id = 'pcmc-as-roots';
    card.append(hdr, box);
    return card;
  }

  function buildFooter() {
    const footer = makeEl('div', '', 'display:flex;justify-content:space-between;align-items:center;font-size:11px;color:rgb(var(--neutral-400));flex-shrink:0;padding-top:4px;');
    const stats = makeEl('div', '', 'display:flex;gap:12px;');
    const foundEl = makeEl('span', '', '', `${t('found')}: 0`);
    foundEl.id = 'pcmc-as-found';
    const selEl = makeEl('span', '', '', `${t('selected')}: 0`);
    selEl.id = 'pcmc-as-selected';
    const sizeEl = makeEl('span', '', '', '0 B');
    sizeEl.id = 'pcmc-as-size';
    stats.append(foundEl, selEl, sizeEl);
    const statusEl = makeEl('div');
    statusEl.id = 'pcmc-as-status';
    footer.append(stats, statusEl);
    return footer;
  }

  function handleListClick(ev) {
    const row = ev.target && ev.target.closest ? ev.target.closest('.pcmc-as-item') : null;
    if (!row) return;
    const p = row.getAttribute('data-path');
    if (!p) return;
    if (ev.target.getAttribute && ev.target.getAttribute('data-check')) {
      toggleSelect(p, !!ev.target.checked);
    }
    setActiveByPath(p);
  }

  function openMainWindow() {
    if (!window.PCMC_UI) {
      console.error(`[PCMC] [AutosaveManager v${MOD_VERSION}] ${t('core_required')}`);
      showToast(t('core_required'), 'error');
      return;
    }
    if (mainWindowRef && document.body.contains(mainWindowRef)) {
      window.PCMC_UI.bringWindowToFront(mainWindowRef);
      return;
    }
    state.windowPos = clampWindowPos(state.windowPos);
    const win = makeEl('div', 'pcmc-window', `top:${state.windowPos.top}px;left:${state.windowPos.left}px;width:${state.windowPos.width}px;height:${state.windowPos.height}px;display:flex;flex-direction:column;z-index:100050;`);
    mainWindowRef = win;

    const header = buildHeader();
    const body = makeEl('div', '', 'display:flex;gap:10px;padding:10px;flex-grow:1;min-height:0;');
    const left = makeEl('div', '', 'width:55%;display:flex;flex-direction:column;gap:8px;min-height:0;');
    const right = makeEl('div', '', 'width:45%;display:flex;flex-direction:column;gap:8px;min-height:0;');
    const listEl = makeEl('div', 'pcmc-scroll-area', 'flex-grow:1;border:1px solid rgb(var(--neutral-700) / 0.5);border-radius:6px;min-height:0;');
    listEl.id = 'pcmc-as-list';
    listEl.onclick = handleListClick;
    left.append(buildFilterCard(), buildRootsCard(), listEl, buildFooter());

    const detailsCard = makeEl('div', 'pcmc-scroll-area', 'flex-grow:1;padding:10px;background:rgb(var(--neutral-800) / 0.4);border-radius:6px;min-height:0;font-size:12px;');
    detailsCard.id = 'pcmc-as-details';
    right.appendChild(detailsCard);
    body.append(left, right);
    win.append(header, body);
    document.body.appendChild(win);

    window.PCMC_UI.makeDraggable(win, header);
    window.PCMC_UI.makeResizable(win, {
      minWidth: 600,
      minHeight: 400,
      handles: 'right, bottom, bottom-right',
      onResizeEnd: () => {
        state.windowPos.width = win.offsetWidth;
        state.windowPos.height = win.offsetHeight;
        saveState();
      }
    });
    window.PCMC_UI.bringWindowToFront(win);
    renderAll();
  }

  function renderAll() {
    renderRoots();
    renderStatus();
    renderList();
    renderDetails();
    renderKpis();
    updateScanButtonUI();
  }

  function updateScanButtonUI() {
    const btnScan = document.getElementById('pcmc-as-btn-scan');
    if (!btnScan) return;
    btnScan.textContent = runtime.scanning ? t('stop') : t('scan');
    btnScan.className = runtime.scanning ? 'pcmc-btn pcmc-btn-danger' : 'pcmc-btn pcmc-btn-primary';
  }

  function renderRoots() {
    const el = document.getElementById('pcmc-as-roots');
    if (!el) return;
    el.innerHTML = '';
    if (!state.roots.length) {
      el.appendChild(makeEl('div', '', 'font-size:11px;color:rgb(var(--neutral-400));', t('no_roots')));
      return;
    }
    state.roots.forEach(r => {
      const chip = makeEl('div', '', 'display:flex;align-items:center;gap:4px;background:rgb(var(--neutral-700) / 0.5);padding:2px 6px;border-radius:4px;font-size:10px;max-width:240px;');
      chip.title = r;
      const lbl = makeEl('span', '', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', r);
      const rm = makeEl('button', '', 'background:none;border:none;color:rgb(var(--neutral-400));cursor:pointer;padding:0;display:flex;align-items:center;');
      rm.setAttribute('data-pcmc-title', t('remove_root'));
      rm.innerHTML = CROSS_SVG;
      rm.onclick = () => {
        state.roots = state.roots.filter(item => pathKey(item) !== pathKey(r));
        saveState();
        renderRoots();
      };
      chip.append(lbl, rm);
      el.appendChild(chip);
    });
  }

  function renderStatus() {
    const statusEl = document.getElementById('pcmc-as-status');
    if (!statusEl) return;
    if (!hasNodeFS) {
      statusEl.innerHTML = `<span style="color:rgb(239 68 68);">${esc(t('no_fs_access'))}</span>`;
      return;
    }
    if (runtime.scanning) {
      const elapsed = Math.max(1, Math.round((nowMs() - runtime.progress.startedAt) / 1000));
      statusEl.textContent = `${t('scanning')} (${runtime.progress.matches}) • ${elapsed}s`;
      return;
    }
    statusEl.textContent = runtime.deleting ? t('deleting') : t('ready');
  }

  function renderKpis(visibleCount) {
    const foundEl = document.getElementById('pcmc-as-found');
    const selEl = document.getElementById('pcmc-as-selected');
    const sizeEl = document.getElementById('pcmc-as-size');
    const badgeEl = document.getElementById('pcmc-as-badge');
    const total = runtime.results.length;
    const shown = (typeof visibleCount === 'number') ? visibleCount : getFilteredResults().length;
    const countText = shown < total ? `${shown} / ${total}` : String(total);
    if (foundEl) foundEl.textContent = `${t('found')}: ${countText}`;
    if (selEl) selEl.textContent = `${t('selected')}: ${runtime.selectedCount}`;
    if (sizeEl) sizeEl.textContent = fmtBytes(runtime.selectedBytes);
    if (badgeEl) badgeEl.textContent = countText;
  }

  function getFilteredResults() {
    const q = (state.filters.query || '').toLowerCase();
    const onlyAuto = !!state.filters.onlyAutosaveFolders;
    const olderDays = parseInt(state.filters.olderThanDays, 10) || 0;
    const olderCut = olderDays > 0 ? (nowMs() - olderDays * 24 * 3600 * 1000) : 0;

    const out = runtime.results.filter(it => {
      if (!it) return false;
      if (onlyAuto && !it.inAutosaveFolder) return false;
      if (olderCut && it.mtimeMs && it.mtimeMs > olderCut) return false;
      if (!q) return true;
      return (it.name && it.name.toLowerCase().includes(q))
        || (it.project && it.project.toLowerCase().includes(q))
        || (it.path && it.path.toLowerCase().includes(q));
    });

    const s = state.filters.sort;
    out.sort((a, b) => {
      if (s === 'oldest') return (a.mtimeMs || 0) - (b.mtimeMs || 0);
      if (s === 'largest') return (b.size || 0) - (a.size || 0);
      if (s === 'smallest') return (a.size || 0) - (b.size || 0);
      return (b.mtimeMs || 0) - (a.mtimeMs || 0);
    });
    return out;
  }

  function renderList() {
    const listEl = document.getElementById('pcmc-as-list');
    if (!listEl) return;
    const items = getFilteredResults();
    if (!hasNodeFS || !items.length) {
      const msg = !hasNodeFS
        ? t('no_fs_access')
        : (runtime.results.length > 0 ? tFormat('hidden_by_filters', { count: runtime.results.length }) : t('no_files'));
      listEl.innerHTML = `<div style="padding:12px;color:rgb(var(--neutral-400));font-size:11px;">${esc(msg)}</div>`;
      renderKpis(0);
      return;
    }
    const parts = items.map(it => {
      const checked = hasOwn(runtime.selected, it.path) && runtime.selected[it.path];
      const bg = runtime.activePath === it.path ? 'rgb(var(--accent-500) / 0.15)' : 'transparent';
      const parentName = basename(dirname(it.path));
      return `<div class="pcmc-as-item" data-path="${esc(it.path)}" title="${esc(it.path)}" style="display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border-bottom:1px solid rgb(var(--neutral-700) / 0.3);cursor:pointer;background:${bg};">`
        + `<input type="checkbox" data-check="1" ${checked ? 'checked' : ''} style="margin-top:3px;">`
        + `<div style="flex-grow:1;min-width:0;">`
        + `<div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(it.project)}</div>`
        + `<div style="font-size:10px;color:rgb(var(--neutral-400));display:flex;gap:8px;flex-wrap:wrap;">`
        + `<span>${esc(fmtDate(it.mtimeMs))}</span><span>${esc(fmtBytes(it.size))}</span>`
        + `<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:140px;">${esc(parentName)}</span>`
        + `<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px;">${esc(it.name)}</span>`
        + `</div></div></div>`;
    });
    listEl.innerHTML = parts.join('');
    renderKpis(items.length);
  }

  /**
   * Updates active row highlight in place to preserve scroll position.
   * @param {string} p
   * @returns {void}
   */
  function setActiveByPath(p) {
    const prev = runtime.activePath;
    runtime.activePath = p;
    const listEl = document.getElementById('pcmc-as-list');
    if (listEl) {
      listEl.querySelectorAll('.pcmc-as-item').forEach(row => {
        const rp = row.getAttribute('data-path');
        if (rp === prev) row.style.background = 'transparent';
        if (rp === p) row.style.background = 'rgb(var(--accent-500) / 0.15)';
      });
    }
    renderDetails();
  }

  function renderDetails() {
    const detailsEl = document.getElementById('pcmc-as-details');
    if (!detailsEl) return;
    const it = runtime.activePath ? runtime.results.find(r => r && r.path === runtime.activePath) : null;
    if (!it) {
      detailsEl.innerHTML = `<div style="color:rgb(var(--neutral-400));">${esc(t('select_item_hint'))}</div>`;
      return;
    }
    detailsEl.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">`
      + `<div style="font-size:13px;font-weight:600;">${esc(it.project)}</div>`
      + `<div style="display:flex;gap:6px;">`
      + `<button class="pcmc-btn" id="pcmc-as-openfolder">${esc(t('show_in_folder'))}</button>`
      + `<button class="pcmc-btn pcmc-btn-danger" id="pcmc-as-deleteone">${esc(t('delete'))}</button>`
      + `</div></div>`
      + `<div style="display:flex;flex-direction:column;gap:4px;color:rgb(var(--neutral-300));line-height:1.4;">`
      + `<div><b>${esc(t('name_label'))}:</b> ${esc(it.name)}</div>`
      + `<div><b>${esc(t('modified_label'))}:</b> ${esc(fmtDate(it.mtimeMs))}</div>`
      + `<div><b>${esc(t('size_label'))}:</b> ${esc(fmtBytes(it.size))}</div>`
      + `<div style="margin-top:6px;word-break:break-all;"><b>${esc(t('path_label'))}:</b><br><span style="color:rgb(var(--neutral-400));font-family:monospace;font-size:11px;">${esc(it.path)}</span></div>`
      + `</div>`;
    const btnOpen = document.getElementById('pcmc-as-openfolder');
    if (btnOpen) btnOpen.onclick = () => showItemInFolder(it.path);
    const btnDel = document.getElementById('pcmc-as-deleteone');
    if (btnDel) btnDel.onclick = () => {
      if (runtime.deleting || runtime.scanning) return;
      deletePaths([it.path]);
    };
  }

  function recomputeSelectionKpis() {
    const byPath = new Map();
    runtime.results.forEach(it => { if (it) byPath.set(it.path, it.size || 0); });
    let cnt = 0;
    let bytes = 0;
    Object.keys(runtime.selected).forEach(p => {
      if (hasOwn(runtime.selected, p) && runtime.selected[p]) {
        cnt++;
        bytes += byPath.get(p) || 0;
      }
    });
    runtime.selectedCount = cnt;
    runtime.selectedBytes = bytes;
  }

  function toggleSelect(p, on) {
    if (!p) return;
    runtime.selected[p] = !!on;
    recomputeSelectionKpis();
    renderKpis();
  }

  function clearSelection() {
    runtime.selected = {};
    recomputeSelectionKpis();
    renderList();
  }

  function selectAllFiltered() {
    getFilteredResults().forEach(it => { runtime.selected[it.path] = true; });
    recomputeSelectionKpis();
    renderList();
  }

  // --- Root Picker ---
  function promptPathFallback() {
    if (!window.PCMC_UI || typeof window.PCMC_UI.showPrompt !== 'function') {
      showToast(t('dialog_error'), 'error');
      return;
    }
    window.PCMC_UI.showPrompt(t('enter_path_hint'), '', (val) => {
      if (typeof val === 'string' && val.trim()) addRoot(val.trim().replace(/[\\/]+$/, ''));
    });
  }

  function openWindowsFolderPicker() {
    if (!childProc || typeof childProc.execFile !== 'function') {
      promptPathFallback();
      return;
    }
    const psScript = '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;Add-Type -AssemblyName System.Windows.Forms;$f=New-Object System.Windows.Forms.FolderBrowserDialog;if($f.ShowDialog() -eq "OK"){Write-Output $f.SelectedPath}';
    childProc.execFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-Command', psScript],
      { windowsHide: true, timeout: 120000 },
      (err, stdout) => {
        if (err) {
          promptPathFallback();
          return;
        }
        const selected = String(stdout || '').trim().replace(/[\\/]+$/, '');
        if (selected) addRoot(selected);
      }
    );
  }

  /**
   * Opens a folder picker dialog with Windows PowerShell STA/UTF-8 and PCMC_UI prompt fallbacks.
   * @returns {Promise<void>}
   */
  async function addRootFlow() {
    if (runtime.scanning || runtime.deleting) return;
    if (api && api.dialog && typeof api.dialog.showOpenDialog === 'function') {
      try {
        const result = await api.dialog.showOpenDialog({ properties: ['openDirectory'] });
        if (!result.canceled && result.filePaths && result.filePaths.length > 0) {
          addRoot(result.filePaths[0].replace(/[\\/]+$/, ''));
        }
        return;
      } catch (e) {
        console.error('[PCMC] [AutosaveManager] showOpenDialog error:', e);
      }
    }
    if (getPlatform() === 'win32') {
      openWindowsFolderPicker();
      return;
    }
    promptPathFallback();
  }

  function addRoot(p) {
    if (!p) return;
    const normalized = normPath(String(p));
    if (hasNodeFS && !existsDir(normalized)) {
      showToast(tFormat('folder_not_found', { path: normalized }), 'error');
      return;
    }
    const key = pathKey(normalized);
    if (!state.roots.some(item => pathKey(item) === key)) {
      state.roots.push(normalized);
      saveState();
      renderRoots();
    }
  }

  // --- Scanning ---
  function cancelScan() {
    if (!runtime.scanning) return;
    runtime.cancelScan = true;
    if (runtime.scanTimer) {
      clearTimeout(runtime.scanTimer);
      runtime.scanTimer = null;
    }
    runtime.scanning = false;
    updateScanButtonUI();
    renderStatus();
    renderList();
    showToast(t('scan_canceled'), 'info');
  }

  function createBfsQueue() {
    const prio = [];
    const norm = [];
    let prioIdx = 0;
    let normIdx = 0;
    return {
      push(item, isPriority) {
        if (isPriority) prio.push(item);
        else norm.push(item);
      },
      shift() {
        if (prioIdx < prio.length) return prio[prioIdx++];
        if (normIdx < norm.length) return norm[normIdx++];
        return null;
      },
      hasMore() {
        return prioIdx < prio.length || normIdx < norm.length;
      },
      clear() {
        prio.length = 0;
        norm.length = 0;
        prioIdx = 0;
        normIdx = 0;
      }
    };
  }

  function isImportantDir(name, fullPath) {
    const n = String(name || '').toLowerCase();
    return n.includes('plasticity') || isAutosaveDirName(n) || isProbablyAutosavePath(fullPath);
  }

  function shouldSkipWideSubdir(dirBaseLower, nameLower) {
    if (dirBaseLower === 'appdata') {
      return !(['local', 'roaming', 'locallow'].includes(nameLower) || nameLower.includes('plasticity') || isAutosaveDirName(nameLower));
    }
    if (dirBaseLower === 'local' || dirBaseLower === 'roaming' || dirBaseLower === 'locallow') {
      return !(nameLower.includes('plasticity') || isAutosaveDirName(nameLower));
    }
    return false;
  }

  function recordResult(filePath, seenFiles, maxResults) {
    if (runtime.results.length >= maxResults) return;
    const key = pathKey(filePath);
    if (seenFiles.has(key)) return;
    try {
      const st = fs.statSync(filePath);
      if (!st || !st.isFile || !st.isFile()) return;
      seenFiles.add(key);
      runtime.results.push({
        path: filePath,
        name: basename(filePath),
        project: guessProjectName(filePath),
        size: st.size || 0,
        mtimeMs: st.mtime ? st.mtime.getTime() : 0,
        inAutosaveFolder: isProbablyAutosavePath(filePath)
      });
      runtime.progress.matches = runtime.results.length;
    } catch (_) {}
  }

  function processDirectory(item, ctx) {
    const dir = normPath(item.dir);
    const key = pathKey(dir);
    if (!dir || ctx.seenDirs.has(key)) return;
    ctx.seenDirs.add(key);
    runtime.progress.dirsSeen++;

    const entries = safeReaddir(dir);
    if (!entries) return;
    const dirBaseLower = basename(dir).toLowerCase();
    const dirIsAuto = isAutosaveDirName(dirBaseLower) || isProbablyAutosavePath(dir);

    for (let i = 0; i < entries.length; i++) {
      const ent = entries[i];
      const name = isDirent(ent) ? ent.name : String(ent);
      if (!name) continue;
      const full = joinPath(dir, name);
      if (isDirent(ent) && typeof ent.isSymbolicLink === 'function' && ent.isSymbolicLink()) continue;

      let isDir = false;
      if (isDirent(ent)) {
        try { isDir = ent.isDirectory(); } catch (_) { isDir = false; }
      } else {
        try {
          const lst = fs.lstatSync(full);
          if (lst && lst.isSymbolicLink && lst.isSymbolicLink()) continue;
          isDir = !!(lst && lst.isDirectory && lst.isDirectory());
        } catch (_) { isDir = false; }
      }

      if (isDir) {
        const nl = name.toLowerCase();
        if (shouldSkipDir(name)) continue;
        if (ctx.wideScan && shouldSkipWideSubdir(dirBaseLower, nl)) continue;
        const nextDepth = item.depth + 1;
        if (nextDepth <= ctx.maxDepth && (!dirIsAuto || nextDepth <= 2)) {
          ctx.queue.push({ dir: full, depth: nextDepth }, isImportantDir(name, full));
        }
        continue;
      }

      runtime.progress.filesSeen++;
      if (isProjectFileName(name)) {
        recordResult(full, ctx.seenFiles, ctx.maxResults);
      }
    }
  }

  /**
   * Starts a non-blocking, time-sliced BFS scan across configured roots.
   * @returns {void}
   */
  function startScan() {
    if (!hasNodeFS) return;
    if (!state.roots || !state.roots.length) {
      showToast(t('no_roots_configured'), 'warning');
      return;
    }
    runtime.scanning = true;
    runtime.cancelScan = false;
    runtime.progress = { dirsSeen: 0, filesSeen: 0, matches: 0, startedAt: nowMs() };
    runtime.results = [];
    runtime.selected = {};
    runtime.activePath = null;
    recomputeSelectionKpis();
    updateScanButtonUI();
    renderStatus();
    renderList();
    renderDetails();

    const wideScan = state.roots.some(isWideRoot);
    const ctx = {
      queue: createBfsQueue(),
      seenDirs: new Set(),
      seenFiles: new Set(),
      wideScan,
      maxDepth: wideScan ? 18 : 12,
      maxDirs: wideScan ? 300000 : 20000,
      maxResults: wideScan ? 25000 : 8000
    };
    state.roots.forEach(r => ctx.queue.push({ dir: r, depth: 0 }, true));

    function finishScan() {
      runtime.scanning = false;
      runtime.scanTimer = null;
      ctx.queue.clear();
      updateScanButtonUI();
      renderStatus();
      renderList();
      renderDetails();
      const visible = getFilteredResults().length;
      const total = runtime.results.length;
      const msg = visible < total
        ? tFormat('scan_complete_filtered', { visible, count: total })
        : tFormat('scan_complete', { count: total });
      showToast(msg, 'success');
    }

    function scanTick() {
      if (runtime.cancelScan) return;
      const tickStart = nowMs();
      while (ctx.queue.hasMore() && runtime.progress.dirsSeen < ctx.maxDirs) {
        const item = ctx.queue.shift();
        if (!item) break;
        processDirectory(item, ctx);
        if (nowMs() - tickStart >= TICK_BUDGET_MS) break;
      }
      renderStatus();
      if (!ctx.queue.hasMore() || runtime.progress.dirsSeen >= ctx.maxDirs) {
        finishScan();
        return;
      }
      runtime.scanTimer = setTimeout(scanTick, 0);
    }

    runtime.scanTimer = setTimeout(scanTick, 0);
  }

  // --- Deletion ---
  function confirmDeletion(count, bytes, onConfirm) {
    const msg = tFormat('confirm_delete', { count, size: fmtBytes(bytes) });
    if (window.PCMC_UI && typeof window.PCMC_UI.showDialog === 'function') {
      window.PCMC_UI.showDialog(t('confirm_delete_title'), msg, [
        { label: t('cancel') },
        { label: t('delete_btn'), danger: true, action: onConfirm }
      ]);
      return;
    }
    if (window.confirm(msg)) onConfirm();
  }

  /**
   * Moves an explicit list of paths to Recycle Bin/Trash and retains failed items in UI.
   * @param {string[]} paths
   * @returns {void}
   */
  function deletePaths(paths) {
    if (!hasNodeFS || runtime.deleting || runtime.scanning) return;
    const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
    if (!uniquePaths.length) {
      showToast(t('nothing_selected'), 'warning');
      return;
    }
    if (!electronShell || typeof electronShell.trashItem !== 'function') {
      showToast(t('trash_unavailable'), 'error');
      return;
    }
    const sizeMap = new Map();
    runtime.results.forEach(it => { if (it) sizeMap.set(it.path, it.size || 0); });
    const totalBytes = uniquePaths.reduce((acc, p) => acc + (sizeMap.get(p) || 0), 0);

    confirmDeletion(uniquePaths.length, totalBytes, () => {
      runtime.deleting = true;
      renderStatus();
      const deleted = new Set();
      let failed = 0;
      let idx = 0;

      function next() {
        if (idx >= uniquePaths.length) {
          runtime.deleting = false;
          runtime.results = runtime.results.filter(it => it && !deleted.has(it.path));
          deleted.forEach(p => { delete runtime.selected[p]; });
          if (runtime.activePath && deleted.has(runtime.activePath)) runtime.activePath = null;
          recomputeSelectionKpis();
          renderStatus();
          renderList();
          renderDetails();
          if (failed) showToast(tFormat('delete_errors', { count: failed }), 'error');
          else showToast(tFormat('delete_success', { count: deleted.size }), 'success');
          return;
        }
        const fp = uniquePaths[idx++];
        moveToTrash(fp, err => {
          if (err) failed++;
          else deleted.add(fp);
          setTimeout(next, 0);
        });
      }
      next();
    });
  }

  function deleteSelected() {
    const paths = Object.keys(runtime.selected).filter(p => hasOwn(runtime.selected, p) && runtime.selected[p]);
    deletePaths(paths);
  }

  // --- Lifecycle ---
  function cleanup() {
    if (runtime.scanTimer) {
      clearTimeout(runtime.scanTimer);
      runtime.scanTimer = null;
    }
    runtime.cancelScan = true;
    runtime.scanning = false;
    if (mainWindowRef) {
      mainWindowRef.remove();
      mainWindowRef = null;
    }
  }

  window[CLEANUP_KEY] = cleanup;

  function initialize() {
    if (isGhostMode()) return;
    injectToggleButton();
    if (window.PCMC_Commands && typeof window.PCMC_Commands.registerCustomCommand === 'function') {
      window.PCMC_Commands.registerCustomCommand(COMMAND_ID, toggleMainWindow);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    initialize();
  }
})();
