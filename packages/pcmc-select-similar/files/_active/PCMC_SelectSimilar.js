/**
 * PCMC Select Similar & Geometry Selection Suite
 * @version 2.4.2
 *
 * @data-map
 * - window.localStorage['pcmc_select_similar_unit']: UI display & tolerance unit ('mm' | 'cm' | 'm' | 'in')
 * - window.localStorage['pls_boot_lang']: active UI language code (read-only)
 * - Mods_data/Mods_logs/PCMC_SelectSimilar_debug.log (+ .1.log rotation at 1 MB): debug trace (only when window.__PCMC_SELECT_SIMILAR_DEBUG = true)
 */

;(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    // Clean up previous instance on hot-reload before re-initializing.
    if (typeof window.__pcmc_select_similar_cleanup === 'function') {
        try { window.__pcmc_select_similar_cleanup(); } catch (_) {}
    }

    const fs = api.fs;
    const path = api.path;

    const MOD_NAME = 'PCMC_SelectSimilar';
    const MOD_VERSION = '2.4.2';

    const COMMAND_ID = 'command:pcmc-mod:select-similar';
    const COMMAND_ID_TOPOLOGY = 'command:pcmc-mod:select-similar-topology';
    const COMMAND_ID_SIZE = 'command:pcmc-mod:select-similar-size';
    const COMMAND_ID_NORMAL = 'command:pcmc-mod:select-similar-normal';
    const COMMAND_ID_DIR = 'command:pcmc-mod:select-similar-dir';
    const COMMAND_ID_FILL = 'command:pcmc-mod:fill-selection';
    const COMMAND_ID_INTERSECTING = 'command:pcmc-mod:select-intersecting';
    const COMMAND_ID_ALL_INTERSECTIONS = 'command:pcmc-mod:select-all-intersections';

    const UNIT_FACTORS = { mm: 0.001, cm: 0.01, m: 1.0, in: 0.0254 };
    const SURFACE_TYPES = ['plane', 'cylinder', 'sphere', 'cone', 'torus', 'blend', 'other'];
    const MAX_LOG_LINES = 5000;
    const MAX_LOG_BYTES = 1024 * 1024;
    const YIELD_BUDGET_MS = 16;

    // =========================================================================
    // 1. VECTOR SVG ICONS (pure currentColor + fill-opacity + bold letters)
    // =========================================================================
    // Built-in SVGs avoid <mask style="mask-type:luminance"> because _PCMC_IconManager.cleanSvg()
    // rewrites every non-"none" fill to currentColor, which flattens black mask cutouts into white blobs.

    const MAIN_CUBE_SVG =
        '<path d="M7 5L12 8L7 11L2 8Z" fill="currentColor" fill-opacity="0.95"/>' +
        '<path d="M2 8L7 11V18L2 15Z" fill="currentColor" fill-opacity="0.35"/>' +
        '<path d="M12 8L7 11V18L12 15Z" fill="currentColor" fill-opacity="0.65"/>' +
        '<path d="M7 5L12 8V15L7 18L2 15V8ZM2 8L7 11L12 8M7 11V18" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>';

    // Compact upper-left isometric cube leaving full room on bottom-right for large 13.5u bold letters.
    const MINI_CUBE_SVG =
        '<path d="M5.5 2L10 4.6L5.5 7.2L1 4.6Z" fill="currentColor" fill-opacity="0.9"/>' +
        '<path d="M1 4.6L5.5 7.2V13L1 10.4Z" fill="currentColor" fill-opacity="0.3"/>' +
        '<path d="M10 4.6L5.5 7.2V13L10 10.4Z" fill="currentColor" fill-opacity="0.58"/>' +
        '<path d="M5.5 2L10 4.6V10.4L5.5 13L1 10.4V4.6ZM1 4.6L5.5 7.2L10 4.6M5.5 7.2V13" fill="none" stroke="currentColor" stroke-width="0.95" stroke-linejoin="round"/>';

    function makeCubeLetterSvg(letterPath, fillRule = '') {
        const ruleAttr = fillRule ? ` fill-rule="${fillRule}" clip-rule="${fillRule}"` : '';
        return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${MINI_CUBE_SVG}<path${ruleAttr} d="${letterPath}" fill="currentColor"/></svg>`;
    }

    const BUILTIN_ICONS = {
        main:
            `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${MAIN_CUBE_SVG}` +
            '<path d="M18.5 5.5L19.6 8.9L23 10L19.6 11.1L18.5 14.5L17.4 11.1L14 10L17.4 8.9Z" fill="currentColor"/>' +
            '<path d="M15.2 14.2L15.9 16.3L18 17L15.9 17.7L15.2 19.8L14.5 17.7L12.4 17L14.5 16.3Z" fill="currentColor" fill-opacity="0.75"/></svg>',
        topology: makeCubeLetterSvg('M11.5 9.5H23V12.2H18.7V22.5H15.8V12.2H11.5Z'),
        size: makeCubeLetterSvg('M22.5 12.1H15.2V14.6H22.5V22.5H12V19.9H19.7V17.2H12.4V9.5H22.5Z'),
        normal: makeCubeLetterSvg('M12 22.5V9.5H14.8L20.2 17.8V9.5H23V22.5H20.2L14.8 14.2V22.5Z'),
        dir: makeCubeLetterSvg(
            'M12 9.5H17.4C21 9.5 23 12 23 16C23 20 21 22.5 17.4 22.5H12Z' +
            'M14.8 12.1V19.9H17.2C19.1 19.9 20.1 18.5 20.1 16C20.1 13.5 19.1 12.1 17.2 12.1Z',
            'evenodd'
        ),
        fill:
            '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<path d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 1.5"/>' +
            '<path d="M12 6L17.5 9.2V14.8L12 18L6.5 14.8V9.2L12 6Z" fill="currentColor" fill-opacity="0.45" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>' +
            '<circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
        fillInvert:
            '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<path d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 1.5"/>' +
            '<path d="M8.5 9.5H15M15 9.5L12.5 7M15 9.5L12.5 12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
            '<path d="M15.5 14.5H9M9 14.5L11.5 12M9 14.5L11.5 17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        intersecting:
            '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<rect x="3" y="3" width="11" height="11" rx="1.5" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.6"/>' +
            '<rect x="10" y="10" width="11" height="11" rx="1.5" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.6"/>' +
            '<rect x="10" y="10" width="4" height="4" fill="currentColor" fill-opacity="0.5" stroke="currentColor" stroke-width="1.4"/></svg>',
        allIntersections:
            '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<rect x="2.5" y="3" width="9" height="9" rx="1.5" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.6"/>' +
            '<rect x="7" y="7.5" width="9" height="9" rx="1.5" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.6"/>' +
            '<circle cx="17.5" cy="6.5" r="3.5" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.6"/>' +
            '<rect x="7" y="7.5" width="4.5" height="4.5" fill="currentColor" fill-opacity="0.55" stroke="currentColor" stroke-width="1.2"/>' +
            '<path d="M18 15L21 21M21 15L18 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
    };

    function sanitizeSvg(svgStr) {
        if (typeof svgStr !== 'string' || !svgStr.includes('<svg')) return '';
        return svgStr
            .replace(/<(script|foreignObject|iframe|object|embed)[\s\S]*?(<\/\1\s*>|\/>)/gi, '')
            .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
            .replace(/(href\s*=\s*["']?)\s*javascript:/gi, '$1#')
            .trim();
    }

    function getModsRootDir() {
        const currentDir = typeof __dirname !== 'undefined' ? __dirname : (api.env?.mods || '');
        if (!currentDir || !path) return '';
        const base = path.basename(currentDir);
        return (base === 'User_mods' || /^Mods_\d/i.test(base)) ? path.dirname(currentDir) : currentDir;
    }

    function getVersionedModDirs(modsRoot) {
        if (!modsRoot || !fs || !fs.existsSync(modsRoot)) return [];
        try {
            return fs.readdirSync(modsRoot, { withFileTypes: true })
                .filter(d => d.isDirectory() && /^Mods_\d/i.test(d.name))
                .map(d => d.name)
                .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        } catch (_) {
            return [];
        }
    }

    function loadIconSvg(filenames, fallback) {
        if (!fs || !path) return fallback;
        const list = Array.isArray(filenames) ? filenames : [filenames];
        const modsRoot = getModsRootDir();
        const versionDirs = getVersionedModDirs(modsRoot);
        const searchDirs = [
            ...versionDirs.map(d => path.join(modsRoot, d, 'Icons')),
            modsRoot ? path.join(modsRoot, 'Icons') : ''
        ].filter(Boolean);

        for (const dir of searchDirs) {
            for (const name of list) {
                try {
                    const filePath = path.join(dir, name);
                    if (!fs.existsSync(filePath)) continue;
                    const raw = fs.readFileSync(filePath, 'utf-8').trim();
                    // Skip legacy luminance-mask SVGs that break under _PCMC_IconManager.cleanSvg().
                    if (!raw || raw.length <= 50 || /<mask\b/i.test(raw)) continue;
                    const cleaned = sanitizeSvg(raw);
                    if (cleaned) return cleaned;
                } catch (_) {}
            }
        }
        return fallback;
    }

    const MAIN_ICON_SVG = BUILTIN_ICONS.main;
    const TOPOLOGY_ICON_SVG = BUILTIN_ICONS.topology;
    const SIZE_ICON_SVG = BUILTIN_ICONS.size;
    const NORMAL_ICON_SVG = BUILTIN_ICONS.normal;
    const DIR_ICON_SVG = BUILTIN_ICONS.dir;
    const FILL_ICON_SVG = loadIconSvg(['PCMC_FillSelection.svg', 'fill-selection.svg'], BUILTIN_ICONS.fill);
    const FILL_INVERT_ICON_SVG = loadIconSvg(['PCMC_FillSelection_invert.svg', 'fill-selection-invert.svg'], BUILTIN_ICONS.fillInvert);
    const INTERSECTING_ICON_SVG = loadIconSvg(['PCMC_SelectIntersecting.svg', 'select-intersecting.svg'], BUILTIN_ICONS.intersecting);
    const ALL_INTERSECTIONS_ICON_SVG = loadIconSvg(['PCMC_SelectAllIntersections.svg', 'select-all-intersections.svg'], BUILTIN_ICONS.allIntersections);

    function registerIconGroup(mgr, keys, svg) {
        for (const key of keys) {
            if (typeof mgr.registerCommandIcon === 'function') {
                mgr.registerCommandIcon(key, svg);
            }
            mgr.defaultFallbacks[key] = svg;
            if (mgr.cache) delete mgr.cache[key];
        }
    }

    function registerIcons() {
        const mgr = window.PCMC_IconManager;
        if (!mgr) return;
        if (!mgr.defaultFallbacks) mgr.defaultFallbacks = {};

        const groups = [
            [[COMMAND_ID, 'select-similar', 'select-similar.svg', 'pcmc-mod-select-similar', 'PCMC_SelectSimilar', 'PCMC_SelectSimilar.svg'], MAIN_ICON_SVG],
            [[COMMAND_ID_TOPOLOGY, 'select-similar-topology', 'select-similar-topology.svg', 'pcmc-mod-select-similar-topology', 'PCMC_SelectSimilar_topology', 'PCMC_SelectSimilar_topology.svg'], TOPOLOGY_ICON_SVG],
            [[COMMAND_ID_SIZE, 'select-similar-size', 'select-similar-size.svg', 'pcmc-mod-select-similar-size', 'PCMC_SelectSimilar_size', 'PCMC_SelectSimilar_size.svg'], SIZE_ICON_SVG],
            [[COMMAND_ID_NORMAL, 'select-similar-normal', 'select-similar-normal.svg', 'pcmc-mod-select-similar-normal', 'PCMC_SelectSimilar_normal', 'PCMC_SelectSimilar_normal.svg'], NORMAL_ICON_SVG],
            [[COMMAND_ID_DIR, 'select-similar-dir', 'select-similar-dir.svg', 'pcmc-mod-select-similar-dir', 'PCMC_SelectSimilar_dir', 'PCMC_SelectSimilar_dir.svg'], DIR_ICON_SVG],
            [[COMMAND_ID_FILL, 'fill-selection', 'fill-selection.svg', 'pcmc-mod-fill-selection', 'PCMC_FillSelection', 'PCMC_FillSelection.svg'], FILL_ICON_SVG],
            [['fill-selection-invert', 'fill-selection-invert.svg', 'pcmc-mod-fill-selection-invert', 'PCMC_FillSelection_invert', 'PCMC_FillSelection_invert.svg'], FILL_INVERT_ICON_SVG],
            [[COMMAND_ID_INTERSECTING, 'select-intersecting', 'select-intersecting.svg', 'pcmc-mod-select-intersecting', 'PCMC_SelectIntersecting', 'PCMC_SelectIntersecting.svg'], INTERSECTING_ICON_SVG],
            [[COMMAND_ID_ALL_INTERSECTIONS, 'select-all-intersections', 'select-all-intersections.svg', 'pcmc-mod-select-all-intersections', 'PCMC_SelectAllIntersections', 'PCMC_SelectAllIntersections.svg'], ALL_INTERSECTIONS_ICON_SVG]
        ];

        for (const [keys, svg] of groups) {
            registerIconGroup(mgr, keys, svg);
        }
    }

    // =========================================================================
    // 2. LOGGING (opt-in debug with size cap and 1 MB file rotation)
    // =========================================================================

    function isDebug() {
        return typeof window.__PCMC_SELECT_SIMILAR_DEBUG !== 'undefined' && !!window.__PCMC_SELECT_SIMILAR_DEBUG;
    }

    let lastRunLogBuffer = [];

    function resetRunLogBuffer() {
        lastRunLogBuffer = [];
    }

    function appendRunLog(msg, data = null) {
        if (!isDebug() || lastRunLogBuffer.length >= MAX_LOG_LINES) return;
        let payload = '';
        if (data !== null && data !== undefined) {
            try { payload = `: ${JSON.stringify(data)}`; } catch (_) { payload = `: ${String(data)}`; }
        }
        lastRunLogBuffer.push(`[${new Date().toISOString()}] ${msg}${payload}`);
        console.log(`[SelectSimilar LOG] ${msg}`, data ?? '');
    }

    function resolveLogDir() {
        if (!path) return '';
        if (api.env?.logs) return api.env.logs;
        if (api.env?.data) return path.join(api.env.data, 'Mods_logs');
        return '';
    }

    function saveRunLogFile() {
        if (!isDebug() || !fs || !path || lastRunLogBuffer.length === 0) return;
        const logDir = resolveLogDir();
        if (!logDir) return;
        try {
            if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
            const logPath = path.join(logDir, 'PCMC_SelectSimilar_debug.log');
            const rotatedPath = path.join(logDir, 'PCMC_SelectSimilar_debug.1.log');
            if (fs.existsSync(logPath) && fs.statSync(logPath).size >= MAX_LOG_BYTES) {
                try { fs.renameSync(logPath, rotatedPath); } catch (_) {}
            }
            fs.writeFileSync(logPath, lastRunLogBuffer.join('\n') + '\n', 'utf-8');
        } catch (e) {
            console.error('[PCMC_SelectSimilar] Failed to write debug log:', e);
        }
    }

    function debugLog(section, data) {
        if (!isDebug()) return;
        appendRunLog(`[${section}]`, data);
    }

    function debugGroup(title) {
        if (!isDebug()) return;
        appendRunLog(`=== GROUP: ${title} ===`);
    }

    function debugGroupEnd() {
        if (!isDebug()) return;
        appendRunLog('=== END GROUP ===');
    }

    // =========================================================================
    // 3. LOCALIZATION, VALIDATION & SAFE STORAGE
    // =========================================================================

    const langData = {
        en: {
            mod_title: 'Select Similar',
            cmd_topology: 'Select Similar: Topology / Type',
            cmd_size: 'Select Similar: Size / Area / Length',
            cmd_normal: 'Select Similar: Normal Vector / Orientation',
            cmd_dir: 'Select Similar: Sweep / Extrusion Axis',
            cmd_fill_selection: 'Fill Selection: Boundary Edge Loop to Faces',
            cmd_fill_invert: 'Fill Selection: Invert Inside / Outside',
            cmd_intersecting: 'Select Intersecting (Colliding Bodies)',
            cmd_all_intersections: 'Find All Intersecting Bodies in Scene',
            lbl_title: 'Select Similar',
            btn_cancel: 'Cancel',
            btn_ok: 'Apply',
            tab_bodies: 'Bodies',
            tab_subgeometry: 'Sub-geometry',
            lbl_source_stats: 'SOURCE OBJECT STATS',
            lbl_stat_type: 'Type:',
            lbl_stat_topo: 'Faces/Edges/Verts:',
            lbl_stat_size: 'Size/Stats:',
            lbl_stat_area: 'Area:',
            lbl_stat_surface_area: 'Surface Area:',
            lbl_stat_perimeter: 'Perimeter:',
            lbl_stat_length: 'Length:',
            lbl_stat_volume: 'Volume:',
            lbl_stat_radius_dia: 'Radius / Dia:',
            lbl_stat_normal: 'Normal:',
            lbl_stat_tangent: 'Tangent:',
            lbl_none: 'None',
            lbl_type_solid: 'SOLID BODY',
            lbl_type_sheet: 'SHEET BODY',
            lbl_type_wire: 'WIRE / CURVE BODY',
            lbl_type_face: 'FACE',
            lbl_type_edge: 'EDGE',
            lbl_surf_plane: 'Plane',
            lbl_surf_cylinder: 'Cylinder',
            lbl_surf_sphere: 'Sphere',
            lbl_surf_cone: 'Cone',
            lbl_surf_torus: 'Torus',
            lbl_surf_blend: 'Blend',
            lbl_surf_other: 'Other',
            lbl_edge_line: 'Line',
            lbl_edge_circle: 'Circle',
            lbl_edge_curve: 'Curve',
            lbl_fill_inside: 'Inside',
            lbl_fill_outside: 'Outside',
            lbl_match_criteria: 'MATCH CRITERIA',
            chk_topology: 'Topology',
            chk_topology_tt: 'Faces, Edges, Vertices count',
            chk_size: 'Volume / Area of body',
            chk_size_tt: 'Volume for Solids, Area for Sheets',
            chk_surf: 'Surface Area / Perimeter',
            chk_surf_tt: 'Total surface area or boundary perimeter',
            chk_facetypes: 'Face Types',
            chk_facetypes_tt: 'Planar, Cylindrical, Spherical, Conical, Toroidal, etc.',
            chk_diameters: 'Hole / Cylinder Diameters',
            chk_diameters_tt: 'Matching hole and cylinder diameters',
            chk_tangent: 'Spline / Curve Direction',
            chk_tangent_tt: 'Orientation of curve or spline tangent vector',
            chk_material: 'Material',
            chk_material_tt: 'Match objects with the same assigned material',
            chk_visible_only: 'Visible / Solo Only',
            chk_visible_only_tt: 'Ignore hidden objects and objects hidden in Isolate (Solo) mode',
            chk_sub_type: 'Sub-geometry Type',
            chk_sub_type_tt: 'Plane, Cylinder, Line, Arc, etc.',
            chk_sub_area: 'Surface Area',
            chk_sub_area_tt: 'Surface area of selected face',
            chk_sub_length: 'Length / Perimeter',
            chk_sub_length_tt: 'Perimeter of face or length of edge',
            chk_sub_radius: 'Radius / Diameter',
            chk_sub_radius_tt: 'Holes, Fillets, Arcs radius and diameter',
            chk_sub_normal: 'Normal / Orientation',
            chk_sub_normal_tt: 'Normal vector of face or direction vector of edge',
            chk_sub_dir: 'Surface Extrusion Axis',
            chk_sub_dir_tt: 'Smooth tangent chain (G1) or extrusion axis',
            lbl_tolerance: 'Tolerance ({unit}):',
            lbl_angle_tolerance: 'Angle Tolerance (°):',
            lbl_scope: 'SEARCH SCOPE',
            tab_scope_all: 'All Scene',
            tab_scope_sel: 'Within Selection',
            btn_select_similar: 'Select Similar',
            btn_stop: 'Stop Search',
            err_editor_missing: 'PCMC_Editor module is required for Select Similar.',
            err_select_body: 'Select an object, face, or edge first!',
            err_invalid_tolerance: 'Tolerance and angle must be valid non-negative numbers.',
            err_tab_mismatch: 'Active tab does not match current selection type.',
            err_select_closed_loop: 'Select a closed loop of edges first!',
            err_loop_not_closed: 'Edge loop is not closed! Could not isolate region.',
            err_select_intersect_source: 'Select at least one body first to find intersections!',
            err_no_intersections: 'No intersecting objects found!',
            err_selection_failed: 'Selection search error!',
            err_fill_failed: 'Fill selection error!',
            err_intersect_failed: 'Intersection search error!',
            err_all_intersect_failed: 'Scene intersection search error!',
            msg_calculating: 'Analyzing geometry...',
            msg_found_similar: 'Selected similar items: {val}',
            msg_found_intersecting: 'Found {val} intersecting objects',
            msg_fill_success: 'Filled ({mode}): {val} faces',
            msg_fill_inverted: 'Inverted fill: {val} faces ({mode})',
            msg_cancelled: 'Search cancelled',
            err_no_matches: 'No similar items found!'
        },
        ru: {
            mod_title: 'Select Similar',
            cmd_topology: 'Выделить схожие: Топология / Тип',
            cmd_size: 'Выделить схожие: Размер / Площадь / Длина',
            cmd_normal: 'Выделить схожие: Направление нормали',
            cmd_dir: 'Выделить схожие: Ось протяжки / Касательная',
            cmd_fill_selection: 'Заливка выделения: Контур рёбер в грани',
            cmd_fill_invert: 'Заливка: Переключить Внутри / Снаружи',
            cmd_intersecting: 'Выделить пересекающиеся объекты',
            cmd_all_intersections: 'Найти все пересечения в сцене',
            lbl_title: 'Select Similar',
            btn_cancel: 'Отмена',
            btn_ok: 'Готово',
            tab_bodies: 'Тела',
            tab_subgeometry: 'Суб-геометрия',
            lbl_source_stats: 'СВОЙСТВА ОБЪЕКТА',
            lbl_stat_type: 'Тип:',
            lbl_stat_topo: 'Грани/Рёбра/Вершины:',
            lbl_stat_size: 'Размеры/Свойства:',
            lbl_stat_area: 'Площадь:',
            lbl_stat_surface_area: 'Площадь поверхности:',
            lbl_stat_perimeter: 'Периметр:',
            lbl_stat_length: 'Длина:',
            lbl_stat_volume: 'Объём:',
            lbl_stat_radius_dia: 'Радиус / Диам.:',
            lbl_stat_normal: 'Нормаль:',
            lbl_stat_tangent: 'Касательная:',
            lbl_none: 'Нет',
            lbl_type_solid: 'ТВЕРДОЕ ТЕЛО',
            lbl_type_sheet: 'ПОВЕРХНОСТЬ',
            lbl_type_wire: 'КРИВАЯ / СПЛАЙН',
            lbl_type_face: 'ГРАНЬ',
            lbl_type_edge: 'РЕБРО',
            lbl_surf_plane: 'Плоскость',
            lbl_surf_cylinder: 'Цилиндр',
            lbl_surf_sphere: 'Сфера',
            lbl_surf_cone: 'Конус',
            lbl_surf_torus: 'Тор',
            lbl_surf_blend: 'Скругление',
            lbl_surf_other: 'Другое',
            lbl_edge_line: 'Линия',
            lbl_edge_circle: 'Окружность',
            lbl_edge_curve: 'Кривая',
            lbl_fill_inside: 'Внутри',
            lbl_fill_outside: 'Снаружи',
            lbl_match_criteria: 'КРИТЕРИИ ПОИСКА',
            chk_topology: 'Топология',
            chk_topology_tt: 'Количество граней, рёбер и вершин',
            chk_size: 'Объем / Площадь тела',
            chk_size_tt: 'Объем для твердых тел, площадь для поверхностей',
            chk_surf: 'Площадь поверхности / Периметр',
            chk_surf_tt: 'Суммарная площадь поверхности или внешний периметр',
            chk_facetypes: 'Типы граней',
            chk_facetypes_tt: 'Соотношение типов граней (плоскости, цилиндры, сферы, конусы, торы)',
            chk_diameters: 'Диаметры отверстий / валов',
            chk_diameters_tt: 'Совпадение диаметров отверстий и валов',
            chk_tangent: 'Направление сплайнов',
            chk_tangent_tt: 'Направление первой касательной (тангента) сплайна или линии',
            chk_material: 'Материал',
            chk_material_tt: 'Совпадение назначенного материала',
            chk_visible_only: 'Только видимые / Соло',
            chk_visible_only_tt: 'Игнорировать скрытые объекты и объекты, неактивные в режиме Isolate (Соло)',
            chk_sub_type: 'Тип суб-геометрии',
            chk_sub_type_tt: 'Плоскость, Цилиндр, Линия, Дуга и т.д.',
            chk_sub_area: 'Площадь поверхности',
            chk_sub_area_tt: 'Площадь выделенной грани',
            chk_sub_length: 'Длина / Периметр',
            chk_sub_length_tt: 'Периметр грани или длина ребра',
            chk_sub_radius: 'Радиус / Диаметр',
            chk_sub_radius_tt: 'Радиус и диаметр отверстий, скруглений и дуг',
            chk_sub_normal: 'Направление нормали / ориентация',
            chk_sub_normal_tt: 'Вектор нормали грани или вектор направления ребра',
            chk_sub_dir: 'Ось протяжки / направления',
            chk_sub_dir_tt: 'Гладкая цепочка сопряжений (G1) или ось экструзии',
            lbl_tolerance: 'Допуск ({unit}):',
            lbl_angle_tolerance: 'Угловой допуск (°):',
            lbl_scope: 'ОБЛАСТЬ ПОИСКА',
            tab_scope_all: 'Вся сцена',
            tab_scope_sel: 'Только в выделенном',
            btn_select_similar: 'Выделить схожие',
            btn_stop: 'Остановить поиск',
            err_editor_missing: 'Для работы Select Similar требуется модуль _PCMC_Editor.',
            err_select_body: 'Выберите объект, грань или ребро!',
            err_invalid_tolerance: 'Допуск и угол должны быть корректными неотрицательными числами.',
            err_tab_mismatch: 'Активная вкладка не соответствует типу выделенного элемента.',
            err_select_closed_loop: 'Выделите замкнутый контур рёбер!',
            err_loop_not_closed: 'Контур рёбер не замкнут! Не удалось изолировать область.',
            err_select_intersect_source: 'Выберите хотя бы один объект для поиска пересечений!',
            err_no_intersections: 'Пересекающихся объектов не найдено!',
            err_selection_failed: 'Ошибка при поиске схожих элементов!',
            err_fill_failed: 'Ошибка заливки выделения!',
            err_intersect_failed: 'Ошибка поиска пересечений!',
            err_all_intersect_failed: 'Ошибка поиска всех пересечений в сцене!',
            msg_calculating: 'Анализ геометрии...',
            msg_found_similar: 'Выделено схожих объектов: {val}',
            msg_found_intersecting: 'Найдено {val} пересекающихся объектов',
            msg_fill_success: 'Залито ({mode}): {val} граней',
            msg_fill_inverted: 'Инвертировано: {val} граней ({mode})',
            msg_cancelled: 'Поиск остановлен',
            err_no_matches: 'Схожих объектов не найдено!'
        }
    };

    let currentLang = 'en';
    let currentUnit = 'cm';

    let mainWindowRef = null;
    let selectedSourceId = null;
    let sourceStats = null;
    let originalSelectionSnapshot = null;
    let originalScopeVersionIds = [];
    let currentScope = 'all';
    let activeTab = 'bodies';
    let lastFillState = null;
    let coreReadyHandler = null;

    function safeStorageGet(key, fallback = null) {
        try {
            const val = window.localStorage.getItem(key);
            return val !== null ? val : fallback;
        } catch (_) {
            return fallback;
        }
    }

    function safeStorageSet(key, val) {
        try { window.localStorage.setItem(key, String(val)); } catch (_) {}
    }

    function validateUnit(raw) {
        return typeof raw === 'string' && Object.prototype.hasOwnProperty.call(UNIT_FACTORS, raw) ? raw : 'cm';
    }

    function normalizeLangCode(raw) {
        if (typeof raw !== 'string') return 'en';
        const cleaned = raw.trim().toLowerCase();
        if (!/^[a-z]{2}(-[a-z]{2})?$/.test(cleaned)) return 'en';
        if (langData[cleaned]) return cleaned;
        const base = cleaned.split('-')[0];
        return /^[a-z]{2}$/.test(base) ? base : 'en';
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function resolveConfiguredLang() {
        const sysLang = (navigator.language || 'en').split('-')[0];
        const storageVal = api.storage && typeof api.storage.get === 'function' ? api.storage.get('language') : null;
        if (typeof storageVal === 'string') return normalizeLangCode(storageVal);
        if (storageVal && typeof storageVal === 'object') {
            const nested = storageVal.language || storageVal.value || storageVal.lang;
            if (typeof nested === 'string') return normalizeLangCode(nested);
        }
        const bootLang = safeStorageGet('pls_boot_lang', null);
        return normalizeLangCode(bootLang || sysLang);
    }

    function mergeSafeTranslations(langCode, parsed) {
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const source = parsed[langCode] && typeof parsed[langCode] === 'object' && !Array.isArray(parsed[langCode])
            ? parsed[langCode]
            : parsed;
        const merged = Object.assign({}, langData.en, langData[langCode] || {});
        for (const key of Object.keys(langData.en)) {
            if (Object.prototype.hasOwnProperty.call(source, key) && typeof source[key] === 'string' && source[key].length > 0) {
                merged[key] = source[key];
            }
        }
        langData[langCode] = merged;
    }

    function loadTranslations() {
        currentUnit = validateUnit(safeStorageGet('pcmc_select_similar_unit', 'cm'));
        currentLang = resolveConfiguredLang();
        if (currentLang === 'en' || !fs || !path) return;

        try {
            const modsRoot = getModsRootDir();
            if (!modsRoot) return;
            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const versionDirs = getVersionedModDirs(modsRoot);
            const currentDir = typeof __dirname !== 'undefined' ? __dirname : (api.env?.mods || '');
            const candidates = [
                currentDir ? path.join(currentDir, fileName) : '',
                path.join(modsRoot, 'localization', fileName),
                ...versionDirs.map(dir => path.join(modsRoot, dir, 'localization', fileName))
            ].filter(Boolean);

            for (const candidatePath of candidates) {
                if (!fs.existsSync(candidatePath)) continue;
                const parsed = JSON.parse(fs.readFileSync(candidatePath, 'utf-8'));
                mergeSafeTranslations(currentLang, parsed);
                break;
            }
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }

    function t(key) {
        const dict = langData[currentLang] || langData.en;
        return dict[key] || langData.en[key] || key;
    }

    function tFormat(key, params = {}) {
        let str = t(key);
        for (const paramKey of Object.keys(params)) {
            str = str.split(`{${paramKey}}`).join(String(params[paramKey]));
        }
        return str;
    }

    function showToast(msg, type = 'info') {
        if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
            window.PCMC_UI.showToast(msg, type);
        } else {
            console.log(`[Select Similar] [${type}] ${msg}`);
        }
    }

    function parseNonNegativeNumber(raw) {
        if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
        if (typeof raw !== 'string') return null;
        const clean = raw.replace(',', '.').trim();
        if (!clean) return null;
        const parsed = Number(clean);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    }

    function getEditorBridge(silent = false) {
        const bridge = window.PCMC_Editor;
        if (bridge) return bridge;
        if (!silent) showToast(t('err_editor_missing'), 'warning');
        return null;
    }

    function getSelectionObject(Bridge) {
        return (Bridge && typeof Bridge.getSelected === 'function' ? Bridge.getSelected() : null)
            || window.__editor?.selection?.selected
            || null;
    }

    function toArray(collection) {
        if (!collection) return [];
        if (Array.isArray(collection)) return collection;
        try { return Array.from(collection); } catch (_) { return []; }
    }

    function yieldToEventLoop() {
        return new Promise(resolve => setTimeout(resolve, 0));
    }

    // =========================================================================
    // 4. OPERATION STATUS FSM & CANCELLATION
    // =========================================================================

    const OperationStatus = {
        IDLE: 'IDLE',
        SEARCHING: 'SEARCHING',
        LONG_SEARCH: 'LONG_SEARCH',
        SUCCESS: 'SUCCESS',
        NOT_FOUND: 'NOT_FOUND',
        CANCELLED: 'CANCELLED',
        ERROR: 'ERROR'
    };

    let currentOperationStatus = OperationStatus.IDLE;
    let currentAbortController = null;

    /**
     * Returns the current FSM status of running/last selection operation.
     * @returns {string}
     */
    function getOperationStatus() {
        return currentOperationStatus;
    }

    /**
     * Returns true while a search/fill/collision operation is actively running.
     * @returns {boolean}
     */
    function isOperationActive() {
        return currentOperationStatus === OperationStatus.SEARCHING || currentOperationStatus === OperationStatus.LONG_SEARCH;
    }

    function startCancellableOperation(operationName) {
        if (currentAbortController) {
            try { currentAbortController.abort(true); } catch (_) {}
        }
        resetRunLogBuffer();

        let escHandler = null;
        let longSearchTimer = null;
        currentOperationStatus = OperationStatus.SEARCHING;

        longSearchTimer = setTimeout(() => {
            if (currentOperationStatus === OperationStatus.SEARCHING) {
                currentOperationStatus = OperationStatus.LONG_SEARCH;
                debugLog(`OperationStatus ${operationName}`, 'LONG_SEARCH');
            }
        }, 250);

        const controller = {
            isCancelled: false,
            name: operationName,
            abort(silent = false) {
                if (this.isCancelled || !isOperationActive()) return;
                this.isCancelled = true;
                currentOperationStatus = OperationStatus.CANCELLED;
                this.cleanupListeners();
                debugLog(`OperationStatus ${this.name}`, 'CANCELLED');
                if (!silent) showToast(t('msg_cancelled'), 'info');
            },
            finish(finalStatus, data = null) {
                if (this.isCancelled) return;
                currentOperationStatus = finalStatus || OperationStatus.IDLE;
                debugLog(`OperationStatus ${this.name} -> ${currentOperationStatus}`, data);
                this.cleanup();
            },
            cleanupListeners() {
                if (longSearchTimer) { clearTimeout(longSearchTimer); longSearchTimer = null; }
                if (escHandler) { window.removeEventListener('keydown', escHandler, true); escHandler = null; }
            },
            cleanup() {
                this.cleanupListeners();
                if (currentAbortController === controller) {
                    currentOperationStatus = OperationStatus.IDLE;
                    currentAbortController = null;
                }
            }
        };

        currentAbortController = controller;
        escHandler = (e) => {
            if (e.key === 'Escape' && isOperationActive() && currentAbortController === controller && !controller.isCancelled) {
                e.preventDefault();
                e.stopPropagation();
                controller.abort(false);
            }
        };
        window.addEventListener('keydown', escHandler, true);

        return {
            isCancelled: () => controller.isCancelled,
            abort: (silent = false) => controller.abort(silent),
            finish: (status, data) => controller.finish(status, data),
            cleanup: () => controller.cleanup()
        };
    }

    // =========================================================================
    // 5. UNITS, VECTORS & MATRIX MATH HELPERS
    // =========================================================================

    function formatUnitValue(val, unit) {
        if (!Number.isFinite(val)) return '0';
        const decimals = unit === 'm' ? 5 : (unit === 'in' ? 4 : 3);
        return parseFloat(val.toFixed(decimals)).toString();
    }

    function convertVolume(m3Val, unit) {
        if (unit === 'mm') return m3Val * 1e9;
        if (unit === 'cm') return m3Val * 1e6;
        if (unit === 'in') return m3Val * 61023.7441;
        return m3Val;
    }

    function convertArea(m2Val, unit) {
        if (unit === 'mm') return m2Val * 1e6;
        if (unit === 'cm') return m2Val * 1e4;
        if (unit === 'in') return m2Val * 1550.0031;
        return m2Val;
    }

    function convertLength(mVal, unit) {
        if (unit === 'mm') return mVal * 1000;
        if (unit === 'cm') return mVal * 100;
        if (unit === 'in') return mVal * 39.3700787;
        return mVal;
    }

    function getToleranceMeters(toleranceVal, unit, dimension) {
        const factor = UNIT_FACTORS[validateUnit(unit)];
        const raw = Math.max(0, Number(toleranceVal) || 0) * Math.pow(factor, dimension);
        const minEps = dimension === 1 ? 1e-7 : (dimension === 2 ? 1e-10 : 1e-12);
        return Math.max(raw, minEps);
    }

    function readPositiveNumber(raw, propNames = ['length', 'value', 'amount', 'amountSum']) {
        if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
        if (!raw || typeof raw !== 'object') return 0;
        // Never treat a Promise (async WASM return) as a numeric value; suppress unhandled rejection if it fails.
        if (typeof raw.then === 'function') {
            try { raw.catch?.(() => {}); } catch (_) {}
            return 0;
        }
        for (const prop of propNames) {
            const val = raw[prop];
            if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
        }
        return 0;
    }

    function withinTolerance(a, b, tol, requirePositive = true) {
        // Explicit finite check prevents NaN (from non-numeric metrics) from silently passing `Math.abs(a - b) > tol`.
        if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) return false;
        if (typeof tol !== 'number' || !Number.isFinite(tol) || tol < 0) return false;
        if (requirePositive && (a <= 1e-9 || b <= 1e-9)) return false;
        return Math.abs(a - b) <= tol;
    }

    function vecDot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
    function vecSub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
    function vecCross(a, b) {
        return {
            x: a.y * b.z - a.z * b.y,
            y: a.z * b.x - a.x * b.z,
            z: a.x * b.y - a.y * b.x
        };
    }
    function vecLen(v) { return Math.hypot(v.x, v.y, v.z); }
    function vecNormalize(v) {
        if (!v) return null;
        const len = vecLen(v);
        return len > 1e-12 ? { x: v.x / len, y: v.y / len, z: v.z / len } : null;
    }

    function parseVector3(v) {
        if (!v) return null;
        if (Array.isArray(v) && v.length >= 3) {
            const x = Number(v[0]), y = Number(v[1]), z = Number(v[2]);
            return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? { x, y, z } : null;
        }
        if (typeof v !== 'object') return null;
        const readCoord = (fnNames, propNames) => {
            for (const fn of fnNames) {
                if (typeof v[fn] !== 'function') continue;
                try {
                    const res = v[fn]();
                    if (typeof res === 'number' && Number.isFinite(res)) return res;
                } catch (_) {}
            }
            for (const prop of propNames) {
                if (typeof v[prop] === 'number' && Number.isFinite(v[prop])) return v[prop];
            }
            return null;
        };
        const x = readCoord(['X', 'x', 'GetX', 'getX'], ['x', 'X', '0']);
        const y = readCoord(['Y', 'y', 'GetY', 'getY'], ['y', 'Y', '1']);
        const z = readCoord(['Z', 'z', 'GetZ', 'getZ'], ['z', 'Z', '2']);
        return x !== null && y !== null && z !== null ? { x, y, z } : null;
    }

    function getBodyWorldMatrixElements(item) {
        if (!item) return null;
        try { item.view?.updateWorldMatrix?.(true, false); } catch (_) {}
        const candidate = item.view?.matrixWorld || item.matrix || item.view?.matrix || item.model?.matrix;
        const el = candidate?.elements || candidate;
        return (el && (Array.isArray(el) || ArrayBuffer.isView(el)) && el.length >= 16) ? el : null;
    }

    function transformVectorByMatrix(vec, matrix) {
        if (!vec) return null;
        const m = matrix?.elements || matrix;
        if (!m || (!Array.isArray(m) && !ArrayBuffer.isView(m)) || m.length < 16) {
            return vecNormalize(vec) || vec;
        }
        const transformed = {
            x: m[0] * vec.x + m[4] * vec.y + m[8] * vec.z,
            y: m[1] * vec.x + m[5] * vec.y + m[9] * vec.z,
            z: m[2] * vec.x + m[6] * vec.y + m[10] * vec.z
        };
        return vecNormalize(transformed) || vec;
    }

    function transformPointByMatrix(pt, matrix) {
        if (!pt) return null;
        const m = matrix?.elements || matrix;
        if (!m || (!Array.isArray(m) && !ArrayBuffer.isView(m)) || m.length < 16) return pt;
        return {
            x: pt.x * m[0] + pt.y * m[4] + pt.z * m[8] + m[12],
            y: pt.x * m[1] + pt.y * m[5] + pt.z * m[9] + m[13],
            z: pt.x * m[2] + pt.y * m[6] + pt.z * m[10] + m[14]
        };
    }

    function readEdgeInterval(edge, curve = null) {
        const readFrom = (obj) => {
            if (!obj || typeof obj.GetInterval !== 'function') return null;
            try {
                const iv = obj.GetInterval();
                if (!iv) return null;
                if (typeof iv.Get === 'function') {
                    const a = Number(iv.Get(0)), b = Number(iv.Get(1));
                    if (Number.isFinite(a) && Number.isFinite(b) && b > a) return [a, b];
                }
                const a = Number(iv.tmin ?? iv.min ?? iv.start ?? iv.low ?? iv[0]);
                const b = Number(iv.tmax ?? iv.max ?? iv.end ?? iv.high ?? iv[1]);
                if (Number.isFinite(a) && Number.isFinite(b) && b > a) return [a, b];
            } catch (_) {}
            return null;
        };
        return readFrom(edge) || readFrom(curve) || [0, 1];
    }

    function unwrapPkList(raw) {
        if (!raw) return [];
        if (Array.isArray(raw)) return raw;
        if (raw.left && raw.right) return [raw.left, raw.right];
        if (typeof raw.GetVertices === 'function') return unwrapPkList(raw.GetVertices());
        if (typeof raw.Size === 'function' && typeof raw.Get === 'function') {
            const out = [];
            const len = raw.Size();
            for (let i = 0; i < len; i++) out.push(raw.Get(i));
            return out;
        }
        try { return Array.from(raw); } catch (_) { return []; }
    }

    function getEdgeVerticesList(edge, Bridge = null) {
        if (!edge) return [];
        try {
            if (typeof edge.GetVertices === 'function') {
                const verts = unwrapPkList(edge.GetVertices());
                if (verts.length > 0) return verts;
            }
        } catch (_) {}
        if (Bridge && typeof Bridge.safeGetVertices === 'function') {
            try {
                const verts = Bridge.safeGetVertices(edge);
                if (verts && verts.length > 0) return verts;
            } catch (_) {}
        }
        return [];
    }

    function collectMidpointParams(edge, curve = null) {
        // Parasolid Eval* / GetPointAndTangent methods often expect normalized u in [0, 1]; try 0.5 first before raw interval midpoint.
        const params = [0.5];
        const pushUnique = (val) => {
            if (typeof val === 'number' && Number.isFinite(val) && params.every(p => Math.abs(p - val) > 1e-6)) {
                params.push(val);
            }
        };
        if (edge && typeof edge.Denormalize === 'function') {
            try { pushUnique(Number(edge.Denormalize(0.5))); } catch (_) {}
        }
        const [u0, u1] = readEdgeInterval(edge, curve);
        pushUnique((u0 + u1) * 0.5);
        return params;
    }

    function buildDetailsId(kind, bodyVersionId, entityId = 0) {
        if (kind === 'solid') return `4:${bodyVersionId}`;
        if (kind === 'sheet') return `5:${bodyVersionId}`;
        if (kind === 'wire') return `6:${bodyVersionId}`;
        if (kind === 'face') return `2:${bodyVersionId}f${entityId}`;
        if (kind === 'edge') return `0:${bodyVersionId}e${entityId}`;
        return `4:${bodyVersionId}`;
    }

    // =========================================================================
    // 6. SELECTION INSPECTION, VISIBILITY & SNAPSHOT HELPERS
    // =========================================================================

    function safeClearCollection(coll) {
        if (!coll) return;
        try {
            if (typeof coll.clear === 'function') coll.clear();
            else if (Array.isArray(coll)) coll.length = 0;
            else if (typeof coll.removeAll === 'function') coll.removeAll();
        } catch (_) {}
    }

    function safeAddToCollection(coll, item) {
        if (!coll || !item) return;
        try {
            if (typeof coll.add === 'function') coll.add(item);
            else if (Array.isArray(coll) && !coll.includes(item)) coll.push(item);
            else if (typeof coll.push === 'function') coll.push(item);
        } catch (_) {}
    }

    function restoreDefaultSelectionMode(Bridge) {
        if (!Bridge || typeof Bridge.setSelectionMode !== 'function') return;
        try {
            Bridge.setSelectionMode('selection:mode:set:solid');
            Bridge.setSelectionMode('selection:mode:toggle:face');
            Bridge.setSelectionMode('selection:mode:toggle:edge');
        } catch (_) {}
    }

    function parseBodyIdFromFullId(fullId) {
        const parts = String(fullId).split(':');
        if (parts.length >= 2) {
            const match = parts[1].match(/^(\d+)/);
            return match ? parseInt(match[1], 10) : NaN;
        }
        return parseInt(fullId, 10);
    }

    function getVersionIdsFromSelection(selected, Bridge = null) {
        const ids = new Set();
        const addId = (raw) => {
            const n = parseInt(raw, 10);
            if (Number.isFinite(n) && n > 0) ids.add(n);
        };

        const extractCollection = (coll, fn) => {
            for (const item of toArray(coll)) addId(fn(item));
        };

        if (selected) {
            extractCollection(selected.solids, s => s?.userData?.versionId || s?.versionId || s?.id);
            extractCollection(selected.sheets, s => s?.userData?.versionId || s?.versionId || s?.id);
            extractCollection(selected.curves || selected.wires, s => s?.userData?.versionId || s?.versionId || s?.id || s?.bodyVersionId);
            extractCollection(selected.faces, f => f?.bodyVersionId || f?.userData?.versionId);
            extractCollection(selected.edges, e => e?.bodyVersionId || e?.userData?.versionId);
            for (const id of toArray(selected.ids)) addId(parseBodyIdFromFullId(id));
        }
        if (Bridge && typeof Bridge.getSelectedIds === 'function') {
            try {
                for (const fullId of Bridge.getSelectedIds()) addId(parseBodyIdFromFullId(fullId));
            } catch (_) {}
        }
        return Array.from(ids);
    }

    function saveOriginalSelection(Bridge) {
        const selected = getSelectionObject(Bridge);
        originalSelectionSnapshot = [];
        originalScopeVersionIds = [];
        if (!selected) return;

        originalScopeVersionIds = getVersionIdsFromSelection(selected, Bridge);
        const facesArr = toArray(selected.faces);
        const edgesArr = toArray(selected.edges);

        if (facesArr.length > 0) {
            for (const f of facesArr) {
                const entityId = f.entityId ?? (typeof f.Id === 'function' ? f.Id() : f.id);
                const bodyVersionId = f.bodyVersionId || f.userData?.versionId;
                if (bodyVersionId && entityId !== undefined) {
                    originalSelectionSnapshot.push({ type: 'face', entityId, bodyVersionId });
                }
            }
            return;
        }
        if (edgesArr.length > 0) {
            for (const e of edgesArr) {
                const entityId = e.entityId ?? (typeof e.Id === 'function' ? e.Id() : e.id);
                const bodyVersionId = e.bodyVersionId || e.userData?.versionId;
                if (bodyVersionId && entityId !== undefined) {
                    originalSelectionSnapshot.push({ type: 'edge', entityId, bodyVersionId });
                }
            }
            return;
        }
        for (const vId of originalScopeVersionIds) {
            originalSelectionSnapshot.push({ type: 'body', versionId: vId });
        }
    }

    async function restoreOriginalSelection(Bridge) {
        if (!originalSelectionSnapshot || originalSelectionSnapshot.length === 0) return;
        const selected = getSelectionObject(Bridge);
        if (!selected) return;

        try { selected.removeAll(); } catch (_) {}
        if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();

        const faces = originalSelectionSnapshot.filter(s => s.type === 'face');
        const edges = originalSelectionSnapshot.filter(s => s.type === 'edge');
        const bodies = originalSelectionSnapshot.filter(s => s.type === 'body');

        if (faces.length > 0) {
            await selectMultipleSubgeometries(Bridge, 'face', faces);
        } else if (edges.length > 0) {
            await selectMultipleSubgeometries(Bridge, 'edge', edges);
        } else if (bodies.length > 0) {
            await selectMultipleBodies(Bridge, bodies.map(b => b.versionId));
        }
    }

    function parseSubgeometryFullId(fullId) {
        const parts = String(fullId).split(':');
        if (parts.length < 2) return null;
        const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
        if (!match) return null;
        const letter = match[2].toLowerCase();
        if (letter !== 'f' && letter !== 'e') return null;
        return {
            selectionType: letter === 'f' ? 'face' : 'edge',
            bodyVersionId: parseInt(match[1], 10),
            entityId: parseInt(match[3], 10),
            rawId: fullId
        };
    }

    function detectAllSelectedSources(Bridge) {
        if (!Bridge) return [];
        const items = [];
        const selectedIds = Bridge.getSelectedIds ? Bridge.getSelectedIds() : [];
        for (const fullId of selectedIds) {
            const parsed = parseSubgeometryFullId(fullId);
            if (parsed) items.push(parsed);
        }
        if (items.length > 0) return items;

        const selected = getSelectionObject(Bridge);
        for (const f of toArray(selected?.faces)) {
            const bodyId = f.bodyVersionId || f.userData?.versionId;
            const entId = f.entityId ?? (typeof f.Id === 'function' ? f.Id() : f.id);
            if (bodyId && entId !== undefined) {
                items.push({ selectionType: 'face', bodyVersionId: parseInt(bodyId, 10), entityId: parseInt(entId, 10), rawId: buildDetailsId('face', bodyId, entId) });
            }
        }
        for (const e of toArray(selected?.edges)) {
            const bodyId = e.bodyVersionId || e.userData?.versionId;
            const entId = e.entityId ?? (typeof e.Id === 'function' ? e.Id() : e.id);
            if (bodyId && entId !== undefined) {
                items.push({ selectionType: 'edge', bodyVersionId: parseInt(bodyId, 10), entityId: parseInt(entId, 10), rawId: buildDetailsId('edge', bodyId, entId) });
            }
        }
        if (items.length > 0) return items;

        for (const vId of getVersionIdsFromSelection(selected, Bridge)) {
            items.push({ selectionType: 'body', bodyVersionId: vId, entityId: 0, rawId: selectedIds[0] || null });
        }
        return items;
    }

    function detectCurrentSelection(Bridge) {
        const sources = detectAllSelectedSources(Bridge);
        if (sources.length === 0) return null;
        return sources.find(s => s.selectionType === 'face')
            || sources.find(s => s.selectionType === 'edge')
            || sources[0];
    }

    function getAllVersionIds(Bridge) {
        const ids = new Set();
        try {
            const gm = Bridge.geo?.read?.geometryModel || Bridge.geo?.geometryModel;
            if (gm && typeof gm.entries === 'function') {
                for (const [vId, item] of gm.entries()) {
                    if (!item) continue;
                    const view = item.view || item;
                    if (!view || !Bridge.nodes || typeof Bridge.nodes.item2key !== 'function') continue;
                    const nodeKey = Bridge.nodes.item2key(view);
                    if (nodeKey !== undefined && nodeKey !== null && nodeKey > 0) {
                        const numId = typeof vId === 'number' ? vId : parseInt(vId, 10);
                        if (Number.isFinite(numId)) ids.add(numId);
                    }
                }
            }
        } catch (_) {}

        if (ids.size > 0) return Array.from(ids);

        try {
            const bodies = Bridge.getAllBodies ? Bridge.getAllBodies() : [];
            for (const b of bodies) {
                const vId = b.id || b.versionId || b.userData?.versionId || b.view?.userData?.versionId;
                if (!vId) continue;
                const item = Bridge.lookupItem(vId);
                if (!item?.model) continue;
                const cls = (item.model.constructor?.name || (typeof item.model.Class === 'function' ? item.model.Class() : '')).toLowerCase();
                if (cls.includes('solid') || cls.includes('sheet') || cls.includes('wire') || cls.includes('curve')) {
                    ids.add(parseInt(vId, 10));
                }
            }
        } catch (_) {}
        return Array.from(ids);
    }

    function isItemVisible(Bridge, vId) {
        if (!Bridge || vId === undefined || vId === null) return true;
        try {
            const item = Bridge.lookupItem ? Bridge.lookupItem(vId) : null;
            if (!item) return true;
            const view = item.view || item;
            const nodes = Bridge.nodes;
            if (nodes) {
                const key = typeof nodes.item2key === 'function' ? nodes.item2key(view) : null;
                const target = key !== null && key !== undefined ? key : view;
                if (typeof nodes.isHidden === 'function' && nodes.isHidden(target)) return false;
                if (typeof nodes.isVisible === 'function' && !nodes.isVisible(target)) return false;
                if (nodes.allHidden && (nodes.allHidden.has?.(target) || nodes.allHidden.includes?.(target) || (key !== null && nodes.allHidden.has?.(key)))) {
                    return false;
                }
                if (nodes.isolationLevel > 0 && typeof nodes.isIsolated === 'function' && !nodes.isIsolated(target)) {
                    return false;
                }
            }
            if (view.visible === false) return false;
        } catch (_) {}
        return true;
    }

    function getItemMaterialId(Bridge, itemOrView) {
        if (!Bridge?.nodes || !itemOrView) return null;
        try {
            const view = itemOrView.view || itemOrView;
            const key = typeof Bridge.nodes.item2key === 'function' ? Bridge.nodes.item2key(view) : null;
            const target = key !== null && key !== undefined ? key : view;
            if (typeof Bridge.nodes.getMaterialId === 'function') {
                const matId = Bridge.nodes.getMaterialId(target);
                if (matId !== undefined && matId !== null) return matId;
            }
            if (typeof Bridge.nodes.getMaterialByKey === 'function' && key !== null && key !== undefined) {
                const mat = Bridge.nodes.getMaterialByKey(key);
                if (mat !== undefined && mat !== null) return mat.id || mat.name || mat;
            }
            if (typeof Bridge.nodes.getMaterial === 'function') {
                const mat = Bridge.nodes.getMaterial(target);
                if (mat !== undefined && mat !== null) return mat.id || mat.name || mat;
            }
        } catch (_) {}
        return null;
    }

    // =========================================================================
    // 7. GEOMETRY CLASSIFICATION & PROPERTY EXTRACTION
    // =========================================================================

    const geometryDetailsCache = new Map();

    async function getCachedGeometryDetails(Bridge, rawId) {
        if (!rawId || typeof rawId !== 'string' || !rawId.includes(':') || !Bridge?.getGeometryDetails) return null;
        if (geometryDetailsCache.has(rawId)) return geometryDetailsCache.get(rawId);
        try {
            const details = await Bridge.getGeometryDetails(rawId);
            geometryDetailsCache.set(rawId, details);
            return details;
        } catch (_) {
            geometryDetailsCache.set(rawId, null);
            return null;
        }
    }

    function clearGeometryCache() {
        geometryDetailsCache.clear();
    }

    function getBodyModelType(model) {
        const cls = (model?.constructor?.name || (typeof model?.Class === 'function' ? model.Class() : 'Solid')).toLowerCase();
        if (cls.includes('sheet')) return 'sheet';
        if (cls.includes('wire') || cls.includes('curve')) return 'wire';
        return 'solid';
    }

    function classifyFaceSurface(face) {
        if (!face || typeof face.GetSurface !== 'function') return { type: 'other', labelKey: 'lbl_surf_other', radius: 0 };
        try {
            const surfWrapper = face.GetSurface();
            if (!surfWrapper) return { type: 'other', labelKey: 'lbl_surf_other', radius: 0 };
            const surf = surfWrapper.surface || surfWrapper;
            const cls = (surf.constructor?.name || (typeof surf.Class === 'function' ? surf.Class() : '')).toLowerCase();

            const rMinor = Math.abs(
                surf.minorRadius
                || (typeof surf.GetMinorRadius === 'function' ? surf.GetMinorRadius() : 0)
                || (typeof surf.MinorRadius === 'function' ? surf.MinorRadius() : 0)
                || surf.minor_radius || surf.minRadius || 0
            );
            const rMajor = Math.abs(
                surf.radius
                || (typeof surf.Radius === 'function' ? surf.Radius() : 0)
                || (typeof face.GetRadius === 'function' ? face.GetRadius() : 0)
                || 0
            );
            const r = (cls.includes('torus') || cls.includes('toroid')) ? (rMinor || rMajor) : rMajor;

            if (cls.includes('plane')) return { type: 'plane', labelKey: 'lbl_surf_plane', radius: 0 };
            if (cls.includes('cylinder')) return { type: 'cylinder', labelKey: 'lbl_surf_cylinder', radius: r };
            if (cls.includes('sphere')) return { type: 'sphere', labelKey: 'lbl_surf_sphere', radius: r };
            if (cls.includes('cone')) return { type: 'cone', labelKey: 'lbl_surf_cone', radius: r };
            if (cls.includes('torus') || cls.includes('toroid')) return { type: 'torus', labelKey: 'lbl_surf_torus', radius: r, minorRadius: rMinor, majorRadius: rMajor };
            if (cls.includes('blend') || cls.includes('fillet') || cls.includes('revolute') || cls.includes('offset')) return { type: 'blend', labelKey: 'lbl_surf_blend', radius: r };
        } catch (_) {}
        return { type: 'other', labelKey: 'lbl_surf_other', radius: 0 };
    }

    function summarizeBodyFaces(faces) {
        const counts = {};
        const diameters = [];
        for (const type of SURFACE_TYPES) counts[type] = 0;

        for (const face of faces || []) {
            const info = classifyFaceSurface(face);
            counts[info.type] = (counts[info.type] || 0) + 1;
            if (info.type === 'cylinder' && info.radius > 0) {
                diameters.push(info.radius * 2);
            }
        }
        const pills = SURFACE_TYPES
            .filter(type => counts[type] > 0)
            .map(type => ({ type, labelKey: `lbl_surf_${type}`, count: counts[type] }));
        return { faceTypeCounts: counts, faceTypePills: pills, diameters };
    }

    function extractEdgeRadius(edge, lengthM = 0) {
        if (!edge) return { isCircle: false, radius: 0 };
        try {
            if (typeof edge.GetRadius === 'function') {
                const r = Math.abs(edge.GetRadius());
                if (r > 0) return { isCircle: true, radius: r };
            }
            const isCircle = typeof edge.IsCircle === 'function' && edge.IsCircle();
            if (isCircle) {
                const curve = typeof edge.GetCurve === 'function' ? edge.GetCurve() : null;
                const rCurve = curve
                    ? Math.abs((typeof curve.Radius === 'function' ? curve.Radius() : curve.radius) || 0)
                    : 0;
                if (rCurve > 0) return { isCircle: true, radius: rCurve };
                if (lengthM > 0) return { isCircle: true, radius: lengthM / (2 * Math.PI) };
            }
        } catch (_) {}
        return { isCircle: false, radius: 0 };
    }

    function tryDirectLength(obj, methodNames) {
        if (!obj) return 0;
        for (const fn of methodNames) {
            if (typeof obj[fn] !== 'function') continue;
            try {
                const len = readPositiveNumber(obj[fn]());
                if (len > 0) return len;
            } catch (_) {}
        }
        return 0;
    }

    function sampleEdgeRangeLength(evalObj, a, b, steps = 24) {
        try {
            let total = 0;
            let pPrev = parseVector3(evalObj.GetPoint(a));
            for (let s = 1; s <= steps; s++) {
                const pCurr = parseVector3(evalObj.GetPoint(a + (b - a) * (s / steps)));
                if (pPrev && pCurr) total += Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y, pCurr.z - pPrev.z);
                pPrev = pCurr;
            }
            return Number.isFinite(total) && total > 0 ? total : 0;
        } catch (_) {
            return 0;
        }
    }

    function computeEdgeSyncLength(edge, Bridge) {
        if (!edge) return 0;
        const direct = tryDirectLength(edge, ['GetLength', 'Length', 'FindLength']);
        if (direct > 0) return direct;

        const crv = typeof edge.GetCurve === 'function' ? edge.GetCurve() : null;
        const crvGeom = crv?.curve || crv;
        const crvLen = tryDirectLength(crv, ['GetLength', 'Length'])
            || (crvGeom && crvGeom !== crv ? tryDirectLength(crvGeom, ['GetLength', 'Length']) : 0);
        if (crvLen > 0) return crvLen;

        const isClosed = typeof edge.IsClosed === 'function' && !!edge.IsClosed();
        if (isClosed) {
            const radRes = extractEdgeRadius(edge, 0);
            if (radRes.isCircle && radRes.radius > 0) return 2 * Math.PI * radRes.radius;
        }

        const isLine = typeof edge.IsLine === 'function' && !!edge.IsLine();
        if (!isClosed) {
            try {
                const verts = getEdgeVerticesList(edge, Bridge);
                if (verts.length >= 2 && (isLine || typeof edge.GetPoint !== 'function')) {
                    const p1 = parseVector3(typeof verts[0].GetPoint === 'function' ? verts[0].GetPoint() : (verts[0].point || verts[0]));
                    const p2 = parseVector3(typeof verts[1].GetPoint === 'function' ? verts[1].GetPoint() : (verts[1].point || verts[1]));
                    if (p1 && p2) {
                        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
                        if (Number.isFinite(dist) && dist > 0) return dist;
                    }
                }
            } catch (_) {}
        }

        // Prefer edge.Denormalize + edge.GetPoint so trimmed edges stay inside their exact parameter span.
        if (typeof edge.Denormalize === 'function' && typeof edge.GetPoint === 'function') {
            try {
                const steps = 24;
                let total = 0;
                let pPrev = parseVector3(edge.GetPoint(edge.Denormalize(0)));
                for (let s = 1; s <= steps; s++) {
                    const pCurr = parseVector3(edge.GetPoint(edge.Denormalize(s / steps)));
                    if (pPrev && pCurr) total += Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y, pCurr.z - pPrev.z);
                    pPrev = pCurr;
                }
                if (Number.isFinite(total) && total > 0) return total;
            } catch (_) {}
        }

        const evalObj = typeof edge.GetPoint === 'function'
            ? edge
            : (crvGeom && typeof crvGeom.GetPoint === 'function' ? crvGeom : (crv && typeof crv.GetPoint === 'function' ? crv : null));
        if (!evalObj) return 0;

        const [u0, u1] = readEdgeInterval(edge, crvGeom || crv);
        const rawLen = sampleEdgeRangeLength(evalObj, u0, u1, 24);
        if (rawLen > 0) return rawLen;
        if (Math.abs(u0) > 1e-6 || Math.abs(u1 - 1) > 1e-6) return sampleEdgeRangeLength(evalObj, 0, 1, 24);
        return 0;
    }

    async function extractFaceRadius(face, Bridge) {
        if (!face) return 0;
        try {
            const info = classifyFaceSurface(face);
            if (info.type === 'cylinder' && info.radius > 0) return info.radius;

            const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(face) : [];
            for (const edge of edges) {
                const direct = extractEdgeRadius(edge, 0);
                if (direct.isCircle && direct.radius > 0) return direct.radius;

                if (typeof edge.IsCircle === 'function' && edge.IsCircle()) {
                    let eLen = computeEdgeSyncLength(edge, Bridge);
                    if (!eLen && typeof Bridge.evalMass === 'function') {
                        try {
                            const eMass = await Bridge.evalMass([edge.Id()]);
                            if (eMass?.amountSum > 0) eLen = eMass.amountSum;
                        } catch (_) {}
                    }
                    const fromLen = extractEdgeRadius(edge, eLen);
                    if (fromLen.isCircle && fromLen.radius > 0) return fromLen.radius;
                }
            }
            if (info.radius > 0) return info.radius;
        } catch (_) {}
        return 0;
    }

    function computeFaceNormalFromEdges(face, Bridge) {
        const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(face) : [];
        const points = [];
        for (const edge of edges) {
            if (typeof edge.GetStartPoint !== 'function' || typeof edge.GetEndPoint !== 'function') continue;
            const p1 = parseVector3(edge.GetStartPoint());
            const p2 = parseVector3(edge.GetEndPoint());
            if (p1) points.push(p1);
            if (p2) points.push(p2);
        }
        if (points.length < 3) return null;
        const p0 = points[0];
        let p1 = null;
        for (let i = 1; i < points.length; i++) {
            const v = vecSub(points[i], p0);
            if (vecDot(v, v) <= 1e-8) continue;
            if (!p1) { p1 = points[i]; continue; }
            const cross = vecCross(vecSub(p1, p0), v);
            const norm = vecNormalize(cross);
            if (norm) return norm;
        }
        return null;
    }

    async function extractFaceNormal(face, bodyVersionId, entityId, Bridge) {
        try {
            const details = await getCachedGeometryDetails(Bridge, buildDetailsId('face', bodyVersionId, entityId));
            if (details?.normal) {
                const vec = vecNormalize(parseVector3(details.normal));
                if (vec) return vec;
            }
        } catch (_) {}

        if (!face) return null;
        let localNormal = null;
        try {
            if (typeof face.GetNormal === 'function') localNormal = parseVector3(face.GetNormal());
            if (!localNormal && typeof face.GetSurface === 'function') {
                const surf = face.GetSurface()?.surface || face.GetSurface();
                if (surf) {
                    localNormal = (typeof surf.GetNormal === 'function' ? parseVector3(surf.GetNormal()) : null)
                        || parseVector3(surf.normal)
                        || parseVector3(surf.zDir)
                        || (typeof surf.GetZDir === 'function' ? parseVector3(surf.GetZDir()) : null);
                }
            }
            if (!localNormal) localNormal = computeFaceNormalFromEdges(face, Bridge);
        } catch (_) {}

        if (!localNormal) return null;
        const matrix = getBodyWorldMatrixElements(Bridge.lookupItem(bodyVersionId));
        return transformVectorByMatrix(localNormal, matrix);
    }

    async function extractFaceExtrusionAxes(face, bodyVersionId, Bridge) {
        if (!face || !Bridge) return [];
        const axes = [];
        const item = Bridge.lookupItem(bodyVersionId);
        const matrix = getBodyWorldMatrixElements(item);

        try {
            if (typeof face.GetSurface === 'function') {
                const surfWrapper = face.GetSurface();
                const surf = surfWrapper?.surface || surfWrapper;
                if (surf) {
                    const localAxis =
                        (typeof surf.GetAxis === 'function' ? parseVector3(surf.GetAxis()) : null)
                        || (typeof surf.GetDirection === 'function' ? parseVector3(surf.GetDirection()) : null)
                        || parseVector3(surf.axis)
                        || parseVector3(surf.direction);
                    const worldAxis = transformVectorByMatrix(localAxis, matrix);
                    if (worldAxis) axes.push(worldAxis);
                }
            }
            const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(face) : [];
            for (const edge of edges) {
                const eId = edge.Id();
                const edgeProp = await getEdgeProperties(Bridge, bodyVersionId, edge, eId, buildDetailsId('edge', bodyVersionId, eId), { needTangent: true, needLength: false });
                if (!edgeProp?.tangent) continue;
                const tan = edgeProp.tangent;
                if (!axes.some(a => Math.abs(vecDot(a, tan)) >= 0.98)) axes.push(tan);
            }
        } catch (_) {}
        return axes;
    }

    async function getFaceProperties(Bridge, bodyVersionId, face, entityId = 0, options = {}) {
        if (!face && !entityId) return null;
        const fId = (face && typeof face.Id === 'function') ? face.Id() : (face?.entityId || face?.id || entityId);

        let realFace = (face && typeof face.Id === 'function') ? face : null;
        if (!realFace && bodyVersionId && fId && Bridge.lookupItem) {
            try {
                const item = Bridge.lookupItem(bodyVersionId);
                if (item?.model && Bridge.safeGetFaces) {
                    realFace = Bridge.safeGetFaces(item.model).find(fc => String(fc.Id()) === String(fId)) || null;
                }
            } catch (_) {}
        }

        const info = realFace ? classifyFaceSurface(realFace) : { type: 'other', labelKey: 'lbl_surf_other', radius: 0 };
        let areaM2 = 0;
        let perimM = 0;
        let radius = readPositiveNumber(info.radius);

        const needDetails = options.needArea !== false || options.needLength !== false || options.needRadius !== false || options.needNormal !== false;
        if (needDetails) {
            const details = await getCachedGeometryDetails(Bridge, buildDetailsId('face', bodyVersionId, fId));
            if (details) {
                areaM2 = readPositiveNumber(details.area);
                perimM = readPositiveNumber(details.perimeter);
                const detMinRad = details.minorRadius || details.minor_radius || details.minRadius || null;
                if (detMinRad !== null && Math.abs(detMinRad) > 1e-7) radius = readPositiveNumber(Math.abs(detMinRad));
                else if (details.radius !== undefined && details.radius !== null && Math.abs(details.radius) > 1e-7) radius = readPositiveNumber(Math.abs(details.radius));
            }
        }

        const needNormal = options.needNormal !== false;
        const needAxes = options.needAxes === true;
        const normal = needNormal ? await extractFaceNormal(realFace || face, bodyVersionId, fId, Bridge) : null;
        const dirVectors = needAxes ? await extractFaceExtrusionAxes(realFace || face, bodyVersionId, Bridge) : [];
        let extrusionAxis = null;
        if (dirVectors.length > 0) {
            extrusionAxis = normal
                ? (dirVectors.find(v => Math.abs(vecDot(normal, v)) < 0.2) || dirVectors[0])
                : dirVectors[0];
        }

        if (!areaM2 && realFace && options.needArea !== false && typeof Bridge.evalMass === 'function') {
            try {
                const fMass = await Bridge.evalMass([realFace.Id()]);
                areaM2 = readPositiveNumber(fMass?.amountSum);
            } catch (_) {}
        }
        if (!radius && realFace && options.needRadius !== false) {
            radius = readPositiveNumber(await extractFaceRadius(realFace, Bridge));
        }

        return {
            bodyVersionId,
            entityId: fId,
            surfaceType: info.type,
            surfaceLabelKey: info.labelKey,
            radius,
            diameter: radius * 2,
            areaM2,
            perimM,
            normal,
            dirVector: extrusionAxis || dirVectors[0] || null,
            dirVectors,
            extrusionAxis
        };
    }

    function getLocalEdgeTangent(edge, Bridge) {
        if (!edge) return null;
        if (typeof edge.GetPointAndTangent === 'function') {
            for (const u of collectMidpointParams(edge)) {
                try {
                    const res = edge.GetPointAndTangent(u);
                    const v = res ? parseVector3(res.tangent || res.direction || res[1] || res) : null;
                    const norm = vecNormalize(v);
                    if (norm) return norm;
                } catch (_) {}
            }
        }

        try {
            const verts = getEdgeVerticesList(edge, Bridge);
            if (verts.length >= 2) {
                const p1 = parseVector3(typeof verts[0].GetPoint === 'function' ? verts[0].GetPoint() : (verts[0].point || verts[0]));
                const p2 = parseVector3(typeof verts[1].GetPoint === 'function' ? verts[1].GetPoint() : (verts[1].point || verts[1]));
                if (p1 && p2) {
                    const v = vecNormalize(vecSub(p2, p1));
                    if (v) return v;
                }
            }
        } catch (_) {}

        try {
            if (typeof edge.GetTangent === 'function') {
                const v = vecNormalize(parseVector3(edge.GetTangent()));
                if (v) return v;
            }
            const crv = typeof edge.GetCurve === 'function' ? edge.GetCurve() : null;
            if (crv) {
                if (typeof crv.GetTangent === 'function') {
                    for (const u of collectMidpointParams(edge, crv)) {
                        try {
                            const v = vecNormalize(parseVector3(crv.GetTangent(u)));
                            if (v) return v;
                        } catch (_) {}
                    }
                    const v0 = vecNormalize(parseVector3(crv.GetTangent()));
                    if (v0) return v0;
                }
                if (typeof crv.GetDirection === 'function') {
                    const v = vecNormalize(parseVector3(crv.GetDirection()));
                    if (v) return v;
                }
            }
        } catch (_) {}
        return null;
    }

    async function extractEdgeTangent(edge, bodyVersionId, entityId, Bridge, rawId = null) {
        const localVec = getLocalEdgeTangent(edge, Bridge);
        if (localVec) {
            const matrix = getBodyWorldMatrixElements(Bridge.lookupItem(bodyVersionId));
            return transformVectorByMatrix(localVec, matrix);
        }
        const detailsId = (typeof rawId === 'string' && rawId.includes(':'))
            ? rawId
            : buildDetailsId('edge', bodyVersionId, entityId);
        const details = await getCachedGeometryDetails(Bridge, detailsId);
        return details?.tangent ? vecNormalize(parseVector3(details.tangent)) : null;
    }

    function classifyEdgeGeometryType(edge, isCircle) {
        if (isCircle) return 'circle';
        try {
            if (typeof edge?.IsLine === 'function' && edge.IsLine()) return 'line';
            const crv = typeof edge?.GetCurve === 'function' ? edge.GetCurve() : null;
            const cls = (crv?.constructor?.name || (typeof crv?.Class === 'function' ? crv.Class() : '')).toLowerCase();
            if (cls.includes('circle') || cls.includes('arc')) return 'circle';
            if (cls.includes('line')) return 'line';
            if (cls) return 'curve';
        } catch (_) {}
        return 'line';
    }

    async function getEdgeProperties(Bridge, bodyVersionId, edge, entityId = 0, rawId = null, options = {}) {
        if (!edge && !entityId) return null;
        const eId = (edge && typeof edge.Id === 'function') ? edge.Id() : entityId;

        let perimM = edge ? readPositiveNumber(computeEdgeSyncLength(edge, Bridge)) : 0;
        const radRes = edge ? extractEdgeRadius(edge, perimM) : { isCircle: false, radius: 0 };
        const isCircle = radRes.isCircle && radRes.radius > 0;
        const radius = isCircle ? readPositiveNumber(radRes.radius) : 0;
        const geometryType = classifyEdgeGeometryType(edge, isCircle);

        const needTangent = options.needTangent === true;
        const detailsId = (typeof rawId === 'string' && rawId.includes(':'))
            ? rawId
            : buildDetailsId('edge', bodyVersionId, eId);
        const tangent = needTangent ? await extractEdgeTangent(edge, bodyVersionId, eId, Bridge, detailsId) : null;

        if (!perimM && options.needLength !== false) {
            const details = await getCachedGeometryDetails(Bridge, detailsId);
            perimM = readPositiveNumber(details?.length);
            if (!perimM && edge && typeof Bridge.evalMass === 'function') {
                try {
                    const eMass = await Bridge.evalMass([edge.Id()]);
                    perimM = readPositiveNumber(eMass?.amountSum);
                } catch (_) {}
            }
        }

        return {
            bodyVersionId,
            entityId: eId,
            geometryType,
            isCircle,
            radius,
            diameter: radius * 2,
            perimM,
            tangent
        };
    }

    async function evalBodyMassMetrics(Bridge, type, model, faces, edges, versionId, rawId) {
        const detailsId = (typeof rawId === 'string' && rawId.includes(':'))
            ? rawId
            : buildDetailsId(type, versionId);
        const details = await getCachedGeometryDetails(Bridge, detailsId);

        let volumeM3 = readPositiveNumber(details?.volume);
        let areaM2 = readPositiveNumber(type === 'solid' ? (details?.surfaceArea || details?.area) : details?.area);
        let perimM = readPositiveNumber(details?.perimeter || details?.length);

        if (type === 'solid' && !areaM2 && faces.length > 0 && typeof Bridge.evalMass === 'function') {
            try {
                const fMass = await Bridge.evalMass(faces.map(f => f.Id()));
                areaM2 = readPositiveNumber(fMass?.amountSum);
            } catch (_) {}
        }
        if (type === 'solid' && !volumeM3 && typeof Bridge.evalMass === 'function') {
            try {
                const mass = await Bridge.evalMass([model.Id()]);
                volumeM3 = readPositiveNumber(mass?.amountSum);
            } catch (_) {}
        }
        if (type === 'sheet' && !areaM2 && typeof Bridge.evalMass === 'function') {
            try {
                const mass = await Bridge.evalMass([model.Id()]);
                areaM2 = readPositiveNumber(mass?.amountSum);
            } catch (_) {}
        }
        if ((type === 'sheet' || type === 'wire') && !perimM && edges.length > 0 && typeof Bridge.evalMass === 'function') {
            try {
                const mass = await Bridge.evalMass(edges.map(e => e.Id()));
                perimM = readPositiveNumber(mass?.amountSum);
            } catch (_) {}
        }
        return { volumeM3, areaM2, perimM };
    }

    async function getBodyProperties(Bridge, versionId, sourceRef = null, filters = null, rawId = null) {
        const item = Bridge.lookupItem(versionId);
        if (!item?.model) return null;

        const model = item.model;
        const type = getBodyModelType(model);
        if (sourceRef && sourceRef.type !== type) return null;

        const faces = Bridge.safeGetFaces ? Bridge.safeGetFaces(model) : [];
        const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(model) : [];
        const vertices = Bridge.safeGetVertices ? Bridge.safeGetVertices(model) : [];

        if (sourceRef && filters?.topology) {
            if (sourceRef.facesCount !== faces.length || sourceRef.edgesCount !== edges.length || sourceRef.verticesCount !== vertices.length) {
                return null;
            }
        }

        const needsMass = !filters || filters.size || filters.surf;
        const metrics = needsMass
            ? await evalBodyMassMetrics(Bridge, type, model, faces, edges, versionId, rawId)
            : { volumeM3: 0, areaM2: 0, perimM: 0 };

        const needsFaceClassification = !filters || filters.facetypes || filters.diameters;
        const faceSummary = needsFaceClassification
            ? summarizeBodyFaces(faces)
            : { faceTypeCounts: {}, faceTypePills: [], diameters: [] };

        let tangent = null;
        const needsTangent = (!filters || filters.tangent) && (type === 'wire' || (edges.length > 0 && faces.length === 0));
        if (needsTangent) {
            const firstEdge = edges[0] || null;
            const edgeDetailsId = type === 'wire' ? buildDetailsId('wire', versionId) : buildDetailsId('edge', versionId, firstEdge ? firstEdge.Id() : 0);
            tangent = await extractEdgeTangent(firstEdge, versionId, firstEdge ? firstEdge.Id() : 0, Bridge, edgeDetailsId);
        }

        return {
            versionId,
            type,
            facesCount: faces.length,
            edgesCount: edges.length,
            verticesCount: vertices.length,
            faceTypeCounts: faceSummary.faceTypeCounts,
            faceTypePills: faceSummary.faceTypePills,
            diameters: faceSummary.diameters,
            volumeM3: metrics.volumeM3,
            areaM2: metrics.areaM2,
            perimM: metrics.perimM,
            tangent,
            materialId: getItemMaterialId(Bridge, item)
        };
    }

    async function buildSourceStats(Bridge, selInfo) {
        if (!Bridge || !selInfo) return null;
        if (selInfo.selectionType === 'face') {
            const item = Bridge.lookupItem(selInfo.bodyVersionId);
            if (!item?.model) return null;
            const faces = Bridge.safeGetFaces ? Bridge.safeGetFaces(item.model) : [];
            const face = faces.find(fc => String(fc.Id()) === String(selInfo.entityId)) || faces[0];
            if (!face) return null;
            const faceProp = await getFaceProperties(Bridge, selInfo.bodyVersionId, face, selInfo.entityId, { needNormal: true, needAxes: true });
            const summary = summarizeBodyFaces([face]);
            return {
                selectionType: 'face',
                type: 'face',
                bodyVersionId: selInfo.bodyVersionId,
                entityId: faceProp.entityId,
                facesCount: 1,
                edgesCount: Bridge.safeGetEdges ? Bridge.safeGetEdges(face).length : 0,
                verticesCount: 0,
                faceTypePills: summary.faceTypePills,
                surfaceType: faceProp.surfaceType,
                surfaceLabelKey: faceProp.surfaceLabelKey,
                radius: faceProp.radius || 0,
                diameter: faceProp.diameter || 0,
                areaM2: faceProp.areaM2,
                perimM: faceProp.perimM,
                normal: faceProp.normal,
                dirVector: faceProp.dirVector,
                dirVectors: faceProp.dirVectors,
                extrusionAxis: faceProp.extrusionAxis
            };
        }
        if (selInfo.selectionType === 'edge') {
            const item = Bridge.lookupItem(selInfo.bodyVersionId);
            if (!item?.model) return null;
            const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(item.model) : [];
            const edge = edges.find(ed => String(ed.Id()) === String(selInfo.entityId)) || edges[0];
            if (!edge) return null;
            const edgeProp = await getEdgeProperties(Bridge, selInfo.bodyVersionId, edge, selInfo.entityId, selInfo.rawId, { needTangent: true, needLength: true });
            return {
                selectionType: 'edge',
                type: 'edge',
                bodyVersionId: selInfo.bodyVersionId,
                entityId: edgeProp.entityId,
                facesCount: 0,
                edgesCount: 1,
                verticesCount: 2,
                faceTypePills: [],
                geometryType: edgeProp.geometryType,
                isCircle: edgeProp.isCircle,
                radius: edgeProp.radius || 0,
                diameter: edgeProp.diameter || 0,
                areaM2: 0,
                perimM: edgeProp.perimM || 0,
                tangent: edgeProp.tangent
            };
        }
        const bodyProp = await getBodyProperties(Bridge, selInfo.bodyVersionId, null, null, selInfo.rawId);
        return bodyProp ? { selectionType: 'body', ...bodyProp } : null;
    }

    // =========================================================================
    // 8. SIMILARITY MATCHING & G1 FLOOD-FILL
    // =========================================================================

    function isBodySimilar(source, candidate, filters, toleranceVal, unit, angleValDeg = 2.0) {
        const hasAnyFilter = filters.topology || filters.facetypes || filters.diameters || filters.size || filters.surf || filters.material || filters.tangent;
        if (!hasAnyFilter || source.type !== candidate.type) return false;

        if (filters.material && source.materialId !== candidate.materialId) return false;
        if (filters.topology) {
            if (source.facesCount !== candidate.facesCount || source.edgesCount !== candidate.edgesCount || source.verticesCount !== candidate.verticesCount) {
                return false;
            }
        }
        if (filters.facetypes) {
            for (const type of SURFACE_TYPES) {
                if ((source.faceTypeCounts?.[type] || 0) !== (candidate.faceTypeCounts?.[type] || 0)) return false;
            }
        }
        if (filters.diameters) {
            if (source.diameters.length !== candidate.diameters.length) return false;
            if (source.diameters.length > 0) {
                const tol = getToleranceMeters(toleranceVal, unit, 1);
                const sSorted = [...source.diameters].sort((a, b) => a - b);
                const cSorted = [...candidate.diameters].sort((a, b) => a - b);
                for (let i = 0; i < sSorted.length; i++) {
                    if (!withinTolerance(sSorted[i], cSorted[i], tol, true)) return false;
                }
            }
        }
        if (filters.size) {
            if (source.type === 'solid' && !withinTolerance(source.volumeM3, candidate.volumeM3, getToleranceMeters(toleranceVal, unit, 3), true)) return false;
            if (source.type === 'sheet' && !withinTolerance(source.areaM2, candidate.areaM2, getToleranceMeters(toleranceVal, unit, 2), true)) return false;
            if (source.type === 'wire' && !withinTolerance(source.perimM, candidate.perimM, getToleranceMeters(toleranceVal, unit, 1), true)) return false;
        }
        if (filters.surf) {
            if (source.type === 'solid' && !withinTolerance(source.areaM2, candidate.areaM2, getToleranceMeters(toleranceVal, unit, 2), true)) return false;
            if (source.type !== 'solid' && !withinTolerance(source.perimM, candidate.perimM, getToleranceMeters(toleranceVal, unit, 1), true)) return false;
        }
        if (filters.tangent) {
            const sTan = vecNormalize(source.tangent);
            const cTan = vecNormalize(candidate.tangent);
            if (!sTan || !cTan) return false;
            const minDot = Math.cos(Math.max(0, angleValDeg) * Math.PI / 180.0);
            if (Math.abs(vecDot(sTan, cTan)) < minDot) return false;
        }
        return true;
    }

    function isFaceSimilar(source, candidate, filters, toleranceVal, unit, angleValDeg = 2.0) {
        const hasAnyFilter = filters.sub_type || filters.sub_area || filters.sub_length || filters.sub_radius || filters.sub_normal || filters.sub_dir || filters.size || filters.surf || filters.diameters;
        if (!hasAnyFilter) return false;

        if (filters.sub_type && !filters.sub_dir && source.surfaceType !== candidate.surfaceType) return false;
        if ((filters.sub_radius || filters.diameters) && !filters.sub_dir) {
            const rSrc = Math.abs(source.radius || 0);
            const rCand = Math.abs(candidate.radius || 0);
            if (rSrc <= 1e-7 || rCand <= 1e-7) return false;
            if (!withinTolerance(rSrc, rCand, getToleranceMeters(toleranceVal, unit, 1), true)) return false;
        }
        if ((filters.sub_area || filters.size) && !filters.sub_dir) {
            if (!withinTolerance(source.areaM2, candidate.areaM2, getToleranceMeters(toleranceVal, unit, 2), true)) return false;
        }
        if ((filters.sub_length || filters.surf) && !filters.sub_dir) {
            if (!withinTolerance(source.perimM, candidate.perimM, getToleranceMeters(toleranceVal, unit, 1), true)) return false;
        }
        if (filters.sub_normal) {
            const sNorm = vecNormalize(source.normal);
            const cNorm = vecNormalize(candidate.normal);
            if (!sNorm || !cNorm) return false;
            if (vecDot(sNorm, cNorm) < Math.cos(Math.max(0, angleValDeg) * Math.PI / 180.0)) return false;
        }
        if (filters.sub_dir) {
            if (String(candidate.bodyVersionId) !== String(source.bodyVersionId)) return false;
            const srcDirs = source.dirVectors?.length ? source.dirVectors : (source.extrusionAxis ? [source.extrusionAxis] : (source.dirVector ? [source.dirVector] : []));
            const candDirs = candidate.dirVectors?.length ? candidate.dirVectors : (candidate.extrusionAxis ? [candidate.extrusionAxis] : (candidate.dirVector ? [candidate.dirVector] : []));
            if (srcDirs.length === 0 || candDirs.length === 0) return false;
            const minDot = Math.cos(Math.max(0, angleValDeg) * Math.PI / 180.0);
            const matched = srcDirs.some(vs => candDirs.some(vc => Math.abs(vecDot(vs, vc)) >= minDot));
            if (!matched) return false;
        }
        return true;
    }

    function normalizeEdgeType(typeStr, isCircle = false) {
        if (isCircle) return 'circle';
        const s = String(typeStr || '').toLowerCase();
        if (s.includes('circle') || s.includes('arc')) return 'circle';
        if (s.includes('line') || s.includes('segment') || s.includes('linear') || s.includes('edge')) return 'line';
        return 'curve';
    }

    function isEdgeSimilar(source, candidate, filters, toleranceVal, unit, angleValDeg = 2.0) {
        const hasAnyFilter = filters.sub_type || filters.sub_area || filters.sub_length || filters.sub_radius || filters.sub_normal || filters.sub_dir || filters.size || filters.surf || filters.diameters;
        if (!hasAnyFilter || filters.sub_area) return false;

        if (filters.sub_type) {
            if (normalizeEdgeType(source.geometryType, source.isCircle) !== normalizeEdgeType(candidate.geometryType, candidate.isCircle)) {
                return false;
            }
        }
        if (filters.sub_radius || filters.diameters) {
            const rSrc = Math.abs(source.radius || 0);
            const rCand = Math.abs(candidate.radius || 0);
            if (rSrc <= 1e-7 || rCand <= 1e-7) return false;
            if (!withinTolerance(rSrc, rCand, getToleranceMeters(toleranceVal, unit, 1), true)) return false;
        }
        if (filters.sub_length || filters.surf || filters.size) {
            if (!withinTolerance(source.perimM, candidate.perimM, getToleranceMeters(toleranceVal, unit, 1), true)) return false;
        }
        if (filters.sub_normal || filters.sub_dir) {
            const sTan = vecNormalize(source.tangent);
            const cTan = vecNormalize(candidate.tangent);
            if (!sTan || !cTan) return false;
            if (Math.abs(vecDot(sTan, cTan)) < Math.cos(Math.max(0, angleValDeg) * Math.PI / 180.0)) return false;
        }
        return true;
    }

    function parseNormalPair(res) {
        if (!res) return [null, null];
        if (res.faceNormal1 && res.faceNormal2) return [parseVector3(res.faceNormal1), parseVector3(res.faceNormal2)];
        if (res.normal1 && res.normal2) return [parseVector3(res.normal1), parseVector3(res.normal2)];
        if (res.left && res.right) return [parseVector3(res.left), parseVector3(res.right)];
        if (Array.isArray(res) && res.length >= 2) return [parseVector3(res[0]), parseVector3(res[1])];
        if (typeof res.Size === 'function' && typeof res.Get === 'function' && res.Size() >= 2) {
            return [parseVector3(res.Get(0)), parseVector3(res.Get(1))];
        }
        return [parseVector3(res), null];
    }

    function evalEdgeDihedralNormals(edgeObj, face1 = null, face2 = null) {
        if (typeof edgeObj?.EvalFaceNormal !== 'function') return null;
        for (const u of collectMidpointParams(edgeObj)) {
            let n1 = null, n2 = null;
            try {
                [n1, n2] = parseNormalPair(edgeObj.EvalFaceNormal(u));
            } catch (_) {}
            if (n1 && !n2) {
                try { n2 = parseVector3(edgeObj.EvalFaceNormal(u, 1)); } catch (_) {}
            }
            if (!n1 || !n2) {
                try {
                    const r0 = parseVector3(edgeObj.EvalFaceNormal(u, 0));
                    const r1 = parseVector3(edgeObj.EvalFaceNormal(u, 1));
                    if (r0 && r1) { n1 = r0; n2 = r1; }
                } catch (_) {}
            }
            if ((!n1 || !n2) && face1 && face2) {
                try {
                    const r0 = parseVector3(edgeObj.EvalFaceNormal(u, face1));
                    const r1 = parseVector3(edgeObj.EvalFaceNormal(u, face2));
                    if (r0 && r1) { n1 = r0; n2 = r1; }
                } catch (_) {}
            }
            const u1n = vecNormalize(n1);
            const u2n = vecNormalize(n2);
            if (u1n && u2n) return [u1n, u2n];
        }
        return null;
    }

    async function floodFillBySmoothEdges(Bridge, bodyVersionId, sourceFaceEntityId, angleValDeg = 2.0, cancellation = null) {
        if (!Bridge || !bodyVersionId || sourceFaceEntityId === undefined) return [];
        const item = Bridge.lookupItem(bodyVersionId);
        if (!item?.model || !Bridge.safeGetFaces) return [];

        const allFaces = Bridge.safeGetFaces(item.model);
        if (allFaces.length === 0) return [];

        const faceMap = new Map();
        const edgeAdj = new Map();
        const faceEdgeObjs = new Map();
        for (const face of allFaces) {
            const fId = String(face.Id());
            faceMap.set(fId, face);
            const objs = [];
            for (const edge of (Bridge.safeGetEdges ? Bridge.safeGetEdges(face) : [])) {
                const eId = String(edge.Id());
                objs.push({ id: eId, obj: edge });
                if (!edgeAdj.has(eId)) edgeAdj.set(eId, new Set());
                edgeAdj.get(eId).add(fId);
            }
            faceEdgeObjs.set(fId, objs);
        }

        const centerNormalMap = new Map();
        const getCenterNormal = async (fId) => {
            if (centerNormalMap.has(fId)) return centerNormalMap.get(fId);
            const face = faceMap.get(fId);
            const n = face ? await extractFaceNormal(face, bodyVersionId, fId, Bridge) : null;
            centerNormalMap.set(fId, n);
            return n;
        };

        const srcId = String(sourceFaceEntityId);
        const visited = new Set([srcId]);
        const checkedPairs = new Set();
        const queue = [srcId];
        const matched = [];
        let head = 0;

        while (head < queue.length) {
            if (cancellation?.isCancelled()) break;
            const currentId = queue[head++];
            const currFace = faceMap.get(currentId);
            for (const { id: eId, obj: edgeObj } of (faceEdgeObjs.get(currentId) || [])) {
                const adjFaces = edgeAdj.get(eId);
                if (!adjFaces) continue;
                for (const neighborId of adjFaces) {
                    if (visited.has(neighborId)) continue;
                    const pairKey = currentId < neighborId ? `${currentId}|${neighborId}|${eId}` : `${neighborId}|${currentId}|${eId}`;
                    if (checkedPairs.has(pairKey)) continue;
                    checkedPairs.add(pairKey);

                    const dihedral = evalEdgeDihedralNormals(edgeObj, currFace, faceMap.get(neighborId));
                    const pairNormals = dihedral || [await getCenterNormal(currentId), await getCenterNormal(neighborId)];
                    if (!pairNormals[0] || !pairNormals[1]) continue;
                    const dot = Math.min(1, Math.max(-1, Math.abs(vecDot(pairNormals[0], pairNormals[1]))));
                    const angleDeg = Math.acos(dot) * 180 / Math.PI;
                    debugLog('floodFill face check', { from: currentId, to: neighborId, edgeId: eId, source: dihedral ? 'dihedral' : 'center', angleDeg: angleDeg.toFixed(2), threshold: angleValDeg });
                    if (angleDeg <= angleValDeg) {
                        visited.add(neighborId);
                        queue.push(neighborId);
                        matched.push(parseInt(neighborId, 10));
                    }
                }
            }
        }
        return matched;
    }

    function collectEndpointDomains(edge) {
        const domains = [[0.0, 1.0]];
        const [u0, u1] = readEdgeInterval(edge);
        if (Math.abs(u0) > 1e-6 || Math.abs(u1 - 1.0) > 1e-6) domains.push([u0, u1]);
        return domains;
    }

    function evalEdgePointAndTangentAt(edge, u) {
        try {
            const res = edge.GetPointAndTangent(u);
            if (!res) return null;
            const tan = vecNormalize(parseVector3(res.tangent || res.direction || res[1] || res));
            if (!tan) return null;
            const pos = parseVector3(res.position || res.point);
            return { pos, tan };
        } catch (_) {
            return null;
        }
    }

    function getExactEdgeTangentAtEndpoint(edge, isAtStartPoint, vertexPt = null) {
        if (!edge) return null;
        const domains = collectEndpointDomains(edge);

        if (typeof edge.GetPointAndTangent === 'function') {
            if (vertexPt) {
                let best = null;
                for (const [a, b] of domains) {
                    const rA = evalEdgePointAndTangentAt(edge, a);
                    const rB = evalEdgePointAndTangentAt(edge, b);
                    const candidates = [];
                    if (rA?.pos) candidates.push({ tan: rA.tan, atStart: true, dist: vecLen(vecSub(rA.pos, vertexPt)) });
                    if (rB?.pos) candidates.push({ tan: rB.tan, atStart: false, dist: vecLen(vecSub(rB.pos, vertexPt)) });
                    for (const c of candidates) {
                        if (!best || c.dist < best.dist) best = c;
                    }
                    // Stop early once an evaluated endpoint position matches vertexPt within tolerance.
                    if (best && best.dist <= 1e-3) return { tan: best.tan, atStart: best.atStart };
                }
                if (best && best.dist <= 1e-2) return { tan: best.tan, atStart: best.atStart };
            }
            for (const [a, b] of domains) {
                const res = evalEdgePointAndTangentAt(edge, isAtStartPoint ? a : b);
                if (res?.tan) return { tan: res.tan, atStart: null };
            }
        }

        for (const [a, b] of domains) {
            const u = isAtStartPoint ? a : b;
            try {
                if (typeof edge.GetTangent === 'function') {
                    const tVec = vecNormalize(parseVector3(edge.GetTangent(u) || edge.GetTangent()));
                    if (tVec) return { tan: tVec, atStart: null };
                }
                const crv = typeof edge.GetCurve === 'function' ? edge.GetCurve() : null;
                if (crv && typeof crv.GetTangent === 'function') {
                    const tVec = vecNormalize(parseVector3(crv.GetTangent(u) || crv.GetTangent()));
                    if (tVec) return { tan: tVec, atStart: null };
                }
            } catch (_) {}
        }
        return null;
    }

    function extractEdgeEndpointInfo(edge, Bridge = null) {
        let p1 = null, p2 = null;
        const coordKey = (pt) => pt ? `p:${pt.x.toFixed(4)},${pt.y.toFixed(4)},${pt.z.toFixed(4)}` : null;

        const verts = getEdgeVerticesList(edge, Bridge);
        if (verts.length >= 2) {
            p1 = parseVector3(typeof verts[0].GetPoint === 'function' ? verts[0].GetPoint() : (verts[0].point || verts[0]));
            p2 = parseVector3(typeof verts[1].GetPoint === 'function' ? verts[1].GetPoint() : (verts[1].point || verts[1]));
        }

        if ((!p1 || !p2) && typeof edge.GetPoint === 'function') {
            for (const [a, b] of collectEndpointDomains(edge)) {
                try {
                    const qa = parseVector3(edge.GetPoint(a));
                    const qb = parseVector3(edge.GetPoint(b));
                    if (qa && qb) {
                        p1 = qa;
                        p2 = qb;
                        if (vecLen(vecSub(qb, qa)) > 1e-9) break;
                    }
                } catch (_) {}
            }
        }

        // Use pure quantized coordinate keys across all edges so GetVertices and GetPoint paths always connect in vertexEdgeMap.
        return { p1, p2, k1: coordKey(p1), k2: coordKey(p2) };
    }

    function getOrientedEdgeTangent(edgeObj, pts, isStartAtVertex, isIncoming) {
        const vPt = isStartAtVertex ? pts.p1 : pts.p2;
        const otherPt = isStartAtVertex ? pts.p2 : pts.p1;
        const chord = isIncoming ? vecSub(vPt, otherPt) : vecSub(otherPt, vPt);
        const exact = getExactEdgeTangentAtEndpoint(edgeObj, isStartAtVertex, vPt);
        if (exact?.tan) {
            let tan = exact.tan;
            if (exact.atStart !== null) {
                // Parametric tangent points in +t (start -> end); flip when approaching start or leaving end.
                const shouldFlip = isIncoming ? exact.atStart : !exact.atStart;
                if (shouldFlip) tan = { x: -tan.x, y: -tan.y, z: -tan.z };
                return tan;
            }
            if (vecDot(tan, chord) < 0) tan = { x: -tan.x, y: -tan.y, z: -tan.z };
            return tan;
        }
        return vecNormalize(chord);
    }

    async function floodFillEdgesByTangent(Bridge, bodyVersionId, sourceEdgeEntityId, angleValDeg = 2.0, cancellation = null) {
        if (!Bridge || !bodyVersionId || sourceEdgeEntityId === undefined) return [];
        const item = Bridge.lookupItem(bodyVersionId);
        if (!item?.model || !Bridge.safeGetEdges) return [];

        const allEdges = Bridge.safeGetEdges(item.model);
        if (!allEdges || allEdges.length === 0) return [];

        const edgeMap = new Map();
        const edgePtsMap = new Map();
        const vertexEdgeMap = new Map();

        for (const edge of allEdges) {
            const eId = String(edge.Id());
            edgeMap.set(eId, edge);
            const info = extractEdgeEndpointInfo(edge, Bridge);
            edgePtsMap.set(eId, info);
            if (info.k1) {
                if (!vertexEdgeMap.has(info.k1)) vertexEdgeMap.set(info.k1, []);
                vertexEdgeMap.get(info.k1).push({ edgeId: eId, isStart: true });
            }
            if (info.k2 && info.k2 !== info.k1) {
                if (!vertexEdgeMap.has(info.k2)) vertexEdgeMap.set(info.k2, []);
                vertexEdgeMap.get(info.k2).push({ edgeId: eId, isStart: false });
            }
        }

        const srcId = String(sourceEdgeEntityId);
        const visited = new Set([srcId]);
        const queue = [srcId];
        const matched = [];
        let head = 0;

        while (head < queue.length) {
            if (cancellation?.isCancelled()) break;
            const currentId = queue[head++];
            const currEdge = edgeMap.get(currentId);
            const currPts = edgePtsMap.get(currentId);
            if (!currEdge || !currPts?.p1 || !currPts?.p2) continue;

            const ends = [
                { key: currPts.k1, isStart: true },
                { key: currPts.k2, isStart: false }
            ].filter(end => end.key);

            for (const end of ends) {
                const tCurr = getOrientedEdgeTangent(currEdge, currPts, end.isStart, true);
                if (!tCurr) continue;
                for (const neigh of (vertexEdgeMap.get(end.key) || [])) {
                    if (visited.has(neigh.edgeId)) continue;
                    const neighEdge = edgeMap.get(neigh.edgeId);
                    const neighPts = edgePtsMap.get(neigh.edgeId);
                    if (!neighEdge || !neighPts?.p1 || !neighPts?.p2) continue;
                    const tNeigh = getOrientedEdgeTangent(neighEdge, neighPts, neigh.isStart, false);
                    if (!tNeigh) continue;
                    const dot = Math.min(1, Math.max(-1, vecDot(tCurr, tNeigh)));
                    const angleDeg = Math.acos(dot) * 180 / Math.PI;
                    debugLog('floodFill edge check', { from: currentId, to: neigh.edgeId, angleDeg: angleDeg.toFixed(2), threshold: angleValDeg });
                    if (angleDeg <= angleValDeg) {
                        visited.add(neigh.edgeId);
                        queue.push(neigh.edgeId);
                        matched.push(parseInt(neigh.edgeId, 10));
                    }
                }
            }
        }
        return matched;
    }

    // =========================================================================
    // 9. SELECTION APPLICATION (SUSPEND LISTENER + BATCH SUBGEO + BODIES)
    // =========================================================================

    async function suspendSelectionListener(callback) {
        const Bridge = window.PCMC_Editor;
        if (window.__pcmc_panel_listener && Bridge) {
            try { Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener); } catch (_) {}
        }
        try {
            await callback();
        } finally {
            if (window.__pcmc_panel_listener && Bridge) {
                try { Bridge.onSelectionChanged(window.__pcmc_panel_listener); } catch (_) {}
                try { window.__pcmc_panel_listener(); } catch (_) {}
            }
        }
    }

    function dispatchSelectionRefresh(Bridge) {
        const signals = Bridge._editor?.signals;
        if (signals?.selectionChanged) try { signals.selectionChanged.dispatch(); } catch (_) {}
        if (signals?.selectionDelta) try { signals.selectionDelta.dispatch(); } catch (_) {}
        const vp = Bridge.getViewport ? Bridge.getViewport() : null;
        if (vp) vp.needsRender = true;
    }

    async function selectMultipleSubgeometries(Bridge, subgeoType, targets) {
        if (!targets || targets.length === 0) return;
        debugGroup(`selectMultipleSubgeometries (${subgeoType})`);
        debugLog('Targets count', targets.length);

        if (typeof Bridge.setSelectionMode === 'function') {
            try { Bridge.setSelectionMode(`selection:mode:set:${subgeoType}`); } catch (_) {}
        }

        await suspendSelectionListener(async () => {
            const selected = getSelectionObject(Bridge);
            if (selected) {
                try { selected.removeAll(); } catch (_) {}
                if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();
            }
            if (Bridge.selectSubGeometryBatch) {
                await Bridge.selectSubGeometryBatch(targets, false);
            } else {
                for (let i = 0; i < targets.length; i++) {
                    const tgt = targets[i];
                    await Bridge.selectSubGeometry(subgeoType, tgt.bodyVersionId, tgt.entityId, i > 0);
                }
            }
            dispatchSelectionRefresh(Bridge);
            restoreDefaultSelectionMode(Bridge);
        });
        debugGroupEnd();
    }

    function applyViewsToSelectionCollection(Bridge, coll, viewsSet) {
        if (!coll || viewsSet.size === 0) return;
        safeClearCollection(coll);
        for (const v of viewsSet) {
            const vId = v?.userData?.versionId || v?.versionId;
            if (!vId || isItemVisible(Bridge, vId)) safeAddToCollection(coll, v);
        }
    }

    async function selectMultipleBodies(Bridge, versionIds) {
        if (!versionIds || versionIds.length === 0) return;
        debugGroup('selectMultipleBodies');

        const targets = [];
        const solidViews = new Set();
        const sheetViews = new Set();
        const curveViews = new Set();

        for (const vId of versionIds) {
            const item = Bridge.lookupItem(vId);
            if (!item?.model) continue;
            const kind = getBodyModelType(item.model);
            if (kind === 'wire') {
                if (item.view) curveViews.add(item.view);
                const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(item.model) : [];
                targets.push({ type: 'curve', bodyVersionId: vId, entityId: edges.length > 0 ? edges[0].Id() : 0 });
            } else {
                if (item.view) (kind === 'sheet' ? sheetViews : solidViews).add(item.view);
                const faces = Bridge.safeGetFaces ? Bridge.safeGetFaces(item.model) : [];
                if (faces.length > 0) targets.push({ type: 'face', bodyVersionId: vId, entityId: faces[0].Id() });
            }
        }

        if (targets.length === 0) { debugGroupEnd(); return; }

        await suspendSelectionListener(async () => {
            const selected = getSelectionObject(Bridge);
            if (selected) try { selected.removeAll(); } catch (_) {}
            if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();

            for (let i = 0; i < targets.length; i++) {
                await Bridge.selectSubGeometry(targets[i].type, targets[i].bodyVersionId, targets[i].entityId, i > 0);
            }
            if (typeof Bridge.setSelectionMode === 'function') {
                try { Bridge.setSelectionMode('selection:mode:set:solid'); } catch (_) {}
            }
            if (selected) {
                safeClearCollection(selected.vertices);
                safeClearCollection(selected.edges);
                safeClearCollection(selected.faces);
                applyViewsToSelectionCollection(Bridge, selected.solids, solidViews);
                applyViewsToSelectionCollection(Bridge, selected.sheets, sheetViews);
                applyViewsToSelectionCollection(Bridge, selected.curves, curveViews);
                applyViewsToSelectionCollection(Bridge, selected.wires, curveViews);
            }
            if (Bridge.selectedViaInspector) {
                Bridge.selectedViaInspector.clear();
                for (const vId of versionIds) Bridge.selectedViaInspector.add(String(vId));
            }
            dispatchSelectionRefresh(Bridge);
            restoreDefaultSelectionMode(Bridge);
        });
        debugGroupEnd();
    }

    // =========================================================================
    // 10. FILL SELECTION (BOUNDARY EDGE LOOP TO FACES)
    // =========================================================================

    function getSelectedEdgesList(Bridge) {
        if (!Bridge) return [];
        return detectAllSelectedSources(Bridge)
            .filter(s => s.selectionType === 'edge')
            .map(s => ({ bodyVersionId: s.bodyVersionId, entityId: s.entityId }));
    }

    function updateFillButtonIcon(side = 'inside') {
        const iconSvg = side === 'outside' ? FILL_INVERT_ICON_SVG : FILL_ICON_SVG;
        const mgr = window.PCMC_IconManager;
        if (mgr) {
            if (!mgr.defaultFallbacks) mgr.defaultFallbacks = {};
            registerIconGroup(mgr, [COMMAND_ID_FILL, 'fill-selection', 'fill-selection.svg', 'PCMC_FillSelection', 'PCMC_FillSelection.svg'], iconSvg);
        }
        try {
            const btns = document.querySelectorAll(`[data-command="${COMMAND_ID_FILL}"], [data-id="${COMMAND_ID_FILL}"]`);
            for (const btn of btns) {
                const wrapper = btn.querySelector('.pcmc-command-icon');
                if (wrapper) { wrapper.innerHTML = iconSvg; continue; }
                const svgEl = btn.querySelector('svg');
                if (svgEl) { svgEl.outerHTML = iconSvg; continue; }
                btn.innerHTML = iconSvg;
            }
        } catch (_) {}
    }

    function isCurrentSelectionMatchingFillState(Bridge) {
        if (!lastFillState || !Bridge.lookupItem(lastFillState.bodyVersionId)) return false;
        const selFaces = detectAllSelectedSources(Bridge).filter(s => s.selectionType === 'face');
        if (selFaces.length === 0) return false;
        const activeTargets = lastFillState.currentSide === 'outside' ? lastFillState.outsideTargets : lastFillState.insideTargets;
        if (selFaces.length !== activeTargets.length) return false;
        const expected = new Set(activeTargets.map(tgt => `${tgt.bodyVersionId}:${tgt.entityId}`));
        return selFaces.every(f => expected.has(`${f.bodyVersionId}:${f.entityId}`));
    }

    async function partitionBodyFacesByBoundary(Bridge, allFaces, boundaryEdgeIds, cancellation) {
        const edgeToFaces = new Map();
        const faceNeighbors = new Map();
        const allFaceIds = new Set();

        for (const face of allFaces) {
            const fId = String(face.Id());
            allFaceIds.add(fId);
            faceNeighbors.set(fId, new Set());
            for (const edge of (Bridge.safeGetEdges ? Bridge.safeGetEdges(face) : [])) {
                const eId = String(edge.Id());
                if (!edgeToFaces.has(eId)) edgeToFaces.set(eId, []);
                edgeToFaces.get(eId).push(fId);
            }
        }
        for (const [eId, fIds] of edgeToFaces.entries()) {
            if (boundaryEdgeIds.has(eId) || fIds.length < 2) continue;
            for (let i = 0; i < fIds.length; i++) {
                for (let j = i + 1; j < fIds.length; j++) {
                    faceNeighbors.get(fIds[i]).add(fIds[j]);
                    faceNeighbors.get(fIds[j]).add(fIds[i]);
                }
            }
        }

        const visited = new Set();
        const components = [];
        let lastYield = performance.now();

        for (const fId of allFaceIds) {
            if (cancellation.isCancelled()) return null;
            if (visited.has(fId)) continue;
            const comp = new Set();
            const queue = [fId];
            let head = 0;
            visited.add(fId);

            while (head < queue.length) {
                if (cancellation.isCancelled()) return null;
                if (performance.now() - lastYield > YIELD_BUDGET_MS) {
                    await yieldToEventLoop();
                    lastYield = performance.now();
                }
                const curr = queue[head++];
                comp.add(curr);
                for (const nId of (faceNeighbors.get(curr) || [])) {
                    if (!visited.has(nId)) { visited.add(nId); queue.push(nId); }
                }
            }
            components.push(comp);
        }
        return components;
    }

    /**
     * Boundary Fill Selection: converts a closed loop of selected edges into face selection.
     * Supports closed loops of 1+ edges (circles, 2-arc loops, polygons). Re-invoking toggles Inside / Outside.
     */
    async function executeFillSelection() {
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        const selEdges = getSelectedEdgesList(Bridge);
        if (selEdges.length === 0) {
            if (isCurrentSelectionMatchingFillState(Bridge)) return toggleFillSelectionInvert();
            return showToast(t('err_select_closed_loop'), 'warning');
        }

        const bodyCounts = new Map();
        for (const e of selEdges) bodyCounts.set(e.bodyVersionId, (bodyCounts.get(e.bodyVersionId) || 0) + 1);
        let dominantBodyId = null, maxCount = 0;
        for (const [bId, cnt] of bodyCounts.entries()) {
            if (cnt > maxCount) { maxCount = cnt; dominantBodyId = bId; }
        }

        const bodyEdges = selEdges.filter(e => e.bodyVersionId === dominantBodyId);
        const sortedEdgeIds = bodyEdges.map(e => e.entityId).sort((a, b) => a - b);
        const currentBoundaryKey = `${dominantBodyId}:${sortedEdgeIds.join(',')}`;

        if (lastFillState && lastFillState.boundaryKey === currentBoundaryKey && Bridge.lookupItem(dominantBodyId)) {
            return toggleFillSelectionInvert();
        }

        const item = Bridge.lookupItem(dominantBodyId);
        if (!item?.model || !Bridge.safeGetFaces) return showToast(t('err_select_body'), 'warning');
        const allFaces = Bridge.safeGetFaces(item.model);
        if (allFaces.length < 2) return showToast(t('err_loop_not_closed'), 'warning');

        const startTime = performance.now();
        showToast(t('msg_calculating'), 'info');
        const cancellation = startCancellableOperation('FillSelection');

        try {
            const boundaryEdgeIds = new Set(bodyEdges.map(e => String(e.entityId)));
            const components = await partitionBodyFacesByBoundary(Bridge, allFaces, boundaryEdgeIds, cancellation);
            if (!components || cancellation.isCancelled()) return;

            if (components.length <= 1) {
                cancellation.finish(OperationStatus.NOT_FOUND);
                return showToast(t('err_loop_not_closed'), 'warning');
            }

            components.sort((a, b) => b.size - a.size);
            const outsideFaceIds = components[0];
            const insideFaceIds = new Set();
            for (let i = 1; i < components.length; i++) {
                for (const fId of components[i]) insideFaceIds.add(fId);
            }

            const toTargets = (set) => Array.from(set).map(fId => ({ type: 'face', bodyVersionId: dominantBodyId, entityId: parseInt(fId, 10) }));
            const insideTargets = toTargets(insideFaceIds);
            const outsideTargets = toTargets(outsideFaceIds);

            lastFillState = { boundaryKey: currentBoundaryKey, bodyVersionId: dominantBodyId, insideTargets, outsideTargets, currentSide: 'inside' };
            updateFillButtonIcon('inside');
            await selectMultipleSubgeometries(Bridge, 'face', insideTargets);

            const elapsedMs = Math.round(performance.now() - startTime);
            showToast(tFormat('msg_fill_success', { mode: t('lbl_fill_inside'), val: insideTargets.length }), 'success');
            cancellation.finish(OperationStatus.SUCCESS, { count: insideTargets.length, elapsedMs });
        } catch (e) {
            console.error('[FillSelection Error]', e);
            showToast(t('err_fill_failed'), 'danger');
            cancellation.finish(OperationStatus.ERROR, e);
        } finally {
            cancellation.cleanup();
            saveRunLogFile();
        }
    }

    /**
     * Toggles the last boundary fill selection between Inside and Outside regions.
     */
    async function toggleFillSelectionInvert() {
        const Bridge = getEditorBridge();
        if (!Bridge) return;
        if (!lastFillState || !Bridge.lookupItem(lastFillState.bodyVersionId)) {
            lastFillState = null;
            return executeFillSelection();
        }
        const newSide = lastFillState.currentSide === 'inside' ? 'outside' : 'inside';
        lastFillState.currentSide = newSide;
        const targets = newSide === 'outside' ? lastFillState.outsideTargets : lastFillState.insideTargets;
        const sideLabel = t(newSide === 'outside' ? 'lbl_fill_outside' : 'lbl_fill_inside');

        updateFillButtonIcon(newSide);
        await selectMultipleSubgeometries(Bridge, 'face', targets);
        showToast(tFormat('msg_fill_inverted', { mode: sideLabel, val: targets.length }), 'success');
    }

    // =========================================================================
    // 11. 3D COLLISION DETECTION (WORLD AABB + NORMALIZED MOLLER + ASYNC YIELD)
    // =========================================================================

    function createAABB(min, max) {
        return {
            min: { x: min.x, y: min.y, z: min.z },
            max: { x: max.x, y: max.y, z: max.z },
            intersectsBox(other) {
                return !!other
                    && this.max.x >= other.min.x && this.min.x <= other.max.x
                    && this.max.y >= other.min.y && this.min.y <= other.max.y
                    && this.max.z >= other.min.z && this.min.z <= other.max.z;
            }
        };
    }

    function parseRawBoxCorners(box) {
        if (!box) return null;
        if (Array.isArray(box) && box.length >= 6) {
            const nums = box.slice(0, 6).map(Number);
            if (nums.every(Number.isFinite)) {
                return [{ x: nums[0], y: nums[1], z: nums[2] }, { x: nums[3], y: nums[4], z: nums[5] }];
            }
        }
        const lo = parseVector3(box.min || box.low || (Array.isArray(box) ? box[0] : null));
        const hi = parseVector3(box.max || box.high || (Array.isArray(box) ? box[1] : null));
        return (lo && hi) ? [lo, hi] : null;
    }

    function computeWorldAABBFromLocalBounds(lo, hi, matrix) {
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (const x of [lo.x, hi.x]) {
            for (const y of [lo.y, hi.y]) {
                for (const z of [lo.z, hi.z]) {
                    const p = transformPointByMatrix({ x, y, z }, matrix);
                    if (p.x < minX) minX = p.x;
                    if (p.x > maxX) maxX = p.x;
                    if (p.y < minY) minY = p.y;
                    if (p.y > maxY) maxY = p.y;
                    if (p.z < minZ) minZ = p.z;
                    if (p.z > maxZ) maxZ = p.z;
                }
            }
        }
        return createAABB({ x: minX, y: minY, z: minZ }, { x: maxX, y: maxY, z: maxZ });
    }

    function extractBodyMeshTriangles(Bridge, versionId) {
        const item = Bridge.lookupItem(versionId);
        if (!item?.view) return null;
        try { item.view.updateWorldMatrix?.(true, false); } catch (_) {}

        const triangles = [];
        const visitedNodes = new Set();

        const scanNode = (node) => {
            if (!node || visitedNodes.has(node)) return;
            visitedNodes.add(node);
            // Skip line/wireframe helpers so only real surface meshes are tested as triangles.
            if (node.isLine || node.isLineSegments || node.isPoints) return;
            if (node.isMesh === false) return;
            const geom = node.geometry;
            const pos = geom?.attributes?.position;
            if (!geom || !pos || pos.count < 3) return;
            if (node.isMesh === undefined && !geom.index && node.type && /line|point/i.test(node.type)) return;

            try { node.updateWorldMatrix?.(false, false); } catch (_) {}
            const el = node.matrixWorld?.elements;
            const index = geom.index;

            const readV = (idx) => {
                const px = pos.getX(idx), py = pos.getY(idx), pz = pos.getZ(idx);
                if (el && el.length >= 16) {
                    return {
                        x: px * el[0] + py * el[4] + pz * el[8] + el[12],
                        y: px * el[1] + py * el[5] + pz * el[9] + el[13],
                        z: px * el[2] + py * el[6] + pz * el[10] + el[14]
                    };
                }
                return { x: px, y: py, z: pz };
            };

            const pushTri = (v0, v1, v2) => {
                triangles.push({
                    v0, v1, v2,
                    minX: Math.min(v0.x, v1.x, v2.x), maxX: Math.max(v0.x, v1.x, v2.x),
                    minY: Math.min(v0.y, v1.y, v2.y), maxY: Math.max(v0.y, v1.y, v2.y),
                    minZ: Math.min(v0.z, v1.z, v2.z), maxZ: Math.max(v0.z, v1.z, v2.z)
                });
            };

            if (index) {
                for (let i = 0; i + 2 < index.count; i += 3) {
                    pushTri(readV(index.getX(i)), readV(index.getX(i + 1)), readV(index.getX(i + 2)));
                }
            } else {
                for (let i = 0; i + 2 < pos.count; i += 3) {
                    pushTri(readV(i), readV(i + 1), readV(i + 2));
                }
            }
        };

        try {
            const view = item.view;
            if (view._lods) {
                const lods = Bridge.getGroupItems ? Bridge.getGroupItems(view._lods) : toArray(view._lods);
                const targetLod = lods.find(l => l?.visible) || lods[0];
                if (targetLod) {
                    if (typeof targetLod.traverse === 'function') targetLod.traverse(scanNode);
                    else scanNode(targetLod);
                    if (targetLod.faces) {
                        for (const f of (Bridge.getGroupItems ? Bridge.getGroupItems(targetLod.faces) : toArray(targetLod.faces))) {
                            if (typeof f?.traverse === 'function') f.traverse(scanNode);
                            else scanNode(f);
                        }
                    }
                }
            }
            if (triangles.length === 0) {
                if (typeof view.traverse === 'function') view.traverse(scanNode);
                else scanNode(view);
            }
        } catch (e) {
            console.error(`[extractBodyMeshTriangles] body ${versionId}:`, e);
        }
        return triangles.length > 0 ? triangles : null;
    }

    function getBodyBoundingBox(Bridge, versionId, cache = null) {
        const item = Bridge.lookupItem(versionId);
        if (!item) return null;

        try {
            const m = item.model;
            const rawBox =
                (m && typeof m.FindBox === 'function' ? m.FindBox() : null)
                || (m && typeof m.GetBox === 'function' ? m.GetBox() : null)
                || (typeof item.FindBox === 'function' ? item.FindBox() : null)
                || (typeof item.GetBox === 'function' ? item.GetBox() : null);
            const corners = parseRawBoxCorners(rawBox);
            if (corners) {
                return computeWorldAABBFromLocalBounds(corners[0], corners[1], getBodyWorldMatrixElements(item));
            }
        } catch (_) {}

        const tris = cache?.triangles.has(versionId) ? cache.triangles.get(versionId) : extractBodyMeshTriangles(Bridge, versionId);
        if (cache && !cache.triangles.has(versionId)) cache.triangles.set(versionId, tris);
        if (!tris || tris.length === 0) return null;

        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (const tri of tris) {
            if (tri.minX < minX) minX = tri.minX;
            if (tri.maxX > maxX) maxX = tri.maxX;
            if (tri.minY < minY) minY = tri.minY;
            if (tri.maxY > maxY) maxY = tri.maxY;
            if (tri.minZ < minZ) minZ = tri.minZ;
            if (tri.maxZ > maxZ) maxZ = tri.maxZ;
        }
        return createAABB({ x: minX, y: minY, z: minZ }, { x: maxX, y: maxY, z: maxZ });
    }

    function orient2D(ax, ay, bx, by, cx, cy) {
        return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    }

    function segments2DIntersect(a, b, c, d) {
        const eps = 1e-9;
        const o1 = orient2D(a[0], a[1], b[0], b[1], c[0], c[1]);
        const o2 = orient2D(a[0], a[1], b[0], b[1], d[0], d[1]);
        const o3 = orient2D(c[0], c[1], d[0], d[1], a[0], a[1]);
        const o4 = orient2D(c[0], c[1], d[0], d[1], b[0], b[1]);
        if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) {
            return true;
        }
        const onSeg = (p, q, r) =>
            r[0] >= Math.min(p[0], q[0]) - eps && r[0] <= Math.max(p[0], q[0]) + eps
            && r[1] >= Math.min(p[1], q[1]) - eps && r[1] <= Math.max(p[1], q[1]) + eps;
        if (Math.abs(o1) <= eps && onSeg(a, b, c)) return true;
        if (Math.abs(o2) <= eps && onSeg(a, b, d)) return true;
        if (Math.abs(o3) <= eps && onSeg(c, d, a)) return true;
        if (Math.abs(o4) <= eps && onSeg(c, d, b)) return true;
        return false;
    }

    function pointInTriangle2D(p, a, b, c) {
        const eps = 1e-9;
        const d1 = orient2D(a[0], a[1], b[0], b[1], p[0], p[1]);
        const d2 = orient2D(b[0], b[1], c[0], c[1], p[0], p[1]);
        const d3 = orient2D(c[0], c[1], a[0], a[1], p[0], p[1]);
        const hasNeg = d1 < -eps || d2 < -eps || d3 < -eps;
        const hasPos = d1 > eps || d2 > eps || d3 > eps;
        return !(hasNeg && hasPos);
    }

    function coplanarTrianglesIntersect(V0, V1, V2, U0, U1, U2, normal) {
        const ax = Math.abs(normal.x), ay = Math.abs(normal.y), az = Math.abs(normal.z);
        const proj = ax >= ay && ax >= az ? (p => [p.y, p.z]) : (ay >= az ? (p => [p.x, p.z]) : (p => [p.x, p.y]));
        const t1 = [proj(V0), proj(V1), proj(V2)];
        const t2 = [proj(U0), proj(U1), proj(U2)];
        for (let i = 0; i < 3; i++) {
            const a1 = t1[i], b1 = t1[(i + 1) % 3];
            for (let j = 0; j < 3; j++) {
                if (segments2DIntersect(a1, b1, t2[j], t2[(j + 1) % 3])) return true;
            }
        }
        return pointInTriangle2D(t1[0], t2[0], t2[1], t2[2]) || pointInTriangle2D(t2[0], t1[0], t1[1], t1[2]);
    }

    function computePlaneSliceInterval(p0, p1, p2, d0, d1, d2) {
        const p = [p0, p1, p2];
        const d = [d0, d1, d2];
        const hits = [];
        for (let i = 0; i < 3; i++) {
            if (d[i] === 0) hits.push(p[i]);
        }
        const pairs = [[0, 1], [1, 2], [2, 0]];
        for (const [i, j] of pairs) {
            if (d[i] * d[j] < 0) {
                hits.push(p[i] + (p[j] - p[i]) * (d[i] / (d[i] - d[j])));
            }
        }
        if (hits.length === 0) return null;
        return [Math.min(...hits), Math.max(...hits)];
    }

    function trianglesIntersect3D(triA, triB) {
        if (triA.maxX < triB.minX || triA.minX > triB.maxX
            || triA.maxY < triB.minY || triA.minY > triB.maxY
            || triA.maxZ < triB.minZ || triA.minZ > triB.maxZ) {
            return false;
        }

        const { v0: V0, v1: V1, v2: V2 } = triA;
        const { v0: U0, v1: U1, v2: U2 } = triB;
        const EPS = 1e-7;
        const snap = (v) => (Math.abs(v) < EPS ? 0 : v);

        const N2 = vecNormalize(vecCross(vecSub(U1, U0), vecSub(U2, U0)));
        if (!N2) return false;
        const d0 = snap(vecDot(N2, vecSub(V0, U0)));
        const d1 = snap(vecDot(N2, vecSub(V1, U0)));
        const d2 = snap(vecDot(N2, vecSub(V2, U0)));
        if ((d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0)) return false;

        const N1 = vecNormalize(vecCross(vecSub(V1, V0), vecSub(V2, V0)));
        if (!N1) return false;
        const du0 = snap(vecDot(N1, vecSub(U0, V0)));
        const du1 = snap(vecDot(N1, vecSub(U1, V0)));
        const du2 = snap(vecDot(N1, vecSub(U2, V0)));
        if ((du0 > 0 && du1 > 0 && du2 > 0) || (du0 < 0 && du1 < 0 && du2 < 0)) return false;

        const D = vecCross(N1, N2);
        if (vecLen(D) < 1e-6) {
            return coplanarTrianglesIntersect(V0, V1, V2, U0, U1, U2, N1);
        }

        const intA = computePlaneSliceInterval(vecDot(D, V0), vecDot(D, V1), vecDot(D, V2), d0, d1, d2);
        const intB = computePlaneSliceInterval(vecDot(D, U0), vecDot(D, U1), vecDot(D, U2), du0, du1, du2);
        return !!(intA && intB && Math.max(intA[0], intB[0]) <= Math.min(intA[1], intB[1]) + EPS);
    }

    function filterTrianglesByBox(tris, box) {
        const res = [];
        for (const tri of tris) {
            if (tri.maxX >= box.min.x && tri.minX <= box.max.x
                && tri.maxY >= box.min.y && tri.minY <= box.max.y
                && tri.maxZ >= box.min.z && tri.minZ <= box.max.z) {
                res.push(tri);
            }
        }
        return res;
    }

    async function testBodiesCollision(Bridge, vIdA, vIdB, cache, cancellation = null) {
        if (!cache.boxes.has(vIdA)) cache.boxes.set(vIdA, getBodyBoundingBox(Bridge, vIdA, cache));
        if (!cache.boxes.has(vIdB)) cache.boxes.set(vIdB, getBodyBoundingBox(Bridge, vIdB, cache));

        const boxA = cache.boxes.get(vIdA);
        const boxB = cache.boxes.get(vIdB);
        if (!boxA || !boxB || !boxA.intersectsBox(boxB)) return false;

        if (!cache.triangles.has(vIdA)) cache.triangles.set(vIdA, extractBodyMeshTriangles(Bridge, vIdA));
        if (!cache.triangles.has(vIdB)) cache.triangles.set(vIdB, extractBodyMeshTriangles(Bridge, vIdB));

        const trisA = cache.triangles.get(vIdA);
        const trisB = cache.triangles.get(vIdB);
        if (!trisA || !trisB || trisA.length === 0 || trisB.length === 0) return true;

        const overlapBox = createAABB(
            { x: Math.max(boxA.min.x, boxB.min.x), y: Math.max(boxA.min.y, boxB.min.y), z: Math.max(boxA.min.z, boxB.min.z) },
            { x: Math.min(boxA.max.x, boxB.max.x), y: Math.min(boxA.max.y, boxB.max.y), z: Math.min(boxA.max.z, boxB.max.z) }
        );
        const subA = filterTrianglesByBox(trisA, overlapBox);
        const subB = filterTrianglesByBox(trisB, overlapBox);
        if (subA.length === 0 || subB.length === 0) return false;

        let lastYield = performance.now();
        for (let i = 0; i < subA.length; i++) {
            if (cancellation?.isCancelled()) return false;
            if ((i & 31) === 0 && performance.now() - lastYield > YIELD_BUDGET_MS) {
                await yieldToEventLoop();
                lastYield = performance.now();
                if (cancellation?.isCancelled()) return false;
            }
            const triA = subA[i];
            for (let j = 0; j < subB.length; j++) {
                if (trianglesIntersect3D(triA, subB[j])) return true;
            }
        }
        return false;
    }

    /**
     * Selects all visible bodies in the scene intersecting with currently selected bodies.
     */
    async function executeSelectIntersecting() {
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        const sourceIds = getVersionIdsFromSelection(getSelectionObject(Bridge), Bridge);
        if (sourceIds.length === 0) return showToast(t('err_select_intersect_source'), 'warning');

        const sourceSet = new Set(sourceIds);
        const candidates = getAllVersionIds(Bridge).filter(id => !sourceSet.has(id) && isItemVisible(Bridge, id));
        if (candidates.length === 0) return showToast(t('err_no_intersections'), 'warning');

        const startTime = performance.now();
        showToast(t('msg_calculating'), 'info');
        const cancellation = startCancellableOperation('SelectIntersecting');
        const cache = { boxes: new Map(), triangles: new Map() };
        const intersectingIds = new Set();

        try {
            let lastYield = performance.now();
            for (const srcId of sourceIds) {
                if (cancellation.isCancelled()) break;
                for (const candId of candidates) {
                    if (cancellation.isCancelled()) break;
                    if (intersectingIds.has(candId)) continue;
                    if (performance.now() - lastYield > YIELD_BUDGET_MS) {
                        await yieldToEventLoop();
                        lastYield = performance.now();
                        if (cancellation.isCancelled()) break;
                    }
                    if (await testBodiesCollision(Bridge, srcId, candId, cache, cancellation)) {
                        intersectingIds.add(candId);
                    }
                }
            }
            if (cancellation.isCancelled()) return;
            if (intersectingIds.size === 0) {
                cancellation.finish(OperationStatus.NOT_FOUND);
                return showToast(t('err_no_intersections'), 'warning');
            }
            const finalSelection = Array.from(new Set([...sourceIds, ...intersectingIds]));
            await selectMultipleBodies(Bridge, finalSelection);
            const elapsedMs = Math.round(performance.now() - startTime);
            showToast(tFormat('msg_found_intersecting', { val: intersectingIds.size }), 'success');
            cancellation.finish(OperationStatus.SUCCESS, { count: intersectingIds.size, elapsedMs });
        } catch (e) {
            console.error('[SelectIntersecting Error]', e);
            showToast(t('err_intersect_failed'), 'danger');
            cancellation.finish(OperationStatus.ERROR, e);
        } finally {
            cancellation.cleanup();
            saveRunLogFile();
        }
    }

    /**
     * Scans all visible bodies in the scene and selects every pair that physically intersects.
     */
    async function executeSelectAllIntersections() {
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        const allIds = getAllVersionIds(Bridge).filter(id => isItemVisible(Bridge, id));
        if (allIds.length < 2) return showToast(t('err_no_intersections'), 'warning');

        const startTime = performance.now();
        showToast(t('msg_calculating'), 'info');
        const cancellation = startCancellableOperation('SelectAllIntersections');
        const cache = { boxes: new Map(), triangles: new Map() };
        const collidingIds = new Set();

        try {
            const broadPairs = [];
            let lastYield = performance.now();
            for (let i = 0; i < allIds.length; i++) {
                if (cancellation.isCancelled()) break;
                if (performance.now() - lastYield > YIELD_BUDGET_MS) {
                    await yieldToEventLoop();
                    lastYield = performance.now();
                    if (cancellation.isCancelled()) break;
                }
                const idA = allIds[i];
                if (!cache.boxes.has(idA)) cache.boxes.set(idA, getBodyBoundingBox(Bridge, idA, cache));
                const boxA = cache.boxes.get(idA);
                if (!boxA) continue;
                for (let j = i + 1; j < allIds.length; j++) {
                    const idB = allIds[j];
                    if (!cache.boxes.has(idB)) cache.boxes.set(idB, getBodyBoundingBox(Bridge, idB, cache));
                    const boxB = cache.boxes.get(idB);
                    if (boxB && boxA.intersectsBox(boxB)) broadPairs.push([idA, idB]);
                }
            }
            if (cancellation.isCancelled()) return;

            for (const [idA, idB] of broadPairs) {
                if (cancellation.isCancelled()) break;
                if (await testBodiesCollision(Bridge, idA, idB, cache, cancellation)) {
                    collidingIds.add(idA);
                    collidingIds.add(idB);
                }
            }
            if (cancellation.isCancelled()) return;
            if (collidingIds.size === 0) {
                cancellation.finish(OperationStatus.NOT_FOUND);
                return showToast(t('err_no_intersections'), 'warning');
            }
            const targetIds = Array.from(collidingIds);
            await selectMultipleBodies(Bridge, targetIds);
            const elapsedMs = Math.round(performance.now() - startTime);
            showToast(tFormat('msg_found_intersecting', { val: targetIds.length }), 'success');
            cancellation.finish(OperationStatus.SUCCESS, { count: targetIds.length, elapsedMs });
        } catch (e) {
            console.error('[SelectAllIntersections Error]', e);
            showToast(t('err_all_intersect_failed'), 'danger');
            cancellation.finish(OperationStatus.ERROR, e);
        } finally {
            cancellation.cleanup();
            saveRunLogFile();
        }
    }

    // =========================================================================
    // 12. UNIFIED SELECTION MATCHING ENGINE (USED BY DIALOG & QUICK COMMANDS)
    // =========================================================================

    function collectCandidateVersionIds(Bridge, scope, visibleOnly, savedScopeIds = null) {
        const isSelScope = scope === 'selection' || scope === 'sel';
        let versionIds = [];
        if (isSelScope) {
            versionIds = savedScopeIds && savedScopeIds.length > 0
                ? [...savedScopeIds]
                : getVersionIdsFromSelection(getSelectionObject(Bridge), Bridge);
        }
        if (versionIds.length === 0) versionIds = getAllVersionIds(Bridge);
        return visibleOnly !== false ? versionIds.filter(vId => isItemVisible(Bridge, vId)) : versionIds;
    }

    async function findSimilarFaces(Bridge, stats, filters, versionIds, toleranceVal, unit, angleValDeg, cancellation) {
        const matchedFaces = [];
        if (filters.sub_dir) {
            const sources = detectAllSelectedSources(Bridge).filter(s => s.selectionType === 'face');
            const activeSources = sources.length > 0 ? sources : [{ bodyVersionId: stats.bodyVersionId, entityId: stats.entityId }];
            const seen = new Set();
            for (const src of activeSources) {
                if (cancellation.isCancelled()) break;
                const srcKey = `${src.bodyVersionId}:${src.entityId}`;
                if (!seen.has(srcKey)) {
                    seen.add(srcKey);
                    matchedFaces.push({ type: 'face', bodyVersionId: src.bodyVersionId, entityId: src.entityId });
                }
                const floodIds = await floodFillBySmoothEdges(Bridge, src.bodyVersionId, src.entityId, angleValDeg, cancellation);
                for (const fId of floodIds) {
                    const key = `${src.bodyVersionId}:${fId}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    matchedFaces.push({ type: 'face', bodyVersionId: src.bodyVersionId, entityId: fId });
                }
            }
            return matchedFaces;
        }

        const propOptions = {
            needNormal: !!(filters.sub_normal || filters.normal),
            needAxes: !!(filters.sub_dir || filters.dir),
            needArea: !!(filters.sub_area || filters.size),
            needLength: !!(filters.sub_length || filters.surf),
            needRadius: !!(filters.sub_radius || filters.diameters)
        };

        for (const vId of versionIds) {
            if (cancellation.isCancelled()) break;
            const item = Bridge.lookupItem(vId);
            if (!item?.model) continue;
            const faces = Bridge.safeGetFaces ? Bridge.safeGetFaces(item.model) : [];
            const candidates = [];
            for (const face of faces) {
                if (filters.sub_type && stats.surfaceType && classifyFaceSurface(face).type !== stats.surfaceType) continue;
                candidates.push(face);
            }
            const BATCH_SIZE = 16;
            for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
                if (cancellation.isCancelled()) break;
                const batch = candidates.slice(i, i + BATCH_SIZE);
                const props = await Promise.all(batch.map(face => getFaceProperties(Bridge, vId, face, 0, propOptions)));
                for (let j = 0; j < batch.length; j++) {
                    if (props[j] && isFaceSimilar(stats, props[j], filters, toleranceVal, unit, angleValDeg)) {
                        matchedFaces.push({ type: 'face', bodyVersionId: vId, entityId: batch[j].Id() });
                    }
                }
            }
        }
        return matchedFaces;
    }

    async function findSimilarEdges(Bridge, stats, filters, versionIds, toleranceVal, unit, angleValDeg, cancellation) {
        const matchedEdges = [];
        if (filters.sub_dir) {
            const sources = detectAllSelectedSources(Bridge).filter(s => s.selectionType === 'edge');
            const activeSources = sources.length > 0 ? sources : [{ bodyVersionId: stats.bodyVersionId, entityId: stats.entityId }];
            const seen = new Set();
            for (const src of activeSources) {
                if (cancellation.isCancelled()) break;
                const srcKey = `${src.bodyVersionId}:${src.entityId}`;
                if (!seen.has(srcKey)) {
                    seen.add(srcKey);
                    matchedEdges.push({ type: 'edge', bodyVersionId: src.bodyVersionId, entityId: src.entityId });
                }
                const floodIds = await floodFillEdgesByTangent(Bridge, src.bodyVersionId, src.entityId, angleValDeg, cancellation);
                for (const eId of floodIds) {
                    const key = `${src.bodyVersionId}:${eId}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    matchedEdges.push({ type: 'edge', bodyVersionId: src.bodyVersionId, entityId: eId });
                }
            }
            return matchedEdges;
        }

        const edgeOptions = {
            needTangent: !!(filters.sub_normal || filters.sub_dir || filters.normal || filters.dir || filters.tangent),
            needLength: !!(filters.sub_length || filters.surf || filters.size)
        };

        for (const vId of versionIds) {
            if (cancellation.isCancelled()) break;
            const item = Bridge.lookupItem(vId);
            if (!item?.model) continue;
            const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(item.model) : [];
            const BATCH_SIZE = 20;
            for (let i = 0; i < edges.length; i += BATCH_SIZE) {
                if (cancellation.isCancelled()) break;
                const batch = edges.slice(i, i + BATCH_SIZE);
                const props = await Promise.all(batch.map(edge => {
                    const eId = edge.Id();
                    return getEdgeProperties(Bridge, vId, edge, eId, buildDetailsId('edge', vId, eId), edgeOptions);
                }));
                for (let j = 0; j < batch.length; j++) {
                    if (props[j] && isEdgeSimilar(stats, props[j], filters, toleranceVal, unit, angleValDeg)) {
                        matchedEdges.push({ type: 'edge', bodyVersionId: vId, entityId: batch[j].Id() });
                    }
                }
            }
        }
        return matchedEdges;
    }

    async function findSimilarBodies(Bridge, stats, filters, versionIds, toleranceVal, unit, angleValDeg, cancellation) {
        const matchedIds = [];
        for (const id of versionIds) {
            if (cancellation.isCancelled()) break;
            const candidateProp = await getBodyProperties(Bridge, id, stats, filters);
            if (candidateProp && isBodySimilar(stats, candidateProp, filters, toleranceVal, unit, angleValDeg)) {
                matchedIds.push(id);
            }
        }
        return matchedIds;
    }

    async function runSelectionMatching(Bridge, params) {
        const { opName, stats, filters, scope, savedScopeIds, toleranceVal, unit, angleValDeg, onFinally } = params;
        const startTime = performance.now();
        const cancellation = startCancellableOperation(opName);
        clearGeometryCache();

        try {
            let versionIds = collectCandidateVersionIds(Bridge, scope, filters.visible_only, savedScopeIds);
            if (filters.sub_dir && stats.bodyVersionId !== undefined) {
                const sameBody = versionIds.filter(v => String(v) === String(stats.bodyVersionId));
                versionIds = sameBody.length > 0 ? sameBody : [stats.bodyVersionId];
            }

            let count = 0;
            if (stats.selectionType === 'face') {
                const matched = await findSimilarFaces(Bridge, stats, filters, versionIds, toleranceVal, unit, angleValDeg, cancellation);
                if (cancellation.isCancelled()) return;
                count = matched.length;
                if (count > 0) await selectMultipleSubgeometries(Bridge, 'face', matched);
            } else if (stats.selectionType === 'edge') {
                const matched = await findSimilarEdges(Bridge, stats, filters, versionIds, toleranceVal, unit, angleValDeg, cancellation);
                if (cancellation.isCancelled()) return;
                count = matched.length;
                if (count > 0) await selectMultipleSubgeometries(Bridge, 'edge', matched);
            } else {
                const matched = await findSimilarBodies(Bridge, stats, filters, versionIds, toleranceVal, unit, angleValDeg, cancellation);
                if (cancellation.isCancelled()) return;
                count = matched.length;
                if (count > 0) await selectMultipleBodies(Bridge, matched);
            }

            const elapsedMs = Math.round(performance.now() - startTime);
            if (count > 0) {
                showToast(tFormat('msg_found_similar', { val: count }), 'success');
                cancellation.finish(OperationStatus.SUCCESS, { count, elapsedMs });
            } else {
                showToast(t('err_no_matches'), 'warning');
                cancellation.finish(OperationStatus.NOT_FOUND, { elapsedMs });
            }
        } catch (e) {
            console.error(`[${opName} Error]`, e);
            showToast(t('err_selection_failed'), 'danger');
            cancellation.finish(OperationStatus.ERROR, e);
        } finally {
            clearGeometryCache();
            if (typeof onFinally === 'function') onFinally();
            cancellation.cleanup();
            saveRunLogFile();
        }
    }

    function buildQuickFilters(mode, selectionType, visibleOnly) {
        let filters = {};
        if (typeof mode === 'object' && mode !== null) {
            filters = { ...mode };
        } else if (mode === 'topology') {
            filters = selectionType === 'body' ? { topology: true } : { sub_type: true };
        } else if (mode === 'size') {
            filters = selectionType === 'body' ? { size: true } : (selectionType === 'face' ? { sub_area: true } : { sub_length: true });
        } else if (mode === 'normal') {
            filters = selectionType === 'body' ? { tangent: true } : { sub_normal: true };
        } else if (mode === 'dir') {
            filters = selectionType === 'body' ? { tangent: true } : { sub_dir: true };
        } else if (mode === 'material') {
            filters = { material: true };
        }
        if (filters.visible_only === undefined) filters.visible_only = visibleOnly !== false;
        return filters;
    }

    /**
     * Executes a headless Select Similar pass (used by CommandHub quick actions and Macros.js).
     * @param {string|Object} mode - 'topology' | 'size' | 'normal' | 'dir' | 'material' or custom filter object
     * @param {string} [scope='all'] - 'all' | 'sel' | 'selection'
     * @param {boolean} [visibleOnly=true]
     * @param {number} [angleValDegParam=2.0]
     */
    async function selectSimilarQuick(mode, scope = 'all', visibleOnly = true, angleValDegParam = 2.0) {
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        await new Promise(r => setTimeout(r, 50));
        const selInfo = detectCurrentSelection(Bridge);
        if (!selInfo) return showToast(t('err_select_body'), 'warning');

        showToast(t('msg_calculating'), 'info');
        const effectiveScope = (typeof mode === 'object' && mode?.scope) ? mode.scope : scope;
        const customFilters = buildQuickFilters(mode, selInfo.selectionType, visibleOnly);
        let angleValDeg = Number.isFinite(Number(angleValDegParam)) && Number(angleValDegParam) >= 0 ? Number(angleValDegParam) : 2.0;
        if (typeof mode === 'object' && mode !== null) {
            const rawAngle = mode.angle !== undefined ? mode.angle : mode.angleValDeg;
            const parsed = parseNonNegativeNumber(rawAngle);
            if (parsed !== null) angleValDeg = parsed;
        }

        clearGeometryCache();
        const quickStats = await buildSourceStats(Bridge, selInfo);
        if (!quickStats) return showToast(t('err_select_body'), 'warning');

        await runSelectionMatching(Bridge, {
            opName: 'SelectSimilarQuick',
            stats: quickStats,
            filters: customFilters,
            scope: effectiveScope,
            savedScopeIds: null,
            toleranceVal: 0.01,
            unit: currentUnit,
            angleValDeg
        });
    }

    // =========================================================================
    // 13. UI DIALOG RENDERING, EVENTS & HOTKEYS
    // =========================================================================

    function appendStatRow(container, labelText, valueText) {
        const row = document.createElement('div');
        row.className = 'flex justify-between items-center py-0.5 text-[11px] gap-2';
        const lbl = document.createElement('span');
        lbl.textContent = labelText;
        const val = document.createElement('b');
        val.className = 'text-black-200';
        val.textContent = valueText;
        row.appendChild(lbl);
        row.appendChild(val);
        container.appendChild(row);
    }

    function updateStatsUi(logEl) {
        const typeSpan = logEl.querySelector('.pcmc-stats-type');
        const topoSpan = logEl.querySelector('.pcmc-stats-topo');
        const pillsDiv = logEl.querySelector('.pcmc-stats-pills');
        const sizeSpan = logEl.querySelector('.pcmc-stats-size');
        if (!typeSpan || !topoSpan || !sizeSpan) return;

        sizeSpan.textContent = '';
        if (pillsDiv) { pillsDiv.textContent = ''; pillsDiv.style.display = 'none'; }

        if (!sourceStats) {
            typeSpan.textContent = t('lbl_none');
            topoSpan.textContent = '0F / 0E / 0V';
            sizeSpan.textContent = '0';
            return;
        }

        const u = currentUnit;
        const rows = [];

        if (sourceStats.selectionType === 'face') {
            typeSpan.textContent = `${t('lbl_type_face')} (${t(sourceStats.surfaceLabelKey || 'lbl_surf_other')})`;
            rows.push([t('lbl_stat_area'), `${convertArea(sourceStats.areaM2, u).toFixed(3)} ${u}²`]);
            if (sourceStats.perimM > 0) rows.push([t('lbl_stat_perimeter'), `${convertLength(sourceStats.perimM, u).toFixed(2)} ${u}`]);
            if (sourceStats.radius > 0) {
                rows.push([t('lbl_stat_radius_dia'), `R: ${convertLength(sourceStats.radius, u).toFixed(2)} ${u} (⌀ ${convertLength(sourceStats.diameter, u).toFixed(2)})`]);
            }
            if (sourceStats.normal) {
                const n = sourceStats.normal;
                rows.push([t('lbl_stat_normal'), `[${n.x.toFixed(3)}, ${n.y.toFixed(3)}, ${n.z.toFixed(3)}]`]);
            }
        } else if (sourceStats.selectionType === 'edge') {
            const edgeKey = sourceStats.isCircle ? 'lbl_edge_circle' : (sourceStats.geometryType === 'curve' ? 'lbl_edge_curve' : 'lbl_edge_line');
            typeSpan.textContent = `${t('lbl_type_edge')} (${t(edgeKey)})`;
            rows.push([t('lbl_stat_length'), `${convertLength(sourceStats.perimM, u).toFixed(2)} ${u}`]);
            if (sourceStats.radius > 0) {
                rows.push([t('lbl_stat_radius_dia'), `R: ${convertLength(sourceStats.radius, u).toFixed(2)} ${u} (⌀ ${convertLength(sourceStats.diameter, u).toFixed(2)})`]);
            }
            if (sourceStats.tangent) {
                const tg = sourceStats.tangent;
                rows.push([t('lbl_stat_tangent'), `[${tg.x.toFixed(3)}, ${tg.y.toFixed(3)}, ${tg.z.toFixed(3)}]`]);
            }
        } else if (sourceStats.type === 'solid') {
            typeSpan.textContent = t('lbl_type_solid');
            rows.push([t('lbl_stat_volume'), `${convertVolume(sourceStats.volumeM3, u).toFixed(3)} ${u}³`]);
            rows.push([t('lbl_stat_surface_area'), `${convertArea(sourceStats.areaM2, u).toFixed(2)} ${u}²`]);
        } else if (sourceStats.type === 'sheet') {
            typeSpan.textContent = t('lbl_type_sheet');
            rows.push([t('lbl_stat_surface_area'), `${convertArea(sourceStats.areaM2, u).toFixed(3)} ${u}²`]);
            if (sourceStats.perimM > 0) rows.push([t('lbl_stat_perimeter'), `${convertLength(sourceStats.perimM, u).toFixed(2)} ${u}`]);
        } else {
            typeSpan.textContent = t('lbl_type_wire');
            rows.push([t('lbl_stat_length'), `${convertLength(sourceStats.perimM, u).toFixed(2)} ${u}`]);
            if (sourceStats.tangent) {
                const tg = sourceStats.tangent;
                rows.push([t('lbl_stat_tangent'), `[${tg.x.toFixed(3)}, ${tg.y.toFixed(3)}, ${tg.z.toFixed(3)}]`]);
            }
        }

        for (const [lbl, val] of rows) appendStatRow(sizeSpan, lbl, val);
        topoSpan.textContent = `${sourceStats.facesCount}F / ${sourceStats.edgesCount}E / ${sourceStats.verticesCount}V`;

        if (pillsDiv && sourceStats.faceTypePills?.length > 0) {
            for (const p of sourceStats.faceTypePills) {
                const chip = document.createElement('span');
                chip.className = 'bg-black-100-alpha px-1 py-0.5 rounded text-[10px] text-black-300 font-bold';
                chip.textContent = `${p.count} ${t(p.labelKey)}`;
                pillsDiv.appendChild(chip);
            }
            pillsDiv.style.display = 'flex';
        }
    }

    async function handleSelectionChanged() {
        if (!mainWindowRef) return;
        const Bridge = getEditorBridge(true);
        if (!Bridge) return;

        const selInfo = detectCurrentSelection(Bridge);
        if (!selInfo) {
            selectedSourceId = null;
            sourceStats = null;
            updateStatsUi(mainWindowRef);
            return;
        }

        const scopeBlock = mainWindowRef.querySelector('.pcmc-scope-block');
        if (scopeBlock) {
            const selected = getSelectionObject(Bridge);
            const totalCount = toArray(selected?.faces).length + toArray(selected?.edges).length + getVersionIdsFromSelection(selected, Bridge).length;
            scopeBlock.style.display = (totalCount > 1 || originalScopeVersionIds.length > 1) ? 'flex' : 'none';
        }

        const sourceKey = `${selInfo.selectionType}:${selInfo.bodyVersionId}:${selInfo.entityId}`;
        if (sourceKey === selectedSourceId && sourceStats) return;
        selectedSourceId = sourceKey;

        const stats = await buildSourceStats(Bridge, selInfo);
        if (!mainWindowRef) return;
        sourceStats = stats;
        if (stats) {
            switchTab(mainWindowRef, stats.selectionType === 'body' ? 'bodies' : 'subgeometry', true);
        }
        updateStatsUi(mainWindowRef);
    }

    function getSwitchState(logEl, selector) {
        const el = logEl.querySelector(selector);
        if (!el) return false;
        if (el.tagName === 'INPUT') return !!el.checked;
        const input = el.querySelector('input');
        return input ? !!input.checked : (el.classList.contains('active') || el.classList.contains('checked'));
    }

    function readDialogFilters(logEl) {
        if (activeTab === 'bodies') {
            return {
                topology: getSwitchState(logEl, '#pcmc-chk-topology'),
                size: getSwitchState(logEl, '#pcmc-chk-size'),
                surf: getSwitchState(logEl, '#pcmc-chk-surf'),
                facetypes: getSwitchState(logEl, '#pcmc-chk-facetypes'),
                diameters: getSwitchState(logEl, '#pcmc-chk-diameters'),
                tangent: getSwitchState(logEl, '#pcmc-chk-tangent'),
                material: getSwitchState(logEl, '#pcmc-chk-material'),
                visible_only: getSwitchState(logEl, '#pcmc-chk-visible-only')
            };
        }
        return {
            sub_type: getSwitchState(logEl, '#pcmc-chk-sub-type'),
            sub_area: getSwitchState(logEl, '#pcmc-chk-sub-area'),
            sub_length: getSwitchState(logEl, '#pcmc-chk-sub-length'),
            sub_radius: getSwitchState(logEl, '#pcmc-chk-sub-radius'),
            sub_normal: getSwitchState(logEl, '#pcmc-chk-sub-normal'),
            sub_dir: getSwitchState(logEl, '#pcmc-chk-sub-dir'),
            visible_only: getSwitchState(logEl, '#pcmc-chk-sub-visible-only')
        };
    }

    /**
     * Runs Select Similar using criteria from the open dialog window.
     * @param {HTMLElement} logEl - Root element of the Select Similar dialog
     */
    async function executeSelectSimilar(logEl) {
        const Bridge = getEditorBridge();
        if (!Bridge) return;
        if (!selectedSourceId || !sourceStats) return showToast(t('err_select_body'), 'warning');

        const isBodySelection = sourceStats.selectionType === 'body';
        if ((activeTab === 'bodies' && !isBodySelection) || (activeTab === 'subgeometry' && isBodySelection)) {
            return showToast(t('err_tab_mismatch'), 'warning');
        }

        const toleranceInput = logEl.querySelector('#pcmc-tolerance-input');
        const angleInput = logEl.querySelector('#pcmc-angle-tolerance-input');
        if (!toleranceInput) return;

        const toleranceVal = parseNonNegativeNumber(toleranceInput.value);
        const angleValDeg = angleInput ? parseNonNegativeNumber(angleInput.value) : 2.0;
        if (toleranceVal === null || angleValDeg === null) {
            return showToast(t('err_invalid_tolerance'), 'warning');
        }

        const filters = readDialogFilters(logEl);
        showToast(t('msg_calculating'), 'info');

        const selectBtn = logEl.querySelector('.pcmc-select-similar-btn');
        const stopBtn = logEl.querySelector('.pcmc-stop-btn');
        if (selectBtn) selectBtn.style.display = 'none';
        if (stopBtn) stopBtn.style.display = 'flex';

        await runSelectionMatching(Bridge, {
            opName: 'ExecuteSelectSimilar',
            stats: sourceStats,
            filters,
            scope: currentScope,
            savedScopeIds: originalScopeVersionIds,
            toleranceVal,
            unit: currentUnit,
            angleValDeg,
            onFinally: () => {
                if (selectBtn) selectBtn.style.display = 'flex';
                if (stopBtn) stopBtn.style.display = 'none';
            }
        });
    }

    function syncUnitButtonsUi(logEl) {
        const lbl = logEl.querySelector('.pcmc-tolerance-label');
        if (lbl) lbl.textContent = tFormat('lbl_tolerance', { unit: currentUnit });

        logEl.querySelectorAll('.pcmc-unit-btn').forEach(btn => {
            const val = btn.getAttribute('value');
            const isActive = val === currentUnit;
            btn.className = isActive
                ? 'pcmc-unit-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 border-none text-black-300-alpha bg-black-600 group-hover/wrapper:bg-black-600'
                : 'pcmc-unit-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 group-hover/wrapper:bg-black-50-alpha bg-transparent text-black-400-alpha h-6 py-0.5 group !rounded-none px-0.5';
            if (val === 'mm') btn.classList.add('!rounded-l');
            if (val === 'in') btn.classList.add('!rounded-r');
        });
    }

    function updateUnit(logEl, newUnit) {
        const validNew = validateUnit(newUnit);
        if (validNew === currentUnit) {
            syncUnitButtonsUi(logEl);
            return;
        }
        const oldFactor = UNIT_FACTORS[currentUnit];
        const newFactor = UNIT_FACTORS[validNew];
        const toleranceInput = logEl.querySelector('#pcmc-tolerance-input');
        if (toleranceInput) {
            const val = parseNonNegativeNumber(toleranceInput.value);
            if (val !== null && val > 0) {
                toleranceInput.value = formatUnitValue((val * oldFactor) / newFactor, validNew);
            }
        }
        currentUnit = validNew;
        safeStorageSet('pcmc_select_similar_unit', validNew);
        syncUnitButtonsUi(logEl);
        updateStatsUi(logEl);
    }

    function switchTab(logEl, newTab, force = false) {
        if (!force && activeTab === newTab) return;
        activeTab = newTab === 'subgeometry' ? 'subgeometry' : 'bodies';

        const bodiesSection = logEl.querySelector('.pcmc-bodies-section');
        const subgeomSection = logEl.querySelector('.pcmc-subgeometry-section');
        if (bodiesSection && subgeomSection) {
            bodiesSection.style.display = activeTab === 'bodies' ? 'flex' : 'none';
            subgeomSection.style.display = activeTab === 'subgeometry' ? 'flex' : 'none';
        }
        logEl.querySelectorAll('.pcmc-main-tab-btn').forEach(btn => {
            const isActive = btn.getAttribute('value') === activeTab;
            btn.className = isActive
                ? 'pcmc-main-tab-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] h-6 py-0.5 font-bold text-black-300-alpha bg-black-600 border-none'
                : 'pcmc-main-tab-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] h-6 py-0.5 text-black-400-alpha bg-transparent hover:bg-black-50-alpha';
            if (btn.getAttribute('value') === 'bodies') btn.classList.add('!rounded-l');
            if (btn.getAttribute('value') === 'subgeometry') btn.classList.add('!rounded-r');
        });
    }

    function bindSegmentedScopeControl(controlEl) {
        const wrappers = controlEl.querySelectorAll('.group\\/wrapper');
        wrappers.forEach(wrap => {
            const btn = wrap.querySelector('button');
            wrap.onclick = () => {
                wrappers.forEach(w => {
                    const b = w.querySelector('button');
                    b.className = b.className
                        .replace(/bg-black-600|group-hover\/wrapper:bg-black-600|border-none|text-black-300-alpha/g, '')
                        .trim() + ' bg-transparent group-hover/wrapper:bg-black-50-alpha text-black-400-alpha';
                });
                btn.className = btn.className
                    .replace(/bg-transparent|group-hover\/wrapper:bg-black-50-alpha|text-black-400-alpha/g, '')
                    .trim() + ' bg-black-600 group-hover/wrapper:bg-black-600 border-none text-black-300-alpha';
                currentScope = btn.getAttribute('value') || 'all';
            };
        });
    }

    function bindListeners(logEl) {
        const cancelBtn = logEl.querySelector('.pcmc-cancel-button');
        const okBtn = logEl.querySelector('.pcmc-ok-button');
        if (cancelBtn) cancelBtn.onclick = () => closeWindow(true);
        if (okBtn) okBtn.onclick = () => closeWindow(false);

        const collapseBtn = logEl.querySelector('.pcmc-collapse-btn');
        const contentWrap = logEl.querySelector('.pcmc-content-wrap');
        if (collapseBtn && contentWrap) {
            collapseBtn.onclick = (e) => {
                e.stopPropagation();
                const isCollapsed = contentWrap.classList.toggle('hidden');
                const svg = collapseBtn.querySelector('svg');
                if (svg) svg.style.transform = isCollapsed ? 'rotate(180deg)' : 'rotate(0deg)';
            };
        }

        logEl.querySelectorAll('.pcmc-main-tab-btn').forEach(btn => {
            btn.onclick = (e) => { e.stopPropagation(); switchTab(logEl, btn.getAttribute('value')); };
        });
        logEl.querySelectorAll('.pcmc-unit-btn').forEach(btn => {
            btn.onclick = (e) => { e.stopPropagation(); updateUnit(logEl, btn.getAttribute('value')); };
        });
        logEl.querySelectorAll('.pcmc-scope-control').forEach(bindSegmentedScopeControl);
        logEl.querySelectorAll('input[type="text"]').forEach(inputEl => {
            if (window.PCMC_UI && typeof window.PCMC_UI.preventGlobalHotkeys === 'function') {
                window.PCMC_UI.preventGlobalHotkeys(inputEl);
            }
        });

        const actionBtn = logEl.querySelector('.pcmc-select-similar-btn');
        if (actionBtn) actionBtn.onclick = () => executeSelectSimilar(logEl);

        const stopBtn = logEl.querySelector('.pcmc-stop-btn');
        if (stopBtn) {
            stopBtn.onclick = (e) => {
                e.stopPropagation();
                if (currentAbortController) currentAbortController.abort(false);
            };
        }
    }

    function buildSwitchRow(id, labelKey, tooltipKey, checked = false) {
        const checkedAttr = checked ? ' checked' : '';
        return (
            `<label class="inline-flex items-center justify-between w-full cursor-pointer" title="${escapeHtml(t(tooltipKey))}">` +
            `<span class="text-xs text-black-300 font-medium">${escapeHtml(t(labelKey))}</span>` +
            `<input type="checkbox" id="${id}" class="sr-only peer"${checkedAttr} tabindex="-1">` +
            '<div class="relative w-8 h-4 rounded-full cursor-pointer bg-black-100-alpha peer-disabled:bg-black-50-alpha peer-disabled:cursor-not-allowed peer min-w-8 after:absolute after:start-[2px] after:top-[2px] after:h-3 after:w-3 after:rounded-full after:bg-white after:transition-transform after:content-[\'\'] peer-checked:bg-accent-600 peer-checked:after:translate-x-4 peer-checked:after:border-white peer-disabled:after:bg-black-600 rtl:peer-checked:after:-translate-x-4"></div>' +
            '</label>'
        );
    }

    function getWindowHtml() {
        const bodySwitches = [
            buildSwitchRow('pcmc-chk-topology', 'chk_topology', 'chk_topology_tt', true),
            buildSwitchRow('pcmc-chk-size', 'chk_size', 'chk_size_tt', false),
            buildSwitchRow('pcmc-chk-surf', 'chk_surf', 'chk_surf_tt', false),
            buildSwitchRow('pcmc-chk-facetypes', 'chk_facetypes', 'chk_facetypes_tt', false),
            buildSwitchRow('pcmc-chk-diameters', 'chk_diameters', 'chk_diameters_tt', false),
            buildSwitchRow('pcmc-chk-tangent', 'chk_tangent', 'chk_tangent_tt', false),
            buildSwitchRow('pcmc-chk-material', 'chk_material', 'chk_material_tt', false),
            buildSwitchRow('pcmc-chk-visible-only', 'chk_visible_only', 'chk_visible_only_tt', true)
        ].join('');

        const subSwitches = [
            buildSwitchRow('pcmc-chk-sub-type', 'chk_sub_type', 'chk_sub_type_tt', true),
            buildSwitchRow('pcmc-chk-sub-area', 'chk_sub_area', 'chk_sub_area_tt', false),
            buildSwitchRow('pcmc-chk-sub-length', 'chk_sub_length', 'chk_sub_length_tt', false),
            buildSwitchRow('pcmc-chk-sub-radius', 'chk_sub_radius', 'chk_sub_radius_tt', false),
            buildSwitchRow('pcmc-chk-sub-normal', 'chk_sub_normal', 'chk_sub_normal_tt', false),
            buildSwitchRow('pcmc-chk-sub-dir', 'chk_sub_dir', 'chk_sub_dir_tt', false),
            buildSwitchRow('pcmc-chk-sub-visible-only', 'chk_visible_only', 'chk_visible_only_tt', true)
        ].join('');

        return `
        <div class="max-h-[70vh] flex flex-col overflow-hidden">
            <div class="group rounded-lg bg-black-800-alpha p-2 contain-style transition-all w-command-dialog flex flex-col min-h-0">
                <div class="flex h-4 items-center justify-between rounded-lg bg-transparent text-black-500">
                    <span class="select-none text-overline text-black-400 line-clamp-1">
                        <div class="flex items-center">${escapeHtml(t('lbl_title'))}</div>
                    </span>
                    <span class="flex items-center gap-1">
                        <button tabindex="-1" class="pcmc-collapse-btn inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" style="transition: transform 75ms ease-in-out;">
                                <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                        </button>
                    </span>
                </div>
                <div class="pcmc-content-wrap flex min-h-0 flex-col transition-[max-height] ease-in-out max-h-[100vh] overflow-visible" style="transition-duration: 75ms;">
                    <div class="pt-2 text-black-400 flex flex-col min-h-0">
                        <div class="overflow-y-scroll overscroll-none -mr-[4px] custom-scrollbar">
                            <pcmc-select-similar-layout class="pcmc-command-dialog-root">
                                <div class="flex flex-col gap-2">
                                    <div class="flex bg-black-50-alpha rounded p-0 gap-0 w-full px-0 pcmc-mode-tabs mb-1">
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                            <button tabindex="-1" class="pcmc-main-tab-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] h-6 py-0.5 group !rounded-none px-0.5 !rounded-l bg-black-600 text-black-300-alpha font-bold" value="bodies"><span>${escapeHtml(t('tab_bodies'))}</span></button>
                                        </div>
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                            <button tabindex="-1" class="pcmc-main-tab-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] h-6 py-0.5 group !rounded-none px-0.5 !rounded-r text-black-400-alpha bg-transparent" value="subgeometry"><span>${escapeHtml(t('tab_subgeometry'))}</span></button>
                                        </div>
                                    </div>
                                    <div class="flex bg-black-50-alpha rounded p-0 gap-0 w-full px-0 pcmc-unit-control mb-1">
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0"><button tabindex="-1" class="pcmc-unit-btn" value="mm"><span>mm</span></button></div>
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0"><button tabindex="-1" class="pcmc-unit-btn" value="cm"><span>cm</span></button></div>
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0"><button tabindex="-1" class="pcmc-unit-btn" value="m"><span>m</span></button></div>
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0"><button tabindex="-1" class="pcmc-unit-btn" value="in"><span>in</span></button></div>
                                    </div>
                                    <div class="pcmc-source-stats bg-black-50-alpha rounded p-2 text-xs font-mono mb-1 flex flex-col gap-1 border border-black-100-alpha">
                                        <div class="text-overline text-black-400 font-sans pb-0.5">${escapeHtml(t('lbl_source_stats'))}</div>
                                        <div class="flex justify-between w-full"><span>${escapeHtml(t('lbl_stat_type'))}</span><span class="pcmc-stats-type text-black-300 font-bold">${escapeHtml(t('lbl_none'))}</span></div>
                                        <div class="flex justify-between w-full"><span class="text-black-400 font-sans">${escapeHtml(t('lbl_stat_topo'))}</span><span class="pcmc-stats-topo text-black-300 font-bold">0F / 0E / 0V</span></div>
                                        <div class="pcmc-stats-pills flex flex-wrap gap-1 mt-0.5"></div>
                                        <div class="flex flex-col w-full"><span class="text-black-400 font-sans">${escapeHtml(t('lbl_stat_size'))}</span><div class="pcmc-stats-size text-black-300">0</div></div>
                                    </div>
                                    <div class="pcmc-bodies-section flex flex-col gap-2 mb-1.5 mt-0.5">
                                        <div class="text-overline text-black-500 pb-0.5">${escapeHtml(t('lbl_match_criteria'))}</div>
                                        ${bodySwitches}
                                    </div>
                                    <div class="pcmc-subgeometry-section flex flex-col gap-2 mb-1.5 mt-0.5" style="display: none;">
                                        <div class="text-overline text-black-500 pb-0.5">${escapeHtml(t('lbl_match_criteria'))}</div>
                                        ${subSwitches}
                                    </div>
                                    <div class="flex flex-row gap-2 mb-1">
                                        <div class="flex flex-col flex-1">
                                            <div class="flex"><span class="flex flex-1 gap-1 items-center h-6 text-black-300"><span class="pcmc-tolerance-label">${escapeHtml(tFormat('lbl_tolerance', { unit: currentUnit }))}</span></span></div>
                                            <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                <input type="text" id="pcmc-tolerance-input" class="hover:bg-black-100-alpha bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full h-6 rounded" value="0.01">
                                            </div>
                                        </div>
                                        <div class="flex flex-col flex-1">
                                            <div class="flex"><span class="flex flex-1 gap-1 items-center h-6 text-black-300"><span>${escapeHtml(t('lbl_angle_tolerance'))}</span></span></div>
                                            <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                <input type="text" id="pcmc-angle-tolerance-input" class="hover:bg-black-100-alpha bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full h-6 rounded" value="2.0">
                                            </div>
                                        </div>
                                    </div>
                                    <div class="pcmc-scope-block flex flex-col mb-1" style="display: none;">
                                        <span class="text-black-400 text-overline pb-1">${escapeHtml(t('lbl_scope'))}</span>
                                        <div class="flex bg-black-50-alpha rounded p-0 gap-0 w-full px-0 pcmc-scope-control">
                                            <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                                <button tabindex="-1" class="pcmc-scope-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 !rounded-l bg-black-600 group-hover/wrapper:bg-black-600 border-none text-black-300-alpha" value="all"><span class="truncate">${escapeHtml(t('tab_scope_all'))}</span></button>
                                            </div>
                                            <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                                <button tabindex="-1" class="pcmc-scope-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 group-hover/wrapper:bg-black-50-alpha bg-transparent text-black-400-alpha h-6 py-0.5 group !rounded-none px-0.5 !rounded-r" value="selection"><span class="truncate">${escapeHtml(t('tab_scope_sel'))}</span></button>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="mt-2 w-full flex flex-col">
                                        <button tabindex="-1" type="button" class="pcmc-select-similar-btn flex w-full items-center justify-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha h-8 px-3 text-xs font-bold uppercase transition-all shadow-sm">${escapeHtml(t('btn_select_similar'))}</button>
                                        <button tabindex="-1" type="button" class="pcmc-stop-btn flex w-full items-center justify-center gap-2 rounded h-8 px-3 text-xs font-bold uppercase transition-all shadow-sm cursor-pointer" style="display: none; background: rgba(220, 38, 38, 0.35); color: #fecaca; border: 1px solid rgba(239, 68, 68, 0.5);">
                                            <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="3" width="10" height="10" rx="2"/></svg>
                                            <span>${escapeHtml(t('btn_stop'))}</span>
                                        </button>
                                    </div>
                                </div>
                            </pcmc-select-similar-layout>
                        </div>
                        <div class="h-px w-full bg-black-100-alpha my-2"></div>
                        <div class="flex gap-1 justify-between items-center">
                            <button tabindex="-1" class="pcmc-cancel-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto">
                                <div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">Esc</div>
                                <span>${escapeHtml(t('btn_cancel'))}</span>
                            </button>
                            <button tabindex="-1" class="pcmc-ok-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto">
                                <span>${escapeHtml(t('btn_ok'))}</span>
                                <div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">
                                    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M14 3v5a2 2 0 0 1-2 2H4.83l2.58 2.59L6 14l-5-5 5-5 1.41 1.41L4.83 8H12V3h2z"/>
                                    </svg>
                                </div>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
    }

    function openWindow() {
        if (mainWindowRef) return;
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        saveOriginalSelection(Bridge);
        selectedSourceId = null;
        sourceStats = null;
        currentScope = 'all';
        activeTab = 'bodies';

        const logEl = document.createElement('pcmc-select-similar-log');
        logEl.id = 'pcmc-select-similar-window';
        logEl.className = 'transition-all max-w-[480px] w-[480px] absolute bottom-standard left-[calc(theme(spacing.8)+2*theme(spacing.standard))] z-viewport-overlay';
        logEl.innerHTML = getWindowHtml();

        document.body.appendChild(logEl);
        mainWindowRef = logEl;

        bindListeners(logEl);
        window.addEventListener('keydown', handleGlobalKeyDown, true);
        syncUnitButtonsUi(logEl);
        switchTab(logEl, 'bodies', true);

        const sig = Bridge._editor?.signals?.selectionDelta || Bridge._editor?.signals?.selectionChanged;
        if (sig) try { sig.add(handleSelectionChanged); } catch (_) {}

        handleSelectionChanged();
    }

    function closeWindow(isCancel = false) {
        if (!mainWindowRef) return;
        if (currentAbortController) {
            try { currentAbortController.abort(true); } catch (_) {}
        }

        const Bridge = getEditorBridge(true);
        const sig = Bridge?._editor?.signals?.selectionDelta || Bridge?._editor?.signals?.selectionChanged;
        if (sig) try { sig.remove(handleSelectionChanged); } catch (_) {}

        mainWindowRef.remove();
        mainWindowRef = null;
        window.removeEventListener('keydown', handleGlobalKeyDown, true);

        if (isCancel && Bridge) restoreOriginalSelection(Bridge);
    }

    function handleGlobalKeyDown(e) {
        if (!mainWindowRef) return;
        const activeInWindow = document.activeElement && mainWindowRef.contains(document.activeElement);

        if (e.key === 'Escape') {
            if (isOperationActive() && currentAbortController && !currentAbortController.isCancelled) {
                e.preventDefault();
                e.stopPropagation();
                currentAbortController.abort(false);
                return;
            }
            if (activeInWindow && document.activeElement.tagName === 'INPUT') {
                e.preventDefault();
                e.stopPropagation();
                document.activeElement.blur();
                return;
            }
            closeWindow(true);
            return;
        }

        if (e.key === 'Enter' && !isOperationActive()) {
            if (activeInWindow && document.activeElement.tagName === 'INPUT') {
                e.preventDefault();
                e.stopPropagation();
                document.activeElement.blur();
                executeSelectSimilar(mainWindowRef);
                return;
            }
            if (!document.activeElement || document.activeElement === document.body || activeInWindow) {
                if (document.activeElement?.tagName === 'BUTTON') return;
                e.preventDefault();
                e.stopPropagation();
                closeWindow(false);
            }
        }
    }

    function toggleWindow() {
        if (mainWindowRef) { closeWindow(false); return; }
        openWindow();
    }

    function createToolbarButton() {
        let btn = document.getElementById('select-similar-button');
        const isExisting = !!btn;
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'select-similar-button';
            btn.className = 'pcmc-toolbar-button';
            btn.style.display = 'none';
        }
        btn.setAttribute('data-pcmc-panel-btn', 'true');
        btn.title = t('mod_title');
        btn.innerHTML = window.PCMC_IconManager
            ? window.PCMC_IconManager.getIcon('PCMC_SelectSimilar', null, MAIN_ICON_SVG)
            : MAIN_ICON_SVG;
        btn.onclick = (e) => {
            if (e) { e.stopPropagation(); e.preventDefault(); }
            toggleWindow();
        };
        if (!isExisting) document.body.appendChild(btn);
    }

    // =========================================================================
    // 14. PUBLIC MACRO / DIAGNOSTIC API
    // =========================================================================

    /**
     * Extracts a numeric geometric property from the current selection in currentUnit (used by Macros.js).
     * @param {string} [prop='auto'] - 'auto' | 'length' | 'radius' | 'diameter' | 'area' | 'volume' | 'size_x' | 'size_y' | 'size_z' | 'max_dim'
     * @returns {Promise<number|null>}
     */
    async function getSelectedGeometryProperty(prop = 'auto') {
        const Bridge = getEditorBridge(true);
        if (!Bridge) return null;
        const propName = typeof prop === 'string' && prop ? prop : 'auto';
        const selInfo = detectCurrentSelection(Bridge);
        if (!selInfo) return null;

        const item = Bridge.lookupItem(selInfo.bodyVersionId);
        if (!item?.model) return null;

        const u = currentUnit || 'mm';
        let val = null;

        if (selInfo.selectionType === 'edge') {
            const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(item.model) : [];
            const edge = edges.find(ed => String(ed.Id()) === String(selInfo.entityId)) || edges[0];
            const ep = await getEdgeProperties(Bridge, selInfo.bodyVersionId, edge, selInfo.entityId, selInfo.rawId);
            if (propName === 'auto') val = ep?.radius > 0 ? convertLength(ep.radius, u) : convertLength(ep?.perimM || 0, u);
            else if (propName === 'length') val = convertLength(ep?.perimM || 0, u);
            else if (propName === 'radius') val = convertLength(ep?.radius || 0, u);
            else if (propName === 'diameter') val = convertLength((ep?.radius || 0) * 2, u);
        } else if (selInfo.selectionType === 'face') {
            const faces = Bridge.safeGetFaces ? Bridge.safeGetFaces(item.model) : [];
            const face = faces.find(fc => String(fc.Id()) === String(selInfo.entityId)) || faces[0];
            const fp = await getFaceProperties(Bridge, selInfo.bodyVersionId, face, selInfo.entityId);
            if (propName === 'auto') val = fp?.radius > 0 ? convertLength(fp.radius, u) : convertArea(fp?.areaM2 || 0, u);
            else if (propName === 'area') val = convertArea(fp?.areaM2 || 0, u);
            else if (propName === 'length') val = convertLength(fp?.perimM || 0, u);
            else if (propName === 'radius') val = convertLength(fp?.radius || 0, u);
            else if (propName === 'diameter') val = convertLength((fp?.radius || 0) * 2, u);
        } else {
            const bp = await getBodyProperties(Bridge, selInfo.bodyVersionId, null, null, selInfo.rawId);
            if (propName === 'auto') val = bp?.volumeM3 > 0 ? convertVolume(bp.volumeM3, u) : convertArea(bp?.areaM2 || 0, u);
            else if (propName === 'volume') val = convertVolume(bp?.volumeM3 || 0, u);
            else if (propName === 'area') val = convertArea(bp?.areaM2 || 0, u);
            else if (propName === 'length') val = convertLength(bp?.perimM || 0, u);
        }

        if (propName.startsWith('size_') || propName === 'max_dim' || (val === null && propName === 'auto')) {
            const box = getBodyBoundingBox(Bridge, selInfo.bodyVersionId);
            if (box) {
                const sx = convertLength(Math.abs(box.max.x - box.min.x), u);
                const sy = convertLength(Math.abs(box.max.y - box.min.y), u);
                const sz = convertLength(Math.abs(box.max.z - box.min.z), u);
                if (propName === 'size_x') val = sx;
                else if (propName === 'size_y') val = sy;
                else if (propName === 'size_z') val = sz;
                else val = Math.max(sx, sy, sz);
            }
        }
        return val !== null && Number.isFinite(val) ? val : null;
    }

    /**
     * Returns the semantic type of the current selection ('nothing' | 'edge' | 'face' | 'solid' | 'sheet' | 'curve').
     * @returns {string}
     */
    function getCurrentSelectionType() {
        const Bridge = getEditorBridge(true);
        if (!Bridge) return 'nothing';
        const selInfo = detectCurrentSelection(Bridge);
        if (!selInfo) return 'nothing';
        if (selInfo.selectionType === 'edge' || selInfo.selectionType === 'face') return selInfo.selectionType;
        const item = Bridge.lookupItem(selInfo.bodyVersionId);
        if (!item?.model) return 'solid';
        const kind = getBodyModelType(item.model);
        return kind === 'wire' ? 'curve' : kind;
    }

    /**
     * Dumps detailed geometric properties of selected faces/edges to DevTools console for inspection.
     * @returns {Promise<Object|null>}
     */
    async function analyzeSelection() {
        const Bridge = getEditorBridge();
        if (!Bridge) return null;
        const selected = getSelectionObject(Bridge);
        if (!selected) { console.warn('[SelectSimilar Analysis] No active selection'); return null; }

        const report = { timestamp: new Date().toISOString(), faces: [], edges: [], commonTraits: {} };
        const fallbackVId = getVersionIdsFromSelection(selected, Bridge)[0] || detectCurrentSelection(Bridge)?.bodyVersionId || getAllVersionIds(Bridge)[0];

        console.group('%c[SelectSimilar FULL SELECTION ANALYSIS]', 'color: #00ffcc; font-size: 14px; font-weight: bold;');
        for (const faceRef of toArray(selected.faces)) {
            const fId = typeof faceRef.Id === 'function' ? faceRef.Id() : (faceRef.entityId ?? faceRef.id ?? faceRef);
            const vId = faceRef.bodyVersionId || fallbackVId;
            const item = Bridge.lookupItem(vId);
            const face = item?.model ? (Bridge.safeGetFaces(item.model).find(fc => String(fc.Id()) === String(fId)) || faceRef) : faceRef;
            const fp = await getFaceProperties(Bridge, vId, face, fId, { needNormal: true, needAxes: true });
            if (fp) report.faces.push({ entityId: fId, bodyVersionId: vId, surfaceType: fp.surfaceType, areaM2: fp.areaM2, perimM: fp.perimM, radius: fp.radius, normal: fp.normal, dirVector: fp.dirVector, extrusionAxis: fp.extrusionAxis });
        }
        for (const edgeRef of toArray(selected.edges)) {
            const eId = typeof edgeRef.Id === 'function' ? edgeRef.Id() : (edgeRef.entityId ?? edgeRef.id ?? edgeRef);
            const vId = edgeRef.bodyVersionId || fallbackVId;
            const item = Bridge.lookupItem(vId);
            const edge = item?.model ? (Bridge.safeGetEdges(item.model).find(ed => String(ed.Id()) === String(eId)) || edgeRef) : edgeRef;
            const ep = await getEdgeProperties(Bridge, vId, edge, eId, buildDetailsId('edge', vId, eId), { needTangent: true, needLength: true });
            if (ep) report.edges.push({ entityId: eId, bodyVersionId: vId, geometryType: ep.geometryType, perimM: ep.perimM, radius: ep.radius, tangent: ep.tangent });
        }

        if (report.faces.length > 1) {
            const axes = report.faces.map(f => f.extrusionAxis || f.dirVector).filter(Boolean);
            const normals = report.faces.map(f => f.normal).filter(Boolean);
            const axisDotProducts = [];
            let axisParallelism = true;
            for (let i = 0; i < axes.length; i++) {
                for (let j = i + 1; j < axes.length; j++) {
                    const dot = Math.abs(vecDot(axes[i], axes[j]));
                    axisDotProducts.push({ pair: `#${report.faces[i].entityId} vs #${report.faces[j].entityId}`, dot: dot.toFixed(6) });
                    if (dot < 0.90) axisParallelism = false;
                }
            }
            const normalDotProducts = [];
            for (let i = 0; i < normals.length; i++) {
                for (let j = i + 1; j < normals.length; j++) {
                    normalDotProducts.push({ pair: `#${report.faces[i].entityId} vs #${report.faces[j].entityId}`, dot: vecDot(normals[i], normals[j]).toFixed(6) });
                }
            }
            report.commonTraits = {
                faceCount: report.faces.length,
                allShareSameBody: report.faces.every(f => String(f.bodyVersionId) === String(report.faces[0].bodyVersionId)),
                axisParallelism,
                axisDotProducts,
                normalDotProducts
            };
        }

        console.log(JSON.stringify(report, null, 2));
        if (report.faces.length > 0) console.table(report.faces);
        console.groupEnd();
        return report;
    }

    // =========================================================================
    // 15. COMMAND REGISTRATION, LIFECYCLE & HOT-RELOAD CLEANUP
    // =========================================================================

    function registerCommands() {
        const cmds = window.PCMC_Commands;
        if (!cmds || typeof cmds.registerCustomCommand !== 'function') return;

        cmds.registerCustomCommand(COMMAND_ID, () => toggleWindow(), { title: t('mod_title'), icon: MAIN_ICON_SVG, type: 'ui' });
        cmds.registerCustomCommand(COMMAND_ID_TOPOLOGY, () => selectSimilarQuick('topology'), { title: t('cmd_topology'), icon: TOPOLOGY_ICON_SVG });
        cmds.registerCustomCommand(COMMAND_ID_SIZE, () => selectSimilarQuick('size'), { title: t('cmd_size'), icon: SIZE_ICON_SVG });
        cmds.registerCustomCommand(COMMAND_ID_NORMAL, () => selectSimilarQuick('normal'), { title: t('cmd_normal'), icon: NORMAL_ICON_SVG });
        cmds.registerCustomCommand(COMMAND_ID_DIR, () => selectSimilarQuick('dir'), { title: t('cmd_dir'), icon: DIR_ICON_SVG });
        cmds.registerCustomCommand(COMMAND_ID_FILL, () => executeFillSelection(), { title: t('cmd_fill_selection'), icon: FILL_ICON_SVG });
        cmds.registerCustomCommand(COMMAND_ID_INTERSECTING, () => executeSelectIntersecting(), { title: t('cmd_intersecting'), icon: INTERSECTING_ICON_SVG });
        cmds.registerCustomCommand(COMMAND_ID_ALL_INTERSECTIONS, () => executeSelectAllIntersections(), { title: t('cmd_all_intersections'), icon: ALL_INTERSECTIONS_ICON_SVG });
    }

    function cleanup() {
        if (currentAbortController) {
            try { currentAbortController.abort(true); } catch (_) {}
        }
        closeWindow(false);
        clearGeometryCache();
        if (coreReadyHandler) {
            window.removeEventListener('pcmc:core-ready', coreReadyHandler);
            coreReadyHandler = null;
        }
    }

    function initialize() {
        loadTranslations();
        registerIcons();
        createToolbarButton();
        registerCommands();

        if (!window.PCMC_Commands || !window.PCMC_IconManager) {
            coreReadyHandler = () => {
                registerIcons();
                createToolbarButton();
                registerCommands();
                window.removeEventListener('pcmc:core-ready', coreReadyHandler);
                coreReadyHandler = null;
            };
            window.addEventListener('pcmc:core-ready', coreReadyHandler);
        }

        window.__pcmc_select_similar_cleanup = cleanup;
        window.PCMC_SelectSimilar = {
            version: MOD_VERSION,
            selectSimilarQuick,
            executeSelectSimilar,
            executeFillSelection,
            toggleFillSelectionInvert,
            executeSelectIntersecting,
            executeSelectAllIntersections,
            getSelectedGeometryProperty,
            getCurrentSelectionType,
            analyzeSelection,
            getOperationStatus,
            isOperationActive,
            OperationStatus
        };
        window.PCMC_ANALYZE = analyzeSelection;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize, { once: true });
    } else {
        initialize();
    }
})();
