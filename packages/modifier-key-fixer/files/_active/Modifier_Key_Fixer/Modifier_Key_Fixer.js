(function () {
    const MOD_NAME = 'Modifier_Key_Fixer';
    console.log(`%c[PCMC] %c${MOD_NAME} loading...`, 'color: #ed9d3d; font-weight: bold;', 'color: white;');

    let banner = null;

    // 1. Inject Style sheet for the warning banner
    function injectStyles() {
        if (document.getElementById('pcmc-modifier-warning-styles')) return;
        const style = document.createElement('style');
        style.id = 'pcmc-modifier-warning-styles';
        style.textContent = `
            .pcmc-win-warning-banner {
                position: fixed;
                top: 20px;
                left: 50%;
                transform: translate(-50%, -50px);
                opacity: 0;
                z-index: 999999;
                display: flex;
                align-items: center;
                gap: 12px;
                background: rgba(26, 21, 15, 0.9) !important;
                border: 1px solid rgba(237, 157, 61, 0.5) !important;
                border-radius: var(--pcmc-radius, 8px);
                padding: 12px 20px;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.05);
                backdrop-filter: blur(16px);
                -webkit-backdrop-filter: blur(16px);
                pointer-events: none;
                transition: transform 0.3s cubic-bezier(0.19, 1, 0.22, 1), opacity 0.3s ease;
                font-family: inherit;
            }
            .pcmc-win-warning-banner.visible {
                transform: translate(-50%, 0);
                opacity: 1;
            }
            .pcmc-win-warning-icon {
                color: #ed9d3d;
                flex-shrink: 0;
            }
            .pcmc-win-warning-content {
                display: flex;
                flex-direction: column;
                gap: 2px;
            }
            .pcmc-win-warning-title {
                color: #ffffff;
                font-size: 13px;
                font-weight: 600;
                line-height: 1.2;
            }
            .pcmc-win-warning-text {
                color: #a3a3a3;
                font-size: 11px;
                font-weight: 400;
                line-height: 1.2;
            }
            .pcmc-win-warning-key {
                display: inline-block;
                background: rgba(237, 157, 61, 0.15);
                border: 1px solid rgba(237, 157, 61, 0.3);
                border-radius: 4px;
                padding: 0 5px;
                color: #ed9d3d;
                font-size: 10px;
                font-weight: bold;
                font-family: monospace;
            }
        `;
        document.head.appendChild(style);
    }

    // 2. Create the Warning Banner Element
    function createBanner() {
        if (banner) return;
        
        banner = document.createElement('div');
        banner.className = 'pcmc-win-warning-banner';
        banner.innerHTML = `
            <svg class="pcmc-win-warning-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                <line x1="12" y1="9" x2="12" y2="13"></line>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <div class="pcmc-win-warning-content">
                <span class="pcmc-win-warning-title">Клавиатура заблокирована Windows (залипла клавиша Win)</span>
                <span class="pcmc-win-warning-text">Нажмите клавишу <span class="pcmc-win-warning-key">Win</span> (Windows) на клавиатуре ещё раз для разблокировки.</span>
            </div>
        `;
        document.body.appendChild(banner);
    }

    function showWarning() {
        createBanner();
        if (banner && !banner.classList.contains('visible')) {
            banner.classList.add('visible');
        }
    }

    // Use smooth fade out
    function hideWarning() {
        if (banner && banner.classList.contains('visible')) {
            banner.classList.remove('visible');
        }
    }

    // 3. Detect Stuck Key State
    // We check the event's metaKey property on any user action
    function checkState(e) {
        // If the key pressed is the Win/Meta key itself, ignore it to prevent blinking when opening/closing Start Menu
        if (e.type === 'keydown' && e.key === 'Meta') {
            hideWarning();
            return;
        }

        if (e.metaKey) {
            // Meta is active. Since the user is interacting with Plasticity (clicking or pressing key),
            // and physically holding the Win key down while modeling is extremely unlikely,
            // this indicates a stuck OS key state.
            showWarning();
        } else {
            // If the user does an action and metaKey is false, it means the state is already clean
            hideWarning();
        }
    }

    // Bind event listeners to check state on interactions (capturing phase)
    document.addEventListener('mousedown', checkState, true);
    document.addEventListener('keydown', checkState, true);

    // Watch for the keyup event of the Meta/Win key specifically to hide the banner immediately
    document.addEventListener('keyup', (e) => {
        if (e.key === 'Meta') {
            hideWarning();
        }
    }, true);

    // Clean up banner if window loses focus completely (they switch to another app)
    window.addEventListener('blur', hideWarning);

    // Inject styles on initialization
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectStyles);
    } else {
        injectStyles();
    }

    console.log(`%c[PCMC] %c${MOD_NAME} Initialized.`, 'color: #ed9d3d; font-weight: bold;', 'color: white;');
})();
