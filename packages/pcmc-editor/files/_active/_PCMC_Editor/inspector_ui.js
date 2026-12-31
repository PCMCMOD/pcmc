(function startPcmcPanelTester() {
    if (!window.PCMC_Editor || !window.PCMC_UI) {
        // Молчаливый выход при автозапуске до загрузки зависимостей
        return;
    }

    const UI = window.PCMC_UI;
    const Bridge = window.PCMC_Editor;
    const api = window.__plasticity_mods_api;
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const ICONS = {
        logo: window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('Inspector_ui_logo', modDir, '') : '',
        cross: (window.PCMC_IconManager && window.PCMC_IconManager.getIcon('cross', modDir, '')) ||
            '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'
    };

    // Object, group and folder names come from user documents and imported files.
    const escapeHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    const isBeta = !!(Bridge.geo && Bridge.geo.read && Bridge.geo.read.geometryModel);

    // --- ЛОКАЛИЗАЦИЯ (ENGLISH BY DEFAULT) ---
    const langData = {
        "tab_objects": "Objects",
        "tab_specs": "Specs",
        "tab_edges": "Edges",
        "tab_presets": "Presets",
        "lbl_select_body": "Select a body (Solid/Sheet) or curve",
        "lbl_clear_selection": "Clear selection",
        "lbl_folders": "Folders",
        "lbl_core_id": "Core ID",
        "lbl_faces": "Faces",
        "lbl_edges": "Edges",
        "lbl_vertices": "Vertices",
        "lbl_cvs": "CV points",
        "lbl_select_element": "Select an element in the viewport",
        "lbl_volume": "Volume",
        "lbl_area": "Area",
        "lbl_surface_area": "Surface Area",
        "lbl_length": "Length",
        "lbl_perimeter": "Perimeter",
        "lbl_centroid": "Centroid",
        "lbl_normal": "Normal",
        "lbl_tangent": "Tangent",
        "lbl_tangent_in": "Tangent (In)",
        "lbl_tangent_out": "Tangent (Out)",
        "lbl_geometry": "Geometry",
        "lbl_adjacent_faces": "Adjacent faces",
        "lbl_laminar_boundary": "Laminar boundary",
        "lbl_yes": "Yes",
        "lbl_no": "No",
        "lbl_radius": "Radius",
        "lbl_associated_cvs": "Associated CVs",
        "lbl_degree_u": "Degree U",
        "lbl_spans_u": "Spans U",
        "lbl_vertices_u": "Vertices U",
        "lbl_rational": "Rational",
        "lbl_degree": "Degree",
        "lbl_spans": "Spans",
        "lbl_closed": "Closed",
        "lbl_control_points": "Control points",
        "lbl_sides": "Sides",
        "lbl_vertices_count": "Vertices",
        "err_select_body_edges": "Select a body or its edges first!",
        "err_no_edges": "The body has no edges!",
        "msg_calculating": "Calculating edge lengths...",
        "err_no_edges_threshold": "No edges <= {val} mm found!",
        "msg_selected_edges": "Selected edges: {val}",
        "err_kernel": "Kernel error!",
        "lbl_tolerance": "Tolerance (±mm):",
        "btn_select_target_len": "Select edges of target length",
        "err_no_edges_target": "No edges with length {val} ± {tolerance} mm found!",
        "err_select_solid_sheet": "Select a Solid/Sheet body or edge!",
        "msg_finding_shortest": "Finding shortest edge...",
        "msg_found_shortest": "Found: ID {id} ({len} mm)",
        "err_calc": "Calculation error!",
        "err_select_body_elements": "Select a body or its elements!",
        "err_splits_not_found": "No split points found!",
        "msg_splits_found": "Found split points: {val}. Selecting split edges: {count}",
        "placeholder_preset_name": "Preset name...",
        "btn_save": "Save",
        "lbl_saved_presets": "SAVED PRESETS",
        "lbl_no_presets": "No saved presets",
        "lbl_elements_bodies": "Elements: {total} (Bodies: {count})",
        "btn_apply": "Apply",
        "btn_delete": "Delete",
        "msg_restoring_preset": "Restoring preset '{name}'...",
        "msg_elements_selected": "Elements selected: {count}",
        "msg_preset_deleted": "Preset '{name}' deleted.",
        "err_enter_preset_name": "Enter preset name!",
        "err_selection_empty": "Selection is empty!",
        "err_nothing_to_save": "Nothing to save (select faces/edges first)!",
        "msg_preset_saved": "Preset '{name}' saved successfully.",
        "lbl_by_threshold": "BY LENGTH THRESHOLD (<=)",
        "lbl_threshold_mm": "Threshold (mm):",
        "btn_select_threshold": "Select edges <= threshold",
        "lbl_by_target": "BY TARGET LENGTH (EXACT)",
        "lbl_length_mm": "Length (mm):",
        "lbl_quick_tools": "QUICK TOOLS",
        "btn_select_shortest": "Select shortest edge",
        "btn_select_splits": "Select split points & edges",
        "lbl_file_display": "FILE: {name}",
        "lbl_unsaved_doc": "New document (Unsaved)"
    };

    function loadTranslations() {
        if (typeof api === 'undefined' || !api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;
        if (!/^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(currentLang)) return;

        const MOD_NAME = 'InspectorUI';

        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                api.path.join(baseDir, fileName),
                api.path.join(api.path.dirname(baseDir), 'localization', fileName),
            ];

            for (const p of candidates) {
                if (api.fs.existsSync(p)) {
                    Object.assign(langData, JSON.parse(api.fs.readFileSync(p, 'utf-8')));
                    break;
                }
            }
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }
    const t = (k) => langData[k] || k;

    function tFormat(k, params = {}) {
        let str = t(k);
        Object.keys(params).forEach(p => {
            str = str.replace(`{${p}}`, params[p]);
        });
        return str;
    }

    // Вспомогательная: извлечь все уникальные versionId из текущего выделения
    function getVersionIdsFromSelection(selected) {
        const ids = new Set();
        if (selected.solids) {
            [...selected.solids].forEach(s => { if (s.userData?.versionId) ids.add(s.userData.versionId); });
        }
        if (selected.sheets) {
            [...selected.sheets].forEach(s => { if (s.userData?.versionId) ids.add(s.userData.versionId); });
        }
        if (selected.ids) {
            [...selected.ids].forEach(id => {
                if (!id.startsWith('4:') && !id.startsWith('5:')) {
                    const parts = id.split(':');
                    if (parts.length >= 2) {
                        const match = parts[1].match(/^(\d+)/);
                        if (match) ids.add(parseInt(match[1], 10));
                    }
                }
            });
        }
        return Array.from(ids);
    }

    // findSplitPoints перенесен в Bridge.findSplitPoints
    // --- ГЛОБАЛЬНЫЕ ССЫЛКИ НА UI ---
    let win = null;
    let isWindowOpen = false;
    // Рендер-луп вынесен в Bridge.overlay
    let highlightTarget = null;
    let selectedHighlights = [];

    // Кэш цветов активной темы
    let accentColor = '#eab308';
    let supportingColor = '#db2777';

    function updateThemeColors() {
        const style = getComputedStyle(document.documentElement);

        let valAccent = style.getPropertyValue('--accent-500').trim() || style.getPropertyValue('--color-accent-500').trim();
        if (valAccent) {
            if (!valAccent.startsWith('#') && !valAccent.startsWith('rgb')) {
                const parts = valAccent.split(/[\s,]+/);
                if (parts.length === 3) valAccent = `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
            }
            accentColor = valAccent;
        }

        let valSupport = style.getPropertyValue('--supporting').trim() || style.getPropertyValue('--color-supporting').trim();
        if (valSupport) {
            if (!valSupport.startsWith('#') && !valSupport.startsWith('rgb')) {
                const parts = valSupport.split(/[\s,]+/);
                if (parts.length === 3) valSupport = `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
            }
            supportingColor = valSupport;
        }
    }

    function getVersionIdFromSelection(selected) {
        const ids = getVersionIdsFromSelection(selected);
        return ids.length > 0 ? ids[0] : null;
    }

    // --- ИНИЦИАЛИЗАЦИЯ CANVAS ---
    function setupCanvas() {
        if (!Bridge.overlay) return;
        Bridge.overlay.init();
        updateThemeColors();

        Bridge.overlay.styles.edgeNormal = accentColor;
        Bridge.overlay.styles.edgeDimmer = accentColor.replace('rgb', 'rgba').replace(')', ', 0.5)');
        Bridge.overlay.styles.faceStroke = supportingColor;
        Bridge.overlay.styles.vertexStroke = supportingColor;
    }


    function getSubGeometryPaths(typeKey, versionId, itemId) {
        const paths = [];
        try {
            const item = Bridge.lookupItem(versionId);
            if (!item || !item.model) return paths;
            const modelObj = item.model;

            if (typeKey === 'face') {
                const faces = Bridge.safeGetFaces(modelObj);
                const face = faces.find(f => f.Id() === itemId);
                if (face) {
                    const faceEdges = Bridge.safeGetEdges(face);
                    faceEdges.forEach(edge => {
                        paths.push(Bridge.getEdgePoints(edge, 15));
                    });
                }
            } else if (typeKey === 'edge') {
                const edges = Bridge.safeGetEdges(modelObj);
                const edge = edges.find(e => e.Id() === itemId);
                if (edge) {
                    paths.push(Bridge.getEdgePoints(edge, 25));
                }
            } else if (typeKey === 'vertex') {
                const vertices = Bridge.safeGetVertices(modelObj);
                const vertex = vertices.find(v => v.Id() === itemId);
                if (vertex) {
                    const p = vertex.GetPoint();
                    const arr = new Float32Array(3);
                    arr[0] = p.x; arr[1] = p.y; arr[2] = p.z;
                    paths.push(arr);
                }
            } else if (typeKey === 'curveCV' || typeKey === 'shellCV') {
                const cvsCol = item.cvs || (item.view && (item.view.cvs || item.view._cvs));
                if (cvsCol) {
                    let pt = null;
                    if (typeof cvsCol.GetPoints === 'function') {
                        try {
                            if (typeof cvsCol.GetIds === 'function') {
                                const ids = Bridge.getGroupItems(cvsCol.GetIds());
                                const idx = ids.indexOf(itemId);
                                if (idx !== -1) {
                                    const pts = cvsCol.GetPoints();
                                    pt = typeof pts.Get === 'function' ? pts.Get(idx) : pts[idx];
                                }
                            }
                        } catch (e) { }
                    }
                    if (!pt) {
                        try {
                            const cvObj = typeof cvsCol.get === 'function' ? cvsCol.get(itemId) : (typeof cvsCol.lookup === 'function' ? cvsCol.lookup(itemId) : null);
                            if (cvObj && cvObj.position) pt = cvObj.position;
                        } catch (e) { }
                    }
                    if (pt) {
                        const arr = new Float32Array(3);
                        arr[0] = typeof pt.x === 'function' ? pt.x() : (pt.x !== undefined ? pt.x : pt[0]);
                        arr[1] = typeof pt.y === 'function' ? pt.y() : (pt.y !== undefined ? pt.y : pt[1]);
                        arr[2] = typeof pt.z === 'function' ? pt.z() : (pt.z !== undefined ? pt.z : pt[2]);
                        paths.push(arr);
                    }
                }
            }
        } catch (e) {
            console.error('[Highlight Paths ERROR]', e);
        }
        return paths;
    }

    const triggerHighlight = (typeKey, versionId, itemId) => {
        const paths = getSubGeometryPaths(typeKey, versionId, itemId);
        if (paths.length > 0) {
            highlightTarget = { typeKey, paths };
            if (Bridge.overlay && Bridge.overlay.setChannel) {
                Bridge.overlay.setChannel('inspector_hover', { typeKey, paths, isDimmer: false });
            }
        }
    };

    const clearHighlight = () => {
        highlightTarget = null;
        if (Bridge.overlay && Bridge.overlay.clearChannel) {
            Bridge.overlay.clearChannel('inspector_hover');
        }
    };

    // Оптимизированное обновление геометрии подсветки выделения (группировка O(1) с Maps)
    function updateSelectedHighlights() {
        if (!isWindowOpen) return;
        const selectedIds = Bridge.getSelectedIds();

        // 1. Синхронизируем selectedViaInspector
        if (Bridge.selectedViaInspector) {
            const activeIds = new Set();
            selectedIds.forEach(id => {
                const parts = id.split(':');
                if (parts.length >= 2) {
                    activeIds.add(parts[1]);
                }
            });
            for (const idStr of Bridge.selectedViaInspector) {
                if (!activeIds.has(idStr)) {
                    Bridge.selectedViaInspector.delete(idStr);
                }
            }
        }

        const newHighlights = [];

        // 2. Группируем по versionId для минимизации вызовов C++
        const groupedByVersion = {};
        for (const fullId of selectedIds) {
            const [prefix, idStr] = fullId.split(':');
            if (Bridge.selectedViaInspector && !Bridge.selectedViaInspector.has(idStr)) {
                continue;
            }
            const match = idStr.match(/^(\d+)([fevc])(\d+)$/i);
            if (!match) continue;
            const versionId = parseInt(match[1], 10);
            const letter = match[2].toLowerCase();
            const entityId = parseInt(match[3], 10);

            if (!groupedByVersion[versionId]) groupedByVersion[versionId] = [];
            groupedByVersion[versionId].push({ letter, entityId });
        }

        // 3. Выборка геометрии один раз на тело с индексацией в Map
        Object.keys(groupedByVersion).forEach(versionIdStr => {
            const versionId = parseInt(versionIdStr, 10);
            const selections = groupedByVersion[versionId];
            const item = Bridge.lookupItem(versionId);
            if (!item || !item.model) return;

            const modelObj = item.model;

            let facesMap = null;
            let edgesMap = null;
            let verticesMap = null;

            selections.forEach(sel => {
                let typeKey = '';
                let entity = null;

                if (sel.letter === 'f') {
                    typeKey = 'face';
                    if (!facesMap) {
                        facesMap = new Map();
                        const faces = Bridge.safeGetFaces(modelObj);
                        faces.forEach(f => facesMap.set(f.Id(), f));
                    }
                    entity = facesMap.get(sel.entityId);
                } else if (sel.letter === 'e') {
                    typeKey = 'edge';
                    if (!edgesMap) {
                        edgesMap = new Map();
                        const edges = Bridge.safeGetEdges(modelObj);
                        edges.forEach(e => edgesMap.set(e.Id(), e));
                    }
                    entity = edgesMap.get(sel.entityId);
                } else if (sel.letter === 'v') {
                    typeKey = 'vertex';
                    if (!verticesMap) {
                        verticesMap = new Map();
                        const vertices = Bridge.safeGetVertices(modelObj);
                        vertices.forEach(v => verticesMap.set(v.Id(), v));
                    }
                    entity = verticesMap.get(sel.entityId);
                } else if (sel.letter === 'c') {
                    const isCurve = item.view?.constructor?.name === 'Curve' || modelObj.constructor?.name === 'WireBody';
                    typeKey = isCurve ? 'curveCV' : 'shellCV';
                }

                const paths = [];
                if (typeKey === 'face' && entity) {
                    const faceEdges = Bridge.safeGetEdges(entity);
                    faceEdges.forEach(edge => {
                        paths.push(Bridge.getEdgePoints(edge, 15));
                    });
                } else if (typeKey === 'edge' && entity) {
                    paths.push(Bridge.getEdgePoints(entity, 25));
                } else if (typeKey === 'vertex' && entity) {
                    const p = entity.GetPoint();
                    const arr = new Float32Array(3);
                    arr[0] = p.x; arr[1] = p.y; arr[2] = p.z;
                    paths.push(arr);
                } else if (typeKey === 'curveCV' || typeKey === 'shellCV') {
                    const cvsCol = item.cvs || (item.view && (item.view.cvs || item.view._cvs));
                    if (cvsCol) {
                        let pt = null;
                        if (typeof cvsCol.GetPoints === 'function') {
                            try {
                                if (typeof cvsCol.GetIds === 'function') {
                                    const ids = Bridge.getGroupItems(cvsCol.GetIds());
                                    const idx = ids.indexOf(sel.entityId);
                                    if (idx !== -1) {
                                        const pts = cvsCol.GetPoints();
                                        pt = typeof pts.Get === 'function' ? pts.Get(idx) : pts[idx];
                                    }
                                }
                            } catch (e) { }
                        }
                        if (!pt) {
                            try {
                                pt = typeof cvsCol.lookup === 'function' ? cvsCol.lookup(sel.entityId) : cvsCol.get(sel.entityId);
                                if (pt && pt.position) pt = pt.position;
                            } catch (e) { }
                        }
                        if (pt) {
                            const arr = new Float32Array(3);
                            arr[0] = typeof pt.x === 'function' ? pt.x() : (pt.x !== undefined ? pt.x : pt[0]);
                            arr[1] = typeof pt.y === 'function' ? pt.y() : (pt.y !== undefined ? pt.y : pt[1]);
                            arr[2] = typeof pt.z === 'function' ? pt.z() : (pt.z !== undefined ? pt.z : pt[2]);
                            paths.push(arr);
                        }
                    }
                }

                if (paths.length > 0) {
                    newHighlights.push({ typeKey, paths });
                }
            });
        });

        selectedHighlights = newHighlights;

        // Обновляем каналы оверлея
        if (Bridge.overlay && Bridge.overlay.setChannel) {
            const selectedGrouped = {};
            selectedHighlights.forEach(hl => {
                if (!selectedGrouped[hl.typeKey]) selectedGrouped[hl.typeKey] = [];
                selectedGrouped[hl.typeKey].push(...hl.paths);
            });

            const validTypes = ['face', 'edge', 'vertex', 'curveCV', 'shellCV', '3', '7', '8', '9', '10'];
            validTypes.forEach(typeKey => {
                if (selectedGrouped[typeKey] && selectedGrouped[typeKey].length > 0) {
                    Bridge.overlay.setChannel('inspector_selected_' + typeKey, { typeKey: typeKey, paths: selectedGrouped[typeKey], isDimmer: true });
                } else {
                    Bridge.overlay.clearChannel('inspector_selected_' + typeKey);
                }
            });
        }
    }

    // --- ФУНКЦИИ ОБНОВЛЕНИЯ ДАННЫХ ---

    let lastClicked = { typeKey: null, versionId: null, id: null };

    function parseSelectedId(id) {
        const parts = id.split(':');
        if (parts.length < 2) return null;
        const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
        if (match) {
            return {
                versionId: parseInt(match[1], 10),
                letter: match[2].toLowerCase(),
                entityId: parseInt(match[3], 10)
            };
        }
        return null;
    }

    // Вкладка 1: Объекты
    const updateBodiesPane = () => {
        const pane = document.getElementById('pcmc-bodies-pane');
        if (!pane) return;

        // Сохраняем позиции прокрутки перед очисткой
        const scrollPositions = new Map();
        scrollPositions.set('__main__', pane.scrollTop);
        pane.querySelectorAll('[data-scroll-key]').forEach(area => {
            scrollPositions.set(area.getAttribute('data-scroll-key'), area.scrollTop);
        });

        pane.innerHTML = '';

        const selected = Bridge.getSelected();
        if (!selected) return;

        const versionIds = getVersionIdsFromSelection(selected);
        if (versionIds.length === 0) {
            pane.innerHTML = `<div style="color: rgb(var(--neutral-500)); font-size:11px; text-align:center; margin-top:40px;">${t('lbl_select_body')}</div>`;
            return;
        }

        const selectedIds = Bridge.getSelectedIds();

        // Оптимизация O(1) поиска: собираем Set из "versionId:entityId"
        const selectedKeys = new Set();
        selectedIds.forEach(id => {
            const parts = id.split(':');
            if (parts.length < 2) return;
            const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
            if (match) {
                const vId = parseInt(match[1], 10);
                const entId = parseInt(match[3], 10);
                selectedKeys.add(`${vId}:${entId}`);
            }
        });

        const topBar = document.createElement('div');
        topBar.style.cssText = 'display:flex; justify-content:flex-end; padding: 4px 8px; border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); margin-bottom: 4px;';
        const clearLink = document.createElement('span');
        clearLink.id = 'pcmc-clear-sel-link';
        clearLink.style.cssText = 'color:#ff5555; font-size:10px; font-weight:normal; cursor:pointer; text-decoration:underline;';
        clearLink.textContent = t('lbl_clear_selection');
        clearLink.onclick = (e) => {
            e.stopPropagation();
            window.__editor.selection.selected.removeAll();
            if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();
            window.__pcmc_panel_listener();
        };
        topBar.appendChild(clearLink);
        pane.appendChild(topBar);

        versionIds.forEach(versionId => {
            const item = Bridge.lookupItem(versionId);
            if (!item || !item.view) return;

            const bodyView = item.view;
            const cname = bodyView.constructor?.name;
            const type = cname === 'Solid' ? 'solid' : (cname === 'Sheet' ? 'sheet' : 'curve');

            const dbKey = Bridge.nodes.item2key(bodyView);
            const bodyName = Bridge.nodes.getName(dbKey) || Bridge.getFolderName(dbKey / 256) || "Unnamed";
            const folderPath = Bridge.getParentFolderPath(dbKey);
            const subgeo = Bridge.getBodySubGeometry(versionId);

            const cppId = item.model?.Id() || "N/A";

            const bodyContainer = document.createElement('div');
            bodyContainer.style.cssText = 'padding:6px; background: rgb(var(--neutral-50) / 0.02); border:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); border-radius:6px; margin-bottom:8px; display:flex; flex-direction:column; gap:4px;';

            const infoDiv = document.createElement('div');
            infoDiv.style.cssText = 'font-size:11px; display:flex; flex-direction:column; gap:2px;';
            infoDiv.innerHTML = `
                <div style="font-weight:bold; color: rgb(var(--accent-400)); font-size:11px;">
                    <span>${escapeHtml(bodyName)}</span>
                </div>
                <div style="color: rgb(var(--neutral-300)); font-size:10px;">${t('lbl_folders')}: <b>${escapeHtml(folderPath || "Scene")}</b></div>
                <div style="color: rgb(var(--neutral-400)); font-size:9px;">versionId: ${versionId} · dbKey: ${dbKey} · ${t('lbl_core_id')}: <b>${bodyView.userData?.entityId || cppId}</b></div>
            `;
            bodyContainer.appendChild(infoDiv);

            if (subgeo) {
                const renderGroup = (titleText, items, typeKey) => {
                    if (items.length === 0) return;
                    const groupDiv = document.createElement('div');
                    groupDiv.style.marginTop = '6px';

                    const head = document.createElement('div');
                    head.textContent = `${titleText} (${items.length})`;
                    head.style.cssText = 'font-weight:bold; font-size:9px; color: rgb(var(--neutral-500)); margin-bottom:3px; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); padding-bottom:1px; text-transform:uppercase;';
                    groupDiv.appendChild(head);

                    const itemsWrap = document.createElement('div');
                    itemsWrap.className = 'pcmc-scroll-area';
                    itemsWrap.setAttribute('data-scroll-key', `${versionId}:${typeKey}`);
                    itemsWrap.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px; max-height:80px; padding:2px; box-sizing:border-box;';

                    items.forEach(it => {
                        const btn = document.createElement('button');
                        const hasPId = it.persistentId !== undefined && it.persistentId !== null;
                        btn.textContent = hasPId ? `${it.id} [P:${it.persistentId}]` : it.id;
                        btn.title = `Dynamic ID: ${it.id}${hasPId ? `\nPersistent ID: ${it.persistentId}` : ''}`;

                        // Быстрый поиск в Set вместо вложенного цикла O(N) с регулярными выражениями
                        const isSelected = selectedKeys.has(`${versionId}:${it.id}`);

                        btn.style.cssText = isSelected
                            ? 'background: rgb(var(--accent-500) / 0.2); border: 1px solid rgb(var(--accent-500) / 0.4); border-radius: 3px; color: rgb(var(--accent-400)); font-weight: bold; font-size: 9px; padding: 2px 5px; cursor: pointer;'
                            : 'background: rgb(var(--neutral-50) / 0.05); border: 1px solid rgb(var(--neutral-50) / 0.05); border-radius: 3px; color: rgb(var(--neutral-200)); font-size: 9px; padding: 2px 5px; cursor: pointer;';

                        btn.onmouseover = () => {
                            btn.style.background = 'rgb(var(--accent-500) / 0.2)';
                            triggerHighlight(typeKey, versionId, it.id);
                        };
                        btn.onmouseout = () => {
                            btn.style.background = isSelected ? 'rgb(var(--accent-500) / 0.2)' : 'rgb(var(--neutral-50) / 0.05)';
                            clearHighlight();
                        };
                        btn.onclick = async (e) => {
                            e.stopPropagation();
                            clearHighlight();

                            try {
                                const currentIndex = items.findIndex(itemIt => itemIt.id === it.id);

                                if (e.shiftKey && lastClicked.typeKey === typeKey && lastClicked.versionId === versionId) {
                                    const lastIndex = items.findIndex(itemIt => itemIt.id === lastClicked.id);
                                    if (lastIndex !== -1) {
                                        const start = Math.min(lastIndex, currentIndex);
                                        const end = Math.max(lastIndex, currentIndex);

                                        if (window.__pcmc_panel_listener) {
                                            try { Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener); } catch (err) { }
                                        }

                                        try {
                                            const targets = [];
                                            for (let k = start; k <= end; k++) {
                                                targets.push({ type: typeKey, bodyVersionId: versionId, entityId: items[k].id });
                                            }
                                            await Bridge.selectSubGeometryBatch(targets, false);
                                        } finally {
                                            if (window.__pcmc_panel_listener) {
                                                try { Bridge.onSelectionChanged(window.__pcmc_panel_listener); } catch (err) { }
                                                window.__pcmc_panel_listener();
                                            }
                                        }
                                    } else {
                                        await Bridge.selectSubGeometry(typeKey, versionId, it.id, false);
                                    }
                                } else if (isSelected && (e.ctrlKey || e.metaKey)) {
                                    const currentIds = Bridge.getSelectedIds();
                                    const remaining = [];

                                    const getTypeKey = (letter, vId) => {
                                        if (letter === 'f') return 'face';
                                        if (letter === 'e') return 'edge';
                                        if (letter === 'v') return 'vertex';
                                        if (letter === 'c') {
                                            const body = Bridge.lookupItem(vId);
                                            const isCurve = body?.view?.constructor?.name === 'Curve' || body?.model?.constructor?.name === 'WireBody';
                                            return isCurve ? 'curveCV' : 'shellCV';
                                        }
                                        return null;
                                    };

                                    currentIds.forEach(id => {
                                        const parsed = parseSelectedId(id);
                                        if (parsed) {
                                            if (parsed.versionId === versionId && parsed.entityId === it.id) {
                                                return;
                                            }
                                            const tKey = getTypeKey(parsed.letter, parsed.versionId);
                                            if (tKey) {
                                                remaining.push({ type: tKey, bodyVersionId: parsed.versionId, entityId: parsed.entityId });
                                            }
                                        }
                                    });

                                    if (window.__pcmc_panel_listener) {
                                        try { Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener); } catch (err) { }
                                    }

                                    try {
                                        if (remaining.length > 0) {
                                            await Bridge.selectSubGeometryBatch(remaining, false);
                                        } else {
                                            Bridge._editor.selection.selected.removeAll();
                                            if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();
                                        }
                                    } finally {
                                        if (window.__pcmc_panel_listener) {
                                            try { Bridge.onSelectionChanged(window.__pcmc_panel_listener); } catch (err) { }
                                            window.__pcmc_panel_listener();
                                        }
                                    }
                                } else if (e.ctrlKey || e.metaKey) {
                                    await Bridge.selectSubGeometry(typeKey, versionId, it.id, true);
                                } else {
                                    await Bridge.selectSubGeometry(typeKey, versionId, it.id, false);
                                }

                                if (!(e.shiftKey && lastClicked.typeKey === typeKey && lastClicked.versionId === versionId)) {
                                    lastClicked = { typeKey, versionId, id: it.id };
                                }
                            } catch (err) {
                                console.error("[Inspector UI Selection Error]", err);
                            }

                            if (document.activeElement) document.activeElement.blur();
                            setTimeout(() => {
                                if (window.__pcmc_panel_listener) window.__pcmc_panel_listener();
                            }, 30);
                        };
                        itemsWrap.appendChild(btn);
                    });

                    groupDiv.appendChild(itemsWrap);
                    bodyContainer.appendChild(groupDiv);
                };

                renderGroup(t('lbl_faces'), subgeo.faces, 'face');
                renderGroup(t('lbl_edges'), subgeo.edges, 'edge');
                renderGroup(t('lbl_vertices'), subgeo.vertices, 'vertex');
                renderGroup(t('lbl_cvs'), subgeo.cvs, type === 'curve' ? 'curveCV' : 'shellCV');
            }
            pane.appendChild(bodyContainer);
        });

        // Восстанавливаем сохраненные позиции прокрутки
        if (scrollPositions.has('__main__')) {
            pane.scrollTop = scrollPositions.get('__main__');
        }
        pane.querySelectorAll('[data-scroll-key]').forEach(area => {
            const key = area.getAttribute('data-scroll-key');
            if (key && scrollPositions.has(key)) {
                area.scrollTop = scrollPositions.get(key);
            }
        });
    };

    // Вкладка 2: Спеки (Суб-геометрия)
    const updateSubgeoPane = async () => {
        const pane = document.getElementById('pcmc-subgeo-pane');
        if (!pane) return;
        pane.innerHTML = '';

        const selectedIds = Bridge.getSelectedIds();
        if (selectedIds.length === 0) {
            pane.innerHTML = `<div style="color: rgb(var(--neutral-500)); font-size:11px; text-align:center; margin-top:40px;">${t('lbl_select_element')}</div>`;
            return;
        }

        const typePrefixes = {
            '0': 'Edge / Segment',
            '2': 'Face',
            '3': 'Region',
            '4': 'Solid',
            '5': 'Sheet',
            '6': 'Curve',
            '7': isBeta ? 'CurveVertex' : 'Segment',
            '8': isBeta ? 'CurveCV' : 'CurveVertex',
            '9': isBeta ? 'ShellCV' : 'CurveCV',
            '10': 'ShellCV'
        };

        const formatV = (v, scale = 1000) => v ? `X: ${(v.x * scale).toFixed(3)} · Y: ${(v.y * scale).toFixed(3)} · Z: ${(v.z * scale).toFixed(3)}` : "N/A";
        const displayLimit = Math.min(selectedIds.length, 5);

        for (let i = 0; i < displayLimit; i++) {
            const fullId = selectedIds[i];
            const details = await Bridge.getGeometryDetails(fullId);
            if (!details) continue;

            const detailsDiv = document.createElement('div');
            detailsDiv.style.cssText = 'display:flex; flex-direction:column; gap:4px; font-size:11px; padding: 6px; background: rgb(var(--neutral-50) / 0.02); border: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); border-radius:4px; margin-bottom: 8px;';
            const typeLabel = typePrefixes[details.type] || `Element (${details.type})`;

            let geomData = `
                <div style="font-weight:bold; color: rgb(var(--accent-400)); font-size:11px;">[#${i + 1}] ${escapeHtml(typeLabel)}</div>
                <div style="color: rgb(var(--neutral-300));">Parent: "${escapeHtml(details.parentName)}" (ID: ${escapeHtml(details.parentId)})</div>
                <div style="color: rgb(var(--neutral-400)); font-size: 10px;">Folder Path: ${escapeHtml(details.folderPath || "Scene")}</div>
                <div style="color: rgb(var(--neutral-400)); font-size: 10px;">Core ID: <b>${escapeHtml(details.entityId !== null ? details.entityId : "Entire Body")}</b></div>
            `;

            if (details.identifier !== undefined && details.identifier !== null) {
                geomData += `<div style="color:#00ff55;">Topological ID: <b>${escapeHtml(details.identifier)}</b></div>`;
            }

            if (details.volume !== undefined) {
                geomData += `<div>${t('lbl_volume')}: <b>${(details.volume * 1e9).toFixed(3)} mm³</b></div>`;
            }
            if (details.area !== undefined) {
                geomData += `<div>${t('lbl_area')}: <b>${(details.area * 1e6).toFixed(3)} mm²</b></div>`;
            }
            if (details.surfaceArea !== undefined) {
                geomData += `<div>${t('lbl_surface_area')}: <b>${(details.surfaceArea * 1e6).toFixed(3)} mm²</b></div>`;
            }
            if (details.length !== undefined) {
                geomData += `<div>${t('lbl_length')}: <b>${(details.length * 1000).toFixed(3)} mm</b></div>`;
            }
            if (details.perimeter !== undefined) {
                geomData += `<div>${t('lbl_perimeter')}: <b>${(details.perimeter * 1000).toFixed(3)} mm</b></div>`;
            }
            if (details.centroid) {
                geomData += `<div>${t('lbl_centroid')}: <span style="color: rgb(var(--accent-400)); font-family:monospace; font-size:9px;">${formatV(details.centroid)} mm</span></div>`;
            }
            if (details.normal) {
                geomData += `<div>${t('lbl_normal')}: <span style="color:#ffaa00; font-family:monospace; font-size:9px;">${formatV(details.normal, 1)}</span></div>`;
            }
            if (details.tangent) {
                geomData += `<div>${t('lbl_tangent')}: <span style="color:#00ff55; font-family:monospace; font-size:9px;">${formatV(details.tangent, 1)}</span></div>`;
            }
            if (details.tangents) {
                details.tangents.forEach((tData) => {
                    const label = tData.type === 'in' ? t('lbl_tangent_in') : t('lbl_tangent_out');
                    geomData += `<div>${label}: <span style="color:#00ff55; font-family:monospace; font-size:9px;">${formatV(tData.vector, 1)}</span></div>`;
                });
            }
            if (details.geometryType) {
                geomData += `<div>${t('lbl_geometry')}: <b>${escapeHtml(details.geometryType)}</b></div>`;
            }
            if (details.facesCount !== undefined && details.facesCount !== null) {
                geomData += `<div>${t('lbl_adjacent_faces')}: <b>${details.facesCount}</b></div>`;
            }
            if (details.isLaminar !== undefined && details.isLaminar !== null) {
                geomData += `<div>${t('lbl_laminar_boundary')}: <b>${details.isLaminar ? t('lbl_yes') : t('lbl_no')}</b></div>`;
            }
            if (details.radius !== undefined && details.radius !== null) {
                geomData += `<div>${t('lbl_radius')}: <b>${(details.radius * 1000).toFixed(3)} mm</b></div>`;
            }
            if (details.explicitCVsCount !== undefined && details.explicitCVsCount > 0) {
                geomData += `<div>${t('lbl_associated_cvs')}: <b>${details.explicitCVsCount}</b></div>`;
            }
            if (details.nurbs) {
                if (details.nurbs.degreeU !== undefined) {
                    geomData += `
                        <div style="margin-top:4px; padding:4px; background: rgb(var(--neutral-900) / 0.3); border-radius:3px; display:flex; flex-direction:column; gap:1px; font-size:10px;">
                            <div>${t('lbl_degree_u')}: ${details.nurbs.degreeU} · V: ${details.nurbs.degreeV}</div>
                            <div>${t('lbl_spans_u')}: ${details.nurbs.spansU} · V: ${details.nurbs.spansV}</div>
                            <div>${t('lbl_vertices_u')}: ${details.nurbs.vertsU} · V: ${details.nurbs.vertsV}</div>
                            <div>${t('lbl_rational')}: ${details.nurbs.isRational ? t('lbl_yes') : t('lbl_no')}</div>
                        </div>
                    `;
                } else {
                    geomData += `
                        <div style="margin-top:4px; padding:4px; background: rgb(var(--neutral-900) / 0.3); border-radius:3px; display:flex; flex-direction:column; gap:1px; font-size:10px;">
                            <div>${t('lbl_degree')}: ${details.nurbs.degree} · ${t('lbl_spans')}: ${details.nurbs.spans}</div>
                            <div>${t('lbl_closed')}: ${(details.isPeriodic || details.nurbs.periodic) ? t('lbl_yes') : t('lbl_no')} · ${t('lbl_rational')}: ${details.nurbs.rational ? t('lbl_yes') : t('lbl_no')}</div>
                            ${details.nurbs.controlPointsCount ? `<div>${t('lbl_control_points')}: ${details.nurbs.controlPointsCount}</div>` : ''}
                        </div>
                    `;
                }
            }
            if (details.ngonDetails) {
                geomData += `
                    <div style="margin-top:4px; padding:4px; background: rgb(var(--accent-500) / 0.1); border:1px solid rgb(var(--accent-500) / 0.2); border-radius:3px; display:flex; flex-direction:column; gap:1px; font-size:10px;">
                        <div style="color:#ffaa00; font-weight:bold;">${details.ngonDetails.objectType} (N-Gon)</div>
                        <div>${t('lbl_sides')}: ${details.ngonDetails.sidesCount} · ${t('lbl_vertices_count')}: ${details.ngonDetails.verticesCount}</div>
                    </div>
                `;
            }
            if (details.resolvedVertices && details.resolvedVertices.length > 0) {
                geomData += `
                    <div class="pcmc-scroll-area" style="margin-top:4px; max-height:80px; padding:2px; display:flex; flex-direction:column; gap:1px; border-top: 1px dashed rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3));">
                        <div style="color: rgb(var(--neutral-400)); font-size:9px; text-transform:uppercase; font-weight:bold; margin-bottom:2px;">Vertices:</div>
                `;
                details.resolvedVertices.forEach((v) => {
                    geomData += `<div style="font-family:monospace; font-size:9px;">[ID: ${v.id}] ${formatV(v.coords)}</div>`;
                });
                geomData += `</div>`;
            }

            detailsDiv.innerHTML = geomData;
            pane.appendChild(detailsDiv);
        }

        if (selectedIds.length > displayLimit) {
            const moreDiv = document.createElement('div');
            moreDiv.style.cssText = 'text-align:center; color: rgb(var(--neutral-500)); font-size:10px; margin-top:40px;';
            moreDiv.textContent = `... and ${selectedIds.length - displayLimit} more selected elements`;
            pane.appendChild(moreDiv);
        }
    };

    // --- ИНИЦИАЛИЗАЦИЯ ВКЛАДОК ---
    window.__pcmc_edge_threshold = 10.0;
    window.__pcmc_edge_target = 10.0;
    window.__pcmc_edge_tolerance = 0.05;

    const tabsData = [
        {
            label: t('tab_objects'),
            content: (pane) => {
                pane.id = 'pcmc-bodies-pane';
                pane.classList.add('pcmc-scroll-area');
                pane.style.flexDirection = 'column';
                pane.style.width = '100%';
                pane.style.height = '100%';
                pane.style.gap = '4px';
                setTimeout(updateBodiesPane, 20);
            }
        },
        {
            label: t('tab_specs'),
            content: (pane) => {
                pane.id = 'pcmc-subgeo-pane';
                pane.classList.add('pcmc-scroll-area');
                pane.style.flexDirection = 'column';
                pane.style.width = '100%';
                pane.style.height = '100%';
                pane.style.gap = '4px';
                setTimeout(updateSubgeoPane, 20);
            }
        },
        {
            label: t('tab_edges'),
            content: (pane) => {
                pane.classList.add('pcmc-scroll-area');
                pane.style.flexDirection = 'column';
                pane.style.width = '100%';
                pane.style.height = '100%';
                pane.style.gap = '8px';
                pane.style.padding = '10px';
                pane.style.boxSizing = 'border-box';

                const thLabel = document.createElement('div');
                thLabel.textContent = t('lbl_by_threshold');
                thLabel.style.cssText = 'font-size:10px; font-weight:bold; color: rgb(var(--neutral-400)); border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); padding-bottom:2px;';
                pane.appendChild(thLabel);

                const inputRow1 = UI.createInputRow({
                    label: t('lbl_threshold_mm'),
                    type: 'number',
                    value: window.__pcmc_edge_threshold,
                    step: 0.5,
                    min: 0,
                    onChange: (val) => { window.__pcmc_edge_threshold = parseFloat(val) || 0; }
                });
                UI.preventGlobalHotkeys(inputRow1.input);
                pane.appendChild(inputRow1.wrapper);

                const selectAllBtn = document.createElement('button');
                selectAllBtn.className = 'pcmc-btn pcmc-btn-primary';
                selectAllBtn.textContent = t('btn_select_threshold');
                selectAllBtn.style.cssText = 'width: 100%; justify-content: center; font-weight: bold; font-size: 11px; margin-top: 4px;';

                selectAllBtn.onclick = async (e) => {
                    e.stopPropagation();
                    const pk = window.PK || window.PK_STOLEN;
                    const selected = Bridge.getSelected();
                    const versionId = getVersionIdFromSelection(selected);

                    if (versionId === null || versionId === undefined) return UI.showToast(t('err_select_body_edges'), "warning");

                    const item = Bridge.lookupItem(versionId);
                    if (!item || !item.model) return;

                    const edges = Bridge.safeGetEdges(item.model);
                    if (edges.length === 0) return UI.showToast(t('err_no_edges'), "warning");

                    const maxLenM = window.__pcmc_edge_threshold / 1000.0;
                    UI.showToast(t('msg_calculating'), 'info');

                    try {
                        const edgeLengths = [];
                        for (let j = 0; j < edges.length; j++) {
                            const edgeId = edges[j].Id();
                            const mass = await Bridge.evalMass([edgeId]);
                            edgeLengths.push({ id: edgeId, length: mass.amountSum });
                        }

                        const matching = edgeLengths.filter(el => el.length <= maxLenM);
                        if (matching.length === 0) return UI.showToast(tFormat('err_no_edges_threshold', { val: window.__pcmc_edge_threshold }), 'warning');

                        Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener);

                        try {
                            UI.showToast(tFormat('msg_selected_edges', { val: matching.length }), 'success');
                            window.__editor.selection.selected.removeAll();
                            if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();
                            Bridge.setSelectionMode("selection:mode:set:edge");

                            for (let j = 0; j < matching.length; j++) {
                                await Bridge.selectSubGeometry('edge', versionId, matching[j].id, j > 0);
                            }
                        } finally {
                            Bridge.onSelectionChanged(window.__pcmc_panel_listener);
                            window.__pcmc_panel_listener();
                            if (document.activeElement) document.activeElement.blur();
                        }
                    } catch (err) {
                        console.error(err);
                        UI.showToast(t('err_kernel'), "danger");
                        Bridge.onSelectionChanged(window.__pcmc_panel_listener);
                    }
                };
                pane.appendChild(selectAllBtn);

                const spacer = document.createElement('div');
                spacer.style.height = '8px';
                pane.appendChild(spacer);

                const targetLabel = document.createElement('div');
                targetLabel.textContent = t('lbl_by_target');
                targetLabel.style.cssText = 'font-size:10px; font-weight:bold; color: rgb(var(--neutral-400)); border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); padding-bottom:2px;';
                pane.appendChild(targetLabel);

                const inputTarget = UI.createInputRow({
                    label: t('lbl_length_mm'),
                    type: 'number',
                    value: window.__pcmc_edge_target,
                    step: 0.5,
                    min: 0,
                    onChange: (val) => { window.__pcmc_edge_target = parseFloat(val) || 0; }
                });
                UI.preventGlobalHotkeys(inputTarget.input);
                pane.appendChild(inputTarget.wrapper);

                const inputTolerance = UI.createInputRow({
                    label: t('lbl_tolerance'),
                    type: 'number',
                    value: window.__pcmc_edge_tolerance,
                    step: 0.01,
                    min: 0,
                    onChange: (val) => { window.__pcmc_edge_tolerance = parseFloat(val) || 0; }
                });
                UI.preventGlobalHotkeys(inputTolerance.input);
                pane.appendChild(inputTolerance.wrapper);

                const selectTargetBtn = document.createElement('button');
                selectTargetBtn.className = 'pcmc-btn';
                selectTargetBtn.textContent = t('btn_select_target_len');
                selectTargetBtn.style.cssText = 'width: 100%; justify-content: center; font-weight: bold; font-size: 11px; margin-top: 4px; background: rgba(234, 179, 8, 0.15); border: 1px solid #eab308; color: #eab308;';

                selectTargetBtn.onclick = async (e) => {
                    e.stopPropagation();
                    const pk = window.PK || window.PK_STOLEN;
                    const selected = Bridge.getSelected();
                    const versionId = getVersionIdFromSelection(selected);

                    if (versionId === null || versionId === undefined) return UI.showToast(t('err_select_body_edges'), "warning");

                    const item = Bridge.lookupItem(versionId);
                    if (!item || !item.model) return;

                    const edges = Bridge.safeGetEdges(item.model);
                    if (edges.length === 0) return UI.showToast(t('err_no_edges'), "warning");

                    const targetM = window.__pcmc_edge_target / 1000.0;
                    const toleranceM = window.__pcmc_edge_tolerance / 1000.0;
                    UI.showToast(t('msg_calculating'), 'info');

                    try {
                        const edgeLengths = [];
                        for (let j = 0; j < edges.length; j++) {
                            const edgeId = edges[j].Id();
                            const mass = await Bridge.evalMass([edgeId]);
                            edgeLengths.push({ id: edgeId, length: mass.amountSum });
                        }

                        const matching = edgeLengths.filter(el => Math.abs(el.length - targetM) <= toleranceM);
                        if (matching.length === 0) {
                            return UI.showToast(tFormat('err_no_edges_target', { val: window.__pcmc_edge_target, tolerance: window.__pcmc_edge_tolerance }), 'warning');
                        }

                        Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener);

                        try {
                            UI.showToast(tFormat('msg_selected_edges', { val: matching.length }), 'success');
                            window.__editor.selection.selected.removeAll();
                            if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();
                            Bridge.setSelectionMode("selection:mode:set:edge");

                            for (let j = 0; j < matching.length; j++) {
                                await Bridge.selectSubGeometry('edge', versionId, matching[j].id, j > 0);
                            }
                        } finally {
                            Bridge.onSelectionChanged(window.__pcmc_panel_listener);
                            window.__pcmc_panel_listener();
                            if (document.activeElement) document.activeElement.blur();
                        }
                    } catch (err) {
                        console.error(err);
                        UI.showToast(t('err_kernel'), "danger");
                        Bridge.onSelectionChanged(window.__pcmc_panel_listener);
                    }
                };
                pane.appendChild(selectTargetBtn);

                const spacer2 = document.createElement('div');
                spacer2.style.height = '8px';
                pane.appendChild(spacer2);

                const utilLabel = document.createElement('div');
                utilLabel.textContent = t('lbl_quick_tools');
                utilLabel.style.cssText = 'font-size:10px; font-weight:bold; color: rgb(var(--neutral-400)); border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); padding-bottom:2px;';
                pane.appendChild(utilLabel);

                const selectShortestBtn = document.createElement('button');
                selectShortestBtn.className = 'pcmc-btn pcmc-btn-danger';
                selectShortestBtn.textContent = t('btn_select_shortest');
                selectShortestBtn.style.cssText = 'width: 100%; justify-content: center; font-weight: bold; font-size: 11px; margin-top: 4px;';

                selectShortestBtn.onclick = async (e) => {
                    e.stopPropagation();
                    const pk = window.PK || window.PK_STOLEN;
                    const selected = Bridge.getSelected();
                    const versionId = getVersionIdFromSelection(selected);

                    if (versionId === null || versionId === undefined) return UI.showToast(t('err_select_solid_sheet'), "warning");

                    const item = Bridge.lookupItem(versionId);
                    if (!item || !item.model) return;

                    const edges = Bridge.safeGetEdges(item.model);
                    if (edges.length === 0) return UI.showToast(t('err_no_edges'), "warning");

                    UI.showToast(t('msg_finding_shortest'), 'info');
                    try {
                        const edgeLengths = [];
                        for (let j = 0; j < edges.length; j++) {
                            const edgeId = edges[j].Id();
                            const mass = await Bridge.evalMass([edgeId]);
                            edgeLengths.push({ id: edgeId, length: mass.amountSum });
                        }

                        edgeLengths.sort((a, b) => a.length - b.length);
                        const shortest = edgeLengths[0];

                        UI.showToast(tFormat('msg_found_shortest', { id: shortest.id, len: (shortest.length * 1000).toFixed(2) }), 'success');
                        await Bridge.selectSubGeometry('edge', versionId, shortest.id);
                        if (document.activeElement) document.activeElement.blur();
                    } catch (err) {
                        console.error(err);
                        UI.showToast(t('err_calc'), "danger");
                    }
                };

                pane.appendChild(selectShortestBtn);

                const selectSplitsBtn = document.createElement('button');
                selectSplitsBtn.className = 'pcmc-btn';
                selectSplitsBtn.textContent = t('btn_select_splits');
                selectSplitsBtn.style.cssText = 'width: 100%; justify-content: center; font-weight: bold; font-size: 11px; margin-top: 4px; background: rgba(234, 179, 8, 0.15); border: 1px solid #eab308; color: #eab308;';
                selectSplitsBtn.onclick = async (e) => {
                    e.stopPropagation();
                    const selected = Bridge.getSelected();
                    const versionId = getVersionIdFromSelection(selected);
                    if (versionId === null || versionId === undefined) return UI.showToast(t('err_select_body_elements'), "warning");

                    const splits = Bridge.findSplitPoints(versionId);
                    if (splits.length === 0) return UI.showToast(t('err_splits_not_found'), "info");

                    const edgesToSelect = new Set();
                    splits.forEach(sp => {
                        edgesToSelect.add(sp.edges[0].Id());
                        edgesToSelect.add(sp.edges[1].Id());
                    });

                    UI.showToast(tFormat('msg_splits_found', { val: splits.length, count: edgesToSelect.size }), 'info');

                    if (window.__pcmc_panel_listener) {
                        try { Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener); } catch (err) { }
                    }

                    try {
                        window.__editor.selection.selected.removeAll();
                        if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();
                        Bridge.setSelectionMode("selection:mode:set:edge");

                        const edgeIds = Array.from(edgesToSelect);
                        for (let j = 0; j < edgeIds.length; j++) {
                            await Bridge.selectSubGeometry('edge', versionId, edgeIds[j], j > 0);
                        }
                    } finally {
                        if (window.__pcmc_panel_listener) {
                            try { Bridge.onSelectionChanged(window.__pcmc_panel_listener); } catch (err) { }
                            window.__pcmc_panel_listener();
                        }
                        if (document.activeElement) document.activeElement.blur();
                    }
                };
                pane.appendChild(selectSplitsBtn);
            }
        },
        {
            label: t('tab_presets'),
            content: (pane) => {
                pane.classList.add('pcmc-scroll-area');
                pane.style.flexDirection = 'column';
                pane.style.width = '100%';
                pane.style.height = '100%';
                pane.style.gap = '8px';
                pane.style.padding = '10px';
                pane.style.boxSizing = 'border-box';

                const STORAGE_KEY = 'pcmc_editor_presets_v1';
                function getStoredPresets() {
                    try {
                        const data = localStorage.getItem(STORAGE_KEY);
                        return data ? JSON.parse(data) : {};
                    } catch (e) { return {}; }
                }
                function saveStoredPresets(presets) {
                    try {
                        localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
                    } catch (e) { }
                }

                function getDocKey() {
                    const uuid = typeof Bridge.getUUID === 'function' ? Bridge.getUUID() : null;
                    const filename = typeof Bridge.getFilename === 'function' ? Bridge.getFilename() : null;
                    return uuid || filename || "default";
                }

                function getDocDisplayName() {
                    const filename = typeof Bridge.getFilename === 'function' ? Bridge.getFilename() : null;
                    if (!filename) return t('lbl_unsaved_doc');
                    const parts = filename.split(/[\\/]/);
                    return parts[parts.length - 1];
                }

                const fileInfo = document.createElement('div');
                fileInfo.style.cssText = 'font-size:10px; color: rgb(var(--neutral-400)); border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); padding-bottom:2px; font-weight:bold;';
                pane.appendChild(fileInfo);

                const updateFileInfo = () => {
                    fileInfo.textContent = tFormat('lbl_file_display', { name: getDocDisplayName() });
                };
                updateFileInfo();

                // Форма сохранения
                const saveForm = document.createElement('div');
                saveForm.style.cssText = 'display:flex; gap:6px; margin-top:4px;';

                const presetInput = document.createElement('input');
                presetInput.type = 'text';
                presetInput.placeholder = t('placeholder_preset_name');
                presetInput.className = 'pcmc-input';
                presetInput.style.cssText = 'flex: 1; font-size: 11px;';
                UI.preventGlobalHotkeys(presetInput);

                const saveBtn = document.createElement('button');
                saveBtn.className = 'pcmc-btn pcmc-btn-primary';
                saveBtn.textContent = t('btn_save');
                saveBtn.style.cssText = 'font-size: 11px; font-weight: bold;';

                saveForm.append(presetInput, saveBtn);
                pane.appendChild(saveForm);

                const listLabel = document.createElement('div');
                listLabel.textContent = t('lbl_saved_presets');
                listLabel.style.cssText = 'font-size:9px; font-weight:bold; color:#666; margin-top:8px; border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); padding-bottom:2px;';
                pane.appendChild(listLabel);

                const listWrap = document.createElement('div');
                listWrap.style.cssText = 'display:flex; flex-direction:column; gap:4px; margin-top:4px; flex:1;';
                pane.appendChild(listWrap);

                const renderPresets = () => {
                    listWrap.innerHTML = '';
                    const docKey = getDocKey();
                    const allPresets = getStoredPresets();
                    const docPresets = allPresets[docKey] || {};
                    const presetNames = Object.keys(docPresets);

                    if (presetNames.length === 0) {
                        listWrap.innerHTML = `<div style="color:#666; font-size:10px; text-align:center; margin-top:20px;">${t('lbl_no_presets')}</div>`;
                        return;
                    }

                    presetNames.forEach(name => {
                        const presetData = docPresets[name];

                        let totalItems = 0;
                        const bodyDbKeys = Object.keys(presetData);
                        bodyDbKeys.forEach(bk => {
                            totalItems += presetData[bk].length;
                        });

                        const row = document.createElement('div');
                        row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; background: rgb(var(--neutral-50) / 0.02); border: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3)); border-radius:4px; padding:4px 6px; font-size:10px;';

                        const titleCol = document.createElement('div');
                        titleCol.style.cssText = 'display:flex; flex-direction:column; gap:1px;';
                        titleCol.innerHTML = `<span style="font-weight:bold; color: rgb(var(--neutral-200));">${escapeHtml(name)}</span><span style="color: rgb(var(--neutral-500)); font-size:8px;">${tFormat('lbl_elements_bodies', { total: totalItems, count: bodyDbKeys.length })}</span>`;

                        const btnCol = document.createElement('div');
                        btnCol.style.cssText = 'display:flex; gap:4px;';

                        const loadBtn = document.createElement('button');
                        loadBtn.textContent = t('btn_apply');
                        loadBtn.style.cssText = 'background: rgb(var(--accent-500) / 0.1); border: 1px solid rgb(var(--accent-500) / 0.2); color: rgb(var(--accent-400)); border-radius:3px; padding:2px 5px; font-size:9px; cursor:pointer; font-weight:bold;';
                        loadBtn.onclick = async (e) => {
                            e.stopPropagation();
                            UI.showToast(tFormat('msg_restoring_preset', { name: name }), 'info');

                            // Вспомогательные функции для временной смены фильтров
                            const getActiveFilterGroups = (modes) => {
                                return {
                                    solid: modes.some(m => [4, 5, 6].includes(m)),
                                    face: modes.some(m => [2, 3].includes(m)),
                                    edge: modes.some(m => [0, 7].includes(m)),
                                    cp: modes.some(m => [8, 9, 10].includes(m))
                                };
                            };

                            const applyFilterGroups = (target) => {
                                var base = null;
                                if (target.solid) base = 'solid';
                                else if (target.face) base = 'face';
                                else if (target.edge) base = 'edge';
                                else if (target.cp) base = 'control-point';
                                
                                if (!base) {
                                    Bridge.setSelectionMode("selection:mode:set:default");
                                    return;
                                }
                                
                                Bridge.setSelectionMode("selection:mode:set:" + base);
                                
                                if (base !== 'solid' && target.solid) Bridge.setSelectionMode("selection:mode:toggle:solid");
                                if (base !== 'face' && target.face) Bridge.setSelectionMode("selection:mode:toggle:face");
                                if (base !== 'edge' && target.edge) Bridge.setSelectionMode("selection:mode:toggle:edge");
                                if (base !== 'control-point' && target.cp) Bridge.setSelectionMode("selection:mode:toggle:control-point");
                            };

                            const originalModes = Bridge.getSelectionMode ? Bridge.getSelectionMode() : [];
                            const originalGroups = getActiveFilterGroups(originalModes);

                            // Временно отключаем solid (выделение тел), чтобы не перехватывало первый клик
                            applyFilterGroups({ solid: false, face: true, edge: true, cp: true });

                            window.__editor.selection.selected.removeAll();
                            if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();

                            let selectCount = 0;
                            const bodies = Bridge.getAllBodies ? Bridge.getAllBodies() : [];

                            const findBody = (targetDbKey) => {
                                for (let k = 0; k < bodies.length; k++) {
                                    const b = bodies[k];
                                    if (b && b.view && Bridge.nodes.item2key(b.view) === targetDbKey) return b;
                                }
                                return null;
                            };

                            if (window.__pcmc_panel_listener) {
                                try { Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener); } catch (err) { }
                            }

                            try {
                                for (let k = 0; k < bodyDbKeys.length; k++) {
                                    const dbKey = parseInt(bodyDbKeys[k], 10);
                                    const savedItems = presetData[dbKey];
                                    const body = findBody(dbKey);

                                    if (!body || !body.view || !body.model) continue;

                                    const versionId = body.view.userData.versionId;
                                    let faces = null;
                                    let edges = null;

                                    for (let m = 0; m < savedItems.length; m++) {
                                        const target = savedItems[m];
                                        let foundEntity = null;

                                        if (target.type === 'face') {
                                            if (!faces) faces = Bridge.safeGetFaces(body.model);
                                            foundEntity = faces.find(f => typeof f.GetIdentifier === 'function' && f.GetIdentifier() === target.pid);
                                        } else if (target.type === 'edge') {
                                            if (!edges) edges = Bridge.safeGetEdges(body.model);
                                            foundEntity = edges.find(e => typeof e.GetIdentifier === 'function' && e.GetIdentifier() === target.pid);
                                        }

                                        if (foundEntity) {
                                            const success = await Bridge.selectSubGeometry(target.type, versionId, foundEntity.Id(), true);
                                            if (success) selectCount++;
                                        }
                                    }
                                }
                            } finally {
                                // Восстанавливаем оригинальные фильтры
                                applyFilterGroups(originalGroups);

                                if (window.__pcmc_panel_listener) {
                                    try { Bridge.onSelectionChanged(window.__pcmc_panel_listener); } catch (err) { }
                                    window.__pcmc_panel_listener();
                                }
                            }

                            UI.showToast(tFormat('msg_elements_selected', { count: selectCount }), 'success');
                        };

                        const delBtn = document.createElement('button');
                        delBtn.textContent = t('btn_delete');
                        delBtn.style.cssText = 'background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); color: #ef4444; border-radius:3px; padding:2px 5px; font-size:9px; cursor:pointer;';
                        delBtn.onclick = (e) => {
                            e.stopPropagation();
                            const presets = getStoredPresets();
                            if (presets[docKey]) {
                                delete presets[docKey][name];
                                if (Object.keys(presets[docKey]).length === 0) delete presets[docKey];
                                saveStoredPresets(presets);
                                renderPresets();
                                UI.showToast(tFormat('msg_preset_deleted', { name: name }), 'info');
                            }
                        };

                        btnCol.append(loadBtn, delBtn);
                        row.append(titleCol, btnCol);
                        listWrap.appendChild(row);
                    });
                };

                saveBtn.onclick = (e) => {
                    e.stopPropagation();
                    const name = presetInput.value.trim();
                    if (!name) return UI.showToast(t('err_enter_preset_name'), "warning");

                    const selectedIds = Bridge.getSelectedIds();
                    if (selectedIds.length === 0) return UI.showToast(t('err_selection_empty'), "warning");

                    const presetData = {};
                    let count = 0;

                    selectedIds.forEach(fullId => {
                        const parts = fullId.split(':');
                        if (parts.length < 2) return;
                        const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
                        if (!match) return;

                        const versionId = parseInt(match[1], 10);
                        const typeLetter = match[2].toLowerCase();
                        const entityId = parseInt(match[3], 10);

                        const item = Bridge.lookupItem(versionId);
                        if (!item || !item.model) return;

                        const dbKey = Bridge.nodes.item2key(item.view);
                        if (dbKey === undefined || dbKey === null) return;

                        let pid = null;
                        if (typeLetter === 'f') {
                            const faces = Bridge.safeGetFaces(item.model);
                            const face = faces.find(f => f.Id() === entityId);
                            if (face && typeof face.GetIdentifier === 'function') pid = face.GetIdentifier();
                        } else if (typeLetter === 'e') {
                            const edges = Bridge.safeGetEdges(item.model);
                            const edge = edges.find(e => e.Id() === entityId);
                            if (edge && typeof edge.GetIdentifier === 'function') pid = edge.GetIdentifier();
                        }

                        if (pid !== null) {
                            if (!presetData[dbKey]) presetData[dbKey] = [];
                            presetData[dbKey].push({
                                type: typeLetter === 'f' ? 'face' : 'edge',
                                pid: pid
                            });
                            count++;
                        }
                    });

                    if (count === 0) return UI.showToast(t('err_nothing_to_save'), "warning");

                    const docKey = getDocKey();
                    const presets = getStoredPresets();
                    if (!presets[docKey]) presets[docKey] = {};
                    presets[docKey][name] = presetData;

                    saveStoredPresets(presets);
                    presetInput.value = '';
                    renderPresets();
                    UI.showToast(tFormat('msg_preset_saved', { name: name }), 'success');
                };

                renderPresets();

                window.PCMC_RenderPresets = renderPresets;
                window.PCMC_UpdatePresetsFileInfo = updateFileInfo;
            }
        }
    ];

    // --- СОЗДАНИЕ И УПРАВЛЕНИЕ ОКНОМ ---
    function createWindow() {
        if (win) return;

        win = document.createElement('div');
        win.id = 'pcmc-testing-panel';
        win.className = 'pcmc-window';
        win.style.cssText = `
            position: fixed;
            top: 120px;
            right: 20px;
            width: 380px;
            height: 520px;
            display: flex;
            flex-direction: column;
        `;

        // Заголовок (Header) с табами без текстового названия
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        header.style.cssText = 'padding: 10px 12px 0 12px; align-items: flex-end; justify-content: space-between;';

        const closeBtn = document.createElement('button');
        closeBtn.className = 'pcmc-icon-btn pcmc-close-btn';
        closeBtn.innerHTML = ICONS.cross;
        closeBtn.style.cssText = 'margin-bottom: 6px; flex-shrink: 0;';

        const contentArea = document.createElement('div');
        contentArea.style.cssText = 'flex: 1; display: flex; flex-direction: column; overflow: hidden; position: relative;';
        win.appendChild(contentArea);

        // Инициализируем оверлей подсветки
        setupCanvas();

        // Добавляем вкладки
        const tabsContainer = UI.createTabs(tabsData);
        tabsContainer.style.cssText = 'display:flex; flex-direction:column; height:100%; overflow:hidden; border:none; background:transparent;';
        contentArea.appendChild(tabsContainer);

        // Перемещаем вкладки в шапку окна
        const tabsHeader = tabsContainer.querySelector('.pcmc-tabs-header');
        if (tabsHeader) {
            tabsHeader.style.cssText = 'border-bottom: none; background: transparent; padding: 0; margin-right: 12px; flex-grow: 1; display: flex; gap: 4px; overflow: hidden;';
            header.appendChild(tabsHeader);
        }

        header.appendChild(closeBtn);
        win.insertBefore(header, contentArea);

        // Поведение кнопки закрытия окна
        closeBtn.onclick = () => {
            toggleWindow(false);
        };

        // Защита от прыжка положения окна в начальные координаты при изменении размеров после перетаскивания
        header.addEventListener('mousedown', (e) => {
            if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT' || e.target.tagName === 'LABEL' || e.target.classList.contains('pcmc-switch-slider') || e.target.closest('button')) return;
            const rect = win.getBoundingClientRect();
            win.style.left = rect.left + 'px';
            win.style.top = rect.top + 'px';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
        });

        document.body.appendChild(win);

        // Подключаем перетаскивание и ресайз
        UI.makeDraggable(win, header);
        UI.makeResizable(win, { minWidth: 340, minHeight: 300 });
    }

    function toggleWindow(open) {
        isWindowOpen = open;
        const triggerBtn = document.getElementById('inspector-ui-button');
        if (triggerBtn) {
            triggerBtn.classList.toggle('active', open);
        }

        if (open) {
            updateThemeColors(); // Считываем тему только при открытии окна
            if (!win) {
                createWindow();
            }
            win.style.display = 'flex';
            UI.bringWindowToFront(win);
            if (Bridge.overlay && Bridge.overlay.init) {
                Bridge.overlay.init();
            }
            // Подписываемся на события
            Bridge.onSelectionChanged(window.__pcmc_panel_listener);
            if (Bridge.onCommandEnded) Bridge.onCommandEnded(window.__pcmc_panel_listener);
            if (Bridge.onHistoryChanged) Bridge.onHistoryChanged(window.__pcmc_panel_listener);
            window.__pcmc_panel_listener();
        } else {
            if (win) win.style.display = 'none';
            if (Bridge.overlay && Bridge.overlay.channels) {
                Bridge.overlay.channels.clear();
            }
            highlightTarget = null;
            selectedHighlights = [];
            // Отписываемся от событий
            try { Bridge.offSignal('selectionChanged', window.__pcmc_panel_listener); } catch (e) { }
            try { Bridge.offSignal('commandEnded', window.__pcmc_panel_listener); } catch (e) { }
            try { Bridge.offSignal('historyChanged', window.__pcmc_panel_listener); } catch (e) { }
        }
    }

    // Реактивная связь с дебаунсом тяжелых операций DOM
    let domUpdateTimeout = null;
    window.__pcmc_panel_listener = () => {
        if (!isWindowOpen) return;

        // 1. Мгновенно обновляем математическую геометрию подсветки для Real-Time отклика вьюпорта
        updateSelectedHighlights();

        // 2. Дебаунсим тяжелое обновление DOM-деревьев панелей на 150мс для исключения фризов при выделении
        if (domUpdateTimeout) clearTimeout(domUpdateTimeout);
        domUpdateTimeout = setTimeout(() => {
            updateBodiesPane();
            updateSubgeoPane();
            if (window.PCMC_RenderPresets) window.PCMC_RenderPresets();
            if (window.PCMC_UpdatePresetsFileInfo) window.PCMC_UpdatePresetsFileInfo();
        }, 150);
    };

    // --- БУТСТРАП МОДА ---
    function initialize() {
        loadTranslations();
        updateThemeColors(); // Считываем тему при старте

        const oldBtn = document.getElementById('inspector-ui-button');
        if (oldBtn) oldBtn.remove();

        const triggerButton = document.createElement('button');
        triggerButton.id = 'inspector-ui-button';
        triggerButton.title = 'Mod Inspector';
        triggerButton.innerHTML = ICONS.logo || `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;

        triggerButton.addEventListener('click', () => {
            toggleWindow(!isWindowOpen);
        });

        document.body.appendChild(triggerButton);

        // Очищаем старые окна при перезапуске
        const oldWin = document.getElementById('pcmc-testing-panel');
        if (oldWin) {
            try { oldWin.querySelector('.pcmc-close-btn').click(); } catch (e) { oldWin.remove(); }
        }
        const oldCanvas = document.getElementById('pcmc-highlight-overlay');
        if (oldCanvas) oldCanvas.remove();

        console.log("%cPCMC Mod Inspector initialized!", "color: rgb(var(--accent-500)); font-weight: bold;");
    }

    initialize();
})();
