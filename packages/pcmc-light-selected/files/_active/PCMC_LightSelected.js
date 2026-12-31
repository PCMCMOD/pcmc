/** LightSelected 1.9.9 — fix open models (Shell/Sheet) classified as curves. */
;(function () {
    'use strict';
    const VERSION = '1.9.9';
    const KEY = 'pcmc_lightselected';
    const CHANNELS = { solid: 'lightselected_solid', curve: 'lightselected_curve', edge: 'lightselected_edge', face: 'lightselected_face', uvU: 'lightselected_uv_u', uvV: 'lightselected_uv_v' };
    const NATIVE_UV_CHANNEL = 'lightselected_uv_native';
    const EMPTY_UV_PATHS = [];
    const BUTTON = 'pcmc-lightselected-button';
    const COMMAND = 'command:pcmc-mod:lightselected';
    const ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m12 6 6 3.5v7L12 20l-6-3.5v-7L12 6Zm-6 3.5 6 3.5 6-3.5M12 13v7M12 1v2M3 5l2 2m14 0 2-2M1 13h2m18 0h2"/></svg>';
    const I18N = {
        en: {
            btnOn: 'LightSelected: enabled. Right-click for settings',
            btnOff: 'LightSelected: disabled. Right-click for settings',
            btnWaiting: 'LightSelected: waiting for PCMC Editor',
            dialogAria: 'LightSelected — settings',
            instantHint: 'Changes apply immediately',
            colorsTitle: 'Highlight colors',
            catSolid: 'Solids',
            catCurveStart: 'Curve: start',
            catCurveEnd: 'Curve: end',
            catEdge: 'Edges',
            catFace: 'Faces',
            catUvU: 'UV: U lines',
            catUvV: 'UV: V lines',
            showCategory: 'Show: {name}',
            curveStartLabel: 'Spline start label',
            close: 'Close',
            closeAria: 'Close settings',
            widthLabel: 'Width, px',
            widthAria: 'Highlight width',
            widthNumAria: 'Highlight width in pixels',
            glowLabel: 'Neon glow',
            glowAria: 'Neon glow intensity',
            nativeNoThree: '3D unavailable: THREE not found (enable SubD Engine). Using Canvas.',
            nativeNoBridge: '3D unavailable: PCMC_Editor.nativeThree is missing. Using Canvas.',
            nativeNoChannel: '3D unavailable: failed to create nativeThree channel. Using Canvas.',
            nativeHint: '3D: UV lines only, width and glow in CSS pixels; requires SubD Engine / THREE.',
            uvToggle: 'Show UV for selected surfaces',
            uvMode: 'UV mode',
            uvModeGrid: 'Grid',
            uvModeArrows: 'Corner arrows',
            uvRenderer: 'UV renderer',
            uvRendererNative: '3D (experimental)',
            uvDensity: 'UV density',
            uvOffsetU: 'Offset U, %',
            uvOffsetV: 'Offset V, %',
            uvWidth: 'UV width, px',
            uvGlow: 'UV glow',
            uvCorner: 'Corner',
            uvFixedScale: 'Fixed screen scale',
            uvArrowSize: 'Arrow size, %',
            uvFixedPixels: 'Fixed size, px',
            uvFixedHint: 'On faces smaller than the fixed size, enable "Do not clip arrows".',
            uvKeepAspect: 'Keep aspect ratio',
            uvNoClip: 'Do not clip arrows',
            uvArrowWidth: 'Arrow width, px',
            uvArrowOffsetU: 'Offset U side, %',
            uvArrowOffsetV: 'Offset V side, %'
        },
        ru: {
            btnOn: 'LightSelected: включён. ПКМ — настройки',
            btnOff: 'LightSelected: выключен. ПКМ — настройки',
            btnWaiting: 'LightSelected: ожидание PCMC Editor',
            dialogAria: 'LightSelected — настройки',
            instantHint: 'Изменения применяются сразу',
            colorsTitle: 'Цвета подсветки',
            catSolid: 'Солиды',
            catCurveStart: 'Сплайн: начало',
            catCurveEnd: 'Сплайн: конец',
            catEdge: 'Рёбра',
            catFace: 'Поверхности',
            catUvU: 'UV: линии U',
            catUvV: 'UV: линии V',
            showCategory: 'Показывать: {name}',
            curveStartLabel: 'Текст в начале сплайна',
            close: 'Закрыть',
            closeAria: 'Закрыть настройки',
            widthLabel: 'Толщина, px',
            widthAria: 'Толщина подсветки',
            widthNumAria: 'Толщина подсветки в пикселях',
            glowLabel: 'Неоновое свечение',
            glowAria: 'Интенсивность неонового свечения',
            nativeNoThree: '3D недоступен: не найден THREE (включите SubD Engine). Сейчас используется Canvas.',
            nativeNoBridge: '3D недоступен: нет канала PCMC_Editor.nativeThree. Сейчас используется Canvas.',
            nativeNoChannel: '3D недоступен: не удалось создать канал nativeThree. Сейчас используется Canvas.',
            nativeHint: '3D: только UV-линии, толщина и свечение в CSS-пикселях; требуется SubD Engine / THREE.',
            uvToggle: 'Показывать UV выбранных поверхностей',
            uvMode: 'Режим UV',
            uvModeGrid: 'Сетка',
            uvModeArrows: 'Угловые стрелки',
            uvRenderer: 'Отрисовка UV',
            uvRendererNative: '3D (эксперимент)',
            uvDensity: 'Плотность UV',
            uvOffsetU: 'Сдвиг U, %',
            uvOffsetV: 'Сдвиг V, %',
            uvWidth: 'Толщина UV, px',
            uvGlow: 'Свечение UV',
            uvCorner: 'Сторона',
            uvFixedScale: 'Единый экранный масштаб',
            uvArrowSize: 'Размер стрелок, %',
            uvFixedPixels: 'Фиксированный размер, px',
            uvFixedHint: 'На грани меньше заданного размера включите «Не обрезать стрелки».',
            uvKeepAspect: 'Сохранять пропорции',
            uvNoClip: 'Не обрезать стрелки',
            uvArrowWidth: 'Толщина стрелок, px',
            uvArrowOffsetU: 'Отступ стороны U, %',
            uvArrowOffsetV: 'Отступ стороны V, %'
        }
    };

    /** Resolve active UI language ('ru' or 'en') from pls_boot_lang or browser locale. */
    function getLang() {
        let raw = '';
        try {
            const stored = localStorage.getItem('pls_boot_lang') || '';
            raw = /^[a-z]{2}(-[a-z]{2})?$/i.test(stored) ? stored : '';
        } catch (_) {}
        const fallback = typeof navigator !== 'undefined' ? navigator.language : '';
        const effective = (raw || fallback || 'en').toLowerCase();
        return effective.startsWith('ru') ? 'ru' : 'en';
    }

    /** Format a localized string with optional {placeholder} substitutions. */
    function t(key, vars = {}) {
        const dict = I18N[getLang()] || I18N.en;
        const template = dict[key] || I18N.en[key] || key;
        return template.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
    }

    window.PCMC_LightSelected?.dispose();
    const api = window.__plasticity_mods_api;
    const defaults = {
        enabled: true, width: 2, glow: 12, curveEnd: '#ff4fd8', curveStartText: 'Start',
        uvEnabled: true, uvMode: 'grid', uvRenderer: 'canvas', uvDensity: 5, uvOffsetU: 0, uvOffsetV: 0, uvWidth: 1, uvGlow: 3,
        uvArrowCorner: 'minMin', uvArrowSize: 18, uvArrowWidth: 2, uvArrowOffsetU: 5, uvArrowOffsetV: 5,
        uvArrowKeepAspect: true, uvArrowClip: true, uvArrowFixedScale: false, uvArrowFixedPixels: 48,
        visible: { solid: true, curve: true, edge: true, face: true, uvU: true, uvV: true },
        colors: { solid: '#62e6ff', curve: '#d28cff', edge: '#a3ff5f', face: '#ffb84d', uvU: '#ff4f5e', uvV: '#39d98a' }
    };
    const state = {
        disposed: false, ready: false, generation: 0, paths: emptyPaths(), curveStarts: [], labelLayer: null,
        uvDiagnostics: [], uvCache: new Map(), uvTrimCache: new Map(), edgeCache: new Map(), lastBuildMs: 0,
        cameraDependent: false, cameraCache: new Float32Array(34), hasCameraCache: false,
        subscriptions: [], timer: null, monitor: null, frame: null, resumeTimer: null, saveTimer: null,
        uiRefreshTimer: null, commandActive: false, error: '', commands: null,
        uvRendererActive: 'canvas', nativeUvReason: '', nativeHintEl: null
    };
    const nativeUv = { channel: null, pathsU: null, pathsV: null, materials: [], colorU: '', colorV: '', width: 0, glow: 0 };
    let bridge = null;
    let button = null;
    let dialog = null;
    let dialogEvents = null;
    let settings = loadSettings();

    /** Reject empty/boolean/non-numeric values before clamping into range. */
    function clampNumber(value, min, max, fallback, round = false) {
        if (value === null || value === '' || typeof value === 'boolean') return fallback;
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return fallback;
        const result = round ? Math.round(parsed) : parsed;
        return Math.min(max, Math.max(min, result));
    }

    /** Accept only 6-digit hex color strings. */
    function pickHex(value, fallback) {
        return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    }

    /** Normalize per-category colors, keeping legacy single-color compatibility. */
    function normalizeColors(value) {
        const legacyColor = pickHex(value.color, null);
        return Object.fromEntries(Object.entries(defaults.colors).map(([name, color]) => [
            name, pickHex(value.colors?.[name], legacyColor || color)
        ]));
    }

    /** Normalize per-category visibility flags, keeping legacy glowEnabled compatibility. */
    function normalizeVisible(value) {
        return Object.fromEntries(Object.keys(defaults.visible).map(name => [
            name, typeof value.visible?.[name] === 'boolean' ? value.visible[name] :
                (typeof value.glowEnabled?.[name] === 'boolean' ? value.glowEnabled[name] : true)
        ]));
    }

    /** Normalize core appearance and spline start label options. */
    function normalizeCore(value) {
        return {
            enabled: typeof value.enabled === 'boolean' ? value.enabled : defaults.enabled,
            width: clampNumber(value.width, 1, 8, defaults.width),
            glow: clampNumber(value.glow, 0, 30, defaults.glow),
            curveEnd: pickHex(value.curveEnd, defaults.curveEnd),
            curveStartText: typeof value.curveStartText === 'string' ? value.curveStartText.slice(0, 40) : defaults.curveStartText
        };
    }

    /** Normalize UV grid mode options. */
    function normalizeUvGrid(value) {
        return {
            uvEnabled: typeof value.uvEnabled === 'boolean' ? value.uvEnabled : defaults.uvEnabled,
            uvMode: ['grid', 'arrows'].includes(value.uvMode) ? value.uvMode : defaults.uvMode,
            uvRenderer: ['canvas', 'native'].includes(value.uvRenderer) ? value.uvRenderer : defaults.uvRenderer,
            uvDensity: clampNumber(value.uvDensity, 1, 5, defaults.uvDensity, true),
            uvOffsetU: clampNumber(value.uvOffsetU, -50, 50, defaults.uvOffsetU),
            uvOffsetV: clampNumber(value.uvOffsetV, -50, 50, defaults.uvOffsetV),
            uvWidth: clampNumber(value.uvWidth, 0.5, 4, defaults.uvWidth),
            uvGlow: clampNumber(value.uvGlow, 0, 20, defaults.uvGlow)
        };
    }

    /** Normalize UV corner arrow options. */
    function normalizeUvArrows(value) {
        return {
            uvArrowCorner: ['minMin', 'maxMin', 'maxMax', 'minMax'].includes(value.uvArrowCorner) ? value.uvArrowCorner : defaults.uvArrowCorner,
            uvArrowSize: clampNumber(value.uvArrowSize, 3, 45, defaults.uvArrowSize),
            uvArrowWidth: clampNumber(value.uvArrowWidth, 0.5, 8, defaults.uvArrowWidth),
            uvArrowOffsetU: clampNumber(value.uvArrowOffsetU, 0, 40, defaults.uvArrowOffsetU),
            uvArrowOffsetV: clampNumber(value.uvArrowOffsetV, 0, 40, defaults.uvArrowOffsetV),
            uvArrowKeepAspect: typeof value.uvArrowKeepAspect === 'boolean' ? value.uvArrowKeepAspect : defaults.uvArrowKeepAspect,
            uvArrowClip: typeof value.uvArrowClip === 'boolean' ? value.uvArrowClip : defaults.uvArrowClip,
            uvArrowFixedScale: typeof value.uvArrowFixedScale === 'boolean' ? value.uvArrowFixedScale : defaults.uvArrowFixedScale,
            uvArrowFixedPixels: clampNumber(value.uvArrowFixedPixels, 8, 240, defaults.uvArrowFixedPixels)
        };
    }

    /** Normalize UV grid and corner arrow options. */
    function normalizeUv(value) {
        return { ...normalizeUvGrid(value), ...normalizeUvArrows(value) };
    }

    /** Validate persisted or user-provided appearance options. */
    function normalize(value) {
        const source = value && typeof value === 'object' ? value : {};
        return { ...normalizeCore(source), ...normalizeUv(source), visible: normalizeVisible(source), colors: normalizeColors(source) };
    }

    /** Return an isolated snapshot of settings without exposing mutable nested objects. */
    function cloneSettings(source = settings) {
        return { ...source, visible: { ...source.visible }, colors: { ...source.colors } };
    }

    /** Create independent path arrays for every selection category. */
    function emptyPaths() { return { solid: [], curve: [], edge: [], face: [], uvU: [], uvV: [] }; }

    /** Read settings without preventing startup when storage is unavailable. */
    function loadSettings() {
        try { return normalize(api?.storage?.get(KEY) || {}); }
        catch (error) { console.warn('[LightSelected] Settings unavailable', error); return normalize({}); }
    }

    /** Persist settings independently of rendering. */
    function saveSettings() {
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
        try { api?.storage?.set(KEY, cloneSettings()); }
        catch (error) { console.warn('[LightSelected] Could not save settings', error); }
    }

    /** Coalesce frequent slider updates before writing settings to disk. */
    function scheduleSave(delay = 180) {
        clearTimeout(state.saveTimer);
        state.saveTimer = setTimeout(saveSettings, delay);
    }

    /** Convert a PCMC selection ID into a body or sub-element descriptor. */
    function parseId(raw) {
        const parts = String(raw).split(':');
        const value = parts[parts.length - 1];
        const match = /^(\d+)(?:([fevc])(\d+))?$/i.exec(value);
        if (!match || (match[2] && !['f', 'e'].includes(match[2].toLowerCase()))) return null;
        const kind = match[2]?.toLowerCase() || 'body';
        // Prefix 6: can represent Shell (open models) as well as WireBody, so defer classification to topology.
        return { body: Number(match[1]), kind, entity: match[3] !== undefined ? Number(match[3]) : null, category: undefined };
    }

    /** Include whole-body collections when the bridge does not expose plain IDs. */
    function bodyDescriptors(selected) {
        const descriptors = [];
        for (const name of ['solids', 'sheets', 'curves', 'wires']) {
            for (const view of selected?.[name] || []) {
                const id = view.userData?.versionId ?? view.versionId;
                if (id !== undefined) {
                    descriptors.push({ body: Number(id), kind: 'body', entity: null, category: name === 'curves' || name === 'wires' ? 'curve' : 'solid' });
                }
            }
        }
        return descriptors;
    }

    /** Group mixed selection by body and merge duplicate descriptors without losing category hints. */
    function selectionGroups() {
        const descriptors = bridge.getSelectedIds().map(parseId).filter(Boolean);
        descriptors.push(...bodyDescriptors(bridge.getSelected()));
        const groups = new Map();
        for (const item of descriptors) {
            if (!Number.isSafeInteger(item.body)) continue;
            if (!groups.has(item.body)) groups.set(item.body, new Map());
            const bodyMap = groups.get(item.body);
            const key = `${item.kind}:${item.entity}`;
            const existing = bodyMap.get(key);
            if (!existing) bodyMap.set(key, item);
            else if (!existing.category && item.category) bodyMap.set(key, { ...existing, category: item.category });
        }
        return groups;
    }

    /** Resolve selected topological edges and retain their visual category. */
    function resolveEdges(model, descriptors, view) {
        const items = [...descriptors.values()];
        const edges = bridge.safeGetEdges(model);
        const wholeBody = items.find(item => item.kind === 'body');
        if (wholeBody) return { [wholeBody.category || inferBodyCategory(model, view)]: edges };
        const selected = new Set(items.filter(item => item.kind === 'e').map(item => item.entity));
        const result = selected.size ? edges.filter(edge => selected.has(Number(edge.Id()))) : [];
        const faces = new Set(items.filter(item => item.kind === 'f').map(item => item.entity));
        const grouped = { edge: result, face: [] };
        if (!faces.size || !bridge.safeGetFaces) return grouped;
        for (const face of bridge.safeGetFaces(model)) {
            if (faces.has(Number(face.Id()))) grouped.face.push(...bridge.safeGetEdges(face));
        }
        return grouped;
    }

    /** Distinguish wires/curves from solids, sheets, and open shells using names and face count. */
    function inferBodyCategory(model, view) {
        const modelName = String(model?.constructor?.name || model?.Class?.() || '').toLowerCase();
        const viewName = String(view?.constructor?.name || '').toLowerCase();
        const name = `${modelName} ${viewName}`;
        if (name.includes('solid') || name.includes('sheet') || name.includes('shell')) return 'solid';
        if (name.includes('wire') || name.includes('curve')) return 'curve';
        if (typeof bridge.safeGetFaces === 'function') return bridge.safeGetFaces(model).length > 0 ? 'solid' : 'curve';
        return 'solid';
    }

    /** Reject incomplete or non-finite paths before passing them to the renderer. */
    function validPath(path) {
        if (path instanceof Float32Array) return path.length >= 6 && path.length % 3 === 0 && path.every(Number.isFinite);
        return Array.isArray(path) && path.length >= 2 && path.every(point =>
            Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z));
    }

    /** Count total paths currently collected across all categories. */
    function totalPathCount(paths) {
        return Object.values(paths).reduce((sum, values) => sum + values.length, 0);
    }

    /** Return true as soon as any category holds at least one sampled path. */
    function hasAnyPaths(paths) {
        for (const key in paths) if (paths[key].length) return true;
        return false;
    }

    /** Extract the first or last 3D point from a Float32Array or point array. */
    function pathEndpoint(path, atEnd = false) {
        if (path instanceof Float32Array) {
            const offset = atEnd ? path.length - 3 : 0;
            return { x: path[offset], y: path[offset + 1], z: path[offset + 2] };
        }
        return atEnd ? path[path.length - 1] : path[0];
    }

    /** Read an edge's parametric interval across known Parasolid wrapper shapes. */
    function readEdgeInterval(edge) {
        try {
            const interval = edge?.GetInterval?.();
            if (!interval) return null;
            const min = typeof interval.Get === 'function' ? interval.Get(0) : (interval.tmin ?? interval.start ?? interval.min);
            const max = typeof interval.Get === 'function' ? interval.Get(1) : (interval.tmax ?? interval.end ?? interval.max);
            return Number.isFinite(min) && Number.isFinite(max) ? [min, max] : null;
        } catch (_) { return null; }
    }

    /** Evaluate a parametric endpoint directly so straight edges ignore vertex-list ordering. */
    function evalEdgeEndpoint(edge, atEnd, fallback) {
        const interval = readEdgeInterval(edge);
        if (interval && typeof edge?.GetPoint === 'function') {
            try {
                const point = edge.GetPoint(atEnd ? interval[1] : interval[0]);
                if ([point?.x, point?.y, point?.z].every(Number.isFinite)) return { x: point.x, y: point.y, z: point.z };
            } catch (_) {}
        }
        return fallback;
    }

    /** Return an edge path oriented from parametric tMin toward tMax for 2-point line segments. */
    function orientLinePath(points, startPoint) {
        if (!(points instanceof Float32Array) || points.length !== 6 || !startPoint) return points;
        const first = pathEndpoint(points, false), last = pathEndpoint(points, true);
        if (squaredDistance(startPoint, last) >= squaredDistance(startPoint, first)) return points;
        return new Float32Array([last.x, last.y, last.z, first.x, first.y, first.z]);
    }

    /** Compute a quantized spatial key so touching polyline endpoints share a graph node. */
    function vertexKey(point, tolerance) {
        return ['x', 'y', 'z'].map(axis => Math.round(point[axis] / tolerance)).join(':');
    }

    /** Derive endpoint matching tolerance proportional to the curve's spatial extent. */
    function polylineTolerance(records) {
        const points = records.flatMap(record => [record.start, record.end]);
        const bounds = pointsBounds(points);
        const extent = Math.sqrt(squaredDistance(bounds.min, bounds.max));
        return Math.max(1e-5, (Number.isFinite(extent) ? extent : 0) * 1e-5);
    }

    /** Build vertex incidence counts for a set of curve edge records. */
    function buildCurveNodes(records, tolerance) {
        const nodes = new Map();
        const touch = (point, isStart, edgeId) => {
            const key = vertexKey(point, tolerance);
            if (!nodes.has(key)) nodes.set(key, { point, degree: 0, out: 0, minEdgeId: edgeId });
            const node = nodes.get(key);
            node.degree++;
            if (isStart) node.out++;
            node.minEdgeId = Math.min(node.minEdgeId, edgeId);
        };
        for (const record of records) {
            touch(record.start, true, record.id);
            touch(record.end, false, record.id);
        }
        return nodes;
    }

    /** Pick the true start vertex of an open polyline or a deterministic start on a closed loop. */
    function resolveCurveStart(records) {
        if (!records.length) return null;
        if (records.length === 1) return records[0].start;
        const nodes = buildCurveNodes(records, polylineTolerance(records));
        const open = [...nodes.values()].filter(node => node.degree === 1);
        if (open.length) {
            open.sort((a, b) => (b.out - a.out) || (a.minEdgeId - b.minEdgeId));
            return open[0].point;
        }
        const first = [...records].sort((a, b) => a.id - b.id)[0];
        return first.start;
    }

    /** Sample deduplicated edges for one category using a shared time-slice budget. */
    async function sampleCategoryEdges(body, category, edges, paths, generation, budget) {
        const seen = new Set();
        const records = [];
        const isCurve = category === 'curve';
        for (const edge of edges) {
            if (generation !== state.generation || state.disposed) return null;
            const id = edge.Id();
            if (seen.has(id)) continue;
            seen.add(id);
            const entry = getCachedEdgeEntry(body, edge, id, category, budget.quality);
            if (entry.valid) {
                paths[category].push(entry.points);
                if (isCurve) records.push({ id: Number(id), start: entry.start, end: entry.end });
            }
            if (++budget.count % 16 === 0 && performance.now() - budget.sliceStart >= 10) {
                await new Promise(resolve => setTimeout(resolve, 0));
                budget.sliceStart = performance.now();
            }
        }
        return records;
    }

    /** Sample each topological edge once per body, yielding across large selections. */
    async function sampleBody(body, descriptors, paths, labels, generation, budget) {
        const item = bridge.lookupItem(body);
        const model = item?.model;
        if (!model) return;
        const resolved = resolveEdges(model, descriptors, item?.view);
        const categories = Array.isArray(resolved) ? { solid: resolved } : resolved;
        const pathsBefore = totalPathCount(paths);
        for (const [category, edges] of Object.entries(categories)) {
            const records = await sampleCategoryEdges(body, category, edges, paths, generation, budget);
            if (records === null) return;
            const start = category === 'curve' ? resolveCurveStart(records) : null;
            if (start) labels.push(start);
        }
        const pathsAfter = totalPathCount(paths);
        await appendFaceUvGrid(body, item, model, descriptors, paths, generation);
        await appendSurfaceSilhouettes(item, descriptors, paths, pathsAfter > pathsBefore, generation);
    }

    /** Return the render object corresponding to a topological face in the visible LOD. */
    function findFaceView(item, entityId) {
        const view = item?.view;
        const list = group => bridge.getGroupItems?.(group) || (Array.isArray(group) ? group : []);
        const lods = view?._lods ? list(view._lods) : [];
        for (const lod of lods) {
            const face = list(lod.faces).find(value => Number(value.entityId) === entityId);
            if (face) return face;
        }
        return list(view?.faces).find(value => Number(value.entityId) === entityId) || null;
    }

    /** Draw whole selected faces and mesh-only solids as camera-dependent silhouettes. */
    async function appendSurfaceSilhouettes(item, descriptors, paths, hasVisibleOutline, generation) {
        const items = [...descriptors.values()];
        const faceIds = items.filter(value => value.kind === 'f').map(value => value.entity);
        if (settings.visible.face) for (const [index, id] of faceIds.entries()) {
            if (generation !== state.generation || state.disposed) return;
            appendMeshSilhouettes(findFaceView(item, id), paths.face);
            if ((index + 1) % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0));
        }
        const hasWholeBody = items.some(value => value.kind === 'body');
        if (hasWholeBody && !hasVisibleOutline && settings.visible.solid)
            appendMeshSilhouettes(getSurfaceRoots(item), paths.solid);
    }

    /** Collect regular, LOD and per-face render objects across Plasticity versions. */
    function getSurfaceRoots(item) {
        const view = item?.view;
        if (!view) return [];
        const list = group => bridge.getGroupItems?.(group) || (Array.isArray(group) ? group : []);
        const roots = [view, ...list(view.faces)];
        for (const lod of list(view._lods)) roots.push(lod, ...list(lod.faces));
        return [...new Set(roots)];
    }

    /** Extract visible 3D silhouette segments from one or more indexed render meshes. */
    function appendMeshSilhouettes(root, destination) {
        const camera = bridge.overlay?.cameraCache;
        if (!camera) return;
        const meshes = collectMeshes(root);
        for (const mesh of meshes) {
            const segments = getMeshSilhouette(mesh, camera);
            if (segments.length) state.cameraDependent = true;
            destination.push(...segments);
        }
    }

    /** Collect actual geometry holders without changing the Three.js scene graph. */
    function collectMeshes(root) {
        const result = [];
        const visit = object => {
            if (!object) return;
            if (object.geometry?.attributes?.position || object.geometry?.getAttribute?.('position')) result.push(object);
            for (const child of object.children || []) visit(child);
        };
        for (const item of Array.isArray(root) ? root : [root]) {
            if (typeof item?.traverse === 'function') item.traverse(visit);
            else visit(item);
        }
        return [...new Set(result)];
    }

    /** Reuse cached UV paths and refresh LRU recency. */
    function applyCachedUv(cacheKey, cached, paths) {
        paths.uvU.push(...cached.uvU);
        paths.uvV.push(...cached.uvV);
        state.uvDiagnostics.push(...cached.diagnostics);
        state.uvCache.delete(cacheKey);
        state.uvCache.set(cacheKey, cached);
    }

    /** Compute mesh-based UV grid lines and fall back to CAD surface evaluation. */
    function buildFaceUvGrid(body, id, face, meshes, paths, beforeU, beforeV) {
        const trim = createPlanarTrimClipper(face) || createFaceClipper(meshes);
        for (const mesh of meshes) {
            const segments = getMeshUvSegments(mesh, settings.uvDensity, settings.uvOffsetU, settings.uvOffsetV);
            paths.uvU.push(...trimMeshUvSegments(segments.u, trim));
            paths.uvV.push(...trimMeshUvSegments(segments.v, trim));
        }
        if (meshes.length) state.uvDiagnostics.push({ face: id, method: 'render-mesh', meshCount: meshes.length,
            clipping: trim?.kind || 'unavailable' });
        if (paths.uvU.length === beforeU && paths.uvV.length === beforeV)
            appendCadUvGrid(face, paths, trim, body);
    }

    /** Build UV paths for a single uncached face and store them in the LRU cache. */
    function buildAndCacheFaceUv(body, item, id, face, paths) {
        const beforeU = paths.uvU.length, beforeV = paths.uvV.length;
        const beforeDiagnostics = state.uvDiagnostics.length;
        const meshes = collectMeshes(findFaceView(item, id));
        if (settings.uvMode === 'arrows') {
            const clipper = settings.uvArrowClip ? createPlanarTrimClipper(face) || createFaceClipper(meshes) : null;
            appendCadUvArrows(face, paths, clipper, body);
        } else {
            buildFaceUvGrid(body, id, face, meshes, paths, beforeU, beforeV);
        }
        cacheUvPaths(`${body}:${id}`, paths, beforeU, beforeV, beforeDiagnostics);
    }

    /** Build U and V isoparametric paths from mesh UVs or the CAD face API. */
    async function appendFaceUvGrid(body, item, model, descriptors, paths, generation) {
        if (!settings.uvEnabled) return;
        const faceIds = [...descriptors.values()].filter(value => value.kind === 'f').map(value => value.entity);
        if (!faceIds.length) return;
        const faces = new Map(bridge.safeGetFaces(model).map(face => [Number(face.Id()), face]));
        for (const [index, id] of faceIds.entries()) {
            if (generation !== state.generation || state.disposed) return;
            const cacheKey = `${body}:${id}`, cached = state.uvCache.get(cacheKey);
            if (cached) applyCachedUv(cacheKey, cached, paths);
            else buildAndCacheFaceUv(body, item, id, faces.get(Number(id)), paths);
            if ((index + 1) % 4 !== 0 || index + 1 >= faceIds.length) continue;
            if (index === 3) { state.paths = { ...paths, uvU: paths.uvU.slice(), uvV: paths.uvV.slice() }; render(); }
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }

    /** Cache per-face paths so additive selection does not rebuild old faces. */
    function cacheUvPaths(key, paths, beforeU, beforeV, beforeDiagnostics) {
        state.uvCache.set(key, { uvU: paths.uvU.slice(beforeU), uvV: paths.uvV.slice(beforeV),
            diagnostics: state.uvDiagnostics.slice(beforeDiagnostics) });
        while (state.uvCache.size > 64) state.uvCache.delete(state.uvCache.keys().next().value);
    }

    /** Resolve and cache parametric endpoints/orientation for straight curve segments only. */
    function orientCurveEntry(edge, entry) {
        if (!entry.valid || entry.oriented) return entry;
        const isLine = entry.points instanceof Float32Array && entry.points.length === 6;
        if (isLine) {
            entry.start = evalEdgeEndpoint(edge, false, pathEndpoint(entry.points, false));
            entry.end = evalEdgeEndpoint(edge, true, pathEndpoint(entry.points, true));
            entry.points = orientLinePath(entry.points, entry.start);
        } else {
            entry.start = pathEndpoint(entry.points, false);
            entry.end = pathEndpoint(entry.points, true);
        }
        entry.oriented = true;
        return entry;
    }

    /** Reuse sampled CAD edges, validity flags, and curve endpoints across selection updates. */
    function getCachedEdgeEntry(body, edge, edgeId, category, quality) {
        const key = `${body}:${edgeId}`;
        const cached = state.edgeCache.get(key);
        if (cached) return category === 'curve' ? orientCurveEntry(edge, cached) : cached;
        const points = bridge.getEdgePoints(edge, 64, quality);
        const entry = { points, valid: validPath(points), start: null, end: null, oriented: false };
        if (category === 'curve') orientCurveEntry(edge, entry);
        state.edgeCache.set(key, entry);
        while (state.edgeCache.size > 16384) state.edgeCache.delete(state.edgeCache.keys().next().value);
        return entry;
    }

    /** Compute arrow start/end UV interval along one axis honoring overflow settings. */
    function arrowAxisSpan(origin, size, isMax, allowOverflow) {
        const start = isMax ? (allowOverflow ? origin - size : Math.max(0, origin - size)) : origin;
        const end = isMax ? origin : (allowOverflow ? origin + size : Math.min(1, origin + size));
        return [start, end];
    }

    /** Record diagnostic metadata for arrow generation on a face. */
    function recordArrowDiagnostics(face, adapter, clipper, uvTrim, pixelMetrics) {
        state.uvDiagnostics.push({ face: safeEntityId(face), method: adapter.method, mode: 'arrows',
            corner: settings.uvArrowCorner, keepAspect: settings.uvArrowKeepAspect,
            fixedScale: settings.uvArrowFixedScale, fixedScaleApplied: !!pixelMetrics,
            fixedPixels: settings.uvArrowFixedScale ? settings.uvArrowFixedPixels : null,
            clipping: !settings.uvArrowClip ? 'disabled' : uvTrim?.kind || clipper?.kind || (clipper ? 'mesh' : 'unavailable'),
            cadEdgeCount: bridge.safeGetEdges(face).length, mappedBoundaryEdges: uvTrim?.mappedEdgeCount || 0 });
    }

    /** Draw positive U and V directions at the selected parameter-space corner. */
    function appendCadUvArrows(face, paths, clipper, body) {
        const adapter = getFaceAdapter(face);
        if (!adapter) { state.uvDiagnostics.push({ face: safeEntityId(face), error: 'No GetPoint/EvalPoint' }); return; }
        const uvTrim = settings.uvArrowClip && clipper?.kind !== 'cad-planar-boundary'
            ? createUvTrimClipper(face, adapter, `${body}:${safeEntityId(face)}`) : null;
        const corner = arrowCornerFractions(), metrics = getArrowMetrics(adapter, corner);
        const pixelMetrics = settings.uvArrowFixedScale ? getArrowPixelMetrics(adapter, corner) : null;
        const sizes = getArrowSizes(metrics, pixelMetrics);
        const allowOverflow = settings.uvArrowFixedScale && !settings.uvArrowClip;
        const [uStart, uEnd] = arrowAxisSpan(corner.u, sizes.u, corner.maxU, allowOverflow);
        const [vStart, vEnd] = arrowAxisSpan(corner.v, sizes.v, corner.maxV, allowOverflow);
        const shapeMetrics = settings.uvArrowKeepAspect ? (pixelMetrics || metrics) : { u: 1, v: 1 };
        appendUvArrow(paths.uvU, adapter, clipper, uvTrim, shapeMetrics, { u: uStart, v: corner.v }, { u: uEnd, v: corner.v });
        appendUvArrow(paths.uvV, adapter, clipper, uvTrim, shapeMetrics, { u: corner.u, v: vStart }, { u: corner.u, v: vEnd });
        if (settings.uvArrowFixedScale) state.cameraDependent = true;
        recordArrowDiagnostics(face, adapter, clipper, uvTrim, pixelMetrics);
    }

    /** Resolve corner and inward offsets in normalized UV coordinates. */
    function arrowCornerFractions() {
        const maxU = settings.uvArrowCorner.startsWith('max');
        const maxV = settings.uvArrowCorner.endsWith('Max');
        const offsetU = settings.uvArrowOffsetU / 100, offsetV = settings.uvArrowOffsetV / 100;
        return { maxU, maxV, u: maxU ? 1 - offsetU : offsetU, v: maxV ? 1 - offsetV : offsetV };
    }

    /** Measure world-space distance represented by one normalized U/V unit. */
    function getArrowMetrics(adapter, corner) {
        const epsilon = 0.01;
        const origin = evalNormalizedPoint(adapter, corner.u, corner.v);
        const uProbe = evalNormalizedPoint(adapter, corner.u + (corner.maxU ? -epsilon : epsilon), corner.v);
        const vProbe = evalNormalizedPoint(adapter, corner.u, corner.v + (corner.maxV ? -epsilon : epsilon));
        const metric = point => origin && point ? Math.sqrt(squaredDistance(origin, point)) / epsilon : 1;
        return { u: Math.max(1e-9, metric(uProbe)), v: Math.max(1e-9, metric(vProbe)) };
    }

    /** Measure U/V screen pixels per normalized parameter at the arrow corner. */
    function getArrowPixelMetrics(adapter, corner) {
        const overlay = bridge.overlay;
        if (!overlay?.project3dTo2dMutate || !overlay.width || !overlay.height) return null;
        overlay.updateMatrix?.();
        const epsilon = 0.01;
        const u = corner.maxU ? -epsilon : epsilon, v = corner.maxV ? -epsilon : epsilon;
        const origin = projectOverlayPoint(overlay, evalNormalizedPoint(adapter, corner.u, corner.v));
        const uProbe = projectOverlayPoint(overlay, evalNormalizedPoint(adapter, corner.u + u, corner.v));
        const vProbe = projectOverlayPoint(overlay, evalNormalizedPoint(adapter, corner.u, corner.v + v));
        if (!origin || !uProbe || !vProbe) return null;
        return { u: pixelDistance(origin, uProbe) / epsilon, v: pixelDistance(origin, vProbe) / epsilon };
    }

    /** Copy the shared overlay projection result before the next projection. */
    function projectOverlayPoint(overlay, point) {
        if (!point) return null;
        const projected = overlay.project3dTo2dMutate(point);
        return projected && Number.isFinite(projected.x) && Number.isFinite(projected.y)
            ? { x: projected.x, y: projected.y } : null;
    }

    /** Return 2D viewport distance in CSS pixels. */
    function pixelDistance(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

    /** Keep U/V shafts equally long in world space when aspect lock is enabled. */
    function getArrowSizes(metrics, pixels) {
        if (settings.uvArrowFixedScale && pixels) {
            const size = axis => settings.uvArrowFixedPixels / Math.max(0.01, pixels[axis]);
            const maximum = settings.uvArrowClip ? 1 : 10000;
            return { u: Math.min(maximum, size('u')), v: Math.min(maximum, size('v')) };
        }
        const size = settings.uvArrowSize / 100;
        if (!settings.uvArrowKeepAspect) return { u: size, v: size };
        const target = Math.min(metrics.u, metrics.v) * size;
        return { u: target / metrics.u, v: target / metrics.v };
    }

    /** Evaluate normalized UV coordinates against the kernel domain. */
    function evalNormalizedPoint(adapter, u, v) {
        return evalFacePoint(adapter.evaluate, interpolateRange(adapter.domain.u, u), interpolateRange(adapter.domain.v, v));
    }

    /** Add a curved shaft and two parameter-space arrowhead strokes. */
    function appendUvArrow(destination, adapter, clipper, uvTrim, metrics, start, end) {
        const du = end.u - start.u, dv = end.v - start.v;
        const worldU = du * metrics.u, worldV = dv * metrics.v;
        const length = Math.hypot(worldU, worldV);
        if (length < 1e-9) return;
        const back = { u: end.u - du * 0.28, v: end.v - dv * 0.28 };
        const side = length * 0.18;
        const normal = { u: -worldV / length * side / metrics.u, v: worldU / length * side / metrics.v };
        const headA = normalizeArrowHead({ u: back.u + normal.u, v: back.v + normal.v });
        const headB = normalizeArrowHead({ u: back.u - normal.u, v: back.v - normal.v });
        destination.push(...sampleUvSegment(adapter, clipper, start, end, uvTrim));
        destination.push(...sampleUvSegment(adapter, clipper, end, headA, uvTrim));
        destination.push(...sampleUvSegment(adapter, clipper, end, headB, uvTrim));
    }

    /** Evaluate a parameter-space segment densely enough to follow curved surfaces. */
    function sampleUvSegment(adapter, clipper, start, end, uvTrim) {
        if (uvTrim) return sampleTrimmedUvSegment(adapter, start, end, uvTrim);
        const points = [];
        for (let index = 0; index <= 16; index++) {
            const amount = index / 16;
            points.push(evalArrowPoint(adapter, start.u + (end.u - start.u) * amount,
                start.v + (end.v - start.v) * amount));
        }
        return clipWorldPath(points, clipper);
    }

    /** Clip and sample a curved arrow stroke inside a parametric face trim. */
    function sampleTrimmedUvSegment(adapter, start, end, clipper) {
        const a = { x: start.u, y: start.v, z: 0 }, b = { x: end.u, y: end.v, z: 0 };
        return clipper.clipSegment(a, b).flatMap(([from, to]) => {
            const points = [];
            for (let index = 0; index <= 16; index++) {
                const amount = index / 16;
                const point = evalArrowPoint(adapter, interpolateRange([from.x, to.x], amount),
                    interpolateRange([from.y, to.y], amount));
                if (!point) return [];
                points.push(point);
            }
            return [points];
        });
    }

    /** Keep arrowheads within the face unless fixed-size overflow is requested. */
    function normalizeArrowHead(point) {
        return settings.uvArrowFixedScale && !settings.uvArrowClip ? point : clampUv(point);
    }

    /** Extrapolate at the face edge if a fixed-size arrow exceeds the trim. */
    function evalArrowPoint(adapter, u, v) {
        const direct = evalNormalizedPoint(adapter, u, v);
        if (direct) return direct;
        const clamped = { u: clampUvValue(u), v: clampUvValue(v) };
        const origin = evalNormalizedPoint(adapter, clamped.u, clamped.v);
        if (!origin) return null;
        const du = surfaceDerivative(adapter, clamped, 0), dv = surfaceDerivative(adapter, clamped, 1);
        if (!du || !dv) return origin;
        return addPoint(origin, scalePoint(du, u - clamped.u), scalePoint(dv, v - clamped.v));
    }

    /** Clip sampled points while retaining precise entry and exit positions. */
    function clipWorldPath(points, clipper) {
        if (!clipper) return points.every(Boolean) ? [points] : [];
        const paths = [];
        let current = [], previous = null;
        for (const point of points) {
            const inside = !!point && clipper(point);
            if (previous?.point && previous.inside !== inside) {
                const boundary = findTrimBoundary(previous.point, point, clipper, previous.inside);
                if (previous.inside) { current.push(boundary); if (current.length > 1) paths.push(current); current = []; }
                else if (inside) current = [boundary];
            }
            if (inside) current.push(point);
            previous = { point, inside };
        }
        if (current.length > 1) paths.push(current);
        return paths;
    }

    /** Keep arrow geometry inside the surface parameter domain. */
    function clampUv(point) { return { u: Math.min(1, Math.max(0, point.u)), v: Math.min(1, Math.max(0, point.v)) }; }

    /** Sample normalized CAD face parameters when the render mesh has no UV attribute. */
    function appendCadUvGrid(face, paths, clipper, body) {
        const adapter = getFaceAdapter(face);
        if (!adapter) { state.uvDiagnostics.push({ face: safeEntityId(face), error: 'No GetPoint/EvalPoint' }); return; }
        const before = paths.uvU.length + paths.uvV.length;
        const uvTrim = clipper?.kind === 'cad-planar-boundary' ? null :
            createUvTrimClipper(face, adapter, `${body}:${safeEntityId(face)}`);
        for (let index = 1; index <= settings.uvDensity; index++) {
            const uFraction = index / (settings.uvDensity + 1) + settings.uvOffsetU / 100;
            const vFraction = index / (settings.uvDensity + 1) + settings.uvOffsetV / 100;
            if (uFraction >= 0 && uFraction <= 1) paths.uvU.push(...sampleCadUvLine(adapter, 0,
                interpolateRange(adapter.domain.u, uFraction), clipper, uvTrim, uFraction));
            if (vFraction >= 0 && vFraction <= 1) paths.uvV.push(...sampleCadUvLine(adapter, 1,
                interpolateRange(adapter.domain.v, vFraction), clipper, uvTrim, vFraction));
        }
        state.uvDiagnostics.push({ face: safeEntityId(face), method: adapter.method, domain: adapter.domain,
            clipping: uvTrim?.kind || clipper?.kind || (clipper ? 'mesh' : 'unavailable'),
            cadEdgeCount: bridge.safeGetEdges(face).length, mappedBoundaryEdges: uvTrim?.mappedEdgeCount || 0,
            paths: paths.uvU.length + paths.uvV.length - before });
    }

    /** Resolve a point evaluator and its real kernel UV domain. */
    function getFaceAdapter(face) {
        if (!face) return null;
        let wrapper = null;
        try { wrapper = typeof face.GetSurface === 'function' ? face.GetSurface() : null; } catch (_) {}
        const targets = [face, wrapper, wrapper?.surface, wrapper?._surface].filter(Boolean);
        for (const target of targets) {
            const method = ['GetPoint', 'EvalPoint'].find(name => typeof target[name] === 'function');
            if (!method) continue;
            return { evaluate: (u, v) => target[method](u, v), method,
                domain: targets.map(readUvDomain).find(Boolean) || { u: [0, 1], v: [0, 1] } };
        }
        return null;
    }

    /** Read GetUVBox/GetDomain across known Parasolid wrapper shapes. */
    function readUvDomain(target) {
        let box = null;
        try {
            if (typeof target?.GetUVBox === 'function') box = target.GetUVBox();
            else if (typeof target?.GetDomain === 'function') box = target.GetDomain();
        } catch (_) { return null; }
        if (!box) return null;
        const direct = readDomainFields(box);
        if (direct) return direct;
        const values = Array.isArray(box) || ArrayBuffer.isView(box) ? Array.from(box) :
            (typeof box.Get === 'function' ? [0, 1, 2, 3].map(index => box.Get(index)) : []);
        return values.length >= 4 && values.slice(0, 4).every(Number.isFinite) ?
            { u: [values[0], values[1]], v: [values[2], values[3]] } : null;
    }

    /** Normalize common UV box field layouts to two numeric intervals. */
    function readDomainFields(box) {
        const first = (...values) => values.find(Number.isFinite);
        const uMin = first(box.uMin, box.umin, box.minU, box.u?.min, box.min?.x, box.low?.x);
        const uMax = first(box.uMax, box.umax, box.maxU, box.u?.max, box.max?.x, box.high?.x);
        const vMin = first(box.vMin, box.vmin, box.minV, box.v?.min, box.min?.y, box.low?.y);
        const vMax = first(box.vMax, box.vmax, box.maxV, box.v?.max, box.max?.y, box.high?.y);
        return [uMin, uMax, vMin, vMax].every(Number.isFinite) ? { u: [uMin, uMax], v: [vMin, vMax] } : null;
    }

    /** Return a stable face id without allowing diagnostics to break rendering. */
    function safeEntityId(face) { try { return face?.Id?.() ?? null; } catch (_) { return null; } }

    /** Interpolate a normalized fraction inside a kernel parameter interval. */
    function interpolateRange(range, amount) { return range[0] + (range[1] - range[0]) * amount; }

    /** Advance a clipped sample path by handling enter/exit transitions cleanly. */
    function advanceTrimPath(paths, current, previous, point, inside, clipper) {
        if (previous?.point && previous.inside !== inside) {
            const boundary = findTrimBoundary(previous.point, point, clipper, previous.inside);
            if (previous.inside) { current.push(boundary); if (current.length > 1) paths.push(current); current = []; }
            else if (inside) current = [boundary];
        }
        if (inside) current.push(point);
        else if (!point && current.length > 1) { paths.push(current); current = []; }
        return current;
    }

    /** Sample one CAD isoparametric line and split it at invalid trimmed regions. */
    function sampleCadUvLine(adapter, axis, level, clipper, uvTrim, fraction) {
        if (uvTrim) return sampleTrimmedCadUvLine(adapter, axis, fraction, uvTrim);
        const paths = [], range = axis === 0 ? adapter.domain.v : adapter.domain.u;
        let current = [], previous = null;
        for (let index = 0; index <= 48; index++) {
            const param = interpolateRange(range, index / 48);
            const point = evalFacePoint(adapter.evaluate, axis === 0 ? level : param, axis === 0 ? param : level);
            const inside = !!point && (!clipper || clipper(point));
            current = advanceTrimPath(paths, current, previous, point, inside, clipper);
            previous = { point, inside };
        }
        if (current.length > 1) paths.push(current);
        return paths;
    }

    /** Clip one parameter-space isocurve, then evaluate its visible intervals. */
    function sampleTrimmedCadUvLine(adapter, axis, fraction, clipper) {
        const start = axis === 0 ? { x: fraction, y: 0, z: 0 } : { x: 0, y: fraction, z: 0 };
        const end = axis === 0 ? { x: fraction, y: 1, z: 0 } : { x: 1, y: fraction, z: 0 };
        return clipper.clipSegment(start, end).map(([a, b]) => {
            const path = [];
            for (let index = 0; index <= 48; index++) {
                const amount = index / 48;
                const u = axis === 0 ? fraction : interpolateRange([a.x, b.x], amount);
                const v = axis === 0 ? interpolateRange([a.y, b.y], amount) : fraction;
                const point = evalNormalizedPoint(adapter, u, v);
                if (!point) return [];
                path.push(point);
            }
            return path;
        }).filter(path => path.length > 1);
    }

    /** Build a face trim in parameter space from its Parasolid boundary edges. */
    function createUvTrimClipper(face, adapter, key) {
        if (key && state.uvTrimCache.has(key)) return state.uvTrimCache.get(key);
        const clipper = buildUvTrimClipper(face, adapter);
        if (key) {
            state.uvTrimCache.set(key, clipper);
            while (state.uvTrimCache.size > 128) state.uvTrimCache.delete(state.uvTrimCache.keys().next().value);
        }
        return clipper;
    }

    /** Map CAD boundary edges into the face's normalized UV domain. */
    function buildUvTrimClipper(face, adapter) {
        const edges = bridge.safeGetEdges(face);
        if (!edges.length) return null;
        const seeds = createUvSeedGrid(adapter);
        if (!seeds.points.length) return null;
        const segments = [];
        for (const edge of edges) {
            const points = pathPoints(bridge.getEdgePoints(edge, 32, 0.25));
            const uvPath = invertEdgePath(points, adapter, seeds);
            if (uvPath.length !== points.length || uvPath.length < 2) return null;
            for (let index = 1; index < uvPath.length; index++) segments.push([uvPath[index - 1], uvPath[index]]);
        }
        if (!segments.length) return null;
        const clipper = point => insideBoundary(point, segments, ['x', 'y']);
        clipper.clipSegment = (start, end) => clipPlanarSegment(start, end, segments, ['x', 'y'], clipper);
        clipper.kind = 'cad-uv-boundary';
        clipper.mappedEdgeCount = edges.length;
        return clipper;
    }

    /** Sample the UV domain once to seed inverse surface evaluation. */
    function createUvSeedGrid(adapter) {
        const points = [];
        const bounds = { min: { x: Infinity, y: Infinity, z: Infinity }, max: { x: -Infinity, y: -Infinity, z: -Infinity } };
        for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6; v++) {
            const uv = { u: u / 6, v: v / 6 };
            const point = evalNormalizedPoint(adapter, uv.u, uv.v);
            if (!point) continue;
            points.push({ ...uv, point });
            for (const axis of ['x', 'y', 'z']) {
                bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
                bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
            }
        }
        const scale = Math.sqrt(squaredDistance(bounds.min, bounds.max));
        return { points, scale: Number.isFinite(scale) ? scale : 0 };
    }

    /** Project every sampled edge point back onto its face parameter domain. */
    function invertEdgePath(points, adapter, seeds) {
        const result = [];
        let previous = null;
        for (const point of points) {
            const uv = invertSurfacePoint(point, adapter, seeds, previous);
            if (!uv) return [];
            result.push({ x: uv.u, y: uv.v, z: 0 });
            previous = uv;
        }
        return result;
    }

    /** Solve the inverse surface map with a coarse seed and local least squares. */
    function invertSurfacePoint(target, adapter, seeds, previous) {
        let uv = previous || nearestUvSeed(target, seeds.points);
        if (!uv) return null;
        const tolerance = Math.max(1e-5, seeds.scale * 0.0001);
        const toleranceSquared = tolerance * tolerance;
        for (let index = 0; index < 6; index++) {
            const point = evalNormalizedPoint(adapter, uv.u, uv.v);
            if (!point) return null;
            if (squaredDistance(point, target) <= toleranceSquared) return uv;
            const du = surfaceDerivative(adapter, uv, 0), dv = surfaceDerivative(adapter, uv, 1);
            const delta = solveUvCorrection(subtractPoint(target, point), du, dv);
            if (!delta) break;
            const scale = Math.max(1, Math.abs(delta.u) / 0.25, Math.abs(delta.v) / 0.25);
            uv = { u: clampUvValue(uv.u + delta.u / scale), v: clampUvValue(uv.v + delta.v / scale) };
            if (Math.abs(delta.u) + Math.abs(delta.v) < 1e-7) break;
        }
        const projected = evalNormalizedPoint(adapter, uv.u, uv.v);
        return projected && squaredDistance(projected, target) <= toleranceSquared ? uv : null;
    }

    /** Find the nearest coarse parameter sample for a boundary point. */
    function nearestUvSeed(target, points) {
        let best = null, distance = Infinity;
        for (const sample of points) {
            const candidate = squaredDistance(target, sample.point);
            if (candidate >= distance) continue;
            best = { u: sample.u, v: sample.v };
            distance = candidate;
        }
        return best;
    }

    /** Estimate one normalized surface tangent using a centered difference. */
    function surfaceDerivative(adapter, uv, axis) {
        const epsilon = 1e-4;
        const key = axis === 0 ? 'u' : 'v';
        const low = { ...uv, [key]: clampUvValue(uv[key] - epsilon) };
        const high = { ...uv, [key]: clampUvValue(uv[key] + epsilon) };
        const a = evalNormalizedPoint(adapter, low.u, low.v), b = evalNormalizedPoint(adapter, high.u, high.v);
        const amount = high[key] - low[key];
        return a && b && amount > 0 ? scalePoint(subtractPoint(b, a), 1 / amount) : null;
    }

    /** Solve the 2D least-squares parameter correction for a 3D residual. */
    function solveUvCorrection(residual, du, dv) {
        if (!residual || !du || !dv) return null;
        const uu = dotPoint(du, du), uv = dotPoint(du, dv), vv = dotPoint(dv, dv);
        const determinant = uu * vv - uv * uv;
        if (Math.abs(determinant) < 1e-18) return null;
        const ru = dotPoint(du, residual), rv = dotPoint(dv, residual);
        return { u: (ru * vv - rv * uv) / determinant, v: (rv * uu - ru * uv) / determinant };
    }

    /** Clamp an inverse-surface parameter to its normalized range. */
    function clampUvValue(value) { return Math.min(1, Math.max(0, value)); }

    /** Normalize sampled edge coordinates from the PCMC bridge. */
    function pathPoints(path) {
        if (path instanceof Float32Array) return Array.from({ length: path.length / 3 }, (_, index) => ({
            x: path[index * 3], y: path[index * 3 + 1], z: path[index * 3 + 2]
        }));
        return Array.isArray(path) ? path.filter(point => [point?.x, point?.y, point?.z].every(Number.isFinite)) : [];
    }

    /** Refine the crossing between a valid trim region and an outside sample. */
    function findTrimBoundary(a, b, clipper, aInside) {
        if (!a || !b || !clipper) return aInside ? a : b;
        let inside = a, outside = b;
        if (!aInside) [inside, outside] = [b, a];
        for (let index = 0; index < 8; index++) {
            const middle = mixPoint(inside, outside, 0.5);
            if (clipper(middle)) inside = middle;
            else outside = middle;
        }
        return inside;
    }

    /** Interpolate two 3D points without depending on Three.js classes. */
    function mixPoint(a, b, amount) {
        return { x: a.x + (b.x - a.x) * amount, y: a.y + (b.y - a.y) * amount, z: a.z + (b.z - a.z) * amount };
    }

    /** Normalize the point shapes returned by different Plasticity face wrappers. */
    function evalFacePoint(evaluator, u, v) {
        try {
            const value = evaluator(u, v);
            const point = value?.position || value?.point || value;
            if (![point?.x, point?.y, point?.z].every(Number.isFinite)) return null;
            return { x: point.x, y: point.y, z: point.z };
        } catch (_) { return null; }
    }

    /** Emit triangle intersection segments for all active U and V levels. */
    function appendTriangleUvLevels(vertices, levels, result) {
        for (const [axis, destination] of [[0, result.u], [1, result.v]]) {
            for (const level of levels[axis]) {
                const segment = intersectUvVertices(vertices, axis, level);
                if (segment && destination.length < 30000) destination.push(segment);
            }
        }
    }

    /** Intersect both UV axes while transforming each render triangle only once. */
    function getMeshUvSegments(mesh, density, offsetU, offsetV) {
        const geometry = mesh.geometry;
        const position = geometry.getAttribute?.('position') || geometry.attributes?.position;
        const uv = geometry.getAttribute?.('uv') || geometry.attributes?.uv;
        if (!position || !uv || uv.count !== position.count) return { u: [], v: [] };
        const index = geometry.index;
        const readIndex = value => index ? (index.getX ? index.getX(value) : index.array[value]) : value;
        const indexCount = index?.count || position.count;
        const levels = [0, 1].map((axis, i) => uvLevels(uv, axis, density, i ? offsetV : offsetU));
        const result = { u: [], v: [] };
        for (let i = 0; i + 2 < indexCount; i += 3) {
            const vertices = [0, 1, 2].map(step => meshUvVertex(mesh, position, uv, readIndex(i + step)));
            appendTriangleUvLevels(vertices, levels, result);
        }
        return result;
    }

    /** Derive at most five parameter levels, nudging exact borders inside triangle checks. */
    function uvLevels(uv, axis, density, offset) {
        const range = getUvRange(uv, axis);
        if (!range || range.max - range.min < 1e-9) return [];
        const eps = (range.max - range.min) * 1e-4;
        return Array.from({ length: density }, (_, index) => (index + 1) / (density + 1) + offset / 100)
            .filter(fraction => fraction >= 0 && fraction <= 1)
            .map(fraction => Math.min(range.max - eps, Math.max(range.min + eps, range.min + (range.max - range.min) * fraction)));
    }

    /** Keep mesh position and UV coordinates together for repeated level checks. */
    function meshUvVertex(mesh, position, uv, index) {
        return { point: worldPoint(position, index, mesh.matrixWorld?.elements), uv: [uv.getX(index), uv.getY(index)] };
    }

    /** Clip an iso-level to one triangle in parameter space. */
    function intersectUvVertices(vertices, axis, level) {
        const points = [];
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
            const first = vertices[a], second = vertices[b];
            const low = first.uv[axis], high = second.uv[axis];
            if (!Number.isFinite(low) || !Number.isFinite(high) || level < Math.min(low, high) ||
                level >= Math.max(low, high) || Math.abs(high - low) < 1e-12) continue;
            points.push(mixPoint(first.point, second.point, (level - low) / (high - low)));
        }
        return points.length < 2 ? null : new Float32Array([
            points[0].x, points[0].y, points[0].z, points[1].x, points[1].y, points[1].z
        ]);
    }

    /** Apply exact planar CAD boundary clipping after render-mesh interpolation. */
    function trimMeshUvSegments(segments, clipper) {
        if (!clipper) return segments;
        return segments.flatMap(segment => {
            const start = { x: segment[0], y: segment[1], z: segment[2] };
            const end = { x: segment[3], y: segment[4], z: segment[5] };
            if (clipper.clipSegment) return clipper.clipSegment(start, end);
            return clipWorldPath([start, mixPoint(start, end, 0.5), end], clipper);
        });
    }

    /** Return the actual UV range because Plasticity meshes are not always normalized. */
    function getUvRange(attribute, axis) {
        let min = Infinity, max = -Infinity;
        for (let index = 0; index < attribute.count; index++) {
            const value = axis === 0 ? attribute.getX(index) : attribute.getY(index);
            if (!Number.isFinite(value)) continue;
            min = Math.min(min, value);
            max = Math.max(max, value);
        }
        return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null;
    }

    /** Create a point-in-trim predicate from the selected face render triangles. */
    function createFaceClipper(meshes) {
        const triangles = meshes.flatMap(getWorldTriangles);
        if (!triangles.length) return null;
        const bounds = triangleBounds(triangles);
        const extents = ['x', 'y', 'z'].map(axis => bounds.max[axis] - bounds.min[axis]).filter(value => value > 1e-8).sort((a, b) => a - b);
        const tolerance = Math.max(1e-5, (extents[0] || 1) * 0.003);
        const grid = buildTriangleGrid(triangles, bounds, tolerance);
        const clipper = point => pointOnTriangleGrid(point, grid, tolerance);
        clipper.kind = 'render-mesh-triangles';
        return clipper;
    }

    /** Index face triangles spatially to keep clipping cost near linear. */
    function buildTriangleGrid(triangles, bounds, tolerance) {
        const largestExtent = Math.max(...['x', 'y', 'z'].map(axis => bounds.max[axis] - bounds.min[axis]));
        const divisions = Math.max(4, Math.ceil(Math.cbrt(triangles.length)) * 2);
        const grid = { cells: new Map(), origin: bounds.min, step: Math.max(largestExtent / divisions, 1e-9) };
        for (const triangle of triangles) {
            const min = gridCoordinate(expandPoint(triangle.bounds.min, -tolerance), grid);
            const max = gridCoordinate(expandPoint(triangle.bounds.max, tolerance), grid);
            for (let x = min.x; x <= max.x; x++) for (let y = min.y; y <= max.y; y++) for (let z = min.z; z <= max.z; z++) {
                const key = `${x}:${y}:${z}`;
                if (!grid.cells.has(key)) grid.cells.set(key, []);
                grid.cells.get(key).push(triangle);
            }
        }
        return grid;
    }

    /** Expand an axis-aligned bound by a uniform world-space margin. */
    function expandPoint(point, margin) {
        return Object.fromEntries(['x', 'y', 'z'].map(axis => [axis, point[axis] + margin]));
    }

    /** Convert a world-space point to its triangle-grid cell. */
    function gridCoordinate(point, grid) {
        return Object.fromEntries(['x', 'y', 'z'].map(axis => [axis,
            Math.floor((point[axis] - grid.origin[axis]) / grid.step)]));
    }

    /** Test nearby triangles while allowing small tessellation error. */
    function pointOnTriangleGrid(point, grid, tolerance) {
        const cell = gridCoordinate(point, grid);
        const candidates = grid.cells.get(`${cell.x}:${cell.y}:${cell.z}`) || [];
        const toleranceSquared = tolerance * tolerance;
        return candidates.some(triangle => pointInsideBounds(point, triangle.bounds, tolerance) &&
            pointTriangleDistanceSquared(point, triangle.a, triangle.b, triangle.c) <= toleranceSquared);
    }

    /** Compute origin, unit normal, and planar tolerance from three interior surface samples. */
    function sampleFacePlane(sample) {
        const a = sample(0.25, 0.25), b = sample(0.75, 0.25), c = sample(0.25, 0.75);
        if (!a || !b || !c) return null;
        const normal = crossPoint(subtractPoint(b, a), subtractPoint(c, a));
        const length = Math.sqrt(squaredLength(normal));
        if (length < 1e-16) return null;
        return { origin: a, unit: scalePoint(normal, 1 / length), tolerance: Math.max(1e-9, Math.sqrt(squaredDistance(a, b)) * 1e-6) };
    }

    /** Use the actual CAD boundary when a planar face has no accessible mesh. */
    function createPlanarTrimClipper(face) {
        const adapter = getFaceAdapter(face);
        if (!adapter) return null;
        const sample = (u, v) => evalFacePoint(adapter.evaluate,
            interpolateRange(adapter.domain.u, u), interpolateRange(adapter.domain.v, v));
        const plane = sampleFacePlane(sample);
        if (!plane) return null;
        const segments = getBoundarySegments(face);
        if (!segments.length || !hasClosedBoundary(segments, Math.max(plane.tolerance * 32, 1e-7)) ||
            !isPlanarBoundary(segments, sample, plane.origin, plane.unit, plane.tolerance)) return null;
        const drop = ['x', 'y', 'z'].sort((x, y) => Math.abs(plane.unit[y]) - Math.abs(plane.unit[x]))[0];
        const axes = ['x', 'y', 'z'].filter(axis => axis !== drop);
        const clipper = point => Math.abs(dotPoint(subtractPoint(point, plane.origin), plane.unit)) <= plane.tolerance && insideBoundary(point, segments, axes);
        clipper.kind = 'cad-planar-boundary';
        clipper.clipSegment = (start, end) => clipPlanarSegment(start, end, segments, axes, clipper);
        return clipper;
    }

    /** Split planar segments at every CAD boundary crossing, including holes. */
    function clipPlanarSegment(start, end, segments, axes, clipper) {
        const [x, y] = axes;
        const parameters = [0, 1];
        for (const boundary of segments) {
            const amount = segmentIntersectionParameter(start, end, boundary[0], boundary[1], x, y);
            if (amount !== null) parameters.push(amount);
        }
        const ordered = [...new Set(parameters.sort((a, b) => a - b).map(value => Math.round(value * 1e10) / 1e10))];
        const result = [];
        for (let index = 1; index < ordered.length; index++) {
            const from = ordered[index - 1], to = ordered[index];
            if (to - from < 1e-10 || !clipper(mixPoint(start, end, (from + to) / 2))) continue;
            result.push([mixPoint(start, end, from), mixPoint(start, end, to)]);
        }
        return result;
    }

    /** Return the parameter of a non-parallel intersection in projected 2D. */
    function segmentIntersectionParameter(start, end, a, b, x, y) {
        const rx = end[x] - start[x], ry = end[y] - start[y];
        const sx = b[x] - a[x], sy = b[y] - a[y];
        const denominator = rx * sy - ry * sx;
        if (Math.abs(denominator) < 1e-12) return null;
        const qx = a[x] - start[x], qy = a[y] - start[y];
        const amount = (qx * sy - qy * sx) / denominator;
        const edgeAmount = (qx * ry - qy * rx) / denominator;
        return amount > 1e-10 && amount < 1 - 1e-10 && edgeAmount >= 0 && edgeAmount <= 1 ? amount : null;
    }

    /** Check both the boundary and interior before treating a surface as planar. */
    function isPlanarBoundary(segments, sample, origin, normal, tolerance) {
        const points = segments.flat();
        for (const u of [0.1, 0.5, 0.9]) for (const v of [0.1, 0.5, 0.9]) points.push(sample(u, v));
        return points.every(point => point && Math.abs(dotPoint(subtractPoint(point, origin), normal)) <= tolerance);
    }

    /** Preserve separate edge segments so inner loops and unordered edges remain valid. */
    function getBoundarySegments(face) {
        const segments = [];
        for (const edge of bridge.safeGetEdges(face)) {
            const path = bridge.getEdgePoints(edge, 160, 1);
            if (!validPath(path)) continue;
            const points = path instanceof Float32Array ? Array.from({ length: path.length / 3 }, (_, i) =>
                ({ x: path[i * 3], y: path[i * 3 + 1], z: path[i * 3 + 2] })) : path;
            for (let i = 1; i < points.length; i++) segments.push([points[i - 1], points[i]]);
        }
        return segments;
    }

    /** Even-odd crossings support holes without requiring loop orientation. */
    function insideBoundary(point, segments, axes) {
        const [x, y] = axes;
        let inside = false;
        for (const [a, b] of segments) {
            if ((a[y] > point[y]) === (b[y] > point[y])) continue;
            const crossing = a[x] + (point[y] - a[y]) * (b[x] - a[x]) / (b[y] - a[y]);
            if (point[x] < crossing) inside = !inside;
        }
        return inside;
    }

    /** Reject incomplete edge chains instead of inventing a closing boundary. */
    function hasClosedBoundary(segments, tolerance) {
        const counts = new Map();
        for (const point of segments.flat()) {
            const key = ['x', 'y', 'z'].map(axis => Math.round(point[axis] / tolerance)).join(':');
            counts.set(key, (counts.get(key) || 0) + 1);
        }
        return [...counts.values()].every(count => count % 2 === 0);
    }

    /** Compute a surface normal without depending on Three.js. */
    function crossPoint(a, b) {
        return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
    }

    /** Expand render meshes into reusable world-space triangles and local bounds. */
    function getWorldTriangles(mesh) {
        const geometry = mesh.geometry;
        const position = geometry.getAttribute?.('position') || geometry.attributes?.position;
        if (!position) return [];
        const index = geometry.index;
        const count = index?.count || position.count;
        const read = value => index ? (index.getX ? index.getX(value) : index.array[value]) : value;
        const triangles = [];
        for (let offset = 0; offset + 2 < count; offset += 3) {
            const a = worldPoint(position, read(offset), mesh.matrixWorld?.elements);
            const b = worldPoint(position, read(offset + 1), mesh.matrixWorld?.elements);
            const c = worldPoint(position, read(offset + 2), mesh.matrixWorld?.elements);
            triangles.push({ a, b, c, bounds: pointsBounds([a, b, c]) });
        }
        return triangles;
    }

    /** Compute an axis-aligned box around one or more triangles. */
    function triangleBounds(triangles) { return pointsBounds(triangles.flatMap(value => [value.a, value.b, value.c])); }

    /** Compute an axis-aligned box around plain 3D points. */
    function pointsBounds(points) {
        const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
        for (const point of points) for (const axis of ['x', 'y', 'z']) {
            min[axis] = Math.min(min[axis], point[axis]); max[axis] = Math.max(max[axis], point[axis]);
        }
        return { min, max };
    }

    /** Reject distant triangles before the exact closest-point calculation. */
    function pointInsideBounds(point, bounds, margin) {
        return ['x', 'y', 'z'].every(axis => point[axis] >= bounds.min[axis] - margin && point[axis] <= bounds.max[axis] + margin);
    }

    /** Return squared distance from a point to a triangle. */
    function pointTriangleDistanceSquared(point, a, b, c) {
        const ab = subtractPoint(b, a), ac = subtractPoint(c, a), ap = subtractPoint(point, a);
        const d1 = dotPoint(ab, ap), d2 = dotPoint(ac, ap);
        if (d1 <= 0 && d2 <= 0) return squaredLength(ap);
        const bp = subtractPoint(point, b), d3 = dotPoint(ab, bp), d4 = dotPoint(ac, bp);
        if (d3 >= 0 && d4 <= d3) return squaredLength(bp);
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) return squaredDistance(point, mixPoint(a, b, d1 / (d1 - d3)));
        const cp = subtractPoint(point, c), d5 = dotPoint(ab, cp), d6 = dotPoint(ac, cp);
        if (d6 >= 0 && d5 <= d6) return squaredLength(cp);
        const vb = d5 * d2 - d1 * d6;
        if (vb <= 0 && d2 >= 0 && d6 <= 0) return squaredDistance(point, mixPoint(a, c, d2 / (d2 - d6)));
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return squaredDistance(point, mixPoint(b, c, (d4 - d3) / ((d4 - d3) + (d5 - d6))));
        const denominator = 1 / (va + vb + vc);
        return squaredDistance(point, addPoint(a, scalePoint(ab, vb * denominator), scalePoint(ac, vc * denominator)));
    }

    /** Plain-vector helpers keep the trim calculation independent of Three.js. */
    function subtractPoint(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
    function scalePoint(a, value) { return { x: a.x * value, y: a.y * value, z: a.z * value }; }
    function addPoint(a, b, c) { return { x: a.x + b.x + c.x, y: a.y + b.y + c.y, z: a.z + b.z + c.z }; }
    function dotPoint(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
    function squaredLength(a) { return dotPoint(a, a); }
    function squaredDistance(a, b) { return squaredLength(subtractPoint(a, b)); }

    /** Accumulate front/back triangle adjacency for every mesh edge. */
    function buildSilhouetteEdgeMap(triangleCount, readIndex, point, cameraPoint) {
        const edgeMap = new Map();
        for (let triangle = 0; triangle < triangleCount; triangle++) {
            const aIdx = readIndex(triangle * 3), bIdx = readIndex(triangle * 3 + 1), cIdx = readIndex(triangle * 3 + 2);
            const front = isFrontFacing(point(aIdx), point(bIdx), point(cIdx), cameraPoint);
            for (const [first, second] of [[aIdx, bIdx], [bIdx, cIdx], [cIdx, aIdx]]) {
                const key = first < second ? `${first}:${second}` : `${second}:${first}`;
                const known = edgeMap.get(key);
                if (known) known.back = known.back || front !== known.front;
                else edgeMap.set(key, { first, second, front, back: false });
            }
        }
        return edgeMap;
    }

    /** Compute silhouette edges from adjacent triangles facing opposite sides of the camera. */
    function getMeshSilhouette(mesh, camera) {
        const geometry = mesh.geometry;
        const position = geometry.getAttribute?.('position') || geometry.attributes?.position;
        if (!position || position.count < 3) return [];
        const index = geometry.index;
        const point = indexValue => worldPoint(position, indexValue, mesh.matrixWorld?.elements);
        const readIndex = indexValue => index ? (index.getX ? index.getX(indexValue) : index.array[indexValue]) : indexValue;
        const triangleCount = Math.floor((index?.count || position.count) / 3);
        const edgeMap = buildSilhouetteEdgeMap(triangleCount, readIndex, point, cameraWorldPosition(camera));
        const paths = [];
        edgeMap.forEach(edge => {
            if (!edge.back) return;
            const a = point(edge.first), b = point(edge.second);
            paths.push(new Float32Array([a.x, a.y, a.z, b.x, b.y, b.z]));
        });
        return paths;
    }

    /** Read a local BufferAttribute vertex and transform it into world space. */
    function worldPoint(attribute, index, matrix) {
        const x = attribute.getX ? attribute.getX(index) : attribute.array[index * attribute.itemSize];
        const y = attribute.getY ? attribute.getY(index) : attribute.array[index * attribute.itemSize + 1];
        const z = attribute.getZ ? attribute.getZ(index) : attribute.array[index * attribute.itemSize + 2];
        if (!matrix) return { x, y, z };
        return {
            x: matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
            y: matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
            z: matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]
        };
    }

    /** Derive the camera's world-space location without creating Three.js objects. */
    function cameraWorldPosition(camera) {
        const matrix = camera.matrixWorld?.elements;
        return matrix ? { x: matrix[12], y: matrix[13], z: matrix[14] } : camera.position;
    }

    /** Determine whether a triangle faces the active camera. */
    function isFrontFacing(a, b, c, camera) {
        const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
        const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
        const normal = { x: ab.y * ac.z - ab.z * ac.y, y: ab.z * ac.x - ab.x * ac.z, z: ab.x * ac.y - ab.y * ac.x };
        const center = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: (a.z + b.z + c.z) / 3 };
        return normal.x * (camera.x - center.x) + normal.y * (camera.y - center.y) + normal.z * (camera.z - center.z) > 0;
    }

    /** Read either packed mesh points or sampled CAD points. */
    function uvPoint(path, index) {
        if (path instanceof Float32Array || typeof path[index] === 'number') {
            const offset = index * 3;
            return [path[offset], path[offset + 1], path[offset + 2]];
        }
        const point = path[index];
        return [point?.x, point?.y, point?.z];
    }

    /** Flatten trimmed world-space UV paths into WebGL line segments. */
    function nativeUvPositions(paths) {
        const positions = [];
        for (const path of paths) {
            const count = path instanceof Float32Array ? path.length / 3 : path.length;
            for (let index = 1; index < count; index++) {
                const a = uvPoint(path, index - 1), b = uvPoint(path, index);
                if (a.every(Number.isFinite) && b.every(Number.isFinite)) positions.push(...a, ...b);
            }
        }
        return new Float32Array(positions);
    }

    /** Screen-space line-expansion vertex shader with near-plane clipping and DPR scaling. */
    function nativeUvVertexShader() {
        return `attribute vec3 endpoint; attribute vec2 corner;
            uniform vec2 viewport; uniform float pixelRatio; uniform float lineWidth; uniform float haloWidth;
            varying float distancePx;
            void main() {
                vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                vec4 b = projectionMatrix * modelViewMatrix * vec4(endpoint, 1.0);
                float minW = 0.0001;
                bool aBehind = a.w <= minW, bBehind = b.w <= minW;
                if (aBehind && bBehind) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); distancePx = 0.0; return; }
                if (aBehind || bBehind) {
                    vec4 clipped = mix(a, b, clamp((minW - a.w) / (b.w - a.w), 0.0, 1.0));
                    if (aBehind) a = clipped; else b = clipped;
                }
                vec2 delta = (b.xy / b.w - a.xy / a.w) * viewport;
                float len = length(delta);
                vec2 normal = len > 1e-6 ? vec2(-delta.y, delta.x) / len : vec2(0.0, 1.0);
                gl_Position = mix(a, b, corner.x);
                distancePx = corner.y * (max(0.5, lineWidth * 0.5) + haloWidth) * pixelRatio;
                gl_Position.xy += normal * distancePx * 2.0 / max(viewport, vec2(1.0)) * gl_Position.w;
                gl_Position.z -= 0.00015 * gl_Position.w;
            }`;
    }

    /** Antialiased line core and exponential neon halo fragment shader. */
    function nativeUvFragmentShader() {
        return `uniform vec3 lineColor; uniform float pixelRatio; uniform float lineWidth; uniform float haloWidth;
            varying float distancePx;
            void main() {
                float d = abs(distancePx), halfW = lineWidth * 0.5 * pixelRatio;
                float feather = 0.75 * pixelRatio, haloPx = haloWidth * pixelRatio;
                float core = 1.0 - smoothstep(max(0.0, halfW - feather), halfW + feather, d);
                float halo = haloPx > 0.0 ? 0.4 * exp(-3.0 * d * d / max(1.0, haloPx * haloPx)) : 0.0;
                gl_FragColor = vec4(lineColor, max(core, halo));
            }`;
    }

    /** Expand line segments in screen space; opacity < 0.999 forces nativeThree post-render. */
    function nativeUvMaterial(T, color, width, glow) {
        return new T.ShaderMaterial({
            uniforms: { lineColor: { value: new T.Color(color) }, viewport: { value: new T.Vector2(1, 1) },
                pixelRatio: { value: window.devicePixelRatio || 1 }, lineWidth: { value: width }, haloWidth: { value: glow } },
            vertexShader: nativeUvVertexShader(),
            fragmentShader: nativeUvFragmentShader(),
            transparent: true, opacity: 0.998, depthTest: true, depthWrite: false, toneMapped: false,
            side: T.DoubleSide
        });
    }

    /** Pack each segment into two triangles using preallocated typed arrays. */
    function nativeUvQuads(positions) {
        const segmentCount = Math.floor(positions.length / 6);
        const starts = new Float32Array(segmentCount * 18);
        const ends = new Float32Array(segmentCount * 18);
        const corners = new Float32Array(segmentCount * 12);
        const pattern = [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]];
        for (let seg = 0; seg < segmentCount; seg++) {
            const p = seg * 6;
            for (let v = 0; v < 6; v++) {
                const dst3 = (seg * 6 + v) * 3, dst2 = (seg * 6 + v) * 2;
                starts[dst3] = positions[p]; starts[dst3 + 1] = positions[p + 1]; starts[dst3 + 2] = positions[p + 2];
                ends[dst3] = positions[p + 3]; ends[dst3 + 1] = positions[p + 4]; ends[dst3 + 2] = positions[p + 5];
                corners[dst2] = pattern[v][0]; corners[dst2 + 1] = pattern[v][1];
            }
        }
        return { starts, ends, corners };
    }

    /** Create one styled draw call per UV direction in the native pass. */
    function addNativeUvLines(channel, T, paths, color, width) {
        const positions = nativeUvPositions(paths);
        if (!positions.length) return null;
        const quads = nativeUvQuads(positions);
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.BufferAttribute(quads.starts, 3));
        geometry.setAttribute('endpoint', new T.BufferAttribute(quads.ends, 3));
        geometry.setAttribute('corner', new T.BufferAttribute(quads.corners, 2));
        const material = nativeUvMaterial(T, color, width, settings.uvGlow);
        const mesh = new T.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.onBeforeRender = renderer => {
            renderer.getDrawingBufferSize(material.uniforms.viewport.value);
            material.uniforms.pixelRatio.value = renderer.getPixelRatio?.() || window.devicePixelRatio || 1;
        };
        channel.add(mesh);
        return material;
    }

    /** Remove only this mod's native UV channel and release its GPU objects. */
    function clearNativeUv(reason = '') {
        if (nativeUv.channel) bridge?.nativeThree?.removeChannel?.(NATIVE_UV_CHANNEL);
        nativeUv.channel = null;
        nativeUv.pathsU = nativeUv.pathsV = null;
        nativeUv.materials = [];
        nativeUv.colorU = nativeUv.colorV = '';
        nativeUv.width = nativeUv.glow = 0;
        state.uvRendererActive = 'canvas';
        state.nativeUvReason = reason;
    }

    /** Update shader uniforms when UV style options change without rebuilding quads. */
    function syncNativeUvStyle(T, native, width) {
        nativeUv.materials.forEach((material, index) => {
            if (!material) return;
            material.uniforms.lineColor.value = new T.Color(index ? settings.colors.uvV : settings.colors.uvU);
            material.uniforms.lineWidth.value = width;
            material.uniforms.haloWidth.value = settings.uvGlow;
        });
        Object.assign(nativeUv, { colorU: settings.colors.uvU, colorV: settings.colors.uvV, width, glow: settings.uvGlow });
        native.requestRender?.();
    }

    /** Update native UV geometry only when paths, colors or visibility change. */
    function renderNativeUv() {
        const T = window.THREE, native = bridge?.nativeThree;
        if (!T?.ShaderMaterial || !T?.Mesh || !T?.Vector2) { state.nativeUvReason = 'no-three'; return false; }
        if (!native?.createChannel) { state.nativeUvReason = 'no-bridge'; return false; }
        const channel = native.createChannel(NATIVE_UV_CHANNEL, T, { phase: 'post' });
        if (!channel) { state.nativeUvReason = 'no-channel'; return false; }
        const pathsU = settings.visible.uvU ? state.paths.uvU : EMPTY_UV_PATHS;
        const pathsV = settings.visible.uvV ? state.paths.uvV : EMPTY_UV_PATHS;
        const width = settings.uvMode === 'arrows' ? settings.uvArrowWidth : settings.uvWidth;
        const geometryChanged = channel !== nativeUv.channel || pathsU !== nativeUv.pathsU || pathsV !== nativeUv.pathsV;
        const styleChanged = settings.colors.uvU !== nativeUv.colorU || settings.colors.uvV !== nativeUv.colorV ||
            width !== nativeUv.width || settings.uvGlow !== nativeUv.glow;
        if (geometryChanged) {
            native.clearChannel(NATIVE_UV_CHANNEL);
            nativeUv.materials = [addNativeUvLines(channel, T, pathsU, settings.colors.uvU, width),
                addNativeUvLines(channel, T, pathsV, settings.colors.uvV, width)];
            Object.assign(nativeUv, { channel, pathsU, pathsV });
        }
        if (geometryChanged || styleChanged) syncNativeUvStyle(T, native, width);
        state.uvRendererActive = 'native';
        state.nativeUvReason = '';
        return true;
    }

    /** Pick gradient detail adaptively and skip gradient mode when start equals end color. */
    function curveGradient(pathCount) {
        if (settings.colors.curve.toLowerCase() === settings.curveEnd.toLowerCase()) return undefined;
        // Overlay strokes each gradient step separately per path; scale steps down on dense selections.
        const steps = pathCount > 150 ? 4 : pathCount > 60 ? 6 : pathCount > 25 ? 12 : 24;
        return { start: settings.colors.curve, end: settings.curveEnd, steps };
    }

    /** Publish only this mod's channel, preserving inspector and other overlays. */
    function render() {
        if (!bridge?.overlay || state.commandActive) return;
        const hasUv = ['uvU', 'uvV'].some(category => settings.visible[category] && state.paths[category].length);
        const nativeRequested = settings.enabled && settings.uvEnabled && settings.uvRenderer === 'native' && hasUv;
        const nativeActive = nativeRequested && renderNativeUv();
        if (!nativeActive) clearNativeUv(settings.uvRenderer === 'native' && !hasUv ? '' : state.nativeUvReason);
        for (const [category, channel] of Object.entries(CHANNELS)) {
            const paths = state.paths[category];
            if (nativeActive && (category === 'uvU' || category === 'uvV')) { bridge.overlay.clearChannel(channel); continue; }
            if (!settings.enabled || !settings.visible[category] || !paths.length) { bridge.overlay.clearChannel(channel); continue; }
            const isUv = category === 'uvU' || category === 'uvV';
            const gradient = category === 'curve' ? curveGradient(paths.length) : undefined;
            const glow = isUv ? settings.uvGlow : settings.glow;
            bridge.overlay.setChannel(channel, { typeKey: category === 'face' ? 'face' : 'edge', paths, isDimmer: false,
                color: settings.colors[category], gradient,
                lineWidth: isUv ? (settings.uvMode === 'arrows' ? settings.uvArrowWidth : settings.uvWidth) : settings.width,
                glow });
        }
        updateNativeHint();
        renderCurveLabels();
    }

    /** Draw one editable label at the parameter start of each selected spline body. */
    function renderCurveLabels() {
        const overlay = bridge?.overlay;
        const parent = overlay?.canvasStatic?.parentElement;
        if (!parent || !overlay.project3dTo2dMutate) return;
        if (state.labelLayer?.parentElement !== parent) {
            state.labelLayer?.remove();
            state.labelLayer = uiElement('div', 'pcmc-lightselected-labels');
            state.labelLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:3';
            parent.appendChild(state.labelLayer);
        }
        state.labelLayer.replaceChildren();
        if (!settings.enabled || !settings.visible.curve || !settings.curveStartText) return;
        const target = typeof document.createDocumentFragment === 'function' ? document.createDocumentFragment() : state.labelLayer;
        const baseCss = `position:absolute;left:0;top:0;display:none;white-space:pre;color:${settings.colors.curve};font:600 12px sans-serif;text-shadow:0 1px 2px #000;will-change:transform`;
        for (const point of state.curveStarts) {
            const label = uiElement('span', '', settings.curveStartText);
            label.style.cssText = baseCss;
            label.point = point;
            label._vis = false; label._tx = NaN; label._ty = NaN;
            target.appendChild(label);
        }
        if (target !== state.labelLayer) state.labelLayer.appendChild(target);
        updateCurveLabels();
    }

    /** Keep labels attached to world-space spline starts while the camera moves. */
    function updateCurveLabels() {
        const overlay = bridge?.overlay;
        if (!state.labelLayer || !overlay?.project3dTo2dMutate) return;
        overlay.updateMatrix?.();
        for (const label of state.labelLayer.children) {
            const point = overlay.project3dTo2dMutate(label.point);
            const visible = !!(point && point.z >= -1 && point.z <= 1 &&
                point.x >= 0 && point.x <= overlay.width && point.y >= 0 && point.y <= overlay.height);
            if (label._vis !== visible) { label.style.display = visible ? '' : 'none'; label._vis = visible; }
            if (!visible) continue;
            const x = Math.round(point.x), y = Math.round(point.y);
            if (label._tx !== x || label._ty !== y) {
                label.style.transform = `translate3d(${x}px,${y}px,0) translate(8px,-100%)`;
                label._tx = x; label._ty = y;
            }
        }
    }

    /** Commit completed rebuild paths and trigger a render if generation is current. */
    function commitRebuild(paths, labels, startedAt) {
        state.paths = paths;
        state.curveStarts = labels;
        state.error = '';
        render();
        state.lastBuildMs = performance.now() - startedAt;
    }

    /** Rebuild paths and discard work superseded by newer selection events. */
    async function rebuild(generation) {
        const startedAt = performance.now(), paths = emptyPaths(), labels = [];
        const groups = selectionGroups();
        // Use lighter tessellation for large selections so projection and Canvas stay responsive.
        const quality = groups.size > 60 ? 0.35 : groups.size > 20 ? 0.5 : 1;
        const budget = { count: 0, sliceStart: startedAt, quality };
        state.uvDiagnostics = [];
        state.cameraDependent = false;
        try {
            for (const [body, descriptors] of groups) {
                if (generation !== state.generation || state.disposed) return;
                await sampleBody(body, descriptors, paths, labels, generation, budget);
            }
            if (generation !== state.generation || state.disposed) return;
            commitRebuild(paths, labels, startedAt);
        } catch (error) {
            if (generation !== state.generation || state.disposed) return;
            state.error = String(error.message || error);
            state.lastBuildMs = performance.now() - startedAt;
            console.warn('[LightSelected] Refresh failed', error);
        }
    }

    /** Coalesce notifications and immediately invalidate obsolete geometry. */
    function refresh(preservePaths = false) {
        state.generation++;
        if (state.frame !== null) cancelAnimationFrame(state.frame);
        state.frame = null;
        if (state.commandActive) return;
        if (!preservePaths) {
            state.paths = emptyPaths();
            state.curveStarts = [];
            clearChannels();
        }
        if (!settings.enabled || !state.ready || state.disposed) return;
        state.frame = requestAnimationFrame(() => {
            state.frame = null;
            void rebuild(state.generation);
        });
    }

    /** Force a complete geometry refresh when called through the public API. */
    function forceRefresh() {
        state.uvCache.clear();
        state.uvTrimCache.clear();
        state.edgeCache.clear();
        refresh();
    }

    /** Reflect the persisted toggle state in the ModPanel button. */
    function updateButton() {
        if (!button) return;
        button.disabled = !state.ready;
        button.setAttribute('aria-pressed', String(settings.enabled));
        const label = t(settings.enabled ? 'btnOn' : 'btnOff');
        button.title = state.ready ? label : t('btnWaiting');
        button.setAttribute('data-pcmc-title', button.title);
        if (settings.enabled) button.style.setProperty('color', settings.colors.solid, 'important');
        else button.style.removeProperty('color');
    }

    /** Toggle selection highlighting and save the new state. */
    function toggle() {
        if (state.disposed || !state.ready) return;
        settings.enabled = !settings.enabled;
        saveSettings();
        updateButton();
        refresh();
    }

    const REBUILD_UV_KEYS = ['uvEnabled', 'uvMode', 'uvDensity', 'uvOffsetU', 'uvOffsetV', 'uvArrowCorner',
        'uvArrowSize', 'uvArrowOffsetU', 'uvArrowOffsetV', 'uvArrowKeepAspect', 'uvArrowClip',
        'uvArrowFixedScale', 'uvArrowFixedPixels'];

    /** Apply appearance updates; defer disk writes and heavy UV rebuilds during slider drags. */
    function configure(patch, options = {}) {
        if (state.disposed) return;
        const wasEnabled = settings.enabled;
        settings = normalize({ ...settings, ...patch });
        if (options.defer) scheduleSave(180); else saveSettings();
        updateButton();
        const rebuildUv = REBUILD_UV_KEYS.some(key => patch[key] !== undefined);
        if (rebuildUv) state.uvCache.clear();
        if (wasEnabled !== settings.enabled || rebuildUv) {
            if (!options.defer) { refresh(); return; }
            clearTimeout(state.uiRefreshTimer);
            state.uiRefreshTimer = setTimeout(() => { state.uiRefreshTimer = null; refresh(); }, 60);
        } else {
            render();
        }
    }

    /** Remove the settings dialog and flush any deferred slider save. */
    function closeSettings() {
        if (state.saveTimer) saveSettings();
        state.nativeHintEl = null;
        dialogEvents?.abort();
        dialogEvents = null;
        dialog?.remove();
        dialog = null;
        button?.focus();
    }

    /** Create a PCMC element while leaving theme colors to UI Core. */
    function uiElement(tag, className, text = '') {
        const element = document.createElement(tag);
        element.className = className;
        element.textContent = text;
        return element;
    }

    /** Open a small settings panel from the ModPanel button's context menu. */
    function openSettings(event) {
        event?.preventDefault();
        event?.stopPropagation();
        if (dialog) { closeSettings(); return; }
        if (!window.PCMC_UI?.createColorPicker || !window.PCMC_UI?.createInputRow) {
            console.warn('[LightSelected] Enable PCMC UI Core to open settings');
            return;
        }
        dialog = uiElement('div', 'pcmc-window');
        dialogEvents = new AbortController();
        dialog.id = 'pcmc-lightselected-window';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-label', t('dialogAria'));
        dialog.tabIndex = -1;
        dialog.style.cssText = `top:100px;left:${Math.max(8, window.innerWidth - 410)}px;width:340px;max-width:calc(100vw - 16px);display:flex;flex-direction:column;`;
        populateSettings();
        document.body.appendChild(dialog);
        window.PCMC_UI.bringWindowToFront?.(dialog);
        dialog.focus();
    }

    /** Build a compact PCMC Sample-style window with shared input components. */
    function populateSettings() {
        const header = createSettingsHeader();
        const content = uiElement('div', 'pcmc-scroll-area');
        content.style.cssText = 'padding:16px;display:flex;flex-direction:column;gap:12px';
        content.append(createColorsSection(), createCurveStartControl(), createWidthControl(), createGlowControl(), createUvControls());
        const hint = uiElement('div', '', t('instantHint'));
        hint.style.cssText = 'font-size:11px;color:rgb(var(--neutral-400));padding-top:4px';
        content.appendChild(hint);
        dialog.append(header, content);
        enableDragging(header);
        dialog.addEventListener('keydown', event => event.stopPropagation());
        window.addEventListener('keydown', settingsKeyDown, { capture: true, signal: dialogEvents.signal });
    }

    /** Add independently configurable colors for each supported selection type. */
    function createColorsSection() {
        const section = uiElement('div', 'detail-accordion');
        const title = uiElement('div', '', t('colorsTitle'));
        title.style.cssText = 'font-size:11px;text-transform:uppercase;color:rgb(var(--neutral-400));margin-bottom:8px';
        section.appendChild(title);
        const labels = {
            solid: t('catSolid'), curve: t('catCurveStart'), edge: t('catEdge'),
            face: t('catFace'), uvU: t('catUvU'), uvV: t('catUvV')
        };
        for (const [category, label] of Object.entries(labels)) {
            const picker = window.PCMC_UI.createColorPicker({ label, color: settings.colors[category], hasGlass: false,
                onChange: value => configure({ colors: { ...settings.colors, [category]: value.color } }) });
            picker.insertBefore(createVisibilityCheckbox(category, label), picker.firstChild);
            section.appendChild(picker);
            if (category === 'curve') section.appendChild(window.PCMC_UI.createColorPicker({
                label: t('catCurveEnd'), color: settings.curveEnd, hasGlass: false,
                onChange: value => configure({ curveEnd: value.color })
            }));
        }
        return section;
    }

    /** Create a category visibility checkbox inside its color row. */
    function createVisibilityCheckbox(category, text) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = settings.visible[category];
        checkbox.title = t('showCategory', { name: text });
        checkbox.setAttribute('aria-label', checkbox.title);
        checkbox.style.marginRight = '6px';
        checkbox.addEventListener('change', () => configure({ visible: { ...settings.visible, [category]: checkbox.checked } }));
        return checkbox;
    }

    /** Let the user change the selected spline's start marker without rebuilding geometry. */
    function createCurveStartControl() {
        const control = window.PCMC_UI.createInputRow({ label: t('curveStartLabel'), type: 'text',
            value: settings.curveStartText, onChange: curveStartText => configure({ curveStartText }, { defer: true }) });
        control.input.maxLength = 40;
        control.input.setAttribute('aria-label', t('curveStartLabel'));
        return control.wrapper;
    }

    /** Add the shared window header and an accessible SVG close button. */
    function createSettingsHeader() {
        const header = uiElement('div', 'pcmc-window-header');
        const title = uiElement('span', '', 'LightSelected');
        title.style.cssText = 'font-size:13px;font-weight:600;flex:1';
        const close = uiElement('button', 'pcmc-icon-btn');
        close.type = 'button';
        close.title = t('close');
        close.setAttribute('aria-label', t('closeAria'));
        close.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m6 6 12 12M18 6 6 18"/></svg>';
        close.addEventListener('click', closeSettings);
        header.append(title, close);
        return header;
    }

    /** Synchronize the shared slider and numeric width input without a duplicate value span. */
    function createWidthControl() {
        const options = { label: t('widthLabel'), min: 1, max: 8, step: 0.5, value: settings.width };
        const slider = window.PCMC_UI.createInputRow({ ...options, type: 'range', onChange: update });
        const number = window.PCMC_UI.createInputRow({ ...options, label: '', type: 'number', onChange: update });
        if (slider.input.nextElementSibling?.tagName === 'SPAN') slider.input.nextElementSibling.remove();
        number.input.style.width = '52px';
        number.input.dataset.wheelEnhanced = 'true';
        number.input.setAttribute('aria-label', t('widthNumAria'));
        slider.input.setAttribute('aria-label', t('widthAria'));
        slider.input.parentElement?.appendChild(number.input);
        function update(width) {
            if (width === null || width === '' || !Number.isFinite(Number(width))) return;
            configure({ width }, { defer: true });
            slider.input.value = settings.width;
            number.input.value = settings.width;
        }
        return slider.wrapper;
    }

    /** Create the shared slider used to regulate neon bloom strength. */
    function createGlowControl() {
        const control = window.PCMC_UI.createInputRow({ label: t('glowLabel'), type: 'range', min: 0, max: 30,
            step: 1, value: settings.glow, onChange: glow => configure({ glow }, { defer: true }) });
        control.input.setAttribute('aria-label', t('glowAria'));
        return control.wrapper;
    }

    /** Explain active 3D UV rendering or fallback reason in the settings panel. */
    function updateNativeHint() {
        const el = state.nativeHintEl;
        if (!el) return;
        const show = settings.uvRenderer === 'native';
        el.style.display = show ? '' : 'none';
        if (!show) return;
        const keys = { 'no-three': 'nativeNoThree', 'no-bridge': 'nativeNoBridge', 'no-channel': 'nativeNoChannel' };
        el.textContent = t(keys[state.nativeUvReason] || 'nativeHint');
    }

    /** Build UV grid density, offset and width controls. */
    function createUvGridSection() {
        const grid = uiElement('div', '');
        grid.append(createUvSlider(t('uvDensity'), 1, 5, 1, settings.uvDensity, uvDensity => configure({ uvDensity }, { defer: true })),
            createUvSlider(t('uvOffsetU'), -50, 50, 1, settings.uvOffsetU, uvOffsetU => configure({ uvOffsetU }, { defer: true })),
            createUvSlider(t('uvOffsetV'), -50, 50, 1, settings.uvOffsetV, uvOffsetV => configure({ uvOffsetV }, { defer: true })),
            createUvSlider(t('uvWidth'), 0.5, 4, 0.5, settings.uvWidth, uvWidth => configure({ uvWidth }, { defer: true })));
        return grid;
    }

    /** Build UV corner arrow controls and return references needed for conditional visibility. */
    function createUvArrowsSection(sync) {
        const arrows = uiElement('div', '');
        const corner = window.PCMC_UI.createSelectRow({ label: t('uvCorner'), value: settings.uvArrowCorner,
            options: [{ value: 'minMin', text: 'U− / V−' }, { value: 'maxMin', text: 'U+ / V−' },
                { value: 'maxMax', text: 'U+ / V+' }, { value: 'minMax', text: 'U− / V+' }],
            onChange: uvArrowCorner => configure({ uvArrowCorner }) });
        const fixedScale = createUvCheckbox(t('uvFixedScale'), settings.uvArrowFixedScale,
            uvArrowFixedScale => { configure({ uvArrowFixedScale }); sync(); });
        const relativeSize = createUvSlider(t('uvArrowSize'), 3, 45, 1, settings.uvArrowSize,
            uvArrowSize => configure({ uvArrowSize }, { defer: true }));
        const fixedSize = createUvSlider(t('uvFixedPixels'), 8, 240, 1, settings.uvArrowFixedPixels,
            uvArrowFixedPixels => configure({ uvArrowFixedPixels }, { defer: true }));
        const fixedHint = uiElement('div', '', t('uvFixedHint'));
        fixedHint.style.cssText = 'font-size:11px;color:rgb(var(--neutral-400))';
        arrows.append(corner.wrapper, createUvCheckbox(t('uvKeepAspect'), settings.uvArrowKeepAspect,
                uvArrowKeepAspect => configure({ uvArrowKeepAspect })), fixedScale, relativeSize, fixedSize, fixedHint,
            createUvCheckbox(t('uvNoClip'), !settings.uvArrowClip,
                unchecked => { configure({ uvArrowClip: !unchecked }); sync(); }),
            createUvSlider(t('uvArrowWidth'), 0.5, 8, 0.5, settings.uvArrowWidth, uvArrowWidth => configure({ uvArrowWidth }, { defer: true })),
            createUvSlider(t('uvArrowOffsetU'), 0, 40, 1, settings.uvArrowOffsetU, uvArrowOffsetU => configure({ uvArrowOffsetU }, { defer: true })),
            createUvSlider(t('uvArrowOffsetV'), 0, 40, 1, settings.uvArrowOffsetV, uvArrowOffsetV => configure({ uvArrowOffsetV }, { defer: true })));
        return { arrows, relativeSize, fixedSize, fixedHint };
    }

    /** Create controls for visibility, density and appearance of the UV grid. */
    function createUvControls() {
        const section = uiElement('div', 'detail-accordion');
        const toggle = createUvCheckbox(t('uvToggle'), settings.uvEnabled, uvEnabled => configure({ uvEnabled }));
        const grid = createUvGridSection();
        let arrowParts = null;
        const sync = () => {
            grid.style.display = settings.uvMode === 'grid' ? '' : 'none';
            arrowParts.arrows.style.display = settings.uvMode === 'arrows' ? '' : 'none';
            arrowParts.relativeSize.style.display = settings.uvArrowFixedScale ? 'none' : '';
            arrowParts.fixedSize.style.display = settings.uvArrowFixedScale ? '' : 'none';
            arrowParts.fixedHint.style.display = settings.uvArrowFixedScale && settings.uvArrowClip ? '' : 'none';
            updateNativeHint();
        };
        arrowParts = createUvArrowsSection(sync);
        const mode = window.PCMC_UI.createSelectRow({ label: t('uvMode'), value: settings.uvMode,
            options: [{ value: 'grid', text: t('uvModeGrid') }, { value: 'arrows', text: t('uvModeArrows') }],
            onChange: value => { configure({ uvMode: value }); sync(); } });
        const renderer = window.PCMC_UI.createSelectRow({ label: t('uvRenderer'), value: settings.uvRenderer,
            options: [{ value: 'canvas', text: 'Canvas' }, { value: 'native', text: t('uvRendererNative') }],
            onChange: uvRenderer => { configure({ uvRenderer }); sync(); } });
        state.nativeHintEl = uiElement('div', '', '');
        state.nativeHintEl.style.cssText = 'font-size:11px;color:rgb(var(--neutral-400))';
        section.append(toggle, mode.wrapper, renderer.wrapper, state.nativeHintEl, grid, arrowParts.arrows,
            createUvSlider(t('uvGlow'), 0, 20, 1, settings.uvGlow, uvGlow => configure({ uvGlow }, { defer: true })));
        sync();
        return section;
    }

    /** Create one shared PCMC slider for UV settings. */
    function createUvSlider(label, min, max, step, value, onChange) {
        const control = window.PCMC_UI.createInputRow({ label, type: 'range', min, max, step, value, onChange });
        return control.wrapper;
    }

    /** Create a compact checkbox row for an arrow rendering option. */
    function createUvCheckbox(text, checked, onChange) {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = checked;
        checkbox.addEventListener('change', () => onChange(checkbox.checked));
        label.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:12px;padding:3px 0';
        label.append(checkbox, document.createTextNode(text));
        return label;
    }

    /** Close settings before Escape reaches modeling shortcuts. */
    function settingsKeyDown(event) {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        closeSettings();
    }

    /** Keep drag listeners scoped to the window to avoid UI Core's global listener leak. */
    function enableDragging(header) {
        let origin = null;
        header.style.touchAction = 'none';
        header.addEventListener('pointerdown', event => {
            if (event.button !== 0 || event.target.closest('button')) return;
            const rect = dialog.getBoundingClientRect();
            origin = { x: event.clientX - rect.left, y: event.clientY - rect.top };
            header.setPointerCapture(event.pointerId);
        });
        header.addEventListener('pointermove', event => {
            if (!origin) return;
            dialog.style.left = `${Math.max(0, Math.min(window.innerWidth - dialog.offsetWidth, event.clientX - origin.x))}px`;
            dialog.style.top = `${Math.max(0, Math.min(window.innerHeight - dialog.offsetHeight, event.clientY - origin.y))}px`;
        });
        header.addEventListener('lostpointercapture', () => { origin = null; });
    }

    /** Publish a root-level button that ModPanel automatically captures. */
    function createButton() {
        button = document.createElement('button');
        button.id = BUTTON;
        button.setAttribute('data-pcmc-panel-btn', 'true');
        button.type = 'button';
        button.innerHTML = ICON;
        button.style.display = 'none';
        button.addEventListener('click', event => { event.stopPropagation(); toggle(); });
        button.addEventListener('contextmenu', openSettings);
        updateButton();
        document.body.appendChild(button);
    }

    /** Stop geometry reads while a Plasticity command owns the selected bodies. */
    function pauseForCommand() {
        state.commandActive = true;
        clearTimeout(state.resumeTimer);
        state.generation++;
        if (state.frame !== null) cancelAnimationFrame(state.frame);
        state.frame = null;
    }

    /** Resume sampling after the command has released its geometry. */
    function resumeAfterCommand() {
        clearTimeout(state.resumeTimer);
        state.resumeTimer = setTimeout(() => {
            if (state.disposed) return;
            state.commandActive = false;
            state.uvCache.clear(); state.uvTrimCache.clear(); state.edgeCache.clear();
            refresh();
        }, 0);
    }

    /** Subscribe to concrete signal objects so removal uses the same signal. */
    function subscribeSignals() {
        const signals = bridge._editor?.signals || window.__editor?.signals;
        const selection = signals?.selectionDelta || signals?.selectionChanged;
        if (!selection?.add || !selection?.remove) throw new Error('Selection signal unavailable');
        const bindings = new Map([[selection, () => refresh()]]);
        if (signals.commandStarted?.add && signals.commandStarted?.remove)
            bindings.set(signals.commandStarted, pauseForCommand);
        if (signals.commandEnded?.add && signals.commandEnded?.remove)
            bindings.set(signals.commandEnded, resumeAfterCommand);
        for (const signal of [signals.databaseChanged, signals.historyChanged]) {
            if (signal?.add && signal?.remove && !bindings.has(signal))
                bindings.set(signal, () => { state.uvCache.clear(); state.uvTrimCache.clear(); state.edgeCache.clear(); refresh(); });
        }
        for (const [signal, handler] of bindings) {
            signal.add(handler);
            state.subscriptions.push({ signal, handler });
        }
    }

    /** Test bridge capabilities instead of assuming a particular app version. */
    function dependenciesReady() {
        bridge = window.PCMC_Editor;
        const methods = ['getSelectedIds', 'getSelected', 'lookupItem', 'safeGetEdges', 'getEdgePoints'];
        return document.body && bridge?._editor && methods.every(name => typeof bridge[name] === 'function') &&
            typeof bridge.overlay?.setChannel === 'function' && typeof bridge.overlay?.clearChannel === 'function';
    }

    /** Initialize once after the editor is ready, with bounded startup retries. */
    function start(attempt = 0) {
        if (state.disposed) return;
        if (!dependenciesReady()) {
            if (attempt < 120) state.timer = setTimeout(() => start(attempt + 1), 500);
            else console.warn('[LightSelected] PCMC Editor unavailable; reload after enabling it.');
            return;
        }
        try { activate(); }
        catch (error) { state.error = String(error); console.warn('[LightSelected] Startup failed', error); dispose(); }
    }

    /** Attach the mod without restarting the shared renderer. */
    function activate() {
        bridge.overlay.init();
        subscribeSignals();
        state.ready = true;
        createButton();
        state.commands = window.PCMC_Commands;
        state.commands?.registerCustomCommand(COMMAND, toggle);
        state.monitor = setInterval(restoreChannel, 150);
        refresh();
    }

    /** The inspector clears all shared channels on close; restore only our cached channel. */
    function restoreChannel() {
        if (state.disposed || !settings.enabled || state.commandActive) return;
        if ((state.cameraDependent || state.curveStarts.length) && hasCameraMoved()) {
            updateCurveLabels();
            if (state.cameraDependent) {
                if (settings.uvMode === 'arrows' && settings.uvArrowFixedScale) state.uvCache.clear();
                refresh(true);
                return;
            }
        }
        if (state.curveStarts.length && !state.labelLayer?.parentElement) renderCurveLabels();
        if (!hasAnyPaths(state.paths)) return;
        if (state.uvRendererActive === 'native' &&
            bridge.nativeThree?.getChannel?.(NATIVE_UV_CHANNEL) !== nativeUv.channel) { render(); return; }
        if (Object.entries(CHANNELS).some(([category, channel]) => settings.visible[category] && state.paths[category].length &&
            !(state.uvRendererActive === 'native' && (category === 'uvU' || category === 'uvV')) &&
            !bridge.overlay.channels?.has(channel))) render();
    }

    /** Compare viewport size and camera matrices against the cached Float32Array without allocating strings. */
    function hasCameraMoved() {
        const overlay = bridge.overlay;
        const view = overlay?.cameraCache?.matrixWorldInverse?.elements;
        const projection = overlay?.cameraCache?.projectionMatrix?.elements;
        if (!view || !projection) return false;
        const cache = state.cameraCache;
        let changed = !state.hasCameraCache || Math.abs(cache[0] - overlay.width) > 1e-4 || Math.abs(cache[1] - overlay.height) > 1e-4;
        for (let i = 0; i < 16; i++) {
            if (Math.abs(cache[2 + i] - view[i]) > 1e-4 || Math.abs(cache[18 + i] - projection[i]) > 1e-4) changed = true;
            cache[2 + i] = view[i];
            cache[18 + i] = projection[i];
        }
        cache[0] = overlay.width; cache[1] = overlay.height;
        state.hasCameraCache = true;
        return changed;
    }

    /** Release only resources owned by LightSelected. */
    function dispose() {
        if (state.saveTimer) saveSettings();
        state.disposed = true;
        state.generation++;
        clearTimeout(state.timer);
        clearTimeout(state.resumeTimer);
        clearTimeout(state.uiRefreshTimer);
        clearInterval(state.monitor);
        if (state.frame !== null) cancelAnimationFrame(state.frame);
        for (const { signal, handler } of state.subscriptions) signal.remove(handler);
        state.subscriptions = [];
        state.uvCache.clear();
        state.uvTrimCache.clear();
        state.edgeCache.clear();
        state.commands?.unregisterCustomCommand?.(COMMAND);
        clearChannels();
        state.labelLayer?.remove();
        state.labelLayer = null;
        button?.remove();
        closeSettings();
        state.paths = emptyPaths();
    }

    /** Return diagnostic data without leaking mutable internal state. */
    function getStatus() {
        return { version: VERSION, ready: state.ready && !state.disposed, ...cloneSettings(),
            uvRendererActive: state.uvRendererActive, nativeUvReason: state.nativeUvReason,
            lastBuildMs: state.lastBuildMs, uvCacheFaces: state.uvCache.size,
            uvTrimCacheFaces: state.uvTrimCache.size, edgeCacheEntries: state.edgeCache.size,
            pathCount: totalPathCount(state.paths),
            uvPathCount: state.paths.uvU.length + state.paths.uvV.length,
            uvDiagnostics: state.uvDiagnostics.slice(), error: state.error };
    }

    /** Clear only LightSelected channels from the shared renderer. */
    function clearChannels() {
        Object.values(CHANNELS).forEach(channel => bridge?.overlay?.clearChannel(channel));
        clearNativeUv();
        state.labelLayer?.replaceChildren();
    }

    window.PCMC_LightSelected = { toggle, configure, refresh: forceRefresh, dispose, getStatus };
    start();
})();
