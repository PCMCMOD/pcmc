// #outliner/modules/subd_module.js
// Модуль интеграции SubD Engine: модификаторы тел и веса кризов (0.00 - 1.00) для ребер
// SubD module for Outliner_Groups, the group name
// is escaped (S.escapeHtml) and the emoji became LOCK_SVG. In 2.4.3 one call in setBodyModifierState.
// 2.5.0: the lock moved to outliner_module_system.js, the group switch reports its state, "off" keeps settings.
// The rest of this file was not audited, see ../../audit_notes.md.
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const P = window.PCMC_Outliner = window.PCMC_Outliner || {};

    const t = (k, fb) => (window.PCMC_SubD_t ? window.PCMC_SubD_t(k, fb) : (fb !== undefined ? fb : k));

    const CREASE_ICON_SVG = '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M2 14L14 2M6 14L14 6M2 10L10 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    const MENU_HORIZ_SVG = '<svg viewBox="0 0 16 16" fill="currentColor"><circle cx="3" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="13" cy="8" r="1.5"/></svg>';
    const MODIFIER_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3H5.6C5.26863 3 5 3.26863 5 3.6V20.4C5 20.7314 5.26863 21 5.6 21H10"/><path d="M11 7H13M11 12H13M11 17H13"/><path d="M14 3H18.4C18.7314 3 19 3.26863 19 3.6V20.4C19 20.7314 18.7314 21 18.4 21H14"/></svg>';

    const FALLBACK_ICONS = {
        'modifier': MODIFIER_ICON_SVG,
        'subd-mod': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/></svg>',
        'subdiv-1': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><text x="6" y="17" font-size="14" font-weight="bold" fill="currentColor">1</text></svg>',
        'subdiv-2': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><text x="6" y="17" font-size="14" font-weight="bold" fill="currentColor">2</text></svg>',
        'subdiv-3': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><text x="6" y="17" font-size="14" font-weight="bold" fill="currentColor">3</text></svg>',
        'subdiv-4': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><text x="6" y="17" font-size="14" font-weight="bold" fill="currentColor">4</text></svg>',
        'subdiv-preview-on': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
        'subdiv-preview-off': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
        'wireframe': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18"/></svg>',
        'mesh-cage': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7.35V16.65a2 2 0 0 1-1 1.72L12.3 22.84a1 1 0 0 1-1 0L3.7 18.37a2 2 0 0 1-1-1.72V7.35a2 2 0 0 1 1-1.72L11.3 1.16a1 1 0 0 1 1 0l7.6 4.47a2 2 0 0 1 1 1.72z"/><path d="M3.5 7.3l8.2 4.5 8.3-4.5M3.5 11.9l8.2 4.5 8.3-4.5M7.6 4.9l4.1 2.3 4.1-2.3M16.4 9.8l-4.1-2.3-4.1 2.3M12 21V12M7.6 19.1V10.1M16.4 19.1V10.1"/></svg>',
        'cage-visible': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>',
        'cage-transparent': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>',
        'cage-tranparent': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>',
        'cage-hide': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="3" x2="21" y2="21"/></svg>',
        'folder': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
        'trash': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
        'bake': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>',
        'nav-arrow-right': '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>'
    };

    function getIcon(name, fallback = '') {
        const fb = fallback || FALLBACK_ICONS[name] || '';
        if (window.PCMC_IconManager) {
            return window.PCMC_IconManager.getIcon(name, '', fb);
        }
        return fb;
    }

    // --- Слой персистентных данных SubD (subd_data.json в Mods_data/Storage) ---
    function getSubdStorage() {
        if (!S.Storage) return { modifiers: {}, creases: {} };
        return S.Storage.get(S.CONFIG.SUBD_DATA_FILE, { modifiers: {}, creases: {} }) || { modifiers: {}, creases: {} };
    }

    function saveSubdStorage(data) {
        if (S.Storage) {
            S.Storage.set(S.CONFIG.SUBD_DATA_FILE, data);
        }
    }

    function getDocKey() {
        return S.getDocKey ? S.getDocKey() : 'default';
    }

    function resolveBodyDbKey(vId) {
        if (!vId) return null;
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return null;
        const item = Bridge.lookupItem ? Bridge.lookupItem(vId) : null;
        if (!item?.view) return null;
        return (Bridge.nodes?.item2key) ? Bridge.nodes.item2key(item.view) : item.view?.userData?.dbKey;
    }

    function resolveEdgePersistentId(vId, edgeId) {
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return null;
        const item = Bridge.lookupItem ? Bridge.lookupItem(vId) : null;
        if (!item?.model) return null;
        const edges = Bridge.safeGetEdges ? Bridge.safeGetEdges(item.model) : [];
        const edge = edges.find(e => e.Id() === edgeId);
        return (edge && typeof edge.GetIdentifier === 'function') ? edge.GetIdentifier() : null;
    }

    function getEdgeCreaseTarget(node) {
        const vId = node?.vId;
        const edgeId = node?.itemId;
        const dbKey = node?.dbKey !== undefined ? node.dbKey : resolveBodyDbKey(vId);
        const pid = node?.persistentId !== undefined ? node.persistentId : resolveEdgePersistentId(vId, edgeId);
        const srcEdgeId = pid ? ('p' + pid) : ('d' + edgeId);
        return { vId, edgeId, dbKey, pid, srcEdgeId };
    }

    function isBodySubdActive(dbKey) {
        if (!dbKey) return false;
        if (window.PCMC_SubD && typeof window.PCMC_SubD.hasModifier === 'function') {
            if (window.PCMC_SubD.hasModifier(dbKey)) return true;
        }
        const data = getSubdStorage();
        const docK = getDocKey();
        // AUDIT 2026-12-03 (2.5.0): the record is the truth, guessing by the parent group marked curves as SubD.
        return !!data.modifiers?.[`${docK}:${dbKey}`]?.enabled;
    }

    function getCreaseWeight(nodeOrVId, optEdgeId) {
        const node = typeof nodeOrVId === 'object' ? nodeOrVId : { vId: nodeOrVId, itemId: optEdgeId };
        const target = getEdgeCreaseTarget(node);
        if (!target.dbKey) return 0;

        const docK = getDocKey();

        // 1. Проверяем живое хранилище PCMC_SubD_Creases (мгновенная реактивность)
        if (window.PCMC_SubD_Creases && typeof window.PCMC_SubD_Creases.getWeight === 'function') {
            let cw = window.PCMC_SubD_Creases.getWeight(docK, target.dbKey, target.srcEdgeId);
            if (cw <= 0 && target.pid) cw = window.PCMC_SubD_Creases.getWeight(docK, target.dbKey, 'p' + target.pid);
            if (cw <= 0 && target.edgeId) cw = window.PCMC_SubD_Creases.getWeight(docK, target.dbKey, 'd' + target.edgeId);
            if (cw > 0) return cw > 1.0 ? parseFloat((cw / 5.0).toFixed(2)) : cw;
        }

        const data = getSubdStorage();
        const k = `${docK}:${target.dbKey}`;

        // 2. Проверяем в структуре по персистентному dbKey: creases["docKey:dbKey"][srcEdgeId]
        if (data.creases && data.creases[k]) {
            if (data.creases[k][target.srcEdgeId] !== undefined) {
                return data.creases[k][target.srcEdgeId];
            }
            if (target.pid && data.creases[k]['p' + target.pid] !== undefined) {
                return data.creases[k]['p' + target.pid];
            }
            if (data.creases[k]['d' + target.edgeId] !== undefined) {
                return data.creases[k]['d' + target.edgeId];
            }
        }

        // 3. Fallback: старый плоский ключ аутлайнера <docKey>:<versionId>:<edgeId>
        const legacyKey = `${docK}:${target.vId}:${target.edgeId}`;
        if (data.creases && data.creases[legacyKey] !== undefined) {
            const w = data.creases[legacyKey];
            if (!data.creases[k]) data.creases[k] = {};
            data.creases[k][target.srcEdgeId] = w;
            delete data.creases[legacyKey];
            saveSubdStorage(data);
            return w;
        }

        return 0;
    }

    function isBodyModified(dbKey) {
        return isBodySubdActive(dbKey);
    }

    function getBodyModifierState(dbKey) {
        const data = getSubdStorage();
        return data.modifiers ? data.modifiers[`${getDocKey()}:${dbKey}`] : null;
    }

    function isBodyIndependent(dbKey) {
        const st = getBodyModifierState(dbKey);
        return !!(st && st.isIndependent);
    }

    function setBodyModifierState(dbKey, enabled, level = 3, isWire = false, cage = 'cage-transparent', opacity = 1.0, bake = 'trash', isIndependent = undefined, isCageWire = false) {
        if (!dbKey) return;
        const data = getSubdStorage();
        if (!data.modifiers) data.modifiers = {};
        const key = `${getDocKey()}:${dbKey}`;
        if (!enabled) {
            // AUDIT 2026-12-03 (2.5.0): while the body has the modifier in any way, "off" is a state to keep.
            if (!P.ModifierStackManager?.getStack({ dbKey }).includes('subd')) {
                delete data.modifiers[key];
                delete data.modifiers[`${getDocKey()}:null`];
                delete data.modifiers[`${getDocKey()}:undefined`];
                saveSubdStorage(data);
                return;
            }
        }
        const prev = data.modifiers[key] || {};
        data.modifiers[key] = {
            enabled: !!enabled,
            level: level !== undefined ? level : (prev.level || 3),
            isWireframeOn: isWire !== undefined ? isWire : (prev.isWireframeOn || false),
            isCageWireframeOn: isCageWire !== undefined ? isCageWire : (prev.isCageWireframeOn || false),
            cageMode: cage || prev.cageMode || 'cage-transparent',
            previewOpacity: opacity !== undefined ? opacity : (prev.previewOpacity ?? 1.0),
            bakeMode: bake || prev.bakeMode || 'trash',
            isIndependent: isIndependent !== undefined ? !!isIndependent : (prev.isIndependent ?? !S.ModifierRules.getGovernor({ dbKey }, 'subd'))
        };
        // AUDIT 2026-12-04 (2.5.1): the rules note which group gave the record, see outliner_modifier_rules.js.
        if (prev.governorId !== undefined && !data.modifiers[key].isIndependent) data.modifiers[key].governorId = prev.governorId;
        delete data.modifiers[`${getDocKey()}:null`];
        delete data.modifiers[`${getDocKey()}:undefined`];
        saveSubdStorage(data);
    }

    // --- Хелпер получения тел, входящих в группу / папку ---
    function getGroupBodies(groupInfo) {
        if (!groupInfo) return [];
        const Bridge = window.PCMC_Editor;
        if (!Bridge || !Bridge.getAllBodies) return [];

        const allBodies = Bridge.getAllBodies();
        const result = [];
        const groupName = (groupInfo.name || '').trim();
        const lowerName = groupName.toLowerCase();

        const isRootSolids = (groupInfo.level === 0 || groupInfo.category === 'solid') &&
            (lowerName === 'solids' || lowerName === 'твердые тела' || lowerName === 'cuerpos');
        const isRootSheets = (groupInfo.level === 0 || groupInfo.category === 'sheet') &&
            (lowerName === 'sheets' || lowerName === 'листы' || lowerName === 'superficies');

        for (const item of allBodies) {
            const mName = item?.model?.constructor?.name;
            if (mName !== 'SolidBody' && mName !== 'SheetBody') continue;

            const view = item.view || item;
            const dbKey = (Bridge.nodes?.item2key)
                ? Bridge.nodes.item2key(view)
                : (view.userData?.dbKey || null);
            if (!dbKey) continue;

            const bodyName = (Bridge.nodes?.getName)
                ? Bridge.nodes.getName(dbKey)
                : (view.userData?.name || item.name || 'Solid');

            const bodyData = {
                dbKey: dbKey,
                versionId: view.userData?.versionId || item.versionId,
                name: bodyName,
                type: mName === 'SolidBody' ? 'solid' : 'sheet',
                view: view,
                model: item.model,
                item: item
            };

            if (isRootSolids) {
                if (mName === 'SolidBody') result.push(bodyData);
                continue;
            }
            if (isRootSheets) {
                if (mName === 'SheetBody') result.push(bodyData);
                continue;
            }

            // Пользовательская папка / группа (Ctrl+G)
            let belongsToGroup = false;
            if (Bridge.getParentFolderPath) {
                const folderPath = Bridge.getParentFolderPath(dbKey);
                if (folderPath) {
                    const parts = folderPath.split(' > ').map(s => s.trim().toLowerCase());
                    if (parts.includes(lowerName)) {
                        belongsToGroup = true;
                    }
                }
            } else if (Bridge.groups && typeof Bridge.groups.getParentId === 'function') {
                let curKey = dbKey;
                while (true) {
                    const pId = Bridge.groups.getParentId(curKey);
                    if (pId === undefined || pId === 0) break;
                    const fName = Bridge.getFolderName ? Bridge.getFolderName(pId) : '';
                    if (fName && fName.trim().toLowerCase() === lowerName) {
                        belongsToGroup = true;
                        break;
                    }
                    curKey = pId * 256;
                }
            }

            if (belongsToGroup) {
                result.push(bodyData);
            }
        }

        return result;
    }

    function getParentGroup(bodyInfo) {
        if (!bodyInfo || bodyInfo.isGroup) return null;
        if (S.getParentGroup) return S.getParentGroup(bodyInfo);
        const Bridge = window.PCMC_Editor;
        const dbKey = bodyInfo.dbKey;
        if (!dbKey || !Bridge) return null;
        if (Bridge.getParentFolderPath) {
            const folderPath = Bridge.getParentFolderPath(dbKey);
            if (folderPath) {
                const parts = folderPath.split(' > ').map(s => s.trim());
                if (parts.length > 0) return { name: parts[parts.length - 1], isGroup: true };
            }
        } else if (Bridge.groups && typeof Bridge.groups.getParentId === 'function') {
            const pId = Bridge.groups.getParentId(dbKey);
            if (pId !== undefined && pId !== 0) {
                const fName = Bridge.getFolderName ? Bridge.getFolderName(pId) : '';
                if (fName) return { name: fName, id: pId, isGroup: true };
            }
        }
        return null;
    }

    // --- Контекстное меню выбора плотности запекания (SubD Level 0..4) ---
    function showDensityMenu(targetBtn, onSelectLevel, currentLevel = 2) {
        document.getElementById('pcmc-subd-density-menu')?.remove();

        const menu = document.createElement('div');
        menu.id = 'pcmc-subd-density-menu';
        menu.style.cssText = `
            position: fixed; z-index: 100080;
            background: rgb(var(--neutral-850, 24 24 27) / var(--pcmc-bg-opacity, 0.96));
            border: 1px solid rgb(var(--neutral-600, 70 70 76) / var(--pcmc-neutral-600-opacity, 0.45));
            border-radius: var(--pcmc-radius, 6px);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
            padding: 3px; display: flex; flex-direction: column; gap: 2px;
            min-width: 80px; width: 80px; font-size: 11px; user-select: none;
            backdrop-filter: none; -webkit-backdrop-filter: none;
        `;

        [0, 1, 2, 3, 4].forEach(lvl => {
            const row = document.createElement('button');
            const isSelected = lvl === currentLevel;
            row.style.cssText = `
                display: flex; align-items: center; justify-content: center;
                width: 100%; padding: 4px 6px; background: ${isSelected ? 'rgb(var(--neutral-700, 63 63 70) / 0.5)' : 'transparent'};
                border: 1px solid ${isSelected ? 'rgb(var(--neutral-500, 115 115 115) / 0.4)' : 'transparent'};
                border-radius: var(--pcmc-radius, 4px); text-align: center;
                color: rgb(var(--neutral-200, 229 231 235));
                cursor: pointer; font-size: 11px; font-family: inherit; transition: background 0.1s, color 0.1s;
            `;
            row.onmouseenter = () => {
                row.style.background = 'rgb(var(--neutral-700, 63 63 70) / 0.45)';
                row.style.color = 'rgb(var(--neutral-50, 255 255 255))';
            };
            row.onmouseleave = () => {
                row.style.background = isSelected ? 'rgb(var(--neutral-700, 63 63 70) / 0.5)' : 'transparent';
                row.style.color = 'rgb(var(--neutral-200, 229 231 235))';
            };
            row.textContent = `${lvl} lvl`;

            row.onclick = (e) => {
                e.stopPropagation();
                menu.remove();
                if (onSelectLevel) onSelectLevel(lvl);
            };
            menu.appendChild(row);
        });

        document.body.appendChild(menu);

        const btnRect = targetBtn.getBoundingClientRect();
        let top = btnRect.bottom + 4;
        let left = btnRect.left;

        const menuRect = menu.getBoundingClientRect();
        if (left + menuRect.width > window.innerWidth - 8) {
            left = window.innerWidth - menuRect.width - 8;
        }
        if (top + menuRect.height > window.innerHeight - 8) {
            top = btnRect.top - menuRect.height - 4;
        }
        if (left < 8) left = 8;
        if (top < 8) top = 8;

        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;

        const closeHandler = (e) => {
            if (!menu.contains(e.target) && e.target !== targetBtn) {
                menu.remove();
                window.removeEventListener('pointerdown', closeHandler, true);
                window.removeEventListener('keydown', keyHandler, true);
            }
        };
        const keyHandler = (e) => {
            if (e.key === 'Escape') {
                menu.remove();
                window.removeEventListener('pointerdown', closeHandler, true);
                window.removeEventListener('keydown', keyHandler, true);
            }
        };
        setTimeout(() => {
            window.addEventListener('pointerdown', closeHandler, true);
            window.addEventListener('keydown', keyHandler, true);
        }, 10);
    }

    // --- 2.1. Содержимое попапа модификатора SubD для группы / папки ---
    function renderGroupModifiersPopup(container, groupInfo) {
        const groupBodies = typeof groupInfo.getBodies === 'function' ? groupInfo.getBodies() : getGroupBodies(groupInfo);
        const totalCount = groupBodies.length;
        const activeBodies = groupBodies.filter(b => isBodyModified(b.dbKey));
        const activeCount = activeBodies.length;
        const hasAnyMod = activeCount > 0;
        const allMod = totalCount > 0 && activeCount === totalCount;

        const data = getSubdStorage();
        let curLevel = 3;
        let isWireframeOn = false;
        let isCageWireframeOn = false;
        let cageMode = 'cage-transparent';
        let bakeMode = 'trash';
        let previewOpacity = 1.0;

        for (const b of groupBodies) {
            const liveMod = window.PCMC_SubD?.getModifier ? window.PCMC_SubD.getModifier(b.dbKey) : null;
            const stored = data.modifiers ? data.modifiers[`${getDocKey()}:${b.dbKey}`] : null;
            if (liveMod || stored) {
                curLevel = liveMod?.currentLevel || liveMod?.level || stored?.level || curLevel;
                isWireframeOn = liveMod ? liveMod.isWireframeOn : (stored?.isWireframeOn ?? isWireframeOn);
                isCageWireframeOn = liveMod ? liveMod.isCageWireframeOn : (stored?.isCageWireframeOn ?? isCageWireframeOn);
                cageMode = liveMod ? liveMod.cageMode : (stored?.cageMode || cageMode);
                bakeMode = liveMod ? liveMod.bakeMode : (stored?.bakeMode || bakeMode);
                previewOpacity = liveMod?.previewOpacity ?? (stored?.previewOpacity ?? previewOpacity);
                break;
            }
        }

        let isAdv = false;
        try {
            isAdv = localStorage.getItem('pcmc_subd_is_advanced') === 'true';
        } catch (e) {}

        let isExpanded = false;

        const card = document.createElement('div');
        card.className = `pcmc-mod-card ${hasAnyMod ? 'active' : ''}`;

        // --- 1. Шапка карточки (Header) ---
        const cardHeader = document.createElement('div');
        cardHeader.className = 'pcmc-mod-card-header';

        const headerLeft = document.createElement('div');
        headerLeft.style.cssText = 'display:flex; align-items:center; gap:6px; flex:1; overflow:hidden;';

        const iconSpan = document.createElement('span');
        iconSpan.className = 'pcmc-mod-card-icon';
        iconSpan.style.cssText = 'display:inline-flex; align-items:center; width:14px; height:14px; color:rgb(var(--accent-500, 234 179 8)); flex-shrink:0;';
        iconSpan.innerHTML = getIcon('subd-mod');

        const titleSpan = document.createElement('span');
        titleSpan.className = 'pcmc-mod-card-title';
        titleSpan.style.cssText = 'font-weight:600; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;';
        const updateTitle = () => {
            const curActive = groupBodies.filter(b => isBodyModified(b.dbKey)).length;
            titleSpan.textContent = `SubD: ${groupInfo.name || 'Group'} (${curActive}/${totalCount})`;
        };
        updateTitle();

        const switchLabel = document.createElement('label');
        switchLabel.className = 'pcmc-switch pcmc-switch-sm';
        switchLabel.title = t('tip_group_enable_mod', 'Enable / Disable SubD for all bodies in group');
        switchLabel.style.margin = '0';
        switchLabel.style.flexShrink = '0';

        const switchInput = document.createElement('input');
        switchInput.type = 'checkbox';
        switchInput.checked = allMod || hasAnyMod;
        switchInput.indeterminate = hasAnyMod && !allMod;

        const switchSlider = document.createElement('span');
        switchSlider.className = 'pcmc-switch-slider';
        switchLabel.appendChild(switchInput);
        switchLabel.appendChild(switchSlider);

        headerLeft.appendChild(iconSpan);
        headerLeft.appendChild(titleSpan);
        headerLeft.appendChild(switchLabel);

        const chevron = document.createElement('span');
        chevron.className = `pcmc-mod-chevron ${isExpanded ? 'expanded' : ''}`;
        chevron.title = isExpanded ? 'Collapse' : 'Expand';
        chevron.innerHTML = getIcon('nav-arrow-right', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>');

        cardHeader.appendChild(headerLeft);
        cardHeader.appendChild(chevron);
        card.appendChild(cardHeader);

        // --- 2. Тело карточки (Body) ---
        const cardBody = document.createElement('div');
        cardBody.className = 'pcmc-mod-card-body';
        cardBody.style.display = isExpanded ? 'flex' : 'none';

        function toggleExpand(e) {
            if (e) {
                e.stopPropagation();
            }
            isExpanded = !isExpanded;
            cardBody.style.display = isExpanded ? 'flex' : 'none';
            chevron.classList.toggle('expanded', isExpanded);
            chevron.title = isExpanded ? 'Collapse' : 'Expand';
        }
        chevron.onclick = toggleExpand;

        // Строка 1: Advanced Mode
        const advRow = document.createElement('div');
        advRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:2px 2px;';
        advRow.innerHTML = `
            <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">${t('lbl_advanced_mode', 'Advanced mode')}</span>
            <label class="pcmc-switch pcmc-switch-sm" title="${t('tip_advanced_mode', 'Toggle between Simple and Advanced mode')}" style="margin:0;">
                <input type="checkbox" ${isAdv ? 'checked' : ''}>
                <span class="pcmc-switch-slider"></span>
            </label>
        `;
        const advInput = advRow.querySelector('input');
        cardBody.appendChild(advRow);

        // Строка 2: Кнопки управления (Уровень, Сетка, Клетка, Bake mode)
        const ctrlRow = document.createElement('div');
        ctrlRow.style.cssText = 'display:flex; gap:4px; justify-content:space-between;';

        // 1. Уровень L1..L4
        const lvlCycleBtn = document.createElement('button');
        lvlCycleBtn.className = 'pcmc-btn pcmc-btn-primary';
        lvlCycleBtn.style.cssText = 'flex:1; padding:4px 0; display:flex; align-items:center; justify-content:center; cursor:pointer; font-weight:bold; font-size:11px;';
        const updateLvlBtn = () => {
            lvlCycleBtn.innerHTML = getIcon(`subdiv-${curLevel}`) || `L${curLevel}`;
            lvlCycleBtn.title = t('tip_subdiv_lvl', 'Subdivision level: {lvl} (click to cycle)').replace('{lvl}', curLevel);
        };
        updateLvlBtn();
        lvlCycleBtn.onclick = (e) => {
            e.stopPropagation();
            curLevel = (curLevel % 4) + 1;
            updateLvlBtn();
            const isActive = switchInput.checked;
            groupBodies.forEach(b => {
                if (isBodyIndependent(b.dbKey)) return;
                if (isActive && isBodyModified(b.dbKey)) {
                    if (window.PCMC_SubD?.setLevel) {
                        window.PCMC_SubD.setLevel(curLevel, b.dbKey);
                    }
                    setBodyModifierState(b.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                } else {
                    setBodyModifierState(b.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            });
            if (isActive) {
                P.ModifierStackManager?.applyVisibility(groupInfo);
            }
        };
        ctrlRow.appendChild(lvlCycleBtn);

        // 2. Wireframe
        const wireBtn = document.createElement('button');
        wireBtn.className = 'pcmc-btn' + (isWireframeOn ? ' pcmc-btn-primary' : '');
        wireBtn.style.cssText = 'flex:1; padding:4px 0; display:flex; align-items:center; justify-content:center; cursor:pointer;';
        wireBtn.title = t('tip_wireframe_toggle', 'Wireframe on mesh');
        wireBtn.innerHTML = getIcon('wireframe');
        wireBtn.onclick = (e) => {
            e.stopPropagation();
            isWireframeOn = !isWireframeOn;
            wireBtn.className = 'pcmc-btn' + (isWireframeOn ? ' pcmc-btn-primary' : '');
            const isActive = switchInput.checked;
            groupBodies.forEach(b => {
                if (isBodyIndependent(b.dbKey)) return;
                if (isActive && isBodyModified(b.dbKey)) {
                    if (window.PCMC_SubD?.setWireframe) {
                        window.PCMC_SubD.setWireframe(isWireframeOn, b.dbKey);
                    }
                    setBodyModifierState(b.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                } else {
                    setBodyModifierState(b.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            });
            if (isActive) {
                P.ModifierStackManager?.applyVisibility(groupInfo);
            }
        };
        ctrlRow.appendChild(wireBtn);

        // 2.5 Coarse Cage Wireframe (Только в Advanced mode)
        const meshCageBtn = document.createElement('button');
        meshCageBtn.className = 'pcmc-btn' + (isCageWireframeOn ? ' pcmc-btn-primary' : '');
        meshCageBtn.style.cssText = `flex:1; padding:4px 0; display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
        meshCageBtn.title = t('tip_cage_wireframe_toggle', 'Coarse cage wireframe');
        meshCageBtn.innerHTML = getIcon('mesh-cage');
        meshCageBtn.onclick = (e) => {
            e.stopPropagation();
            isCageWireframeOn = !isCageWireframeOn;
            meshCageBtn.className = 'pcmc-btn' + (isCageWireframeOn ? ' pcmc-btn-primary' : '');
            const isActive = switchInput.checked;
            groupBodies.forEach(b => {
                if (isBodyIndependent(b.dbKey)) return;
                if (isActive && isBodyModified(b.dbKey)) {
                    if (window.PCMC_SubD?.setCageWireframe) {
                        window.PCMC_SubD.setCageWireframe(isCageWireframeOn, b.dbKey);
                    }
                    setBodyModifierState(b.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                } else {
                    setBodyModifierState(b.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            });
            if (isActive) {
                P.ModifierStackManager?.applyVisibility(groupInfo);
            }
        };
        ctrlRow.appendChild(meshCageBtn);

        // 3. Cage mode
        const cageBtn = document.createElement('button');
        cageBtn.className = 'pcmc-btn';
        cageBtn.style.cssText = `flex:1; padding:4px 0; display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
        cageBtn.title = t('tip_cage_mode', 'Cage mode in preview (Visible / Transparent / Hidden)');
        cageBtn.innerHTML = getIcon(cageMode);
        cageBtn.onclick = (e) => {
            e.stopPropagation();
            const modes = ['cage-visible', 'cage-transparent', 'cage-hide'];
            let nextIdx = (modes.indexOf(cageMode) + 1) % modes.length;
            cageMode = modes[nextIdx];
            cageBtn.innerHTML = getIcon(cageMode);
            const isActive = switchInput.checked;
            groupBodies.forEach(b => {
                if (isBodyIndependent(b.dbKey)) return;
                if (isActive && isBodyModified(b.dbKey)) {
                    if (window.PCMC_SubD?.setCageMode) {
                        window.PCMC_SubD.setCageMode(cageMode, b.dbKey);
                    }
                    setBodyModifierState(b.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                } else {
                    setBodyModifierState(b.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            });
            if (isActive) {
                P.ModifierStackManager?.applyVisibility(groupInfo);
            }
        };
        ctrlRow.appendChild(cageBtn);

        // 4. Bake mode
        const bakeModeBtn = document.createElement('button');
        bakeModeBtn.className = 'pcmc-btn';
        bakeModeBtn.style.cssText = `flex:1; padding:4px 0; display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
        const updateBakeModeTitle = () => {
            bakeModeBtn.title = t('tip_bake_action', 'Cage action on Bake: ') + (bakeMode === 'folder' ? t('opt_bake_folder', 'Hide in SubD_Cages') : t('opt_bake_trash', 'Delete'));
        };
        updateBakeModeTitle();
        bakeModeBtn.innerHTML = getIcon(bakeMode);
        bakeModeBtn.onclick = (e) => {
            e.stopPropagation();
            bakeMode = bakeMode === 'folder' ? 'trash' : 'folder';
            bakeModeBtn.innerHTML = getIcon(bakeMode);
            updateBakeModeTitle();
            const isActive = switchInput.checked;
            groupBodies.forEach(b => {
                if (isBodyIndependent(b.dbKey)) return;
                if (isActive && isBodyModified(b.dbKey)) {
                    if (window.PCMC_SubD?.setBakeMode) {
                        window.PCMC_SubD.setBakeMode(bakeMode, b.dbKey);
                    }
                    setBodyModifierState(b.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                } else {
                    setBodyModifierState(b.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            });
        };
        ctrlRow.appendChild(bakeModeBtn);

        cardBody.appendChild(ctrlRow);

        // Строка 3: Ползунок прозрачности (10%..100%)
        const opacityRow = document.createElement('div');
        opacityRow.className = 'pcmc-mod-opacity-row';
        opacityRow.style.cssText = `display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:space-between; gap:6px; padding:3px 6px; background:rgb(var(--neutral-700, 50 50 55) / 0.25); border:1px solid rgb(var(--neutral-600, 70 70 76) / 0.25); border-radius:4px; box-sizing:border-box;`;
        opacityRow.innerHTML = `
            <span style="font-size:11px; color:rgb(var(--neutral-300, 180 180 180)); user-select:none; flex-shrink:0;">${t('lbl_opacity', 'Opacity')}</span>
            <input type="range" min="10" max="100" value="${Math.round(previewOpacity * 100)}" style="flex:1; min-width:50px; cursor:pointer; accent-color:rgb(var(--accent-500, 234 179 8)); height:4px; margin:0;">
            <span style="font-size:11px; width:38px; min-width:38px; text-align:right; font-family:monospace; color:rgb(var(--neutral-200, 210 210 210)); flex-shrink:0; white-space:nowrap;">${Math.round(previewOpacity * 100)}%</span>
        `;
        const opacitySlider = opacityRow.querySelector('input');
        const opacityValSpan = opacityRow.querySelector('span:last-child');
        opacitySlider.oninput = () => {
            const val = parseInt(opacitySlider.value, 10);
            opacityValSpan.textContent = `${val}%`;
            previewOpacity = val / 100;
            const isActive = switchInput.checked;
            groupBodies.forEach(b => {
                if (isBodyIndependent(b.dbKey)) return;
                if (isActive && isBodyModified(b.dbKey)) {
                    if (window.PCMC_SubD?.setOpacity) {
                        window.PCMC_SubD.setOpacity(previewOpacity, b.dbKey);
                    }
                    setBodyModifierState(b.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                } else {
                    setBodyModifierState(b.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            });
            if (isActive) {
                P.ModifierStackManager?.applyVisibility(groupInfo);
            }
        };
        cardBody.appendChild(opacityRow);

        // Строка 4: Кнопки запекания Bake Polyspline и Bake Crease
        const bakeGroupRow = document.createElement('div');
        bakeGroupRow.style.cssText = 'display:flex; gap:6px; width:100%; margin-top:2px;';

        const bakeGroupPolyBtn = document.createElement('button');
        bakeGroupPolyBtn.className = 'pcmc-btn';
        bakeGroupPolyBtn.style.cssText = 'flex:1; padding:6px; display:flex; align-items:center; justify-content:center; cursor:pointer;';
        bakeGroupPolyBtn.title = 'Bake Polyspline';
        bakeGroupPolyBtn.innerHTML = getIcon('Bake-polispline', getIcon('bake'));
        bakeGroupPolyBtn.onclick = async (e) => {
            e.stopPropagation();
            if (!switchInput.checked) return;
            const targets = groupBodies.filter(b => !isBodyIndependent(b.dbKey) && isBodyModified(b.dbKey));
            if (targets.length === 0) return;
            bakeGroupPolyBtn.disabled = true;
            bakeGroupPolyBtn.style.opacity = '0.6';
            for (const b of targets) {
                if (window.PCMC_SubD?.bake) {
                    try {
                        await window.PCMC_SubD.bake(b.dbKey);
                    } catch (err) {
                        console.error('[PCMC_SubD] Bake error for group body:', b.name, err);
                    }
                }
            }
            bakeGroupPolyBtn.disabled = false;
            bakeGroupPolyBtn.style.opacity = '1';
            updateTitle();
        };

        const bakeGroupCreaseBtn = document.createElement('button');
        bakeGroupCreaseBtn.className = 'pcmc-btn';
        bakeGroupCreaseBtn.style.cssText = 'flex:1; padding:6px; display:flex; align-items:center; justify-content:center; cursor:pointer;';
        bakeGroupCreaseBtn.title = 'Bake with Crease';
        bakeGroupCreaseBtn.innerHTML = getIcon('bake');
        bakeGroupCreaseBtn.onclick = (e) => {
            e.stopPropagation();
            if (!switchInput.checked) return;
            const targets = groupBodies.filter(b => !isBodyIndependent(b.dbKey) && isBodyModified(b.dbKey));
            if (targets.length === 0) return;

            showDensityMenu(bakeGroupCreaseBtn, async (chosenLevel) => {
                bakeGroupCreaseBtn.disabled = true;
                bakeGroupCreaseBtn.style.opacity = '0.6';
                for (const b of targets) {
                    if (window.PCMC_SubD?.bakeCrease) {
                        try {
                            await window.PCMC_SubD.bakeCrease(b.dbKey, { level: chosenLevel });
                        } catch (err) {
                            console.error('[PCMC_SubD] BakeCrease error for group body:', b.name, err);
                        }
                    }
                }
                bakeGroupCreaseBtn.disabled = false;
                bakeGroupCreaseBtn.style.opacity = '1';
                updateTitle();
            }, curLevel);
        };

        bakeGroupRow.appendChild(bakeGroupPolyBtn);
        bakeGroupRow.appendChild(bakeGroupCreaseBtn);
        cardBody.appendChild(bakeGroupRow);

        // Изменение Advanced Mode
        advInput.onchange = (e) => {
            isAdv = e.target.checked;
            try {
                localStorage.setItem('pcmc_subd_is_advanced', String(isAdv));
            } catch (err) {}
            meshCageBtn.style.display = isAdv ? 'flex' : 'none';
            cageBtn.style.display = isAdv ? 'flex' : 'none';
            bakeModeBtn.style.display = isAdv ? 'flex' : 'none';
            opacityRow.style.display = isAdv ? 'flex' : 'none';

            if (isAdv) {
                cageMode = 'cage-transparent';
                cageBtn.innerHTML = getIcon('cage-transparent');
                groupBodies.forEach(b => {
                    if (!isBodyIndependent(b.dbKey) && isBodyModified(b.dbKey) && window.PCMC_SubD?.setCageMode) {
                        window.PCMC_SubD.setCageMode(cageMode, b.dbKey);
                    }
                });
            } else if (!isAdv && switchInput.checked) {
                cageMode = 'cage-transparent';
                groupBodies.forEach(b => {
                    if (!isBodyIndependent(b.dbKey) && isBodyModified(b.dbKey) && window.PCMC_SubD?.setCageMode) {
                        window.PCMC_SubD.setCageMode(cageMode, b.dbKey);
                    }
                });
            }
        };

        // Master Switch: Включение / выключение модификатора для всей группы
        switchInput.onchange = (e) => {
            e.stopPropagation();
            const willBeActive = switchInput.checked;
            switchInput.indeterminate = false;
            card.classList.toggle('active', willBeActive);
            S.ModifierRules.setGroupEnabled(groupInfo, 'subd', willBeActive); // AUDIT 2026-12-03 (2.5.0)

            groupBodies.forEach(b => {
                if (isBodyIndependent(b.dbKey)) return; // Игнорируем самостоятельные уникальные тела!
                setBodyModifierState(b.dbKey, willBeActive, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, false, isCageWireframeOn);
                if (willBeActive) {
                    if (window.PCMC_SubD?.applyBody) {
                        window.PCMC_SubD.applyBody(b.view || b.item || b.dbKey);
                        window.PCMC_SubD.setLevel?.(curLevel, b.dbKey);
                        window.PCMC_SubD.setWireframe?.(isWireframeOn, b.dbKey);
                        window.PCMC_SubD.setCageWireframe?.(isCageWireframeOn, b.dbKey);
                        window.PCMC_SubD.setCageMode?.(cageMode, b.dbKey);
                        window.PCMC_SubD.setOpacity?.(previewOpacity, b.dbKey);
                        window.PCMC_SubD.setBakeMode?.(bakeMode, b.dbKey);
                    }
                } else {
                    if (window.PCMC_SubD?.removeModifier) {
                        window.PCMC_SubD.removeModifier(b.dbKey);
                    }
                    if (window.PCMC_SubD_Renderer?.removeMesh) {
                        window.PCMC_SubD_Renderer.removeMesh(b.dbKey);
                    }
                }
            });

            if (P.ModifierStackManager) {
                P.ModifierStackManager.applyVisibility(groupInfo);
                P.ModifierStackManager.updateButtonsUI(groupInfo);
                groupBodies.forEach(b => P.ModifierStackManager.updateButtonsUI(b));
            } else {
                groupBodies.forEach(b => {
                    document.querySelectorAll(`.pcmc-outliner-mod-btn[data-db-key="${b.dbKey}"]`).forEach(btn => {
                        btn.classList.toggle('has-modifier', willBeActive);
                    });
                });
                document.querySelectorAll(`.pcmc-outliner-mod-btn[data-group-name="${groupInfo.name}"]`).forEach(btn => {
                    btn.classList.toggle('has-modifier', willBeActive);
                });
            }

            updateTitle();
        };

        card.appendChild(cardBody);
        if (container && !container.contains(card)) {
            container.appendChild(card);
        }
        return card;
    }

    // --- Регистрация модуля в PCMC_Outliner ---
    P.registerModule('subd', {
        id: 'subd',
        name: 'SubD Engine',
        icon: 'subd-mod',
        targetTypes: ['solid', 'sheet'],
        isAvailable: () => Boolean(window.PCMC_SubD),

        hasModifier: function (dbKey) {
            return isBodyModified(dbKey);
        },

        hasGroupModifier: function (groupInfo) {
            const gStack = P.ModifierStackManager ? P.ModifierStackManager.getDirectGroupStack(groupInfo) : [];
            return gStack.includes('subd');
        },

        init: function () {
            // Подписка на внешние изменения модификатора из SubD Engine
            window.addEventListener('pcmc-subd-modifier-changed', (e) => {
                const { dbKey, hasModifier, level } = e.detail || {};
                if (dbKey !== undefined) {
                    // AUDIT 2026-12-03 (2.5.0): the event carries only the level, the other settings are kept.
                    const saved = getBodyModifierState(dbKey) || {};
                    setBodyModifierState(dbKey, hasModifier, level || saved.level, saved.isWireframeOn, saved.cageMode, saved.previewOpacity, saved.bakeMode, undefined, saved.isCageWireframeOn);
                    // SubD applied from its own panel is the body's own modifier and needs a place in the stack.
                    if (hasModifier && !P.ModifierStackManager.getStack({ dbKey }).includes('subd')) P.ModifierStackManager.setStack({ dbKey }, ['subd', ...P.ModifierStackManager.getStack({ dbKey })]);
                    // Обновляем подсветку кнопок через ModifierStackManager
                    if (P.ModifierStackManager?.updateButtonsUI) {
                        P.ModifierStackManager.updateButtonsUI({ dbKey });
                        document.querySelectorAll('.pcmc-outliner-mod-btn[data-is-group="true"]').forEach(gBtn => {
                            const gName = gBtn.dataset.groupName;
                            if (gName) P.ModifierStackManager.updateButtonsUI({ name: gName, isGroup: true });
                        });
                    } else {
                        document.querySelectorAll(`.pcmc-outliner-mod-btn[data-db-key="${dbKey}"]`).forEach(btn => {
                            const active = P.isBodyModified ? P.isBodyModified(dbKey) : !!hasModifier;
                            btn.classList.toggle('has-modifier', !!active);
                        });
                    }
                }
            });
        },

        // --- 1. Кнопка меню модификаторов во вкладке Outline ---
        onOutlineRow: function (rowEl, bodyInfo) {
            // Кнопка и статус уже гарантированно инициализируются через ensureModifierButton
        },

        // --- 2. Содержимое попапа модификатора SubD ---
        renderModifiersPopup: function (container, bodyInfo) {
            if (bodyInfo && bodyInfo.isGroup) {
                return renderGroupModifiersPopup(container, bodyInfo);
            }
            const hasMod = isBodyModified(bodyInfo.dbKey);
            const data = getSubdStorage();
            const storedMod = data.modifiers ? data.modifiers[`${getDocKey()}:${bodyInfo.dbKey}`] : null;

            const liveMod = (window.PCMC_SubD && typeof window.PCMC_SubD.getModifier === 'function')
                ? window.PCMC_SubD.getModifier(bodyInfo.dbKey) : null;
            const liveState = (window.PCMC_SubD && typeof window.PCMC_SubD.getState === 'function')
                ? window.PCMC_SubD.getState() : null;
            const isTargetActive = liveState && String(liveState.targetDbKey) === String(bodyInfo.dbKey);

            let isAdv = false;
            try {
                isAdv = localStorage.getItem('pcmc_subd_is_advanced') === 'true';
            } catch (e) {}

            let curLevel = liveMod?.level || (isTargetActive ? liveState.currentLevel : null) || storedMod?.level || 3;
            let isPreviewOn = liveMod ? liveMod.isPreviewOn : (isTargetActive ? liveState.isPreviewOn : (storedMod?.enabled ?? hasMod));
            let isWireframeOn = liveMod ? liveMod.isWireframeOn : (isTargetActive ? liveState.isWireframeOn : (storedMod?.isWireframeOn ?? false));
            let isCageWireframeOn = liveMod ? liveMod.isCageWireframeOn : (isTargetActive ? liveState.isCageWireframeOn : (storedMod?.isCageWireframeOn ?? false));
            let cageMode = liveMod ? liveMod.cageMode : (isTargetActive ? liveState.cageMode : (storedMod?.cageMode ?? 'cage-transparent'));
            let bakeMode = liveMod ? liveMod.bakeMode : (isTargetActive ? liveState.bakeMode : (storedMod?.bakeMode ?? 'trash'));
            let previewOpacity = liveMod?.previewOpacity ?? (isTargetActive && liveState.previewOpacity !== undefined ? liveState.previewOpacity : (storedMod?.previewOpacity ?? 1.0));

            let isExpanded = false;

            const card = document.createElement('div');
            card.className = `pcmc-mod-card ${hasMod ? 'active' : ''}`;

            // --- 1. Шапка карточки (Header) ---
            const cardHeader = document.createElement('div');
            cardHeader.className = 'pcmc-mod-card-header';

            // Левая часть: иконка + заголовок + переключатель активности
            const headerLeft = document.createElement('div');
            headerLeft.style.cssText = 'display:flex; align-items:center; gap:6px; flex:1; overflow:hidden;';

            const iconSpan = document.createElement('span');
            iconSpan.className = 'pcmc-mod-card-icon';
            iconSpan.style.cssText = 'display:inline-flex; align-items:center; width:14px; height:14px; color:rgb(var(--accent-500, 234 179 8)); flex-shrink:0;';
            iconSpan.innerHTML = getIcon('subd-mod');

            const titleSpan = document.createElement('span');
            titleSpan.className = 'pcmc-mod-card-title';
            titleSpan.style.cssText = 'font-weight:600; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;';
            titleSpan.textContent = 'SubD (Catmull-Clark)';

            const switchLabel = document.createElement('label');
            switchLabel.className = 'pcmc-switch pcmc-switch-sm';
            switchLabel.title = t('tip_enable_mod', 'Enable / Disable Modifier');
            switchLabel.style.margin = '0';
            switchLabel.style.flexShrink = '0';

            const switchInput = document.createElement('input');
            switchInput.type = 'checkbox';
            switchInput.checked = hasMod;

            const switchSlider = document.createElement('span');
            switchSlider.className = 'pcmc-switch-slider';
            switchLabel.appendChild(switchInput);
            switchLabel.appendChild(switchSlider);

            headerLeft.appendChild(iconSpan);
            headerLeft.appendChild(titleSpan);
            headerLeft.appendChild(switchLabel);

            // Правая часть: шеврон разворачивания nav-arrow-right
            const chevron = document.createElement('span');
            chevron.className = `pcmc-mod-chevron ${isExpanded ? 'expanded' : ''}`;
            chevron.title = isExpanded ? 'Collapse' : 'Expand';
            chevron.innerHTML = getIcon('nav-arrow-right', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>');

            cardHeader.appendChild(headerLeft);
            cardHeader.appendChild(chevron);
            card.appendChild(cardHeader);

            // --- 2. Тело карточки (Body) ---
            const cardBody = document.createElement('div');
            cardBody.className = 'pcmc-mod-card-body';
            cardBody.style.display = isExpanded ? 'flex' : 'none';

            // Хелпер гарантирования активной цели в PCMC_SubD
            function ensureBodyActive() {
                const Bridge = window.PCMC_Editor;
                let item = null;
                if (Bridge) {
                    if (bodyInfo.versionId && typeof Bridge.lookupItem === 'function') {
                        item = Bridge.lookupItem(bodyInfo.versionId);
                    }
                    if (!item && bodyInfo.dbKey && typeof Bridge.getAllBodies === 'function') {
                        const all = Bridge.getAllBodies();
                        item = all.find(b => b.view && Bridge.nodes?.item2key && Bridge.nodes.item2key(b.view) === bodyInfo.dbKey);
                    }
                    if (!item && bodyInfo.name && typeof Bridge.getAllBodies === 'function') {
                        const all = Bridge.getAllBodies();
                        item = all.find(b => b.view && Bridge.nodes?.getName && Bridge.nodes.getName(Bridge.nodes.item2key(b.view)) === bodyInfo.name);
                    }
                }
                if (!item && (bodyInfo.view || bodyInfo.viewObj)) {
                    item = { view: bodyInfo.view || bodyInfo.viewObj, model: bodyInfo.model || (bodyInfo.view || bodyInfo.viewObj).userData?.model };
                }
                if (window.PCMC_SubD?.applyBody) {
                    window.PCMC_SubD.applyBody(item || bodyInfo.dbKey);
                }
                return item;
            }

            // Переключение раскрытия карточки
            function toggleExpand(e) {
                if (e) {
                    e.stopPropagation();
                }
                isExpanded = !isExpanded;
                cardBody.style.display = isExpanded ? 'flex' : 'none';
                chevron.classList.toggle('expanded', isExpanded);
                chevron.title = isExpanded ? 'Collapse' : 'Expand';
            }
            chevron.onclick = toggleExpand;

            // --- Строка 1: Переключатель Advanced Mode ---
            const advRow = document.createElement('div');
            advRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:2px 2px;';
            advRow.innerHTML = `
                <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">${t('lbl_advanced_mode', 'Advanced mode')}</span>
                <label class="pcmc-switch pcmc-switch-sm" title="${t('tip_advanced_mode', 'Toggle between Simple and Advanced mode')}" style="margin:0;">
                    <input type="checkbox" ${isAdv ? 'checked' : ''}>
                    <span class="pcmc-switch-slider"></span>
                </label>
            `;
            const advInput = advRow.querySelector('input');
            cardBody.appendChild(advRow);

            // --- Строка 2: Кнопки управления (Уровень, Сетка, Клетка, Bake mode) ---
            const ctrlRow = document.createElement('div');
            ctrlRow.style.cssText = 'display:flex; gap:4px; justify-content:space-between;';

            // 1. Циклический выбор уровня L1..L4
            const lvlCycleBtn = document.createElement('button');
            lvlCycleBtn.className = 'pcmc-btn pcmc-btn-primary';
            lvlCycleBtn.style.cssText = 'flex:1; padding:4px 0; display:flex; align-items:center; justify-content:center; cursor:pointer; font-weight:bold; font-size:11px;';
            const updateLvlBtn = () => {
                lvlCycleBtn.innerHTML = getIcon(`subdiv-${curLevel}`) || `L${curLevel}`;
                lvlCycleBtn.title = t('tip_subdiv_lvl', 'Subdivision level: {lvl} (click to cycle)').replace('{lvl}', curLevel);
            };
            updateLvlBtn();
            lvlCycleBtn.onclick = (e) => {
                e.stopPropagation();
                curLevel = (curLevel % 4) + 1;
                updateLvlBtn();
                if (switchInput.checked) {
                    ensureBodyActive();
                    if (window.PCMC_SubD?.setLevel) {
                        window.PCMC_SubD.setLevel(curLevel, bodyInfo.dbKey);
                    }
                    setBodyModifierState(bodyInfo.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                    P.ModifierStackManager?.applyVisibility(bodyInfo);
                } else {
                    setBodyModifierState(bodyInfo.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            };
            ctrlRow.appendChild(lvlCycleBtn);

            // 2. Тумблер Wireframe
            const wireBtn = document.createElement('button');
            wireBtn.className = 'pcmc-btn' + (isWireframeOn ? ' pcmc-btn-primary' : '');
            wireBtn.style.cssText = 'flex:1; padding:4px 0; display:flex; align-items:center; justify-content:center; cursor:pointer;';
            wireBtn.title = t('tip_wireframe_toggle', 'Wireframe on mesh');
            wireBtn.innerHTML = getIcon('wireframe');
            wireBtn.onclick = (e) => {
                e.stopPropagation();
                isWireframeOn = !isWireframeOn;
                wireBtn.className = 'pcmc-btn' + (isWireframeOn ? ' pcmc-btn-primary' : '');
                if (switchInput.checked) {
                    ensureBodyActive();
                    if (window.PCMC_SubD?.setWireframe) {
                        window.PCMC_SubD.setWireframe(isWireframeOn, bodyInfo.dbKey);
                    }
                    setBodyModifierState(bodyInfo.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                    P.ModifierStackManager?.applyVisibility(bodyInfo);
                } else {
                    setBodyModifierState(bodyInfo.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            };
            ctrlRow.appendChild(wireBtn);

            // 2.5 Coarse Cage Wireframe (Только в Advanced mode)
            const meshCageBtn = document.createElement('button');
            meshCageBtn.className = 'pcmc-btn' + (isCageWireframeOn ? ' pcmc-btn-primary' : '');
            meshCageBtn.style.cssText = `flex:1; padding:4px 0; display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
            meshCageBtn.title = t('tip_cage_wireframe_toggle', 'Coarse cage wireframe');
            meshCageBtn.innerHTML = getIcon('mesh-cage');
            meshCageBtn.onclick = (e) => {
                e.stopPropagation();
                isCageWireframeOn = !isCageWireframeOn;
                meshCageBtn.className = 'pcmc-btn' + (isCageWireframeOn ? ' pcmc-btn-primary' : '');
                if (switchInput.checked) {
                    ensureBodyActive();
                    if (window.PCMC_SubD?.setCageWireframe) {
                        window.PCMC_SubD.setCageWireframe(isCageWireframeOn, bodyInfo.dbKey);
                    }
                    setBodyModifierState(bodyInfo.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                    P.ModifierStackManager?.applyVisibility(bodyInfo);
                } else {
                    setBodyModifierState(bodyInfo.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            };
            ctrlRow.appendChild(meshCageBtn);

            // 4. Режим клетки (Cage mode)
            const cageBtn = document.createElement('button');
            cageBtn.className = 'pcmc-btn';
            cageBtn.style.cssText = `flex:1; padding:4px 0; display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
            cageBtn.title = t('tip_cage_mode', 'Cage mode in preview (Visible / Transparent / Hidden)');
            cageBtn.innerHTML = getIcon(cageMode);
            cageBtn.onclick = (e) => {
                e.stopPropagation();
                const modes = ['cage-visible', 'cage-transparent', 'cage-hide'];
                let nextIdx = (modes.indexOf(cageMode) + 1) % modes.length;
                cageMode = modes[nextIdx];
                cageBtn.innerHTML = getIcon(cageMode);
                if (switchInput.checked) {
                    ensureBodyActive();
                    if (window.PCMC_SubD?.setCageMode) {
                        window.PCMC_SubD.setCageMode(cageMode, bodyInfo.dbKey);
                    }
                    setBodyModifierState(bodyInfo.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                    P.ModifierStackManager?.applyVisibility(bodyInfo);
                } else {
                    setBodyModifierState(bodyInfo.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            };
            ctrlRow.appendChild(cageBtn);

            // 5. Режим Bake (Bake action mode)
            const bakeModeBtn = document.createElement('button');
            bakeModeBtn.className = 'pcmc-btn';
            bakeModeBtn.style.cssText = `flex:1; padding:4px 0; display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
            const updateBakeModeTitle = () => {
                bakeModeBtn.title = t('tip_bake_action', 'Cage action on Bake: ') + (bakeMode === 'folder' ? t('opt_bake_folder', 'Hide in SubD_Cages') : t('opt_bake_trash', 'Delete'));
            };
            updateBakeModeTitle();
            bakeModeBtn.innerHTML = getIcon(bakeMode);
            bakeModeBtn.onclick = (e) => {
                e.stopPropagation();
                bakeMode = bakeMode === 'folder' ? 'trash' : 'folder';
                bakeModeBtn.innerHTML = getIcon(bakeMode);
                updateBakeModeTitle();
                if (switchInput.checked) {
                    ensureBodyActive();
                    if (window.PCMC_SubD?.setBakeMode) {
                        window.PCMC_SubD.setBakeMode(bakeMode, bodyInfo.dbKey);
                    }
                    setBodyModifierState(bodyInfo.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                } else {
                    setBodyModifierState(bodyInfo.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            };
            ctrlRow.appendChild(bakeModeBtn);

            cardBody.appendChild(ctrlRow);

            // --- Строка 3: Ползунок прозрачности (10%..100%) ---
            const opacityRow = document.createElement('div');
            opacityRow.className = 'pcmc-mod-opacity-row';
            opacityRow.style.cssText = `display:${isAdv ? 'flex' : 'none'}; align-items:center; justify-content:space-between; gap:6px; padding:3px 6px; background:rgb(var(--neutral-700, 50 50 55) / 0.25); border:1px solid rgb(var(--neutral-600, 70 70 76) / 0.25); border-radius:4px; box-sizing:border-box;`;
            opacityRow.innerHTML = `
                <span style="font-size:11px; color:rgb(var(--neutral-300, 180 180 180)); user-select:none; flex-shrink:0;">${t('lbl_opacity', 'Opacity')}</span>
                <input type="range" min="10" max="100" value="${Math.round(previewOpacity * 100)}" style="flex:1; min-width:50px; cursor:pointer; accent-color:rgb(var(--accent-500, 234 179 8)); height:4px; margin:0;">
                <span style="font-size:11px; width:38px; min-width:38px; text-align:right; font-family:monospace; color:rgb(var(--neutral-200, 210 210 210)); flex-shrink:0; white-space:nowrap;">${Math.round(previewOpacity * 100)}%</span>
            `;
            const opacitySlider = opacityRow.querySelector('input');
            const opacityValSpan = opacityRow.querySelector('span:last-child');
            opacitySlider.oninput = () => {
                const val = parseInt(opacitySlider.value, 10);
                opacityValSpan.textContent = `${val}%`;
                previewOpacity = val / 100;
                if (switchInput.checked) {
                    if (window.PCMC_SubD?.setOpacity) {
                        window.PCMC_SubD.setOpacity(previewOpacity, bodyInfo.dbKey);
                    }
                    setBodyModifierState(bodyInfo.dbKey, true, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                    P.ModifierStackManager?.applyVisibility(bodyInfo);
                } else {
                    setBodyModifierState(bodyInfo.dbKey, false, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);
                }
            };
            cardBody.appendChild(opacityRow);

            // --- Строка 4: Кнопки запекания Bake Polyspline и Bake Crease ---
            const bakeRow = document.createElement('div');
            bakeRow.style.cssText = 'display:flex; gap:6px; width:100%; margin-top:2px;';

            const bakePolyBtn = document.createElement('button');
            bakePolyBtn.className = 'pcmc-btn';
            bakePolyBtn.style.cssText = 'flex:1; padding:6px; display:flex; align-items:center; justify-content:center; cursor:pointer;';
            bakePolyBtn.title = 'Bake Polyspline';
            bakePolyBtn.innerHTML = getIcon('Bake-polispline', getIcon('bake'));
            bakePolyBtn.onclick = (e) => {
                e.stopPropagation();
                if (!switchInput.checked) return;
                ensureBodyActive();
                if (window.PCMC_SubD?.bake) {
                    window.PCMC_SubD.bake(bodyInfo.dbKey);
                }
            };

            const bakeCreaseBtn = document.createElement('button');
            bakeCreaseBtn.className = 'pcmc-btn';
            bakeCreaseBtn.style.cssText = 'flex:1; padding:6px; display:flex; align-items:center; justify-content:center; cursor:pointer;';
            bakeCreaseBtn.title = 'Bake with Crease';
            bakeCreaseBtn.innerHTML = getIcon('bake');
            bakeCreaseBtn.onclick = (e) => {
                e.stopPropagation();
                if (!switchInput.checked) return;
                ensureBodyActive();
                showDensityMenu(bakeCreaseBtn, async (chosenLevel) => {
                    bakeCreaseBtn.disabled = true;
                    bakeCreaseBtn.style.opacity = '0.6';
                    await new Promise(resolve => requestAnimationFrame(resolve));
                    try {
                        if (window.PCMC_SubD?.bakeCrease) {
                            await window.PCMC_SubD.bakeCrease(bodyInfo.dbKey, { level: chosenLevel });
                        }
                    } catch (err) {
                        console.error('[PCMC_SubD] BakeCrease error:', err);
                    } finally {
                        bakeCreaseBtn.disabled = false;
                        bakeCreaseBtn.style.opacity = '1';
                    }
                }, curLevel);
            };

            bakeRow.appendChild(bakePolyBtn);
            bakeRow.appendChild(bakeCreaseBtn);
            cardBody.appendChild(bakeRow);

            // Реакция на изменение Advanced Mode
            advInput.onchange = (e) => {
                isAdv = e.target.checked;
                try {
                    localStorage.setItem('pcmc_subd_is_advanced', String(isAdv));
                } catch (err) {}
                meshCageBtn.style.display = isAdv ? 'flex' : 'none';
                cageBtn.style.display = isAdv ? 'flex' : 'none';
                bakeModeBtn.style.display = isAdv ? 'flex' : 'none';
                opacityRow.style.display = isAdv ? 'flex' : 'none';

                if (isAdv) {
                    cageMode = 'cage-transparent';
                    cageBtn.innerHTML = getIcon('cage-transparent');
                    if (window.PCMC_SubD?.setCageMode) {
                        window.PCMC_SubD.setCageMode(cageMode, bodyInfo.dbKey);
                    }
                } else if (!isAdv && switchInput.checked) {
                    cageMode = 'cage-transparent';
                    if (window.PCMC_SubD?.setCageMode) {
                        window.PCMC_SubD.setCageMode(cageMode, bodyInfo.dbKey);
                    }
                }
                if (window.PCMC_SubD_UI?.setAdvanced) {
                    window.PCMC_SubD_UI.setAdvanced(isAdv, false);
                }
            };

            // Реакция на переключатель активности модификатора (Enable / Disable)
            switchInput.onchange = (e) => {
                e.stopPropagation();
                const willBeActive = switchInput.checked;
                card.classList.toggle('active', willBeActive);
                setBodyModifierState(bodyInfo.dbKey, willBeActive, curLevel, isWireframeOn, cageMode, previewOpacity, bakeMode, undefined, isCageWireframeOn);

                if (willBeActive) {
                    ensureBodyActive();
                    if (window.PCMC_SubD) {
                        if (window.PCMC_SubD.setLevel) window.PCMC_SubD.setLevel(curLevel, bodyInfo.dbKey);
                        if (window.PCMC_SubD.setWireframe) window.PCMC_SubD.setWireframe(isWireframeOn, bodyInfo.dbKey);
                        if (window.PCMC_SubD.setCageWireframe) window.PCMC_SubD.setCageWireframe(isCageWireframeOn, bodyInfo.dbKey);
                        if (window.PCMC_SubD.setCageMode) window.PCMC_SubD.setCageMode(cageMode, bodyInfo.dbKey);
                        if (window.PCMC_SubD.setOpacity) window.PCMC_SubD.setOpacity(previewOpacity, bodyInfo.dbKey);
                        if (window.PCMC_SubD.setBakeMode) window.PCMC_SubD.setBakeMode(bakeMode, bodyInfo.dbKey);
                    }
                } else {
                    if (window.PCMC_SubD?.removeModifier) {
                        window.PCMC_SubD.removeModifier(bodyInfo.dbKey);
                    }
                    if (window.PCMC_SubD_Renderer?.removeMesh) {
                        window.PCMC_SubD_Renderer.removeMesh(bodyInfo.dbKey);
                    }
                }

                if (P.ModifierStackManager) {
                    P.ModifierStackManager.applyVisibility(bodyInfo);
                    P.ModifierStackManager.updateButtonsUI(bodyInfo);
                } else {
                    // Обновляем кнопку в строке Outliner
                    document.querySelectorAll(`.pcmc-outliner-mod-btn[data-db-key="${bodyInfo.dbKey}"]`).forEach(btn => {
                        btn.classList.toggle('has-modifier', willBeActive);
                    });
                }
            };

            card.appendChild(cardBody);
            if (container && !container.contains(card)) {
                container.appendChild(card);
            }
            return card;
        },

        // --- 3. Кнопка криза и веса для ребер во вкладке Edit Mode ---
        onEditModeRow: function (rowEl, node) {
            if (!node || node.subType !== 'edge' || (node.level !== undefined && node.level !== 3) || node.type !== 'item') return;

            const dbKey = node.dbKey !== undefined ? node.dbKey : resolveBodyDbKey(node.vId);
            if (!isBodySubdActive(dbKey)) {
                const existingBtn = rowEl.querySelector('.pcmc-edge-crease-btn');
                if (existingBtn) existingBtn.remove();
                return;
            }

            let creaseBtn = rowEl.querySelector('.pcmc-edge-crease-btn');
            const curWeight = getCreaseWeight(node);

            if (!creaseBtn) {
                creaseBtn = document.createElement('button');
                creaseBtn.className = 'pcmc-edge-crease-btn';
                creaseBtn.title = 'Edge Crease (Click: toggle 0/1, Right-click: set weight)';

                const iconSpan = document.createElement('span');
                iconSpan.className = 'pcmc-crease-icon';
                iconSpan.innerHTML = getIcon('crease', CREASE_ICON_SVG);

                const valSpan = document.createElement('span');
                valSpan.className = 'pcmc-crease-val';

                creaseBtn.appendChild(iconSpan);
                creaseBtn.appendChild(valSpan);

                // ЛКМ: Быстрое переключение 0.00 / 1.00 (для одного или всех выделенных)
                creaseBtn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const targets = getSelectedEdgeTargets(node);
                    const w = getCreaseWeight(node);
                    const newWeight = w > 0 ? 0.00 : 1.00;
                    applyWeightToTargets(targets, newWeight);
                };

                // ПКМ: контекстный слайдер веса 0.00 - 1.00
                creaseBtn.oncontextmenu = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openCreaseSliderPopover(creaseBtn, node);
                };

                // Вставляем кнопку в конец строки
                rowEl.appendChild(creaseBtn);
            }

            updateCreaseBtnUI(creaseBtn, curWeight);
        }
    });

    function getSelectedEdgeTargets(clickedNode) {
        const Bridge = window.PCMC_Editor;
        const clickedTarget = getEdgeCreaseTarget(clickedNode);
        if (!Bridge || typeof Bridge.getSelectedIds !== 'function') {
            return [clickedTarget];
        }

        const rawIds = Bridge.getSelectedIds();
        const selected = [];
        rawIds.forEach(id => {
            const parts = id.split(':');
            const token = parts.length >= 2 ? parts[1] : parts[0];
            const match = token.match(/^(\d+)e(\d+)$/i);
            if (match) {
                selected.push({
                    vId: parseInt(match[1], 10),
                    edgeId: parseInt(match[2], 10)
                });
            }
        });

        const isClickedInSelection = selected.some(s => s.vId === clickedTarget.vId && s.edgeId === clickedTarget.edgeId);

        if (isClickedInSelection && selected.length > 1) {
            const valid = [];
            selected.forEach(s => {
                const dbKey = resolveBodyDbKey(s.vId);
                if (isBodySubdActive(dbKey)) {
                    const pid = resolveEdgePersistentId(s.vId, s.edgeId);
                    valid.push({
                        vId: s.vId,
                        edgeId: s.edgeId,
                        dbKey: dbKey,
                        pid: pid,
                        srcEdgeId: pid ? ('p' + pid) : ('d' + s.edgeId)
                    });
                }
            });
            if (valid.length > 0) return valid;
        }

        return [clickedTarget];
    }

    function applyWeightToTargets(targets, weight) {
        const num = Math.max(0, Math.min(1, parseFloat(weight) || 0));
        const rounded = parseFloat(num.toFixed(2));
        const docK = getDocKey();
        const data = getSubdStorage();
        if (!data.creases) data.creases = {};

        const byBody = new Map();
        targets.forEach(t => {
            if (!t.dbKey) return;
            if (!byBody.has(t.dbKey)) byBody.set(t.dbKey, []);
            byBody.get(t.dbKey).push(t);
        });

        byBody.forEach((tList, dbKey) => {
            const k = `${docK}:${dbKey}`;
            if (!data.creases[k]) data.creases[k] = {};
            const weightMap = {};

            tList.forEach(t => {
                const srcIdP = t.pid ? ('p' + t.pid) : null;
                const srcIdD = t.edgeId !== undefined && t.edgeId !== null ? ('d' + t.edgeId) : null;
                const pKeys = [srcIdP, srcIdD].filter(Boolean);
                if (pKeys.length === 0 && t.srcEdgeId) pKeys.push(t.srcEdgeId);

                pKeys.forEach(srcId => {
                    if (rounded <= 0) {
                        delete data.creases[k][srcId];
                        weightMap[srcId] = 0;
                    } else {
                        data.creases[k][srcId] = rounded;
                        weightMap[srcId] = rounded;
                    }
                });
            });

            if (Object.keys(data.creases[k]).length === 0) {
                delete data.creases[k];
            }

            if (window.PCMC_SubD_Creases && typeof window.PCMC_SubD_Creases.setWeightsBatch === 'function') {
                window.PCMC_SubD_Creases.setWeightsBatch(docK, dbKey, weightMap);
            } else {
                window.dispatchEvent(new CustomEvent('pcmc-subd-crease-changed', {
                    detail: { docKey: docK, bodyKey: dbKey, batch: true }
                }));
            }
        });

        saveSubdStorage(data);
        updateAllVisibleCreaseButtons();
    }

    function updateAllVisibleCreaseButtons() {
        const container = document.getElementById('pcmc-edit-mode-container');
        if (!container) return;

        container.querySelectorAll('.pcmc-tree-row').forEach(row => {
            if (row.dataset.subType !== 'edge' || row.dataset.level !== '3') return;
            const btn = row.querySelector('.pcmc-edge-crease-btn');
            if (!btn) return;

            const vId = parseInt(row.dataset.vId, 10);
            const edgeId = parseInt(row.dataset.id, 10);
            if (!vId || isNaN(edgeId)) return;

            const pid = row.dataset.persistentId ? parseInt(row.dataset.persistentId, 10) : undefined;
            const dbKey = row.dataset.dbKey ? parseInt(row.dataset.dbKey, 10) : resolveBodyDbKey(vId);
            const w = getCreaseWeight({ vId, itemId: edgeId, persistentId: pid, dbKey });
            updateCreaseBtnUI(btn, w);
        });
    }

    function updateCreaseBtnUI(btn, weight) {
        const valSpan = btn.querySelector('.pcmc-crease-val');
        if (weight > 0) {
            btn.classList.add('has-crease');
            if (valSpan) valSpan.textContent = weight.toFixed(2);
        } else {
            btn.classList.remove('has-crease');
            if (valSpan) valSpan.textContent = '';
        }
    }

    // Всплывающее окно точной настройки веса криза 0.00 - 1.00
    function openCreaseSliderPopover(targetBtn, node) {
        document.querySelectorAll('.pcmc-crease-popover').forEach(p => p.remove());

        const targets = getSelectedEdgeTargets(node);
        const count = targets.length;

        const pop = document.createElement('div');
        pop.className = 'pcmc-crease-popover pcmc-window';
        pop.style.cssText = `
            position: fixed;
            z-index: 100060;
            width: 220px;
            padding: 8px 10px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.6);
        `;

        const titleRow = document.createElement('div');
        titleRow.style.cssText = 'display: flex; justify-content: space-between; align-items: center; font-size: 11px; font-weight: bold;';
        const titleText = count > 1 ? `${count} Selected Edges Crease` : `Edge #${node.itemId} Crease`;
        titleRow.innerHTML = `<span>${titleText}</span>`;

        const closeBtn = document.createElement('button');
        closeBtn.className = 'pcmc-icon-btn';
        closeBtn.innerHTML = getIcon('cross', '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>');
        closeBtn.onclick = () => pop.remove();
        titleRow.appendChild(closeBtn);
        pop.appendChild(titleRow);

        let currentW = getCreaseWeight(node);

        const sliderRow = document.createElement('div');
        sliderRow.style.cssText = 'display: flex; align-items: center; gap: 8px;';

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = '0';
        slider.max = '1';
        slider.step = '0.01';
        slider.value = currentW.toString();
        slider.style.flex = '1';

        const numInput = document.createElement('input');
        numInput.type = 'number';
        numInput.min = '0';
        numInput.max = '1';
        numInput.step = '0.05';
        numInput.value = currentW.toFixed(2);
        numInput.className = 'pcmc-input';
        numInput.style.width = '48px';
        numInput.style.padding = '2px 4px';
        numInput.style.fontSize = '11px';

        if (window.PCMC_UI && window.PCMC_UI.preventGlobalHotkeys) {
            window.PCMC_UI.preventGlobalHotkeys(numInput);
        }

        const applyVal = (val) => {
            const num = Math.max(0, Math.min(1, parseFloat(val) || 0));
            slider.value = num.toString();
            numInput.value = num.toFixed(2);
            applyWeightToTargets(targets, num);
        };

        slider.oninput = () => applyVal(slider.value);
        numInput.onchange = () => applyVal(numInput.value);

        sliderRow.appendChild(slider);
        sliderRow.appendChild(numInput);
        pop.appendChild(sliderRow);

        // Быстрые пресеты веса [0.0] [0.25] [0.5] [0.75] [1.0]
        const presetsRow = document.createElement('div');
        presetsRow.style.cssText = 'display: flex; gap: 4px; justify-content: space-between;';
        [0.0, 0.25, 0.5, 0.75, 1.0].forEach(pVal => {
            const pBtn = document.createElement('button');
            pBtn.className = 'pcmc-btn pcmc-btn-xs';
            pBtn.style.padding = '2px 4px';
            pBtn.style.fontSize = '9px';
            pBtn.textContent = pVal.toFixed(2);
            pBtn.onclick = () => applyVal(pVal);
            presetsRow.appendChild(pBtn);
        });
        pop.appendChild(presetsRow);

        document.body.appendChild(pop);

        // Позиционирование
        const rect = targetBtn.getBoundingClientRect();
        pop.style.top = `${Math.min(window.innerHeight - 120, Math.max(10, rect.top - 20))}px`;
        pop.style.left = `${Math.max(10, rect.left - 230)}px`;

        const autoClose = (e) => {
            if (!pop.contains(e.target) && e.target !== targetBtn) {
                pop.remove();
                document.removeEventListener('pointerdown', autoClose, true);
            }
        };
        setTimeout(() => document.addEventListener('pointerdown', autoClose, true), 50);
    }

    // Авто-обновление индикаторов при любых изменениях весов в сессии
    window.addEventListener('pcmc-subd-crease-changed', () => {
        updateAllVisibleCreaseButtons();
    });
})();

