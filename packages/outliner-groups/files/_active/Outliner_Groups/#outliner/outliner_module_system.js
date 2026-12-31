// #outliner/outliner_module_system.js
// Ядро модулей и модификаторов аутлайнера (Plugin Engine)
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const P = window.PCMC_Outliner = window.PCMC_Outliner || {};

    const modulesRegistry = new Map(); // moduleId -> moduleDef
    let activePopover = null;
    let activeOutsideHandler = null;
    let activeEscHandler = null;


    const DRAG_HANDLE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';
    const MODIFIER_ICON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3H5.6C5.26863 3 5 3.26863 5 3.6V20.4C5 20.7314 5.26863 21 5.6 21H10"/><path d="M11 7H13M11 12H13M11 17H13"/><path d="M14 3H18.4C18.7314 3 19 3.26863 19 3.6V20.4C19 20.7314 18.7314 21 18.4 21H14"/></svg>';
    // The chain is the one Plasticity draws on asset instances. The brackets leave its corner free.
    const INHERITED_ICON_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none">'
        + '<g stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8V13.6C3.5 13.82 3.68 14 3.9 14H6.6"/><path d="M7.4 8.4H8.9M7.4 11.3H8.9"/><path d="M11 2H12.5C12.72 2 12.9 2.18 12.9 2.4V13.6C12.9 13.82 12.72 14 12.5 14H9.7"/></g>'
        + '<g fill="#999999"><path d="M3.625 1L3.95801 1C4.30319 1 4.58301 1.27982 4.58301 1.625C4.58301 1.97018 4.30319 2.25 3.95801 2.25H3.625C2.86561 2.25 2.25 2.86561 2.25 3.625C2.25 4.38439 2.86561 5 3.625 5H3.95801C4.30319 5 4.58301 5.27982 4.58301 5.625C4.58301 5.97018 4.30319 6.25 3.95801 6.25H3.625C2.17525 6.25 1 5.07475 1 3.625C1 2.17525 2.17525 1 3.625 1Z"/>'
        + '<path d="M6.62402 6.25H6.29102C5.94584 6.25 5.66602 5.97018 5.66602 5.625C5.66602 5.27982 5.94584 5 6.29102 5H6.62402C7.38341 5 7.99902 4.38439 7.99902 3.625C7.99902 2.86561 7.38342 2.25 6.62402 2.25H6.29102C5.94584 2.25 5.66602 1.97018 5.66602 1.625C5.66602 1.27982 5.94584 1 6.29102 1L6.62402 1C8.07377 1 9.24902 2.17525 9.24902 3.625C9.24902 5.07475 8.07377 6.25 6.62402 6.25Z"/>'
        + '<path d="M5.99951 3C6.34469 3 6.62451 3.27982 6.62451 3.625C6.62451 3.97018 6.34469 4.25 5.99951 4.25H4.24951C3.90433 4.25 3.62451 3.97018 3.62451 3.625C3.62451 3.27982 3.90433 3 4.24951 3H5.99951Z"/></g></svg>';
    const GEAR_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></svg>';
    const TRASH_ICON_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';

    function getDocKey() {
        return S.getDocKey ? S.getDocKey() : 'default';
    }

    function resolveGroupInfo(groupInfo) {
        if (!groupInfo || !groupInfo.isGroup) return groupInfo;
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return groupInfo;

        if (groupInfo.id && groupInfo.id > 0) {
            const curName = Bridge.getFolderName ? Bridge.getFolderName(groupInfo.id) : null;
            if (curName) groupInfo.name = curName;
            return groupInfo;
        }

        if (groupInfo.row && groupInfo.row.querySelector) {
            const btn = groupInfo.row.querySelector('.pcmc-outliner-mod-btn');
            if (btn && btn.dataset.groupId) {
                groupInfo.id = parseInt(btn.dataset.groupId, 10);
                const curName = Bridge.getFolderName ? Bridge.getFolderName(groupInfo.id) : null;
                if (curName) groupInfo.name = curName;
                return groupInfo;
            }
        }

        const gName = (groupInfo.name || '').trim().toLowerCase();
        if (!gName) return groupInfo;

        // 1. Поиск через BFS по дереву групп ядра
        const g = Bridge.groups;
        if (g && typeof g.getChildren === 'function') {
            const queue = [0];
            const visited = new Set();
            while (queue.length > 0) {
                const cur = queue.shift();
                if (visited.has(cur)) continue;
                visited.add(cur);
                const children = g.getChildren(cur) || [];
                for (let i = 0; i < children.length; i++) {
                    const chKey = children[i];
                    if (chKey > 0 && chKey % 256 === 0) {
                        const gid = chKey / 256;
                        const fName = Bridge.getFolderName ? Bridge.getFolderName(gid) : '';
                        if (fName && fName.trim().toLowerCase() === gName) {
                            groupInfo.id = gid;
                            groupInfo.name = fName;
                            groupInfo.folderPath = Bridge.getParentFolderPath ? Bridge.getParentFolderPath(chKey) : fName;
                            return groupInfo;
                        }
                        queue.push(gid);
                    }
                }
            }
        }

        // 2. Fallback через родителей тел
        const allBodies = Bridge.getAllBodies ? Bridge.getAllBodies() : [];
        for (const b of allBodies) {
            const view = b.view || b;
            const dbKey = Bridge.nodes?.item2key ? Bridge.nodes.item2key(view) : view.userData?.dbKey;
            if (!dbKey) continue;
            const pId = g?.getParentId ? g.getParentId(dbKey) : 0;
            if (pId && pId > 0) {
                const fName = Bridge.getFolderName ? Bridge.getFolderName(pId) : '';
                if (fName && fName.trim().toLowerCase() === gName) {
                    groupInfo.id = pId;
                    groupInfo.name = fName;
                    groupInfo.folderPath = Bridge.getParentFolderPath ? Bridge.getParentFolderPath(dbKey) : fName;
                    break;
                }
            }
        }
        return groupInfo;
    }

    function getTargetKey(bodyInfo) {
        if (!bodyInfo) return null;
        const docK = getDocKey();
        if (bodyInfo.isGroup) {
            resolveGroupInfo(bodyInfo);
            if (bodyInfo.id) return `${docK}:group:id:${bodyInfo.id}`;
            if (bodyInfo.folderPath) return `${docK}:group:path:${bodyInfo.folderPath}`;
            return `${docK}:group:${bodyInfo.name || 'Group'}`;
        }
        return `${docK}:${bodyInfo.dbKey}`;
    }

    function getStackStorage() {
        if (!S.Storage) return {};
        const fileKey = S.CONFIG?.MODIFIERS_STACK_FILE || 'modifiers_stack';
        return S.Storage.get(fileKey, {}) || {};
    }

    function saveStackStorage(data) {
        if (S.Storage) {
            const fileKey = S.CONFIG?.MODIFIERS_STACK_FILE || 'modifiers_stack';
            S.Storage.set(fileKey, data);
        }
    }

    function getGroupBodies(groupInfo, targetTypes) {
        if (!groupInfo) return [];
        resolveGroupInfo(groupInfo);
        const Bridge = window.PCMC_Editor;
        if (!Bridge || !Bridge.getAllBodies) return [];

        const allBodies = Bridge.getAllBodies();
        const result = [];
        const targetGId = groupInfo.id;
        const groupName = (groupInfo.name || '').trim();
        const lowerName = groupName.toLowerCase();

        for (const item of allBodies) {
            const mName = item?.model?.constructor?.name || item?.view?.constructor?.name || '';
            let bodyType = null;
            if (mName === 'SolidBody' || mName === 'Solid') bodyType = 'solid';
            else if (mName === 'SheetBody' || mName === 'Sheet') bodyType = 'sheet';
            else if (mName === 'WireBody' || mName === 'Wire' || mName === 'Curve') bodyType = 'curve';
            if (!bodyType) continue;

            // Декларативная фильтрация по поддерживаемым типам
            if (targetTypes && Array.isArray(targetTypes)) {
                if (!targetTypes.includes(bodyType)) continue;
            } else {
                if (bodyType !== 'solid' && bodyType !== 'sheet') continue;
            }

            const view = item.view || item;
            const dbKey = (Bridge.nodes?.item2key) ? Bridge.nodes.item2key(view) : (view.userData?.dbKey || null);
            if (!dbKey) continue;
            const bodyName = (Bridge.nodes?.getName) ? Bridge.nodes.getName(dbKey) : (view.userData?.name || item.name || (bodyType === 'sheet' ? 'Sheet' : 'Solid'));

            const bodyData = {
                dbKey: dbKey,
                versionId: view.userData?.versionId || item.versionId,
                name: bodyName,
                type: bodyType,
                view: view,
                model: item.model,
                item: item
            };

            let belongs = false;
            if (targetGId && Bridge.groups?.getParentId) {
                let cKey = dbKey;
                while (true) {
                    const pId = Bridge.groups.getParentId(cKey);
                    if (!pId || pId === 0) break;
                    if (pId === targetGId) { belongs = true; break; }
                    cKey = pId * 256;
                }
            } else if (Bridge.getParentFolderPath) {
                const folderPath = Bridge.getParentFolderPath(dbKey);
                if (folderPath) {
                    const parts = folderPath.split(' > ').map(s => s.trim().toLowerCase());
                    if (parts.includes(lowerName)) belongs = true;
                }
            } else if (Bridge.groups && typeof Bridge.groups.getParentId === 'function') {
                let curKey = dbKey;
                while (true) {
                    const pId = Bridge.groups.getParentId(curKey);
                    if (pId === undefined || pId === 0) break;
                    const fName = Bridge.getFolderName ? Bridge.getFolderName(pId) : '';
                    if (fName && fName.trim().toLowerCase() === lowerName) { belongs = true; break; }
                    curKey = pId * 256;
                }
            }
            if (belongs) result.push(bodyData);
        }
        return result;
    }
    S.getGroupBodies = getGroupBodies;

    function getParentGroup(bodyInfo) {
        if (!bodyInfo || bodyInfo.isGroup) return null;
        const dbKey = bodyInfo.dbKey;
        if (!dbKey) return null;
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return null;

        if (Bridge.groups && typeof Bridge.groups.getParentId === 'function') {
            const pId = Bridge.groups.getParentId(dbKey);
            if (pId !== undefined && pId !== 0) {
                const fName = Bridge.getFolderName ? Bridge.getFolderName(pId) : '';
                const fPath = Bridge.getParentFolderPath ? Bridge.getParentFolderPath(dbKey) : fName;
                if (fName || pId) return { name: fName || ('Group ' + pId), id: pId, folderPath: fPath, isGroup: true };
            }
        } else if (Bridge.getParentFolderPath) {
            const folderPath = Bridge.getParentFolderPath(dbKey);
            if (folderPath) {
                const parts = folderPath.split(' > ').map(s => s.trim());
                if (parts.length > 0) return { name: parts[parts.length - 1], folderPath: folderPath, isGroup: true };
            }
        }
        return null;
    }
    S.getParentGroup = getParentGroup;

    function getAncestorGroups(bodyOrGroupInfo) {
        const ancestors = [];
        if (!bodyOrGroupInfo) return ancestors;
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return ancestors;

        let curKey = null;
        if (bodyOrGroupInfo.isGroup) {
            resolveGroupInfo(bodyOrGroupInfo);
            if (bodyOrGroupInfo.id && bodyOrGroupInfo.id > 0) {
                curKey = bodyOrGroupInfo.id * 256;
            }
        } else {
            curKey = bodyOrGroupInfo.dbKey;
        }

        if (curKey === null || curKey === undefined) {
            const p = getParentGroup(bodyOrGroupInfo);
            if (p) ancestors.push(p);
            return ancestors;
        }

        const numKey = Number(curKey);
        if (!isNaN(numKey)) curKey = numKey;

        if (Bridge.groups && typeof Bridge.groups.getParentId === 'function') {
            const visited = new Set();
            let depth = 0;
            while (depth++ < 30) {
                const pId = Bridge.groups.getParentId(curKey);
                if (!pId || pId === 0 || visited.has(pId)) break;
                visited.add(pId);
                const fName = Bridge.getFolderName ? Bridge.getFolderName(pId) : ('Group ' + pId);
                const fPath = Bridge.getParentFolderPath ? Bridge.getParentFolderPath(pId * 256) : fName;
                ancestors.push({
                    name: fName,
                    id: pId,
                    folderPath: fPath,
                    isGroup: true
                });
                curKey = pId * 256;
            }
        } else if (Bridge.getParentFolderPath && bodyOrGroupInfo.dbKey) {
            const folderPath = Bridge.getParentFolderPath(bodyOrGroupInfo.dbKey);
            if (folderPath) {
                const parts = folderPath.split(' > ').map(s => s.trim()).filter(Boolean);
                for (let i = parts.length - 1; i >= 0; i--) {
                    ancestors.push({
                        name: parts[i],
                        folderPath: parts.slice(0, i + 1).join(' > '),
                        isGroup: true
                    });
                }
            }
        }

        return ancestors;
    }
    S.getAncestorGroups = getAncestorGroups;

    /** All groups inside the given one, at any depth. */
    function getDescendantGroups(groupInfo) {
        const Bridge = window.PCMC_Editor;
        if (groupInfo.id === undefined || typeof Bridge?.groups?.getChildren !== 'function') return [];
        const found = new Map();
        const queue = [groupInfo.id];
        while (queue.length > 0) {
            (Bridge.groups.getChildren(queue.shift()) || []).forEach((key) => {
                // Keys of groups are multiples of 256, the rest are bodies.
                if (!(key > 0) || key % 256 !== 0 || found.has(key / 256)) return;
                found.set(key / 256, { isGroup: true, id: key / 256, name: Bridge.getFolderName?.(key / 256) || '' });
                queue.push(key / 256);
            });
        }
        return Array.from(found.values());
    }

    /** Nearest group above that gives this body or group a modifier, or null when it has none of its own source. */
    function getModifierSource(info) {
        const isDetached = (modId) => !info.isGroup && S.ModifierRules.isDetached(info.dbKey, modId);
        return getAncestorGroups(info)
            .find((group) => ModifierStackManager.getDirectGroupStack(group).some((modId) => !isDetached(modId))) || null;
    }

    /** Draws the chain on a button whose modifiers come from a group above, and names that group in the tooltip. */
    function showModifierSource(button, info) {
        const source = getModifierSource(info);
        const kind = source ? 'inherited' : 'own';
        if (button.dataset.iconKind !== kind) {
            button.dataset.iconKind = kind;
            button.innerHTML = source
                ? INHERITED_ICON_SVG
                : (window.PCMC_IconManager?.getIcon('modifier', S.MOD_DIR || '', MODIFIER_ICON_SVG) || MODIFIER_ICON_SVG);
        }
        if (source) button.title += `\n${S.tName('tip_mod_inherited', source.name || S.t('lbl_folder'))}`;
    }

    let lastGcTime = 0;
    function maybePurgeOrphans() {
        const now = Date.now();
        if (now - lastGcTime < 15000) return;
        lastGcTime = now;
        ModifierStackManager.purgeOrphanedKeys();
    }

    // --- Стек модификаторов и управление приоритетом ---
    const ModifierStackManager = {
        purgeOrphanedKeys: function () {
            const Bridge = window.PCMC_Editor;
            if (!Bridge || !Bridge.getAllBodies) return;
            const docK = getDocKey();
            const allBodies = Bridge.getAllBodies();
            if (!allBodies || allBodies.length === 0) return;

            const liveDbKeys = new Set();
            for (const b of allBodies) {
                const v = b?.view || b;
                const k = (Bridge.nodes?.item2key) ? Bridge.nodes.item2key(v) : (v?.userData?.dbKey || null);
                if (k) liveDbKeys.add(String(k));
            }

            // 1. Очистка modifiers_stack
            const stackData = getStackStorage();
            let changedStack = false;
            for (const k of Object.keys(stackData)) {
                if (!k.startsWith(docK + ':')) continue;
                if (k.includes(':group:')) continue;
                const id = k.substring(docK.length + 1);
                if (!liveDbKeys.has(id)) {
                    delete stackData[k];
                    changedStack = true;
                }
            }
            if (changedStack) saveStackStorage(stackData);

            // 2. Очистка subd_data
            const subdFile = S.CONFIG?.SUBD_DATA_FILE || 'subd_data';
            const subdData = S.Storage?.get(subdFile, { modifiers: {} }) || { modifiers: {} };
            if (subdData.modifiers) {
                let changedSubd = false;
                for (const k of Object.keys(subdData.modifiers)) {
                    // Group records live in the same file and have no body.
                    if (!k.startsWith(docK + ':') || k.includes(':group:')) continue;
                    const id = k.substring(docK.length + 1);
                    if (!liveDbKeys.has(id)) {
                        delete subdData.modifiers[k];
                        changedSubd = true;
                    }
                }
                if (changedSubd && S.Storage) S.Storage.set(subdFile, subdData);
            }
        },

        readStacks: getStackStorage,

        getDirectGroupStack: function (groupInfo) {
            if (!groupInfo) return [];
            resolveGroupInfo(groupInfo);
            const docK = getDocKey();
            const data = getStackStorage();
            if (groupInfo.id && Array.isArray(data[`${docK}:group:id:${groupInfo.id}`])) {
                return [...data[`${docK}:group:id:${groupInfo.id}`]];
            }
            if (groupInfo.folderPath && Array.isArray(data[`${docK}:group:path:${groupInfo.folderPath}`])) {
                return [...data[`${docK}:group:path:${groupInfo.folderPath}`]];
            }
            if (groupInfo.name && Array.isArray(data[`${docK}:group:${groupInfo.name}`])) {
                return [...data[`${docK}:group:${groupInfo.name}`]];
            }
            const targetKey = getTargetKey(groupInfo);
            if (!targetKey) return [];
            return Array.isArray(data[targetKey]) ? [...data[targetKey]] : [];
        },

        getEffectiveGroupStack: function (groupInfo) {
            if (!groupInfo) return [];
            const direct = this.getDirectGroupStack(groupInfo);
            const ancestors = getAncestorGroups(groupInfo);
            const effective = [...direct];
            for (const anc of ancestors) {
                const ancStack = this.getDirectGroupStack(anc);
                for (const modId of ancStack) {
                    if (!effective.includes(modId)) {
                        effective.push(modId);
                    }
                }
            }
            return effective;
        },

        getStack: function (bodyInfo) {
            const targetKey = getTargetKey(bodyInfo);
            if (!targetKey) return [];

            if (bodyInfo.isGroup) {
                return this.getEffectiveGroupStack(bodyInfo);
            }

            const data = getStackStorage();
            let localStack = Array.isArray(data[targetKey]) ? [...data[targetKey]] : [];
            // Защита: кривые и линии не могут иметь модификаторы SubD и MeshPreview
            if (bodyInfo.type === 'curve' || bodyInfo.cname === 'Curve' || bodyInfo.cname === 'Wire') {
                localStack = localStack.filter(id => id !== 'subd' && id !== 'mesh_preview');
            }

            const ancestors = getAncestorGroups(bodyInfo);
            if (ancestors.length === 0) return localStack;

            const effective = [...localStack];
            const docK = getDocKey();
            const subdData = S.Storage?.get(S.CONFIG?.SUBD_DATA_FILE || 'subd_data', { modifiers: {} }) || { modifiers: {} };
            const wireData = S.Storage?.get(S.CONFIG?.WIREFRAME_DATA_FILE || 'wireframe_data', { modifiers: {} }) || { modifiers: {} };
            const meshData = S.Storage?.get(S.CONFIG?.MESH_PREVIEW_DATA_FILE || 'mesh_preview_data', { modifiers: {} }) || { modifiers: {} };

            for (const anc of ancestors) {
                const ancStack = this.getDirectGroupStack(anc);
                for (const modId of ancStack) {
                    if ((modId === 'subd' || modId === 'mesh_preview') && (bodyInfo.type === 'curve' || bodyInfo.cname === 'Curve' || bodyInfo.cname === 'Wire')) continue;
                    if (!effective.includes(modId)) {
                        let st = null;
                        if (modId === 'subd') st = subdData.modifiers ? subdData.modifiers[`${docK}:${bodyInfo.dbKey}`] : null;
                        else if (modId === 'wireframe') st = wireData.modifiers ? wireData.modifiers[`${docK}:${bodyInfo.dbKey}`] : null;
                        else if (modId === 'mesh_preview') st = meshData.modifiers ? meshData.modifiers[`${docK}:${bodyInfo.dbKey}`] : null;

                        if (!st || !st.isIndependent || st.enabled) {
                            effective.push(modId);
                        }
                    }
                }
            }
            return effective;
        },

        setStack: function (bodyInfo, newStack) {
            const targetKey = getTargetKey(bodyInfo);
            if (!targetKey) return;
            const data = getStackStorage();
            if (newStack && newStack.length > 0) {
                data[targetKey] = [...newStack];
            } else {
                delete data[targetKey];
            }
            saveStackStorage(data);
        },

        /** Puts a modifier on a group and switches it on. Modifiers owned by bodies stay as they are. */
        addGroupModifier: function (groupInfo, modId) {
            resolveGroupInfo(groupInfo);
            const stack = this.getDirectGroupStack(groupInfo);
            if (!stack.includes(modId)) this.setStack(groupInfo, [modId, ...stack]);
            S.ModifierRules.setGroupState(groupInfo, modId, true);
            this.refreshGroup(groupInfo);
        },

        /** Takes a modifier off a group. Bodies lose it unless they own it or another group above gives it. */
        removeGroupModifier: function (groupInfo, modId) {
            resolveGroupInfo(groupInfo);
            this.setStack(groupInfo, this.getDirectGroupStack(groupInfo).filter(id => id !== modId));
            S.ModifierRules.clearGroupState(groupInfo, modId);
            this.refreshGroup(groupInfo);
        },

        refreshBody: function (bodyInfo) {
            this.applyVisibility(bodyInfo);
            this.updateButtonsUI(bodyInfo);
            this.refreshGroupButtons();
            window.PCMC_Editor?.nativeThree?.requestRender?.();
        },

        refreshGroup: function (groupInfo) {
            this.applyVisibility(groupInfo);
            getGroupBodies(groupInfo, ['solid', 'sheet', 'curve']).forEach(b => this.updateButtonsUI(b));
            this.refreshGroupButtons();
            window.PCMC_Editor?.nativeThree?.requestRender?.();
        },

        addModifier: function (bodyInfo, modId, opts) {
            opts = opts || {};
            const Bridge = window.PCMC_Editor;
            const isMulti = !opts.isSingle && !bodyInfo.isGroup;

            // 1. Мультивыделение: применение ко всем выделенным телам как независимый уникальный
            if (isMulti && Bridge) {
                const selSolids = Bridge.getSelectedSolids ? Bridge.getSelectedSolids() : [];
                const selSheets = Bridge.getSelectedSheets ? Bridge.getSelectedSheets() : [];
                const allSelViews = [...selSolids, ...selSheets];

                if (allSelViews.length > 1) {
                    const allBodies = Bridge.getAllBodies ? Bridge.getAllBodies() : [];
                    const matched = [];
                    allSelViews.forEach(sv => {
                        const v = sv.view || sv;
                        const k = Bridge.nodes?.item2key ? Bridge.nodes.item2key(v) : v.userData?.dbKey;
                        if (k) {
                            matched.push({
                                dbKey: k,
                                versionId: v.userData?.versionId,
                                view: v,
                                name: Bridge.nodes?.getName ? Bridge.nodes.getName(k) : (v.userData?.name || 'Solid'),
                                type: sv.model?.constructor?.name === 'SheetBody' ? 'sheet' : 'solid'
                            });
                        }
                    });

                    if (matched.length > 1 && matched.some(m => m.dbKey === bodyInfo.dbKey)) {
                        matched.forEach(b => {
                            this.addModifier(b, modId, { isSingle: true, forceIndependent: true });
                        });
                        return;
                    }
                }
            }

            if (bodyInfo.isGroup) {
                this.addGroupModifier(bodyInfo, modId);
                return;
            }
            // The modifier becomes the body's own, even if a group rules the body: it is a wish for this one body.
            if (S.ModifierRules.isManaged(modId)) {
                S.ModifierRules.detach(bodyInfo, modId, true);
                this.refreshBody(bodyInfo);
                return;
            }
            const ownStack = getStackStorage()[getTargetKey(bodyInfo)] || [];
            if (!ownStack.includes(modId)) this.setStack(bodyInfo, [modId, ...ownStack]);
            if (window.PCMC_Commands) {
                window.PCMC_Commands.execute?.(modId);
            }

            this.applyVisibility(bodyInfo);
            this.updateButtonsUI(bodyInfo);
            const parentG = getParentGroup(bodyInfo);
            if (parentG) this.updateButtonsUI(parentG);
        },

        removeModifier: function (bodyInfo, modId) {
            if (bodyInfo.isGroup) {
                this.removeGroupModifier(bodyInfo, modId);
                return;
            }
            if (!S.ModifierRules.isManaged(modId)) {
                const own = getStackStorage()[getTargetKey(bodyInfo)] || [];
                this.setStack(bodyInfo, own.filter(id => id !== modId));
            } else if (S.ModifierRules.getGovernor(bodyInfo, modId)) {
                // The group would give it right back, so for this body it is switched off instead.
                S.ModifierRules.detach(bodyInfo, modId, false);
            } else {
                S.ModifierRules.removeOwn(bodyInfo, modId);
            }
            this.refreshBody(bodyInfo);
        },


        reorderStack: function (bodyInfo, fromIdx, toIdx) {
            const order = this.getStack(bodyInfo);
            if (fromIdx < 0 || fromIdx >= order.length || toIdx < 0 || toIdx >= order.length) return;
            const [moved] = order.splice(fromIdx, 1);
            order.splice(toIdx, 0, moved);
            const inOrder = (stack) => order.filter(id => stack.includes(id)).concat(stack.filter(id => !order.includes(id)));
            if (!bodyInfo.isGroup) {
                // The whole order is stored: an own modifier may stand between inherited ones.
                this.setStack(bodyInfo, order);
                this.refreshBody(bodyInfo);
                return;
            }
            // Only the group's own modifiers are stored in it, inherited ones stay where they are.
            this.setStack(bodyInfo, inOrder(this.getDirectGroupStack(bodyInfo)));
            getGroupBodies(bodyInfo, ['solid', 'sheet', 'curve'])
                .filter(b => !S.ModifierRules.IDS.some(id => S.ModifierRules.isDetached(b.dbKey, id)))
                .forEach(b => this.setStack(b, inOrder(this.getStack(b))));
            this.refreshGroup(bodyInfo);
        },

        // Разрешение приоритета видимости (верхний активный побеждает)
        applyVisibility: function (bodyInfo) {
            const Bridge = window.PCMC_Editor;
            if (!Bridge) return;

            if (this.isGlobalPaused) {
                const isGroup = !!bodyInfo?.isGroup;
                const bodies = isGroup ? (typeof bodyInfo.getBodies === 'function' ? bodyInfo.getBodies() : S.getGroupBodies?.(bodyInfo) || []) : (bodyInfo ? [bodyInfo] : []);
                bodies.forEach(b => {
                    const dbKey = b.dbKey;
                    let vId = b.versionId;
                    if (vId === undefined && Bridge.getAllBodies) {
                        const all = Bridge.getAllBodies();
                        const found = all.find(item => item?.view && Bridge.nodes?.item2key && Bridge.nodes.item2key(item.view) === dbKey);
                        if (found?.view) vId = found.view.userData?.versionId;
                    }
                    if (vId !== undefined && Bridge.nativeThree) {
                        Bridge.nativeThree.showBodyFaces(vId, 'wireframe');
                        Bridge.nativeThree.showBodyFaces(vId, 'subd');
                    }
                    if (window.PCMC_SubD_Renderer?.setMeshVisible) {
                        window.PCMC_SubD_Renderer.setMeshVisible(false, dbKey);
                    }
                    if (window.PCMC_MeshPreview?.Engine?.disable) {
                        window.PCMC_MeshPreview.Engine.disable(dbKey);
                    }
                });
                Bridge.nativeThree?.requestRender?.();
                return;
            }

            const isGroup = !!bodyInfo.isGroup;
            const bodies = isGroup ? (typeof bodyInfo.getBodies === 'function' ? bodyInfo.getBodies() : getGroupBodies(bodyInfo, ['solid', 'sheet', 'curve'])) : [bodyInfo];

            bodies.forEach(b => {
                const dbKey = b.dbKey;
                let vId = b.versionId;
                if (!dbKey) return;

                this.syncBodyInheritance(b, true);

                if (vId === undefined && Bridge.getAllBodies) {
                    const all = Bridge.getAllBodies();
                    const found = all.find(item => item?.view && Bridge.nodes?.item2key && Bridge.nodes.item2key(item.view) === dbKey);
                    if (found?.view) {
                        vId = found.view.userData?.versionId;
                        b.view = found.view;
                    }
                }

                const bStack = this.getStack(b);
                const isSubDInStack = bStack.includes('subd');
                const isWireInStack = bStack.includes('wireframe');
                const isSubDEnabled = isSubDInStack && (modulesRegistry.get('subd')?.hasModifier?.(dbKey) ?? false);
                const isWireEnabled = isWireInStack && (modulesRegistry.get('wireframe')?.hasModifier?.(dbKey) ?? false);

                const subDIdx = bStack.indexOf('subd');
                const wireIdx = bStack.indexOf('wireframe');
                const subDState = window.PCMC_SubD?.getState?.(dbKey);

                // 1. SubD выше Wireframe (или Wireframe нет в стеке)
                if (isSubDInStack && (subDIdx < wireIdx || !isWireInStack)) {
                    if (isSubDEnabled) {
                        // SubD выше и включен: отменяем скрытие граней от wireframe
                        if (vId !== undefined && Bridge.nativeThree?.showBodyFaces) {
                            Bridge.nativeThree.showBodyFaces(vId, 'wireframe');
                        }
                        if (window.PCMC_SubD_Renderer?.setMeshVisible) {
                            window.PCMC_SubD_Renderer.setMeshVisible(true, dbKey);
                        }
                        if (window.PCMC_SubD_Renderer?.setWireframeVisible) {
                            window.PCMC_SubD_Renderer.setWireframeVisible(!!subDState?.isWireframeOn, dbKey);
                        }
                        if (window.PCMC_SubD_Renderer?.setCageWireframeVisible && subDState?.isCageWireframeOn !== undefined) {
                            window.PCMC_SubD_Renderer.setCageWireframeVisible(!!subDState?.isCageWireframeOn, dbKey);
                        }
                        if (subDState && b.view && window.PCMC_SubD_Renderer?.applyCageMode) {
                            window.PCMC_SubD_Renderer.applyCageMode(b.view, subDState.cageMode);
                        }
                    } else if (isWireEnabled) {
                        // SubD выключен -> управление переходит к Wireframe
                        if (window.PCMC_SubD_Renderer?.removeMesh) {
                            window.PCMC_SubD_Renderer.removeMesh(dbKey);
                        }
                        if (vId !== undefined && Bridge.nativeThree?.hideBodyFaces) {
                            Bridge.nativeThree.hideBodyFaces(vId, 'wireframe');
                        }
                    } else {
                        // Оба выключены -> освобождаем ресурсы
                        if (window.PCMC_SubD_Renderer?.removeMesh) {
                            window.PCMC_SubD_Renderer.removeMesh(dbKey);
                        }
                        if (vId !== undefined && Bridge.nativeThree?.showBodyFaces) {
                            Bridge.nativeThree.showBodyFaces(vId, 'subd');
                            Bridge.nativeThree.showBodyFaces(vId, 'wireframe');
                        }
                    }
                }
                // 2. Wireframe выше SubD (или SubD нет в стеке)
                else if (isWireInStack && (wireIdx < subDIdx || !isSubDInStack)) {
                    if (isWireEnabled) {
                        // Wireframe выше и включен: скрывает B-Rep грани, SubD меш скрыт, но сетка SubD остаётся если включена
                        if (vId !== undefined && Bridge.nativeThree?.hideBodyFaces) {
                            Bridge.nativeThree.hideBodyFaces(vId, 'wireframe');
                        }
                        if (b.view) b.view.visible = true;
                        if (window.PCMC_SubD_Renderer?.setMeshVisible) {
                            window.PCMC_SubD_Renderer.setMeshVisible(false, dbKey);
                        }
                        if (window.PCMC_SubD_Renderer?.setWireframeVisible) {
                            window.PCMC_SubD_Renderer.setWireframeVisible(!!(isSubDEnabled && subDState?.isWireframeOn), dbKey);
                        }
                    } else if (isSubDEnabled) {
                        // Wireframe выключен -> управление переходит к SubD
                        if (vId !== undefined && Bridge.nativeThree?.showBodyFaces) {
                            Bridge.nativeThree.showBodyFaces(vId, 'wireframe');
                        }
                        if (window.PCMC_SubD_Renderer?.setMeshVisible) {
                            window.PCMC_SubD_Renderer.setMeshVisible(true, dbKey);
                        }
                        if (window.PCMC_SubD_Renderer?.setWireframeVisible) {
                            window.PCMC_SubD_Renderer.setWireframeVisible(!!subDState?.isWireframeOn, dbKey);
                        }
                        if (subDState && b.view && window.PCMC_SubD_Renderer?.applyCageMode) {
                            window.PCMC_SubD_Renderer.applyCageMode(b.view, subDState.cageMode);
                        }
                    } else {
                        // Оба выключены
                        if (window.PCMC_SubD_Renderer?.removeMesh) {
                            window.PCMC_SubD_Renderer.removeMesh(dbKey);
                        }
                        if (vId !== undefined && Bridge.nativeThree?.showBodyFaces) {
                            Bridge.nativeThree.showBodyFaces(vId, 'subd');
                            Bridge.nativeThree.showBodyFaces(vId, 'wireframe');
                        }
                    }
                } else {
                    // Ни SubD, ни Wireframe нет в стеке -> полное восстановление нативных граней
                    if (window.PCMC_SubD_Renderer?.removeMesh) {
                        window.PCMC_SubD_Renderer.removeMesh(dbKey);
                    }
                    if (b.view) {
                        b.view.visible = true;
                        window.PCMC_SubD_Renderer?.applyCageMode?.(b.view, 'cage-visible');
                    }
                    const numVId = Number(vId);
                    if (!isNaN(numVId) && Bridge.nativeThree?.showBodyFaces) {
                        Bridge.nativeThree.showBodyFaces(numVId, 'subd');
                        Bridge.nativeThree.showBodyFaces(numVId, 'wireframe');
                    }
                }

                // 3. Синхронизация Mesh Preview
                const isMeshPrevInStack = bStack.includes('mesh_preview');
                const isMeshPrevEnabled = isMeshPrevInStack && (modulesRegistry.get('mesh_preview')?.hasModifier?.(dbKey) ?? false);
                if (window.PCMC_MeshPreview?.Engine) {
                    if (isMeshPrevEnabled) {
                        const stored = S.Storage?.get(S.CONFIG?.MESH_PREVIEW_DATA_FILE || 'mesh_preview_data', { modifiers: {} })?.modifiers?.[`${getDocKey()}:${dbKey}`];
                        if (stored && stored.enabled) {
                            window.PCMC_MeshPreview.Engine.enable(dbKey, vId, stored);
                        }
                    } else {
                        window.PCMC_MeshPreview.Engine.disable(dbKey);
                    }
                }
            });

            Bridge.nativeThree?.requestRender?.();
        },

        updateButtonsUI: function (bodyInfo) {
            maybePurgeOrphans();
            if (!bodyInfo) return;
            if (bodyInfo.isGroup && !bodyInfo.id && window.PCMC_Editor?.groups) {
                // Modules know only the name. Several groups may share it, so all visible ones are refreshed.
                clearTimeout(this._groupRefreshTimer);
                this._groupRefreshTimer = setTimeout(() => this.refreshGroupButtons(), 50);
                return;
            }
            if (bodyInfo.isGroup) {
                resolveGroupInfo(bodyInfo);
                const gSel = bodyInfo.id
                    ? `.pcmc-outliner-mod-btn[data-group-id="${bodyInfo.id}"]`
                    : `.pcmc-outliner-mod-btn[data-group-name="${CSS.escape(bodyInfo.name ?? '')}"]`;
                document.querySelectorAll(gSel).forEach(btn => {
                    const bodies = typeof bodyInfo.getBodies === 'function' ? bodyInfo.getBodies() : getGroupBodies(bodyInfo);
                    const total = bodies.length;
                    if (total === 0) {
                        btn.classList.remove('has-modifier', 'has-modifier-partial', 'has-modifier-disabled');
                        btn.title = 'Modifiers & Tools (Group)';
                        showModifierSource(btn, bodyInfo);
                        return;
                    }
                    const groupStack = ModifierStackManager.getStack(bodyInfo);
                    // The button speaks for the group. Bodies and inner groups with modifiers of their own show them on their rows.
                    if (groupStack.length === 0) {
                        btn.classList.remove('has-modifier', 'has-modifier-partial', 'has-modifier-disabled');
                        const owners = ModifierStackManager.countDetachedBodies(bodyInfo);
                        btn.title = 'Modifiers & Tools (Group)' + (owners ? `\n${S.t('dlg_detached_note').replace('{n}', owners)}` : '');
                        showModifierSource(btn, bodyInfo);
                        return;
                    }
                    const activeBodies = bodies.filter(b => ModuleSystem.isBodyModified(b.dbKey));
                    const anyBodyHasStack = (groupStack && groupStack.length > 0) || bodies.some(b => ModifierStackManager.getStack(b).length > 0);

                    const independentBodies = bodies.filter(b => {
                        return S.ModifierRules.IDS.some(modId => S.ModifierRules.isDetached(b.dbKey, modId));
                    });

                    if (activeBodies.length === 0) {
                        btn.classList.remove('has-modifier', 'has-modifier-partial');
                        if (anyBodyHasStack) {
                            btn.classList.add('has-modifier-disabled');
                            btn.title = 'Modifiers & Tools (Group: Disabled)';
                        } else {
                            btn.classList.remove('has-modifier-disabled');
                            btn.title = 'Modifiers & Tools (Group)';
                        }
                    } else if (activeBodies.length === total && independentBodies.length === 0) {
                        btn.classList.add('has-modifier');
                        btn.classList.remove('has-modifier-partial', 'has-modifier-disabled');
                        btn.title = 'Modifiers & Tools (Group: Synced)';
                    } else {
                        btn.classList.remove('has-modifier', 'has-modifier-disabled');
                        btn.classList.add('has-modifier-partial');
                        btn.title = `Modifiers & Tools (Group: Partial, ${activeBodies.length}/${total})`;
                    }
                    showModifierSource(btn, bodyInfo);
                });
            } else if (bodyInfo.dbKey) {
                document.querySelectorAll(`.pcmc-outliner-mod-btn[data-db-key="${bodyInfo.dbKey}"]`).forEach(btn => {
                    const stack = ModifierStackManager.getStack(bodyInfo);
                    const active = ModuleSystem.isBodyModified(bodyInfo.dbKey);

                    if (active) {
                        btn.classList.add('has-modifier');
                        btn.classList.remove('has-modifier-disabled', 'has-modifier-partial');
                        btn.title = 'Modifiers & Tools (Active)';
                    } else if (stack.length > 0) {
                        btn.classList.remove('has-modifier', 'has-modifier-partial');
                        btn.classList.add('has-modifier-disabled');
                        btn.title = 'Modifiers & Tools (Disabled)';
                    } else {
                        btn.classList.remove('has-modifier', 'has-modifier-disabled', 'has-modifier-partial');
                        btn.title = 'Modifiers & Tools';
                    }
                    showModifierSource(btn, bodyInfo);
                });
                const ancestors = getAncestorGroups(bodyInfo);
                ancestors.forEach(anc => {
                    const gId = anc.id || anc.name;
                    clearTimeout(this._parentGroupTimers.get(gId));
                    this._parentGroupTimers.set(gId, setTimeout(() => {
                        this.updateButtonsUI(anc);
                    }, 50));
                });
            }
        },

        /** A change on one group may change the chain on every group below it. */
        refreshGroupButtons: function () {
            document.querySelectorAll('.pcmc-outliner-mod-btn[data-is-group="true"]').forEach((btn) => {
                const id = parseInt(btn.dataset.groupId, 10);
                if (id) this.updateButtonsUI({ name: btn.dataset.groupName, id, isGroup: true });
            });
        },

        bodyParentMap: new Map(),

        _parentGroupTimers: new Map(),

        _syncBusyKeys: new Set(),

        syncBodyInheritance: function (bodyInfo, skipApply = false) {
            if (!bodyInfo?.dbKey || bodyInfo.isGroup) return false;
            const busyKey = String(bodyInfo.dbKey);
            // The SubD engine calls back into applyVisibility while it is being driven.
            if (this._syncBusyKeys.has(busyKey)) return false;
            this._syncBusyKeys.add(busyKey);
            try {
                const ancestors = getAncestorGroups(bodyInfo);
                const parentKey = ancestors.map(a => a.id || a.folderPath || a.name).join('/') || 'root';
                const cacheKey = `${getDocKey()}:${busyKey}`;
                const lastParentKey = this.bodyParentMap.get(cacheKey);
                this.bodyParentMap.set(cacheKey, parentKey);
                const hasMoved = lastParentKey !== undefined && lastParentKey !== parentKey;
                const hasChanged = S.ModifierRules.settleBody(bodyInfo, ancestors, hasMoved);
                if (hasChanged && !skipApply) {
                    this.applyVisibility(bodyInfo);
                    this.updateButtonsUI(bodyInfo);
                }
                return hasChanged;
            } finally {
                this._syncBusyKeys.delete(busyKey);
            }
        },

        syncAllGroupInheritance: function () {
            const Bridge = window.PCMC_Editor;
            if (!Bridge || !Bridge.getAllBodies) return;
            const all = Bridge.getAllBodies();
            let anyChanged = false;
            all.forEach(item => {
                const view = item.view || item;
                const dbKey = Bridge.nodes?.item2key ? Bridge.nodes.item2key(view) : view.userData?.dbKey;
                if (!dbKey) return;
                const mName = item?.model?.constructor?.name || view?.constructor?.name || '';
                let bodyType = null;
                if (mName === 'SolidBody' || mName === 'Solid') bodyType = 'solid';
                else if (mName === 'SheetBody' || mName === 'Sheet') bodyType = 'sheet';
                else if (mName === 'WireBody' || mName === 'Wire' || mName === 'Curve') bodyType = 'curve';
                if (!bodyType) return;

                const bodyData = {
                    dbKey: dbKey,
                    versionId: view.userData?.versionId || item.versionId,
                    view: view,
                    type: bodyType,
                    name: Bridge.nodes?.getName ? Bridge.nodes.getName(dbKey) : (view.userData?.name || 'Body')
                };
                try {
                    if (this.syncBodyInheritance(bodyData)) {
                        anyChanged = true;
                    }
                } catch (e) {
                    console.error('[PCMC] Error in syncBodyInheritance for body:', dbKey, e);
                }
            });
            if (anyChanged) {
                this.forceCanvasRedraw();
            }
        },

        // --- Глобальное управление модификаторами сцены и групп ---
        isGlobalPaused: false,
        pauseSnapshot: new Map(),

        getAllTargetBodies: function (groupInfo) {
            if (groupInfo) {
                return typeof groupInfo.getBodies === 'function' ? groupInfo.getBodies() : getGroupBodies(groupInfo);
            }
            const Bridge = window.PCMC_Editor;
            return Bridge?.getAllBodies ? Bridge.getAllBodies().map(b => {
                const v = b.view || b;
                const k = Bridge.nodes?.item2key ? Bridge.nodes.item2key(v) : v.userData?.dbKey;
                return {
                    dbKey: k,
                    versionId: v.userData?.versionId,
                    view: v,
                    type: { SheetBody: 'sheet', Sheet: 'sheet', WireBody: 'curve', Wire: 'curve', Curve: 'curve' }[b.model?.constructor?.name] || 'solid',
                    item: b,
                    model: b.model
                };
            }).filter(b => !!b.dbKey) : [];
        },

        forceCanvasRedraw: function () {
            const Bridge = window.PCMC_Editor;
            const ed = window.__editor || Bridge?._editor;
            if (ed) {
                try {
                    ed.viewports?.forEach(vp => {
                        vp.needsRender = true;
                        vp.dirty = true;
                        vp.invalidate?.();
                        vp.render?.();
                    });
                } catch (_) {}
            }
            Bridge?.nativeThree?.requestRender?.();
            const c = document.querySelector('canvas');
            if (c) {
                try {
                    const r = c.getBoundingClientRect();
                    c.dispatchEvent(new MouseEvent('mousemove', {
                        bubbles: true,
                        clientX: r.left + r.width / 2,
                        clientY: r.top + r.height / 2
                    }));
                } catch (_) {}
            }
        },

        toggleGlobalPause: function () {
            if (this.isGlobalPaused) {
                this.resumeAll();
            } else {
                this.pauseAll();
            }
            this.updateGlobalBtnUI();
        },

        pauseAll: function () {
            const bodies = this.getAllTargetBodies();
            const docK = getDocKey();
            const subdData = S.Storage?.get(S.CONFIG?.SUBD_DATA_FILE || 'subd_data', { modifiers: {} }) || { modifiers: {} };
            const MPEngine = window.PCMC_MeshPreview?.Engine;
            const Bridge = window.PCMC_Editor;

            bodies.forEach(b => {
                const dbKey = b.dbKey;
                const keyStr = String(dbKey);
                const vId = b.view?.userData?.versionId ?? b.versionId;
                const stack = this.getStack(b);

                const bodySnap = { versionId: vId, mods: {} };
                let hasActive = false;

                // 1. SubD Mute через нативное ядро SubD_Engine
                if (stack.includes('subd') && modulesRegistry.get('subd')?.hasModifier?.(dbKey)) {
                    const liveEntry = window.PCMC_SubD?.getModifier ? window.PCMC_SubD.getModifier(dbKey) : null;
                    const stored = subdData.modifiers ? subdData.modifiers[`${docK}:${dbKey}`] : null;

                    bodySnap.mods.subd = {
                        level: liveEntry?.currentLevel || liveEntry?.level || stored?.level || 3,
                        cageMode: liveEntry?.cageMode || stored?.cageMode || 'cage-transparent'
                    };

                    if (window.PCMC_SubD?.setPreview) {
                        window.PCMC_SubD.setPreview(false, dbKey);
                    } else {
                        window.PCMC_SubD_Renderer?.setMeshVisible?.(false, keyStr);
                        if (vId !== undefined) Bridge?.nativeThree?.showBodyFaces?.(vId, 'subd');
                    }
                    hasActive = true;
                }

                // 2. Wireframe Mute
                if (stack.includes('wireframe') && modulesRegistry.get('wireframe')?.hasModifier?.(dbKey)) {
                    bodySnap.mods.wireframe = true;
                    if (vId !== undefined && Bridge?.nativeThree?.showBodyFaces) {
                        Bridge.nativeThree.showBodyFaces(vId, 'wireframe');
                    }
                    hasActive = true;
                }

                // 3. Mesh Preview Mute
                if (stack.includes('mesh_preview') && modulesRegistry.get('mesh_preview')?.hasModifier?.(dbKey)) {
                    bodySnap.mods.mesh_preview = true;
                    if (MPEngine?.postScene) {
                        const entryWrap = MPEngine.getEntry(dbKey);
                        if (entryWrap?.entry?.lineMesh) {
                            MPEngine.postScene.remove(entryWrap.entry.lineMesh);
                            entryWrap.entry._paused = true;
                        }
                    }
                    hasActive = true;
                }

                if (hasActive) {
                    this.pauseSnapshot.set(keyStr, bodySnap);
                }
            });

            this.isGlobalPaused = true;
            bodies.forEach(b => this.updateButtonsUI(b));
            document.querySelectorAll('.pcmc-outliner-mod-btn[data-is-group="true"]').forEach(btn => {
                const gInfo = { name: btn.dataset.groupName, id: btn.dataset.groupId ? parseInt(btn.dataset.groupId, 10) : undefined, isGroup: true };
                this.updateButtonsUI(gInfo);
            });
            this.forceCanvasRedraw();
            this.updateGlobalBtnUI();
        },

        resumeAll: function () {
            this.isGlobalPaused = false;
            const bodies = this.getAllTargetBodies();
            const MPEngine = window.PCMC_MeshPreview?.Engine;
            const Bridge = window.PCMC_Editor;
            const docK = getDocKey();

            bodies.forEach(b => {
                const dbKey = b.dbKey;
                const keyStr = String(dbKey);
                const snap = this.pauseSnapshot.get(keyStr);
                if (!snap) return;

                let curVId = b.view?.userData?.versionId ?? b.versionId;
                if (curVId === undefined && Bridge?.getAllBodies) {
                    const all = Bridge.getAllBodies();
                    const found = all.find(item => item?.view && Bridge.nodes?.item2key && Bridge.nodes.item2key(item.view) === dbKey);
                    if (found?.view) {
                        curVId = found.view.userData?.versionId;
                        b.view = found.view;
                    }
                }
                const isGeomDirty = snap.versionId !== undefined && curVId !== undefined && snap.versionId !== curVId;

                // 1. SubD Unmute & Dirty Check
                if (snap.mods.subd) {
                    if (isGeomDirty) {
                        if (window.PCMC_SubD?.applyBody) {
                            window.PCMC_SubD.applyBody(b.dbKey || b.view);
                            window.PCMC_SubD.setLevel?.(snap.mods.subd.level, dbKey);
                            window.PCMC_SubD.setCageMode?.(snap.mods.subd.cageMode, dbKey);
                        }
                    } else {
                        if (window.PCMC_SubD?.setPreview) {
                            window.PCMC_SubD.setPreview(true, dbKey);
                        } else {
                            window.PCMC_SubD_Renderer?.setMeshVisible?.(true, keyStr);
                            if (b.view && window.PCMC_SubD_Renderer?.applyCageMode) {
                                window.PCMC_SubD_Renderer.applyCageMode(b.view, snap.mods.subd.cageMode);
                            }
                        }
                    }
                }

                // 2. Wireframe Unmute
                if (snap.mods.wireframe) {
                    if (curVId !== undefined && Bridge?.nativeThree?.hideBodyFaces) {
                        Bridge.nativeThree.hideBodyFaces(curVId, 'wireframe');
                    }
                }

                // 3. Mesh Preview Unmute & Dirty Check
                if (snap.mods.mesh_preview) {
                    const meshData = S.Storage?.get(S.CONFIG?.MESH_PREVIEW_DATA_FILE || 'mesh_preview_data', { modifiers: {} });
                    const stored = meshData?.modifiers?.[`${docK}:${dbKey}`];
                    if (isGeomDirty && MPEngine?.rebuildBody) {
                        MPEngine.rebuildBody(keyStr, b);
                    } else if (MPEngine) {
                        const entryWrap = MPEngine.getEntry(dbKey);
                        if (entryWrap?.entry?.lineMesh) {
                            if (MPEngine.safeAddToPostScene) {
                                MPEngine.safeAddToPostScene(entryWrap.entry.lineMesh, entryWrap.entry);
                            } else if (MPEngine.postScene && !MPEngine.postScene.children.includes(entryWrap.entry.lineMesh)) {
                                MPEngine.postScene.add(entryWrap.entry.lineMesh);
                            }
                            entryWrap.entry._paused = false;
                        } else if (stored && stored.enabled) {
                            MPEngine.enable(dbKey, curVId, stored);
                        }
                    }
                }

                this.pauseSnapshot.delete(keyStr);
                this.applyVisibility(b);
            });

            this.pauseSnapshot.clear();

            // Whatever was added or switched during the pause is in no snapshot, so the engine is brought in line here.
            S.ModifierRules.syncEngines(bodies);
            bodies.filter(b => this.getStack(b).length > 0).forEach(b => this.applyVisibility(b));

            bodies.forEach(b => this.updateButtonsUI(b));
            document.querySelectorAll('.pcmc-outliner-mod-btn[data-is-group="true"]').forEach(btn => {
                const gInfo = { name: btn.dataset.groupName, id: btn.dataset.groupId ? parseInt(btn.dataset.groupId, 10) : undefined, isGroup: true };
                this.updateButtonsUI(gInfo);
            });
            this.forceCanvasRedraw();
            this.updateGlobalBtnUI();
        },

        enableAll: function (groupInfo = null) {
            this.setAllEnabled(groupInfo, true);
        },

        /** Switches everything the group gives, or everything in the scene. In a group, bodies' own modifiers are not touched. */
        setAllEnabled: function (groupInfo, enabled) {
            const Rules = S.ModifierRules;
            if (groupInfo) resolveGroupInfo(groupInfo);
            const groups = groupInfo ? [groupInfo, ...getDescendantGroups(groupInfo)] : getDescendantGroups({ id: 0 });
            if (!groupInfo) {
                this.isGlobalPaused = false;
                this.pauseSnapshot.clear();
            }
            groups.forEach(g => this.getDirectGroupStack(g).filter(Rules.isManaged).forEach(modId => Rules.setGroupState(g, modId, enabled)));
            const bodies = groupInfo ? getGroupBodies(groupInfo, ['solid', 'sheet', 'curve']) : this.getAllTargetBodies();
            if (!groupInfo) bodies.forEach(b => Rules.IDS.forEach(modId => Rules.setOwnEnabled(b, modId, enabled)));
            bodies.forEach(b => this.applyVisibility(b));
            // The scene command also ends the pause.
            if (!groupInfo) Rules.syncEngines(bodies);
            bodies.forEach(b => this.updateButtonsUI(b));
            this.refreshGroupButtons();
            this.forceCanvasRedraw();
            this.updateGlobalBtnUI();
        },

        disableAll: function (groupInfo = null) {
            this.setAllEnabled(groupInfo, false);
        },

        confirmDeleteAll: function (groupInfo = null) {
            const UI = window.PCMC_UI;
            const title = S.t('dlg_del_mods_title');
            const msg = groupInfo ? S.tName('dlg_del_group_mods_msg', groupInfo.name || S.t('lbl_folder')) : S.t('dlg_del_mods_msg');

            const detached = groupInfo ? this.countDetachedBodies(groupInfo) : 0;
            const removeSafe = () => (groupInfo ? this.deleteGroupModifiers(groupInfo) : this.deleteAll());
            if (typeof UI?.showDialog !== 'function') {
                if (confirm(msg)) removeSafe();
                return;
            }
            if (!detached) {
                UI.showDialog(title, msg, [
                    { label: S.t('btn_cancel') },
                    { label: S.t('btn_delete_all'), primary: true, danger: true, action: removeSafe }
                ]);
                return;
            }
            UI.showDialog(title, `${msg} ${S.t('dlg_detached_note').replace('{n}', detached)}`, [
                { label: S.t('btn_cancel') },
                { label: S.t('btn_delete_all'), danger: true, action: () => this.deleteAll(groupInfo) },
                { label: S.t('btn_keep_detached'), primary: true, action: removeSafe }
            ]);
        },

        /** Bodies of the group that own at least one modifier themselves. */
        countDetachedBodies: function (groupInfo) {
            return getGroupBodies(groupInfo, ['solid', 'sheet', 'curve'])
                .filter((b) => S.ModifierRules.IDS.some((modId) => S.ModifierRules.isDetached(b.dbKey, modId))).length;
        },

        /** Removes everything the group and the groups inside it give to bodies. Modifiers owned by bodies stay. */
        deleteGroupModifiers: function (groupInfo) {
            resolveGroupInfo(groupInfo);
            [...getDescendantGroups(groupInfo), groupInfo].forEach((group) => {
                this.getDirectGroupStack(group).forEach((modId) => this.removeModifier(group, modId));
            });
            this.forceCanvasRedraw();
            this.updateGlobalBtnUI();
        },

        /** Removes every modifier, detached ones included. */
        deleteAll: function (groupInfo = null) {
            const Rules = S.ModifierRules;
            if (groupInfo) resolveGroupInfo(groupInfo);
            const groups = groupInfo ? [groupInfo, ...getDescendantGroups(groupInfo)] : getDescendantGroups({ id: 0 });
            const bodies = groupInfo ? getGroupBodies(groupInfo, ['solid', 'sheet', 'curve']) : this.getAllTargetBodies();
            if (!groupInfo) {
                this.isGlobalPaused = false;
                this.pauseSnapshot.clear();
            }
            groups.forEach(g => {
                const own = this.getDirectGroupStack(g);
                this.setStack(g, []);
                own.forEach(modId => Rules.clearGroupState(g, modId));
            });
            bodies.forEach(b => {
                Rules.IDS.forEach(modId => Rules.removeOwn(b, modId));
                this.setStack(b, []);
            });
            bodies.forEach(b => this.applyVisibility(b));
            bodies.forEach(b => this.updateButtonsUI(b));
            this.refreshGroupButtons();
            this.forceCanvasRedraw();
            this.updateGlobalBtnUI();
        },

        updateGlobalBtnUI: function () {
            const btn = document.getElementById('pcmc-global-modifiers-btn');
            if (!btn) return;
            const isP = !!this.isGlobalPaused;
            if (btn.dataset.isPaused === String(isP)) return;
            btn.dataset.isPaused = String(isP);

            const iconSpan = btn.querySelector('.pcmc-icon-wrap') || btn;
            const IM = window.PCMC_IconManager;
            if (isP) {
                btn.style.color = 'rgb(var(--neutral-400))';
                btn.title = S.t('tip_global_mods_paused');
                const iconSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3H5.6C5.26863 3 5 3.26863 5 3.6V20.4C5 20.7314 5.26863 21 5.6 21H10"/><path d="M14 3H18.4C18.7314 3 19 3.26863 19 3.6V20.4C19 20.7314 18.7314 21 18.4 21H14"/><rect x="8.5" y="8" width="2" height="8" rx="0.5" fill="currentColor"/><rect x="13.5" y="8" width="2" height="8" rx="0.5" fill="currentColor"/></svg>';
                iconSpan.innerHTML = IM?.getIcon('modifier-pause', S.MOD_DIR || '', iconSvg) || iconSvg;
            } else {
                btn.style.color = 'rgb(var(--accent-500, 234 179 8))';
                btn.title = S.t('tip_global_mods_active');
                const iconSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3H5.6C5.26863 3 5 3.26863 5 3.6V20.4C5 20.7314 5.26863 21 5.6 21H10"/><path d="M11 7H13M11 12H13M11 17H13"/><path d="M14 3H18.4C18.7314 3 19 3.26863 19 3.6V20.4C19 20.7314 18.7314 21 18.4 21H14"/></svg>';
                iconSpan.innerHTML = IM?.getIcon('modifier', S.MOD_DIR || '', iconSvg) || iconSvg;
            }
        },

        showContextMenu: function (x, y, items) {
            document.getElementById('pcmc-ctx-menu')?.remove();

            const menu = document.createElement('div');
            menu.id = 'pcmc-ctx-menu';
            menu.style.cssText = `
                position: fixed; left: ${x}px; top: ${y}px; z-index: 100080;
                background: rgb(var(--neutral-850, 24 24 27) / 0.94);
                backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
                border: 1px solid rgb(var(--neutral-600) / 0.65);
                border-radius: var(--pcmc-radius, 6px); box-shadow: 0 10px 30px rgba(0,0,0,0.65);
                padding: 4px; display: flex; flex-direction: column; gap: 2px;
                min-width: 190px; font-size: 11px; user-select: none;
            `;

            items.forEach(item => {
                if (item.separator) {
                    const sep = document.createElement('div');
                    sep.style.cssText = 'height: 1px; background: rgb(var(--neutral-700) / 0.5); margin: 3px 0;';
                    menu.appendChild(sep);
                    return;
                }
                const row = document.createElement('button');
                row.style.cssText = `
                    display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 8px;
                    background: transparent; border: none; border-radius: 4px; text-align: left;
                    color: ${item.danger ? 'rgb(248 113 113)' : 'rgb(var(--neutral-200))'}; cursor: pointer; font-size: 11px;
                `;
                row.onmouseenter = () => row.style.background = item.danger ? 'rgba(239, 68, 68, 0.15)' : 'rgba(255, 255, 255, 0.08)';
                row.onmouseleave = () => row.style.background = 'transparent';
                row.innerHTML = `<span style="display:inline-flex; width:14px; height:14px; align-items:center; justify-content:center; flex-shrink:0;">${item.icon || ''}</span><span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;">${S.escapeHtml(item.label)}</span>`;
                row.onclick = (e) => {
                    e.stopPropagation();
                    menu.remove();
                    if (item.action) item.action();
                };
                menu.appendChild(row);
            });

            document.body.appendChild(menu);

            const rect = menu.getBoundingClientRect();
            if (rect.right > window.innerWidth - 6) menu.style.left = `${window.innerWidth - rect.width - 6}px`;
            if (rect.bottom > window.innerHeight - 6) menu.style.top = `${window.innerHeight - rect.height - 6}px`;

            const closeHandler = (e) => {
                if (!menu.contains(e.target)) {
                    menu.remove();
                    window.removeEventListener('pointerdown', closeHandler, true);
                }
            };
            setTimeout(() => window.addEventListener('pointerdown', closeHandler, true), 10);
        },

        showGlobalContextMenu: function (e) {
            const IM = window.PCMC_IconManager;
            const items = [
                {
                    label: S.t('ctx_enable_all'),
                    icon: IM?.getIcon('check') || '',
                    action: () => this.enableAll()
                },
                {
                    label: S.t('ctx_disable_all'),
                    icon: IM?.getIcon('pause') || '',
                    action: () => this.disableAll()
                },
                { separator: true },
                {
                    label: S.t('ctx_delete_all'),
                    icon: IM?.getIcon('trash') || '',
                    danger: true,
                    action: () => this.confirmDeleteAll()
                }
            ];
            this.showContextMenu(e.clientX, e.clientY, items);
        },

        showGroupContextMenu: function (e, groupInfo) {
            if (!groupInfo) return;
            resolveGroupInfo(groupInfo);
            const IM = window.PCMC_IconManager;
            const gName = groupInfo.name || S.t('lbl_folder');
            const items = [
                {
                    label: S.tName('ctx_group_enable_all', gName),
                    icon: IM?.getIcon('check') || '',
                    action: () => this.enableAll(groupInfo)
                },
                {
                    label: S.tName('ctx_group_disable_all', gName),
                    icon: IM?.getIcon('pause') || '',
                    action: () => this.disableAll(groupInfo)
                },
                { separator: true },
                {
                    label: S.tName('ctx_group_delete_all', gName),
                    icon: IM?.getIcon('trash') || '',
                    danger: true,
                    action: () => this.confirmDeleteAll(groupInfo)
                }
            ];
            this.showContextMenu(e.clientX, e.clientY, items);
        }
    };

    // Everything that walks over many bodies works on one copy of the store.
    ['addGroupModifier', 'removeGroupModifier', 'refreshGroup', 'refreshGroupButtons', 'reorderStack', 'applyVisibility', 'updateButtonsUI',
        'syncAllGroupInheritance', 'setAllEnabled', 'deleteAll', 'deleteGroupModifiers', 'pauseAll', 'resumeAll'].forEach((name) => {
        const method = ModifierStackManager[name];
        ModifierStackManager[name] = function (...args) {
            return S.Storage.transaction(() => method.apply(this, args));
        };
    });

    const LOCK_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    const UNLOCK_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';

    /**
     * Shows who rules the modifier on its card.
     * Ruled by a group: the card is read-only, a body can be detached. Detached: the open lock gives it back.
     * @returns {boolean} Whether the card is read-only.
     */
    function addLockUI(card, info, modId, onChange) {
        const Rules = S.ModifierRules;
        if (!Rules.isManaged(modId)) return false;
        const governor = Rules.getGovernor(info, modId);
        const header = card.querySelector('.pcmc-mod-card-header') || card;
        const toggle = header.querySelector('input[type="checkbox"]');
        // The cards count bodies, but the switch of a group must show the state of the group itself.
        if (info.isGroup && toggle) {
            toggle.checked = Rules.isGroupEnabled(governor || info, modId);
            toggle.indeterminate = false;
            card.classList.toggle('active', toggle.checked);
        }
        if (!governor) return false;

        const isDetached = !info.isGroup && Rules.isDetached(info.dbKey, modId);
        const name = governor.name || S.t('lbl_folder');
        const change = (action) => {
            action();
            ModifierStackManager.refreshBody(info);
            onChange();
        };
        const lock = document.createElement('button');
        lock.className = 'pcmc-mod-lock-btn';
        lock.dataset.state = isDetached ? 'detached' : 'locked';
        lock.innerHTML = isDetached ? UNLOCK_SVG : LOCK_SVG;
        lock.title = S.tName(isDetached ? 'lock_attach_tip' : (info.isGroup ? 'lock_group_tip' : 'lock_tip'), name);
        lock.disabled = !!info.isGroup;
        lock.onclick = (e) => {
            e.stopPropagation();
            change(() => (isDetached ? Rules.attach(info, modId) : Rules.detach(info, modId)));
        };
        header.appendChild(lock);
        if (isDetached) return false;

        card.classList.add('is-inherited');
        const banner = document.createElement('div');
        banner.className = 'pcmc-mod-locked-banner';
        banner.textContent = S.tName('lock_banner', name);
        banner.title = lock.title;
        header.after(banner);
        if (toggle) {
            toggle.disabled = true;
            toggle.parentElement.title = lock.title;
        }
        const body = card.querySelector('.pcmc-mod-card-body');
        if (body) {
            body.inert = true;
            body.style.opacity = '0.6';
        }
        return true;
    }

    function isModuleAvailable(mod) {
        if (!mod) return false;
        if (typeof mod.isAvailable !== 'function') return true;
        try { return Boolean(mod.isAvailable()); } catch (e) { return false; }
    }

    const ModuleSystem = {
        registerModule: function (id, moduleDef) {
            if (!id || !moduleDef) return;
            modulesRegistry.set(id, {
                id: id,
                name: moduleDef.name || id,
                icon: moduleDef.icon || 'modifier',
                targetTypes: moduleDef.targetTypes || null,
                isAvailable: typeof moduleDef.isAvailable === 'function' ? moduleDef.isAvailable : null,
                onOutlineRow: moduleDef.onOutlineRow || null,
                onEditModeRow: moduleDef.onEditModeRow || null,
                renderModifiersPopup: moduleDef.renderModifiersPopup || null,
                hasModifier: moduleDef.hasModifier || null,
                hasGroupModifier: moduleDef.hasGroupModifier || null,
                init: moduleDef.init || null
            });

            if (typeof moduleDef.init === 'function') {
                try { moduleDef.init(S); } catch (e) {
                    console.error(`[PCMC] [OutlinerModule] Init error in ${id}:`, e);
                }
            }
        },

        getModule: function (id) {
            const mod = modulesRegistry.get(id) || null;
            return isModuleAvailable(mod) ? mod : null;
        },

        getAllModules: function () {
            return Array.from(modulesRegistry.values()).filter(isModuleAvailable);
        },

        hasActiveModifiers: function () {
            return this.getAllModules().length > 0;
        },

        isBodyModified: function (dbKey) {
            if (!dbKey) return false;
            for (const mod of this.getAllModules()) {
                if (typeof mod.hasModifier === 'function' && mod.hasModifier(dbKey)) {
                    return true;
                }
            }
            return false;
        },

        isGroupModified: function (groupInfo) {
            if (!groupInfo) return false;
            for (const mod of this.getAllModules()) {
                if (typeof mod.hasGroupModifier === 'function' && mod.hasGroupModifier(groupInfo)) {
                    return true;
                }
            }
            return false;
        },

        getActionsContainer: function (rowEl) {
            return rowEl.querySelector('.flex.gap-1.shrink-0')
                || rowEl.querySelector('[class*="gap-1"][class*="shrink-0"]')
                || (S.SELECTORS?.ACTIONS_CONTAINER ? rowEl.querySelector(S.SELECTORS.ACTIONS_CONTAINER) : null)
                || rowEl.querySelector('div[draggable="true"]')?.parentElement
                || null;
        },

        /**
         * Keeps the button next to the material swatch, which is always visible. The other native icons
         * appear on hover to the left of it, so a button placed before them would jump.
         */
        placeModifierButton: function (rowEl, button) {
            const actions = this.getActionsContainer(rowEl);
            if (!actions) return;
            const swatch = actions.querySelector(S.SELECTORS.MATERIAL_SWATCH) || actions.querySelector('div[draggable="true"]');
            if (!swatch) {
                // Groups keep an empty place for the swatch at the end, the button goes before it like in body rows.
                const native = Array.from(actions.children).filter((child) => child !== button);
                const lastIcon = native.findLastIndex((child) => child.matches('svg') || child.querySelector('svg'));
                const emptyPlace = native[lastIcon + 1] || null;
                const isPlaced = button.parentElement === actions && button.nextElementSibling === emptyPlace;
                if (!isPlaced) actions.insertBefore(button, emptyPlace);
                return;
            }
            let anchor = swatch;
            // A wrapper around the swatch alone may be a button or a tooltip trigger, so the place is outside it.
            const isAlone = (parent) => Array.from(parent.children).every((child) => child === anchor || child === button);
            while (anchor.parentElement !== actions && isAlone(anchor.parentElement)) anchor = anchor.parentElement;
            if (button.nextElementSibling !== anchor) anchor.parentElement.insertBefore(button, anchor);
        },

        ensureModifierButton: function (rowEl, bodyInfo) {
            if (!rowEl || !bodyInfo) return null;
            const isGroup = !!bodyInfo.isGroup;
            if (!isGroup && !bodyInfo.dbKey) return null;

            const isTreeRow = rowEl.classList.contains('pcmc-tree-row');
            let actionsContainer = null;

            if (!isTreeRow) {
                actionsContainer = this.getActionsContainer(rowEl);
                if (!actionsContainer) return null;
            }

            let isNewBtn = false;
            let modBtn = rowEl.querySelector('.pcmc-outliner-mod-btn');
            if (!modBtn) {
                isNewBtn = true;
                modBtn = document.createElement('button');
                modBtn.className = 'pcmc-outliner-mod-btn';
                modBtn.title = isGroup ? 'Modifiers & Tools (Group)' : 'Modifiers & Tools';

                modBtn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (isGroup) {
                        const nameSpan = rowEl.querySelector(S.SELECTORS?.ITEM_NAME || '[class*="item-name"]') || rowEl.querySelector('span');
                        const curName = nameSpan ? nameSpan.textContent.trim() : bodyInfo.name;
                        const dynamicGroupInfo = {
                            ...bodyInfo,
                            row: rowEl,
                            name: curName,
                            isGroup: true,
                            getBodies: (types) => getGroupBodies(dynamicGroupInfo, types)
                        };
                        if (modBtn.dataset.groupId) dynamicGroupInfo.id = parseInt(modBtn.dataset.groupId, 10);
                        resolveGroupInfo(dynamicGroupInfo);
                        if (dynamicGroupInfo.id) modBtn.dataset.groupId = String(dynamicGroupInfo.id);
                        ModuleSystem.openModifiersPopover(modBtn, dynamicGroupInfo);
                    } else {
                        ModuleSystem.openModifiersPopover(modBtn, bodyInfo);
                    }
                };
            }

            if (isGroup) {
                if (modBtn.dataset.groupId && !bodyInfo.id) {
                    bodyInfo.id = parseInt(modBtn.dataset.groupId, 10);
                }
                bodyInfo.row = rowEl;
                resolveGroupInfo(bodyInfo);
                modBtn.dataset.isGroup = 'true';
                if (bodyInfo.name) modBtn.dataset.groupName = bodyInfo.name;
                if (bodyInfo.id) modBtn.dataset.groupId = String(bodyInfo.id);

                modBtn.oncontextmenu = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    ModifierStackManager.showGroupContextMenu(e, bodyInfo);
                };
            } else {
                if (bodyInfo.dbKey) modBtn.dataset.dbKey = bodyInfo.dbKey;
            }

            if (isTreeRow) {
                if (!rowEl.contains(modBtn)) {
                    rowEl.appendChild(modBtn);
                }
            } else if (actionsContainer) {
                this.placeModifierButton(rowEl, modBtn);
            }

            if (isNewBtn) {
                ModifierStackManager.updateButtonsUI(bodyInfo);
                // The update finds buttons by key and may miss a row that is not in the document yet.
                if (!modBtn.dataset.iconKind) showModifierSource(modBtn, bodyInfo);
            }
            return modBtn;
        },

        // Вызывается для каждой строки Solid / Sheet во вкладке Outline
        notifyOutlineRow: function (rowEl, bodyInfo) {
            if (!this.hasActiveModifiers()) return;
            this.ensureModifierButton(rowEl, bodyInfo);
            if (!bodyInfo.isGroup && bodyInfo.dbKey) {
                try {
                    ModifierStackManager.syncBodyInheritance(bodyInfo);
                } catch (e) {
                    console.error('[PCMC] Error in syncBodyInheritance during outline row notify:', e);
                }
            }

            this.getAllModules().forEach(mod => {
                if (typeof mod.onOutlineRow === 'function') {
                    if (bodyInfo.type && mod.targetTypes && Array.isArray(mod.targetTypes)) {
                        if (!mod.targetTypes.includes(bodyInfo.type)) return;
                    }
                    try {
                        mod.onOutlineRow(rowEl, bodyInfo);
                    } catch (e) {
                        console.error(`[PCMC] [OutlinerModule] Error in onOutlineRow (${mod.id}):`, e);
                    }
                }
            });
        },

        // Вызывается для строк саб-геометрии (Face, Edge, Vertex, CV) в Edit Mode
        notifyEditModeRow: function (rowEl, nodeInfo) {
            if (!this.hasActiveModifiers()) return;
            this.getAllModules().forEach(mod => {
                if (typeof mod.onEditModeRow === 'function') {
                    try {
                        mod.onEditModeRow(rowEl, nodeInfo);
                    } catch (e) {
                        console.error(`[PCMC] [OutlinerModule] Error in onEditModeRow (${mod.id}):`, e);
                    }
                }
            });
        },

        // Всплывающее окно модификаторов тела со стеком и поиском
        openModifiersPopover: function (arg1, arg2) {
            this.closeModifiersPopover();
            if (!this.hasActiveModifiers()) return;

            let bodyInfo = null;
            let anchorBtn = null;

            if (arg1 && (arg1 instanceof HTMLElement || arg1.nodeType === 1)) {
                anchorBtn = arg1;
                bodyInfo = arg2 || {};
            } else if (arg2 && (arg2 instanceof HTMLElement || arg2.nodeType === 1)) {
                bodyInfo = arg1 || {};
                anchorBtn = arg2;
            } else {
                bodyInfo = arg1 || {};
                anchorBtn = arg2 || null;
            }

            if (!anchorBtn) return;

            const popover = document.createElement('div');
            popover.className = 'pcmc-mod-popover';
            popover.id = 'pcmc-active-modifier-popover';

            // 1. Header
            let isPinned = false;
            let isUserMoved = false;

            const header = document.createElement('div');
            header.className = 'pcmc-mod-popover-header';
            header.style.cursor = 'grab';

            const FALLBACK_PIN_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 14.5L3 21"/><path d="M5 9.5l9.2 9.2 1.7-1.7-.4-3.8 5.5-4.7-5.8-5.8-4.7 5.5-3.8-.4L5 9.5z"/></svg>';

            function getPinIcon(pinned) {
                const iconName = pinned ? 'pin' : 'pin_outline';
                if (window.PCMC_IconManager && typeof window.PCMC_IconManager.getIcon === 'function') {
                    const icon = window.PCMC_IconManager.getIcon(iconName, S.MOD_DIR || '', FALLBACK_PIN_SVG);
                    if (icon) return icon;
                    return window.PCMC_IconManager.getIcon('pin', S.MOD_DIR || '', FALLBACK_PIN_SVG) || FALLBACK_PIN_SVG;
                }
                return FALLBACK_PIN_SVG;
            }

            header.innerHTML = `
                <div style="display:flex; align-items:center; gap:6px; font-weight:bold; overflow:hidden;">
                    <span style="display:inline-flex; width:14px; height:14px; color:rgb(var(--accent-500)); flex-shrink:0;">
                        ${window.PCMC_IconManager?.getIcon('modifier', '', GEAR_ICON_SVG) || GEAR_ICON_SVG}
                    </span>
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:160px;" title="${S.escapeHtml(bodyInfo.name)}">
                        ${S.escapeHtml(bodyInfo.name || 'Body Modifiers')}
                    </span>
                </div>
                <div style="display:flex; align-items:center; gap:2px; flex-shrink:0;">
                    <button id="pcmc-mod-popover-pin" title="Pin / Unpin (Keep Open)" style="background:none; border:none; color:rgb(var(--neutral-400)); cursor:pointer; width:18px; height:18px; padding:0; display:inline-flex; align-items:center; justify-content:center; border-radius:3px; transition:color 0.15s, background 0.15s;">
                        ${getPinIcon(false)}
                    </button>
                    <button id="pcmc-mod-popover-close" title="Close" style="background:none; border:none; color:rgb(var(--neutral-400)); cursor:pointer; font-size:16px; line-height:1; width:18px; height:18px; padding:0; display:inline-flex; align-items:center; justify-content:center; border-radius:3px;">×</button>
                </div>
            `;
            popover.appendChild(header);

            const pinBtn = header.querySelector('#pcmc-mod-popover-pin');
            pinBtn.onclick = (e) => {
                e.stopPropagation();
                isPinned = !isPinned;
                popover.dataset.pinned = isPinned ? '1' : '0';
                pinBtn.innerHTML = getPinIcon(isPinned);
                pinBtn.style.color = isPinned ? 'rgb(var(--accent-500))' : 'rgb(var(--neutral-400))';
                pinBtn.style.background = isPinned ? 'rgba(var(--accent-500-rgb, 234, 179, 8), 0.15)' : 'none';
            };

            header.querySelector('#pcmc-mod-popover-close').onclick = (e) => {
                e.stopPropagation();
                this.closeModifiersPopover();
            };

            // Drag and Drop за header
            let isDragging = false;
            let startX = 0, startY = 0;
            let startLeft = 0, startTop = 0;

            header.onpointerdown = (e) => {
                if (e.target.closest('button') || e.target.closest('input')) return;
                isDragging = true;
                isUserMoved = true;
                header.style.cursor = 'grabbing';
                startX = e.clientX;
                startY = e.clientY;
                const r = popover.getBoundingClientRect();
                startLeft = r.left;
                startTop = r.top;
                header.setPointerCapture(e.pointerId);
                e.preventDefault();
            };

            header.onpointermove = (e) => {
                if (!isDragging) return;
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;
                const nLeft = Math.max(4, Math.min(window.innerWidth - popover.offsetWidth - 4, startLeft + dx));
                const nTop = Math.max(4, Math.min(window.innerHeight - popover.offsetHeight - 4, startTop + dy));
                popover.style.left = `${Math.round(nLeft)}px`;
                popover.style.top = `${Math.round(nTop)}px`;
            };

            const stopDrag = (e) => {
                if (!isDragging) return;
                isDragging = false;
                header.style.cursor = 'grab';
                try { header.releasePointerCapture(e.pointerId); } catch (_) {}
            };
            header.onpointerup = stopDrag;
            header.onpointercancel = stopDrag;

            // 2. Body
            const body = document.createElement('div');
            body.className = 'pcmc-mod-popover-body pcmc-scroll-area';

            // 2.1. Search Bar (Add Modifier...)
            const searchWrap = document.createElement('div');
            searchWrap.className = 'pcmc-mod-search-wrap';

            const searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.className = 'pcmc-mod-search-input';
            searchInput.placeholder = S.t('ph_search_mod');
            searchWrap.appendChild(searchInput);

            const searchDropdown = document.createElement('div');
            searchDropdown.className = 'pcmc-mod-search-dropdown custom-scrollbar';
            searchDropdown.style.display = 'none';
            searchWrap.appendChild(searchDropdown);

            body.appendChild(searchWrap);

            // 2.2. Stack Container
            const stackContainer = document.createElement('div');
            stackContainer.style.cssText = 'display:flex; flex-direction:column; gap:6px;';
            body.appendChild(stackContainer);

            // Получение доступных модификаторов для поиска (из модулей и CommandHub)
            function getAvailableModifiers(currentStack) {
                const list = [];
                const bType = bodyInfo?.type || (bodyInfo?.cname === 'Solid' ? 'solid' : (bodyInfo?.cname === 'Sheet' ? 'sheet' : (bodyInfo?.cname === 'Curve' || bodyInfo?.cname === 'Wire' ? 'curve' : null)));
                const isGroup = !!bodyInfo?.isGroup;

                // Встроенные модули (фильтрация по targetTypes и доступности)
                ModuleSystem.getAllModules().forEach(mod => {
                    if (currentStack.includes(mod.id)) return;
                    const targetTypes = mod.targetTypes || (mod.id === 'subd' ? ['solid', 'sheet'] : (mod.id === 'mesh_preview' ? ['solid', 'sheet'] : ['solid', 'sheet', 'curve']));
                    if (!isGroup && bType && Array.isArray(targetTypes) && !targetTypes.includes(bType)) return;

                    let title = mod.name || mod.id;
                    let icon = mod.icon || 'modifier';
                    if (mod.id === 'subd') {
                        title = 'SubD (Catmull-Clark)';
                        icon = 'subd-mod';
                    } else if (mod.id === 'wireframe') {
                        title = S.t('mod_wireframe');
                        icon = 'wireframe-modifier';
                    } else if (mod.id === 'mesh_preview') {
                        title = S.t('mod_mesh_preview');
                        icon = 'mesh-preview-modifier';
                    }

                    list.push({ id: mod.id, title: title, icon: icon, type: 'module' });
                });

                // Команды из CommandHub / PCMC_Commands категории pcmc-modifiers
                if (window.PCMC_Commands && typeof window.PCMC_Commands.getAllCommandsMeta === 'function') {
                    const all = window.PCMC_Commands.getAllCommandsMeta();
                    Object.keys(all).forEach(cmdId => {
                        if (modulesRegistry.has(cmdId) || cmdId.toLowerCase().includes('subd') || cmdId.toLowerCase().includes('wireframe') || cmdId.toLowerCase().includes('mesh-preview')) return;
                        const meta = all[cmdId];
                        const isMod = meta && (meta.isModifier || meta.type === 'modifier' || meta.category === 'modifier' || meta.category === 'pcmc-modifiers');
                        if (isMod && !currentStack.includes(cmdId)) {
                            if (!isGroup && bType && meta.targetTypes && Array.isArray(meta.targetTypes)) {
                                if (!meta.targetTypes.includes(bType)) return;
                            }
                            list.push({
                                id: cmdId,
                                title: meta.title || window.PCMC_Commands.prettyName(cmdId) || cmdId,
                                icon: window.PCMC_IconManager?.getCommandIcon(cmdId) || 'modifier',
                                type: 'command'
                            });
                        }
                    });
                }
                return list;
            }

            // Рендер выпадающего списка поиска с виртуализацией и адаптивной высотой
            const ITEM_H = 28;
            const MAX_VISIBLE = 5;
            let selectedIndex = -1;

            function selectModifierItem(item) {
                if (!item) return;
                ModifierStackManager.addModifier(bodyInfo, item.id);
                searchInput.value = '';
                searchDropdown.style.display = 'none';
                selectedIndex = -1;
                renderStackUI();
            }

            function updateDropdown() {
                const q = searchInput.value.trim().toLowerCase();
                const currentStack = ModifierStackManager.getStack(bodyInfo);
                const available = getAvailableModifiers(currentStack);
                const filtered = q ? available.filter(item => item.title.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)) : available;

                searchDropdown.innerHTML = '';
                searchDropdown.onscroll = null;
                selectedIndex = -1;

                if (filtered.length === 0) {
                    searchDropdown.innerHTML = `<div style="padding:8px 10px; font-size:11px; color:rgb(var(--neutral-400)); text-align:center;">${q ? 'No modifiers found' : 'All modifiers added'}</div>`;
                    searchDropdown.style.height = 'auto';
                    searchDropdown.style.overflowY = 'hidden';
                    searchDropdown.style.display = 'flex';
                    return;
                }

                // Адаптивная высота: до 5 элементов подстраивается точно под их число (без скролла)
                // Если больше 5 - фиксируется высота на 5 элементов и включается скролл
                // Место под скроллбар зарезервировано (scrollbar-gutter: stable)
                const count = filtered.length;
                const isScrollable = count > MAX_VISIBLE;
                const visibleCount = isScrollable ? MAX_VISIBLE : count;
                const viewH = visibleCount * ITEM_H;
                const totalH = count * ITEM_H;

                searchDropdown.style.height = `${viewH}px`;
                searchDropdown.style.overflowY = 'auto';

                const spacer = document.createElement('div');
                spacer.style.cssText = `height:${totalH}px; position:relative; width:100%; min-height:${viewH}px;`;
                searchDropdown.appendChild(spacer);

                function renderSlice() {
                    spacer.innerHTML = '';
                    const top = searchDropdown.scrollTop;
                    const startIdx = isScrollable ? Math.max(0, Math.floor(top / ITEM_H) - 1) : 0;
                    const endIdx = isScrollable ? Math.min(count, Math.ceil((top + viewH) / ITEM_H) + 1) : count;

                    for (let i = startIdx; i < endIdx; i++) {
                        const item = filtered[i];
                        const row = document.createElement('button');
                        row.className = 'pcmc-mod-search-item' + (i === selectedIndex ? ' active' : '');
                        row.dataset.index = String(i);
                        row.style.cssText = `position:absolute; top:${i * ITEM_H}px; left:0; right:0; height:${ITEM_H}px; box-sizing:border-box; display:flex; align-items:center; gap:6px; padding:0 8px; font-size:11px; cursor:pointer; border:none; text-align:left; width:100%;`;
                        const iconHtml = window.PCMC_IconManager?.getIcon(item.icon, '', GEAR_ICON_SVG) || GEAR_ICON_SVG;
                        row.innerHTML = `<span style="width:14px; height:14px; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${iconHtml}</span><span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;">${S.escapeHtml(item.title)}</span>`;

                        row.onmouseenter = () => {
                            if (selectedIndex !== i) {
                                selectedIndex = i;
                                spacer.querySelectorAll('.pcmc-mod-search-item').forEach(el => {
                                    el.classList.toggle('active', el.dataset.index === String(i));
                                });
                            }
                        };
                        row.onmousedown = (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            selectModifierItem(item);
                        };
                        spacer.appendChild(row);
                    }
                }

                if (isScrollable) {
                    searchDropdown.onscroll = renderSlice;
                }
                renderSlice();
                searchDropdown.style.display = 'flex';
                if (typeof repositionPopover === 'function') repositionPopover();
            }

            // Клавиатурная навигация (ArrowDown, ArrowUp, Enter, Escape)
            searchInput.onkeydown = (e) => {
                if (searchDropdown.style.display === 'none') {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        updateDropdown();
                        return;
                    }
                }

                const currentStack = ModifierStackManager.getStack(bodyInfo);
                const q = searchInput.value.trim().toLowerCase();
                const available = getAvailableModifiers(currentStack);
                const filtered = q ? available.filter(item => item.title.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)) : available;
                const count = filtered.length;

                if (count === 0) return;

                const viewH = Math.min(count, MAX_VISIBLE) * ITEM_H;

                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    selectedIndex = selectedIndex < count - 1 ? selectedIndex + 1 : 0;
                    scrollToIndex(selectedIndex);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    selectedIndex = selectedIndex > 0 ? selectedIndex - 1 : count - 1;
                    scrollToIndex(selectedIndex);
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (selectedIndex >= 0 && selectedIndex < count) {
                        selectModifierItem(filtered[selectedIndex]);
                    } else if (count > 0) {
                        selectModifierItem(filtered[0]);
                    }
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    const currentStack = ModifierStackManager.getStack(bodyInfo);
                    if (currentStack.length > 0) {
                        searchDropdown.style.display = 'none';
                        searchInput.value = '';
                    } else {
                        searchInput.value = '';
                        updateDropdown();
                    }
                    searchInput.blur();
                }

                function scrollToIndex(idx) {
                    const itemTop = idx * ITEM_H;
                    if (itemTop < searchDropdown.scrollTop) {
                        searchDropdown.scrollTop = itemTop;
                    } else if (itemTop + ITEM_H > searchDropdown.scrollTop + viewH) {
                        searchDropdown.scrollTop = itemTop + ITEM_H - viewH;
                    }
                    const spacer = searchDropdown.firstElementChild;
                    if (spacer) {
                        let found = false;
                        spacer.querySelectorAll('.pcmc-mod-search-item').forEach(el => {
                            if (el.dataset.index === String(idx)) {
                                el.classList.add('active');
                                found = true;
                            } else {
                                el.classList.remove('active');
                            }
                        });
                        if (!found && typeof searchDropdown.onscroll === 'function') {
                            searchDropdown.onscroll();
                        }
                    }
                }
            };

            searchInput.onfocus = () => updateDropdown();
            searchInput.oninput = () => updateDropdown();
            searchInput.onblur = () => {
                const currentStack = ModifierStackManager.getStack(bodyInfo);
                if (currentStack.length > 0) {
                    setTimeout(() => { searchDropdown.style.display = 'none'; }, 180);
                }
            };

            // Рендер стека добавленных модификаторов с drag-and-drop
            let draggedIndex = null;

            function renderStackUI() {
                stackContainer.innerHTML = '';
                const stack = ModifierStackManager.getStack(bodyInfo);

                if (stack.length === 0) {
                    updateDropdown();
                    if (typeof repositionPopover === 'function') repositionPopover();
                    return;
                }

                if (document.activeElement !== searchInput && !searchInput.value.trim()) {
                    searchDropdown.style.display = 'none';
                }

                // Рендер каждого добавленного модификатора в порядке стека
                stack.forEach((modId, idx) => {
                    const stackItem = document.createElement('div');
                    stackItem.className = 'pcmc-mod-stack-item';
                    stackItem.dataset.modId = modId;
                    stackItem.dataset.index = String(idx);
                    stackItem.draggable = false;

                    // Получаем карточку модификатора
                    let cardEl = null;
                    const modDef = modulesRegistry.get(modId);
                    if (modDef && typeof modDef.renderModifiersPopup === 'function') {
                        try {
                            cardEl = modDef.renderModifiersPopup(stackItem, bodyInfo);
                        } catch (e) {
                            console.error(`[PCMC] [OutlinerModule] renderModifiersPopup error in ${modId}:`, e);
                        }
                    } else if (window.PCMC_Commands && window.PCMC_Commands.getCommandMeta(modId)) {
                        // Внешняя команда CommandHub
                        const meta = window.PCMC_Commands.getCommandMeta(modId);
                        cardEl = document.createElement('div');
                        cardEl.className = 'pcmc-mod-card active';
                        cardEl.innerHTML = `
                            <div class="pcmc-mod-card-header">
                                <div style="display:flex; align-items:center; gap:6px; flex:1; overflow:hidden;">
                                    <span style="display:inline-flex; width:14px; height:14px; color:rgb(var(--accent-500));">${window.PCMC_IconManager?.getCommandIcon(modId) || GEAR_ICON_SVG}</span>
                                    <span style="font-weight:600; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;">${S.escapeHtml(meta.title || modId)}</span>
                                </div>
                            </div>
                        `;
                    }

                    if (!cardEl) {
                        cardEl = stackItem.querySelector('.pcmc-mod-card');
                        if (!cardEl) {
                            cardEl = document.createElement('div');
                            cardEl.className = 'pcmc-mod-card';
                            cardEl.textContent = modId;
                        }
                    }

                    if (!stackItem.contains(cardEl)) {
                        stackItem.appendChild(cardEl);
                    }
                    const isReadOnly = addLockUI(cardEl, bodyInfo, modId, renderStackUI);

                    // Находим шапку карточки для внедрения ручки drag-handle и кнопки удаления
                    const cardHdr = cardEl.querySelector('.pcmc-mod-card-header') || cardEl;
                    if (cardHdr) {
                        // 1. Ручка перетаскивания (drag_handle.svg) слева
                        if (!cardHdr.querySelector('.pcmc-mod-drag-handle')) {
                            const dragHandle = document.createElement('span');
                            dragHandle.className = 'pcmc-mod-drag-handle';
                            dragHandle.title = 'Drag to reorder (Priority)';
                            dragHandle.innerHTML = window.PCMC_IconManager?.getIcon('drag_handle', S.MOD_DIR || '', DRAG_HANDLE_SVG) || DRAG_HANDLE_SVG;
                            dragHandle.onmousedown = (e) => {
                                stackItem.draggable = true;
                            };
                            dragHandle.onmouseup = () => {
                                stackItem.draggable = false;
                            };
                            cardHdr.insertBefore(dragHandle, cardHdr.firstChild);
                        }

                        // 2. Кнопка удаления (remove) справа
                        if (!isReadOnly && !cardHdr.querySelector('.pcmc-mod-remove-btn')) {
                            const removeBtn = document.createElement('button');
                            removeBtn.className = 'pcmc-mod-remove-btn';
                            removeBtn.title = 'Remove modifier';
                            removeBtn.innerHTML = window.PCMC_IconManager?.getIcon('trash', S.MOD_DIR || '', TRASH_ICON_SVG) || TRASH_ICON_SVG;
                            removeBtn.onclick = (e) => {
                                e.stopPropagation();
                                ModifierStackManager.removeModifier(bodyInfo, modId);
                                renderStackUI();
                            };
                            cardHdr.appendChild(removeBtn);
                        }
                    }

                    // --- Drag and Drop обработчики ---
                    stackItem.ondragstart = (e) => {
                        if (!stackItem.draggable) {
                            e.preventDefault();
                            return;
                        }
                        draggedIndex = idx;
                        e.dataTransfer.setData('text/plain', String(idx));
                        e.dataTransfer.effectAllowed = 'move';
                        stackItem.classList.add('is-dragging');
                    };

                    stackItem.ondragover = (e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        const rect = stackItem.getBoundingClientRect();
                        const midY = rect.top + rect.height / 2;
                        if (e.clientY < midY) {
                            stackItem.classList.add('drag-over-top');
                            stackItem.classList.remove('drag-over-bottom');
                        } else {
                            stackItem.classList.add('drag-over-bottom');
                            stackItem.classList.remove('drag-over-top');
                        }
                    };

                    stackItem.ondragleave = () => {
                        stackItem.classList.remove('drag-over-top');
                        stackItem.classList.remove('drag-over-bottom');
                    };

                    stackItem.ondrop = (e) => {
                        e.preventDefault();
                        stackItem.classList.remove('drag-over-top');
                        stackItem.classList.remove('drag-over-bottom');
                        const fromIdx = draggedIndex !== null ? draggedIndex : parseInt(e.dataTransfer.getData('text/plain'), 10);
                        let toIdx = idx;
                        const rect = stackItem.getBoundingClientRect();
                        if (e.clientY >= rect.top + rect.height / 2 && toIdx < stack.length - 1) {
                            toIdx++;
                        }
                        if (fromIdx !== null && fromIdx !== toIdx) {
                            ModifierStackManager.reorderStack(bodyInfo, fromIdx, toIdx);
                            renderStackUI();
                        }
                    };

                    stackItem.ondragend = () => {
                        stackItem.draggable = false;
                        draggedIndex = null;
                        document.querySelectorAll('.pcmc-mod-stack-item').forEach(el => {
                            el.classList.remove('is-dragging', 'drag-over-top', 'drag-over-bottom');
                        });
                    };

                    stackContainer.appendChild(stackItem);
                });
                if (typeof repositionPopover === 'function') repositionPopover();
            }

            // Позиционирование рядом с anchorBtn
            function repositionPopover() {
                if (!popover || !popover.parentNode || isUserMoved) return;
                const rect = anchorBtn.getBoundingClientRect();
                const popWidth = popover.offsetWidth || 248;
                if (!popover.dataset.positioned) {
                    let left = rect.left - popWidth - 6;
                    if (left < 10) left = rect.right + 6;
                    popover.style.left = `${Math.round(left)}px`;
                    popover.dataset.positioned = '1';
                }
                let top = rect.top - 10;
                if (top + popover.offsetHeight > window.innerHeight - 10) {
                    top = window.innerHeight - popover.offsetHeight - 10;
                }
                if (top < 10) top = 10;
                popover.style.top = `${Math.round(top)}px`;
            }

            popover.appendChild(body);
            document.body.appendChild(popover);
            activePopover = popover;

            renderStackUI();
            repositionPopover();

            // Закрытие по клику вне (блокируется, если включен Pin)
            activeOutsideHandler = (e) => {
                if (isPinned) return;
                if (popover && !popover.contains(e.target) && e.target !== anchorBtn && !anchorBtn.contains(e.target)) {
                    this.closeModifiersPopover();
                }
            };
            setTimeout(() => {
                if (activeOutsideHandler) {
                    window.addEventListener('pointerdown', activeOutsideHandler, true);
                }
            }, 50);

            // Закрытие по Escape
            activeEscHandler = (e) => {
                if (e.key === 'Escape') {
                    this.closeModifiersPopover();
                }
            };
            window.addEventListener('keydown', activeEscHandler, true);
        },

        closeModifiersPopover: function () {
            if (activeOutsideHandler) {
                window.removeEventListener('pointerdown', activeOutsideHandler, true);
                activeOutsideHandler = null;
            }
            if (activeEscHandler) {
                window.removeEventListener('keydown', activeEscHandler, true);
                activeEscHandler = null;
            }
            if (activePopover) {
                activePopover.remove();
                activePopover = null;
            }
        }
    };

    P.registerModule = ModuleSystem.registerModule.bind(ModuleSystem);
    P.getModule = ModuleSystem.getModule.bind(ModuleSystem);
    P.getAllModules = ModuleSystem.getAllModules.bind(ModuleSystem);
    P.hasActiveModifiers = ModuleSystem.hasActiveModifiers.bind(ModuleSystem);
    P.isBodyModified = ModuleSystem.isBodyModified.bind(ModuleSystem);
    P.isGroupModified = ModuleSystem.isGroupModified.bind(ModuleSystem);
    P.openModifiersPopover = ModuleSystem.openModifiersPopover.bind(ModuleSystem);
    P.closeModifiersPopover = ModuleSystem.closeModifiersPopover.bind(ModuleSystem);
    P.ModifierStackManager = ModifierStackManager;
    S.ModuleSystem = ModuleSystem;
    S.ModifierStackManager = ModifierStackManager;
})();

