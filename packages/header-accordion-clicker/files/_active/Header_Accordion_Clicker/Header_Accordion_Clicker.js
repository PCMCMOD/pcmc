(function () {
    const MOD_NAME = 'Header_Accordion_Clicker';
    console.log(`%c[PCMC] %c${MOD_NAME} loading...`, 'color: #ed9d3d; font-weight: bold;', 'color: white;');

    // 1. Inject Styles
    function injectStyles() {
        if (document.getElementById('pcmc-header-clicker-styles')) return;
        const style = document.createElement('style');
        style.id = 'pcmc-header-clicker-styles';
        style.textContent = `
            .pcmc-clickable-header {
                position: relative !important;
                cursor: pointer !important;
            }
            .pcmc-clickable-header button::after {
                content: "";
                position: absolute;
                inset: 0;
                z-index: 10;
                cursor: pointer !important;
            }
            .pcmc-clickable-header span {
                transition: color 0.15s ease;
            }
            .pcmc-clickable-header:hover span {
                color: rgb(var(--neutral-100)) !important;
            }
        `;
        document.head.appendChild(style);
    }

    // 2. Process Header Elements
    function processHeaders() {
        // Find all accordion headers inside group/contain-style containers
        const headers = document.querySelectorAll('.contain-style div.flex.h-4.items-center.justify-between');
        
        headers.forEach(header => {
            if (header.dataset.pcmcHeaderProcessed === 'true') return;
            
            // Exclude headers inside command-log options dialogs
            if (header.closest('command-log')) return;

            // Exclude Selection panels (which contain custom copy/history controls in their headers)
            const title = (header.querySelector('span')?.textContent || '').trim();
            if (title === 'Selection' || title === 'Выделение' || title === 'Выбор') return;
            if (header.querySelector('.controls-container, .autocopy-switcher, .history-btn, .autocopy-lock-btn')) return;
            
            // Check if there is a collapse/expand button in the header
            const btn = header.querySelector('button');
            if (!btn) return;

            header.dataset.pcmcHeaderProcessed = 'true';
            header.classList.add('pcmc-clickable-header');
        });
    }

    // 3. Initialize
    let observer = null;
    function initialize() {
        injectStyles();
        processHeaders();

        // Observe document body for changes to handle dynamic React views
        observer = new MutationObserver(() => {
            processHeaders();
        });
        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        console.log(`%c[PCMC] %c${MOD_NAME} Initialized.`, 'color: #ed9d3d; font-weight: bold;', 'color: white;');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize);
    } else {
        initialize();
    }
})();
