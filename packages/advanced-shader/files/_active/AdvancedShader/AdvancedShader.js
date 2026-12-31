/** Blend a gallery shader or matcap over Plasticity's faceDirection material. */
(() => {
    'use strict';

    if (window.PCMC_AdvancedShader) return;

    const VERSION = '1.3.1';
    // Plasticity does not expose the shader pass by name; index and selectors are verified for 2.2.3.
    const RENDER_PASS_INDEX = 2;
    const SHADER_SECTION_SELECTOR = '.group.rounded-lg.bg-black-800-alpha';
    const FACE_ICON_SELECTOR = 'img[src$="face-direction.png"]';
    const SAVE_DELAY_MS = 300;
    const ROOT_ID = 'pcmc-advanced-shader-face-colors';
    const STYLE_ID = 'pcmc-advanced-shader-styles';
    const RESET_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 2.64-6.36"/>' +
        '<polyline points="3 3 3 9 9 9"/></svg>';
    // PCMC core styles range inputs only inside .pcmc-window, so the inspector needs a scoped copy.
    const STYLES = `
        #${ROOT_ID} { display: flex; flex-direction: column; padding-top: 4px; }
        #${ROOT_ID} .pcmc-as-mixer.is-busy { opacity: 0.5; pointer-events: none; }
        #${ROOT_ID} input[type="range"] { -webkit-appearance: none; appearance: none; width: 100%; height: 4px;
            background: rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); border-radius: 2px; outline: none; }
        #${ROOT_ID} input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none;
            width: 14px; height: 14px; border-radius: 50%; cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,0.5);
            background: rgb(var(--accent-500) / var(--pcmc-accent-500-opacity, 1)); transition: transform 0.1s, background 0.1s; }
        #${ROOT_ID} input[type="range"]::-webkit-slider-thumb:hover { transform: scale(1.15);
            background: rgb(var(--accent-400) / var(--pcmc-accent-400-opacity, 1)); }
        #${ROOT_ID} .pcmc-as-reset { width: 100%; margin-top: 2px; padding: 4px 10px; }
        #${ROOT_ID} .pcmc-as-reset:disabled { opacity: 0.5; cursor: default; }
        #${ROOT_ID} .pcmc-as-status { font-size: 11px; line-height: 1.4; padding-top: 6px; color: #ef4444; }
        #${ROOT_ID} .pcmc-as-status.is-info { color: rgb(var(--neutral-400)); }
        #${ROOT_ID} .pcmc-as-status[hidden] { display: none; }`;
    const colorKeys = ['frontColor', 'backColor'];
    const blendModes = ['Normal', 'Multiply', 'Screen', 'Overlay', 'Add', 'Subtract',
        'Difference', 'Darken', 'Lighten', 'Color Dodge', 'Color Burn', 'Hard Light',
        'Soft Light', 'Exclusion'];
    const BLEND_GLSL = `uniform vec3 pcmcFrontColor, pcmcBackColor;
        uniform float pcmcMixAmount; uniform int pcmcBlendMode;
        vec3 pcmcSoftLight(vec3 base, vec3 top) {
            vec3 d = mix(((16.0 * base - 12.0) * base + 4.0) * base,
                sqrt(max(base, 0.0)), step(vec3(0.25), base));
            return mix(base - (1.0 - 2.0 * top) * base * (1.0 - base),
                base + (2.0 * top - 1.0) * (d - base), step(vec3(0.5), top));
        }
        vec3 pcmcBlend(vec3 base, vec3 top) {
            if (pcmcBlendMode == 1) return base * top;
            if (pcmcBlendMode == 2) return 1.0 - (1.0 - base) * (1.0 - top);
            if (pcmcBlendMode == 3) return mix(2.0 * base * top,
                1.0 - 2.0 * (1.0 - base) * (1.0 - top), step(vec3(0.5), base));
            if (pcmcBlendMode == 4) return min(base + top, 1.0);
            if (pcmcBlendMode == 5) return max(base - top, 0.0);
            if (pcmcBlendMode == 6) return abs(base - top);
            if (pcmcBlendMode == 7) return min(base, top);
            if (pcmcBlendMode == 8) return max(base, top);
            if (pcmcBlendMode == 9) return min(base / max(1.0 - top, 0.0001), 1.0);
            if (pcmcBlendMode == 10) return 1.0 - min((1.0 - base) / max(top, 0.0001), 1.0);
            if (pcmcBlendMode == 11) return mix(2.0 * base * top,
                1.0 - 2.0 * (1.0 - base) * (1.0 - top), step(vec3(0.5), top));
            if (pcmcBlendMode == 12) return pcmcSoftLight(base, top);
            if (pcmcBlendMode == 13) return base + top - 2.0 * base * top;
            return top;
        }`;
    const BLEND_MAIN = `void main() {
        pcmcSecondaryMain();
        vec3 face = gl_FrontFacing ? pcmcFrontColor : pcmcBackColor;
        gl_FragColor = vec4(mix(face, pcmcBlend(face, gl_FragColor.rgb),
            pcmcMixAmount), mix(1.0, gl_FragColor.a, pcmcMixAmount));
    }`;

    // Plasticity creates one faceDirection instance per face batch; the cap bounds GPU programs.
    const MAX_COMPOSITES = 16;
    // Copied every frame: a batch can switch these after topology edits, e.g. a solid becoming an open shell.
    const RENDER_STATE_KEYS = ['side', 'depthTest', 'depthWrite', 'polygonOffset',
        'polygonOffsetFactor', 'polygonOffsetUnits', 'clippingPlanes', 'clipIntersection'];

    let lastMaterial = null;
    let lastMatcap = null;
    let lastVersion = null;
    let saveTimer = null;
    let restoreSelection = false;
    let ui = null;
    let colorRevision = 0;
    const savedColors = {};
    const defaults = {};
    const coloredAt = new WeakMap();
    const recolored = new WeakSet();
    const faceOfComposite = new WeakMap();
    const mix = { secondary: null, composites: new Map(), placements: [],
        hook: null, selection: '', mode: 0, amount: 0.5, busy: false, failing: false, error: '' };

    /** Return the original face material while a mixed replacement renders. */
    function currentFaceMaterial() {
        const active = window.PCMC_Editor?.nativeThree?.getActiveMaterial?.();
        return faceOfComposite.get(active) || active;
    }

    /** Ask the viewport for a frame after uniforms or materials change. */
    function requestRender() {
        window.PCMC_Editor?.nativeThree?.requestRender?.();
    }

    /** Accept only browser color-picker hex values. */
    function isHexColor(value) {
        return /^#[0-9a-f]{6}$/i.test(value);
    }

    /** Accept complete 3- or 6-digit hex typed into the picker, rejecting partial input. */
    function normalizeHex(value) {
        if (typeof value !== 'string') return null;
        if (isHexColor(value)) return value.toLowerCase();
        const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
        return short ? `#${short.slice(1).map(c => c + c).join('')}`.toLowerCase() : null;
    }

    /** Locate this mod's settings inside Plasticity's shared Storage folder. */
    function settingsFile() {
        const api = window.__plasticity_mods_api;
        return api?.path && api?.env?.storage
            ? api.path.join(api.env.storage, 'advanced_shader_settings.json') : null;
    }

    /** Save only user-controlled values in Plasticity's Storage folder. */
    function saveSettings() {
        clearTimeout(saveTimer);
        saveTimer = null;
        const file = settingsFile();
        const fs = window.__plasticity_mods_api?.fs;
        if (!file || !fs?.writeFileSync) return;
        const data = { version: 1, colors: { ...savedColors }, secondary: mix.selection,
            mode: mix.mode, amount: mix.amount };
        try { fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8'); }
        catch (error) { console.warn('[AdvancedShader] Settings could not be saved:', error); }
    }

    /** Coalesce slider and color-picker drags into one synchronous disk write. */
    function scheduleSave() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveSettings, SAVE_DELAY_MS);
    }

    /** Write a pending save before the window closes so the last drag is kept. */
    function flushSave() {
        if (saveTimer) saveSettings();
    }

    /** Read valid saved controls without trusting arbitrary file contents. */
    function applySettings(data) {
        if (!data || typeof data !== 'object') return;
        for (const key of colorKeys) {
            if (isHexColor(data.colors?.[key])) savedColors[key] = data.colors[key];
        }
        if (Number.isInteger(data.mode) && data.mode >= 0 && data.mode < blendModes.length) {
            mix.mode = data.mode;
        }
        if (typeof data.amount === 'number' && data.amount >= 0 && data.amount <= 1) {
            mix.amount = data.amount;
        }
        if (typeof data.secondary === 'string' && data.secondary.length <= 2048) {
            mix.selection = data.secondary;
            restoreSelection = !!data.secondary;
        }
    }

    /** Load Storage settings, or migrate older localStorage colors when none exist. */
    function loadSettings() {
        const file = settingsFile();
        const fs = window.__plasticity_mods_api?.fs;
        if (file && fs?.existsSync?.(file)) {
            try { applySettings(JSON.parse(fs.readFileSync(file, 'utf8'))); return; }
            catch (error) { console.warn('[AdvancedShader] Settings could not be read:', error); }
        }
        for (const key of colorKeys) {
            const value = localStorage.getItem(`pcmc_advanced_shader_${key}`);
            if (isHexColor(value)) savedColors[key] = value;
        }
        if (Object.keys(savedColors).length) saveSettings();
    }

    /** Target the native face-direction material and its two color uniforms. */
    function isFaceDirection(material) {
        return material?.name === 'faceDirection' && !faceOfComposite.has(material) &&
            colorKeys.every(key => typeof material.uniforms?.[key]?.value?.set === 'function');
    }

    /** Retain Plasticity's factory colors for the RESET action. */
    function rememberDefaults(material) {
        for (const key of colorKeys) {
            if (!defaults[key]) defaults[key] = material.uniforms[key].value.clone();
        }
    }

    /**
     * Bring one faceDirection instance to the current user colors. Factory colors are written back
     * only to instances this mod recolored, so untouched batches keep Plasticity's own values.
     */
    function applyColors(material) {
        if (!isFaceDirection(material) || coloredAt.get(material) === colorRevision) return;
        rememberDefaults(material);
        coloredAt.set(material, colorRevision);
        const touched = recolored.has(material);
        for (const key of colorKeys) {
            if (savedColors[key]) material.uniforms[key].value.set(savedColors[key]);
            else if (touched && defaults[key]) material.uniforms[key].value.copy(defaults[key]);
        }
        if (colorKeys.some(key => savedColors[key])) recolored.add(material);
        material.uniformsNeedUpdate = true;
    }

    /** Invalidate every instance's colors; the next frame recolors all batches in the scene. */
    function colorsChanged() {
        colorRevision++;
        const face = currentFaceMaterial();
        applyColors(face);
        requestRender();
    }

    /** Find the exact Shader mode section supplied by the inspector snapshot. */
    function shaderSection() {
        const heading = [...document.querySelectorAll('span.text-overline')]
            .find(element => element.textContent.trim() === 'Shader mode');
        return heading?.closest(SHADER_SECTION_SELECTOR) || null;
    }

    /** Return the native gallery button that activates faceDirection. */
    function faceButton(section = shaderSection()) {
        return section?.querySelector(FACE_ICON_SELECTOR)?.closest('button') || null;
    }

    /** Locate Material Options inside the active face-direction shader section. */
    function optionsContent() {
        const section = shaderSection();
        if (faceButton(section)?.getAttribute('data-state') !== 'active') return null;
        const heading = [...section.querySelectorAll('.detail-accordion span')]
            .find(element => element.textContent.trim() === 'Material Options');
        return heading?.closest('.detail-accordion')?.querySelector('.detail-accordion-content') || null;
    }

    /** Convert the live Three.js Color to an HTML color-picker value. */
    function inputColor(material, key) {
        const hex = `#${material.uniforms[key].value.getHexString()}`;
        return isHexColor(hex) ? hex : '#ffffff';
    }

    /** Store a user color; uniforms change in place, so composites follow without recompiling. */
    function setFaceColor(key, hex) {
        if (!colorKeys.includes(key) || !isHexColor(hex) || !optionsContent()) return false;
        if (!isFaceDirection(currentFaceMaterial())) return false;
        savedColors[key] = hex;
        colorsChanged();
        scheduleSave();
        return true;
    }

    /** Add the mod's scoped stylesheet once per window. */
    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = STYLES;
        document.head.append(style);
    }

    /** Create a PCMC color row whose popup lives in body, so inspector re-renders cannot orphan it. */
    function colorRow(key, label) {
        return window.PCMC_UI.createColorPicker({ label, color: '#ffffff', onChange: ({ color }) => {
            const hex = normalizeHex(color);
            if (hex) setFaceColor(key, hex);
        } });
    }

    /** List shader and matcap buttons already offered by Plasticity. */
    function galleryEntries() {
        const section = shaderSection();
        if (!section) return [];
        return [...section.querySelectorAll('button img[src]')]
            .filter(image => !image.src.endsWith('face-direction.png'))
            .map(image => ({ source: image.getAttribute('src'), button: image.closest('button') }));
    }

    /** Make a readable label from the gallery's existing asset name. */
    function galleryLabel(source) {
        const file = source.split(/[?#]/)[0].split('/').pop();
        try { return decodeURIComponent(file).replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '); }
        catch { return file; }
    }

    /** Create a PCMC dropdown row; options are filled by syncSelect. */
    function selectRow(label, onChange) {
        const row = window.PCMC_UI.createSelectRow({ label, options: [], custom: true, onChange });
        // The inspector is too narrow for label and dropdown side by side, so the dropdown gets its own line.
        Object.assign(row.wrapper.style, { flexDirection: 'column', alignItems: 'stretch', gap: '4px' });
        row.label.style.marginRight = '0';
        return row.wrapper;
    }

    /** Create the PCMC range row for blend strength in percent. */
    function amountRow() {
        return window.PCMC_UI.createInputRow({ label: 'Blend amount', type: 'range', min: 0, max: 100, step: 1,
            value: Math.round(mix.amount * 100), onChange: value => updateBlend(mix.mode, value / 100) }).wrapper;
    }

    /** Add one reset action for all face-direction custom parameters. */
    function resetButton() {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pcmc-btn pcmc-as-reset';
        button.innerHTML = RESET_ICON;
        button.append('Reset');
        button.addEventListener('click', resetFaceDirection);
        return button;
    }

    /**
     * Replace options when items or the chosen value change. The PCMC dropdown only redraws on
     * child mutations or change events, and a change event would re-run the selection handler.
     */
    function syncSelect(select, items, value) {
        const signature = JSON.stringify([items, value]);
        // The value check also reverts a pick that failed to load.
        if (select.dataset.signature === signature && select.value === value) return;
        select.dataset.signature = signature;
        select.replaceChildren(...items.map(([itemValue, text]) =>
            new Option(text, itemValue, itemValue === value, itemValue === value)));
    }

    /** Update the range row and the value label the PCMC row renders next to it. */
    function syncAmount(input) {
        const percent = String(Math.round(mix.amount * 100));
        if (input.value === percent) return;
        input.value = percent;
        if (input.nextElementSibling) input.nextElementSibling.textContent = percent;
    }

    /** Show the latest error, or a neutral note while a material loads. */
    function syncStatus(status) {
        status.textContent = mix.error || (mix.busy ? 'Loading material...' : '');
        status.classList.toggle('is-info', !mix.error);
        status.hidden = !status.textContent;
    }

    /** Keep UI values aligned with the current composition state. */
    function syncMixerInputs(entries) {
        // The dropdown already shows the user's pick while it loads; syncing would flip it back.
        if (!mix.busy) {
            syncSelect(ui.picker, [['', 'None'], ...entries.map(entry =>
                [entry.source, galleryLabel(entry.source)])], mix.selection);
        }
        syncSelect(ui.mode, blendModes.map((name, index) => [String(index), name]), String(mix.mode));
        syncAmount(ui.amount);
        ui.mixer.classList.toggle('is-busy', mix.busy);
        ui.reset.disabled = mix.busy;
        syncStatus(ui.status);
    }

    /** Mirror live uniform colors in the collapsed PCMC color rows. */
    function syncColors(material) {
        for (const key of colorKeys) {
            const color = inputColor(material, key);
            if (ui.colors[key].dataset.color === color) continue;
            ui.colors[key].dataset.color = color;
            ui.colors[key].updateValues({ color });
        }
    }

    /** Keep a GLSL version directive first when adding shared declarations. */
    function prefixShader(source, declarations) {
        const version = source.match(/^\s*#version[^\n]*\n/);
        if (!version) return `${declarations}\n${source}`;
        return `${version[0]}${declarations}\n${source.slice(version[0].length)}`;
    }

    /** Run the selected shader's main, then composite it over the face colors. */
    function mixedFragment(source) {
        const main = /\bvoid\s+main\s*\(\s*\)\s*\{/;
        if (!main.test(source)) throw new Error('Selected shader has no supported main()');
        const renamed = source.replace(main, 'void pcmcSecondaryMain() {');
        return prefixShader(`${renamed}\n${BLEND_MAIN}`, BLEND_GLSL);
    }

    /** Patch an explicit ShaderMaterial program. */
    function patchShaderMaterial(material, uniforms) {
        material.uniforms = { ...material.uniforms, ...uniforms };
        material.fragmentShader = mixedFragment(material.fragmentShader);
    }

    /** Patch a built-in Three.js material at compile time. */
    function patchBuiltInMaterial(material, uniforms) {
        const previous = material.onBeforeCompile?.bind(material);
        material.onBeforeCompile = (shader, renderer) => {
            previous?.(shader, renderer);
            Object.assign(shader.uniforms, uniforms);
            // A throw here would escape the native render call, so the source stays unpatched.
            try { shader.fragmentShader = mixedFragment(shader.fragmentShader); }
            catch (error) { failBlend(error); }
        };
        material.customProgramCacheKey = () => `pcmc-advanced-blend-${material.uuid}`;
    }

    /** Build a renderer-compatible copy of the selected material. */
    function buildMixedMaterial(secondary, face) {
        if (typeof secondary?.clone !== 'function') throw new Error('Selected material cannot be cloned');
        const material = secondary.clone();
        // Own uniform objects: sharing face's would let a recreated face write into the old one.
        const uniforms = { pcmcFrontColor: { value: face.uniforms.frontColor.value },
            pcmcBackColor: { value: face.uniforms.backColor.value },
            pcmcMixAmount: { value: mix.amount }, pcmcBlendMode: { value: mix.mode } };
        if (material.isShaderMaterial) patchShaderMaterial(material, uniforms);
        else patchBuiltInMaterial(material, uniforms);
        material.name = 'faceDirection';
        material.userData = { ...material.userData, pcmcAdvancedMix: true };
        syncRenderState(material, face);
        material.needsUpdate = true;
        return { material, uniforms };
    }

    /** Mirror the face batch's culling, depth and clipping state onto its composite. */
    function syncRenderState(material, face) {
        const changed = RENDER_STATE_KEYS.filter(key => key in face && material[key] !== face[key]);
        if (!changed.length) return;
        for (const key of changed) material[key] = face[key];
        // side and clipping are part of the compiled program, so the renderer must rebuild it.
        material.needsUpdate = true;
    }

    /** Detect a material or material array that carries one of this mod's composites. */
    function holdsComposite(value) {
        return Array.isArray(value) ? value.some(item => faceOfComposite.has(item)) : faceOfComposite.has(value);
    }

    /** Restore scene references after the native render call. */
    function restorePlacements() {
        for (const { object, original } of mix.placements) {
            if (holdsComposite(object.material)) object.material = original;
        }
        mix.placements = [];
    }

    /** Dispose one face's composite, e.g. when Plasticity disposes that batch material. */
    function dropComposite(face) {
        const entry = mix.composites.get(face);
        if (!entry) return;
        mix.composites.delete(face);
        face.removeEventListener?.('dispose', entry.onDispose);
        entry.material.dispose?.();
    }

    /** Dispose all composites when the selected shader changes. */
    function restoreComposite() {
        restorePlacements();
        if (!mix.composites.size) return;
        [...mix.composites.keys()].forEach(dropComposite);
        requestRender();
    }

    /** Remove the secondary material and its composite. */
    function clearBlend() {
        restoreComposite();
        mix.secondary?.dispose?.();
        mix.secondary = null;
        mix.selection = '';
    }

    /** Drop a composite that cannot build or compile, reporting it once. */
    function failBlend(error) {
        if (mix.failing) return;
        mix.failing = true;
        console.warn('[AdvancedShader] Blend disabled:', error);
        // Disposal waits for the frame because this can run inside the renderer's compile step.
        setTimeout(() => {
            clearBlend();
            mix.failing = false;
            mix.error = String(error?.message || error);
            scheduleSave();
            syncControls();
        }, 0);
    }

    /** Build and register a composite for one faceDirection instance. */
    function createComposite(face) {
        const { material, uniforms } = buildMixedMaterial(mix.secondary, face);
        faceOfComposite.set(material, face);
        const onDispose = () => dropComposite(face);
        face.addEventListener?.('dispose', onDispose);
        return { material, uniforms, onDispose };
    }

    /** Return the face's own composite, keeping the cache in least-recently-used order. */
    function compositeFor(face) {
        const entry = mix.composites.get(face) || createComposite(face);
        mix.composites.delete(face);
        mix.composites.set(face, entry);
        while (mix.composites.size > MAX_COMPOSITES) dropComposite(mix.composites.keys().next().value);
        syncRenderState(entry.material, face);
        entry.uniforms.pcmcFrontColor.value = face.uniforms.frontColor.value;
        entry.uniforms.pcmcBackColor.value = face.uniforms.backColor.value;
        return entry.material;
    }

    /** Swap every faceDirection instance in one object's material slot for its composite. */
    function placeComposite(object, value, values) {
        const next = values.map(item => isFaceDirection(item) ? compositeFor(item) : item);
        mix.placements.push({ object, original: value });
        object.material = Array.isArray(value) ? next : next[0];
    }

    /** Recolor and, while blending, swap all faceDirection batches in one scene pass. */
    function applyScene(scene) {
        const blending = !!mix.secondary;
        let swapped = false;
        scene.traverse(object => {
            const value = object.material;
            if (!value) return;
            const values = Array.isArray(value) ? value : [value];
            if (!values.some(isFaceDirection)) return;
            values.forEach(applyColors);
            if (!blending) return;
            placeComposite(object, value, values);
            swapped = true;
        });
        return swapped;
    }

    /** Render with composites without leaving them in Plasticity's scene. */
    function renderComposite(pass, original, context, args) {
        const scene = pass.scene;
        if (mix.busy || mix.failing || typeof scene?.traverse !== 'function' ||
            !isFaceDirection(currentFaceMaterial())) {
            return original.apply(context, args);
        }
        let swapped = false;
        try { swapped = applyScene(scene); }
        catch (error) { restorePlacements(); failBlend(error); }
        if (!swapped) return original.apply(context, args);
        try { return original.apply(context, args); }
        finally { restorePlacements(); }
    }

    /** Return the native shader pass, if the viewport has created it. */
    function shaderPass() {
        return window.PCMC_Editor?.getViewport?.()?.composer?.composer?.passes?.[RENDER_PASS_INDEX] || null;
    }

    /** Wrap the native pass after the bridge has inspected its material. */
    function ensureRenderHook() {
        const pass = shaderPass();
        if (!pass) return false;
        if (mix.hook?.pass === pass && pass[mix.hook.key] === mix.hook.wrapper) return true;
        const key = pass.__origRender ? '__origRender' : 'render';
        const original = pass[key];
        if (typeof original !== 'function') return false;
        if (mix.hook && mix.hook.pass[mix.hook.key] === mix.hook.wrapper) {
            mix.hook.pass[mix.hook.key] = mix.hook.original;
        }
        const wrapper = function (...args) { return renderComposite(pass, original, this, args); };
        pass[key] = wrapper;
        mix.hook = { pass, key, original, wrapper };
        return true;
    }

    /** Update shader uniforms without recompiling the selected material. */
    function updateBlend(mode, amount) {
        if (!Number.isInteger(mode) || mode < 0 || mode >= blendModes.length ||
            !Number.isFinite(amount)) return;
        mix.mode = mode;
        mix.amount = Math.max(0, Math.min(1, amount));
        for (const { uniforms } of mix.composites.values()) {
            uniforms.pcmcBlendMode.value = mix.mode;
            uniforms.pcmcMixAmount.value = mix.amount;
        }
        scheduleSave();
        requestRender();
    }

    /** Wait briefly for Plasticity's native gallery to activate a material. */
    function waitForMaterial(predicate) {
        return new Promise((resolve, reject) => {
            let attempts = 0;
            const timer = setInterval(() => {
                const material = window.PCMC_Editor?.nativeThree?.getActiveMaterial?.();
                if (predicate(material)) { clearInterval(timer); resolve(material); return; }
                if (++attempts >= 160) { clearInterval(timer); reject(new Error('Material switch timed out')); }
            }, 50);
        });
    }

    /** Match the native gallery's pointer event sequence. */
    function clickGalleryButton(button) {
        if (!button) return false;
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
            const EventClass = type.startsWith('pointer') ? PointerEvent : MouseEvent;
            button.dispatchEvent(new EventClass(type, { bubbles: true, cancelable: true, view: window }));
        }
        return true;
    }

    /** Capture a gallery material and return to faceDirection, committing only on success. */
    async function performSelection(entry, face) {
        const pending = waitForMaterial(material => material && material !== face &&
            !faceOfComposite.has(material) && !isFaceDirection(material));
        clickGalleryButton(entry.button);
        const secondary = (await pending).clone();
        try {
            const returning = waitForMaterial(isFaceDirection);
            clickGalleryButton(faceButton());
            await returning;
            if (!ensureRenderHook()) throw new Error('Native shader render pass is unavailable');
        } catch (error) {
            secondary.dispose?.();
            throw error;
        }
        mix.secondary?.dispose?.();
        mix.secondary = secondary;
        mix.selection = entry.source;
    }

    /** Switch the secondary material, keeping the previous blend if the switch fails. */
    async function selectSecondary(source) {
        if (mix.busy) return;
        mix.error = '';
        if (!source) { clearBlend(); scheduleSave(); syncControls(); return; }
        const entry = galleryEntries().find(item => item.source === source);
        const face = currentFaceMaterial();
        if (!entry?.button || !isFaceDirection(face)) return;
        mix.busy = true;
        restoreComposite();
        try { await performSelection(entry, face); scheduleSave(); }
        catch (error) {
            mix.error = String(error?.message || error);
            clickGalleryButton(faceButton());
            console.warn('[AdvancedShader] Blend selection failed:', error);
        } finally {
            mix.busy = false;
            syncControls();
            requestRender();
        }
    }

    /** Restore native face colors and remove the custom blend. */
    function resetFaceDirection() {
        clearBlend();
        mix.mode = 0; mix.amount = 0.5; mix.error = '';
        restoreSelection = false;
        for (const key of colorKeys) {
            delete savedColors[key];
            localStorage.removeItem(`pcmc_advanced_shader_${key}`);
        }
        colorsChanged();
        saveSettings();
        syncControls();
    }

    /** Build the face-direction controls once per inspector panel instance. */
    function createControls() {
        injectStyles();
        const colors = { frontColor: colorRow('frontColor', 'Front faces'),
            backColor: colorRow('backColor', 'Back faces') };
        const pickerWrapper = selectRow('Blend with', selectSecondary);
        const modeWrapper = selectRow('Blend mode', value => updateBlend(Number(value), mix.amount));
        const amountWrapper = amountRow();
        const mixer = document.createElement('div');
        mixer.className = 'pcmc-as-mixer';
        mixer.append(pickerWrapper, modeWrapper, amountWrapper);
        const status = document.createElement('div');
        status.className = 'pcmc-as-status';
        const reset = resetButton();
        const root = document.createElement('div');
        root.id = ROOT_ID;
        root.append(colors.frontColor, colors.backColor, mixer, reset, status);
        return { root, colors, mixer, reset, status, picker: pickerWrapper.querySelector('select'),
            mode: modeWrapper.querySelector('select'), amount: amountWrapper.querySelector('input') };
    }

    /** Drop the controls when faceDirection leaves the inspector. */
    function removeControls() {
        ui?.root.remove();
        ui = null;
    }

    /** Reselect the saved secondary material once its gallery button exists. */
    function restoreSavedSelection(entries) {
        if (!restoreSelection || mix.busy || !entries.some(entry => entry.source === mix.selection)) return;
        restoreSelection = false;
        setTimeout(() => selectSecondary(mix.selection), 0);
    }

    /** Keep controls attached only while faceDirection is the active shader. */
    function syncControls() {
        // Colors also need the hook: new face batches appear only inside the render pass scene.
        ensureRenderHook();
        if (!window.PCMC_UI?.createColorPicker) return;
        const content = optionsContent();
        const material = currentFaceMaterial();
        if (!content || !isFaceDirection(material)) { removeControls(); return; }
        // A detached root belongs to a panel Plasticity already replaced; its dropdowns clean themselves up.
        if (!ui?.root.isConnected) ui = createControls();
        if (ui.root.parentElement !== content) content.append(ui.root);
        syncColors(material);
        const entries = galleryEntries();
        syncMixerInputs(entries);
        restoreSavedSelection(entries);
    }

    /** Respond to a native material change without modifying other modes. */
    function onMaterialChanged(matcap, material) {
        if (!material) return;
        if (material === lastMaterial && matcap === lastMatcap && material.version === lastVersion) return;
        lastMaterial = material;
        lastMatcap = matcap;
        lastVersion = material.version;
        if (faceOfComposite.has(material)) { syncControls(); return; }
        applyColors(material);
        if (!isFaceDirection(material) && !mix.busy) restoreComposite();
        syncControls();
    }

    /** Subscribe to native material changes and apply saved colors to the first material. */
    function startWatch() {
        const native = window.PCMC_Editor?.nativeThree;
        if (!native?.onMatcapChanged) return false;
        native.onMatcapChanged(onMaterialChanged);
        const material = native.getActiveMaterial?.();
        if (material && material !== lastMaterial) {
            lastMaterial = material;
            lastMatcap = native.getActiveMatcap?.() || null;
            lastVersion = material.version;
            applyColors(material);
        }
        syncControls();
        return true;
    }

    loadSettings();
    window.PCMC_AdvancedShader = { version: VERSION, syncControls };
    window.addEventListener('beforeunload', flushSave);
    setInterval(syncControls, 800);
    if (!startWatch()) {
        let attempts = 0;
        const timer = setInterval(() => {
            if (startWatch() || ++attempts >= 120) clearInterval(timer);
        }, 500);
    }
})();
