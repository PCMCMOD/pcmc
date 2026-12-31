'use strict';

/**
 * DualViewportMod AI Hard Mask Extraction Module (#ai/ai_mask.js).
 * Extracts lossless binary B&W PNG masks (white = edit, black = preserve) from active
 * Paint or Crop Mask vector layers (honoring crop_mask u_invert), matching the exact
 * pixel size of an opaque base snapshot without triggering auto-sleep or duplicate RAF loops.
 */

const MASK_ALPHA_THRESHOLD = 16;

/** Default DOM canvas factory (injectable for Node unit tests). */
function defaultCreateCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

/** Finds the first enabled Crop Mask or Paint effect on a layer that has a drawn vector canvas. */
function findMaskSourceEffect(layer) {
    const pipeline = layer?.glRenderer?.pipeline;
    const canvases = layer?.glRenderer?.vectorCanvases;
    if (!Array.isArray(pipeline) || !canvases) return null;

    // Prefer an explicit crop_mask over paint if both exist, otherwise use whichever is enabled.
    const cropFx = pipeline.find((fx) => fx && fx.enabled && fx.type === 'crop_mask' && canvases[fx.id]);
    if (cropFx) return { fx: cropFx, canvas: canvases[cropFx.id] };

    const paintFx = pipeline.find((fx) => fx && fx.enabled && fx.type === 'paint' && canvases[fx.id]);
    if (paintFx) return { fx: paintFx, canvas: canvases[paintFx.id] };

    return null;
}

/**
 * Converts a transparent 2D vector canvas into a strict binary B&W PNG mask
 * (white = target modification zone, black = untouched preservation zone).
 * @param {HTMLCanvasElement} srcCanvas
 * @param {number} targetWidth
 * @param {number} targetHeight
 * @param {Function|Object} [optsOrCreateCanvas]
 * @returns {{ dataUrl: string, whitePixels: number, coverageRatio: number, width: number, height: number }}
 */
function extractBinaryMaskFromCanvas(srcCanvas, targetWidth, targetHeight, optsOrCreateCanvas = {}) {
    const opts = typeof optsOrCreateCanvas === 'function'
        ? { createCanvas: optsOrCreateCanvas }
        : (optsOrCreateCanvas || {});
    const createCanvasFn = opts.createCanvas || defaultCreateCanvas;
    const invert = Boolean(opts.invert);

    const w = Math.max(1, Math.round(targetWidth));
    const h = Math.max(1, Math.round(targetHeight));

    const probe = createCanvasFn(w, h);
    const pCtx = probe.getContext('2d');
    pCtx.clearRect(0, 0, w, h);
    pCtx.drawImage(srcCanvas, 0, 0, w, h);

    const imgData = pCtx.getImageData(0, 0, w, h);
    const data = imgData.data;
    let whitePixels = 0;

    for (let i = 0; i < data.length; i += 4) {
        const rawActive = data[i + 3] > MASK_ALPHA_THRESHOLD;
        const active = invert ? !rawActive : rawActive;
        const val = active ? 255 : 0;
        if (active) whitePixels++;
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
        data[i + 3] = 255;
    }

    pCtx.putImageData(imgData, 0, 0);
    return {
        dataUrl: probe.toDataURL('image/png'),
        whitePixels,
        coverageRatio: whitePixels / (w * h),
        width: w,
        height: h,
    };
}

/**
 * Composites a drawable source (WebGL canvas or <video>) onto an opaque background
 * so hard-mask base inputs never contain alpha transparency.
 * @param {HTMLCanvasElement|HTMLVideoElement} sourceEl
 * @param {number} targetWidth
 * @param {number} targetHeight
 * @param {string} [bgColor]
 * @param {Function} [createCanvasFn]
 * @returns {{ dataUrl: string, width: number, height: number }}
 */
function ensureOpaqueBaseFrame(sourceEl, targetWidth, targetHeight, bgColor = '#1e1e1e', createCanvasFn = defaultCreateCanvas) {
    const w = Math.max(1, Math.round(targetWidth || sourceEl?.width || sourceEl?.videoWidth || 1));
    const h = Math.max(1, Math.round(targetHeight || sourceEl?.height || sourceEl?.videoHeight || 1));
    const out = createCanvasFn(w, h);
    const ctx = out.getContext('2d');
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(sourceEl, 0, 0, w, h);
    return { dataUrl: out.toDataURL('image/png'), width: w, height: h };
}

/**
 * Captures a clean opaque base snapshot (without baking Paint/Crop Mask strokes into the image)
 * alongside a pixel-matched binary PNG mask for Nano Banana 3 hard-mask inpainting.
 * Never triggers auto-sleep or duplicate RAF loops on VideoGLRenderer.
 * @param {Object} layer
 * @param {Object} [opts]
 * @returns {Object | null}
 */
function captureCleanMaskedPair(layer, opts = {}) {
    const source = findMaskSourceEffect(layer);
    if (!source) return null;

    const createCanvasFn = opts.createCanvas || defaultCreateCanvas;
    const bgColor = opts.bgColor || '#1e1e1e';
    const renderer = layer.glRenderer;
    const targetW = Math.max(1, renderer.canvas?.width || renderer.video?.videoWidth || 1);
    const targetH = Math.max(1, renderer.canvas?.height || renderer.video?.videoHeight || 1);
    const prevEnabled = source.fx.enabled;

    let base;
    try {
        // Temporarily hide the mask/paint overlay so brush strokes are not baked into the base frame.
        source.fx.enabled = false;
        const hasOtherEnabled = Array.isArray(renderer.pipeline) && renderer.pipeline.some((fx) => fx && fx.enabled);

        if (hasOtherEnabled && typeof renderer.renderSingleFrame === 'function') {
            renderer.renderSingleFrame();
            base = ensureOpaqueBaseFrame(renderer.canvas, targetW, targetH, bgColor, createCanvasFn);
        } else if (renderer.video) {
            // When Paint/Crop Mask is the only effect, capture directly from raw video to avoid WebGL auto-sleep.
            base = ensureOpaqueBaseFrame(renderer.video, targetW, targetH, bgColor, createCanvasFn);
        } else {
            base = ensureOpaqueBaseFrame(renderer.canvas, targetW, targetH, bgColor, createCanvasFn);
        }
    } finally {
        source.fx.enabled = prevEnabled;
        if (typeof renderer.renderSingleFrame === 'function') {
            renderer.renderSingleFrame();
        }
        if (typeof renderer.syncActiveState === 'function' && !renderer.isActive) {
            renderer.syncActiveState();
        }
    }

    const invert = source.fx.type === 'crop_mask' && Number(source.fx.params?.u_invert) > 0.5;
    const mask = extractBinaryMaskFromCanvas(source.canvas, base.width, base.height, {
        createCanvas: createCanvasFn,
        invert,
    });
    if (mask.whitePixels === 0) {
        return { empty: true, sourceType: source.fx.type, coverageRatio: 0, width: base.width, height: base.height };
    }

    return {
        empty: false,
        baseImage: base.dataUrl,
        maskImage: mask.dataUrl,
        sourceType: source.fx.type,
        inverted: invert,
        coverageRatio: mask.coverageRatio,
        width: base.width,
        height: base.height,
    };
}

module.exports = {
    MASK_ALPHA_THRESHOLD,
    findMaskSourceEffect,
    extractBinaryMaskFromCanvas,
    ensureOpaqueBaseFrame,
    captureCleanMaskedPair,
};
