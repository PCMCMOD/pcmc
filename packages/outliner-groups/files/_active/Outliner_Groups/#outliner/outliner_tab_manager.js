// #outliner/outliner_tab_manager.js
// Расширяемый менеджер вкладок аутлайнера (Tab Management System)
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const P = window.PCMC_Outliner = window.PCMC_Outliner || {};

    const tabsRegistry = new Map(); // tabId -> tabDef
    let activeCustomTabId = null;
    const mountedContainers = new Map(); // tabId -> HTMLElement

    const ACTIVE_CLASS = 'pcmc-custom-tab-active';
    const NATIVE_LISTS = '.relative.overflow-y-scroll, .custom-scrollbar, .overflow-auto, .plasticity-outliner, .plasticity-assets, .plasticity-materials';
    const shownIcons = new WeakMap(); // button -> its innerHTML right after our write

    function insertContainer(wrapper, container) {
        const pivot = wrapper.querySelector(NATIVE_LISTS);
        if (pivot) pivot.parentNode.insertBefore(container, pivot.nextSibling);
        else wrapper.appendChild(container);
    }

    /** The browser rewrites markup when it parses it, so the stored result is compared, not the source string. */
    function setButtonIcon(button, icon, title) {
        if (!button || shownIcons.get(button) === button.innerHTML) return;
        button.innerHTML = icon;
        button.title = title;
        shownIcons.set(button, button.innerHTML);
    }

    /** Shows a Plasticity-styled fixed tooltip directly beneath a custom tab button. */
    function bindNativeTabTooltip(btn, text) {
        if (!btn || !text) return;
        let tipEl = null;
        const hide = () => {
            if (tipEl) { tipEl.remove(); tipEl = null; }
        };
        const show = () => {
            hide();
            tipEl = document.createElement('div');
            tipEl.className = 'bg-black-600 pointer-events-none z-tooltip inline-flex items-center justify-center whitespace-nowrap rounded font-normal text-black-300 h-6 px-2 fixed';
            tipEl.style.cssText = 'opacity: 0; transition: opacity 75ms ease-out;';
            tipEl.textContent = text;
            document.body.appendChild(tipEl);
            const btnRect = btn.getBoundingClientRect();
            const tipRect = tipEl.getBoundingClientRect();
            const left = Math.max(8, Math.min(window.innerWidth - tipRect.width - 8, btnRect.left + (btnRect.width - tipRect.width) / 2));
            tipEl.style.top = `${Math.round(btnRect.bottom + 4)}px`;
            tipEl.style.left = `${left.toFixed(1)}px`;
            tipEl.style.opacity = '1';
        };
        btn.addEventListener('mouseenter', show);
        btn.addEventListener('mouseleave', hide);
        btn.addEventListener('mousedown', hide);
    }

    const TabManager = {
        registerTab: function (tabDef) {
            if (!tabDef || !tabDef.id) return;
            tabsRegistry.set(tabDef.id, {
                id: tabDef.id,
                title: tabDef.title || tabDef.id,
                icon: tabDef.icon || 'Outliner-edit',
                order: tabDef.order || 100,
                mount: tabDef.mount || null,
                onActivate: tabDef.onActivate || null,
                onDeactivate: tabDef.onDeactivate || null,
                destroy: tabDef.destroy || null
            });
            this.updateTabsUI();
        },

        unregisterTab: function (tabId) {
            if (!tabsRegistry.has(tabId)) return;
            if (activeCustomTabId === tabId) {
                this.deactivateCustomTabs();
            }
            const def = tabsRegistry.get(tabId);
            if (def && typeof def.destroy === 'function') {
                try { def.destroy(); } catch (e) {}
            }
            tabsRegistry.delete(tabId);
            if (mountedContainers.has(tabId)) {
                mountedContainers.get(tabId).remove();
                mountedContainers.delete(tabId);
            }
            this.updateTabsUI();
        },

        getActiveTabId: function () {
            return activeCustomTabId;
        },

        isCustomTabActive: function (tabId) {
            return activeCustomTabId === tabId;
        },

        activateTab: function (tabId) {
            const def = tabsRegistry.get(tabId);
            if (!def) return;

            const outlinerTab = document.querySelector('button[value="outliner"]');
            const wrapper = outlinerTab?.closest('.contain-size');
            if (!wrapper) return;

            // 1. Деактивируем предыдущую кастомную вкладку
            if (activeCustomTabId && activeCustomTabId !== tabId) {
                const prevDef = tabsRegistry.get(activeCustomTabId);
                if (prevDef && typeof prevDef.onDeactivate === 'function') {
                    try { prevDef.onDeactivate(mountedContainers.get(activeCustomTabId)); } catch (e) {}
                }
                const prevCont = mountedContainers.get(activeCustomTabId);
                if (prevCont) prevCont.style.display = 'none';
            }

            activeCustomTabId = tabId;

            // 2. The CSS rule of this class hides the native lists (outliner_styles.js)
            wrapper.classList.add(ACTIVE_CLASS);

            // 3. Получаем или создаем контейнер для вкладки
            let container = mountedContainers.get(tabId);
            if (container && !wrapper.contains(container)) {
                // React replaced the panel. The same node goes back, because the tab's view is bound to it.
                insertContainer(wrapper, container);
            } else if (!container) {
                container = document.createElement('div');
                container.id = `pcmc-tab-container-${tabId}`;
                container.className = 'pcmc-tab-container pcmc-scroll-area';
                container.style.cssText = 'flex-grow:1; padding:4px; overflow-y:auto;';
                insertContainer(wrapper, container);
                mountedContainers.set(tabId, container);

                if (typeof def.mount === 'function') {
                    try { def.mount(container); } catch (e) {
                        console.error(`[PCMC] [TabManager] Error mounting tab ${tabId}:`, e);
                    }
                }
            }

            container.style.display = 'block';

            if (typeof def.onActivate === 'function') {
                try { def.onActivate(container); } catch (e) {
                    console.error(`[PCMC] [TabManager] Error in onActivate for tab ${tabId}:`, e);
                }
            }

            this.updateButtonsVisualState();
        },

        deactivateCustomTabs: function () {
            if (!activeCustomTabId) {
                this.updateButtonsVisualState();
                return;
            }

            const def = tabsRegistry.get(activeCustomTabId);
            if (def && typeof def.onDeactivate === 'function') {
                try { def.onDeactivate(mountedContainers.get(activeCustomTabId)); } catch (e) {}
            }

            const activeCont = mountedContainers.get(activeCustomTabId);
            if (activeCont) activeCont.style.display = 'none';

            activeCustomTabId = null;

            document.querySelectorAll(`.${ACTIVE_CLASS}`).forEach((el) => el.classList.remove(ACTIVE_CLASS));

            this.updateButtonsVisualState();
        },

        /** Puts an open custom tab back after React rewrote the panel. */
        restoreActiveTab: function () {
            if (!activeCustomTabId) return;
            const wrapper = document.querySelector('button[value="outliner"]')?.closest('.contain-size');
            if (!wrapper) return;
            const container = mountedContainers.get(activeCustomTabId);
            if (!wrapper.classList.contains(ACTIVE_CLASS) || !wrapper.contains(container)) this.activateTab(activeCustomTabId);
        },

        updateTabsUI: function () {
            const outlinerTabs = document.querySelectorAll('button[value="outliner"]');
            if (outlinerTabs.length === 0) return;

            const modDir = S.MOD_DIR || '';
            const hasMaterialsTab = !!document.querySelector('button[value="materials"]');

            // 1. Применяем кастомные иконки для старой версии (где нет вкладки materials)
            if (!hasMaterialsTab) {
                const outlinerTab = outlinerTabs[0];
                const outlinerIcon = window.PCMC_IconManager
                    ? window.PCMC_IconManager.getIcon('Outliner-outline', modDir, 'Outline')
                    : 'Outline';
                setButtonIcon(outlinerTab, outlinerIcon, 'Outline');

                const assetsTab = document.querySelector('button[value="assets"]');
                if (assetsTab && window.PCMC_IconManager) {
                    const assetsIcon = window.PCMC_IconManager.getIcon('Outliner-materials', modDir, 'Assets');
                    setButtonIcon(assetsTab, assetsIcon, 'Assets');
                }
            }

            const sortedTabs = Array.from(tabsRegistry.values()).sort((a, b) => a.order - b.order);

            outlinerTabs.forEach((outlinerTab, outlinerIdx) => {
                // Подписываем нативные кнопки на деактивацию кастомных вкладок
                const nativeHeader = outlinerTab.closest('.flex.w-full') || outlinerTab.parentElement;
                if (nativeHeader && !nativeHeader.dataset.pcmcTabsHooked) {
                    nativeHeader.dataset.pcmcTabsHooked = 'true';
                    nativeHeader.querySelectorAll('button[value]').forEach(btn => {
                        btn.addEventListener('click', () => {
                            TabManager.deactivateCustomTabs();
                        });
                    });
                }

                const narrowWrapper = outlinerTab.closest('.relative.inline-flex.flex-1');
                const groupWrapper = outlinerTab.closest('[class*="group/wrapper"]');

                let prevWrapper = narrowWrapper || groupWrapper;

                sortedTabs.forEach(tabDef => {
                    const isEditMode = (tabDef.id === 'edit_mode');
                    // Сохраняем исторический ID для edit_mode, чтобы работали [id^="outliner-edit-mode-btn-"] и проверки
                    const btnId = isEditMode
                        ? `outliner-edit-mode-btn-${outlinerIdx}`
                        : `outliner-custom-tab-btn-${tabDef.id}-${outlinerIdx}`;
                    const wrapperId = isEditMode
                        ? `outliner-edit-mode-wrap-${outlinerIdx}`
                        : `outliner-custom-tab-wrap-${tabDef.id}-${outlinerIdx}`;

                    let btnWrap = document.getElementById(wrapperId) || document.getElementById(`outliner-edit-mode-btn-wrapper-${outlinerIdx}`);
                    let btn = document.getElementById(btnId);

                    const available = typeof tabDef.isAvailable === 'function' ? Boolean(tabDef.isAvailable()) : true;
                    if (!available) {
                        if (activeCustomTabId === tabDef.id) TabManager.deactivateCustomTabs();
                        if (btnWrap) btnWrap.remove();
                        return;
                    }

                    if (!btnWrap) {
                        btn = document.createElement('button');
                        btn.id = btnId;
                        btn.tabIndex = -1;
                        btn.className = "relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 rounded h-6 px-2 py-0.5 uppercase group-hover/wrapper:bg-black-600 border-none text-black-300-alpha";
                        btn.style.cssText = "pointer-events: auto; z-index: 50; position: relative;";
                        bindNativeTabTooltip(btn, tabDef.title);

                        const iconHtml = window.PCMC_IconManager
                            ? window.PCMC_IconManager.getIcon(tabDef.icon, modDir, '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="2" width="12" height="12" rx="1"/></svg>')
                            : '';
                        btn.innerHTML = iconHtml;

                        const onTabClick = (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (activeCustomTabId === tabDef.id) {
                                TabManager.deactivateCustomTabs();
                                outlinerTab.click();
                            } else {
                                TabManager.activateTab(tabDef.id);
                            }
                        };
                        btn.onclick = onTabClick;

                        const groupWrap = document.createElement('div');
                        groupWrap.className = 'group/wrapper border-transparent w-full cursor-pointer border-y-4';
                        groupWrap.appendChild(btn);
                        groupWrap.onclick = onTabClick;

                        if (narrowWrapper) {
                            btnWrap = document.createElement('div');
                            btnWrap.id = wrapperId;
                            btnWrap.className = 'relative inline-flex flex-1';

                            const innerFlex = document.createElement('div');
                            innerFlex.className = 'flex-1';
                            innerFlex.appendChild(groupWrap);
                            btnWrap.appendChild(innerFlex);

                            if (prevWrapper && prevWrapper.parentNode) {
                                prevWrapper.parentNode.insertBefore(btnWrap, prevWrapper.nextSibling);
                                prevWrapper = btnWrap;
                            }
                        } else if (groupWrapper) {
                            btnWrap = groupWrap;
                            btnWrap.id = wrapperId;

                            if (prevWrapper && prevWrapper.parentNode) {
                                prevWrapper.parentNode.insertBefore(btnWrap, prevWrapper.nextSibling);
                                prevWrapper = btnWrap;
                            }
                        }
                    }
                });
            });

            this.updateButtonsVisualState();
        },

        updateButtonsVisualState: function () {
            // Очистка ошибочного класса bg-black-600 и инлайн стилей с родительских обёрток
            document.querySelectorAll('[id^="outliner-edit-mode-wrap-"], [id^="outliner-edit-mode-btn-wrapper-"], [id^="outliner-custom-tab-wrap-"]').forEach(w => {
                if (w.classList.contains('bg-black-600')) w.classList.remove('bg-black-600');
                if (S.safeSetStyle) {
                    S.safeSetStyle(w, 'background-color', '', '');
                    S.safeSetStyle(w, 'color', '', '');
                }
            });

            // 1. Оформление кнопок кастомных вкладок (Edit Mode и др.)
            tabsRegistry.forEach(tabDef => {
                const isActive = (activeCustomTabId === tabDef.id);
                const isEditMode = (tabDef.id === 'edit_mode');
                const selector = isEditMode
                    ? `button[id^="outliner-edit-mode-btn-"]`
                    : `button[id^="outliner-custom-tab-btn-${tabDef.id}-"]`;

                document.querySelectorAll(selector).forEach(btn => {
                    if (isActive) {
                        if (!btn.classList.contains('bg-black-600')) {
                            btn.classList.add('bg-black-600');
                        }
                        if (S.safeSetStyle) {
                            S.safeSetStyle(btn, 'color', 'rgb(var(--neutral-50, 255 255 255) / 0.8)', 'important');
                        }
                    } else {
                        if (btn.classList.contains('bg-black-600')) {
                            btn.classList.remove('bg-black-600');
                        }
                        if (S.safeSetStyle) {
                            S.safeSetStyle(btn, 'color', '', '');
                        }
                    }
                });
            });

            // 2. Устранение залипания активной подсветки на нативных кнопках
            const nativeButtons = document.querySelectorAll('button[value="outliner"], button[value="materials"], button[value="assets"]');
            if (activeCustomTabId !== null) {
                nativeButtons.forEach(btn => {
                    if (S.safeSetStyle) {
                        S.safeSetStyle(btn, 'background-color', 'transparent', 'important');
                        S.safeSetStyle(btn, 'color', 'rgb(var(--neutral-400))', 'important');

                        const parent = btn.closest('[class*="group/wrapper"]');
                        if (parent) {
                            S.safeSetStyle(parent, 'background-color', 'transparent', 'important');
                            S.safeSetStyle(parent, 'background', 'transparent', 'important');
                        }
                    }
                });
            } else {
                nativeButtons.forEach(btn => {
                    if (S.safeSetStyle) {
                        S.safeSetStyle(btn, 'background-color', '', '');
                        S.safeSetStyle(btn, 'color', '', '');

                        const parent = btn.closest('[class*="group/wrapper"]');
                        if (parent) {
                            S.safeSetStyle(parent, 'background-color', '', '');
                            S.safeSetStyle(parent, 'background', '', '');
                        }
                    }
                });
            }
        }
    };

    P.registerTab = TabManager.registerTab.bind(TabManager);
    P.unregisterTab = TabManager.unregisterTab.bind(TabManager);
    P.activateTab = TabManager.activateTab.bind(TabManager);
    P.deactivateCustomTabs = TabManager.deactivateCustomTabs.bind(TabManager);
    P.isCustomTabActive = TabManager.isCustomTabActive.bind(TabManager);
    S.TabManager = TabManager;
})();
