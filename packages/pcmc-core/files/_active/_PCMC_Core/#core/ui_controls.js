// #core/ui_controls.js
// Standard controls, inputs, switches, color picker, selects, tree views
;(function() {
    'use strict';
    window.PCMC_UI = window.PCMC_UI || {};

    const buildIconLabel = (...args) => PCMC_INTERNAL.buildIconLabel(...args);
    const escapeHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    // Inline SVG instead of an emoji: emoji render differently per OS font and are banned in PCMC UI.
    const GEAR_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';

    Object.assign(window.PCMC_UI, {
        createSpoiler: function(title, contentFn, isOpen = false) {
            const details = document.createElement('details');
            details.className = 'pcmc-details';
            if (isOpen) details.open = true;

            const summary = document.createElement('summary');
            summary.className = 'pcmc-summary';
            summary.textContent = title;
            details.appendChild(summary);

            const body = document.createElement('div');
            body.className = 'pcmc-details-body';
            if (typeof contentFn === 'function') contentFn(body);
            else if (contentFn) body.appendChild(contentFn);

            details.appendChild(body);
            return details;
        },
        createTabs: function(tabsData, options = {}) {
            const isVertical = options.vertical === true;
            const container = document.createElement('div');
            container.className = 'pcmc-tabs' + (isVertical ? ' pcmc-tabs-vertical' : '');
            const header = document.createElement('div'); header.className = 'pcmc-tabs-header';
            const body = document.createElement('div'); body.className = 'pcmc-tabs-body';
            const activateTab = function(index) {
                Array.from(header.children).forEach(b => { if (b.classList.contains('pcmc-tab-btn')) b.classList.remove('active'); });
                Array.from(body.children).forEach(p => { if (p.classList.contains('pcmc-tab-pane')) p.style.display = 'none'; });
                if (header.children[index]) header.children[index].classList.add('active');
                if (body.children[index]) body.children[index].style.display = 'flex';
            };
            tabsData.forEach((tab, index) => {
                const btn = document.createElement('button');
                btn.className = 'pcmc-tab-btn' + (index === 0 ? ' active' : '');
                if (tab.icon) {
                    // Tab labels are markup by contract (Smart_Context_Menu passes <span class="pcmc-s-label">); they come from mod code, not user data.
                    btn.innerHTML = `<span style="display:flex; align-items:center; justify-content:center; width:14px; height:14px;">${tab.icon}</span> ${tab.label}`;
                } else {
                    btn.textContent = tab.label;
                }
                header.appendChild(btn);
                const pane = document.createElement('div');
                pane.className = 'pcmc-tab-pane';
                pane.style.display = index === 0 ? 'flex' : 'none';
                if (typeof tab.content === 'function') tab.content(pane);
                else if (tab.content) pane.appendChild(tab.content);
                body.appendChild(pane);
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    activateTab(index);
                });
            });
            container.appendChild(header);
            container.appendChild(body);
            container.activateTab = activateTab;
            return container;
        },
        createSearchInput: function(options) {
            const opt = Object.assign({ placeholder: (typeof t === 'function' ? t('lbl_search') : null) || 'Search...', value: '', variant: 'underline', width: '100%', onChange: () => {}, onClear: () => {} }, options);
            const wrapper = document.createElement('div');
            wrapper.className = 'pcmc-search-wrapper pcmc-search-' + opt.variant;
            if (opt.width) wrapper.style.width = opt.width;
            const icon = document.createElement('span');
            icon.className = 'pcmc-search-icon';
            icon.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'pcmc-input pcmc-search-input';
            input.placeholder = opt.placeholder;
            input.value = opt.value;
            const clearBtn = document.createElement('button');
            clearBtn.className = 'pcmc-icon-btn pcmc-search-clear';
            clearBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

            input.oninput = (e) => {
                clearBtn.style.display = input.value ? 'flex' : 'none';
                opt.onChange(input.value, e);
            };
            clearBtn.onclick = (e) => {
                input.value = '';
                clearBtn.style.display = 'none';
                input.focus();
                opt.onChange('', e);
                opt.onClear(e);
            };
            if (input.value) clearBtn.style.display = 'flex';
            wrapper.append(icon, input, clearBtn);
            wrapper.input = input;
            wrapper.clearBtn = clearBtn;
            return wrapper;
        },
        createInputRow: function(options) {
            const opt = Object.assign({ label: '', type: 'text', value: '', step: 1, min: null, max: null, variant: 'outline', onChange: () => {} }, options);
            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; padding:2px 0; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
            const labelSpan = document.createElement('span');
            labelSpan.textContent = opt.label;
            labelSpan.style.cssText = 'font-size:12px; color:rgb(var(--neutral-400)); flex-shrink:0; margin-right:10px;';

            const controlsWrap = document.createElement('div');
            controlsWrap.style.cssText = 'display:flex; align-items:center; gap:8px; flex-grow:1; justify-content:flex-end;';

            const input = document.createElement('input');
            input.type = opt.type;
            input.value = opt.value;
            if (opt.type === 'number' || opt.type === 'range') {
                if (opt.step !== null) input.step = opt.step;
                if (opt.min !== null) input.min = opt.min;
                if (opt.max !== null) input.max = opt.max;
            }

            if (opt.type !== 'range') input.className = 'pcmc-input' + (opt.variant === 'filled' ? ' pcmc-input-filled' : '');

            if (opt.type === 'number') input.style.cssText = 'width:60px; text-align:right;';
            else if (opt.type === 'range') input.style.cssText = 'flex-grow:1;';
            else input.style.cssText = 'flex-grow:1; min-width:0;';

            let valSpan;
            input.oninput = (e) => {
                let val = (opt.type === 'number' || opt.type === 'range') ? parseFloat(input.value) : input.value;
                if (opt.type === 'range' && valSpan) valSpan.textContent = input.value;
                opt.onChange(val, e);
            };

            if (opt.type === 'range') {
                valSpan = document.createElement('span');
                valSpan.style.cssText = 'font-size:10px; color:rgb(var(--neutral-400)); min-width:24px; text-align:right; flex-shrink:0;';
                valSpan.textContent = input.value;
                controlsWrap.append(input, valSpan);
            } else {
                controlsWrap.appendChild(input);
            }

            wrapper.append(labelSpan, controlsWrap);
            if (typeof this.preventGlobalHotkeys === 'function') this.preventGlobalHotkeys(input);
            return { wrapper, input, label: labelSpan };
        },
        createSwitchRow: function(options) {
            const opt = Object.assign({ label: '', checked: false, size: 'sm', onChange: () => {} }, options);
            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; padding:2px 0; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
            const labelSpan = document.createElement('span');
            labelSpan.textContent = opt.label;
            labelSpan.style.cssText = 'font-size:12px; color:rgb(var(--neutral-400)); flex-shrink:0; margin-right:10px;';

            const labelSw = document.createElement('label');
            labelSw.className = 'pcmc-switch' + (opt.size ? ' pcmc-switch-' + opt.size : '');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = opt.checked;
            const span = document.createElement('span');
            span.className = 'pcmc-switch-slider';
            labelSw.append(input, span);

            input.onchange = (e) => opt.onChange(input.checked, e);
            wrapper.append(labelSpan, labelSw);
            return { wrapper, input, label: labelSpan };
        },
        createSelectRow: function(options) {
            const opt = Object.assign({ label: '', options: [], value: '', custom: true, onChange: () => {} }, options);
            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; padding:2px 0; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
            const labelSpan = document.createElement('span');
            labelSpan.textContent = opt.label;
            labelSpan.style.cssText = 'font-size:12px; color:rgb(var(--neutral-400)); flex-shrink:0; margin-right:10px;';

            const select = document.createElement('select');
            select.className = 'pcmc-select';
            select.style.cssText = 'flex-grow:1; min-width:0;';
            opt.options.forEach(o => {
                const optEl = document.createElement('option');
                optEl.value = o.value !== undefined ? o.value : o.text;
                optEl.textContent = o.text || o.value;
                if (String(optEl.value) === String(opt.value)) optEl.selected = true;
                select.appendChild(optEl);
            });

            select.onchange = (e) => opt.onChange(select.value, e);
            wrapper.append(labelSpan, select);

            if (opt.custom) {
                setTimeout(() => window.PCMC_UI.convertSelect(select), 0);
            }
            return { wrapper, select, label: labelSpan };
        },
        createColorPicker: function(options) {
            const opt = Object.assign({
                label: (typeof t === 'function' ? t('lbl_color') : null) || 'Color',
                color: '#ffffff',
                opacity: 1,
                blur: 0,
                hasGlass: false,
                isGlass: false,
                extraControls: null,
                onChange: () => {}
            }, options);

            const wrapper = document.createElement('div');
            wrapper.style.cssText = 'display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; padding:4px 0; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); position:relative;';

            const labelSpan = document.createElement('span');
            labelSpan.textContent = opt.label;
            labelSpan.style.cssText = 'font-size:12px; color:rgb(var(--neutral-400));';

            const rightWrap = document.createElement('div');
            rightWrap.style.cssText = 'display:flex; align-items:center; gap:8px; cursor:pointer;';
            const hexSpan = document.createElement('span');
            hexSpan.style.cssText = 'font-family:monospace; font-size:11px; color:rgb(var(--neutral-300));';
            const swatch = document.createElement('div');
            swatch.style.cssText = 'width:20px; height:20px; border-radius:4px; border:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));';

            const gearBtn = document.createElement('button');
            gearBtn.className = 'pcmc-icon-btn';
            gearBtn.innerHTML = (window.PCMC_IconManager && window.PCMC_IconManager.getIcon('gear')) || GEAR_SVG;
            gearBtn.style.display = opt.hasGlass ? 'flex' : 'none';

            rightWrap.append(gearBtn, hexSpan, swatch);
            wrapper.append(labelSpan, rightWrap);

            const updateBtnUI = () => {
                swatch.style.background = opt.color;
                if (opt.color && (opt.color.includes('gradient') || opt.color.includes('var('))) {
                    hexSpan.textContent = opt.color.includes('gradient') ? ((typeof t === 'function' ? t('lbl_gradient') : null) || 'Gradient') : opt.color;
                } else {
                    hexSpan.textContent = opt.color;
                }
                if (opt.hasGlass) {
                    gearBtn.classList.toggle('active', opt.isGlass);
                    swatch.style.opacity = opt.isGlass ? opt.opacity : 1;
                }
            };
            updateBtnUI();
            wrapper.updateValues = (newOpt) => { Object.assign(opt, newOpt); updateBtnUI(); };

            rightWrap.onclick = (e) => {
                e.stopPropagation();
                document.querySelectorAll('.pcmc-color-popup').forEach(p => p.remove());

                const popup = document.createElement('div');
                popup.className = 'pcmc-color-popup';
                document.body.appendChild(popup);
                const rect = rightWrap.getBoundingClientRect();
                let top = rect.bottom + 5;
                if (top + 250 > window.innerHeight) top = rect.top - 250 - 5;
                popup.style.cssText = `position:fixed; top:${top}px; left:${rect.right - 220}px; z-index:100100; width:220px; padding:12px; display:flex; flex-direction:column; gap:12px; cursor:default;`;

                if (opt.hasGlass) {
                    const gRow = document.createElement('div');
                    gRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid rgb(var(--neutral-700)); padding-bottom:8px;';
                    gRow.innerHTML = `<span style="font-size:11px; font-weight:bold; color:rgb(var(--neutral-200));">${escapeHtml((typeof t === 'function' ? t('lbl_custom_glass') : null) || 'Custom Glass')}</span>`;
                    const lbl = document.createElement('label');
                    lbl.className = 'pcmc-switch pcmc-switch-sm';
                    const inp = document.createElement('input');
                    inp.type = 'checkbox';
                    inp.checked = opt.isGlass;
                    const sl = document.createElement('span');
                    sl.className = 'pcmc-switch-slider';
                    lbl.append(inp, sl);
                    gRow.appendChild(lbl);
                    popup.appendChild(gRow);
                    inp.onchange = () => { opt.isGlass = inp.checked; updatePopUI(); triggerChange(); };
                }

                const iRow = document.createElement('div');
                iRow.style.cssText = 'display:flex; gap:6px;';
                const hInp = document.createElement('input');
                hInp.type = 'text';
                hInp.className = 'pcmc-input';
                hInp.value = opt.color;
                hInp.style.flexGrow = '1';
                hInp.style.fontFamily = 'monospace';
                const stopP = (ev) => ev.stopPropagation();
                hInp.addEventListener('keydown', stopP);
                hInp.addEventListener('keyup', stopP);
                hInp.addEventListener('keypress', stopP);
                const cInp = document.createElement('input');
                cInp.type = 'color';
                cInp.value = window.PCMC_UI.resolveCssVarColorToHex(opt.color);
                cInp.style.cssText = 'width:24px; height:24px; padding:0; border:none; background:none; cursor:pointer; border-radius:4px;';
                hInp.oninput = () => {
                    opt.color = hInp.value;
                    cInp.value = window.PCMC_UI.resolveCssVarColorToHex(opt.color);
                    updatePopUI();
                    triggerChange();
                };
                cInp.oninput = () => {
                    opt.color = cInp.value;
                    hInp.value = cInp.value;
                    updatePopUI();
                    triggerChange();
                };
                iRow.append(hInp, cInp);
                popup.appendChild(iRow);

                const pal = document.createElement('div');
                pal.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px;';
                window.PCMC_UI.colors.forEach(c => {
                    const sq = document.createElement('div');
                    sq.style.cssText = `width:16px; height:16px; border-radius:3px; background-color:${c}; cursor:pointer; border:1px solid rgb(var(--neutral-600) / 0.5);`;
                    sq.onclick = () => {
                        opt.color = c;
                        hInp.value = c;
                        cInp.value = window.PCMC_UI.resolveCssVarColorToHex(c);
                        updatePopUI();
                        triggerChange();
                    };
                    pal.appendChild(sq);
                });
                popup.appendChild(pal);

                const slWrap = document.createElement('div');
                slWrap.style.cssText = 'display:flex; flex-direction:column; gap:8px;';
                const mkSl = (lblText, min, max, step, val, key) => {
                    const r = document.createElement('div');
                    r.innerHTML = `<div style="display:flex; justify-content:space-between; font-size:10px; color:rgb(var(--neutral-400)); margin-bottom:4px;"><span>${escapeHtml(lblText)}</span><span class="v">${escapeHtml(val)}</span></div>`;
                    const i = document.createElement('input');
                    i.type = 'range';
                    i.min = min;
                    i.max = max;
                    i.step = step;
                    i.value = val;
                    i.style.width = '100%';
                    i.oninput = () => {
                        opt[key] = parseFloat(i.value);
                        r.querySelector('.v').textContent = i.value;
                        updatePopUI();
                        triggerChange();
                    };
                    r.appendChild(i);
                    return { row: r, input: i };
                };
                const opSl = mkSl((typeof t === 'function' ? t('lbl_opacity') : null) || 'Opacity', 0, 1, 0.05, opt.opacity, 'opacity');
                const blSl = mkSl((typeof t === 'function' ? t('lbl_blur') : null) || 'Blur (px)', 0, 20, 1, opt.blur, 'blur');
                slWrap.append(opSl.row, blSl.row);
                popup.appendChild(slWrap);

                // Slot opt.extraControls for Theme Engine / extensions
                if (opt.extraControls) {
                    if (typeof opt.extraControls === 'function') {
                        const extra = opt.extraControls(popup, opt, updatePopUI, triggerChange);
                        if (extra && extra.nodeType) popup.appendChild(extra);
                    } else if (opt.extraControls.nodeType) {
                        popup.appendChild(opt.extraControls);
                    }
                }

                const updatePopUI = () => {
                    updateBtnUI();
                    if (opt.hasGlass) {
                        slWrap.style.opacity = opt.isGlass ? '1' : '0.4';
                        opSl.input.disabled = !opt.isGlass;
                        blSl.input.disabled = !opt.isGlass;
                    } else {
                        slWrap.style.display = 'none';
                    }
                };
                updatePopUI();
                const triggerChange = () => opt.onChange({ color: opt.color, opacity: opt.opacity, blur: opt.blur, isGlass: opt.isGlass });

                const closePop = (ev) => {
                    if (!popup.contains(ev.target) && !rightWrap.contains(ev.target)) {
                        popup.remove();
                        document.removeEventListener('mousedown', closePop);
                    }
                };
                setTimeout(() => document.addEventListener('mousedown', closePop), 10);
            };
            return wrapper;
        },
        convertSelect: function(selectEl) {
            if (selectEl.dataset.pcmcConverted) return;
            selectEl.dataset.pcmcConverted = 'true';

            const wrapper = document.createElement('div');
            wrapper.className = 'pcmc-custom-select-wrapper';

            if (selectEl.style.cssText) {
                ['width', 'minWidth', 'maxWidth', 'flex', 'flexGrow', 'flexShrink', 'margin', 'alignSelf'].forEach(prop => {
                    if (selectEl.style[prop]) wrapper.style[prop] = selectEl.style[prop];
                });
            }

            selectEl.style.display = 'none';

            const display = document.createElement('div');
            display.className = 'pcmc-select pcmc-custom-select-display';

            const textSpan = document.createElement('span');
            textSpan.className = 'pcmc-custom-select-text';

            const chevron = document.createElement('div');
            chevron.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="pointer-events:none;"><polyline points="6 9 12 15 18 9"></polyline></svg>';

            display.appendChild(textSpan);
            display.appendChild(chevron.firstChild);

            const dropdown = document.createElement('div');
            dropdown.className = 'pcmc-scroll-area pcmc-custom-select-dropdown';
            dropdown.style.cssText = 'display: none; position: fixed; max-height: 200px; padding: 4px; box-sizing: border-box; z-index: 100100; flex-direction: column; border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); box-shadow: 0 10px 30px rgba(0,0,0,0.5);';

            selectEl.parentNode.insertBefore(wrapper, selectEl);
            wrapper.appendChild(display);
            wrapper.appendChild(selectEl);

            const iconNameOf = (opt) => opt.getAttribute('data-icon') || opt.dataset.icon || '';
            const optionEls = new Map();

            const renderCurrent = (opt) => {
                const iconName = opt ? iconNameOf(opt) : '';
                const text = opt ? opt.textContent : '';
                textSpan.style.display = iconName ? 'flex' : '';
                textSpan.style.alignItems = iconName ? 'center' : '';
                textSpan.style.gap = iconName ? '8px' : '';
                if (!iconName) { textSpan.textContent = text; return; }
                textSpan.replaceChildren(...buildIconLabel(iconName, text));
            };

            const markSelected = (opt) => {
                optionEls.forEach((el, o) => el.classList.toggle('selected', o === opt));
            };

            const addOption = (opt) => {
                const el = document.createElement('div');
                el.className = 'pcmc-option';
                el.style.cssText = 'display:flex; align-items:center; gap:8px;';
                el.append(...buildIconLabel(iconNameOf(opt), opt.textContent, 'pcmc-option-label'));
                el.onclick = (e) => {
                    e.stopPropagation();
                    selectEl.value = opt.value;
                    closeDropdown();
                    selectEl.dispatchEvent(new Event('change', { bubbles: true }));
                };
                optionEls.set(opt, el);
                dropdown.appendChild(el);
            };

            const rebuild = () => {
                dropdown.replaceChildren();
                optionEls.clear();
                Array.from(selectEl.children).forEach(child => {
                    if (child.tagName === 'OPTGROUP') {
                        const grp = document.createElement('div');
                        grp.className = 'pcmc-optgroup';
                        grp.textContent = child.label;
                        dropdown.appendChild(grp);
                        Array.from(child.children).forEach(addOption);
                    } else if (child.tagName === 'OPTION') {
                        addOption(child);
                    }
                });
                const current = selectEl.options[selectEl.selectedIndex] || null;
                markSelected(current);
                renderCurrent(current);
            };

            // Global listeners exist only while the list is open, and the list is attached to body only while open,
            // so a window detached from the DOM (closed via remove()) keeps a working select when re-attached.
            const onOutsideMouseDown = (e) => {
                if (!wrapper.contains(e.target) && !dropdown.contains(e.target)) closeDropdown();
            };
            const onWheel = (e) => {
                if (!dropdown.contains(e.target)) closeDropdown();
            };
            function closeDropdown() {
                dropdown.style.display = 'none';
                dropdown.remove();
                document.removeEventListener('mousedown', onOutsideMouseDown, true);
                window.removeEventListener('wheel', onWheel, true);
            }
            const positionDropdown = () => {
                dropdown.style.left = '-9999px';
                dropdown.style.top = '-9999px';
                dropdown.style.visibility = 'hidden';
                dropdown.style.display = 'flex';
                const rect = display.getBoundingClientRect();
                dropdown.style.width = rect.width + 'px';
                const h = dropdown.offsetHeight;
                dropdown.style.top = (rect.bottom + h + 4 > window.innerHeight ? rect.top - h - 4 : rect.bottom + 4) + 'px';
                dropdown.style.left = rect.left + 'px';
                dropdown.style.visibility = 'visible';
            };
            const openDropdown = () => {
                document.body.appendChild(dropdown);
                positionDropdown();
                const selected = dropdown.querySelector('.pcmc-option.selected');
                if (selected) selected.scrollIntoView({ block: 'nearest' });
                document.addEventListener('mousedown', onOutsideMouseDown, true);
                window.addEventListener('wheel', onWheel, { passive: true, capture: true });
            };

            display.onclick = (e) => {
                e.stopPropagation();
                const isOpen = dropdown.isConnected && dropdown.style.display !== 'none';
                document.querySelectorAll('.pcmc-custom-select-dropdown').forEach(d => { if (d !== dropdown) d.style.display = 'none'; });
                if (isOpen) closeDropdown();
                else openDropdown();
            };

            selectEl.addEventListener('change', () => {
                const current = selectEl.options[selectEl.selectedIndex] || null;
                renderCurrent(current);
                markSelected(current);
            });

            new MutationObserver(rebuild).observe(selectEl, { childList: true, subtree: true });
            rebuild();

            selectEl._pcmc_dropdown_close = closeDropdown;
            return wrapper;
        },
        createTreeView: function(options) {
            const opt = Object.assign({
                container: null,
                data: [],
                renderPrefix: () => null,
                renderIcon: () => '',
                renderActions: () => null,
                onRowClick: () => false,
                defaultExpanded: true
            }, options);

            const renderNodes = (nodes, container, level) => {
                nodes.forEach(node => {
                    if (node.isHidden) return;
                    const isFolder = node.isFolder || (node.children && node.children.length > 0);
                    const isCollapsed = node.isCollapsed !== undefined ? node.isCollapsed : !opt.defaultExpanded;

                    const row = document.createElement('div');
                    row.className = 'pcmc-tree-row';
                    if (node.className) row.className += ' ' + node.className;
                    if (node.name) row.dataset.name = node.name;
                    if (node.id) row.dataset.id = node.id;

                    const indentContainer = document.createElement('div');
                    indentContainer.style.cssText = 'display: flex; height: 100%;';
                    for (let i = 0; i < level; i++) {
                        const guide = document.createElement('div');
                        guide.className = 'pcmc-tree-indent';
                        indentContainer.appendChild(guide);
                    }
                    row.appendChild(indentContainer);

                    const chevron = document.createElement('div');
                    chevron.className = 'pcmc-tree-chevron';
                    if (isFolder) {
                        chevron.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>';
                        if (isCollapsed) chevron.classList.add('collapsed');
                    } else {
                        chevron.style.visibility = 'hidden';
                    }
                    row.appendChild(chevron);

                    const prefix = opt.renderPrefix(node, row);
                    if (prefix) row.appendChild(prefix);

                    const iconHtml = opt.renderIcon(node, row);
                    if (iconHtml) {
                        const iconWrap = document.createElement('div');
                        iconWrap.className = 'pcmc-tree-icon';
                        if (typeof iconHtml === 'string') iconWrap.innerHTML = iconHtml;
                        else iconWrap.appendChild(iconHtml);
                        row.appendChild(iconWrap);
                    }

                    const nameSpan = document.createElement('div');
                    nameSpan.className = 'pcmc-tree-name';
                    nameSpan.textContent = node.name || '';
                    row.appendChild(nameSpan);

                    const actions = opt.renderActions(node, row);
                    if (actions) {
                        actions.classList.add('pcmc-tree-actions');
                        row.appendChild(actions);
                    }

                    container.appendChild(row);

                    let childrenDiv = null;
                    if (isFolder) {
                        childrenDiv = document.createElement('div');
                        childrenDiv.className = 'pcmc-tree-children';
                        if (isCollapsed) childrenDiv.classList.add('collapsed');
                        container.appendChild(childrenDiv);

                        if (node.children) renderNodes(node.children, childrenDiv, level + 1);
                    }

                    const toggleFolder = () => {
                        if (!isFolder || !childrenDiv) return;
                        chevron.classList.toggle('collapsed');
                        childrenDiv.classList.toggle('collapsed');
                    };

                    row.onclick = (e) => {
                        if (e.target.closest('.pcmc-tree-actions') || e.target.closest('input[type="checkbox"]') || e.target.tagName === 'BUTTON') return;
                        let preventDefaultToggle = false;
                        if (opt.onRowClick) preventDefaultToggle = opt.onRowClick(node, e, toggleFolder, row);
                        if (!preventDefaultToggle && isFolder) toggleFolder();
                    };

                    chevron.onclick = (e) => {
                        e.stopPropagation();
                        toggleFolder();
                    };

                    row.pcmcChildrenDiv = childrenDiv;
                    row.pcmcChevron = chevron;
                });
            };

            const apiObj = {
                render: (newData, targetContainer) => {
                    const c = targetContainer || opt.container;
                    if (c) {
                        c.innerHTML = '';
                        if (newData) opt.data = newData;
                        renderNodes(opt.data, c, 0);
                    }
                },
                updateOptions: (newOpts) => { Object.assign(opt, newOpts); }
            };
            if (opt.container && opt.data && opt.data.length > 0) apiObj.render();
            return apiObj;
        },
        createVirtualTreeView: function(options) {
            const opt = Object.assign({
                container: null,
                data: [],
                renderPrefix: () => null,
                renderIcon: () => '',
                renderActions: () => null,
                onRowClick: null,
                onRenderSlice: null,
                rowHeight: 28,
                defaultExpanded: true
            }, options);

            const container = opt.container;
            if (!container) return null;

            container.innerHTML = '';
            container.style.position = 'relative';
            container.style.overflowY = 'auto';

            const spacer = document.createElement('div');
            spacer.className = 'pcmc-tree-virtual-spacer';
            spacer.style.cssText = 'width: 100%; pointer-events: none;';

            const content = document.createElement('div');
            content.className = 'pcmc-tree-virtual-content';
            content.style.cssText = 'position: absolute; top: 0; left: 0; right: 0;';

            container.append(spacer, content);

            let flatData = [];

            const flattenNodes = (nodes) => {
                const list = [];
                const traverse = (nodeList, currentLevel) => {
                    nodeList.forEach(node => {
                        if (node.isHidden) return;
                        const isFolder = node.isFolder || (node.children && node.children.length > 0);
                        const isCollapsed = node.isCollapsed !== undefined ? node.isCollapsed : !opt.defaultExpanded;

                        node._level = currentLevel;
                        node._isFolder = isFolder;
                        node._isCollapsed = isCollapsed;

                        list.push(node);

                        if (isFolder && !isCollapsed && node.children) {
                            traverse(node.children, currentLevel + 1);
                        }
                    });
                };
                traverse(nodes, 0);
                return list;
            };

            const rebuildFlatData = () => {
                flatData = flattenNodes(opt.data);
                spacer.style.height = `${flatData.length * opt.rowHeight}px`;
            };

            const createRowDOM = (node) => {
                const row = document.createElement('div');
                row.className = 'pcmc-tree-row';
                if (node.className) row.className += ' ' + node.className;
                if (node.name) row.dataset.name = node.name;
                if (node.id) row.dataset.id = node.id;

                row.dataset.type = node.type;
                row.dataset.subType = node.subType;
                row.dataset.presetName = node.presetName;
                row.dataset.vId = node.vId;
                row.dataset.level = node._level;
                row.dataset.bodyName = node.name;

                row.style.height = `${opt.rowHeight}px`;

                const indentContainer = document.createElement('div');
                indentContainer.style.cssText = 'display: flex; height: 100%;';
                for (let i = 0; i < node._level; i++) {
                    const guide = document.createElement('div');
                    guide.className = 'pcmc-tree-indent';
                    indentContainer.appendChild(guide);
                }
                row.appendChild(indentContainer);

                const chevron = document.createElement('div');
                chevron.className = 'pcmc-tree-chevron';
                if (node._isFolder) {
                    chevron.innerHTML = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M10.5703 8.17969C10.5703 8.33984 10.5156 8.47266 10.3867 8.59766L7.37891 11.5391C7.27734 11.6406 7.15625 11.6914 7.01172 11.6914C6.71875 11.6914 6.48047 11.457 6.48047 11.1641C6.48047 11.0156 6.54297 10.8867 6.64844 10.7812L9.32031 8.17578L6.64844 5.57812C6.54297 5.47266 6.48047 5.33984 6.48047 5.19531C6.48047 4.90234 6.71875 4.67188 7.01172 4.67188C7.15625 4.67188 7.27734 4.71875 7.37891 4.82031L10.3867 7.76172C10.5117 7.88672 10.5703 8.01953 10.5703 8.17969Z" fill="currentColor"></path></svg>`;
                    if (node._isCollapsed) chevron.classList.add('collapsed');
                } else {
                    chevron.style.visibility = 'hidden';
                }
                row.appendChild(chevron);

                const prefix = opt.renderPrefix(node, row);
                if (prefix) row.appendChild(prefix);

                const iconHtml = opt.renderIcon(node, row);
                if (iconHtml) {
                    const iconWrap = document.createElement('div');
                    iconWrap.className = 'pcmc-tree-icon';
                    if (typeof iconHtml === 'string') iconWrap.innerHTML = iconHtml;
                    else iconWrap.appendChild(iconHtml);
                    row.appendChild(iconWrap);
                }

                const nameSpan = document.createElement('div');
                nameSpan.className = 'pcmc-tree-name';
                nameSpan.textContent = node.name || '';
                row.appendChild(nameSpan);

                row.pcmcChevron = chevron;

                const actions = opt.renderActions(node, row);
                if (actions) {
                    actions.classList.add('pcmc-tree-actions');
                    row.appendChild(actions);
                }

                const toggleFolder = () => {
                    node.isCollapsed = !node._isCollapsed;
                    rebuildFlatData();
                    renderVisibleSlice();
                };

                row.onclick = (e) => {
                    if (e.target.closest('.pcmc-tree-actions') || e.target.closest('input[type="checkbox"]') || e.target.tagName === 'BUTTON') return;
                    let preventDefaultToggle = false;
                    if (opt.onRowClick) preventDefaultToggle = opt.onRowClick(node, e, toggleFolder, row);
                    if (!preventDefaultToggle && node._isFolder) toggleFolder();
                };

                chevron.onclick = (e) => {
                    e.stopPropagation();
                    let preventDefaultToggle = false;
                    if (opt.onRowClick) preventDefaultToggle = opt.onRowClick(node, e, toggleFolder, row);
                    if (!preventDefaultToggle) toggleFolder();
                };

                return row;
            };

            const renderVisibleSlice = () => {
                const scrollTop = container.scrollTop;
                const containerHeight = container.clientHeight;

                const startIndex = Math.max(0, Math.floor(scrollTop / opt.rowHeight) - 5);
                const endIndex = Math.min(flatData.length - 1, Math.ceil((scrollTop + containerHeight) / opt.rowHeight) + 5);

                content.innerHTML = '';
                content.style.transform = `translateY(${startIndex * opt.rowHeight}px)`;

                for (let i = startIndex; i <= endIndex; i++) {
                    const node = flatData[i];
                    const row = createRowDOM(node);
                    content.appendChild(row);
                }
                if (typeof opt.onRenderSlice === 'function') {
                    opt.onRenderSlice(container);
                }
            };

            container.onscroll = () => {
                renderVisibleSlice();
            };

            const apiObj = {
                render: (newData) => {
                    if (newData) opt.data = newData;
                    rebuildFlatData();
                    renderVisibleSlice();
                },
                updateOptions: (newOpts) => {
                    Object.assign(opt, newOpts);
                },
                getFlatData: () => flatData
            };

            if (opt.data && opt.data.length > 0) {
                apiObj.render();
            }

            return apiObj;
        },
        humanizeCommand: function(cmd) {
            if (!cmd) return '';
            if (cmd.startsWith('command:macro:') || cmd.startsWith('macro:')) {
                let name = cmd.replace(/^command:macro:/i, '').replace(/^macro:/i, '').replace(/_\d+$/, '').replace(/_/g, ' ');
                return `[Macro] ${name}`;
            }
            let name = cmd.includes(':') ? cmd.split(':').slice(1).join(':') : cmd;
            return name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        },
        renderCommandIcon: function(commandId, modDir, options = {}) {
            if (!commandId) return '';
            const isMacro = commandId.startsWith('command:macro:') || commandId.startsWith('macro:') || commandId.toUpperCase().startsWith('MACRO');
            if (isMacro) {
                let raw = commandId.replace(/^command:macro:/i, '').replace(/^macro:/i, '').replace(/_\d+$/, '');
                let shortName = raw.replace(/_/g, ' ').trim().substring(0, 4).toUpperCase() || 'MACR';
                if (options.asElement) {
                    const el = document.createElement('div');
                    el.className = 'pcmc-macro-badge';
                    el.style.cssText = 'font-size: 9.5px; font-weight: 700; color: rgba(255,255,255,0.9); letter-spacing: 0.5px; text-shadow: 0 1px 2px rgba(0,0,0,0.8); text-align: center; white-space: nowrap; user-select: none;';
                    el.textContent = shortName;
                    return el;
                }
                return `<div class="pcmc-macro-badge" style="font-size: 9.5px; font-weight: 700; color: rgba(255,255,255,0.9); letter-spacing: 0.5px; text-shadow: 0 1px 2px rgba(0,0,0,0.8); text-align: center; white-space: nowrap; user-select: none;">${escapeHtml(shortName)}</div>`;
            }

            const iconHtml = window.PCMC_IconManager ? window.PCMC_IconManager.getCommandIcon(commandId, modDir) : '';
            if (options.asElement) {
                const wrap = document.createElement('span');
                wrap.className = 'pcmc-command-icon-wrap';
                wrap.style.cssText = 'display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 14px;';
                if (iconHtml) wrap.innerHTML = iconHtml;
                else wrap.textContent = commandId.substring(0, 2).toUpperCase();
                return wrap;
            }
            return iconHtml || `<span style="font-size: 10px; font-weight: 700;">${escapeHtml(commandId.substring(0, 2).toUpperCase())}</span>`;
        },
        createCommandPicker: function(options = {}) {
            const initialValue = options.value || '';
            const onChange = options.onChange || (() => {});
            const labelInput = options.labelInput || null;
            const filterFn = typeof options.filter === 'function' ? options.filter : null;
            const modDir = options.modDir || null;
            const placeholder = options.placeholder || (typeof t === 'function' ? t('lbl_search') : null) || 'Search...';

            const formatCmd = (cmd) => cmd && cmd.includes(':') ? cmd.split(':').slice(1).join(':') : (cmd || '');
            let dropdown = null;
            let allCommands = window.PCMC_Commands && typeof window.PCMC_Commands.getAvailableCommands === 'function'
                ? window.PCMC_Commands.getAvailableCommands()
                : [];
            if (filterFn) allCommands = allCommands.filter(filterFn);

            let filteredCommands = [], selectedIndex = -1;
            const ITEM_HEIGHT = 28, VISIBLE_ITEMS = 6, BUFFER = 3;

            const wrapper = window.PCMC_UI.createSearchInput({
                placeholder: placeholder,
                value: formatCmd(initialValue),
                variant: 'contained',
                width: options.width || '100%',
                onChange: (val) => {
                    if (!dropdown) openDropdown();
                    filterCommands(val, true);
                    if (dropdown) dropdown.renderVisible();
                    let newCmd = val;
                    if (!newCmd.includes(':') && newCmd.trim() !== '') newCmd = 'command:' + newCmd;
                    onChange(newCmd);
                    updateSearchIcon(newCmd);
                },
                onClear: () => {
                    filterCommands('', true);
                    if (dropdown) dropdown.renderVisible();
                    onChange('');
                    if (labelInput) labelInput.value = '';
                    updateSearchIcon('');
                }
            });
            wrapper.style.flex = '1';
            wrapper.style.minWidth = '0';
            const input = wrapper.input;
            input.style.textOverflow = 'ellipsis';

            const searchIconEl = wrapper.querySelector('.pcmc-search-icon');
            const defaultSearchSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';

            const outsideClickListener = (e) => {
                if (!wrapper.contains(e.target) && dropdown && !dropdown.contains(e.target)) {
                    closeDropdown();
                }
            };

            function updateSearchIcon(cmd) {
                if (!searchIconEl) return;
                if (cmd && cmd.trim() !== '') {
                    const iconHtml = window.PCMC_UI.renderCommandIcon(cmd, modDir);
                    searchIconEl.innerHTML = `<span style="display:flex; align-items:center; opacity:1; width:14px; height:14px; justify-content:center; color:rgb(var(--neutral-200))">${iconHtml}</span>`;
                } else {
                    searchIconEl.innerHTML = defaultSearchSvg;
                }
            }
            updateSearchIcon(initialValue);

            function closeDropdown() {
                if (dropdown) {
                    dropdown.remove();
                    dropdown = null;
                    selectedIndex = -1;
                    document.removeEventListener('mousedown', outsideClickListener);
                }
            }

            function selectItem(cmd) {
                input.value = formatCmd(cmd);
                if (wrapper.clearBtn) wrapper.clearBtn.style.display = input.value ? 'flex' : 'none';
                onChange(cmd);
                updateSearchIcon(cmd);
                if (labelInput && cmd) {
                    const humanized = window.PCMC_UI.humanizeCommand ? window.PCMC_UI.humanizeCommand(cmd) : formatCmd(cmd);
                    if (humanized && (!labelInput.value || labelInput.value === 'New Command')) {
                        labelInput.value = humanized;
                        labelInput.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                }
                closeDropdown();
            }

            function openDropdown() {
                if (dropdown) return;
                if (window.PCMC_Commands && typeof window.PCMC_Commands.getAvailableCommands === 'function') {
                    let cmds = window.PCMC_Commands.getAvailableCommands();
                    if (filterFn) cmds = cmds.filter(filterFn);
                    allCommands = cmds;
                }

                dropdown = document.createElement('div');
                dropdown.className = 'pcmc-window pcmc-scroll-area';
                dropdown.style.cssText = `position: fixed; z-index: 100100; width: ${wrapper.offsetWidth}px; max-height: ${ITEM_HEIGHT * VISIBLE_ITEMS}px; overflow-y: auto; overflow-x: hidden; display: block; border: 1px solid rgb(var(--neutral-600)); box-shadow: 0 10px 30px rgba(0,0,0,0.5);`;

                const spacer = document.createElement('div');
                spacer.style.width = '1px';
                const listContent = document.createElement('div');
                listContent.style.position = 'absolute';
                listContent.style.top = '0';
                listContent.style.left = '0';
                listContent.style.right = '0';

                dropdown.append(spacer, listContent);
                document.body.appendChild(dropdown);

                const rect = wrapper.getBoundingClientRect();
                let top = rect.bottom + 2;
                if (top + (ITEM_HEIGHT * VISIBLE_ITEMS) > window.innerHeight) {
                    top = rect.top - (ITEM_HEIGHT * VISIBLE_ITEMS) - 2;
                }
                dropdown.style.top = top + 'px';
                dropdown.style.left = rect.left + 'px';

                function renderVisible() {
                    if (!dropdown) return;
                    spacer.style.height = `${filteredCommands.length * ITEM_HEIGHT}px`;
                    const scrollTop = dropdown.scrollTop;
                    const clientHeight = dropdown.clientHeight || (ITEM_HEIGHT * VISIBLE_ITEMS);
                    const startIndex = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - BUFFER);
                    const endIndex = Math.min(filteredCommands.length, Math.floor((scrollTop + clientHeight) / ITEM_HEIGHT) + BUFFER + 1);
                    listContent.innerHTML = '';
                    listContent.style.transform = `translateY(${startIndex * ITEM_HEIGHT}px)`;

                    for (let i = startIndex; i < endIndex; i++) {
                        const cmd = filteredCommands[i];
                        const isSelected = (i === selectedIndex);
                        const item = document.createElement('div');
                        item.style.cssText = `height: ${ITEM_HEIGHT}px; display: flex; align-items: center; padding: 0 8px; cursor: pointer; color: rgb(var(--neutral-200)); font-size: 12px; gap: 8px; box-sizing: border-box; background-color: ${isSelected ? 'rgb(var(--accent-600) / 0.8)' : 'transparent'};`;
                        item.onmouseover = () => {
                            if (selectedIndex !== i) {
                                selectedIndex = i;
                                renderVisible();
                            }
                        };
                        const iconHtml = window.PCMC_UI.renderCommandIcon(cmd, modDir);
                        item.innerHTML = `<span style="display:flex;align-items:center; opacity:0.7; width:14px; height:14px; justify-content:center;">${iconHtml}</span><span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></span>`;
                        item.lastChild.textContent = formatCmd(cmd);
                        item.onmousedown = (e) => {
                            e.preventDefault();
                            selectItem(cmd);
                        };
                        listContent.appendChild(item);
                    }
                }

                dropdown.onscroll = () => requestAnimationFrame(renderVisible);
                filterCommands(input.value, false);
                renderVisible();
                dropdown.renderVisible = renderVisible;
                document.addEventListener('mousedown', outsideClickListener);
            }

            function filterCommands(query, resetSelection) {
                const lowerQuery = (query || '').toLowerCase();
                filteredCommands = allCommands.filter(c => formatCmd(c).toLowerCase().includes(lowerQuery));
                if (resetSelection) selectedIndex = filteredCommands.length > 0 ? 0 : -1;
                if (dropdown && resetSelection) dropdown.scrollTop = 0;
            }

            input.onfocus = openDropdown;
            input.onclick = openDropdown;
            input.onkeydown = (e) => {
                if (!dropdown) {
                    if (e.key === 'ArrowDown') openDropdown();
                    return;
                }
                if (e.key === 'Escape') {
                    closeDropdown();
                    input.blur();
                    e.stopPropagation();
                } else if (e.key === 'Enter') {
                    if (selectedIndex >= 0 && selectedIndex < filteredCommands.length) {
                        selectItem(filteredCommands[selectedIndex]);
                    } else {
                        closeDropdown();
                        input.blur();
                    }
                    e.stopPropagation();
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (selectedIndex < filteredCommands.length - 1) {
                        selectedIndex++;
                        scrollIntoView();
                    }
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (selectedIndex > 0) {
                        selectedIndex--;
                        scrollIntoView();
                    }
                }
            };

            function scrollIntoView() {
                if (!dropdown) return;
                const itemTop = selectedIndex * ITEM_HEIGHT;
                const itemBottom = itemTop + ITEM_HEIGHT;
                if (itemTop < dropdown.scrollTop) dropdown.scrollTop = itemTop;
                else if (itemBottom > dropdown.scrollTop + dropdown.clientHeight) dropdown.scrollTop = itemBottom - dropdown.clientHeight;
                dropdown.renderVisible();
            }

            const stopP = (ev) => ev.stopPropagation();
            input.addEventListener('keydown', stopP);
            input.addEventListener('keyup', stopP);
            input.addEventListener('keypress', stopP);

            wrapper.setValue = (cmd) => {
                input.value = formatCmd(cmd);
                if (wrapper.clearBtn) wrapper.clearBtn.style.display = input.value ? 'flex' : 'none';
                updateSearchIcon(cmd);
            };

            return wrapper;
        }
    });
})();

