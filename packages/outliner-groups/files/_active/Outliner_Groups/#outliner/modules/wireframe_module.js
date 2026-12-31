// #outliner/modules/wireframe_module.js
// Модификатор Wireframe: режим каркаса для тел и групп через нативное скрытие B-Rep граней
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const P = window.PCMC_Outliner = window.PCMC_Outliner || {};

    const t = (k, fb) => (window.PCMC_SubD_t ? window.PCMC_SubD_t(k, fb) : (fb !== undefined ? fb : k));

    const WIREFRAME_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7.35309V16.647C21 16.8649 20.8819 17.0656 20.6914 17.1715L12.2914 21.8381C12.1102 21.9388 11.8898 21.9388 11.7086 21.8381L3.30863 17.1715C3.11816 17.0656 3.00002 16.8649 3.00002 16.647L3 7.35309C3 7.13519 3.11814 6.93442 3.30862 6.8286L11.7086 2.16193C11.8898 2.06126 12.1102 2.06126 12.2914 2.16193L20.6914 6.8286C20.8818 6.93442 21 7.13519 21 7.35309Z"/><path d="M20.5 16.7223L12.2914 12.162C12.1102 12.0613 11.8898 12.0613 11.7086 12.162L3.5 16.7223"/><path d="M3.52734 7.29363L11.7075 11.8382C11.8887 11.9389 12.1091 11.9389 12.2903 11.8382L20.4989 7.27783"/><path d="M12 21V3"/></svg>';

    function getDocKey() {
        return S.getDocKey ? S.getDocKey() : 'default';
    }

    function getWireframeStorage() {
        if (!S.Storage) return { modifiers: {} };
        const fileKey = S.CONFIG?.WIREFRAME_DATA_FILE || 'wireframe_data';
        return S.Storage.get(fileKey, { modifiers: {} }) || { modifiers: {} };
    }

    function saveWireframeStorage(data) {
        if (S.Storage) {
            const fileKey = S.CONFIG?.WIREFRAME_DATA_FILE || 'wireframe_data';
            S.Storage.set(fileKey, data);
        }
    }

    function isWireframeActive(dbKey) {
        if (!dbKey) return false;
        const data = getWireframeStorage();
        const key = `${getDocKey()}:${dbKey}`;
        return !!(data.modifiers && data.modifiers[key]?.enabled);
    }

    function setWireframeActive(dbKey, versionId, enabled, opts) {
        if (!dbKey) return;
        const data = getWireframeStorage();
        if (!data.modifiers) data.modifiers = {};
        const key = `${getDocKey()}:${dbKey}`;

        if (!enabled) {
            const stack = P.ModifierStackManager ? P.ModifierStackManager.getStack({ dbKey }) : [];
            if (stack.includes('wireframe')) {
                const current = data.modifiers[key] || {};
                data.modifiers[key] = {
                    ...current,
                    enabled: false,
                    versionId: versionId || current.versionId || null
                };
            } else {
                delete data.modifiers[key];
            }
        } else {
            const current = data.modifiers[key] || {};
            data.modifiers[key] = {
                enabled: true,
                versionId: versionId || current.versionId || null,
                isIndependent: opts?.isIndependent !== undefined ? opts.isIndependent : (current.isIndependent ?? true)
            };
            // AUDIT 2026-12-04 (2.5.1): the rules note which group gave the record, see outliner_modifier_rules.js.
            if (current.governorId !== undefined && !data.modifiers[key].isIndependent) data.modifiers[key].governorId = current.governorId;
        }
        delete data.modifiers[`${getDocKey()}:null`];
        delete data.modifiers[`${getDocKey()}:undefined`];
        saveWireframeStorage(data);

        const Bridge = window.PCMC_Editor;
        if (Bridge?.nativeThree) {
            let vId = versionId;
            if (vId === undefined && Bridge.getAllBodies) {
                const all = Bridge.getAllBodies();
                const found = all.find(b => b?.view && Bridge.nodes?.item2key && Bridge.nodes.item2key(b.view) === dbKey);
                if (found?.view) vId = found.view.userData?.versionId;
            }
            if (vId !== undefined) {
                if (enabled) {
                    Bridge.nativeThree.hideBodyFaces(vId, 'wireframe');
                } else {
                    Bridge.nativeThree.showBodyFaces(vId, 'wireframe');
                }
            }
        }

        window.dispatchEvent(new CustomEvent('pcmc-wireframe-modifier-changed', {
            detail: { dbKey, versionId, enabled }
        }));
    }

    // Хелпер получения тел группы
    function getGroupBodies(groupInfo) {
        if (S.getGroupBodies) return S.getGroupBodies(groupInfo);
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

            let belongsToGroup = false;
            if (Bridge.getParentFolderPath) {
                const folderPath = Bridge.getParentFolderPath(dbKey);
                if (folderPath) {
                    const parts = folderPath.split(' > ').map(s => s.trim().toLowerCase());
                    if (parts.includes(lowerName)) belongsToGroup = true;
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

            if (belongsToGroup) result.push(bodyData);
        }

        return result;
    }

    // Отложенное восстановление скрытия граней при старте
    let isRestorationDone = false;
    function restoreWireframeModifiers() {
        if (isRestorationDone) return;
        const MSM = window.PCMC_Outliner?.ModifierStackManager || window.__PCMC_Outliner?.ModifierStackManager;
        if (MSM?.isGlobalPaused) return;
        const Bridge = window.PCMC_Editor;
        if (!Bridge || !Bridge.nativeThree || !Bridge.getAllBodies) return;

        const allBodies = Bridge.getAllBodies();
        if (!allBodies || allBodies.length === 0) return;

        isRestorationDone = true;
        const data = getWireframeStorage();
        const docK = getDocKey();

        allBodies.forEach(item => {
            const view = item?.view || item;
            if (!view) return;
            const dbKey = Bridge.nodes?.item2key ? Bridge.nodes.item2key(view) : view.userData?.dbKey;
            if (!dbKey) return;

            const modState = data.modifiers ? data.modifiers[`${docK}:${dbKey}`] : null;
            if (modState && modState.enabled) {
                const vId = view.userData?.versionId;
                if (vId !== undefined) {
                    Bridge.nativeThree.hideBodyFaces(vId, 'wireframe');
                }
            }
        });
        Bridge.nativeThree.requestRender();
    }

    function setupDeferredRestoration() {
        const onFirstAction = () => {
            cleanup();
            setTimeout(restoreWireframeModifiers, 250);
        };

        const cleanup = () => {
            window.removeEventListener('pcmc-click-command-captured', onFirstAction);
            window.removeEventListener('pointerdown', onFirstAction, true);
            window.removeEventListener('keydown', onFirstAction, true);
        };

        window.addEventListener('pcmc-click-command-captured', onFirstAction);
        window.addEventListener('pointerdown', onFirstAction, true);
        window.addEventListener('keydown', onFirstAction, true);

        const Bridge = window.PCMC_Editor;
        if (Bridge?._ClickChangeSelectionCommand) {
            setTimeout(restoreWireframeModifiers, 500);
        }
    }

    // --- Регистрация модуля Wireframe ---
    P.registerModule('wireframe', {
        id: 'wireframe',
        name: 'Wireframe',
        icon: 'wireframe',
        targetTypes: ['solid', 'sheet', 'curve'],
        isAvailable: () => Boolean(window.PCMC_Editor),

        init: function () {
            setupDeferredRestoration();

            window.addEventListener('pcmc-wireframe-modifier-changed', (e) => {
                const { dbKey, enabled } = e.detail || {};
                if (dbKey !== undefined) {
                    if (P.ModifierStackManager?.updateButtonsUI) {
                        P.ModifierStackManager.updateButtonsUI({ dbKey });
                        document.querySelectorAll('.pcmc-outliner-mod-btn[data-is-group="true"]').forEach(gBtn => {
                            const gName = gBtn.dataset.groupName;
                            if (gName) P.ModifierStackManager.updateButtonsUI({ name: gName, isGroup: true });
                        });
                    } else {
                        document.querySelectorAll(`.pcmc-outliner-mod-btn[data-db-key="${dbKey}"]`).forEach(btn => {
                            const hasAny = P.isBodyModified ? P.isBodyModified(dbKey) : enabled;
                            btn.classList.toggle('has-modifier', !!hasAny);
                        });
                    }
                }
            });
        },

        hasModifier: function (dbKey) {
            return isWireframeActive(dbKey);
        },

        hasGroupModifier: function (groupInfo) {
            const gStack = P.ModifierStackManager ? P.ModifierStackManager.getDirectGroupStack(groupInfo) : [];
            return gStack.includes('wireframe');
        },

        // Карточка в окне модификаторов
        renderModifiersPopup: function (container, bodyInfo) {
            if (bodyInfo && bodyInfo.isGroup) {
                return renderGroupWireframeCard(container, bodyInfo);
            }

            const dbKey = bodyInfo.dbKey;
            const hasMod = isWireframeActive(dbKey);

            const card = document.createElement('div');
            card.className = `pcmc-mod-card ${hasMod ? 'active' : ''}`;
            card.dataset.modId = 'wireframe';

            // Шапка карточки
            const cardHeader = document.createElement('div');
            cardHeader.className = 'pcmc-mod-card-header';

            const headerLeft = document.createElement('div');
            headerLeft.style.cssText = 'display:flex; align-items:center; gap:6px; flex:1; overflow:hidden;';

            const iconSpan = document.createElement('span');
            iconSpan.className = 'pcmc-mod-card-icon';
            iconSpan.style.cssText = 'display:inline-flex; align-items:center; width:14px; height:14px; color:rgb(var(--accent-500, 234 179 8)); flex-shrink:0;';
            iconSpan.innerHTML = window.PCMC_IconManager?.getIcon('wireframe-modifier', '', WIREFRAME_ICON_SVG) || WIREFRAME_ICON_SVG;

            const titleSpan = document.createElement('span');
            titleSpan.className = 'pcmc-mod-card-title';
            titleSpan.style.cssText = 'font-weight:600; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;';
            titleSpan.textContent = t('mod_wireframe', 'Wireframe');

            const switchLabel = document.createElement('label');
            switchLabel.className = 'pcmc-switch pcmc-switch-sm';
            switchLabel.title = t('tip_toggle_wireframe', 'Toggle Wireframe Mode');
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

            cardHeader.appendChild(headerLeft);
            card.appendChild(cardHeader);

            switchInput.onchange = (e) => {
                e.stopPropagation();
                const willBeActive = switchInput.checked;
                card.classList.toggle('active', willBeActive);
                setWireframeActive(dbKey, bodyInfo.versionId, willBeActive);

                P.ModifierStackManager?.refreshBody(bodyInfo);
            };

            if (container && !container.contains(card)) {
                container.appendChild(card);
            }
            return card;
        }
    });

    // Карточка Wireframe для группы
    function renderGroupWireframeCard(container, groupInfo) {
        const groupBodies = typeof groupInfo.getBodies === 'function' ? groupInfo.getBodies() : getGroupBodies(groupInfo);
        const totalCount = groupBodies.length;
        const activeCount = groupBodies.filter(b => isWireframeActive(b.dbKey)).length;
        const hasAnyMod = activeCount > 0;
        const allMod = totalCount > 0 && activeCount === totalCount;

        const card = document.createElement('div');
        card.className = `pcmc-mod-card ${hasAnyMod ? 'active' : ''}`;
        card.dataset.modId = 'wireframe';

        const cardHeader = document.createElement('div');
        cardHeader.className = 'pcmc-mod-card-header';

        const headerLeft = document.createElement('div');
        headerLeft.style.cssText = 'display:flex; align-items:center; gap:6px; flex:1; overflow:hidden;';

        const iconSpan = document.createElement('span');
        iconSpan.className = 'pcmc-mod-card-icon';
        iconSpan.style.cssText = 'display:inline-flex; align-items:center; width:14px; height:14px; color:rgb(var(--accent-500, 234 179 8)); flex-shrink:0;';
        iconSpan.innerHTML = window.PCMC_IconManager?.getIcon('wireframe-modifier', '', WIREFRAME_ICON_SVG) || WIREFRAME_ICON_SVG;

        const titleSpan = document.createElement('span');
        titleSpan.className = 'pcmc-mod-card-title';
        titleSpan.style.cssText = 'font-weight:600; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;';
        const updateTitle = () => {
            const curActive = groupBodies.filter(b => isWireframeActive(b.dbKey)).length;
            titleSpan.textContent = `Wireframe: ${groupInfo.name || 'Group'} (${curActive}/${totalCount})`;
        };
        updateTitle();

        const switchLabel = document.createElement('label');
        switchLabel.className = 'pcmc-switch pcmc-switch-sm';
        switchLabel.title = t('tip_group_wireframe', 'Toggle Wireframe for all bodies in group');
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

        cardHeader.appendChild(headerLeft);
        card.appendChild(cardHeader);

        switchInput.onchange = (e) => {
            e.stopPropagation();
            const willBeActive = switchInput.checked;
            switchInput.indeterminate = false;
            card.classList.toggle('active', willBeActive);

            // Bodies that own their wireframe are left alone, the rest follow the group's state.
            S.ModifierRules.setGroupEnabled(groupInfo, 'wireframe', willBeActive);
            P.ModifierStackManager.refreshGroup(groupInfo);
            updateTitle();
        };

        if (container && !container.contains(card)) {
            container.appendChild(card);
        }
        return card;
    }

    // Переключение Wireframe для текущего выделения
    function toggleWireframeForSelection() {
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return;

        let selectedBodies = [];
        const allBodies = Bridge.getAllBodies ? Bridge.getAllBodies() : [];
        const selected = (Bridge.getSelected && Bridge.getSelected()) || window.__editor?.selection?.selected;

        if (selected) {
            let selIds = new Set();
            if (Array.isArray(selected)) {
                selected.forEach(x => selIds.add(typeof x === 'object' ? (x.id || x.versionId || x) : x));
            } else if (selected instanceof Set || selected instanceof Map) {
                selected.forEach((v, k) => selIds.add(k !== undefined ? k : v));
            } else if (typeof selected === 'object') {
                Object.keys(selected).forEach(k => selIds.add(k));
            }

            allBodies.forEach(b => {
                const vId = b?.view?.userData?.versionId ?? b?.versionId;
                const dbKey = (Bridge.nodes?.item2key && b?.view) ? Bridge.nodes.item2key(b.view) : (b?.view?.userData?.dbKey || null);
                if (vId !== undefined && (selIds.has(vId) || selIds.has(String(vId)) || (dbKey && selIds.has(dbKey)))) {
                    selectedBodies.push({ dbKey, versionId: vId, view: b?.view || b });
                }
            });
        }

        if (selectedBodies.length === 0 && window.PCMC_SubD && typeof window.PCMC_SubD.findBodyFromSelection === 'function') {
            const b = window.PCMC_SubD.findBodyFromSelection();
            if (b) {
                const dbKey = (Bridge?.nodes?.item2key && b.view) ? Bridge.nodes.item2key(b.view) : (b.view?.userData?.dbKey || 0);
                const vId = b.view?.userData?.versionId ?? b.versionId;
                selectedBodies.push({ dbKey, versionId: vId, view: b.view || b });
            }
        }

        if (selectedBodies.length === 0) return;

        const allActive = selectedBodies.every(b => isWireframeActive(b.dbKey));
        const newActive = !allActive;

        selectedBodies.forEach(b => {
            setWireframeActive(b.dbKey, b.versionId, newActive);
            if (P.ModifierStackManager) {
                if (newActive) P.ModifierStackManager.addModifier(b, 'wireframe');
                else P.ModifierStackManager.removeModifier(b, 'wireframe');
            }
        });
    }

    function registerWireframeCommand() {
        if (!window.PCMC_Commands || typeof window.PCMC_Commands.registerCustomCommand !== 'function') return;

        window.PCMC_Commands.registerCustomCommand('command:pcmc-mod:wireframe-modifier', () => {
            toggleWireframeForSelection();
        }, {
            type: 'modifier',
            isModifier: true,
            title: t('cmd_wireframe_toggle', 'Wireframe: Modifier'),
            icon: WIREFRAME_ICON_SVG,
            category: 'pcmc-modifiers'
        });
    }

    // Экспорт в глобальное пространство
    window.PCMC_Wireframe = {
        isActive: isWireframeActive,
        setActive: setWireframeActive,
        toggleForSelection: toggleWireframeForSelection
    };

    const tryRegister = () => {
        if (window.PCMC_Commands && window.PCMC_Commands.registerCustomCommand) {
            registerWireframeCommand();
        } else {
            setTimeout(tryRegister, 50);
        }
    };
    tryRegister();
})();

