/**
 * @fileoverview PCMC Boot Screen v1.4.2
 * Splash overlay shown while PCMC mods load: theme aware (Theme_Engine), localized (en/ru),
 * hides on `pcmc:mods-loaded` from injector.js, can be skipped (button or Esc).
 * Hero animations live in anims/*.cjs (assembly, gyro, lattice); one is picked at random per launch.
 * During every exit the real viewport camera makes a small orbit and returns exactly to the user's view.
 */
(function bootScreen() {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api || !api.env || !api.storage) return;

    const { fs, path } = api;
    const MOD_NAME = '_BootScreen';
    const LOG_PREFIX = `[PCMC] [${MOD_NAME}]`;
    const VEIL_ID = 'pls-veil';
    const STYLE_ID = 'pls-veil-style';
    const STORAGE_KEY = 'boot_screen_config';
    const LEGACY_LS_KEY = 'pls_boot_lang';
    const THEME_STORAGE_KEY = 'theme_engine';
    const THEME_LS_KEY = 'plasticity_theme_engine_v2_settings';
    const MODS_LOADED_EVENT = 'pcmc:mods-loaded';
    const SUPPORTED_LANGS = Object.freeze(['en', 'ru']);
    const DEFAULT_LANG = 'en';
    const ANIM_IDS = Object.freeze(['assembly', 'gyro', 'lattice']);
    const RANDOM_ANIM = 'random';
    // Preview pages and tests register factories here instead of reading anims/*.cjs from disk.
    const PRELOADED_ANIMS_KEY = '__PCMC_BOOT_ANIMS__';

    const TIMING = Object.freeze({
        // Mods keep rearranging the UI for a while after loading; exiting earlier makes the exit stutter.
        minVisible: 3500,
        maxVisible: 15000,   // a broken mod or injector must never lock the UI behind the veil
        legacyTotal: 3500,   // injector without the event: fixed duration
        sceneWait: 2500,     // how long an animation may wait for the Plasticity camera after mods loaded
        expectedLoad: 3300,
        barFinish: 250,
        bgFade: 700,
        skipFade: 200
    });

    const DEFAULT_STRINGS = Object.freeze({
        title: 'PLASTICITY',
        subtitle: 'Community Mods Collection',
        loading: 'Initializing UI...',
        skip: 'Skip',
        fallback_tip: 'Keep creating!'
    });

    const DEFAULT_COLORS = Object.freeze({
        bg: '#0F0F0F', title: '#E0E0E0', accent: '#8b5cf6', barBg: '#222222', text: '#999999'
    });

    // Colors are interpolated into CSS custom properties, so only plain color literals are allowed.
    const SAFE_COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([\d\s.,%]+\))$/i;
    // The viewport background may be a gradient (Theme_Engine "Gradient..."); same idea: a whitelist of characters,
    // no url()/var()/expression and balanced parentheses, so the value cannot leave the declaration.
    const SAFE_GRADIENT_RE = /^(?:repeating-)?(?:linear|radial|conic)-gradient\([#\w\s.,%()+-]+\)$/i;
    const UNSAFE_CSS_RE = /url|var|expression|image|attr/i;
    // Theme_Engine appends `/* pcmc_grad_meta:{...} */` for its gradient editor; CSS does not need it.
    const CSS_COMMENT_RE = /\/\*[\s\S]*?\*\//g;
    const VIEWPORT_BG_VAR = '--viewport-bg';

    // settings.json is JSON5-like (unquoted keys, single quotes, trailing commas): JSON.parse rejects it.
    const I18N_BLOCK_RE = /["']?Internationalization["']?\s*:\s*\{([^}]*)\}/;
    const LOCALE_RE = /["']?locale["']?\s*:\s*["']([^"']+)["']/;

    const MOD_DIR = typeof __dirname === 'string' ? __dirname : null;
    const LOCALIZATION_DIR = MOD_DIR ? path.join(path.dirname(MOD_DIR), 'localization') : null;
    const ANIM_DIR = MOD_DIR ? path.join(MOD_DIR, 'anims') : null;
    // One run per file: enough to see why a Plasticity build ignores the camera sweep or a landing.
    const LOG_FILE = api.env.logs ? path.join(api.env.logs, 'boot_screen.log') : null;

    // ---------- Generic helpers ----------

    const logError = (message, error) => console.error(LOG_PREFIX, message, error === undefined ? '' : error);
    const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
    const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;
    const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];

    /** Appends one line to boot_screen.log; logging must never break the splash. */
    function writeLog(message, data) {
        if (!LOG_FILE) return;
        const line = `[${new Date().toISOString()}] ${message}${data === undefined ? '' : ' ' + JSON.stringify(data)}\n`;
        safeCall(() => fs.appendFileSync(LOG_FILE, line));
    }

    /** Runs fn and returns its result, or fallback if it throws. */
    function safeCall(fn, fallback = null) {
        try { return fn(); } catch (e) { return fallback; }
    }

    /** Reads a UTF-8 file, returns null if it is missing or unreadable. */
    function readText(filePath) {
        try {
            return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : null;
        } catch (e) {
            logError(`Cannot read ${filePath}`, e);
            return null;
        }
    }

    /** Reads and parses a JSON file, returns null on any failure. */
    function readJson(filePath) {
        const text = readText(filePath);
        if (text === null) return null;
        try { return JSON.parse(text); } catch (e) {
            logError(`Invalid JSON in ${filePath}`, e);
            return null;
        }
    }

    /** Returns the first non-null result of normalize(readJson(path)) over the candidate paths. */
    function firstValidJson(paths, normalize) {
        for (const filePath of paths) {
            const value = normalize(readJson(filePath));
            if (value) return value;
        }
        return null;
    }

    // ---------- Plasticity settings ----------

    /** Raw text of Plasticity's settings.json, or null. */
    function readPlasticitySettings() {
        const home = safeCall(() => api.require('os').homedir(), '');
        return home ? readText(path.join(home, '.plasticity', 'config', 'v2', 'settings.json')) : null;
    }

    /** Value captured by valueRe inside the `{...}` block captured by blockRe, or null. */
    function settingValue(text, blockRe, valueRe) {
        const block = text && blockRe.exec(text);
        const value = block && valueRe.exec(block[1]);
        return value ? value[1] : null;
    }

    // ---------- Language ----------

    /** Maps a locale such as 'ru-RU' to a supported language code, or null. */
    function normalizeLang(value) {
        if (typeof value !== 'string') return null;
        const code = value.trim().toLowerCase().split(/[-_]/)[0];
        return SUPPORTED_LANGS.includes(code) ? code : null;
    }

    const normalizeAnimation = (value) => (ANIM_IDS.includes(value) ? value : RANDOM_ANIM);

    /** Loads the persisted splash config; a corrupted file yields defaults. */
    function loadConfig() {
        const saved = safeCall(() => api.storage.get(STORAGE_KEY), {});
        const source = isPlainObject(saved) ? saved : {};
        return {
            lang: normalizeLang(source.lang),
            manualOverride: source.manualOverride === true,
            animation: normalizeAnimation(source.animation),
            lastAnimation: ANIM_IDS.includes(source.lastAnimation) ? source.lastAnimation : null
        };
    }

    /** Persists the config and mirrors the language for mods that may still read localStorage. */
    function saveConfig(config) {
        if (!safeCall(() => api.storage.set(STORAGE_KEY, config), false)) logError('Config save failed');
        safeCall(() => localStorage.setItem(LEGACY_LS_KEY, config.lang));
    }

    /** Picks the language: manual choice, then Plasticity locale, then saved/legacy value, then en. */
    function resolveLang(config, detected) {
        if (config.manualOverride && config.lang) return config.lang;
        const legacy = safeCall(() => normalizeLang(localStorage.getItem(LEGACY_LS_KEY)));
        return detected || config.lang || legacy || DEFAULT_LANG;
    }

    const nextLang = (lang) => SUPPORTED_LANGS[(SUPPORTED_LANGS.indexOf(lang) + 1) % SUPPORTED_LANGS.length];

    /** Fixed animation from config, or a random one that differs from the previous launch. */
    function resolveAnimation(config) {
        if (config.animation !== RANDOM_ANIM) return config.animation;
        const pool = ANIM_IDS.filter((id) => id !== config.lastAnimation);
        return pickRandom(pool.length ? pool : ANIM_IDS);
    }

    // ---------- Locale data ----------

    const candidatePaths = (fileName) => [MOD_DIR, LOCALIZATION_DIR]
        .filter(Boolean)
        .map((dir) => path.join(dir, fileName));

    /** Keeps only known string keys so a lang file cannot inject arbitrary fields. */
    function asStrings(data) {
        if (!isPlainObject(data)) return null;
        const keys = Object.keys(DEFAULT_STRINGS).filter((key) => isNonEmptyString(data[key]));
        return keys.length ? Object.fromEntries(keys.map((key) => [key, data[key]])) : null;
    }

    function asTips(data) {
        if (!Array.isArray(data)) return null;
        const tips = data.filter(isNonEmptyString);
        return tips.length ? tips : null;
    }

    /** Builds strings and tips for a language, always from defaults, with en tips as fallback. */
    function loadLocale(lang) {
        const overrides = firstValidJson(candidatePaths(`${MOD_NAME}_lang_${lang}.json`), asStrings);
        const strings = { ...DEFAULT_STRINGS, ...overrides };
        const tips = firstValidJson(candidatePaths(`tips_${lang}.json`), asTips)
            || firstValidJson(candidatePaths(`tips_${DEFAULT_LANG}.json`), asTips)
            || [strings.fallback_tip];
        return { lang, strings, tips };
    }

    // ---------- Theme ----------

    const safeColor = (value, fallback) => (
        typeof value === 'string' && SAFE_COLOR_RE.test(value.trim()) ? value.trim() : fallback
    );

    /** True if every ')' closes an earlier '(' and all of them are closed. */
    function balancedParens(text) {
        let depth = 0;
        for (const ch of text) {
            depth += ch === '(' ? 1 : ch === ')' ? -1 : 0;
            if (depth < 0) return false;
        }
        return depth === 0;
    }

    /** A plain color or a safe CSS gradient (Theme_Engine meta comment stripped), else fallback. */
    function safeBackground(value, fallback) {
        if (typeof value !== 'string') return fallback;
        const clean = value.replace(CSS_COMMENT_RE, '').trim();
        if (SAFE_COLOR_RE.test(clean)) return clean;
        const isGradient = SAFE_GRADIENT_RE.test(clean) && !UNSAFE_CSS_RE.test(clean) && balancedParens(clean);
        return isGradient ? clean : fallback;
    }

    /** Plasticity's own viewport background (`--viewport-bg` on :root), used when Theme_Engine is off. */
    const nativeViewportBg = () => safeBackground(
        safeCall(() => getComputedStyle(document.documentElement).getPropertyValue(VIEWPORT_BG_VAR), ''), DEFAULT_COLORS.bg);

    /** Reads Theme_Engine settings from its storage file, falling back to its localStorage copy. */
    function readThemeSettings() {
        const stored = safeCall(() => api.storage.get(THEME_STORAGE_KEY));
        if (isPlainObject(stored) && Object.keys(stored).length > 0) return stored;
        return safeCall(() => JSON.parse(localStorage.getItem(THEME_LS_KEY)));
    }

    /**
     * Splash colors from the active Theme_Engine theme, or the built-in palette. The background always follows
     * the viewport (including gradients), so the veil dissolves into the scene without a visible edge.
     */
    function readThemeColors() {
        const settings = readThemeSettings();
        const colors = settings && settings.enabled && settings.activeTheme && settings.activeTheme.colors;
        const viewportBg = nativeViewportBg();
        if (!isPlainObject(colors)) return { ...DEFAULT_COLORS, bg: viewportBg };
        const neutral = colors.neutral || {};
        const accent = colors.accent || {};
        return {
            bg: safeBackground(colors.viewport, viewportBg),
            title: safeColor(neutral['50'], DEFAULT_COLORS.title),
            accent: safeColor(accent['600'], DEFAULT_COLORS.accent),
            barBg: safeColor(neutral['800'], DEFAULT_COLORS.barBg),
            text: safeColor(neutral['400'], DEFAULT_COLORS.text)
        };
    }

    // ---------- Animation modules ----------

    /** CommonJS factory: preloaded (preview page, tests) or compiled from anims/<id>.cjs. */
    function resolveFactory(id) {
        const preloaded = window[PRELOADED_ANIMS_KEY];
        if (preloaded && typeof preloaded[id] === 'function') return preloaded[id];
        const code = ANIM_DIR && readText(path.join(ANIM_DIR, `${id}.cjs`));
        // The files are .cjs so that injector.js does not run them as standalone mods.
        return code ? new Function('module', 'exports', code) : null;
    }

    /** Evaluates a module and returns its export (a create function), or null. */
    function requireModule(id) {
        try {
            const factory = resolveFactory(id);
            if (!factory) return null;
            const module = { exports: {} };
            factory(module, module.exports);
            return typeof module.exports === 'function' ? module.exports : null;
        } catch (e) {
            logError(`Module ${id} failed to load`, e);
            return null;
        }
    }

    /** Shared toolkit for animation modules: DOM helper and the Plasticity scene (camera, panels). */
    function createKit(ownRoot) {
        const createScene = requireModule('scene');
        return { el, scene: createScene ? safeCall(() => createScene({ ownRoot, log: writeLog })) : null };
    }

    /** Creates the hero animation; null means "no hero" (reduced motion or a broken module). */
    function createAnimation(id, kit) {
        const reduced = safeCall(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, false);
        if (reduced) return null;
        const create = requireModule(id);
        return create ? safeCall(() => create(kit)) : null;
    }

    // ---------- View ----------

    /** Returns the core splash stylesheet; colors come from custom properties on the veil. */
    function buildCss() {
        return `
            #${VEIL_ID} { position: fixed; inset: 0; z-index: 2147483647; display: flex; flex-direction: column;
                align-items: center; justify-content: center; font-family: 'Segoe UI', system-ui, sans-serif;
                cursor: progress; user-select: none; overflow: hidden; transition: opacity ${TIMING.skipFade}ms ease; }
            #${VEIL_ID}.pv-exiting { pointer-events: none; }
            #${VEIL_ID}.pv-skipped { opacity: 0; pointer-events: none; }
            .pv-bg { position: absolute; inset: 0; background: var(--pv-bg); transition: opacity ${TIMING.bgFade}ms ease; }
            .pv-bg-out .pv-bg { opacity: 0; }
            .pv-container { position: relative; text-align: center; width: 100%; max-width: 800px; display: flex; flex-direction: column; align-items: center; }
            .pv-hero { position: relative; width: 300px; height: 240px; margin-bottom: 6px; }
            .pv-hero:empty { height: 0; margin: 0; }
            .pv-stage { position: absolute; inset: 0; perspective: 800px; }
            .pv-title { font-size: 56px; font-weight: 700; color: var(--pv-title); margin-bottom: 5px; display: flex; letter-spacing: 0.02em; }
            .pv-title span { display: inline-block; opacity: 0; transform: translateY(16px); animation: pv-letter .6s cubic-bezier(.2,.75,.2,1) forwards; }
            .pv-subtitle { font-size: 14px; font-weight: 600; text-transform: uppercase; color: var(--pv-accent); letter-spacing: 1.5px; margin-bottom: 40px; }
            .pv-bar-bg { position: relative; width: 500px; max-width: 80vw; height: 4px; border-radius: 2px; overflow: hidden; background: var(--pv-barBg); }
            .pv-bar-fill { position: absolute; inset: 0; background: var(--pv-accent); transform-origin: left; transform: scaleX(0); }
            .pv-bar-shine { position: absolute; top: 0; bottom: 0; width: 28%; mix-blend-mode: overlay; transform: translateX(-120%);
                background: linear-gradient(90deg, transparent, rgba(255,255,255,.6), transparent); animation: pv-shine 1.7s ease-in-out infinite; }
            .pv-tip { margin-top: 34px; font-size: 16px; font-style: italic; color: var(--pv-text); padding: 0 20px; min-height: 50px; }
            .pv-subtitle, .pv-tip { animation: pv-fade-up .6s .6s ease-out both; }
            .pv-btn { font: inherit; font-size: 11px; font-weight: bold; padding: 4px 10px; cursor: pointer;
                background: transparent; border: 1px solid var(--pv-text); border-radius: 4px; color: var(--pv-text);
                opacity: 0.3; transition: opacity 0.2s, color 0.2s, border-color 0.2s; }
            .pv-btn:hover, .pv-btn:focus-visible { opacity: 1; color: var(--pv-title); border-color: var(--pv-title); outline: none; }
            .pv-lang-btn { position: absolute; bottom: 30px; left: 30px; }
            .pv-skip-btn { opacity: 0.6; }
            .pv-footer { position: absolute; bottom: 30px; right: 30px; display: flex; align-items: center; gap: 14px; }
            .pv-loading { font-size: 12px; color: var(--pv-text); opacity: 0.7; }
            .pv-exiting .pv-title, .pv-exiting .pv-subtitle, .pv-exiting .pv-tip, .pv-exiting .pv-bar-bg,
            .pv-exiting .pv-footer, .pv-exiting .pv-lang-btn { animation: pv-text-out .45s cubic-bezier(.5,0,.8,.3) forwards; }
            @keyframes pv-letter { to { opacity: 1; transform: translateY(0); } }
            @keyframes pv-fade-up { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
            @keyframes pv-shine { from { transform: translateX(-120%); } to { transform: translateX(460%); } }
            @keyframes pv-text-out { to { opacity: 0; transform: translateY(-12px); } }
            @media (prefers-reduced-motion: reduce) { #${VEIL_ID} *, #${VEIL_ID} *::after { animation-duration: 1ms !important; animation-iteration-count: 1 !important; animation-delay: 0s !important; } }
        `;
    }

    /** Creates an element with an optional class and text (always via textContent). */
    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    /** Builds the veil DOM and returns references to the nodes that change at runtime. */
    function buildVeil() {
        const ui = {
            root: el('div'), langBtn: el('button', 'pv-btn pv-lang-btn'), hero: el('div', 'pv-hero'),
            title: el('div', 'pv-title'), subtitle: el('div', 'pv-subtitle'), fill: el('div', 'pv-bar-fill'),
            tip: el('div', 'pv-tip'), loading: el('div', 'pv-loading'), skipBtn: el('button', 'pv-btn pv-skip-btn')
        };
        ui.root.id = VEIL_ID;
        ui.langBtn.type = 'button';
        ui.skipBtn.type = 'button';
        const bar = el('div', 'pv-bar-bg');
        bar.append(ui.fill, el('div', 'pv-bar-shine'));
        const container = el('div', 'pv-container');
        container.append(ui.hero, ui.title, ui.subtitle, bar, ui.tip);
        const footer = el('div', 'pv-footer');
        footer.append(ui.loading, ui.skipBtn);
        ui.root.append(el('div', 'pv-bg'), ui.langBtn, container, footer);
        return ui;
    }

    /** Fills the title with per-letter spans for the staggered reveal. */
    function renderTitle(node, text) {
        node.replaceChildren(...[...text].map((ch, i) => {
            const span = el('span', null, ch);
            span.style.animationDelay = `${(0.15 + i * 0.045).toFixed(3)}s`;
            return span;
        }));
    }

    /** Writes locale texts into the veil; a new random tip is picked on every call. */
    function renderLocale(ui, locale) {
        const { strings } = locale;
        ui.langBtn.textContent = locale.lang.toUpperCase();
        renderTitle(ui.title, strings.title);
        ui.subtitle.textContent = strings.subtitle;
        ui.tip.textContent = pickRandom(locale.tips);
        ui.loading.textContent = strings.loading;
        ui.skipBtn.textContent = strings.skip;
        ui.skipBtn.title = `${strings.skip} (Esc)`;
    }

    /** Inserts the stylesheet (core + animation) and the veil with theme colors as custom properties. */
    function mountVeil(colors, animCss) {
        const style = el('style');
        style.id = STYLE_ID;
        style.textContent = buildCss() + (animCss || '');
        document.head.appendChild(style);
        const ui = buildVeil();
        Object.entries(colors).forEach(([key, value]) => ui.root.style.setProperty(`--pv-${key}`, value));
        // documentElement, not body: the host app may re-render body content during startup.
        document.documentElement.appendChild(ui.root);
        return { ...ui, style };
    }

    /** Animates the progress bar; scaleX instead of width keeps it on the compositor while mods block the thread. */
    function animateBar(fill, to, durationMs) {
        fill.style.transition = `transform ${durationMs}ms cubic-bezier(0.1, 0.6, 0.1, 1)`;
        fill.style.transform = `scaleX(${to})`;
    }

    /** Mounts the hero animation into a perspective stage; returns the stage or null. */
    function mountHero(ui, anim) {
        if (!anim) return null;
        const stage = ui.hero.appendChild(el('div', 'pv-stage'));
        if (safeCall(() => (anim.mount(stage), true), false)) return stage;
        stage.remove();
        return null;
    }

    // ---------- Lifecycle ----------

    /** Switches the splash language and persists the choice. */
    function toggleLanguage(ui, session) {
        const lang = nextLang(session.lang);
        session.lang = lang;
        // Picking the language Plasticity already uses means "follow Plasticity" again.
        saveConfig({ ...session.config, lang, manualOverride: lang !== session.detected });
        renderLocale(ui, loadLocale(lang));
    }

    function removeVeil(ui) {
        ui.root.remove();
        ui.style.remove();
    }

    /**
     * Runs the animation's exit choreography; the background fades while the hero still flies over the app.
     * The exit reads the camera first, then the sweep offsets it, so landings target the user's own view.
     */
    function playExit(ui, view) {
        ui.root.classList.add('pv-exiting');
        animateBar(ui.fill, 1, TIMING.barFinish);
        const { anim, stage, scene } = view;
        const plan = (anim && stage && safeCall(() => anim.exit({ stage, layer: ui.root }))) || { bgDelay: TIMING.barFinish, duration: 0 };
        writeLog('exit', { animation: anim && anim.id, plan });
        if (plan.sweep && scene) safeCall(() => scene.sweepCamera(plan.sweep));
        setTimeout(() => ui.root.classList.add('pv-bg-out'), plan.bgDelay);
        setTimeout(() => removeVeil(ui), Math.max(plan.duration, plan.bgDelay + TIMING.bgFade));
    }

    /** Creates the hide routine; it runs once, whichever trigger fires first. */
    function createHider(ui, cleanup, exitFn) {
        let done = false;
        return (skipped) => {
            if (done) return;
            done = true;
            cleanup();
            if (!skipped) return exitFn();
            ui.root.classList.add('pv-skipped');
            setTimeout(() => removeVeil(ui), TIMING.skipFade);
        };
    }

    /**
     * Calls onReady once all mods are loaded and returns an unsubscribe function.
     * Without `api.lifecycle` (injector older than 2026-11-09) falls back to the fixed legacy duration.
     */
    function onModsLoaded(onReady) {
        const lifecycle = api.lifecycle;
        if (!lifecycle) {
            const timer = setTimeout(onReady, TIMING.legacyTotal);
            return () => clearTimeout(timer);
        }
        if (lifecycle.modsLoaded) {
            onReady();
            return () => {};
        }
        window.addEventListener(MODS_LOADED_EVENT, onReady, { once: true });
        return () => window.removeEventListener(MODS_LOADED_EVENT, onReady);
    }

    /** Calls done when the animation reports its scene ready (camera, viewport) or after sceneWait. */
    function whenAnimReady(anim, done) {
        const deadline = Date.now() + TIMING.sceneWait;
        const ready = () => !anim || !anim.isReady || safeCall(() => anim.isReady(), true);
        const tick = () => (ready() || Date.now() >= deadline ? done() : setTimeout(tick, 100));
        tick();
    }

    /** Wires hide triggers: mods loaded (respecting minVisible and scene readiness), Skip, Esc, hard cap. */
    function startLifecycle(ui, view) {
        const { anim } = view;
        const shownAt = Date.now();
        let unsubscribe = () => {};
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            hide(true);
        };
        // Leftover timers are harmless: the hider runs only once.
        const hide = createHider(ui, () => {
            unsubscribe();
            window.removeEventListener('keydown', onKey, true);
        }, () => playExit(ui, view));
        const onReady = () => setTimeout(() => whenAnimReady(anim, () => hide(false)), Math.max(0, TIMING.minVisible - (Date.now() - shownAt)));
        ui.skipBtn.addEventListener('click', (e) => { e.stopPropagation(); hide(true); });
        window.addEventListener('keydown', onKey, true);
        setTimeout(() => hide(false), TIMING.maxVisible);
        unsubscribe = onModsLoaded(onReady);
    }

    /** Resolves language and animation, persisting what changed (language, last random animation). */
    function prepareSession() {
        const settingsText = readPlasticitySettings();
        const detected = normalizeLang(settingValue(settingsText, I18N_BLOCK_RE, LOCALE_RE));
        const config = loadConfig();
        const lang = resolveLang(config, detected);
        const animation = resolveAnimation(config);
        const next = { ...config, lang, lastAnimation: animation };
        if (lang !== config.lang || animation !== config.lastAnimation) saveConfig(next);
        return { detected, lang, animation, config: next };
    }

    /** Entry point: resolves language, theme and animation, shows the veil, starts the hide lifecycle. */
    function main() {
        if (document.getElementById(VEIL_ID)) return;
        if (LOG_FILE) safeCall(() => fs.writeFileSync(LOG_FILE, ''));
        const session = prepareSession();
        writeLog('start', { animation: session.animation, lang: session.lang, injectorEvent: !!api.lifecycle });
        const ownRoot = { contains: (node) => !!(node && node.closest && node.closest(`#${VEIL_ID}`)) };
        const kit = createKit(ownRoot);
        const anim = createAnimation(session.animation, kit);
        const ui = mountVeil(readThemeColors(), anim && safeCall(() => anim.css(), ''));
        const view = { anim, stage: mountHero(ui, anim), scene: anim ? kit.scene : null };
        renderLocale(ui, loadLocale(session.lang));
        ui.langBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleLanguage(ui, session); });
        // Start from 0 on the next frame so the transition actually plays.
        requestAnimationFrame(() => animateBar(ui.fill, 0.9, TIMING.expectedLoad));
        startLifecycle(ui, view);
    }

    try { main(); } catch (e) { logError('Init failed', e); }
})();
