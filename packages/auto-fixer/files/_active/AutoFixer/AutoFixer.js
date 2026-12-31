(function () {
    /**
     * AutoFixer Mod for Plasticity
     * v2.8
     * - Checkbox/toggle fixes restore the recorded state instead of blindly toggling.
     * - Safe selectors (CSS.escape), per-action error isolation, rule validation on load.
     * - Controls inside the command dialog are indexed within the dialog only.
     * - Command fallback mirrors Persistent_settings_v2 (*-DIALOG inside command-log).
     * - SVG-only icon fallbacks, DOM-built UI text, debug flag, hot-reload safe init.
     * v2.7
     * - Improved Checkbox/Toggle identification by tracking 'name' attribute.
     * - Added support for clicking visual toggle wrappers (<label>).
     * - Fixed duplicate action recording from synthetic browser events.
     * v2.6
     * - Mapped control identification to persistent_settings.json schema.
     * - Added 'index' tracking for duplicate labels (e.g., Distance 1, Distance 2).
     * - Added support for Checkboxes and Toggle Buttons.
     * v2.4 - UI Improvements
     * - Added Cancel button to recording toast.
     * - Added protection against recording 'Cancel' buttons.
     * - Added UI to delete active rules directly from error toasts.
     */
    'use strict';

    const VERSION = '2.8';
    const MOD_NAME = 'AutoFixer';
    const STORAGE_KEY = 'pcmc_autofixer_rules';
    const DEBUG_KEY = 'pcmc_autofixer_debug';
    const RECORDING_TOAST_ID = 'autofixer-recording-toast';
    const DIALOG_HOST_SELECTOR = 'command-log';
    const CONTAINER_SELECTOR = '.flex.flex-col, .group, .control-group, label';
    const CONTAINER_LABEL_SELECTOR = 'span, label';
    const BUTTON_SELECTOR = 'button, plasticity-button, [role="button"]';
    const CHECKBOX_SELECTOR = 'input[type="checkbox"], [role="checkbox"]';
    const CONTROL_SELECTOR = `${BUTTON_SELECTOR}, [role="checkbox"], [role="switch"], input[type="checkbox"]`;
    const TYPE_SELECTORS = {
        'checkbox': CHECKBOX_SELECTOR,
        'toggle-button': `[role="switch"], .toggle, ${BUTTON_SELECTOR}`,
        'button-group': BUTTON_SELECTOR
    };
    const STATEFUL_TYPES = ['checkbox', 'toggle-button'];
    const ACTIVE_CLASSES = ['bg-black-600', 'text-white'];
    const ACTIVE_DATA_STATES = ['active', 'on', 'checked'];
    const ERROR_KEYWORDS = ['fail', 'error', 'ошибка'];
    const IGNORED_VALUES = ['EscCancel', 'Cancel'];
    const TEXT_EXCLUDE_SELECTOR = '.err-counter, .autofixer-rec-btn, .autofixer-status-btn';
    const SCOPE_DIALOG = 'dialog';
    const SCOPE_DOCUMENT = 'document';
    const TRIGGER_LENGTH = 60;
    const FIX_DELAY_MS = 50;
    // Label click fires a second, synthetic click on its input within the same task.
    const SYNTHETIC_CLICK_WINDOW_MS = 100;

    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';
    let api = null;
    let fs = null;
    let path = null;

    const STATE = {
        isRecording: false,
        recordContext: null,
        rules: [],
        lastFixTime: 0,
        lastRecordedAt: 0,
        cooldown: 1000,
        debug: false
    };

    const ICONS = {
        rec: '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10"></circle></svg>',
        lighting: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
        cross: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
        alert: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>'
    };

    const langData = {
        title_record_fix: "Record Fix for: ",
        title_listening: "Listening...",
        lbl_fix_active: "Fix Active",
        lbl_fix_failed: "Fix failed",
        title_delete_rule: "Delete this rule",
        msg_rule_deleted: "Rule deleted",
        lbl_deleted: "Deleted",
        lbl_recording_fix: "Recording fix for",
        lbl_click_targets: "Click targets, then press Done",
        btn_cancel: "Cancel",
        btn_done: "Done",
        msg_fix_recorded: "Fix recorded successfully"
    };

    // ---------------------------------------------------------------- utils

    /**
     * Returns a translated string for the given key.
     * @param {string} key - Translation key.
     * @returns {string}
     */
    function t(key) {
        return langData[key] || key;
    }

    /**
     * Logs formatted messages to the console.
     * @param {string} msg - The main message.
     * @param {...any} args - Additional arguments.
     */
    function log(msg, ...args) {
        console.log(`%c[PCMC] [${MOD_NAME}] ${msg}`, 'color: #fbbf24', ...args);
    }

    /**
     * Logs only when debug mode is enabled (window.AutoFixer.setDebug(true)).
     * @param {string} msg - The main message.
     * @param {...any} args - Additional arguments.
     */
    function debug(msg, ...args) {
        if (STATE.debug) log(msg, ...args);
    }

    // localStorage can throw in restricted contexts; the mod must keep working without it.
    function safeLocalStorage(fn, fallback = null) {
        try { return fn(window.localStorage); } catch (e) { return fallback; }
    }

    function normalizeText(text) {
        return String(text || '').replace(/\s+/g, ' ').trim();
    }

    /**
     * Returns an SVG icon from PCMC_IconManager or the built-in SVG fallback.
     * @param {string} name - Icon key from ICONS.
     * @returns {string} SVG markup.
     */
    function getIcon(name) {
        const fallback = ICONS[name] || '';
        const manager = window.PCMC_IconManager;
        return manager ? manager.getIcon(name, modDir, fallback) : fallback;
    }

    function createIconSpan(iconName, text) {
        const span = document.createElement('span');
        span.innerHTML = getIcon(iconName);
        span.append(` ${text}`);
        return span;
    }

    // --------------------------------------------------------- translations

    function getCurrentLang() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        return safeLocalStorage(ls => ls.getItem('pls_boot_lang')) || sysLang;
    }

    function getLangCandidates(lang) {
        const baseDir = modDir || (api.env && api.env.mods);
        if (!baseDir) return [];
        const fileName = `${MOD_NAME}_lang_${lang}.json`;
        return [
            path.join(baseDir, fileName),
            path.join(path.dirname(baseDir), 'localization', fileName)
        ];
    }

    /**
     * Loads translations from the mod folder or the shared localization folder.
     */
    function loadTranslations() {
        if (!api || !fs || !path) return;
        const lang = getCurrentLang();
        if (lang === 'en') return;
        try {
            const file = getLangCandidates(lang).find(p => fs.existsSync(p));
            if (file) Object.assign(langData, JSON.parse(fs.readFileSync(file, 'utf-8')));
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }

    // ---------------------------------------------------------------- rules

    function isValidAction(action) {
        return !!action && typeof action === 'object' && !!(action.label || action.name || action.value);
    }

    /**
     * Validates a stored rule and converts the legacy single-action format.
     * @param {Object} rule - Raw rule from storage.
     * @returns {Object|null} Normalized rule or null when unusable.
     */
    function normalizeRule(rule) {
        if (!rule || typeof rule.command !== 'string' || typeof rule.trigger !== 'string') return null;
        const rawActions = Array.isArray(rule.actions) ? rule.actions : [rule.action];
        const actions = rawActions.filter(isValidAction);
        return actions.length ? { command: rule.command, trigger: rule.trigger, actions } : null;
    }

    function sanitizeRules(data) {
        if (!Array.isArray(data)) return [];
        const rules = data.map(normalizeRule).filter(Boolean);
        if (rules.length !== data.length) log(`Dropped ${data.length - rules.length} invalid rule(s).`);
        return rules;
    }

    function readRulesFromModStorage() {
        if (!api || !api.storage) return null;
        const data = api.storage.get(STORAGE_KEY);
        return Array.isArray(data) ? data : null;
    }

    function readRulesFromLocalStorage() {
        const raw = safeLocalStorage(ls => ls.getItem(STORAGE_KEY));
        return raw ? JSON.parse(raw) : null;
    }

    /**
     * Loads rules from Mod Storage, migrating them from localStorage when needed.
     */
    function loadRules() {
        try {
            const stored = readRulesFromModStorage();
            if (stored) {
                STATE.rules = sanitizeRules(stored);
                log(`Loaded ${STATE.rules.length} rules from Mod Storage.`);
                return;
            }
            const legacy = readRulesFromLocalStorage();
            if (!legacy) return;
            STATE.rules = sanitizeRules(legacy);
            saveRulesToStorage();
            // Without Mod Storage localStorage is the only copy, so it must survive.
            if (api && api.storage) safeLocalStorage(ls => ls.removeItem(STORAGE_KEY));
            log(`Migrated ${STATE.rules.length} rules from localStorage.`);
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] Failed to load rules`, e);
        }
    }

    /**
     * Persists all rules to Mod Storage (or localStorage as a fallback).
     */
    function saveRulesToStorage() {
        try {
            if (api && api.storage) api.storage.set(STORAGE_KEY, STATE.rules);
            else safeLocalStorage(ls => ls.setItem(STORAGE_KEY, JSON.stringify(STATE.rules)));
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] Failed to save rules to storage`, e);
        }
    }

    /**
     * Saves a rule, replacing an existing one with the same command and trigger.
     * @param {Object} newRule - The rule object to save.
     */
    function saveRule(newRule) {
        STATE.rules = STATE.rules
            .filter(r => !(r.command === newRule.command && r.trigger === newRule.trigger))
            .concat(newRule);
        saveRulesToStorage();
        log('Rule Saved:', newRule);
    }

    function deleteRule(rule) {
        STATE.rules = STATE.rules.filter(r => r !== rule);
        saveRulesToStorage();
        log('Rule deleted.');
    }

    function findRule(command, text) {
        return STATE.rules.find(r => r.command === command && text.includes(normalizeText(r.trigger)));
    }

    // -------------------------------------------------------- command / dom

    /**
     * Finds the active command dialog element (custom element named *-DIALOG).
     * @returns {HTMLElement|null}
     */
    function findDialogElement() {
        const nodes = document.querySelectorAll(`${DIALOG_HOST_SELECTOR} *`);
        return Array.from(nodes).find(el => el.tagName.endsWith('-DIALOG')) || null;
    }

    function findDialogHost() {
        const dialog = findDialogElement();
        return dialog ? dialog.closest(DIALOG_HOST_SELECTOR) : null;
    }

    // Must mirror Persistent_settings_v2.getCommandNameFromTag so both paths yield the same rule key.
    function commandNameFromTag(tagName) {
        const base = tagName.replace(/-\d+/g, '').replace(/-DIALOG$/i, '').replace(/-/g, '').toUpperCase();
        const commands = window.PCMC_Commands;
        return commands && typeof commands.commandToKey === 'function' ? commands.commandToKey(base) : base;
    }

    /**
     * Retrieves the active Plasticity command name.
     * @returns {string|null}
     */
    function getActiveCommand() {
        if (window.currentPlasticityCommand) return window.currentPlasticityCommand;
        const dialog = findDialogElement();
        return dialog ? commandNameFromTag(dialog.tagName) : null;
    }

    function getContainerLabel(container) {
        const labelEl = container.querySelector(CONTAINER_LABEL_SELECTOR);
        return labelEl ? labelEl.textContent.trim() : null;
    }

    function findLabeledContainers(root, label) {
        return Array.from(root.querySelectorAll(CONTAINER_SELECTOR))
            .filter(container => getContainerLabel(container) === label);
    }

    function matchesValue(el, value) {
        if (value === null || value === undefined) return false;
        return el.value === value || el.getAttribute('value') === value || el.textContent.trim() === value;
    }

    function findByValue(root, selector, value) {
        return Array.from(root.querySelectorAll(selector)).find(el => matchesValue(el, value)) || null;
    }

    /**
     * Reads on/off state of a stateful control.
     * @param {HTMLElement} el - Control element.
     * @returns {boolean|null} null when the state cannot be determined.
     */
    function readControlState(el) {
        if (el.tagName === 'INPUT') return el.checked;
        const aria = el.getAttribute('aria-checked') || el.getAttribute('aria-pressed');
        if (aria !== null) return aria === 'true';
        const dataState = el.getAttribute('data-state');
        return dataState ? ACTIVE_DATA_STATES.includes(dataState) : null;
    }

    function isButtonActive(el) {
        if (el.checked || el.getAttribute('aria-pressed') === 'true') return true;
        if (ACTIVE_DATA_STATES.includes(el.getAttribute('data-state'))) return true;
        return ACTIVE_CLASSES.some(cls => el.classList.contains(cls));
    }

    function isStatefulType(type) {
        return STATEFUL_TYPES.includes(type);
    }

    // ------------------------------------------------------------- toast UI

    function getToastContainer(node) {
        return node.querySelector('div') || node;
    }

    /**
     * Creates an icon button with PCMC styling.
     * @param {Object} opts - { icon, title, className, style, onClick }.
     * @returns {HTMLButtonElement}
     */
    function createIconButton({ icon, title, className = '', style = {}, onClick }) {
        const btn = document.createElement('button');
        btn.className = `pcmc-icon-btn ${className}`.trim();
        btn.innerHTML = getIcon(icon);
        btn.title = title;
        Object.assign(btn.style, style);
        btn.onclick = (e) => {
            e.stopPropagation();
            onClick(btn);
        };
        return btn;
    }

    /**
     * Injects a button into the error toast to start recording a fix.
     * @param {HTMLElement} node - The error toast node.
     * @param {string} command - The active command name.
     * @param {string} text - Normalized toast text.
     */
    function injectRecordButton(node, command, text) {
        if (node.querySelector('.autofixer-rec-btn')) return;
        const trigger = text.substring(0, TRIGGER_LENGTH).trim();
        const btn = createIconButton({
            icon: 'rec',
            title: `${t('title_record_fix')}${command}`,
            className: 'autofixer-rec-btn',
            style: { position: 'absolute', top: '5px', right: '50px', color: '#f87171', pointerEvents: 'auto' },
            onClick: (self) => {
                startRecording(command, trigger);
                self.style.color = '#fbbf24';
                self.title = t('title_listening');
            }
        });
        getToastContainer(node).appendChild(btn);
    }

    function createStatusLabel(ok) {
        const label = createIconSpan(ok ? 'lighting' : 'alert', t(ok ? 'lbl_fix_active' : 'lbl_fix_failed'));
        Object.assign(label.style, {
            display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10px',
            color: ok ? '#4ade80' : '#f87171', fontWeight: 'bold', pointerEvents: 'none'
        });
        return label;
    }

    function createDeletedLabel() {
        const span = document.createElement('span');
        Object.assign(span.style, { color: '#9ca3af', fontSize: '10px' });
        span.textContent = t('lbl_deleted');
        return span;
    }

    function createDeleteRuleButton(rule, wrapper) {
        return createIconButton({
            icon: 'cross',
            title: t('title_delete_rule'),
            style: { color: '#f87171', padding: '0 2px' },
            onClick: () => {
                deleteRule(rule);
                if (window.PCMC_UI) window.PCMC_UI.showToast(t('msg_rule_deleted'), 'info');
                wrapper.replaceChildren(createDeletedLabel());
            }
        });
    }

    /**
     * Injects a status indicator for an applied rule, with a delete button.
     * @param {HTMLElement} node - The error toast node.
     * @param {Object} rule - The applied rule.
     * @param {boolean} ok - Whether every action found its control.
     */
    function injectStatusButton(node, rule, ok) {
        if (node.querySelector('.autofixer-status-btn')) return;
        const wrapper = document.createElement('div');
        wrapper.className = 'autofixer-status-btn';
        Object.assign(wrapper.style, {
            position: 'absolute', top: '3px', right: '50px',
            display: 'inline-flex', alignItems: 'center', gap: '6px',
            background: 'rgb(var(--neutral-800) / 0.9)', padding: '2px 6px',
            borderRadius: '4px', border: '1px solid rgb(var(--neutral-600))'
        });
        wrapper.append(createStatusLabel(ok), createDeleteRuleButton(rule, wrapper));
        getToastContainer(node).appendChild(wrapper);
    }

    // ------------------------------------------------------ error detection

    function isToastCandidate(node) {
        if (node.nodeType !== 1) return false;
        if (node.tagName === 'COMMAND-LOG' || node.hasAttribute('data-err-id')) return true;
        return !!node.querySelector('.err-counter');
    }

    // Collects text without cloning: cloning command-log would re-run custom element constructors.
    function getToastText(node) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const parts = [];
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.parentElement || !n.parentElement.closest(TEXT_EXCLUDE_SELECTOR)) parts.push(n.nodeValue);
        }
        return normalizeText(parts.join(''));
    }

    function isErrorText(text) {
        const lower = text.toLowerCase();
        return ERROR_KEYWORDS.some(word => lower.includes(word));
    }

    function scheduleFix(node, rule) {
        log('Rule matched! Executing fix...');
        setTimeout(() => {
            const failed = executeFix(rule);
            injectStatusButton(node, rule, failed === 0);
        }, FIX_DELAY_MS);
    }

    /**
     * Checks an added node for an error toast and applies or offers a fix.
     * @param {Node} node - Node added to the DOM.
     */
    function processAddedNode(node) {
        if (!isToastCandidate(node)) return;
        const text = getToastText(node);
        debug('Potential error node detected:', text.substring(0, 50));
        if (!isErrorText(text)) return;
        const command = getActiveCommand();
        debug('Active Command:', command);
        if (!command) return;
        const rule = findRule(command, text);
        if (!rule) {
            injectRecordButton(node, command, text);
            return;
        }
        if (Date.now() - STATE.lastFixTime <= STATE.cooldown) return;
        scheduleFix(node, rule);
    }

    function handleMutations(mutations) {
        mutations.forEach(mutation => mutation.addedNodes.forEach(processAddedNode));
    }

    // ------------------------------------------------------------ recording

    function createToastButton(text, className, onClick) {
        const btn = document.createElement('button');
        btn.className = className;
        btn.textContent = text;
        Object.assign(btn.style, { padding: '4px 10px', fontSize: '11px' });
        btn.onclick = (e) => {
            e.stopPropagation();
            onClick();
        };
        return btn;
    }

    function createRecordingText(command) {
        const title = createIconSpan('rec', `${t('lbl_recording_fix')} `);
        Object.assign(title.style, { display: 'flex', alignItems: 'center', gap: '4px' });
        const bold = document.createElement('b');
        bold.textContent = command;
        title.appendChild(bold);
        const hint = document.createElement('span');
        Object.assign(hint.style, { fontSize: '11px', opacity: '0.7' });
        hint.textContent = t('lbl_click_targets');
        const wrap = document.createElement('div');
        wrap.append(title, hint);
        return wrap;
    }

    function finishRecording() {
        const { command, trigger, actions } = STATE.recordContext;
        if (!actions.length) {
            log('Recording cancelled: No actions recorded.');
            stopRecording(false);
            return;
        }
        saveRule({ command, trigger, actions });
        stopRecording(true);
    }

    function createRecordingButtons() {
        const wrapper = document.createElement('div');
        Object.assign(wrapper.style, { display: 'flex', gap: '8px', marginLeft: 'auto' });
        const cancelBtn = createToastButton(t('btn_cancel'), 'pcmc-btn', () => {
            stopRecording(false);
            log('Recording cancelled by user.');
        });
        const doneBtn = createToastButton(t('btn_done'), 'pcmc-btn pcmc-btn-primary', finishRecording);
        wrapper.append(cancelBtn, doneBtn);
        return wrapper;
    }

    function createRecordingToast(command) {
        const toast = document.createElement('div');
        toast.id = RECORDING_TOAST_ID;
        toast.className = 'pcmc-window';
        Object.assign(toast.style, {
            position: 'fixed', top: '10px', left: '50%', transform: 'translateX(-50%)',
            padding: '8px 16px', zIndex: '999999', fontWeight: '500', fontSize: '13px',
            display: 'flex', alignItems: 'center', gap: '12px', border: '1px solid #ef4444'
        });
        toast.append(createRecordingText(command), createRecordingButtons());
        return toast;
    }

    /**
     * Enters recording mode and shows the recording toast.
     * @param {string} command - The command being recorded for.
     * @param {string} trigger - The error trigger string.
     */
    function startRecording(command, trigger) {
        if (STATE.isRecording) return;
        STATE.isRecording = true;
        STATE.recordContext = { command, trigger, actions: [] };
        log('Recording started for:', command);
        const toast = createRecordingToast(command);
        document.body.appendChild(toast);
        if (window.PCMC_UI) window.PCMC_UI.bringWindowToFront(toast);
    }

    /**
     * Leaves recording mode and removes the recording UI.
     * @param {boolean} success - Whether the recording was saved.
     */
    function stopRecording(success) {
        STATE.isRecording = false;
        STATE.recordContext = null;
        const toast = document.getElementById(RECORDING_TOAST_ID);
        if (toast) toast.remove();
        if (!success) return;
        log('Recording finished successfully.');
        if (window.PCMC_UI) window.PCMC_UI.showToast(t('msg_fix_recorded'), 'success');
    }

    function isSameControl(a, b) {
        const sameIdentity = a.type === b.type && a.name === b.name && a.label === b.label && a.index === b.index;
        return sameIdentity && (isStatefulType(a.type) || a.value === b.value);
    }

    /**
     * Appends a control to the recording, collapsing synthetic and repeated clicks.
     * @param {Object} control - Identified control.
     * @returns {boolean} true when a new action was added.
     */
    function recordAction(control) {
        const ctx = STATE.recordContext;
        const now = Date.now();
        const last = ctx.actions[ctx.actions.length - 1];
        const isSynthetic = !!last && isSameControl(last, control) && now - STATE.lastRecordedAt < SYNTHETIC_CLICK_WINDOW_MS;
        STATE.lastRecordedAt = now;
        if (isSynthetic) return false;
        // For stateful controls only the final state matters, so earlier clicks are replaced.
        const others = isStatefulType(control.type) ? ctx.actions.filter(a => !isSameControl(a, control)) : ctx.actions;
        ctx.actions = others.concat(control);
        return true;
    }

    function flashOutline(target) {
        if (!target.style) return;
        const originalOutline = target.style.outline;
        target.style.outline = '2px solid #4ade80';
        setTimeout(() => { target.style.outline = originalOutline; }, 300);
    }

    /**
     * Captures clicks during recording mode (capture phase).
     * @param {MouseEvent} e - The click event.
     */
    function handleGlobalClick(e) {
        if (!STATE.isRecording || !(e.target instanceof Element)) return;
        if (e.target.closest(`#${RECORDING_TOAST_ID}`)) return;
        const control = identifyControl(e.target);
        if (!control) {
            debug('Click ignored: Could not identify a valid control.');
            return;
        }
        if (recordAction(control)) flashOutline(e.target);
    }

    // ------------------------------------------------------- identification

    function findControlElement(target) {
        const direct = target.closest(CONTROL_SELECTOR);
        if (direct) return direct;
        const labelWrapper = target.closest('label');
        return labelWrapper ? labelWrapper.querySelector('input[type="checkbox"], input[type="radio"]') : null;
    }

    function getControlType(el) {
        const role = el.getAttribute('role');
        const isNativeCheckbox = el.tagName === 'INPUT' && el.type === 'checkbox';
        if (isNativeCheckbox || role === 'checkbox') return 'checkbox';
        if (role === 'switch' || el.classList.contains('toggle')) return 'toggle-button';
        return 'button-group';
    }

    function getControlValue(el) {
        return el.value || el.getAttribute('value') || el.textContent.trim();
    }

    function isIgnoredValue(value, type) {
        return IGNORED_VALUES.includes(value) || (!value && type === 'button-group');
    }

    // Scope is "dialog" only if the label container lives inside the active command dialog,
    // otherwise indexes would differ between recording and replay.
    function resolveScope(controlEl, container) {
        const host = controlEl.closest(DIALOG_HOST_SELECTOR);
        const isDialog = !!host && host !== container && host.contains(container) && host === findDialogHost();
        return isDialog ? { scope: SCOPE_DIALOG, root: host } : { scope: SCOPE_DOCUMENT, root: document };
    }

    function resolveLabelInfo(controlEl) {
        const container = controlEl.closest(CONTAINER_SELECTOR);
        const label = container ? getContainerLabel(container) : null;
        if (!label) return { label: null, index: 0, scope: SCOPE_DOCUMENT };
        const { scope, root } = resolveScope(controlEl, container);
        const index = findLabeledContainers(root, label).indexOf(container);
        return { label, index: Math.max(index, 0), scope };
    }

    // In capture phase a native input is already toggled, other controls are not yet.
    function getDesiredState(controlEl, target) {
        const current = readControlState(controlEl);
        if (current === null) return null;
        return controlEl.tagName === 'INPUT' && target === controlEl ? current : !current;
    }

    /**
     * Identifies a clickable control from a click target.
     * @param {Element} target - The clicked element.
     * @returns {Object|null} Control descriptor or null.
     */
    function identifyControl(target) {
        const controlEl = findControlElement(target);
        if (!controlEl) return null;
        const type = getControlType(controlEl);
        const value = getControlValue(controlEl);
        if (isIgnoredValue(value, type)) return null;
        const name = controlEl.getAttribute('name');
        const info = resolveLabelInfo(controlEl);
        const label = info.label || controlEl.getAttribute('aria-label') || controlEl.title || name || 'Unknown';
        const control = { type, label, name, index: info.index, value, scope: info.scope };
        const checked = isStatefulType(type) ? getDesiredState(controlEl, target) : null;
        if (typeof checked === 'boolean') control.checked = checked;
        debug('Identify: Success', control);
        return control;
    }

    // ------------------------------------------------------------ execution

    function getExecutionRoot(action) {
        if (action.scope !== SCOPE_DIALOG) return document;
        return findDialogHost() || document;
    }

    function findByName(root, action, type) {
        if (type !== 'checkbox' || !action.name) return null;
        return root.querySelector(`input[type="checkbox"][name="${CSS.escape(action.name)}"]`);
    }

    function findInContainer(root, action, type) {
        const containers = findLabeledContainers(root, action.label);
        const container = containers[action.index || 0] || containers[0];
        if (!container) return null;
        if (type === 'checkbox') return container.querySelector(CHECKBOX_SELECTOR);
        return findByValue(container, TYPE_SELECTORS[type], action.value);
    }

    function findByBruteforce(root, action, type) {
        if (type !== 'checkbox') return findByValue(root, TYPE_SELECTORS[type], action.value);
        const { name, label } = action;
        return Array.from(root.querySelectorAll(CHECKBOX_SELECTOR)).find(cb =>
            (!!name && cb.name === name) || (!!label && (cb.name === label || cb.getAttribute('aria-label') === label))
        ) || null;
    }

    function findTargetControl(action) {
        const type = TYPE_SELECTORS[action.type] ? action.type : 'button-group';
        const root = getExecutionRoot(action);
        return findByName(root, action, type) || findInContainer(root, action, type) || findByBruteforce(root, action, type);
    }

    function shouldClick(target, action) {
        if (typeof action.checked === 'boolean') {
            const state = readControlState(target);
            return state === null || state !== action.checked;
        }
        // Legacy stateful rules carry no target state; keep the v2.7 toggle behaviour.
        if (isStatefulType(action.type)) return true;
        return !isButtonActive(target);
    }

    function describeAction(action) {
        return `${action.label || action.name} [${action.index || 0}]: ${action.value || action.type}`;
    }

    /**
     * Applies one recorded action.
     * @param {Object} action - Action descriptor.
     * @returns {boolean} true when the control was found.
     */
    function applyAction(action) {
        const target = findTargetControl(action);
        if (!target) {
            log(`Fix failed: control not found for ${describeAction(action)} (name: "${action.name}")`);
            return false;
        }
        if (!shouldClick(target, action)) {
            debug(`Action already active: ${describeAction(action)}`);
            return true;
        }
        target.click();
        STATE.lastFixTime = Date.now();
        log(`Auto-fixed action: ${describeAction(action)}`);
        return true;
    }

    function applyActionSafely(action) {
        try {
            return applyAction(action);
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] Action failed`, action, e);
            return false;
        }
    }

    /**
     * Executes all actions of a rule; one failing action does not stop the rest.
     * @param {Object} rule - Normalized rule.
     * @returns {number} Number of actions that could not be applied.
     */
    function executeFix(rule) {
        debug('Executing fix:', rule);
        return rule.actions.reduce((failed, action) => failed + (applyActionSafely(action) ? 0 : 1), 0);
    }

    // ------------------------------------------------------------ lifecycle

    function clearAllRules() {
        STATE.rules = [];
        saveRulesToStorage();
        safeLocalStorage(ls => ls.removeItem(STORAGE_KEY));
        log('All rules cleared.');
    }

    function setDebug(enabled) {
        STATE.debug = !!enabled;
        safeLocalStorage(ls => (STATE.debug ? ls.setItem(DEBUG_KEY, '1') : ls.removeItem(DEBUG_KEY)));
        log(`Debug ${STATE.debug ? 'enabled' : 'disabled'}.`);
    }

    /**
     * Exposes the public API for manual control of AutoFixer.
     * @param {Function} dispose - Tears down this instance.
     */
    function exposePublicApi(dispose) {
        window.AutoFixer = {
            version: VERSION,
            clearAll: clearAllRules,
            getRules: () => STATE.rules,
            setDebug,
            dispose
        };
    }

    function bindModsApi() {
        const modsApi = window.__plasticity_mods_api;
        if (!modsApi) return;
        api = modsApi;
        fs = modsApi.fs;
        path = modsApi.path;
    }

    /**
     * Initializes AutoFixer; a previously loaded instance is disposed first.
     */
    function init() {
        if (window.AutoFixer && typeof window.AutoFixer.dispose === 'function') window.AutoFixer.dispose();
        bindModsApi();
        STATE.debug = safeLocalStorage(ls => ls.getItem(DEBUG_KEY) === '1', false);
        loadTranslations();
        loadRules();
        const observer = new MutationObserver(handleMutations);
        observer.observe(document.body, { childList: true, subtree: true });
        document.addEventListener('click', handleGlobalClick, true);
        exposePublicApi(() => {
            observer.disconnect();
            document.removeEventListener('click', handleGlobalClick, true);
            stopRecording(false);
        });
        log(`v${VERSION} Initialized`);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
