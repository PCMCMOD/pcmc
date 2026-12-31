// #outliner/outliner_colorizer.js
// Panel background, row colors and modifier hooks.
// Colors are cheap and run before paint; modifier hooks touch the document and run debounced.
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};

    const NATIVE_BG_CLASSES = ['bg-black-900', 'bg-black-800', 'bg-black-950', 'bg-black-800-alpha', 'bg-black-900-alpha'];
    const FOLDER_PATHS = ['M8 10.3672', 'M10.5703 8.17969', 'M3.22461 13.2305', 'M6.63281 8', 'M6 9l6 6-6 6'];
    const DIMMED_TEXT_CLASS = /text-(black|gray)-(300|400|500|600)/;
    const ROOT_CATEGORIES = {
        'solids': 'solid', 'твердые тела': 'solid', 'cuerpos': 'solid',
        'sheets': 'sheet', 'листы': 'sheet', 'superficies': 'sheet',
        'curves': 'curve', 'кривые': 'curve', 'curvas': 'curve',
        'images': 'image', 'изображения': 'image',
        'instances': 'instances', 'экземпляры': 'instances'
    };
    const CATEGORIES_WITHOUT_MODIFIERS = ['curve', 'image', 'instances'];
    const MODEL_TYPES = {
        SolidBody: 'solid', Solid: 'solid', SheetBody: 'sheet', Sheet: 'sheet',
        WireBody: 'curve', Wire: 'curve', Curve: 'curve'
    };
    const TYPE_NAMES = { solid: 'Solid', sheet: 'Sheet', curve: 'Curve' };
    const DEFAULT_NAMES = { solid: ['Solid', 'Тело'], sheet: ['Sheet', 'Лист'], curve: ['Curve', 'Кривая'] };
    // Following these leads out of the row, to other rows and their objects.
    const FOREIGN_KEYS = new Set(['return', 'sibling', 'alternate', 'stateNode', 'parentNode', '_owner', '_debugOwner', '__']);

    // ---------- Colors ----------

    /**
     * Finds the color for an object name: the user's own color first, then the longest matching keyword.
     * The longest one is taken so that "Polyline" does not fall under "Line".
     * With auto colors off, an object without its own color keeps the native look.
     * @param {boolean} allowAuto False for user groups: their names are free text, so a keyword there means nothing.
     */
    function resolveItemColor(name, allowAuto = true, objectKey = null) {
        const { colors, options } = S.STATE.settings;
        // An object whose name repeats keeps its color under its own key, see getObjectColorKey.
        if (objectKey && typeof colors[objectKey] === 'string') return { color: colors[objectKey], keyword: null };
        if (Object.hasOwn(colors, name) && typeof colors[name] === 'string') return { color: colors[name], keyword: null };
        if (!allowAuto || !options.autoColoringEnabled) return { color: null, keyword: null };

        const lowerName = name.toLowerCase();
        const keyword = Object.keys(S.AUTO_COLOR_RULES)
            .filter((key) => lowerName.includes(key.toLowerCase()))
            .reduce((best, key) => (best === null || key.length > best.length ? key : best), null);
        return { color: keyword ? S.AUTO_COLOR_RULES[keyword] : null, keyword };
    }

    /**
     * Color key of the object shown in an outliner row, or null while the row is not bound yet.
     * Used for names shared by several objects, where a color saved by name would paint them all.
     */
    function getObjectColorKey(element) {
        const info = element?.__pcmcModInfo;
        if (info?.isGroup) return info.id ? `${S.getDocKey()}:group:${info.id}` : null;
        return info?.dbKey ? `${S.getDocKey()}:body:${info.dbKey}` : null;
    }

    const hasObjectColors = () => {
        const prefix = `${S.getDocKey()}:`;
        return Object.keys(S.STATE.settings.colors).some((key) => key.startsWith(prefix));
    };

    /** Of all folders only the root categories (Solids, Sheets, Curves...) take automatic colors. */
    const canAutoColor = (isFolder, level, category) => !isFolder || (level === 0 && !!category);

    function paintIcon(icon, color, keyword, isDimmed) {
        if (!icon) return;
        const isGradient = !!color && color.includes('gradient');
        S.safeSetStyle(icon, 'color', color && !isGradient ? color : '', 'important');
        S.safeSetStyle(icon, 'filter', isGradient && keyword ? `url(#icon-gradient-filter-${keyword})` : (color ? 'none' : ''));
        S.safeSetStyle(icon, 'opacity', color && isDimmed ? '0.5' : '', 'important');
    }

    function paintText(text, color, isDimmed) {
        const isGradient = !!color && color.includes('gradient');
        S.safeSetStyle(text, 'color', isGradient ? 'transparent' : (color || ''), 'important');
        S.safeSetStyle(text, 'background-image', isGradient ? color : '');
        S.safeSetStyle(text, '-webkit-background-clip', isGradient ? 'text' : '');
        S.safeSetStyle(text, 'opacity', color && isDimmed ? '0.5' : '', 'important');
    }

    // ---------- Panel ----------

    function setBackdrop(element, value) {
        S.safeSetStyle(element, 'backdrop-filter', value, 'important');
        S.safeSetStyle(element, '-webkit-backdrop-filter', value, 'important');
    }

    function clearPanelLook(element) {
        S.safeSetStyle(element, 'background-color', 'transparent', 'important');
        setBackdrop(element, 'none');
        S.safeSetStyle(element, 'border', 'none', 'important');
    }

    function hexToRgb(hex) {
        const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return match ? match.slice(1).map((part) => parseInt(part, 16)).join(' ') : '68 68 68';
    }

    function applyCustomBackground(panel, options) {
        const borderOpacity = options.borderOpacity / 100;
        S.safeSetStyle(panel, 'background-color', `rgb(var(--neutral-800-rgb, 20 20 20) / ${options.bgOpacity / 100})`, 'important');
        setBackdrop(panel, `blur(${options.bgBlur}px)`);
        S.safeSetStyle(panel, 'border-radius', 'var(--pcmc-radius, 8px)', 'important');
        S.safeSetStyle(panel, 'border', borderOpacity > 0 ? `1px solid rgb(${hexToRgb(options.borderColor)} / ${borderOpacity})` : '', 'important');
    }

    function applyThemeBackground(panel, isMoved) {
        S.safeSetStyle(panel, 'background-color', isMoved ? 'rgb(var(--neutral-800-rgb) / var(--pcmc-neutral-800-opacity, 1))' : '', 'important');
        setBackdrop(panel, isMoved ? 'blur(var(--pcmc-blur, 10px))' : '');
        S.safeSetStyle(panel, 'border-radius', isMoved ? 'var(--pcmc-radius, 8px)' : '', 'important');
        S.safeSetStyle(panel, 'border', '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))', 'important');
    }

    // classList writes the attribute even when nothing changes, which would wake other observers.
    function setClass(element, name, isOn) {
        if (element.classList.contains(name) !== isOn) element.classList.toggle(name, isOn);
    }

    const dropNativeBg = (element) => NATIVE_BG_CLASSES.forEach((name) => setClass(element, name, false));

    function prepareNativeWrapper(wrapper, hasCustomBg) {
        setClass(wrapper, 'bg-black-900', false);
        setClass(wrapper, 'contain-style', true);
        setClass(wrapper, 'bg-black-800-alpha', !hasCustomBg);
    }

    /** Styles the panel around the active list. Floating_Outliner's panel is recognised by its inline style. */
    function stylePanel(container) {
        const { options } = S.STATE.settings;
        const nativeWrapper = container.closest('.contain-size');
        const candidate = container.parentElement?.parentElement;
        const isMoved = !!candidate && candidate.style.position === 'absolute' && candidate.style.zIndex === '50';
        const panel = isMoved ? candidate : (nativeWrapper || container);

        if (panel !== container) clearPanelLook(container);
        if (isMoved && nativeWrapper) clearPanelLook(nativeWrapper);
        if (!isMoved && nativeWrapper) prepareNativeWrapper(nativeWrapper, options.overrideBg);
        setClass(panel, 'rounded-lg', true);

        if (options.overrideBg) applyCustomBackground(panel, options);
        else applyThemeBackground(panel, isMoved);

        container.querySelectorAll('.relative.overflow-y-scroll, .custom-scrollbar, .overflow-auto')
            .forEach((list) => S.safeSetStyle(list, 'background-color', 'transparent', 'important'));
        applyStickyHeaderStyles(container, options);
    }

    // ---------- Sticky header ----------

    function showStickyParent(parent, options) {
        const opacity = `${options.stickyBgOpacity / 100}`;
        dropNativeBg(parent);
        setClass(parent, 'rounded-lg', true);
        S.safeSetStyle(parent, 'background-color', `rgb(var(--neutral-800-rgb, 20 20 20) / ${opacity})`, 'important');
        ['--tw-bg-opacity', '--pcmc-neutral-900-opacity', '--pcmc-bg-opacity']
            .forEach((name) => S.safeSetStyle(parent, name, opacity, 'important'));
        setBackdrop(parent, `blur(${options.stickyBgBlur}px)`);
        S.safeSetStyle(parent, 'border-radius', '0.5rem', 'important');
        S.safeSetStyle(parent, 'border', '1px solid rgb(var(--neutral-800-rgb, 20 20 20) / 0.35)', 'important');
        S.safeSetStyle(parent, 'box-shadow', 'none', 'important');
        S.safeSetStyle(parent, 'margin-bottom', '4px', 'important');
    }

    function hideStickyParent(parent) {
        clearPanelLook(parent);
        S.safeSetStyle(parent, 'border-radius', '');
        S.safeSetStyle(parent, 'box-shadow', 'none', 'important');
        S.safeSetStyle(parent, 'margin-bottom', '');
    }

    function applyStickyHeaderStyles(container, options) {
        if (!container) return;
        const isEnabled = options.stickyHeader !== false;
        const parents = new Set(container.querySelectorAll('.relative.pointer-events-none.overflow-hidden'));
        const rows = container.querySelectorAll('.pointer-events-auto.absolute.bg-black-900, .pointer-events-auto.absolute[style*="top:"]');
        rows.forEach((row) => { if (row.parentElement) parents.add(row.parentElement); });

        parents.forEach((parent) => {
            const isEmpty = !parent.querySelector('.pointer-events-auto.absolute') || parseFloat(parent.style.height) === 0;
            if (isEnabled && !isEmpty) showStickyParent(parent, options);
            else hideStickyParent(parent);
        });
        rows.forEach((row) => {
            dropNativeBg(row);
            if (isEnabled) setClass(row, 'rounded-lg', true);
            S.safeSetStyle(row, 'background-color', 'transparent', 'important');
        });
    }

    // ---------- Rows ----------

    const isFolderRow = (row) => Array.from(row.getElementsByTagName('path')).some((path) => {
        const d = path.getAttribute('d') || '';
        return FOLDER_PATHS.some((part) => d.includes(part));
    });

    // Plasticity puts all guides of a row into one container, so the guides are counted, not their containers.
    const getRowLevel = (row) => row.querySelectorAll(S.SELECTORS.INDENTATION_GUIDE).length;

    /** Reads the visible rows once, with the category inherited from the parent folder. */
    function readRows(container) {
        const categories = [];
        const rows = [];
        container.querySelectorAll(S.SELECTORS.OUTLINER_ROW).forEach((element) => {
            const text = element.querySelector(S.SELECTORS.ITEM_NAME);
            if (!text) return;
            const name = text.textContent.trim();
            const level = getRowLevel(element);
            const isFolder = isFolderRow(element);
            let category = level > 0 ? (categories[level - 1] ?? null) : null;
            if (isFolder) {
                const ownCategory = Object.hasOwn(ROOT_CATEGORIES, name.toLowerCase()) ? ROOT_CATEGORIES[name.toLowerCase()] : null;
                // Plasticity repeats the categories inside every group.
                category = ownCategory || (level === 0 ? null : category);
                categories[level] = category;
            }
            const isSticky = !!element.closest('.pointer-events-none.overflow-hidden');
            rows.push({ element, text, name, level, isFolder, category, isSticky });
        });
        return rows;
    }

    function isStateIconShown(actions, selector) {
        const icon = actions?.querySelector(selector);
        return !!icon && !icon.parentElement?.classList.contains('invisible')
            && !icon.parentElement?.parentElement?.classList.contains('invisible');
    }

    /** Plasticity marks a selected row only by the brighter text. */
    const isRowSelected = (text) => /text-(black-100|white)/.test(text.className) || !DIMMED_TEXT_CLASS.test(text.className);

    function colorRows(rows) {
        const folderStates = [];
        rows.forEach(({ element, text, name, level, isFolder, category }) => {
            const actions = element.querySelector(S.SELECTORS.ACTIONS_CONTAINER);
            const parent = (level > 0 && folderStates[level - 1]) || { isHidden: false, isDisabled: false };
            const isHidden = parent.isHidden || isStateIconShown(actions, S.SELECTORS.EYE_ICON);
            const isDisabled = parent.isDisabled || isStateIconShown(actions, S.SELECTORS.LAMP_ICON);
            if (isFolder) folderStates[level] = { isHidden, isDisabled };

            const { color, keyword } = isRowSelected(text)
                ? { color: null, keyword: null }
                : resolveItemColor(name, canAutoColor(isFolder, level, category), getObjectColorKey(element));
            const icon = element.querySelector(S.SELECTORS.ICON_DIV);
            const hasNativeColor = isFolder && /text-(accent-|supporting)/.test(icon?.getAttribute('class') || '');

            paintIcon(icon, hasNativeColor ? null : color, keyword, isDisabled);
            paintText(text, S.STATE.settings.options.colorText ? color : null, isHidden);
            element.__pcmcColored = true;
        });
    }

    /** A row that moved to another tab keeps its node, so colors and buttons left on it are removed. */
    function cleanForeignRows() {
        document.querySelectorAll('.plasticity-assets, .plasticity-materials').forEach((container) => {
            container.querySelectorAll('.pcmc-outliner-mod-btn').forEach((button) => button.remove());
            container.querySelectorAll(S.SELECTORS.OUTLINER_ROW).forEach((row) => {
                if (!row.__pcmcColored) return;
                row.__pcmcColored = false;
                row.__pcmcModKey = null;
                paintIcon(row.querySelector(S.SELECTORS.ICON_DIV), null, null, false);
                const text = row.querySelector(S.SELECTORS.ITEM_NAME);
                if (text) paintText(text, null, false);
            });
        });
    }

    // ---------- Body index ----------

    let bodyIndex = null;
    let indexedBodyCount = -1;
    let indexedDocKey = '';

    /** Names, versions and bodies change without the body count changing, so history events drop the index. */
    function invalidateBodyIndex() {
        bodyIndex = null;
    }

    function describeBody(body, Bridge) {
        const view = body?.view;
        if (!view) return null;
        const type = MODEL_TYPES[body.model?.constructor?.name || view.constructor?.name];
        const dbKey = Bridge.nodes?.item2key ? Bridge.nodes.item2key(view) : (view.userData?.dbKey || null);
        if (!type || !dbKey) return null;
        return { b: body, view, dbKey, versionId: view.userData?.versionId, type, cname: TYPE_NAMES[type] };
    }

    /**
     * Maps row names to bodies. Earlier passes win: the real name, then the node number, then the version number.
     * A later pass must never replace an entry, or "Solid 5" could point to a body whose version is 5.
     */
    function buildBodyIndex(Bridge) {
        const index = new Map();
        const bodies = (Bridge?.getAllBodies?.() || []).map((body) => describeBody(body, Bridge)).filter(Boolean);
        const add = (name, data) => {
            const key = name.trim().toLowerCase();
            if (key && !index.has(key)) index.set(key, data);
        };
        const addDefaults = (group, types, getNumber) => group.forEach((data) => {
            const number = getNumber(data);
            if (!(number > 0)) return;
            types(data).forEach((type) => DEFAULT_NAMES[type].forEach((label) => add(`${label} ${number}`, data)));
        });
        const ownType = (data) => [data.type];
        const anyType = () => Object.keys(DEFAULT_NAMES);
        const nodeNumber = (data) => Math.floor(data.dbKey / 256);

        const versionNumber = (data) => data.versionId;
        const getOwnName = (data) => Bridge.nodes?.getName?.(data.dbKey) || '';

        bodies.forEach((data) => add(getOwnName(data), data));
        index.bodies = bodies.map((data) => ({ data, name: getOwnName(data).trim().toLowerCase() }));
        index.groups = listGroups(Bridge);
        // A named body is shown under its name, so it takes "Solid N" only if no unnamed body needs it.
        [bodies.filter((data) => !getOwnName(data)), bodies.filter(getOwnName)].forEach((group) => {
            [ownType, anyType].forEach((types) => {
                addDefaults(group, types, nodeNumber);
                addDefaults(group, types, versionNumber);
            });
        });
        return index;
    }

    /** Every group of the document with its parent, or null when the editor gives no tree. */
    function listGroups(Bridge) {
        if (typeof Bridge?.groups?.getChildren !== 'function') return null;
        const groups = [];
        const queue = [0];
        const seen = new Set(queue);
        while (queue.length > 0) {
            const parentId = queue.shift();
            (Bridge.groups.getChildren(parentId) || []).forEach((key) => {
                const id = key / 256;
                if (!(id > 0) || !Number.isInteger(id) || seen.has(id)) return;
                seen.add(id);
                groups.push({ id, parentId, name: (Bridge.getFolderName?.(id) || '').trim().toLowerCase() });
                queue.push(id);
            });
        }
        return groups;
    }

    /**
     * Picks the object of a row among those with the same name. Names repeat after imports, so the row's parent
     * decides, then the order under that parent. The order is known only while the parent row itself is in the list.
     */
    function pickSameName(candidates, scope, row) {
        if (candidates.length < 2) return candidates[0] || null;
        if (!scope) return null;
        const siblings = candidates.filter((item) => item.parentId === scope.id);
        if (siblings.length < 2) return siblings[0] || null;
        if (!scope.isFromStart) return null;
        const key = `${row.isFolder}:${row.category}:${row.name}`;
        const position = scope.seen.get(key) || 0;
        scope.seen.set(key, position + 1);
        return siblings[position] || null;
    }

    /** Adds groupId to folder rows and the scope (the group they lie in) to all rows. */
    function bindRowsToTree(rows, index) {
        if (!index.groups) return;
        const scopes = [];
        rows.forEach((row) => {
            scopes.length = Math.min(scopes.length, row.level);
            const parent = row.level === 0 ? { id: 0, isFromStart: true, seen: new Map() } : scopes[row.level - 1];
            row.scope = parent;
            if (!row.isFolder) return;
            const group = pickSameName(index.groups.filter((item) => item.name === row.name.toLowerCase()), parent, row);
            row.groupId = group?.id ?? null;
            // "Sheets" or "Scene" is not a group, its content belongs to the group above it.
            scopes[row.level] = group ? { id: group.id, isFromStart: !row.isSticky, seen: new Map() } : parent;
        });
    }

    function getBodyIndex() {
        const Bridge = window.PCMC_Editor;
        const docKey = S.getDocKey();
        const count = Bridge?.getBodyCount?.() ?? Bridge?.getAllBodies?.().length ?? 0;
        if (!bodyIndex || count !== indexedBodyCount || docKey !== indexedDocKey) {
            bodyIndex = buildBodyIndex(Bridge);
            indexedBodyCount = count;
            indexedDocKey = docKey;
        }
        return bodyIndex;
    }

    // ---------- Fallback: body from the row's framework data ----------

    function findObject3D(value, depth, visited) {
        if (!value || typeof value !== 'object' || depth > 8 || value.nodeType || visited.has(value)) return null;
        visited.add(value);
        if (value.isObject3D) return value;
        if (value.object?.isObject3D) return value.object;
        if (value.view && (value.view.isObject3D || value.view.userData?.versionId !== undefined)) return value.view;
        for (const key in value) {
            if (FOREIGN_KEYS.has(key)) continue;
            try {
                const found = findObject3D(value[key], depth + 1, visited);
                if (found) return found;
            } catch (e) { /* Some getters throw, the rest of the object is still worth checking. */ }
        }
        return null;
    }

    function getViewObjFromRow(row) {
        for (const element of [row, ...row.children]) {
            for (const key in element) {
                if (key.startsWith('__') && !key.startsWith('__pcmc') && element[key]) return findObject3D(element[key], 0, new WeakSet());
            }
        }
        return null;
    }

    function resolveBodyFromRow(row, category) {
        const view = getViewObjFromRow(row);
        if (!view?.userData) return null;
        const Bridge = window.PCMC_Editor;
        const versionId = view.userData.versionId;
        const dbKey = Bridge?.nodes?.item2key ? Bridge.nodes.item2key(view) : (view.userData.dbKey || null);
        const model = versionId ? Bridge?.lookupItem?.(versionId)?.model?.constructor?.name : null;
        const type = MODEL_TYPES[model] || (TYPE_NAMES[category] ? category : null);
        return type && dbKey ? { view, dbKey, versionId, type, cname: TYPE_NAMES[type] } : null;
    }

    // ---------- Modifier hooks ----------

    function resolveBody(row, index) {
        const name = row.name.toLowerCase();
        const sameName = index.bodies.filter((item) => item.name === name);
        if (sameName.length > 1) {
            const getParentId = window.PCMC_Editor?.groups?.getParentId;
            if (!getParentId) return sameName[0].data;
            const candidates = sameName
                .filter(({ data }) => !TYPE_NAMES[row.category] || data.type === row.category)
                .map(({ data }) => ({ data, parentId: window.PCMC_Editor.groups.getParentId(data.dbKey) || 0 }));
            return pickSameName(candidates, row.scope, row)?.data || null;
        }
        const known = index.get(name);
        if (known) return known;
        const { element } = row;
        // The search through framework data is slow, so a miss is remembered until the name or the index changes.
        if (element.__pcmcMissName === row.name && element.__pcmcMissIndex === index) return null;
        const found = resolveBodyFromRow(element, row.category);
        element.__pcmcMissName = found ? null : row.name;
        element.__pcmcMissIndex = found ? null : index;
        return found;
    }

    function getModifierTarget(row, index) {
        if (row.isFolder) {
            if (CATEGORIES_WITHOUT_MODIFIERS.includes(row.category)) return null;
            // Category rows hold no modifiers: the store keeps them only for real groups.
            if (index.groups && !row.groupId) return null;
            const info = { row: row.element, name: row.name, isGroup: true, type: 'group', cname: 'Group', category: row.category, level: row.level };
            if (row.groupId) info.id = row.groupId;
            return { key: `group:${row.groupId ?? `${row.level}:${row.category}:${row.name}`}`, info };
        }
        const body = resolveBody(row, index);
        if (!body) return null;
        const { type, cname, versionId, dbKey, view } = body;
        return { key: `body:${dbKey}`, info: { row: row.element, name: row.name, type, cname, versionId, dbKey, view } };
    }

    /**
     * Keeps every row's modifier button bound to the object shown in that row.
     * The list may reuse row nodes, and a button left from the previous object would modify the wrong body.
     */
    function attachModifierHooks(rows) {
        if (typeof S.ModuleSystem?.notifyOutlineRow !== 'function') return;
        if (typeof S.ModuleSystem?.hasActiveModifiers === 'function' && !S.ModuleSystem.hasActiveModifiers()) {
            rows.forEach(({ element }) => {
                element.querySelector('.pcmc-outliner-mod-btn')?.remove();
                element.__pcmcModKey = null;
                element.__pcmcModInfo = null;
            });
            return;
        }
        const index = getBodyIndex();
        bindRowsToTree(rows, index);
        rows.forEach((row) => {
            const { element } = row;
            const target = getModifierTarget(row, index);
            const button = element.querySelector('.pcmc-outliner-mod-btn');
            if (target && element.__pcmcModKey === target.key && (button || element.__pcmcModRejected)) {
                // Same object, possibly a new version: the button's handlers hold this very info object.
                Object.assign(element.__pcmcModInfo, target.info);
                return;
            }
            button?.remove();
            element.__pcmcModKey = target ? target.key : null;
            element.__pcmcModInfo = target ? target.info : null;
            if (!target) return;
            S.ModuleSystem.notifyOutlineRow(element, target.info);
            element.__pcmcModRejected = !element.querySelector('.pcmc-outliner-mod-btn');
        });
    }

    /** React puts its nodes back after a cancelled rename without knowing about our button, which then ends up last. */
    function restoreButtonPlaces(outliner) {
        outliner.querySelectorAll('.pcmc-outliner-mod-btn').forEach((button) => {
            const row = button.closest(S.SELECTORS.OUTLINER_ROW);
            if (row) S.ModuleSystem?.placeModifierButton?.(row, button);
        });
    }

    // ---------- Selection ----------

    /** Node keys of the bodies selected in the editor, or null when the editor mod is absent. */
    function getSelectedBodyKeys() {
        const Bridge = window.PCMC_Editor;
        const selected = Bridge?.getSelected?.();
        if (!selected) return null;
        const keys = new Set();
        [selected.solids, selected.sheets, selected.curves].forEach((items) => Array.from(items || []).forEach((item) => {
            const versionId = item.userData?.versionId;
            // The selection may hold another wrapper of the same body, the database view is the one with a key.
            const view = (versionId !== undefined && Bridge.lookupItem?.(versionId)?.view) || item;
            const key = Bridge.nodes?.item2key?.(view) ?? view.userData?.dbKey;
            if (key !== undefined && key !== null) keys.add(Number(key));
        }));
        return keys;
    }

    /**
     * @param {Element} row Outliner row.
     * @param {Set<number>|null} selectedKeys Result of getSelectedBodyKeys, taken once for all rows.
     */
    function isOutlinerRowSelected(row, selectedKeys) {
        const bodyKey = row.__pcmcModInfo?.dbKey;
        if (selectedKeys && bodyKey) return selectedKeys.has(Number(bodyKey));
        // Folders, images and measurements have no body key, only the look of the row is left.
        const text = row.querySelector(S.SELECTORS.ITEM_NAME);
        return !!text && isRowSelected(text);
    }

    // ---------- Entry points ----------

    /** Fast part: panel look and row colors. Only the Outliner tab has colored rows. */
    function applyOutlinerLook() {
        const container = S.findOutlinerContainer();
        if (container) stylePanel(container);
        cleanForeignRows();
        const outliner = document.querySelector('.plasticity-outliner');
        if (outliner) {
            colorRows(readRows(outliner));
            restoreButtonPlaces(outliner);
        }
        S.updateEditModeColors?.();
    }

    /** Slow part: modifier buttons, only on the Outliner tab. */
    function updateModifierRows() {
        const outliner = document.querySelector('.plasticity-outliner');
        if (!outliner) return;
        const rows = readRows(outliner);
        attachModifierHooks(rows);
        // Rows have just been bound to objects, and colors of single objects depend on that binding.
        if (hasObjectColors()) colorRows(rows);
    }

    /** True when other objects of the document have the same name, so a color by name would reach them too. */
    function isNameShared(name) {
        const index = getBodyIndex();
        const key = name.trim().toLowerCase();
        const count = index.bodies.filter((item) => item.name === key).length
            + (index.groups || []).filter((group) => group.name === key).length;
        return count > 1;
    }

    /** Full update, kept as one call for the settings window and modules. */
    function updateAllOutlinerColors() {
        applyOutlinerLook();
        updateModifierRows();
    }

    S.resolveItemColor = resolveItemColor;
    S.canAutoColor = canAutoColor;
    S.getObjectColorKey = getObjectColorKey;
    S.isNameShared = isNameShared;
    S.isFolderRow = isFolderRow;
    S.getSelectedBodyKeys = getSelectedBodyKeys;
    S.isOutlinerRowSelected = isOutlinerRowSelected;
    S.paintIcon = paintIcon;
    S.paintText = paintText;
    S.invalidateBodyIndex = invalidateBodyIndex;
    S.applyStickyHeaderStyles = applyStickyHeaderStyles;
    S.applyOutlinerLook = applyOutlinerLook;
    S.updateModifierRows = updateModifierRows;
    S.updateAllOutlinerColors = updateAllOutlinerColors;
})();
