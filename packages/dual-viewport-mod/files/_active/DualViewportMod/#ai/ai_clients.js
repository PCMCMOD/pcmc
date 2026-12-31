'use strict';

/**
 * DualViewportMod AI Clients & Storage Module (#ai/ai_clients.js).
 * Contains the Google Gemini (Nano Banana 3 / 2.1 / 2) HTTP client, pricing & usage
 * estimators, and localStorage-only prompt history / budget tracker helpers.
 */

const PROMPT_HISTORY_KEY = 'dual_viewport_prompts_history';
const GEMINI_BUDGET_KEY = 'dual_viewport_gemini_budget';
const MAX_PROMPT_HISTORY = 20;

const NANO_BANANA_3_MODEL = 'gemini-nano-banana-3';
const NANO_BANANA_2_1_MODEL = 'gemini-nano-banana-2.1';

const GEMINI_MODEL_RATES = {
    'gemini-nano-banana-3': { input: 1.50, textOutput: 7.50, output: 30.00 },
    'gemini-nano-banana-2.1': { input: 0.50, textOutput: 3.00, output: 30.00 },
    'gemini-3.1-flash-lite-image': { input: 0.25, textOutput: 1.50, output: 30.00 },
    'gemini-3.1-flash-image': { input: 0.50, textOutput: 3.00, output: 60.00 },
    'gemini-3-pro-image': { input: 2.00, textOutput: 12.00, output: 120.00 },
    'gemini-2.5-flash-image': { input: 0.50, textOutput: 2.50, output: 60.00 },
};

// Official pay-as-you-go flat per-image guidance for Nano Banana 3 by output resolution.
const GEMINI_NB3_FLAT_COST = {
    '0.5K': 0.0336,
    '1K': 0.0336,
    '2K': 0.0504,
    '4K': 0.1130,
    '8K': 0.3402,
};

/** Checks whether the given model ID is Google's Nano Banana 3 flagship. */
function isNanoBanana3(model) {
    return model === NANO_BANANA_3_MODEL;
}

/** Safe localStorage getter (no-op in non-DOM test contexts). */
function lsGet(key) {
    try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch (e) { return null; }
}

/** Safe localStorage setter. */
function lsSet(key, val) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, val); } catch (e) {}
}

/** Safe localStorage remover. */
function lsRemove(key) {
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); } catch (e) {}
}

/** Strips data URL prefix and detects MIME type from a base64 image string. */
function parseDataUrl(img) {
    const raw = String(img || '');
    const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    const cleanBase64 = raw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
    return { cleanBase64, mimeType: match ? match[1] : 'image/png' };
}

/** Decodes base64 UTF-8 string safely in both Node and Electron browser contexts. */
function decodeBase64Utf8(b64) {
    if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64').toString('utf-8');
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
}

/** Reads prompt history from localStorage (migrating legacy disk file once if present). */
function getPromptHistory(api = null) {
    try {
        const local = lsGet(PROMPT_HISTORY_KEY);
        if (local) {
            const parsed = JSON.parse(local);
            if (Array.isArray(parsed)) return parsed;
        }
    } catch (e) {}

    const storageDir = api?.env?.storage || '';
    const legacyPath = api && storageDir ? api.path.join(storageDir, 'DualViewportMod_prompts.json') : '';
    if (api && legacyPath && api.fs.existsSync(legacyPath)) {
        try {
            const data = JSON.parse(api.fs.readFileSync(legacyPath, 'utf-8'));
            if (Array.isArray(data)) {
                lsSet(PROMPT_HISTORY_KEY, JSON.stringify(data));
                api.fs.unlinkSync(legacyPath);
                return data;
            }
        } catch (e) {}
    }
    return [];
}

/** Saves prompt history strictly in localStorage for privacy. */
function savePromptHistory(history) {
    lsSet(PROMPT_HISTORY_KEY, JSON.stringify(history));
}

/** Prepends a deduplicated prompt into history (capped at MAX_PROMPT_HISTORY). */
function addPromptToHistory(prompt, api = null) {
    const trimmed = String(prompt || '').trim();
    if (!trimmed) return getPromptHistory(api);
    const next = getPromptHistory(api).filter((item) => item !== trimmed);
    next.unshift(trimmed);
    const capped = next.length > MAX_PROMPT_HISTORY ? next.slice(0, MAX_PROMPT_HISTORY) : next;
    savePromptHistory(capped);
    return capped;
}

/** Reads local Gemini spend counter and optional user-configured USD budget limit. */
function readGeminiSpendState() {
    try {
        const raw = lsGet(GEMINI_BUDGET_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                spentUsd: Number.isFinite(parsed?.spentUsd) && parsed.spentUsd >= 0 ? parsed.spentUsd : 0,
                budgetUsd: Number.isFinite(parsed?.budgetUsd) && parsed.budgetUsd > 0 ? parsed.budgetUsd : null,
            };
        }
    } catch (e) {}
    return { spentUsd: 0, budgetUsd: null };
}

/** Saves local Gemini spend/budget state to localStorage. */
function writeGeminiSpendState(state) {
    lsSet(GEMINI_BUDGET_KEY, JSON.stringify({
        spentUsd: Math.max(0, Number(state.spentUsd) || 0),
        budgetUsd: Number.isFinite(state.budgetUsd) && state.budgetUsd > 0 ? Number(state.budgetUsd) : null,
    }));
}

/** Adds a completed Gemini request cost to the local cumulative spend counter. */
function recordGeminiSpend(deltaUsd) {
    const cur = readGeminiSpendState();
    const add = Number.isFinite(deltaUsd) && deltaUsd > 0 ? deltaUsd : 0;
    const next = { spentUsd: cur.spentUsd + add, budgetUsd: cur.budgetUsd };
    writeGeminiSpendState(next);
    return next;
}

/** Sets or clears the optional user-configured Gemini USD budget limit. */
function setGeminiBudget(value) {
    const cur = readGeminiSpendState();
    const parsed = parseFloat(String(value ?? '').replace(',', '.'));
    const next = { spentUsd: cur.spentUsd, budgetUsd: Number.isFinite(parsed) && parsed > 0 ? parsed : null };
    writeGeminiSpendState(next);
    return next;
}

/** Resets cumulative local Gemini spend counter back to zero while keeping any configured budget. */
function resetGeminiSpend() {
    const cur = readGeminiSpendState();
    const next = { spentUsd: 0, budgetUsd: cur.budgetUsd };
    writeGeminiSpendState(next);
    return next;
}

/** Normalizes token usage from both Interactions API (`usage`) and `:generateContent` (`usageMetadata`). */
function normalizeGeminiUsage(result) {
    const u = result?.usageMetadata || result?.usage;
    if (!u || typeof u !== 'object') return null;

    const promptTokenCount = Number(
        u.promptTokenCount ?? u.total_input_tokens ?? u.input_tokens ?? u.prompt_tokens ?? 0
    ) || 0;
    const candidatesTokenCount = Number(
        u.candidatesTokenCount ?? u.total_output_tokens ?? u.output_tokens ?? u.candidates_tokens ?? 0
    ) || 0;
    const thoughtsTokenCount = Number(
        u.thoughtsTokenCount ?? u.total_thought_tokens ?? u.thought_tokens ?? 0
    ) || 0;
    const totalTokenCount = Number(
        u.totalTokenCount ?? u.total_tokens ?? (promptTokenCount + candidatesTokenCount + thoughtsTokenCount)
    ) || 0;

    let imageOutputTokens = 0;
    let textOutputTokens = 0;
    const details = u.candidatesTokensDetails || u.output_tokens_by_modality;
    if (Array.isArray(details)) {
        details.forEach((d) => {
            const mod = String(d?.modality || '').toUpperCase();
            const cnt = Number(d?.tokenCount ?? d?.tokens ?? 0) || 0;
            if (mod === 'IMAGE') imageOutputTokens += cnt;
            else if (mod === 'TEXT') textOutputTokens += cnt;
        });
    }

    return {
        promptTokenCount,
        candidatesTokenCount,
        thoughtsTokenCount,
        totalTokenCount,
        imageOutputTokens,
        textOutputTokens,
    };
}

/** Returns upfront per-image USD estimate for Nano Banana 3 (or null for token-billed legacy models). */
function estimateGeminiUpfrontCost(model, imageSize = '1K') {
    if (!isNanoBanana3(model)) return null;
    return GEMINI_NB3_FLAT_COST[imageSize] ?? GEMINI_NB3_FLAT_COST['1K'];
}

/**
 * Estimates Gemini USD cost from normalized usageMetadata, falling back to official flat per-image
 * pricing when the API omits image token counts (prevents displaying misleading $0.0000).
 */
function estimateGeminiCost(model, usageMetadata, { imageSize = '1K', imageCount = 1 } = {}) {
    const rates = GEMINI_MODEL_RATES[model] || { input: 0.50, textOutput: 3.00, output: 60.00 };
    const flatUnit = estimateGeminiUpfrontCost(model, imageSize);
    const count = Math.max(1, Number(imageCount) || 1);

    const promptTokens = Number(usageMetadata?.promptTokenCount) || 0;
    const thoughtTokens = Number(usageMetadata?.thoughtsTokenCount) || 0;
    const rawOut = Number(usageMetadata?.candidatesTokenCount) || 0;
    const totalTokens = Number(usageMetadata?.totalTokenCount) || 0;
    const outputTokens = rawOut > 0 ? rawOut : Math.max(0, totalTokens - promptTokens - thoughtTokens);

    if (promptTokens === 0 && outputTokens === 0 && thoughtTokens === 0) {
        if (flatUnit === null) return null;
        return { promptTokens: 0, outputTokens: 0, thoughtTokens: 0, costUsd: flatUnit * count, isFlatEstimate: true };
    }

    const imgTok = Number(usageMetadata?.imageOutputTokens) || 0;
    const txtTok = Number(usageMetadata?.textOutputTokens) || 0;
    const inputCost = promptTokens * (rates.input / 1000000);
    const thoughtCost = thoughtTokens * ((rates.textOutput || rates.output) / 1000000);
    let outputCost = 0;
    if (imgTok > 0 || txtTok > 0) {
        outputCost = (imgTok * (rates.output / 1000000)) + (txtTok * ((rates.textOutput || rates.output) / 1000000));
    } else if (outputTokens > 0) {
        outputCost = outputTokens * (rates.output / 1000000);
    } else if (flatUnit !== null) {
        // Interactions API may report input/thought tokens while omitting image tokens.
        outputCost = flatUnit * count;
    }

    return {
        promptTokens,
        outputTokens,
        thoughtTokens,
        costUsd: inputCost + thoughtCost + outputCost,
        isFlatEstimate: false,
    };
}

/**
 * Normalizes effective prompt, image size, background, and MIME type for a Gemini request.
 */
function resolveGeminiRequestParams(model, prompt, options = {}) {
    const nb3 = isNanoBanana3(model);
    const task = nb3 ? (options.task || 'standard') : 'standard';
    let imageSize = options.image_size || '1K';
    if (!nb3 && imageSize === '8K') imageSize = '4K';

    let background = nb3 ? (options.background || 'auto') : 'auto';
    if (task === 'layers') background = 'transparent';
    // Hard mask editing requires standard compositing; upsampling forbids background and preserves input alpha automatically.
    if ((task === 'mask' && background === 'transparent') || task === 'upscale') background = 'auto';

    const wantsPng = background === 'transparent' || task === 'layers' || task === 'svg' || task === 'mask' || task === 'upscale' || task === 'remaster';
    const mimeType = wantsPng ? 'image/png' : 'image/jpeg';

    // Gemini upsampling API strictly rejects text parts ("send only images") and does not use thinking.
    let effectivePrompt = task === 'upscale' ? '' : String(prompt || '').trim();
    if (task === 'remaster') {
        effectivePrompt = effectivePrompt
            ? `Remaster and upscale this image to ultra-crisp high resolution while preserving 100% of the exact geometry, silhouette, proportions, and lighting. Focus on: ${effectivePrompt}`
            : 'Remaster and upscale this image to ultra-crisp high resolution. Preserve 100% of the exact silhouette, geometry, camera angle, lighting, and proportions. Reconstruct razor-sharp hard edges, authentic micro-surface textures, fine details, and remove all blur or compression artifacts.';
    } else if (!effectivePrompt && task !== 'upscale') {
        if (task === 'layers') effectivePrompt = 'Decompose this image into 4 full-canvas transparent layers at their exact original positions: (1) background, (2) main 3D subject, (3) reflections and shadows, (4) foreground details.';
        else if (task === 'svg') effectivePrompt = 'Create a clean layered vector illustration matching the composition and silhouette.';
        else effectivePrompt = 'Generate image';
    } else if (task === 'layers' && !/layer|\u0441\u043b\u043e[\u0439\u044f\u0435\u0438]/i.test(effectivePrompt)) {
        effectivePrompt = `Decompose into isolated full-canvas transparent layers at their exact positions: ${effectivePrompt}`;
    }

    const thinkingLevel = task === 'layers'
        ? 'high'
        : (task === 'upscale' ? '' : (options.thinking_level || (task === 'remaster' ? 'high' : '')));
    return { nb3, task, imageSize, background, mimeType, effectivePrompt, thinkingLevel };
}

/**
 * Google Gemini Image Generation Client (Nano Banana 3, 2.1, 2, Pro).
 * Supports Interactions API and generateContent fallback with header-only auth,
 * native RGBA PNG transparency, hard binary masks, 8K upscale, multi-layer outputs, and SVG layering.
 */
class GeminiClient {
    /** Initializes Gemini client with translation callback for localized network errors. */
    constructor({ t = (k) => k } = {}) {
        this.t = t;
        this.defaultBaseUrl = 'https://generativelanguage.googleapis.com/v1beta';
        this.baseUrl = lsGet('gemini_base_url') || this.defaultBaseUrl;
        this.apiKey = lsGet('gemini_api_key') || '';
    }

    /** Updates and persists the Gemini API key. */
    setKey(key) {
        this.apiKey = key ? key.trim() : '';
        if (this.apiKey) lsSet('gemini_api_key', this.apiKey);
        else lsRemove('gemini_api_key');
    }

    /** Updates and persists a custom Base URL or reverse proxy endpoint. */
    setBaseUrl(url) {
        const cleanUrl = url ? url.trim().replace(/\/+$/, '') : '';
        this.baseUrl = cleanUrl || this.defaultBaseUrl;
        if (cleanUrl && cleanUrl !== this.defaultBaseUrl) lsSet('gemini_base_url', cleanUrl);
        else lsRemove('gemini_base_url');
    }

    /** Decodes SVG payloads safely whether returned as raw XML, markdown fenced XML, or base64. */
    _extractSvgPayload(raw) {
        if (!raw) return null;
        let text = String(raw).trim();
        const fence = text.match(/```(?:svg|xml)?\s*([\s\S]*?)\s*```/i);
        if (fence) text = fence[1].trim();
        if (/^(?:<\?xml\b|<svg\b)/i.test(text)) {
            return /<svg\b/i.test(text) ? text : null;
        }
        const embedded = text.match(/(?:<\?xml[\s\S]*?\?>\s*)?<svg\b[\s\S]*?<\/svg>/i);
        if (embedded) return embedded[0].trim();
        try {
            const decoded = decodeBase64Utf8(text).trim();
            return /<svg\b/i.test(decoded) ? decoded : null;
        } catch (e) {
            return null;
        }
    }

    /** Extracts one or more raster images (preserving real MIME) and optional SVG payload from response. */
    _parseImageResponse(result, fallbackMime = 'image/png') {
        if (!result) throw new Error('Empty response from Gemini API');
        const images = [];
        let svgText = null;

        const collectItem = (data, mime) => {
            if (!data) return;
            const resolvedMime = mime || fallbackMime;
            if (resolvedMime === 'image/svg+xml') {
                if (!svgText) svgText = this._extractSvgPayload(data);
                return;
            }
            images.push({ dataUrl: `data:${resolvedMime};base64,${data}`, mimeType: resolvedMime });
        };

        const tryCollectTextSvg = (text) => {
            if (svgText || typeof text !== 'string') return;
            const extracted = this._extractSvgPayload(text);
            if (extracted) svgText = extracted;
        };

        if (result.output_image?.data) {
            collectItem(result.output_image.data, result.output_image.mime_type || result.output_image.mimeType);
        }
        if (Array.isArray(result.outputs)) {
            result.outputs.forEach((out) => {
                const mime = out.mime_type || out.mimeType;
                if (out.type === 'image' && out.data) collectItem(out.data, mime);
                else if (mime === 'image/svg+xml' && (out.data || out.text)) collectItem(out.data || out.text, mime);
                else if (out.type === 'text' && typeof out.text === 'string') tryCollectTextSvg(out.text);
            });
        }
        if (images.length === 0 && Array.isArray(result.steps)) {
            result.steps.forEach((step) => {
                if (!Array.isArray(step.content)) return;
                step.content.forEach((item) => {
                    if (item.type === 'image' && item.data) collectItem(item.data, item.mime_type || item.mimeType);
                });
            });
        }
        if (result.candidates?.[0]?.content?.parts) {
            result.candidates[0].content.parts.forEach((part) => {
                if (part.inlineData?.data) {
                    collectItem(part.inlineData.data, part.inlineData.mimeType);
                } else if (typeof part.text === 'string') {
                    tryCollectTextSvg(part.text);
                }
            });
        }

        if (images.length === 0 && !svgText) {
            throw new Error('No generated image found in Gemini response');
        }

        return {
            image: images[0]?.dataUrl || null,
            mimeType: images[0]?.mimeType || fallbackMime,
            images,
            svgText,
            usageMetadata: normalizeGeminiUsage(result),
        };
    }

    /** Performs fetch with geo-restriction / connection drop error wrapping. */
    async _sendFetch(url, options) {
        try {
            const response = await fetch(url, options);
            if (!response.ok) {
                const errText = await response.text();
                throw new Error(`Gemini API Error (${response.status}): ${errText.slice(0, 300)}`);
            }
            return await response.json();
        } catch (err) {
            if (err instanceof TypeError && /(?:fetch|network|Failed)/.test(err.message)) {
                throw new Error(this.t('ai_err_gemini_conn'));
            }
            throw err;
        }
    }

    /** Builds Interactions API payload (/v1beta/interactions) with full Nano Banana 3 support. */
    _buildInteractionsPayload(model, prompt, images, options = {}) {
        const cfg = resolveGeminiRequestParams(model, prompt, options);
        const inputParts = [];
        if (cfg.task !== 'upscale' && cfg.effectivePrompt) {
            inputParts.push({ type: 'text', text: cfg.effectivePrompt });
        }

        if (cfg.task === 'mask' && options.maskImage && images.length > 0) {
            const base = parseDataUrl(images[0]);
            const mask = parseDataUrl(options.maskImage);
            inputParts.push({ type: 'image', mime_type: base.mimeType, data: base.cleanBase64, reference_type: 'base_image' });
            inputParts.push({ type: 'image', mime_type: 'image/png', data: mask.cleanBase64, reference_type: 'mask' });
            images.slice(1).forEach((ref) => {
                const parsed = parseDataUrl(ref);
                inputParts.push({ type: 'image', mime_type: parsed.mimeType, data: parsed.cleanBase64 });
            });
        } else {
            images.forEach((img) => {
                const { cleanBase64, mimeType } = parseDataUrl(img);
                inputParts.push({ type: 'image', mime_type: mimeType, data: cleanBase64 });
            });
        }

        const responseFormat = { type: 'image', mime_type: cfg.mimeType };
        if (cfg.nb3 && cfg.background !== 'auto') responseFormat.background = cfg.background;
        if (options.aspect_ratio && options.aspect_ratio !== 'original' && options.aspect_ratio !== 'auto' && cfg.task !== 'upscale') {
            responseFormat.aspect_ratio = options.aspect_ratio;
        }
        if (cfg.imageSize && model !== 'gemini-3.1-flash-lite-image') {
            responseFormat.image_size = cfg.imageSize;
        }

        const payload = { model, input: inputParts, response_format: responseFormat };
        const genConfig = {};
        if (cfg.thinkingLevel) genConfig.thinking_level = cfg.thinkingLevel;
        if (cfg.task === 'upscale') genConfig.image_config = { task: 'upscale' };
        else if (cfg.task === 'svg') genConfig.image_config = { task: 'svg_layering' };
        if (Object.keys(genConfig).length > 0) payload.generation_config = genConfig;

        return { payload, fallbackMime: cfg.mimeType };
    }

    /** Builds :generateContent fallback payload using official generationConfig.imageConfig. */
    _buildGenerateContentPayload(model, prompt, images, options = {}) {
        const cfg = resolveGeminiRequestParams(model, prompt, options);
        const parts = [];
        if (cfg.task !== 'upscale' && cfg.effectivePrompt) {
            parts.push({ text: cfg.effectivePrompt });
        }

        if (cfg.task === 'mask' && options.maskImage && images.length > 0) {
            const base = parseDataUrl(images[0]);
            const mask = parseDataUrl(options.maskImage);
            parts.push({ inlineData: { mimeType: base.mimeType, data: base.cleanBase64 }, imageMetadata: { referenceType: 'BASE_IMAGE' } });
            parts.push({ inlineData: { mimeType: 'image/png', data: mask.cleanBase64 }, imageMetadata: { referenceType: 'MASK' } });
            images.slice(1).forEach((ref) => {
                const parsed = parseDataUrl(ref);
                parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.cleanBase64 } });
            });
        } else {
            images.forEach((img) => {
                const { cleanBase64, mimeType } = parseDataUrl(img);
                parts.push({ inlineData: { mimeType, data: cleanBase64 } });
            });
        }

        const imageConfig = {};
        if (options.aspect_ratio && options.aspect_ratio !== 'original' && options.aspect_ratio !== 'auto' && cfg.task !== 'upscale') {
            imageConfig.aspectRatio = options.aspect_ratio;
        }
        if (cfg.imageSize && model !== 'gemini-3.1-flash-lite-image') {
            imageConfig.imageSize = cfg.imageSize;
        }
        if (cfg.nb3 && cfg.background !== 'auto') imageConfig.background = cfg.background;
        if (cfg.task === 'upscale') imageConfig.task = 'upscale';
        else if (cfg.task === 'svg') imageConfig.task = 'svg_layering';

        const generationConfig = { responseModalities: cfg.task === 'upscale' ? ['IMAGE'] : ['TEXT', 'IMAGE'] };
        if (Object.keys(imageConfig).length > 0) generationConfig.imageConfig = imageConfig;
        if (cfg.thinkingLevel) {
            generationConfig.thinkingConfig = { thinkingLevel: String(cfg.thinkingLevel).toUpperCase() };
        }

        return {
            payload: { contents: [{ role: 'user', parts }], generationConfig },
            fallbackMime: cfg.mimeType,
        };
    }

    /** Requests image generation via Google Interactions API (/v1beta/interactions). */
    async _requestInteractions(model, prompt, images, options = {}) {
        const report = typeof options.onProgress === 'function' ? options.onProgress : () => {};
        const { payload, fallbackMime } = this._buildInteractionsPayload(model, prompt, images, options);
        // The key travels only in x-goog-api-key header: URLs end up in proxy and network logs.
        const fetchOpts = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
            body: JSON.stringify(payload),
        };
        if (options.signal) fetchOpts.signal = options.signal;

        report('sending');
        const json = await this._sendFetch(`${this.baseUrl}/interactions`, fetchOpts);
        report('parsing');
        return this._parseImageResponse(json, fallbackMime);
    }

    /** Fallback request via :generateContent endpoint. */
    async _requestGenerateContent(model, prompt, images, options = {}) {
        const report = typeof options.onProgress === 'function' ? options.onProgress : () => {};
        const { payload, fallbackMime } = this._buildGenerateContentPayload(model, prompt, images, options);
        const fetchOpts = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
            body: JSON.stringify(payload),
        };
        if (options.signal) fetchOpts.signal = options.signal;

        const json = await this._sendFetch(`${this.baseUrl}/models/${model}:generateContent`, fetchOpts);
        report('parsing');
        return this._parseImageResponse(json, fallbackMime);
    }

    /** Main generation entry point (Interactions API with generateContent fallback). */
    async generate(prompt, images = [], options = {}) {
        if (!this.apiKey) throw new Error('Gemini API Key is missing');
        const model = options.model || NANO_BANANA_3_MODEL;
        const report = typeof options.onProgress === 'function' ? options.onProgress : () => {};
        try {
            return await this._requestInteractions(model, prompt, images, options);
        } catch (firstErr) {
            if (firstErr?.name === 'AbortError' || options.signal?.aborted) throw firstErr;
            if (firstErr.message && firstErr.message.includes('[Gemini Connection Closed]')) throw firstErr;
            console.warn('[Gemini] Interactions API fallback to generateContent:', firstErr);
            report('fallback');
            return this._requestGenerateContent(model, prompt, images, options);
        }
    }
}

/**
 * Persists a generated SVG vector string into Mods_data/Cache/DualViewport/vector_*.svg
 * so vectors remain cached on disk alongside generated raster overlays.
 * @param {string} svgText
 * @param {Object | null} api
 * @returns {string | null}
 */
function saveSvgToCache(svgText, api = null) {
    if (!svgText || typeof svgText !== 'string') return null;
    const modApi = api || (typeof window !== 'undefined' ? window.__plasticity_mods_api : null);
    const baseCacheDir = modApi?.env?.cache || '';
    if (!baseCacheDir || !modApi?.fs || !modApi?.path) return null;

    try {
        const cacheDir = modApi.path.join(baseCacheDir, 'DualViewport');
        if (!modApi.fs.existsSync(cacheDir)) {
            modApi.fs.mkdirSync(cacheDir, { recursive: true });
        }
        let hash = 0;
        const sample = svgText.length > 2000 ? svgText.slice(0, 1000) + svgText.slice(-1000) : svgText;
        for (let i = 0; i < sample.length; i++) {
            hash = ((hash << 5) - hash + sample.charCodeAt(i)) | 0;
        }
        const fileName = `vector_${Date.now()}_${Math.abs(hash).toString(36)}.svg`;
        const filePath = modApi.path.join(cacheDir, fileName);
        modApi.fs.writeFileSync(filePath, svgText, 'utf-8');
        return filePath;
    } catch (e) {
        console.error('[DualViewport] Failed to save SVG to cache:', e);
        return null;
    }
}

/**
 * Resolves a stored overlay URL (pcmc-cache:, file://, or raw path) to a local file path.
 * @param {string} rawUrl
 * @param {Object | null} modApi
 * @returns {string}
 */
function resolveOverlayFilePath(rawUrl, modApi) {
    if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.startsWith('data:')) return '';
    if (rawUrl.startsWith('pcmc-cache:')) {
        const cacheBase = modApi?.env?.cache;
        return (cacheBase && modApi?.path) ? modApi.path.join(cacheBase, rawUrl.slice('pcmc-cache:'.length)) : '';
    }
    if (rawUrl.startsWith('file://')) {
        let decoded = decodeURIComponent(rawUrl.replace(/^file:\/+/i, ''));
        if (!/^[a-zA-Z]:/.test(decoded) && !decoded.startsWith('/')) decoded = '/' + decoded;
        return modApi?.path ? modApi.path.normalize(decoded) : decoded;
    }
    if (!/^https?:\/\//i.test(rawUrl)) {
        return modApi?.path ? modApi.path.normalize(rawUrl) : rawUrl;
    }
    return '';
}

/**
 * Reads metadata and optional base64 data URL for a specific Image Overlay effect.
 * @param {Object} fx
 * @param {Object} layer
 * @param {Object | null} api
 * @param {{ inspectOnly?: boolean }} [opts]
 * @returns {{ id: string|number, dataUrl: string | null, width: number, height: number, filePath: string, name: string, enabled: boolean, source: 'overlay' } | null}
 */
function readOverlaySource(fx, layer, api = null, opts = {}) {
    if (!fx || fx.type !== 'overlay' || !fx.params) return null;
    const size = layer?.glRenderer?.overlaySizes?.[fx.id] || {};
    const width = Number(size.width) || 0;
    const height = Number(size.height) || 0;
    const rawImage = typeof fx.params.image === 'string' ? fx.params.image : '';
    const modApi = api || (typeof window !== 'undefined' ? window.__plasticity_mods_api : null);
    const getBaseName = (p) => (p ? (modApi?.path ? modApi.path.basename(p) : p.split(/[\\/]/).pop()) : '');

    if (rawImage.startsWith('data:image/')) {
        return {
            id: fx.id,
            dataUrl: opts.inspectOnly ? null : rawImage,
            width,
            height,
            filePath: fx.params.image_path || '',
            name: getBaseName(fx.params.image_path || ''),
            enabled: fx.enabled !== false,
            source: 'overlay',
        };
    }

    if (!modApi?.fs) return null;
    const candidates = [fx.params.image_path, resolveOverlayFilePath(rawImage, modApi)].filter(Boolean);
    const filePath = candidates.find((p) => {
        try { return modApi.fs.existsSync(p); } catch (e) { return false; }
    });
    if (!filePath) return null;
    const name = getBaseName(filePath);
    if (opts.inspectOnly) {
        return { id: fx.id, dataUrl: null, width, height, filePath, name, enabled: fx.enabled !== false, source: 'overlay' };
    }

    try {
        const ext = (modApi.path ? modApi.path.extname(filePath) : filePath.slice(filePath.lastIndexOf('.'))).toLowerCase().replace('.', '');
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : (ext === 'webp' ? 'image/webp' : 'image/png');
        const base64 = modApi.fs.readFileSync(filePath, 'base64');
        return { id: fx.id, dataUrl: `data:${mime};base64,${base64}`, width, height, filePath, name, enabled: fx.enabled !== false, source: 'overlay' };
    } catch (e) {
        return null;
    }
}

/**
 * Lists all Image Overlay effects in the layer stack (top-to-bottom) that have a readable native image source.
 * @param {Object} layer
 * @param {Object | null} api
 * @returns {Array<{ id: string|number, index: number, width: number, height: number, filePath: string, name: string, enabled: boolean }>}
 */
function listOverlaySources(layer, api = null) {
    const pipeline = layer?.glRenderer?.pipeline;
    if (!Array.isArray(pipeline)) return [];
    const results = [];
    let overlayIdx = 0;
    pipeline.forEach((fx) => {
        if (!fx || fx.type !== 'overlay') return;
        overlayIdx++;
        const info = readOverlaySource(fx, layer, api, { inspectOnly: true });
        if (info) results.push({ ...info, index: overlayIdx });
    });
    return results;
}

/**
 * Extracts the native unscaled image source from either a specific overlay effectId
 * or the topmost enabled Image Overlay effect, avoiding bilinear blur from WebGL canvas snapshots.
 * @param {Object} layer
 * @param {Object | null} api
 * @param {{ inspectOnly?: boolean, effectId?: string | number | null }} [opts]
 * @returns {{ id: string|number, dataUrl: string | null, width: number, height: number, filePath: string, name: string, enabled: boolean, source: 'overlay' } | null}
 */
function resolveNativeOverlaySource(layer, api = null, opts = {}) {
    const pipeline = layer?.glRenderer?.pipeline;
    if (!Array.isArray(pipeline)) return null;
    const hasTargetId = opts.effectId !== undefined && opts.effectId !== null && opts.effectId !== '';
    const targetFx = hasTargetId
        ? pipeline.find((fx) => fx && fx.type === 'overlay' && String(fx.id) === String(opts.effectId))
        : pipeline.find((fx) => fx && fx.enabled);
    if (!targetFx || targetFx.type !== 'overlay') return null;
    return readOverlaySource(targetFx, layer, api, opts);
}

/** Creates a configured GeminiClient instance. */
function createGeminiClient({ t = (k) => k } = {}) {
    return new GeminiClient({ t });
}

module.exports = {
    NANO_BANANA_3_MODEL,
    NANO_BANANA_2_1_MODEL,
    GEMINI_MODEL_RATES,
    GEMINI_NB3_FLAT_COST,
    isNanoBanana3,
    resolveGeminiRequestParams,
    listOverlaySources,
    resolveNativeOverlaySource,
    GeminiClient,
    createGeminiClient,
    saveSvgToCache,
    getPromptHistory,
    savePromptHistory,
    addPromptToHistory,
    readGeminiSpendState,
    recordGeminiSpend,
    setGeminiBudget,
    resetGeminiSpend,
    normalizeGeminiUsage,
    estimateGeminiCost,
    estimateGeminiUpfrontCost,
};
