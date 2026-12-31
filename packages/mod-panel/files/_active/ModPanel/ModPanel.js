/**
@fileoverview ModPanel.js - Draggable Smart Dock & Sortable Settings
@version 6.3.1
Features: Drag&Drop Panel, Custom Button Sorting, Smart Snapping
@data-map
- Storage: Mods_data/Storage/modPanelSettings.json (button order, visibility, sidebar style)
- Storage: Mods_data/Storage/modPanelPosition.json (dock screen coordinates and alignment)
- Storage: Mods_data/Storage/modPanelCollapsed.json (collapsed state boolean)
*/
(function() {
'use strict';

	const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

	const rawIcons = {
		logo: `<svg width="24" height="24" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><g clip-path="url(#clip0_8228_2777)"><path d="M56.3426 31.0649C54.5647 31.7847 52.8854 33.2041 51.2819 34.2051C48.4043 36.0017 45.2717 37.6205 42.0428 39.0323C40.6158 39.6465 39.1884 40.2607 37.7607 40.8749C37.1818 41.1202 36.2821 41.296 35.97 41.8092C35.578 42.4542 36.6462 44.0528 36.9043 44.5601C37.9078 46.4892 38.9113 48.4184 39.9148 50.3475C40.2521 51.0025 40.7819 52.4953 41.3162 52.8908C41.9089 53.3296 43.1076 52.6078 43.6 52.3718C45.6315 51.3987 47.6877 50.3399 49.7247 49.4392C53.3266 47.8464 56.5779 45.7429 59.7683 43.7296C60.4406 43.3054 62.8604 42.0057 63.0123 41.2901C63.1459 40.6624 62.6047 40.2043 62.3895 39.8628C61.6195 38.643 60.8496 37.4232 60.0797 36.2035C59.2665 34.9145 58.4534 33.6255 57.6402 32.3366C57.3025 31.7985 57.1222 31.1687 56.3426 31.0649ZM28.7034 2.88071L26.5234 3.11428C25.1067 3.42501 23.8029 3.76101 22.6046 4.28213C20.4194 5.23233 18.6394 6.64864 16.7134 7.86355L7.70794 13.7288C6.12139 14.7842 4.50335 15.7807 2.95867 16.869C2.37353 17.2811 1.32229 17.7465 1.0901 18.478C0.880408 19.1386 1.76106 20.6791 1.99843 21.1511L5.21652 27.743C9.53291 36.4883 13.8496 45.2342 18.1667 53.9808C19.3432 56.3598 20.5197 58.7387 21.6962 61.1177C22.1779 62.062 22.435 63.3551 23.6686 63.5572C24.3451 63.6683 25.777 62.7032 26.2898 62.4413C28.4265 61.3859 30.5633 60.3305 32.7 59.2751C33.5281 58.8529 34.6748 58.6069 34.88 57.5622C35.0264 56.8176 33.89 54.9992 33.6083 54.448C32.3194 51.8271 31.0304 49.2059 29.7415 46.5844C29.3774 45.8262 28.0888 43.8123 28.4957 42.7435C28.9487 41.5535 31.2626 39.988 32.3107 39.2399C33.7364 38.2222 35.1731 37.1478 36.6707 36.2035C38.849 34.8297 41.1224 33.4615 42.6917 31.4802C44.1159 29.6818 45.3177 27.7133 46.0914 25.2516C47.3094 21.3764 46.8112 16.6289 45.4166 13.3914C42.8225 7.36942 37.3555 2.8686 28.7034 2.88071ZM41.42 2.72499C40.6127 3.05372 40.1636 3.12362 39.785 3.86689C39.7196 3.99493 39.5625 4.16413 39.6293 4.41189C39.7521 4.86658 40.4546 5.2569 40.7971 5.52784C41.6394 6.19395 42.4269 7.08913 43.055 7.96736C45.2281 11.0062 46.9378 14.4496 48.0638 18.53C48.4894 20.0729 48.7129 21.8297 48.7126 23.7204C48.7126 24.8893 48.405 26.6413 48.8943 27.4835C49.6296 28.7503 52.0189 28.205 53.1245 27.7171C53.7055 27.4607 54.7114 26.971 54.9671 26.3935C55.165 25.9468 55.011 25.1564 54.9152 24.7326C54.6287 23.4692 54.3114 22.4031 53.8512 21.3328C51.6435 16.2015 48.6212 11.2986 45.4426 7.08498C44.5671 5.92474 43.6336 4.83855 42.7436 3.71118C42.4089 3.28729 42.1868 2.72119 41.42 2.72499Z" fill="currentColor"/></g><defs></defs></svg>`,
		gear: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M19.14,12.94c0.04-0.3,0.06-0.61,0.06-0.94c0-0.32-0.02-0.64-0.07-0.94l2.03-1.58c0.18-0.14,0.23-0.41,0.12-0.61 l-1.92-3.32c-0.12-0.22-0.37-0.29-0.59-0.22l-2.39,0.96c-0.5-0.38-1.03-0.7-1.62-0.94L14.4,2.81c-0.04-0.24-0.24-0.41-0.48-0.41 h-3.84c-0.24,0-0.43,0.17-0.47,0.41L9.25,5.35C8.66,5.59,8.12,5.92,7.63,6.29L5.24,5.33c-0.22-0.08-0.47,0-0.59,0.22L2.74,8.87 C2.62,9.08,2.66,9.34,2.86,9.48l2.03,1.58C4.84,11.36,4.8,11.69,4.8,12s0.02,0.64,0.07,0.94l-2.03,1.58 c-0.18,0.14-0.23,0.41-0.12,0.61l1.92,3.32c0.12,0.22,0.37,0.29,0.59,0.22l2.39-0.96c0.5,0.38,1.03,0.7,1.62,0.94l0.36,2.54 c0.05,0.24,0.24,0.41,0.48,0.41h3.84c0.24,0,0.44-0.17,0.47-0.41l0.36-2.54c0.59-0.24,1.13-0.56,1.62-0.94l2.39,0.96 c0.22,0.08,0.47,0,0.59-0.22l1.92-3.32c0.12-0.22,0.07-0.47-0.12-0.61L19.14,12.94z M12,15.6c-1.98,0-3.6-1.62-3.6-3.6 s1.62-3.6,3.6-3.6s3.6,1.62,3.6,3.6S13.98,15.6,12,15.6z"/></svg>`,
		drag_handle: `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="opacity:0.5; cursor:grab;"><path d="M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM8 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/></svg>`
	};

	const ICONS = {};
	Object.keys(rawIcons).forEach(key => {
		if (window.PCMC_IconManager) {
			ICONS[key] = window.PCMC_IconManager.getIcon(key, modDir, rawIcons[key]);
		} else {
			ICONS[key] = rawIcons[key];
		}
	});

    const api = window.__plasticity_mods_api || { storage: { get: () => ({}), set: () => {} }, cache: { get: () => ({}), set: () => {} } };
	
    const langData = {
        "settings_title": "Mod Panel Settings",
        "drag_hint": "Drag items to reorder buttons.",
        "tip_toggle": "Drag to Move / Click to Toggle",
        "tip_config": "Configure Mod Panel",
        "lbl_top_bar_items": "Top Bar Items",
        "lbl_fixed": "Fixed",
        "opt_panel": "Panel",
        "opt_topbar": "Top Bar",
        "lbl_mod_name": "Mod name",
        "lbl_position": "Position",
        "lbl_show": "Show",
        "tab_buttons": "Buttons",
        "tab_appearance": "Appearance",
        "lbl_enable_sidebar": "Enable Sidebar Style",
        "lbl_sync_style_svg": "Sync with Style_SVG",
        "lbl_topbar_integration": "Top Bar Integration",
        "lbl_topbar_alignment": "Top Bar Alignment",
        "opt_align_left": "After Left Sidebar",
        "opt_align_file": "After File Name",
        "opt_align_center": "Center",
        "opt_align_right": "Before Right Sidebar",
        "lbl_custom_bg": "Custom Background",
        "lbl_panel_color": "Panel Color",
        "lbl_bg_opacity": "Bg Opacity",
        "lbl_btn_size": "Button Size",
        "lbl_icon_size": "Icon Size",
        "lbl_spacing": "Spacing",
        "lbl_corner_radius": "Corner Radius",
        "lbl_hover_anim": "Hover Animation",
        "err_no_core": "Mod Panel settings need _PCMC_Core. Enable it and restart Plasticity."
    };

    function loadTranslations() {
        if (typeof api === 'undefined' || !api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;
        // The value becomes part of a file name, so only plain language codes are accepted.
        if (!/^[a-z]{2}(-[a-z]{2})?$/i.test(currentLang)) return;

        const MOD_NAME = 'ModPanel'; // имя JS-файла мода без расширения

        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                api.path.join(baseDir, fileName),                                    // 1. Папка мода (приоритет)
                api.path.join(api.path.dirname(baseDir), 'localization', fileName),  // 2. Общая папка (запасной)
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
    loadTranslations();
    const t = (k) => langData[k] || k;

	const isGhostMode = localStorage.getItem('pcmc_ghost_mode') === '1';
	let userSettings = api.storage.get('modPanelSettings') || {};

	const SIDEBAR_DEFAULTS = {
		panelBgColor: '#222222', panelBgOpacity: 0.8,
		buttonSize: 32, iconSize: 16, buttonSpacing: 4,
		hoverAnimation: false, overrideThemeBg: false,
		radiusTopLeft: 8, radiusTopRight: 8, radiusBottomRight: 8, radiusBottomLeft: 8
	};

	if (typeof userSettings.useSidebarStyle === 'undefined') userSettings.useSidebarStyle = false;
	if (typeof userSettings.syncWithStyleSVG === 'undefined') userSettings.syncWithStyleSVG = true;
	if (!Array.isArray(userSettings.sortOrder)) userSettings.sortOrder = [];
	Object.keys(SIDEBAR_DEFAULTS).forEach(k => {
		if (typeof userSettings[k] === 'undefined') userSettings[k] = SIDEBAR_DEFAULTS[k];
	});

	const POSITION_DEFAULTS = { top: 40, distance: 270, isRightAligned: true, isVertical: false };

	/**
	 * Builds a valid dock position. api.storage.get() returns {} for a missing or broken file,
	 * so every field is checked separately.
	 */
	function normalizePosition(saved) {
		const src = saved && typeof saved === 'object' ? saved : {};
		return {
			top: Number.isFinite(src.top) ? src.top : POSITION_DEFAULTS.top,
			distance: Number.isFinite(src.distance) ? src.distance : POSITION_DEFAULTS.distance,
			isRightAligned: typeof src.isRightAligned === 'boolean' ? src.isRightAligned : POSITION_DEFAULTS.isRightAligned,
			isVertical: src.isVertical === true
		};
	}
	const clamp = (v, min, max) => Math.max(min, Math.min(Math.max(min, max), v));

	/** Runs fn at most once per frame, however many times it is requested. */
	function oncePerFrame(fn) {
		let queued = false;
		return () => {
			if (queued) return;
			queued = true;
			requestAnimationFrame(() => { queued = false; fn(); });
		};
	}

	let panelState = normalizePosition(api.storage.get('modPanelPosition'));

	const DEFAULT_ORDER = [
		'theme-engine-button',
		'mod-manager-button',
		'layout-fixer-button',
		'asset-browser-toggle',
		'macros-button',
		'grid-overlay-button',
		'matcap-toolbar',
		'style-measure-button',
		'mass-calc-button',
		'ls-viewer-btn',
		'plasticity-shortcut-trigger',
		'mod-info-button',
		'command-hub-button',
		'custom-toolbars-button',
		'ui-settings-button',      
		'colorizer-settings-btn',
		'smart-context-menu-button'
	];

	// Launchers that predate the data-pcmc-panel-btn flag. New pcmc-* buttons must set the flag themselves.
	const LEGACY_DOCK_IDS = [
		'pcmc-c4d-sync-btn',
		'pcmc-camera-bookmarks-btn',
		'pcmc-autosave-manager-toggle-btn',
		'pcmc-sample-toggle-btn'
	];

	const BLACKLIST = [
		'mod-master-panel', 'mod-settings-button',
		'root', 'plasticity-root', 'theme-manager-window',
		'theme-engine-editor', 'mod-manager-window', 'pls-veil', 'mod-settings-modal'
	];

	const detectedButtons = new Set();

	function initializeModPanel() {
		if (document.getElementById('mod-master-panel')) return; 

		window.modPanelAPI = {
			setActive: (id, isActive, color) => {
				const btn = document.getElementById(id);
				if (!btn) return;
				if (isActive) {
					if (color) btn.style.setProperty('color', color, 'important');
				} else {
					btn.style.removeProperty('color');
				}
			}
		};

		const masterPanel = document.createElement('div');
		masterPanel.id = 'mod-master-panel';
		document.body.appendChild(masterPanel);

		const innerPanel = document.createElement('div');
		innerPanel.id = 'mod-panel-inner';
		masterPanel.appendChild(innerPanel);
		
		const topbarContainer = document.createElement('div');
		topbarContainer.id = 'pcmc-topbar-container';
		
		function findTopBar() {
			// Old single-row header: menu button and window controls share one .justify-between bar.
			const legacy = document.querySelector('.bg-black-900.justify-between.min-w-0');
			if (legacy) return legacy;
			// New beta splits the header; only the right bar (.bg-black-900.min-w-0) has room for the buttons.
			const splitRight = document.querySelector('button[value="horizontal"]')?.closest('.bg-black-900.min-w-0');
			if (splitRight) return splitRight;
			const byClass = document.querySelector('.relative.flex.w-full.items-center.bg-black-900.min-w-0');
			if (byClass) return byClass;
			const layoutBtn = document.querySelector('button[value="horizontal"]') || document.querySelector('button[value="first"]');
			return layoutBtn ? layoutBtn.closest('.justify-between') : null;
		}

		function injectTopBar() {
			const topBar = findTopBar();
			if (!topBar) return;
			
			topBar.style.position = 'relative';
			
			const align = userSettings.topBarAlignment || 'center';
			
			topbarContainer.style.position = 'relative';
			topbarContainer.style.left = 'auto';
			topbarContainer.style.top = 'auto';
			topbarContainer.style.transform = 'none';
			topbarContainer.style.zIndex = 'auto';
			topbarContainer.style.width = 'auto';
			topbarContainer.style.margin = '';

			const allBtns = Array.from(topBar.querySelectorAll('button'));
			const fileBtn = allBtns.find(b => b.textContent.trim().length > 0 && b.hasAttribute('data-state'));
			const leftSidebarBtn = allBtns[0] !== fileBtn ? allBtns[0] : null;
			const layoutBtn = topBar.querySelector('button[value="horizontal"], button[value="first"]');
			const layoutControlsBlock = layoutBtn ? layoutBtn.closest('div.flex.items-center') : Array.from(topBar.children).find(el => el.tagName === 'DIV' && el.classList.contains('items-center'));
			const winControlsBlock = topBar.querySelector('.flex.h-8') || topBar.querySelector('.justify-end')?.parentElement || topBar.lastElementChild;

			if (align === 'left') {
				if (leftSidebarBtn) leftSidebarBtn.after(topbarContainer); 
				else topBar.prepend(topbarContainer);
			} else if (align === 'file') {
				if (fileBtn) fileBtn.after(topbarContainer); 
				else if (leftSidebarBtn) leftSidebarBtn.after(topbarContainer);
				else topBar.prepend(topbarContainer);
			} else if (align === 'right' || align === 'right_before' || align === 'right_after') {
				if (layoutControlsBlock) layoutControlsBlock.prepend(topbarContainer);
				else if (winControlsBlock && winControlsBlock !== topBar) winControlsBlock.before(topbarContainer);
				else topBar.appendChild(topbarContainer);
			} else {
				topbarContainer.style.position = 'absolute';
				topbarContainer.style.left = '50%';
				topbarContainer.style.top = '50%';
				topbarContainer.style.width = 'max-content';
				topbarContainer.style.margin = '0';
				topbarContainer.style.zIndex = '100';
				
				const dragRegion = topBar.querySelector('.grow');
				if (dragRegion) {
					dragRegion.style.position = 'relative';
					
					const layoutBtn = topBar.querySelector('button[value="horizontal"], button[value="first"]');
					const layoutGroup = layoutBtn ? (layoutBtn.closest('.flex.rounded-lg') || layoutBtn.parentElement) : null;
					const shiftLeft = layoutGroup ? layoutGroup.offsetWidth : 36;
					
					topbarContainer.style.transform = `translate(calc(-50% - ${shiftLeft}px), -50%)`;
					dragRegion.appendChild(topbarContainer);
				} else {
					topbarContainer.style.transform = 'translate(-50%, -50%)';
					topBar.appendChild(topbarContainer);
				}
			}
		}
		
		const scheduleTopBar = oncePerFrame(() => { if (!topbarContainer.isConnected) injectTopBar(); });
		const topBarObserver = new MutationObserver(() => { if (!topbarContainer.isConnected) scheduleTopBar(); });
		topBarObserver.observe(document.body, { childList: true, subtree: true });

		const logoButton = document.createElement('button');
		logoButton.id = 'mod-panel-toggle-button';
		logoButton.innerHTML = ICONS.logo;
		logoButton.title = t('tip_toggle');
		
		detectedButtons.add('mod-panel-toggle-button');
		if (userSettings.sortOrder.indexOf('mod-panel-toggle-button') === -1) {
			userSettings.sortOrder.unshift('mod-panel-toggle-button');
			api.storage.set('modPanelSettings', userSettings);
		}
		
		masterPanel.appendChild(logoButton);
		
		logoButton.addEventListener('contextmenu', (e) => {
			e.preventDefault();
			panelState.isVertical = !panelState.isVertical;
			api.storage.set('modPanelPosition', panelState);
			applyPosition();
		});

		const settingsBtn = document.createElement('button');
		settingsBtn.id = 'mod-settings-button';
		settingsBtn.innerHTML = ICONS.gear;
		settingsBtn.title = t('tip_config');
		masterPanel.appendChild(settingsBtn);

		const applyOrderToDOM = () => {
			const order = userSettings.sortOrder;
			const logoIdx = order.indexOf('mod-panel-toggle-button');
			if (logoIdx === -1 || logoIdx < order.length / 2) {
				logoButton.style.order = -1;
			} else {
				logoButton.style.order = 9998;
			}
			innerPanel.style.order = 0;
			settingsBtn.style.order = 9999;
			
			order.forEach((id, index) => {
				const btn = document.getElementById(id);
				if (btn) {
					const loc = userSettings[id + '_loc'];
					if (loc === 'topbar' && id !== 'mod-panel-toggle-button' && id !== 'mod-settings-button') {
						if (btn.parentNode !== topbarContainer) topbarContainer.appendChild(btn);
						['position', 'width', 'height', 'top', 'bottom', 'left', 'right', 'z-index'].forEach(p => btn.style.removeProperty(p));
						btn.style.order = index;
					} else {
						if (btn.parentNode === topbarContainer) innerPanel.appendChild(btn);
						if (btn.parentNode === innerPanel) btn.style.order = index;
					}
				}
			});
		};

		const applyPosition = () => {
			// Clamped for display only: the saved position survives a temporarily small window.
			const top = clamp(panelState.top, 2, window.innerHeight - 38);
			const distance = clamp(panelState.distance, 2, window.innerWidth - 38);
			masterPanel.style.top = top + 'px';
			masterPanel.style.bottom = 'auto';
			
			masterPanel.classList.remove('vertical');
			masterPanel.classList.remove('align-bottom');

			if (panelState.isVertical) {
				masterPanel.classList.add('vertical');
				if (top > window.innerHeight / 2) {
					masterPanel.classList.add('align-bottom');
					masterPanel.style.top = 'auto';
					masterPanel.style.bottom = (window.innerHeight - top - 36) + 'px';
				}
			}

			if (panelState.isRightAligned) {
				masterPanel.style.right = distance + 'px';
				masterPanel.style.left = 'auto'; 
				masterPanel.classList.add('align-right');
				masterPanel.classList.remove('align-left');
			} else {
				masterPanel.style.left = distance + 'px';
				masterPanel.style.right = 'auto'; 
				masterPanel.classList.add('align-left');
				masterPanel.classList.remove('align-right');
			}

			const placement = panelState.isVertical ? (panelState.isRightAligned ? 'left' : 'right') : 'bottom';
			masterPanel.querySelectorAll('#mod-panel-inner > *, #mod-settings-button, #mod-panel-toggle-button').forEach(el => {
				el.setAttribute('data-pcmc-placement', placement);
			});
		};
		applyPosition();
		window.addEventListener('resize', oncePerFrame(applyPosition));

		logoButton.addEventListener('mousedown', (e) => {
			if (e.button !== 0) return;
			e.preventDefault();

			const logoRect = logoButton.getBoundingClientRect();
			const scaleOffsetX = (logoRect.width - logoButton.offsetWidth) / 2;
			const scaleOffsetY = (logoRect.height - logoButton.offsetHeight) / 2;
			
			const logoScreenLeft = logoRect.left + scaleOffsetX;
			const logoScreenTop = logoRect.top + scaleOffsetY;

			const clickOffsetX = e.clientX - logoScreenLeft;
			const clickOffsetY = e.clientY - logoScreenTop;
			
			const startX = e.clientX;
			const startY = e.clientY;

			const wasCollapsed = masterPanel.classList.contains('collapsed');
			let isDragging = false;

			const onMouseMove = (moveEvent) => {
				if (!isDragging) {
					if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 3) {
						isDragging = true;
						
						masterPanel.style.setProperty('transition', 'none', 'important');
						
						void masterPanel.offsetWidth; 

						masterPanel.classList.add('collapsed');

						masterPanel.style.right = 'auto';
						masterPanel.style.bottom = 'auto';
					} else {
						return;
					}
				}

				let newX = Math.round(moveEvent.clientX - clickOffsetX - 2);
				let newY = Math.round(moveEvent.clientY - clickOffsetY - 2);

				const w = document.documentElement.clientWidth;
				const h = document.documentElement.clientHeight;

				if (newX < 2) newX = 2;
				else if (newX > w - 38) newX = w - 38;

				if (newY < 2) newY = 2;
				else if (newY > h - 38) newY = h - 38;

				masterPanel.style.left = newX + 'px';
				masterPanel.style.top = newY + 'px';
			};

			const onMouseUp = () => {
				document.removeEventListener('mousemove', onMouseMove);
				document.removeEventListener('mouseup', onMouseUp);

				requestAnimationFrame(() => {
					masterPanel.style.removeProperty('transition');
					masterPanel.style.transition = ''; 
				});

				if (!isDragging) {
					if (wasCollapsed) masterPanel.classList.remove('collapsed');
					else masterPanel.classList.add('collapsed');
					api.storage.set('modPanelCollapsed', masterPanel.classList.contains('collapsed'));
				} else {
					const currentLeft = parseFloat(masterPanel.style.left);
					const currentTop = parseFloat(masterPanel.style.top);
					const currentWidth = masterPanel.getBoundingClientRect().width; 
					const centerX = currentLeft + currentWidth / 2;
					const isRight = centerX > document.documentElement.clientWidth / 2;

					panelState.top = currentTop;
					panelState.isRightAligned = isRight;

					if (isRight) {
						const distRight = document.documentElement.clientWidth - (currentLeft + currentWidth);
						panelState.distance = distRight;
					} else {
						const distLeft = currentLeft;
						panelState.distance = distLeft;
					}

					if (!wasCollapsed) masterPanel.classList.remove('collapsed');
					
					api.storage.set('modPanelPosition', panelState);
					applyPosition();
				}
			};

			document.addEventListener('mousemove', onMouseMove);
			document.addEventListener('mouseup', onMouseUp);
		});

		settingsBtn.onclick = (e) => {
			e.stopPropagation();
			e.preventDefault();
			openSettingsModal();
		};

		if (api.storage.get('modPanelCollapsed') === true) masterPanel.classList.add('collapsed');

		const styles = `
			#mod-master-panel {
				position: fixed; z-index: 9999;
				display: flex; align-items: center; justify-content: center;
				gap: 4px; padding: 0;
				transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
				pointer-events: none;
				box-sizing: border-box !important;
			}
			#mod-master-panel > * { pointer-events: auto; }
			
			#mod-panel-inner {
				display: flex; align-items: center; justify-content: center;
				gap: 4px; padding: 0;
				transition: all 0.3s ease;
				border-radius: 10px;
			}
			
			#mod-panel-inner > *:not(#mod-panel-toggle-button) {
				position: relative !important; top: auto !important; left: auto !important; right: auto !important; bottom: auto !important;
				transform: none !important; margin: 0 !important;
				
				background: rgba(255, 255, 255, 0.08) !important;
				border: 1px solid rgba(255, 255, 255, 0.15) !important;
				color: rgb(var(--neutral-200)) !important;
				
				backdrop-filter: blur(15px) !important;
				-webkit-backdrop-filter: blur(15px) !important;

				height: 32px !important; width: 32px !important; padding: 0 !important;
				display: flex !important; align-items: center !important; justify-content: center !important;
				border-radius: 10px !important; white-space: nowrap !important; flex-shrink: 0 !important;
				transition: max-width 0.3s ease, opacity 0.2s, padding 0.3s;
				opacity: 1; pointer-events: auto; max-width: 200px;
			}
			
			#mod-settings-button {
				background: transparent !important; border: none !important;
				height: 32px; width: 32px; display: flex; align-items: center; justify-content: center;
				color: #666; cursor: pointer; transition: 0.2s; flex-shrink: 0;
			}
			#mod-settings-button:hover { color: #fff; transform: scale(1.1); }
			
			#mod-panel-toggle-button {
				background: transparent !important; border: none !important; padding: 0; margin: 0;
				height: 32px; width: 32px; cursor: pointer;
				display: flex; align-items: center; justify-content: center; flex-shrink: 0;
				transition: transform 0.1s ease; border-radius: 50% !important;
				color: #666; z-index: 10;
			}
			#mod-panel-toggle-button .pcmc-icon-mask { width: 24px; height: 24px; color: rgb(var(--accent-600, 5 150 105)); }
			#mod-panel-toggle-button:hover { transform: scale(1.15); color: #fff; }
			
			#mod-master-panel.collapsed #mod-panel-inner { display: none !important; }
			#mod-master-panel.collapsed #mod-panel-toggle-button { order: -9999 !important; }
			#mod-master-panel.collapsed #mod-settings-button { display: none !important; }
			
			#mod-master-panel.align-left, #mod-master-panel.align-left #mod-panel-inner { flex-direction: row; }
			#mod-master-panel.align-right, #mod-master-panel.align-right #mod-panel-inner { flex-direction: row-reverse; }
			#mod-settings-button .pcmc-icon-mask, #mod-settings-button svg { width: 14px; height: 14px; }
			
			/* Vertical Mode */
			#mod-master-panel.vertical, #mod-master-panel.vertical #mod-panel-inner { flex-direction: column !important; width: auto !important; height: auto !important; }
			#mod-master-panel.vertical.collapsed { height: 36px !important; }
			#mod-master-panel.vertical.align-bottom, #mod-master-panel.vertical.align-bottom #mod-panel-inner { flex-direction: column-reverse !important; }

			/* TopBar Container */
			#pcmc-topbar-container {
				display: flex; align-items: center; gap: 2px; margin: 0 8px; flex-shrink: 0;
				-webkit-app-region: no-drag; pointer-events: auto;
			}
			#pcmc-topbar-container > * {
				position: relative !important; top: auto !important; left: auto !important; right: auto !important; bottom: auto !important;
				height: 24px !important; width: auto !important; min-width: 24px !important; max-width: none !important;
				background: transparent !important; border: none !important; border-radius: 4px !important;
				color: rgb(var(--neutral-400)) !important; margin: 0 !important;
				display: flex !important; align-items: center !important; justify-content: center !important;
				padding: 0 4px !important; transition: background 0.1s, color 0.1s !important;
				box-shadow: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
			}
			#pcmc-topbar-container > *:hover { background: rgb(var(--neutral-100) / 0.1) !important; color: rgb(var(--neutral-200)) !important; }
			#pcmc-topbar-container > *:active { background: rgb(var(--neutral-600)) !important; color: rgb(var(--neutral-50)) !important; }
			#pcmc-topbar-container .pcmc-icon-mask, #pcmc-topbar-container svg { width: 14px !important; height: 14px !important; }

			${isGhostMode ? `
			/* Children set pointer-events: auto, so opacity alone would leave an invisible clickable dock. */
			html:not(.pcmc-ghost-shown) #mod-master-panel, html:not(.pcmc-ghost-shown) #mod-master-panel *,
			html:not(.pcmc-ghost-shown) #pcmc-topbar-container, html:not(.pcmc-ghost-shown) #pcmc-topbar-container * {
				visibility: hidden !important; pointer-events: none !important;
			}` : ''}

			.mod-item-row {
				display: flex; align-items: center; justify-content: space-between;
				padding: 4px 8px; border: 1px solid transparent; border-radius: 4px; 
				background: rgb(var(--neutral-700, 45 45 45) / var(--pcmc-neutral-700-opacity, 1));
				backdrop-filter: blur(var(--pcmc-neutral-700-blur, 0px));
				-webkit-backdrop-filter: blur(var(--pcmc-neutral-700-blur, 0px));
			}
			.mod-item-row:hover { background: rgb(var(--neutral-600, 60 60 60) / var(--pcmc-neutral-600-opacity, 1)); }
			.mod-item-row.dragging { opacity: 0.5; background: rgb(var(--neutral-600, 60 60 60) / var(--pcmc-neutral-600-opacity, 1)); }
			.mod-drag-handle { margin-right: 10px; cursor: grab; display: flex; align-items: center; }
			.mod-drag-handle .pcmc-icon-mask { width: 14px; height: 14px; }
			.mod-item-label { font-size: 13px; color: rgb(var(--neutral-200, 200 200 200)); font-weight: 500; flex: 1; user-select: none; }
			
		`;
		const styleSheet = document.createElement("style");
		styleSheet.innerText = styles;
		document.head.appendChild(styleSheet);


		const getEffectiveSidebarSettings = () => {
			if (!userSettings.syncWithStyleSVG) return { ...SIDEBAR_DEFAULTS, ...userSettings };

			let svgSettings = {};
			if (api && api.storage) svgSettings = api.storage.get('style_svg') || {};
			if (Object.keys(svgSettings).length === 0) {
				const ls = localStorage.getItem('plasticityCustomUISettings');
				if (ls) { try { svgSettings = JSON.parse(ls); } catch(e) {} }
			}
			return { ...SIDEBAR_DEFAULTS, ...svgSettings };
		};

		let lastSidebarCss = null;
		const applySidebarStyleDOM = () => {
			if (userSettings.useSidebarStyle) {
				masterPanel.classList.add('pcmc-sidebar-mode');
				
				const s = getEffectiveSidebarSettings();
				let styleEl = document.getElementById('mod-panel-dynamic-sidebar-style');
				if (!styleEl) {
					styleEl = document.createElement('style');
					styleEl.id = 'mod-panel-dynamic-sidebar-style';
					document.head.appendChild(styleEl);
				}
				
				let bgColorWithOpacity;
				if (!s.overrideThemeBg) {
					bgColorWithOpacity = 'rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-bg-opacity, 0.95))';
				} else {
					if (s.panelBgColor && s.panelBgColor.startsWith('#')) {
						const r = parseInt(s.panelBgColor.slice(1, 3), 16);
						const g = parseInt(s.panelBgColor.slice(3, 5), 16);
						const b = parseInt(s.panelBgColor.slice(5, 7), 16);
						bgColorWithOpacity = `rgba(${r}, ${g}, ${b}, ${s.panelBgOpacity})`;
					} else {
						bgColorWithOpacity = s.panelBgColor || '#222222';
					}
				}

				const css = `
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner {
						background-color: ${bgColorWithOpacity} !important;
						border-radius: ${s.radiusTopLeft}px ${s.radiusTopRight}px ${s.radiusBottomRight}px ${s.radiusBottomLeft}px !important;
						gap: ${s.buttonSpacing}px !important;
						border: 1px solid rgba(255,255,255,0.1) !important;
						backdrop-filter: blur(${s.overrideThemeBg ? '10px' : 'var(--pcmc-blur, 10px)'}) !important;
						-webkit-backdrop-filter: blur(${s.overrideThemeBg ? '10px' : 'var(--pcmc-blur, 10px)'}) !important;
						box-shadow: 0 3px 10px rgba(0,0,0,0.1) !important;
					}
					#mod-master-panel.pcmc-sidebar-mode:not(.vertical) #mod-panel-inner { padding: 4px ${s.buttonSpacing}px !important; width: auto !important; height: ${s.buttonSize + 8}px !important; }
					#mod-master-panel.pcmc-sidebar-mode.vertical #mod-panel-inner { padding: ${s.buttonSpacing}px 4px !important; width: ${s.buttonSize + 8}px !important; height: auto !important; }
					
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner > *:not(#mod-panel-toggle-button) {
						background: transparent !important;
						border: none !important;
						backdrop-filter: none !important;
						-webkit-backdrop-filter: none !important;
						box-shadow: none !important;
						border-radius: 4px !important;
						color: rgb(var(--neutral-400)) !important;
						width: ${s.buttonSize}px !important;
						height: ${s.buttonSize}px !important;
						margin: 0 !important;
						transition: background-color 0.1s, color 0.1s !important;
					}
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner > *:not(#mod-panel-toggle-button):hover {
						background-color: rgba(255, 255, 255, 0.05) !important;
						color: rgb(var(--neutral-200)) !important;
					}
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner > *:not(#mod-panel-toggle-button):active {
						background-color: rgb(var(--accent-600)) !important;
						color: #fff !important;
					}
					
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-toggle-button {
						width: ${s.buttonSize}px !important;
						height: ${s.buttonSize}px !important;
					}
					
					#mod-master-panel.pcmc-sidebar-mode:not(.vertical) #mod-panel-toggle-button {
						margin: 4px 0 !important;
					}
					#mod-master-panel.pcmc-sidebar-mode.vertical #mod-panel-toggle-button {
						margin: 0 4px !important;
					}
					
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner > *:not(#mod-panel-toggle-button) .pcmc-icon-mask,
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner > *:not(#mod-panel-toggle-button) svg {
						width: ${s.iconSize}px !important;
						height: ${s.iconSize}px !important;
					}
					${s.hoverAnimation ? `
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner > *:not(#mod-panel-toggle-button):hover .pcmc-icon-mask,
					#mod-master-panel.pcmc-sidebar-mode #mod-panel-inner > *:not(#mod-panel-toggle-button):hover svg {
						transform: scale(1.333) !important;
						transition: transform 0.1s ease !important;
					}
					` : ''}
					
					#mod-master-panel.pcmc-sidebar-mode #mod-settings-button {
						color: rgba(255, 255, 255, 0.2) !important;
						margin-top: 2px;
					}
					#mod-master-panel.pcmc-sidebar-mode #mod-settings-button:hover {
						color: white !important;
						transform: rotate(45deg) !important;
					}
				`;
				// Rewriting identical CSS would force a style recalculation on every poll.
				if (css !== lastSidebarCss || !styleEl.textContent) {
					styleEl.textContent = css;
					lastSidebarCss = css;
				}
			} else {
				masterPanel.classList.remove('pcmc-sidebar-mode');
				const styleEl = document.getElementById('mod-panel-dynamic-sidebar-style');
				if (styleEl) styleEl.remove();
			}
		};

		const toggleButtonVisibility = (id, isVisible) => {
			const el = document.getElementById(id);
			if (el) {
				if (isVisible) el.style.removeProperty('display');
				else el.style.setProperty('display', 'none', 'important');
			}
		};

		const hasDockFlag = (node) => node.hasAttribute('data-pcmc-panel-btn') || node.hasAttribute('data-pcmc-dock-btn');

		const isExcluded = (node) => node.hasAttribute('data-pcmc-tool') ||
			node.hasAttribute('data-pcmc-no-dock') ||
			node.hasAttribute('data-pcmc-command') ||
			node.hasAttribute('data-pcmc-dialog-btn') ||
			node.classList.contains('pcmc-tool-btn') ||
			node.classList.contains('pcmc-dialog-btn');

		/** Decides whether an element is a mod launcher. Mods that append themselves to the dock are always accepted. */
		const isLauncher = (node) => {
			if (!node.id || BLACKLIST.includes(node.id) || /(window|panel|root|modal)$/.test(node.id)) return false;
			if (isExcluded(node)) return false;
			if (node.parentNode === innerPanel || hasDockFlag(node)) return true;
			if (LEGACY_DOCK_IDS.includes(node.id)) return true;
			if (node.id.startsWith('pcmc-')) return false;
			return DEFAULT_ORDER.includes(node.id) || node.tagName === 'BUTTON';
		};

		/** Makes a launcher known to the settings window and applies its saved visibility and tooltip. */
		const registerLauncher = (node) => {
			detectedButtons.add(node.id);
			if (!userSettings.sortOrder.includes(node.id)) {
				userSettings.sortOrder.push(node.id);
				api.storage.set('modPanelSettings', userSettings);
			}
			toggleButtonVisibility(node.id, userSettings[node.id] !== false);

			if (!node.getAttribute('title') && !node.getAttribute('data-pcmc-title')) {
				const text = node.id.replace(/-button|-toggle|-btn|-window/g, '').replace(/-/g, ' ').trim();
				node.setAttribute('data-pcmc-title', text.charAt(0).toUpperCase() + text.slice(1));
			}
			const placement = panelState.isVertical ? (panelState.isRightAligned ? 'left' : 'right') : 'bottom';
			node.setAttribute('data-pcmc-placement', placement);
		};

		/** Captures a launcher into the dock. Returns true when the button order must be reapplied. */
		const processNode = (node) => {
			if (node.parentNode === masterPanel || node.parentNode === topbarContainer) return false;
			if (node.tagName === 'DIV' && !node.id) {
				const innerBtn = node.querySelector('button');
				if (innerBtn && innerBtn.id && DEFAULT_ORDER.includes(innerBtn.id)) node = innerBtn;
			}
			// Saved Top Bar placement is honoured by id, even for buttons the filter does not capture.
			if (!isLauncher(node)) return !!node.id && userSettings.sortOrder.includes(node.id);

			if (node.parentNode !== innerPanel) innerPanel.appendChild(node);
			registerLauncher(node);
			return true;
		};

		Array.from(innerPanel.children).forEach(processNode);
		Array.from(document.body.children).forEach(processNode);
		const scheduleOrder = oncePerFrame(applyOrderToDOM);
		const observer = new MutationObserver((mutations) => {
			let changed = false;
			mutations.forEach(mutation => {
				mutation.addedNodes.forEach(node => {
					if (node.nodeType === 1 && node.isConnected && processNode(node)) changed = true;
				});
			});
			if (changed) scheduleOrder();
		});
		observer.observe(document.body, { childList: true, subtree: false });
		// Some mods (Notes_Mod, SubD_Engine) append their button to the dock directly.
		observer.observe(innerPanel, { childList: true, subtree: false });

		applyOrderToDOM();
		applySidebarStyleDOM();

		/** Plain notice for the case when the core toast is unavailable. */
		function showCoreNotice() {
			const text = t('err_no_core');
			if (window.PCMC_UI && window.PCMC_UI.showToast) return window.PCMC_UI.showToast(text, 'error');
			const note = document.createElement('div');
			note.textContent = text;
			note.style.cssText = 'position:fixed; top:80px; left:50%; transform:translateX(-50%); z-index:100000; padding:10px 14px; border-radius:6px; background:#222; color:#ddd; font-size:13px;';
			document.body.appendChild(note);
			setTimeout(() => note.remove(), 5000);
		}

		function openSettingsModal() {
			if (!window.PCMC_UI || !window.PCMC_UI.createTabs || !window.PCMC_UI.createColorPicker) {
				showCoreNotice();
				return;
			}
			const old = document.getElementById('mod-settings-modal');
			if (old) old.remove();

			const modal = document.createElement('div');
			modal.id = 'mod-settings-modal';
			modal.className = 'pcmc-window';
			modal.style.cssText = 'width: 460px; max-height: 80vh; display: flex; flex-direction: column;';
			
			const header = document.createElement('div');
			header.className = 'pcmc-window-header';
			header.style.cssText = 'padding: 10px 15px 0 15px; align-items: flex-end;';
			const tabsSlot = document.createElement('div');
			tabsSlot.style.cssText = 'flex-grow: 1; margin-bottom: 0;';
			const closeBtn = document.createElement('button');
			closeBtn.className = 'pcmc-icon-btn';
			closeBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
			closeBtn.style.cssText = 'margin-bottom: 6px; z-index: 1; font-size: 16px;';
			closeBtn.onclick = () => modal.remove();
			header.appendChild(tabsSlot);
			header.appendChild(closeBtn);
			
			const bodyWrap = document.createElement('div');
			bodyWrap.style.cssText = 'display: flex; flex-direction: column; flex-grow: 1; min-height: 0;';

			const itemsContainer = document.createElement('div');
			itemsContainer.style.cssText = 'display: flex; flex-direction: column; gap: 8px; padding-top: 5px;';

			const allIds = Array.from(detectedButtons);
			const sortedList = [...userSettings.sortOrder];
			allIds.forEach(id => {
				if (!sortedList.includes(id)) sortedList.push(id);
			});

			
			const hint = document.createElement('div');
			hint.className = 'pcmc-window-footer';
			hint.style.cssText = 'position: relative; font-size:11px; color:rgb(var(--neutral-500)); justify-content:center; align-items:center;';
			
			hint.innerHTML = ICONS.drag_handle + ` <span>${t('drag_hint')}</span>`;

			const renderList = () => {
				itemsContainer.innerHTML = '';
				
				const panelGroup = document.createElement('div');
				panelGroup.style.cssText = 'display: flex; flex-direction: column; gap: 4px; min-height: 20px;';
				
				const topbarGroup = document.createElement('div');
				topbarGroup.style.cssText = 'display: flex; flex-direction: column; gap: 4px; min-height: 20px; margin-top: 8px;';
				
				const topbarTitle = document.createElement('div');
				topbarTitle.style.cssText = 'font-size: 11px; color: rgb(var(--neutral-400)); font-weight: bold; text-transform: uppercase; padding: 10px 8px 0px; border-top: 1px solid rgb(var(--neutral-700)); margin-top: 4px;';
				topbarTitle.innerText = t('lbl_top_bar_items');

				[panelGroup, topbarGroup].forEach(grp => {
					grp.addEventListener('dragover', (e) => {
						e.preventDefault();
						const draggingItem = document.querySelector('.dragging');
						if (draggingItem && !grp.contains(draggingItem)) {
							grp.appendChild(draggingItem);
						}
					});
				});

				sortedList.forEach((id) => {
					if (!detectedButtons.has(id)) return;

					const row = document.createElement('div');
					row.className = 'mod-item-row';
					row.draggable = true;
					row.dataset.id = id;

					if (id === 'mod-panel-toggle-button') {
						row.style.border = '1px solid rgb(var(--accent-600, 37 99 235))';
						row.style.background = 'rgba(var(--accent-600, 37 99 235), 0.1)';
					}

					const handle = document.createElement('span');
					handle.className = 'mod-drag-handle';
					handle.innerHTML = ICONS.drag_handle;
					
					const iconWrapper = document.createElement('div');
					iconWrapper.className = 'mod-item-icon';
					iconWrapper.style.cssText = 'width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; margin-right: 8px; flex-shrink: 0; color: rgb(var(--neutral-300));';
					
					let iconHTML = '';
					if (id === 'mod-panel-toggle-button') {
						iconHTML = ICONS.logo;
					} else {
						const btn = document.getElementById(id);
						if (btn) {
							const iconEl = btn.querySelector('.pcmc-icon-mask, svg, img');
							if (iconEl) iconHTML = iconEl.outerHTML;
						}
					}
					
					let prettyName = id.replace(/-button|-toggle|-btn|-window|-toolbar/g, '').replace(/-/g, ' ').trim();
					if (!iconHTML) {
						let letter = prettyName ? prettyName.charAt(0).toUpperCase() : '?';
						iconHTML = `<div style="width:18px; height:18px; display:flex; align-items:center; justify-content:center; background:rgba(255,255,255,0.1); border-radius:4px; font-size:11px; font-weight:bold; color:rgb(var(--neutral-200));">${letter}</div>`;
					}
					
					iconWrapper.innerHTML = iconHTML;
					
					if (id === 'mod-panel-toggle-button') {
						iconWrapper.style.color = 'rgb(var(--accent-500))';
					}

					const innerMask = iconWrapper.querySelector('.pcmc-icon-mask');
					if (innerMask) { innerMask.style.width = '16px'; innerMask.style.height = '16px'; }
					const innerSvg = iconWrapper.querySelector('svg');
					if (innerSvg && !innerMask) { innerSvg.style.width = '16px'; innerSvg.style.height = '16px'; }
					const innerImg = iconWrapper.querySelector('img');
					if (innerImg) { innerImg.style.width = '16px'; innerImg.style.height = '16px'; innerImg.style.objectFit = 'contain'; }

					const label = document.createElement('span');
					label.className = 'mod-item-label';
					label.innerText = prettyName.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || id;
					
					const leftGroup = document.createElement('div');
					leftGroup.style.cssText = 'display: flex; align-items: center; flex: 1; overflow: hidden;';
					leftGroup.append(handle, iconWrapper, label);
					row.appendChild(leftGroup);

					let posSelect = null;
					if (id !== 'mod-panel-toggle-button') {
						const posGroup = document.createElement('div');
						posGroup.style.cssText = 'width: 80px; display: flex; justify-content: center; flex-shrink: 0;';
						posSelect = document.createElement('select');
						posSelect.className = 'pcmc-select';
						posSelect.style.cssText = 'width: 75px; font-size: 11px; padding: 2px 4px;';
						posSelect.innerHTML = `<option value="panel">${t('opt_panel')}</option><option value="topbar">${t('opt_topbar')}</option>`;
						posSelect.value = userSettings[id + '_loc'] === 'topbar' ? 'topbar' : 'panel';
						posSelect.onchange = (e) => {
							userSettings[id + '_loc'] = e.target.value;
							api.storage.set('modPanelSettings', userSettings);
							applyOrderToDOM();
							renderList();
						};
						posGroup.appendChild(posSelect);
						
						if (window.PCMC_UI && window.PCMC_UI.convertSelect) {
							const wrapper = window.PCMC_UI.convertSelect(posSelect);
							if (wrapper) {
								const display = wrapper.querySelector('.pcmc-custom-select-display');
								if (display) {
									display.style.padding = '2px 6px';
									display.style.fontSize = '11px';
								}
							}
						}
						
						row.appendChild(posGroup);
						
						const showGroup = document.createElement('div');
						showGroup.style.cssText = 'width: 70px; display: flex; justify-content: center; flex-shrink: 0;';
						const labelSwitch = document.createElement('label');
						labelSwitch.className = 'pcmc-switch pcmc-switch-sm';
						const input = document.createElement('input');
						input.type = 'checkbox';
						input.checked = userSettings[id] !== false;
						const slider = document.createElement('span');
						slider.className = 'pcmc-switch-slider';
						input.onchange = (e) => {
							const isChecked = e.target.checked;
							userSettings[id] = isChecked;
							api.storage.set('modPanelSettings', userSettings);
							const el = document.getElementById(id);
							if (el) {
								if (isChecked) el.style.removeProperty('display');
								else el.style.setProperty('display', 'none', 'important');
							}
							toggleButtonVisibility(id, isChecked);
						};
						labelSwitch.appendChild(input);
						labelSwitch.appendChild(slider);
						showGroup.appendChild(labelSwitch);
						row.appendChild(showGroup);
					} else {
						const emptyPos = document.createElement('div');
						emptyPos.style.cssText = 'width: 80px; display: flex; justify-content: center; flex-shrink: 0;';
						const badge = document.createElement('span');
						badge.style.cssText = 'font-size:10px; color:rgb(var(--accent-500)); padding:2px 6px; background:rgba(var(--accent-500), 0.1); border-radius:4px; font-weight:bold;';
						badge.innerText = t('lbl_fixed');
						emptyPos.appendChild(badge);
						row.appendChild(emptyPos);
						const emptyShow = document.createElement('div');
						emptyShow.style.cssText = 'width: 70px; flex-shrink: 0;';
						row.appendChild(emptyShow);
					}

					if (userSettings[id + '_loc'] === 'topbar' && id !== 'mod-panel-toggle-button' && id !== 'mod-settings-button') {
						topbarGroup.appendChild(row);
					} else {
						panelGroup.appendChild(row);
					}

					row.addEventListener('dragstart', (e) => {
						row.classList.add('dragging');
						e.dataTransfer.effectAllowed = 'move';
					});
					
					row.addEventListener('dragend', () => {
						row.classList.remove('dragging');
						
						if (row.parentNode === topbarGroup && id !== 'mod-panel-toggle-button' && id !== 'mod-settings-button') {
							userSettings[id + '_loc'] = 'topbar';
							if (posSelect) {
								posSelect.value = 'topbar';
								const textSpan = row.querySelector('.pcmc-custom-select-text');
								if (textSpan) textSpan.textContent = posSelect.options[posSelect.selectedIndex].text;
							}
						} else if (row.parentNode === panelGroup) {
							userSettings[id + '_loc'] = 'panel';
							if (posSelect) {
								posSelect.value = 'panel';
								const textSpan = row.querySelector('.pcmc-custom-select-text');
								if (textSpan) textSpan.textContent = posSelect.options[posSelect.selectedIndex].text;
							}
						}

						if (id === 'mod-panel-toggle-button') {
							const siblings = Array.from(panelGroup.children);
							if (siblings.indexOf(row) < siblings.length / 2) panelGroup.prepend(row);
							else panelGroup.append(row);
						} else {
							const logoRow = panelGroup.querySelector('[data-id="mod-panel-toggle-button"]');
							if (logoRow) {
								const siblings = Array.from(panelGroup.children);
								const logoIdx = siblings.indexOf(logoRow);
								if (logoIdx !== 0 && logoIdx !== siblings.length - 1) {
									if (logoIdx < siblings.length / 2) panelGroup.prepend(logoRow);
									else panelGroup.append(logoRow);
								}
							}
						}
						updateRealtimeOrder();
					});

					row.addEventListener('dragover', (e) => {
						e.preventDefault();
						e.stopPropagation();
						const draggingItem = document.querySelector('.dragging');
						if (draggingItem && draggingItem !== row) {
							const bounding = row.getBoundingClientRect();
							const offset = bounding.y + (bounding.height / 2);
							if (e.clientY - offset > 0) {
								row.after(draggingItem);
							} else {
								row.before(draggingItem);
							}
						}
					});
				});
				
				itemsContainer.appendChild(panelGroup);
				itemsContainer.appendChild(topbarTitle);
				itemsContainer.appendChild(topbarGroup);
			};

			const updateRealtimeOrder = () => {
				const newOrder = [];
				const pGroup = itemsContainer.children[0];
				const tGroup = itemsContainer.children[2];
				
				if (pGroup) pGroup.querySelectorAll('.mod-item-row').forEach(row => newOrder.push(row.dataset.id));
				if (tGroup) tGroup.querySelectorAll('.mod-item-row').forEach(row => newOrder.push(row.dataset.id));
				
				userSettings.sortOrder.forEach(id => {
					if (!newOrder.includes(id)) newOrder.push(id);
				});

				userSettings.sortOrder = newOrder;
				api.storage.set('modPanelSettings', userSettings);
				applyOrderToDOM();
			};

			renderList();

			const tabsData = [
				{
					label: t('tab_buttons'),
					content: (pane) => {
						pane.style.padding = '0';
						pane.style.display = 'flex';
						pane.style.flexDirection = 'column';
						const listHeader = document.createElement('div');
						listHeader.style.cssText = 'display: flex; align-items: center; justify-content: space-between; padding: 15px 15px 8px 15px; border-bottom: 1px solid rgb(var(--neutral-700)); font-size: 11px; color: rgb(var(--neutral-400)); font-weight: bold; text-transform: uppercase; flex-shrink: 0;';
						listHeader.innerHTML = `<div style="flex:1; padding-left:24px;">${t('lbl_mod_name')}</div><div style="width:80px; text-align:center;">${t('lbl_position')}</div><div style="width:70px; text-align:center;">${t('lbl_show')}</div>`;
						const scrollArea = document.createElement('div');
						scrollArea.className = 'pcmc-scroll-area';
						scrollArea.style.padding = '8px 15px 15px 15px';
						scrollArea.appendChild(itemsContainer);
						pane.appendChild(listHeader);
						pane.appendChild(scrollArea);
					}
				},
				{
					label: t('tab_appearance'),
					content: (pane) => {
						pane.classList.add('pcmc-scroll-area');
						pane.style.padding = '15px';
						const createToggle = (labelText, key, onChangeCallback) => {
							const row = document.createElement('div');
							row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding: 8px; border-radius: 4px; background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); backdrop-filter: blur(var(--pcmc-neutral-700-blur, 0px)); -webkit-backdrop-filter: blur(var(--pcmc-neutral-700-blur, 0px)); margin-bottom: 8px;';
							const label = document.createElement('span');
							label.textContent = labelText;
							label.style.cssText = 'font-size:13px; color:rgb(var(--neutral-200)); font-weight: 500;';
							const swLabel = document.createElement('label'); swLabel.className = 'pcmc-switch pcmc-switch-sm';
							const input = document.createElement('input'); input.type = 'checkbox'; input.checked = userSettings[key];
							const slider = document.createElement('span'); slider.className = 'pcmc-switch-slider';
							input.onchange = (e) => { 
								userSettings[key] = e.target.checked; 
								api.storage.set('modPanelSettings', userSettings); 
								if (onChangeCallback) onChangeCallback();
							};
							swLabel.append(input, slider); row.append(label, swLabel); return { row, input };
						};

						const createSlider = (labelTxt, settingKey, min, max, step) => {
							const row = document.createElement('div');
							row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;';
							const lbl = document.createElement('span'); lbl.textContent = labelTxt; lbl.style.cssText = 'font-size:12px; color:rgb(var(--neutral-300));';
							const controlWrap = document.createElement('div'); controlWrap.style.cssText = 'display:flex; align-items:center; gap:8px; width:60%;';
							const numInp = document.createElement('input'); numInp.type = 'number'; numInp.className = 'pcmc-input'; numInp.min = min; numInp.max = max; numInp.step = step; numInp.style.width = '50px'; numInp.value = userSettings[settingKey];
							const rangeInp = document.createElement('input'); rangeInp.type = 'range'; rangeInp.min = min; rangeInp.max = max; rangeInp.step = step; rangeInp.style.flexGrow = '1'; rangeInp.value = userSettings[settingKey];
							
							const updateVal = (val) => {
								let v = parseFloat(val); if (isNaN(v)) return;
								v = Math.max(min, Math.min(max, v));
								userSettings[settingKey] = v; numInp.value = v; rangeInp.value = v;
								if (settingKey === 'radiusTopLeft') {
									userSettings.radiusTopRight = v; userSettings.radiusBottomRight = v; userSettings.radiusBottomLeft = v;
								}
								api.storage.set('modPanelSettings', userSettings);
								applySidebarStyleDOM();
							};
							numInp.addEventListener('input', (e) => updateVal(e.target.value)); 
							rangeInp.addEventListener('input', (e) => updateVal(e.target.value));
							controlWrap.append(numInp, rangeInp); row.append(lbl, controlWrap); return row;
						};

						const { row: rowSidebar, input: inpSidebar } = createToggle(t('lbl_enable_sidebar'), 'useSidebarStyle', applySidebarStyleDOM);
						const { row: rowSync, input: inpSync } = createToggle(t('lbl_sync_style_svg'), 'syncWithStyleSVG', applySidebarStyleDOM);
						
						const topBarSettingsWrap = document.createElement('div');
						topBarSettingsWrap.style.cssText = 'display: flex; flex-direction: column; margin-top: 10px; border-top: 1px solid rgb(var(--neutral-700)); padding-top: 10px;';
						const tbTitle = document.createElement('div');
						tbTitle.textContent = t('lbl_topbar_integration');
						tbTitle.style.cssText = 'font-size: 11px; font-weight: bold; color: rgb(var(--neutral-400)); margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px;';
						topBarSettingsWrap.appendChild(tbTitle);
						
						const alignRow = document.createElement('div');
						alignRow.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; padding:0 4px; gap: 12px;';
						const alignLbl = document.createElement('span'); 
						alignLbl.textContent = t('lbl_topbar_alignment'); 
						alignLbl.style.cssText = 'font-size:12px; color:rgb(var(--neutral-300)); white-space:nowrap; flex-grow: 1;';
						const alignSelect = document.createElement('select');
						alignSelect.className = 'pcmc-select';
						alignSelect.style.cssText = 'width: 125px; font-size:11px; padding:2px 6px; flex-shrink: 0;';
						alignSelect.innerHTML = `<option value="left">${t('opt_align_left')}</option><option value="file">${t('opt_align_file')}</option><option value="center">${t('opt_align_center')}</option><option value="right">${t('opt_align_right')}</option>`;
						alignSelect.value = (userSettings.topBarAlignment === 'right_before' || userSettings.topBarAlignment === 'right_after') ? 'right' : (userSettings.topBarAlignment || 'center');
						alignSelect.onchange = (e) => {
							userSettings.topBarAlignment = e.target.value;
							api.storage.set('modPanelSettings', userSettings);
							injectTopBar();
						};
						alignRow.append(alignLbl, alignSelect);
						topBarSettingsWrap.appendChild(alignRow);
						
						if (window.PCMC_UI && window.PCMC_UI.convertSelect) {
							const wrapper = window.PCMC_UI.convertSelect(alignSelect);
							if (wrapper) {
								const display = wrapper.querySelector('.pcmc-custom-select-display');
								if (display) {
									display.style.padding = '2px 6px';
									display.style.fontSize = '11px';
								}
							}
						}

						const localSettingsWrap = document.createElement('div');
						localSettingsWrap.style.cssText = 'display: flex; flex-direction: column; margin-top: 10px; border-top: 1px solid rgb(var(--neutral-700)); padding-top: 10px;';
						
						localSettingsWrap.appendChild(createToggle(t('lbl_custom_bg'), 'overrideThemeBg', applySidebarStyleDOM).row);
						const bgPicker = window.PCMC_UI.createColorPicker({
							label: t('lbl_panel_color'), color: userSettings.panelBgColor || '#222222', hasGlass: false,
							onChange: (opt) => { userSettings.panelBgColor = opt.color; api.storage.set('modPanelSettings', userSettings); applySidebarStyleDOM(); }
						});
						localSettingsWrap.appendChild(bgPicker);
						localSettingsWrap.appendChild(createSlider(t('lbl_bg_opacity'), 'panelBgOpacity', 0, 1, 0.05));
						localSettingsWrap.appendChild(createSlider(t('lbl_btn_size'), 'buttonSize', 24, 56, 1));
						localSettingsWrap.appendChild(createSlider(t('lbl_icon_size'), 'iconSize', 12, 32, 1));
						localSettingsWrap.appendChild(createSlider(t('lbl_spacing'), 'buttonSpacing', 0, 16, 1));
						localSettingsWrap.appendChild(createSlider(t('lbl_corner_radius'), 'radiusTopLeft', 0, 24, 1));
						localSettingsWrap.appendChild(createToggle(t('lbl_hover_anim'), 'hoverAnimation', applySidebarStyleDOM).row);

						const updateSyncVisibility = () => {
							rowSync.style.opacity = inpSidebar.checked ? '1' : '0.4';
							inpSync.disabled = !inpSidebar.checked;
							localSettingsWrap.style.display = (inpSidebar.checked && !inpSync.checked) ? 'flex' : 'none';
						};
						inpSidebar.addEventListener('change', updateSyncVisibility);
						inpSync.addEventListener('change', updateSyncVisibility);
						updateSyncVisibility();
						
						pane.append(rowSidebar, rowSync, topBarSettingsWrap, localSettingsWrap);
					}
				}
			];

			const tabsEl = window.PCMC_UI.createTabs(tabsData);
			tabsEl.style.flexGrow = '1';
			tabsEl.style.minHeight = '0';
			tabsEl.style.border = 'none';
			tabsEl.style.borderRadius = '0';
			tabsEl.style.background = 'transparent';
			
			const tabsHeader = tabsEl.querySelector('.pcmc-tabs-header');
			if (tabsHeader) {
				tabsHeader.style.marginBottom = '0';
				tabsHeader.style.borderBottom = 'none';
				tabsHeader.style.background = 'transparent';
				tabsSlot.appendChild(tabsHeader);
			}

			const bodyEl = tabsEl.querySelector('.pcmc-tabs-body');
			if (bodyEl) {
				bodyEl.style.flexGrow = '1';
				bodyEl.style.minHeight = '0';
				bodyEl.style.display = 'flex';
				bodyEl.style.flexDirection = 'column';
			}
			
			bodyWrap.appendChild(tabsEl);

			modal.appendChild(header); 
			modal.appendChild(bodyWrap); 
            modal.appendChild(hint); 
            document.body.appendChild(modal);
			
			const mw = modal.offsetWidth || 460;
			const mh = modal.offsetHeight || 400;
			modal.style.left = Math.round((window.innerWidth - mw) / 2) + 'px';
			modal.style.top = Math.round((window.innerHeight - mh) / 2) + 'px';
			
			if (window.PCMC_UI) {
				window.PCMC_UI.makeDraggable(modal, header);
				window.PCMC_UI.bringWindowToFront(modal);
			}
		}

		const syncStyleSvgSidebar = () => {
			if (!document.hidden && userSettings.useSidebarStyle && userSettings.syncWithStyleSVG) {
				applySidebarStyleDOM();
			}
		};
		// Replace previous listener on reload so fresh userSettings/applySidebarStyleDOM closure is active.
		const prevSvgSync = window.__pcmcModPanelSvgSyncHandler;
		if (typeof prevSvgSync === 'function') {
			window.removeEventListener('pcmc-svg-settings-changed', prevSvgSync);
			window.removeEventListener('pcmc-svg-toolbar-ready', prevSvgSync);
		}
		window.__pcmcModPanelSvgSyncHandler = syncStyleSvgSidebar;
		window.addEventListener('pcmc-svg-settings-changed', syncStyleSvgSidebar);
		window.addEventListener('pcmc-svg-toolbar-ready', syncStyleSvgSidebar);
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeModPanel);
	else initializeModPanel();
})();