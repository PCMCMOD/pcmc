'use strict';

/**
 * DualViewportMod AI Settings Panel Module (#ai/ai_panel.js).
 * 5-tab Nano Banana 3 CAD Suite UI (Render, Mask, Upscale, Layers, Vector SVG):
 * - Collapsible API settings drawer (key, model, proxy, optional USD budget & spend reset)
 * - Unified Render tab (viewport frame + optional 0-14 reference thumbnails, no legacy Edit/Remix toggle)
 * - Live Hard Mask tab with 1-click +Paint / +Crop Mask creation, draw, clear, and invert controls
 * - Dedicated Upscale (2K/4K/8K price chips), Multi-Layer PNG, and safe Blob-downloadable SVG tabs
 */

const {
    NANO_BANANA_3_MODEL,
    NANO_BANANA_2_1_MODEL,
    isNanoBanana3,
    listOverlaySources,
    resolveNativeOverlaySource,
    saveSvgToCache,
    getPromptHistory,
    savePromptHistory,
    addPromptToHistory,
    readGeminiSpendState,
    recordGeminiSpend,
    setGeminiBudget,
    resetGeminiSpend,
    estimateGeminiCost,
    estimateGeminiUpfrontCost,
} = require('./ai_clients.js');

const { findMaskSourceEffect, extractBinaryMaskFromCanvas, captureCleanMaskedPair } = require('./ai_mask.js');

const MAX_REFS_LEGACY = 5;
const MAX_REFS_RENDER = 14;
const MAX_REFS_MASK = 12;

const ICONS = {
    render: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
    mask: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/></svg>',
    upscale: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
    layers: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
    svg: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><circle cx="11" cy="11" r="2"/></svg>',
    gear: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    reset: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    plus: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    trash: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
    size: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><polyline points="14 7 17 7 17 10"/><polyline points="10 17 7 17 7 14"/><line x1="17" y1="7" x2="13" y2="11"/><line x1="7" y1="17" x2="11" y2="13"/></svg>',
    aspect: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="8" y1="5" x2="8" y2="19"/><line x1="16" y1="5" x2="16" y2="19"/></svg>',
    bg: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><rect x="3" y="3" width="9" height="9" fill="currentColor" fill-opacity="0.35"/><rect x="12" y="12" width="9" height="9" fill="currentColor" fill-opacity="0.35"/></svg>',
    think: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.3 1 2.3h6c0-1 .3-1.7 1-2.3A7 7 0 0 0 12 2z"/></svg>',
    folder: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
};

const TAB_IDS = ['standard', 'mask', 'upscale', 'layers', 'svg'];

/** Formats local Gemini cumulative spend or remaining user-defined budget for the status bar. */
function formatGeminiBalanceSummary(t, spendState) {
    const spent = Number(spendState?.spentUsd) || 0;
    const budget = Number(spendState?.budgetUsd);
    if (Number.isFinite(budget) && budget > 0) {
        const left = Math.max(0, budget - spent);
        return `${t('ai_gemini_left')}: $${left.toFixed(2)} / $${budget.toFixed(2)}`;
    }
    if (spent > 0) return `${t('ai_gemini_spent')}: $${spent.toFixed(3)}`;
    return '';
}

/** Creates a styled <select> element with keyboard shortcut blocking. */
function createSelectEl(opts, defVal, preventShortcuts) {
    const sel = document.createElement('select');
    sel.className = 'pcmc-select';
    Object.assign(sel.style, {
        flex: '1', background: '#222', border: '1px solid #444', color: '#ccc',
        fontSize: '10px', padding: '2px', borderRadius: '2px',
        height: '22px', width: '100%', minWidth: '0', boxSizing: 'border-box',
    });
    opts.forEach((o) => {
        const opt = document.createElement('option');
        opt.value = o.val;
        opt.textContent = o.txt;
        if (o.val === defVal) opt.selected = true;
        sel.appendChild(opt);
    });
    sel.value = defVal;
    preventShortcuts(sel);
    return sel;
}

/** Wraps a <select> in a flex container to prevent layout overflow. */
function wrapSelectEl(el, flex = '1') {
    const wrap = document.createElement('div');
    Object.assign(wrap.style, { flex, minWidth: '0', display: 'flex' });
    wrap.appendChild(el);
    return wrap;
}

/** Wraps a <select> with a compact leading SVG icon and tooltip (replacing verbose text prefixes). */
function wrapSelectWithIcon(iconSvg, sel, titleText, flex = '1') {
    const outer = document.createElement('div');
    outer.title = titleText;
    Object.assign(outer.style, {
        flex, minWidth: '0', display: 'flex', alignItems: 'center', gap: '4px',
        background: 'rgba(255, 255, 255, 0.03)', border: '1px solid #3a3a3a',
        borderRadius: '3px', paddingLeft: '5px', boxSizing: 'border-box',
    });
    const iconBox = document.createElement('span');
    iconBox.innerHTML = iconSvg;
    iconBox.title = titleText;
    Object.assign(iconBox.style, {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        color: '#a1a1aa', flexShrink: '0',
    });
    const selSlot = document.createElement('div');
    Object.assign(selSlot.style, { flex: '1', minWidth: '0', display: 'flex' });
    selSlot.appendChild(sel);
    outer.append(iconBox, selSlot);
    return outer;
}

/** Applies PCMC_UI.convertSelect safely when available. */
function convertSelectSafe(...selects) {
    if (!window.PCMC_UI?.convertSelect) return;
    selects.forEach((sel) => window.PCMC_UI.convertSelect(sel));
}

/** Triggers a browser file download from a data URL or temporary Blob URL. */
function triggerDownload(href, filename, revokeAfter = false) {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (revokeAfter && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
}

/** Appends a trusted inline SVG icon followed by a textContent span. */
function setIconLabel(btn, svgMarkup, labelText) {
    btn.replaceChildren();
    const iconSpan = document.createElement('span');
    iconSpan.innerHTML = svgMarkup;
    Object.assign(iconSpan.style, { display: 'inline-flex', alignItems: 'center', flexShrink: '0' });
    const txtSpan = document.createElement('span');
    txtSpan.textContent = labelText;
    btn.append(iconSpan, txtSpan);
}

/** Builds a horizontal row of 1-click prompt preset chips. */
function buildPresetChipsRow(chips, onApply) {
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'flex', flexWrap: 'wrap', gap: '4px', width: '100%' });
    chips.forEach(({ label, prompt }) => {
        const chip = document.createElement('button');
        chip.className = 'pcmc-btn';
        chip.textContent = label;
        Object.assign(chip.style, {
            fontSize: '9px', padding: '2px 6px', height: '20px',
            background: 'rgba(139, 92, 246, 0.12)', border: '1px solid rgba(139, 92, 246, 0.35)',
            color: '#ddd6fe', borderRadius: '3px', cursor: 'pointer',
        });
        chip.onclick = () => onApply(prompt);
        row.appendChild(chip);
    });
    return row;
}

/** Builds the top 5-tab navigation bar + collapsible API settings gear button. */
function buildTabHeader({ t, hasKey, onSelectTab, onToggleSettings }) {
    const headerRow = document.createElement('div');
    Object.assign(headerRow.style, { display: 'flex', gap: '4px', width: '100%', alignItems: 'center' });

    const tabsWrap = document.createElement('div');
    Object.assign(tabsWrap.style, { display: 'flex', gap: '3px', flex: '1', minWidth: '0' });

    const tabMeta = [
        { id: 'standard', icon: ICONS.render, labelKey: 'ai_tab_render' },
        { id: 'mask', icon: ICONS.mask, labelKey: 'ai_tab_mask' },
        { id: 'upscale', icon: ICONS.upscale, labelKey: 'ai_tab_upscale' },
        { id: 'layers', icon: ICONS.layers, labelKey: 'ai_tab_layers' },
        { id: 'svg', icon: ICONS.svg, labelKey: 'ai_tab_svg' },
    ];

    const tabBtns = {};
    tabMeta.forEach(({ id, icon, labelKey }) => {
        const btn = document.createElement('button');
        btn.className = 'pcmc-btn';
        btn.dataset.aiTab = id;
        Object.assign(btn.style, {
            flex: '1', minWidth: '0', height: '24px', padding: '0 4px',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px',
            fontSize: '10px', borderRadius: '3px', cursor: 'pointer',
            whiteSpace: 'nowrap', overflow: 'hidden',
        });
        setIconLabel(btn, icon, t(labelKey));
        btn.onclick = () => onSelectTab(id);
        tabBtns[id] = btn;
        tabsWrap.appendChild(btn);
    });

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'pcmc-btn';
    settingsBtn.dataset.aiSettingsBtn = '1';
    settingsBtn.title = t('ai_tip_settings');
    Object.assign(settingsBtn.style, {
        width: '26px', height: '24px', padding: '0', flexShrink: '0',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', position: 'relative',
    });
    const gearSpan = document.createElement('span');
    gearSpan.innerHTML = ICONS.gear;
    gearSpan.style.display = 'inline-flex';
    const keyDot = document.createElement('span');
    Object.assign(keyDot.style, {
        position: 'absolute', top: '3px', right: '3px', width: '5px', height: '5px',
        borderRadius: '50%', background: hasKey ? '#22c55e' : '#f59e0b',
    });
    settingsBtn.append(gearSpan, keyDot);
    settingsBtn.onclick = onToggleSettings;

    headerRow.append(tabsWrap, settingsBtn);

    const setActiveTabVisual = (activeId, nb3Enabled) => {
        TAB_IDS.forEach((id) => {
            const btn = tabBtns[id];
            const active = id === activeId;
            const disabled = !nb3Enabled && id !== 'standard';
            btn.disabled = disabled;
            Object.assign(btn.style, {
                background: active ? 'rgba(139, 92, 246, 0.35)' : 'rgba(255, 255, 255, 0.04)',
                borderColor: active ? '#8b5cf6' : '#3a3a3a',
                color: active ? '#fff' : (disabled ? '#555' : '#bbb'),
                opacity: disabled ? '0.5' : '1',
                fontWeight: active ? '600' : '400',
            });
        });
    };

    const setKeyStatus = (ok) => { keyDot.style.background = ok ? '#22c55e' : '#f59e0b'; };

    return { headerRow, tabBtns, settingsBtn, setActiveTabVisual, setKeyStatus };
}

/** Builds the collapsible API settings drawer (API key, Model, Proxy URL, Budget $, Reset spend). */
function buildApiSettingsDrawer({ t, preventShortcuts, geminiClient, initialOpen, onKeyChanged, onChanged }) {
    const drawer = document.createElement('div');
    drawer.dataset.aiSettingsDrawer = '1';
    Object.assign(drawer.style, {
        display: initialOpen ? 'flex' : 'none', flexDirection: 'column', gap: '4px',
        padding: '6px', background: 'rgba(0, 0, 0, 0.35)',
        border: '1px solid #333', borderRadius: '4px', width: '100%', boxSizing: 'border-box',
    });

    const rowKeyModel = document.createElement('div');
    Object.assign(rowKeyModel.style, { display: 'flex', gap: '4px', width: '100%', alignItems: 'center' });

    const apiKeyInput = document.createElement('input');
    apiKeyInput.type = 'password';
    apiKeyInput.className = 'pcmc-input';
    apiKeyInput.placeholder = t('ai_ph_gemini_key');
    apiKeyInput.value = geminiClient.apiKey || '';
    Object.assign(apiKeyInput.style, { flex: '1', minWidth: '0', fontSize: '10px', height: '22px', padding: '2px 6px' });
    preventShortcuts(apiKeyInput);
    apiKeyInput.onchange = () => {
        geminiClient.setKey(apiKeyInput.value);
        onKeyChanged(Boolean(geminiClient.apiKey));
    };

    const modelSel = createSelectEl([
        { val: NANO_BANANA_3_MODEL, txt: t('ai_model_nb3') },
        { val: NANO_BANANA_2_1_MODEL, txt: t('ai_model_nb21') },
        { val: 'gemini-3.1-flash-image', txt: t('ai_model_nano2') },
        { val: 'gemini-3.1-flash-lite-image', txt: t('ai_model_nanolite') },
        { val: 'gemini-3-pro-image', txt: t('ai_model_nanopro') },
        { val: 'gemini-2.5-flash-image', txt: t('ai_model_nano') },
    ], NANO_BANANA_3_MODEL, preventShortcuts);
    const modelWrap = wrapSelectEl(modelSel, '1.2');
    rowKeyModel.append(apiKeyInput, modelWrap);
    convertSelectSafe(modelSel);
    modelSel.addEventListener('change', onChanged);

    const proxyRow = document.createElement('div');
    Object.assign(proxyRow.style, { display: 'flex', gap: '4px', width: '100%', alignItems: 'center' });

    const proxyInput = document.createElement('input');
    proxyInput.type = 'text';
    proxyInput.className = 'pcmc-input';
    proxyInput.placeholder = t('ai_ph_gemini_proxy');
    proxyInput.value = geminiClient.baseUrl !== geminiClient.defaultBaseUrl ? geminiClient.baseUrl : '';
    Object.assign(proxyInput.style, { flex: '1', minWidth: '0', fontSize: '10px', height: '22px', padding: '2px 6px' });
    preventShortcuts(proxyInput);
    proxyInput.onchange = () => geminiClient.setBaseUrl(proxyInput.value);

    const spendInit = readGeminiSpendState();
    const budgetInput = document.createElement('input');
    budgetInput.type = 'number';
    budgetInput.step = '0.5';
    budgetInput.min = '0';
    budgetInput.className = 'pcmc-input';
    budgetInput.placeholder = t('ai_ph_gemini_budget');
    budgetInput.title = t('ai_tip_gemini_budget');
    budgetInput.value = spendInit.budgetUsd !== null ? String(spendInit.budgetUsd) : '';
    Object.assign(budgetInput.style, { width: '68px', fontSize: '10px', height: '22px', padding: '2px 4px', textAlign: 'right' });
    preventShortcuts(budgetInput);
    budgetInput.onchange = () => {
        setGeminiBudget(budgetInput.value);
        onChanged();
    };

    const resetSpendBtn = document.createElement('button');
    resetSpendBtn.className = 'pcmc-btn';
    resetSpendBtn.title = t('ai_tip_reset_spend');
    resetSpendBtn.innerHTML = ICONS.reset;
    Object.assign(resetSpendBtn.style, {
        width: '22px', height: '22px', padding: '0', display: 'inline-flex',
        alignItems: 'center', justifyContent: 'center', flexShrink: '0',
    });
    resetSpendBtn.onclick = () => {
        resetGeminiSpend();
        onChanged();
    };

    proxyRow.append(proxyInput, budgetInput, resetSpendBtn);
    drawer.append(rowKeyModel, proxyRow);

    return { drawer, apiKeyInput, modelSel, proxyInput, budgetInput, resetSpendBtn };
}

/** Builds the multi-reference thumbnail strip (auto-enables Remix when >=1 reference is added). */
function buildReferencesStrip({ t, showNotification, getMaxRefs, onChanged }) {
    const refImages = [];
    const container = document.createElement('div');
    Object.assign(container.style, { display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' });

    const stripRow = document.createElement('div');
    Object.assign(stripRow.style, { display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' });

    const addBtn = document.createElement('button');
    addBtn.className = 'pcmc-btn';
    Object.assign(addBtn.style, {
        height: '24px', padding: '0 8px', fontSize: '10px',
        display: 'inline-flex', alignItems: 'center', gap: '4px',
        background: 'rgba(255,255,255,0.05)', border: '1px dashed #555', color: '#ccc',
    });

    const renderThumbnails = () => {
        const maxRefs = getMaxRefs();
        stripRow.replaceChildren();
        refImages.forEach((imgBase64, index) => {
            const thumbWrap = document.createElement('div');
            Object.assign(thumbWrap.style, {
                position: 'relative', width: '34px', height: '34px',
                border: '1px solid #444', borderRadius: '3px', overflow: 'hidden', background: '#111',
            });
            const imgEl = document.createElement('img');
            imgEl.src = imgBase64;
            Object.assign(imgEl.style, { width: '100%', height: '100%', objectFit: 'cover' });

            const delBtn = document.createElement('button');
            delBtn.textContent = 'x';
            Object.assign(delBtn.style, {
                position: 'absolute', top: '0', right: '0', background: 'rgba(0,0,0,0.75)',
                color: '#ef4444', border: 'none', cursor: 'pointer', padding: '0 3px',
                fontSize: '9px', lineHeight: '1.1',
            });
            delBtn.onclick = (e) => {
                e.stopPropagation();
                refImages.splice(index, 1);
                renderThumbnails();
                onChanged();
            };
            thumbWrap.append(imgEl, delBtn);
            stripRow.appendChild(thumbWrap);
        });

        addBtn.style.display = refImages.length >= maxRefs ? 'none' : 'inline-flex';
        if (refImages.length < maxRefs) {
            setIconLabel(addBtn, ICONS.plus, `${t('ai_ref_add')} (${refImages.length}/${maxRefs})`);
            stripRow.appendChild(addBtn);
        }
    };

    addBtn.onclick = () => {
        const maxRefs = getMaxRefs();
        if (refImages.length >= maxRefs) return;
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/*';
        inp.onchange = (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            addBtn.disabled = true;
            const reader = new FileReader();
            reader.onload = (evt) => {
                refImages.push(evt.target.result);
                addBtn.disabled = false;
                renderThumbnails();
                onChanged();
                showNotification(`${t('ai_img_load')} ${file.name}`, 'success');
            };
            reader.onerror = () => {
                addBtn.disabled = false;
                renderThumbnails();
                showNotification(t('ai_img_fail'), 'error');
            };
            reader.readAsDataURL(file);
        };
        inp.click();
    };

    renderThumbnails();
    container.appendChild(stripRow);
    return { container, refImages, renderThumbnails };
}

/** Builds the live Hard Mask status card with 1-click +Paint / +Crop Mask / Draw / Clear / Invert actions. */
function buildMaskControlCard({ layer, t, tf, maskActions, onChanged }) {
    const card = document.createElement('div');
    card.dataset.aiMaskCard = '1';
    Object.assign(card.style, {
        display: 'none', flexDirection: 'column', gap: '5px', padding: '6px',
        borderRadius: '4px', border: '1px solid #3f3f46', background: 'rgba(0, 0, 0, 0.3)',
    });

    const statusLine = document.createElement('div');
    Object.assign(statusLine.style, { fontSize: '10px', fontWeight: '600', color: '#e4e4e7' });

    const btnRow = document.createElement('div');
    Object.assign(btnRow.style, { display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' });

    const makeSmallBtn = (label, onClick, accent = false) => {
        const b = document.createElement('button');
        b.className = 'pcmc-btn';
        b.textContent = label;
        Object.assign(b.style, {
            fontSize: '10px', padding: '2px 7px', height: '22px', cursor: 'pointer',
            background: accent ? 'rgba(139, 92, 246, 0.25)' : 'rgba(255, 255, 255, 0.06)',
            borderColor: accent ? '#8b5cf6' : '#444', color: '#eee',
        });
        b.onclick = onClick;
        return b;
    };

    const inspectMask = () => {
        const src = findMaskSourceEffect(layer);
        if (!src) return { state: 'missing', fx: null, coverage: 0 };
        const invert = src.fx.type === 'crop_mask' && Number(src.fx.params?.u_invert) > 0.5;
        let hasStrokes = false;
        let coverage = 0;
        if (src.fx.type === 'paint') {
            hasStrokes = Array.isArray(src.fx.params?.lines) && src.fx.params.lines.length > 0;
        } else if (src.fx.type === 'crop_mask') {
            hasStrokes = Boolean(src.fx.params?.maskData);
        }
        if (src.canvas && src.canvas.width > 0 && src.canvas.height > 0 && typeof src.canvas.getContext === 'function') {
            try {
                const probe = extractBinaryMaskFromCanvas(src.canvas, 64, 64, { invert });
                coverage = Math.round(probe.coverageRatio * 100);
                if (probe.whitePixels > 0) hasStrokes = true;
            } catch (e) {}
        }
        return { state: hasStrokes ? 'ready' : 'empty', fx: src.fx, coverage, invert };
    };

    const refresh = () => {
        const info = inspectMask();
        btnRow.replaceChildren();

        if (info.state === 'missing') {
            card.style.borderColor = 'rgba(245, 158, 11, 0.45)';
            statusLine.style.color = '#fbbf24';
            statusLine.textContent = t('ai_mask_status_missing');
            if (maskActions?.addMaskEffect) {
                btnRow.append(
                    makeSmallBtn(t('ai_mask_add_paint'), () => { maskActions.addMaskEffect('paint'); refresh(); onChanged(); }, true),
                    makeSmallBtn(t('ai_mask_add_crop'), () => { maskActions.addMaskEffect('crop_mask'); refresh(); onChanged(); }, false)
                );
            }
            return info;
        }

        const fx = info.fx;
        const typeLabel = fx.type === 'crop_mask' ? 'Crop Mask' : 'Paint';
        const isDrawing = maskActions?.isDrawing ? maskActions.isDrawing(fx) : false;

        if (info.state === 'empty') {
            card.style.borderColor = 'rgba(245, 158, 11, 0.45)';
            statusLine.style.color = '#fbbf24';
            statusLine.textContent = tf('ai_mask_status_empty', { type: typeLabel });
        } else {
            card.style.borderColor = 'rgba(34, 197, 94, 0.45)';
            statusLine.style.color = '#4ade80';
            statusLine.textContent = tf('ai_mask_status_ready', { type: typeLabel, pct: info.coverage });
        }

        if (maskActions?.toggleDraw) {
            btnRow.appendChild(makeSmallBtn(
                isDrawing ? t('ai_mask_btn_stop') : t('ai_mask_btn_draw'),
                () => { maskActions.toggleDraw(fx); refresh(); },
                true
            ));
        }
        if (maskActions?.clearMask) {
            btnRow.appendChild(makeSmallBtn(t('ai_mask_btn_clear'), () => {
                maskActions.clearMask(fx);
                refresh();
                onChanged();
            }));
        }
        if (fx.type === 'crop_mask' && maskActions?.toggleInvert) {
            const invBtn = makeSmallBtn(
                info.invert ? t('ai_mask_btn_invert_on') : t('ai_mask_btn_invert_off'),
                () => { maskActions.toggleInvert(fx); refresh(); onChanged(); },
                info.invert
            );
            btnRow.appendChild(invBtn);
        }
        return info;
    };

    card.append(statusLine, btnRow);
    return { card, refresh, inspectMask };
}

/** Builds the 2K / 4K / 8K price-chip selector for the Upscale tab. */
function buildUpscaleSizeChips({ t, onSelect }) {
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'none', gap: '6px', width: '100%' });

    const sizes = ['2K', '4K', '8K'];
    let selected = '2K';
    const btns = {};

    const syncStyles = () => {
        sizes.forEach((sz) => {
            const active = sz === selected;
            const is8k = sz === '8K';
            Object.assign(btns[sz].style, {
                background: active ? (is8k ? 'rgba(239, 68, 68, 0.25)' : 'rgba(139, 92, 246, 0.35)') : 'rgba(255,255,255,0.04)',
                borderColor: active ? (is8k ? '#ef4444' : '#8b5cf6') : '#3a3a3a',
                color: active ? '#fff' : (is8k ? '#fca5a5' : '#ccc'),
                fontWeight: active ? '600' : '400',
            });
        });
    };

    sizes.forEach((sz) => {
        const cost = estimateGeminiUpfrontCost(NANO_BANANA_3_MODEL, sz);
        const btn = document.createElement('button');
        btn.className = 'pcmc-btn';
        btn.dataset.upscaleSize = sz;
        btn.textContent = `${sz} (~$${cost.toFixed(2)})`;
        Object.assign(btn.style, { flex: '1', height: '28px', fontSize: '11px', borderRadius: '4px', cursor: 'pointer' });
        btn.onclick = () => {
            selected = sz;
            syncStyles();
            onSelect(sz);
        };
        btns[sz] = btn;
        row.appendChild(btn);
    });

    syncStyles();
    return { row, getSelected: () => selected, setSelected: (sz) => { selected = sz; syncStyles(); } };
}

/**
 * Captures the live 3D Plasticity <video> stream directly, bypassing any active Image Overlays or FX.
 * @param {Object} layer
 * @returns {string | null}
 */
function captureRawVideoFrame(layer) {
    const video = layer?.glRenderer?.video;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
    const tmp = document.createElement('canvas');
    tmp.width = video.videoWidth;
    tmp.height = video.videoHeight;
    const ctx = tmp.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, tmp.width, tmp.height);
    return tmp.toDataURL('image/png');
}

/**
 * Resolves the input image data URL for Upscale / Remaster based on the selected source key.
 * @param {string} sourceKey - 'auto' | 'viewport_raw' | 'composite' | 'overlay:<effectId>'
 * @param {Object} layer
 * @param {Object | null} api
 * @returns {string | null}
 */
function resolveUpscaleInputFrame(sourceKey, layer, api) {
    if (sourceKey === 'viewport_raw') {
        return captureRawVideoFrame(layer) || (layer?.glRenderer ? layer.glRenderer.snapshot() : null);
    }
    if (sourceKey === 'composite') {
        return layer?.glRenderer ? layer.glRenderer.snapshot() : null;
    }
    if (typeof sourceKey === 'string' && sourceKey.startsWith('overlay:')) {
        const effectId = sourceKey.slice('overlay:'.length);
        const picked = resolveNativeOverlaySource(layer, api, { effectId });
        if (picked?.dataUrl) return picked.dataUrl;
    }
    const autoNative = resolveNativeOverlaySource(layer, api);
    if (autoNative?.dataUrl) return autoNative.dataUrl;
    return layer?.glRenderer ? layer.glRenderer.snapshot() : null;
}

/** Builds Exact Upscale vs Detail Remaster mode switcher and interactive input source selector. */
function buildUpscaleModeBar({ layer, api, t, tf, preventShortcuts, onChange }) {
    const row = document.createElement('div');
    Object.assign(row.style, {
        display: 'none', flexDirection: 'column', gap: '4px', width: '100%',
    });

    const segGroup = document.createElement('div');
    Object.assign(segGroup.style, { display: 'flex', gap: '4px', width: '100%' });

    let mode = 'exact';
    let selectedSource = 'auto';
    let lastOptsSig = '';
    const btns = {};
    const modes = [
        { id: 'exact', label: t('ai_up_mode_exact'), tip: t('ai_up_mode_exact_tip') },
        { id: 'remaster', label: t('ai_up_mode_remaster'), tip: t('ai_up_mode_remaster_tip') },
    ];

    const syncStyles = () => {
        modes.forEach(({ id }) => {
            const active = id === mode;
            Object.assign(btns[id].style, {
                background: active ? 'rgba(139, 92, 246, 0.35)' : 'rgba(255,255,255,0.04)',
                borderColor: active ? '#8b5cf6' : '#3a3a3a',
                color: active ? '#fff' : '#aaa',
                fontWeight: active ? '600' : '400',
            });
        });
    };

    modes.forEach(({ id, label, tip }) => {
        const btn = document.createElement('button');
        btn.className = 'pcmc-btn';
        btn.dataset.upscaleMode = id;
        btn.textContent = label;
        btn.title = tip;
        Object.assign(btn.style, { flex: '1', height: '24px', fontSize: '10px', borderRadius: '4px', cursor: 'pointer', padding: '0 6px' });
        btn.onclick = () => {
            if (mode === id) return;
            mode = id;
            syncStyles();
            onChange(mode);
        };
        btns[id] = btn;
        segGroup.appendChild(btn);
    });

    const sourceWrap = document.createElement('div');
    sourceWrap.title = t('ai_up_src_tip');
    Object.assign(sourceWrap.style, {
        display: 'flex', alignItems: 'center', gap: '4px', width: '100%',
        background: 'rgba(255, 255, 255, 0.03)', border: '1px solid #3a3a3a',
        borderRadius: '3px', paddingLeft: '5px', boxSizing: 'border-box',
    });
    const iconBox = document.createElement('span');
    iconBox.innerHTML = ICONS.render;
    Object.assign(iconBox.style, {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        color: '#a1a1aa', flexShrink: '0',
    });
    const selSlot = document.createElement('div');
    Object.assign(selSlot.style, { flex: '1', minWidth: '0', display: 'flex' });
    sourceWrap.append(iconBox, selSlot);

    const buildSourceOptions = () => {
        const autoNative = resolveNativeOverlaySource(layer, api, { inspectOnly: true });
        const autoLabel = autoNative
            ? ((autoNative.width > 0 && autoNative.height > 0)
                ? tf('ai_up_src_auto_native', { w: autoNative.width, h: autoNative.height })
                : t('ai_up_src_auto_native_plain'))
            : t('ai_up_src_auto_viewport');
        const opts = [
            { val: 'auto', txt: autoLabel },
            { val: 'viewport_raw', txt: t('ai_up_src_live3d') },
            { val: 'composite', txt: t('ai_up_src_composite') },
        ];
        listOverlaySources(layer, api).forEach((ov) => {
            const parts = [tf('ai_up_src_overlay_item', { idx: ov.index })];
            if (ov.width > 0 && ov.height > 0) parts.push(`${ov.width}x${ov.height}`);
            if (ov.name) parts.push(ov.name.length > 22 ? `${ov.name.slice(0, 19)}...` : ov.name);
            if (!ov.enabled) parts.push(`[${t('ai_up_src_off')}]`);
            opts.push({ val: `overlay:${ov.id}`, txt: parts.join(' | ') });
        });
        return opts;
    };

    const refreshSource = () => {
        const opts = buildSourceOptions();
        if (!opts.some((o) => o.val === selectedSource)) selectedSource = 'auto';
        const sig = `${selectedSource}::${opts.map((o) => `${o.val}=${o.txt}`).join('|')}`;
        if (sig === lastOptsSig) return;
        lastOptsSig = sig;
        selSlot.replaceChildren();
        const sel = createSelectEl(opts, selectedSource, preventShortcuts);
        sel.dataset.upscaleSourceSelect = '1';
        sel.addEventListener('change', () => {
            selectedSource = sel.value;
            lastOptsSig = `${selectedSource}::${opts.map((o) => `${o.val}=${o.txt}`).join('|')}`;
        });
        selSlot.appendChild(sel);
        convertSelectSafe(sel);
    };

    syncStyles();
    refreshSource();
    row.append(segGroup, sourceWrap);
    return {
        row,
        getMode: () => mode,
        getSource: () => selectedSource,
        refreshSource,
    };
}

/** Builds the right-hand Prompt History column with quick replace, append, and delete actions. */
function buildPromptHistoryColumn({ t, aiPrompt, api }) {
    const rightCol = document.createElement('div');
    rightCol.className = 'pcmc-scroll-area';
    Object.assign(rightCol.style, {
        flex: '0 0 125px', width: '125px', minWidth: '125px', maxWidth: '125px',
        display: 'flex', flexDirection: 'column', background: 'rgba(0, 0, 0, 0.25)',
        border: '1px solid #444', borderRadius: '4px', padding: '4px 6px',
        boxSizing: 'border-box', overflowY: 'auto',
    });

    const createActionSpan = (label, color, title, onClick) => {
        const el = document.createElement('span');
        el.textContent = label;
        el.title = title;
        Object.assign(el.style, {
            color, fontWeight: 'bold', fontSize: '11px', cursor: 'pointer',
            padding: '0 4px', opacity: '0.65', lineHeight: '1',
        });
        el.onmouseenter = () => { el.style.opacity = '1'; };
        el.onmouseleave = () => { el.style.opacity = '0.65'; };
        el.onclick = onClick;
        return el;
    };

    const renderPromptHistory = () => {
        rightCol.replaceChildren();
        const header = document.createElement('div');
        header.textContent = t('ai_history_header');
        Object.assign(header.style, {
            fontSize: '10px', fontWeight: 'bold', color: 'rgb(var(--accent-500))',
            paddingBottom: '4px', borderBottom: '1px solid #333', marginBottom: '4px',
            userSelect: 'none', textAlign: 'center',
        });
        rightCol.appendChild(header);

        const history = getPromptHistory(api);
        if (history.length === 0) {
            const empty = document.createElement('div');
            empty.textContent = t('ai_history_empty');
            Object.assign(empty.style, {
                color: '#666', fontSize: '9px', padding: '8px 4px',
                textAlign: 'center', fontStyle: 'italic', userSelect: 'none',
            });
            rightCol.appendChild(empty);
            return;
        }

        history.forEach((text, index) => {
            const item = document.createElement('div');
            Object.assign(item.style, {
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '3px 4px', marginBottom: '2px', borderRadius: '3px',
                background: 'rgba(255,255,255,0.03)', cursor: 'pointer',
                fontSize: '10px', color: '#ccc', transition: 'background 0.1s',
            });
            item.onmouseenter = () => { item.style.background = 'rgba(255,255,255,0.1)'; };
            item.onmouseleave = () => { item.style.background = 'rgba(255,255,255,0.03)'; };

            const textSpan = document.createElement('span');
            textSpan.textContent = text;
            textSpan.title = text;
            Object.assign(textSpan.style, { flex: '1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: '2px' });
            textSpan.onclick = () => { aiPrompt.value = text; };

            const plusBtn = createActionSpan('+', '#4ade80', t('ai_history_append'), (e) => {
                e.stopPropagation();
                aiPrompt.value = aiPrompt.value.trim() ? `${aiPrompt.value.trim()}, ${text}` : text;
            });
            const delBtn = createActionSpan('x', '#f87171', t('ai_history_delete'), (e) => {
                e.stopPropagation();
                const updated = getPromptHistory(api);
                updated.splice(index, 1);
                savePromptHistory(updated);
                renderPromptHistory();
            });

            item.append(textSpan, plusBtn, delBtn);
            rightCol.appendChild(item);
        });
    };

    renderPromptHistory();
    return { rightCol, renderPromptHistory };
}

/** Builds the plain-text cost/status box (strictly uses textContent so API errors can never inject HTML). */
function buildStatusBox() {
    const box = document.createElement('div');
    Object.assign(box.style, {
        fontSize: '10px', color: '#c4b5fd', padding: '4px 6px',
        background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.25)',
        borderRadius: '3px', display: 'flex', flexDirection: 'column',
        justifyContent: 'center', minHeight: '24px', width: '100%', boxSizing: 'border-box',
    });

    const setStatus = (title, detail = '', detailColor = '') => {
        box.replaceChildren();
        const titleEl = document.createElement('strong');
        titleEl.textContent = title;
        const titleRow = document.createElement('div');
        titleRow.appendChild(titleEl);
        box.appendChild(titleRow);
        if (!detail) return;
        const detailEl = document.createElement('div');
        Object.assign(detailEl.style, { fontSize: '9px', marginTop: '2px' });
        if (detailColor) detailEl.style.color = detailColor;
        detailEl.textContent = detail;
        box.appendChild(detailEl);
    };

    const setWarnTheme = (warn) => {
        Object.assign(box.style, warn
            ? { borderColor: 'rgba(239, 68, 68, 0.45)', background: 'rgba(239, 68, 68, 0.1)', color: '#f87171' }
            : { borderColor: 'rgba(139, 92, 246, 0.25)', background: 'rgba(139, 92, 246, 0.1)', color: '#c4b5fd' });
    };

    return { box, setStatus, setWarnTheme };
}

/** Pushes one or multiple generated raster images as overlay effects on the layer pipeline. */
function pushGeneratedOverlays(layer, imageUrls) {
    const list = Array.isArray(imageUrls) ? imageUrls.filter(Boolean) : [imageUrls].filter(Boolean);
    if (list.length === 0) return;
    const baseId = Date.now();
    // Insert in reverse so the first returned layer ends up at index 0 (top of stack).
    for (let i = list.length - 1; i >= 0; i--) {
        const newFx = {
            id: baseId + i,
            type: 'overlay',
            enabled: true,
            params: { image: list[i], u_opacity: 1.0, u_scale: 1.0, u_x: 0, u_y: 0, u_rotate: 0, u_flip_h: false, u_flip_v: false },
        };
        layer.glRenderer.pipeline.unshift(newFx);
        layer.glRenderer.loadOverlay(list[i], newFx.id);
    }
    if (typeof layer.glRenderer.syncActiveState === 'function') {
        layer.glRenderer.syncActiveState();
    }
    if (layer.ui.updateFxStack) layer.ui.updateFxStack();
}

/**
 * Builds the 5-tab Nano Banana 3 AI panel for a viewport layer.
 * @param {Object} ctx
 * @returns {{ aiSettingsRow: HTMLElement, abortAi: Function, refreshMaskStatus: Function }}
 */
function createAiSettingsPanel(ctx) {
    const { layer, layersContainer, geminiClient, t, tf, showNotification, preventShortcuts, api, maskActions = null } = ctx;

    const aiSettingsRow = document.createElement('div');
    layer.ui.aiSettingsRow = aiSettingsRow;
    Object.assign(aiSettingsRow.style, {
        display: 'none', flexDirection: 'row', gap: '10px',
        background: 'rgba(20, 20, 20, 0.96)', padding: '6px 8px', marginBottom: '2px',
        borderLeft: '2px solid #8b5cf6', marginLeft: '10px', borderRadius: '0 0 4px 4px',
        alignItems: 'stretch', width: 'calc(100% - 10px)', boxSizing: 'border-box',
    });
    layersContainer.insertBefore(aiSettingsRow, layersContainer.firstChild);

    let activeTab = 'standard';
    let lastGeneratedImage = null;
    let lastGeneratedMime = 'image/png';
    let lastGeneratedSvg = null;
    let currentAbortController = null;

    const leftCol = document.createElement('div');
    Object.assign(leftCol.style, { display: 'flex', flexDirection: 'column', gap: '5px', flex: '1', minWidth: '0' });

    const aiPrompt = document.createElement('textarea');
    aiPrompt.className = 'pcmc-input';
    Object.assign(aiPrompt.style, { width: '100%', height: '42px', resize: 'vertical', fontFamily: 'sans-serif', fontSize: '11px' });
    preventShortcuts(aiPrompt);

    let syncTabUi = () => {};
    let updateStatusPreview = () => {};

    const apiDrawer = buildApiSettingsDrawer({
        t, preventShortcuts, geminiClient, initialOpen: !geminiClient.apiKey,
        onKeyChanged: (ok) => tabHeader.setKeyStatus(ok),
        onChanged: () => {
            if (!isNanoBanana3(apiDrawer.modelSel.value) && activeTab !== 'standard') activeTab = 'standard';
            syncTabUi();
        },
    });

    const tabHeader = buildTabHeader({
        t, hasKey: Boolean(geminiClient.apiKey),
        onSelectTab: (id) => {
            if (!isNanoBanana3(apiDrawer.modelSel.value) && id !== 'standard') return;
            activeTab = id;
            syncTabUi();
        },
        onToggleSettings: () => {
            const open = apiDrawer.drawer.style.display === 'none';
            apiDrawer.drawer.style.display = open ? 'flex' : 'none';
        },
    });

    const getMaxRefs = () => {
        if (!isNanoBanana3(apiDrawer.modelSel.value)) return MAX_REFS_LEGACY;
        return activeTab === 'mask' ? MAX_REFS_MASK : MAX_REFS_RENDER;
    };

    const refs = buildReferencesStrip({ t, showNotification, getMaxRefs, onChanged: () => updateStatusPreview() });
    const maskCard = buildMaskControlCard({ layer, t, tf, maskActions, onChanged: () => updateStatusPreview() });
    const upscaleModeBar = buildUpscaleModeBar({ layer, api, t, tf, preventShortcuts, onChange: () => syncTabUi() });
    const upscaleChips = buildUpscaleSizeChips({ t, onSelect: () => { updateGenButtonLabel(); updateStatusPreview(); } });

    const applyChipPrompt = (txt) => { aiPrompt.value = txt; };
    const upscaleNotice = document.createElement('div');
    upscaleNotice.textContent = t('ai_upscale_no_prompt');
    Object.assign(upscaleNotice.style, {
        display: 'none', fontSize: '9px', color: '#9ca3af', padding: '4px 6px',
        background: 'rgba(255,255,255,0.03)', border: '1px solid #333', borderRadius: '3px',
    });
    const remasterPresetRow = buildPresetChipsRow([
        { label: t('ai_chip_up_cad'), prompt: 'Razor-sharp machined CAD edges, crisp bevels, precise fasteners, clean specular highlights.' },
        { label: t('ai_chip_up_mat'), prompt: 'Photorealistic micro-surface textures: anodized metal grain, matte polymer stippling, subtle wear.' },
        { label: t('ai_chip_up_clean'), prompt: 'Eliminate all blur, aliasing, and compression artifacts with clean studio clarity.' },
    ], applyChipPrompt);
    const layersPresetRow = buildPresetChipsRow([
        { label: t('ai_chip_lay_subj'), prompt: 'Decompose into 2 full-canvas transparent PNG layers: (1) background environment, (2) main 3D product with clean alpha.' },
        { label: t('ai_chip_lay_cad'), prompt: 'Decompose into 3 full-canvas transparent PNG layers: (1) base 3D CAD object, (2) specular highlights and reflections, (3) ground contact shadow.' },
        { label: t('ai_chip_lay_depth'), prompt: 'Decompose into 3 full-canvas transparent PNG layers: (1) background, (2) midground subject, (3) foreground elements.' },
    ], applyChipPrompt);
    const svgPresetRow = buildPresetChipsRow([
        { label: t('ai_chip_svg_line'), prompt: 'Convert this 3D CAD object into a crisp technical lineart SVG blueprint with clean stroke paths.' },
        { label: t('ai_chip_svg_icon'), prompt: 'Convert into a clean flat vector SVG icon/decal with minimal geometric shapes.' },
        { label: t('ai_chip_svg_sil'), prompt: 'Extract a sharp single-color vector SVG silhouette stencil of the main subject.' },
    ], applyChipPrompt);

    // Parameter selects with compact leading SVG icons (no verbose text prefixes)
    const sizeSel = createSelectEl([
        { val: '1K', txt: '1K' },
        { val: '2K', txt: '2K' },
        { val: '4K', txt: '4K' },
        { val: '8K', txt: '8K' },
    ], '1K', preventShortcuts);
    const aspectSel = createSelectEl([
        { val: 'auto', txt: t('ai_opt_auto') },
        { val: '1:1', txt: '1:1' },
        { val: '16:9', txt: '16:9' },
        { val: '9:16', txt: '9:16' },
        { val: '4:3', txt: '4:3' },
        { val: '3:4', txt: '3:4' },
    ], 'auto', preventShortcuts);
    const bgSel = createSelectEl([
        { val: 'auto', txt: t('ai_opt_auto') },
        { val: 'opaque', txt: t('ai_opt_bg_opaque') },
        { val: 'transparent', txt: t('ai_opt_bg_transparent') },
    ], 'auto', preventShortcuts);
    const thinkSel = createSelectEl([
        { val: 'minimal', txt: t('ai_think_minimal') },
        { val: 'high', txt: t('ai_think_high') },
    ], 'high', preventShortcuts);

    const sizeWrap = wrapSelectWithIcon(ICONS.size, sizeSel, t('ai_tip_size'));
    const aspectWrap = wrapSelectWithIcon(ICONS.aspect, aspectSel, t('ai_tip_aspect'));
    const bgWrap = wrapSelectWithIcon(ICONS.bg, bgSel, t('ai_tip_bg'));
    const thinkWrap = wrapSelectWithIcon(ICONS.think, thinkSel, t('ai_tip_thinking'));
    convertSelectSafe(sizeSel, aspectSel, bgSel, thinkSel);
    [sizeSel, aspectSel, bgSel, thinkSel].forEach((s) => s.addEventListener('change', () => updateStatusPreview()));

    const layersBadge = document.createElement('div');
    layersBadge.textContent = t('ai_layers_badge');
    Object.assign(layersBadge.style, {
        display: 'none', alignItems: 'center', fontSize: '9px', color: '#a78bfa',
        padding: '0 8px', border: '1px solid rgba(139, 92, 246, 0.35)',
        borderRadius: '3px', background: 'rgba(139, 92, 246, 0.1)', whiteSpace: 'nowrap',
    });

    const paramsRow = document.createElement('div');
    Object.assign(paramsRow.style, { display: 'flex', gap: '5px', width: '100%', flexWrap: 'wrap' });
    paramsRow.append(sizeWrap, aspectWrap, bgWrap, thinkWrap, layersBadge);

    const statusUi = buildStatusBox();
    const { rightCol, renderPromptHistory } = buildPromptHistoryColumn({ t, aiPrompt, api });

    const btnRow = document.createElement('div');
    Object.assign(btnRow.style, { display: 'flex', gap: '4px', marginTop: '2px' });

    const genBtn = document.createElement('button');
    genBtn.className = 'pcmc-btn pcmc-btn-primary';
    genBtn.style.flex = '1';

    const stopBtn = document.createElement('button');
    stopBtn.textContent = 'STOP';
    stopBtn.className = 'pcmc-btn';
    Object.assign(stopBtn.style, { flex: '1', background: '#dc2626', color: '#fff', fontWeight: 'bold', display: 'none' });

    const saveBtn = document.createElement('button');
    saveBtn.textContent = t('ai_save');
    saveBtn.className = 'pcmc-btn';
    saveBtn.style.width = '76px';
    saveBtn.disabled = true;
    saveBtn.onclick = () => {
        if (!lastGeneratedImage) return;
        const ext = lastGeneratedMime === 'image/jpeg' ? 'jpg' : (lastGeneratedMime === 'image/webp' ? 'webp' : 'png');
        triggerDownload(lastGeneratedImage, `nb3_${activeTab}_${Date.now()}.${ext}`);
    };

    let lastGeneratedSvgPath = null;

    const saveSvgBtn = document.createElement('button');
    saveSvgBtn.textContent = t('ai_save_svg');
    saveSvgBtn.className = 'pcmc-btn';
    Object.assign(saveSvgBtn.style, { width: '82px', display: 'none' });
    saveSvgBtn.disabled = true;
    saveSvgBtn.onclick = () => {
        if (!lastGeneratedSvg) return;
        const blob = new Blob([lastGeneratedSvg], { type: 'image/svg+xml;charset=utf-8' });
        triggerDownload(URL.createObjectURL(blob), `nb3_vector_${Date.now()}.svg`, true);
    };

    const openSvgFolderBtn = document.createElement('button');
    openSvgFolderBtn.className = 'pcmc-btn';
    openSvgFolderBtn.dataset.aiOpenSvgFolder = '1';
    openSvgFolderBtn.title = t('fx_open_folder');
    openSvgFolderBtn.innerHTML = ICONS.folder;
    Object.assign(openSvgFolderBtn.style, {
        width: '28px', padding: '0', display: 'none', flexShrink: '0',
        alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
    });
    openSvgFolderBtn.onclick = () => {
        const modApi = api || (typeof window !== 'undefined' ? window.__plasticity_mods_api : null);
        if (!modApi || !lastGeneratedSvgPath) return;
        try {
            const { shell } = modApi.require('electron');
            if (!shell) return;
            if (modApi.fs && modApi.fs.existsSync(lastGeneratedSvgPath)) {
                shell.showItemInFolder(lastGeneratedSvgPath);
            } else if (modApi.path) {
                shell.openPath(modApi.path.dirname(lastGeneratedSvgPath));
            }
        } catch (err) {
            console.error('[DualViewport] Failed to open SVG cache folder:', err);
        }
    };

    const getEffectiveSize = () => {
        if (activeTab === 'upscale') return upscaleChips.getSelected();
        if (activeTab === 'svg') return '1K';
        return sizeSel.value;
    };

    const updateGenButtonLabel = () => {
        if (activeTab === 'upscale') {
            const act = upscaleModeBar.getMode() === 'remaster' ? t('ai_act_remaster') : t('ai_act_upscale');
            genBtn.textContent = `${act} ${upscaleChips.getSelected()}`;
        } else if (activeTab === 'mask') genBtn.textContent = t('ai_act_mask');
        else if (activeTab === 'layers') genBtn.textContent = t('ai_act_layers');
        else if (activeTab === 'svg') genBtn.textContent = t('ai_act_svg');
        else genBtn.textContent = t('ai_act_render');
    };

    updateStatusPreview = () => {
        const model = apiDrawer.modelSel.value;
        const size = getEffectiveSize();
        const flatCost = estimateGeminiUpfrontCost(model, size);
        const balanceSummary = formatGeminiBalanceSummary(t, readGeminiSpendState());
        statusUi.box.title = t('ai_tip_gemini_budget');
        if (flatCost !== null) {
            const is8k = size === '8K';
            statusUi.setWarnTheme(is8k);
            const hint = is8k ? t('ai_nb3_warn_8k') : (activeTab === 'mask' ? t('ai_nb3_mask_hint') : '');
            const detail = [t('ai_prog_idle'), balanceSummary, hint].filter(Boolean).join(' | ');
            statusUi.setStatus(`${t('ai_nb3_est_title')} ${size}: ~$${flatCost.toFixed(3)}`, detail);
        } else {
            statusUi.setWarnTheme(false);
            statusUi.setStatus(t('ai_gemini_info'), [t('ai_prog_idle'), balanceSummary].filter(Boolean).join(' | '));
        }
    };

    syncTabUi = () => {
        const nb3 = isNanoBanana3(apiDrawer.modelSel.value);
        tabHeader.setActiveTabVisual(activeTab, nb3);

        const isUp = activeTab === 'upscale';
        const isRemaster = isUp && upscaleModeBar.getMode() === 'remaster';

        maskCard.card.style.display = activeTab === 'mask' ? 'flex' : 'none';
        if (activeTab === 'mask') maskCard.refresh();

        upscaleModeBar.row.style.display = isUp ? 'flex' : 'none';
        if (isUp) upscaleModeBar.refreshSource();
        upscaleChips.row.style.display = isUp ? 'flex' : 'none';
        upscaleNotice.style.display = (isUp && !isRemaster) ? 'block' : 'none';
        remasterPresetRow.style.display = isRemaster ? 'flex' : 'none';
        layersPresetRow.style.display = activeTab === 'layers' ? 'flex' : 'none';
        svgPresetRow.style.display = activeTab === 'svg' ? 'flex' : 'none';

        refs.container.style.display = (activeTab === 'standard' || activeTab === 'mask') ? 'flex' : 'none';
        refs.renderThumbnails();

        rightCol.style.display = (isUp && !isRemaster) ? 'none' : 'flex';
        aiPrompt.style.display = (isUp && !isRemaster) ? 'none' : 'block';
        aiPrompt.style.height = '42px';
        const placeholders = {
            standard: t('ai_ph_render'),
            mask: t('ai_ph_mask'),
            upscale: isRemaster ? t('ai_ph_remaster') : t('ai_ph_upscale'),
            layers: t('ai_ph_layers'),
            svg: t('ai_ph_svg'),
        };
        aiPrompt.placeholder = placeholders[activeTab] || t('ai_ph_render');

        // Per-tab parameter visibility
        sizeWrap.style.display = (activeTab === 'standard' || activeTab === 'mask' || activeTab === 'layers') ? 'flex' : 'none';
        aspectWrap.style.display = (activeTab === 'standard' || activeTab === 'layers' || activeTab === 'svg') ? 'flex' : 'none';
        bgWrap.style.display = (nb3 && (activeTab === 'standard' || activeTab === 'svg' || isRemaster)) ? 'flex' : 'none';
        thinkWrap.style.display = (activeTab === 'standard' || activeTab === 'mask' || activeTab === 'svg' || isRemaster) ? 'flex' : 'none';
        layersBadge.style.display = activeTab === 'layers' ? 'inline-flex' : 'none';
        paramsRow.style.display = (isUp && !isRemaster) ? 'none' : 'flex';

        saveSvgBtn.style.display = (activeTab === 'svg' || lastGeneratedSvg) ? 'inline-block' : 'none';
        openSvgFolderBtn.style.display = (lastGeneratedSvgPath && (activeTab === 'svg' || lastGeneratedSvg)) ? 'inline-flex' : 'none';
        updateGenButtonLabel();
        updateStatusPreview();
    };

    const abortAi = () => { if (currentAbortController) currentAbortController.abort(); };
    layer.abortAi = abortAi;

    stopBtn.onclick = () => {
        if (!currentAbortController) return;
        currentAbortController.abort();
        showNotification(t('ai_status_cancelled_user'), 'warning');
    };

    const setBusy = (busy) => {
        genBtn.style.display = busy ? 'none' : 'inline-block';
        stopBtn.style.display = busy ? 'inline-block' : 'none';
        if (!busy) currentAbortController = null;
    };

    /** Live elapsed-time progress tracker inside the Nano Banana status box. */
    let progressTimer = null;
    const stopProgress = () => {
        if (progressTimer) {
            clearInterval(progressTimer);
            progressTimer = null;
        }
    };
    const startProgress = (nb3, sizeLabel) => {
        stopProgress();
        const startedAt = Date.now();
        let currentStage = 'capture';
        let sentAt = 0;

        const renderProgress = () => {
            const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
            let effectiveStage = currentStage;
            if (currentStage === 'sending' && sentAt > 0 && (Date.now() - sentAt) >= 1500) {
                effectiveStage = 'waiting';
            }
            const stageKeys = {
                capture: 'ai_prog_capture',
                mask: 'ai_prog_mask',
                sending: 'ai_prog_sending',
                waiting: 'ai_prog_waiting',
                fallback: 'ai_prog_fallback',
                parsing: 'ai_prog_parsing',
            };
            const titleBase = nb3 ? `${t('ai_nb3_est_title')} (${sizeLabel})` : t('ai_gemini_info');
            statusUi.setWarnTheme(false);
            statusUi.setStatus(`${titleBase} • ${elapsedSec}s`, t(stageKeys[effectiveStage] || 'ai_prog_waiting'), '#93c5fd');
        };

        renderProgress();
        progressTimer = setInterval(renderProgress, 500);
        return (stage) => {
            currentStage = stage;
            if (stage === 'sending') sentAt = Date.now();
            renderProgress();
        };
    };

    const markResultReady = ({ images = [], image = null, mimeType = 'image/png', svgText = null }) => {
        const urls = images.length > 0 ? images.map((i) => i.dataUrl) : (image ? [image] : []);
        if (urls.length > 0) {
            lastGeneratedImage = urls[0];
            lastGeneratedMime = mimeType || 'image/png';
            saveBtn.disabled = false;
            saveBtn.style.color = '#fff';
            saveBtn.style.cursor = 'pointer';
            pushGeneratedOverlays(layer, urls);
        } else {
            lastGeneratedImage = null;
            saveBtn.disabled = true;
            saveBtn.style.color = '';
            saveBtn.style.cursor = '';
        }
        // Keep generated vector in memory and auto-persist it in Mods_data/Cache/DualViewport/
        if (svgText) {
            lastGeneratedSvg = svgText;
            const cachedPath = saveSvgToCache(svgText, api);
            if (cachedPath) {
                lastGeneratedSvgPath = cachedPath;
                openSvgFolderBtn.title = `${t('fx_open_folder')}: ${cachedPath}`;
            }
        }
        saveSvgBtn.disabled = !lastGeneratedSvg;
        saveSvgBtn.style.color = lastGeneratedSvg ? '#fff' : '';
        saveSvgBtn.style.cursor = lastGeneratedSvg ? 'pointer' : '';
        saveSvgBtn.style.display = (activeTab === 'svg' || lastGeneratedSvg) ? 'inline-block' : 'none';
        openSvgFolderBtn.style.display = (lastGeneratedSvgPath && (activeTab === 'svg' || lastGeneratedSvg)) ? 'inline-flex' : 'none';
        if (activeTab === 'upscale') upscaleModeBar.refreshSource();
    };

    const runGeneration = async (currentFrame, signal, setProgress) => {
        const model = apiDrawer.modelSel.value;
        const nb3 = isNanoBanana3(model);
        const isRemaster = activeTab === 'upscale' && upscaleModeBar.getMode() === 'remaster';
        const task = nb3 ? (isRemaster ? 'remaster' : activeTab) : 'standard';
        const effectiveSize = getEffectiveSize();

        let baseFrame = currentFrame;
        let maskImage = null;
        if (task === 'mask') {
            setProgress('mask');
            const pair = captureCleanMaskedPair(layer);
            if (!pair) { showNotification(t('ai_nb3_mask_missing'), 'error'); maskCard.refresh(); return; }
            if (pair.empty) { showNotification(t('ai_nb3_mask_empty'), 'error'); maskCard.refresh(); return; }
            baseFrame = pair.baseImage;
            maskImage = pair.maskImage;
        }

        const options = {
            model,
            image_size: effectiveSize,
            aspect_ratio: (task === 'upscale' || task === 'remaster' || task === 'mask') ? 'auto' : aspectSel.value,
            thinking_level: task === 'layers' ? 'high' : (task === 'upscale' ? '' : thinkSel.value),
            task,
            background: task === 'layers' ? 'transparent' : ((task === 'mask' || task === 'upscale') ? 'auto' : bgSel.value),
            maskImage,
            signal,
            onProgress: setProgress,
        };

        const includeRefs = (task === 'standard' || task === 'mask') && refs.refImages.length > 0;
        const frames = includeRefs ? [baseFrame, ...refs.refImages.slice(0, getMaxRefs())] : [baseFrame];
        const promptArg = task === 'upscale' ? '' : aiPrompt.value;
        const result = await geminiClient.generate(promptArg, frames, options);
        stopProgress();

        markResultReady(result);

        const imageCount = Math.max(1, result.images?.length || 1);
        const est = estimateGeminiCost(model, result.usageMetadata, { imageSize: effectiveSize, imageCount });
        const spendState = est && est.costUsd > 0 ? recordGeminiSpend(est.costUsd) : readGeminiSpendState();

        const parts = [];
        if (result.images && result.images.length > 1) parts.push(tf('ai_nb3_layers_added', { count: result.images.length }));
        if (result.svgText) parts.push(lastGeneratedSvgPath ? t('ai_nb3_svg_cached') : t('ai_nb3_svg_ready'));
        if (est) {
            const costLabel = est.isFlatEstimate
                ? `~-$${est.costUsd.toFixed(4)} (${effectiveSize})`
                : `-$${est.costUsd.toFixed(4)} (In ${est.promptTokens} | Out ${est.outputTokens}${est.thoughtTokens > 0 ? ` | Th ${est.thoughtTokens}` : ''})`;
            parts.push(costLabel);
        }
        const balanceSummary = formatGeminiBalanceSummary(t, spendState);
        if (balanceSummary) parts.push(balanceSummary);

        statusUi.setWarnTheme(false);
        statusUi.setStatus(
            nb3 ? 'Nano Banana 3' : t('ai_gemini_info'),
            parts.length > 0 ? parts.join(' | ') : t('ai_status_done'),
            '#a78bfa'
        );
    };

    genBtn.onclick = async () => {
        const isExactUpscale = activeTab === 'upscale' && upscaleModeBar.getMode() === 'exact';
        if (!isExactUpscale && aiPrompt.value.trim()) {
            addPromptToHistory(aiPrompt.value, api);
            renderPromptHistory();
        }
        if (!geminiClient.apiKey) {
            apiDrawer.drawer.style.display = 'flex';
            showNotification(t('ai_err_gemini_key'), 'error');
            return;
        }
        const nb3 = isNanoBanana3(apiDrawer.modelSel.value);
        const setProgress = startProgress(nb3, getEffectiveSize());

        // On Upscale/Remaster resolve user-chosen source (Auto native overlay, Live 3D viewport, Composite, or specific stack overlay).
        const currentFrame = activeTab === 'upscale'
            ? resolveUpscaleInputFrame(upscaleModeBar.getSource(), layer, api)
            : (layer.glRenderer ? layer.glRenderer.snapshot() : null);
        if (!currentFrame) {
            stopProgress();
            updateStatusPreview();
            showNotification(t('ai_err_ren'), 'error');
            return;
        }

        currentAbortController = new AbortController();
        setBusy(true);
        try {
            await runGeneration(currentFrame, currentAbortController.signal, setProgress);
        } catch (e) {
            stopProgress();
            const title = t('ai_gemini_info');
            if (e.name === 'AbortError') {
                statusUi.setStatus(title, t('ai_status_cancelled'), '#ef4444');
            } else {
                statusUi.setStatus(title, tf('ai_status_error', { msg: e.message }), '#ef4444');
                showNotification(t('ai_err_gemini') + e.message, 'error');
            }
        } finally {
            stopProgress();
            setBusy(false);
        }
    };

    btnRow.append(genBtn, stopBtn, saveBtn, saveSvgBtn, openSvgFolderBtn);
    leftCol.append(
        tabHeader.headerRow,
        apiDrawer.drawer,
        maskCard.card,
        upscaleModeBar.row,
        upscaleChips.row,
        upscaleNotice,
        remasterPresetRow,
        layersPresetRow,
        svgPresetRow,
        aiPrompt,
        refs.container,
        paramsRow,
        statusUi.box,
        btnRow
    );
    aiSettingsRow.append(leftCol, rightCol);
    syncTabUi();

    const refreshPanelSources = () => {
        maskCard.refresh();
        upscaleModeBar.refreshSource();
    };
    return { aiSettingsRow, abortAi, refreshMaskStatus: refreshPanelSources, refreshUpscaleSources: upscaleModeBar.refreshSource };
}

module.exports = { createAiSettingsPanel, pushGeneratedOverlays };
