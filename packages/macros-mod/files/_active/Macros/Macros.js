// Macros: visual editor and interpreter for automation scenarios (keys, commands, parameters, loops, conditions).
// @data-map: Storage/macros.json (saved macros, schema is read by Smart_Context_Menu and Workflow_analytics).
//   Storage/macros_window.json (editor window size and position: width, height, left, top).
//   Read only: Storage/command_hub_presets.json, Storage/persistent_settings_v2.json, Storage/persistent_settings.json.
//   localStorage: 'pcmc_macro_debug' ('true' enables step-by-step debug),
//   'pcmc_macro_wait_cursor' ('true' restores waiting for a cursor move before start), 'pls_boot_lang' (read only).

(function() {
    'use strict';

    const VERSION = '2.6.1';
    const MOD_NAME = 'Macros';
    const LOG_PREFIX = `[PCMC] [${MOD_NAME}]`;

    const api = window.__plasticity_mods_api;
    if (!api) {
        console.warn(`${LOG_PREFIX} Plasticity API not ready`);
        return;
    }

    const EVENT_STARTED = 'pcmc:macro-started';
    const EVENT_FINISHED = 'pcmc:macro-finished';
    const STORAGE_KEY = 'macros';
    const WINDOW_STORAGE_KEY = 'macros_window';
    // Below these the header buttons of both columns and the step toolbar no longer fit.
    const WINDOW_MIN_WIDTH = 760;
    const WINDOW_MIN_HEIGHT = 420;
    // Wide enough for every step type on one line; content that needs more gets more.
    const EDITOR_DEFAULT_WIDTH = 1200;
    const EDITOR_MAX_AUTO_WIDTH = 1600;
    const LEGACY_LS_KEY = 'plasticity_macros';
    const PRESETS_STORAGE_KEY = 'command_hub_presets';
    // Persistent_settings_v2 keeps the full control list; v1 is the fallback for older setups.
    const PARAM_STORAGE_KEYS = ['persistent_settings_v2', 'persistent_settings'];
    const PARAM_LEGACY_LS_KEY = 'plasticity_mod_settings';
    const DEBUG_LS_KEY = 'pcmc_macro_debug';
    // 'true' brings back the old start guard (wait for a cursor move) in case key routing changes in Plasticity.
    const WAIT_CURSOR_LS_KEY = 'pcmc_macro_wait_cursor';
    const VIEWPORT_SELECTOR = 'plasticity-viewport';
    const PROMPT_PRESET = '__prompt__';

    const CURSOR_WAIT_MS = 5000;
    const KEY_STEP_DELAY_MS = 50;
    const COMMAND_UI_DELAY_MS = 300;
    const PRESET_DIALOG_TIMEOUT_MS = 2000;
    const PRESET_SETTLE_MS = 150;
    const DIALOG_WAIT_TIMEOUT_MS = 30000;
    const DIALOG_POLL_MS = 100;
    const MEASURE_TIMEOUT_MS = 30000;
    const ALIGN_PICK_TIMEOUT_MS = 30000;
    const DEBUG_STEP_MS = 600;
    const MAX_DELAY_MS = 600000;
    const MAX_LOOP_ITERATIONS = 10000;
    const HISTORY_LIMIT = 50;
    const MAX_NAME_LENGTH = 120;
    const COMMANDS_RETRY_MS = 1000;
    const COMMANDS_RETRY_LIMIT = 15;
    const RUN_ACTIVE_COLOR = '#22c55e';

    const ACTION_TYPES = new Set([
        'key', 'delay', 'execute_command', 'set_param', 'param', 'get_param', 'wait_for_user',
        'wait_for_click', 'paste_value', 'select_similar', 'capture_measure', 'align_to_object',
        'loop_start', 'loop_end', 'if_start', 'else', 'if_end'
    ]);
    const ALIGN_ROT_SOURCES = ['pick', 'largest_face', 'longest_edge'];
    const ALIGN_ROT_AXES = ['xyz', 'x', 'y', 'z'];
    const ALIGN_SCALE_MODES = ['ask', 'fit_bbox', 'match_max'];
    const ALIGN_MAX_AUTO_FACES = 120;
    const ALIGN_MAX_AUTO_EDGES = 120;
    const VARIABLE_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
    const VARIABLE_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    // Dialog tags and preset keys differ for the offset command, so both spellings are tried.
    const COMMAND_ALIASES = { OFFSETCURVE: 'OFFSET', OFFSETCURVES: 'OFFSET', OFFSET: 'OFFSETCURVE' };
    const COMMAND_TRANSLATION = {
        'PATCHHOLE': 'Patch',
        'BOX': 'corner-box',
        'CYLINDER': 'corner-cylinder',
        'SPHERE': 'center-sphere',
        'CIRCLE': 'center-circle',
        'RECTANGLE': 'corner-rectangle',
        'MATERIAL': 'set-material',
        'OFFSET': 'offset-curve',
        'ISOLATE': 'command:isolate'
    };
    const ACTIVE_BUTTON_SELECTOR = 'button.bg-black-600, button.bg-neutral-600, button.bg-gray-600, button.bg-neutral-700, button.bg-gray-700, button.bg-neutral-800, button.bg-gray-800, button.text-black-300-alpha, button[data-state="active"], button[data-state="on"]';
    const BUTTON_GROUP_SELECTOR = '.flex.bg-black-50-alpha';
    const CAPTURE_PROPS = ['auto', 'length', 'radius', 'diameter', 'area', 'volume', 'size_x', 'size_y', 'size_z', 'max_dim', 'interactive'];
    const SIMILAR_MODES = ['topology', 'size', 'normal', 'dir', 'material'];
    const SELECTION_TARGETS = ['edge', 'face', 'solid', 'sheet', 'curve', 'subgeometry', 'nothing'];
    const MODIFIER_TARGETS = ['none', 'ctrl', 'shift', 'alt', 'ctrl+shift', 'ctrl+alt', 'shift+alt', 'ctrl+shift+alt'];
    const CLICK_BUTTON_LABELS = { left: 'opt_lmb', middle: 'opt_mmb', right: 'opt_rmb' };
    const CLICK_BUTTON_CODES = { left: 0, middle: 1, right: 2 };

    const log = (...args) => console.log('%c[PCMC] %cMacros:', 'color: #e8a243; font-weight: bold;', 'color: white;', ...args);

    const langData = {
        "title": "Macros BETA",
        "btn_import": "Import",
        "btn_export": "Export",
        "btn_new": "New Macro",
        "btn_toggle": "Toggle Editor",
        "btn_close": "Close",
        "btn_update": "Update Macro",
        "btn_rename": "Rename",
        "btn_delete": "Delete",
        "btn_add_key": "+ Key",
        "btn_add_delay": "+ Delay",
        "btn_add_param": "+ Param",
        "btn_get_param": "+ Get Param",
        "btn_add_loop": "+ Loop",
        "btn_add_capture": "+ Capture",
        "btn_add_wait": "+ Wait",
        "btn_add_click": "+ Click",
        "btn_add_var": "+ Variable",
        "btn_add_paste": "+ Paste",
        "btn_add_select_similar": "+ Select Similar",
        "btn_save": "Save",
        "btn_play": "Play",
        "btn_clear": "Clear",
        
        "lbl_new_macro_def": "New Macro",
        "lbl_editor_title": "Editor",
        "lbl_no_macros": "No saved macros",
        "lbl_var": "Var",
        "lbl_press_key": "Press a key...",
        "lbl_recording": "Recording...",
        "lbl_assign_hotkey": "Assign hotkey...",
        "lbl_no_hotkey": "[None]",
        
        "act_keypress": "Key Press",
        "act_param": "Param",
        "act_get_param": "Get Param",
        "act_delay": "Delay",
        "act_wait_dialog": "Wait for dialog",
        "act_wait_click": "Wait for click",
        "act_capture": "Capture measure to",
        "act_paste": "Paste value",
        "act_select_similar": "Select Similar",
        "act_loop_start": "Loop start (repeat",
        "act_loop_end": "Loop end",
        "act_times": "times)",
        "act_ms": "ms",

        "btn_undo": "Undo",
        "btn_redo": "Redo",
        "msg_clear_macro": "Clear actions and variables of current macro?",
        "msg_macro_saved": "Macro saved",
        "msg_new_macro_saved": "New macro saved",
        "msg_create_var_first": "Create a variable first",
        "msg_wait_dialog_act": "Waiting: {cmd}. Perform action in the window...",
        "msg_dialog_not_found_err": "Dialog '{cmd}' not found. Macro stopped.",
        "msg_wait_click_lmb": "Waiting for LMB...",
        "msg_wait_click_mmb": "Waiting for MMB...",
        "msg_wait_click_rmb": "Waiting for RMB...",
        "msg_wait_click_any": "Waiting for any click...",
        "msg_loop_end_err": "Error: Loop end not found. Macro stopped.",
        "msg_loop_cancel": "Loop cancelled by user.",
        "msg_loop_start_count": "Loop starting: {count} iterations. Press ESC to cancel.",
        "msg_if_end_err": "Error: End If not found. Macro stopped.",
        "tip_rename": "Double click to rename",
        "tip_del_hotkey": "Remove hotkey",
        "tip_play_macro": "Play macro",
        "tip_edit": "Edit",
        "tip_duplicate": "Duplicate",
        "tip_delete": "Delete",
        "lbl_commands": "Commands",
        "lbl_params": "Parameters",
        "lbl_select_var": "Select variable",
        "lbl_cancel": "Cancel",
        "msg_capture_wait": "Waiting for measure to capture into '{var}'...",
        "msg_capture_success": "Value {val} captured into '{var}'.",
        "msg_export_err": "Export error.",
        "err_json_format": "Invalid JSON format.",
        "err_file_read": "File read error.",
        "btn_add_if": "+ If",
        "btn_add_else": "+ Else",
        "act_if": "If",
        "act_else": "Else",
        "act_endif": "End If",
        
        "lbl_group_input": "INPUT",
        "lbl_group_data": "DATA",
        "lbl_group_logic": "LOGIC",

        "btn_add_cmd": "+ Command",
        "act_execute_cmd": "Execute Command",
        "lbl_preset": "Preset",
        "lbl_auto_exec": "Auto-execute",
        "lbl_no_preset": "[No Preset]",
        "lbl_prompt_preset": "[Select at runtime]",
        "lbl_select_preset_title": "Select Preset",
        "msg_prompt_preset_desc": "Select a preset for command {cmd}:",
        "hint_add_cmd": "Execute a CommandHub command.",

        "hint_add_key": "Simulate keyboard key press.",
        "hint_add_click": "Wait for user mouse click.",
        "hint_add_paste": "Paste text/variable into active input.",
        "hint_add_var": "Create a variable to store data.",
        "hint_add_param": "Set parameter of a command.",
        "hint_get_param": "Read parameter of a command to variable.",
        "hint_add_capture": "Capture measure value to variable.",
        "hint_add_delay": "Pause macro execution (ms).",
        "hint_add_wait": "Wait for command dialog.",
        "hint_add_loop": "Repeat actions multiple times.",
        "hint_add_if": "Execute if condition is true.",
        "hint_add_else": "Execute if condition is false.",
        "msg_hover_hint": "Hover over an action for info",

        "msg_no_actions": "No actions to save.",
        "msg_edit_confirm": "You are editing a macro. Save as new?",
        "msg_update_err": "Error: no macro selected.",
        "msg_update_ok": "Macro updated.",
        "msg_del_confirm": "Delete macro",
        "msg_run": "Running",
        "msg_move_cursor": "Move cursor to start...",
        "msg_cancel_cursor": "Cancelled: cursor not moved.",
        "msg_cancel_user": "Execution cancelled by user.",
        "msg_wait_dialog": "Waiting for dialog",
        "msg_dialog_not_found": "Dialog not found. Stopped.",
        "msg_wait_click": "Waiting for click...",
        "msg_capture_ok": "Value captured:",
        "msg_capture_fail": "Failed to capture value.",
        "msg_loop_start": "Loop started. Press ESC to cancel.",
        "msg_loop_timeout": "Loop timeout (30s).",
        "msg_export_ok": "Macros exported!",
        "msg_import_ok": "Imported",
        "msg_hotkey_used": "Hotkey already in use for",
        "msg_hotkey_set": "Hotkey set for",
        "msg_hotkey_removed": "Hotkey removed.",
        "btn_ok": "OK",
        "opt_any": "Any",
        "opt_lmb": "LMB",
        "opt_mmb": "MMB",
        "opt_rmb": "RMB",
        "ph_comment": "Comment...",
        "ph_value_var": "Value or Variable (A)",
        "lbl_mouse_click": "mouse click",
        "opt_cond_value": "Value",
        "opt_cond_selection": "Selection",
        "opt_cond_modifier": "Pressed Modifier",
        "lbl_check_mods": "Check Modifiers",
        "opt_mod_ignore": "Any Mods",
        "opt_mod_is": "Match (is)",
        "opt_mod_is_not": "Exclude (is not)",
        "mod_none": "None",
        "mod_ctrl": "Ctrl",
        "mod_shift": "Shift",
        "mod_alt": "Alt",
        "mod_ctrl_shift": "Ctrl + Shift",
        "mod_ctrl_alt": "Ctrl + Alt",
        "mod_shift_alt": "Shift + Alt",
        "mod_ctrl_shift_alt": "Ctrl + Shift + Alt",

        "lbl_save_to": "Save to \"{var}\"",
        "hint_add_select_similar": "Select geometry similar to the current selection.",
        "msg_already_running": "A macro is already running.",
        "msg_runtime_error": "Macro error: {err}",
        "msg_step": "step {n}",
        "err_struct_loop_end": "Loop end without a loop start",
        "err_struct_if_end": "End If without If",
        "err_struct_else": "Else outside of If, or a second Else",
        "msg_struct_warning": "Saved, but the structure is invalid: {err}",
        "msg_preset_missing": "Preset \"{preset}\" for {cmd} not found. Macro stopped.",
        "msg_dep_select_similar": "This step needs the PCMC_SelectSimilar mod. Macro stopped.",
        "msg_dep_commands": "PCMC Core commands are not available. Macro stopped.",
        "msg_no_param_source": "No parameters yet. Open the command dialog once with Persistent Settings enabled.",
        "msg_no_input_focus": "Paste skipped: no input field is focused.",
        "msg_key_not_set": "A key press step has no key assigned. Macro stopped.",
        "msg_unsaved_confirm": "Unsaved changes in the editor will be lost. Continue?",
        "msg_import_skipped": "skipped",
        "msg_nested_macro": "A macro cannot run another macro. Macro stopped.",
        "lbl_copy_suffix": "(Copy)",
        "lbl_new_variable": "+ New variable",
        "tip_reset_window": "Double click: reset the window size",
        "lbl_unknown_action": "Unknown action",
        "ph_search": "Search...",
        "opt_cap_auto": "Auto Property",
        "opt_cap_length": "Length / Perimeter",
        "opt_cap_radius": "Radius",
        "opt_cap_diameter": "Diameter",
        "opt_cap_area": "Area",
        "opt_cap_volume": "Volume",
        "opt_cap_size_x": "Size X",
        "opt_cap_size_y": "Size Y",
        "opt_cap_size_z": "Size Z",
        "opt_cap_max_dim": "Max Dimension",
        "opt_cap_interactive": "Interactive Measure",
        "opt_sim_topology": "Topology",
        "opt_sim_size": "Size / Length",
        "opt_sim_normal": "Normal / Tangent",
        "opt_sim_dir": "Surface Axis / Extrusion Dir",
        "opt_sim_material": "Material",
        "lbl_sim_angle_tip": "Angular tolerance (deg)",
        "lbl_sim_visible": "Visible only",
        "lbl_sim_visible_tip": "Ignore hidden objects and objects outside Solo mode",
        "lbl_sim_scope": "Within selection",
        "lbl_sim_scope_tip": "Restrict the search to the pre-selected objects",
        "opt_sel_is": "is",
        "opt_sel_is_not": "is not",
        "opt_sel_edge": "Edge",
        "opt_sel_face": "Face",
        "opt_sel_solid": "Solid Body",
        "opt_sel_sheet": "Sheet Body",
        "opt_sel_curve": "Curve / Wire",
        "opt_sel_subgeometry": "Any Subgeometry",
        "opt_sel_nothing": "Nothing",
        "btn_add_align": "+ Align",
        "act_align_to_object": "Align to Object",
        "hint_add_align": "Move selected object (body or spline) to a target you pick, optionally prompting for rotation and scale.",
        "lbl_align_pos": "Position",
        "lbl_align_rot": "Rotation",
        "lbl_align_scale": "Scale",
        "lbl_align_flip": "Flip 180°",
        "lbl_align_flip_tip": "Reverse the target direction by 180 degrees",
        "lbl_align_axis_tip": "Rotation axis (XYZ = shortest arc)",
        "opt_align_rot_pick": "Ask Face/Edge",
        "opt_align_rot_largest_face": "Largest Face",
        "opt_align_rot_longest_edge": "Longest Edge",
        "opt_align_axis_xyz": "XYZ",
        "opt_align_axis_x": "X",
        "opt_align_axis_y": "Y",
        "opt_align_axis_z": "Z",
        "opt_align_scale_ask": "Ask",
        "opt_align_scale_fit_bbox": "Fit bbox",
        "opt_align_scale_match_max": "Match max size",
        "opt_align_scale_manual": "Manual",
        "ph_align_scale_val": "Factor / var",
        "lbl_align_scale_prompt": "Object scale",
        "msg_align_scale_prompt_desc": "Enter a scale factor (number, expression, or variable):",
        "msg_dep_editor": "This step needs _PCMC_Editor. Macro stopped.",
        "msg_align_need_two": "Source and target objects are required. Macro stopped.",
        "msg_align_no_transform": "No transform option is enabled in Align to Object.",
        "msg_align_pick_initial": "Select an object to move — body or spline (Esc to cancel)",
        "msg_align_pick_target_body": "Pick where to move the object — body or spline (Esc to cancel)",
        "msg_align_same_body": "Same object selected. Pick a different target object.",
        "msg_align_pick_target": "Rotation: pick a face or edge on the target object (Esc to cancel)",
        "msg_align_pick_source": "Rotation: pick a face or edge on source object #{n} (Esc to cancel)",
        "msg_align_pick_wrong_body": "Picked element belongs to another object. Pick a face or edge on the indicated object.",
        "msg_align_pick_timeout": "Timed out waiting for selection. Macro stopped.",
        "msg_align_no_dir": "Failed to resolve normal/direction for rotation. Macro stopped.",
        "msg_align_axis_parallel": "Direction is parallel to the chosen rotation axis. Cannot align.",
        "msg_align_no_bounds": "Failed to compute object position or bounding box. Macro stopped.",
        "msg_align_bad_scale": "Invalid scale factor: {val}. Macro stopped.",
        "msg_align_scale_unavailable": "Plasticity scale command is unavailable or incompatible. Macro stopped.",
        "msg_align_move_unavailable": "MoveItemCommand is unavailable. Macro stopped.",
        "msg_align_done": "Aligned objects: {count}"
    };

    function loadTranslations() {
        if (typeof api === 'undefined' || !api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;

        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                api.path.join(baseDir, fileName),                                    // 1. Mod folder (priority)
                api.path.join(api.path.dirname(baseDir), 'localization', fileName),  // 2. Shared folder (fallback)
            ];

            for (const p of candidates) {
                if (api.fs.existsSync(p)) {
                    Object.assign(langData, JSON.parse(api.fs.readFileSync(p, 'utf-8')));
                    break;
                }
            }
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }
    loadTranslations();
    const t = (k) => langData[k] || k;

    /**
     * Translates a key and fills `{name}` placeholders.
     * @param {string} key Translation key.
     * @param {Object<string, *>} vars Placeholder values.
     * @returns {string}
     */
    const tf = (key, vars) => Object.entries(vars).reduce(
        (text, [name, value]) => text.split(`{${name}}`).join(String(value)), t(key));

    const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    /**
     * Escapes a value for safe use inside innerHTML and attribute values.
     * Macro names, comments and command ids come from user files (import), so they are never trusted.
     * @param {*} value
     * @returns {string}
     */
    function escapeHtml(value) {
        return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
    }

    const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cssEscape = (text) => (window.CSS && typeof CSS.escape === 'function') ? CSS.escape(String(text)) : String(text).replace(/["\\]/g, '\\$&');
    const clone = (value) => JSON.parse(JSON.stringify(value === undefined ? null : value));
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    /**
     * Replaces variable names with their values in a single pass.
     * A single pass keeps a value that happens to contain another variable name from being substituted twice.
     * @param {string} text Source text.
     * @param {Array<{name: string, value: *}>} variables
     * @returns {string}
     */
    function resolveVariables(text, variables) {
        const source = String(text === null || text === undefined ? '' : text);
        const named = (variables || []).filter(v => v && typeof v.name === 'string' && v.name);
        if (named.length === 0) return source;
        const values = new Map(named.map(v => [v.name, String(v.value === null || v.value === undefined ? '' : v.value)]));
        const pattern = named.map(v => escapeRegExp(v.name)).sort((a, b) => b.length - a.length).join('|');
        return source.replace(new RegExp(`\\b(?:${pattern})\\b`, 'g'), match => values.get(match));
    }

    /**
     * Parses a number as Plasticity shows it: decimal comma or dot, optional unit suffix ("1,5 mm").
     * @param {*} value
     * @returns {number|null} null when the text is not a single number.
     */
    function parseNumber(value) {
        const text = String(value === null || value === undefined ? '' : value).trim();
        if (text === '') return null;
        const match = text.match(/^([-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+))(?:\s*[^\d\s.,+\-*/%^()]+)?$/);
        if (match) return Number(match[1].replace(',', '.'));
        const direct = Number(text);
        return Number.isFinite(direct) ? direct : null;
    }

    function tokenizeMath(expression) {
        const tokens = [];
        const re = /\s*(?:(\d+(?:[.,]\d+)?|[.,]\d+)(?:\s*[^\d\s.,+\-*/%^()]+)?|([-+*/%^()]))/y;
        let pos = 0;
        while (pos < expression.length) {
            re.lastIndex = pos;
            const match = re.exec(expression);
            if (!match) return expression.slice(pos).trim() === '' ? tokens : null;
            tokens.push(match[1] !== undefined ? Number(match[1].replace(',', '.')) : match[2]);
            pos = re.lastIndex;
        }
        return tokens;
    }

    /**
     * Evaluates an arithmetic expression: + - * / % ^ (power), parentheses, unary sign.
     * A hand-written parser is used instead of `new Function`, because macros are imported from
     * files and must not be able to run arbitrary code.
     * @param {string} expression
     * @returns {number|null} null when the text is not a valid finite expression.
     */
    function evaluateMath(expression) {
        const tokens = tokenizeMath(String(expression));
        if (!tokens || tokens.length === 0) return null;
        let pos = 0;
        const peek = () => tokens[pos];
        const take = () => tokens[pos++];

        const parsePrimary = () => {
            const token = take();
            if (typeof token === 'number') return token;
            if (token !== '(') throw new Error('unexpected token');
            const value = parseSum();
            if (take() !== ')') throw new Error('missing parenthesis');
            return value;
        };
        const parsePower = () => {
            const base = parsePrimary();
            if (peek() !== '^') return base;
            take();
            return Math.pow(base, parseUnary());
        };
        const parseUnary = () => {
            if (peek() === '-') { take(); return -parseUnary(); }
            if (peek() === '+') { take(); return parseUnary(); }
            return parsePower();
        };
        const parseProduct = () => {
            let value = parseUnary();
            while (peek() === '*' || peek() === '/' || peek() === '%') {
                const op = take();
                const right = parseUnary();
                value = op === '*' ? value * right : (op === '/' ? value / right : value % right);
            }
            return value;
        };
        function parseSum() {
            let value = parseProduct();
            while (peek() === '+' || peek() === '-') {
                value = take() === '+' ? value + parseProduct() : value - parseProduct();
            }
            return value;
        }

        try {
            const result = parseSum();
            return (pos === tokens.length && Number.isFinite(result)) ? result : null;
        } catch (error) {
            return null;
        }
    }

    /**
     * Turns the text of a "Paste value" step into the final string: plain text stays as is,
     * arithmetic is evaluated.
     * @param {string} text Text with variables already resolved.
     * @returns {string}
     */
    function computePasteValue(text) {
        if (!/[+\-*/%^()]/.test(text)) return text;
        // A single signed number ("-5 mm") is a value, not an expression: keep its unit.
        if (parseNumber(text) !== null) return text;
        const result = evaluateMath(text);
        // toFixed trims binary float noise such as 0.30000000000000004.
        return result === null ? text : String(Number(result.toFixed(10)));
    }

    const NUMERIC_COMPARATORS = {
        '==': (a, b) => a === b, '!=': (a, b) => a !== b,
        '>': (a, b) => a > b, '<': (a, b) => a < b,
        '>=': (a, b) => a >= b, '<=': (a, b) => a <= b
    };

    /**
     * Compares two values for an IF step: numerically when both are numbers, otherwise as strings.
     * @param {string} left
     * @param {string} operator One of == != > < >= <=.
     * @param {string} right
     * @returns {boolean}
     */
    function compareValues(left, operator, right) {
        const compare = NUMERIC_COMPARATORS[operator];
        if (!compare) return false;
        const numL = parseNumber(left);
        const numR = parseNumber(right);
        if (numL !== null && numR !== null) return compare(numL, numR);
        return compare(String(left), String(right));
    }

    /**
     * Checks that loops and conditions are properly nested.
     * @param {Array<{type: string}>} actions
     * @returns {{key: string, index: number}|null} First problem found, or null when the structure is valid.
     */
    function validateActions(actions) {
        const stack = [];
        for (let i = 0; i < actions.length; i++) {
            const type = actions[i] && actions[i].type;
            const top = stack[stack.length - 1];
            if (type === 'loop_start' || type === 'if_start') {
                stack.push({ type, index: i, hasElse: false });
            } else if (type === 'loop_end') {
                if (!top || top.type !== 'loop_start') return { key: 'err_struct_loop_end', index: i };
                stack.pop();
            } else if (type === 'if_end') {
                if (!top || top.type !== 'if_start') return { key: 'err_struct_if_end', index: i };
                stack.pop();
            } else if (type === 'else') {
                if (!top || top.type !== 'if_start' || top.hasElse) return { key: 'err_struct_else', index: i };
                top.hasElse = true;
            }
        }
        if (stack.length === 0) return null;
        const open = stack[stack.length - 1];
        return { key: open.type === 'loop_start' ? 'msg_loop_end_err' : 'msg_if_end_err', index: open.index };
    }

    /**
     * Finds the end of a block that starts at `startIndex`, honouring nesting of the same block kind.
     * @param {Array<{type: string}>} actions
     * @param {number} startIndex Index of the opening step.
     * @param {string} openType
     * @param {string} closeType
     * @returns {{end: number, elseIndex: number}} -1 when not found.
     */
    function findBlockEnd(actions, startIndex, openType, closeType) {
        let level = 0;
        let elseIndex = -1;
        for (let j = startIndex + 1; j < actions.length; j++) {
            const type = actions[j].type;
            if (type === openType) level++;
            else if (type === closeType) {
                if (level === 0) return { end: j, elseIndex };
                level--;
            } else if (type === 'else' && level === 0 && elseIndex === -1) {
                elseIndex = j;
            }
        }
        return { end: -1, elseIndex };
    }

    function nextVariableName(existingNames) {
        for (let suffix = 0; ; suffix++) {
            for (const letter of VARIABLE_LETTERS) {
                const name = suffix === 0 ? letter : `${letter}${suffix}`;
                if (!existingNames.includes(name)) return name;
            }
        }
    }

    const sanitizeVariableName = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9_]/g, '').replace(/^\d+/, '');

    // Smart_Context_Menu and Workflow_analytics find a macro by the 13-digit id at the end of its command id.
    const isValidMacroId = (id) => Number.isInteger(id) && id >= 1e12 && id < 1e13;

    /**
     * Builds a safe macro record from untrusted data (imported file or old storage).
     * @param {*} raw
     * @returns {{id: number|null, name: string, hotkey: string|null, variables: Array, actions: Array, isEditing: boolean}|null}
     *          null when the record cannot be used. `id` is null when a new one must be generated.
     */
    function sanitizeMacro(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const name = String(raw.name === null || raw.name === undefined ? '' : raw.name).trim().slice(0, MAX_NAME_LENGTH);
        if (!name) return null;
        const id = Number(raw.id);
        const actions = (Array.isArray(raw.actions) ? raw.actions : [])
            .filter(a => a && typeof a === 'object' && ACTION_TYPES.has(a.type))
            .map(clone);
        const variables = (Array.isArray(raw.variables) ? raw.variables : [])
            .filter(v => v && typeof v.name === 'string' && VARIABLE_NAME_RE.test(v.name))
            .map(v => ({ name: v.name, value: String(v.value === null || v.value === undefined ? '' : v.value) }));
        return {
            id: isValidMacroId(id) ? id : null,
            name,
            hotkey: (typeof raw.hotkey === 'string' && raw.hotkey) ? raw.hotkey : null,
            variables,
            actions,
            isEditing: false
        };
    }

    /**
     * Normalises a command id or a dialog tag to the key used for dialog and preset lookups.
     * 'command:offset-curve' -> 'OFFSETCURVE', 'FILLET-DIALOG' -> 'FILLET'.
     * @param {string} name
     * @returns {string}
     */
    function commandKey(name) {
        const text = String(name || '');
        const base = text.includes(':') ? text.split(':').slice(1).join('') : text;
        return base.replace(/-\d+/g, '').replace(/-DIALOG$/i, '').replace(/-/g, '').toUpperCase();
    }

    /**
     * Converts a control snapshot (Persistent Settings / CommandHub preset format) to the
     * label/index/value triple that the parameter setters understand. Each control type stores
     * its label and value under different field names.
     * @param {object} control
     * @returns {{type: string, label: string, index: number, value: *}|null}
     */
    function controlToParam(control) {
        if (!control || typeof control !== 'object') return null;
        const index = Number.isInteger(control.index) ? control.index : 0;
        switch (control.type) {
            case 'input': return { type: 'input', label: control.label, index, value: control.value };
            case 'button-group': return { type: 'button-group', label: control.groupLabel || control.label, index, value: control.value };
            case 'checkbox': return { type: 'checkbox', label: control.name || control.label, index: 0, value: control.checked !== undefined ? control.checked : control.value };
            case 'toggle-button': return { type: 'toggle-button', label: control.label, index, value: control.active !== undefined ? control.active : control.value };
            default: return null;
        }
    }

    function isEditableTarget(target) {
        if (!target || !target.tagName) return false;
        return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable === true;
    }

    const isTextInput = (el) => Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'));

    // A key step that was added but never recorded holds a placeholder ("Press a key...") or nothing.
    const isKeyAssigned = (value) => typeof value === 'string' && value.trim() !== '' && !/\.\.\.$/.test(value.trim());

    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const iconFallbacks = {
        save: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>',
        trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
        play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
        edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
        importicon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
        exporticon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
        plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
        copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
        cross: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        arrowLeft: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>',
        arrowRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>',
        undo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>',
        redo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
        main: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg>',
        macros_icon: '<svg width="24" height="24" viewBox="0 0 39 42" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M 22.705 35.128 C 22.697 35.957 22.680 36.530 22.647 36.959 C 22.582 37.805 22.452 38.083 22.322 38.361 C 22.192 38.638 22.062 38.916 21.551 39.055 C 21.039 39.194 20.146 39.194 19.253 39.194 C 18.360 39.194 17.467 39.194 16.956 39.055 C 16.444 38.916 16.314 38.638 16.184 38.361 C 16.054 38.083 15.924 37.805 15.859 36.959 C 15.826 36.530 15.810 35.957 15.802 35.128 M 30.169 30.818 A 15.000 15.000 0.000 0 1 22.705 35.128 M 33.621 24.840 C 34.334 25.261 34.823 25.562 35.178 25.805 C 35.878 26.284 36.054 26.536 36.229 26.787 C 36.405 27.039 36.580 27.291 36.445 27.803 C 36.309 28.315 35.863 29.089 35.416 29.862 C 34.970 30.635 34.523 31.409 34.147 31.782 C 33.771 32.156 33.466 32.130 33.160 32.103 C 32.855 32.077 32.549 32.051 31.783 31.684 C 31.396 31.498 30.891 31.225 30.169 30.818 M 33.621 16.220 A 15.000 15.000 0.000 0 1 33.621 24.840 M 30.169 10.242 C 30.891 9.835 31.396 9.562 31.783 9.376 C 32.549 9.010 32.855 8.983 33.160 8.957 C 33.466 8.931 33.771 8.904 34.147 9.278 C 34.523 9.652 34.970 10.425 35.416 11.198 C 35.863 11.972 36.309 12.745 36.445 13.257 C 36.580 13.770 36.405 14.021 36.229 14.273 C 36.054 14.524 35.878 14.776 35.178 15.255 C 34.823 15.498 34.334 15.799 33.621 16.220 M 22.705 5.933 A 15.000 15.000 0.000 0 1 30.169 10.242 M 15.802 5.933 C 15.810 5.104 15.826 4.530 15.859 4.102 C 15.924 3.255 16.054 2.977 16.184 2.700 C 16.314 2.422 16.444 2.144 16.956 2.005 C 17.467 1.866 18.360 1.866 19.253 1.866 C 20.146 1.866 21.039 1.866 21.551 2.005 C 22.062 2.144 22.192 2.422 22.322 2.700 C 22.452 2.977 22.582 3.255 22.647 4.102 C 22.680 4.530 22.697 5.104 22.705 5.933 M 8.337 10.242 A 15.000 15.000 0.000 0 1 15.802 5.933 M 4.886 16.220 C 4.172 15.799 3.683 15.498 3.329 15.255 C 2.628 14.776 2.452 14.524 2.277 14.273 C 2.101 14.021 1.926 13.770 2.061 13.257 C 2.197 12.745 2.643 11.972 3.090 11.198 C 3.536 10.425 3.983 9.652 4.359 9.278 C 4.735 8.904 5.040 8.931 5.346 8.957 C 5.652 8.983 5.957 9.010 6.723 9.376 C 7.110 9.562 7.615 9.835 8.337 10.242 M 4.886 24.840 A 15.000 15.000 0.000 0 1 4.886 16.220 M 8.337 30.818 C 7.615 31.225 7.110 31.498 6.723 31.684 C 5.957 32.051 5.652 32.077 5.346 32.103 C 5.040 32.130 4.735 32.156 4.359 31.782 C 3.983 31.409 3.536 30.635 3.090 29.862 C 2.643 29.089 2.197 28.315 2.061 27.803 C 1.926 27.291 2.101 27.039 2.277 26.787 C 2.452 26.536 2.628 26.284 3.329 25.805 C 3.683 25.562 4.172 25.261 4.886 24.840 M 15.802 35.128 A 15.000 15.000 0.000 0 1 8.337 30.818"/><path d="M 25.25 20.53 L 16.25 25.73 L 16.25 15.33 Z"/></svg>'
    };

    const ICONS = {};
    Object.keys(iconFallbacks).forEach(key => {
        if (window.PCMC_IconManager) {
            ICONS[key] = window.PCMC_IconManager.getIcon(key, modDir, iconFallbacks[key]) || iconFallbacks[key];
        } else {
            ICONS[key] = iconFallbacks[key];
        }
    });

    // Internal glyphs are not routed through the IconManager: generic names such as "check" would
    // pick up unrelated command icons from other mods.
    const GLYPHS = {
        grip: '<svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor"><circle cx="3" cy="2" r="1.4"/><circle cx="9" cy="2" r="1.4"/><circle cx="3" cy="7" r="1.4"/><circle cx="9" cy="7" r="1.4"/><circle cx="3" cy="12" r="1.4"/><circle cx="9" cy="12" r="1.4"/></svg>',
        check: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
        cross: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
    };
    const DRAG_HANDLE_HTML = `<div class="drag-handle">${GLYPHS.grip}</div>`;

    const currentModifierState = {
        ctrlKey: false,
        shiftKey: false,
        altKey: false
    };

    const syncModifierState = (e) => {
        currentModifierState.ctrlKey = Boolean(e.ctrlKey);
        currentModifierState.shiftKey = Boolean(e.shiftKey);
        currentModifierState.altKey = Boolean(e.altKey);
    };

    window.addEventListener('keydown', syncModifierState, true);
    window.addEventListener('keyup', syncModifierState, true);
    window.addEventListener('pointerdown', syncModifierState, true);
    // A key released while the window is not focused (Alt+Tab) never sends keyup, so the state is reset.
    window.addEventListener('blur', () => syncModifierState({}));

    function getActiveModifierCombination(modState) {
        const ctrl = !!modState.ctrlKey;
        const shift = !!modState.shiftKey;
        const alt = !!modState.altKey;

        if (ctrl && shift && alt) return 'ctrl+shift+alt';
        if (ctrl && shift) return 'ctrl+shift';
        if (ctrl && alt) return 'ctrl+alt';
        if (shift && alt) return 'shift+alt';
        if (ctrl) return 'ctrl';
        if (shift) return 'shift';
        if (alt) return 'alt';
        return 'none';
    }

    function modifiersMatch(eventLike, action, modMode) {
        if (modMode === 'ignore') return true;
        const isExact = (!!eventLike.ctrlKey === !!action.ctrlKey) &&
                        (!!eventLike.shiftKey === !!action.shiftKey) &&
                        (!!eventLike.altKey === !!action.altKey);
        return modMode === 'is' ? isExact : !isExact;
    }

    initializeMacros();

    function initializeMacros() {
        if (document.getElementById('macros-panel')) return;

    const state = {
        variables: [],
        actions: [],
        savedMacros: [],
        registeredMacros: new Set(),
        isRecordingKey: false,
        persistentSettings: {},
        draggedIndex: null,
        isPlaying: false,
        activeRun: null,
        lastPointer: { x: 0, y: 0 },
        lastViewport: null,
        isPointerOverViewport: false,
        isRecordingMacroHotkeyForId: null,
        activeRecordButton: null,
        currentlyEditingMacroIndex: null,
        windowRect: null,
        hasCoreResizer: false,
        history: [],
        historyIndex: -1,
        isRestoringHistory: false
    };

    const ACTION_HANDLERS = {
        delay: runDelay,
        key: runKey,
        execute_command: runExecuteCommand,
        set_param: runSetParam,
        param: runSetParam,
        get_param: runGetParam,
        wait_for_user: runWaitForDialog,
        wait_for_click: runWaitForClick,
        paste_value: runPasteValue,
        select_similar: runSelectSimilar,
        capture_measure: runCaptureMeasure,
        align_to_object: runAlignToObject,
        loop_start: runLoop,
        if_start: runIf
    };

    const PARAM_SETTERS = {
        'input': setInputParam,
        'button-group': setButtonGroupParam,
        'checkbox': setCheckboxParam,
        'toggle-button': setToggleParam
    };

    const PARAM_GETTERS = {
        'input': getInputParam,
        'button-group': getButtonGroupParam,
        'checkbox': getCheckboxParam,
        'toggle-button': getToggleParam
    };

    createUI();

    function closeAllSelectDropdowns() {
        document.querySelectorAll('.pcmc-select').forEach(sel => {
            if (sel._pcmc_dropdown_close) sel._pcmc_dropdown_close();
        });
    }

    const panel = document.getElementById('macros-panel');
    const triggerButton = document.getElementById('macros-button');
    const actionsList = panel.querySelector('#macros-actions-list');
    const variablesList = panel.querySelector('#macros-variables-list');

    if (window.PCMC_UI) {
        panel.querySelectorAll('.pcmc-window-header').forEach(header => window.PCMC_UI.makeDraggable(panel, header));
    }

    initWindowSizing();
    loadSavedMacrosFromStorage();
    loadPersistentSettings();
    renderSavedMacrosList();

    toggleEditor(false);

    triggerButton.addEventListener('click', () => {
        // While a macro runs the button is the Stop button and must not open the panel.
        if (state.activeRun) {
            abortRun(state.activeRun, t('msg_cancel_user'));
            return;
        }
        const isVisible = panel.style.display === 'flex';
        if (isVisible) {
            closeAllSelectDropdowns();
            panel.style.display = 'none';
        } else {
            panel.style.display = 'flex';
            toggleEditor(false);
            if (window.PCMC_UI) window.PCMC_UI.bringWindowToFront(panel);
        }
    });
    panel.querySelector('#macros-add-key').addEventListener('click', () => addAction('key'));
    panel.querySelector('#macros-add-delay').addEventListener('click', () => addAction('delay'));
    panel.querySelector('#macros-add-variable').addEventListener('click', addVariable);
    panel.querySelector('#macros-add-param').addEventListener('click', () => openParamSelector('set'));
    panel.querySelector('#macros-get-param').addEventListener('click', () => openParamSelector('get'));
    panel.querySelector('#macros-add-loop').addEventListener('click', () => addAction('loop_start'));
    panel.querySelector('#macros-add-capture').addEventListener('click', openVariableSelectorForCapture);
    panel.querySelector('#macros-add-wait').addEventListener('click', openWaitForUserSelector);
    panel.querySelector('#macros-add-click').addEventListener('click', () => addAction('wait_for_click'));
    panel.querySelector('#macros-save').addEventListener('click', saveCurrentMacro);
    panel.querySelector('#macros-add-paste').addEventListener('click', () => addAction('paste_value'));
    panel.querySelector('#macros-add-cmd').addEventListener('click', openCommandSelector);
    panel.querySelector('#macros-add-if').addEventListener('click', () => addAction('if_start'));
    panel.querySelector('#macros-add-else').addEventListener('click', () => addAction('else'));
    panel.querySelector('#macros-add-select-similar').addEventListener('click', () => addAction('select_similar'));
    panel.querySelector('#macros-add-align').addEventListener('click', () => addAction('align_to_object'));
    panel.querySelector('#macros-undo-btn').addEventListener('click', undoHistory);
    panel.querySelector('#macros-redo-btn').addEventListener('click', redoHistory);
    panel.querySelector('#macros-play').addEventListener('click', playEditorMacro);
    panel.querySelector('#macros-clear').addEventListener('click', () => {
        if (state.currentlyEditingMacroIndex !== null) {
            showConfirm(t('msg_clear_macro'), () => {
                state.actions = [];
                state.variables = [];
                pushHistory();
                renderVariables();
                renderActions();
            });
        } else {
            clearMacro();
        }
    });
    panel.querySelector('#macros-new-macro-btn').addEventListener('click', () => confirmDiscardChanges(createNewMacro));
    panel.querySelector('#macros-export-btn').addEventListener('click', exportMacros);
    panel.querySelector('#macros-import-btn').addEventListener('click', () => {
        panel.querySelector('#macros-import-file').click();
    });
    panel.querySelector('#macros-import-file').addEventListener('change', importMacros);

    const hintBox = panel.querySelector('#macro-action-hint');
    const defaultHint = t('msg_hover_hint');
    panel.querySelectorAll('.macros-action-toolbar button').forEach(btn => {
        btn.addEventListener('mouseenter', () => {
            const hintKey = btn.getAttribute('data-hint');
            if (hintKey) hintBox.textContent = t(hintKey);
        });
        btn.addEventListener('mouseleave', () => {
            hintBox.textContent = defaultHint;
        });
    });

    panel.querySelector('#macros-editor-toggle-btn').addEventListener('click', () => {
        toggleEditor();
    });
    panel.querySelector('#macros-main-close-btn').addEventListener('click', () => {
        closeAllSelectDropdowns();
        panel.style.display = 'none';
    });

    function stopKeyRecording() {
        if (state.activeRecordButton) {
            state.activeRecordButton.classList.remove('recording');
            const index = parseInt(state.activeRecordButton.dataset.index, 10);
            const action = state.actions[index];
            state.activeRecordButton.textContent = (action && isKeyAssigned(action.value)) ? action.value : t('lbl_press_key');
        }
        state.isRecordingKey = false;
        state.activeRecordButton = null;
    }

    panel.addEventListener('click', (e) => {
        if (state.isRecordingKey && !e.target.classList.contains('macro-key-record')) stopKeyRecording();
    });

    document.addEventListener('click', (e) => {
        if (state.isRecordingMacroHotkeyForId !== null && !e.target.closest('.saved-macro-hotkey')) {
            state.isRecordingMacroHotkeyForId = null;
            renderSavedMacrosList();
        }
    });

    // Remembers where the real cursor is: for the "Wait for click" tooltip and for key routing
    // (see aimKeysAtViewport).
    document.addEventListener('mousemove', (e) => {
        state.lastPointer.x = e.clientX;
        state.lastPointer.y = e.clientY;
        const viewport = (e.target && typeof e.target.closest === 'function') ? e.target.closest(VIEWPORT_SELECTOR) : null;
        state.isPointerOverViewport = Boolean(viewport);
        if (viewport) state.lastViewport = viewport;
    }, true);

    // Records the key of a "Key Press" step.
    document.addEventListener('keydown', (e) => {
        if (!state.isRecordingKey || !state.activeRecordButton) return;
        if (!e.isTrusted || isEditableTarget(e.target)) return;

        e.stopPropagation();
        e.preventDefault();
        const keyString = formatKeyString(e);
        if (keyString === null) return;

        const index = parseInt(state.activeRecordButton.dataset.index, 10);
        if (state.actions[index]) {
            state.actions[index].value = keyString;
            pushHistory();
        }
        stopKeyRecording();
    }, true);

    // Assigns macro hotkeys and starts macros by hotkey.
    document.addEventListener('keydown', (e) => {
        // Synthetic keys sent by a running macro must neither start macros nor be recorded.
        if (!e.isTrusted || isEditableTarget(e.target) || state.isRecordingKey) return;

        if (state.isRecordingMacroHotkeyForId !== null) {
            e.preventDefault();
            e.stopPropagation();
            assignRecordedHotkey(formatKeyString(e));
            return;
        }

        const isPanelVisible = panel.style.display === 'flex';
        const isEditorVisible = isPanelVisible && panel.querySelector('.macros-right-pane').style.display !== 'none';
        if (state.isPlaying || isEditorVisible || e.repeat) return;

        const keyString = formatKeyString(e);
        if (!keyString) return;

        const macroToRun = state.savedMacros.find(m => m.hotkey === keyString);
        if (!macroToRun) return;
        e.preventDefault();
        e.stopPropagation();
        playMacroForSaved(macroToRun);
    }, true);

    function assignRecordedHotkey(keyString) {
        if (keyString === null) return;
        const macroToUpdate = state.savedMacros.find(m => m.id === state.isRecordingMacroHotkeyForId);
        if (macroToUpdate) {
            const existingMacro = state.savedMacros.find(m => m.hotkey === keyString);
            if (existingMacro && existingMacro.id !== macroToUpdate.id) {
                showNotification(`${t('msg_hotkey_used')} "${existingMacro.name}"`, 'error');
            } else {
                macroToUpdate.hotkey = keyString;
                showNotification(`${t('msg_hotkey_set')} "${macroToUpdate.name}"`, 'success');
            }
        }
        state.isRecordingMacroHotkeyForId = null;
        persistSavedMacros();
        renderSavedMacrosList();
    }

    function toggleEditor(forceState) {
        closeAllSelectDropdowns();
        const editor = panel.querySelector('.macros-right-pane');
        const toggleBtn = panel.querySelector('#macros-editor-toggle-btn');
        const leftPane = panel.querySelector('.macros-left-pane');
        const isVisible = editor.style.display !== 'none';

        const shouldShow = forceState === undefined ? !isVisible : forceState;

        if (shouldShow) { 
            editor.style.display = 'flex';
            leftPane.style.borderRight = '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))';
            leftPane.style.width = '';
            panel.classList.remove('macros-collapsed');
            // The native corner is only a fallback for a setup without the core window manager.
            panel.style.resize = state.hasCoreResizer ? 'none' : 'both';
            applyEditorSize();
            toggleBtn.innerHTML = ICONS.arrowLeft;
        } else { 
            editor.style.display = 'none';
            // Set before measuring: the clone must get the collapsed layout.
            panel.classList.add('macros-collapsed');

            leftPane.style.borderRight = 'none';

            const clone = panel.cloneNode(true);
            clone.style.position = 'absolute';
            clone.style.left = '-9999px';
            clone.style.width = 'auto';
            clone.querySelector('.macros-left-pane').style.width = 'auto';
            clone.querySelector('.macros-right-pane').style.display = 'none';
            document.body.appendChild(clone);

            const newPanelWidth = clone.offsetWidth + 2; 
            document.body.removeChild(clone);

            panel.style.width = `${Math.max(352, newPanelWidth)}px`;
            panel.style.height = 'auto';
            panel.style.resize = 'none';
            toggleBtn.innerHTML = ICONS.arrowRight;
            leftPane.style.width = '100%';
            placeCollapsed();
        }
    }

    const defaultTargetVariable = () => (state.variables[0] ? state.variables[0].name : 'A');

    // No history entry here: the caller records one step for the whole user action.
    function createVariable() {
        const name = nextVariableName(state.variables.map(v => v.name));
        state.variables.push({ name, value: '0' });
        return name;
    }

    function addVariable() {
        createVariable();
        pushHistory();
        renderVariables();
        renderActions();
    }

    function renderVariables() {
        variablesList.innerHTML = '';
        state.variables.forEach((variable, index) => {
            const li = document.createElement('li');
            li.className = 'macro-variable-item';
            li.innerHTML = `
                <span>${escapeHtml(t('lbl_var'))} <strong>${escapeHtml(variable.name)}</strong></span>
                <input type="text" class="macro-variable-input pcmc-input" value="${escapeHtml(variable.value)}">
                <button class="macro-remove-btn pcmc-icon-btn" style="color: #ef4444;">${ICONS.cross}</button>
            `;
            const input = li.querySelector('.macro-variable-input');

            input.addEventListener('input', (e) => {
                state.variables[index].value = e.target.value;
            });
            input.addEventListener('change', pushHistory);
            addInputFocusProtection(input);

            li.querySelector('.macro-remove-btn').onclick = () => {
                state.variables.splice(index, 1);
                pushHistory();
                renderVariables();
                renderActions();
            };
            variablesList.appendChild(li);
        });
    }

    /**
     * Builds the step records for a toolbar button. Block steps come with their closing step.
     * @param {string} type Action type.
     * @param {object|null} data Extra fields chosen in a selector dialog.
     * @returns {Array<object>}
     */
    function createActions(type, data) {
        switch (type) {
            case 'key': return [{ type, value: '' }];
            case 'delay': return [{ type, value: 100 }];
            case 'paste_value': return [{ type, value: '' }];
            case 'loop_start': return [{ type, count: 3 }, { type: 'loop_end' }];
            case 'else': return [{ type }];
            case 'if_start': return [{
                type, conditionMode: 'value', left: defaultTargetVariable(), operator: '==', right: '1',
                selOperator: 'is', targetType: 'edge', modOperator: 'is', modTarget: 'none'
            }, { type: 'if_end' }];
            case 'wait_for_click': return [{ type, value: '', button: 'any', modMode: 'ignore', ctrlKey: false, shiftKey: false, altKey: false }];
            case 'capture_measure': return [{ type, prop: 'auto', variableName: (data && data.variableName) || defaultTargetVariable() }];
            case 'select_similar': return [{ type, mode: 'topology', scope: 'all', visibleOnly: true, angle: 2.0 }];
            case 'align_to_object': return [{
                type,
                position: true,
                rotation: false,
                rotAxis: 'xyz',
                rotFlip: false,
                scale: false,
                scaleMode: 'ask'
            }];
            default: return [{ type, ...(data || {}) }];
        }
    }

    // "+ Else" right after "+ If" should land inside that condition, not after its End If.
    function elseInsertIndex() {
        const last = state.actions.length - 1;
        if (last < 0 || state.actions[last].type !== 'if_end') return state.actions.length;
        let level = 0;
        for (let j = last - 1; j >= 0; j--) {
            const type = state.actions[j].type;
            if (type === 'if_end') level++;
            else if (type === 'if_start') {
                if (level === 0) return last;
                level--;
            } else if (type === 'else' && level === 0) {
                return state.actions.length;
            }
        }
        return state.actions.length;
    }

    function addAction(type, data = null) {
        const insertAt = type === 'else' ? elseInsertIndex() : state.actions.length;
        state.actions.splice(insertAt, 0, ...createActions(type, data));
        pushHistory();
        renderActions();
    }

    function renderActions() {
        actionsList.innerHTML = '';
        if (state.actions.length === 0 && state.variables.length === 0) return;

        let loopLevel = 0;

        if (state.actions.length === 0) return;

        state.actions.forEach((action, index) => {
            const li = document.createElement('li');
            li.className = 'macro-action-item';
            li.dataset.index = index;

            if (action.type === 'loop_end' || action.type === 'if_end') {
                loopLevel = Math.max(0, loopLevel - 1);
            } else if (action.type === 'else') {
                loopLevel = Math.max(0, loopLevel - 1);
            }
            li.style.marginLeft = `${loopLevel * 20}px`;
            if (action.type === 'else') {
                loopLevel++; 
            }
            if (action.type === 'key') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_keypress')}</span><button class="macro-key-record pcmc-btn" data-index="${index}">${escapeHtml(isKeyAssigned(action.value) ? action.value : t('lbl_press_key'))}</button>`;
                li.querySelector('.macro-key-record').addEventListener('click', (e) => {
                    const btn = e.target;
                    if (state.isRecordingKey) {
                        stopKeyRecording();
                        return;
                    }
                    state.isRecordingKey = true;
                    state.activeRecordButton = btn;
                    btn.textContent = t('lbl_recording');
                    panel.focus();
                    btn.classList.add('recording');
                });
            } else if (action.type === 'set_param' || action.type === 'param') {
                const paramDisplayName = action.index !== undefined && action.paramType === 'input' 
                    ? `${action.label}[${action.index}]` 
                    : action.label;

                let valueControl = '';
                if (action.paramType === 'checkbox' || action.paramType === 'toggle-button') {
                    const isChecked = String(action.value).toLowerCase() === 'true';
                    valueControl = `
                        <select class="macro-param-input pcmc-select" data-index="${index}">
                            <option value="true" ${isChecked ? 'selected' : ''}>true</option>
                            <option value="false" ${!isChecked ? 'selected' : ''}>false</option>
                        </select>`;
                } else { 
                    valueControl = `<input type="text" class="macro-param-input pcmc-input" value="${escapeHtml(action.value)}" data-index="${index}" />`;
                }
                li.innerHTML = `${DRAG_HANDLE_HTML}<span title="${t('act_param')}: ${escapeHtml(action.command)} &gt; ${escapeHtml(paramDisplayName)}">${t('act_param')}: <strong>${escapeHtml(action.command)} &gt; ${escapeHtml(paramDisplayName)}</strong></span>${valueControl}`;
                
                const inputEl = li.querySelector('.macro-param-input');
                
                const updateValue = () => {
                    if (state.actions[index].value !== inputEl.value) {
                        state.actions[index].value = inputEl.value;
                        pushHistory();
                    }
                };

                if (inputEl.tagName === 'INPUT') {
                    inputEl.addEventListener('blur', updateValue);
                    const confirmBtn = document.createElement('button');
                    confirmBtn.className = 'macro-confirm-btn pcmc-btn';
                    confirmBtn.textContent = t('btn_ok');
                    confirmBtn.style.padding = '4px 8px';
                    confirmBtn.style.marginLeft = '5px';
                    confirmBtn.addEventListener('click', updateValue);
                    li.appendChild(confirmBtn);
                } else { 
                    inputEl.addEventListener('change', updateValue);
                }

                addInputFocusProtection(inputEl);

            } else if (action.type === 'get_param') {
                const paramDisplayName = action.index !== undefined && action.paramType === 'input' ? `${action.label}[${action.index}]` : action.label;
                li.innerHTML = `${DRAG_HANDLE_HTML}<span title="${t('act_get_param')}: ${escapeHtml(action.command)} &gt; ${escapeHtml(paramDisplayName)} &#10142; ${t('lbl_var')}">${t('act_get_param')}: <strong>${escapeHtml(action.command)} &gt; ${escapeHtml(paramDisplayName)}</strong> &#10142; ${t('lbl_var')}</span>
                    <input type="text" class="macro-get-param-input pcmc-input" value="${escapeHtml(action.targetVar)}" data-index="${index}" style="width: 30px; text-align: center;" />`;
                
                const inputEl = li.querySelector('.macro-get-param-input');
                inputEl.addEventListener('input', (e) => {
                    state.actions[index].targetVar = sanitizeVariableName(e.target.value);
                });
                inputEl.addEventListener('blur', () => { inputEl.value = state.actions[index].targetVar; });
                inputEl.addEventListener('change', pushHistory);
                addInputFocusProtection(inputEl);
            } else if (action.type === 'delay') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_delay')}</span><input type="number" class="macro-delay-input pcmc-input" value="${escapeHtml(action.value)}" data-index="${index}" /><span>${t('act_ms')}</span>`;
                li.querySelector('.macro-delay-input').addEventListener('input', (e) => {
                    state.actions[index].value = parseInt(e.target.value, 10) || 0;
                });
                li.querySelector('.macro-delay-input').addEventListener('change', pushHistory);
                addInputFocusProtection(li.querySelector('.macro-delay-input'));
            } else if (action.type === 'execute_command') {
                const presetLabel = action.preset === PROMPT_PRESET 
                    ? (t('lbl_prompt_preset') || '[Select at runtime]') 
                    : (action.preset ? action.preset : t('lbl_no_preset'));
                const presetStr = `(${t('lbl_preset')}: ${presetLabel})`;
                li.innerHTML = `
                    ${DRAG_HANDLE_HTML}
                    <span title="${t('act_execute_cmd')}: ${escapeHtml(action.command)} ${escapeHtml(presetStr)}">${t('act_execute_cmd')}: <strong>${escapeHtml(action.command)}</strong> <span style="opacity:0.7;font-size:10px;">${escapeHtml(presetStr)}</span></span>
                    <label style="display:flex;align-items:center;gap:4px;margin-left:auto;font-size:10px;cursor:pointer;">
                        <input type="checkbox" class="macro-autoexec-cb" ${action.autoExec ? 'checked' : ''} data-index="${index}" style="margin:0;">
                        ${t('lbl_auto_exec')}
                    </label>
                `;
                li.querySelector('.macro-autoexec-cb').addEventListener('change', (e) => {
                    state.actions[index].autoExec = e.target.checked;
                    pushHistory();
                });
            } else if (action.type === 'wait_for_user') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span title="${t('act_wait_dialog')}: ${escapeHtml(action.command)}">${t('act_wait_dialog')}: <strong>${escapeHtml(action.command)}</strong></span>`;
            } else if (action.type === 'wait_for_click') {
                const buttonType = action.button || 'any';
                const modMode = action.modMode || (action.checkModifiers ? 'is' : 'ignore');
                const isCtrl = !!action.ctrlKey;
                const isShift = !!action.shiftKey;
                const isAlt = !!action.altKey;

                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_wait_click')}</span>
                <select class="macro-click-type-select pcmc-select" data-index="${index}" style="width: 70px; margin: 0 4px;">
                    <option value="any" ${buttonType === 'any' ? 'selected' : ''}>${t('opt_any')}</option>
                    <option value="left" ${buttonType === 'left' ? 'selected' : ''}>${t('opt_lmb')}</option>
                    <option value="middle" ${buttonType === 'middle' ? 'selected' : ''}>${t('opt_mmb')}</option>
                    <option value="right" ${buttonType === 'right' ? 'selected' : ''}>${t('opt_rmb')}</option>
                </select>
                <select class="macro-click-mod-mode-select pcmc-select" data-index="${index}" style="margin: 0 4px; font-size: 11px;">
                    <option value="ignore" ${modMode === 'ignore' ? 'selected' : ''}>${t('opt_mod_ignore')}</option>
                    <option value="is" ${modMode === 'is' ? 'selected' : ''}>${t('opt_mod_is')}</option>
                    <option value="is_not" ${modMode === 'is_not' ? 'selected' : ''}>${t('opt_mod_is_not')}</option>
                </select>
                <div style="display:flex; gap:2px; align-items:center; margin:0 4px; opacity: ${modMode !== 'ignore' ? '1' : '0.4'};">
                    <button class="macro-click-mod-btn pcmc-btn ${isCtrl ? 'pcmc-btn-primary' : ''}" data-mod="ctrl" data-index="${index}" style="padding:2px 6px; font-size:10px; min-width:32px;">Ctrl</button>
                    <button class="macro-click-mod-btn pcmc-btn ${isShift ? 'pcmc-btn-primary' : ''}" data-mod="shift" data-index="${index}" style="padding:2px 6px; font-size:10px; min-width:38px;">Shift</button>
                    <button class="macro-click-mod-btn pcmc-btn ${isAlt ? 'pcmc-btn-primary' : ''}" data-mod="alt" data-index="${index}" style="padding:2px 6px; font-size:10px; min-width:30px;">Alt</button>
                </div>
                <input type="text" class="macro-click-comment-input pcmc-input" value="${escapeHtml(action.value || '')}" placeholder="${t('ph_comment')}" data-index="${index}">`;
                
                const select = li.querySelector('.macro-click-type-select');
                select.addEventListener('change', (e) => {
                    state.actions[index].button = e.target.value;
                    pushHistory();
                });
                addInputFocusProtection(select);

                const modModeSelect = li.querySelector('.macro-click-mod-mode-select');
                modModeSelect.addEventListener('change', (e) => {
                    state.actions[index].modMode = e.target.value;
                    pushHistory();
                    renderActions();
                });
                addInputFocusProtection(modModeSelect);

                li.querySelectorAll('.macro-click-mod-btn').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.preventDefault();
                        const mod = e.target.dataset.mod;
                        if (mod === 'ctrl') state.actions[index].ctrlKey = !state.actions[index].ctrlKey;
                        if (mod === 'shift') state.actions[index].shiftKey = !state.actions[index].shiftKey;
                        if (mod === 'alt') state.actions[index].altKey = !state.actions[index].altKey;
                        pushHistory();
                        renderActions();
                    });
                });

                const input = li.querySelector('.macro-click-comment-input');
                input.addEventListener('input', (e) => {
                    const actionIndex = parseInt(e.target.dataset.index, 10);
                    state.actions[actionIndex].value = e.target.value;
                });
                input.addEventListener('change', pushHistory);
                addInputFocusProtection(input);
            } else if (action.type === 'paste_value') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_paste')}</span><input type="text" class="macro-paste-input pcmc-input" value="${escapeHtml(action.value || '')}" data-index="${index}" placeholder="${t('ph_value_var')}" />`;
                const input = li.querySelector('.macro-paste-input');
                input.addEventListener('input', (e) => {
                    state.actions[index].value = e.target.value;
                });
                input.addEventListener('change', pushHistory);
                addInputFocusProtection(input);
            } else if (action.type === 'capture_measure') {
                const currentProp = action.prop || 'auto';
                const currentVar = action.variableName || (state.variables[0]?.name || 'A');
                const varNames = state.variables.map(v => v.name);
                if (!varNames.includes(currentVar)) varNames.push(currentVar);
                const varOptions = varNames.map(name => `<option value="${escapeHtml(name)}" ${name === currentVar ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('');
                const propOptions = CAPTURE_PROPS.map(prop => `<option value="${prop}" ${prop === currentProp ? 'selected' : ''}>${escapeHtml(t(`opt_cap_${prop}`))}</option>`).join('');
                
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_capture')}</span>
                    <select class="macro-capture-prop-select pcmc-select" data-index="${index}">
                        ${propOptions}
                    </select>
                    <span>&rarr;</span>
                    <select class="macro-capture-var-select pcmc-select" data-index="${index}">
                        ${varOptions}
                    </select>`;

                const propSelect = li.querySelector('.macro-capture-prop-select');
                const varSelect = li.querySelector('.macro-capture-var-select');

                propSelect.addEventListener('change', (e) => {
                    state.actions[index].prop = e.target.value;
                    pushHistory();
                });

                varSelect.addEventListener('change', (e) => {
                    state.actions[index].variableName = e.target.value;
                    pushHistory();
                });

                addInputFocusProtection(propSelect);
                addInputFocusProtection(varSelect);
            } else if (action.type === 'select_similar') {
                const currentMode = action.mode || 'topology';
                const isSelectedScope = action.scope === 'sel';
                const isVisibleOnly = action.visibleOnly !== false;
                const currentAngle = action.angle !== undefined ? action.angle : 2.0;
                const modeOptions = SIMILAR_MODES.map(mode => `<option value="${mode}" ${mode === currentMode ? 'selected' : ''}>${escapeHtml(t(`opt_sim_${mode}`))}</option>`).join('');
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_select_similar')}</span>
                    <select class="macro-select-similar-mode pcmc-select" data-index="${index}">
                        ${modeOptions}
                    </select>
                    <div style="display:flex; align-items:center; gap:2px; margin-left:4px;" title="${escapeHtml(t('lbl_sim_angle_tip'))}">
                        <input type="number" step="0.1" min="0" max="180" class="macro-select-similar-angle pcmc-input" style="width:48px; text-align:center;" value="${escapeHtml(currentAngle)}" data-index="${index}" />
                        <span style="font-size:11px; color:rgb(var(--neutral-400));">&deg;</span>
                    </div>
                    <label style="display:flex; align-items:center; gap:4px; font-size:11px; margin-left:6px; cursor:pointer; color:rgb(var(--neutral-300));" title="${escapeHtml(t('lbl_sim_visible_tip'))}">
                        <input type="checkbox" class="macro-select-similar-vis" data-index="${index}" ${isVisibleOnly ? 'checked' : ''} />
                        <span>${escapeHtml(t('lbl_sim_visible'))}</span>
                    </label>
                    <label style="display:flex; align-items:center; gap:4px; font-size:11px; margin-left:6px; cursor:pointer; color:rgb(var(--neutral-300));" title="${escapeHtml(t('lbl_sim_scope_tip'))}">
                        <input type="checkbox" class="macro-select-similar-scope" data-index="${index}" ${isSelectedScope ? 'checked' : ''} />
                        <span>${escapeHtml(t('lbl_sim_scope'))}</span>
                    </label>`;
                const selectEl = li.querySelector('.macro-select-similar-mode');
                selectEl.addEventListener('change', (e) => {
                    state.actions[index].mode = e.target.value;
                    pushHistory();
                });
                const angleInput = li.querySelector('.macro-select-similar-angle');
                angleInput.addEventListener('change', (e) => {
                    state.actions[index].angle = parseFloat(e.target.value) || 2.0;
                    pushHistory();
                });
                const visChk = li.querySelector('.macro-select-similar-vis');
                visChk.addEventListener('change', (e) => {
                    state.actions[index].visibleOnly = e.target.checked;
                    pushHistory();
                });
                const scopeChk = li.querySelector('.macro-select-similar-scope');
                scopeChk.addEventListener('change', (e) => {
                    state.actions[index].scope = e.target.checked ? 'sel' : 'all';
                    pushHistory();
                });
                addInputFocusProtection(selectEl);
                addInputFocusProtection(angleInput);
                addInputFocusProtection(visChk);
                addInputFocusProtection(scopeChk);
            } else if (action.type === 'align_to_object') {
                renderAlignToObjectAction(li, action, index);
            } else if (action.type === 'loop_start') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_loop_start')}</span><input type="number" class="macro-loop-input pcmc-input" value="${escapeHtml(action.count)}" data-index="${index}" /><span>${t('act_times')}</span>`;
                li.querySelector('.macro-loop-input').addEventListener('input', (e) => {
                    state.actions[index].count = parseInt(e.target.value, 10) || 1;
                });
                li.querySelector('.macro-loop-input').addEventListener('change', pushHistory);
                addInputFocusProtection(li.querySelector('.macro-loop-input'));
                loopLevel++; 
            } else if (action.type === 'if_start') {
                const condMode = action.conditionMode || 'value';
                const isSelMode = condMode === 'selection';
                const isModMode = condMode === 'modifier';
                const selOp = action.selOperator || 'is';
                const targetType = action.targetType || 'edge';
                const modOp = action.modOperator || 'is';
                const modTarget = action.modTarget || 'none';
                const isOptions = (current) => ['is', 'is_not'].map(op => `<option value="${op}" ${op === current ? 'selected' : ''}>${escapeHtml(t(`opt_sel_${op}`))}</option>`).join('');
                const targetOptions = SELECTION_TARGETS.map(target => `<option value="${target}" ${target === targetType ? 'selected' : ''}>${escapeHtml(t(`opt_sel_${target}`))}</option>`).join('');
                const modOptions = MODIFIER_TARGETS.map(target => `<option value="${target}" ${target === modTarget ? 'selected' : ''}>${escapeHtml(t(`mod_${target.replace(/\+/g, '_')}`))}</option>`).join('');

                li.innerHTML = `${DRAG_HANDLE_HTML}
                    <span style="color:rgb(var(--accent-400)); font-weight:bold;">${t('act_if')}</span>
                    <select class="macro-if-cond-mode pcmc-select" data-index="${index}" style="margin: 0 4px; font-size: 11px;">
                        <option value="value" ${condMode === 'value' ? 'selected' : ''}>${t('opt_cond_value')}</option>
                        <option value="selection" ${isSelMode ? 'selected' : ''}>${t('opt_cond_selection')}</option>
                        <option value="modifier" ${isModMode ? 'selected' : ''}>${t('opt_cond_modifier')}</option>
                    </select>
                    ${condMode === 'value' ? `
                        <input type="text" class="macro-if-input pcmc-input" value="${escapeHtml(action.left || 'A')}" data-index="${index}" style="width: 40px; text-align: center;" />
                        <select class="macro-if-op pcmc-select" data-index="${index}" style="width: 45px; margin: 0 4px;">
                            <option value="==" ${action.operator === '==' ? 'selected' : ''}>==</option>
                            <option value="!=" ${action.operator === '!=' ? 'selected' : ''}>!=</option>
                            <option value=">" ${action.operator === '>' ? 'selected' : ''}>&gt;</option>
                            <option value="<" ${action.operator === '<' ? 'selected' : ''}>&lt;</option>
                            <option value=">=" ${action.operator === '>=' ? 'selected' : ''}>&gt;=</option>
                            <option value="<=" ${action.operator === '<=' ? 'selected' : ''}>&lt;=</option>
                        </select>
                        <input type="text" class="macro-if-input pcmc-input" value="${escapeHtml(action.right || '1')}" data-index="${index}" style="width: 40px; text-align: center;" />
                    ` : (isSelMode ? `
                        <select class="macro-if-sel-op pcmc-select" data-index="${index}" style="margin: 0 4px; font-size: 11px;">
                            ${isOptions(selOp)}
                        </select>
                        <select class="macro-if-target-type pcmc-select" data-index="${index}" style="margin: 0 4px; font-size: 11px;">
                            ${targetOptions}
                        </select>
                    ` : `
                        <select class="macro-if-mod-op pcmc-select" data-index="${index}" style="margin: 0 4px; font-size: 11px;">
                            ${isOptions(modOp)}
                        </select>
                        <select class="macro-if-mod-target pcmc-select" data-index="${index}" style="margin: 0 4px; font-size: 11px;">
                            ${modOptions}
                        </select>
                    `)}`;
                
                const condModeSelect = li.querySelector('.macro-if-cond-mode');
                condModeSelect.addEventListener('change', (e) => {
                    state.actions[index].conditionMode = e.target.value;
                    pushHistory();
                    renderActions();
                });
                addInputFocusProtection(condModeSelect);

                if (condMode === 'value') {
                    const inputs = li.querySelectorAll('.macro-if-input');
                    const opSelect = li.querySelector('.macro-if-op');
                    inputs[0].addEventListener('input', (e) => state.actions[index].left = e.target.value);
                    inputs[1].addEventListener('input', (e) => state.actions[index].right = e.target.value);
                    opSelect.addEventListener('change', (e) => {
                        state.actions[index].operator = e.target.value;
                        pushHistory();
                    });

                    inputs[0].addEventListener('change', pushHistory);
                    inputs[1].addEventListener('change', pushHistory);

                    addInputFocusProtection(inputs[0]);
                    addInputFocusProtection(opSelect);
                    addInputFocusProtection(inputs[1]);
                } else if (isSelMode) {
                    const selOpSelect = li.querySelector('.macro-if-sel-op');
                    const targetTypeSelect = li.querySelector('.macro-if-target-type');
                    selOpSelect.addEventListener('change', (e) => {
                        state.actions[index].selOperator = e.target.value;
                        pushHistory();
                    });
                    targetTypeSelect.addEventListener('change', (e) => {
                        state.actions[index].targetType = e.target.value;
                        pushHistory();
                    });
                    addInputFocusProtection(selOpSelect);
                    addInputFocusProtection(targetTypeSelect);
                } else if (isModMode) {
                    const modOpSelect = li.querySelector('.macro-if-mod-op');
                    const modTargetSelect = li.querySelector('.macro-if-mod-target');
                    modOpSelect.addEventListener('change', (e) => {
                        state.actions[index].modOperator = e.target.value;
                        pushHistory();
                    });
                    modTargetSelect.addEventListener('change', (e) => {
                        state.actions[index].modTarget = e.target.value;
                        pushHistory();
                    });
                    addInputFocusProtection(modOpSelect);
                    addInputFocusProtection(modTargetSelect);
                }
                
                loopLevel++;
            } else if (action.type === 'else') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span style="color:rgb(var(--accent-400)); font-weight:bold;">${t('act_else')}</span>`;
                li.style.backgroundColor = 'rgb(var(--accent-600) / 0.15)'; 
            } else if (action.type === 'if_end') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span style="color:rgb(var(--accent-400)); font-weight:bold;">${t('act_endif')}</span>`;
                li.style.backgroundColor = 'rgb(var(--accent-600) / 0.15)'; 
            } else if (action.type === 'loop_end') {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${t('act_loop_end')}</span>`;
                li.style.backgroundColor = 'rgb(var(--neutral-700) / 0.6)';
            }
    
            if (!li.firstChild) {
                li.innerHTML = `${DRAG_HANDLE_HTML}<span>${escapeHtml(t('lbl_unknown_action'))}: ${escapeHtml(action.type)}</span>`;
            }

            const removeBtn = document.createElement('button');
            removeBtn.className = 'macro-remove-btn pcmc-icon-btn';
            removeBtn.innerHTML = ICONS.cross;
            removeBtn.style.color = '#ef4444';
            removeBtn.onclick = () => {
                state.actions.splice(index, 1);
                pushHistory();
                renderActions();
            };
            li.appendChild(removeBtn);
            actionsList.appendChild(li);

            if (window.PCMC_UI) {
                li.querySelectorAll('.pcmc-select').forEach(sel => {
                    const wrapper = window.PCMC_UI.convertSelect(sel);
                    if (wrapper) {
                        if (sel.classList.contains('macro-if-op')) {
                            wrapper.classList.add('macro-if-op-wrapper');
                        } else if (sel.classList.contains('macro-click-type-select')) {
                            wrapper.classList.add('macro-click-type-select-wrapper');
                        }
                    }
                });
            }

            const handle = li.querySelector('.drag-handle');
            if (handle) handle.addEventListener('mousedown', (e) => startCustomDrag(e, li, index));

        });
    }

    function buildAlignOptions(values, selected, labelPrefix) {
        return values.map(v => `<option value="${v}" ${v === selected ? 'selected' : ''}>${escapeHtml(t(`${labelPrefix}${v}`))}</option>`).join('');
    }

    /**
     * Renders the inline controls for an `align_to_object` step row.
     * Kept separate from renderActions so the row layout stays concise and readable.
     * @param {HTMLLIElement} li
     * @param {object} action
     * @param {number} index
     */
    function renderAlignToObjectAction(li, action, index) {
        const usePos = action.position !== false;
        const useRot = !!action.rotation;
        const useScale = !!action.scale;
        const rotAxis = ALIGN_ROT_AXES.includes(action.rotAxis) ? action.rotAxis : 'xyz';
        const rotFlip = !!action.rotFlip;
        const scaleChoices = action.scaleMode === 'manual' ? [...ALIGN_SCALE_MODES, 'manual'] : ALIGN_SCALE_MODES;
        const scaleMode = scaleChoices.includes(action.scaleMode) ? action.scaleMode : 'ask';
        const scaleValue = action.scaleValue !== undefined ? action.scaleValue : '1';

        const rotControls = useRot ? `
            <select class="macro-align-rot-axis pcmc-select" data-index="${index}" title="${escapeHtml(t('lbl_align_axis_tip'))}">${buildAlignOptions(ALIGN_ROT_AXES, rotAxis, 'opt_align_axis_')}</select>
            <label class="macro-align-check" title="${escapeHtml(t('lbl_align_flip_tip'))}">
                <input type="checkbox" class="macro-align-flip" data-index="${index}" ${rotFlip ? 'checked' : ''} />
                <span>${escapeHtml(t('lbl_align_flip'))}</span>
            </label>` : '';
        const scaleControls = useScale ? `
            <select class="macro-align-scale-mode pcmc-select" data-index="${index}">${buildAlignOptions(scaleChoices, scaleMode, 'opt_align_scale_')}</select>
            ${scaleMode === 'manual' ? `<input type="text" class="macro-align-scale-val pcmc-input" value="${escapeHtml(scaleValue)}" placeholder="${escapeHtml(t('ph_align_scale_val'))}" data-index="${index}" />` : ''}` : '';

        li.innerHTML = `${DRAG_HANDLE_HTML}<span>${escapeHtml(t('act_align_to_object'))}</span>
            <label class="macro-align-check"><input type="checkbox" class="macro-align-pos" data-index="${index}" ${usePos ? 'checked' : ''} /><span>${escapeHtml(t('lbl_align_pos'))}</span></label>
            <label class="macro-align-check"><input type="checkbox" class="macro-align-rot" data-index="${index}" ${useRot ? 'checked' : ''} /><span>${escapeHtml(t('lbl_align_rot'))}</span></label>
            ${rotControls}
            <label class="macro-align-check"><input type="checkbox" class="macro-align-scale" data-index="${index}" ${useScale ? 'checked' : ''} /><span>${escapeHtml(t('lbl_align_scale'))}</span></label>
            ${scaleControls}`;
        bindAlignToObjectControls(li, index);
    }

    /** Wires change and focus-protection listeners for an `align_to_object` step row. */
    function bindAlignToObjectControls(li, index) {
        const bindCheck = (selector, field, rerender) => {
            const el = li.querySelector(selector);
            if (!el) return;
            el.addEventListener('change', (e) => {
                state.actions[index][field] = e.target.checked;
                pushHistory();
                if (rerender) renderActions();
            });
            addInputFocusProtection(el);
        };
        const bindSelect = (selector, field, rerender) => {
            const el = li.querySelector(selector);
            if (!el) return;
            el.addEventListener('change', (e) => {
                state.actions[index][field] = e.target.value;
                pushHistory();
                if (rerender) renderActions();
            });
            addInputFocusProtection(el);
        };
        bindCheck('.macro-align-pos', 'position', false);
        bindCheck('.macro-align-rot', 'rotation', true);
        bindCheck('.macro-align-flip', 'rotFlip', false);
        bindCheck('.macro-align-scale', 'scale', true);
        bindSelect('.macro-align-rot-source', 'rotSource', false);
        bindSelect('.macro-align-rot-axis', 'rotAxis', false);
        bindSelect('.macro-align-scale-mode', 'scaleMode', true);
        const valInput = li.querySelector('.macro-align-scale-val');
        if (valInput) {
            valInput.addEventListener('input', (e) => { state.actions[index].scaleValue = e.target.value; });
            valInput.addEventListener('change', pushHistory);
            addInputFocusProtection(valInput);
        }
    }
    


    function pushHistory() {
        if (state.isRestoringHistory) return;
        state.history = state.history.slice(0, state.historyIndex + 1);
        state.history.push({
            actions: JSON.parse(JSON.stringify(state.actions)),
            variables: JSON.parse(JSON.stringify(state.variables))
        });
        if (state.history.length > HISTORY_LIMIT) state.history.shift();
        state.historyIndex = state.history.length - 1;
        updateHistoryButtons();
    }

    function undoHistory() {
        if (state.historyIndex > 0) {
            state.isRestoringHistory = true;
            state.historyIndex--;
            const hist = state.history[state.historyIndex];
            state.actions = JSON.parse(JSON.stringify(hist.actions));
            state.variables = JSON.parse(JSON.stringify(hist.variables));
            renderActions();
            renderVariables();
            state.isRestoringHistory = false;
            updateHistoryButtons();
        }
    }

    function redoHistory() {
        if (state.historyIndex < state.history.length - 1) {
            state.isRestoringHistory = true;
            state.historyIndex++;
            const hist = state.history[state.historyIndex];
            state.actions = JSON.parse(JSON.stringify(hist.actions));
            state.variables = JSON.parse(JSON.stringify(hist.variables));
            renderActions();
            renderVariables();
            state.isRestoringHistory = false;
            updateHistoryButtons();
        }
    }

    function updateHistoryButtons() {
        const undoBtn = panel.querySelector('#macros-undo-btn');
        const redoBtn = panel.querySelector('#macros-redo-btn');
        if (undoBtn) {
            undoBtn.disabled = state.historyIndex <= 0;
            undoBtn.style.opacity = state.historyIndex <= 0 ? '0.5' : '1';
        }
        if (redoBtn) {
            redoBtn.disabled = state.historyIndex >= state.history.length - 1;
            redoBtn.style.opacity = state.historyIndex >= state.history.length - 1 ? '0.5' : '1';
        }
    }

    function formatKeyString(e) {
        const key = e.key;
        // A modifier alone is not a hotkey: wait for the main key.
        if (['Control', 'Alt', 'Shift', 'Meta'].includes(key)) return null;

        const parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');

        if (key) {
            const code = e.code || '';
            let mainKey = code.startsWith('Key') ? code.substring(3) :
                          code.startsWith('Digit') ? code.substring(5) :
                          key === ' ' ? 'SPACE' :
                          key;
            parts.push(mainKey.toUpperCase().replace(/^DEAD$/, '')); 
        }

        if (parts.length === 0) return null;

        return parts.join('+');
    }

    function setEditorTitle(macro) {
        const title = document.getElementById('macros-editor-header-title');
        title.textContent = macro ? `${t('lbl_editor_title')}: ${macro.name}` : t('lbl_new_macro_def');
        // The title may be cut with an ellipsis in a narrow window: the tooltip keeps the full name.
        title.title = `${title.textContent}
${t('tip_reset_window')}`;
    }

    function createMacroFromEditor() {
        state.savedMacros.forEach(m => m.isEditing = false);
        const newMacro = {
            id: uniqueMacroId(),
            name: `${t('lbl_new_macro_def')} ${state.savedMacros.length + 1}`,
            variables: clone(state.variables),
            actions: clone(state.actions),
            hotkey: null,
            isEditing: false
        };
        state.savedMacros.unshift(newMacro);
        state.currentlyEditingMacroIndex = 0;
        setEditorTitle(newMacro);
    }

    function saveCurrentMacro() {
        const isNew = state.currentlyEditingMacroIndex === null;
        if (isNew && state.actions.length === 0 && state.variables.length === 0) {
            showNotification(t('msg_no_actions'), 'error');
            return;
        }
        if (isNew) {
            createMacroFromEditor();
        } else {
            const macro = state.savedMacros[state.currentlyEditingMacroIndex];
            macro.actions = clone(state.actions);
            macro.variables = clone(state.variables);
        }
        persistSavedMacros();
        renderSavedMacrosList();

        // An invalid structure is still saved (work in progress must not be lost), but reported.
        const problem = validateActions(state.actions);
        if (problem) showNotification(tf('msg_struct_warning', { err: describeProblem(problem) }), 'error');
        else showNotification(t(isNew ? 'msg_new_macro_saved' : 'msg_macro_saved'), 'success');
    }

    // ══════════════════════════════════════════════════════════════
    // PLAYBACK ENGINE
    // ══════════════════════════════════════════════════════════════

    /**
     * Starts a saved macro (hotkey, list button, `command:macro:*` or the public API).
     * @param {object} macro Saved macro record.
     * @returns {Promise<boolean>} true when the macro ran to the end.
     */
    function playMacroForSaved(macro) {
        if (!macro) return Promise.resolve(false);
        return runMacro(macro.actions || [], macro.variables || [], { name: macro.name, macro, announce: true });
    }

    function playEditorMacro() {
        const macro = state.currentlyEditingMacroIndex !== null ? state.savedMacros[state.currentlyEditingMacroIndex] : null;
        return runMacro(state.actions, state.variables, { name: macro ? macro.name : null, macro });
    }

    /**
     * Runs a list of steps from the first to the last one.
     * Steps and variables are copied, so a run never changes the editor or the saved macro.
     * @param {Array<object>} actions
     * @param {Array<{name: string, value: string}>} variables Initial variable values.
     * @param {{name?: string, macro?: object, announce?: boolean}} [meta]
     * @returns {Promise<boolean>} true when the macro ran to the end.
     */
    async function runMacro(actions, variables, meta = {}) {
        if (state.activeRun) {
            showNotification(t('msg_already_running'), 'error');
            return false;
        }
        if (!Array.isArray(actions) || actions.length === 0) {
            showNotification(t('msg_no_actions'), 'error');
            return false;
        }
        const problem = validateActions(actions);
        if (problem) {
            showNotification(describeProblem(problem), 'error');
            return false;
        }

        const ctx = createRunContext(actions, variables, meta);
        beginRun(ctx);
        try {
            if (!(await prepareKeyTarget(ctx))) return false;
            await runBlock(ctx.actions, ctx);
            ctx.completed = !ctx.cancelled;
            return ctx.completed;
        } catch (error) {
            console.error(`${LOG_PREFIX} Runtime error:`, error);
            showNotification(tf('msg_runtime_error', { err: error && error.message ? error.message : error }), 'error');
            return false;
        } finally {
            endRun(ctx);
        }
    }

    function describeProblem(problem) {
        return `${t(problem.key)} (${tf('msg_step', { n: problem.index + 1 })})`;
    }

    function createRunContext(actions, variables, meta) {
        return {
            actions: clone(actions),
            variables: clone(variables || []) || [],
            name: meta.name || 'Unsaved Macro',
            macro: meta.macro || null,
            announce: Boolean(meta.announce),
            debug: localStorage.getItem(DEBUG_LS_KEY) === 'true',
            cancelled: false,
            completed: false,
            panelWasVisible: false,
            abortHandlers: new Set(),
            onEscape: null
        };
    }

    function beginRun(ctx) {
        state.activeRun = ctx;
        state.isPlaying = true;
        setPersistentSettingsPaused(true);
        dispatchRunEvent(EVENT_STARTED, ctx);
        setTriggerActive(true);
        log(`Run "${ctx.name}".`);
        if (ctx.announce) showNotification(`${t('msg_run')}: ${ctx.name}`, 'info');

        ctx.panelWasVisible = panel.style.display === 'flex';
        closeAllSelectDropdowns();
        panel.style.display = 'none';
        if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
        document.body.focus();

        // Only a real key press stops the run: macros may send a synthetic Escape themselves.
        ctx.onEscape = (e) => {
            if (e.isTrusted && e.key === 'Escape') abortRun(ctx, t('msg_cancel_user'));
        };
        window.addEventListener('keydown', ctx.onEscape, true);
    }

    function endRun(ctx) {
        window.removeEventListener('keydown', ctx.onEscape, true);
        runAbortHandlers(ctx);
        state.activeRun = null;
        state.isPlaying = false;
        setTriggerActive(false);
        setPersistentSettingsPaused(false);
        if (ctx.panelWasVisible) {
            panel.style.display = 'flex';
            if (window.PCMC_UI) window.PCMC_UI.bringWindowToFront(panel);
        }
        dispatchRunEvent(EVENT_FINISHED, ctx);
        log(`Finished "${ctx.name}" (${ctx.completed ? 'completed' : 'stopped'}).`);
    }

    function dispatchRunEvent(eventName, ctx) {
        window.dispatchEvent(new CustomEvent(eventName, {
            detail: {
                name: ctx.name,
                id: ctx.macro ? ctx.macro.id : null,
                commandId: ctx.macro ? getMacroCommandId(ctx.macro) : null,
                completed: ctx.completed
            }
        }));
    }

    function setTriggerActive(isActive) {
        if (window.modPanelAPI && typeof window.modPanelAPI.setActive === 'function') {
            window.modPanelAPI.setActive('macros-button', isActive, RUN_ACTIVE_COLOR);
            return;
        }
        if (isActive) triggerButton.style.setProperty('color', RUN_ACTIVE_COLOR, 'important');
        else triggerButton.style.removeProperty('color');
    }

    // Persistent Settings restores remembered values into every dialog that opens. During playback
    // that would fight with the values the macro sets, so its observer is paused.
    function setPersistentSettingsPaused(isPaused) {
        const psApi = window.persistentSettingsAPI;
        if (!psApi) return;
        const method = isPaused ? psApi.stop : psApi.start;
        if (typeof method !== 'function') return;
        try {
            method.call(psApi);
        } catch (error) {
            console.error(`${LOG_PREFIX} Persistent Settings API error:`, error);
        }
    }

    function runAbortHandlers(ctx) {
        const handlers = Array.from(ctx.abortHandlers);
        ctx.abortHandlers.clear();
        handlers.forEach(handler => {
            try {
                handler();
            } catch (error) {
                console.error(`${LOG_PREFIX} Abort handler error:`, error);
            }
        });
    }

    /**
     * Stops the whole run, including every nested block and every pending wait.
     * @param {object|null} ctx Run context.
     * @param {string} [message] Toast text.
     * @param {string} [type] Toast type.
     */
    function abortRun(ctx, message, type = 'error') {
        if (!ctx || ctx.cancelled) return;
        ctx.cancelled = true;
        if (message) showNotification(message, type);
        runAbortHandlers(ctx);
    }

    function onAbort(ctx, handler) {
        ctx.abortHandlers.add(handler);
        return () => ctx.abortHandlers.delete(handler);
    }

    /**
     * Waits for `ms` milliseconds or until the run is stopped, whichever comes first.
     * @param {object} ctx Run context.
     * @param {number} ms
     * @returns {Promise<void>}
     */
    function sleep(ctx, ms) {
        return new Promise((resolve) => {
            if (ctx.cancelled) { resolve(); return; }
            let off = () => {};
            const finish = () => { clearTimeout(timer); off(); resolve(); };
            const timer = setTimeout(finish, ms);
            off = onAbort(ctx, finish);
        });
    }

    /**
     * Makes Plasticity deliver the next key presses to a viewport.
     * Plasticity sends every key to the element the pointer last moved over (its keyboard manager
     * stores the target of the last `pointermove` on window), and viewport shortcuts match only
     * when that element is inside a viewport. After a click on a panel or a toolbar the last
     * element is that button, so keys of a macro went nowhere until the user moved the cursor
     * back. A `pointermove` dispatched on window with the viewport as its target updates that
     * stored element. It does not pass through the viewport itself, so nothing is hovered or picked.
     * @returns {boolean} false when there is no viewport to aim at.
     */
    function aimKeysAtViewport() {
        if (state.isPointerOverViewport) return true;
        const isAlive = state.lastViewport && state.lastViewport.isConnected;
        const viewport = isAlive ? state.lastViewport : document.querySelector(VIEWPORT_SELECTOR);
        if (!viewport) return false;
        const event = new PointerEvent('pointermove', { clientX: state.lastPointer.x, clientY: state.lastPointer.y, pointerType: 'mouse' });
        Object.defineProperty(event, 'target', { value: viewport });
        window.dispatchEvent(event);
        return true;
    }

    function prepareKeyTarget(ctx) {
        const isGuardForced = localStorage.getItem(WAIT_CURSOR_LS_KEY) === 'true';
        if (!isGuardForced && aimKeysAtViewport()) return Promise.resolve(true);
        return waitForCursorMove(ctx);
    }

    // Fallback start guard: used when no viewport is found or when forced through localStorage.
    function waitForCursorMove(ctx) {
        showNotification(t('msg_move_cursor'), 'info');
        return new Promise((resolve) => {
            let off = () => {};
            const finish = (moved) => {
                clearTimeout(timer);
                document.removeEventListener('mousemove', onMove, true);
                off();
                resolve(moved);
            };
            const onMove = () => finish(true);
            const timer = setTimeout(() => {
                ctx.cancelled = true;
                showNotification(t('msg_cancel_cursor'), 'error');
                finish(false);
            }, CURSOR_WAIT_MS);
            document.addEventListener('mousemove', onMove, true);
            off = onAbort(ctx, () => finish(false));
        });
    }

    async function debugStep(ctx, message) {
        log(message);
        if (!ctx.debug) return;
        showNotification(message, 'info');
        await sleep(ctx, DEBUG_STEP_MS);
    }

    const resolveValue = (ctx, value) => resolveVariables(value === undefined || value === null ? '' : String(value), ctx.variables);

    function setVariable(ctx, name, value) {
        if (!name) return;
        const existing = ctx.variables.find(v => v.name === name);
        if (existing) existing.value = String(value);
        else ctx.variables.push({ name, value: String(value) });
    }

    /**
     * Runs steps one by one. A handler may return the index of the last step it consumed
     * (the end of a loop or a condition).
     * @param {Array<object>} actions
     * @param {object} ctx Run context.
     */
    async function runBlock(actions, ctx) {
        for (let i = 0; i < actions.length; i++) {
            if (ctx.cancelled) return;
            const handler = ACTION_HANDLERS[actions[i].type];
            if (!handler) continue;
            const lastConsumed = await handler(actions[i], ctx, actions, i);
            if (Number.isInteger(lastConsumed)) i = lastConsumed;
        }
    }

    async function runDelay(action, ctx) {
        const delay = clamp(parseInt(resolveValue(ctx, action.value), 10) || 0, 0, MAX_DELAY_MS);
        await debugStep(ctx, `Delay: ${delay} ms`);
        await sleep(ctx, delay);
    }

    async function runKey(action, ctx) {
        if (!isKeyAssigned(action.value)) {
            abortRun(ctx, t('msg_key_not_set'));
            return;
        }
        await debugStep(ctx, `Key: ${action.value}`);
        await simulateKey(action.value);
        await sleep(ctx, KEY_STEP_DELAY_MS);
    }

    async function runExecuteCommand(action, ctx) {
        // Only one macro runs at a time: the nested call would be refused by runMacro and the outer
        // macro would carry on as if the step had worked.
        if (String(action.command).startsWith('command:macro:')) {
            abortRun(ctx, t('msg_nested_macro'));
            return;
        }
        const presets = findPresetsForCommand(action.command);
        const presetName = await choosePreset(action, presets, ctx);
        if (ctx.cancelled) return;

        const presetData = presetName ? presets[presetName] : null;
        if (presetName && !presetData) {
            abortRun(ctx, tf('msg_preset_missing', { preset: presetName, cmd: action.command }));
            return;
        }

        await debugStep(ctx, `Command: ${action.command}${presetName ? ` (preset: ${presetName})` : ''}`);
        if (!dispatchCommand(resolveCommandId(action.command))) {
            abortRun(ctx, t('msg_dep_commands'));
            return;
        }
        await sleep(ctx, COMMAND_UI_DELAY_MS);

        if (presetData) await applyPreset(action.command, presetData, ctx);
        if (action.autoExec && !ctx.cancelled) {
            await debugStep(ctx, 'Auto-execute (Enter)');
            await simulateKey('ENTER');
            await sleep(ctx, KEY_STEP_DELAY_MS);
        }
    }

    async function choosePreset(action, presets, ctx) {
        if (action.preset !== PROMPT_PRESET) return action.preset || '';
        await debugStep(ctx, `Waiting for preset choice: ${action.command}`);
        const selection = await showRuntimePresetSelector(ctx, action.command, sortedPresetNames(presets));
        if (selection === null) abortRun(ctx, t('msg_cancel_user'));
        return selection || '';
    }

    function resolveCommandId(command) {
        const original = String(command);
        const commands = window.PCMC_Commands;
        if (!commands || typeof commands.getAvailableCommands !== 'function') return original;
        const search = COMMAND_TRANSLATION[original.toUpperCase()] || original;
        const searchKey = commandKey(search);
        const match = commands.getAvailableCommands().find(cmd =>
            cmd.toUpperCase() === search.toUpperCase() || commandKey(cmd) === searchKey);
        return match || original;
    }

    function dispatchCommand(commandId) {
        try {
            if (window.PCMC_Commands && typeof window.PCMC_Commands.execute === 'function') {
                // PCMC_Commands.execute falls back to the last active preset when none is given.
                // The macro applies presets itself, so a stale one must not leak into this command.
                window.__pcmc_active_preset = null;
                window.PCMC_Commands.execute(commandId);
                return true;
            }
            if (api.workspace && typeof api.workspace.showCommand === 'function') {
                api.workspace.showCommand(commandId.replace(/^command:/i, ''));
                return true;
            }
        } catch (error) {
            console.error(`${LOG_PREFIX} Command failed:`, commandId, error);
            return true;
        }
        return false;
    }

    async function applyPreset(command, presetData, ctx) {
        // The dialog may open later than the fixed UI delay on a busy scene.
        await waitForDialog(ctx, command, PRESET_DIALOG_TIMEOUT_MS);
        if (ctx.cancelled) return;
        await debugStep(ctx, 'Applying preset...');
        const controls = Array.isArray(presetData) ? presetData : (presetData.controls || []);
        controls.map(controlToParam).filter(Boolean).forEach(param => {
            setCommandParameter(command, param.type, param.label, param.index, param.value);
        });
        await sleep(ctx, PRESET_SETTLE_MS);

        if (!Array.isArray(presetData) && presetData.keys && !ctx.cancelled) {
            await debugStep(ctx, `Preset keys: ${presetData.keys}`);
            await simulateKey(presetData.keys);
            await sleep(ctx, KEY_STEP_DELAY_MS);
        }
    }

    async function runSetParam(action, ctx) {
        const value = resolveValue(ctx, action.value);
        await debugStep(ctx, `Set parameter: ${action.command} > ${action.label} = ${value}`);
        setCommandParameter(action.command, action.paramType, action.label, action.index, value);
        await sleep(ctx, KEY_STEP_DELAY_MS);
    }

    async function runGetParam(action, ctx) {
        const value = getCommandParameter(action.command, action.paramType, action.label, action.index);
        await debugStep(ctx, `Get parameter: ${action.command} > ${action.label} = ${value}`);
        setVariable(ctx, action.targetVar, value);
        await sleep(ctx, KEY_STEP_DELAY_MS);
    }

    async function runWaitForDialog(action, ctx) {
        await debugStep(ctx, `Waiting for dialog: ${action.command}`);
        const found = await waitForDialog(ctx, action.command, DIALOG_WAIT_TIMEOUT_MS);
        if (!found && !ctx.cancelled) abortRun(ctx, tf('msg_dialog_not_found_err', { cmd: action.command }));
    }

    async function runWaitForClick(action, ctx) {
        const comment = resolveValue(ctx, action.value);
        const expected = action.button || 'any';
        const modMode = action.modMode || (action.checkModifiers ? 'is' : 'ignore');
        const buttonText = t(CLICK_BUTTON_LABELS[expected] || 'lbl_mouse_click');
        await debugStep(ctx, `Waiting for click: ${buttonText}${comment ? ` (${comment})` : ''}`);
        if (ctx.cancelled) return;

        const hud = createClickHud(comment || `${t('msg_wait_click')} (${buttonText})`, action, modMode);
        await new Promise((resolve) => {
            let off = () => {};
            const finish = () => {
                hud.destroy();
                window.removeEventListener('pointerup', onPointerUp, true);
                off();
                resolve();
            };
            const onPointerUp = (e) => {
                if (isExpectedClick(e, action, expected, modMode)) finish();
            };
            window.addEventListener('pointerup', onPointerUp, true);
            off = onAbort(ctx, finish);
        });
    }

    function isExpectedClick(e, action, expected, modMode) {
        const target = e.target;
        // Clicks on the mod's own UI (including the Stop button) are not part of the scenario.
        if (target && typeof target.closest === 'function' && target.closest('#macros-panel, #macros-button')) return false;
        if (expected in CLICK_BUTTON_CODES && e.button !== CLICK_BUTTON_CODES[expected]) return false;
        return modifiersMatch(e, action, modMode);
    }

    function createClickHud(text, action, modMode) {
        const tooltip = document.createElement('div');
        tooltip.id = 'macro-click-tooltip';
        const title = document.createElement('div');
        title.className = 'macro-hud-title';
        title.textContent = text;
        tooltip.appendChild(title);

        const chips = {};
        let status = null;
        if (modMode !== 'ignore') {
            const row = document.createElement('div');
            row.className = 'macro-hud-indicators';
            ['ctrl', 'shift', 'alt'].forEach(mod => {
                chips[mod] = document.createElement('span');
                chips[mod].className = 'macro-hud-chip';
                chips[mod].textContent = t(`mod_${mod}`);
                row.appendChild(chips[mod]);
            });
            status = document.createElement('span');
            row.appendChild(status);
            tooltip.appendChild(row);
        }

        const place = (x, y) => {
            tooltip.style.left = `${x + 15}px`;
            tooltip.style.top = `${y + 15}px`;
        };
        const update = () => {
            if (!status) return;
            chips.ctrl.classList.toggle('active', currentModifierState.ctrlKey);
            chips.shift.classList.toggle('active', currentModifierState.shiftKey);
            chips.alt.classList.toggle('active', currentModifierState.altKey);
            const isValid = modifiersMatch(currentModifierState, action, modMode);
            status.className = `macro-hud-status ${isValid ? 'ok' : 'fail'}`;
            status.innerHTML = isValid ? GLYPHS.check : GLYPHS.cross;
        };
        const onMove = (e) => place(e.clientX, e.clientY);

        place(state.lastPointer.x, state.lastPointer.y);
        update();
        document.body.appendChild(tooltip);
        document.addEventListener('mousemove', onMove, true);
        window.addEventListener('keydown', update, true);
        window.addEventListener('keyup', update, true);

        return {
            destroy() {
                tooltip.remove();
                document.removeEventListener('mousemove', onMove, true);
                window.removeEventListener('keydown', update, true);
                window.removeEventListener('keyup', update, true);
            }
        };
    }

    async function runPasteValue(action, ctx) {
        const raw = resolveValue(ctx, action.value);
        const value = computePasteValue(raw);
        await debugStep(ctx, `Paste value: ${value}${value !== raw ? ` (from: ${raw})` : ''}`);
        const active = document.activeElement;
        if (isTextInput(active)) {
            insertIntoInput(active, value);
        } else {
            console.warn(`${LOG_PREFIX} Active element is not an input, cannot paste value.`);
            showNotification(t('msg_no_input_focus'), 'info');
        }
        await sleep(ctx, KEY_STEP_DELAY_MS);
    }

    function insertIntoInput(input, value) {
        if (typeof input.selectionStart === 'number' && typeof input.selectionEnd === 'number') {
            const start = input.selectionStart;
            const text = input.value;
            input.value = text.slice(0, start) + value + text.slice(input.selectionEnd);
            input.selectionStart = input.selectionEnd = start + value.length;
        } else {
            input.value = value;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const getSelectSimilarApi = () => window.PCMC_SelectSimilar || null;

    async function runSelectSimilar(action, ctx) {
        const similar = getSelectSimilarApi();
        if (!similar || typeof similar.selectSimilarQuick !== 'function') {
            abortRun(ctx, t('msg_dep_select_similar'));
            return;
        }
        const mode = action.mode || 'topology';
        const scope = action.scope || 'all';
        const visibleOnly = action.visibleOnly !== false;
        const angle = parseFloat(action.angle) || 2.0;
        await debugStep(ctx, `Select Similar (${mode}, scope: ${scope}, visibleOnly: ${visibleOnly}, angle: ${angle})`);
        await sleep(ctx, 150);
        if (ctx.cancelled) return;
        await similar.selectSimilarQuick(mode, scope, visibleOnly, angle);
        await sleep(ctx, 200);
    }

    async function runCaptureMeasure(action, ctx) {
        const prop = action.prop || 'auto';
        const targetVar = action.variableName || 'A';
        const captured = prop === 'interactive'
            ? await captureInteractiveMeasure(ctx, targetVar)
            : await captureGeometryProperty(ctx, prop);
        if (ctx.cancelled) return;
        if (captured === null) {
            abortRun(ctx, t('msg_capture_fail'));
            return;
        }
        setVariable(ctx, targetVar, captured);
        showNotification(tf('msg_capture_success', { val: captured, var: targetVar }), 'success');
    }

    function captureInteractiveMeasure(ctx, targetVar) {
        log(`Waiting for the measure widget to close (variable ${targetVar}).`);
        showNotification(tf('msg_capture_wait', { var: targetVar }), 'info');
        return waitForMeasureCapture(ctx, MEASURE_TIMEOUT_MS);
    }

    async function captureGeometryProperty(ctx, prop) {
        const similar = getSelectSimilarApi();
        if (!similar || typeof similar.getSelectedGeometryProperty !== 'function') {
            abortRun(ctx, t('msg_dep_select_similar'));
            return null;
        }
        await sleep(ctx, 100);
        if (ctx.cancelled) return null;
        const value = await similar.getSelectedGeometryProperty(prop);
        return (value === null || value === undefined) ? null : String(value);
    }

    // ── Align to Object ──────────────────────────────────────────────
    const vecSub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
    const vecDot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
    const vecCross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
    const vecLen = (v) => Math.hypot(v.x, v.y, v.z);
    const isFinitePt = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

    function vecNormalize(v) {
        if (!isFinitePt(v)) return null;
        const len = vecLen(v);
        return len > 1e-12 ? { x: v.x / len, y: v.y / len, z: v.z / len } : null;
    }

    function projectOntoAxisPlane(vec, axisName) {
        const unit = vecNormalize(vec);
        if (!unit) return null;
        if (axisName === 'xyz') return unit;
        const projected = { ...unit, [axisName]: 0 };
        return vecNormalize(projected);
    }

    /**
     * Computes the shortest-arc quaternion aligning `sourceDir` to `targetDir`.
     * When `rotAxis` is 'x', 'y', or 'z', both directions are projected onto the plane
     * perpendicular to that world axis so rotation happens strictly around it.
     * @returns {{x:number,y:number,z:number,w:number}|null}
     */
    function computeAlignQuaternion(sourceDir, targetDir, rotAxis = 'xyz', rotFlip = false) {
        const rawTarget = rotFlip && targetDir ? { x: -targetDir.x, y: -targetDir.y, z: -targetDir.z } : targetDir;
        const a = projectOntoAxisPlane(sourceDir, rotAxis);
        const b = projectOntoAxisPlane(rawTarget, rotAxis);
        if (!a || !b) return null;
        const dot = clamp(vecDot(a, b), -1, 1);
        if (dot < -1 + 1e-10) {
            const ref = rotAxis !== 'xyz'
                ? { x: rotAxis === 'x' ? 1 : 0, y: rotAxis === 'y' ? 1 : 0, z: rotAxis === 'z' ? 1 : 0 }
                : (Math.abs(a.x) < 0.8 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 });
            const axis = rotAxis !== 'xyz' ? ref : vecNormalize(vecCross(a, ref));
            return axis ? { x: axis.x, y: axis.y, z: axis.z, w: 0 } : null;
        }
        const cross = vecCross(a, b);
        const w = 1 + dot;
        const norm = Math.hypot(cross.x, cross.y, cross.z, w);
        return norm > 1e-12 ? { x: cross.x / norm, y: cross.y / norm, z: cross.z / norm, w: w / norm } : null;
    }

    /**
     * Computes a uniform scale factor from source and target world AABBs.
     * Skips degenerate source axes (e.g. flat sheets) so they never cause division by zero.
     * @returns {number|null}
     */
    function computeFitScaleFactor(sourceBox, targetBox, mode) {
        if (!sourceBox?.size || !targetBox?.size) return null;
        if (mode === 'match_max') {
            const sMax = Math.max(sourceBox.size.x, sourceBox.size.y, sourceBox.size.z);
            const tMax = Math.max(targetBox.size.x, targetBox.size.y, targetBox.size.z);
            return (sMax > 1e-9 && tMax > 1e-9) ? (tMax / sMax) : null;
        }
        const ratios = ['x', 'y', 'z']
            .filter(axis => sourceBox.size[axis] > 1e-9 && targetBox.size[axis] > 1e-9)
            .map(axis => targetBox.size[axis] / sourceBox.size[axis]);
        if (ratios.length === 0) return null;
        const factor = Math.min(...ratios);
        return (Number.isFinite(factor) && factor > 1e-9) ? factor : null;
    }

    function resolveManualScale(action, ctx) {
        const resolved = resolveValue(ctx, action.scaleValue);
        const num = parseNumber(resolved);
        if (num !== null) return num;
        const computed = evaluateMath(resolved);
        return computed;
    }

    function transformPointByMatrix(pt, m) {
        if (!m || m.length < 16) return { x: pt.x, y: pt.y, z: pt.z };
        return {
            x: m[0] * pt.x + m[4] * pt.y + m[8] * pt.z + m[12],
            y: m[1] * pt.x + m[5] * pt.y + m[9] * pt.z + m[13],
            z: m[2] * pt.x + m[6] * pt.y + m[10] * pt.z + m[14]
        };
    }

    function transformDirByMatrix(dir, matrix, isNormal) {
        let mat = matrix;
        if (isNormal && mat && typeof mat.clone === 'function') {
            const copy = mat.clone();
            if (typeof copy.invert === 'function' && typeof copy.transpose === 'function') {
                mat = copy.invert().transpose();
            }
        }
        const m = mat?.elements;
        if (!m || m.length < 16) return vecNormalize(dir);
        return vecNormalize({
            x: m[0] * dir.x + m[4] * dir.y + m[8] * dir.z,
            y: m[1] * dir.x + m[5] * dir.y + m[9] * dir.z,
            z: m[2] * dir.x + m[6] * dir.y + m[10] * dir.z
        });
    }

    const ALIGN_PICK_BODY_TIMEOUT_MS = 60000;
    const ALIGN_BODY_TYPES = new Set(['Solid', 'Sheet', 'Wire', 'Curve']);

    function getAlignBridge() {
        const bridge = window.PCMC_Editor;
        const required = ['getSelectedIds', 'lookupItem', 'evalMass', 'getAllBodies'];
        if (!bridge?._editor || required.some(name => typeof bridge[name] !== 'function')) return null;
        return bridge;
    }

    function getBodyNodeKey(bridge, view) {
        if (!view) return null;
        try {
            const key = bridge.nodes?.item2key?.(view);
            return (Number.isFinite(key) && key >= 0) ? key : null;
        } catch (_) {
            return null;
        }
    }

    /**
     * Resolves any Plasticity selection ID (solid, sheet, curve/wire, region, segment, edge, or face)
     * back to its owning body record.
     */
    function resolveBodyFromSelectionId(bridge, rawId) {
        const text = String(rawId || '');
        const subMatch = text.match(/^\d+:(\d+)[fevc]\d+$/i);
        const wholeMatch = text.match(/^([34567]):(\d+)$/);
        const versionId = subMatch ? Number(subMatch[1]) : (wholeMatch ? Number(wholeMatch[2]) : null);
        if (!Number.isFinite(versionId)) return null;
        const item = bridge.lookupItem(versionId);
        if (!item?.view || !item?.model) return null;
        const typeName = item.view.constructor?.name || '';
        if (!ALIGN_BODY_TYPES.has(typeName)) return null;
        return { versionId, nodeKey: getBodyNodeKey(bridge, item.view), view: item.view, model: item.model, typeName };
    }

    function bodyRefKey(ref) {
        return ref.nodeKey !== null ? `k:${ref.nodeKey}` : `v:${ref.versionId}`;
    }

    function collectAlignBodies(bridge) {
        const seen = new Set();
        const result = [];
        for (const rawId of bridge.getSelectedIds()) {
            const ref = resolveBodyFromSelectionId(bridge, rawId);
            if (!ref) continue;
            const key = bodyRefKey(ref);
            if (seen.has(key)) continue;
            seen.add(key);
            result.push(ref);
        }
        return result;
    }

    function findLiveBody(bridge, ref) {
        if (ref.nodeKey !== null) {
            const bodies = bridge.getAllBodies() || [];
            const found = bodies.find(b => b?.view && b?.model && getBodyNodeKey(bridge, b.view) === ref.nodeKey);
            if (found) {
                return {
                    versionId: Number(found.view.userData?.versionId ?? ref.versionId),
                    nodeKey: ref.nodeKey,
                    view: found.view,
                    model: found.model,
                    typeName: found.view.constructor?.name || ref.typeName
                };
            }
        }
        const byId = bridge.lookupItem(ref.versionId);
        return (byId?.view && byId?.model) ? { ...ref, view: byId.view, model: byId.model } : null;
    }

    function selectBodies(bridge, bodyRefs) {
        const selected = bridge._editor?.selection?.selected;
        if (!selected || typeof selected.removeAll !== 'function') return;
        selected.removeAll();
        for (const ref of bodyRefs) {
            const view = ref?.view;
            if (!view) continue;
            const cname = view.constructor?.name || '';
            if (cname === 'Solid' && typeof selected.addSolid === 'function') selected.addSolid(view);
            else if (cname === 'Sheet' && typeof selected.addSheet === 'function') selected.addSheet(view);
            else if ((cname === 'Wire' || cname === 'Curve') && typeof selected.addCurve === 'function') selected.addCurve(view);
        }
    }

    function buildAABB(min, max) {
        if (!isFinitePt(min) || !isFinitePt(max)) return null;
        return {
            min,
            max,
            size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z },
            center: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 }
        };
    }

    function extractRawBoxBounds(raw) {
        if (!raw) return null;
        if (Array.isArray(raw) && raw.length >= 6) {
            return [{ x: Number(raw[0]), y: Number(raw[1]), z: Number(raw[2]) }, { x: Number(raw[3]), y: Number(raw[4]), z: Number(raw[5]) }];
        }
        const lo = raw.min || raw.low;
        const hi = raw.max || raw.high;
        if (!lo || !hi) return null;
        return [
            { x: Number(lo.x ?? lo[0]), y: Number(lo.y ?? lo[1]), z: Number(lo.z ?? lo[2]) },
            { x: Number(hi.x ?? hi[0]), y: Number(hi.y ?? hi[1]), z: Number(hi.z ?? hi[2]) }
        ];
    }

    function getModelEdges(bridge, model) {
        const fn = bridge.safeGetEdges || bridge._modules?.utils?.safeGetEdges;
        if (typeof fn !== 'function' || !model) return [];
        try { return fn(model) || []; } catch (_) { return []; }
    }

    function sampleEdgeWorldPoints(bridge, item, edge) {
        item.view?.updateWorldMatrix?.(true, false);
        const m = item.view?.matrixWorld?.elements;
        const out = [];
        try {
            if (typeof bridge.getEdgePoints === 'function') {
                const raw = bridge.getEdgePoints(edge, 32, 1);
                if (raw && raw.length >= 3) {
                    for (let i = 0; i + 2 < raw.length; i += 3) {
                        const p = transformPointByMatrix({ x: raw[i], y: raw[i + 1], z: raw[i + 2] }, m);
                        if (isFinitePt(p)) out.push(p);
                    }
                    if (out.length > 0) return out;
                }
            }
        } catch (_) { /* Fallback to direct GetPoint sampling below. */ }
        if (typeof edge?.GetPoint !== 'function') return out;
        for (let i = 0; i <= 16; i++) {
            try {
                const pt = edge.GetPoint(i / 16);
                if (!pt) continue;
                const p = transformPointByMatrix({ x: Number(pt.x), y: Number(pt.y), z: Number(pt.z) }, m);
                if (isFinitePt(p)) out.push(p);
            } catch (_) { /* Skip unsupported parameter samples. */ }
        }
        return out;
    }

    function computeBoxFromPoints(points) {
        if (!points || points.length === 0) return null;
        const min = { x: Infinity, y: Infinity, z: Infinity };
        const max = { x: -Infinity, y: -Infinity, z: -Infinity };
        for (const p of points) {
            min.x = Math.min(min.x, p.x); max.x = Math.max(max.x, p.x);
            min.y = Math.min(min.y, p.y); max.y = Math.max(max.y, p.y);
            min.z = Math.min(min.z, p.z); max.z = Math.max(max.z, p.z);
        }
        return buildAABB(min, max);
    }

    function measureCurveEdgesAABB(bridge, item) {
        const edges = getModelEdges(bridge, item.model);
        if (edges.length === 0) return null;
        const points = [];
        for (const edge of edges) {
            points.push(...sampleEdgeWorldPoints(bridge, item, edge));
        }
        return computeBoxFromPoints(points);
    }

    function measureBodyWorldAABBFromMeshes(view) {
        view.updateWorldMatrix?.(true, true);
        const min = { x: Infinity, y: Infinity, z: Infinity };
        const max = { x: -Infinity, y: -Infinity, z: -Infinity };
        let count = 0;
        const visit = (node) => {
            if (!node) return;
            const pos = node.geometry?.attributes?.position;
            if (pos && pos.count > 0 && typeof pos.getX === 'function') {
                const el = node.matrixWorld?.elements;
                for (let i = 0; i < pos.count; i++) {
                    const p = transformPointByMatrix({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) }, el);
                    if (!isFinitePt(p)) continue;
                    min.x = Math.min(min.x, p.x); max.x = Math.max(max.x, p.x);
                    min.y = Math.min(min.y, p.y); max.y = Math.max(max.y, p.y);
                    min.z = Math.min(min.z, p.z); max.z = Math.max(max.z, p.z);
                    count++;
                }
            }
            if (Array.isArray(node.children)) node.children.forEach(visit);
        };
        visit(view);
        return count > 0 ? buildAABB(min, max) : null;
    }

    function measureBodyAABB(bridge, item) {
        try {
            const raw = typeof item.model?.FindBox === 'function' ? item.model.FindBox()
                : (typeof item.model?.GetBox === 'function' ? item.model.GetBox() : null);
            const bounds = extractRawBoxBounds(raw);
            if (bounds) {
                item.view?.updateWorldMatrix?.(true, false);
                const m = item.view?.matrixWorld?.elements;
                const [lo, hi] = bounds;
                const corners = [];
                for (const x of [lo.x, hi.x]) for (const y of [lo.y, hi.y]) for (const z of [lo.z, hi.z]) {
                    corners.push(transformPointByMatrix({ x, y, z }, m));
                }
                const box = computeBoxFromPoints(corners);
                if (box) return box;
            }
        } catch (e) {
            log('FindBox fallback:', e?.message);
        }
        return measureCurveEdgesAABB(bridge, item) || measureBodyWorldAABBFromMeshes(item.view);
    }

    /**
     * Measures the exact Parasolid center of mass in world space.
     * Supports solids, sheets, and splines/curves (falls back to combined edge mass, then curve/AABB center).
     */
    async function measureBodyCenter(bridge, item) {
        item.view?.updateWorldMatrix?.(true, false);
        const m = item.view?.matrixWorld?.elements;
        try {
            const mass = await bridge.evalMass([item.model.Id()]);
            if (isFinitePt(mass?.centroid)) return transformPointByMatrix(mass.centroid, m);
        } catch (_) { /* Curves/wires may reject body-level mass evaluation. */ }

        const edges = getModelEdges(bridge, item.model);
        if (edges.length > 0) {
            try {
                const edgeMass = await bridge.evalMass(edges.map(e => e.Id()));
                if (isFinitePt(edgeMass?.centroid)) return transformPointByMatrix(edgeMass.centroid, m);
            } catch (_) { /* Fallback to sampled curve AABB center below. */ }
        }

        const box = measureBodyAABB(bridge, item);
        return box ? box.center : null;
    }

    function parseDirectionAnchor(bridge, rawId, item) {
        const text = String(rawId || '');
        const subMatch = text.match(/^\d+:(\d+)([fe])(\d+)$/i);
        if (subMatch) {
            return {
                id: text,
                bodyId: Number(subMatch[1]),
                kind: subMatch[2].toLowerCase() === 'f' ? 'face' : 'edge',
                entityId: Number(subMatch[3])
            };
        }
        const wholeMatch = text.match(/^([367]):(\d+)$/);
        if (!wholeMatch) return null;
        const bodyId = Number(wholeMatch[2]);
        const targetItem = item || bridge.lookupItem(bodyId);
        const edges = targetItem ? getModelEdges(bridge, targetItem.model) : [];
        if (edges.length === 0) return null;
        return { id: `0:${bodyId}e${edges[0].Id()}`, bodyId, kind: 'edge', entityId: edges[0].Id() };
    }

    async function extractAnchorDirection(bridge, item, anchorId, kind) {
        if (typeof bridge.getGeometryDetails !== 'function') return null;
        const details = await bridge.getGeometryDetails(anchorId);
        const rawDir = kind === 'face' ? details?.normal : details?.tangent;
        if (!isFinitePt(rawDir)) return null;
        item.view?.updateWorldMatrix?.(true, false);
        return transformDirByMatrix(rawDir, item.view?.matrixWorld, kind === 'face');
    }

    /** Shows a compact non-blocking prompt banner while waiting for viewport selection. */
    function createAlignHud(initialMessage) {
        document.getElementById('macro-align-hud')?.remove();
        const el = document.createElement('div');
        el.id = 'macro-align-hud';
        el.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg><span class="macro-align-hud-text"></span><kbd>Esc</kbd>`;
        const textEl = el.querySelector('.macro-align-hud-text');
        textEl.textContent = initialMessage;
        document.body.appendChild(el);
        return {
            setMessage(msg) { textEl.textContent = msg; },
            dispose() { el.remove(); }
        };
    }

    function waitForBodyPick(bridge, ctx, excludeRefs, message, hud) {
        hud?.setMessage(message);
        showNotification(message, 'info');
        const excluded = new Set((excludeRefs || []).map(bodyRefKey));
        let lastSnapshot = bridge.getSelectedIds().join('|');
        let lastWarnKey = null;

        return new Promise((resolve) => {
            let settled = false;
            const cleanup = () => {
                if (settled) return false;
                settled = true;
                clearInterval(intervalId);
                clearTimeout(timeoutId);
                return true;
            };
            const finish = (value) => { if (cleanup()) resolve(value); };

            const intervalId = setInterval(() => {
                if (ctx.cancelled) return finish(null);
                const ids = bridge.getSelectedIds();
                const snapshot = ids.join('|');
                if (snapshot === lastSnapshot) return;
                lastSnapshot = snapshot;
                const ref = ids.map(id => resolveBodyFromSelectionId(bridge, id)).find(Boolean);
                if (!ref) return;
                const key = bodyRefKey(ref);
                if (excluded.has(key)) {
                    if (lastWarnKey !== key) {
                        lastWarnKey = key;
                        showNotification(t('msg_align_same_body'), 'warning');
                    }
                    return;
                }
                finish(ref);
            }, DIALOG_POLL_MS);

            const timeoutId = setTimeout(() => {
                if (cleanup()) {
                    abortRun(ctx, t('msg_align_pick_timeout'));
                    resolve(null);
                }
            }, ALIGN_PICK_BODY_TIMEOUT_MS);

            onAbort(ctx, () => finish(null));
        });
    }

    function waitForSubgeometryPick(bridge, ctx, targetRef, message, hud) {
        hud?.setMessage(message);
        showNotification(message, 'info');
        let lastSnapshot = bridge.getSelectedIds().join('|');
        let lastWrongId = null;

        return new Promise((resolve) => {
            let settled = false;
            const cleanup = () => {
                if (settled) return false;
                settled = true;
                clearInterval(intervalId);
                clearTimeout(timeoutId);
                return true;
            };
            const finish = (value) => { if (cleanup()) resolve(value); };

            const intervalId = setInterval(() => {
                if (ctx.cancelled) return finish(null);
                const ids = bridge.getSelectedIds();
                const snapshot = ids.join('|');
                if (snapshot === lastSnapshot) return;
                lastSnapshot = snapshot;
                const picked = ids.find(id => parseDirectionAnchor(bridge, id));
                if (!picked) return;
                const anchor = parseDirectionAnchor(bridge, picked);
                const owner = bridge.lookupItem(anchor.bodyId);
                const ownerKey = owner?.view ? getBodyNodeKey(bridge, owner.view) : null;
                const matches = targetRef.nodeKey !== null
                    ? ownerKey === targetRef.nodeKey
                    : anchor.bodyId === targetRef.versionId;
                if (!matches) {
                    if (lastWrongId !== picked) {
                        lastWrongId = picked;
                        showNotification(t('msg_align_pick_wrong_body'), 'warning');
                    }
                    return;
                }
                finish(anchor);
            }, DIALOG_POLL_MS);

            const timeoutId = setTimeout(() => {
                if (cleanup()) {
                    abortRun(ctx, t('msg_align_pick_timeout'));
                    resolve(null);
                }
            }, ALIGN_PICK_TIMEOUT_MS);

            onAbort(ctx, () => finish(null));
        });
    }

    async function autoPickBodyDirection(bridge, ctx, item, mode) {
        const utils = bridge._modules?.utils;
        const isFace = mode === 'largest_face';
        const getList = isFace
            ? (bridge.safeGetFaces || utils?.safeGetFaces)
            : (bridge.safeGetEdges || utils?.safeGetEdges);
        if (typeof getList !== 'function') return null;

        const entities = getList(item.model).slice(0, isFace ? ALIGN_MAX_AUTO_FACES : ALIGN_MAX_AUTO_EDGES);
        const prefix = isFace ? '2' : '0';
        const letter = isFace ? 'f' : 'e';
        let bestDir = null;
        let bestMeasure = -1;

        for (const entity of entities) {
            if (ctx.cancelled) return null;
            try {
                const mass = await bridge.evalMass([entity.Id()]);
                const score = Number(mass?.amountSum) || 0;
                if (score <= bestMeasure) continue;
                const anchorId = `${prefix}:${item.versionId}${letter}${entity.Id()}`;
                const dir = await extractAnchorDirection(bridge, item, anchorId, isFace ? 'face' : 'edge');
                if (dir) {
                    bestMeasure = score;
                    bestDir = dir;
                }
            } catch (_) {
                // Individual degenerate faces/edges are skipped so valid siblings can still match.
            }
        }
        return bestDir;
    }

    async function resolveBodyDirection(bridge, ctx, bodyRef, mode, pickMessage, hud) {
        if (mode === 'pick') {
            const anchor = await waitForSubgeometryPick(bridge, ctx, bodyRef, pickMessage, hud);
            if (!anchor || ctx.cancelled) return null;
            const live = findLiveBody(bridge, bodyRef) || bodyRef;
            return extractAnchorDirection(bridge, live, anchor.id, anchor.kind);
        }
        return autoPickBodyDirection(bridge, ctx, bodyRef, mode);
    }

    /** Prompts the user for a scale factor during macro playback. */
    function promptScaleFactor(ctx, defaultValue = '1') {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.className = 'macro-align-scale-overlay';
            overlay.innerHTML = `
                <div class="pcmc-window macro-align-scale-dialog">
                    <h4>${escapeHtml(t('lbl_align_scale_prompt'))}</h4>
                    <p>${escapeHtml(t('msg_align_scale_prompt_desc'))}</p>
                    <input type="text" class="pcmc-input macro-align-prompt-input" value="${escapeHtml(defaultValue)}" />
                    <div class="macro-align-prompt-actions">
                        <button class="pcmc-btn macro-align-prompt-cancel">${escapeHtml(t('lbl_cancel'))}</button>
                        <button class="pcmc-btn pcmc-btn-primary macro-align-prompt-ok">${escapeHtml(t('btn_ok'))}</button>
                    </div>
                </div>`;
            document.body.appendChild(overlay);
            const input = overlay.querySelector('.macro-align-prompt-input');
            let settled = false;
            const close = (val) => {
                if (settled) return;
                settled = true;
                overlay.remove();
                resolve(val);
            };
            const submit = () => {
                const raw = input.value.trim();
                const resolved = resolveValue(ctx, raw);
                const parsed = parseNumber(resolved);
                const value = parsed !== null ? parsed : evaluateMath(resolved);
                if (!Number.isFinite(value) || value <= 1e-9) {
                    showNotification(tf('msg_align_bad_scale', { val: raw }), 'warning');
                    input.focus();
                    input.select();
                    return;
                }
                close(value);
            };
            addInputFocusProtection(input);
            overlay.querySelector('.macro-align-prompt-ok').addEventListener('click', submit);
            overlay.querySelector('.macro-align-prompt-cancel').addEventListener('click', () => {
                abortRun(ctx, t('msg_cancel_user'), 'warning');
                close(null);
            });
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submit(); }
                else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); abortRun(ctx, t('msg_cancel_user'), 'warning'); close(null); }
            });
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) { abortRun(ctx, t('msg_cancel_user'), 'warning'); close(null); }
            });
            onAbort(ctx, () => close(null));
            setTimeout(() => { input.focus(); input.select(); }, 20);
        });
    }

    /**
     * Runs a native Plasticity transform command through the undo executor without opening its dialog.
     */
    async function executeNativeTransform(bridge, ctorCandidates, unwrapFactory, configureFactory) {
        const editor = bridge._editor;
        const ctorName = ctorCandidates.find(name => typeof editor.commands?.[name] === 'function');
        if (!ctorName) return { ok: false, error: `missing command: ${ctorCandidates.join('/')}` };
        const Ctor = editor.commands[ctorName];
        const command = new Ctor(editor);
        command.remember = false;
        const outcome = { ok: false, error: null };

        command.execute = async function () {
            if (typeof this.make !== 'function' || typeof this.register !== 'function') {
                throw new Error(`${ctorName} does not support direct factory execution`);
            }
            const created = await this.make();
            const factory = unwrapFactory(created, this);
            if (!factory || typeof factory.update !== 'function' || typeof factory.commit !== 'function') {
                log(`${ctorName} incompatible factory keys:`, Object.keys(created || {}));
                throw new Error(`${ctorName} returned an incompatible factory`);
            }
            if (!Array.from(this.resources || []).includes(factory)) this.register(factory);
            configureFactory(factory, this);
            if (typeof this.factoryChanged === 'function') this.factoryChanged();
            await factory.update();
            await factory.commit();
            outcome.ok = true;
        };

        try {
            await editor.executor.exec(command);
            return outcome;
        } catch (e) {
            return { ok: false, error: e?.message || String(e) };
        }
    }

    function applyAlignMove(bridge, bodyRef, delta) {
        if (vecLen(delta) < 1e-9) return Promise.resolve({ ok: true });
        return executeNativeTransform(
            bridge,
            ['MoveItemCommand'],
            (created) => created?.move,
            (factory) => {
                if (typeof factory.move?.set !== 'function' || typeof factory.quaternion?.identity !== 'function') {
                    throw new Error('Move factory missing move.set / quaternion.identity');
                }
                factory.items = [bodyRef.view];
                factory.quaternion.identity();
                factory.move.set(delta.x, delta.y, delta.z);
            }
        );
    }

    function applyAlignRotate(bridge, bodyRef, quat, pivot) {
        if (Math.abs(quat.w) > 1 - 1e-12) return Promise.resolve({ ok: true });
        return executeNativeTransform(
            bridge,
            ['MoveItemCommand'],
            (created) => created?.move,
            (factory) => {
                if (typeof factory.pivot?.set !== 'function' || typeof factory.setRotation !== 'function') {
                    throw new Error('Move factory missing pivot.set / setRotation');
                }
                factory.items = [bodyRef.view];
                factory.quaternion.identity();
                factory.pivot.set(pivot.x, pivot.y, pivot.z);
                const len = Math.hypot(quat.x, quat.y, quat.z);
                const axis = factory.pivot.clone().set(quat.x / len, quat.y / len, quat.z / len);
                const angle = 2 * Math.atan2(len, quat.w);
                factory.setRotation(axis, angle);
                factory.mode = 'rotate';
                factory.move.set(0, 0, 0);
            }
        );
    }

    function unwrapScaleFactory(created) {
        if (!created) return null;
        return created.scale || created.factory || (typeof created.commit === 'function' ? created : null);
    }

    function applyAlignScale(bridge, bodyRef, factor, pivot) {
        if (Math.abs(factor - 1) < 1e-6) return Promise.resolve({ ok: true });
        return executeNativeTransform(
            bridge,
            ['ScaleItemCommand', 'ScaleCommand'],
            unwrapScaleFactory,
            (factory) => {
                factory.items = [bodyRef.view];
                if (typeof factory.pivot?.set === 'function') factory.pivot.set(pivot.x, pivot.y, pivot.z);
                if (typeof factory.scale?.set === 'function') factory.scale.set(factor, factor, factor);
                else if ('scale' in factory) factory.scale = factor;
                else if (typeof factory.setScale === 'function') factory.setScale(factor);
                else throw new Error('Scale factory missing scale setter');
            }
        );
    }

    async function runAlignScaleStep(bridge, ctx, sourceRef, current, targetData, opts) {
        const factor = (opts.scaleMode === 'ask' || opts.scaleMode === 'manual')
            ? opts.manualScale
            : computeFitScaleFactor(measureBodyAABB(bridge, current), targetData.box, opts.scaleMode);
        if (!Number.isFinite(factor) || factor <= 1e-9) {
            abortRun(ctx, t('msg_align_no_bounds'));
            return null;
        }
        const pivot = await measureBodyCenter(bridge, current);
        if (!pivot) { abortRun(ctx, t('msg_align_no_bounds')); return null; }
        selectBodies(bridge, [current]);
        const res = await applyAlignScale(bridge, current, factor, pivot);
        if (!res.ok) { abortRun(ctx, `${t('msg_align_scale_unavailable')} (${res.error})`); return null; }
        return findLiveBody(bridge, sourceRef) || current;
    }

    async function runAlignRotateStep(bridge, ctx, sourceRef, current, sourceDir, targetDir, opts) {
        const quat = computeAlignQuaternion(sourceDir, targetDir, opts.rotAxis, opts.rotFlip);
        if (!quat) { abortRun(ctx, t('msg_align_axis_parallel')); return null; }
        const pivot = await measureBodyCenter(bridge, current);
        if (!pivot) { abortRun(ctx, t('msg_align_no_bounds')); return null; }
        selectBodies(bridge, [current]);
        const res = await applyAlignRotate(bridge, current, quat, pivot);
        if (!res.ok) { abortRun(ctx, `${t('msg_align_move_unavailable')} (${res.error})`); return null; }
        return findLiveBody(bridge, sourceRef) || current;
    }

    async function runAlignMoveStep(bridge, ctx, current, targetCenter) {
        const srcCenter = await measureBodyCenter(bridge, current);
        if (!srcCenter) { abortRun(ctx, t('msg_align_no_bounds')); return false; }
        selectBodies(bridge, [current]);
        const res = await applyAlignMove(bridge, current, vecSub(targetCenter, srcCenter));
        if (!res.ok) { abortRun(ctx, `${t('msg_align_move_unavailable')} (${res.error})`); return false; }
        return true;
    }

    function readAlignOptions(action) {
        const scaleMode = action.scaleMode === 'manual' ? 'manual'
            : (ALIGN_SCALE_MODES.includes(action.scaleMode) ? action.scaleMode : 'ask');
        return {
            usePos: action.position !== false,
            useRot: !!action.rotation,
            rotSource: ALIGN_ROT_SOURCES.includes(action.rotSource) ? action.rotSource : 'pick',
            rotAxis: ALIGN_ROT_AXES.includes(action.rotAxis) ? action.rotAxis : 'xyz',
            rotFlip: !!action.rotFlip,
            useScale: !!action.scale,
            scaleMode,
            manualScale: 1
        };
    }

    async function alignSingleSource(bridge, ctx, sourceRef, targetData, opts, index, hud) {
        let current = findLiveBody(bridge, sourceRef);
        if (!current) return false;
        let sourceDir = null;

        if (opts.useRot) {
            sourceDir = await resolveBodyDirection(bridge, ctx, current, opts.rotSource, tf('msg_align_pick_source', { n: index + 1 }), hud);
            if (ctx.cancelled) return false;
            if (!sourceDir) { abortRun(ctx, t('msg_align_no_dir')); return false; }
            current = findLiveBody(bridge, sourceRef) || current;
        }
        if (opts.useScale) {
            current = await runAlignScaleStep(bridge, ctx, sourceRef, current, targetData, opts);
            if (!current || ctx.cancelled) return false;
        }
        if (opts.useRot) {
            current = await runAlignRotateStep(bridge, ctx, sourceRef, current, sourceDir, targetData.dir, opts);
            if (!current || ctx.cancelled) return false;
        }
        if (opts.usePos) {
            const moved = await runAlignMoveStep(bridge, ctx, current, targetData.center);
            if (!moved || ctx.cancelled) return false;
        }
        return true;
    }

    /**
     * Executes the interactive `align_to_object` step:
     * takes the selected object(s) as source (or asks to pick one), asks where to move it
     * (solid, sheet, or spline/curve), and optionally prompts for rotation and scale.
     */
    async function runAlignToObject(action, ctx) {
        const bridge = getAlignBridge();
        if (!bridge) { abortRun(ctx, t('msg_dep_editor')); return; }
        const opts = readAlignOptions(action);
        if (!opts.usePos && !opts.useRot && !opts.useScale) {
            showNotification(t('msg_align_no_transform'), 'warning');
            return;
        }

        let hud = null;
        try {
            let sourceRefs = collectAlignBodies(bridge);
            if (sourceRefs.length === 0) {
                hud = createAlignHud(t('msg_align_pick_initial'));
                const pickedSource = await waitForBodyPick(bridge, ctx, [], t('msg_align_pick_initial'), hud);
                if (!pickedSource || ctx.cancelled) return;
                sourceRefs = [pickedSource];
            } else {
                hud = createAlignHud(t('msg_align_pick_target_body'));
            }

            const targetRef = await waitForBodyPick(bridge, ctx, sourceRefs, t('msg_align_pick_target_body'), hud);
            if (!targetRef || ctx.cancelled) return;

            const targetCenter = await measureBodyCenter(bridge, targetRef);
            if (!targetCenter) { abortRun(ctx, t('msg_align_no_bounds')); return; }
            const targetBox = (opts.useScale && (opts.scaleMode === 'fit_bbox' || opts.scaleMode === 'match_max'))
                ? measureBodyAABB(bridge, targetRef) : null;
            if (opts.useScale && (opts.scaleMode === 'fit_bbox' || opts.scaleMode === 'match_max') && !targetBox) {
                abortRun(ctx, t('msg_align_no_bounds'));
                return;
            }

            let targetDir = null;
            if (opts.useRot) {
                targetDir = await resolveBodyDirection(bridge, ctx, targetRef, opts.rotSource, t('msg_align_pick_target'), hud);
                if (ctx.cancelled) return;
                if (!targetDir) { abortRun(ctx, t('msg_align_no_dir')); return; }
            }

            if (opts.useScale && opts.scaleMode === 'ask') {
                hud.dispose();
                hud = null;
                opts.manualScale = await promptScaleFactor(ctx, '1');
                if (!opts.manualScale || ctx.cancelled) return;
            } else if (opts.useScale && opts.scaleMode === 'manual') {
                opts.manualScale = resolveManualScale(action, ctx);
                if (!Number.isFinite(opts.manualScale) || opts.manualScale <= 1e-9) {
                    abortRun(ctx, tf('msg_align_bad_scale', { val: action.scaleValue }));
                    return;
                }
            }

            const targetData = { center: targetCenter, box: targetBox, dir: targetDir };
            let alignedCount = 0;
            for (let i = 0; i < sourceRefs.length && !ctx.cancelled; i++) {
                const ok = await alignSingleSource(bridge, ctx, sourceRefs[i], targetData, opts, i, hud);
                if (!ok || ctx.cancelled) return;
                alignedCount++;
            }

            const liveMoved = sourceRefs.map(ref => findLiveBody(bridge, ref)).filter(Boolean);
            selectBodies(bridge, liveMoved);
            showNotification(tf('msg_align_done', { count: alignedCount }), 'success');
        } finally {
            hud?.dispose();
        }
    }

    async function runLoop(action, ctx, actions, index) {
        const { end } = findBlockEnd(actions, index, 'loop_start', 'loop_end');
        if (end === -1) {
            abortRun(ctx, t('msg_loop_end_err'));
            return undefined;
        }
        const count = clamp(parseInt(resolveValue(ctx, action.count), 10) || 0, 0, MAX_LOOP_ITERATIONS);
        const body = actions.slice(index + 1, end);
        showNotification(tf('msg_loop_start_count', { count }), 'info');

        for (let iteration = 0; iteration < count && !ctx.cancelled; iteration++) {
            log(`Loop iteration ${iteration + 1} / ${count}`);
            await runBlock(body, ctx);
            // Yield to the event loop so that Escape and the Stop button work even for an empty loop body.
            await sleep(ctx, 0);
        }
        return end;
    }

    async function runIf(action, ctx, actions, index) {
        const { end, elseIndex } = findBlockEnd(actions, index, 'if_start', 'if_end');
        if (end === -1) {
            abortRun(ctx, t('msg_if_end_err'));
            return undefined;
        }
        const isMet = evaluateCondition(action, ctx);
        const thenEnd = elseIndex !== -1 ? elseIndex : end;
        const branch = isMet ? actions.slice(index + 1, thenEnd) : (elseIndex !== -1 ? actions.slice(elseIndex + 1, end) : []);
        if (branch.length > 0) await runBlock(branch, ctx);
        return end;
    }

    function evaluateCondition(action, ctx) {
        const mode = action.conditionMode || 'value';
        if (mode === 'selection') return evaluateSelectionCondition(action);
        if (mode === 'modifier') return evaluateModifierCondition(action);
        const left = resolveValue(ctx, action.left);
        const right = resolveValue(ctx, action.right);
        const result = compareValues(left, action.operator || '==', right);
        log(`IF (${left} ${action.operator} ${right}) -> ${result}`);
        return result;
    }

    function evaluateSelectionCondition(action) {
        const target = action.targetType || 'edge';
        const current = getCurrentSelectionType();
        const isMatch = target === 'subgeometry' ? (current === 'edge' || current === 'face') : current === target;
        const result = (action.selOperator || 'is') === 'is' ? isMatch : !isMatch;
        log(`IF selection (current='${current}', target='${target}') -> ${result}`);
        return result;
    }

    function evaluateModifierCondition(action) {
        const current = getActiveModifierCombination(currentModifierState);
        const isMatch = current === (action.modTarget || 'none');
        const result = (action.modOperator || 'is') === 'is' ? isMatch : !isMatch;
        log(`IF modifier (current='${current}', target='${action.modTarget || 'none'}') -> ${result}`);
        return result;
    }

    function getCurrentSelectionType() {
        const similar = getSelectSimilarApi();
        if (similar && typeof similar.getCurrentSelectionType === 'function') return similar.getCurrentSelectionType();
        const bridge = window.PCMC_Editor;
        if (!bridge || typeof bridge.getSelected !== 'function') return 'nothing';
        const sel = bridge.getSelected() || {};
        const has = (key) => Array.isArray(sel[key]) && sel[key].length > 0;
        if (has('edges')) return 'edge';
        if (has('faces')) return 'face';
        if (has('solids')) return 'solid';
        if (has('sheets')) return 'sheet';
        if (has('curves') || has('wires')) return 'curve';
        return 'nothing';
    }

    async function simulateKey(hotkeyString) {
        // The user may have moved the cursor onto a panel in the middle of the macro.
        aimKeysAtViewport();
        if (!hotkeyString || typeof hotkeyString !== 'string') return;

        const upperHotKey = hotkeyString.toUpperCase();
        let parts;
        let mainKey;

        if (upperHotKey === '+') {
            parts = [];
            mainKey = '+';
        } else if (upperHotKey.endsWith('++')) {
            parts = upperHotKey.slice(0, -2).split('+');
            mainKey = '+';
        } else {
            parts = upperHotKey.split('+');
            mainKey = parts.pop();
        }

        let key = mainKey;
        let code = `Key${mainKey}`;
        let keyCode = 0;

        const specialKeys = {
            'ENTER': { key: 'Enter', code: 'Enter', keyCode: 13 },
            'RETURN': { key: 'Enter', code: 'Enter', keyCode: 13 },
            'ESC': { key: 'Escape', code: 'Escape', keyCode: 27 },
            'ESCAPE': { key: 'Escape', code: 'Escape', keyCode: 27 },
            'TAB': { key: 'Tab', code: 'Tab', keyCode: 9 },
            'SPACE': { key: ' ', code: 'Space', keyCode: 32 },
            ' ': { key: ' ', code: 'Space', keyCode: 32 },
            'BACKSPACE': { key: 'Backspace', code: 'Backspace', keyCode: 8 },
            'DELETE': { key: 'Delete', code: 'Delete', keyCode: 46 },
            'DEL': { key: 'Delete', code: 'Delete', keyCode: 46 },
            'INS': { key: 'Insert', code: 'Insert', keyCode: 45 },
            'INSERT': { key: 'Insert', code: 'Insert', keyCode: 45 },
            'UP': { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
            'ARROWUP': { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
            'DOWN': { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
            'ARROWDOWN': { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
            'LEFT': { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
            'ARROWLEFT': { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
            'RIGHT': { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
            'ARROWRIGHT': { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
            'HOME': { key: 'Home', code: 'Home', keyCode: 36 },
            'END': { key: 'End', code: 'End', keyCode: 35 },
            'PAGEUP': { key: 'PageUp', code: 'PageUp', keyCode: 33 },
            'PAGEDOWN': { key: 'PageDown', code: 'PageDown', keyCode: 34 },
            'CTRL': { key: 'Control', code: 'ControlLeft', keyCode: 17 },
            'SHIFT': { key: 'Shift', code: 'ShiftLeft', keyCode: 16 },
            'ALT': { key: 'Alt', code: 'AltLeft', keyCode: 18 },
            'PLUS': { key: '+', code: 'NumpadAdd', keyCode: 107 },
            '+': { key: '+', code: 'NumpadAdd', keyCode: 107 },
            'MINUS': { key: '-', code: 'Minus', keyCode: 189 },
            '-': { key: '-', code: 'Minus', keyCode: 189 },
        };

        if (specialKeys[mainKey]) {
            key = specialKeys[mainKey].key;
            code = specialKeys[mainKey].code;
            keyCode = specialKeys[mainKey].keyCode;
        } else if (/^[0-9]$/.test(mainKey)) {
            code = `Digit${mainKey}`;
            keyCode = 48 + parseInt(mainKey);
        } else if (/^F[1-9][0-2]?$/.test(mainKey)) {
            code = mainKey;
            key = mainKey;
            keyCode = 111 + parseInt(mainKey.substring(1));
        } else if (/^[A-Z]$/.test(mainKey)) {
            keyCode = mainKey.charCodeAt(0);
        }

        const options = { 
            key: key, 
            bubbles: true, 
            cancelable: true, 
            code: code, 
            keyCode: keyCode, 
            which: keyCode,
            composed: true, 
            view: window 
        };

        parts.forEach(part => { 
            if (part === 'SHIFT') options.shiftKey = true;
            if (part === 'CTRL') options.ctrlKey = true;
            if (part === 'ALT') options.altKey = true;
        });

        const target = document.activeElement || document.body;

        const dispatch = (type) => {
            const event = new KeyboardEvent(type, options);
            if (keyCode > 0) {
                Object.defineProperty(event, 'keyCode', { get: () => keyCode });
                Object.defineProperty(event, 'which', { get: () => keyCode });
            }
            target.dispatchEvent(event);
        };

        dispatch('keydown');
        
        // Trigger keypress for Enter to ensure form submission/confirmation
        if (key === 'Enter') {
             dispatch('keypress');
        }

        await new Promise(resolve => setTimeout(resolve, 50));
        dispatch('keyup');
    }

    // English -> Russian labels of common Plasticity dialog parameters, so a macro recorded in one
    // UI language keeps working in the other.
    const LABEL_TRANSLATIONS = {
        "shape": ["форма"],
        "orientation": ["ориентация"],
        "pivot": ["точка опоры", "опорная точка", "пивот"],
        "grow mode": ["режим роста"],
        "step": ["шаг"],
        "gap fill": ["заполнение зазоров"],
        "operation": ["операция"],
        "target material": ["целевой материал"],
        "tool material": ["инструментальный материал"],
        "direction": ["направление"],
        "continuity": ["непрерывность"],
        "method": ["метод"],
        "complete": ["завершить"],
        "depth": ["глубина"],
        "display side": ["сторона отображения"],
        "mode": ["режим"],
        "radius": ["радиус"],
        "height": ["высота"],
        "width": ["ширина"],
        "length": ["длина"],
        "distance": ["дистанция", "расстояние"],
        "tension": ["натяжение"],
        "vertex count": ["количество вершин", "число вершин"],
        "diameter": ["диаметр"],
        "thickness": ["толщина"],
        "scale": ["масштаб"],
        "distance 1": ["дистанция 1", "расстояние 1"],
        "distance 2": ["дистанция 2", "расстояние 2"],
        "angle": ["угол"],
        "twist": ["скручивание"],
        "count": ["количество"],
        "param": ["параметр"],
        "angle adjacent": ["смежный угол"],
        "number 1": ["число 1"],
        "number 2": ["число 2"],
        "parameter": ["параметр"],
        "tension g1": ["натяжение g1"],
        "tension g2": ["натяжение g2"],
        "roughness": ["шероховатость"],
        "metalness": ["металличность"],
        "opacity": ["непрозрачность"],
        "clearcoat": ["лак"],
        "clearcoat roughness": ["sheer roughness лака", "шероховатость лака"],
        "sheen": ["блеск"],
        "sheen roughness": ["шероховатость блеска"],
        "specular intensity": ["интенсивность отражения"],
        "iridescence": ["иризация"],
        "iridescence ior": ["ior иризации"],
        "transmission": ["пропускание"],
        "density": ["плотность"],
        "turns": ["витки"],
        "angle or pitch": ["угол или шаг"]
    };

    function matchLabel(domLabel, controlLabel) {
        if (!domLabel || !controlLabel) return false;
        const d = String(domLabel).toLowerCase().trim();
        const c = String(controlLabel).toLowerCase().trim();
        if (d === c) return true;
        if (LABEL_TRANSLATIONS[c] && LABEL_TRANSLATIONS[c].includes(d)) return true;
        return Object.entries(LABEL_TRANSLATIONS).some(([eng, rusList]) =>
            rusList.includes(c) && (d === eng || rusList.includes(d)));
    }

    // ══════════════════════════════════════════════════════════════
    // COMMAND DIALOG ACCESS
    // ══════════════════════════════════════════════════════════════

    /**
     * Finds the open dialog of a command by its custom element tag (`FILLET-DIALOG`).
     * An exact tag match wins over a prefix match, so FILLET never picks a FILLET-SHELL dialog.
     * @param {string} commandName
     * @returns {Element|null}
     */
    function findCommandDialog(commandName) {
        const key = commandKey(commandName);
        if (!key) return null;
        const keys = COMMAND_ALIASES[key] ? [key, COMMAND_ALIASES[key]] : [key];
        const scopes = [document.querySelector('command-log'), document.body].filter(Boolean);
        for (const scope of scopes) {
            const dialogs = Array.from(scope.getElementsByTagName('*')).filter(el => el.tagName.endsWith('-DIALOG'));
            const found = dialogs.find(el => keys.includes(commandKey(el.tagName)))
                || dialogs.find(el => keys.some(k => commandKey(el.tagName).startsWith(k)));
            if (found) return found;
        }
        return null;
    }

    /**
     * Polls until the dialog of a command is open.
     * @param {object} ctx Run context.
     * @param {string} commandName
     * @param {number} timeout Milliseconds.
     * @returns {Promise<boolean>} false on timeout or when the run was stopped.
     */
    async function waitForDialog(ctx, commandName, timeout) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout && !ctx.cancelled) {
            if (findCommandDialog(commandName)) {
                // Give the dialog a moment to render its controls.
                await sleep(ctx, DIALOG_POLL_MS);
                return !ctx.cancelled;
            }
            await sleep(ctx, DIALOG_POLL_MS);
        }
        return false;
    }

    const labelSpans = (dialogEl, label) => Array.from(dialogEl.querySelectorAll('span > span')).filter(span => matchLabel(span.textContent, label));
    const groupOfLabel = (span) => {
        const column = span ? span.closest('.flex.flex-col') : null;
        return column ? column.querySelector(BUTTON_GROUP_SELECTOR) : null;
    };
    const isTrue = (value) => String(value).toLowerCase() === 'true';

    function findInputByLabel(dialogEl, label, index) {
        const counts = {};
        for (const inputEl of dialogEl.querySelectorAll('input[type="text"]:not([disabled])')) {
            const column = inputEl.closest('.flex.flex-col');
            const labelEl = column ? column.querySelector('span:first-child span:first-child') : null;
            const current = labelEl ? labelEl.textContent.trim() : '';
            const currentIndex = counts[current] || 0;
            if (matchLabel(current, label) && currentIndex === index) return inputEl;
            counts[current] = currentIndex + 1;
        }
        return null;
    }

    function findToggleButton(dialogEl, label) {
        const span = labelSpans(dialogEl, label)[0];
        const container = span ? span.closest('.flex.flex-col, .flex.flex-row') : null;
        return container ? container.querySelector('button[data-state]') : null;
    }

    const findCheckbox = (dialogEl, name) => dialogEl.querySelector(`input[name="${cssEscape(name)}"][type="checkbox"]`);

    function setInputParam(dialogEl, label, index, value) {
        const inputEl = findInputByLabel(dialogEl, label, index);
        if (!inputEl) return false;
        inputEl.value = value;
        inputEl.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
        setTimeout(() => inputEl.dispatchEvent(new Event('blur', { bubbles: true })), 0);
        return true;
    }

    function setButtonGroupParam(dialogEl, label, index, value) {
        if (value === null || value === undefined) return false;
        const selector = `button[value="${cssEscape(value)}"]`;
        const spans = labelSpans(dialogEl, label);
        // Order: the labelled group, other groups with the same label (the index may have shifted),
        // then any group of the dialog that has such a value.
        const candidates = [groupOfLabel(spans[index]), ...spans.map(groupOfLabel), ...dialogEl.querySelectorAll(BUTTON_GROUP_SELECTOR)];
        const group = candidates.find(candidate => candidate && candidate.querySelector(selector));
        if (!group) return false;
        const active = group.querySelector(ACTIVE_BUTTON_SELECTOR);
        if (!active || active.value !== String(value)) group.querySelector(selector).click();
        return true;
    }

    function setCheckboxParam(dialogEl, label, index, value) {
        const checkboxEl = findCheckbox(dialogEl, label);
        if (!checkboxEl) return false;
        if (checkboxEl.checked !== isTrue(value)) checkboxEl.click();
        return true;
    }

    function setToggleParam(dialogEl, label, index, value) {
        const buttonEl = findToggleButton(dialogEl, label);
        if (!buttonEl) return false;
        if ((buttonEl.getAttribute('data-state') === 'active') !== isTrue(value)) buttonEl.click();
        return true;
    }

    /**
     * Sets a parameter of an open command dialog.
     * @param {string} commandName
     * @param {string} paramType input | button-group | checkbox | toggle-button.
     * @param {string} paramLabel
     * @param {number} [paramIndex] Position among controls with the same label.
     * @param {*} paramValue
     * @returns {boolean} true when the control was found.
     */
    function setCommandParameter(commandName, paramType, paramLabel, paramIndex, paramValue) {
        const dialogEl = findCommandDialog(commandName);
        if (!dialogEl) {
            console.warn(`${LOG_PREFIX} Dialog for "${commandName}" not found.`);
            return false;
        }
        const setter = PARAM_SETTERS[paramType];
        const isApplied = setter ? setter(dialogEl, paramLabel, paramIndex || 0, paramValue) : false;
        if (!isApplied) console.warn(`${LOG_PREFIX} Parameter not found: ${commandName} > ${paramLabel} [${paramType}]`);
        return isApplied;
    }

    function getInputParam(dialogEl, label, index) {
        const inputEl = findInputByLabel(dialogEl, label, index);
        return inputEl ? inputEl.value : '';
    }

    function getButtonGroupParam(dialogEl, label, index) {
        const group = groupOfLabel(labelSpans(dialogEl, label)[index]);
        const active = group ? group.querySelector(ACTIVE_BUTTON_SELECTOR) : null;
        return active ? active.value : '';
    }

    function getCheckboxParam(dialogEl, label) {
        const checkboxEl = findCheckbox(dialogEl, label);
        return checkboxEl ? String(checkboxEl.checked) : '';
    }

    function getToggleParam(dialogEl, label) {
        const buttonEl = findToggleButton(dialogEl, label);
        return buttonEl ? String(buttonEl.getAttribute('data-state') === 'active') : '';
    }

    /**
     * Reads a parameter of an open command dialog.
     * @param {string} commandName
     * @param {string} paramType input | button-group | checkbox | toggle-button.
     * @param {string} paramLabel
     * @param {number} [paramIndex]
     * @returns {string} Empty string when the dialog or the control is not found.
     */
    function getCommandParameter(commandName, paramType, paramLabel, paramIndex) {
        const dialogEl = findCommandDialog(commandName);
        if (!dialogEl) {
            console.warn(`${LOG_PREFIX} Dialog for "${commandName}" not found.`);
            return '';
        }
        const getter = PARAM_GETTERS[paramType];
        return getter ? getter(dialogEl, paramLabel, paramIndex || 0) : '';
    }

    function waitForMeasureCapture(ctx, timeout) {
        const MEASURE_CONTAINER_SELECTOR = 'div[style*="overflow: hidden"][style*="position: absolute"][style*="pointer-events: none"]';
        const MEASURE_ITEM_SELECTOR = '[draggable="false"][style*="user-select: none"]';

        return new Promise((resolve) => {
            const container = document.querySelector(MEASURE_CONTAINER_SELECTOR);
            if (!container) {
                console.error(`${LOG_PREFIX} Measure container not found.`);
                resolve(null);
                return;
            }

            let off = () => {};
            const finish = (value) => {
                clearTimeout(timeoutId);
                observer.disconnect();
                off();
                resolve(value);
            };
            const readValue = (node) => {
                const match = String(node.value).replace(',', '.').match(/-?\d+(\.\d+)?/);
                return match ? match[0] : '0';
            };
            const observer = new MutationObserver((mutations) => {
                for (const mutation of mutations) {
                    for (const node of mutation.removedNodes) {
                        if (node.nodeType === 1 && node.tagName === 'INPUT' && node.matches(MEASURE_ITEM_SELECTOR)) {
                            finish(readValue(node));
                            return;
                        }
                    }
                }
            });
            const timeoutId = setTimeout(() => {
                log('Measure capture timed out.');
                finish(null);
            }, timeout);
            observer.observe(container, { childList: true, subtree: true });
            off = onAbort(ctx, () => finish(null));
        });
    }

    // ══════════════════════════════════════════════════════════════
    // PRESETS AND PARAMETER CATALOGUE (CommandHub, Persistent Settings)
    // ══════════════════════════════════════════════════════════════

    function readStorage(key) {
        try {
            return api.storage ? api.storage.get(key) : null;
        } catch (error) {
            console.error(`${LOG_PREFIX} Storage read error (${key}):`, error);
            return null;
        }
    }

    /**
     * Returns CommandHub presets of a command, whatever spelling of the command the macro stores
     * ('command:offset-curve', 'OFFSET', 'Offset Curve').
     * @param {string} commandId
     * @returns {Object<string, object>} Preset name -> preset data. Empty object when there are none.
     */
    function findPresetsForCommand(commandId) {
        const all = readStorage(PRESETS_STORAGE_KEY);
        if (!all || typeof all !== 'object') return {};
        const normalize = (text) => String(text).replace(/[-_ :]/g, '').toUpperCase();
        const key = commandKey(commandId);
        const wanted = new Set([normalize(commandId), key, COMMAND_ALIASES[key]].filter(Boolean));
        const storedKey = Object.keys(all).find(k => wanted.has(normalize(k)) || wanted.has(commandKey(k)));
        const presets = storedKey ? all[storedKey] : null;
        return (presets && typeof presets === 'object') ? presets : {};
    }

    function sortedPresetNames(presets) {
        return Object.keys(presets)
            .filter(name => !name.startsWith('_'))
            .sort((a, b) => ((presets[a] && presets[a]._ts) || 0) - ((presets[b] && presets[b]._ts) || 0));
    }

    function toParamCatalogue(data) {
        const catalogue = {};
        if (!data || typeof data !== 'object') return catalogue;
        Object.entries(data).forEach(([commandName, entry]) => {
            if (commandName.startsWith('__') || !entry || typeof entry !== 'object') return;
            // `controls` is the last real state of the dialog. `allControls` (v2) accumulates controls
            // over time and may hold entries of other dialogs, so it is only a fallback.
            const hasControls = Array.isArray(entry.controls) && entry.controls.length > 0;
            const controls = hasControls ? entry.controls : entry.allControls;
            catalogue[commandName] = { controls: Array.isArray(controls) ? controls : [] };
        });
        return catalogue;
    }

    function loadPersistentSettings() {
        const sources = PARAM_STORAGE_KEYS.map(readStorage);
        try {
            sources.push(JSON.parse(localStorage.getItem(PARAM_LEGACY_LS_KEY) || '{}'));
        } catch (error) {
            console.error(`${LOG_PREFIX} Legacy settings read error:`, error);
        }
        const catalogues = sources.map(toParamCatalogue);
        state.persistentSettings = catalogues.find(catalogue => Object.keys(catalogue).length > 0) || {};
    }

    function appendEmptyHint(listEl) {
        const li = document.createElement('li');
        li.className = 'saved-macro-empty';
        li.textContent = t('msg_no_param_source');
        listEl.appendChild(li);
    }

    /**
     * Asks the user which preset to use for a command step marked "Select at runtime".
     * @param {object} ctx Run context (the dialog closes when the run is stopped).
     * @param {string} commandId
     * @param {string[]} presetNames
     * @returns {Promise<string|null>} Preset name, '' for no preset, null when cancelled.
     */
    function showRuntimePresetSelector(ctx, commandId, presetNames) {
        return new Promise((resolve) => {
            const container = document.createElement('div');
            container.id = 'macros-runtime-preset-selector';
            container.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.15);
                z-index: 100200;
                display: flex;
                justify-content: center;
                align-items: center;
            `;

            let name = commandId;
            if (commandId.includes(':')) {
                const parts = commandId.split(':');
                name = parts.length > 1 ? parts.slice(1).join('-') : commandId;
            }
            const displayName = name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

            const dialogHtml = `
                <div class="pcmc-window" style="
                    width: 380px;
                    padding: 24px;
                    border: 1px solid rgb(var(--accent-500) / 0.5);
                    box-shadow: 0 20px 50px rgba(0,0,0,0.9), 0 0 15px rgb(var(--accent-500) / 0.2);
                    background: rgb(var(--neutral-900) / 0.95);
                    display: flex;
                    flex-direction: column;
                    gap: 16px;
                    border-radius: 8px;
                ">
                    <div style="display: flex; flex-direction: column; gap: 4px; border-bottom: 1px solid rgb(var(--neutral-700)); padding-bottom: 12px;">
                        <h4 style="margin: 0; font-size: 15px; font-weight: bold; color: #fff;">${t('lbl_select_preset_title') || 'Select Preset'}</h4>
                        <span style="font-size: 12px; color: rgb(var(--neutral-400));">
                            ${(t('msg_prompt_preset_desc') || 'Select a preset for command {cmd}:').replace('{cmd}', `<strong>${escapeHtml(displayName)}</strong>`)}
                        </span>
                    </div>
                    <div id="runtime-presets-list" style="display: flex; flex-direction: column; gap: 8px; max-height: 250px; overflow-y: auto; padding-right: 4px;">
                    </div>
                    <div style="display: flex; gap: 8px; margin-top: 8px; border-top: 1px solid rgb(var(--neutral-800)); padding-top: 12px; justify-content: flex-end;">
                        <button id="runtime-preset-cancel" class="pcmc-btn" style="padding: 6px 14px; font-size: 12px;">${t('lbl_cancel') || 'Cancel'}</button>
                    </div>
                </div>
            `;

            container.innerHTML = dialogHtml;
            document.body.appendChild(container);

            const listEl = container.querySelector('#runtime-presets-list');
            
            const noPresetBtn = document.createElement('button');
            noPresetBtn.className = 'pcmc-btn';
            noPresetBtn.style.cssText = `
                width: 100%;
                padding: 10px 14px;
                text-align: left;
                font-size: 13px;
                display: flex;
                justify-content: space-between;
                align-items: center;
                background: rgb(var(--neutral-800) / 0.4);
                border: 1px solid rgb(var(--neutral-700));
                font-style: italic;
                color: rgb(var(--neutral-300));
            `;
            noPresetBtn.innerHTML = `<span>${t('lbl_no_preset') || '[No Preset]'}</span> <span style="font-size:10px; font-family:monospace; opacity:0.6; padding: 2px 5px; border-radius:3px; background: rgba(255,255,255,0.05);">0</span>`;
            listEl.appendChild(noPresetBtn);

            presetNames.forEach((presetName, idx) => {
                const btn = document.createElement('button');
                btn.className = 'pcmc-btn';
                btn.style.cssText = `
                    width: 100%;
                    padding: 10px 14px;
                    text-align: left;
                    font-size: 13px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    background: rgb(var(--neutral-800) / 0.6);
                    border: 1px solid rgb(var(--neutral-700));
                    color: rgb(var(--neutral-100));
                    font-weight: 500;
                    transition: all 0.15s ease;
                `;
                
                btn.onmouseenter = () => {
                    btn.style.borderColor = 'rgb(var(--accent-500))';
                    btn.style.background = 'rgb(var(--accent-600) / 0.15)';
                    btn.style.boxShadow = '0 0 8px rgb(var(--accent-500) / 0.2)';
                };
                btn.onmouseleave = () => {
                    btn.style.borderColor = 'rgb(var(--neutral-700))';
                    btn.style.background = 'rgb(var(--neutral-800) / 0.6)';
                    btn.style.boxShadow = 'none';
                };

                const shortcutNum = idx + 1;
                const shortcutHtml = shortcutNum <= 9 
                    ? `<span style="font-size:10px; font-family:monospace; opacity:0.8; padding: 2px 6px; border-radius:3px; background: rgb(var(--accent-600) / 0.3); color: rgb(var(--accent-300)); border: 1px solid rgb(var(--accent-500) / 0.3);">${shortcutNum}</span>`
                    : '';
                btn.innerHTML = `<span>${escapeHtml(presetName)}</span> ${shortcutHtml}`;
                listEl.appendChild(btn);
            });

            let isCleanedUp = false;
            let off = () => {};
            const cleanup = (val) => {
                if (isCleanedUp) return;
                isCleanedUp = true;
                off();
                document.removeEventListener('keydown', keyHandler, true);
                container.remove();
                resolve(val);
            };
            off = onAbort(ctx, () => cleanup(null));

            noPresetBtn.onclick = () => cleanup('');
            const presetButtons = listEl.querySelectorAll('button:not(:first-child)');
            presetButtons.forEach((btn, idx) => {
                btn.onclick = () => cleanup(presetNames[idx]);
            });
            container.querySelector('#runtime-preset-cancel').onclick = () => cleanup(null);

            container.onclick = (e) => {
                if (e.target === container) cleanup(null);
            };

            const keyHandler = (e) => {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cleanup(null);
                } else if (e.key === '0') {
                    e.preventDefault();
                    e.stopPropagation();
                    cleanup('');
                } else {
                    const num = parseInt(e.key, 10);
                    if (num >= 1 && num <= 9 && num <= presetNames.length) {
                        e.preventDefault();
                        e.stopPropagation();
                        cleanup(presetNames[num - 1]);
                    }
                }
            };
            document.addEventListener('keydown', keyHandler, true);
        });
    }

    // ══════════════════════════════════════════════════════════════
    // SELECTOR DIALOGS (parameters, commands, variables)
    // ══════════════════════════════════════════════════════════════

    function openSelectorModal() {
        const modal = document.getElementById('macros-param-selector-modal');
        const commandList = modal.querySelector('#macros-param-command-list');
        const paramList = modal.querySelector('#macros-param-list');
        commandList.innerHTML = '';
        paramList.innerHTML = '';
        const searchInput = document.getElementById('macros-param-command-search');
        if (searchInput) searchInput.value = '';
        modal.style.display = 'flex';
        return { modal, commandList, paramList };
    }

    function appendListItem(listEl, text, onClick) {
        const li = document.createElement('li');
        li.textContent = text;
        li.onclick = () => onClick(li);
        listEl.appendChild(li);
        return li;
    }

    function openParamSelector(mode = 'set') {
        const { commandList } = openSelectorModal();
        loadPersistentSettings();
        const commands = Object.keys(state.persistentSettings)
            .filter(name => state.persistentSettings[name].controls.length > 0);
        if (commands.length === 0) {
            appendEmptyHint(commandList);
            return;
        }
        commands.forEach(name => appendListItem(commandList, name, () => showParamsForCommand(name, mode)));
    }

    function uniqueParams(controls) {
        const seen = new Set();
        return controls.map(controlToParam).filter(param => {
            if (!param || !param.label) return false;
            const key = `${param.type}|${param.label}|${param.index}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    function paramToActionData(commandName, param) {
        const data = { command: commandName, paramType: param.type, label: param.label, value: param.value };
        if (param.type === 'input' || param.type === 'button-group') data.index = param.index;
        return data;
    }

    function showParamsForCommand(commandName, mode = 'set') {
        const modal = document.getElementById('macros-param-selector-modal');
        const paramList = modal.querySelector('#macros-param-list');
        paramList.innerHTML = '';

        const params = uniqueParams(state.persistentSettings[commandName].controls);
        const labelCounts = {};
        const countKey = (param) => `${param.type}|${param.label}`;
        params.forEach(param => {
            labelCounts[countKey(param)] = (labelCounts[countKey(param)] || 0) + 1;
        });

        params.forEach(param => {
            const isAmbiguous = labelCounts[countKey(param)] > 1;
            const displayName = isAmbiguous ? `${param.label} [${param.index}]` : param.label;
            appendListItem(paramList, `[${param.type}] ${displayName}`, () => {
                const actionData = paramToActionData(commandName, param);
                if (mode === 'get') addAction('get_param', { ...actionData, targetVar: defaultTargetVariable() });
                else addAction('set_param', actionData);
                modal.style.display = 'none';
            });
        });
    }

    function openWaitForUserSelector() {
        const { modal, commandList } = openSelectorModal();
        loadPersistentSettings();
        const commands = Object.keys(state.persistentSettings);
        if (commands.length === 0) {
            appendEmptyHint(commandList);
            return;
        }
        commands.forEach(name => appendListItem(commandList, name, () => {
            addAction('wait_for_user', { command: name });
            modal.style.display = 'none';
        }));
    }

    /**
     * Collects commands for "+ Command": everything PCMC_Commands knows plus commands that are
     * known only from Persistent Settings (so the list is not empty without the core).
     * @returns {Map<string, string>} Display name -> command id.
     */
    function collectSelectableCommands() {
        const byDisplayName = new Map();
        const toDisplayName = (name) => name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        const commands = window.PCMC_Commands;
        if (commands && typeof commands.getAvailableCommands === 'function') {
            commands.getAvailableCommands().forEach(cmd => {
                // Only one macro runs at a time, so a macro cannot be a step of another macro.
                if (cmd.startsWith('command:macro:')) return;
                const name = cmd.includes(':') ? cmd.split(':').slice(1).join('-') : cmd;
                byDisplayName.set(toDisplayName(name), cmd);
            });
        }
        const knownKeys = new Set(Array.from(byDisplayName.values()).map(commandKey));
        Object.keys(state.persistentSettings).forEach(commandName => {
            if (!knownKeys.has(commandKey(commandName))) byDisplayName.set(toDisplayName(commandName), commandName);
        });
        return byDisplayName;
    }

    function showPresetChoices(paramList, commandId, modal) {
        paramList.innerHTML = '';
        const choose = (preset) => {
            addAction('execute_command', { command: commandId, preset, autoExec: false });
            modal.style.display = 'none';
        };
        appendListItem(paramList, t('lbl_no_preset'), () => choose('')).style.fontStyle = 'italic';
        const promptItem = appendListItem(paramList, t('lbl_prompt_preset'), () => choose(PROMPT_PRESET));
        promptItem.style.fontStyle = 'italic';
        promptItem.style.color = 'rgb(var(--accent-400))';
        sortedPresetNames(findPresetsForCommand(commandId)).forEach(name => appendListItem(paramList, name, () => choose(name)));
    }

    function openCommandSelector() {
        const { modal, commandList, paramList } = openSelectorModal();
        loadPersistentSettings();
        const commands = collectSelectableCommands();
        Array.from(commands.keys()).sort().forEach(displayName => {
            appendListItem(commandList, displayName, (li) => {
                commandList.querySelectorAll('li').forEach(el => el.classList.remove('selected'));
                li.classList.add('selected');
                showPresetChoices(paramList, commands.get(displayName), modal);
            });
        });
    }

    function addCaptureStep(variableName) {
        addAction('capture_measure', { variableName });
        renderVariables();
    }

    /**
     * "+ Capture": a capture needs a target variable. Without variables one is created right away,
     * otherwise the user picks an existing one or a new one.
     */
    function openVariableSelectorForCapture() {
        if (state.variables.length === 0) {
            addCaptureStep(createVariable());
            return;
        }
        const modal = document.getElementById('macros-variable-selector-modal');
        const list = modal.querySelector('#macros-variable-selector-list');
        list.innerHTML = '';
        const choose = (getName) => {
            modal.style.display = 'none';
            addCaptureStep(getName());
        };
        state.variables.forEach(variable => appendListItem(list, tf('lbl_save_to', { var: variable.name }), () => choose(() => variable.name)));
        appendListItem(list, t('lbl_new_variable'), () => choose(createVariable)).style.fontStyle = 'italic';
        modal.style.display = 'flex';
    }

    function startCustomDrag(e, item, index) {
        e.preventDefault();

        state.draggedIndex = index;
        const draggedEl = item;
        const ghostEl = draggedEl.cloneNode(true);
        ghostEl.classList.add('macro-drag-ghost');
        document.body.appendChild(ghostEl);

        draggedEl.classList.add('dragging');

        const rect = draggedEl.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;

        ghostEl.style.left = `${e.clientX - offsetX}px`;
        ghostEl.style.top = `${e.clientY - offsetY}px`;

        const onMouseMove = (moveEvent) => {
            ghostEl.style.left = `${moveEvent.clientX - offsetX}px`;
            ghostEl.style.top = `${moveEvent.clientY - offsetY}px`;

            const allItems = Array.from(actionsList.querySelectorAll('.macro-action-item:not(.dragging)'));
            let newIndex = 0;
            let hasMoved = false;

            for (const item of allItems) {
                const itemRect = item.getBoundingClientRect();
                if (moveEvent.clientY > itemRect.top + itemRect.height / 2) {
                    newIndex++;
                }
            }

            const draggedItemHeight = draggedEl.offsetHeight + 8; 

            allItems.forEach((item, i) => {
                let originalIndex = parseInt(item.dataset.index, 10);
                if (state.draggedIndex < newIndex) {
                    if (originalIndex > state.draggedIndex && originalIndex <= newIndex) {
                        item.style.transform = `translateY(-${draggedItemHeight}px)`;
                    } else {
                        item.style.transform = 'translateY(0)';
                    }
                } else {
                    if (originalIndex < state.draggedIndex && originalIndex >= newIndex) {
                        item.style.transform = `translateY(${draggedItemHeight}px)`;
                    } else {
                        item.style.transform = 'translateY(0)';
                    }
                }
            });
        };

        const onMouseUp = (upEvent) => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);

            ghostEl.remove();
            draggedEl.classList.remove('dragging');

            actionsList.querySelectorAll('.macro-action-item').forEach(el => el.style.transform = 'translateY(0)');

            const allItems = Array.from(actionsList.querySelectorAll('.macro-action-item:not(.dragging)'));
            let newIndex = 0;
            for (const item of allItems) {
                const itemRect = item.getBoundingClientRect();
                if (upEvent.clientY > itemRect.top + itemRect.height / 2) newIndex++;
            }

            const draggedAction = state.actions.splice(state.draggedIndex, 1)[0];
            state.actions.splice(newIndex, 0, draggedAction);
            pushHistory();
            renderActions();
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp, { once: true });
    }

    function exportMacros() {
        try {
            const dataStr = JSON.stringify(state.savedMacros.map(({ isEditing, ...macro }) => macro), null, 2);
            const blob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `plasticity_macros_${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showNotification(t('msg_export_ok'), 'success');
        } catch (e) {
            console.error(`${LOG_PREFIX} Export error:`, e);
            showNotification(t('msg_export_err'), 'error');
        }
    }

    function uniqueMacroId() {
        let id = Date.now();
        while (state.savedMacros.some(m => m.id === id)) id++;
        return id;
    }

    /**
     * Merges one imported record into the saved list: same id replaces, otherwise appends.
     * A hotkey already used by another macro is dropped, so two macros never share one.
     * @param {object} macro Sanitized macro record.
     * @returns {'added'|'updated'}
     */
    function mergeImportedMacro(macro) {
        const record = { ...macro, id: macro.id === null ? uniqueMacroId() : macro.id };
        if (record.hotkey && state.savedMacros.some(m => m.hotkey === record.hotkey && m.id !== record.id)) record.hotkey = null;
        const existingIndex = state.savedMacros.findIndex(m => m.id === record.id);
        if (existingIndex === -1) {
            state.savedMacros.push(record);
            return 'added';
        }
        state.savedMacros[existingIndex] = record;
        // The editor shows a copy of the replaced macro: reload it so that Save does not undo the import.
        if (state.currentlyEditingMacroIndex === existingIndex) loadMacroIntoEditor(record, existingIndex);
        return 'updated';
    }

    function applyImportedMacros(imported) {
        const counts = { added: 0, updated: 0, skipped: 0 };
        imported.forEach(raw => {
            const macro = sanitizeMacro(raw);
            if (!macro) {
                counts.skipped++;
                return;
            }
            counts[mergeImportedMacro(macro)]++;
        });
        persistSavedMacros();
        renderSavedMacrosList();
        const skippedText = counts.skipped > 0 ? `, ${t('msg_import_skipped')}: ${counts.skipped}` : '';
        showNotification(`${t('msg_import_ok')}: +${counts.added}, ~${counts.updated}${skippedText}`, 'success');
    }

    function importMacros(event) {
        const input = event.target;
        const file = input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const imported = JSON.parse(e.target.result);
                if (Array.isArray(imported)) applyImportedMacros(imported);
                else showNotification(t('err_json_format'), 'error');
            } catch (err) {
                console.error(`${LOG_PREFIX} Import error:`, err);
                showNotification(t('err_json_format'), 'error');
            }
            input.value = '';
        };
        reader.onerror = () => {
            showNotification(t('err_file_read'), 'error');
            input.value = '';
        };
        reader.readAsText(file);
    }

    function duplicateMacro(index) {
        const macroToCopy = state.savedMacros[index];
        if (!macroToCopy) return;
        const newMacro = clone(macroToCopy);
        newMacro.id = uniqueMacroId();
        newMacro.name = `${macroToCopy.name} ${t('lbl_copy_suffix')}`.slice(0, MAX_NAME_LENGTH);
        newMacro.hotkey = null;
        newMacro.isEditing = false;

        state.savedMacros.splice(index + 1, 0, newMacro);

        if (state.currentlyEditingMacroIndex !== null && state.currentlyEditingMacroIndex > index) {
            state.currentlyEditingMacroIndex++;
        }

        persistSavedMacros();
        renderSavedMacrosList();
    }

    // ══════════════════════════════════════════════════════════════
    // WINDOW SIZE AND POSITION
    // ══════════════════════════════════════════════════════════════
    // Position and size are always plain pixels. A `left: 50%` + translate centring makes the automatic
    // width depend on the space to the right, so the window changed size as soon as it was moved or resized.

    // Declarations, not const arrows: initWindowSizing runs before this part of the file is reached.
    function isNonNegative(value) {
        return Number.isFinite(value) && value >= 0;
    }

    function readWindowRect() {
        const saved = readStorage(WINDOW_STORAGE_KEY);
        if (!saved || typeof saved !== 'object') return null;
        const hasPlace = ['width', 'left', 'top'].every(key => isNonNegative(saved[key]));
        const hasValidHeight = saved.height === null || saved.height === undefined || isNonNegative(saved.height);
        return hasPlace && hasValidHeight ? { width: saved.width, height: saved.height || null, left: saved.left, top: saved.top } : null;
    }

    function writeWindowRect(rect) {
        state.windowRect = rect;
        try {
            api.storage.set(WINDOW_STORAGE_KEY, rect || {});
        } catch (error) {
            console.error(`${LOG_PREFIX} Window state save error:`, error);
        }
    }

    function isPanelShown() {
        return panel.style.display === 'flex';
    }

    function isEditorOpen() {
        return panel.querySelector('.macros-right-pane').style.display !== 'none';
    }

    // The height is kept only once the user has set it; until then the window follows its content.
    function currentWindowRect() {
        const rect = panel.getBoundingClientRect();
        return {
            width: Math.round(rect.width),
            height: panel.style.height && panel.style.height !== 'auto' ? Math.round(rect.height) : null,
            left: Math.round(rect.left),
            top: Math.round(rect.top)
        };
    }

    function placeAt(left, top) {
        panel.style.transform = 'none';
        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
    }

    function centerPanel() {
        if (!isPanelShown()) return;
        const rect = panel.getBoundingClientRect();
        placeAt(Math.max(0, (window.innerWidth - rect.width) / 2), Math.max(0, (window.innerHeight - rect.height) / 2));
    }

    /**
     * Keeps the whole window on screen (after a toggle, a Plasticity window resize or a smaller display).
     */
    function clampIntoViewport() {
        if (!isPanelShown()) return;
        const rect = panel.getBoundingClientRect();
        placeAt(clamp(rect.left, 0, Math.max(0, window.innerWidth - rect.width)), clamp(rect.top, 0, Math.max(0, window.innerHeight - rect.height)));
    }

    // Measured once on open, so the window does not grow with every added step.
    function fitWidthToContent() {
        panel.style.width = 'max-content';
        const contentWidth = Math.max(panel.getBoundingClientRect().width, EDITOR_DEFAULT_WIDTH);
        const limit = Math.min(window.innerWidth * 0.96, EDITOR_MAX_AUTO_WIDTH);
        panel.style.width = `${Math.round(clamp(contentWidth, WINDOW_MIN_WIDTH, limit))}px`;
    }

    /**
     * Applies the saved size and position to the open editor; without a saved state the window
     * gets the width of its content and is centred.
     */
    function applyEditorSize() {
        const saved = state.windowRect;
        if (!saved) {
            panel.style.height = '';
            if (!isPanelShown()) return;
            fitWidthToContent();
            centerPanel();
            return;
        }
        panel.style.width = `${Math.min(saved.width, window.innerWidth)}px`;
        panel.style.height = saved.height ? `${Math.min(saved.height, window.innerHeight)}px` : '';
        placeAt(saved.left, saved.top);
        clampIntoViewport();
    }

    function placeCollapsed() {
        const saved = state.windowRect;
        if (!saved) {
            centerPanel();
            return;
        }
        placeAt(saved.left, saved.top);
        clampIntoViewport();
    }

    function resetWindowSize() {
        writeWindowRect(null);
        applyEditorSize();
    }

    // Saves the position after the header was dragged; the size is saved by the resizer callback.
    function onHeaderMouseUp() {
        if (!isEditorOpen()) return;
        const rect = currentWindowRect();
        const saved = state.windowRect;
        if (saved && saved.left === rect.left && saved.top === rect.top) return;
        writeWindowRect(rect);
    }

    function onEditorHeaderDoubleClick(e) {
        if (e.target.closest('button')) return;
        resetWindowSize();
    }

    function onResizeEnd() {
        const rect = panel.getBoundingClientRect();
        writeWindowRect({ ...currentWindowRect(), height: Math.round(rect.height) });
    }

    /**
     * Sets up resizing from every edge and corner, remembering size and position between sessions.
     * Without the core window manager the native resize corner is used.
     */
    function initWindowSizing() {
        state.windowRect = readWindowRect();
        state.hasCoreResizer = Boolean(window.PCMC_UI && typeof window.PCMC_UI.makeResizable === 'function');
        if (state.hasCoreResizer) {
            window.PCMC_UI.makeResizable(panel, { minWidth: WINDOW_MIN_WIDTH, minHeight: WINDOW_MIN_HEIGHT, onResizeEnd });
        }
        panel.querySelectorAll('.pcmc-window-header').forEach(header => header.addEventListener('mouseup', onHeaderMouseUp));
        panel.querySelector('.macros-right-pane .pcmc-window-header').addEventListener('dblclick', onEditorHeaderDoubleClick);
        window.addEventListener('resize', clampIntoViewport);
        // With a pixel top the window grows downwards as steps are added: pull it back on screen.
        if (typeof ResizeObserver === 'function') new ResizeObserver(clampIntoViewport).observe(panel);
    }

    function deleteMacro(index) {
        const macroToDelete = state.savedMacros[index];
        if (!macroToDelete) return;
        showConfirm(`${t('msg_del_confirm')} "${macroToDelete.name}"?`, () => {
            state.savedMacros.splice(index, 1);
            if (state.currentlyEditingMacroIndex === index) {
                clearMacro();
            } else if (state.currentlyEditingMacroIndex !== null && state.currentlyEditingMacroIndex > index) {
                state.currentlyEditingMacroIndex--;
            }
            persistSavedMacros();
            renderSavedMacrosList();
        });
    }

    function createNewMacro() {
        state.savedMacros.forEach(m => m.isEditing = false);
        const newMacroName = `${t('lbl_new_macro_def')} ${state.savedMacros.length + 1}`;
        const newMacro = {
            id: uniqueMacroId(),
            name: newMacroName,
            variables: [],
            actions: [],
            hotkey: null,
            isEditing: true // a new macro opens in rename mode
        };
        state.savedMacros.unshift(newMacro);
        persistSavedMacros();
        loadMacroIntoEditor(newMacro, 0);
    }

    function clearMacro() {
        state.actions = [];
        state.variables = [];
        state.currentlyEditingMacroIndex = null;
        state.history = [];
        state.historyIndex = -1;
        pushHistory();
        renderVariables();
        setEditorTitle(null);
        actionsList.innerHTML = '';
        renderSavedMacrosList();
    }

    function getMacroCommandId(macro) {
        return `command:macro:${String(macro.name).trim().replace(/\s+/g, '_')}_${macro.id}`;
    }

    const findMacroById = (id) => state.savedMacros.find(m => m.id === id) || null;

    /**
     * Keeps `command:macro:*` commands in PCMC_Commands in sync with the saved macros, so they
     * appear in CommandHub, Custom Toolbars and Smart Context Menu.
     * @returns {boolean} false when PCMC_Commands is not loaded yet.
     */
    function updateRegisteredMacroCommands() {
        const commands = window.PCMC_Commands;
        if (!commands || typeof commands.registerCustomCommand !== 'function') return false;

        const currentIds = new Set();
        state.savedMacros.forEach(macro => {
            const cmdId = getMacroCommandId(macro);
            const macroId = macro.id;
            currentIds.add(cmdId);
            if (state.registeredMacros.has(cmdId)) return;
            // The macro is looked up at call time: after an import the record object is replaced.
            commands.registerCustomCommand(cmdId, () => playMacroForSaved(findMacroById(macroId)));
            state.registeredMacros.add(cmdId);
        });

        Array.from(state.registeredMacros).filter(cmdId => !currentIds.has(cmdId)).forEach(cmdId => {
            if (typeof commands.unregisterCustomCommand === 'function') commands.unregisterCustomCommand(cmdId);
            state.registeredMacros.delete(cmdId);
        });
        return true;
    }

    // The core normally loads first. 'pcmc:core-ready' (core 2.2.4+) and the retry cover another
    // load order, for example mods installed later from the showcase.
    function registerCommandsWhenReady(attempt = 0) {
        if (attempt === 0) window.addEventListener('pcmc:core-ready', updateRegisteredMacroCommands, { once: true });
        if (updateRegisteredMacroCommands() || attempt >= COMMANDS_RETRY_LIMIT) return;
        setTimeout(() => registerCommandsWhenReady(attempt + 1), COMMANDS_RETRY_MS);
    }

    /**
     * Repairs records read from storage without dropping anything the user saved.
     * @param {*} raw
     * @returns {object|null}
     */
    function normalizeStoredMacro(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        return {
            ...raw,
            id: Number.isFinite(Number(raw.id)) ? Number(raw.id) : uniqueMacroId(),
            name: String(raw.name || t('lbl_new_macro_def')).slice(0, MAX_NAME_LENGTH),
            actions: (Array.isArray(raw.actions) ? raw.actions : []).filter(a => a && typeof a === 'object'),
            variables: Array.isArray(raw.variables) ? raw.variables.filter(v => v && typeof v.name === 'string') : [],
            // A rename left open at shutdown must not reopen on the next start.
            isEditing: false
        };
    }

    function readLegacyMacros() {
        const legacy = localStorage.getItem(LEGACY_LS_KEY);
        return legacy ? JSON.parse(legacy) : null;
    }

    function loadSavedMacrosFromStorage() {
        try {
            const saved = api.storage.get(STORAGE_KEY);
            const legacy = Array.isArray(saved) ? null : readLegacyMacros();
            const source = Array.isArray(saved) ? saved : (Array.isArray(legacy) ? legacy : []);
            state.savedMacros = [];
            source.map(normalizeStoredMacro).filter(Boolean).forEach(macro => state.savedMacros.push(macro));
            if (Array.isArray(legacy)) persistSavedMacros();
        } catch (e) {
            console.error(`${LOG_PREFIX} Load error:`, e);
            state.savedMacros = [];
        }
        registerCommandsWhenReady();
    }

    function persistSavedMacros() {
        try {
            api.storage.set(STORAGE_KEY, state.savedMacros.map(({ isEditing, ...macro }) => macro));
        } catch (e) {
            console.error(`${LOG_PREFIX} Save error:`, e);
        }
        updateRegisteredMacroCommands();
    }

    function renderSavedMacrosList() {
        const listEl = panel.querySelector('#macros-saved-list');
        listEl.innerHTML = '';

        if (state.savedMacros.length === 0) {
            listEl.innerHTML = `<li class="saved-macro-empty" style="color: rgb(var(--neutral-500)); text-align: center; padding: 20px;">${t('lbl_no_macros')}</li>`;
            return;
        }

        state.savedMacros.forEach((macro, index) => {
            const isActive = state.currentlyEditingMacroIndex === index;
            const li = document.createElement('li');
            li.className = 'saved-macro-item' + (macro.isEditing ? ' editing' : '') + (isActive ? ' active' : '');
            li.dataset.macroId = macro.id;

            if (isActive) {
                li.style.background = 'rgb(var(--accent-600) / 0.15)';
                li.style.border = '1px solid rgb(var(--accent-500))';
            }

            if (macro.isEditing) {
                li.innerHTML = `<input type="text" class="saved-macro-name-input pcmc-input" value="${escapeHtml(macro.name)}" maxlength="${MAX_NAME_LENGTH}">`;
                const input = li.querySelector('.saved-macro-name-input');
                
                setTimeout(() => {
                    input.focus();
                    input.select();
                }, 0);

                const finishEditing = () => {
                    const newName = input.value.trim();
                    if (newName) macro.name = newName;
                    if (state.currentlyEditingMacroIndex === index) setEditorTitle(macro);

                    macro.isEditing = false;
                    persistSavedMacros();
                    renderSavedMacrosList();
                };

                input.addEventListener('blur', finishEditing);
                input.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') finishEditing();
                    if (e.key === 'Escape') {
                        macro.isEditing = false;
                        renderSavedMacrosList();
                    }
                });

                addInputFocusProtection(input);

            } else {
                li.innerHTML = `
                    <span class="saved-macro-name" title="${escapeHtml(t('tip_rename'))}">${escapeHtml(macro.name)}</span>
                    <div class="saved-macro-controls">
                        <button class="saved-macro-hotkey" title="${t('lbl_assign_hotkey')}"></button>
                    </div>
                `;

                const hotkeyBtn = li.querySelector('.saved-macro-hotkey');
                const controlsContainer = li.querySelector('.saved-macro-controls');

                if (state.isRecordingMacroHotkeyForId === macro.id) {
                    hotkeyBtn.textContent = t('lbl_press_key');
                    hotkeyBtn.classList.add('recording');
                    hotkeyBtn.onclick = (e) => {
                        e.stopPropagation();
                        state.isRecordingMacroHotkeyForId = null;
                        renderSavedMacrosList();
                    };
                } else {
                    hotkeyBtn.textContent = macro.hotkey || t('lbl_no_hotkey');
                    hotkeyBtn.onclick = (e) => {
                        e.stopPropagation();
                        state.isRecordingMacroHotkeyForId = macro.id;
                        renderSavedMacrosList();
                    };

                    if (macro.hotkey) {
                        const clearBtn = document.createElement('button');
                        clearBtn.className = 'saved-macro-hotkey-clear pcmc-icon-btn';
                        clearBtn.innerHTML = ICONS.cross; 
                        clearBtn.title = t('tip_del_hotkey');
                        clearBtn.onclick = (e) => {
                            e.stopPropagation();
                            macro.hotkey = null;
                            persistSavedMacros();
                            renderSavedMacrosList();
                            showNotification(t('msg_hotkey_removed'), 'info');
                        };
                        controlsContainer.appendChild(clearBtn);
                    }
                }

                const playBtn = document.createElement('button');
                playBtn.className = 'pcmc-icon-btn';
                playBtn.style.color = 'rgb(var(--accent-500))';
                playBtn.title = t('tip_play_macro');
                playBtn.innerHTML = ICONS.play;
                playBtn.onclick = (e) => { e.stopPropagation(); playMacroForSaved(macro); };

                const editBtn = document.createElement('button');
                editBtn.className = 'pcmc-icon-btn';
                editBtn.title = t('tip_edit');
                editBtn.innerHTML = ICONS.edit;
                editBtn.onclick = (e) => { e.stopPropagation(); openMacroInEditor(macro, index); };

                const copyBtn = document.createElement('button');
                copyBtn.className = 'pcmc-icon-btn';
                copyBtn.title = t('tip_duplicate');
                copyBtn.innerHTML = ICONS.copy;
                copyBtn.onclick = (e) => { e.stopPropagation(); duplicateMacro(index); };

                const deleteBtn = document.createElement('button');
                deleteBtn.className = 'pcmc-icon-btn';
                deleteBtn.style.color = '#ef4444';
                deleteBtn.title = t('tip_delete');
                deleteBtn.innerHTML = ICONS.trash;
                deleteBtn.onclick = (e) => { e.stopPropagation(); deleteMacro(index); };

                controlsContainer.appendChild(playBtn);
                controlsContainer.appendChild(editBtn);
                controlsContainer.appendChild(copyBtn);
                controlsContainer.appendChild(deleteBtn);

                const nameSpan = li.querySelector('.saved-macro-name');
                nameSpan.onclick = () => { openMacroInEditor(macro, index); };
                nameSpan.ondblclick = (e) => {
                    e.stopPropagation();
                    macro.isEditing = true;
                    renderSavedMacrosList();
                };
            }

            listEl.appendChild(li);
        });
    }

    // Opening the macro that is already in the editor keeps its unsaved edits.
    function openMacroInEditor(macro, index) {
        if (state.currentlyEditingMacroIndex === index) {
            if (panel.querySelector('.macros-right-pane').style.display === 'none') toggleEditor(true);
            return;
        }
        confirmDiscardChanges(() => loadMacroIntoEditor(macro, index));
    }

    function loadMacroIntoEditor(macro, index) {
        state.variables = clone(macro.variables || []);
        renderVariables();
        state.actions = clone(macro.actions || []);
        state.history = [];
        state.historyIndex = -1;
        pushHistory();
        renderActions();
        state.currentlyEditingMacroIndex = index;
        setEditorTitle(macro);

        const editorPane = panel.querySelector('.macros-right-pane');
        if (editorPane.style.display === 'none') {
            toggleEditor(true);
        }
        renderSavedMacrosList();
    }


    function addInputFocusProtection(input) {
        const events = ['keydown', 'keyup', 'keypress'];
        const stopPropagation = (e) => {
            e.stopPropagation();
        };
        events.forEach(eventName => input.addEventListener(eventName, stopPropagation, true));
    }


    function showNotification(message, type = 'info') {
        if (window.PCMC_UI) {
            window.PCMC_UI.showToast(message, type);
        } else {
            console.log(`[Macros] ${type}: ${message}`);
        }
    }


    function showConfirm(message, onConfirm) {
        if (window.PCMC_UI) {
            window.PCMC_UI.showDialog(t('title') || 'Macros', message, [
                { label: t('btn_ok'), primary: true, danger: true, action: onConfirm },
                { label: t('lbl_cancel') || 'Cancel' }
            ]);
        } else {
            if (confirm(message)) onConfirm();
        }
    }

    function createUI() {
        const button = document.createElement('button');
        button.id = 'macros-button';
        button.innerHTML = ICONS.macros_icon; 
        button.title = t('title');
        document.body.appendChild(button);

        const panel = document.createElement('div');
        panel.id = 'macros-panel';
        panel.className = 'pcmc-window';
        panel.style.display = 'none'; 
        panel.setAttribute('tabindex', '-1'); 
        panel.style.maxHeight = '92vh';
        panel.style.top = '50%';
        panel.style.left = '50%';
        panel.style.transform = 'translate(-50%, -50%)';
        panel.style.flexDirection = 'row';
        
        panel.innerHTML = `
            <!-- Left column: saved macros -->
            <div class="macros-left-pane">
                <div class="pcmc-window-header">
                    <h4>${t('title')}</h4>
                    <div class="macros-header-buttons">
                        <button id="macros-import-btn" class="pcmc-icon-btn" title="${t('btn_import')}">${ICONS.importicon}</button>
                        <button id="macros-export-btn" class="pcmc-icon-btn" title="${t('btn_export')}">${ICONS.exporticon}</button>
                        <input type="file" id="macros-import-file" style="display: none;" accept=".json">
                        
                        <div style="width: 1px; height: 16px; background: rgb(var(--neutral-600)); margin: 0 4px;"></div>

                        <button id="macros-new-macro-btn" class="pcmc-icon-btn" title="${t('btn_new')}">${ICONS.plus}</button>
                        <button id="macros-editor-toggle-btn" class="pcmc-icon-btn" title="${t('btn_toggle')}">${ICONS.arrowLeft}</button>
                        <button id="macros-main-close-btn" class="pcmc-icon-btn" title="${t('btn_close')}">${ICONS.cross}</button>
                    </div>
                </div>
                <ul id="macros-saved-list" class="pcmc-scroll-area"></ul>
            </div>

            <!-- Right column: editor -->
            <div class="macros-right-pane">
                <div class="pcmc-window-header">
                    <h3 id="macros-editor-header-title" style="text-align: left; flex-grow: 0; margin-right: auto;" title="${escapeHtml(t('lbl_new_macro_def'))}&#10;${escapeHtml(t('tip_reset_window'))}">${t('lbl_new_macro_def')}</h3>
                    <div style="display: flex; gap: 6px; flex-shrink: 0; align-items: center;">
                        <button id="macros-undo-btn" class="pcmc-icon-btn" title="${t('btn_undo')}" disabled style="opacity: 0.5;">${ICONS.undo}</button>
                        <button id="macros-redo-btn" class="pcmc-icon-btn" title="${t('btn_redo')}" disabled style="opacity: 0.5;">${ICONS.redo}</button>
                        <div style="width: 1px; height: 16px; background: rgb(var(--neutral-600)); margin: 0 4px;"></div>
                        <button id="macros-play" class="pcmc-btn" style="color: rgb(var(--accent-500)); border-color: rgb(var(--accent-600) / 0.5); padding: 4px 10px; font-size: 12px;">${ICONS.play} ${t('btn_play')}</button>
                        <button id="macros-save" class="pcmc-btn pcmc-btn-primary" style="padding: 4px 10px; font-size: 12px;">${ICONS.save} ${t('btn_save')}</button>
                        <div style="width: 1px; height: 16px; background: rgb(var(--neutral-600)); margin: 0 4px;"></div>
                        <button id="macros-clear" class="pcmc-icon-btn" style="color: #ef4444;" title="${t('btn_clear')}">${ICONS.trash}</button>
                    </div>
                </div>
                <div class="pcmc-scroll-area macros-content">
                    <ul id="macros-variables-list"></ul>
                    <ul id="macros-actions-list"></ul>
                </div>
                <div class="pcmc-window-footer" style="flex-direction: column; gap: 8px; align-items: stretch;">
                    <div class="macros-action-toolbar" style="display: flex; flex-direction: column; gap: 8px;">
                        <div class="macro-btn-group">
                            <span class="macro-group-label">${t('lbl_group_input')}</span>
                            <button id="macros-add-key" class="pcmc-btn" data-hint="hint_add_key">${t('btn_add_key')}</button>
                            <button id="macros-add-click" class="pcmc-btn" data-hint="hint_add_click">${t('btn_add_click')}</button>
                            <button id="macros-add-paste" class="pcmc-btn" data-hint="hint_add_paste">${t('btn_add_paste')}</button>
                            <button id="macros-add-cmd" class="pcmc-btn" data-hint="hint_add_cmd">${t('btn_add_cmd')}</button>
                        </div>
                        <div class="macro-btn-group">
                            <span class="macro-group-label">${t('lbl_group_data')}</span>
                            <button id="macros-add-variable" class="pcmc-btn" data-hint="hint_add_var">${t('btn_add_var')}</button>
                            <button id="macros-add-param" class="pcmc-btn" data-hint="hint_add_param">${t('btn_add_param')}</button>
                            <button id="macros-get-param" class="pcmc-btn" data-hint="hint_get_param">${t('btn_get_param')}</button>
                            <button id="macros-add-capture" class="pcmc-btn" data-hint="hint_add_capture">${t('btn_add_capture')}</button>
                            <button id="macros-add-select-similar" class="pcmc-btn" data-hint="hint_add_select_similar">${t('btn_add_select_similar')}</button>
                            <button id="macros-add-align" class="pcmc-btn" data-hint="hint_add_align">${t('btn_add_align')}</button>
                        </div>
                        <div class="macro-btn-group">
                            <span class="macro-group-label">${t('lbl_group_logic')}</span>
                            <button id="macros-add-delay" class="pcmc-btn" data-hint="hint_add_delay">${t('btn_add_delay')}</button>
                            <button id="macros-add-wait" class="pcmc-btn" data-hint="hint_add_wait">${t('btn_add_wait')}</button>
                            <button id="macros-add-loop" class="pcmc-btn" data-hint="hint_add_loop">${t('btn_add_loop')}</button>
                            <button id="macros-add-if" class="pcmc-btn" data-hint="hint_add_if">${t('btn_add_if')}</button>
                            <button id="macros-add-else" class="pcmc-btn" data-hint="hint_add_else">${t('btn_add_else')}</button>
                        </div>
                        <div id="macro-action-hint" class="macro-action-hint">${t('msg_hover_hint')}</div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(panel);

        const paramSelector = document.createElement('div');
        paramSelector.id = 'macros-param-selector-modal';
        paramSelector.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:100100; display:none; justify-content:center; align-items:center;';
        paramSelector.innerHTML = `
            <div class="pcmc-window" style="width: 500px; padding: 20px; flex-direction: row; gap: 20px; position: relative; box-shadow: 0 10px 40px rgba(0,0,0,0.8);">
                <div style="position: absolute; top: 10px; right: 15px;">
                    <button id="macros-param-selector-close" class="pcmc-icon-btn" title="${t('btn_close')}">
                        ${ICONS.cross}
                    </button>
                </div>
                <div class="param-selector-col" style="flex: 1; display: flex; flex-direction: column;">
                    <h4 style="margin:0 0 10px 0; border-bottom: 1px solid rgb(var(--neutral-600)); padding-bottom: 8px; color: rgb(var(--neutral-200));">${t('lbl_commands')}</h4>
                    <input type="text" id="macros-param-command-search" class="pcmc-input" placeholder="${escapeHtml(t('ph_search'))}" style="margin-bottom: 8px; width: 100%; box-sizing: border-box; font-size: 12px; padding: 4px 8px;">
                    <ul id="macros-param-command-list" class="pcmc-scroll-area param-selector-list" style="list-style: none; padding: 0; margin: 0; max-height: 40vh;"></ul>
                </div>
                <div class="param-selector-col" style="flex: 1; display: flex; flex-direction: column;">
                    <h4 style="margin:0 0 10px 0; border-bottom: 1px solid rgb(var(--neutral-600)); padding-bottom: 8px; color: rgb(var(--neutral-200));">${t('lbl_params')}</h4>
                    <ul id="macros-param-list" class="pcmc-scroll-area param-selector-list" style="list-style: none; padding: 0; margin: 0; max-height: 40vh;"></ul>
                </div>
            </div>
        `;
        document.body.appendChild(paramSelector);

        const searchInput = paramSelector.querySelector('#macros-param-command-search');
        if (searchInput) {
            addInputFocusProtection(searchInput);
            searchInput.addEventListener('input', (e) => {
                const query = e.target.value.toLowerCase();
                const commandList = paramSelector.querySelector('#macros-param-command-list');
                const items = commandList.querySelectorAll('li');
                items.forEach(item => {
                    const text = item.textContent.toLowerCase();
                    if (text.includes(query)) {
                        item.style.display = '';
                    } else {
                        item.style.display = 'none';
                    }
                });
            });
        }

        const varSelector = document.createElement('div');
        varSelector.id = 'macros-variable-selector-modal';
        varSelector.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:100100; display:none; justify-content:center; align-items:center;';
        varSelector.innerHTML = `
            <div class="pcmc-window" style="width: 300px; padding: 20px; box-shadow: 0 10px 40px rgba(0,0,0,0.8);">
                <h4 style="margin:0 0 15px 0; color: rgb(var(--neutral-200));">${t('lbl_select_var')}</h4>
                <ul id="macros-variable-selector-list" class="pcmc-scroll-area param-selector-list" style="list-style: none; padding: 0; margin: 0; max-height: 40vh; margin-bottom: 20px;"></ul>
                <div style="display: flex; justify-content: flex-end;">
                    <button id="macros-variable-selector-cancel" class="pcmc-btn">${t('lbl_cancel')}</button>
                </div>
            </div>
        `;
        document.body.appendChild(varSelector);

        const styles = `
            #macros-panel button *, #macros-button * {
                pointer-events: none;
            }
            
            #macros-panel button, #macros-button {
                align-items: center;
                justify-content: center;
                gap: 6px;
            }
            
            /* Content reflows instead of holding the window open: rows and button groups wrap,
               both columns shrink down to a usable minimum, lists scroll. */
            #macros-panel { max-width: 96vw; box-sizing: border-box; }
            #macros-panel.macros-collapsed > div[style*="-resize"] { display: none; }
            .macros-collapsed .macros-left-pane { flex: 1 1 auto; }
            .macro-action-item { flex-wrap: wrap; row-gap: 6px; }
            /* Core controls are width: 100%; inside a wrapping row that would put each of them on its own line. */
            .macro-action-item > .pcmc-custom-select-wrapper:not(.macro-if-op-wrapper):not(.macro-click-type-select-wrapper) { width: auto; flex: 1 1 160px; }
            .macro-action-item > input.pcmc-input:not(.macro-delay-input):not(.macro-if-input) { width: auto; flex: 1 1 140px; min-width: 0; }
            .macros-content, #macros-saved-list { min-height: 0; }
            .macros-right-pane > .pcmc-window-footer { flex-shrink: 0; }
                        .macros-left-pane { flex: 0 2 380px; min-width: 290px; min-height: 0; display: flex; flex-direction: column; border-right: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); background: rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity, 0.7)); border-radius: var(--pcmc-radius) 0 0 var(--pcmc-radius); }
            .macros-left-pane .pcmc-window-header { border-radius: var(--pcmc-radius) 0 0 0; }
            .macros-right-pane { flex: 1 1 520px; min-width: 460px; min-height: 0; display: flex; flex-direction: column; background: transparent; }
            .macros-right-pane .pcmc-window-header { border-radius: 0 var(--pcmc-radius) 0 0; }
            
            #macros-panel .pcmc-window-header { height: 46px; box-sizing: border-box; }

            #macros-panel .pcmc-window-header h3, #macros-panel .pcmc-window-header h4 { margin: 0; margin-right: auto; white-space: nowrap; font-size: 13px; font-weight: bold; color: rgb(var(--neutral-200)); flex-shrink: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
            .macros-header-buttons { display: flex; gap: 2px; }
            
            .macros-content { padding: 15px; overflow-y: auto; flex-grow: 1; display: flex; flex-direction: column; gap: 15px; }
            #macros-variables-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid rgb(var(--neutral-600)); padding-bottom: 15px; }
            .macro-variable-item { display: flex; align-items: center; gap: 10px; background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.5)); padding: 8px; border-radius: 4px; border: 1px solid rgb(var(--neutral-700)); }
            #macros-actions-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
            .macro-action-item { display: flex; align-items: center; gap: 10px; background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.5)); padding: 8px; border-radius: 4px; border: 1px solid rgb(var(--neutral-700)); transition: transform 0.2s ease-in-out; }
            .macro-action-item span { flex-shrink: 1; min-width: 30px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
            .macro-action-item strong { color: rgb(var(--accent-400)); }
            /* The step name must stay readable; only command/parameter captions (they carry a title) may shrink. */
            .macro-action-item > .drag-handle + span:not([title]) { flex-shrink: 0; }
            .macro-action-item label, .macro-action-item label span { flex-shrink: 0; }
            .macro-action-item .pcmc-custom-select-wrapper { min-width: 0; }
            .macro-action-item > .pcmc-custom-select-wrapper:has(.macro-select-similar-mode) { flex: 1 1 auto; max-width: 260px; }
            /* Same position of the remove button in every row, whatever the row contains. */
            .macro-action-item > .macro-remove-btn { margin-left: auto; flex-shrink: 0; }
            
            .macro-key-record { flex-grow: 1; text-align: center; }
            .macro-key-record.recording { background: rgb(var(--accent-600)); color: white; font-weight: bold; border-color: rgb(var(--accent-500)); }
            
            .macro-delay-input, .macro-param-input { width: 80px; }
            .macro-param-input { flex-grow: 1; }
            .macro-loop-input { width: 60px; text-align: center; }
            .macro-variable-input { flex-grow: 1; }
            .macro-click-comment-input { flex-grow: 1; margin-left: 5px; }
            .macro-paste-input { flex-grow: 1; }
            .macro-align-check { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; margin-left: 4px; cursor: pointer; color: rgb(var(--neutral-300)); }
            .macro-align-scale-val { width: 72px; text-align: center; }
            #macro-align-hud {
                position: fixed; top: 56px; left: 50%; transform: translateX(-50%);
                z-index: 100120; pointer-events: none;
                display: flex; align-items: center; gap: 8px;
                padding: 8px 14px; border-radius: 8px;
                background: rgba(18, 18, 22, 0.94); color: #fff;
                border: 1px solid rgb(var(--accent-500) / 0.7);
                box-shadow: 0 8px 28px rgba(0,0,0,0.55); font-size: 12px;
                backdrop-filter: blur(8px);
            }
            #macro-align-hud svg { color: rgb(var(--accent-400)); flex-shrink: 0; }
            #macro-align-hud kbd {
                font-family: monospace; font-size: 10px; padding: 1px 6px;
                border-radius: 4px; background: rgba(255,255,255,0.1);
                border: 1px solid rgba(255,255,255,0.2); color: rgba(255,255,255,0.8);
            }
            .macro-align-scale-overlay {
                position: fixed; inset: 0; z-index: 100130;
                display: flex; align-items: center; justify-content: center;
                background: rgba(0,0,0,0.45);
            }
            .macro-align-scale-dialog {
                width: 300px; padding: 16px; display: flex; flex-direction: column; gap: 10px;
                box-shadow: 0 12px 40px rgba(0,0,0,0.7);
            }
            .macro-align-scale-dialog h4 { margin: 0; color: rgb(var(--neutral-100)); font-size: 14px; }
            .macro-align-scale-dialog p { margin: 0; color: rgb(var(--neutral-400)); font-size: 12px; }
            .macro-align-prompt-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }

            .macro-if-op-wrapper { width: 60px !important; min-width: 60px !important; flex-grow: 0 !important; }
            .macro-click-type-select-wrapper { width: 70px !important; min-width: 70px !important; flex-grow: 0 !important; }

            #macros-add-loop { color: #d8b4fe; border-color: #7e22ce; }

            /* Saved macros list */
            #macros-saved-list { list-style: none; padding: 10px; margin: 0; display: flex; flex-direction: column; gap: 5px; overflow-y: auto; flex-grow: 1; }
            .saved-macro-item { display: flex; align-items: center; justify-content: space-between; background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.5)); border: 1px solid transparent; padding: 5px 8px; border-radius: 4px; cursor: pointer; transition: 0.2s; }
            .saved-macro-item:hover { background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.5)); }
            .saved-macro-item.editing { background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.5)); border-color: rgb(var(--accent-600)); }
            .saved-macro-item.active { background: rgb(var(--accent-600) / 0.15) !important; border-color: rgb(var(--accent-500)) !important; }
            
            .saved-macro-name { flex-grow: 1; text-align: left; color: rgb(var(--neutral-300)); padding: 5px; border-radius: 4px; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .saved-macro-item:hover .saved-macro-name { color: rgb(var(--neutral-50)); }
            .saved-macro-name-input { flex-grow: 1; }
            
            .saved-macro-controls { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
            .saved-macro-hotkey {
                background: rgb(var(--neutral-900)); border: 1px solid rgb(var(--neutral-600));
                color: rgb(var(--neutral-400)); padding: 3px 8px; border-radius: 4px; cursor: pointer;
                min-width: 50px; text-align: center; font-family: monospace; font-size: 11px;
            }
            .saved-macro-hotkey:hover { background: rgb(var(--neutral-800)); color: rgb(var(--neutral-200)); }
            .saved-macro-hotkey.recording { background: rgb(var(--accent-600)); color: black; font-weight: bold; }

            /* Selector dialogs */
            .param-selector-list li { padding: 8px; cursor: pointer; border-radius: 4px; color: rgb(var(--neutral-300)); font-size: 12px; }
            .param-selector-list li:hover { background: rgb(var(--accent-600) / var(--pcmc-accent-600-opacity, 1)); color: white; }
            .param-selector-list li:not(:last-child) { border-bottom: 1px solid rgb(var(--neutral-700)); }
            .param-selector-list li.selected { background: rgb(var(--accent-600) / 0.25); color: rgb(var(--neutral-50)); }
            .param-selector-list li.saved-macro-empty { cursor: default; font-style: italic; color: rgb(var(--neutral-400)); }
            .param-selector-list li.saved-macro-empty:hover { background: transparent; color: rgb(var(--neutral-400)); }

            /* Drag & Drop */
            .macro-action-item.dragging { opacity: 0.5; background: rgb(var(--neutral-600)); }
            .macro-action-item .drag-handle { cursor: grab; color: rgb(var(--neutral-500)); padding: 0 5px; display: flex; align-items: center; flex-shrink: 0; }
            .macro-action-item .drag-handle svg { pointer-events: none; }
            .macro-drag-ghost {
                position: fixed; pointer-events: none; z-index: 100150; opacity: 0.9;
                background: rgb(var(--neutral-700)); border: 1px solid rgb(var(--accent-500));
                transform: scale(1.02); box-shadow: 0 10px 30px rgba(0,0,0,0.5);
                color: white; padding: 6px 10px; border-radius: 4px;
            }

            /* Tooltip & HUD Indicators */
            .macro-hud-title { font-weight: 500; font-size: 12px; color: #fff; }
            .macro-action-item > .drag-handle + span { min-width: 72px; }
            #macro-click-tooltip {
                position: fixed; background: rgba(18, 18, 22, 0.94); color: white;
                padding: 8px 12px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.15);
                box-shadow: 0 10px 30px rgba(0,0,0,0.7), 0 0 15px rgba(0,0,0,0.5);
                pointer-events: none; z-index: 100050; font-size: 12px;
                display: flex; flex-direction: column; gap: 6px; min-width: 140px;
                backdrop-filter: blur(8px);
            }
            .macro-hud-indicators {
                display: flex; align-items: center; gap: 4px; justify-content: flex-end; margin-top: 2px;
            }
            .macro-hud-chip {
                padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: bold;
                font-family: monospace; background: rgba(255, 255, 255, 0.08); color: rgba(255, 255, 255, 0.4);
                border: 1px solid rgba(255, 255, 255, 0.1); transition: all 0.1s ease;
            }
            .macro-hud-chip.active {
                background: rgb(var(--accent-600) / 0.8); color: #fff;
                border-color: rgb(var(--accent-400)); box-shadow: 0 0 8px rgb(var(--accent-500) / 0.5);
            }
            .macro-hud-status {
                width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
                font-size: 11px; font-weight: bold; margin-left: 2px; transition: all 0.1s ease;
            }
            .macro-hud-status.ok {
                background: #10b981; color: #ffffff; box-shadow: 0 0 8px rgba(16, 185, 129, 0.6);
            }
            .macro-hud-status.fail {
                background: #ef4444; color: #ffffff; box-shadow: 0 0 8px rgba(239, 68, 68, 0.6);
            }

            .macro-btn-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; background: rgb(var(--neutral-800) / 0.5); padding: 4px 6px; border-radius: 6px; border: 1px solid rgb(var(--neutral-700)); }
            .macro-btn-group .pcmc-btn { padding: 4px 10px; font-size: 11px; white-space: nowrap; }
            .macro-group-label { font-size: 10px; font-weight: bold; color: rgb(var(--neutral-400)); margin-right: 6px; margin-left: 2px; letter-spacing: 0.5px; }
            .macro-action-hint { flex-grow: 1; text-align: right; align-self: center; font-size: 11px; color: rgb(var(--neutral-400)); font-style: italic; padding-right: 5px; opacity: 0.8; }
        `;
        const styleSheet = document.createElement('style');
        styleSheet.id = 'macros-styles';
        styleSheet.textContent = styles;
        document.head.appendChild(styleSheet);

        const hide = (modal) => { modal.style.display = 'none'; };
        [paramSelector, varSelector].forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) hide(modal);
            });
        });
        paramSelector.querySelector('#macros-param-selector-close').addEventListener('click', () => hide(paramSelector));
        varSelector.querySelector('#macros-variable-selector-cancel').addEventListener('click', () => hide(varSelector));
    }

    function isEditorDirty() {
        const index = state.currentlyEditingMacroIndex;
        if (index === null) return state.actions.length > 0 || state.variables.length > 0;
        const macro = state.savedMacros[index];
        if (!macro) return false;
        return JSON.stringify([macro.actions || [], macro.variables || []]) !== JSON.stringify([state.actions, state.variables]);
    }

    function confirmDiscardChanges(proceed) {
        if (!isEditorDirty()) {
            proceed();
            return;
        }
        showConfirm(t('msg_unsaved_confirm'), proceed);
    }

    /**
     * Public API for other mods.
     * `run` accepts a macro id (number) or a name; `stop` cancels the running macro.
     * Events on window: 'pcmc:macro-started' / 'pcmc:macro-finished' with detail { name, id, commandId, completed }.
     */
    window.PCMC_Macros = {
        version: VERSION,
        events: { started: EVENT_STARTED, finished: EVENT_FINISHED },
        list: () => state.savedMacros.map(m => ({ id: m.id, name: m.name, hotkey: m.hotkey || null, commandId: getMacroCommandId(m) })),
        run: (idOrName) => playMacroForSaved(state.savedMacros.find(m => m.id === idOrName || m.name === idOrName) || null),
        stop: () => abortRun(state.activeRun, t('msg_cancel_user')),
        isPlaying: () => Boolean(state.activeRun),
        toggle: () => triggerButton.click(),
        utils: { evaluateMath, computePasteValue, resolveVariables, parseNumber, compareValues, validateActions, sanitizeMacro, commandKey, controlToParam }
    };

    log(`v${VERSION} initialized.`);
}})();
