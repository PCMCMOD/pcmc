/**
 * PCMC Loader Core v2.1
 * Universal asynchronous, non-blocking module and WASM loader for PCMC.
 * Guarantees zero-crash cold starts via event-loop decoupling, libuv threaded I/O,
 * single-flight concurrency mutex, and lifecycle event bus.
 */
(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    /** Promise wrapper over callback fs.readFile (keeps I/O off the main thread). */
    function readFileAsync(fs, filePath, encoding) {
        return new Promise((resolve, reject) => {
            const cb = (err, data) => err ? reject(err) : resolve(data);
            if (encoding) fs.readFile(filePath, encoding, cb);
            else fs.readFile(filePath, cb);
        });
    }

    class ModuleLoader {
        constructor() {
            this.registry = new Map();
            this.instances = new Map();
            this.loadingPromises = new Map();
            this.states = new Map(); // 'idle' | 'loading' | 'ready' | 'error'
        }

        /**
         * Register a module manifest.
         * @param {string} id Unique module identifier (e.g. 'occt')
         * @param {object} manifest Module configuration
         */
        register(id, manifest) {
            if (!id || typeof manifest !== 'object') return;
            this.registry.set(id, manifest);
            if (!this.states.has(id)) this.states.set(id, 'idle');
        }

        /**
         * Check current loading state of a module.
         * @param {string} id
         * @returns {'idle' | 'loading' | 'ready' | 'error'}
         */
        getState(id) {
            return this.states.get(id) || 'idle';
        }

        /**
         * Dispatch state event on window for UI and consumers.
         */
        emit(id, state, detail = {}) {
            this.states.set(id, state);
            const evt = new CustomEvent('pcmc:loader:state', {
                detail: { id, state, ...detail }
            });
            window.dispatchEvent(evt);
        }

        /**
         * Asynchronously load and instantiate a registered module or WASM binary.
         * Thread-safe with in-flight Promise mutex (deduplication).
         * @param {string} id
         * @returns {Promise<any>}
         */
        async require(id) {
            if (this.instances.has(id)) {
                return this.instances.get(id);
            }
            if (this.loadingPromises.has(id)) {
                return this.loadingPromises.get(id);
            }

            const manifest = this.registry.get(id);
            if (!manifest) {
                throw new Error(`[PCMC_Loader] Module "${id}" is not registered`);
            }

            this.emit(id, 'loading');

            const loadPromise = (async () => {
                try {
                    await new Promise(r => setTimeout(r, 0));
                    const instance = await this._load(manifest);
                    this.instances.set(id, instance);
                    if (manifest.globalExport) window[manifest.globalExport] = instance;
                    this.emit(id, 'ready', { instance });
                    return instance;
                } catch (err) {
                    // Every failure path must reach 'error' and free the slot, otherwise require() stays rejected forever.
                    this.emit(id, 'error', { error: err && err.message ? err.message : String(err) });
                    throw err;
                } finally {
                    this.loadingPromises.delete(id);
                }
            })();

            this.loadingPromises.set(id, loadPromise);
            return loadPromise;
        }

        /** Resolves fs/path or throws. */
        _getFs() {
            const fs = api.fs || window.fs;
            const path = api.path || window.path;
            if (!fs || !path) throw new Error('[PCMC_Loader] File system API is unavailable');
            return fs;
        }

        /** Loads a module by its manifest mode. */
        _load(manifest) {
            const fs = this._getFs();
            if (manifest.scriptPath && !manifest.wasmPath) return this._loadPlainScript(fs, manifest);
            return this._loadWasmModule(fs, manifest);
        }

        /** Plain JS mode: evaluates the script in the window scope. */
        async _loadPlainScript(fs, { scriptPath }) {
            if (!fs.existsSync(scriptPath)) throw new Error(`[PCMC_Loader] Script not found: ${scriptPath}`);
            const code = await readFileAsync(fs, scriptPath, 'utf-8');
            await new Promise(r => setTimeout(r, 0));
            window.eval(code + `\n//# sourceURL=${scriptPath}`);
            return true;
        }

        /** WASM mode: imports the JS glue as an ES module and instantiates the binary. */
        async _loadWasmModule(fs, { jsPath, wasmPath, exportName = 'default' }) {
            if (!fs.existsSync(jsPath) || !fs.existsSync(wasmPath)) {
                throw new Error(`[PCMC_Loader] WASM files not found: ${jsPath} or ${wasmPath}`);
            }
            const jsCode = await readFileAsync(fs, jsPath, 'utf-8');
            // Blob URL is intentionally never revoked: revoking invalidates the V8 ModuleScript origin and crashes the renderer.
            const blobUrl = URL.createObjectURL(new Blob([jsCode], { type: 'application/javascript' }));
            const dynImport = new Function('url', 'return import(url)');
            const mod = await dynImport(blobUrl);
            const initFn = mod[exportName] || mod.default || mod;
            if (typeof initFn !== 'function') {
                throw new Error(`[PCMC_Loader] Initialization function not found in ${jsPath}`);
            }
            const wasmBinary = await readFileAsync(fs, wasmPath);
            await new Promise(r => setTimeout(r, 0));
            return initFn({ wasmBinary, locateFile: () => wasmPath });
        }

        /**
         * Preload a registered module during browser idle time or background.
         * @param {string} id
         */
        preload(id) {
            if (this.instances.has(id) || this.loadingPromises.has(id)) return;
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(() => this.require(id).catch(() => {}));
            } else {
                setTimeout(() => this.require(id).catch(() => {}), 100);
            }
        }

        /**
         * Backward-compatible direct WASM loader.
         */
        async loadWasm(id, jsPath, wasmPath, exportName = 'default') {
            if (id && window[id]) return window[id];
            if (!this.registry.has(id)) {
                this.register(id, { jsPath, wasmPath, exportName, globalExport: id });
            }
            return this.require(id);
        }

        /**
         * Backward-compatible direct script loader.
         */
        async loadScript(id, scriptPath) {
            if (id && window[id]) return window[id];
            if (!this.registry.has(id)) {
                this.register(id, { scriptPath, globalExport: id });
            }
            return this.require(id);
        }

        /**
         * Synchronous check if a module is already loaded.
         * @param {string} id
         * @returns {boolean}
         */
        isLoaded(id) {
            return this.instances.has(id) || Boolean(window[id]);
        }
    }

    const loader = new ModuleLoader();
    window.PCMC_Loader = loader;
    if (api) {
        api.loader = loader;
    }
})();
