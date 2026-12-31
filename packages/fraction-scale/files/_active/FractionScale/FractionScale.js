/**
 * Fraction Scale follows Plasticity's transient numeric readout.
 * The readout is the trigger; a backing input is used only when available.
 */
(() => {
    'use strict';

    if (window.__PCMC_FractionScale) return;
    window.__PCMC_FractionScale = true;

    const fractions = [
        ['0', 0, '0%'],
        ['1/8', 0.125, '12.5%'],
        ['1/4', 0.25, '25%'],
        ['1/3', 1 / 3, '33.33%'],
        ['3/8', 0.375, '37.5%'],
        ['1/2', 0.5, '50%'],
        ['5/8', 0.625, '62.5%'],
        ['2/3', 2 / 3, '66.66%'],
        ['3/4', 0.75, '75%'],
        ['7/8', 0.875, '87.5%'],
        ['1', 1, '100%']
    ];
    const root = document.createElement('div');
    const style = document.createElement('style');
    const modeBadge = document.createElement('div');
    let tooltip = null;
    let index = 5;
    let whole = 0;
    let mode = 'fraction';
    let modeIndex = 5;
    let hundredthsBase = 0.5;
    let selectedValue = 0.5;
    let shiftHeld = false;
    let wheelRemainder = 0;
    let lastKeyboardValue = '';
    let activated = false;
    let keyboardTarget = null;
    let resetTimer = null;
    let pendingFrame = null;
    let revealPending = false;

    style.textContent = `
        .pcmc-fraction-scale{position:fixed;z-index:2147483640;display:flex;gap:4px;
            pointer-events:none;transform:translateX(-50%);opacity:0;
            transition:opacity 180ms cubic-bezier(0.23,1,0.32,1)}
        .pcmc-fraction-scale[data-visible="true"]{opacity:1}
        .pcmc-fraction-scale[hidden]{display:none}
        .pcmc-fraction-cell{display:flex;flex-direction:column;gap:3px}
        .pcmc-fraction-value{box-sizing:border-box;flex:none}
        .pcmc-fraction-cell .pcmc-fraction-value:first-child,
        .pcmc-fraction-cell .pcmc-fraction-value:last-child{
            background:transparent!important;opacity:.58;font-size:.75em!important;height:16px!important}
        .pcmc-fraction-value:nth-child(2){position:relative}
        .pcmc-fraction-value:nth-child(2)::after{content:"";position:absolute;inset:-2px;
            border:2px solid currentColor;border-radius:inherit;opacity:0;
            transition:opacity 180ms cubic-bezier(0.77,0,0.175,1)}
        .pcmc-fraction-cell[aria-selected="true"] .pcmc-fraction-value:nth-child(2)::after{opacity:1}
        .pcmc-fraction-readout-gap{flex:none}
        .pcmc-fraction-mode{position:absolute;right:calc(100% + 8px);top:50%;
            transform:translateY(-50%);background:transparent;opacity:.7;
            white-space:nowrap;font-size:11px;line-height:1.2}
        @media (prefers-reduced-motion:reduce){
            .pcmc-fraction-scale{transition-duration:100ms}
            .pcmc-fraction-value:nth-child(2)::after{transition-duration:0ms}}
    `;
    root.className = 'pcmc-fraction-scale';
    root.hidden = true;
    modeBadge.className = 'pcmc-fraction-mode';

    /** Match the exact numeric readout structure provided by the user. */
    function findTooltip() {
        return [...document.querySelectorAll('div.bg-black-600.pointer-events-none.absolute.z-tooltip.inline-flex')].find(element =>
            element.style.getPropertyValue('--position-x') &&
            element.style.getPropertyValue('--position-y') &&
            element.parentElement?.classList.contains('w-full') &&
            element.parentElement?.classList.contains('h-full') &&
            element.getBoundingClientRect().height > 0 &&
            /^[+-]?\d/.test(element.textContent.trim())
        ) || null;
    }

    /** Dispatch one key through Plasticity's global numeric handler. */
    function sendKey(target, key, code, keyCode) {
        const options = { bubbles: true, cancelable: true, key, code, keyCode, which: keyCode };
        target.dispatchEvent(new KeyboardEvent('keydown', options));
        target.dispatchEvent(new KeyboardEvent('keyup', options));
    }

    /** Replace only the digits inserted by the previous wheel step. */
    function applyKeyboardValue(value) {
        if (!keyboardTarget?.isConnected) keyboardTarget = document.activeElement || document.body;
        const target = keyboardTarget;
        for (let count = 0; count < lastKeyboardValue.length; count++) {
            sendKey(target, 'Backspace', 'Backspace', 8);
        }
        const nextValue = value.toFixed(5).replace('.', ',');
        for (const key of nextValue) {
            const code = key === ',' ? 'Comma' : key === '-' ? 'Minus' : `Digit${key}`;
            const keyCode = key === ',' ? 188 : key === '-' ? 189 : Number(key) + 48;
            sendKey(target, key, code, keyCode);
        }
        lastKeyboardValue = nextValue;
    }

    /** Choose the requested precision from the held modifier keys. */
    function resolveMode(keys) {
        if (keys.ctrlKey && keys.altKey) return 'hundredths';
        if (keys.ctrlKey && keys.shiftKey) return 'oneTenths';
        return keys.ctrlKey ? 'tenths' : 'fraction';
    }

    /** Return the number represented by the current scale selection. */
    function selectedScaleValue() {
        if (mode === 'fraction') return whole + fractions[index][1];
        if (mode === 'hundredths') return hundredthsBase + modeIndex / 100;
        return (mode === 'oneTenths' ? 1 : 0) + modeIndex / 10;
    }

    /** Build fraction hints or decimal labels for the active scale. */
    function scaleEntries() {
        if (mode === 'fraction') return fractions.map(([label, value, percent]) =>
            [(whole + value).toFixed(5).replace('.', ','), label, percent.replace('.', ',')]);
        const hundredths = mode === 'hundredths';
        const start = hundredths ? hundredthsBase : mode === 'oneTenths' ? 1 : 0;
        const step = hundredths ? 0.01 : 0.1;
        const digits = hundredths ? 2 : 1;
        return Array.from({ length: hundredths ? 10 : 11 }, (_, position) =>
            ['', (start + position * step).toFixed(digits).replace('.', ','), '']);
    }

    /** Name the current scale without delaying keyboard mode changes. */
    function modeCaption() {
        if (mode === 'tenths') return 'Ctrl · десятые 0,0–1,0';
        if (mode === 'oneTenths') return 'Ctrl+Shift · десятые 1,0–2,0';
        if (mode === 'hundredths') {
            const start = hundredthsBase.toFixed(2).replace('.', ',');
            const end = (hundredthsBase + 0.09).toFixed(2).replace('.', ',');
            return `Ctrl+Alt · сотые ${start}–${end}`;
        }
        return shiftHeld ? 'Shift · целая часть ±1' : 'Дроби · колесо';
    }

    /** Match the new scale selection to the last applied value. */
    function alignSelection() {
        if (mode === 'fraction') {
            whole = Math.floor(selectedValue);
            if (whole > 0 && Math.abs(selectedValue - whole) < 1e-8) whole -= 1;
            index = fractions.reduce((best, entry, position) =>
                Math.abs(entry[1] - (selectedValue - whole)) <
                Math.abs(fractions[best][1] - (selectedValue - whole)) ? position : best, 0);
        } else if (mode === 'hundredths') {
            hundredthsBase = Math.floor((selectedValue + 1e-8) * 10) / 10;
            modeIndex = Math.max(0, Math.min(9, Math.round((selectedValue - hundredthsBase) * 100)));
        } else {
            const start = mode === 'oneTenths' ? 1 : 0;
            modeIndex = Math.max(0, Math.min(10, Math.round((selectedValue - start) * 10)));
        }
    }

    /** Preserve the current value while changing the visible scale. */
    function changeMode(nextMode, keys) {
        const wasShiftHeld = shiftHeld;
        shiftHeld = Boolean(keys.shiftKey);
        if (mode === nextMode) {
            if (wasShiftHeld !== shiftHeld) modeBadge.textContent = modeCaption();
            return;
        }
        mode = nextMode;
        alignSelection();
        render();
        if (activated) { syncReadoutStyle(); positionPicker(); }
    }

    /** Create one column using Plasticity's numeric readout classes. */
    function createCell() {
        const cell = document.createElement('div');
        cell.className = 'pcmc-fraction-cell';
        for (let row = 0; row < 3; row++) {
            const block = document.createElement('div');
            block.className = 'bg-black-600 inline-flex items-center justify-center whitespace-nowrap rounded font-normal text-black-300 h-6 px-2 pcmc-fraction-value';
            cell.append(block);
        }
        return cell;
    }

    /** Keep cells mounted so the selection can respond without text motion. */
    function render() {
        const entries = scaleEntries();
        let cells = [...root.querySelectorAll('.pcmc-fraction-cell')];
        if (cells.length !== entries.length) {
            cells = entries.map(createCell);
            const gap = document.createElement('div');
            gap.className = 'pcmc-fraction-readout-gap';
            root.replaceChildren(...cells.slice(0, 5), gap, ...cells.slice(5), modeBadge);
        }
        const selected = mode === 'fraction' ? index : modeIndex;
        cells.forEach((cell, position) => {
            cell.setAttribute('aria-selected', String(position === selected));
            [...cell.children].forEach((block, row) => { block.textContent = entries[position][row]; });
        });
        modeBadge.textContent = modeCaption();
    }

    /** Match every fraction block to the live theme of the center readout. */
    function syncReadoutStyle() {
        if (!tooltip) return;
        const theme = getComputedStyle(tooltip);
        const width = tooltip.getBoundingClientRect().width;
        root.querySelectorAll('.pcmc-fraction-value').forEach(block => {
            block.style.width = `${width}px`;
            block.style.height = theme.height;
            block.style.backgroundColor = theme.backgroundColor;
            block.style.color = theme.color;
            block.style.font = theme.font;
            block.style.borderRadius = theme.borderRadius;
        });
        root.querySelector('.pcmc-fraction-readout-gap').style.width = `${width}px`;
        modeBadge.style.color = theme.color;
        modeBadge.style.fontFamily = theme.fontFamily;
    }

    /** Keep the fraction picker next to Plasticity's moving readout. */
    function positionPicker() {
        if (!tooltip) return;
        const rect = tooltip.getBoundingClientRect();
        const gap = root.querySelector('.pcmc-fraction-readout-gap');
        const rootRect = root.getBoundingClientRect();
        const gapRect = gap.getBoundingClientRect();
        const gapCenter = gapRect.left - rootRect.left + gapRect.width / 2;
        const left = rect.left + rect.width / 2 - gapCenter + rootRect.width / 2;
        root.style.left = `${Math.max(rootRect.width / 2 + 8,
            Math.min(innerWidth - rootRect.width / 2 - 8, left))}px`;
        root.style.top = `${rect.top + rect.height / 2 - rootRect.height / 2}px`;
    }

    /** Clear session state after the readout has truly closed. */
    function resetSession() {
        resetTimer = null;
        wheelRemainder = 0;
        lastKeyboardValue = '';
        activated = false;
        keyboardTarget = null;
        whole = 0;
        mode = 'fraction';
        modeIndex = 5;
        hundredthsBase = 0.5;
        selectedValue = 0.5;
        shiftHeld = false;
        if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
        pendingFrame = null;
        revealPending = false;
        root.dataset.visible = 'false';
        root.hidden = true;
    }

    /** Fade the wheel-driven scale in without delaying the current value. */
    function showScale() {
        if (root.hidden) {
            root.hidden = false;
            revealPending = true;
            requestAnimationFrame(() => {
                revealPending = false;
                if (activated && tooltip?.isConnected) root.dataset.visible = 'true';
            });
            return;
        }
        if (!revealPending) root.dataset.visible = 'true';
    }

    /** Keep state through brief React readout replacements. */
    function refresh() {
        const nextTooltip = findTooltip();
        if (!nextTooltip) {
            tooltip = null;
            root.dataset.visible = 'false';
            if (resetTimer === null) resetTimer = setTimeout(resetSession, 250);
            return;
        }
        if (resetTimer !== null) clearTimeout(resetTimer);
        resetTimer = null;
        tooltip = nextTooltip;
        if (!activated) return;
        showScale();
        syncReadoutStyle();
        positionPicker();
    }

    /** Move through the active scale without leaving its defined range. */
    function advanceSelection(steps, keys) {
        if (mode === 'fraction' && keys.shiftKey) whole -= steps;
        else if (mode === 'fraction') index = Math.max(0, Math.min(10, index - steps));
        else modeIndex = Math.max(0, Math.min(mode === 'hundredths' ? 9 : 10, modeIndex - steps));
        selectedValue = selectedScaleValue();
    }

    /** Queue one replacement after all wheel events in this frame. */
    function queueValue() {
        if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
        pendingFrame = requestAnimationFrame(() => {
            pendingFrame = null;
            if (tooltip?.isConnected) applyKeyboardValue(selectedValue);
        });
    }

    /** Treat a mouse detent as one step and accumulate fine touchpad deltas. */
    function wheelSteps(event) {
        if (!event.deltaY) return 0;
        if (event.deltaMode !== 0 || Math.abs(event.deltaY) >= 80) {
            wheelRemainder = 0;
            return Math.sign(event.deltaY);
        }
        if (Math.sign(wheelRemainder) !== Math.sign(event.deltaY)) wheelRemainder = 0;
        wheelRemainder += event.deltaY;
        const steps = Math.trunc(wheelRemainder / 100);
        wheelRemainder -= steps * 100;
        return steps || 0;
    }

    /** Advance by wheel notches while the specified readout is visible. */
    function onWheel(event) {
        if (!tooltip?.isConnected || event.metaKey || (event.altKey && !event.ctrlKey)) return;
        if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(tooltip.textContent.trim())) return;
        event.preventDefault();
        changeMode(resolveMode(event), event);
        activated = true;
        showScale();
        syncReadoutStyle();
        positionPicker();
        const steps = wheelSteps(event);
        if (!steps) return;
        const previousValue = selectedValue;
        advanceSelection(steps, event);
        if (selectedValue === previousValue) return;
        render();
        syncReadoutStyle();
        positionPicker();
        queueValue();
    }

    /** Reconnect after React replaces the numeric readout. */
    function initialize() {
        document.head.append(style);
        document.body.append(root);
        render();
        new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true });
        window.addEventListener('wheel', onWheel, { capture: true, passive: false });
        window.addEventListener('keydown', event => {
            if (event.isTrusted && !['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
                lastKeyboardValue = '';
                keyboardTarget = null;
            }
            if (event.isTrusted && ['Shift', 'Control', 'Alt'].includes(event.key)) {
                wheelRemainder = 0;
                changeMode(resolveMode(event), event);
            }
        }, { capture: true });
        window.addEventListener('keyup', event => {
            if (event.isTrusted && ['Shift', 'Control', 'Alt'].includes(event.key)) {
                wheelRemainder = 0;
                changeMode(resolveMode(event), event);
            }
        }, { capture: true });
        window.addEventListener('resize', positionPicker);
        refresh();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize, { once: true });
    } else {
        initialize();
    }
})();
