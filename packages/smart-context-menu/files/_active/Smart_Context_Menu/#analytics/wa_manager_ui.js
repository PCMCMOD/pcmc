/**
 * Workflow Analytics — Manager Window UI
 * Zero-XSS DOM rendering, shared Import/Export helpers, explicit Apply for unresolved aliases,
 * and safe draft/commit semantics that never discard user edits or resets.
 */
return (function () {
    'use strict';

    const WIN_ID = 'pcmc-workflow-analytics-win';
    const ICON_IMPORT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';
    const ICON_EXPORT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>';
    const ICON_TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>';
    const ICON_SEARCH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';

    function deepClone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function applyDangerHover(btn) {
        btn.onmouseenter = () => {
            btn.style.backgroundColor = 'rgb(var(--accent-comp-600, 220 38 38))';
            btn.style.borderColor = 'rgb(var(--accent-comp-600, 220 38 38))';
            btn.style.color = '#fff';
        };
        btn.onmouseleave = () => {
            btn.style.backgroundColor = '';
            btn.style.borderColor = '';
            btn.style.color = '';
        };
    }

    /** Creates the Analytics Manager window opener bound to SCM helpers. */
    function createManagerUI(ctx) {
        const {
            api, storage, markov, tracker,
            getTrainedConfig, setTrainedConfig, saveTrainedConfig, smartMenuOwnedKeys,
            t, makeEl, makeIconSpan, getIconOr, getCommandIconHtml, humanizeCommand,
            getHubPresetsForCommand, showToast, iconClose, iconGear, iconWarn
        } = ctx;

        function importJson(title, onText) {
            const fallback = () => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.json';
                input.onchange = () => {
                    const file = input.files && input.files[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => onText(String(reader.result || ''));
                    reader.readAsText(file);
                };
                document.body.appendChild(input);
                input.click();
                document.body.removeChild(input);
            };
            if (!api.dialog) { fallback(); return; }
            try {
                api.dialog.showOpenDialog({
                    title,
                    filters: [{ name: 'JSON Files', extensions: ['json'] }],
                    properties: ['openFile']
                }).then(res => {
                    if (res.canceled || !res.filePaths || !res.filePaths.length) return;
                    try { onText(api.fs.readFileSync(res.filePaths[0], 'utf-8')); }
                    catch (e) { showToast(t('wa_msg_import_invalid'), 'error'); }
                }).catch(fallback);
            } catch (e) {
                fallback();
            }
        }

        function exportJson(title, defaultPath, payload) {
            const jsonStr = JSON.stringify(payload, null, 2);
            const fallback = () => {
                const blob = new Blob([jsonStr], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = defaultPath;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                showToast(t('wa_msg_export_download'), 'success');
            };
            if (!api.dialog) { fallback(); return; }
            try {
                api.dialog.showSaveDialog({
                    title,
                    defaultPath,
                    filters: [{ name: 'JSON Files', extensions: ['json'] }]
                }).then(res => {
                    if (res.canceled || !res.filePath) return;
                    api.fs.writeFileSync(res.filePath, jsonStr, 'utf-8');
                    showToast(t('wa_msg_export_success'), 'success');
                }).catch(fallback);
            } catch (e) {
                fallback();
            }
        }

        function pickAnalyticsOptions(options) {
            const out = {};
            if (!options || typeof options !== 'object') return out;
            Object.keys(storage.DEFAULT_JOURNAL_OPTIONS).forEach(k => {
                if (options[k] !== undefined) out[k] = options[k];
            });
            return out;
        }

        function openManagerWindow() {
            const existing = document.getElementById(WIN_ID);
            if (existing) {
                if (window.PCMC_UI && window.PCMC_UI.bringWindowToFront) window.PCMC_UI.bringWindowToFront(existing);
                return;
            }
            if (!window.PCMC_UI) {
                console.warn('[PCMC] [SCM:Analytics] PCMC_UI is required for the Analytics Manager window.');
                return;
            }

            const uiCleanup = [];
            const registerCleanup = (fn) => uiCleanup.push(fn);

            const flags = {
                statsChanged: false,
                trainedReplaced: false,
                trainedPresets: false,
                optionsChanged: false,
                pausedChanged: false,
                unresolvedChanged: false,
                markovChanged: false
            };
            const editedSubgroups = new Set();

            const liveTc = getTrainedConfig();
            let draftStatsDB = deepClone(storage.data.statsDB);
            let draftTrained = deepClone(liveTc);
            if (!draftTrained.options) draftTrained.options = {};
            let draftIsPaused = !!(liveTc.options && liveTc.options.is_paused);
            let draftUnresolved = deepClone(storage.data.unresolvedCommands);
            let draftPairs = deepClone(storage.data.pairsJournal);
            let draftTriples = deepClone(storage.data.triplesJournal);
            let draftCtx = deepClone(storage.data.ctxJournal);
            let draftJournal = deepClone(storage.data.commandsJournal);

            const schema = window.PCMC_Selection ? window.PCMC_Selection.getSchema() : { groups: {}, subgroups: {} };
            const groups = Object.keys(schema.groups || {});
            const allTabs = ['settings', ...groups, 'unresolved'];
            let activeGroup = 'settings';
            let activeSubgroup = '';

            function rebuildDraftTrainedLists() {
                const lists = markov.buildTrainedLists(draftStatsDB, draftTrained, humanizeCommand);
                const opts = draftTrained.options || {};
                const next = { options: opts };
                Object.keys(lists).forEach(sub => { next[sub] = lists[sub]; });
                draftTrained = next;
            }

            function closeWindow() {
                uiCleanup.splice(0).forEach(fn => { try { fn(); } catch (e) { /* already cleaned */ } });
                document.removeEventListener('keydown', onEscape);
                win.remove();
            }

            function onEscape(e) {
                if (e.key !== 'Escape') return;
                if (document.querySelector('.pcmc-wa-cmd-dropdown')) return;
                e.stopPropagation();
                closeWindow();
            }

            function createCommandSelector(initialValue, onChange) {
                const formatCmd = (cmd) => cmd && cmd.includes(':') ? cmd.split(':').slice(1).join(':') : (cmd || '');
                const allCommands = (window.PCMC_Commands && window.PCMC_Commands.getAvailableCommands) ? window.PCMC_Commands.getAvailableCommands() : [];
                let dropdown = null;
                let filtered = [];
                let selectedIdx = -1;
                const ITEM_H = 28;
                const VISIBLE = 6;
                const BUFFER = 3;

                const wrapper = window.PCMC_UI.createSearchInput({
                    placeholder: t('placeholder_command'),
                    value: formatCmd(initialValue),
                    variant: 'contained',
                    width: '100%',
                    onChange: (val) => {
                        if (!dropdown) openDropdown();
                        filterCommands(val, true);
                        if (dropdown) dropdown.renderVisible();
                        const next = val.trim() ? (val.includes(':') ? val.trim() : 'command:' + val.trim()) : '';
                        onChange(next);
                        updateIcon(next);
                    },
                    onClear: () => {
                        filterCommands('', true);
                        if (dropdown) dropdown.renderVisible();
                        onChange('');
                        updateIcon('');
                    }
                });
                wrapper.style.flex = '1';
                wrapper.style.minWidth = '0';
                const input = wrapper.input;
                input.style.textOverflow = 'ellipsis';
                const searchIconEl = wrapper.querySelector('.pcmc-search-icon');

                function updateIcon(cmd) {
                    if (!searchIconEl) return;
                    const iconHtml = (cmd && allCommands.includes(cmd)) ? getCommandIconHtml(cmd) : '';
                    searchIconEl.innerHTML = iconHtml || ICON_SEARCH;
                }
                updateIcon(initialValue);

                const outsideClick = (e) => {
                    if (!wrapper.contains(e.target) && dropdown && !dropdown.contains(e.target)) closeDropdown();
                };

                function closeDropdown() {
                    if (!dropdown) return;
                    dropdown.remove();
                    dropdown = null;
                    selectedIdx = -1;
                    document.removeEventListener('mousedown', outsideClick);
                }
                registerCleanup(closeDropdown);

                function selectItem(cmd) {
                    input.value = formatCmd(cmd);
                    if (wrapper.clearBtn) wrapper.clearBtn.style.display = input.value ? 'flex' : 'none';
                    onChange(cmd);
                    updateIcon(cmd);
                    closeDropdown();
                }

                function filterCommands(query, resetSel) {
                    const q = String(query || '').toLowerCase();
                    filtered = allCommands.filter(c => formatCmd(c).toLowerCase().includes(q));
                    if (resetSel) selectedIdx = filtered.length > 0 ? 0 : -1;
                    if (dropdown && resetSel) dropdown.scrollTop = 0;
                }

                function scrollIntoView() {
                    if (!dropdown) return;
                    const top = selectedIdx * ITEM_H;
                    const bottom = top + ITEM_H;
                    if (top < dropdown.scrollTop) dropdown.scrollTop = top;
                    else if (bottom > dropdown.scrollTop + dropdown.clientHeight) dropdown.scrollTop = bottom - dropdown.clientHeight;
                    dropdown.renderVisible();
                }

                function openDropdown() {
                    if (dropdown) return;
                    dropdown = document.createElement('div');
                    dropdown.className = 'pcmc-window pcmc-scroll-area pcmc-wa-cmd-dropdown';
                    dropdown.style.cssText = `position:fixed; z-index:100100; width:${wrapper.offsetWidth}px; max-height:${ITEM_H * VISIBLE}px; overflow-y:auto; overflow-x:hidden; display:block; border:1px solid rgb(var(--neutral-600)); box-shadow:0 10px 30px rgba(0,0,0,0.5);`;
                    const spacer = makeEl('div', 'width:1px;');
                    const content = makeEl('div', 'position:absolute; top:0; left:0; right:0;');
                    dropdown.append(spacer, content);
                    document.body.appendChild(dropdown);

                    const rect = wrapper.getBoundingClientRect();
                    let top = rect.bottom + 2;
                    if (top + (ITEM_H * VISIBLE) > window.innerHeight) top = rect.top - (ITEM_H * VISIBLE) - 2;
                    dropdown.style.top = top + 'px';
                    dropdown.style.left = rect.left + 'px';

                    function renderVisible() {
                        if (!dropdown) return;
                        spacer.style.height = (filtered.length * ITEM_H) + 'px';
                        const start = Math.max(0, Math.floor(dropdown.scrollTop / ITEM_H) - BUFFER);
                        const end = Math.min(filtered.length, Math.floor((dropdown.scrollTop + (dropdown.clientHeight || ITEM_H * VISIBLE)) / ITEM_H) + BUFFER + 1);
                        content.textContent = '';
                        content.style.transform = `translateY(${start * ITEM_H}px)`;
                        for (let i = start; i < end; i++) {
                            const cmd = filtered[i];
                            const item = makeEl('div', `height:${ITEM_H}px; display:flex; align-items:center; padding:0 8px; cursor:pointer; color:rgb(var(--neutral-200)); font-size:12px; gap:8px; box-sizing:border-box; background-color:${i === selectedIdx ? 'rgb(var(--accent-600) / 0.8)' : 'transparent'};`);
                            item.append(
                                makeIconSpan(getCommandIconHtml(cmd), 'display:flex; align-items:center; opacity:0.7; width:14px; height:14px; justify-content:center; flex-shrink:0;'),
                                makeEl('span', 'white-space:nowrap; overflow:hidden; text-overflow:ellipsis;', formatCmd(cmd))
                            );
                            item.onmouseover = () => { selectedIdx = i; renderVisible(); };
                            item.onmousedown = (e) => { e.preventDefault(); selectItem(cmd); };
                            content.appendChild(item);
                        }
                    }
                    dropdown.onscroll = () => requestAnimationFrame(renderVisible);
                    filterCommands(input.value, false);
                    renderVisible();
                    dropdown.renderVisible = renderVisible;
                    document.addEventListener('mousedown', outsideClick);
                }

                input.onfocus = openDropdown;
                input.onclick = openDropdown;
                input.onkeydown = (e) => {
                    e.stopPropagation();
                    if (!dropdown) { if (e.key === 'ArrowDown') openDropdown(); return; }
                    if (e.key === 'Escape') { closeDropdown(); input.blur(); }
                    else if (e.key === 'Enter') { if (selectedIdx >= 0 && selectedIdx < filtered.length) selectItem(filtered[selectedIdx]); else { closeDropdown(); input.blur(); } }
                    else if (e.key === 'ArrowDown') { e.preventDefault(); if (selectedIdx < filtered.length - 1) { selectedIdx++; scrollIntoView(); } }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); if (selectedIdx > 0) { selectedIdx--; scrollIntoView(); } }
                };
                const stopP = (ev) => ev.stopPropagation();
                input.addEventListener('keyup', stopP);
                input.addEventListener('keypress', stopP);
                return wrapper;
            }

            function scheduleConvertSelect(selectEl) {
                if (!window.PCMC_UI || !window.PCMC_UI.convertSelect) return;
                setTimeout(() => {
                    if (selectEl.isConnected && document.getElementById(WIN_ID)) {
                        window.PCMC_UI.convertSelect(selectEl);
                    }
                }, 0);
            }

            function createRow(labelText, rightEl) {
                const row = makeEl('div', 'display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:rgb(var(--neutral-800) / 0.6); border:1px solid rgb(var(--neutral-700) / 1); border-radius:6px; width:100%; box-sizing:border-box;');
                row.append(makeEl('span', 'font-size:12px; color:rgb(var(--neutral-200)); font-weight:500;', labelText), rightEl);
                return row;
            }

            function createDBRow(labelText, onImport, onExport, onReset) {
                const group = makeEl('div', 'display:flex; gap:6px;');
                const mkBtn = (svg, title, onClick, isDanger) => {
                    const b = document.createElement('button');
                    b.className = 'pcmc-btn';
                    b.style.cssText = 'padding:4px 8px; min-width:32px; height:28px; justify-content:center;';
                    b.innerHTML = svg;
                    b.title = title;
                    b.onclick = onClick;
                    if (isDanger) applyDangerHover(b);
                    return b;
                };
                group.append(
                    mkBtn(getIconOr('importicon.svg', ICON_IMPORT), t('wa_tip_import'), onImport, false),
                    mkBtn(getIconOr('exporticon.svg', ICON_EXPORT), t('wa_tip_export'), onExport, false),
                    mkBtn(getIconOr('trash.svg', ICON_TRASH), t('wa_tip_reset'), onReset, true)
                );
                return createRow(labelText, group);
            }

            function confirmReset(title, message, onConfirm) {
                window.PCMC_UI.showDialog(title, message, [
                    { label: t('wa_btn_cancel') },
                    { label: t('wa_tip_reset'), danger: true, action: onConfirm }
                ]);
            }

            function renderSettingsPanel(container) {
                container.textContent = '';

                const pauseBtn = makeEl('button', 'width:160px;', draftIsPaused ? t('wa_btn_resume') : t('wa_btn_pause'));
                pauseBtn.className = draftIsPaused ? 'pcmc-btn pcmc-btn-primary' : 'pcmc-btn';
                pauseBtn.onclick = () => {
                    draftIsPaused = !draftIsPaused;
                    flags.pausedChanged = true;
                    pauseBtn.textContent = draftIsPaused ? t('wa_btn_resume') : t('wa_btn_pause');
                    pauseBtn.className = draftIsPaused ? 'pcmc-btn pcmc-btn-primary' : 'pcmc-btn';
                    showToast(draftIsPaused ? t('wa_msg_logging_paused') : t('wa_msg_logging_resumed'), 'info');
                };
                container.appendChild(createRow(t('wa_lbl_logging_state'), pauseBtn));

                const intervalSelect = document.createElement('select');
                intervalSelect.className = 'pcmc-select';
                intervalSelect.style.width = '160px';
                const currentInterval = draftTrained.options.journal_reset_interval || 'month';
                [['session', 'wa_val_session'], ['hour', 'wa_val_hour'], ['day', 'wa_val_day'], ['week', 'wa_val_week'], ['month', 'wa_val_month']].forEach(([val, key]) => {
                    const opt = makeEl('option', '', t(key));
                    opt.value = val;
                    if (currentInterval === val) opt.selected = true;
                    intervalSelect.appendChild(opt);
                });
                intervalSelect.onchange = () => { draftTrained.options.journal_reset_interval = intervalSelect.value; flags.optionsChanged = true; };
                container.appendChild(createRow(t('wa_lbl_clear_schedule'), intervalSelect));

                const limitInput = document.createElement('input');
                limitInput.type = 'number';
                limitInput.className = 'pcmc-input';
                limitInput.min = '50';
                limitInput.max = '50000';
                limitInput.style.width = '160px';
                limitInput.value = draftTrained.options.journal_max_entries || 5000;
                if (window.PCMC_UI.preventGlobalHotkeys) window.PCMC_UI.preventGlobalHotkeys(limitInput);
                limitInput.onchange = () => {
                    const v = parseInt(limitInput.value, 10);
                    draftTrained.options.journal_max_entries = Number.isFinite(v) && v >= 50 ? Math.min(v, 50000) : 5000;
                    limitInput.value = draftTrained.options.journal_max_entries;
                    flags.optionsChanged = true;
                };
                container.appendChild(createRow(t('wa_lbl_max_entries'), limitInput));

                const bufferSelect = document.createElement('select');
                bufferSelect.className = 'pcmc-select';
                bufferSelect.style.width = '160px';
                const currentDelay = draftTrained.options.ram_buffer_delay !== undefined ? Number(draftTrained.options.ram_buffer_delay) : 10000;
                [[0, 'wa_val_immediately'], [5000, 'wa_val_5sec'], [10000, 'wa_val_10sec'], [30000, 'wa_val_30sec'], [60000, 'wa_val_1min']].forEach(([val, key]) => {
                    const opt = makeEl('option', '', t(key));
                    opt.value = val;
                    if (currentDelay === val) opt.selected = true;
                    bufferSelect.appendChild(opt);
                });
                bufferSelect.onchange = () => { draftTrained.options.ram_buffer_delay = parseInt(bufferSelect.value, 10); flags.optionsChanged = true; };
                container.appendChild(createRow(t('wa_lbl_ram_delay'), bufferSelect));

                container.appendChild(makeEl('div', 'font-weight:bold; font-size:11px; color:rgb(var(--neutral-400)); margin-top:10px; border-bottom:1px solid rgb(var(--neutral-700)); padding-bottom:4px; width:100%;', t('wa_lbl_db_maintenance')));

                container.appendChild(createDBRow(
                    t('wa_lbl_stats_db'),
                    () => importJson(t('wa_title_import_stats'), (text) => {
                        try {
                            const sanitized = storage.sanitizeStatsDB(JSON.parse(text));
                            if (!sanitized) throw new Error('Invalid stats DB');
                            draftStatsDB = sanitized;
                            flags.statsChanged = true;
                            flags.trainedReplaced = true;
                            rebuildDraftTrainedLists();
                            renderContent();
                            showToast(t('wa_msg_import_success'), 'success');
                        } catch (e) { showToast(t('wa_msg_import_invalid'), 'error'); }
                    }),
                    () => exportJson(t('wa_title_export_stats'), 'workflow_analytics_data.json', draftStatsDB),
                    () => confirmReset(t('wa_lbl_stats_db'), t('wa_msg_stats_reset_confirm'), () => {
                        draftStatsDB = {};
                        flags.statsChanged = true;
                        flags.trainedReplaced = true;
                        rebuildDraftTrainedLists();
                        renderContent();
                        showToast(t('wa_msg_stats_reset_success'), 'success');
                    })
                ));

                container.appendChild(createDBRow(
                    t('wa_lbl_markov_db'),
                    () => importJson(t('wa_title_import_markov'), (text) => {
                        try {
                            const bundle = storage.sanitizeMarkovBundle(JSON.parse(text));
                            if (!bundle) throw new Error('Invalid Markov DB');
                            draftPairs = bundle.pairs;
                            draftTriples = bundle.triples;
                            draftCtx = bundle.ctx;
                            draftJournal = bundle.journal;
                            flags.markovChanged = true;
                            showToast(t('wa_msg_import_success'), 'success');
                        } catch (e) { showToast(t('wa_msg_import_invalid'), 'error'); }
                    }),
                    () => exportJson(t('wa_title_export_markov'), 'workflow_markov_data.json', { pairs: draftPairs, triples: draftTriples, ctx: draftCtx, journal: draftJournal }),
                    () => confirmReset(t('wa_lbl_markov_db'), t('wa_msg_markov_reset_confirm'), () => {
                        draftPairs = {};
                        draftTriples = {};
                        draftCtx = storage.createEmptyCtxJournal();
                        draftJournal = [];
                        flags.markovChanged = true;
                        showToast(t('wa_msg_markov_reset_success'), 'success');
                    })
                ));

                container.appendChild(createDBRow(
                    t('wa_lbl_trained_db'),
                    () => importJson(t('wa_title_import_trained'), (text) => {
                        try {
                            const bundle = storage.sanitizeTrainedBundle(JSON.parse(text));
                            if (!bundle) throw new Error('Invalid trained config');
                            draftTrained = bundle;
                            flags.trainedReplaced = true;
                            flags.optionsChanged = true;
                            renderContent();
                            showToast(t('wa_msg_import_success'), 'success');
                        } catch (e) { showToast(t('wa_msg_import_invalid'), 'error'); }
                    }),
                    () => exportJson(t('wa_title_export_trained'), 'smart_context_menu_trained_config.json', draftTrained),
                    () => confirmReset(t('wa_lbl_trained_db'), t('wa_msg_trained_reset_confirm'), () => {
                        draftTrained = { options: Object.assign({}, draftTrained.options || {}) };
                        flags.trainedReplaced = true;
                        renderContent();
                        showToast(t('wa_msg_trained_reset_success'), 'success');
                    })
                ));

                container.appendChild(makeEl('div', 'font-weight:bold; font-size:11px; color:rgb(var(--neutral-400)); margin-top:14px; border-bottom:1px solid rgb(var(--neutral-700)); padding-bottom:4px; width:100%;', t('wa_lbl_model_evaluation')));
                const evalBox = makeEl('div', 'display:flex; flex-direction:column; gap:8px; padding:10px 12px; background:rgb(var(--neutral-800) / 0.6); border:1px solid rgb(var(--neutral-700) / 1); border-radius:6px; width:100%; box-sizing:border-box;');
                evalBox.appendChild(makeEl('div', 'font-size:11px; color:rgb(var(--neutral-400)); line-height:1.4;', t('wa_desc_offline_eval')));

                const table = makeEl('div', 'display:flex; flex-direction:column; gap:4px; font-size:11px;');
                const mkMetricRow = (left, right, css) => {
                    const r = makeEl('div', 'display:grid; grid-template-columns:1fr 1fr; gap:8px; ' + css);
                    const valEl = makeEl('span', '', right);
                    r.append(makeEl('span', '', left), valEl);
                    table.appendChild(r);
                    return valEl;
                };
                mkMetricRow(t('wa_col_metric'), t('wa_col_accuracy'), 'color:rgb(var(--neutral-400)); border-bottom:1px solid rgb(var(--neutral-700)); padding-bottom:3px; font-weight:bold;');
                const top1El = mkMetricRow(t('wa_metric_top1'), '—', 'color:rgb(var(--neutral-200));');
                const top3El = mkMetricRow(t('wa_metric_top3'), '—', 'color:rgb(var(--neutral-200));');
                const top5El = mkMetricRow(t('wa_metric_top5'), '—', 'color:rgb(var(--neutral-200));');
                const stepsEl = mkMetricRow(t('wa_metric_steps'), '—', 'color:rgb(var(--neutral-300)); font-style:italic;');
                evalBox.appendChild(table);

                const btnRow = makeEl('div', 'display:flex; gap:8px; align-items:center; margin-top:4px;');
                const runBtn = makeEl('button', 'padding:4px 12px;', t('wa_btn_run_evaluation'));
                runBtn.className = 'pcmc-btn pcmc-btn-primary';
                const statusEl = makeEl('span', 'font-size:11px; color:rgb(var(--neutral-400));');
                runBtn.onclick = async () => {
                    runBtn.disabled = true;
                    statusEl.textContent = t('wa_msg_eval_running');
                    try {
                        const res = await markov.evaluateOffline(draftJournal, draftTrained.options || {}, [1, 3, 5], (p) => {
                            statusEl.textContent = Math.round(p * 100) + '%';
                        });
                        top1El.textContent = (res.accuracy[1] * 100).toFixed(1) + '%';
                        top3El.textContent = (res.accuracy[3] * 100).toFixed(1) + '%';
                        top5El.textContent = (res.accuracy[5] * 100).toFixed(1) + '%';
                        stepsEl.textContent = String(res.totalEvaluated);
                        statusEl.textContent = t('wa_msg_eval_done');
                    } catch (e) {
                        console.error('[PCMC] [SCM:Analytics] Offline eval error:', e);
                        statusEl.textContent = t('wa_msg_error');
                    } finally {
                        runBtn.disabled = false;
                    }
                };

                const resetSessionBtn = makeEl('button', 'padding:4px 12px;', t('wa_btn_reset_session_metrics'));
                resetSessionBtn.className = 'pcmc-btn';
                resetSessionBtn.onclick = () => {
                    tracker.resetSessionMetrics();
                    showToast(t('wa_msg_session_metrics_reset'), 'info');
                };

                btnRow.append(runBtn, resetSessionBtn, statusEl);
                evalBox.appendChild(btnRow);
                container.appendChild(evalBox);

                scheduleConvertSelect(intervalSelect);
                scheduleConvertSelect(bufferSelect);
            }

            function renderSubgroupTable(subgroupId, container) {
                container.textContent = '';
                const stats = draftStatsDB[subgroupId] || {};
                const commands = Object.entries(stats).filter(([cmd]) => cmd && cmd.trim() !== '').sort((a, b) => b[1] - a[1]);

                if (commands.length === 0) {
                    container.appendChild(makeEl('div', 'text-align:center; color:rgb(var(--neutral-500)); font-size:11px; padding:20px 0;', t('wa_lbl_no_commands')));
                    return;
                }

                const head = makeEl('div', 'display:grid; grid-template-columns:2fr 1fr 2fr; gap:10px; padding:4px 8px; border-bottom:1px solid rgb(var(--neutral-700)); font-weight:bold; font-size:10px; color:rgb(var(--neutral-400));');
                head.append(makeEl('span', '', t('wa_col_command')), makeEl('span', '', t('wa_col_count')), makeEl('span', '', t('wa_col_preset')));
                container.appendChild(head);

                const list = makeEl('div', 'display:flex; flex-direction:column; gap:4px;');
                commands.forEach(([cmd, count]) => {
                    const row = makeEl('div', 'display:grid; grid-template-columns:2fr 1fr 2fr; gap:10px; align-items:center; padding:6px 8px; background:rgb(var(--neutral-800) / 0.3); border-radius:4px; font-size:11px;');
                    const nameCol = makeEl('div', 'display:flex; align-items:center; gap:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;');
                    nameCol.append(
                        makeIconSpan(getCommandIconHtml(cmd), 'display:flex; align-items:center; justify-content:center; width:14px; height:14px; opacity:0.7; flex-shrink:0;'),
                        makeEl('span', 'overflow:hidden; text-overflow:ellipsis;', humanizeCommand(cmd))
                    );
                    const countCol = makeEl('span', 'color:rgb(var(--accent-500)); font-weight:500;', String(Math.round(count)));
                    const presetCol = makeEl('div', 'display:flex;');

                    const presets = Object.keys(getHubPresetsForCommand(cmd));
                    if (presets.length === 0) {
                        presetCol.appendChild(makeEl('span', 'font-size:10px; color:rgb(var(--neutral-500)); font-style:italic;', t('wa_opt_none')));
                    } else {
                        const select = document.createElement('select');
                        select.className = 'pcmc-select';
                        select.style.cssText = 'width:100%; font-size:10px; padding:2px 4px;';
                        const defOpt = makeEl('option', '', t('wa_opt_none'));
                        defOpt.value = '';
                        select.appendChild(defOpt);
                        presets.forEach(pName => {
                            const opt = makeEl('option', '', pName);
                            opt.value = pName;
                            select.appendChild(opt);
                        });
                        const targetList = draftTrained[subgroupId] || [];
                        const savedItem = targetList.find(it => it && it.command === cmd);
                        if (savedItem && savedItem.preset) select.value = savedItem.preset;
                        select.onchange = () => {
                            flags.trainedPresets = true;
                            editedSubgroups.add(subgroupId);
                            if (!Array.isArray(draftTrained[subgroupId])) draftTrained[subgroupId] = [];
                            const idx = draftTrained[subgroupId].findIndex(it => it && it.command === cmd);
                            if (idx !== -1) draftTrained[subgroupId][idx].preset = select.value || null;
                            else draftTrained[subgroupId].push({ label: humanizeCommand(cmd), command: cmd, preset: select.value || null });
                        };
                        presetCol.appendChild(select);
                        scheduleConvertSelect(select);
                    }

                    row.append(nameCol, countCol, presetCol);
                    list.appendChild(row);
                });
                container.appendChild(list);
            }

            function renderUnresolvedPanel(container) {
                container.textContent = '';
                const entries = Object.entries(draftUnresolved.unresolved || {}).sort((a, b) => b[1] - a[1]);

                if (entries.length === 0) {
                    container.appendChild(makeEl('div', 'text-align:center; color:rgb(var(--neutral-500)); font-size:11px; padding:20px 0;', t('wa_lbl_no_unresolved')));
                    return;
                }

                const head = makeEl('div', 'display:grid; grid-template-columns:2fr 0.7fr 2fr auto; gap:8px; padding:4px 8px; border-bottom:1px solid rgb(var(--neutral-700)); font-weight:bold; font-size:10px; color:rgb(var(--neutral-400));');
                head.append(
                    makeEl('span', '', t('wa_col_unknown_cmd')),
                    makeEl('span', '', t('wa_col_trigger_count')),
                    makeEl('span', '', t('wa_col_matched_cmd')),
                    makeEl('span', 'width:58px;', '')
                );
                container.appendChild(head);

                const list = makeEl('div', 'display:flex; flex-direction:column; gap:4px; max-height:300px; overflow-y:auto;');
                entries.forEach(([cmd, count]) => {
                    const row = makeEl('div', 'display:grid; grid-template-columns:2fr 0.7fr 2fr auto; gap:8px; align-items:center; padding:6px 8px; background:rgb(var(--neutral-800) / 0.3); border-radius:4px; font-size:11px;');
                    let pendingTarget = (draftUnresolved.matches && draftUnresolved.matches[cmd]) || '';

                    const selector = createCommandSelector(pendingTarget, (newVal) => {
                        pendingTarget = newVal;
                    });
                    const applyBtn = makeEl('button', 'padding:4px 8px; font-size:11px; min-width:58px;', t('wa_btn_apply'));
                    applyBtn.className = 'pcmc-btn pcmc-btn-primary';
                    applyBtn.onclick = () => {
                        if (!pendingTarget) {
                            if (draftUnresolved.matches && draftUnresolved.matches[cmd]) {
                                delete draftUnresolved.matches[cmd];
                                flags.unresolvedChanged = true;
                            }
                            return;
                        }
                        if (!draftUnresolved.matches) draftUnresolved.matches = {};
                        draftUnresolved.matches[cmd] = pendingTarget;
                        delete draftUnresolved.unresolved[cmd];
                        flags.unresolvedChanged = true;

                        const draftModel = { stats: draftStatsDB, pairs: draftPairs, triples: draftTriples, ctxPairs: draftCtx.pairs, ctxTriples: draftCtx.triples, journal: draftJournal };
                        if (markov.remapCommandInModel(draftModel, cmd, pendingTarget)) {
                            flags.statsChanged = true;
                            flags.markovChanged = true;
                            flags.trainedReplaced = true;
                            rebuildDraftTrainedLists();
                        }
                        showToast(t('wa_msg_alias_applied'), 'success');
                        renderUnresolvedPanel(container);
                    };

                    row.append(
                        makeEl('span', 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap;', cmd),
                        makeEl('span', 'color:rgb(var(--accent-500)); font-weight:500;', String(Math.round(count))),
                        selector,
                        applyBtn
                    );
                    list.appendChild(row);
                });
                container.appendChild(list);

                const clearBtn = makeEl('button', 'margin-top:15px; align-self:flex-start;', t('wa_btn_clear_unresolved'));
                clearBtn.className = 'pcmc-btn';
                applyDangerHover(clearBtn);
                clearBtn.onclick = () => {
                    window.PCMC_UI.showDialog(t('wa_title_unresolved'), t('wa_msg_unresolved_clear_confirm'), [
                        { label: t('wa_btn_cancel') },
                        {
                            label: t('wa_btn_clear'),
                            danger: true,
                            action: () => {
                                draftUnresolved = { unresolved: {}, matches: draftUnresolved.matches || {} };
                                flags.unresolvedChanged = true;
                                renderUnresolvedPanel(container);
                            }
                        }
                    ]);
                };
                container.appendChild(clearBtn);
            }

            const win = document.createElement('div');
            win.id = WIN_ID;
            win.className = 'pcmc-window';
            win.style.cssText = 'width:650px; height:500px; top:15vh; left:calc(50% - 325px); display:flex; flex-direction:column; overflow:hidden;';
            win._closeWindow = closeWindow;

            const header = makeEl('div', 'display:flex; justify-content:space-between; align-items:flex-end; padding:10px 15px 0 15px; cursor:move; gap:10px;');
            header.className = 'pcmc-window-header';
            header.title = t('wa_title_manager');

            const tabsSlot = makeEl('div', 'flex-grow:1; margin-bottom:0; min-width:0;');
            const hHeader = makeEl('div', 'margin-bottom:0; border-bottom:none; gap:4px; background:transparent; display:flex;');
            hHeader.className = 'pcmc-tabs-header';
            tabsSlot.appendChild(hHeader);

            const closeBtn = document.createElement('button');
            closeBtn.className = 'pcmc-icon-btn';
            closeBtn.innerHTML = iconClose;
            closeBtn.style.cssText = 'margin-bottom:6px; flex-shrink:0;';
            closeBtn.onclick = closeWindow;
            header.append(tabsSlot, closeBtn);

            const body = makeEl('div', 'display:flex; flex-direction:column; flex-grow:1; min-height:0; padding:0; gap:0;');
            const mainLayout = makeEl('div', 'display:flex; flex-grow:1; min-height:0; width:100%; gap:0;');
            const vHeader = document.createElement('div');
            vHeader.className = 'pcmc-sidebar';
            const contentCell = makeEl('div', 'flex-grow:1; min-height:0; display:flex; flex-direction:column; padding:15px; gap:8px; overflow-y:auto; border-radius:0 0 var(--pcmc-radius) 0;');
            contentCell.className = 'pcmc-scroll-area';
            mainLayout.append(vHeader, contentCell);
            body.appendChild(mainLayout);

            const groupIcons = {
                vertex_cv: 'point-icon.svg',
                edge_curve: 'edge-icon.svg',
                face: 'face-icon.svg',
                solid_sheet: 'solid-icon.svg',
                empty: 'select-empty.svg'
            };

            function renderVerticalHeader() {
                vHeader.textContent = '';
                if (activeGroup === 'settings' || activeGroup === 'unresolved') {
                    vHeader.style.display = 'none';
                    return;
                }
                vHeader.style.display = 'flex';
                (schema.subgroups[activeGroup] || []).forEach(sub => {
                    const btn = makeEl('button', 'cursor:pointer;', sub.label);
                    btn.className = 'pcmc-tab-btn' + (sub.id === activeSubgroup ? ' active' : '');
                    btn.onclick = (e) => {
                        e.preventDefault();
                        activeSubgroup = sub.id;
                        vHeader.querySelectorAll('.pcmc-tab-btn').forEach(b => b.classList.remove('active'));
                        btn.classList.add('active');
                        renderContent();
                    };
                    vHeader.appendChild(btn);
                });
            }

            function renderContent() {
                if (activeGroup === 'settings') { renderSettingsPanel(contentCell); return; }
                if (activeGroup === 'unresolved') { renderUnresolvedPanel(contentCell); return; }
                if (!activeSubgroup) {
                    contentCell.textContent = '';
                    contentCell.appendChild(makeEl('div', 'text-align:center; color:rgb(var(--neutral-500)); font-size:11px; padding:20px 0;', t('wa_lbl_no_subgroup')));
                    return;
                }
                renderSubgroupTable(activeSubgroup, contentCell);
            }

            allTabs.forEach(groupKey => {
                const btn = document.createElement('button');
                btn.className = 'pcmc-tab-btn' + (groupKey === activeGroup ? ' active' : '');
                btn.style.cssText = 'padding:6px 12px; font-size:11px; border-radius:4px 4px 0 0; cursor:pointer;';

                let iconHtml = '';
                let labelText = '';
                if (groupKey === 'settings') { iconHtml = getIconOr('gear.svg', iconGear); labelText = t('wa_tab_settings'); }
                else if (groupKey === 'unresolved') { iconHtml = getIconOr('warning-triangle.svg', iconWarn); labelText = t('wa_tab_unresolved'); }
                else { iconHtml = getIconOr(groupIcons[groupKey], ''); labelText = t('tab_grp_' + groupKey); }

                const lbl = makeEl('span', '', labelText);
                lbl.className = 'pcmc-s-label';
                btn.append(makeIconSpan(iconHtml, 'display:flex; align-items:center; justify-content:center; width:14px; height:14px;'), lbl);
                btn.onclick = (e) => {
                    e.preventDefault();
                    activeGroup = groupKey;
                    hHeader.querySelectorAll('.pcmc-tab-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const subList = (groupKey === 'settings' || groupKey === 'unresolved') ? [] : (schema.subgroups[groupKey] || []);
                    activeSubgroup = subList.length > 0 ? subList[0].id : '';
                    renderVerticalHeader();
                    renderContent();
                };
                hHeader.appendChild(btn);
            });

            const footer = makeEl('div', 'display:flex; justify-content:flex-end; align-items:center; gap:8px;');
            footer.className = 'pcmc-window-footer';
            const cancelBtn = makeEl('button', '', t('wa_btn_cancel'));
            cancelBtn.className = 'pcmc-btn';
            cancelBtn.onclick = closeWindow;

            const okBtn = makeEl('button', '', t('wa_btn_ok'));
            okBtn.className = 'pcmc-btn pcmc-btn-primary';
            okBtn.onclick = () => {
                if (flags.statsChanged) {
                    storage.data.statsDB = draftStatsDB;
                    storage.saveStats();
                }
                if (flags.markovChanged) {
                    storage.data.pairsJournal = draftPairs;
                    storage.data.triplesJournal = draftTriples;
                    storage.data.ctxJournal = draftCtx;
                    storage.data.commandsJournal = draftJournal;
                    storage.savePairsJournal();
                    storage.saveTriplesJournal();
                    storage.saveCtxJournal();
                    storage.saveCommandsJournal();
                }
                if (flags.unresolvedChanged) {
                    storage.data.unresolvedCommands = draftUnresolved;
                    storage.saveUnresolved();
                }

                if (flags.trainedReplaced || flags.trainedPresets || flags.optionsChanged || flags.pausedChanged) {
                    const currentLive = getTrainedConfig();
                    const baseOptions = Object.assign({}, currentLive.options || {});
                    // Preserve SCM-owned options while applying analytics option changes from the draft.
                    if (flags.optionsChanged || flags.trainedReplaced) {
                        Object.assign(baseOptions, pickAnalyticsOptions(draftTrained.options));
                    }
                    smartMenuOwnedKeys.forEach(k => {
                        if (currentLive.options && currentLive.options[k] !== undefined) baseOptions[k] = currentLive.options[k];
                    });
                    if (flags.pausedChanged) baseOptions.is_paused = draftIsPaused;

                    let nextTc;
                    if (flags.trainedReplaced) {
                        nextTc = deepClone(draftTrained);
                        nextTc.options = baseOptions;
                    } else if (flags.trainedPresets) {
                        nextTc = deepClone(currentLive);
                        nextTc.options = baseOptions;
                        editedSubgroups.forEach(k => {
                            if (!Array.isArray(draftTrained[k])) return;
                            const presetMap = new Map(draftTrained[k].filter(it => it && it.preset).map(it => [it.command, it.preset]));
                            if (!Array.isArray(nextTc[k])) nextTc[k] = deepClone(draftTrained[k]);
                            else nextTc[k].forEach(it => { if (it) it.preset = presetMap.has(it.command) ? presetMap.get(it.command) : null; });
                        });
                    } else {
                        nextTc = Object.assign({}, currentLive, { options: baseOptions });
                    }
                    setTrainedConfig(nextTc);
                    saveTrainedConfig();
                }

                closeWindow();
            };
            footer.append(cancelBtn, okBtn);

            const styles = document.createElement('style');
            styles.textContent = `
                #${WIN_ID} .pcmc-tabs-header .pcmc-tab-btn .pcmc-s-label { display:none; margin-left:6px; white-space:nowrap; }
                #${WIN_ID} .pcmc-tabs-header .pcmc-tab-btn.active .pcmc-s-label { display:inline-block; }
                #${WIN_ID} * { backdrop-filter:none !important; -webkit-backdrop-filter:none !important; }
            `;
            win.append(styles, header, body, footer);
            document.body.appendChild(win);

            document.addEventListener('keydown', onEscape);
            renderVerticalHeader();
            renderContent();
            window.PCMC_UI.makeDraggable(win, header);
            window.PCMC_UI.makeResizable(win, { minWidth: 500, minHeight: 400 });
            window.PCMC_UI.bringWindowToFront(win);
        }

        return { openManagerWindow, WIN_ID };
    }

    return { createManagerUI };
})();
