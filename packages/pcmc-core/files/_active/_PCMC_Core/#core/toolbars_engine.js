// #core/toolbars_engine.js
// Unified Toolbar Engine: Model, Lifecycle, Style Presets, Item Renderers, Execution
;(function() {
    'use strict';
    const FOLDER_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>';
    window.PCMC_UI = window.PCMC_UI || {};

    const _panels = new Map();
    let _activateInterceptor = null;
    let _globalStylePreset = 'native-glass';

    function hashCode(str) {
        if (!str) return 0;
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash) + str.charCodeAt(i);
            hash |= 0;
        }
        return Math.abs(hash);
    }

    function getCleanCommandKey(cmd) {
        if (window.PCMC_Commands && typeof window.PCMC_Commands.commandToKey === 'function') {
            return window.PCMC_Commands.commandToKey(cmd);
        }
        if (window.CommandHub && typeof window.CommandHub.commandToKey === 'function') {
            return window.CommandHub.commandToKey(cmd);
        }
        if (!cmd) return '';
        return cmd.replace(/-\d+/g, '').replace(/-DIALOG$/i, '').replace(/^command:/i, '').replace(/-/g, '').toUpperCase();
    }

    function formatCommandName(cmd) {
        if (!cmd) return '';
        const isMacro = cmd.startsWith('command:macro:') || cmd.startsWith('macro:') || cmd.toUpperCase().startsWith('MACRO');
        if (isMacro) {
            let name = cmd.replace(/^command:macro:/i, '').replace(/^macro:/i, '').replace(/_\d+$/, '').replace(/_/g, ' ');
            return `[Macro] ${name}`;
        }
        let name = cmd;
        if (name.startsWith('COMMAND:')) name = name.substring(8);
        if (name.startsWith('command:')) name = name.substring(8);
        return name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }

    function resolveCommandId(rawCommand) {
        if (!rawCommand) return '';
        return typeof window.PCMC_Commands?.resolveCommandId === 'function'
            ? window.PCMC_Commands.resolveCommandId(rawCommand)
            : rawCommand;
    }

    function formatCommandTitle(fullCommandId, preset) {
        const niceName = formatCommandName(fullCommandId);
        if (!preset) return niceName;
        const presetClean = String(preset).trim();
        const nicePreset = presetClean.charAt(0).toUpperCase() + presetClean.slice(1).toLowerCase();
        return `[${nicePreset}] ${niceName}`;
    }

    // ==========================================
    // 1. СТИЛЕВЫЕ ПРЕСЕТЫ (4 ШТ)
    // ==========================================
    const STYLE_PRESETS = {
        'native-glass': (panelEl, panelBg, s) => {
            panelBg.style.backgroundColor = 'rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-neutral-800-opacity, var(--pcmc-bg-opacity, 0.95)))';
            panelBg.style.backdropFilter = 'blur(var(--pcmc-neutral-800-blur, var(--pcmc-blur, 10px)))';
            panelBg.style.webkitBackdropFilter = 'blur(var(--pcmc-neutral-800-blur, var(--pcmc-blur, 10px)))';
            panelBg.style.border = '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))';
            const shadowIntensity = s.shadowIntensity !== undefined ? s.shadowIntensity : 50;
            panelBg.style.boxShadow = shadowIntensity > 0 ? `0 8px 32px rgba(0,0,0,${shadowIntensity / 100})` : 'none';
        },
        'solid-dark': (panelEl, panelBg, s) => {
            panelBg.style.backgroundColor = 'rgb(10, 10, 10)';
            panelBg.style.backdropFilter = 'none';
            panelBg.style.webkitBackdropFilter = 'none';
            panelBg.style.border = '1px solid rgb(30, 30, 30)';
            const shadowIntensity = s.shadowIntensity !== undefined ? s.shadowIntensity : 70;
            panelBg.style.boxShadow = shadowIntensity > 0 ? `0 8px 32px rgba(0,0,0,${shadowIntensity / 100})` : 'none';
        },
        'ghost': (panelEl, panelBg, s) => {
            panelBg.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
            panelBg.style.backdropFilter = 'none';
            panelBg.style.webkitBackdropFilter = 'none';
            panelBg.style.border = '1px solid rgba(255, 255, 255, 0.1)';
            panelBg.style.boxShadow = 'none';
        },
        'custom': (panelEl, panelBg, s) => {
            const hexToRgba = window.PCMC_UI.hexToRgba || ((h, a) => `rgba(0,0,0,${a})`);
            if (s.inheritPanelTheme) {
                panelBg.style.backgroundColor = 'rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-bg-opacity, 0.95))';
                panelBg.style.backdropFilter = 'blur(var(--pcmc-blur, 10px))';
                panelBg.style.webkitBackdropFilter = 'blur(var(--pcmc-blur, 10px))';
                panelBg.style.border = '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))';
            } else {
                const pColor = s.panelColor || '#232323';
                const pOpacity = s.panelOpacity !== undefined ? s.panelOpacity : 1.0;
                panelBg.style.backgroundColor = hexToRgba(pColor, pOpacity);

                if (s.panelIsGlass) {
                    const blurVal = s.panelBlur !== undefined ? s.panelBlur : 10;
                    panelBg.style.backdropFilter = `blur(${blurVal}px)`;
                    panelBg.style.webkitBackdropFilter = `blur(${blurVal}px)`;
                } else {
                    panelBg.style.backdropFilter = 'none';
                    panelBg.style.webkitBackdropFilter = 'none';
                }

                const bColor = s.borderColor || s.panelBorderColor || '#666666';
                const bOp = s.borderOpacity !== undefined ? s.borderOpacity : 1.0;
                const bWidth = s.borderWidth !== undefined ? s.borderWidth : 1;
                panelBg.style.border = `${bWidth}px solid ${hexToRgba(bColor, bOp)}`;
            }

            const shadowIntensity = s.shadowIntensity !== undefined ? s.shadowIntensity : 50;
            if (shadowIntensity > 0) {
                panelBg.style.boxShadow = `0 8px 32px rgba(0,0,0,${shadowIntensity / 100})`;
            } else {
                panelBg.style.boxShadow = 'none';
            }
        }
    };

    // ==========================================
    // 2. ИСПОЛНЕНИЕ ЭЛЕМЕНТОВ
    // ==========================================
    function executeItem(item, panelInstance) {
        if (!item) return;

        if (typeof item.action === 'function') {
            item.action(item, panelInstance);
            panelInstance?.emit('item-activate', { item });
            window.dispatchEvent(new CustomEvent('viewport:focus'));
            return;
        }

        if (_activateInterceptor && _activateInterceptor(item, panelInstance)) {
            panelInstance?.emit('item-activate', { item, handledBy: 'interceptor' });
            return;
        }

        if (item.isMarkov && window.WorkflowAnalytics && typeof window.WorkflowAnalytics.notifyRecommendationUsed === 'function') {
            window.WorkflowAnalytics.notifyRecommendationUsed({
                command: item.command,
                rank: item.rank,
                score: item.score
            });
        }

        if (window.PCMC_Commands && typeof window.PCMC_Commands.execute === 'function') {
            window.PCMC_Commands.execute(item.command, { presetName: item.preset });
        } else if (item.preset && window.CommandHub && typeof window.CommandHub.executePreset === 'function') {
            window.CommandHub.executePreset(item.command, item.preset);
        } else if (window.CommandHub && typeof window.CommandHub.executeCommand === 'function') {
            window.CommandHub.executeCommand(item.command);
        }

        panelInstance?.emit('item-activate', { item });
        window.dispatchEvent(new CustomEvent('viewport:focus'));
    }

    // ==========================================
    // 3. ВСПЛЫВАЮЩАЯ ПАНЕЛЬ ГРУПП (FLYOUT)
    // ==========================================
    function openGroupFlyout(anchorEl, groupItem, panelInstance) {
        const existing = document.getElementById('pcmc-group-flyout');
        if (existing) existing.remove();
        if (!anchorEl || !groupItem) return;

        const pData = panelInstance.getData();
        const style = pData.style || {};

        const flyout = document.createElement('div');
        flyout.id = 'pcmc-group-flyout';
        flyout._currentGroup = groupItem;

        const pEl = panelInstance.element;
        const panelBg = pEl ? pEl.querySelector('.custom-toolbar-panel-bg') : null;
        const styleSource = panelBg || pEl;

        if (styleSource) {
            flyout.style.backgroundColor = styleSource.style.backgroundColor || 'rgb(var(--neutral-800-rgb, 30 30 30) / 0.95)';
            flyout.style.backdropFilter = styleSource.style.backdropFilter || 'blur(10px)';
            flyout.style.webkitBackdropFilter = styleSource.style.webkitBackdropFilter || 'blur(10px)';
            flyout.style.border = styleSource.style.border || '1px solid rgb(var(--neutral-600) / 1)';
            flyout.style.borderRadius = styleSource.style.borderRadius || '6px';
            flyout.style.boxShadow = pEl.style.boxShadow || '0 4px 12px rgba(0, 0, 0, 0.5)';
        }

        flyout.style.position = 'absolute';
        flyout.style.zIndex = '100000';
        flyout.style.display = 'flex';
        flyout.style.flexWrap = 'wrap';
        if (groupItem.width) flyout.style.width = groupItem.width;

        const gap = style.gap !== undefined ? style.gap : 4;
        const padding = style.padding !== undefined ? style.padding : gap;
        flyout.style.gap = `${gap}px`;
        flyout.style.padding = `${padding}px`;

        const rect = anchorEl.getBoundingClientRect();
        flyout.style.left = `${rect.left}px`;
        flyout.style.top = `${rect.bottom + gap}px`;

        const renderFlyoutChildren = () => {
            flyout.innerHTML = '';
            (groupItem.children || []).forEach(childInfo => {
                const childBtn = renderItem(childInfo, panelInstance, groupItem.children);
                if (!pData.behavior?.isEditing) {
                    const isNonInteractiveLabel = childInfo.type === 'label' && (childInfo.clickable === false || !childInfo.command);
                    if (!isNonInteractiveLabel) {
                        childBtn.addEventListener('mouseup', (e) => {
                            e.stopPropagation();
                            executeItem(childInfo, panelInstance);
                            if (pData.behavior?.autoCloseGroups !== false) {
                                flyout.remove();
                            }
                        });
                    }
                }
                flyout.appendChild(childBtn);
            });

            if (pData.behavior?.isEditing) {
                const addBtn = document.createElement('div');
                const btnSize = style.btnSize || 32;
                addBtn.style.cssText = `width:${btnSize}px; height:${btnSize}px; border-radius:${style.btnRadius || 6}px; border:1px dashed white; background:rgba(255,255,255,0.05); color:white; font-size:20px; cursor:pointer; display:flex; align-items:center; justify-content:center; opacity:0.5;`;
                addBtn.innerHTML = '+';
                addBtn.title = (typeof t === 'function' ? t('lbl_add_command_to_group') : null) || 'Add command to group';
                addBtn.onclick = () => {
                    panelInstance.emit('add-request', { group: groupItem, targetArray: groupItem.children });
                };
                flyout.appendChild(addBtn);
            }
        };

        renderFlyoutChildren();
        document.body.appendChild(flyout);

        const closeFlyout = (e) => {
            if (!flyout.contains(e.target) && !anchorEl.contains(e.target)) {
                flyout.remove();
                document.removeEventListener('mousedown', closeFlyout);
            }
        };
        setTimeout(() => document.addEventListener('mousedown', closeFlyout), 10);
    }

    // ==========================================
    // 4. ВСТРОЕННЫЕ ТИПЫ ЭЛЕМЕНТОВ
    // ==========================================
    const _registeredItemTypes = new Map();

    function registerItemType(type, def) {
        _registeredItemTypes.set(type, def);
    }

    function clampShift(pos, size, limit, delta) {
        const maxPos = Math.max(0, limit - size);
        return Math.min(Math.max(pos + delta, 0), maxPos) - pos;
    }

    function findItemElement(panelEl, itemId) {
        const cells = panelEl?.querySelectorAll('.custom-toolbar-cell') || [];
        return Array.from(cells).find(cell => cell.dataset?.id === String(itemId)) || null;
    }

    /**
     * Shifts panel geometry after collapse/expand so the clicked label stays at its screen position
     * while remaining inside the viewport.
     */
    function keepLabelAnchored(panelInstance, itemId, beforeRect) {
        const panelEl = panelInstance.element;
        const afterEl = findItemElement(panelEl, itemId);
        if (!panelEl || !afterEl || !beforeRect) return;

        const afterRect = afterEl.getBoundingClientRect();
        const rawDx = Math.round(beforeRect.left - afterRect.left);
        const rawDy = Math.round(beforeRect.top - afterRect.top);
        if (rawDx === 0 && rawDy === 0) return;

        const panelRect = panelEl.getBoundingClientRect();
        const dx = clampShift(panelRect.left, panelRect.width, window.innerWidth, rawDx);
        const dy = clampShift(panelRect.top, panelRect.height, window.innerHeight, rawDy);
        if (dx === 0 && dy === 0) return;

        const baseDistX = panelInstance._distX ?? panelInstance._x ?? 0;
        const baseDistY = panelInstance._distY ?? panelInstance._y ?? 0;
        panelInstance._distX = baseDistX + (panelInstance._alignX === 'right' ? -dx : dx);
        panelInstance._distY = baseDistY + (panelInstance._alignY === 'bottom' ? -dy : dy);
        panelInstance.update();
        panelInstance._x = panelEl.offsetLeft;
        panelInstance._y = panelEl.offsetTop;
        window.PCMC_INTERNAL?.ToolbarInteract?.updateAllPanelsTransforms?.();
    }

    function bindLabelCollapse(btnEl, item, panelInstance, pData) {
        btnEl.style.pointerEvents = 'auto';
        btnEl.style.cursor = 'pointer';
        const tFn = (typeof t === 'function' ? t : (k) => window.PCMC_UI?.t?.(k));
        const ttExpand = (tFn ? tFn('lbl_double_click_expand_tip') : null) || 'Double-click to expand panel';
        const ttCollapse = (tFn ? tFn('lbl_double_click_collapse_tip') : null) || 'Double-click to collapse panel';
        btnEl.title = pData.behavior?.isCollapsed ? ttExpand : ttCollapse;
        btnEl.onmouseenter = () => { btnEl.style.opacity = '0.8'; };
        btnEl.onmouseleave = () => { btnEl.style.opacity = '1'; };
        btnEl.ondblclick = (e) => {
            e.stopPropagation();
            const beforeRect = btnEl.getBoundingClientRect();
            const newCollapsed = !pData.behavior?.isCollapsed;
            panelInstance._behavior.isCollapsed = newCollapsed;
            panelInstance._behavior.collapsedBy = newCollapsed ? item.id : null;
            panelInstance.rerender();
            keepLabelAnchored(panelInstance, item.id, beforeRect);
            panelInstance.emit('style-change', panelInstance.getData());
        };
    }

    function bindLabelCommand(btnEl, item, panelInstance, isRootList) {
        btnEl.title = formatCommandTitle(resolveCommandId(item.command), item.preset);
        // Group flyout children execute on mouseup (with auto-close), so only root labels bind click here.
        if (!isRootList) return;
        btnEl.addEventListener('click', () => {
            if (panelInstance.getData().behavior?.isEditing) return;
            const pEl = panelInstance.element;
            if (pEl && !panelInstance.getData().behavior?.isLocked && pEl._isDragMoved) return;
            executeItem(item, panelInstance);
        });
    }

    function findEdgeLabel(items) {
        if (!Array.isArray(items) || items.length === 0 || isTextOnlyPanel(items)) return null;
        return items.find((it, i, a) => it && it.type === 'label' && (i === 0 || i === a.length - 1)) || null;
    }

    /**
     * Whether a panel contains only text labels (no commands, groups, spacers or separators).
     * @param {object[]} items
     * @returns {boolean}
     */
    function isTextOnlyPanel(items) {
        return Array.isArray(items) && items.length > 0 && items.every(it => it && it.type === 'label');
    }

    /**
     * Whether `item` is the very first or very last element of `items`.
     * Text-only panels are excluded because their labels default to static text instead of collapse triggers.
     * @param {object[]} items
     * @param {object|string} item Label item or its id.
     * @returns {boolean}
     */
    function isEdgeLabel(items, item) {
        if (!Array.isArray(items) || items.length === 0 || isTextOnlyPanel(items)) return false;
        const targetId = typeof item === 'object' ? item?.id : item;
        const idx = items.findIndex(it => it && (it === item || it.id === targetId));
        return idx === 0 || idx === items.length - 1;
    }

    /** Configures collapse, non-clickable, or command execution behavior for a label item. */
    function setupLabelInteraction(btnEl, item, panelInstance, parentArray) {
        const pData = panelInstance.getData();
        if (pData.behavior?.isEditing) {
            if (item.command) btnEl.title = formatCommandTitle(resolveCommandId(item.command), item.preset);
            return;
        }
        const itemsList = parentArray || panelInstance._items || [];
        const isRootList = !parentArray || parentArray === panelInstance._items;
        const isEdge = isRootList && isEdgeLabel(itemsList, item);
        if (isEdge || (pData.behavior?.isCollapsed && item.id === pData.behavior?.collapsedBy)) {
            bindLabelCollapse(btnEl, item, panelInstance, pData);
            return;
        }
        const defaultClickable = !(isRootList && isTextOnlyPanel(itemsList));
        const isClickable = item.clickable !== undefined ? item.clickable : defaultClickable;
        if (!isClickable) {
            btnEl.classList.add('is-non-clickable');
            btnEl.style.pointerEvents = 'none';
            btnEl.style.cursor = 'default';
            return;
        }
        if (item.command) bindLabelCommand(btnEl, item, panelInstance, isRootList);
    }

    function renderItem(item, panelInstance, parentArray) {
        if (!item || !item.type) {
            if (item && item.children) item.type = 'group';
            else if (item && (item.command === 'spacer' || item.isSpacer)) item.type = 'spacer';
            else if (item && (item.command === 'separator' || item.isSeparator)) item.type = 'separator';
            else item.type = 'command';
        }

        const customRenderer = _registeredItemTypes.get(item.type);
        if (customRenderer && typeof customRenderer.render === 'function') {
            return customRenderer.render(item, panelInstance, parentArray);
        }

        const pData = panelInstance.getData();
        const style = pData.style || {};
        const isEditing = pData.behavior?.isEditing || false;
        const cell = style.btnSize || 32;
        const iconS = style.iconSize || 18;
        const btnRadius = style.btnRadius !== undefined ? style.btnRadius : 6;
        const mode = style.mode || _globalStylePreset;
        const hexToRgba = window.PCMC_UI.hexToRgba || ((h, a) => `rgba(0,0,0,${a})`);

        const btnEl = document.createElement('div');
        btnEl.className = 'custom-toolbar-cell';
        btnEl.dataset.id = item.id;
        btnEl._btnInfo = item;
        btnEl.style.width = `${cell}px`;
        btnEl.style.height = `${cell}px`;
        btnEl.style.borderRadius = `${btnRadius}px`;
        btnEl.style.position = 'relative';
        btnEl.style.zIndex = '2';

        // Базовые стили ячейки
        if (mode === 'custom') {
            const bColor = style.borderColor || '#666666';
            const bOp = style.borderOpacity !== undefined ? style.borderOpacity : 1.0;
            btnEl.style.borderColor = hexToRgba(bColor, bOp);

            if (style.inheritBtnTheme) {
                btnEl.style.backgroundColor = 'rgb(var(--neutral-700-rgb, var(--neutral-700)) / var(--pcmc-neutral-700-opacity, 1))';
                btnEl.style.borderColor = 'rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))';
            } else {
                const btnBg = style.btnBgColor || '#ffffff';
                const btnOp = style.btnBgOpacity !== undefined ? style.btnBgOpacity : 0.0;
                btnEl.style.backgroundColor = hexToRgba(btnBg, btnOp);
                if (style.btnIsGlass) {
                    const blur = style.btnBlur !== undefined ? style.btnBlur : 10;
                    btnEl.style.backdropFilter = `blur(${blur}px)`;
                    btnEl.style.webkitBackdropFilter = `blur(${blur}px)`;
                }
            }
        } else if (mode === 'ghost') {
            btnEl.style.backgroundColor = 'transparent';
            btnEl.style.borderColor = 'rgba(255, 255, 255, 0.2)';
        } else if (mode === 'native-glass') {
            if (style.hideBtnBgInNative) {
                btnEl.style.backgroundColor = 'transparent';
                btnEl.style.borderColor = 'transparent';
            } else {
                btnEl.style.backgroundColor = 'rgb(var(--neutral-700-rgb, var(--neutral-700)) / var(--pcmc-neutral-700-opacity, 1))';
                btnEl.style.borderColor = 'rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))';
            }
        } else if (mode === 'solid-dark') {
            btnEl.style.backgroundColor = 'rgb(20, 20, 20)';
            btnEl.style.borderColor = 'transparent';
        }

        // Рендер по типу
        if (item.type === 'spacer') {
            btnEl.classList.add('spacer-cell');
            if (isEditing) {
                btnEl.innerHTML = `<div style="opacity:0.3; width:100%; height:100%; border:1px dashed white; border-radius:${btnRadius}px; display:flex; align-items:center; justify-content:center; font-size:10px;">[ ]</div>`;
            } else {
                btnEl.style.opacity = '0';
                btnEl.style.pointerEvents = 'none';
            }
            btnEl.style.backgroundColor = 'transparent';
            btnEl.style.borderColor = 'transparent';
        } else if (item.type === 'separator') {
            btnEl.classList.add('separator-cell');
            const gap = style.gap !== undefined ? style.gap : 4;
            const isHorizontal = item.orientation?.startsWith('horizontal');

            if (isHorizontal) {
                btnEl.style.position = isEditing ? 'relative' : 'absolute';
                btnEl.style.width = isEditing ? `${cell}px` : '0px';
                btnEl.style.height = isEditing ? '16px' : '0px';
                btnEl.style.border = 'none';
                btnEl.style.backgroundColor = 'transparent';
                btnEl.style.zIndex = '10';
            } else {
                btnEl.style.position = 'relative';
                btnEl.style.width = isEditing ? '16px' : '0px';
                btnEl.style.height = `${cell}px`;
                btnEl.style.marginLeft = isEditing ? '0px' : `-${gap / 2}px`;
                btnEl.style.marginRight = isEditing ? '0px' : `-${gap / 2}px`;
                btnEl.style.backgroundColor = 'transparent';
                btnEl.style.border = 'none';
                btnEl.style.zIndex = '5';
            }

            btnEl.style.display = 'flex';
            btnEl.style.alignItems = 'center';
            btnEl.style.justifyContent = 'center';

            const sepArea = document.createElement('div');
            if (isHorizontal) {
                sepArea.style.cssText = `position:absolute; width:${cell}px; height:${isEditing ? '16px' : '8px'}; display:flex; align-items:center; justify-content:center; left:0; top:0; transform:translateY(-50%);`;
            } else {
                sepArea.style.cssText = `position:absolute; width:${isEditing ? '16px' : '8px'}; height:100%; top:0; left:50%; transform:translateX(-50%); display:flex; align-items:center; justify-content:center;`;
            }

            const sepLen = style.sepLength !== undefined ? style.sepLength : 80;
            const sepThick = style.sepThickness !== undefined ? style.sepThickness : 2;
            const sepHex = style.sepColor || '#808080';
            const sepOp = style.sepOpacity !== undefined ? style.sepOpacity : 0.5;
            const sepRgba = hexToRgba(sepHex, sepOp);

            const line = document.createElement('div');
            if (isHorizontal) {
                line.style.cssText = `width:${cell * (sepLen / 100)}px; height:${sepThick}px; background-color:${sepRgba}; border-radius:${Math.max(1, sepThick / 2)}px; transition:background-color 0.2s;`;
            } else {
                line.style.cssText = `width:${sepThick}px; height:${cell * (sepLen / 100)}px; background-color:${sepRgba}; border-radius:${Math.max(1, sepThick / 2)}px; transition:background-color 0.2s;`;
            }

            sepArea.appendChild(line);
            btnEl.appendChild(sepArea);

            if (isEditing) {
                sepArea.style.cursor = 'grab';
                sepArea.onmouseenter = () => {
                    sepArea.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
                    line.style.backgroundColor = 'rgb(var(--accent-500))';
                };
                sepArea.onmouseleave = () => {
                    sepArea.style.backgroundColor = 'transparent';
                    line.style.backgroundColor = sepRgba;
                };
            } else {
                btnEl.style.pointerEvents = 'none';
                sepArea.style.pointerEvents = 'none';
            }
        } else if (item.type === 'label') {
            btnEl.classList.add('label-cell');
            const textSpan = document.createElement('span');
            textSpan.style.fontFamily = 'Inter, sans-serif';
            textSpan.style.fontSize = '12px';
            textSpan.style.fontWeight = '600';
            textSpan.style.color = (mode === 'custom' && !style.inheritIconTheme) ? hexToRgba(style.iconColor || '#ffffff', style.iconOpacity !== undefined ? style.iconOpacity : 1.0) : 'rgba(255, 255, 255, 0.9)';
            textSpan.style.whiteSpace = 'nowrap';
            textSpan.textContent = item.text || (typeof t === 'function' ? t('lbl_text') : null) || 'Text';

            textSpan.style.position = 'absolute';
            textSpan.style.visibility = 'hidden';
            document.body.appendChild(textSpan);
            const textWidth = textSpan.getBoundingClientRect().width + 16;
            document.body.removeChild(textSpan);
            textSpan.style.position = '';
            textSpan.style.visibility = '';

            btnEl.appendChild(textSpan);

            const gap = style.gap !== undefined ? style.gap : 4;
            const cellFull = cell + gap;
            let spanCells = Math.ceil((textWidth - cell) / cellFull) + 1;
            if (spanCells < 1) spanCells = 1;
            if (textWidth <= cell) spanCells = 1;

            btnEl.style.width = `${spanCells * cell + (spanCells - 1) * gap}px`;
            btnEl.style.display = 'flex';
            btnEl.style.alignItems = 'center';
            btnEl.style.justifyContent = 'center';

            setupLabelInteraction(btnEl, item, panelInstance, parentArray);
        } else if (item.type === 'group') {
            btnEl.classList.add('group-cell');
            const firstCmd = item.children && item.children.length > 0 ? item.children[0] : null;

            if (firstCmd) {
                const proxyEl = renderItem(firstCmd, panelInstance, item.children);
                btnEl.style.cssText += proxyEl.style.cssText;
                btnEl.innerHTML = proxyEl.innerHTML;
                btnEl.title = `[${(typeof t === 'function' ? t('lbl_group') : null) || 'Group'}] ${proxyEl.title || ''}`;
            } else {
                // Inline SVG fallback: no emoji in PCMC UI.
                const folderIcon = (window.PCMC_IconManager && window.PCMC_IconManager.getIcon('folder.svg', pData.owner)) || FOLDER_SVG;
                btnEl.innerHTML = `<div style="display:flex; align-items:center; justify-content:center; opacity:0.3; width:100%; height:100%;">${folderIcon}</div>`;
            }

            const triangle = document.createElement('div');
            triangle.style.cssText = 'position:absolute; right:2px; bottom:2px; width:0; height:0; border-left:4px solid transparent; border-bottom:4px solid white; opacity:0.7; pointer-events:none; z-index:10;';
            btnEl.appendChild(triangle);

            let pressTimer;
            if (!isEditing) {
                btnEl.addEventListener('mousedown', () => {
                    pressTimer = setTimeout(() => {
                        pressTimer = null;
                        openGroupFlyout(btnEl, item, panelInstance);
                        document.dispatchEvent(new MouseEvent('mouseup'));
                    }, 400);
                });
                btnEl.addEventListener('mouseup', () => {
                    if (pressTimer) {
                        clearTimeout(pressTimer);
                        pressTimer = null;
                        if (firstCmd) executeItem(firstCmd, panelInstance);
                    }
                });
                btnEl.addEventListener('mouseleave', () => {
                    if (pressTimer) {
                        clearTimeout(pressTimer);
                        pressTimer = null;
                    }
                });
            } else {
                btnEl.addEventListener('click', () => {
                    if (!btnEl._isDragMoved) openGroupFlyout(btnEl, item, panelInstance);
                });
            }
        } else {
            // Обычная команда ('command')
            const rawCommand = item.command || '';
            const fullCommandId = (window.PCMC_Commands && typeof window.PCMC_Commands.resolveCommandId === 'function')
                ? window.PCMC_Commands.resolveCommandId(rawCommand)
                : rawCommand;
            const isMacro = fullCommandId.startsWith('command:macro:') || fullCommandId.startsWith('macro:') || fullCommandId.toUpperCase().startsWith('MACRO');

            if (isMacro) {
                const hue = hashCode(fullCommandId) % 360;
                btnEl.style.backgroundColor = `hsla(${hue}, 30%, 25%, var(--pcmc-neutral-700-opacity, 1))`;
                btnEl.style.borderColor = 'rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))';
            }

            const iconWrap = document.createElement('div');
            iconWrap.style.cssText = isMacro
                ? 'width:100%; height:100%; display:flex; align-items:center; justify-content:center; pointer-events:none;'
                : `width:${iconS}px; height:${iconS}px; display:flex; align-items:center; justify-content:center; pointer-events:none;`;
            const iconContent = window.PCMC_UI.renderCommandIcon
                ? window.PCMC_UI.renderCommandIcon(fullCommandId, pData.owner)
                : (window.PCMC_IconManager ? window.PCMC_IconManager.getCommandIcon(fullCommandId, pData.owner) : fullCommandId.substring(0, 2).toUpperCase());

            iconWrap.innerHTML = iconContent || fullCommandId.substring(0, 2).toUpperCase();

            let iconColorStr = (mode === 'custom' && !style.inheritIconTheme)
                ? hexToRgba(style.iconColor || '#ffffff', style.iconOpacity !== undefined ? style.iconOpacity : 1.0)
                : 'rgb(var(--neutral-300))';

            const mask = iconWrap.querySelector('.pcmc-icon-mask');
            if (mask) {
                mask.style.width = '100%';
                mask.style.height = '100%';
                mask.style.backgroundColor = iconColorStr;
            }
            const svg = iconWrap.querySelector('svg');
            if (svg) {
                svg.style.width = '100%';
                svg.style.height = '100%';
                svg.style.color = iconColorStr;
            }

            btnEl.appendChild(iconWrap);

            const niceName = formatCommandName(fullCommandId);
            if (item.preset) {
                const hue = hashCode(item.preset) % 360;
                btnEl.style.borderColor = `hsl(${hue}, 80%, 60%)`;

                const badge = document.createElement('div');
                const presetClean = String(item.preset).trim();
                const fontSize = presetClean.length > 3 ? '6.5px' : '7.5px';
                badge.style.cssText = `position:absolute; top:-4px; right:-4px; background:hsl(${hue}, 80%, 40%); color:white; font-size:${fontSize}; font-weight:bold; padding:1px 3px; border-radius:4px; box-shadow:0 1px 3px rgba(0,0,0,0.5); pointer-events:none; z-index:10; white-space:nowrap;`;
                badge.textContent = presetClean.substring(0, 6).toUpperCase();
                btnEl.appendChild(badge);

                let nicePreset = presetClean.toLowerCase();
                nicePreset = nicePreset.charAt(0).toUpperCase() + nicePreset.slice(1);
                btnEl.title = `[${nicePreset}] ${niceName}`;
            } else {
                btnEl.title = niceName;
            }

            if (!isEditing) {
                btnEl.addEventListener('click', () => {
                    if (panelInstance.getData().behavior?.isEditing) return;
                    const pEl = panelInstance.element;
                    if (pEl && !panelInstance.getData().behavior?.isLocked && pEl._isDragMoved) return;
                    executeItem(item, panelInstance);
                });
            }
        }
        
        const isPanelCollapsed = pData.behavior?.isCollapsed && !isEditing;
        let activeCollapsedId = pData.behavior?.collapsedBy;
        if (isPanelCollapsed && !activeCollapsedId) {
            const allItems = parentArray || panelInstance._items || [];
            const edgeLabel = findEdgeLabel(allItems);
            if (edgeLabel) {
                activeCollapsedId = edgeLabel.id;
                panelInstance._behavior.collapsedBy = edgeLabel.id;
            }
        }
        if (isPanelCollapsed && item.id !== activeCollapsedId) {
            btnEl.style.display = 'none';
        }

        // Режим редактирования: крестик удаления и DnD
        if (isEditing) {
            const removeIcon = document.createElement('div');
            removeIcon.className = 'cell-remove-icon';
            removeIcon.innerHTML = '×';
            removeIcon.title = (typeof t === 'function' ? t('lbl_remove_btn') : null) || 'Remove';
            removeIcon.addEventListener('mousedown', (e) => {
                e.stopPropagation();
            });
            removeIcon.addEventListener('click', (e) => {
                e.stopPropagation();
                panelInstance.removeItem(item.id);
            });
            btnEl.appendChild(removeIcon);

            btnEl.addEventListener('dblclick', (e) => {
                e.stopPropagation();
                panelInstance.emit('item-dblclick', { item, element: btnEl });
            });

            const interact = (typeof PCMC_INTERNAL !== 'undefined' && PCMC_INTERNAL.ToolbarInteract) || window.PCMC_INTERNAL?.ToolbarInteract;
            if (interact?.setupItemDnD) {
                interact.setupItemDnD(btnEl, item, panelInstance, parentArray || panelInstance._items);
            }
        }

        return btnEl;
    }

    // ==========================================
    // 4.5. МОДУЛЬ ОРИЕНТАЦИИ И ГЕОМЕТРИИ (TOOLBAR LAYOUT RESOLVER)
    // ==========================================
    const ToolbarLayoutResolver = {
        resolve: function(panelInstance) {
            const pData = panelInstance.getData();
            const style = pData.style || {};
            const behavior = pData.behavior || {};
            const isCollapsed = behavior.isCollapsed && !behavior.isEditing;

            const cell = style.btnSize || 32;
            const gap = style.gap !== undefined ? style.gap : 4;
            const padding = style.padding !== undefined ? style.padding : gap;
            const fullCell = cell + gap;

            if (isCollapsed) {
                const allItems = panelInstance._items || [];
                const activeId = behavior.collapsedBy || findEdgeLabel(allItems)?.id;
                const collapsedItem = allItems.find(it => it.id === activeId);

                let itemWidth = cell;
                let spanCells = 1;
                if (collapsedItem && collapsedItem.type === 'label') {
                    const textSpan = document.createElement('span');
                    textSpan.style.fontFamily = 'Inter, sans-serif';
                    textSpan.style.fontSize = '12px';
                    textSpan.style.fontWeight = '600';
                    textSpan.style.whiteSpace = 'nowrap';
                    textSpan.style.position = 'absolute';
                    textSpan.style.visibility = 'hidden';
                    textSpan.textContent = collapsedItem.text || (typeof t === 'function' ? t('lbl_text') : null) || 'Text';
                    document.body.appendChild(textSpan);
                    const textWidth = textSpan.getBoundingClientRect().width + 16;
                    document.body.removeChild(textSpan);
                    const cellFull = cell + gap;
                    spanCells = Math.ceil((textWidth - cell) / cellFull) + 1;
                    if (spanCells < 1) spanCells = 1;
                    if (textWidth <= cell) spanCells = 1;
                    itemWidth = spanCells * cell + (spanCells - 1) * gap;
                }

                const calculatedWidth = itemWidth + padding * 2;
                const calculatedHeight = cell + padding * 2;
                return {
                    orientation: style.orientation === 'vertical' ? 'vertical' : 'horizontal',
                    cols: spanCells,
                    rows: 1,
                    width: calculatedWidth,
                    height: calculatedHeight,
                    isAutoWidth: true
                };
            }

            const items = panelInstance._items || [];
            const totalItems = Math.max(1, items.length);

            const explicitOrientation = style.orientation || pData.orientation || panelInstance._orientation; // 'horizontal', 'vertical', 'auto'

            let cols = 1;
            let isAutoWidth = false;

            // ПРИОРИТЕТ 1: Явная ширина панели (из сохранения или ресайзера) ВСЕГДА первична
            if (pData.width && pData.width > 0) {
                const spaceForCols = pData.width - padding * 2 + gap;
                cols = Math.max(1, Math.round(spaceForCols / fullCell));
            } else if (explicitOrientation === 'vertical' || behavior.attachSidebar === 'left' || behavior.attachSidebar === 'right') {
                cols = 1;
            } else {
                // По умолчанию (horizontal / auto без явной ширины) - строка в 1 ряд
                cols = totalItems;
                isAutoWidth = true;
            }

            const rows = Math.ceil(totalItems / cols);

            let orientation = 'horizontal';
            if (explicitOrientation === 'vertical') {
                orientation = 'vertical';
            } else if (explicitOrientation === 'horizontal') {
                orientation = 'horizontal';
            } else if (behavior.attachSidebar === 'left' || behavior.attachSidebar === 'right') {
                orientation = 'vertical';
            } else {
                orientation = (rows > cols) ? 'vertical' : 'horizontal';
            }

            const calculatedWidth = cols * fullCell - gap + padding * 2;
            const calculatedHeight = rows * fullCell - gap + padding * 2;

            return {
                orientation,
                cols,
                rows,
                width: calculatedWidth,
                height: calculatedHeight,
                isAutoWidth
            };
        }
    };

    // ==========================================
    // 5. МОДЕЛЬ ПАНЕЛИ (PANEL INSTANCE)
    // ==========================================
    class PanelInstance {
        constructor(config) {
            this.id = config.id || `panel-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
            this.owner = config.owner || 'default';
            this.name = config.name || 'Toolbar';
            this.persist = config.persist !== undefined ? config.persist : true;

            this._x = config.x || 0;
            this._y = config.y || 0;
            this._width = config.width || config.geometry?.width || 0;
            this._alignX = config.alignX || 'left';
            this._alignY = config.alignY || 'top';
            this._distX = config.distX !== undefined ? config.distX : this._x;
            this._distY = config.distY !== undefined ? config.distY : this._y;
            this._items = Array.isArray(config.items) ? config.items : (Array.isArray(config.buttons) ? config.buttons : []);

            const flatStyle = {};
            if (config.orientation !== undefined) flatStyle.orientation = config.orientation;
            if (config.styleMode !== undefined) flatStyle.mode = config.styleMode;
            if (config.btnSize !== undefined) flatStyle.btnSize = config.btnSize;
            if (config.iconSize !== undefined) flatStyle.iconSize = config.iconSize;
            if (config.gap !== undefined) flatStyle.gap = config.gap;
            if (config.padding !== undefined) flatStyle.padding = config.padding;
            if (config.btnRadius !== undefined) flatStyle.btnRadius = config.btnRadius;
            if (config.panelRadius !== undefined) flatStyle.panelRadius = config.panelRadius;
            if (config.borderColor !== undefined) flatStyle.borderColor = config.borderColor;
            if (config.borderOpacity !== undefined) flatStyle.borderOpacity = config.borderOpacity;
            if (config.borderWidth !== undefined) flatStyle.borderWidth = config.borderWidth;
            if (config.panelColor !== undefined) flatStyle.panelColor = config.panelColor;
            if (config.panelOpacity !== undefined) flatStyle.panelOpacity = config.panelOpacity;
            if (config.shadowIntensity !== undefined) flatStyle.shadowIntensity = config.shadowIntensity;

            this._style = Object.assign({
                mode: 'native-glass',
                btnSize: 32,
                iconSize: 20,
                gap: 4,
                padding: 4,
                btnRadius: 6,
                panelRadius: 6,
                orientation: config.orientation || config.style?.orientation || 'auto'
            }, flatStyle, config.style || {});

            const flatBehavior = {};
            if (config.isLocked !== undefined) flatBehavior.isLocked = !!config.isLocked;
            if (config.isHidden !== undefined) flatBehavior.isHidden = !!config.isHidden;
            if (config.isEditing !== undefined) flatBehavior.isEditing = !!config.isEditing;
            if (config.autoCloseGroups !== undefined) flatBehavior.autoCloseGroups = !!config.autoCloseGroups;
            if (config.attachSidebar !== undefined) flatBehavior.attachSidebar = config.attachSidebar;
            if (config.baseSidebarOffset !== undefined) flatBehavior.baseSidebarOffset = config.baseSidebarOffset;
            if (config.baseParentX !== undefined) flatBehavior.baseParentX = config.baseParentX;
            if (config.baseParentY !== undefined) flatBehavior.baseParentY = config.baseParentY;
            if (config.isCollapsed !== undefined) flatBehavior.isCollapsed = !!config.isCollapsed;
            if (config.collapsedBy !== undefined) flatBehavior.collapsedBy = config.collapsedBy;

            this._behavior = Object.assign({
                isLocked: false,
                isHidden: false,
                isEditing: false,
                autoCloseGroups: true,
                attachSidebar: 'none',
                isCollapsed: false,
                collapsedBy: null
            }, flatBehavior, config.behavior || {});
            if (config.isCollapsed !== undefined) this._behavior.isCollapsed = !!config.isCollapsed;
            if (config.collapsedBy !== undefined) this._behavior.collapsedBy = config.collapsedBy;

            this._listeners = new Map();

            // Создание DOM
            this._initDOM();
            this.rerender();
        }

        _initDOM() {
            // A leftover element (core hot reload) still carries the old drag/resize listeners, so it is rebuilt.
            document.getElementById(`custom-panel-${this.id}`)?.remove();
            const el = this._createElement();
            this.element = el;

            const interact = (typeof PCMC_INTERNAL !== 'undefined' && PCMC_INTERNAL.ToolbarInteract) || window.PCMC_INTERNAL?.ToolbarInteract;
            if (interact) {
                interact.setupPanelDraggable(el, this);
                interact.setupResizer(el, this);
            }
        }

        _createElement() {
            const el = document.createElement('div');
            el.id = `custom-panel-${this.id}`;
            el.className = 'custom-toolbar-panel';
            const part = (className) => {
                const child = document.createElement('div');
                child.className = className;
                el.appendChild(child);
                return child;
            };
            part('custom-toolbar-panel-bg');
            part('custom-toolbar-grid');
            part('custom-toolbar-resizer').style.display = 'none';
            (document.querySelector('main') || document.body).appendChild(el);
            return el;
        }

        _applyGeometry(geom) {
            if (geom.alignX) this._alignX = geom.alignX;
            if (geom.alignY) this._alignY = geom.alignY;
            if (geom.distX !== undefined) this._distX = geom.distX;
            if (geom.distY !== undefined) this._distY = geom.distY;
            if (geom.x !== undefined) this._x = geom.x;
            if (geom.y !== undefined) this._y = geom.y;
            if (geom.width !== undefined) this._width = geom.width;
            this.update();
        }

        _applyWidth(w) {
            this._width = w;
            this.update();
        }

        on(event, handler) {
            if (!this._listeners.has(event)) this._listeners.set(event, []);
            this._listeners.get(event).push(handler);
            return () => this.off(event, handler);
        }

        off(event, handler) {
            if (!this._listeners.has(event)) return;
            const arr = this._listeners.get(event);
            const idx = arr.indexOf(handler);
            if (idx !== -1) arr.splice(idx, 1);
        }

        emit(event, ...args) {
            const arr = this._listeners.get(event);
            if (arr) {
                arr.forEach(fn => {
                    try { fn(...args); } catch (e) { console.error(`[PCMC_Toolbars] Event error (${event}):`, e); }
                });
            }
        }

        setItems(items) {
            this._items = Array.isArray(items) ? items : [];
            this.rerender();
            this.emit('style-change', this.getData());
        }

        removeItem(itemId) {
            const idx = this._items.findIndex(it => it.id === itemId);
            if (idx !== -1) {
                const removed = this._items.splice(idx, 1)[0];
                this.rerender();
                this.emit('item-remove', { item: removed, index: idx });
                return true;
            }
            // Проверяем группы
            for (const group of this._items) {
                if (group.type === 'group' && group.children) {
                    const cIdx = group.children.findIndex(c => c.id === itemId);
                    if (cIdx !== -1) {
                        const removed = group.children.splice(cIdx, 1)[0];
                        this.rerender();
                        this.emit('item-remove', { item: removed, group, index: cIdx });
                        return true;
                    }
                }
            }
            return false;
        }

        setStyle(styleConfig) {
            if (styleConfig.styleMode && !styleConfig.mode) {
                styleConfig.mode = styleConfig.styleMode;
            }
            Object.assign(this._style, styleConfig);
            this.update();
            this.emit('style-change', this.getData());
        }

        setEditing(bool) {
            this._behavior.isEditing = !!bool;
            this.rerender();
            this.emit('edit-mode-changed', this._behavior.isEditing);
        }

        setHidden(bool) {
            this._behavior.isHidden = !!bool;
            this.update();
            this.emit('visibility-changed', this._behavior.isHidden);
        }

        show() {
            this.setHidden(false);
        }

        hide() {
            this.setHidden(true);
        }

        update() {
            if (!this.element) return;
            const el = this.element;
            const bg = el.querySelector('.custom-toolbar-panel-bg');
            const grid = el.querySelector('.custom-toolbar-grid');
            const resizer = el.querySelector('.custom-toolbar-resizer');

            if (this._behavior.isHidden && !this._behavior.isEditing) {
                el.style.display = 'none';
                return;
            }
            el.style.display = '';

            // Позиционирование
            if (this._alignX === 'right') {
                el.style.right = `${this._distX}px`;
                el.style.left = 'auto';
            } else if (this._alignX === 'center') {
                el.style.left = `calc(50% + ${this._distX}px)`;
                el.style.right = 'auto';
            } else {
                el.style.left = `${this._distX}px`;
                el.style.right = 'auto';
            }

            if (this._alignY === 'bottom') {
                el.style.bottom = `${this._distY}px`;
                el.style.top = 'auto';
            } else if (this._alignY === 'center') {
                el.style.top = `calc(50% + ${this._distY}px)`;
                el.style.bottom = 'auto';
            } else {
                el.style.top = `${this._distY}px`;
                el.style.bottom = 'auto';
            }

            const cell = this._style.btnSize || 32;
            const gap = this._style.gap !== undefined ? this._style.gap : 4;
            const padding = this._style.padding !== undefined ? this._style.padding : gap;

            // Геометрия и ориентация через изолированный модуль ToolbarLayoutResolver
            const layout = ToolbarLayoutResolver.resolve(this);
            this._resolvedLayout = layout;

            el.classList.toggle('is-horizontal', layout.orientation === 'horizontal');
            el.classList.toggle('is-vertical', layout.orientation === 'vertical');

            el.style.boxSizing = 'content-box';
            el.style.width = `${layout.width}px`;
            el.style.height = 'auto';

            if (grid) {
                grid.style.padding = `${padding}px`;
                grid.style.gap = layout.cols === 1 ? `${gap}px 0px` : `${gap}px`;
            }

            // Применение стиля
            const mode = this._style.mode || _globalStylePreset;
            const presetFn = STYLE_PRESETS[mode] || STYLE_PRESETS['native-glass'];
            if (bg) presetFn(el, bg, this._style);

            const pRadius = this._style.panelRadius !== undefined ? this._style.panelRadius : 6;
            el.style.borderRadius = `${pRadius}px`;
            if (bg) bg.style.borderRadius = `${pRadius}px`;

            if (resizer) {
                resizer.style.display = this._behavior.isEditing ? 'block' : 'none';
            }
            el.classList.toggle('is-editing', !!this._behavior.isEditing);
            el.classList.toggle('is-collapsed', !!(this._behavior.isCollapsed && !this._behavior.isEditing));
        }

        rerender() {
            if (!this.element) return;
            const grid = this.element.querySelector('.custom-toolbar-grid');
            if (!grid) return;

            grid.innerHTML = '';
            const renderedCells = [];
            (this._items || []).forEach(item => {
                const itemEl = renderItem(item, this, this._items);
                grid.appendChild(itemEl);
                renderedCells.push({ info: item, el: itemEl });
            });

            this.update();

            // Post-render layout pass: group underlays & horizontal separators positioning
            if (this._layoutRaf) cancelAnimationFrame(this._layoutRaf);
            this._layoutRaf = requestAnimationFrame(() => {
                this._layoutRaf = null;
                if (!this.element) return;
                const currentGrid = this.element.querySelector('.custom-toolbar-grid');
                if (!currentGrid) return;

                currentGrid.querySelectorAll('.custom-toolbar-group-underlay').forEach(u => u.remove());

                const pData = this.getData();
                const isPanelCollapsed = this._behavior.isCollapsed && !this._behavior.isEditing;
                const style = pData.style || {};
                const gap = style.gap !== undefined ? style.gap : 4;
                const btnRadius = style.btnRadius !== undefined ? style.btnRadius : 6;
                const hexToRgba = window.PCMC_UI?.hexToRgba || ((h, a) => `rgba(0,0,0,${a})`);

                // 1. Group underlays
                if (!isPanelCollapsed) {
                    const groupsMap = new Map();
                    renderedCells.forEach(item => {
                        if (item.info && item.info.groupId) {
                            const gId = item.info.groupId;
                            if (!groupsMap.has(gId)) groupsMap.set(gId, []);
                            groupsMap.get(gId).push(item);
                        }
                    });

                    groupsMap.forEach((items, gId) => {
                        const rowsMap = new Map();
                        items.forEach(item => {
                            const top = item.el.offsetTop;
                            if (!rowsMap.has(top)) rowsMap.set(top, []);
                            rowsMap.get(top).push(item);
                        });

                        const segments = [];
                        rowsMap.forEach((rowItems, top) => {
                            const minLeft = Math.min(...rowItems.map(item => item.el.offsetLeft));
                            const maxRight = Math.max(...rowItems.map(item => item.el.offsetLeft + item.el.offsetWidth));
                            const minTop = Math.min(...rowItems.map(item => item.el.offsetTop));
                            const maxBottom = Math.max(...rowItems.map(item => item.el.offsetTop + item.el.offsetHeight));
                            segments.push({ left: minLeft, right: maxRight, top: minTop, bottom: maxBottom, rowItems });
                        });

                        segments.sort((a, b) => a.top - b.top);

                        const mergedSegments = [];
                        const verticalGapThreshold = gap + 5;
                        segments.forEach(seg => {
                            if (mergedSegments.length === 0) {
                                mergedSegments.push(seg);
                            } else {
                                const last = mergedSegments[mergedSegments.length - 1];
                                const horizontalMatch = Math.abs(last.left - seg.left) < 1 && Math.abs(last.right - seg.right) < 1;
                                const verticalAdjacent = (seg.top - last.bottom) <= verticalGapThreshold;
                                if (horizontalMatch && verticalAdjacent) {
                                    last.bottom = seg.bottom;
                                    last.rowItems = last.rowItems.concat(seg.rowItems);
                                } else {
                                    mergedSegments.push(seg);
                                }
                            }
                        });

                        mergedSegments.forEach(seg => {
                            const underlay = document.createElement('div');
                            underlay.className = 'custom-toolbar-group-underlay';
                            const firstBtn = seg.rowItems[0]?.info || {};
                            const gBg = firstBtn.groupBg || '#2a2a2a';
                            const gOpacity = firstBtn.groupBgOpacity !== undefined ? firstBtn.groupBgOpacity : 0.3;
                            const gBlur = firstBtn.groupBlur !== undefined ? Math.max(0, firstBtn.groupBlur) : 0;

                            underlay.style.position = 'absolute';
                            const margin = 2;
                            underlay.style.left = `${seg.left - margin}px`;
                            underlay.style.top = `${seg.top}px`;
                            underlay.style.width = `${(seg.right - seg.left) + margin * 2}px`;
                            underlay.style.height = `${seg.bottom - seg.top}px`;
                            underlay.style.zIndex = '1';
                            underlay.style.backgroundColor = hexToRgba(gBg, gOpacity);
                            if (gBlur > 0) {
                                underlay.style.backdropFilter = `blur(${gBlur}px)`;
                                underlay.style.webkitBackdropFilter = `blur(${gBlur}px)`;
                            } else {
                                underlay.style.backdropFilter = 'none';
                                underlay.style.webkitBackdropFilter = 'none';
                            }
                            underlay.style.borderRadius = `${btnRadius}px`;
                            underlay.style.boxShadow = 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)';
                            underlay.style.pointerEvents = 'none';
                            currentGrid.appendChild(underlay);
                        });
                    });
                }

                // 2. Position horizontal separators
                renderedCells.forEach((item, idx) => {
                    if (item.info?.type === 'separator' && item.info.orientation?.startsWith('horizontal')) {
                        let targetEl = null;
                        if (item.info.orientation === 'horizontal-bottom') {
                            for (let i = idx - 1; i >= 0; i--) {
                                if (renderedCells[i].info?.type !== 'separator' || !renderedCells[i].info.orientation?.startsWith('horizontal')) {
                                    targetEl = renderedCells[i].el;
                                    break;
                                }
                            }
                        } else {
                            for (let i = idx + 1; i < renderedCells.length; i++) {
                                if (renderedCells[i].info?.type !== 'separator' || !renderedCells[i].info.orientation?.startsWith('horizontal')) {
                                    targetEl = renderedCells[i].el;
                                    break;
                                }
                            }
                        }
                        if (targetEl) {
                            item.el.style.left = `${targetEl.offsetLeft}px`;
                            if (item.info.orientation === 'horizontal-bottom') {
                                item.el.style.top = `${targetEl.offsetTop + targetEl.offsetHeight}px`;
                            } else {
                                item.el.style.top = `${targetEl.offsetTop}px`;
                            }
                        }
                    }
                });
            });
        }

        destroy() {
            if (this._layoutRaf) {
                cancelAnimationFrame(this._layoutRaf);
                this._layoutRaf = null;
            }
            if (this.element) {
                this.element.remove();
                this.element = null;
            }
            _panels.delete(this.id);
            this._listeners.clear();
        }

        getData() {
            return {
                id: this.id,
                owner: this.owner,
                name: this.name,
                persist: this.persist,
                x: this._x,
                y: this._y,
                width: this._width,
                alignX: this._alignX,
                alignY: this._alignY,
                distX: this._distX,
                distY: this._distY,
                items: (this._items || []).map(it => ({ ...it })),
                buttons: (this._items || []).map(it => ({ ...it })), // backward-compat
                style: Object.assign({}, this._style),
                behavior: Object.assign({}, this._behavior),
                // backward-compat flat fields
                btnSize: this._style.btnSize,
                iconSize: this._style.iconSize,
                gap: this._style.gap,
                padding: this._style.padding,
                styleMode: this._style.mode,
                isEditing: this._behavior.isEditing,
                isLocked: this._behavior.isLocked,
                isHidden: this._behavior.isHidden,
                isCollapsed: this._behavior.isCollapsed,
                collapsedBy: this._behavior.collapsedBy,
                attachSidebar: this._behavior.attachSidebar,
                baseSidebarOffset: this._behavior.baseSidebarOffset,
                baseParentX: this._behavior.baseParentX,
                baseParentY: this._behavior.baseParentY,
                orientation: this._style.orientation || this._resolvedLayout?.orientation || 'horizontal'
            };
        }
    }

    // ==========================================
    // 6. ПУБЛИЧНЫЙ API ДВИЖКА (PCMC_UI.Toolbars)
    // ==========================================
    const ToolbarsEngine = {
        createPanel: function(config) {
            if (!config) return null;
            // Re-creating an id (mod hot reload) must replace the old instance, not stack a second one on its element.
            if (config.id && _panels.has(config.id)) _panels.get(config.id).destroy();
            const panel = new PanelInstance(config);
            _panels.set(panel.id, panel);
            return panel;
        },

        destroyPanel: function(id) {
            const panel = _panels.get(id);
            if (!panel) return false;
            const interact = (typeof PCMC_INTERNAL !== 'undefined' && PCMC_INTERNAL.ToolbarInteract) || window.PCMC_INTERNAL?.ToolbarInteract;
            interact?.detachChildren?.(id);
            panel.destroy();
            return true;
        },

        getPanel: function(id) {
            return _panels.get(id) || null;
        },

        listPanels: function(filter) {
            const list = Array.from(_panels.values());
            if (filter && filter.owner) {
                return list.filter(p => p.owner === filter.owner);
            }
            return list;
        },

        applyGlobalStyle: function(preset) {
            if (STYLE_PRESETS[preset]) {
                _globalStylePreset = preset;
                _panels.forEach(p => p.update());
            }
        },

        registerItemType: registerItemType,

        setActivateInterceptor: function(fn) {
            _activateInterceptor = typeof fn === 'function' ? fn : null;
        },

        renderItem: renderItem,
        executeItem: executeItem,
        openGroupFlyout: openGroupFlyout,
        isEdgeLabel: isEdgeLabel,
        isTextOnlyPanel: isTextOnlyPanel,
        LayoutResolver: ToolbarLayoutResolver,
        STYLE_PRESETS
    };

    window.PCMC_UI.Toolbars = ToolbarsEngine;

    // Реакция на смену темы: пересчитываем стили панелей
    window.addEventListener('pcmc:theme-changed', () => {
        _panels.forEach(panel => {
            if (panel.getData().style?.mode === 'custom') {
                panel.update();
            }
        });
    });

    // Инициализация трекера боковых панелей при старте
    const interact = (typeof PCMC_INTERNAL !== 'undefined' && PCMC_INTERNAL.ToolbarInteract) || window.PCMC_INTERNAL?.ToolbarInteract;
    if (interact?.SidebarTracker) {
        interact.SidebarTracker.init();
    }
})();
