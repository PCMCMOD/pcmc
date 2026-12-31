/**
 * @fileoverview Clipboard Paste - Plasticity Extension (v1.1.0)
 * Hotkey: Ctrl+Shift+Alt+V (Cmd+Shift+Alt+V on macOS) pastes clipboard images into the scene.
 */

(() => {
    'use strict';

    const MOD_VERSION = '1.1.0';
    const LOG_PREFIX = '[PCMC] [ClipboardPaste]';
    const CLEANUP_KEY = '__pcmcClipboardPasteCleanup';
    const MAX_FILE_BYTES = 50 * 1024 * 1024;
    const AUTO_CONFIRM_STEP_MS = 80;
    const AUTO_CONFIRM_MAX_MS = 8000;
    const TEMP_CLEANUP_DELAY_MS = 30000;

    const MIME_BY_EXT = {
        png: 'image/png',
        jpg: 'image/jpeg',
        webp: 'image/webp',
        bmp: 'image/bmp',
        tga: 'image/x-tga',
        exr: 'image/x-exr',
    };

    const EXT_ALIASES = {
        jpeg: 'jpg',
        'x-tga': 'tga',
        'x-exr': 'exr',
    };

    const VALID_EXTS = new Set(Object.keys(MIME_BY_EXT));

    const I18N = {
        en: {
            nodeUnavailable: 'Node.js is not available',
            noImage: 'No image found in clipboard',
            tempWriteError: 'Failed to write temp file: {err}',
            pasting: 'Pasting image: {name}',
            imported: 'Image imported',
        },
        ru: {
            nodeUnavailable: 'Node.js недоступен',
            noImage: 'В буфере нет изображения',
            tempWriteError: 'Ошибка записи temp файла: {err}',
            pasting: 'Вставка изображения: {name}',
            imported: 'Изображение импортировано',
        },
    };

    const state = {
        syntheticPaths: new WeakMap(),
        patchedWebUtils: null,
        patchedFn: null,
        origGetPath: null,
        isPasting: false,
        confirmTimerId: null,
        pendingTempTimers: new Map(),
        tempSeq: 0,
        keydownHandler: null,
        unloadHandler: null,
        fsModule: null,
    };

    /**
     * Checks whether Ghost Mode is currently active.
     * @returns {boolean}
     */
    function isGhostMode() {
        try {
            return localStorage.getItem('pcmc_ghost_mode') === '1';
        } catch (_) {
            return false;
        }
    }

    /**
     * Resolves active UI language ('ru' or 'en').
     * @returns {'ru'|'en'}
     */
    function getLang() {
        let raw = '';
        try {
            const stored = localStorage.getItem('pls_boot_lang') || '';
            raw = /^[a-z]{2}(-[a-z]{2})?$/i.test(stored) ? stored : '';
        } catch (_) {}
        const effective = (raw || navigator.language || 'en').toLowerCase();
        return effective.startsWith('ru') ? 'ru' : 'en';
    }

    /**
     * Formats a localized string with optional placeholder replacements.
     * @param {string} key
     * @param {Record<string, string>} [vars]
     * @returns {string}
     */
    function t(key, vars = {}) {
        const dict = I18N[getLang()] || I18N.en;
        const template = dict[key] || I18N.en[key] || key;
        return template.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
    }

    /**
     * Resolves a Node.js module via Plasticity API or global require.
     * @param {string} mod
     * @returns {any}
     */
    function requireNode(mod) {
        const modApi = typeof api !== 'undefined' ? api : window.__plasticity_mods_api;
        if (modApi && typeof modApi.require === 'function') return modApi.require(mod);
        if (typeof require === 'function') return require(mod);
        if (typeof window.require === 'function') return window.require(mod);
        if (window.__plasticity && typeof window.__plasticity.require === 'function') {
            return window.__plasticity.require(mod);
        }
        throw new Error('require not available');
    }

    /**
     * Loads required Node.js and Electron modules.
     * @returns {{ fs: any, path: any, os: any, electron: any } | null}
     */
    function getModules() {
        try {
            return {
                fs: requireNode('fs'),
                path: requireNode('path'),
                os: requireNode('os'),
                electron: requireNode('electron'),
            };
        } catch (err) {
            console.error(`${LOG_PREFIX} Cannot load Node modules:`, err.message);
            return null;
        }
    }

    /**
     * Patches Electron webUtils.getPathForFile only for File objects created by this mod.
     * Using a WeakMap prevents hijacking real paths for other mods or Plasticity drops.
     * @param {any} electron
     */
    function patchWebUtils(electron) {
        const webUtils = electron && electron.webUtils;
        if (!webUtils || typeof webUtils.getPathForFile !== 'function') return;
        if (state.patchedWebUtils === webUtils) return;

        const origGetPath = webUtils.getPathForFile.bind(webUtils);
        const wrapper = (file) => {
            if (file && state.syntheticPaths.has(file)) return state.syntheticPaths.get(file);
            return origGetPath(file);
        };

        try {
            webUtils.getPathForFile = wrapper;
            state.patchedWebUtils = webUtils;
            state.patchedFn = wrapper;
            state.origGetPath = origGetPath;
            console.log(`${LOG_PREFIX} Scoped webUtils.getPathForFile patch active`);
        } catch (err) {
            console.warn(`${LOG_PREFIX} Could not patch webUtils:`, err.message);
        }
    }

    /**
     * Restores original electron.webUtils.getPathForFile if this mod still owns the slot.
     */
    function restoreWebUtils() {
        if (!state.patchedWebUtils || !state.origGetPath) return;
        try {
            if (state.patchedWebUtils.getPathForFile === state.patchedFn) {
                state.patchedWebUtils.getPathForFile = state.origGetPath;
            }
        } catch (err) {
            console.warn(`${LOG_PREFIX} Could not restore webUtils:`, err.message);
        }
        state.patchedWebUtils = null;
        state.patchedFn = null;
        state.origGetPath = null;
    }

    /**
     * Displays a notification via PCMC_UI.showToast when available, else logs to console.
     * Respects Ghost Mode by suppressing visual toasts.
     * @param {string} message
     * @param {'info'|'success'|'warn'|'error'} [type]
     */
    function showNotification(message, type = 'info') {
        if (!isGhostMode() && window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
            window.PCMC_UI.showToast(message, type);
            return;
        }
        const method = type === 'error' ? 'error' : (type === 'warn' ? 'warn' : 'log');
        console[method](`${LOG_PREFIX} [${type}] ${message}`);
    }

    /**
     * Normalizes an image extension against the supported whitelist.
     * @param {string} rawExt
     * @returns {string|null}
     */
    function normalizeExt(rawExt) {
        if (!rawExt || typeof rawExt !== 'string') return null;
        const clean = rawExt.trim().toLowerCase().replace(/^\./, '');
        const mapped = EXT_ALIASES[clean] || clean;
        return VALID_EXTS.has(mapped) ? mapped : null;
    }

    /**
     * Returns MIME type for a supported image extension.
     * @param {string} ext
     * @returns {string}
     */
    function getMime(ext) {
        const normalized = normalizeExt(ext);
        return (normalized && MIME_BY_EXT[normalized]) || 'image/png';
    }

    /**
     * Detects whether a path points to a remote UNC network share.
     * @param {string} filePath
     * @returns {boolean}
     */
    function isUncPath(filePath) {
        return /^(\\\\|\/\/)[^\\/]+/.test(filePath);
    }

    /**
     * Converts a raw clipboard string or file:// URI into a platform-safe local path.
     * @param {string} rawPath
     * @param {any} pathModule
     * @returns {string|null}
     */
    function normalizeLocalPath(rawPath, pathModule) {
        if (!rawPath || typeof rawPath !== 'string') return null;
        const trimmed = rawPath.trim().replace(/^["']|["']$/g, '');
        if (!trimmed) return null;

        if (!/^file:\/\//i.test(trimmed)) return pathModule.normalize(trimmed);

        try {
            const url = new URL(trimmed);
            if (url.hostname) return `\\\\${url.hostname}${decodeURIComponent(url.pathname).replace(/\//g, '\\')}`;
            let pathname = decodeURIComponent(url.pathname);
            if (process.platform === 'win32' && /^\/[a-z]:/i.test(pathname)) pathname = pathname.slice(1);
            return pathModule.normalize(pathname);
        } catch (_) {
            return null;
        }
    }

    /**
     * Parses a base64 image data URI into a validated non-empty buffer and extension.
     * @param {string} text
     * @returns {{ buffer: Buffer, ext: string } | null}
     */
    function parseDataUri(text) {
        if (!text || typeof text !== 'string') return null;
        const match = text.trim().match(/^data:image\/([a-z0-9.+-]+);base64,(.+)$/i);
        if (!match) return null;
        const ext = normalizeExt(match[1]);
        if (!ext) return null;
        const buffer = Buffer.from(match[2], 'base64');
        return buffer.length > 0 ? { buffer, ext } : null;
    }

    /**
     * Reads a local image file with UNC guard, file type check, and size limit.
     * @param {string} rawPath
     * @param {any} fsModule
     * @param {any} pathModule
     * @param {{ allowUnc?: boolean }} [options]
     * @returns {{ buffer: Buffer, ext: string, rawPath: string } | null}
     */
    function readImageFromPath(rawPath, fsModule, pathModule, options = {}) {
        const cleanPath = normalizeLocalPath(rawPath, pathModule);
        if (!cleanPath) return null;
        if (!options.allowUnc && isUncPath(cleanPath)) return null;

        const ext = normalizeExt(pathModule.extname(cleanPath));
        if (!ext) return null;

        try {
            const stat = fsModule.statSync(cleanPath);
            if (!stat.isFile() || stat.size === 0 || stat.size > MAX_FILE_BYTES) return null;
            const buffer = fsModule.readFileSync(cleanPath);
            return buffer.length > 0 ? { buffer, ext, rawPath: cleanPath } : null;
        } catch (err) {
            console.warn(`${LOG_PREFIX} Failed to read path:`, err.message);
            return null;
        }
    }

    /**
     * Reads the first copied file path from Windows FileNameW clipboard buffer.
     * @param {any} clipboard
     * @param {any} fsModule
     * @param {any} pathModule
     * @returns {{ buffer: Buffer, ext: string, rawPath: string } | null}
     */
    function readFromFileNameW(clipboard, fsModule, pathModule) {
        try {
            const buf = clipboard.readBuffer('FileNameW');
            if (!buf || buf.length === 0) return null;
            const firstPath = buf.toString('ucs2').split('\0')[0].trim();
            return readImageFromPath(firstPath, fsModule, pathModule, { allowUnc: true });
        } catch (err) {
            console.warn(`${LOG_PREFIX} FileNameW read failed:`, err.message);
            return null;
        }
    }

    /**
     * Reads bitmap image directly from Electron clipboard.
     * @param {any} clipboard
     * @returns {{ buffer: Buffer, ext: string } | null}
     */
    function readFromElectronImage(clipboard) {
        try {
            const img = clipboard.readImage();
            if (!img || img.isEmpty()) return null;
            const buffer = img.toPNG();
            return buffer.length > 0 ? { buffer, ext: 'png' } : null;
        } catch (err) {
            console.warn(`${LOG_PREFIX} clipboard.readImage failed:`, err.message);
            return null;
        }
    }

    /**
     * Reads a data URI or local image path from clipboard text.
     * @param {any} clipboard
     * @param {any} fsModule
     * @param {any} pathModule
     * @returns {{ buffer: Buffer, ext: string, rawPath?: string } | null}
     */
    function readFromClipboardText(clipboard, fsModule, pathModule) {
        try {
            const text = clipboard.readText();
            if (!text) return null;
            return parseDataUri(text) || readImageFromPath(text, fsModule, pathModule, { allowUnc: false });
        } catch (err) {
            console.warn(`${LOG_PREFIX} clipboard.readText failed:`, err.message);
            return null;
        }
    }

    /**
     * Extracts an embedded base64 image data URI from clipboard HTML.
     * @param {any} clipboard
     * @returns {{ buffer: Buffer, ext: string } | null}
     */
    function readFromClipboardHtml(clipboard) {
        try {
            const html = clipboard.readHTML();
            if (!html) return null;
            const match = html.match(/src=["'](data:image\/[^"']+)["']/i);
            return match ? parseDataUri(match[1]) : null;
        } catch (err) {
            console.warn(`${LOG_PREFIX} clipboard.readHTML failed:`, err.message);
            return null;
        }
    }

    /**
     * Reads an image from browser navigator.clipboard API as an async fallback.
     * @returns {Promise<{ buffer: Buffer, ext: string } | null>}
     */
    async function readImageFromWebClipboard() {
        try {
            if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') return null;
            const items = await navigator.clipboard.read();
            for (const item of items) {
                const imgType = item.types.find((type) => type.startsWith('image/'));
                if (!imgType) continue;
                const ext = normalizeExt(imgType.split('/')[1]);
                if (!ext) continue;
                const blob = await item.getType(imgType);
                const buffer = Buffer.from(await blob.arrayBuffer());
                if (buffer.length > 0) return { buffer, ext };
            }
        } catch (err) {
            console.warn(`${LOG_PREFIX} Web Clipboard read failed:`, err.message);
        }
        return null;
    }

    /**
     * Reads image data from clipboard, preferring synchronous Electron sources before Web API.
     * @param {any} electron
     * @param {any} fsModule
     * @param {any} pathModule
     * @returns {Promise<{ buffer: Buffer, ext: string, rawPath?: string } | null>}
     */
    async function readImageFromClipboard(electron, fsModule, pathModule) {
        const clipboard = electron && electron.clipboard;
        if (clipboard) {
            const syncHit =
                readFromFileNameW(clipboard, fsModule, pathModule) ||
                readFromElectronImage(clipboard) ||
                readFromClipboardText(clipboard, fsModule, pathModule) ||
                readFromClipboardHtml(clipboard);
            if (syncHit) return syncHit;
        }
        return readImageFromWebClipboard();
    }

    /**
     * Checks if an element is rendered with non-zero bounding box.
     * @param {Element} el
     * @returns {{ el: Element, area: number } | null}
     */
    function measureVisible(el) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return null;
        return { el, area: rect.width * rect.height };
    }

    /**
     * Finds the largest visible viewport canvas, falling back to viewport containers or body.
     * @returns {Element}
     */
    function findDropTarget() {
        const canvasGroups = [
            '#root canvas',
            'plasticity-viewport canvas',
            'three-canvas canvas',
            '.viewport canvas',
            'main canvas',
            'canvas',
        ];
        for (const sel of canvasGroups) {
            const best = [...document.querySelectorAll(sel)]
                .map(measureVisible)
                .filter(Boolean)
                .sort((a, b) => b.area - a.area)[0];
            if (best) return best.el;
        }
        return document.querySelector('#viewport, plasticity-viewport, three-canvas, [data-viewport]') || document.body;
    }

    /**
     * Computes center viewport coordinates of an element.
     * @param {Element} el
     * @returns {{ x: number, y: number }}
     */
    function getCentre(el) {
        try {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
                return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
            }
        } catch (_) {}
        return { x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight / 2) };
    }

    /**
     * Registers a synthetic File object path for both file.path and scoped webUtils lookup.
     * @param {File} file
     * @param {string} filePath
     */
    function registerSyntheticFilePath(file, filePath) {
        state.syntheticPaths.set(file, filePath);
        try {
            Object.defineProperty(file, 'path', {
                value: filePath,
                writable: true,
                enumerable: true,
                configurable: true,
            });
        } catch (_) {
            try { file.path = filePath; } catch (_) {}
        }
    }

    /**
     * Dispatches drag-and-drop sequence once on the primary target so bubbling avoids duplicates.
     * @param {File} file
     */
    function dispatchDrop(file) {
        const dt = new DataTransfer();
        dt.items.add(file);
        dt.dropEffect = 'copy';
        dt.effectAllowed = 'copy';

        const target = findDropTarget();
        const pos = getCentre(target);
        const eventTypes = ['dragenter', 'dragover', 'drop', 'dragend'];

        for (const type of eventTypes) {
            try {
                target.dispatchEvent(new DragEvent(type, {
                    bubbles: true,
                    cancelable: true,
                    dataTransfer: dt,
                    clientX: pos.x,
                    clientY: pos.y,
                }));
            } catch (err) {
                console.warn(`${LOG_PREFIX} DragEvent(${type}) failed:`, err.message);
            }
        }
    }

    /**
     * Checks whether a candidate button belongs to a Plasticity import dialog.
     * @param {Element} btn
     * @returns {boolean}
     */
    function isImportConfirmButton(btn) {
        const label = (btn.textContent || '').trim();
        if (label !== 'OK' && label !== 'Import' && label !== 'Confirm') return false;
        if (btn.closest('.pcmc-window, [id^="pcmc-"]')) return false;

        const style = window.getComputedStyle(btn);
        if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) < 0.1) {
            return false;
        }

        const dialogCtx = findDialogContextText(btn);
        return Boolean(dialogCtx) && /\bmm\b|\bcm\b|\bin\b|\bft\b|\bunits?\b|\bimport\b/i.test(dialogCtx);
    }

    /**
     * Finds bounded dialog context text around a button without falling back to document.body.
     * @param {Element} btn
     * @returns {string}
     */
    function findDialogContextText(btn) {
        const semantic = btn.closest(
            '[role="dialog"], dialog, plasticity-dialog, plasticity-modal, [class*="dialog" i], [class*="modal" i], [class*="import" i]'
        );
        if (semantic) return semantic.textContent || '';

        let node = btn.parentElement;
        for (let depth = 0; depth < 4 && node && node !== document.body; depth += 1) {
            const text = node.textContent || '';
            if (text.length <= 400 && /\bmm\b|\bcm\b|\bin\b|\bft\b/i.test(text)) return text;
            node = node.parentElement;
        }
        return '';
    }

    /**
     * Stops any active auto-confirm polling interval.
     */
    function clearAutoConfirm() {
        if (state.confirmTimerId === null) return;
        clearInterval(state.confirmTimerId);
        state.confirmTimerId = null;
    }

    /**
     * Polls briefly to auto-confirm Plasticity's image import units dialog with a single click.
     */
    function autoConfirm() {
        clearAutoConfirm();
        let elapsed = 0;
        state.confirmTimerId = setInterval(() => {
            elapsed += AUTO_CONFIRM_STEP_MS;
            const btns = document.querySelectorAll('button, plasticity-button, [role="button"]');
            for (const btn of btns) {
                if (!isImportConfirmButton(btn)) continue;
                clearAutoConfirm();
                btn.click();
                showNotification(t('imported'), 'success');
                return;
            }
            if (elapsed >= AUTO_CONFIRM_MAX_MS) clearAutoConfirm();
        }, AUTO_CONFIRM_STEP_MS);
    }

    /**
     * Writes an image buffer to a collision-free temp file in os.tmpdir().
     * @param {{ buffer: Buffer, ext: string }} imgData
     * @param {any} fsModule
     * @param {any} pathModule
     * @param {any} osModule
     * @returns {string}
     */
    function writeTempFile(imgData, fsModule, pathModule, osModule) {
        state.tempSeq += 1;
        const name = `plasticity_paste_${Date.now()}_${state.tempSeq}.${imgData.ext}`;
        const tmpPath = pathModule.join(osModule.tmpdir(), name);
        fsModule.writeFileSync(tmpPath, imgData.buffer);
        return tmpPath;
    }

    /**
     * Removes a tracked temp file and clears its scheduled timer.
     * @param {string} tmpPath
     */
    function removeTempFile(tmpPath) {
        const timerId = state.pendingTempTimers.get(tmpPath);
        if (timerId !== undefined) clearTimeout(timerId);
        state.pendingTempTimers.delete(tmpPath);
        if (!state.fsModule) return;
        try {
            state.fsModule.unlinkSync(tmpPath);
        } catch (_) {}
    }

    /**
     * Schedules automatic cleanup of a temp file after import embeds it into the scene.
     * @param {string} tmpPath
     */
    function scheduleTempCleanup(tmpPath) {
        const timerId = setTimeout(() => removeTempFile(tmpPath), TEMP_CLEANUP_DELAY_MS);
        state.pendingTempTimers.set(tmpPath, timerId);
    }

    /**
     * Resolves or creates the backing image file path and constructs a synthetic File.
     * @param {{ buffer: Buffer, ext: string, rawPath?: string }} imgData
     * @param {{ fs: any, path: any, os: any }} mods
     * @returns {{ file: File, filePath: string, tmpPath: string | null }}
     */
    function prepareDropFile(imgData, mods) {
        const tmpPath = imgData.rawPath ? null : writeTempFile(imgData, mods.fs, mods.path, mods.os);
        const filePath = imgData.rawPath || tmpPath;
        const mime = getMime(imgData.ext);
        const blob = new Blob([imgData.buffer], { type: mime });
        const file = new File([blob], mods.path.basename(filePath), { type: mime });
        registerSyntheticFilePath(file, filePath);
        return { file, filePath, tmpPath };
    }

    /**
     * Main action: reads clipboard, creates temp file when needed, and triggers drop.
     * @returns {Promise<void>}
     */
    async function pasteImageFromClipboard() {
        if (state.isPasting) return;
        const mods = getModules();
        if (!mods) {
            showNotification(t('nodeUnavailable'), 'error');
            return;
        }

        state.fsModule = mods.fs;
        state.isPasting = true;
        try {
            const imgData = await readImageFromClipboard(mods.electron, mods.fs, mods.path);
            if (!imgData) {
                showNotification(t('noImage'), 'error');
                return;
            }
            const prepared = prepareDropFile(imgData, mods);
            showNotification(t('pasting', { name: mods.path.basename(prepared.filePath) }), 'info');
            dispatchDrop(prepared.file);
            autoConfirm();
            if (prepared.tmpPath) scheduleTempCleanup(prepared.tmpPath);
        } catch (err) {
            showNotification(t('tempWriteError', { err: err.message }), 'error');
        } finally {
            state.isPasting = false;
        }
    }

    /**
     * Detects whether keyboard focus is inside an editable form control, including Shadow DOM.
     * @returns {boolean}
     */
    function isEditableActiveElement() {
        let active = document.activeElement;
        while (active && active.shadowRoot && active.shadowRoot.activeElement) {
            active = active.shadowRoot.activeElement;
        }
        if (!active) return false;
        const tag = (active.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(active.isContentEditable);
    }

    /**
     * Handles global keydown for strict Ctrl+Shift+Alt+V (Cmd+Shift+Alt+V on macOS).
     * @param {KeyboardEvent} e
     */
    function handleKeydown(e) {
        if (e.repeat) return;
        const isV = e.key === 'v' || e.key === 'V' || e.code === 'KeyV';
        if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || !e.altKey || !isV) return;
        if (isEditableActiveElement()) return;

        e.preventDefault();
        e.stopPropagation();
        pasteImageFromClipboard();
    }

    /**
     * Registers hotkey and unload cleanup listeners.
     */
    function registerListeners() {
        state.keydownHandler = handleKeydown;
        state.unloadHandler = () => {
            for (const tmpPath of [...state.pendingTempTimers.keys()]) removeTempFile(tmpPath);
        };
        document.addEventListener('keydown', state.keydownHandler, true);
        window.addEventListener('beforeunload', state.unloadHandler);
        console.log(`${LOG_PREFIX} Hotkey registered: Ctrl+Shift+Alt+V`);
    }

    /**
     * Removes listeners, timers, pending temp files, and webUtils patch.
     */
    function cleanup() {
        if (state.keydownHandler) {
            document.removeEventListener('keydown', state.keydownHandler, true);
            state.keydownHandler = null;
        }
        if (state.unloadHandler) {
            window.removeEventListener('beforeunload', state.unloadHandler);
            state.unloadHandler = null;
        }
        clearAutoConfirm();
        for (const tmpPath of [...state.pendingTempTimers.keys()]) removeTempFile(tmpPath);
        restoreWebUtils();
    }

    /**
     * Initializes the extension cleanly, replacing any previous instance.
     */
    function init() {
        if (typeof window[CLEANUP_KEY] === 'function') window[CLEANUP_KEY]();
        window[CLEANUP_KEY] = cleanup;
        const mods = getModules();
        if (mods) {
            state.fsModule = mods.fs;
            patchWebUtils(mods.electron);
        }
        registerListeners();
        console.log(`${LOG_PREFIX} v${MOD_VERSION} loaded`);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
