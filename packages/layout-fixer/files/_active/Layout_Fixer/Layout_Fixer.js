(function() {
    const api = window.__plasticity_mods_api;
    const CONFIG_KEY = 'layout_fixer_state';
    const BUTTON_ID = 'layout-fixer-button';

    let isEnabled = true;

    function loadState() {
        if (api && api.storage) {
            const data = api.storage.get(CONFIG_KEY);
            if (data && typeof data.enabled === 'boolean') {
                isEnabled = data.enabled;
            }
        }
    }

    function saveState() {
        if (api && api.storage) {
            api.storage.set(CONFIG_KEY, { enabled: isEnabled });
        }
    }

    loadState();

    const ruToEnMap = {
        'й': 'q', 
        'ц': 'w', 
        'у': 'e', 
        'к': 'r', 
        'е': 't', 
        'н': 'y', 
        'г': 'u', 
        'ш': 'i', 
        'щ': 'o', 
        'з': 'p', 
        'х': '[', 
        'ъ': ']',
        'ф': 'a', 
        'ы': 's', 
        'в': 'd', 
        'а': 'f', 
        'п': 'g', 
        'р': 'h', 
        'о': 'j', 
        'л': 'k', 
        'д': 'l', 
        'ж': ';', 
        'э': "'",
        'я': 'z', 
        'ч': 'x', 
        'с': 'c', 
        'м': 'v', 
        'и': 'b', 
        'т': 'n', 
        'ь': 'm', 
        'б': ',',
        
        'Й': 'Q', 
        'Ц': 'W', 
        'У': 'E', 
        'К': 'R', 
        'Е': 'T', 
        'Н': 'Y', 
        'Г': 'U', 
        'Ш': 'I', 
        'Щ': 'O', 
        'З': 'P', 
        'Х': '{', 
        'Ъ': '}',
        'Ф': 'A', 
        'Ы': 'S', 
        'В': 'D', 
        'А': 'F', 
        'П': 'G', 
        'Р': 'H', 
        'О': 'J', 
        'Л': 'K', 
        'Д': 'L', 
        'Ж': ':', 
        'Э': '"',
        'Я': 'Z', 
        'Ч': 'X', 
        'С': 'C', 
        'М': 'V', 
        'И': 'B', 
        'Т': 'N', 
        'Ь': 'M', 
        'Б': '<'
        
    };


    function createButton() {
        if (document.getElementById(BUTTON_ID)) return;

        const style = document.createElement('style');
        style.textContent = `
            #${BUTTON_ID} svg {
                width: 20px !important;
                height: 20px !important;
                display: block;
                flex-shrink: 0;
            }
        `;
        document.head.appendChild(style);

        const btn = document.createElement('button');
        btn.id = BUTTON_ID;
        
        btn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <!-- Верхняя часть клавиши (мягкий квадрат) -->
            <rect x="3" y="3" width="18" height="14" rx="3" />
            
            <!-- Нижняя часть (объем) -->
            <path d="M3 17v2a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-2" />
            
            <!-- Буква E (четкие линии) -->
            <path d="M9.5 8H7v6h2.5 M7 11h2" />
            
            <!-- Буква N (правильная диагональ) -->
            <path d="M13.5 14V8l3.5 6V8" />
        </svg>`;
        
        const updateVisuals = () => {
            if (isEnabled) {
                btn.style.color = '#4ade80'; 
                btn.style.opacity = '1';
                btn.title = 'Layout Fixer: ON';
            } else {
                btn.style.color = '#9ca3af'; 
                btn.style.opacity = '0.7';
                btn.title = 'Layout Fixer: OFF';
            }
        };

        btn.style.cssText = `
            position: fixed; top: 10px; right: 350px;
            /* width: 32px; */ height: 32px;
            background: rgba(0,0,0,0.5); border: 1px solid rgba(255,255,255,0.2);
            border-radius: 4px; cursor: pointer; z-index: 9990;
            display: flex; align-items: center; justify-content: center;
            transition: color 0.2s, opacity 0.2s;
            padding: 0; margin: 0;
        `;
        
        updateVisuals();

        btn.onclick = () => {
            isEnabled = !isEnabled;
            updateVisuals();
            saveState();
        };

        document.body.appendChild(btn);
    }

    window.addEventListener('keydown', function(e) {
        if (!isEnabled) return; 
        const targetTag = e.target.tagName;
        if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || e.target.isContentEditable) return;

        const newKey = ruToEnMap[e.key];
        if (newKey) {
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            const newEvent = new KeyboardEvent('keydown', {
                key: newKey, code: e.code, location: e.location, repeat: e.repeat,
                isComposing: e.isComposing, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey,
                altKey: e.altKey, metaKey: e.metaKey, bubbles: true, cancelable: true, composed: true
            });
            e.target.dispatchEvent(newEvent);
        }
    }, true);

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', createButton);
    else createButton();

    console.log(`%c[PCMC] %cLayout Fixer Loaded (State: ${isEnabled}).`, 'color: #4ade80; font-weight: bold;', 'color: white;');
})();