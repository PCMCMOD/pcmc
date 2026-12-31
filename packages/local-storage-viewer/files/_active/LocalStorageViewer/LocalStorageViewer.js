(function() {
    const api = window.__plasticity_mods_api;
    if (!api) return;

    const fs = api.fs;
    const path = api.path;
    const { shell } = api.require('electron');
    
    const PATHS = { storage: api.env.storage, cache: api.env.cache };
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const langData = {
        "title": "Registry Editor",
        "tab_local": "App Storage",
        "tab_storage": "Mods Storage",
        "tab_cache": "Mods Cache",
        "col_key": "Key",
        "col_val": "Value",
        "tooltip_edit": "Edit",
        "tooltip_del": "Delete",
        "msg_del_confirm": "Delete this key?",
        "placeholder_empty": "Empty.",
        "placeholder_no_dir": "Dir not found:",
        "lbl_empty_obj": "Empty Object {}",
        "lbl_raw_text": "[Raw Text / Non-JSON]",
        "btn_open_external": "Open in External Editor",
        "msg_subdir_not_supported": "Subdirectories not supported yet.",
        "lbl_binary": "[Binary]",
        "btn_cancel": "Cancel",
        "btn_ok": "OK"
    };

    function loadTranslations() {
        if (typeof api === 'undefined' || !api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;

        const MOD_NAME = 'LocalStorageViewer'; // имя JS-файла мода без расширения

        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                path.join(baseDir, fileName),                                    // 1. Папка мода (приоритет)
                path.join(path.dirname(baseDir), 'localization', fileName),      // 2. Общая папка (запасной)
            ];

            for (const p of candidates) {
                if (fs.existsSync(p)) {
                    Object.assign(langData, JSON.parse(fs.readFileSync(p, 'utf-8')));
                    break;
                }
            }
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }
    const t = (k) => langData[k] || k;

    const fallbacks = {
        localstorageviewer: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s 9-1.34 9-3V5"></path></svg>',
        db: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s 9-1.34 9-3V5"></path></svg>',
        trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
        edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
        check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>',
        cross: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        file: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>',
        folder: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>',
        chevron: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>'
    };

    const ICONS = {};
    if (window.PCMC_IconManager) {
        ICONS.localstorageviewer = window.PCMC_IconManager.getIcon('localstorageviewer', modDir, fallbacks.localstorageviewer);
        ICONS.db = window.PCMC_IconManager.getIcon('db', modDir, fallbacks.db);
        ICONS.trash = window.PCMC_IconManager.getIcon('trash', modDir, fallbacks.trash);
        ICONS.edit = window.PCMC_IconManager.getIcon('edit', modDir, fallbacks.edit);
        ICONS.check = window.PCMC_IconManager.getIcon('check', modDir, fallbacks.check);
        ICONS.cross = window.PCMC_IconManager.getIcon('cross', modDir, fallbacks.cross);
        ICONS.file = window.PCMC_IconManager.getIcon('file', modDir, fallbacks.file);
        ICONS.folder = window.PCMC_IconManager.getIcon('folder', modDir, fallbacks.folder);
        ICONS.chevron = window.PCMC_IconManager.getIcon('chevron_down', modDir, fallbacks.chevron);
    } else {
        Object.assign(ICONS, fallbacks);
    }

    function createUI() {
        if (document.getElementById('ls-viewer-btn')) return;

        const css = `
            .ls-grid-row {
                display: grid;
                grid-template-columns: 180px 1fr 70px;
                gap: 15px;
                padding: 10px 0;
                border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));
                font-size: 12px;
                align-items: start;
            }
            .ls-grid-row:last-child { border-bottom:none; }
            .ls-grid-row:hover { background:rgba(255,255,255,0.02); }

            .ls-key { 
                word-break:break-all; color:rgb(var(--accent-400)); font-family:monospace; font-weight:bold; 
                padding-top:3px;
            }
            .ls-val { 
                word-break:break-all; white-space:pre-wrap; color:rgb(var(--neutral-300)); font-family:monospace; line-height:1.4; 
                max-height: 300px; overflow-y: auto;
                min-width:0; /* CSS Grid fix */
            }
            .ls-val::-webkit-scrollbar { width:6px; }
            .ls-val::-webkit-scrollbar-thumb { background:rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); border-radius:3px; }
            
            .ls-act { display:flex; justify-content:flex-end; gap:5px; opacity:0.6; }
            .ls-grid-row:hover .ls-act { opacity:1; }
        `;
        const styleTag = document.createElement('style'); styleTag.textContent = css; document.head.appendChild(styleTag);

        const btn = document.createElement('button');
        btn.id = 'ls-viewer-btn';
        btn.innerHTML = ICONS.localstorageviewer;
        btn.title = t('title');
        btn.style.cssText = `position:fixed; bottom:50px; left:20px; z-index:9000; /* width:32px; height:32px; */ background:rgb(var(--neutral-800)); border:1px solid rgb(var(--neutral-600)); color:rgb(var(--neutral-300)); border-radius:4px; cursor:pointer; display:flex; align-items:center; justify-content:center; transition:0.2s;`;
        btn.onclick = openWindow;
        document.body.appendChild(btn);
    }

    function openWindow() {
        if (document.getElementById('ls-viewer-window')) return;

        const win = document.createElement('div');
        win.id = 'ls-viewer-window';
        win.className = 'pcmc-window';
        win.style.cssText = `top:10%; left:20%; width:800px; height:70vh;`;

        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        header.style.cssText = 'padding: 10px 15px 0 15px; align-items: flex-end;';

        const tabsSlot = document.createElement('div');
        tabsSlot.style.cssText = 'flex-grow: 1; margin-bottom: 0; display: flex; align-items: flex-end;';

        const title = document.createElement('span');
        title.textContent = t('title');
        title.style.cssText = 'font-weight: bold; font-size: 14px; margin-left: auto; margin-right: 15px; margin-bottom: 8px; color: rgb(var(--neutral-200));';

        const tabsDiv = document.createElement('div'); tabsDiv.className = 'pcmc-tabs-header'; tabsDiv.style.cssText = 'margin-bottom: 0; border-bottom: none; background: transparent;';
        const tabLocal = document.createElement('button'); tabLocal.className = 'pcmc-tab-btn active'; tabLocal.textContent = t('tab_local');
        const tabStorage = document.createElement('button'); tabStorage.className = 'pcmc-tab-btn'; tabStorage.textContent = t('tab_storage');
        const tabCache = document.createElement('button'); tabCache.className = 'pcmc-tab-btn'; tabCache.textContent = t('tab_cache');
        tabsDiv.append(tabLocal, tabStorage, tabCache); 
        
        tabsSlot.appendChild(tabsDiv);
        tabsSlot.appendChild(title);

        const close = document.createElement('button'); close.innerHTML = ICONS.cross; close.className = 'pcmc-icon-btn';
        close.style.cssText = 'margin-bottom: 6px; z-index: 1; font-size: 16px;';
        close.onclick = () => win.remove();
        header.appendChild(tabsSlot);
        header.appendChild(close); 
        win.appendChild(header);

        const content = document.createElement('div');
        content.className = 'pcmc-scroll-area';
        content.style.padding = '15px';
        win.appendChild(content);


        function renderLocal() {
            content.innerHTML = '';
            const head = document.createElement('div'); 
            head.className = 'ls-grid-row';
            head.style.borderBottom = '1px solid rgb(var(--neutral-600))';
            head.innerHTML = `<div>${t('col_key')}</div><div>${t('col_val')}</div><div></div>`;
            content.appendChild(head);

            if(localStorage.length === 0) content.innerHTML += `<div style="padding:20px; text-align:center; color:rgb(var(--neutral-500));">${t('placeholder_empty')}</div>`;

            const keys = []; for (let i=0; i<localStorage.length; i++) keys.push(localStorage.key(i));
            keys.sort().forEach(key => {
                const val = localStorage.getItem(key);
                content.appendChild(createRow(key, val, (n) => localStorage.setItem(key, n), () => localStorage.removeItem(key), () => renderLocal()));
            });
        }

        function renderFiles(dirPath) {
            content.innerHTML = '';
            try {
                if (!fs.existsSync(dirPath)) {
                    content.innerHTML = `<div style="padding:20px; color:#ef4444;">${t('placeholder_no_dir')} ${dirPath}</div>`;
                    return;
                }
                const items = fs.readdirSync(dirPath);
                if (items.length === 0) {
                    content.innerHTML = `<div style="padding:20px; text-align:center; color:rgb(var(--neutral-500));">${t('placeholder_empty')}</div>`;
                    return;
                }

                items.forEach(item => {
                    const fullPath = path.join(dirPath, item);
                    let stat; try { stat = fs.statSync(fullPath); } catch(e){return;}

                    const spoiler = window.PCMC_UI.createSpoiler(item, (bodyEl) => {
                        bodyEl.style.cssText = 'padding: 0 0 10px 15px; border-left: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 0.5)); margin-left: 8px; margin-top: 5px;';
                    }, false);
                    
                    const summary = spoiler.querySelector('.pcmc-summary');
                    summary.innerHTML = '';
                    
                    const icon = stat.isDirectory() ? ICONS.folder : ICONS.file;
                    const titleSpan = document.createElement('span');
                    titleSpan.style.cssText = 'display:flex; align-items:center; gap:8px; flex:1;';
                    titleSpan.innerHTML = `${icon} <span>${item}</span>`;
                    
                    const btnOpen = document.createElement('button');
                    btnOpen.className = 'pcmc-icon-btn';
                    btnOpen.innerHTML = ICONS.edit;
                    btnOpen.title = t('btn_open_external');
                    btnOpen.onclick = (e) => { e.preventDefault(); e.stopPropagation(); shell.openPath(fullPath); };
                    
                    summary.appendChild(titleSpan);
                    summary.appendChild(btnOpen);
                    
                    let loaded = false;
                    spoiler.addEventListener('toggle', () => {
                        if (spoiler.open && !loaded) {
                            loaded = true;
                            const bodyEl = spoiler.querySelector('.pcmc-details-body');
                            populateFileBody(bodyEl, fullPath, stat.isDirectory());
                        }
                    });

                    content.appendChild(spoiler);
                });
            } catch(e) { content.innerHTML = `<div style="color:red; padding:15px;">${e.message}</div>`; }
        }

        function populateFileBody(container, fullPath, isDir) {
            container.innerHTML = '';
            if (isDir) {
                container.innerHTML = `<div style="color:rgb(var(--neutral-500)); font-style:italic;">${t('msg_subdir_not_supported')}</div>`;
                return;
            }

            let rawContent = ""; try { rawContent = fs.readFileSync(fullPath, 'utf-8'); } catch(e) { rawContent = t('lbl_binary'); }
            let fileData = null; let isJson = false;
            try { fileData = JSON.parse(rawContent); isJson = true; } catch(e) { fileData = rawContent; }

            if (isJson && typeof fileData === 'object' && fileData !== null) {
                if (Object.keys(fileData).length === 0) {
                    container.innerHTML = `<div style="color:rgb(var(--neutral-500)); font-style:italic;">${t('lbl_empty_obj')}</div>`;
                } else {
                    Object.keys(fileData).forEach(key => {
                        let valStr = JSON.stringify(fileData[key], null, 2);
                        if (typeof fileData[key] === 'string') valStr = fileData[key];
                        
                        container.appendChild(createRow(key, valStr, (newVal) => {
                            try {
                                let toSave = newVal;
                                try { toSave = JSON.parse(newVal); } catch(e) {}
                                const current = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
                                current[key] = toSave;
                                fs.writeFileSync(fullPath, JSON.stringify(current, null, 2));
                                return true; 
                            } catch(err) { console.error('%c[PCMC] %cLocalStorageViewer.', 'color: orange; font-weight: bold;', 'color: white;', err.message); return false; }
                        }, () => {
                            const current = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
                            delete current[key];
                            fs.writeFileSync(fullPath, JSON.stringify(current, null, 2));
                        }, () => populateFileBody(container, fullPath, false)));
                    });
                }
            } else {
                container.appendChild(createRow(t('lbl_raw_text'), rawContent, (newVal) => {
                    try { fs.writeFileSync(fullPath, newVal); return true; } catch(e) { console.error('%c[PCMC] %cLocalStorageViewer.', 'color: orange; font-weight: bold;', 'color: white;', e.message); return false; }
                }, null));
            }
        }

        function createRow(key, valStr, onSave, onDelete, onRefresh) {
            const row = document.createElement('div'); row.className = 'ls-grid-row';
            
            const keyDiv = document.createElement('div'); keyDiv.className = 'ls-key'; keyDiv.textContent = key;
            const valDiv = document.createElement('div'); valDiv.className = 'ls-val'; valDiv.textContent = valStr;
            const actDiv = document.createElement('div'); actDiv.className = 'ls-act';

            const doDelete = () => {
                window.PCMC_UI.showDialog(t('title'), `${t('msg_del_confirm')} (${key})`, [
                    { label: t('btn_cancel') },
                    { label: t('btn_ok'), primary: true, danger: true, action: () => {
                        onDelete();
                        if (onRefresh) onRefresh();
                    }}
                ]);
            };

            const btnEdit = document.createElement('button'); btnEdit.className = 'pcmc-icon-btn'; btnEdit.innerHTML = ICONS.edit;
            btnEdit.title = t('tooltip_edit');
            btnEdit.onclick = () => {
                valDiv.innerHTML = '';
                const ta = document.createElement('textarea'); ta.className = 'pcmc-input'; ta.style.cssText = 'width:100%; min-height:100px; resize:vertical; font-family:monospace;';
                ta.value = valStr;
                const stop = (e) => e.stopPropagation();
                ta.addEventListener('keydown', stop); ta.addEventListener('keyup', stop); ta.addEventListener('keypress', stop);
                
                valDiv.appendChild(ta);
                actDiv.innerHTML = ''; 

                const btnSave = document.createElement('button'); btnSave.className = 'pcmc-icon-btn'; btnSave.style.color = 'rgb(var(--accent-500))'; btnSave.innerHTML = ICONS.check;
                btnSave.onclick = () => { 
                    const success = onSave(ta.value); 
                    if(success !== false) { 
                         valStr = ta.value; 
                         valDiv.textContent = valStr; 
                         restoreBtns();
                         if(onRefresh) onRefresh();
                    }
                };

                const btnCancel = document.createElement('button'); btnCancel.className = 'pcmc-icon-btn'; btnCancel.innerHTML = ICONS.cross;
                btnCancel.onclick = () => { valDiv.textContent = valStr; restoreBtns(); };

                actDiv.append(btnSave, btnCancel);
                ta.focus();
            };

            actDiv.appendChild(btnEdit);
            if (onDelete) {
                const btnDel = document.createElement('button'); btnDel.className = 'pcmc-icon-btn'; btnDel.style.color = '#ef4444'; btnDel.innerHTML = ICONS.trash;
                btnDel.title = t('tooltip_del');
                btnDel.onclick = doDelete;
                actDiv.appendChild(btnDel);
            }

            function restoreBtns() { actDiv.innerHTML=''; actDiv.append(btnEdit); if(onDelete) { const d=document.createElement('button');d.className='pcmc-icon-btn'; d.style.color='#ef4444'; d.innerHTML=ICONS.trash;d.onclick=doDelete; actDiv.appendChild(d); } }
            
            row.append(keyDiv, valDiv, actDiv);
            return row;
        }

        const resetTabs = () => { tabLocal.className='pcmc-tab-btn'; tabStorage.className='pcmc-tab-btn'; tabCache.className='pcmc-tab-btn'; };
        tabLocal.onclick = () => { resetTabs(); tabLocal.classList.add('active'); renderLocal(); };
        tabStorage.onclick = () => { resetTabs(); tabStorage.classList.add('active'); renderFiles(PATHS.storage); };
        tabCache.onclick = () => { resetTabs(); tabCache.classList.add('active'); renderFiles(PATHS.cache); };

        renderLocal();
        document.body.appendChild(win);
        window.PCMC_UI.makeDraggable(win, header);
        window.PCMC_UI.bringWindowToFront(win);
    }

    loadTranslations();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', createUI); else createUI();

})();