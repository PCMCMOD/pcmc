// ErrorCatcher: replaces native Plasticity error/warning banners with translated, persistent toasts.

(function () {
    "use strict";

    const VERSION = '3.14.1';
    const MOD_NAME = 'ErrorCatcher';
    const LOG_PREFIX = `[PCMC] [${MOD_NAME}]`;

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const fs = api.fs;
    const path = api.path;
    const { shell } = api.require('electron');
    const MOD_DIR = typeof __dirname !== 'undefined' ? __dirname : path.dirname(__filename);

    const CONTAINER_ID = 'pcmc-error-catcher-container';
    const NATIVE_BANNER_CLASS = 'pcmc-native-error-banner';
    const COMMAND_DIALOG_SELECTOR = 'command-log .w-command-dialog';
    const COUNTER_CLASS = 'err-counter';
    const EVENT_NAME = 'pcmc:error-caught';
    const TOAST_TIMEOUT_SEC = 4;
    const REPEAT_THROTTLE_MS = 200;
    const LAYOUT_INTERVAL_MS = 100;
    const SAVE_DEBOUNCE_MS = 1000;
    const EDGE_GAP_PX = 20;
    const DEFAULT_WIDTH_PX = 350;
    const MIN_WIDTH_PX = 260;
    const MAX_WIDTH_PX = 480;
    const STACK_GAP_PX = 10;
    const LANG_RE = /^[a-z]{2,3}$/;
    const FALLBACK_LANGS = ['en', 'ru'];
    const ERROR_KEYWORDS_RE = /error|failed|fail|not implemented|pk_|problem|incompatible|warning|cannot|unable|ошибка|предупреждение|не удается|проблема|несовместимы|невозможно/i;
    const WARNING_KEYWORDS_RE = /warning|предупреждение/i;

    const COLORS = {
        error: { border: '#ef4444', title: '#f87171' },
        warning: { border: '#eab308', title: '#fcd34d' }
    };

    const SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events: none;"';
    const ICONS = {
        copy: `<svg width="16" height="16" ${SVG_ATTRS}><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`,
        check: `<svg width="16" height="16" ${SVG_ATTRS}><polyline points="20 6 9 17 4 12"></polyline></svg>`,
        edit: `<svg width="16" height="16" ${SVG_ATTRS}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`,
        cross: `<svg width="12" height="12" ${SVG_ATTRS}><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`
    };

    const langData = {
        "title_copy_error": "Copy error text",
        "msg_error_copied": "Error text copied",
        "title_edit_db": "Edit error database",
        "title_close": "Close",
        "lbl_hide_timer": "Dismissing in {time}s",
        "lbl_timer_pause": "Pause (hover)",
        "lbl_new_error": "New Error",
        "lbl_auto_suffix": " [AUTO]",
        "lbl_todo_translate": "TODO: Translate: ",
        "lbl_fix_hint": "Tip: Edit {file} for this error."
    };

    const state = {
        lang: 'en',
        dbLang: 'en',
        dbFile: '',
        db: [],
        index: [],
        lastErrorNode: null,
        lastAnchor: null,
        layoutTimer: null,
        saveTimer: null,
        observer: null,
        lastLayout: ''
    };

    const t = (key) => langData[key] || key;

    // ------------------------------------------------------------------ language

    function readStoredLang() {
        try { return window.localStorage.getItem('pls_boot_lang'); } catch (e) { return null; }
    }

    /**
     * Detects the UI language. The value ends up in a file name, so anything
     * that is not a plain language code is rejected.
     * @returns {string} Two- or three-letter language code.
     */
    function detectLanguage() {
        const raw = String(readStoredLang() || navigator.language || 'en').split('-')[0].toLowerCase();
        return LANG_RE.test(raw) ? raw : 'en';
    }

    /**
     * Picks the database file: own language first, then fallbacks.
     * Saving and "Edit DB" use the same file, so a language without its own
     * database never produces a stray copy of another one.
     * @param {string} lang - UI language.
     * @returns {{lang: string, file: string}}
     */
    function resolveDatabase(lang) {
        const candidates = [lang, ...FALLBACK_LANGS.filter(l => l !== lang)]
            .map(l => ({ lang: l, file: path.join(MOD_DIR, `errors_${l}.json`) }));
        return candidates.find(c => fs.existsSync(c.file)) || candidates[0];
    }

    /**
     * Merges UI strings from ErrorCatcher_lang_<lang>.json (mod dir, then ../localization).
     * @param {string} lang - UI language.
     */
    function loadTranslations(lang) {
        if (lang === 'en') return;
        const fileName = `${MOD_NAME}_lang_${lang}.json`;
        const candidates = [path.join(MOD_DIR, fileName), path.join(path.dirname(MOD_DIR), 'localization', fileName)];
        const found = candidates.find(p => fs.existsSync(p));
        if (!found) return;
        try {
            Object.assign(langData, JSON.parse(fs.readFileSync(found, 'utf-8')));
        } catch (e) {
            console.error(`${LOG_PREFIX} I18N Error:`, e);
        }
    }

    // ------------------------------------------------------------------ database

    const normalizeSpaces = (text) => String(text || '').replace(/\s+/g, ' ').trim();

    /**
     * Normalizes an error text or trigger for matching: collapses whitespace and
     * replaces standalone numbers with "#". Kernel messages embed ids and counts
     * ("merge inputs: 621963"), which otherwise create a new entry per occurrence.
     * Numbers glued to letters ("g1", "pk_2") are kept because they carry meaning.
     * @param {string} text
     * @returns {string}
     */
    function normalizeTrigger(text) {
        return normalizeSpaces(text).replace(/\b\d+\b/g, '#');
    }

    function isValidEntry(entry) {
        return !!entry && typeof entry === 'object' && normalizeTrigger(entry.original_trigger).length > 0;
    }

    /**
     * Rebuilds the match index, longest trigger first, so a specific entry
     * ("invalid state: paused") wins over a generic one ("invalid state").
     */
    function rebuildIndex() {
        state.index = state.db
            .filter(isValidEntry)
            .map(entry => {
                const key = normalizeTrigger(entry.original_trigger);
                return { entry, key, lower: key.toLowerCase() };
            })
            .sort((a, b) => b.key.length - a.key.length);
    }

    /**
     * Loads the error database. Invalid entries are kept in the file but ignored for matching.
     */
    function loadDatabase() {
        try {
            if (!fs.existsSync(state.dbFile)) {
                console.warn(`${LOG_PREFIX} Database file not found at:`, state.dbFile);
                return;
            }
            const parsed = JSON.parse(fs.readFileSync(state.dbFile, 'utf8'));
            state.db = Array.isArray(parsed) ? parsed : [];
            rebuildIndex();
            console.log(`${LOG_PREFIX} Database loaded from: ${state.dbFile} (${state.index.length} entries)`);
        } catch (e) {
            console.error(`${LOG_PREFIX} Failed to load database:`, e);
        }
    }

    /**
     * Writes the database via a temp file + rename, so a crash mid-write
     * cannot leave a truncated JSON behind.
     * @param {boolean} sync - Use synchronous IO (shutdown / hot reload).
     */
    function writeDatabase(sync) {
        const json = JSON.stringify(state.db, null, 4);
        const tmp = `${state.dbFile}.tmp`;
        if (sync) return writeDatabaseSync(tmp, json);
        fs.writeFile(tmp, json, 'utf8', (err) => err ? reportSave(err) : fs.rename(tmp, state.dbFile, reportSave));
    }

    function writeDatabaseSync(tmp, json) {
        try {
            fs.writeFileSync(tmp, json, 'utf8');
            fs.renameSync(tmp, state.dbFile);
            reportSave(null);
        } catch (e) {
            reportSave(e);
        }
    }

    function reportSave(err) {
        if (err) return console.error(`${LOG_PREFIX} Failed to save database:`, err);
        console.log(`%c${LOG_PREFIX} Database saved.`, 'color: #4ade80');
    }

    function scheduleSave() {
        clearTimeout(state.saveTimer);
        state.saveTimer = setTimeout(() => {
            state.saveTimer = null;
            writeDatabase(false);
        }, SAVE_DEBOUNCE_MS);
    }

    function flushSave() {
        if (!state.saveTimer) return;
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
        writeDatabase(true);
    }

    /**
     * Finds the best entry for an error text: longest case-sensitive match,
     * then longest case-insensitive one.
     * @param {string} text - Raw error text.
     * @returns {object|null}
     */
    function findTranslation(text) {
        const key = normalizeTrigger(text);
        if (!key) return null;
        const lower = key.toLowerCase();
        const hit = state.index.find(i => key.includes(i.key)) || state.index.find(i => lower.includes(i.lower));
        return hit ? hit.entry : null;
    }

    /**
     * Adds an untranslated error to the database as a template for manual translation.
     * @param {string} text - Raw error text.
     * @param {string} title - Native dialog title, if any.
     * @returns {object} The new entry.
     */
    function captureUnknownError(text, title) {
        const lang = state.dbLang;
        const entry = {
            original_trigger: normalizeTrigger(text),
            [`title_${lang}`]: (title || t('lbl_new_error')) + t('lbl_auto_suffix'),
            [`desc_${lang}`]: t('lbl_todo_translate') + normalizeSpaces(text),
            [`fix_${lang}`]: t('lbl_fix_hint').replace('{file}', path.basename(state.dbFile))
        };
        state.db.push(entry);
        rebuildIndex();
        scheduleSave();
        return entry;
    }

    // ------------------------------------------------------------------ layout

    function getContainer() {
        const existing = document.getElementById(CONTAINER_ID);
        if (existing) return existing;
        const container = document.createElement('div');
        container.id = CONTAINER_ID;
        Object.assign(container.style, {
            position: 'fixed', bottom: `${EDGE_GAP_PX}px`, left: `${EDGE_GAP_PX}px`, top: 'auto',
            width: `${DEFAULT_WIDTH_PX}px`, display: 'flex', flexDirection: 'column', gap: '10px',
            zIndex: '100001',
            pointerEvents: 'none' // Empty container areas must not block the viewport.
        });
        document.body.appendChild(container);
        return container;
    }

    const isShown = (el) => !!el && el.isConnected && el.getBoundingClientRect().height > 0;

    /**
     * Left offset: next to a left-docked outliner (Floating_Outliner compatible).
     * @returns {number}
     */
    function computeLeftOffset() {
        const outliner = document.querySelector('.plasticity-outliner');
        if (!outliner) return EDGE_GAP_PX;
        const rect = outliner.getBoundingClientRect();
        const isDockedLeft = rect.width > 0 && rect.height > 0 && rect.left < 50;
        return isDockedLeft ? rect.right + EDGE_GAP_PX : EDGE_GAP_PX;
    }

    /**
     * The visible command dialog panel. It is measured itself, not command-log or its
     * children: Floating_Outliner shifts only `.w-command-dialog` with a transform,
     * so the outer elements stay at the unshifted position.
     * @returns {HTMLElement|null}
     */
    function findCommandDialog() {
        return Array.from(document.querySelectorAll(COMMAND_DIALOG_SELECTOR)).find(isShown) || null;
    }

    const clampWidth = (width) => Math.min(MAX_WIDTH_PX, Math.max(MIN_WIDTH_PX, Math.round(width)));

    /**
     * Column of the command dialog: same left edge and width, stacked right above it.
     * @returns {{left: number, width: number, bottom: number}|null} null when no dialog is visible.
     */
    function computeAnchoredLayout() {
        const dialog = findCommandDialog();
        if (!dialog) return null;
        const rect = dialog.getBoundingClientRect();
        return {
            left: Math.max(EDGE_GAP_PX, Math.round(rect.left)),
            width: clampWidth(rect.width),
            bottom: Math.round(window.innerHeight - rect.top + STACK_GAP_PX)
        };
    }

    /**
     * Layout without a dialog: keeps the last dialog column so the toast does not jump
     * sideways when the command finishes; stacks above a visible native banner or drops to the bottom.
     * @returns {{left: number, width: number, bottom: number}}
     */
    function computeFallbackLayout() {
        const anchor = state.lastAnchor;
        const banner = document.querySelector(`.${NATIVE_BANNER_CLASS}`);
        const bottom = isShown(banner)
            ? Math.round(window.innerHeight - banner.getBoundingClientRect().top + STACK_GAP_PX)
            : EDGE_GAP_PX;
        return {
            left: anchor ? anchor.left : computeLeftOffset(),
            width: anchor ? anchor.width : DEFAULT_WIDTH_PX,
            bottom
        };
    }

    function computeLayout() {
        // Compact_Command_Bar puts a transform on command-log, which breaks
        // position:fixed and rects of its children, so anchoring is skipped there.
        if (document.querySelector('command-log.pcmc-compact-log-active')) {
            return { left: computeLeftOffset(), width: DEFAULT_WIDTH_PX, bottom: EDGE_GAP_PX };
        }
        const anchored = computeAnchoredLayout();
        if (anchored) state.lastAnchor = anchored;
        return anchored || computeFallbackLayout();
    }

    function updateLayout() {
        const container = document.getElementById(CONTAINER_ID);
        if (!container) return;
        const { left, width, bottom } = computeLayout();
        const layout = `${left}|${width}|${bottom}`;
        if (layout === state.lastLayout) return;
        state.lastLayout = layout;
        Object.assign(container.style, { left: `${left}px`, width: `${width}px`, bottom: `${bottom}px` });
    }

    function startLayoutLoop() {
        if (state.layoutTimer) return;
        state.layoutTimer = setInterval(updateLayout, LAYOUT_INTERVAL_MS);
    }

    function stopLayoutLoop() {
        clearInterval(state.layoutTimer);
        state.layoutTimer = null;
        // lastAnchor is kept: the dialog column is stable, so the next toast starts there.
        state.lastLayout = '';
    }

    // ------------------------------------------------------------------ dom helpers

    function getIcon(name) {
        const fallback = ICONS[name];
        return window.PCMC_IconManager ? window.PCMC_IconManager.getIcon(name, MOD_DIR, fallback) : fallback;
    }

    /**
     * Creates an element with inline styles and plain text content.
     * @param {string} tag
     * @param {object} style
     * @param {string} [text]
     * @returns {HTMLElement}
     */
    function createEl(tag, style, text) {
        const el = document.createElement(tag);
        Object.assign(el.style, style || {});
        if (text !== undefined) el.textContent = text;
        return el;
    }

    /**
     * Creates a PCMC icon button. Icon markup is trusted (local SVG / IconManager).
     * @param {{icon: string, title: string, style: object, onClick: Function}} opts
     * @returns {HTMLButtonElement}
     */
    function createIconButton({ icon, title, style, onClick }) {
        const btn = createEl('button', style);
        btn.className = 'pcmc-icon-btn';
        btn.title = title;
        btn.innerHTML = getIcon(icon);
        btn.onclick = (e) => {
            e.stopPropagation();
            onClick(btn);
        };
        return btn;
    }

    function flashCopied(btn) {
        const originalColor = btn.style.color || '';
        btn.style.color = '#4ade80';
        btn.innerHTML = getIcon('check');
        if (window.PCMC_UI) window.PCMC_UI.showToast(t('msg_error_copied'), 'success');
        setTimeout(() => {
            btn.innerHTML = getIcon('copy');
            btn.style.color = originalColor;
        }, 1500);
    }

    function createCopyButton(text) {
        return createIconButton({
            icon: 'copy',
            title: t('title_copy_error'),
            style: { position: 'absolute', bottom: '10px', right: '10px', zIndex: '20' },
            onClick: (btn) => navigator.clipboard.writeText(text)
                .then(() => flashCopied(btn))
                .catch(e => console.warn(`${LOG_PREFIX} Clipboard write failed:`, e))
        });
    }

    function openDatabaseFile() {
        // Pending auto-captured entries must be on disk before the editor opens the file.
        flushSave();
        shell.openPath(state.dbFile)
            .then(err => err && console.warn(`${LOG_PREFIX} Cannot open database:`, err))
            .catch(e => console.warn(`${LOG_PREFIX} Cannot open database:`, e));
    }

    function createOpenDbButton() {
        return createIconButton({
            icon: 'edit',
            title: t('title_edit_db'),
            style: { position: 'absolute', bottom: '10px', right: '40px', zIndex: '20' },
            onClick: openDatabaseFile
        });
    }

    // ------------------------------------------------------------------ toast content

    /**
     * Resolves localized title/description/fix for an entry with fallbacks.
     * @param {object} entry
     * @param {string} originalText
     * @returns {{title: string, desc: string, fix: string}}
     */
    function getEntryContent(entry, originalText) {
        const langs = [state.lang, state.dbLang, ...FALLBACK_LANGS];
        const pick = (field) => langs.map(l => entry[`${field}_${l}`]).find(v => typeof v === 'string' && v) || '';
        return { title: pick('title'), desc: pick('desc') || originalText, fix: pick('fix') };
    }

    function createTitleEl(title, color) {
        return createEl('div', {
            fontWeight: '700', color, marginBottom: '4px', textTransform: 'uppercase',
            fontSize: '11px', letterSpacing: '0.5px'
        }, title);
    }

    function createFixEl(fix) {
        return createEl('div', {
            marginTop: '8px', paddingTop: '8px',
            borderTop: '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))',
            color: 'rgb(var(--neutral-400))', fontSize: '12px', whiteSpace: 'pre-wrap'
        }, fix);
    }

    /**
     * Appends title, description and fix as text-only nodes.
     * Space text nodes between blocks keep toast.textContent as "TITLE DESC FIX":
     * AutoFixer rules store the first 60 characters of that text as their trigger.
     * @param {HTMLElement} toast
     * @param {{title: string, desc: string, fix: string}} content
     * @param {string} type - 'error' | 'warning'.
     */
    function appendContent(toast, content, type) {
        const blocks = [
            content.title ? createTitleEl(content.title, COLORS[type].title) : null,
            createEl('div', { lineHeight: '1.4', whiteSpace: 'pre-wrap' }, content.desc),
            content.fix ? createFixEl(content.fix) : null
        ].filter(Boolean);
        blocks.forEach(block => toast.append(' ', block));
        toast.append(' ');
    }

    function createToastShell(hash, type) {
        const toast = createEl('div', {
            position: 'relative', borderLeft: `4px solid ${COLORS[type].border}`,
            padding: '12px 16px',
            paddingBottom: '40px', // Room for the copy / edit buttons.
            pointerEvents: 'auto', cursor: 'default', overflow: 'hidden'
        });
        toast.className = 'pcmc-window';
        toast.dataset.errId = hash;
        toast.dataset.count = '1';
        toast.dataset.lastUpdate = String(Date.now());
        return toast;
    }

    // ------------------------------------------------------------------ toast lifecycle

    function onToastRemoved(container) {
        if (container.children.length > 0) return;
        state.lastErrorNode = null;
        stopLayoutLoop();
    }

    function removeToast(toast) {
        const container = toast.parentElement;
        toast.remove();
        if (container) onToastRemoved(container);
    }

    function fadeOutToast(toast) {
        if (!toast.isConnected) return;
        toast.animate(
            [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-20px)' }],
            { duration: 300, fill: 'forwards' }
        ).onfinish = () => removeToast(toast);
    }

    function renderTimer(timer) {
        timer.el.textContent = t('lbl_hide_timer').replace('{time}', timer.timeLeft);
    }

    function tickTimer(timer, toast) {
        timer.timeLeft--;
        renderTimer(timer);
        if (timer.timeLeft > 0) return;
        timer.clear();
        fadeOutToast(toast);
    }

    function startTimer(timer, toast) {
        if (timer.id) return;
        timer.el.style.color = 'rgb(var(--neutral-400))';
        renderTimer(timer);
        timer.id = setInterval(() => tickTimer(timer, toast), 1000);
    }

    function pauseTimer(timer) {
        timer.clear();
        timer.el.textContent = t('lbl_timer_pause');
        timer.el.style.color = 'rgb(var(--accent-500))';
    }

    function resetTimer(timer, toast) {
        timer.timeLeft = TOAST_TIMEOUT_SEC;
        // While hovered the countdown stays paused; mouseleave restarts it.
        if (toast.matches(':hover')) return renderTimer(timer);
        timer.clear();
        startTimer(timer, toast);
    }

    /**
     * Creates the auto-dismiss countdown. Paused while hovered.
     * @param {HTMLElement} toast
     * @returns {{el: HTMLElement, start: Function, pause: Function, reset: Function, clear: Function}}
     */
    function createDismissTimer(toast) {
        const el = createEl('div', {
            position: 'absolute', bottom: '17px', left: '16px', fontSize: '11px',
            color: 'rgb(var(--neutral-400))', fontVariantNumeric: 'tabular-nums', pointerEvents: 'none'
        });
        const timer = { el, timeLeft: TOAST_TIMEOUT_SEC, id: null };
        timer.clear = () => { clearInterval(timer.id); timer.id = null; };
        timer.start = () => startTimer(timer, toast);
        timer.pause = () => pauseTimer(timer);
        timer.reset = () => resetTimer(timer, toast);
        return timer;
    }

    function createCounterBadge() {
        const badge = createEl('div', {
            position: 'absolute', top: '4px', right: '24px', fontSize: '11px', fontWeight: 'bold',
            color: 'rgb(var(--accent-500))', padding: '0 4px', pointerEvents: 'none'
        });
        badge.className = COUNTER_CLASS;
        return badge;
    }

    /**
     * Handles a repeat of an already shown error: restarts the timer and bumps the counter.
     * @param {HTMLElement} toast
     * @returns {number|null} New count, or null when throttled (key auto-repeat).
     */
    function bumpExistingToast(toast) {
        const now = Date.now();
        if (now - Number(toast.dataset.lastUpdate || 0) < REPEAT_THROTTLE_MS) return null;
        toast.dataset.lastUpdate = String(now);
        if (toast.resetTimer) toast.resetTimer();
        const count = Number(toast.dataset.count || 1) + 1;
        toast.dataset.count = String(count);
        const badge = toast.querySelector(`.${COUNTER_CLASS}`) || toast.appendChild(createCounterBadge());
        badge.textContent = `x${count}`;
        return count;
    }

    /**
     * Builds a new toast element with content, controls and timer.
     * @param {object} entry - Database entry.
     * @param {string} originalText - Raw native error text.
     * @param {string} type - 'error' | 'warning'.
     * @param {string} hash - Dedup id.
     * @returns {HTMLElement}
     */
    function buildToast(entry, originalText, type, hash) {
        const toast = createToastShell(hash, type);
        appendContent(toast, getEntryContent(entry, originalText), type);
        const timer = createDismissTimer(toast);
        const closeBtn = createIconButton({
            icon: 'cross', title: t('title_close'),
            style: { position: 'absolute', top: '5px', right: '5px' },
            onClick: () => { timer.clear(); removeToast(toast); }
        });
        toast.append(closeBtn, createCopyButton(originalText), createOpenDbButton(), timer.el);
        toast.resetTimer = timer.reset;
        toast.onmouseenter = timer.pause;
        toast.onmouseleave = timer.start;
        timer.start();
        return toast;
    }

    function mountToast(container, toast) {
        container.appendChild(toast);
        toast.animate([{ opacity: 0, transform: 'translateX(-20px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 300 });
        if (window.PCMC_UI) window.PCMC_UI.bringWindowToFront(toast);
        updateLayout();
        startLayoutLoop();
    }

    function getHash(str) {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash) + str.charCodeAt(i);
            hash |= 0;
        }
        return 'err_' + Math.abs(hash);
    }

    function emitCaught(detail) {
        window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
    }

    /**
     * Shows a toast for an error, or bumps the counter of an identical visible one.
     * Fires the "pcmc:error-caught" window event in both cases.
     * @param {object} entry - Database entry.
     * @param {string} originalText - Raw native error text.
     * @param {string} type - 'error' | 'warning'.
     */
    function showToast(entry, originalText, type) {
        const container = getContainer();
        const trigger = entry.original_trigger || normalizeTrigger(originalText);
        const hash = getHash(trigger);
        const existing = container.querySelector(`[data-err-id="${hash}"]`);
        if (existing) {
            const count = bumpExistingToast(existing);
            if (count !== null) emitCaught({ text: originalText, trigger, type, count, isNew: false, toast: existing });
            return;
        }
        const toast = buildToast(entry, originalText, type, hash);
        mountToast(container, toast);
        emitCaught({ text: originalText, trigger, type, count: 1, isNew: true, toast });
    }

    // ------------------------------------------------------------------ native error parsing

    /**
     * Extracts the title and message from a native <command-log>.
     * @param {HTMLElement} node
     * @returns {{title: string, text: string}|null}
     */
    function extractErrorText(node) {
        const titleEl = node.querySelector('h3');
        const spans = node.querySelectorAll('span');
        const descEl = node.querySelector('div.text-black-300 > span > div')
            || node.querySelector('div.text-black-300')
            || (spans.length ? spans[spans.length - 1] : null);
        if (!descEl || !descEl.textContent.trim()) return null;
        return { title: titleEl ? titleEl.textContent.trim() : '', text: descEl.textContent };
    }

    /**
     * Classifies a log as error / warning by native styling, with a keyword fallback.
     * @param {HTMLElement} node
     * @param {string} text
     * @returns {{type: string, marker: HTMLElement|null}|null} null for info / success logs.
     */
    function detectSeverity(node, text) {
        const red = node.querySelector('.text-red-500, [class*="bg-red-500"]');
        const yellow = node.querySelector('.text-yellow-500, [class*="bg-yellow-800"]');
        if (!red && !yellow && !ERROR_KEYWORDS_RE.test(text)) return null;
        const isWarning = !!yellow || (!red && WARNING_KEYWORDS_RE.test(text));
        return { type: isWarning ? 'warning' : 'error', marker: red || yellow };
    }

    /**
     * Marks the native banner wrapper so Compact_Command_Bar can hide it
     * and the layout can stack toasts above it.
     * @param {HTMLElement|null} marker
     */
    function tagNativeBanner(marker) {
        let wrapper = marker;
        while (wrapper && wrapper.parentElement
            && !wrapper.parentElement.classList.contains('group')
            && wrapper.parentElement.tagName !== 'COMMAND-LOG') {
            wrapper = wrapper.parentElement;
        }
        if (wrapper) wrapper.classList.add(NATIVE_BANNER_CLASS);
    }

    function trackNativeNode(node) {
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) state.lastErrorNode = node;
    }

    /**
     * Processes a native <command-log>: translates and shows its error, if any.
     * @param {HTMLElement} node
     */
    function processErrorNode(node) {
        const extracted = extractErrorText(node);
        if (!extracted) return;
        const severity = detectSeverity(node, extracted.text);
        if (!severity) return;
        trackNativeNode(node);
        const entry = findTranslation(extracted.text) || captureUnknownError(extracted.text, extracted.title);
        console.log(`${LOG_PREFIX} Caught ${severity.type}:`, normalizeSpaces(extracted.text));
        showToast(entry, extracted.text, severity.type);
        tagNativeBanner(severity.marker);
    }

    // ------------------------------------------------------------------ observer

    function collectLogs(node, logs) {
        if (node.nodeType !== 1) return;
        const closest = node.closest('command-log');
        if (closest) logs.add(closest);
        node.querySelectorAll('command-log').forEach(log => logs.add(log));
    }

    /**
     * Collects affected command-logs once per mutation batch: a single error
     * render adds many nodes to the same log.
     * @param {MutationRecord[]} mutations
     */
    function handleMutations(mutations) {
        const logs = new Set();
        mutations.forEach(m => m.addedNodes.forEach(node => collectLogs(node, logs)));
        logs.forEach(log => {
            try { processErrorNode(log); } catch (e) { console.error(`${LOG_PREFIX} Failed to process log:`, e); }
        });
    }

    function initObserver() {
        state.observer = new MutationObserver(handleMutations);
        state.observer.observe(document.body, { childList: true, subtree: true });
    }

    // ------------------------------------------------------------------ lifecycle

    /**
     * Stops the mod: observer, timers, pending save, UI. Used on hot reload.
     */
    function dispose() {
        if (state.observer) state.observer.disconnect();
        state.observer = null;
        flushSave();
        stopLayoutLoop();
        window.removeEventListener('beforeunload', flushSave);
        const container = document.getElementById(CONTAINER_ID);
        if (container) container.remove();
    }

    function initState() {
        state.lang = detectLanguage();
        const db = resolveDatabase(state.lang);
        state.dbLang = db.lang;
        state.dbFile = db.file;
    }

    function start() {
        // A second copy (hot reload) would add a second observer and race on the database file.
        const previous = window.PCMC_ErrorCatcher;
        if (previous && typeof previous.dispose === 'function') previous.dispose();
        initState();
        loadTranslations(state.lang);
        loadDatabase();
        initObserver();
        window.addEventListener('beforeunload', flushSave);
        window.PCMC_ErrorCatcher = { version: VERSION, eventName: EVENT_NAME, dispose, findTranslation, normalizeTrigger };
        console.log(`%c${LOG_PREFIX} %cv${VERSION} loaded (${state.dbLang} database).`, 'color: #4ade80; font-weight: bold;', 'color: white;');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
