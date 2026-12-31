/**
 * @fileoverview Ghost Mode Panel Hider
 * @version 1.1.0
 * Provides a hidden trigger area at the top bar to reveal ModPanel in Ghost Mode.
 * Visibility is one class on <html> (pcmc-ghost-shown). ModPanel hides itself while the class is absent.
 */
(function() {
    // Загружаемся ТОЛЬКО когда активен Ghost Mode
    if (localStorage.getItem('pcmc_ghost_mode') !== '1') return;
    // Повторная загрузка не должна дублировать наблюдатель и таймер
    if (window.__pcmcGhostHiderLoaded) return;
    window.__pcmcGhostHiderLoaded = true;

    const SHOWN_CLASS = 'pcmc-ghost-shown';
    const TRIGGER_ID = 'pcmc-ghost-top-trigger';
    const TRIGGER_WIDTH = 80;
    const HOVER_DELAY_MS = 2000;
    const RECHECK_MS = 3000;
    const rawLogo = `<svg width="24" height="24" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><g clip-path="url(#clip0_8228_2777)"><path d="M56.3426 31.0649C54.5647 31.7847 52.8854 33.2041 51.2819 34.2051C48.4043 36.0017 45.2717 37.6205 42.0428 39.0323C40.6158 39.6465 39.1884 40.2607 37.7607 40.8749C37.1818 41.1202 36.2821 41.296 35.97 41.8092C35.578 42.4542 36.6462 44.0528 36.9043 44.5601C37.9078 46.4892 38.9113 48.4184 39.9148 50.3475C40.2521 51.0025 40.7819 52.4953 41.3162 52.8908C41.9089 53.3296 43.1076 52.6078 43.6 52.3718C45.6315 51.3987 47.6877 50.3399 49.7247 49.4392C53.3266 47.8464 56.5779 45.7429 59.7683 43.7296C60.4406 43.3054 62.8604 42.0057 63.0123 41.2901C63.1459 40.6624 62.6047 40.2043 62.3895 39.8628C61.6195 38.643 60.8496 37.4232 60.0797 36.2035C59.2665 34.9145 58.4534 33.6255 57.6402 32.3366C57.3025 31.7985 57.1222 31.1687 56.3426 31.0649ZM28.7034 2.88071L26.5234 3.11428C25.1067 3.42501 23.8029 3.76101 22.6046 4.28213C20.4194 5.23233 18.6394 6.64864 16.7134 7.86355L7.70794 13.7288C6.12139 14.7842 4.50335 15.7807 2.95867 16.869C2.37353 17.2811 1.32229 17.7465 1.0901 18.478C0.880408 19.1386 1.76106 20.6791 1.99843 21.1511L5.21652 27.743C9.53291 36.4883 13.8496 45.2342 18.1667 53.9808C19.3432 56.3598 20.5197 58.7387 21.6962 61.1177C22.1779 62.062 22.435 63.3551 23.6686 63.5572C24.3451 63.6683 25.777 62.7032 26.2898 62.4413C28.4265 61.3859 30.5633 60.3305 32.7 59.2751C33.5281 58.8529 34.6748 58.6069 34.88 57.5622C35.0264 56.8176 33.89 54.9992 33.6083 54.448C32.3194 51.8271 31.0304 49.2059 29.7415 46.5844C29.3774 45.8262 28.0888 43.8123 28.4957 42.7435C28.9487 41.5535 31.2626 39.988 32.3107 39.2399C33.7364 38.2222 35.1731 37.1478 36.6707 36.2035C38.849 34.8297 41.1224 33.4615 42.6917 31.4802C44.1159 29.6818 45.3177 27.7133 46.0914 25.2516C47.3094 21.3764 46.8112 16.6289 45.4166 13.3914C42.8225 7.36942 37.3555 2.8686 28.7034 2.88071ZM41.42 2.72499C40.6127 3.05372 40.1636 3.12362 39.785 3.86689C39.7196 3.99493 39.5625 4.16413 39.6293 4.41189C39.7521 4.86658 40.4546 5.2569 40.7971 5.52784C41.6394 6.19395 42.4269 7.08913 43.055 7.96736C45.2281 11.0062 46.9378 14.4496 48.0638 18.53C48.4894 20.0729 48.7129 21.8297 48.7126 23.7204C48.7126 24.8893 48.405 26.6413 48.8943 27.4835C49.6296 28.7503 52.0189 28.205 53.1245 27.7171C53.7055 27.4607 54.7114 26.971 54.9671 26.3935C55.165 25.9468 55.011 25.1564 54.9152 24.7326C54.6287 23.4692 54.3114 22.4031 53.8512 21.3328C51.6435 16.2015 48.6212 11.2986 45.4426 7.08498C44.5671 5.92474 43.6336 4.83855 42.7436 3.71118C42.4089 3.28729 42.1868 2.72119 41.42 2.72499Z" fill="currentColor"/></g></svg>`;

    const isShown = () => document.documentElement.classList.contains(SHOWN_CLASS);

    /** Overrides the hiding rules of _ModManager while shown, and hides everything on its own while not. */
    function injectStyles() {
        if (document.getElementById('pcmc-ghost-hider-style')) return;
        const style = document.createElement('style');
        style.id = 'pcmc-ghost-hider-style';
        style.textContent = `
            html:not(.${SHOWN_CLASS}) #mod-master-panel, html:not(.${SHOWN_CLASS}) #mod-master-panel *,
            html:not(.${SHOWN_CLASS}) #pcmc-topbar-container, html:not(.${SHOWN_CLASS}) #pcmc-topbar-container *,
            html:not(.${SHOWN_CLASS}) #mod-manager-button { visibility: hidden !important; pointer-events: none !important; }
            html.${SHOWN_CLASS} #mod-master-panel { opacity: 1 !important; pointer-events: none !important; }
            html.${SHOWN_CLASS} #mod-manager-button { opacity: 1 !important; pointer-events: auto !important; }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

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

    /** Moves the trigger next to the Top Bar buttons when they sit under its default place. */
    function placeTrigger(trigger) {
        const host = trigger.parentElement;
        const bar = document.getElementById('pcmc-topbar-container');
        let left = '50%';
        let shift = 'translateX(-50%)';
        if (isShown() && host && bar && bar.offsetWidth > 0) {
            const h = host.getBoundingClientRect();
            const b = bar.getBoundingClientRect();
            const center = h.left + h.width / 2;
            const overlaps = b.right > center - TRIGGER_WIDTH / 2 && b.left < center + TRIGGER_WIDTH / 2;
            if (overlaps) {
                const before = b.left - h.left - TRIGGER_WIDTH;
                left = Math.round(before >= 0 ? before : b.right - h.left) + 'px';
                shift = 'none';
            }
        }
        if (trigger.style.left !== left) trigger.style.left = left;
        if (trigger.style.transform !== shift) trigger.style.transform = shift;
        // A moved trigger is no longer where the user clicked, so its icon stays visible.
        trigger.dataset.moved = shift === 'none' ? '1' : '';
    }

    function updateIcon(trigger) {
        const icon = trigger.firstElementChild;
        icon.style.color = isShown() ? 'rgb(var(--color-supporting, 219 39 119))' : 'rgb(var(--neutral-400, 150 150 150))';
        if (trigger.dataset.moved) icon.style.opacity = '1';
        else if (!trigger.matches(':hover')) icon.style.opacity = '0';
    }

    function createIcon() {
        const icon = document.createElement('div');
        icon.id = 'pcmc-ghost-icon';
        icon.style.cssText = 'opacity: 0; transition: opacity 0.2s ease, color 0.2s ease; display: flex; align-items: center; justify-content: center;';
        icon.innerHTML = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('logo', '', rawLogo) : rawLogo;
        const glyph = icon.querySelector('.pcmc-icon-mask') || icon.querySelector('svg');
        if (glyph) {
            glyph.style.width = '18px';
            glyph.style.height = '18px';
            if (glyph.classList.contains('pcmc-icon-mask')) glyph.style.backgroundColor = 'currentColor';
        }
        return icon;
    }

    function createTrigger() {
        const trigger = document.createElement('div');
        trigger.id = TRIGGER_ID;
        trigger.style.cssText = `position: absolute; top: 0; left: 50%; transform: translateX(-50%); width: ${TRIGGER_WIDTH}px; height: 100%; min-height: 38px; z-index: 10000; cursor: pointer; -webkit-app-region: no-drag; display: flex; align-items: center; justify-content: center;`;
        const icon = createIcon();
        trigger.appendChild(icon);

        let hoverTimer;
        trigger.addEventListener('mouseenter', () => {
            hoverTimer = setTimeout(() => { icon.style.opacity = '1'; }, HOVER_DELAY_MS);
        });
        trigger.addEventListener('mouseleave', () => {
            clearTimeout(hoverTimer);
            if (!trigger.dataset.moved) icon.style.opacity = '0';
        });
        trigger.addEventListener('click', () => {
            clearTimeout(hoverTimer);
            document.documentElement.classList.toggle(SHOWN_CLASS);
            placeTrigger(trigger);
            updateIcon(trigger);
        });
        return trigger;
    }

    function ensureTrigger() {
        const existing = document.getElementById(TRIGGER_ID);
        if (existing) {
            placeTrigger(existing);
            updateIcon(existing);
            return;
        }
        const topBar = findTopBar();
        const host = topBar ? topBar.querySelector('.grow') || topBar : null;
        if (!host) return;
        host.style.setProperty('position', 'relative', 'important');
        const trigger = createTrigger();
        host.appendChild(trigger);
        placeTrigger(trigger);
        updateIcon(trigger);
    }

    function start() {
        injectStyles();
        let queued = false;
        const schedule = () => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; ensureTrigger(); });
        };
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
        // Резервная проверка на случай перерисовки без событий на body
        setInterval(ensureTrigger, RECHECK_MS);
        ensureTrigger();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
