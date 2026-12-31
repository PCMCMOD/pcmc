/**
 * @data-map PCMC_RandomDeselect Storage Architecture
 * - Logs: Mods_data/Mods_logs/PCMC_RandomDeselect_debug.log (debug telemetry log)
 */

;(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const fs = api.fs;
    const path = api.path;

    const MOD_ID = 'pcmc_random_deselect';
    const VERSION = '1.0.1';
    const COMMAND_ID = 'command:pcmc-mod:random-deselect';
    const BTN_ID = 'pcmc-random-deselect-button';
    const TOOL_ICON = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" fill="currentColor" fill-opacity="0.25"/>
  <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/>
  <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/>
  <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" fill="currentColor" fill-opacity="0.25"/>
  <line x1="15.5" y1="6.75" x2="19" y2="6.75" stroke-width="2"/>
  <line x1="5" y1="17.25" x2="8.5" y2="17.25" stroke-width="2"/>
  <circle cx="6.75" cy="6.75" r="1.2" fill="currentColor"/>
  <circle cx="17.25" cy="17.25" r="1.2" fill="currentColor"/>
</svg>`;
    const HEADER_ICON = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" fill="currentColor" fill-opacity="0.25"/>
  <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/>
  <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/>
  <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" fill="currentColor" fill-opacity="0.25"/>
</svg>`;
    const REROLL_ICON = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="4" y="4" width="16" height="16" rx="3"/>
  <circle cx="9" cy="9" r="1" fill="currentColor"/>
  <circle cx="15" cy="15" r="1" fill="currentColor"/>
  <circle cx="12" cy="12" r="1" fill="currentColor"/>
</svg>`;
    const WINDOW_ID = 'pcmc-random-deselect-window';
    const joinPath = (...parts) => (path && typeof path.join === 'function') ? path.join(...parts) : parts.filter(Boolean).join('/');
    const LOG_DIR = api.env?.logs || (api.env?.data ? joinPath(api.env.data, 'Mods_logs') : __dirname);
    const LOG_FILE_PATH = joinPath(LOG_DIR, 'PCMC_RandomDeselect_debug.log');

    const langData = {
        en: {
            mod_title: 'Random Deselect',
            lbl_title: 'Random / Checker Deselect',
            tab_random: 'Random',
            tab_checker: 'Checker',
            lbl_mode: 'Operation Mode',
            opt_deselect: 'Deselect',
            opt_select: 'Keep',
            lbl_distribution: 'Distribution',
            opt_dist_uniform: 'Uniform',
            opt_dist_noise: 'Noise (Clusters)',
            lbl_noise_scale: 'Noise Scale',
            lbl_unit_type: 'Method',
            opt_percent: 'Percent',
            opt_count: 'Count',
            opt_range: 'Range',
            lbl_percent: 'Deselect Amount (%)',
            lbl_count: 'Count',
            lbl_min_max: 'Range (Min - Max)',
            ph_min: 'Min',
            ph_max: 'Max',
            lbl_checker_type: 'Pattern Type',
            opt_grid_2d: 'Grid',
            opt_linear_1d: 'Sequence',
            lbl_step: 'Step',
            lbl_offset: 'Offset',
            lbl_cell_size: 'Cell Size',
            lbl_seed: 'Seed',
            btn_reroll: 'Reroll',
            lbl_stats: 'Selected: {current} / {original} (Excluded: {removed})',
            lbl_empty_sel: 'No elements selected in viewport',
            btn_cancel: 'Cancel',
            btn_ok: 'Apply'
        },
        ru: {
            mod_title: 'Случайное снятие выделения',
            lbl_title: 'Случайное / Шахматное снятие',
            tab_random: 'Случайно',
            tab_checker: 'Шахматный',
            lbl_mode: 'Режим операции',
            opt_deselect: 'Снять',
            opt_select: 'Оставить',
            lbl_distribution: 'Распределение',
            opt_dist_uniform: 'Равномерно',
            opt_dist_noise: 'Шум (Пятна)',
            lbl_noise_scale: 'Масштаб шума',
            lbl_unit_type: 'Способ задания',
            opt_percent: 'Процент',
            opt_count: 'Количество',
            opt_range: 'Диапазон',
            lbl_percent: 'Процент снятия (%)',
            lbl_count: 'Количество',
            lbl_min_max: 'Диапазон (Мин - Макс)',
            ph_min: 'Мин',
            ph_max: 'Макс',
            lbl_checker_type: 'Тип паттерна',
            opt_grid_2d: 'Сетка',
            opt_linear_1d: 'Список',
            lbl_step: 'Шаг',
            lbl_offset: 'Смещение',
            lbl_cell_size: 'Размер ячейки',
            lbl_seed: 'Зерно',
            btn_reroll: 'Перемешать',
            lbl_stats: 'Выделено: {current} / {original} (Исключено: {removed})',
            lbl_empty_sel: 'В сцене ничего не выбрано',
            btn_cancel: 'Отмена',
            btn_ok: 'Применить'
        }
    };

    let currentLang = 'en';

    /**
     * Loads system language and translations.
     * @returns {void}
     */
    function loadTranslations() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const bootLang = localStorage.getItem('pls_boot_lang');
        currentLang = (typeof bootLang === 'string') ? bootLang : sysLang;
        if (!langData[currentLang]) currentLang = 'en';
    }

    /**
     * Translates key with optional parameters.
     * @param {string} key
     * @param {Record<string, any>} [params]
     * @returns {string}
     */
    function t(key, params = null) {
        let str = langData[currentLang]?.[key] || langData.en[key] || key;
        if (params) {
            for (const [k, v] of Object.entries(params)) {
                str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
            }
        }
        return str;
    }

    /* ── Logging Subsystem ── */

    const DEBUG_LOGGING = false;

    /**
     * Initializes or rotates the debug log file.
     * @returns {void}
     */
    function initLogFile() {
        if (!DEBUG_LOGGING) return;
        try {
            const header = `=== PCMC Random Deselect Debug Log [Started ${new Date().toISOString()}] ===\n`;
            fs.writeFileSync(LOG_FILE_PATH, header, 'utf-8');
        } catch (e) {
            console.error('[RandomDeselect] Failed to initialize log file:', e);
        }
    }

    /**
     * Appends an event to both the disk log file and DevTools console.
     * @param {string} level - 'INFO' | 'WARN' | 'ERROR' | 'DEBUG'
     * @param {string} event - Short event tag
     * @param {Record<string, any>} [payload] - Optional details payload
     * @returns {void}
     */
    function logDebug(level, event, payload = null) {
        if (!DEBUG_LOGGING && level !== 'ERROR') return;
        const timestamp = new Date().toISOString().slice(11, 23);
        const payloadStr = payload ? ' ' + JSON.stringify(payload) : '';
        const line = `[${timestamp}] [${level}] [${event}]${payloadStr}\n`;

        try {
            fs.appendFileSync(LOG_FILE_PATH, line, 'utf-8');
        } catch (e) {}

        const color = level === 'ERROR' ? '#ef4444' : (level === 'WARN' ? '#f59e0b' : '#a855f7');
        console.log(`%c[PCMC] [RandomDeselect] [${event}]`, `color: ${color}; font-weight: bold;`, payload || '');
    }

    /* ── PRNG & 3D Simplex Noise ── */

    /**
     * Creates a deterministic PRNG based on seed.
     * @param {number} seed
     * @returns {() => number}
     */
    function createPRNG(seed) {
        let s = seed >>> 0;
        return function () {
            s = (s + 0x6D2B79F5) >>> 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /**
     * Creates a deterministic 3D Simplex Noise generator based on seed.
     * @param {number} seed
     * @returns {(x: number, y: number, z: number) => number}
     */
    function create3DNoise(seed) {
        const p = new Uint8Array(512);
        const rng = createPRNG(seed);
        const perm = Array.from({ length: 256 }, (_, i) => i);
        for (let i = 255; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
        }
        for (let i = 0; i < 512; i++) p[i] = perm[i & 255];

        const F3 = 1.0 / 3.0, G3 = 1.0 / 6.0;
        const grad3 = [
            [1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],
            [1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],
            [0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]
        ];

        return function (x, y, z) {
            const s = (x + y + z) * F3;
            const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
            const t = (i + j + k) * G3;
            const X0 = i - t, Y0 = j - t, Z0 = k - t;
            const x0 = x - X0, y0 = y - Y0, z0 = z - Z0;

            let i1, j1, k1, i2, j2, k2;
            if (x0 >= y0) {
                if (y0 >= z0) { i1=1; j1=0; k1=0; i2=1; j2=1; k2=0; }
                else if (x0 >= z0) { i1=1; j1=0; k1=0; i2=1; j2=0; k2=1; }
                else { i1=0; j1=0; k1=1; i2=1; j2=0; k2=1; }
            } else {
                if (y0 < z0) { i1=0; j1=0; k1=1; i2=0; j2=1; k2=1; }
                else if (x0 < z0) { i1=0; j1=1; k1=0; i2=0; j2=1; k2=1; }
                else { i1=0; j1=1; k1=0; i2=1; j2=1; k2=0; }
            }

            const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
            const x2 = x0 - i2 + 2.0 * G3, y2 = y0 - j2 + 2.0 * G3, z2 = z0 - k2 + 2.0 * G3;
            const x3 = x0 - 1.0 + 3.0 * G3, y3 = y0 - 1.0 + 3.0 * G3, z3 = z0 - 1.0 + 3.0 * G3;

            const ii = i & 255, jj = j & 255, kk = k & 255;
            let n0 = 0, n1 = 0, n2 = 0, n3 = 0;

            let t0 = 0.6 - x0*x0 - y0*y0 - z0*z0;
            if (t0 > 0) {
                t0 *= t0;
                const gi0 = p[ii + p[jj + p[kk]]] % 12;
                n0 = t0 * t0 * (grad3[gi0][0]*x0 + grad3[gi0][1]*y0 + grad3[gi0][2]*z0);
            }
            let t1 = 0.6 - x1*x1 - y1*y1 - z1*z1;
            if (t1 > 0) {
                t1 *= t1;
                const gi1 = p[ii + i1 + p[jj + j1 + p[kk + k1]]] % 12;
                n1 = t1 * t1 * (grad3[gi1][0]*x1 + grad3[gi1][1]*y1 + grad3[gi1][2]*z1);
            }
            let t2 = 0.6 - x2*x2 - y2*y2 - z2*z2;
            if (t2 > 0) {
                t2 *= t2;
                const gi2 = p[ii + i2 + p[jj + j2 + p[kk + k2]]] % 12;
                n2 = t2 * t2 * (grad3[gi2][0]*x2 + grad3[gi2][1]*y2 + grad3[gi2][2]*z2);
            }
            let t3 = 0.6 - x3*x3 - y3*y3 - z3*z3;
            if (t3 > 0) {
                t3 *= t3;
                const gi3 = p[ii + 1 + p[jj + 1 + p[kk + 1]]] % 12;
                n3 = t3 * t3 * (grad3[gi3][0]*x3 + grad3[gi3][1]*y3 + grad3[gi3][2]*z3);
            }

            return 32.0 * (n0 + n1 + n2 + n3);
        };
    }

    /* ── Proven CAD Geometry Sampling Engine ── */

    /**
     * Universal 3D vector parser supporting Arrays, Plain Objects, and C++ Parasolid Methods (.x(), .y(), .z()).
     * @param {any} v
     * @returns {{x: number, y: number, z: number}|null}
     */
    function parseVector3(v) {
        if (!v) return null;
        if (Array.isArray(v) && v.length >= 3) {
            const x = Number(v[0]), y = Number(v[1]), z = Number(v[2]);
            return (!isNaN(x) && !isNaN(y) && !isNaN(z)) ? { x, y, z } : null;
        }
        if (typeof v === 'object') {
            const getNum = (obj, fnNames, propNames) => {
                for (const fn of fnNames) {
                    if (typeof obj[fn] === 'function') {
                        try {
                            const res = obj[fn]();
                            if (typeof res === 'number' && !isNaN(res)) return res;
                        } catch (e) {}
                    }
                }
                for (const prop of propNames) {
                    if (obj[prop] !== undefined && typeof obj[prop] === 'number' && !isNaN(obj[prop])) {
                        return obj[prop];
                    }
                }
                return null;
            };

            const x = getNum(v, ['x', 'X', 'GetX', 'getX'], ['x', 'X', '0']);
            const y = getNum(v, ['y', 'Y', 'GetY', 'getY'], ['y', 'Y', '1']);
            const z = getNum(v, ['z', 'Z', 'GetZ', 'getZ'], ['z', 'Z', '2']);

            if (x !== null && y !== null && z !== null) {
                return { x, y, z };
            }
        }
        return null;
    }

    /**
     * Converts PK-collection or iterable to standard JavaScript Array.
     * @param {any} collection
     * @returns {Array<any>}
     */
    function toJSArray(collection) {
        if (!collection) return [];
        if (Array.isArray(collection)) return collection;
        const arr = [];
        try {
            const size = typeof collection.Size === 'function' ? collection.Size() : (typeof collection.length === 'number' ? collection.length : 0);
            for (let i = 0; i < size; i++) {
                if (typeof collection.Get === 'function') arr.push(collection.Get(i));
                else if (collection[i] !== undefined) arr.push(collection[i]);
            }
        } catch (e) {}
        return arr;
    }

    /**
     * Safely retrieves all faces of a CAD model.
     * @param {any} model
     * @param {any} Bridge
     * @returns {Array<any>}
     */
    function safeGetFaces(model, Bridge) {
        if (!model) return [];
        if (Bridge?.safeGetFaces) return Bridge.safeGetFaces(model);
        try {
            const raw = typeof model.GetFaces === 'function' ? model.GetFaces() : null;
            return toJSArray((raw && typeof raw.GetFaces === 'function') ? raw.GetFaces() : raw);
        } catch (e) { return []; }
    }

    /**
     * Safely retrieves all edges of a CAD model.
     * @param {any} model
     * @param {any} Bridge
     * @returns {Array<any>}
     */
    function safeGetEdges(model, Bridge) {
        if (!model) return [];
        if (Bridge?.safeGetEdges) return Bridge.safeGetEdges(model);
        try {
            const raw = typeof model.GetEdges === 'function' ? model.GetEdges() : null;
            return toJSArray((raw && typeof raw.GetEdges === 'function') ? raw.GetEdges() : raw);
        } catch (e) { return []; }
    }

    /**
     * Safely retrieves all vertices of a CAD model.
     * @param {any} model
     * @param {any} Bridge
     * @returns {Array<any>}
     */
    function safeGetVertices(model, Bridge) {
        if (!model) return [];
        if (Bridge?.safeGetVertices) return Bridge.safeGetVertices(model);
        try {
            const raw = typeof model.GetVertices === 'function' ? model.GetVertices() : null;
            return toJSArray((raw && typeof raw.GetVertices === 'function') ? raw.GetVertices() : raw);
        } catch (e) { return []; }
    }

    /**
     * Samples representative 3D points for a vertex entity.
     * @param {any} vertex
     * @returns {Array<{x: number, y: number, z: number}>}
     */
    function sampleVertexPoints(vertex) {
        if (!vertex) return [];
        try {
            if (typeof vertex.GetPoint === 'function') {
                const pt = parseVector3(vertex.GetPoint());
                if (pt) return [pt];
            }
            if (typeof vertex.Point === 'function') {
                const pt = parseVector3(vertex.Point());
                if (pt) return [pt];
            }
            if (typeof vertex.GetBox === 'function') {
                const b = vertex.GetBox();
                const pt = parseVector3(b?.min || b?.lower || b?.[0]);
                if (pt) return [pt];
            }
            if (vertex.position && typeof vertex.position === 'object') {
                const pt = parseVector3(vertex.position);
                if (pt) return [pt];
            }
            const direct = parseVector3(vertex);
            if (direct) return [direct];
        } catch (e) {}
        return [];
    }

    /**
     * Samples start, middle, end 3D points and bounding box along an edge.
     * @param {any} edge
     * @returns {Array<{x: number, y: number, z: number}>}
     */
    function sampleEdgePoints(edge) {
        const pts = [];
        if (!edge) return pts;

        try {
            if (typeof edge.GetBox === 'function') {
                const b = edge.GetBox();
                const p1 = parseVector3(b?.min || b?.lower || b?.[0]);
                const p2 = parseVector3(b?.max || b?.upper || b?.[1]);
                if (p1 && p2) {
                    pts.push({ x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5, z: (p1.z + p2.z) * 0.5 });
                }
            }
            if (typeof edge.EvalPoint === 'function') {
                const pMid = parseVector3(edge.EvalPoint(0.5));
                if (pMid) pts.push(pMid);
            }
            if (typeof edge.GetPoint === 'function') {
                try {
                    const p = parseVector3(edge.GetPoint(0.5));
                    if (p) pts.push(p);
                } catch (e) {}
            }
        } catch (e) {}
        return pts;
    }

    /**
     * Samples center surface point and perimeter points for a face entity.
     * @param {any} face
     * @param {any} Bridge
     * @returns {Array<{x: number, y: number, z: number}>}
     */
    function sampleFacePoints(face, Bridge) {
        const pts = [];
        if (!face) return pts;

        try {
            if (typeof face.FindMidpoint === 'function') {
                const mid = face.FindMidpoint();
                const p = parseVector3(mid?.position || mid);
                if (p) pts.push(p);
            }
            if (typeof face.EvalPoint === 'function') {
                const center = parseVector3(face.EvalPoint(0.5, 0.5));
                if (center) pts.push(center);
            }
            if (typeof face.GetBox === 'function') {
                const b = face.GetBox();
                const p1 = parseVector3(b?.min || b?.lower || b?.[0]);
                const p2 = parseVector3(b?.max || b?.upper || b?.[1]);
                if (p1 && p2) {
                    pts.push({ x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5, z: (p1.z + p2.z) * 0.5 });
                }
            }
        } catch (e) {}
        return pts;
    }

    /**
     * Multi-tier sampling for Body / Solid / Sheet / Wire.
     * @param {any} item
     * @param {any} model
     * @param {any} Bridge
     * @returns {Array<{x: number, y: number, z: number}>}
     */
    function sampleBodyPoints(item, model, Bridge) {
        const pts = [];
        const m = model || item?.model;

        // 1. Parasolid Bounding Box
        try {
            let box = null;
            if (m && typeof m.GetBox === 'function') box = m.GetBox();
            else if (item && typeof item.GetBox === 'function') box = item.GetBox();

            if (box) {
                if (Array.isArray(box) && box.length >= 6 && typeof box[0] === 'number') {
                    const cx = (Number(box[0]) + Number(box[3])) * 0.5;
                    const cy = (Number(box[1]) + Number(box[4])) * 0.5;
                    const cz = (Number(box[2]) + Number(box[5])) * 0.5;
                    return [{ x: cx, y: cy, z: cz }];
                }
                const p1 = parseVector3(box.min || box.lower || box.minPoint || box[0]);
                const p2 = parseVector3(box.max || box.upper || box.maxPoint || box[1]);
                if (p1 && p2) {
                    pts.push({ x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5, z: (p1.z + p2.z) * 0.5 });
                    return pts;
                }
            }
        } catch (e) {}

        // 2. Sample from Parasolid Faces
        try {
            if (m) {
                const faces = safeGetFaces(m, Bridge);
                if (faces.length > 0) {
                    for (let i = 0; i < Math.min(faces.length, 6); i++) {
                        const fPts = sampleFacePoints(faces[i], Bridge);
                        if (fPts.length > 0) pts.push(fPts[0]);
                    }
                    if (pts.length > 0) return pts;
                }
            }
        } catch (e) {}

        // 3. Sample from Parasolid Vertices & Edges
        try {
            if (m) {
                const verts = safeGetVertices(m, Bridge);
                if (verts.length > 0) {
                    for (let i = 0; i < Math.min(verts.length, 8); i++) {
                        const p = sampleVertexPoints(verts[i]);
                        if (p.length > 0) pts.push(p[0]);
                    }
                    if (pts.length > 0) return pts;
                }

                const edges = safeGetEdges(m, Bridge);
                if (edges.length > 0) {
                    for (let i = 0; i < Math.min(edges.length, 6); i++) {
                        const p = sampleEdgePoints(edges[i]);
                        if (p.length > 0) pts.push(p[0]);
                    }
                    if (pts.length > 0) return pts;
                }
            }
        } catch (e) {}

        // 4. Sample from Three.js child meshes with matrixWorld
        try {
            const view = item?.view || item;
            if (view) {
                let minX = Infinity, minY = Infinity, minZ = Infinity;
                let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
                let found = false;

                const scanObj = (child) => {
                    if (child.geometry) {
                        const posAttr = child.geometry.attributes?.position;
                        if (posAttr && posAttr.count > 0) {
                            const el = child.matrixWorld?.elements;
                            for (let i = 0; i < Math.min(posAttr.count, 20); i++) {
                                let px = posAttr.getX(i);
                                let py = posAttr.getY(i);
                                let pz = posAttr.getZ(i);
                                if (el) {
                                    const wx = px * el[0] + py * el[4] + pz * el[8] + el[12];
                                    const wy = px * el[1] + py * el[5] + pz * el[9] + el[13];
                                    const wz = px * el[2] + py * el[6] + pz * el[10] + el[14];
                                    px = wx; py = wy; pz = wz;
                                }
                                minX = Math.min(minX, px); minY = Math.min(minY, py); minZ = Math.min(minZ, pz);
                                maxX = Math.max(maxX, px); maxY = Math.max(maxY, py); maxZ = Math.max(maxZ, pz);
                                found = true;
                            }
                        }
                    }
                };

                if (typeof view.traverse === 'function') view.traverse(scanObj);
                if (view._lods) {
                    const lodsArr = Array.isArray(view._lods) ? view._lods : (view._lods.children || []);
                    lodsArr.forEach(l => { if (typeof l?.traverse === 'function') l.traverse(scanObj); });
                }

                if (found && isFinite(minX) && isFinite(maxX)) {
                    pts.push({ x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5, z: (minZ + maxZ) * 0.5 });
                    return pts;
                }

                if (view.position && (view.position.x !== 0 || view.position.y !== 0 || view.position.z !== 0)) {
                    const parsedPos = parseVector3(view.position);
                    if (parsedPos) {
                        pts.push(parsedPos);
                        return pts;
                    }
                }
            }
        } catch (e) {}

        return pts;
    }

    /* ── State & Config ── */

    const state = {
        isOpen: false,
        mainWindowRef: null,
        overlapObserver: null,
        originalSnapshot: null,
        items: [],
        config: {
            tab: 'random', // 'random' | 'checker'
            action: 'deselect', // 'deselect' | 'keep'
            distribution: 'uniform', // 'uniform' | 'noise'
            noiseScale: 20, // 1..100 (smooth progressive curve)
            method: 'percent', // 'percent' | 'count' | 'range'
            percent: 15,
            count: 10,
            rangeMin: 5,
            rangeMax: 15,
            checkerType: 'grid', // 'grid' (2D/3D Checkerboard) | 'linear' (1D list)
            cellSize: 1, // Grid block cell size (1 = 1-by-1 individual objects, >1 = multi-item blocks)
            step: 2,
            offset: 0,
            seed: 12345
        }
    };

    /* ── Selection Snapshot & Restore ── */

    /**
     * Copies a Set-like collection into a new Set safely.
     * @param {any} col
     * @returns {Set<any>}
     */
    function cloneSet(col) {
        return col ? new Set(col) : new Set();
    }

    /**
     * Resolves a body item's selection type from existing selection sets, rawId prefix, or view class.
     * @param {any} view
     * @param {string} rawId
     * @param {any} snapshot
     * @returns {'solid'|'sheet'|'curve'}
     */
    function resolveBodyType(view, rawId, snapshot) {
        if (view && snapshot.sheets.has(view)) return 'sheet';
        if (view && snapshot.curves.has(view)) return 'curve';
        if (view && snapshot.solids.has(view)) return 'solid';
        const prefix = String(rawId || '').split(':')[0].toLowerCase();
        if (prefix.includes('sheet')) return 'sheet';
        if (prefix.includes('curve') || prefix.includes('wire')) return 'curve';
        const ctorName = view?.constructor?.name || '';
        if (ctorName === 'Sheet') return 'sheet';
        if (ctorName === 'Curve' || ctorName === 'Wire') return 'curve';
        return 'solid';
    }

    /**
     * Picks an adder function by existence rather than return value, avoiding double-add when addSolid returns undefined.
     * @param {any} selected
     * @param {Function|undefined} specific
     * @param {any} owner
     * @returns {((v: any) => void)|null}
     */
    function pickAdder(selected, specific, owner) {
        if (typeof specific === 'function') return specific.bind(owner);
        if (typeof selected?.add === 'function') return selected.add.bind(selected);
        return null;
    }

    /**
     * Adds a single typed item to Plasticity's selection object without double-adding.
     * @param {any} selected
     * @param {any} item
     * @returns {void}
     */
    function addTypedItem(selected, item) {
        const v = item?.view;
        if (!v) return;
        let adder = null;
        if (item.type === 'solid') adder = pickAdder(selected, selected.addSolid, selected);
        else if (item.type === 'sheet') adder = pickAdder(selected, selected.addSheet, selected);
        else if (item.type === 'curve') adder = pickAdder(selected, selected.addCurve, selected);
        else if (item.type === 'face') adder = pickAdder(selected, selected.faces?.add, selected.faces);
        else if (item.type === 'edge') adder = pickAdder(selected, selected.edges?.add, selected.edges);
        else if (item.type === 'vertex') adder = pickAdder(selected, selected.vertices?.add, selected.vertices);
        else if (typeof selected.add === 'function') adder = selected.add.bind(selected);
        if (adder) adder(v);
    }

    /**
     * Adds an id into a mutable Set-like collection if supported (ignores read-only getters).
     * @param {any} target
     * @param {any} value
     * @returns {void}
     */
    function safeSetAdd(target, value) {
        if (!target || typeof target.add !== 'function' || value === undefined || value === null) return;
        try { target.add(value); } catch (e) {}
    }

    /**
     * Backfills exact original raw id strings into selected.ids if the native adder did not populate it.
     * Avoids guessing value types for solidIds/sheetIds/curveIds.
     * @param {any} selected
     * @param {Array<any>} items
     * @returns {void}
     */
    function syncSelectedIds(selected, items) {
        if (!selected?.ids || typeof selected.ids.add !== 'function') return;
        if (items.length === 0 || selected.ids.size > 0) return;
        for (let i = 0; i < items.length; i++) {
            const rawId = items[i].id;
            if (typeof rawId === 'string' && rawId.includes(':')) {
                safeSetAdd(selected.ids, rawId);
            }
        }
    }

    /**
     * Restores raw id Sets captured before previewing.
     * @param {any} selected
     * @param {any} snap
     * @returns {void}
     */
    function restoreRawIdSets(selected, snap) {
        const pairs = [
            [selected.ids, snap.selectedIds],
            [selected.solidIds, snap.solidIds],
            [selected.sheetIds, snap.sheetIds],
            [selected.curveIds, snap.curveIds],
            [selected.faceIds, snap.faceIds],
            [selected.edgeIds, snap.edgeIds],
            [selected.vertexIds, snap.vertexIds]
        ];
        for (const [target, values] of pairs) {
            if (!values || !target || typeof target.add !== 'function') continue;
            values.forEach(val => safeSetAdd(target, val));
        }
    }

    let nativeCommitTimer = null;

    /**
     * Cancels any pending debounced native selection commit.
     * @returns {void}
     */
    function cancelNativeSelectionCommit() {
        if (nativeCommitTimer !== null) {
            clearTimeout(nativeCommitTimer);
            nativeCommitTimer = null;
        }
    }

    /**
     * Commits programmatic selection into Plasticity's Outliner, Inspector, and command state.
     * A synthetic Shift-pointer tap is required because signal dispatch alone leaves Plasticity's internal selection cache stale.
     * @returns {void}
     */
    function commitNativeSelection() {
        cancelNativeSelectionCommit();
        const canvas = document.querySelector('canvas') || document.getElementById('viewport-canvas');
        if (!canvas || typeof PointerEvent !== 'function') return;

        const rect = canvas.getBoundingClientRect();
        const baseInit = {
            bubbles: true,
            cancelable: true,
            composed: true,
            shiftKey: true,
            clientX: rect.left + 5,
            clientY: rect.top + 5,
            button: 0,
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true
        };

        try {
            canvas.dispatchEvent(new PointerEvent('pointerdown', { ...baseInit, buttons: 1 }));
            canvas.dispatchEvent(new PointerEvent('pointerup', { ...baseInit, buttons: 0 }));
        } catch (e) {}
    }

    /**
     * Schedules a single debounced native selection commit after rapid slider updates settle.
     * @returns {void}
     */
    function scheduleNativeSelectionCommit() {
        cancelNativeSelectionCommit();
        nativeCommitTimer = setTimeout(() => {
            nativeCommitTimer = null;
            commitNativeSelection();
        }, 24);
    }

    /**
     * Dispatches Plasticity selection signals and requests a viewport redraw.
     * @param {any} editor
     * @param {any} Bridge
     * @returns {void}
     */
    function notifySelectionUpdated(editor, Bridge) {
        editor.signals?.selectionChanged?.dispatch?.();
        editor.signals?.selectionDelta?.dispatch?.();
        const vp = Bridge?.getViewport ? Bridge.getViewport() : null;
        if (vp) vp.needsRender = true;
    }

    /**
     * Parses a numeric versionId from a raw Plasticity selection id string.
     * @param {any} rawId
     * @returns {number}
     */
    function parseVersionId(rawId) {
        const parts = String(rawId).split(':');
        return parts.length > 1 ? parseInt(parts[1], 10) : parseInt(rawId, 10);
    }

    /**
     * Checks whether a versionId is a valid integer (including 0).
     * @param {any} vId
     * @returns {boolean}
     */
    function isValidVersionId(vId) {
        return typeof vId === 'number' && !Number.isNaN(vId);
    }

    /**
     * Captures an accurate snapshot of the current active selection in Plasticity.
     * @returns {{snapshot: any, category: string, items: Array<any>}|null}
     */
    function captureSelectionSnapshot() {
        const Bridge = window.PCMC_Editor;
        const editor = window.__editor || Bridge?._editor;
        const selected = editor?.selection?.selected;
        if (!selected) {
            logDebug('WARN', 'CAPTURE_SNAPSHOT_FAILED_NO_SELECTION_OBJECT');
            return null;
        }

        const snapshot = {
            solids: cloneSet(selected.solids),
            sheets: cloneSet(selected.sheets),
            curves: cloneSet(selected.curves),
            faces: cloneSet(selected.faces),
            edges: cloneSet(selected.edges),
            vertices: cloneSet(selected.vertices),
            selectedIds: Bridge?.getSelectedIds ? [...Bridge.getSelectedIds()] : (selected.ids ? [...selected.ids] : []),
            solidIds: cloneSet(selected.solidIds),
            sheetIds: cloneSet(selected.sheetIds),
            curveIds: cloneSet(selected.curveIds),
            faceIds: cloneSet(selected.faceIds),
            edgeIds: cloneSet(selected.edgeIds),
            vertexIds: cloneSet(selected.vertexIds),
            selectedViaInspector: cloneSet(Bridge?.selectedViaInspector)
        };

        let category = 'body';
        const items = [];

        // 1. Process Faces
        if (snapshot.faces.size > 0) {
            category = 'face';
            let idx = 0;
            for (const view of snapshot.faces) {
                const pts = sampleFacePoints(view, Bridge);
                const pos = pts.length > 0 ? pts[0] : { x: 0, y: 0, z: 0 };
                items.push({ id: `face_${idx++}`, type: 'face', view, pos });
            }
        }
        // 2. Process Edges
        else if (snapshot.edges.size > 0) {
            category = 'edge';
            let idx = 0;
            for (const view of snapshot.edges) {
                const pts = sampleEdgePoints(view);
                const pos = pts.length > 0 ? pts[0] : { x: 0, y: 0, z: 0 };
                items.push({ id: `edge_${idx++}`, type: 'edge', view, pos });
            }
        }
        // 3. Process Vertices
        else if (snapshot.vertices.size > 0) {
            category = 'vertex';
            let idx = 0;
            for (const view of snapshot.vertices) {
                const pts = sampleVertexPoints(view);
                const pos = pts.length > 0 ? pts[0] : { x: 0, y: 0, z: 0 };
                items.push({ id: `vertex_${idx++}`, type: 'vertex', view, pos });
            }
        }
        // 4. Process Whole Bodies / Objects
        else {
            category = 'body';

            if (snapshot.selectedIds.length > 0) {
                for (let i = 0; i < snapshot.selectedIds.length; i++) {
                    const rawId = snapshot.selectedIds[i];
                    const vId = parseVersionId(rawId);
                    const dbItem = isValidVersionId(vId) && Bridge?.lookupItem ? Bridge.lookupItem(vId) : null;
                    const geoEntry = isValidVersionId(vId) ? Bridge?.geo?.read?.geometryModel?.get(vId) : null;
                    const model = dbItem?.model || (isValidVersionId(vId) && Bridge?.getModel ? Bridge.getModel(vId) : null) || geoEntry?.model;
                    const view = dbItem?.view || geoEntry?.view;
                    const type = resolveBodyType(view, rawId, snapshot);

                    const pts = sampleBodyPoints(dbItem, model, Bridge);
                    const pos = pts.length > 0 ? pts[0] : { x: 0, y: 0, z: 0 };

                    items.push({ id: rawId, vId, type, view, model, pos });
                }
            } else {
                const allViews = [];
                snapshot.solids.forEach(v => allViews.push({ type: 'solid', view: v }));
                snapshot.sheets.forEach(v => allViews.push({ type: 'sheet', view: v }));
                snapshot.curves.forEach(v => allViews.push({ type: 'curve', view: v }));

                allViews.forEach((it, idx) => {
                    let vId = it.view?.userData?.versionId ?? it.view?.versionId;
                    if (vId === undefined && Bridge?.nodes && typeof Bridge.nodes.item2key === 'function') {
                        try { vId = Bridge.nodes.item2key(it.view); } catch (e) {}
                    }
                    const dbItem = vId !== undefined && Bridge?.lookupItem ? Bridge.lookupItem(vId) : null;
                    const model = dbItem?.model || it.view?.model;
                    const pts = sampleBodyPoints(dbItem || it, model, Bridge);
                    const pos = pts.length > 0 ? pts[0] : { x: 0, y: 0, z: 0 };
                    items.push({ id: `body_${idx}`, vId, type: it.type, view: it.view, model, pos });
                });
            }
        }

        if (items.length === 0) {
            logDebug('INFO', 'SELECTION_SNAPSHOT_EMPTY');
            return null;
        }

        logDebug('INFO', 'SELECTION_SNAPSHOT_CAPTURED', {
            category,
            totalItems: items.length,
            samplePositions: items.slice(0, 4).map(it => ({
                id: it.id,
                vId: it.vId,
                pos: { x: Number((it.pos?.x || 0).toFixed(3)), y: Number((it.pos?.y || 0).toFixed(3)), z: Number((it.pos?.z || 0).toFixed(3)) }
            }))
        });

        return { snapshot, category, items };
    }

    /**
     * Restores the exact original selection state.
     * @param {any} snapshotData
     * @returns {void}
     */
    function restoreSelectionSnapshot(snapshotData) {
        if (!snapshotData?.snapshot) return;
        const Bridge = window.PCMC_Editor;
        const editor = window.__editor || Bridge?._editor;
        const selected = editor?.selection?.selected;
        if (!selected) return;

        const snap = snapshotData.snapshot;
        selected.removeAll?.();

        const restore = (set, adder) => { if (set && adder) set.forEach(v => adder(v)); };
        restore(snap.solids, pickAdder(selected, selected.addSolid, selected));
        restore(snap.sheets, pickAdder(selected, selected.addSheet, selected));
        restore(snap.curves, pickAdder(selected, selected.addCurve, selected));
        restore(snap.faces, pickAdder(selected, selected.faces?.add, selected.faces));
        restore(snap.edges, pickAdder(selected, selected.edges?.add, selected.edges));
        restore(snap.vertices, pickAdder(selected, selected.vertices?.add, selected.vertices));
        restoreRawIdSets(selected, snap);

        if (Bridge?.selectedViaInspector) {
            Bridge.selectedViaInspector.clear();
            snap.selectedViaInspector.forEach(id => Bridge.selectedViaInspector.add(id));
        }

        notifySelectionUpdated(editor, Bridge);
        commitNativeSelection();
        logDebug('INFO', 'SELECTION_SNAPSHOT_RESTORED');
    }

    /* ── 2D/3D Spatial Checkerboard & Reduction Engine ── */

    /**
     * Computes the span (max - min) of a numeric array without spreading arguments onto the stack.
     * @param {Array<number>} values
     * @returns {number}
     */
    function getAxisSpan(values) {
        let min = Infinity;
        let max = -Infinity;
        for (let i = 0; i < values.length; i++) {
            const v = values[i];
            if (v < min) min = v;
            if (v > max) max = v;
        }
        return isFinite(min) && isFinite(max) ? max - min : 0;
    }

    /**
     * Groups coordinates into discrete sequential rank indices along a single axis.
     * Uses dynamic tolerance based on the median positive delta so tiny noise pairs do not collapse clustering.
     * @param {Array<number>} values
     * @returns {Map<number, number>}
     */
    function buildAxisRankMap(values) {
        if (!values || values.length === 0) return new Map();
        const sorted = [...values].sort((a, b) => a - b);

        const deltas = [];
        for (let i = 1; i < sorted.length; i++) {
            const diff = sorted[i] - sorted[i - 1];
            if (diff > 1e-4) deltas.push(diff);
        }

        let tolerance = 1e-4;
        if (deltas.length > 0) {
            deltas.sort((a, b) => a - b);
            const mid = deltas.length >> 1;
            const medianDelta = deltas.length % 2 === 0 ? (deltas[mid - 1] + deltas[mid]) * 0.5 : deltas[mid];
            tolerance = Math.max(1e-4, medianDelta * 0.25);
        }
        const clusters = [];

        for (const v of sorted) {
            let foundCluster = false;
            for (const c of clusters) {
                if (Math.abs(v - c.avg) <= tolerance) {
                    c.values.push(v);
                    c.min = Math.min(c.min, v);
                    c.max = Math.max(c.max, v);
                    c.avg = (c.min + c.max) * 0.5;
                    foundCluster = true;
                    break;
                }
            }
            if (!foundCluster) {
                clusters.push({ avg: v, min: v, max: v, values: [v] });
            }
        }

        clusters.sort((a, b) => a.avg - b.avg);

        const rankMap = new Map();
        for (let r = 0; r < clusters.length; r++) {
            for (const v of clusters[r].values) {
                rankMap.set(v, r);
            }
        }
        return rankMap;
    }

    /**
     * Computes the retained items subset according to active settings.
     * @param {Array<any>} allItems
     * @param {typeof state.config} cfg
     * @returns {Array<any>}
     */
    function computeRetainedItems(allItems, cfg) {
        if (!allItems || allItems.length === 0) return [];
        const n = allItems.length;

        if (cfg.tab === 'checker') {
            const step = Math.max(2, parseInt(cfg.step, 10) || 2);
            const offset = Math.max(0, parseInt(cfg.offset, 10) || 0);
            const blockSize = Math.max(1, parseInt(cfg.cellSize, 10) || 1);

            if (cfg.checkerType === 'grid') {
                // 2D/3D Spatial Coordinate Checkerboard
                const xs = allItems.map(it => it.pos?.x || 0);
                const ys = allItems.map(it => it.pos?.y || 0);
                const zs = allItems.map(it => it.pos?.z || 0);

                const spanX = getAxisSpan(xs);
                const spanY = getAxisSpan(ys);
                const spanZ = getAxisSpan(zs);

                const xMap = spanX > 1e-4 ? buildAxisRankMap(xs) : null;
                const yMap = spanY > 1e-4 ? buildAxisRankMap(ys) : null;
                const zMap = spanZ > 1e-4 ? buildAxisRankMap(zs) : null;

                const retained = allItems.filter(item => {
                    const rawIx = xMap ? (xMap.get(item.pos?.x || 0) || 0) : 0;
                    const rawIy = yMap ? (yMap.get(item.pos?.y || 0) || 0) : 0;
                    const rawIz = zMap ? (zMap.get(item.pos?.z || 0) || 0) : 0;

                    const ix = Math.floor(rawIx / blockSize);
                    const iy = Math.floor(rawIy / blockSize);
                    const iz = Math.floor(rawIz / blockSize);

                    const gridSum = ix + iy + iz;
                    const isPicked = ((gridSum + offset) % step) === 0;

                    return cfg.action === 'deselect' ? !isPicked : isPicked;
                });

                logDebug('DEBUG', 'COMPUTE_CHECKER_GRID', {
                    total: n,
                    retainedCount: retained.length,
                    removedCount: n - retained.length,
                    blockSize,
                    step,
                    offset,
                    action: cfg.action
                });

                return retained;
            } else {
                // 1D Linear list sequence with block size support
                const retained = allItems.filter((_, idx) => {
                    const blockIdx = Math.floor(idx / blockSize);
                    const isPicked = ((blockIdx + offset) % step) === 0;
                    return cfg.action === 'deselect' ? !isPicked : isPicked;
                });

                logDebug('DEBUG', 'COMPUTE_CHECKER_LINEAR', {
                    total: n,
                    retainedCount: retained.length,
                    blockSize,
                    step,
                    offset,
                    action: cfg.action
                });

                return retained;
            }
        }

        // Random mode
        let sortedIndices = [];

        if (cfg.distribution === 'noise') {
            const noiseFn = create3DNoise(cfg.seed);
            const sliderVal = Math.max(1, Math.min(100, parseFloat(cfg.noiseScale) || 20));
            const normScale = sliderVal / 100;

            let minX = Infinity, minY = Infinity, minZ = Infinity;
            let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
            for (const it of allItems) {
                const p = it.pos || { x: 0, y: 0, z: 0 };
                minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); minZ = Math.min(minZ, p.z);
                maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); maxZ = Math.max(maxZ, p.z);
            }
            const spanX = Math.max(1e-4, maxX - minX);
            const spanY = Math.max(1e-4, maxY - minY);
            const spanZ = Math.max(1e-4, maxZ - minZ);
            const maxSpan = Math.max(spanX, spanY, spanZ, 1.0);

            // Ergonomic quadratic curve:
            // 1..15: Giant smooth continents
            // 15..45: Medium natural clusters (4-8 items)
            // 45..75: Small clusters (2-4 items)
            // 75..100: Micro-speckle
            const relScale = (normScale * normScale * 14.0) + (normScale * 1.0);
            const freq = relScale / maxSpan;

            const itemWeights = allItems.map((it, idx) => {
                const px = (it.pos?.x || 0) - minX;
                const py = (it.pos?.y || 0) - minY;
                const pz = (it.pos?.z || 0) - minZ;
                const weight = noiseFn(px * freq, py * freq, pz * freq);
                return { idx, weight };
            });

            itemWeights.sort((a, b) => b.weight - a.weight);
            sortedIndices = itemWeights.map(w => w.idx);
        } else {
            // Uniform random (Fisher-Yates shuffle)
            const rng = createPRNG(cfg.seed);
            sortedIndices = allItems.map((_, i) => i);
            for (let i = sortedIndices.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                const tmp = sortedIndices[i];
                sortedIndices[i] = sortedIndices[j];
                sortedIndices[j] = tmp;
            }
        }

        let targetCount = 0;
        if (cfg.method === 'percent') {
            const pct = Math.max(1, Math.min(100, parseFloat(cfg.percent) || 10));
            targetCount = Math.round((pct / 100) * n);
        } else if (cfg.method === 'count') {
            targetCount = Math.max(1, Math.min(n, parseInt(cfg.count, 10) || 1));
        } else if (cfg.method === 'range') {
            const rng = createPRNG(cfg.seed + 1);
            const min = Math.max(1, parseInt(cfg.rangeMin, 10) || 1);
            const max = Math.max(min, parseInt(cfg.rangeMax, 10) || min);
            targetCount = min + Math.floor(rng() * (max - min + 1));
            targetCount = Math.max(1, Math.min(n, targetCount));
        }

        const pickedIndices = new Set(sortedIndices.slice(0, targetCount));
        const retained = cfg.action === 'deselect'
            ? allItems.filter((_, idx) => !pickedIndices.has(idx))
            : allItems.filter((_, idx) => pickedIndices.has(idx));

        logDebug('DEBUG', 'COMPUTE_RANDOM_SUBSET', {
            total: n,
            targetPickCount: targetCount,
            retainedCount: retained.length,
            removedCount: n - retained.length,
            distribution: cfg.distribution,
            noiseScale: cfg.noiseScale,
            method: cfg.method,
            action: cfg.action,
            seed: cfg.seed
        });

        return retained;
    }

    /**
     * Applies the computed subset to Plasticity selection in real-time.
     * @param {Array<any>} retainedItems
     * @returns {void}
     */
    function applySelectionSubset(retainedItems) {
        const Bridge = window.PCMC_Editor;
        const editor = window.__editor || Bridge?._editor;
        const selected = editor?.selection?.selected;
        if (!selected) return;

        selected.removeAll?.();
        if (Bridge?.selectedViaInspector) Bridge.selectedViaInspector.clear();

        for (let i = 0; i < retainedItems.length; i++) {
            const item = retainedItems[i];
            addTypedItem(selected, item);
            if (isValidVersionId(item.vId) && Bridge?.selectedViaInspector) {
                Bridge.selectedViaInspector.add(String(item.vId));
            }
        }

        syncSelectedIds(selected, retainedItems);
        notifySelectionUpdated(editor, Bridge);
        scheduleNativeSelectionCommit();
    }

    let previewRafId = null;

    /**
     * Immediately recomputes selection preview and updates the stats label.
     * @returns {void}
     */
    function runLivePreviewNow() {
        if (!state.items || state.items.length === 0) return;
        const retained = computeRetainedItems(state.items, state.config);
        applySelectionSubset(retained);

        const statsEl = state.mainWindowRef?.querySelector('.pcmc-rd-stats-text');
        if (statsEl) {
            statsEl.textContent = t('lbl_stats', {
                current: retained.length,
                original: state.items.length,
                removed: state.items.length - retained.length
            });
        }
    }

    /**
     * Schedules a real-time selection preview update on the next animation frame.
     * @returns {void}
     */
    function updateLivePreview() {
        if (!state.items || state.items.length === 0 || previewRafId !== null) return;
        const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
        previewRafId = schedule(() => {
            previewRafId = null;
            runLivePreviewNow();
        });
    }

    /* ── Native Selection Observer (Telemetry Logging) ── */

    let selectionLoggerSignal = null;
    let selectionLoggerHandler = null;
    let selectionLoggerTimer = null;

    /**
     * Attaches an observer to log normal user selection actions into the debug log when enabled.
     * @returns {void}
     */
    function setupNativeSelectionLogger() {
        if (!DEBUG_LOGGING || selectionLoggerHandler || selectionLoggerTimer) return;
        let attempts = 0;
        const tryAttach = () => {
            selectionLoggerTimer = null;
            attempts++;
            const Bridge = window.PCMC_Editor;
            const editor = window.__editor || Bridge?._editor;
            const signals = editor?.signals;

            const sig = signals?.selectionDelta || signals?.selectionChanged;
            if (sig && typeof sig.add === 'function') {
                selectionLoggerHandler = () => {
                    if (state.isOpen) return;
                    try {
                        const selectedIds = Bridge?.getSelectedIds ? Bridge.getSelectedIds() : [];
                        if (selectedIds.length > 0) {
                            logDebug('INFO', 'VIEWPORT_SELECTION_CHANGED', {
                                count: selectedIds.length,
                                ids: selectedIds.slice(0, 6)
                            });
                        }
                    } catch (e) {}
                };
                selectionLoggerSignal = sig;
                sig.add(selectionLoggerHandler);
                logDebug('INFO', 'SELECTION_LOGGER_ATTACHED');
                return;
            }
            if (attempts < 20) {
                selectionLoggerTimer = setTimeout(tryAttach, 500);
            }
        };
        tryAttach();
    }

    /* ── Native Template UI HTML Generator ── */

    /**
     * Generates native Plasticity HTML dialog layout following PCMC_CustomCommandTemplate.js.
     * @returns {string}
     */
    function getDialogHtml() {
        return `
        <div class="max-h-[70vh] flex flex-col overflow-hidden">
            <div class="group rounded-lg bg-black-800-alpha p-2 contain-style transition-all w-command-dialog flex flex-col min-h-0">
                
                <!-- Header -->
                <div class="flex h-4 items-center justify-between rounded-lg bg-transparent text-black-500">
                    <span class="select-none text-overline text-black-400 line-clamp-1">
                        <div class="flex items-center gap-1">${HEADER_ICON}${t('lbl_title')}</div>
                    </span>
                    <span class="flex items-center gap-1">
                        <button tabindex="-1" class="pcmc-collapse-btn inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" style="transition: transform 75ms ease-in-out;">
                                <path d="M8 11.0508C7.75977 11.0508 7.56055 10.957 7.36719 10.7695L2.96094 6.25781C2.81445 6.10547 2.73242 5.92383 2.73242 5.70703C2.73242 5.26758 3.08398 4.91016 3.51758 4.91016C3.74023 4.91016 3.93945 5.00391 4.09766 5.16211L8.00586 9.16992L11.9023 5.16211C12.0605 5.00391 12.2656 4.91016 12.4766 4.91016C12.916 4.91016 13.2676 5.26758 13.2676 5.70703C13.2676 5.92383 13.1914 6.10547 13.0391 6.25781L8.63281 10.7637C8.44531 10.957 8.24023 11.0508 8 11.0508Z" fill="currentColor"></path>
                            </svg>
                        </button>
                    </span>
                </div>
                
                <div class="pcmc-content-wrap flex min-h-0 flex-col transition-[max-height] ease-in-out max-h-[100vh] overflow-visible" style="transition-duration: 75ms;">
                    <div class="pt-2 text-black-400 flex flex-col min-h-0">
                        <div class="overflow-y-scroll overscroll-none -mr-[4px] custom-scrollbar">
                            
                            <pcmc-custom-command-layout class="pcmc-command-dialog-root">
                                <div class="flex flex-col gap-2">
                                    
                                    <!-- Tabs (Segmented Control): Random vs Checker -->
                                    <div class="flex flex-col gap-1">
                                        <div class="flex bg-black-50-alpha rounded p-0 gap-0 w-full px-0 pcmc-segmented-control" id="pcmc-rd-main-tabs">
                                            <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0" data-tab="random">
                                                <button tabindex="-1" class="relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 !rounded-l ${state.config.tab === 'random' ? 'bg-black-600 group-hover/wrapper:bg-black-600 border-none text-black-300-alpha' : 'bg-transparent group-hover/wrapper:bg-black-50-alpha text-black-400-alpha'}"><span class="truncate">${t('tab_random')}</span></button>
                                            </div>
                                            <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0" data-tab="checker">
                                                <button tabindex="-1" class="relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 !rounded-r ${state.config.tab === 'checker' ? 'bg-black-600 group-hover/wrapper:bg-black-600 border-none text-black-300-alpha' : 'bg-transparent group-hover/wrapper:bg-black-50-alpha text-black-400-alpha'}"><span class="truncate">${t('tab_checker')}</span></button>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="h-px w-full bg-black-100-alpha my-0.5"></div>

                                    <!-- Operation Mode (Deselect / Keep) -->
                                    <div class="flex flex-col gap-1">
                                        <span class="text-black-400 text-overline">${t('lbl_mode')}</span>
                                        <div class="grid gap-0.5" style="grid-template-columns: repeat(2, 1fr);" id="pcmc-rd-action-grid">
                                            <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha data-[state=active]:hover:bg-black-100-alpha h-6 w-auto text-xs px-1 py-0.5" data-action="deselect" data-state="${state.config.action === 'deselect' ? 'active' : 'inactive'}">${t('opt_deselect')}</button>
                                            <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha data-[state=active]:hover:bg-black-100-alpha h-6 w-auto text-xs px-1 py-0.5" data-action="keep" data-state="${state.config.action === 'keep' ? 'active' : 'inactive'}">${t('opt_select')}</button>
                                        </div>
                                    </div>
                                    <div class="h-px w-full bg-black-100-alpha my-0.5"></div>

                                    <!-- RANDOM SECTION -->
                                    <div id="pcmc-rd-random-panel" class="${state.config.tab === 'random' ? 'flex flex-col gap-2' : 'hidden'}">
                                        
                                        <!-- Distribution Mode: Uniform vs Noise -->
                                        <div class="flex flex-col gap-1">
                                            <span class="text-black-400 text-overline">${t('lbl_distribution')}</span>
                                            <div class="grid gap-0.5" style="grid-template-columns: repeat(2, 1fr);" id="pcmc-rd-dist-grid">
                                                <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha h-6 w-auto text-xs px-1 py-0.5" data-dist="uniform" data-state="${state.config.distribution === 'uniform' ? 'active' : 'inactive'}">${t('opt_dist_uniform')}</button>
                                                <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha h-6 w-auto text-xs px-1 py-0.5" data-dist="noise" data-state="${state.config.distribution === 'noise' ? 'active' : 'inactive'}">${t('opt_dist_noise')}</button>
                                            </div>
                                        </div>

                                        <!-- Noise Scale Slider (Shown when distribution === 'noise') -->
                                        <div id="pcmc-rd-sec-noise-scale" class="${state.config.distribution === 'noise' ? 'flex flex-col' : 'hidden'}">
                                            <div class="flex justify-between items-center h-6 text-black-300">
                                                <span>${t('lbl_noise_scale')}</span>
                                                <span class="font-medium text-accent-400" id="pcmc-rd-noise-badge">${state.config.noiseScale}</span>
                                            </div>
                                            <div class="relative flex flex-row items-center w-full h-6 rounded">
                                                <input type="range" id="pcmc-rd-slider-noise" class="w-full accent-accent-600 cursor-pointer" min="1" max="100" value="${state.config.noiseScale}">
                                            </div>
                                        </div>

                                        <!-- Unit Type (Percent, Count, Range) -->
                                        <div class="flex flex-col gap-1">
                                            <span class="text-black-400 text-overline">${t('lbl_unit_type')}</span>
                                            <div class="grid gap-0.5" style="grid-template-columns: repeat(3, 1fr);" id="pcmc-rd-method-grid">
                                                <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha h-6 w-auto text-xs px-1 py-0.5" data-method="percent" data-state="${state.config.method === 'percent' ? 'active' : 'inactive'}">${t('opt_percent')}</button>
                                                <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha h-6 w-auto text-xs px-1 py-0.5" data-method="count" data-state="${state.config.method === 'count' ? 'active' : 'inactive'}">${t('opt_count')}</button>
                                                <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha h-6 w-auto text-xs px-1 py-0.5" data-method="range" data-state="${state.config.method === 'range' ? 'active' : 'inactive'}">${t('opt_range')}</button>
                                            </div>
                                        </div>

                                        <!-- Percentage row -->
                                        <div id="pcmc-rd-sec-percent" class="${state.config.method === 'percent' ? 'flex flex-col' : 'hidden'}">
                                            <div class="flex justify-between items-center h-6 text-black-300">
                                                <span>${t('lbl_percent')}</span>
                                                <span class="font-medium text-accent-400" id="pcmc-rd-pct-badge">${state.config.percent}%</span>
                                            </div>
                                            <div class="relative flex flex-row items-center w-full h-6 rounded">
                                                <input type="range" id="pcmc-rd-slider-percent" class="w-full accent-accent-600 cursor-pointer" min="1" max="100" value="${state.config.percent}">
                                            </div>
                                        </div>

                                        <!-- Exact Count row -->
                                        <div id="pcmc-rd-sec-count" class="${state.config.method === 'count' ? 'flex flex-col' : 'hidden'}">
                                            <div class="flex"><span class="flex flex-1 gap-1 items-center h-6 text-black-300"><span>${t('lbl_count')}</span></span></div>
                                            <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                <input type="number" id="pcmc-rd-input-count" class="hover:bg-black-100-alpha bg-black-50-alpha disabled:bg-black-50-alpha peer flex items-center px-2 py-1 text-center font-medium text-black-300 placeholder:font-normal placeholder:text-black-400 focus-visible:bg-black-800-alpha focus-visible:shadow-inner-hover focus-visible:outline-none w-full h-6 rounded" min="1" max="${state.items.length}" value="${state.config.count}">
                                            </div>
                                        </div>

                                        <!-- Min-Max Range row -->
                                        <div id="pcmc-rd-sec-range" class="${state.config.method === 'range' ? 'flex flex-col' : 'hidden'}">
                                            <div class="flex"><span class="flex flex-1 gap-1 items-center h-6 text-black-300"><span>${t('lbl_min_max')}</span></span></div>
                                            <div class="flex flex-row gap-1">
                                                <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                    <input type="number" id="pcmc-rd-input-min" placeholder="${t('ph_min')}" class="hover:bg-black-100-alpha bg-black-50-alpha peer flex items-center px-2 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full h-6 rounded" min="1" max="${state.items.length}" value="${state.config.rangeMin}">
                                                </div>
                                                <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                    <input type="number" id="pcmc-rd-input-max" placeholder="${t('ph_max')}" class="hover:bg-black-100-alpha bg-black-50-alpha peer flex items-center px-2 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full h-6 rounded" min="1" max="${state.items.length}" value="${state.config.rangeMax}">
                                                </div>
                                            </div>
                                        </div>

                                        <!-- Seed & Reroll Button -->
                                        <div class="flex items-center justify-between mt-1">
                                            <span class="text-xs text-black-400">${t('lbl_seed')}: <b id="pcmc-rd-seed-label" class="text-black-300">${state.config.seed}</b></span>
                                            <button tabindex="-1" id="pcmc-rd-btn-reroll" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha h-6 px-2 text-xs">
                                                ${REROLL_ICON}<span>${t('btn_reroll')}</span>
                                            </button>
                                        </div>
                                    </div>

                                    <!-- CHECKER SECTION -->
                                    <div id="pcmc-rd-checker-panel" class="${state.config.tab === 'checker' ? 'flex flex-col gap-2' : 'hidden'}">
                                        
                                        <!-- Checker Mode (2D/3D Grid vs 1D Linear) -->
                                        <div class="flex flex-col gap-1">
                                            <span class="text-black-400 text-overline">${t('lbl_checker_type')}</span>
                                            <div class="grid gap-0.5" style="grid-template-columns: repeat(2, 1fr);" id="pcmc-rd-checker-type-grid">
                                                <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha h-6 w-auto text-xs px-1 py-0.5" data-ctype="grid" data-state="${state.config.checkerType === 'grid' ? 'active' : 'inactive'}">${t('opt_grid_2d')}</button>
                                                <button tabindex="-1" class="inline-flex shrink-0 items-center justify-center gap-1 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha h-6 w-auto text-xs px-1 py-0.5" data-ctype="linear" data-state="${state.config.checkerType === 'linear' ? 'active' : 'inactive'}">${t('opt_linear_1d')}</button>
                                            </div>
                                        </div>

                                        <!-- Step, Offset & Cell Size row -->
                                        <div class="flex flex-row gap-1 mt-1">
                                            <div class="flex flex-col flex-1">
                                                <span class="text-xs text-black-400 mb-0.5">${t('lbl_step')}</span>
                                                <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                    <input type="number" id="pcmc-rd-input-step" class="hover:bg-black-100-alpha bg-black-50-alpha peer flex items-center px-2 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full h-6 rounded" min="2" max="50" value="${state.config.step}">
                                                </div>
                                            </div>
                                            <div class="flex flex-col flex-1">
                                                <span class="text-xs text-black-400 mb-0.5">${t('lbl_offset')}</span>
                                                <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                    <input type="number" id="pcmc-rd-input-offset" class="hover:bg-black-100-alpha bg-black-50-alpha peer flex items-center px-2 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full h-6 rounded" min="0" max="50" value="${state.config.offset}">
                                                </div>
                                            </div>
                                            <div class="flex flex-col flex-1" id="pcmc-rd-sec-cell-size">
                                                <span class="text-xs text-black-400 mb-0.5">${t('lbl_cell_size')}</span>
                                                <div class="relative flex flex-row justify-between w-full h-6 rounded">
                                                    <input type="number" id="pcmc-rd-input-cell-size" class="hover:bg-black-100-alpha bg-black-50-alpha peer flex items-center px-2 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full h-6 rounded" min="1" max="50" value="${state.config.cellSize}">
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <!-- Status Badge -->
                                    <div class="h-px w-full bg-black-100-alpha my-1"></div>
                                    <div class="bg-black-100-alpha rounded p-1.5 text-center">
                                        <span class="pcmc-rd-stats-text text-xs text-accent-400 font-medium">
                                            ${t('lbl_stats', { current: state.items.length, original: state.items.length, removed: 0 })}
                                        </span>
                                    </div>

                                </div>
                            </pcmc-custom-command-layout>
                        </div>
                        
                        <!-- Footer Actions (Cancel / OK) -->
                        <div class="h-px w-full bg-black-100-alpha my-2"></div>
                        <div class="flex gap-1 justify-between items-center">
                            <button tabindex="-1" class="pcmc-cancel-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto">
                                <div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">Esc</div>
                                <span>${t('btn_cancel')}</span>
                            </button>
                            <button tabindex="-1" class="pcmc-ok-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto">
                                <span>${t('btn_ok')}</span>
                                <div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">
                                    <svg width="10" height="16" viewBox="0 0 10 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M 3.26615 12.1217 C 3.1108 12.1217 2.94543 12.0566 2.82517 11.9313 L 0.680401 9.81661 C 0.565145 9.70636 0.5 9.53097 0.5 9.3656 C 0.5 9.20024 0.565145 9.02986 0.680401 8.9146 L 2.82517 6.7999 C 2.94543 6.67963 3.1108 6.60948 3.26615 6.60948 C 3.62194 6.60948 3.85746 6.86004 3.85746 7.19578 C 3.85746 7.3862 3.77728 7.51649 3.66704 7.63175 L 2.93541 8.33832 L 2.36915 8.79433 L 3.25111 8.75424 H 7.81125 C 8.16203 8.75424 8.30234 8.61393 8.30234 8.26315 V 6.09333 C 8.30234 5.73754 8.16203 5.60224 7.81125 5.60224 H 5.78174 C 5.42595 5.60224 5.16036 5.32663 5.16036 4.98587 C 5.16036 4.65012 5.42595 4.37451 5.78174 4.37451 H 7.86637 C 9.00891 4.37451 9.5 4.87061 9.5 6.01315 V 8.34333 C 9.5 9.48587 9.00891 9.97696 7.86637 9.97696 H 3.25111 L 2.36915 9.93687 L 2.93541 10.3929 L 3.66704 11.1045 C 3.77728 11.2147 3.85746 11.35 3.85746 11.5404 C 3.85746 11.8762 3.62194 12.1217 3.26615 12.1217 Z" fill="currentColor"></path>
                                    </svg>
                                </div>
                            </button>
                        </div>
                        
                    </div>
                </div>
            </div>
        </div>
        `;
    }

    /* ── UI Event Binding ── */

    /**
     * Binds all interactive event handlers in the native dialog.
     * @param {HTMLElement} logEl
     * @returns {void}
     */
    function bindListeners(logEl) {
        // Collapse toggle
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

        // Main Tab Switcher (Segmented Control)
        const tabWrappers = logEl.querySelectorAll('#pcmc-rd-main-tabs [data-tab]');
        tabWrappers.forEach(wrap => {
            wrap.onclick = () => {
                const tab = wrap.getAttribute('data-tab');
                state.config.tab = tab;

                tabWrappers.forEach(w => {
                    const btn = w.querySelector('button');
                    if (!btn) return;
                    const isActive = w === wrap;
                    btn.classList.toggle('bg-black-600', isActive);
                    btn.classList.toggle('group-hover/wrapper:bg-black-600', isActive);
                    btn.classList.toggle('border-none', isActive);
                    btn.classList.toggle('text-black-300-alpha', isActive);
                    btn.classList.toggle('bg-transparent', !isActive);
                    btn.classList.toggle('group-hover/wrapper:bg-black-50-alpha', !isActive);
                    btn.classList.toggle('text-black-400-alpha', !isActive);
                });

                logEl.querySelector('#pcmc-rd-random-panel').classList.toggle('hidden', tab !== 'random');
                logEl.querySelector('#pcmc-rd-checker-panel').classList.toggle('hidden', tab !== 'checker');
                updateLivePreview();
            };
        });

        // Operation Mode Grid (Deselect / Keep)
        const actionBtns = logEl.querySelectorAll('#pcmc-rd-action-grid button');
        actionBtns.forEach(btn => {
            btn.onclick = () => {
                actionBtns.forEach(b => b.setAttribute('data-state', 'inactive'));
                btn.setAttribute('data-state', 'active');
                state.config.action = btn.getAttribute('data-action');
                updateLivePreview();
            };
        });

        // Distribution Mode Grid (Uniform / Noise)
        const distBtns = logEl.querySelectorAll('#pcmc-rd-dist-grid button');
        distBtns.forEach(btn => {
            btn.onclick = () => {
                distBtns.forEach(b => b.setAttribute('data-state', 'inactive'));
                btn.setAttribute('data-state', 'active');
                const dist = btn.getAttribute('data-dist');
                state.config.distribution = dist;
                logEl.querySelector('#pcmc-rd-sec-noise-scale').classList.toggle('hidden', dist !== 'noise');
                updateLivePreview();
            };
        });

        // Unit Type Method Grid (Percent / Count / Range)
        const methodBtns = logEl.querySelectorAll('#pcmc-rd-method-grid button');
        methodBtns.forEach(btn => {
            btn.onclick = () => {
                methodBtns.forEach(b => b.setAttribute('data-state', 'inactive'));
                btn.setAttribute('data-state', 'active');
                const m = btn.getAttribute('data-method');
                state.config.method = m;

                logEl.querySelector('#pcmc-rd-sec-percent').classList.toggle('hidden', m !== 'percent');
                logEl.querySelector('#pcmc-rd-sec-count').classList.toggle('hidden', m !== 'count');
                logEl.querySelector('#pcmc-rd-sec-range').classList.toggle('hidden', m !== 'range');
                updateLivePreview();
            };
        });

        // Helper to bind input, change, and wheel events seamlessly with true integer stepping
        const bindNumericControl = (input, onValueChange, opts = {}) => {
            if (!input) return;
            const min = opts.min !== undefined ? opts.min : -Infinity;
            const max = opts.max !== undefined ? opts.max : Infinity;
            const step = opts.step !== undefined ? opts.step : 1;

            input.dataset.wheelEnhanced = 'true';

            const handleValue = (updateInputText = true) => {
                let val = parseFloat(String(input.value).replace(',', '.')) || 0;
                if (opts.integer) val = Math.round(val);
                val = Math.max(min, Math.min(max, val));
                if (updateInputText && String(input.value) !== String(val)) {
                    input.value = String(val);
                }
                onValueChange(val);
            };

            input.addEventListener('input', () => handleValue(false));
            input.addEventListener('change', () => handleValue(true));
            input.addEventListener('blur', () => handleValue(true));

            input.addEventListener('wheel', (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();

                const delta = (e.deltaY !== 0 ? e.deltaY : e.deltaX) < 0 ? 1 : -1;
                let mult = 1;
                if (e.shiftKey) mult = 5;
                else if (e.altKey) mult = 10;

                let cur = parseFloat(String(input.value).replace(',', '.')) || 0;
                if (opts.integer) cur = Math.round(cur);

                let next = cur + (delta * step * mult);
                if (opts.integer) next = Math.round(next);
                next = Math.max(min, Math.min(max, next));

                input.value = String(next);
                handleValue(true);
            }, { capture: true, passive: false });
        };

        // Noise Scale Slider & Badge (1..100)
        const sliderNoise = logEl.querySelector('#pcmc-rd-slider-noise');
        const badgeNoise = logEl.querySelector('#pcmc-rd-noise-badge');
        bindNumericControl(sliderNoise, (val) => {
            state.config.noiseScale = val;
            if (badgeNoise) badgeNoise.textContent = String(val);
            updateLivePreview();
        }, { min: 1, max: 100, step: 1, integer: true });

        // Percentage Slider & Badge
        const slider = logEl.querySelector('#pcmc-rd-slider-percent');
        const badge = logEl.querySelector('#pcmc-rd-pct-badge');
        bindNumericControl(slider, (val) => {
            state.config.percent = val;
            if (badge) badge.textContent = `${val}%`;
            updateLivePreview();
        }, { min: 1, max: 100, step: 1, integer: true });

        // Count input
        const inputCount = logEl.querySelector('#pcmc-rd-input-count');
        bindNumericControl(inputCount, (val) => {
            state.config.count = val;
            updateLivePreview();
        }, { min: 1, max: Math.max(1, state.items.length), step: 1, integer: true });

        // Min & Max Range inputs
        const inputMin = logEl.querySelector('#pcmc-rd-input-min');
        const inputMax = logEl.querySelector('#pcmc-rd-input-max');
        bindNumericControl(inputMin, (val) => {
            state.config.rangeMin = val;
            updateLivePreview();
        }, { min: 1, max: Math.max(1, state.items.length), step: 1, integer: true });

        bindNumericControl(inputMax, (val) => {
            state.config.rangeMax = val;
            updateLivePreview();
        }, { min: 1, max: Math.max(1, state.items.length), step: 1, integer: true });

        // Checker Type Grid (Grid / Linear)
        const ctypeBtns = logEl.querySelectorAll('#pcmc-rd-checker-type-grid button');
        ctypeBtns.forEach(btn => {
            btn.onclick = () => {
                ctypeBtns.forEach(b => b.setAttribute('data-state', 'inactive'));
                btn.setAttribute('data-state', 'active');
                state.config.checkerType = btn.getAttribute('data-ctype');
                updateLivePreview();
            };
        });

        // Step, Offset & Cell Size inputs
        const inputStep = logEl.querySelector('#pcmc-rd-input-step');
        const inputOffset = logEl.querySelector('#pcmc-rd-input-offset');
        const inputCellSize = logEl.querySelector('#pcmc-rd-input-cell-size');

        bindNumericControl(inputStep, (val) => {
            state.config.step = val;
            updateLivePreview();
        }, { min: 2, max: 50, step: 1, integer: true });

        bindNumericControl(inputOffset, (val) => {
            state.config.offset = val;
            updateLivePreview();
        }, { min: 0, max: 50, step: 1, integer: true });

        bindNumericControl(inputCellSize, (val) => {
            state.config.cellSize = val;
            updateLivePreview();
        }, { min: 1, max: 50, step: 1, integer: true });

        // Reroll Seed button
        const btnReroll = logEl.querySelector('#pcmc-rd-btn-reroll');
        const seedLabel = logEl.querySelector('#pcmc-rd-seed-label');
        if (btnReroll) {
            btnReroll.onclick = () => {
                state.config.seed = Math.floor(Math.random() * 1000000);
                if (seedLabel) seedLabel.textContent = state.config.seed;
                logDebug('INFO', 'SEED_REROLLED', { newSeed: state.config.seed });
                updateLivePreview();
            };
        }

        // Cancel / OK buttons
        const cancelBtn = logEl.querySelector('.pcmc-cancel-button');
        const okBtn = logEl.querySelector('.pcmc-ok-button');
        if (cancelBtn) cancelBtn.onclick = () => closeWindow(false);
        if (okBtn) okBtn.onclick = () => closeWindow(true);
    }

    /* ── Window Lifecycle & Overlap Observer ── */

    let overlapRafId = null;

    /**
     * Checks whether a native Plasticity command dialog is currently visible.
     * @returns {boolean}
     */
    function hasOpenNativeDialog() {
        const nativeLog = document.querySelector('command-log');
        if (!nativeLog || nativeLog.offsetParent === null) return false;
        const elements = nativeLog.querySelectorAll('*');
        for (let i = 0; i < elements.length; i++) {
            if (elements[i].tagName.endsWith('-DIALOG')) return true;
        }
        return false;
    }

    /**
     * Sets up a throttled MutationObserver to close the dialog if a native command opens.
     * @returns {void}
     */
    function setupOverlapObserver() {
        if (state.overlapObserver) state.overlapObserver.disconnect();
        const target = document.querySelector('command-log') || document.body;
        const isScopedToLog = target !== document.body;

        state.overlapObserver = new MutationObserver(() => {
            if (overlapRafId !== null) return;
            const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
            overlapRafId = schedule(() => {
                overlapRafId = null;
                if (state.isOpen && hasOpenNativeDialog()) {
                    logDebug('INFO', 'CLOSED_BY_OVERLAP_OBSERVER');
                    closeWindow(false);
                }
            });
        });

        state.overlapObserver.observe(target, isScopedToLog
            ? { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] }
            : { childList: true, subtree: true });
    }

    /**
     * Global keydown handler for Escape / Enter.
     * @param {KeyboardEvent} e
     * @returns {void}
     */
    function handleGlobalKeyDown(e) {
        if (!state.isOpen) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            logDebug('INFO', 'CLOSED_BY_ESCAPE_KEY');
            closeWindow(false);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            logDebug('INFO', 'CONFIRMED_BY_ENTER_KEY');
            closeWindow(true);
        }
    }

    /**
     * Shows a non-blocking warning notification using PCMC_UI when available.
     * @param {string} message
     * @returns {void}
     */
    function notifyWarning(message) {
        if (typeof window.PCMC_UI?.showToast === 'function') {
            window.PCMC_UI.showToast(message, 'warn');
            return;
        }
        console.warn('[PCMC] [RandomDeselect]', message);
    }

    /**
     * Opens the native command window.
     * @returns {void}
     */
    function openWindow() {
        loadTranslations();
        if (state.isOpen) closeWindow(false);

        const snapData = captureSelectionSnapshot();
        if (!snapData || snapData.items.length === 0) {
            notifyWarning(t('lbl_empty_sel'));
            logDebug('WARN', 'OPEN_WINDOW_ABORTED_EMPTY_SELECTION');
            return;
        }

        state.originalSnapshot = snapData;
        state.items = snapData.items;
        state.config.seed = Math.floor(Math.random() * 100000);
        state.config.count = Math.max(1, Math.round(state.items.length * 0.15));
        state.config.rangeMin = Math.max(1, Math.round(state.items.length * 0.05));
        state.config.rangeMax = Math.max(state.config.rangeMin, Math.round(state.items.length * 0.2));

        const existing = document.getElementById(WINDOW_ID);
        if (existing) existing.remove();

        const logEl = document.createElement('pcmc-random-deselect-log');
        logEl.id = WINDOW_ID;
        logEl.className = 'transition-all max-w-96 absolute bottom-standard left-[calc(theme(spacing.8)+2*theme(spacing.standard))] z-viewport-overlay';
        logEl.innerHTML = getDialogHtml();

        document.body.appendChild(logEl);
        state.mainWindowRef = logEl;
        state.isOpen = true;

        bindListeners(logEl);
        window.addEventListener('keydown', handleGlobalKeyDown, true);
        setupOverlapObserver();

        logDebug('INFO', 'WINDOW_OPENED', {
            itemCount: state.items.length,
            category: snapData.category,
            defaultConfig: state.config
        });

        runLivePreviewNow();
    }

    /**
     * Cancels a scheduled frame callback or timeout cleanly.
     * @param {number|null} id
     * @returns {void}
     */
    function cancelScheduledFrame(id) {
        if (id === null) return;
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
        else clearTimeout(id);
    }

    /**
     * Closes the window and confirms or reverts selection.
     * @param {boolean} isConfirmed
     * @returns {void}
     */
    function closeWindow(isConfirmed = false) {
        if (!state.isOpen) return;

        const hadPendingPreview = previewRafId !== null;
        cancelScheduledFrame(previewRafId);
        previewRafId = null;

        cancelScheduledFrame(overlapRafId);
        overlapRafId = null;
        cancelNativeSelectionCommit();

        if (!isConfirmed && state.originalSnapshot) {
            restoreSelectionSnapshot(state.originalSnapshot);
        } else if (isConfirmed) {
            if (hadPendingPreview) runLivePreviewNow();
            commitNativeSelection();
            logDebug('INFO', 'SELECTION_CONFIRMED_FINAL');
        }

        if (state.mainWindowRef) {
            state.mainWindowRef.remove();
            state.mainWindowRef = null;
        }

        if (state.overlapObserver) {
            state.overlapObserver.disconnect();
            state.overlapObserver = null;
        }

        window.removeEventListener('keydown', handleGlobalKeyDown, true);
        state.isOpen = false;
        state.originalSnapshot = null;
        state.items = [];

        logDebug('INFO', 'WINDOW_CLOSED', { isConfirmed });
    }

    /**
     * Toggles window state.
     * @returns {void}
     */
    function toggleWindow() {
        if (state.isOpen) {
            closeWindow(false);
        } else {
            openWindow();
        }
    }

    /* ── Registration & Diagnostics API ── */

    /**
     * Registers mod icon via PCMC_IconManager public API with legacy cache fallback.
     * @returns {void}
     */
    function registerIconsWithManager() {
        const iconMgr = window.PCMC_IconManager;
        if (!iconMgr) return;
        if (typeof iconMgr.registerCommandIcon === 'function') {
            iconMgr.registerCommandIcon(COMMAND_ID, TOOL_ICON);
            return;
        }
        if (!iconMgr.cache) iconMgr.cache = {};
        iconMgr.cache['random-deselect'] = TOOL_ICON;
        iconMgr.cache['pcmc-mod-random-deselect'] = TOOL_ICON;
    }

    /**
     * Creates the hidden dock launcher button for ModPanel integration.
     * @returns {void}
     */
    function createToolbarButton() {
        if (document.getElementById(BTN_ID)) return;
        const btn = document.createElement('button');
        btn.id = BTN_ID;
        btn.type = 'button';
        btn.setAttribute('data-pcmc-panel-btn', 'true');
        btn.title = t('mod_title') || 'Random Deselect';
        btn.innerHTML = TOOL_ICON;
        btn.onclick = (e) => {
            if (e) { e.stopPropagation(); e.preventDefault(); }
            toggleWindow();
        };
        btn.style.display = 'none';
        document.body.appendChild(btn);
    }

    let commandRegisterTimer = null;
    const MAX_REGISTER_ATTEMPTS = 20;

    /**
     * Attempts to register the custom command in PCMC_Commands with metadata and a bounded retry limit.
     * @param {number} [attempt=1]
     * @returns {void}
     */
    function attemptRegisterCommand(attempt = 1) {
        commandRegisterTimer = null;
        if (window.PCMC_Commands?.registerCustomCommand) {
            window.PCMC_Commands.registerCustomCommand(COMMAND_ID, () => {
                toggleWindow();
            }, {
                type: 'ui',
                title: t('mod_title'),
                icon: TOOL_ICON,
                category: 'selection'
            });
            registerIconsWithManager();
            logDebug('INFO', 'COMMAND_REGISTERED', { commandId: COMMAND_ID });
            return;
        }
        if (attempt < MAX_REGISTER_ATTEMPTS) {
            commandRegisterTimer = setTimeout(() => attemptRegisterCommand(attempt + 1), 500);
            return;
        }
        console.warn('[PCMC] [RandomDeselect] PCMC_Commands not found; command registration skipped (requires _PCMC_Core).');
    }

    /**
     * Reads up to the last 64 KB of the debug log to avoid blocking on large files.
     * @returns {string}
     */
    function readLogTail() {
        if (!fs || typeof fs.readFileSync !== 'function') return '';
        const MAX_BYTES = 65536;
        try {
            const content = fs.readFileSync(LOG_FILE_PATH, 'utf-8');
            return content.length > MAX_BYTES ? content.slice(-MAX_BYTES) : content;
        } catch (e) {
            return '';
        }
    }

    /**
     * Cleans up timers, listeners, observers, and DOM created by this instance (hot reload support).
     * @returns {void}
     */
    function destroyMod() {
        if (commandRegisterTimer) { clearTimeout(commandRegisterTimer); commandRegisterTimer = null; }
        if (selectionLoggerTimer) { clearTimeout(selectionLoggerTimer); selectionLoggerTimer = null; }
        cancelNativeSelectionCommit();
        if (selectionLoggerSignal && selectionLoggerHandler && typeof selectionLoggerSignal.remove === 'function') {
            try { selectionLoggerSignal.remove(selectionLoggerHandler); } catch (e) {}
        }
        selectionLoggerSignal = null;
        selectionLoggerHandler = null;
        closeWindow(false);
        const btn = document.getElementById(BTN_ID);
        if (btn) btn.remove();
        try { window.PCMC_Commands?.unregisterCustomCommand?.(COMMAND_ID); } catch (e) {}
    }

    /**
     * Performs one-shot mod initialization and schedules command registration.
     * @returns {void}
     */
    function initializeMod() {
        try {
            if (localStorage.getItem('pcmc_ghost_mode') === '1') return;
        } catch (e) {}

        if (window.__PCMC_RandomDeselect && typeof window.__PCMC_RandomDeselect.destroy === 'function') {
            window.__PCMC_RandomDeselect.destroy();
        }

        initLogFile();
        loadTranslations();
        setupNativeSelectionLogger();
        createToolbarButton();
        registerIconsWithManager();
        attemptRegisterCommand(1);

        // Public Diagnostics API
        window.__PCMC_RandomDeselect = {
            version: VERSION,
            open: openWindow,
            close: closeWindow,
            toggle: toggleWindow,
            destroy: destroyMod,
            getState: () => ({ ...state }),
            getLogPath: () => LOG_FILE_PATH,
            readLogs: readLogTail,
            clearLogs: () => {
                initLogFile();
            }
        };

        logDebug('INFO', 'INITIALIZED', { version: VERSION });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeMod);
    } else {
        initializeMod();
    }
})();
