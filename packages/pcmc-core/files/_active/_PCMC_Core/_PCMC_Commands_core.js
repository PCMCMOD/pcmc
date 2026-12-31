/**
 * PCMC Commands Core
 * Единая шина команд (Command Bus) с динамическим перехватом и инкапсуляцией IPC.
 * @data-map
 * - Cache: Mods_data/Cache/pcmc_known_commands.json (auto-discovered command dictionary)
 * - Storage: Mods_data/Storage/command_hub_presets.json (read-only lookup of user command presets)
 */
(function() {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    // 1. ИЗОЛЯЦИЯ IPC (Security Layer)
    // Захватываем ссылку на оригинальный emit и прячем её в замыкании
    const electron = api.require('electron');
    const ipcRenderer = electron.ipcRenderer;
    const originalEmit = ipcRenderer.emit.bind(ipcRenderer);

    // 2. РЕЕСТР КОМАНД И ФОЛЛБЭКИ (Dynamic Registry & Licensing)
    // База команд Studio-лицензии
    const BASE_STUDIO = [
        "command:abort", "command:align", "command:alternative-duplicate", "command:boolean", "command:bridge", "command:bridge-curve", "command:bridge-edge", "command:bridge-surface", "command:bridge-vertex", "command:center-box", "command:center-circle", "command:center-point-arc", "command:center-rectangle", "command:check", "command:complete-edge", "command:constrained-surface", "command:control-point-curve", "command:convert-vertex", "command:copy-with-placement", "command:corner-box", "command:corner-rectangle", "command:create-instance", "command:create-outline", "command:create-solid-from-faces", "command:create-viewspace-construction-plane", "command:create-viewspace-construction-plane-at-origin", "command:curve", "command:curve-array", "command:cut", "command:cut-curve", "command:cylinder", "command:deform", "command:delete", "command:delete-redundant-topology", "command:deselect-all", "command:deselect-all-and-reset-construction-plane", "command:dimension", "command:dissolve", "command:draft-face", "command:duplicate", "command:duplicate-curve-and-project", "command:duplicate-edge-and-project", "command:ellipse", "command:export-3-mf", "command:export-hidden-line", "command:export-iges", "command:export-obj", "command:export-parasolid", "command:export-sat", "command:export-step", "command:export-stl", "command:export-svg", "command:extend", "command:extend-curve", "command:extend-sheet", "command:extrude", "command:fillet", "command:fillet-curve", "command:fillet-shell", "command:fillet-vertex", "command:find-boundary-edges", "command:finish", "command:fork-material", "command:freestyle-mirror", "command:freestyle-move", "command:freestyle-offset-planar-curve", "command:freestyle-rotate", "command:freestyle-scale", "command:group-selected", "command:hide-selected", "command:hide-unselected", "command:hollow", "command:hollow-faces", "command:hollow-solids", "command:imprint", "command:imprint-body-body", "command:imprint-curve-body", "command:insert-knot", "command:invert-hidden", "command:invert-selection", "command:isoparam", "command:join", "command:join-curves", "command:join-sheets", "command:line", "command:lock-selected", "command:loft", "command:loft-guide", "command:manage-my-shared-documents", "command:match-face", "command:measure-continuity", "command:measure-distance", "command:measure-radius", "command:mirror", "command:move", "command:move-control-point", "command:move-face", "command:move-item", "command:offset-curve", "command:offset-edge", "command:offset-face", "command:offset-face-loop", "command:offset-planar-curve", "command:offset-region", "command:offset-vertex", "command:paste-with-placement", "command:patch", "command:pipe", "command:place", "command:poly-splines", "command:polygon", "command:project", "command:project-body-body", "command:project-curve-body", "command:project-curve-curve", "command:project-outline", "command:publish-to-plasticity-share", "command:push-face", "command:radial-array", "command:raise-degree", "command:realize-instances", "command:rebuild", "command:rebuild-curve", "command:rebuild-face", "command:rectangular-array", "command:refillet-face", "command:remove-fillets-from-shell", "command:remove-material", "command:remove-nominal-surface", "command:reverse", "command:revolve", "command:rotate", "command:rotate-control-point", "command:rotate-face", "command:rotate-item", "command:scale", "command:scale-control-point", "command:scale-face", "command:scale-item", "command:section-analysis", "command:select-adjacent", "command:select-all", "command:select-all-curves", "command:select-all-measurements", "command:select-all-sheets", "command:select-all-solids", "command:select-next-entity-collection", "command:select-previous-entity-collection", "command:set-material", "command:slide", "command:slot", "command:smart-command", "command:sphere", "command:spiral", "command:split-segment", "command:square", "command:subdivide", "command:sweep", "command:sweep-tool", "command:tangent-arc", "command:tangent-circle", "command:text", "command:thicken", "command:thicken-face", "command:thicken-sheet", "command:three-point-arc", "command:three-point-box", "command:three-point-circle", "command:three-point-rectangle", "command:toggle-curvature", "command:toggle-points", "command:trim", "command:two-point-circle", "command:undo", "command:ungroup-selected", "command:unhide-all", "command:unisolate", "command:unjoin", "command:unjoin-curves", "command:unjoin-faces", "command:unjoin-shells", "command:unlock-all", "command:untrim", "command:unwrap-face", "command:xnurbs",
        "edit:copy", "edit:copy-with-placement", "edit:paste", "edit:paste-with-placement", "edit:redo", "edit:repeat-last-command", "edit:undo",
        "file:export", "file:import", "file:new", "file:open", "file:save", "file:save-as", "file:save-as-startup", "file:save-version",
        "orbit:dolly:in", "orbit:dolly:out", "orbit:pan:down", "orbit:pan:left", "orbit:pan:right", "orbit:pan:up", "orbit:rotate:down", "orbit:rotate:left", "orbit:rotate:right", "orbit:rotate:up",
        "outliner:delete-empty-groups", "outliner:focus", "outliner:group:add:selection", "outliner:group:collapse:recursive", "outliner:group:delete", "outliner:group:dissolve", "outliner:group:expand:recursive", "outliner:group:new-subgroup", "outliner:group:select:children:recursive", "outliner:isolate", "outliner:item:fork-material", "outliner:item:move:root", "outliner:item:new-group:here", "outliner:item:new-group:root", "outliner:item:remove-material", "outliner:item:set-active-construction-plane", "outliner:item:set-active-construction-plane-and-orient-camera", "outliner:item:set-material", "outliner:navigate:collapse", "outliner:navigate:down", "outliner:navigate:down:add", "outliner:navigate:expand", "outliner:navigate:up", "outliner:navigate:up:add", "outliner:rename", "outliner:root:collapse:recursive", "outliner:root:expand:recursive", "outliner:search",
        "selection:convert:control-point", "selection:convert:edge", "selection:convert:face", "selection:convert:group-children", "selection:convert:solid", "selection:mode:set:all", "selection:mode:set:control-point", "selection:mode:set:default", "selection:mode:set:edge", "selection:mode:set:face", "selection:mode:set:solid", "selection:mode:toggle:control-point", "selection:mode:toggle:edge", "selection:mode:toggle:face", "selection:mode:toggle:solid",
        "snaps:temporarily-disable", "snaps:temporarily-enable", "snaps:toggle-grid", "snaps:toggle-snaps",
        "tab:focus-next", "tab:focus-previous",
        "view:context-menu:suggested", "view:modal:cancel", "view:modal:command-palette", "view:modal:preferences", "view:radial:cancel", "view:radial:selection:mode", "view:radial:viewport:settings", "view:sidebar:toggle-left", "view:sidebar:toggle-right", "view:window:license",
        "viewport:cplane:reset", "viewport:cplane:selection", "viewport:focus", "viewport:grid:decr", "viewport:grid:incr", "viewport:navigate:back", "viewport:navigate:bottom", "viewport:navigate:front", "viewport:navigate:left", "viewport:navigate:right", "viewport:navigate:selection", "viewport:navigate:top", "viewport:set-and-center-focus-point", "viewport:toggle-continuity-labels", "viewport:toggle-curves", "viewport:toggle-edges", "viewport:toggle-faces", "viewport:toggle-orthographic", "viewport:toggle-overlays", "viewport:toggle-render-mode", "viewport:toggle-x-ray"
    ];

    // База команд Indie-лицензии
    const BASE_INDIE = [
        "command:abort", "command:alternative-duplicate", "command:boolean", "command:bridge", "command:bridge-curve", "command:bridge-edge", "command:bridge-surface", "command:bridge-vertex", "command:center-box", "command:center-circle", "command:center-point-arc", "command:center-rectangle", "command:check", "command:complete-edge", "command:constrained-surface", "command:control-point-curve", "command:convert-vertex", "command:copy-with-placement", "command:corner-box", "command:corner-rectangle", "command:create-outline", "command:create-solid-from-faces", "command:create-viewspace-construction-plane", "command:create-viewspace-construction-plane-at-origin", "command:curve", "command:curve-array", "command:cut", "command:cut-curve", "command:cylinder", "command:deform", "command:delete", "command:delete-redundant-topology", "command:deselect-all", "command:dimension", "command:dissolve", "command:draft-face", "command:duplicate", "command:duplicate-curve-and-project", "command:duplicate-edge-and-project", "command:export-3-mf", "command:export-3mf", "command:export-obj", "command:export-parasolid", "command:export-step", "command:export-stl", "command:extend", "command:extend-curve", "command:extend-sheet", "command:extrude", "command:fillet", "command:fillet-curve", "command:fillet-shell", "command:fillet-vertex", "command:find-boundary-edges", "command:finish", "command:fork-material", "command:freestyle-mirror", "command:freestyle-move", "command:freestyle-offset-planar-curve", "command:freestyle-rotate", "command:freestyle-scale", "command:group-selected", "command:hide-selected", "command:hide-unselected", "command:hollow", "command:hollow-solid", "command:imprint", "command:imprint-body-body", "command:imprint-curve-body", "command:insert-knot", "command:invert-hidden", "command:invert-selection", "command:isoparam", "command:join", "command:join-curves", "command:join-sheets", "command:line", "command:lock-selected", "command:loft", "command:loft-guide", "command:match-face", "command:measure-continuity", "command:measure-curvature", "command:measure-distance", "command:mirror", "command:move", "command:move-control-point", "command:move-face", "command:move-item", "command:offset-curve", "command:offset-edge", "command:offset-face", "command:offset-face-loop", "command:offset-planar-curve", "command:offset-region", "command:offset-vertex", "command:paste-with-placement", "command:patch", "command:pipe", "command:place", "command:polygon", "command:project", "command:project-body-body", "command:project-curve-body", "command:project-curve-curve", "command:project-outline", "command:push-face", "command:radial-array", "command:raise-degree", "command:rebuild", "command:rebuild-curve", "command:rebuild-face", "command:rectangular-array", "command:refillet-face", "command:remove-fillets-from-shell", "command:remove-material", "command:remove-nominal-surface", "command:reverse", "command:revolve", "command:rotate", "command:rotate-control-point", "command:rotate-face", "command:rotate-item", "command:scale", "command:scale-control-point", "command:scale-face", "command:scale-item", "command:section-analysis", "command:select-adjacent", "command:select-all", "command:select-all-curves", "command:select-all-measurements", "command:select-all-sheets", "command:select-all-solids", "command:select-next-entity-collection", "command:select-previous-entity-collection", "command:set-material", "command:slide", "command:smart-command", "command:sphere", "command:spiral", "command:split-segment", "command:subdivide", "command:sweep", "command:sweep-tool", "command:tangent-arc", "command:tangent-circle", "command:text", "command:thicken", "command:thicken-face", "command:thicken-sheet", "command:three-point-arc", "command:three-point-box", "command:three-point-circle", "command:three-point-rectangle", "command:toggle-curvature", "command:toggle-points", "command:trim", "command:two-point-circle", "command:undo", "command:ungroup-selected", "command:unhide-all", "command:unisolate", "command:unjoin", "command:unjoin-curves", "command:unjoin-faces", "command:unjoin-shells", "command:unlock-all", "command:untrim", "command:unwrap-face",
        "edit:copy", "edit:copy-with-placement", "edit:paste", "edit:paste-with-placement", "edit:redo", "edit:repeat-last-command", "edit:undo",
        "file:export", "file:import", "file:new", "file:open", "file:save", "file:save-as", "file:save-as-startup", "file:save-version",
        "orbit:dolly:in", "orbit:dolly:out", "orbit:pan:down", "orbit:pan:left", "orbit:pan:right", "orbit:pan:up", "orbit:rotate:down", "orbit:rotate:left", "orbit:rotate:right", "orbit:rotate:up",
        "outliner:delete-empty-groups", "outliner:focus", "outliner:group:add:selection", "outliner:group:collapse:recursive", "outliner:group:delete", "outliner:group:dissolve", "outliner:group:expand:recursive", "outliner:group:new-subgroup", "outliner:group:select:children:recursive", "outliner:isolate", "outliner:item:fork-material", "outliner:item:move:root", "outliner:item:new-group:here", "outliner:item:new-group:root", "outliner:item:remove-material", "outliner:item:set-active-construction-plane", "outliner:item:set-active-construction-plane-and-orient-camera", "outliner:item:set-material", "outliner:rename", "outliner:root:collapse:recursive", "outliner:root:expand:recursive",
        "selection:convert:control-point", "selection:convert:edge", "selection:convert:face", "selection:convert:group-children", "selection:convert:solid", "selection:mode:set:all", "selection:mode:set:control-point", "selection:mode:set:default", "selection:mode:set:edge", "selection:mode:set:face", "selection:mode:set:solid", "selection:mode:toggle:control-point", "selection:mode:toggle:edge", "selection:mode:toggle:face", "selection:mode:toggle:solid",
        "snaps:temporarily-disable", "snaps:temporarily-enable", "snaps:toggle-grid", "snaps:toggle-snaps",
        "view:context-menu:suggested", "view:modal:cancel", "view:modal:command-palette", "view:modal:preferences", "view:radial:cancel", "view:sidebar:toggle-left", "view:sidebar:toggle-right", "view:window:license",
        "viewport:cplane:reset", "viewport:cplane:selection", "viewport:focus", "viewport:grid:decr", "viewport:grid:incr", "viewport:navigate:back", "viewport:navigate:bottom", "viewport:navigate:front", "viewport:navigate:left", "viewport:navigate:right", "viewport:navigate:selection", "viewport:navigate:top", "viewport:set-and-center-focus-point", "viewport:toggle-curves", "viewport:toggle-edges", "viewport:toggle-faces", "viewport:toggle-orthographic", "viewport:toggle-overlays", "viewport:toggle-render-mode", "viewport:toggle-x-ray"
    ];

    const knownCommands = new Set(BASE_INDIE); // Гарантированный минимум
    const dynamicCommands = new Set();
    let detectedLicense = 'indie';
    
    // Префиксы событий, которые мы считаем "командами" Plasticity
    const COMMAND_PREFIXES = [
        'command:', 'edit:', 'file:', 'outliner:', 
        'viewport:', 'view:', 'orbit:', 'selection:', 
        'snaps:', 'tab:'
    ];

    // ЕДИНЫЙ РЕЕСТР ОВЕРРАЙДОВ И НОРМАЛИЗАЦИИ КЛЮЧЕЙ
    const COMMAND_KEY_OVERRIDES = {
        'CORNERBOX': 'BOX',
        'CENTERBOX': 'BOX',
        'THREEPOINTBOX': 'BOX',
        'CENTERCYLINDER': 'CYLINDER',
        'CORNERCYLINDER': 'CYLINDER',
        'TWOPOINTCYLINDER': 'CYLINDER',
        'THREEPOINTCYLINDER': 'CYLINDER',
        'CENTERSPHERE': 'SPHERE',
        'TWOPOINTSPHERE': 'SPHERE',
        'CENTERCIRCLE': 'CIRCLE',
        'TWOPOINTCIRCLE': 'CIRCLE',
        'THREEPOINTCIRCLE': 'CIRCLE',
        'CENTERRECTANGLE': 'RECTANGLE',
        'CORNERRECTANGLE': 'RECTANGLE',
        'THREEPOINTRECTANGLE': 'RECTANGLE',
        'OFFSETCURVE': 'OFFSET',
        'OFFSETCURVES': 'OFFSET'
    };

    const PRESETS_STORAGE_KEY = 'command_hub_presets';

    /**
     * Нормализация имени/ID команды к ключу пресетов
     * 'command:corner-box' -> 'BOX'
     * 'command:offset-curve' -> 'OFFSET'
     * 'OFFSETCURVE-DIALOG' -> 'OFFSET'
     */
    function commandToKey(commandId) {
        if (!commandId || typeof commandId !== 'string') return '';
        if (commandId.startsWith('command:pcmc-mod:')) {
            const rawName = commandId.substring('command:pcmc-mod:'.length);
            const key = rawName.replace(/-/g, '').toUpperCase();
            return COMMAND_KEY_OVERRIDES[key] || key;
        }
        const parts = commandId.split(':');
        const name = parts.length > 1 ? parts.slice(1).join('') : commandId;
        const key = name.replace(/-\d+/g, '').replace(/-DIALOG$/i, '').replace(/-/g, '').toUpperCase();
        return COMMAND_KEY_OVERRIDES[key] || key;
    }

    /**
     * Человекочитаемое имя команды
     * 'command:corner-box' -> 'Corner Box'
     */
    function prettyName(commandId) {
        if (!commandId || typeof commandId !== 'string') return '';
        if (commandId.startsWith('command:macro:')) {
            const rawName = commandId.substring('command:macro:'.length);
            const nameWithoutId = rawName.replace(/_\d{13}$/, '');
            return nameWithoutId.replace(/_/g, ' ');
        }
        if (commandId.startsWith('command:pcmc-mod:')) {
            const rawName = commandId.substring('command:pcmc-mod:'.length);
            return rawName.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        }
        const parts = commandId.split(':');
        const name = parts.length > 1 ? parts.slice(1).join('-') : commandId;
        return name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }

    function getPresets(commandId) {
        if (!api || !api.storage) return {};
        try {
            const allPresets = api.storage.get(PRESETS_STORAGE_KEY, {}) || {};
            const key = commandToKey(commandId);
            return allPresets[key] || {};
        } catch (e) {
            console.error('[PCMC] [Commands] getPresets error:', e);
            return {};
        }
    }

    function hasPreset(commandId, name) {
        if (!name) return false;
        const presets = getPresets(commandId);
        return Boolean(presets && Object.prototype.hasOwnProperty.call(presets, name));
    }

    let saveTimeout = null;
    function scheduleSave() {
        if (saveTimeout) clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => {
            // Детекция лицензии по наличию уникальных Studio команд
            const isStudio = dynamicCommands.has('command:xnurbs') || dynamicCommands.has('command:square');
            detectedLicense = isStudio ? 'studio' : 'indie';
            
            // Применяем правильный фоллбэк
            const targetBase = isStudio ? BASE_STUDIO : BASE_INDIE;
            targetBase.forEach(cmd => knownCommands.add(cmd));
            dynamicCommands.forEach(cmd => knownCommands.add(cmd));

            if (api.cache) {
                api.cache.set('pcmc_known_commands', {
                    license: detectedLicense,
                    dynamic_commands: Array.from(dynamicCommands).sort(),
                    all_commands: Array.from(knownCommands).sort()
                });
            }
        }, 2000);
    }

    // 2.5 СБОР РАННИХ КОМАНД (До DOMContentLoaded)
    if (window.__pcmc_early_events) {
        window.__pcmc_early_events.forEach(type => {
            if (COMMAND_PREFIXES.some(prefix => type.startsWith(prefix))) {
                dynamicCommands.add(type);
            }
        });
        delete window.__pcmc_early_events; // Подчищаем память
    }

    // 3. ПЕРЕХВАТЧИК (Spy)
    // Внедряемся в addEventListener, чтобы "слушать", какие команды регистрирует само приложение
    // Hot reload: wrap the pristine function once, not the previous wrapper.
    const originalAddEventListener = window.__pcmc_original_add_listener || window.addEventListener;
    window.__pcmc_original_add_listener = originalAddEventListener;
    window.addEventListener = function(type, listener, options) {
        if (typeof type === 'string' && type.includes(':')) {
            if (COMMAND_PREFIXES.some(prefix => type.startsWith(prefix))) {
                if (!dynamicCommands.has(type)) {
                    dynamicCommands.add(type);
                    notifyChanged();
                    scheduleSave(); // Сохраняем справочник при обнаружении новых команд
                }
            }
        }
        return originalAddEventListener.apply(this, arguments);
    };

    const customHandlers = new Map();
    const commandMeta = new Map();
    const customDomListeners = new Map();
    const externalSources = new Map();
    let cachedAllCommands = null;
    let notifyScheduled = false;

    // Plasticity registers hundreds of command listeners at startup; one event per batch is enough.
    function notifyChanged() {
        cachedAllCommands = null;
        if (notifyScheduled) return;
        notifyScheduled = true;
        queueMicrotask(() => {
            notifyScheduled = false;
            window.dispatchEvent(new CustomEvent('pcmc:commands-changed'));
        });
    }

    function registerSource(sourceId, sourceDef) {
        if (!sourceId || !sourceDef) return;
        externalSources.set(sourceId, sourceDef);
        notifyChanged();
    }

    function unregisterSource(sourceId) {
        if (externalSources.delete(sourceId)) {
            notifyChanged();
        }
    }

    function getAll() {
        if (cachedAllCommands) return cachedAllCommands.slice();

        const set = new Set();
        knownCommands.forEach(cmd => set.add(cmd));
        dynamicCommands.forEach(cmd => set.add(cmd));
        customHandlers.forEach((_, cmd) => set.add(cmd));

        externalSources.forEach(src => {
            if (!src) return;
            let list = [];
            if (typeof src.list === 'function') {
                try { list = src.list(); } catch (e) { console.error('[PCMC] Source list error:', e); }
            } else if (Array.isArray(src.list)) {
                list = src.list;
            } else if (Array.isArray(src)) {
                list = src;
            }
            if (Array.isArray(list)) {
                list.forEach(cmd => {
                    const id = typeof cmd === 'string' ? cmd : (cmd && cmd.id);
                    if (id) set.add(id);
                });
            }
        });

        cachedAllCommands = Array.from(set).sort();
        return cachedAllCommands.slice();
    }

    function search(query) {
        const all = getAll();
        if (!query || typeof query !== 'string' || !query.trim()) {
            return all;
        }
        const q = query.trim().toLowerCase();
        let allPresets = {};
        if (api && api.storage) {
            try { allPresets = api.storage.get(PRESETS_STORAGE_KEY, {}) || {}; } catch(e) {}
        }
        return all.filter(cmdId => {
            if (cmdId.toLowerCase().includes(q)) return true;
            const pName = prettyName(cmdId).toLowerCase();
            if (pName.includes(q)) return true;
            const key = commandToKey(cmdId);
            const presets = allPresets[key];
            if (presets && typeof presets === 'object') {
                const presetNames = Object.keys(presets).join(' ').toLowerCase();
                if (presetNames.includes(q)) return true;
            }
            return false;
        });
    }

    /**
     * Разрешение имени/ID команды (включая старые форматы 'LINE', 'CORNERBOX')
     * к каноническому виду ('command:line', 'command:corner-box')
     */
    function resolveCommandId(commandId) {
        if (!commandId || typeof commandId !== 'string') return commandId;
        if (knownCommands.has(commandId) || dynamicCommands.has(commandId) || customHandlers.has(commandId)) {
            return commandId;
        }
        const lower = commandId.toLowerCase();
        if (knownCommands.has(lower) || dynamicCommands.has(lower) || customHandlers.has(lower)) {
            return lower;
        }
        const withPrefix = 'command:' + lower;
        if (knownCommands.has(withPrefix) || dynamicCommands.has(withPrefix) || customHandlers.has(withPrefix)) {
            return withPrefix;
        }
        const cleanTarget = commandId.replace(/^(command|edit|file|viewport|view|outliner|selection|snaps|orbit|tab):/i, '')
                                     .replace(/[-_:\s]/g, '')
                                     .toLowerCase();
        const all = getAll();
        const found = all.find(cmd => {
            const cleanCmd = cmd.replace(/^[a-z]+:/i, '').replace(/[-_:\s]/g, '').toLowerCase();
            return cleanCmd === cleanTarget;
        });
        return found || commandId;
    }

    // Same TTL as Persistent_settings_v2: an intent older than this belongs to a previous launch.
    const PRESET_INTENT_TTL_MS = 5000;

    /**
     * Returns the active preset name only if it targets this command and is fresh.
     * @param {string} resolvedName
     * @param {string} commandName
     * @returns {string|null}
     */
    function getFreshActivePresetName(resolvedName, commandName) {
        const active = window.__pcmc_active_preset;
        if (!active || !active.name) return null;
        const keys = [commandToKey(resolvedName), commandToKey(commandName)];
        if (!keys.includes(active.command)) return null;
        const age = Date.now() - active.createdAt;
        if (!Number.isFinite(age) || age < 0 || age > PRESET_INTENT_TTL_MS) return null;
        return active.name;
    }

    /**
     * Выполнить команду или пресет
     * @param {string} commandName - Имя команды (например, 'command:extrude' или 'LINE')
     * @param {object} [args={}] - Аргументы команды или опции { presetName }
     * @returns {boolean} - true если команда отправлена
     */
    function execute(commandName, args = {}) {
        if (!commandName) return false;

        const resolvedName = resolveCommandId(commandName);

        const presetName = (args && typeof args === 'object' && args.presetName)
            ? args.presetName
            : getFreshActivePresetName(resolvedName, commandName);

        // Диспатч cancelable-события 'cmdhub:execute-command'
        const interceptEvent = new CustomEvent('cmdhub:execute-command', {
            detail: { commandId: resolvedName, originalCommandId: commandName, presetName: presetName || null },
            cancelable: true
        });
        if (!window.dispatchEvent(interceptEvent)) {
            return false;
        }

        // Кастомные обработчики (макросы) имеют наивысший приоритет
        if (customHandlers.has(resolvedName)) {
            try {
                customHandlers.get(resolvedName)(args);
            } catch (e) {
                console.error('[PCMC] [Commands] Custom handler execution error:', e);
            }
            return true;
        }
        if (customHandlers.has(commandName)) {
            try {
                customHandlers.get(commandName)(args);
            } catch (e) {
                console.error('[PCMC] [Commands] Custom handler execution error:', e);
            }
            return true;
        }

        // Активация пресета при наличии presetName
        if (presetName) {
            const cmdKey = commandToKey(resolvedName) || commandToKey(commandName);
            const presets = getPresets(resolvedName) || getPresets(commandName);
            const presetData = presets ? presets[presetName] : null;
            if (presetData) {
                window.__pcmc_active_preset = {
                    command: cmdKey,
                    name: presetName,
                    data: presetData, // Полный объект пресета {controls, _ts, keys}
                    createdAt: Date.now()
                };
            }
        }

        // Отправляем команду напрямую в ядро Electron
        const emitArgs = (args && typeof args === 'object' && !args.presetName) ? args : {};
        originalEmit('menu-command', emitArgs, resolvedName);
        return true;
    }

    // 4. ПУБЛИЧНЫЙ API ДЛЯ МОДОВ
    window.PCMC_Commands = {
        COMMAND_KEY_OVERRIDES: COMMAND_KEY_OVERRIDES,
        commandToKey: commandToKey,
        resolveCommandId: resolveCommandId,
        prettyName: prettyName,
        getPresets: getPresets,
        hasPreset: hasPreset,
        registerSource: registerSource,
        unregisterSource: unregisterSource,
        notifyChanged: notifyChanged,
        getAll: getAll,
        search: search,
        execute: execute,

        /**
         * Регистрация кастомной команды (например, макроса или мода), чтобы она появлялась в Command Hub
         * и активировалась по шорткатам atom-keymap через DOM-события.
         * @param {string} commandName - Имя (напр. 'command:pcmc-mod:custom-toolbars')
         * @param {function} handler - Функция-обработчик
         * @param {object} [meta] - Метаданные команды ({ type, title, icon, category })
         */
        registerCustomCommand: function(commandName, handler, meta) {
            if (!commandName || typeof handler !== 'function') return;
            customHandlers.set(commandName, handler);
            knownCommands.add(commandName);
            dynamicCommands.add(commandName);

            // Сохранение метаданных (с безопасными значениями по умолчанию)
            if (meta && typeof meta === 'object') {
                const isMod = !!(meta.isModifier || meta.type === 'modifier' || meta.category === 'modifier');
                commandMeta.set(commandName, {
                    type:       meta.type       || (isMod ? 'modifier' : 'action'),  // 'action' | 'ui' | 'modifier'
                    title:      meta.title      || null,
                    icon:       meta.icon       || null,
                    category:   meta.category   || (isMod ? 'modifier' : null),
                    isModifier: isMod
                });

                // Авто-регистрация иконки в IconManager при наличии SVG
                if (meta.icon && window.PCMC_IconManager && typeof window.PCMC_IconManager.registerCommandIcon === 'function') {
                    window.PCMC_IconManager.registerCommandIcon(commandName, meta.icon);
                }
            }

            // Регистрация capture-слушателя на window для перехвата CustomEvent от atom-keymap
            if (customDomListeners.has(commandName)) {
                window.removeEventListener(commandName, customDomListeners.get(commandName), true);
            }
            const domListener = function(e) {
                execute(commandName, e && e.detail);
            };
            customDomListeners.set(commandName, domListener);
            window.addEventListener(commandName, domListener, true);

            notifyChanged();
            scheduleSave();
        },

        /**
         * Псевдоним для совместимости с внешними модами
         */
        registerCommand: function(commandName, handler, meta) {
            return this.registerCustomCommand(commandName, handler, meta);
        },

        /**
         * Удаление кастомной команды
         */
        unregisterCustomCommand: function(commandName) {
            if (!commandName) return;
            customHandlers.delete(commandName);
            commandMeta.delete(commandName);
            knownCommands.delete(commandName);
            dynamicCommands.delete(commandName);

            if (customDomListeners.has(commandName)) {
                window.removeEventListener(commandName, customDomListeners.get(commandName), true);
                customDomListeners.delete(commandName);
            }

            notifyChanged();
            scheduleSave();
        },

        /**
         * Получить метаданные команды по ID
         * @param {string} commandId
         * @returns {object|null}
         */
        getCommandMeta: function(commandId) {
            return commandMeta.get(commandId) || null;
        },

        /**
         * Проверить, является ли команда модификатором
         * @param {string} commandId
         * @returns {boolean}
         */
        isModifier: function(commandId) {
            const m = commandMeta.get(commandId);
            return !!(m && (m.isModifier || m.type === 'modifier' || m.category === 'modifier'));
        },

        /**
         * Получить список идентификаторов команд по типу ('action' | 'ui')
         * @param {string} type
         * @returns {Array<string>}
         */
        getCommandsByType: function(type) {
            const result = [];
            for (const [id, meta] of commandMeta) {
                if (meta.type === type) result.push(id);
            }
            return result;
        },

        /**
         * Получить копию всех зарегистрированных метаданных
         * @returns {object}
         */
        getAllCommandsMeta: function() {
            const out = {};
            for (const [id, meta] of commandMeta) {
                out[id] = { ...meta };
            }
            return out;
        },

        /**
         * Получить актуальный список всех известных приложению команд
         * @returns {Array<string>}
         */
        getAvailableCommands: function() {
            return getAll();
        },
        
        /**
         * Возвращает детектированный тип лицензии 
         * @returns {string} 'studio' или 'indie'
         */
        getLicenseType: function() {
            return detectedLicense;
        },

        /**
         * Безопасная подписка на команды
         */
        onCommand: function(commandName, callback) {
            originalAddEventListener.call(window, commandName, callback);
        }
    };

    // Инициируем сохранение полного словаря при старте
    scheduleSave();

    if (localStorage.getItem('pcmc_ghost_mode') !== '1') {
        console.log('%c[PCMC] %cCommands Core Initialized.', 'color: #3b82f6; font-weight: bold;', 'color: white;');
    }
})();