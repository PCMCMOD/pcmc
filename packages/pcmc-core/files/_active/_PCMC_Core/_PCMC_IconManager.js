const ICON_DIR = (typeof __dirname !== 'undefined') ? __dirname : '';

;(function() {
    'use strict';
    const api = window.__plasticity_mods_api;
    if (!api || !api.fs || !api.path) return;

    const existing = window.PCMC_IconManager;
    const cache = (existing && existing.cache) ? existing.cache : {};
    const registeredIcons = (existing && existing._registeredIcons) ? existing._registeredIcons : new Map();
    const missingCache = (existing && existing._missingCache) ? existing._missingCache : new Set();
    const dirListCache = (existing && existing._dirListCache) ? existing._dirListCache : new Map();

    function getDirList(dirPath) {
        if (dirListCache.has(dirPath)) return dirListCache.get(dirPath);
        try {
            if (api.fs.existsSync(dirPath) && api.fs.statSync(dirPath).isDirectory()) {
                const list = api.fs.readdirSync(dirPath);
                dirListCache.set(dirPath, list);
                return list;
            }
        } catch (e) {}
        dirListCache.set(dirPath, []);
        return [];
    }

    const defaultFallbacks = {
        'gear': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M19.14,12.94c0.04-0.3,0.06-0.61,0.06-0.94c0-0.32-0.02-0.64-0.07-0.94l2.03-1.58c0.18-0.14,0.23-0.41,0.12-0.61 l-1.92-3.32c-0.12-0.22-0.37-0.29-0.59-0.22l-2.39,0.96c-0.5-0.38-1.03-0.7-1.62-0.94L14.4,2.81c-0.04-0.24-0.24-0.41-0.48-0.41 h-3.84c-0.24,0-0.43,0.17-0.47,0.41L9.25,5.35C8.66,5.59,8.12,5.92,7.63,6.29L5.24,5.33c-0.22-0.08-0.47,0-0.59,0.22L2.74,8.87 C2.62,9.08,2.66,9.34,2.86,9.48l2.03,1.58C4.84,11.36,4.8,11.69,4.8,12s0.02,0.64,0.07,0.94l-2.03,1.58 c-0.18,0.14-0.23,0.41-0.12,0.61l1.92,3.32c0.12,0.22,0.37,0.29,0.59,0.22l2.39-0.96c0.5,0.38,1.03,0.7,1.62,0.94l0.36,2.54 c0.05,0.24,0.24,0.41,0.48,0.41h3.84c0.24,0,0.44-0.17,0.47-0.41l0.36-2.54c0.59-0.24,1.13-0.56,1.62-0.94l2.39,0.96 c0.22,0.08,0.47,0,0.59-0.22l1.92-3.32c0.12-0.22,0.07-0.47-0.12-0.61L19.14,12.94z M12,15.6c-1.98,0-3.6-1.62-3.6-3.6 s1.62-3.6,3.6-3.6s3.6,1.62,3.6,3.6S13.98,15.6,12,15.6z"></path></svg>',
        'custom-command-template': '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="m10 10-2 2 2 2"/><path d="m14 10 2 2-2 2"/></svg>',
        'wireframe-modifier': '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7.35309V16.647C21 16.8649 20.8819 17.0656 20.6914 17.1715L12.2914 21.8381C12.1102 21.9388 11.8898 21.9388 11.7086 21.8381L3.30863 17.1715C3.11816 17.0656 3.00002 16.8649 3.00002 16.647L3 7.35309C3 7.13519 3.11814 6.93442 3.30862 6.8286L11.7086 2.16193C11.8898 2.06126 12.1102 2.06126 12.2914 2.16193L20.6914 6.8286C20.8818 6.93442 21 7.13519 21 7.35309Z"/><path d="M20.5 16.7223L12.2914 12.162C12.1102 12.0613 11.8898 12.0613 11.7086 12.162L3.5 16.7223"/><path d="M3.52734 7.29363L11.7075 11.8382C11.8887 11.9389 12.1091 11.9389 12.2903 11.8382L20.4989 7.27783"/><path d="M12 21V3"/></svg>'
    };

    const SVG_UNSAFE_TAGS = 'script, foreignObject, iframe, object, embed';

    /**
     * Strips executable parts from SVG markup. Icons end up in innerHTML of windows that have nodeRequire,
     * and icon packs will come from the store, so they are treated as untrusted.
     * @param {string} svgStr
     * @returns {string}
     */
    function sanitizeSvg(svgStr) {
        const regexSanitize = (str) => str
            .replace(/<(script|foreignObject|iframe|object|embed)[\s\S]*?(<\/\1\s*>|\/>)/gi, '')
            .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
            .replace(/(href\s*=\s*["']?)\s*javascript:/gi, '$1#');
        if (typeof DOMParser === 'undefined') return regexSanitize(svgStr);
        const doc = new DOMParser().parseFromString(svgStr, 'image/svg+xml');
        const root = doc.documentElement;
        // Hand-written icon files are not always strict XML; keep them visible via the regex path.
        if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) {
            return regexSanitize(svgStr);
        }
        root.querySelectorAll(SVG_UNSAFE_TAGS).forEach(n => n.remove());
        [root, ...root.querySelectorAll('*')].forEach(el => {
            Array.from(el.attributes).forEach(attr => {
                const name = attr.name.toLowerCase();
                const isHandler = name.startsWith('on');
                const isScriptUrl = (name === 'href' || name === 'xlink:href') && /^\s*javascript:/i.test(attr.value);
                if (isHandler || isScriptUrl) el.removeAttribute(attr.name);
            });
        });
        return new XMLSerializer().serializeToString(root);
    }

    function cleanSvg(svgStr) {
        if (!svgStr || !svgStr.includes('<svg')) return '';
        let res = sanitizeSvg(svgStr);
        if (!res) return '';
        if (!/xmlns=/i.test(res)) {
            res = res.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
        }
        res = res.replace(/width="[^"]*"/i, 'width="100%"').replace(/height="[^"]*"/i, 'height="100%"');
        res = res.replace(/fill="(?!none)[^"]*"/gi, 'fill="currentColor"');
        res = res.replace(/stroke="(?!none)[^"]*"/gi, 'stroke="currentColor"');
        return res;
    }

    function generateMask(svgStr) {
        if (!svgStr) return '';
        let safeSvg = sanitizeSvg(svgStr).replace(/currentColor/gi, 'black');
        if (!safeSvg) return '';
        if (!/xmlns=/i.test(safeSvg)) {
            safeSvg = safeSvg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
        }
        const encoded = encodeURIComponent(safeSvg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
        const dataUri = 'data:image/svg+xml;charset=utf-8,' + encoded;
        return '<span class="pcmc-icon-mask" style="-webkit-mask-image: url(\'' + dataUri + '\'); mask-image: url(\'' + dataUri + '\');"></span>';
    }

    function getIcon(iconName, modDir, fallbackSvg, asVector = false) {
        if (!iconName) return '';
        const cacheKey = (modDir || '') + '|' + iconName + (asVector ? '|vec' : '');
        if (cache[cacheKey]) return cache[cacheKey];
        if (registeredIcons.has(iconName)) {
            const raw = registeredIcons.get(iconName);
            return asVector ? cleanSvg(raw) : generateMask(raw);
        }
        if (cache[iconName]) {
            return asVector ? cleanSvg(cache[iconName]) : generateMask(cache[iconName]);
        }
        if (fallbackSvg === 'MISSING' && missingCache.has(cacheKey)) return 'MISSING';

        const fileName = iconName.endsWith('.svg') ? iconName : iconName + '.svg';
        const pathsToTry = [];
        const addPaths = (base) => {
            if (!base) return;
            pathsToTry.push(api.path.join(base, 'Icons', fileName));
            pathsToTry.push(api.path.join(base, 'icons', fileName));
            pathsToTry.push(api.path.join(base, 'Icons', 'commands_icons', fileName));
            pathsToTry.push(api.path.join(base, 'icons', 'commands_icons', fileName));
        };

        // 1. Приоритет: Папка мода
        if (modDir) {
            addPaths(modDir);
            addPaths(api.path.join(modDir, '..'));
        }

        // Проверяем приоритетные пути
        for (let i = 0; i < pathsToTry.length; i++) {
            const p = pathsToTry[i];
            if (api.fs.existsSync(p)) {
                try {
                    const content = api.fs.readFileSync(p, 'utf-8');
                    const res = asVector ? cleanSvg(content) : generateMask(content);
                    cache[cacheKey] = res;
                    return res;
                } catch (e) {
                    console.error('[PCMC_IconManager] Read error:', e);
                }
            }
        }

        // 2. Глобальная папка Mods + ленивый обход
        if (api.env && api.env.mods) {
            const globalPaths = [];
            const addGlobal = (base) => {
                globalPaths.push(api.path.join(base, 'Icons', fileName));
                globalPaths.push(api.path.join(base, 'icons', fileName));
                globalPaths.push(api.path.join(base, 'Icons', 'commands_icons', fileName));
                globalPaths.push(api.path.join(base, 'icons', 'commands_icons', fileName));
            };

            addGlobal(api.env.mods);
            const subdirs = getDirList(api.env.mods);
            for (let j = 0; j < subdirs.length; j++) {
                const sub = subdirs[j];
                if (sub.startsWith('Mods_')) {
                    const subPath = api.path.join(api.env.mods, sub);
                    addGlobal(subPath);
                    const innerDirs = getDirList(subPath);
                    for (let k = 0; k < innerDirs.length; k++) {
                        addGlobal(api.path.join(subPath, innerDirs[k]));
                    }
                }
            }

            for (let i = 0; i < globalPaths.length; i++) {
                const p = globalPaths[i];
                if (api.fs.existsSync(p)) {
                    try {
                        const content = api.fs.readFileSync(p, 'utf-8');
                        const res = asVector ? cleanSvg(content) : generateMask(content);
                        cache[cacheKey] = res;
                        return res;
                    } catch (e) {
                        console.error('[PCMC_IconManager] Read error:', e);
                    }
                }
            }
        }

        if (defaultFallbacks[iconName]) {
            const res = asVector ? cleanSvg(defaultFallbacks[iconName]) : generateMask(defaultFallbacks[iconName]);
            cache[cacheKey] = res;
            return res;
        }

        if (fallbackSvg === 'MISSING') {
            missingCache.add(cacheKey);
            return 'MISSING';
        }

        const finalIcon = (fallbackSvg && fallbackSvg.includes('<svg'))
            ? fallbackSvg
            : (defaultFallbacks[iconName] || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>');
        const res = asVector ? cleanSvg(finalIcon) : generateMask(finalIcon);
        cache[cacheKey] = res;
        return res;
    }

    const aliases = {
        'offset-face': 'offset-curve', 'offset-edge': 'offset-curve', 'offset-planar-curve': 'offset-curve', 'offset-region': 'offset-curve', 'offset-face-loop': 'offset-curve',
        'fillet-curve': 'fillet', 'fillet-shell': 'fillet', 'fillet-vertex': 'fillet', 'refillet-face': 'fillet',
        'bridge-edge': 'bridge', 'bridge-vertex': 'bridge',
        'boolean-union': 'boolean', 'boolean-subtract': 'boolean', 'boolean-intersect': 'boolean',
        'project-curve-body': 'project', 'project-curve-curve': 'project', 'project-outline': 'project', 'project-body-body': 'project',
        'rebuild-curve': 'rebuild', 'rebuild-face': 'rebuild',
        'extend-curve': 'extend', 'extend-sheet': 'extend', 'extend-edge': 'extend',
        'duplicate-curve-and-project': 'duplicate', 'duplicate-edge-and-project': 'duplicate',
        'move-control-point': 'move', 'move-face': 'move', 'move-item': 'move',
        'rotate-control-point': 'rotate', 'rotate-face': 'rotate', 'rotate-item': 'rotate',
        'scale-control-point': 'scale', 'scale-face': 'scale', 'scale-item': 'scale',
        'hollow-faces': 'hollow', 'hollow-solids': 'hollow',
        'thicken-face': 'thicken', 'thicken-sheet': 'thicken',
        'unjoin-curves': 'unjoin', 'unjoin-faces': 'unjoin', 'unjoin-shells': 'unjoin',
        'join-curves': 'join', 'join-sheets': 'join',
        'cplane-selection': 'set-construction-plane-to-selection', 'reset-cplane': 'icon-reset',
        'undo': 'icon-edit-repeat-last-command', 'redo': 'icon-edit-repeat-last-command',
        'toggle-curvature': 'measure-curvature',
        'mode-toggle-face': 'toggle-face',
        'mode-toggle-edge': 'toggle-edge',
        'mode-toggle-solid': 'toggle-solid',
        'mode-toggle-control-point': 'toggle-control-point',
        'open-settings': 'gear'
    };

    const MOD_BUTTON_MAP = {
        'mod-manager': ['mod-manager-button', 'mod-panel-toggle-button'],
        'theme-engine': ['theme-engine-button'],
        'command-hub': ['command-hub-button'],
        'macros': ['macros-button'],
        'workspace-browser': ['asset-browser-toggle', 'asset-browser-button'],
        'asset-browser': ['asset-browser-toggle', 'asset-browser-button'],
        'matcap-studio': ['matcap-captured-btn', 'matcap-toolbar'],
        'matcaps': ['matcap-captured-btn', 'matcap-toolbar'],
        'measure-hud': ['style-measure-button'],
        'style-measure': ['style-measure-button'],
        'mass-inspector': ['mass-calc-button', 'mass-calculator-button'],
        'mass-calculator': ['mass-calc-button', 'mass-calculator-button'],
        'local-storage-viewer': ['ls-viewer-btn', 'localstorage-viewer-button'],
        'mod-info-panel': ['mod-info-button', 'mod-info-panel-button'],
        'layout-fixer': ['layout-fixer-button'],
        'overlay-grid': ['grid-overlay-button', 'overlay-grid-button'],
        'config-editor': ['config-editor-button'],
        'custom-cursors': ['cursor-mod-btn', 'custom-cursors-button'],
        'outliner-groups': ['colorizer-settings-btn', 'style-outliner-button'],
        'style-outliner': ['colorizer-settings-btn', 'style-outliner-button'],
        'icon-colorizer': ['ui-settings-button', 'style-svg-button'],
        'style-svg': ['ui-settings-button', 'style-svg-button'],
        'bottom-dock': ['bottom-panel-settings-btn', 'custom-bottompanel-button'],
        'custom-bottompanel': ['bottom-panel-settings-btn', 'custom-bottompanel-button'],
        'rhino-bridge': ['rhinobridge-button', 'rhino-bridge-button'],
        'help': ['plasticity-shortcut-trigger-BETA', 'plasticity-shortcut-trigger', 'help-button'],
        'smart-context-menu': ['smart-context-menu-button'],
        'custom-toolbars': ['custom-toolbars-button', 'custom-toolbar-button'],
        'workflow-analytics': ['workflow-analytics-button']
    };

    const MOD_ICON_FILES = {
        'mod-manager': 'logo.svg',
        'theme-engine': 'theme_engine.svg',
        'command-hub': 'CommandHub.svg',
        'macros': 'macros_icon.svg',
        'matcap-studio': 'matcap-plus-circle.svg',
        'matcaps': 'matcap-plus-circle.svg',
        'measure-hud': 'measure.svg',
        'style-measure': 'measure.svg',
        'mass-inspector': 'mass_calc.svg',
        'mass-calculator': 'mass_calc.svg',
        'local-storage-viewer': 'localstorageviewer.svg',
        'mod-info-panel': 'info.svg',
        'layout-fixer': 'layout-sidebar.svg',
        'overlay-grid': 'grid.svg',
        'config-editor': 'config_editor.svg',
        'custom-cursors': 'main_cursor.svg',
        'outliner-groups': 'Outliner-outline.svg',
        'style-outliner': 'Outliner-outline.svg',
        'icon-colorizer': 'gear.svg',
        'style-svg': 'gear.svg',
        'bottom-dock': 'layout-bottom.svg',
        'custom-bottompanel': 'layout-bottom.svg',
        'rhino-bridge': 'Rhino-icon.svg',
        'help': 'help-trigger.svg',
        'smart-context-menu': 'Smart_context_menu.svg',
        'custom-toolbars': 'Custom_toolbars.svg',
        'workflow-analytics': 'analytics_manager.svg'
    };

    function getCommandIcon(commandId, modDir) {
        if (!commandId) return '';

        // Mod command handling (same extraction as ModPanel pcmc mods)
        if (commandId.startsWith('command:pcmc-mod:') || commandId.startsWith('pcmc-mod:')) {
            const slug = commandId.replace(/^command:pcmc-mod:|^pcmc-mod:/, '').toLowerCase();

            // 0. Прямой реестр кастомных иконок модов
            if (registeredIcons.has(commandId)) return registeredIcons.get(commandId);
            if (registeredIcons.has(slug)) return registeredIcons.get(slug);

            // Обратная совместимость с модами, пишущими напрямую в cache
            if (cache[slug]) return cleanSvg(cache[slug]);
            if (cache['pcmc-mod-' + slug]) return cleanSvg(cache['pcmc-mod-' + slug]);
            if (cache[commandId]) return cleanSvg(cache[commandId]);

            const btnCandidates = (MOD_BUTTON_MAP[slug] || []).concat([
                `pcmc-${slug}-button`,
                `pcmc-${slug}-toggle-btn`,
                `pcmc-${slug}-toggle`,
                `pcmc-${slug}-btn`,
                `pcmc-${slug}`,
                `${slug}-button`,
                `${slug}-toggle-btn`,
                `${slug}-toggle`,
                `${slug}-btn`,
                `${slug}-toolbar`,
                slug
            ]);
            for (let bIdx = 0; bIdx < btnCandidates.length; bIdx++) {
                const bId = btnCandidates[bIdx];
                const btn = document.getElementById(bId);
                if (btn) {
                    const iconEl = btn.querySelector('.pcmc-icon-mask, svg, img');
                    if (iconEl) {
                        return (iconEl.tagName && iconEl.tagName.toLowerCase() === 'svg')
                            ? cleanSvg(iconEl.outerHTML)
                            : iconEl.outerHTML;
                    }
                }
            }
            if (MOD_ICON_FILES[slug]) {
                const res = getIcon(MOD_ICON_FILES[slug], modDir, 'MISSING', true);
                if (res !== 'MISSING') return res;
            }
            const direct = getIcon(slug, modDir, 'MISSING', true);
            if (direct !== 'MISSING') return direct;

            if (defaultFallbacks[slug]) return cleanSvg(defaultFallbacks[slug]);
            if (defaultFallbacks[commandId]) return cleanSvg(defaultFallbacks[commandId]);

            const letter = (slug.charAt(0) || 'M').toUpperCase();
            return `<div style="width:16px; height:16px; display:flex; align-items:center; justify-content:center; background:rgba(255,255,255,0.12); border-radius:3px; font-size:10px; font-weight:700; color:rgb(var(--neutral-300));">${letter}</div>`;
        }

        const parts = commandId.split(':');
        const primaryCandidate = parts.length > 1 ? parts.slice(1).join('-') : commandId;
        const lastPart = parts[parts.length - 1];

        // 1. Поиск оригинального нативного SVG из интерфейса Plasticity
        const nativeSvg = findNativeButtonSvg(commandId, primaryCandidate, lastPart);
        if (nativeSvg) return nativeSvg;

        const candidates = [];
        if (parts.length > 1) candidates.push(parts.slice(1).join('-'));
        candidates.push(parts.join('-'));
        candidates.push(parts[parts.length - 1]);
        candidates.push('icon-' + parts.join('-'));
        if (parts.length > 1) candidates.push('icon-' + parts.slice(1).join('-'));
        if (commandId.includes('radial') && !commandId.includes('radial-array')) candidates.unshift('icon-radial');

        if (aliases[primaryCandidate]) {
            candidates.unshift(aliases[primaryCandidate]);
        } else if (aliases[parts[parts.length - 1]]) {
            candidates.unshift(aliases[parts[parts.length - 1]]);
        }

        if (parts[0] === 'edit' || parts[0] === 'file' || parts[0] === 'app') {
            candidates.push('icon-app-' + parts.slice(1).join('-'));
            candidates.push('icon-edit-' + parts.slice(1).join('-'));
        }
        if (parts[0] === 'outliner') {
            candidates.push('icon-search');
        }

        for (let i = 0; i < candidates.length; i++) {
            const res = getIcon(candidates[i], modDir, 'MISSING', true);
            if (res !== 'MISSING') return res;
        }

        if (commandId.startsWith('command:interface:') || commandId.toLowerCase().includes('settings')) {
            return getIcon('gear', modDir, undefined, true);
        }

        return getIcon('icon-others.svg', modDir, '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="12" cy="18" r="2"/></svg>', true);
    }

    // Scanning every <button> per call made the command picker lag on hover. Hits are cached;
    // misses are retried after a short delay because panels with the button may render later.
    const nativeIconCache = new Map();
    const NATIVE_MISS_RETRY_MS = 5000;
    const NATIVE_TINT_CLASSES = ['text-black-400-alpha', 'text-black-500-alpha', 'text-white', 'text-black-300-alpha'];
    const normalizeLabel = (v) => (v || '').toLowerCase().replace(/[\s_-]+/g, '');

    /** Reads a button's human label the same way Plasticity exposes it. */
    function getButtonLabel(btn) {
        const tt = btn.title || btn.getAttribute('aria-label') || btn.dataset.tooltip || btn.getAttribute('data-pcmc-title') || '';
        if (tt) return tt;
        const txt = btn.querySelector('.line-clamp-1.text-left');
        return txt ? (txt.textContent || '').trim() : '';
    }

    /** Clones a native SVG and makes it follow currentColor. */
    function cloneNativeSvg(svg) {
        const clone = svg.cloneNode(true);
        clone.setAttribute('width', '100%');
        clone.setAttribute('height', '100%');
        clone.style.color = 'currentColor';
        [clone, ...clone.querySelectorAll('path, rect, circle, polygon, polyline, g')].forEach(el => {
            if (el.classList) el.classList.remove(...NATIVE_TINT_CLASSES);
        });
        return clone.outerHTML;
    }

    /**
     * Finds the icon of a native Plasticity button whose label matches the command.
     * @returns {string} SVG markup or ''
     */
    function findNativeButtonSvg(commandId, primaryCandidate, lastPart) {
        const cached = nativeIconCache.get(commandId);
        if (cached && (cached.svg || Date.now() - cached.at < NATIVE_MISS_RETRY_MS)) return cached.svg;
        const targets = [normalizeLabel(primaryCandidate), normalizeLabel(lastPart)];
        let svgMarkup = '';
        const buttons = document.querySelectorAll('button');
        for (let i = 0; i < buttons.length && !svgMarkup; i++) {
            const label = normalizeLabel(getButtonLabel(buttons[i]));
            if (!label || !targets.includes(label)) continue;
            const svg = buttons[i].querySelector('svg');
            if (svg) svgMarkup = cloneNativeSvg(svg);
        }
        nativeIconCache.set(commandId, { svg: svgMarkup, at: Date.now() });
        return svgMarkup;
    }

    function invalidateCache() {
        nativeIconCache.clear();
        for (const k in cache) delete cache[k];
        missingCache.clear();
        dirListCache.clear();
    }

    function registerCommandIcon(commandId, svgStr) {
        if (!commandId || !svgStr) return;
        const cleaned = cleanSvg(svgStr);
        registeredIcons.set(commandId, cleaned);
        const slug = commandId.replace(/^command:pcmc-mod:|^pcmc-mod:/, '').toLowerCase();
        registeredIcons.set(slug, cleaned);
    }

    const manager = {
        cache,
        _registeredIcons: registeredIcons,
        _missingCache: missingCache,
        _dirListCache: dirListCache,
        defaultFallbacks,
        generateMask,
        getIcon,
        getCommandIcon,
        registerCommandIcon,
        registerIcon: registerCommandIcon,
        invalidateCache
    };

    if (!window.PCMC_IconManager) {
        window.PCMC_IconManager = manager;
    } else {
        const oldCache = window.PCMC_IconManager.cache;
        const oldMissing = window.PCMC_IconManager._missingCache;
        const oldDirList = window.PCMC_IconManager._dirListCache;
        const oldReg = window.PCMC_IconManager._registeredIcons;
        Object.assign(window.PCMC_IconManager, manager);
        if (oldCache) window.PCMC_IconManager.cache = oldCache;
        if (oldMissing) window.PCMC_IconManager._missingCache = oldMissing;
        if (oldDirList) window.PCMC_IconManager._dirListCache = oldDirList;
        if (oldReg) window.PCMC_IconManager._registeredIcons = oldReg;
    }
})();

