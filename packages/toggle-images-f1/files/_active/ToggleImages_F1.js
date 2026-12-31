/**
 * @fileoverview ToggleImages_F1.js — Toggle visibility of the Images group in the Outliner via F1.
 * @version 1.1.0
 */
(() => {
  'use strict';

  const VERSION = '1.1.0';
  const FLAG = '__PCMC_ToggleImagesF1__';
  const LEGACY_FLAG = '__PLS3DCH_ToggleImagesF1__';
  if (window[FLAG] || window[LEGACY_FLAG]) return;

  const LOG_PREFIX = '[PCMC] [ToggleImages_F1]';
  const OUTLINER_SELECTOR = '.plasticity-outliner';
  const ROW_LABEL_SELECTOR = 'span.font-medium.truncate';
  const ROW_CONTAINER_SELECTOR = 'div.inline-flex.cursor-pointer.items-center';
  const ACTIONS_CONTAINER_SELECTOR = 'div.flex.gap-1.shrink-0';
  const EYE_PATH_SELECTOR = 'path[d*="M2.68413 6.3594C"]';
  const OUTLINER_TAB_SELECTOR = 'button[value="outliner"]';
  const SIBLING_TABS_SELECTOR = 'button[value="materials"], button[value="assets"]';
  const PANEL_WAIT_MS = 60;

  const EXACT_LABELS = new Set(['images', 'изображения', 'imagenes', 'imágenes']);
  const FALLBACK_PATTERNS = [/image/i, /изображ/i];

  let isToggling = false;
  let initialized = false;

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * Returns the innermost event target, crossing Shadow DOM boundaries when available.
   * @param {Event} event - Keyboard event.
   * @returns {EventTarget|null}
   */
  function getEventTarget(event) {
    if (typeof event.composedPath === 'function') {
      const path = event.composedPath();
      if (path.length > 0) return path[0];
    }
    return event.target;
  }

  /**
   * Checks whether the event originated inside a text input or editable element.
   * @param {Event} event - Keyboard event.
   * @returns {boolean}
   */
  function isEditableTarget(event) {
    const target = getEventTarget(event);
    if (!target || target.nodeType !== 1) return false;
    const tag = (target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (target.isContentEditable) return true;
    if (target.getAttribute?.('role') === 'textbox') return true;
    return !!target.closest?.('[contenteditable="true"]');
  }

  /**
   * Dispatches a synthetic keydown event for optional shortcut-based Outliner toggling.
   * @param {string} key - KeyboardEvent.key value.
   * @param {string} code - KeyboardEvent.code value.
   * @param {number} keyCode - Legacy numeric keyCode.
   */
  function pressKey(key, code, keyCode) {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key,
      code,
      keyCode,
      which: keyCode,
      bubbles: true,
      cancelable: true
    }));
  }

  /**
   * Returns the first visible Outliner root element, or null if absent or collapsed.
   * @returns {Element|null}
   */
  function getVisibleOutliner() {
    const outliners = document.querySelectorAll(OUTLINER_SELECTOR);
    for (const el of outliners) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return el;
    }
    return null;
  }

  /**
   * Collects candidate row label spans, scoping to the Outliner when present in DOM.
   * @returns {Element[]}
   */
  function queryCandidateSpans() {
    const outliners = document.querySelectorAll(OUTLINER_SELECTOR);
    if (outliners.length === 0) {
      return Array.from(document.querySelectorAll(ROW_LABEL_SELECTOR));
    }
    return Array.from(outliners).flatMap((root) =>
      Array.from(root.querySelectorAll(ROW_LABEL_SELECTOR))
    );
  }

  /**
   * Finds the Images group label span, preferring exact category names over substrings.
   * @returns {Element|null}
   */
  function findImagesGroupSpan() {
    const spans = queryCandidateSpans();
    const exactMatch = spans.find((el) =>
      EXACT_LABELS.has((el.textContent || '').trim().toLowerCase())
    );
    if (exactMatch) return exactMatch;

    return spans.find((el) => {
      const text = (el.textContent || '').trim();
      return FALLBACK_PATTERNS.some((pattern) => pattern.test(text));
    }) || null;
  }

  /**
   * Checks whether an SVG icon is currently rendered and non-transparent.
   * @param {SVGElement} svg - Icon element.
   * @returns {boolean}
   */
  function isSvgVisible(svg) {
    const style = window.getComputedStyle(svg);
    return style.display !== 'none' && style.opacity !== '0';
  }

  /**
   * Locates the visibility eye icon button for a group row, preferring path match over index.
   * @param {Element} groupSpan - Found group label span.
   * @returns {SVGElement|null}
   */
  function findEyeButton(groupSpan) {
    const container = groupSpan?.closest(ROW_CONTAINER_SELECTOR);
    if (!container) return null;
    const actionsBlock = container.querySelector(ACTIONS_CONTAINER_SELECTOR);
    if (!actionsBlock) return null;

    const visibleSvgs = Array.from(actionsBlock.querySelectorAll('svg')).filter(isSvgVisible);
    const byPath = visibleSvgs.find((svg) => !!svg.querySelector(EYE_PATH_SELECTOR));
    if (byPath) return byPath;
    // Fallback: [0] is typically pin/dots, [1] is the visibility eye toggle.
    return visibleSvgs.length >= 2 ? visibleSvgs[1] : null;
  }

  /**
   * Clicks the visibility eye icon for the specified group row.
   * @param {Element|null} groupSpan - Found group label span.
   * @returns {boolean} True if a click event was dispatched.
   */
  function clickEyeForGroup(groupSpan) {
    const eyeBtn = findEyeButton(groupSpan);
    if (!eyeBtn) return false;
    eyeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  }

  /**
   * Identifies the currently active sibling sidebar tab button, if any.
   * @returns {HTMLButtonElement|null}
   */
  function getActiveSiblingTab() {
    const tabs = document.querySelectorAll(SIBLING_TABS_SELECTOR);
    return Array.from(tabs).find((btn) =>
      btn.getAttribute('data-state') === 'active'
      || btn.getAttribute('aria-selected') === 'true'
      || btn.getAttribute('aria-pressed') === 'true'
    ) || null;
  }

  /**
   * Temporarily switches to the Outliner tab when another sidebar tab is active.
   * @returns {Promise<boolean>} True if the Images group was toggled.
   */
  async function toggleViaSidebarTab() {
    const outlinerBtn = document.querySelector(OUTLINER_TAB_SELECTOR);
    if (!outlinerBtn) return false;

    const previousTab = getActiveSiblingTab();
    if (!previousTab) return false;

    outlinerBtn.click();
    await delay(PANEL_WAIT_MS);
    const toggled = clickEyeForGroup(findImagesGroupSpan());
    await delay(0);
    previousTab.click();
    return toggled;
  }

  /**
   * Fallback for setups where custom keybindings map F13/F14 to Outliner open/close.
   * Sends F14 only if F13 actually surfaced the Outliner or Images group.
   * @returns {Promise<boolean>} True if the Images group was toggled.
   */
  async function toggleViaShortcut() {
    pressKey('F13', 'F13', 124);
    await delay(PANEL_WAIT_MS);

    const span = findImagesGroupSpan();
    const didOpen = !!span || !!getVisibleOutliner();
    const toggled = span ? clickEyeForGroup(span) : false;

    if (didOpen) {
      await delay(0);
      pressKey('F14', 'F14', 125);
    }
    return toggled;
  }

  /**
   * Toggles visibility of the Images group while preventing overlapping runs.
   * @returns {Promise<void>}
   */
  async function toggleImages() {
    if (isToggling) return;
    isToggling = true;
    try {
      const existingSpan = findImagesGroupSpan();
      if (existingSpan) {
        if (!clickEyeForGroup(existingSpan)) {
          console.warn(`${LOG_PREFIX} Eye button not found for Images group.`);
        }
        return;
      }
      // Outliner is already visible, so the group is absent (no images in the scene).
      if (getVisibleOutliner()) return;
      if (await toggleViaSidebarTab()) return;
      await toggleViaShortcut();
    } finally {
      isToggling = false;
    }
  }

  /**
   * Checks whether the event is a plain F1 press without modifiers or key repeat.
   * @param {KeyboardEvent} event - Keyboard event.
   * @returns {boolean}
   */
  function isPlainF1Key(event) {
    if (event.repeat) return false;
    if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return false;
    return event.key === 'F1' || event.code === 'F1' || event.keyCode === 112;
  }

  /**
   * Capture-phase keydown handler intercepting plain F1 outside editable fields.
   * @param {KeyboardEvent} event - Keyboard event.
   */
  function onKeyDown(event) {
    if (!isPlainF1Key(event)) return;
    if (isEditableTarget(event)) return;

    event.preventDefault();
    event.stopPropagation();
    toggleImages().catch((err) => console.warn(`${LOG_PREFIX} error:`, err));
  }

  /**
   * Removes the keydown listener and clears global registration flags.
   */
  function destroy() {
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('DOMContentLoaded', init);
    delete window[FLAG];
    delete window[LEGACY_FLAG];
  }

  /**
   * Registers the capture-phase F1 listener once.
   */
  function init() {
    if (initialized) return;
    initialized = true;
    document.addEventListener('keydown', onKeyDown, true);
    console.log(`%c${LOG_PREFIX} v${VERSION} loaded.`, 'color:#ebffff;font-weight:bold;');
  }

  window[FLAG] = { version: VERSION, destroy };
  window[LEGACY_FLAG] = true;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
