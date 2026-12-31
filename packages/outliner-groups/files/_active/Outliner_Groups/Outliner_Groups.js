/**
 * Style Outliner: entry point. Loads #outliner/*.js, then the plugins from #outliner/modules.
 *
 * @data-map Storage/style_outliner.json      Colors and options of this mod.
 * @data-map Storage/outliner_presets.json    Sub-geometry presets of Edit Mode.
 * @data-map Storage/style_svg.json           Read only, belongs to Icon_Colorizer.
 * Modifier data goes through PCMC_Editor.modifiers when the editor mod is present.
 */
(function () {
    'use strict';

    const VERSION = '2.5.1';
    const INSTANCE_KEY = '__PCMC_OutlinerInstance';
    const CORE_MODULES = [
        'outliner_constants.js', 'outliner_storage.js', 'outliner_state.js', 'outliner_styles.js', 'outliner_tab_manager.js',
        'outliner_modifier_rules.js', 'outliner_module_system.js', 'outliner_presets.js', 'outliner_colorizer.js', 'outliner_edit_mode.js', 'outliner_settings_ui.js'
    ];
    const OBSERVED_CONTENT = { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'], characterData: true };
    const OBSERVED_PANEL = { childList: true, attributes: true, attributeFilter: ['style'] };

    const SLOW_DELAY_MS = 60;
    const SLOW_MAX_WAIT_MS = 250;
    // Another mod may answer every style write with its own. Past this limit the work goes to the delayed
    // update, because an endless exchange inside observers would freeze the window.
    const MAX_PASSES_PER_FRAME = 6;
    const GUARDIAN_MS = 1000;
    const BRIDGE_POLL_MS = 100;
    const BRIDGE_MAX_ATTEMPTS = 100;

    const api = window.__plasticity_mods_api;
    const MOD_DIR = typeof __dirname !== 'undefined' ? __dirname : '';

    if (!api?.fs || !api?.path) {
        console.error('[PCMC] [Outliner_Groups] Plasticity Mods API is missing, the mod is not started.');
        return;
    }

    // A repeated load replaces the previous instance instead of stacking on top of it.
    window[INSTANCE_KEY]?.destroy();

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    window.PCMC_Outliner = window.PCMC_Outliner || {};
    S.MOD_DIR = MOD_DIR;
    S.VERSION = VERSION;

    const abort = new AbortController();
    const { signal } = abort;
    let observer = null;
    let observedWrapper = null;
    let observedPanel = null;
    let slowTimer = null;
    let slowRequestedAt = 0;
    let passesThisFrame = 0;
    let guardianTimer = null;

    /** One failing step must not stop the others or the observer. */
    function runSafely(label, step) {
        try {
            step();
        } catch (e) {
            console.error(`[PCMC] [Outliner_Groups] ${label}:`, e);
        }
    }

    // ---------- Loading ----------

    function loadScript(file) {
        if (!api.fs.existsSync(file)) {
            console.warn(`[PCMC] [Outliner_Groups] File not found: ${file}`);
            return;
        }
        runSafely(`Failed to load ${file}`, () => api.require(file));
    }

    function loadAll() {
        CORE_MODULES.forEach((name) => loadScript(api.path.join(MOD_DIR, '#outliner', name)));
        const pluginsDir = api.path.join(MOD_DIR, '#outliner', 'modules');
        if (!api.fs.existsSync(pluginsDir)) return;
        runSafely('Failed to read plugins', () => api.fs.readdirSync(pluginsDir)
            .filter((name) => name.endsWith('.js'))
            .forEach((name) => loadScript(api.path.join(pluginsDir, name))));
    }

    // ---------- Updates ----------

    /** Everything visible on a tab switch. Runs inside the observer, so the browser never paints the bare tab. */
    function runFastUpdate() {
        runSafely('Colors', () => S.applyOutlinerLook());
        runSafely('Tabs', () => {
            S.TabManager.updateTabsUI();
            S.TabManager.restoreActiveTab();
        });
        runSafely('Header buttons', () => S.injectUIButton());
        // Drops the records of our own writes. This code is synchronous, so nobody else's are in the queue.
        observer?.takeRecords();
    }

    function runSlowUpdate() {
        clearTimeout(slowTimer);
        slowTimer = null;
        slowRequestedAt = 0;
        attachObserver();
        runFastUpdate();
        runSafely('Modifier rows', () => S.updateModifierRows());
        runSafely('Settings window', () => S.refreshSettingsPanel());
        observer?.takeRecords();
    }

    /** Delayed update with an upper limit, so constant DOM changes cannot postpone it forever. */
    function scheduleSlowUpdate() {
        const now = performance.now();
        if (!slowRequestedAt) slowRequestedAt = now;
        clearTimeout(slowTimer);
        slowTimer = setTimeout(runSlowUpdate, Math.max(0, Math.min(SLOW_DELAY_MS, slowRequestedAt + SLOW_MAX_WAIT_MS - now)));
    }

    function onMutations() {
        scheduleSlowUpdate();
        if (passesThisFrame === 0) requestAnimationFrame(() => { passesThisFrame = 0; });
        if (++passesThisFrame > MAX_PASSES_PER_FRAME) return;
        attachObserver();
        runFastUpdate();
    }

    // ---------- Observer ----------

    /** Follows the open tab. React may replace the whole panel, so the target is checked on every update. */
    function attachObserver() {
        const container = S.findOutlinerContainer();
        const wrapper = container?.closest('.contain-size') || container?.parentElement;
        if (!wrapper) return;
        if (wrapper === observedWrapper && wrapper.parentElement === observedPanel) return;

        observer?.disconnect();
        observer = observer || new MutationObserver(onMutations);
        observedWrapper = wrapper;
        observedPanel = wrapper.parentElement;
        observer.observe(wrapper, OBSERVED_CONTENT);
        // The panel itself: its style is reset by React and Floating_Outliner, and the wrapper is replaced in it.
        if (observedPanel) observer.observe(observedPanel, OBSERVED_PANEL);
    }

    /** Catches what the observer cannot see: a panel replaced together with its parent. */
    function checkPanel() {
        const container = S.findOutlinerContainer();
        if (!container) return;
        const hasButtons = document.getElementById('colorizer-settings-btn')
            && document.getElementById('pcmc-global-modifiers-btn')
            && document.getElementById('outliner-edit-mode-btn-0');
        if (!hasButtons || !observedWrapper?.isConnected || !observedWrapper.contains(container)) runSlowUpdate();
    }

    // ---------- Subscriptions ----------

    function onNativeTabClick(e) {
        if (!e.target.closest?.('button[value="outliner"], button[value="materials"], button[value="assets"]')) return;
        S.TabManager.deactivateCustomTabs();
        // React renders the new tab before the next frame, even if it replaces the observed nodes.
        requestAnimationFrame(() => {
            if (!signal.aborted) runSlowUpdate();
        });
    }

    function onSelectionChanged() {
        if (signal.aborted) return;
        S.scheduleEditModeUpdate?.();
        // The signal may come before the selection itself is updated.
        requestAnimationFrame(() => runSafely('Selection in the settings window', () => S.refreshSettingsPanel()));
    }

    function onStructureChanged() {
        if (signal.aborted) return;
        S.invalidateBodyIndex();
        S.scheduleEditModeUpdate?.();
        S.ModifierStackManager?.syncAllGroupInheritance?.();
        S.ModifierStackManager?.refreshGroupButtons?.();
        scheduleSlowUpdate();
    }

    function subscribeToBridge(attempt = 0) {
        if (signal.aborted) return;
        const Bridge = window.PCMC_Editor;
        if (!Bridge?._editor) {
            if (attempt < BRIDGE_MAX_ATTEMPTS) setTimeout(() => subscribeToBridge(attempt + 1), BRIDGE_POLL_MS);
            return;
        }
        Bridge.onSelectionChanged?.(onSelectionChanged);
        Bridge.onCommandEnded?.(() => setTimeout(onStructureChanged, 50));
        Bridge.onHistoryChanged?.(onStructureChanged);
        Bridge.onDatabaseChanged?.(onStructureChanged);
        // Bodies may have appeared before the subscription.
        scheduleSlowUpdate();
    }

    function onSvgSettingsChanged() {
        S.importColorsFromSVG();
        S.updateAllOutlinerColors();
        S.populateSettingsPanel();
    }

    function destroy() {
        abort.abort();
        observer?.disconnect();
        clearTimeout(slowTimer);
        clearInterval(guardianTimer);
    }

    function initialize() {
        runSafely('Settings', () => S.loadSettings());
        runSafely('Style_SVG colors', () => S.importColorsFromSVG());
        runSafely('Settings window', () => S.createSettingsPanel(signal));
        runSafely('Gradient filters', () => S.injectGradientFilters());
        runSafely('Static styles', () => S.injectStaticStyles());

        window.addEventListener('pcmc-svg-settings-changed', onSvgSettingsChanged, { signal });
        document.addEventListener('click', onNativeTabClick, { capture: true, signal });
        subscribeToBridge();

        runSlowUpdate();
        guardianTimer = setInterval(checkPanel, GUARDIAN_MS);
        S.STATE.isInitialized = true;
        console.log(`%c[PCMC] %cOutliner_Groups ${VERSION} initialized.`, 'color: #ffd400; font-weight: bold;', 'color: white;');
    }

    loadAll();
    window[INSTANCE_KEY] = { destroy };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { signal });
    else initialize();
})();
