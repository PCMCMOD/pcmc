// #core/ui_base.js
// Base UI utilities, colors, window manager, tooltips, dialogs
;(function() {
    'use strict';
    window.PCMC_UI = window.PCMC_UI || {};

    const colorResolveCache = new Map();
    function clearColorCache() {
        colorResolveCache.clear();
    }
    window.addEventListener('pcmc:theme-changed', clearColorCache);
    if (typeof MutationObserver !== 'undefined') {
        const themeObserver = new MutationObserver((mutations) => {
            for (let i = 0; i < mutations.length; i++) {
                const added = mutations[i].addedNodes;
                for (let j = 0; j < added.length; j++) {
                    if (added[j].id === 'theme-engine-styles' || added[j].nodeName === 'STYLE') {
                        clearColorCache();
                        return;
                    }
                }
            }
        });
        themeObserver.observe(document.head, { childList: true, subtree: true });
    }

    /**
     * Builds [iconSpan?, labelSpan] for list rows. Icon markup is trusted SVG from IconManager;
     * the label is always text, because it carries user data (preset, macro, file names).
     * @param {string} iconSource Icon name for PCMC_IconManager, or ready SVG markup when `isMarkup`.
     * @param {string} text
     * @param {string} [labelClass]
     * @param {boolean} [isMarkup]
     * @returns {HTMLElement[]}
     */
    PCMC_INTERNAL.buildIconLabel = function(iconSource, text, labelClass, isMarkup) {
        const nodes = [];
        const iconHtml = !iconSource ? '' : (isMarkup ? iconSource
            : (window.PCMC_IconManager ? window.PCMC_IconManager.getIcon(iconSource) : ''));
        if (iconHtml) {
            const icon = document.createElement('span');
            icon.className = 'pcmc-select-option-icon';
            icon.style.cssText = 'display:flex; align-items:center; justify-content:center; width:14px; height:14px; opacity:0.7; flex-shrink:0;';
            icon.innerHTML = iconHtml;
            nodes.push(icon);
        }
        const label = document.createElement('span');
        if (labelClass) label.className = labelClass;
        label.style.cssText = 'overflow:hidden; text-overflow:ellipsis; white-space:nowrap;';
        label.textContent = text == null ? '' : String(text);
        nodes.push(label);
        return nodes;
    };

    Object.assign(window.PCMC_UI, {
        version: '2.2.5',
        ready: true,
        colors: [
            '#ef4444', '#b91c1c', '#f97316', '#c2410c', '#ed593d',
            '#facc15', '#a16207', '#eab308', '#84cc16', '#15803d', '#22c55e', '#10b981', '#3ded7d',
            '#14b8a6', '#0f766e', '#06b6d4', '#0ea5e9', '#3b82f6', '#1d4ed8', '#3dc5ed',
            '#6366f1', '#4338ca', '#8b5cf6', '#7c3aed', '#a855f7',
            '#d946ef', '#a21caf', '#ec4899', '#be123c',
            '#ffffff', '#fafafa', '#f5f5f5', '#eeeeee', '#e5e5e5',
            '#dcdcdc', '#d2d2d2', '#cccccc', '#999999', '#666666',
            '#444444', '#262626', '#1e1e1e', '#171717', '#0f0f0f', '#000000'
        ],
        injectColorPalette: function() {
            if (document.getElementById('pcmc-colors')) return;
            const dl = document.createElement('datalist');
            dl.id = 'pcmc-colors';
            this.colors.forEach(c => {
                const op = document.createElement('option');
                op.value = c;
                dl.appendChild(op);
            });
            document.body.appendChild(dl);
        },
        hexToRgbString: function(hex) {
            const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
            return result ? (parseInt(result[1], 16) + ' ' + parseInt(result[2], 16) + ' ' + parseInt(result[3], 16)) : '0 0 0';
        },
        hexToRgba: function(hex, alpha) {
            if (!hex) return `rgba(0,0,0,${alpha !== undefined ? alpha : 1})`;
            let r = 0, g = 0, b = 0;
            if (hex.startsWith('#')) {
                const clean = hex.slice(1);
                if (clean.length === 3) {
                    r = parseInt(clean[0] + clean[0], 16);
                    g = parseInt(clean[1] + clean[1], 16);
                    b = parseInt(clean[2] + clean[2], 16);
                } else if (clean.length >= 6) {
                    r = parseInt(clean.slice(0, 2), 16);
                    g = parseInt(clean.slice(2, 4), 16);
                    b = parseInt(clean.slice(4, 6), 16);
                }
            } else {
                return hex;
            }
            return `rgba(${r}, ${g}, ${b}, ${alpha !== undefined ? alpha : 1})`;
        },
        resolveCssVarColorToHex: function(colorString) {
            if (!colorString) return '#000000';
            if (/^#[0-9a-f]{6}$/i.test(colorString)) return colorString;
            if (/^#[0-9a-f]{3}$/i.test(colorString)) return '#' + colorString.substring(1).split('').map(c => c + c).join('');
            if (colorResolveCache.has(colorString)) return colorResolveCache.get(colorString);

            const tempEl = document.createElement('div');
            tempEl.style.color = colorString;
            tempEl.style.display = 'none';
            document.body.appendChild(tempEl);
            const computedColor = window.getComputedStyle(tempEl).color;
            document.body.removeChild(tempEl);

            const rgb = computedColor.match(/\d+/g);
            if (!rgb || rgb.length < 3) {
                colorResolveCache.set(colorString, '#000000');
                return '#000000';
            }
            const toHex = (c) => ('0' + parseInt(c, 10).toString(16)).slice(-2);
            const hex = `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
            colorResolveCache.set(colorString, hex);
            return hex;
        },
        getHighestZIndex: function() {
            let maxZ = 10050;
            document.querySelectorAll('.pcmc-window').forEach(w => {
                const z = parseInt(window.getComputedStyle(w).zIndex) || 0;
                if (z < 90000 && z > maxZ) {
                    maxZ = z;
                }
            });
            return maxZ;
        },
        preventGlobalHotkeys: function(el) {
            if (!el) return;
            ['keydown', 'keyup', 'keypress'].forEach(evt => el.addEventListener(evt, e => e.stopPropagation()));
        },
        bringWindowToFront: function(windowElement) {
            const newZ = this.getHighestZIndex() + 1;
            windowElement.style.zIndex = newZ;
        },
        makeResizable: function(el, options = {}) {
            const opt = Object.assign({ minWidth: 250, minHeight: 200, handles: 'all', onResize: () => {}, onResizeEnd: () => {} }, options);
            const positions = {
                'top': 'top:-4px; left:0; width:100%; height:8px; cursor:n-resize;',
                'bottom': 'bottom:-4px; left:0; width:100%; height:8px; cursor:s-resize;',
                'left': 'top:0; left:-4px; width:8px; height:100%; cursor:w-resize;',
                'right': 'top:0; right:-4px; width:8px; height:100%; cursor:e-resize;',
                'top-left': 'top:-6px; left:-6px; width:14px; height:14px; cursor:nw-resize;',
                'top-right': 'top:-6px; right:-6px; width:14px; height:14px; cursor:ne-resize;',
                'bottom-left': 'bottom:-6px; left:-6px; width:14px; height:14px; cursor:sw-resize;',
                'bottom-right': 'bottom:-6px; right:-6px; width:14px; height:14px; cursor:se-resize;'
            };
            const activeHandles = opt.handles === 'all' ? Object.keys(positions) : opt.handles.split(',');

            activeHandles.forEach(h => {
                const handle = document.createElement('div');
                handle.style.cssText = `position:absolute; z-index:10010; ${positions[h.trim()]}`;
                el.appendChild(handle);

                handle.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const startX = e.clientX, startY = e.clientY;
                    const startW = el.offsetWidth, startH = el.offsetHeight;

                    const computed = window.getComputedStyle(el);
                    if (computed.bottom !== 'auto' && computed.bottom !== '0px') {
                        el.style.top = (window.innerHeight - el.offsetHeight - parseFloat(computed.bottom)) + 'px';
                        el.style.bottom = 'auto';
                    }
                    if (computed.right !== 'auto' && computed.right !== '0px') {
                        el.style.left = (window.innerWidth - el.offsetWidth - parseFloat(computed.right)) + 'px';
                        el.style.right = 'auto';
                    }
                    const startTop = el.offsetTop, startLeft = el.offsetLeft;

                    const prevTransition = el.style.transition;
                    const prevUserSelect = document.body.style.userSelect;
                    el.style.transition = 'none';
                    document.body.style.userSelect = 'none';

                    let rafId = null;
                    let targetW = startW, targetH = startH, targetTop = startTop, targetLeft = startLeft;
                    let applyLeft = false, applyTop = false;

                    const onMouseMove = (ev) => {
                        const dx = ev.clientX - startX;
                        const dy = ev.clientY - startY;
                        const type = h.trim();

                        let newW = startW, newH = startH, newTop = startTop, newLeft = startLeft;
                        if (type.includes('right')) newW = startW + dx;
                        if (type.includes('bottom')) newH = startH + dy;
                        if (type.includes('left')) { newW = startW - dx; newLeft = startLeft + dx; }
                        if (type.includes('top')) { newH = startH - dy; newTop = startTop + dy; }

                        if (newW >= opt.minWidth) {
                            targetW = newW;
                            if (type.includes('left')) { targetLeft = newLeft; applyLeft = true; }
                        }
                        if (newH >= opt.minHeight) {
                            targetH = newH;
                            if (type.includes('top')) { targetTop = newTop; applyTop = true; }
                        }

                        if (!rafId) {
                            rafId = requestAnimationFrame(() => {
                                rafId = null;
                                el.style.width = targetW + 'px';
                                el.style.height = targetH + 'px';
                                if (applyLeft) el.style.left = targetLeft + 'px';
                                if (applyTop) el.style.top = targetTop + 'px';
                                if (typeof opt.onResize === 'function') opt.onResize(targetW, targetH);
                            });
                        }
                    };

                    const onMouseUp = () => {
                        if (rafId) {
                            cancelAnimationFrame(rafId);
                            rafId = null;
                        }
                        document.removeEventListener('mousemove', onMouseMove);
                        document.removeEventListener('mouseup', onMouseUp);
                        el.style.transition = prevTransition;
                        document.body.style.userSelect = prevUserSelect;
                        opt.onResizeEnd();
                    };
                    document.addEventListener('mousemove', onMouseMove);
                    document.addEventListener('mouseup', onMouseUp);
                });
            });
        },
        /**
         * Makes `el` draggable by `handle`, clamped to the window.
         * Document listeners live only during a drag so removed windows are not retained.
         * @param {HTMLElement} el
         * @param {HTMLElement} handle
         */
        makeDraggable: function(el, handle) {
            const isInteractive = (t) => t.tagName === 'BUTTON' || t.tagName === 'INPUT' || t.tagName === 'LABEL' ||
                t.classList.contains('pcmc-switch-slider') || !!t.closest('button');
            const clamp = (v, max) => Math.max(0, Math.min(v, max));

            handle.addEventListener('mousedown', function(e) {
                if (isInteractive(e.target)) return;
                document.querySelectorAll('.pcmc-custom-select-dropdown').forEach(d => { d.style.display = 'none'; });
                const rect = el.getBoundingClientRect();
                const offX = e.clientX - rect.left;
                const offY = e.clientY - rect.top;
                const prevCursor = el.style.cursor;
                el.style.cursor = 'grabbing';
                el.style.transition = 'none';

                const onMove = (ev) => {
                    el.style.left = clamp(ev.clientX - offX, window.innerWidth - el.offsetWidth) + 'px';
                    el.style.top = clamp(ev.clientY - offY, window.innerHeight - el.offsetHeight) + 'px';
                    el.style.transform = 'none';
                };
                const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                    el.style.cursor = prevCursor;
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
            });
        },
        showToast: function(message, type = 'info') {
            let container = document.getElementById('pcmc-toast-container');
            if (!container) {
                container = document.createElement('div');
                container.id = 'pcmc-toast-container';
                container.style.cssText = 'position: fixed; bottom: 20px; right: 20px; display: flex; flex-direction: column-reverse; gap: 8px; z-index: 1000000; pointer-events: none; align-items: flex-end;';
                document.body.appendChild(container);
            }

            const toast = document.createElement('div');
            toast.className = `pcmc-toast pcmc-toast-${type}`;
            toast.textContent = message;
            toast.style.position = 'relative';
            toast.style.bottom = 'auto';
            toast.style.right = 'auto';
            toast.style.pointerEvents = 'auto';

            container.appendChild(toast);

            setTimeout(() => { toast.style.transform = 'translateX(0)'; }, 10);
            setTimeout(() => {
                toast.style.transform = 'translateX(120%)';
                toast.style.opacity = '0';
                setTimeout(() => {
                    toast.remove();
                    if (container.children.length === 0) {
                        container.remove();
                    }
                }, 300);
            }, 3000);
        },
        showDialog: function(title, text, buttons) {
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.5); z-index:100100; display:flex; justify-content:center; align-items:center;';
            const win = document.createElement('div');
            win.className = 'pcmc-window';
            win.style.cssText = 'width:400px; padding:20px; box-shadow:0 10px 40px rgba(0,0,0,0.8);';

            const h3 = document.createElement('h3');
            h3.textContent = title;
            h3.style.margin = '0 0 10px 0';

            const p = document.createElement('p');
            p.textContent = text;
            p.style.fontSize = '13px';
            p.style.color = 'rgb(var(--neutral-300))';
            p.style.marginBottom = '20px';

            const btnRow = document.createElement('div');
            btnRow.style.cssText = 'display:flex; justify-content:flex-end; gap:10px;';

            (buttons || []).forEach(b => {
                const btn = document.createElement('button');
                btn.textContent = b.label || b.text || 'OK';
                btn.className = 'pcmc-btn' + (b.primary ? ' pcmc-btn-primary' : '') + (b.danger ? ' pcmc-btn-danger' : '');
                btn.onclick = () => {
                    overlay.remove();
                    if (b.action) b.action();
                    else if (b.onClick) b.onClick();
                };
                btnRow.appendChild(btn);
            });

            win.append(h3, p, btnRow);
            overlay.appendChild(win);
            document.body.appendChild(overlay);
        },
        showPrompt: function(title, defaultValue, callback) {
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.5); z-index:999999; display:flex; align-items:center; justify-content:center;';

            const dialog = document.createElement('div');
            dialog.style.cssText = 'background:rgb(var(--neutral-800, 30,30,30)); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:20px; display:flex; flex-direction:column; gap:16px; min-width:300px; box-shadow:0 8px 32px rgba(0,0,0,0.5);';

            const titleEl = document.createElement('div');
            titleEl.textContent = title;
            titleEl.style.cssText = 'color:white; font-size:14px; font-weight:bold;';

            const inputEl = document.createElement('input');
            inputEl.type = 'text';
            inputEl.value = defaultValue || '';
            inputEl.style.cssText = 'background:rgba(0,0,0,0.2); border:1px solid rgba(255,255,255,0.2); color:white; padding:8px; border-radius:4px; outline:none; font-family:inherit; font-size:14px;';

            const btnRow = document.createElement('div');
            btnRow.style.cssText = 'display:flex; justify-content:flex-end; gap:8px;';

            const cancelBtn = document.createElement('button');
            cancelBtn.textContent = (typeof t === 'function' ? t('lbl_cancel') : null) || 'Cancel';
            cancelBtn.style.cssText = 'background:transparent; border:1px solid rgba(255,255,255,0.2); color:white; padding:6px 16px; border-radius:4px; cursor:pointer;';
            cancelBtn.onclick = () => {
                overlay.remove();
                if (typeof callback === 'function') callback(null);
            };

            const okBtn = document.createElement('button');
            okBtn.textContent = (typeof t === 'function' ? t('lbl_ok') : null) || 'OK';
            okBtn.style.cssText = 'background:rgb(var(--accent-600, 0,120,215)); border:none; color:white; padding:6px 16px; border-radius:4px; cursor:pointer; font-weight:bold;';
            okBtn.onclick = () => {
                overlay.remove();
                if (typeof callback === 'function') callback(inputEl.value);
            };

            const stopKeyProp = (e) => e.stopPropagation();
            inputEl.addEventListener('keydown', (e) => {
                stopKeyProp(e);
                if (e.key === 'Enter') okBtn.onclick();
                if (e.key === 'Escape') cancelBtn.onclick();
            });
            inputEl.addEventListener('keyup', stopKeyProp);
            inputEl.addEventListener('keypress', stopKeyProp);

            btnRow.append(cancelBtn, okBtn);
            dialog.append(titleEl, inputEl, btnRow);
            overlay.append(dialog);
            document.body.append(overlay);

            setTimeout(() => {
                inputEl.focus();
                inputEl.select();
            }, 10);
        }
    });

    // Tooltip Manager
    function initTooltips() {
        if (document.getElementById('pcmc-tooltip')) return;
        const tooltipEl = document.createElement('div');
        tooltipEl.id = 'pcmc-tooltip';
        document.body.appendChild(tooltipEl);

        let tooltipTarget = null;
        let showTimer = null;
        let mouseX = 0, mouseY = 0;

        const updateTooltipPos = () => {
            const placement = tooltipTarget ? tooltipTarget.getAttribute('data-pcmc-placement') : null;
            const rect = tooltipEl.getBoundingClientRect();

            if (placement) {
                const targetRect = tooltipTarget.getBoundingClientRect();
                let x, y;
                switch (placement) {
                    case 'left':
                        x = targetRect.left - rect.width - 6;
                        y = targetRect.top + targetRect.height / 2 - rect.height / 2;
                        break;
                    case 'right':
                        x = targetRect.right + 6;
                        y = targetRect.top + targetRect.height / 2 - rect.height / 2;
                        break;
                    case 'top':
                        x = targetRect.left + targetRect.width / 2 - rect.width / 2;
                        y = targetRect.top - rect.height - 6;
                        break;
                    case 'bottom':
                    default:
                        x = targetRect.left + targetRect.width / 2 - rect.width / 2;
                        y = targetRect.bottom + 6;
                }
                if (x + rect.width > window.innerWidth) x = window.innerWidth - rect.width - 10;
                if (x < 10) x = 10;
                if (y + rect.height > window.innerHeight) y = window.innerHeight - rect.height - 10;
                if (y < 10) y = 10;
                tooltipEl.style.left = x + 'px';
                tooltipEl.style.top = y + 'px';
            } else {
                let x = mouseX + 12;
                let y = mouseY + 15;
                if (x + rect.width > window.innerWidth) x = window.innerWidth - rect.width - 10;
                if (y + rect.height > window.innerHeight) y = mouseY - rect.height - 10;
                tooltipEl.style.left = x + 'px';
                tooltipEl.style.top = y + 'px';
            }
        };

        document.addEventListener('mouseover', (e) => {
            const target = e.target.closest('[title], [data-pcmc-title]');
            if (!target) return;

            if (target.hasAttribute('title')) {
                const titleText = target.getAttribute('title');
                if (titleText && titleText.trim()) {
                    target.setAttribute('data-pcmc-title', titleText);
                }
                target.removeAttribute('title');
            }

            const text = target.getAttribute('data-pcmc-title');
            if (!text) return;

            tooltipTarget = target;
            mouseX = e.clientX;
            mouseY = e.clientY;

            clearTimeout(showTimer);
            showTimer = setTimeout(() => {
                if (tooltipTarget === target) {
                    // textContent: title texts come from native UI and user data (object, preset, file names).
                    tooltipEl.textContent = text;
                    tooltipEl.classList.add('visible');
                    updateTooltipPos();
                }
            }, 180);
        }, true);

        document.addEventListener('mousemove', (e) => {
            mouseX = e.clientX;
            mouseY = e.clientY;
        }, true);

        document.addEventListener('mouseout', (e) => {
            if (tooltipTarget) {
                if (e.relatedTarget && tooltipTarget.contains(e.relatedTarget)) return;
                clearTimeout(showTimer);
                tooltipEl.classList.remove('visible');
                tooltipTarget = null;
            }
        }, true);

        document.addEventListener('mousedown', () => {
            if (tooltipTarget) {
                clearTimeout(showTimer);
                tooltipEl.classList.remove('visible');
                tooltipTarget = null;
            }
        }, true);
    }
    initTooltips();

    // Window Layer System
    document.addEventListener('mousedown', (e) => {
        const win = e.target.closest('.pcmc-window');
        if (win) {
            const currentZ = parseInt(window.getComputedStyle(win).zIndex) || 0;
            if (currentZ < 90000) {
                window.PCMC_UI.bringWindowToFront(win);
            }
        }
    }, true);

    // Global Scroll Optimizer for Blur Effects
    document.addEventListener('scroll', (e) => {
        if (!e.target || !e.target.classList) return;
        if (e.target.classList.contains('overflow-y-auto') || e.target.classList.contains('pcmc-scroll-area')) {
            e.target.classList.add('pcmc-is-scrolling');
            if (e.target._pcmcScrollTimer) clearTimeout(e.target._pcmcScrollTimer);
            e.target._pcmcScrollTimer = setTimeout(() => {
                e.target.classList.remove('pcmc-is-scrolling');
            }, 150);
        }
    }, true);
})();
