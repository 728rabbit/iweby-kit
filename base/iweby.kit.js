// iWeby Kit - Browser-side UI and application utility library.
class iwebyKit {
    constructor() {
        // Current active language code ('en' | 'zh_hant' | 'zh_hans')
        this.currentLangCode = 'en';

        // i18n dictionary keyed by language code
        this.language = {
            en: {
                pleaseSelect: 'Please Select',
                noRecordFound: 'No record found',
                btnConfirm: 'OK',
                btnYes: 'Yes',
                btnNo: 'No',
                errorFileType: 'File type is not allowed.',
                errorMaxFileSize: 'Maximum allowed file size is {num}M.',
                errorRequiredAll: 'Please fill out all required fields correctly.',
                errorRequired: 'Please fill out this field correctly.',
                errorPasswordFormat: 'Password must contain at least 6 characters, including upper/lowercase and numbers (e.g. Abc123).',
                errorEmailFormat: 'Invalid email address format.',
                errorNumberFormat: 'Invalid number format.',
                errorDateFormat: 'Invalid date format.',
                errorTimeFormat: 'Invalid time format.',
                errorGE0: 'Value must be greater than or equal to 0.',
                errorGT0: 'Value must be greater than 0.'
            },
            zh_hant: {
                pleaseSelect: '請選擇',
                noRecordFound: '找不到相關記錄',
                btnConfirm: '確定',
                btnYes: '是',
                btnNo: '否',
                errorFileType: '不允許的檔案類型。',
                errorMaxFileSize: '檔案大小不能超過{num}M。',
                errorRequiredAll: '請正確填寫所有必須欄位。',
                errorRequired: '請正確填寫此欄位。',
                errorPasswordFormat: '密碼必須至少包含6個字符，包括大寫/小寫和數字(例如Abc123)。',
                errorEmailFormat: '無效的郵件地址格式。',
                errorNumberFormat: '無效的數字格式。',
                errorDateFormat: '無效的日期格式。',
                errorTimeFormat: '無效的時間格式。',
                errorGE0: '數值必須大於或等於 0。',
                errorGT0: '數值必須大於 0。'
            },
            zh_hans: {
                pleaseSelect: '请选择',
                noRecordFound: '找不到相关记录',
                btnConfirm: '确定',
                btnYes: '是',
                btnNo: '否',
                errorFileType: '不允许的档案类型。',
                errorMaxFileSize: '档案大小不能超过{num}M。',
                errorRequiredAll: '请正确填写所有必须栏位。',
                errorRequired: '请正确填写此栏位。',
                errorPasswordFormat: '密码必须至少包含6个字符，包括大写/小写和数字(例如Abc123)。',
                errorEmailFormat: '无效的邮件地址格式。',
                errorNumberFormat: '无效的数字格式。',
                errorDateFormat: '无效的日期格式。',
                errorTimeFormat: '无效的时间格式。',
                errorGE0: '数值必须大于或等于 0。',
                errorGT0: '数值必须大于 0。'
            }
        };

        // External dependencies, to be lazily loaded (e.g., MD5 helper, CSRF token)
        this.md5 = null;
        this.csrfToken = null;

        // Cached viewport width (used to detect responsive breakpoint changes)
        this.viewerWidth = 0;

        // Debounce timers
        this.resizeTimer = null;
        this.scrollTimer = null;

        // Per-element autocomplete timers; WeakMap avoids leaking detached DOM nodes
        this.autocompleteTimers = new WeakMap();

        // Busy/loading overlay state (support nested busy calls via counter)
        this.busyTimer = null;
        this.isBusy = false;
        this.busyCount = 0;

        // Lazy-initialized picker instances
        this.datePicker = null;
        this.timePicker = null;

        // File uploader state:
        //   uploaderOptions  - per-uploader configuration
        //   uploaderFiles    - accepted files per uploader
        //   uploaderFilesIgnore - files flagged to be ignored on next submit
        this.uploaderOptions = {};
        this.uploaderFiles = {};
        this.uploaderFilesIgnore = {};
        // Prevent the same upload queue from being started more than once concurrently.
        this.uploaderActiveQueues = new Set();

        // Event registry: map of "event:key" -> handler(s)
        // eventMap holds the lookup; eventListeners holds bound listeners for later removal
        this.eventMap = {};
        this.eventListeners = {};
        // Prevent duplicate submit/reset listeners when initForm() is called repeatedly.
        this.initializedForms = new WeakSet();

        // Guard flags to ensure one-time initialization
        this.initBound = false;
        this.bodyBound = false;
        this.maliciousInputFilterBound = false;
        this.maliciousInputFilterIgnoreScriptIframe = false;
    }
    
    
    /**
    * Initialize the kit: language, CSRF token, body/components, layout hooks,
    * responsive handling, and global resize/scroll listeners.
    * Safe to call multiple times (guarded by initBound).
    *
    * @returns {iwebyKit} this
    */
    init() {
        const thisInstance = this;
        if (thisInstance.initBound) {
            return thisInstance;
        }
        thisInstance.initBound = true;

        // Lazy-load the MD5 helper if available.
        if (!thisInstance.md5 && (typeof iMD5 !== 'undefined')) {
            thisInstance.md5 = new iMD5();
        }

        const BREAKPOINTS = { DESKTOP: 900, TABLET: 600 };
        const MODES = ['desktop', 'tablet', 'mobile'];

        /**
        * Apply the responsive mode class to the viewer element.
        * @param {number} width - Viewer width in px.
        */
        const setViewMode = (width) => {
            const viewer = document.querySelector('div.iweby-viewer');
            if (!viewer) { return; }

            MODES.forEach(mode => viewer.classList.remove(mode));
            let modeClass;
            if (width >= BREAKPOINTS.DESKTOP) {
                modeClass = 'desktop';
            } else if (width >= BREAKPOINTS.TABLET) {
                modeClass = 'tablet';
            } else {
                modeClass = 'mobile';
            }
            viewer.classList.add(modeClass);
        };

        /**
         * Call a global function by name if it exists.
         * NOTE: only intended for iweby* hooks; do not pass untrusted names.
         * @param {string} func
         * @param {...*} args
         */
        const safeCallFunc = (func, ...args) => {
            if (typeof window[func] === 'function') {
                window[func](...args);
            }
        };

        /**
         * DOM-ready initialization.
         */
        const initializeDOM = () => {
            // Resolve common BCP 47 language tags to the supported language keys.
            const defaultLang = (document.documentElement.lang || 'en').trim().toLowerCase();
            const langParts = defaultLang.replace(/_/g, '-').split('-').filter(Boolean);
            let htmlLang = (langParts[0] || 'en');
            if (htmlLang === 'zh') {
                const isTraditional = langParts.some(part => ['hant', 'tw', 'hk', 'mo'].includes(part));
                htmlLang = (isTraditional ? 'zh_hant' : 'zh_hans');
            }
            if (!thisInstance.isValue(thisInstance.language[htmlLang])) {
                htmlLang = 'en';
            }
            thisInstance.currentLangCode = htmlLang;

            // Compute a derived CSRF token from the meta tag, if present.
            const metaToken = document.querySelector('meta[name="csrf-token"]');
            const csrfTokenContent = (metaToken ? metaToken.content : '');
            if (thisInstance.isValue(csrfTokenContent) && thisInstance.md5) {
                const hostname = (location.hostname || '/');
                thisInstance.csrfToken = thisInstance.md5.hash(
                    thisInstance.md5.hash('iweby@' + hostname) + '@' + csrfTokenContent
                );
            }

            thisInstance.initBody();
            thisInstance.initComponent();

            const viewerEl = document.querySelector('div.iweby-viewer');
            thisInstance.viewerWidth = (viewerEl ? (parseInt(viewerEl.offsetWidth, 10) || 0) : 0);

            // Delay layout hooks slightly so styles have settled.
            setTimeout(() => {
                // NOTE: if viewer is absent, this equals window.innerWidth, which
                // may not represent the scrollbar width. Guard if needed.
                if (thisInstance.viewerWidth > 0) {
                    document.body.style.setProperty(
                        '--iscrollbar-width',
                        (window.innerWidth - thisInstance.viewerWidth) + 'px'
                    );
                }

                setViewMode(thisInstance.viewerWidth);
                thisInstance.responsive();
                thisInstance.responsiveTable();

                safeCallFunc('iwebyCommonLayout', thisInstance.viewerWidth);
                safeCallFunc('iwebyLayout', thisInstance.viewerWidth);
                safeCallFunc('iwebyChildLayout', thisInstance.viewerWidth);
                safeCallFunc('iwebyExtraLayout', thisInstance.viewerWidth);

                safeCallFunc('iwebyCommonFunc');
                safeCallFunc('iwebyFunc');
                safeCallFunc('iwebyChildFunc');
                safeCallFunc('iwebyExtraFunc');
            }, 100);
        };

        /**
        * Load-time initialization (fires after all resources are loaded).
        */
        const initializeLoad = () => {
            setTimeout(() => {
                safeCallFunc('iwebyCommonLayoutEnd', thisInstance.viewerWidth);
                safeCallFunc('iwebyLayoutEnd', thisInstance.viewerWidth);
                safeCallFunc('iwebyChildLayoutEnd', thisInstance.viewerWidth);
                safeCallFunc('iwebyExtraLayoutEnd', thisInstance.viewerWidth);

                safeCallFunc('iwebyCommonFuncEnd');
                safeCallFunc('iwebyFuncEnd');
                safeCallFunc('iwebyChildFuncEnd');
                safeCallFunc('iwebyExtraFuncEnd');

                if (typeof thisInstance.copyright === 'function') {
                    thisInstance.copyright();
                }
            }, 100);
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initializeDOM, { once: true });
        } else {
            initializeDOM();
        }

        if (document.readyState === 'complete') {
            initializeLoad();
        } else {
            window.addEventListener('load', initializeLoad, { once: true });
        }

        // Debounced resize handler.
        window.addEventListener('resize', () => {
            clearTimeout(thisInstance.resizeTimer);
            thisInstance.resizeTimer = setTimeout(() => {
                const viewerEl = document.querySelector('div.iweby-viewer');
                const newWidth = (viewerEl ? viewerEl.offsetWidth : 0);
                if (thisInstance.viewerWidth !== newWidth) {
                    thisInstance.viewerWidth = newWidth;
                    setViewMode(thisInstance.viewerWidth);
                    thisInstance.responsive();
                    thisInstance.responsiveTable();
                    safeCallFunc('iwebyCommonLayout', thisInstance.viewerWidth);
                    safeCallFunc('iwebyLayout', thisInstance.viewerWidth);
                    safeCallFunc('iwebyChildLayout', thisInstance.viewerWidth);
                    safeCallFunc('iwebyExtraLayout', thisInstance.viewerWidth);
                }
            }, 100);
        });

        // Debounced scroll handler.
        window.addEventListener('scroll', () => {
            clearTimeout(thisInstance.scrollTimer);
            thisInstance.scrollTimer = setTimeout(() => {
                safeCallFunc('iwebyCommonScroll', window.scrollY);
                safeCallFunc('iwebyScroll', window.scrollY);
                safeCallFunc('iwebyChildScroll', window.scrollY);
                safeCallFunc('iwebyExtraScroll', window.scrollY);
            }, 100);
        });

        return thisInstance;
    }
    

    /**
    * Initialize body-level behavior:
    *   - wrap body content in div.iweby-viewer
    *   - bind click / input / change delegated handlers
    *   - apply persisted font-size preference
    *   - file preview rendering
    *
    * Safe to call multiple times (guarded by bodyBound).
    */
    initBody() {
        const thisInstance = this;
        if (thisInstance.bodyBound) { return; }
        thisInstance.bodyBound = true;

        // Debounce delays (ms) used by delegated handlers.
        const AUTOCOMPLETE_DELAY = 300;   // autocomplete request debounce
        const SCROLL_DELAY = 100;         // scroll handler debounce
        const RESIZE_DELAY = 100;         // resize handler debounce

        // Allowed font-size tokens (also used as CSS class prefixes).
        const FONT_SIZES = ['small', 'middle', 'large'];
        const fontSizeClasses = FONT_SIZES.map(s => s + '-font');

        document.body.classList.add('iweby');

        const fontButtons = document.querySelectorAll('a.font-switch');

        // ---- Wrap body content in .iweby-viewer ----
        const wrapper = document.createElement('div');
        wrapper.classList.add('iweby-viewer');
        const bodyChildren = Array.from(document.body.childNodes);
        bodyChildren.forEach(function(node) {
            if (node.nodeType === Node.ELEMENT_NODE) {
                // Skip script/style-like nodes; move everything else.
                if (!['SCRIPT', 'NOSCRIPT', 'STYLE'].includes(node.tagName.toUpperCase())) {
                    wrapper.appendChild(node);
                }
            } else if (node.nodeType === Node.COMMENT_NODE) {
                wrapper.appendChild(node);
            } else if (node.nodeType === Node.TEXT_NODE) {
                // Keep non-whitespace text nodes.
                if (node.textContent.trim() !== '') {
                    wrapper.appendChild(node);
                }
            }
        });
        if (wrapper.childNodes.length > 0) {
            document.body.prepend(wrapper);
        }

        // ---- Delegated click handler ----
        document.addEventListener('click', function(e) {
            const target = ((e.target instanceof Element) ? e.target : (e.target && e.target.parentElement));
            if (!target) { return; }

            // Anchor with no/placeholder href: prevent default and route actions.
            if (target.closest('a')) {
                const href = target.closest('a').getAttribute('href');
                if (!thisInstance.isValue(href) ||
                    thisInstance.isMatch(href, '#') ||
                    thisInstance.isMatch(href, 'javascript:void(0);') ||
                    thisInstance.isMatch(href, 'javascript:void(0)')) {
                    e.preventDefault();

                    if (target.closest('div.iweby-tips-message')) {
                        const tips = target.closest('div.iweby-tips-message');
                        tips.classList.remove('error');
                        tips.classList.remove('success');
                        tips.innerHTML = '';
                    }

                    else if (target.closest('a.fill-reset')) {
                        const ac = target.closest('div.iweby-input-autocomplete');
                        if (!ac) { return; }
                        
                        const fillID = ac.querySelector('input.fill-id');
                        const fillText = ac.querySelector('input.fill-text');
                        const fillReset = ac.querySelector('a.fill-reset');
                        if (!fillID || !fillText) { return; }

                        fillID.value = '';
                        fillText.value = '';
                        fillText.readOnly = false;
                        if (fillReset) { fillReset.remove(); }

                        // Notify listeners that values were cleared.
                        fillID.dispatchEvent(new Event('change', { bubbles: true }));
                        fillText.dispatchEvent(new Event('input', { bubbles: true }));

                        const removeCallBack = fillID.getAttribute('data-rfunc');
                        if (typeof window[removeCallBack] === 'function') {
                            window[removeCallBack](fillID);
                        }
                    }

                    else if (target.closest('a.font-switch')) {
                        // Read data attributes from the matched anchor, not from
                        // its nested icon/span (which may be the actual event target).
                        const fontSwitch = target.closest('a.font-switch');
                        const newFontSize = fontSwitch.getAttribute('data-size');
                        if (FONT_SIZES.includes(newFontSize)) {
                            thisInstance.setCookie('iweb_font_size', newFontSize);
                            document.documentElement.classList.remove(...fontSizeClasses);
                            document.documentElement.classList.add(newFontSize + '-font');
                            fontButtons.forEach(function(el) {
                                el.classList.toggle('current', thisInstance.isMatch(el.getAttribute('data-size'), newFontSize));
                            });
                        }
                    }

                    else if (target.closest('a.control-stretch')) {
                        // Toggle the expand widget that contains this link.
                        const stretchLink = target.closest('a.control-stretch');
                        const expand = stretchLink.closest('div.widget.expand');
                        if (expand) {
                            expand.classList.toggle('show');
                        }
                    }
                }
            }

            // Password visibility toggle.
            if (target.closest('button.switch-pwd-type')) {
                const inputWrap = target.closest('div.iweby-input');
                if (!inputWrap) { return; }
                const InputPwd = inputWrap.querySelector('input');
                if (!InputPwd) { return; }
                const ShowIconPwd = inputWrap.querySelector('i.show');
                const HideIconPwd = inputWrap.querySelector('i.hide');
                if (thisInstance.isMatch(InputPwd.type, 'password')) {
                    InputPwd.type = 'text';
                    if (ShowIconPwd) ShowIconPwd.style.display = 'block';
                    if (HideIconPwd) HideIconPwd.style.display = 'none';
                } else {
                    InputPwd.type = 'password';
                    if (ShowIconPwd) ShowIconPwd.style.display = 'none';
                    if (HideIconPwd) HideIconPwd.style.display = 'block';
                }
            }

            // Close autocomplete dropdowns when clicking outside them.
            if (!target.closest('div.iweby-input-autocomplete')) {
                document.querySelectorAll('div.iweby-input-autocomplete ul.fill-options').forEach(function(el) { el.remove(); });
            }

            // ---- Custom select ----
            if (!target.closest('div.iweby-select')) {
                document.querySelectorAll('div.iweby-select').forEach(function(el) { el.classList.remove('show'); });
            } else {
                const selectWrap = target.closest('div.iweby-select');
                const virtualOptions = selectWrap.querySelector('div.virtual > div.options > ul');
                if (thisInstance.isValue(virtualOptions)) {
                    // Toggle dropdown when clicking the result anchor. Disabled
                    // selects remain closed, matching the native control.
                    if (target.closest('a.result')) {
                        const nativeSelect = selectWrap.querySelector('div.real > select');
                        if (nativeSelect && nativeSelect.matches(':disabled')) {
                            selectWrap.classList.remove('show');
                        } else {
                            selectWrap.classList.toggle('show');
                        }
                    }

                    // Close other selects whose data-index differs.
                    const currentIndex = virtualOptions.getAttribute('data-index');
                    document.querySelectorAll('div.iweby-select').forEach(function(otherSelector) {
                        const otherOptions = otherSelector.querySelector('div.virtual > div.options > ul');
                        if (otherOptions) {
                            if (!thisInstance.isMatch(otherOptions.getAttribute('data-index'), currentIndex)) {
                                otherSelector.classList.remove('show');
                            }
                        }
                    });

                    // Handle option selection.
                    // Optgroup headings have no data-value/data-option-index and are ignored.
                    const optionAnchor = target.closest('li.node > a[data-value][data-option-index]');
                    if (optionAnchor) {
                        const isMultiple = selectWrap.classList.contains('iweby-select-multiple');
                        const selectElement = selectWrap.querySelector('div.real > select');
                        if (!selectElement) { return; }

                        // Resolve the exact native option by index. This also handles
                        // duplicate option values and detects disabled options reliably.
                        const optionIndex = Number(optionAnchor.getAttribute('data-option-index'));
                        const nativeOption = (
                            Number.isInteger(optionIndex) && optionIndex >= 0
                                ? selectElement.options[optionIndex]
                                : null
                        );
                        if (!nativeOption) { return; }

                        const optionParent = nativeOption.parentElement;
                        const isOptionDisabled = (
                            selectElement.matches(':disabled') ||
                            nativeOption.matches(':disabled') ||
                            (optionParent && optionParent.tagName === 'OPTGROUP' && optionParent.disabled)
                        );

                        // Keep the virtual UI in sync if disabled state changes dynamically.
                        const optionLi = optionAnchor.closest('li.node');
                        if (optionLi) {
                            optionLi.classList.toggle('node-disabled', Boolean(isOptionDisabled));
                        }
                        optionAnchor.setAttribute('aria-disabled', String(Boolean(isOptionDisabled)));
                        optionAnchor.style.opacity = isOptionDisabled ? '0.5' : '';
                        optionAnchor.style.cursor = isOptionDisabled ? 'not-allowed' : '';

                        // Disabled options remain visible but can never be selected.
                        if (isOptionDisabled) { return; }

                        if (isMultiple) {
                            // Toggle this exact option. Using the option element
                            // avoids accidentally selecting duplicate values.
                            nativeOption.selected = !nativeOption.selected;
                        } else {
                            selectWrap.classList.remove('show');
                            // Select this exact option, even when values are duplicated.
                            nativeOption.selected = true;
                        }

                        selectElement.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                } else {
                    // No virtual options: close all selects.
                    document.querySelectorAll('div.iweby-select').forEach(function(el) { el.classList.remove('show'); });
                }
            }
        });

        // ---- Delegated input handler ----
        document.addEventListener('input', function(e) {
            const target = ((e.target instanceof Element) ? e.target : (e.target && e.target.parentElement));
            if (!target) { return; }

            // Clear field error state on input.
            if (target.closest('div.iweby-input')) {
                const inputWrap = target.closest('div.iweby-input');
                inputWrap.classList.remove('error');
                const oriSmallTips = inputWrap.querySelector('small.tips');
                if (oriSmallTips) { oriSmallTips.remove(); }
            }

            // ---- Color input sync ----
            if (target.closest('div.iweby-input-color')) {
                const colorWrap = target.closest('div.iweby-input-color');
                if (thisInstance.isMatch(target.type, 'color')) {
                    const textInput = colorWrap.querySelector('input[type="text"]');
                    if (textInput && /^#[0-9A-F]{6}$/i.test(target.value)) {
                        textInput.value = target.value;
                    }
                } else {
                    const colorInput = colorWrap.querySelector('input[type="color"]');
                    if (!target.value.startsWith('#')) {
                        target.value = '#' + target.value;
                    }
                    if (colorInput && /^#[0-9A-F]{6}$/i.test(target.value)) {
                        colorInput.value = target.value;
                    }
                }
            }

            // ---- Autocomplete ----
            else if (target.closest('div.iweby-input-autocomplete') && target.closest('input.fill-text')) {
                const ac = target.closest('div.iweby-input-autocomplete');
                if (!ac) { return; }
                const timerKey = target;
                clearTimeout(thisInstance.autocompleteTimers.get(timerKey));
                thisInstance.autocompleteTimers.set(timerKey, setTimeout(() => {
                    if (!ac.isConnected || !target.isConnected) { return; }

                    ac.classList.remove('error');
                    const oriSmallTips = ac.querySelector('small.tips');
                    if (oriSmallTips) { oriSmallTips.remove(); }
                    const oriFillOptions = ac.querySelector('ul.fill-options');
                    if (oriFillOptions) { oriFillOptions.remove(); }

                    // Collect extra payload from data-param1..5 attributes.
                    // Format: "key:value" — split on the first ':' so values may contain ':'.
                    const extraPayload = {};
                    const fillIdInput = ac.querySelector('input.fill-id');
                    if (!fillIdInput) { return; }
                    for (let i = 1; i <= 5; i++) {
                        const param = fillIdInput.getAttribute('data-param' + i);
                        if (thisInstance.isValue(param)) {
                            const idx = param.indexOf(':');
                            if (idx > -1) {
                                extraPayload[param.slice(0, idx)] = param.slice(idx + 1);
                            }
                        }
                    }

                    const keywords = target.value;
                    const url = fillIdInput.getAttribute('data-url');
                    if (!thisInstance.isValue(keywords) || !thisInstance.isValue(url)) { return; }

                    const requestData = {
                        url: url,
                        payload: Object.assign({ keywords: keywords }, extraPayload),
                        showBusy: false
                    };

                    thisInstance.doRequest(requestData, function(responseData) {
                        if (!ac.isConnected || target.value !== keywords) { return; }

                        // Normalize response to an array of items.
                        let items = [];
                        if (Array.isArray(responseData)) {
                            items = responseData;
                        } else if (responseData && (typeof responseData === 'object')) {
                            items = Object.values(responseData);
                        }

                        const fillOptions = document.createElement('ul');
                        fillOptions.classList.add('fill-options');

                        if (items.length > 0) {
                            items.forEach(function(value) {
                                const li = document.createElement('li');
                                const a = document.createElement('a');
                                a.setAttribute('data-id', value.id);
                                a.setAttribute('data-value', (thisInstance.isValue(value.value) ? value.value : value.name));
                                a.textContent = value.name;

                                // NOTE: no debounce here; selection should feel immediate.
                                a.addEventListener('click', function(e1) {
                                    e1.preventDefault();
                                    const clicked = e1.target.closest('a');
                                    if (!clicked) { return; }
                                    const acInner = clicked.closest('div.iweby-input-autocomplete');
                                    if (!acInner) { return; }

                                    const orifillReset = acInner.querySelector('a.fill-reset');
                                    if (orifillReset) { orifillReset.remove(); }

                                    const fillID = acInner.querySelector('input.fill-id');
                                    const fillText = acInner.querySelector('input.fill-text');
                                    if (!fillID || !fillText) { return; }

                                    fillID.value = (clicked.getAttribute('data-id') || '');
                                    fillText.value = (clicked.getAttribute('data-value') || '');
                                    fillText.readOnly = true;

                                    // Add reset link.
                                    const fillReset = document.createElement('a');
                                    fillReset.classList.add('fill-reset');
                                    const fillResetIcon = document.createElement('i');
                                    fillResetIcon.classList.add('fa', 'fa-times');
                                    fillResetIcon.style.color = '#d73d32';
                                    fillReset.appendChild(fillResetIcon);
                                    acInner.appendChild(fillReset);

                                    acInner.classList.remove('error');
                                    const oriTips = acInner.querySelector('small.tips');
                                    if (oriTips) { oriTips.remove(); }
                                    const oriOpts = acInner.querySelector('ul.fill-options');
                                    if (oriOpts) { oriOpts.remove(); }

                                    const selectCallBack = fillID.getAttribute('data-sfunc');
                                    if (typeof window[selectCallBack] === 'function') {
                                        window[selectCallBack](fillID.value, fillID);
                                    }
                                });

                                li.appendChild(a);
                                fillOptions.appendChild(li);
                            });
                        } else {
                            const li = document.createElement('li');
                            li.classList.add('empty');
                            li.textContent = thisInstance.language[thisInstance.currentLangCode]['noRecordFound'];
                            fillOptions.appendChild(li);
                        }

                        ac.appendChild(fillOptions);
                    });
                }, AUTOCOMPLETE_DELAY));
            }

            // ---- Custom select filter ----
            else if (target.closest('div.iweby-select') && target.closest('li.filter')) {
                const fkw = target.value;
                const selectWrap = target.closest('div.iweby-select');
                if (thisInstance.isValue(fkw)) {
                    selectWrap.querySelectorAll('div.virtual > div.options ul > li.node > a').forEach(function(anchor) {
                        const textContent = (anchor.textContent || anchor.innerText);
                        if (textContent.toLowerCase().indexOf(fkw.toLowerCase()) > -1) {
                            anchor.parentElement.classList.remove('hide');
                            const parentNode = anchor.closest('li.node-parent');
                            if (parentNode) { parentNode.classList.remove('hide'); }
                        } else {
                            anchor.parentElement.classList.add('hide');
                        }
                    });
                } else {
                    selectWrap.querySelectorAll('div.virtual > div.options ul > li.node').forEach(function(nodeElement) {
                        nodeElement.classList.remove('hide');
                    });
                }
            }
        });

        // ---- Delegated change handler ----
        document.addEventListener('change', function(e) {
            const target = ((e.target instanceof Element) ? e.target : (e.target && e.target.parentElement));
            if (!target) { return; }

            // ---- Custom select sync ----
            if (target.closest('div.iweby-select')) {
                const selectWrap = target.closest('div.iweby-select');
                selectWrap.classList.remove('error');
                const oriSmallTips = selectWrap.querySelector('small.tips');
                if (oriSmallTips) { oriSmallTips.remove(); }

                const selectElement = selectWrap.querySelector('div.real > select');
                if (!selectElement || target !== selectElement) { return; }

                // Update each virtual option from its exact native option index.
                // This handles duplicate values and valid empty-string values.
                const selectedLabels = [];
                const virtualAnchors = selectWrap.querySelectorAll(
                    'div.virtual > div.options ul > li > a[data-option-index]'
                );
                virtualAnchors.forEach(function(anchor) {
                    const optionIndex = Number(anchor.getAttribute('data-option-index'));
                    const nativeOption = (
                        (Number.isInteger(optionIndex) && optionIndex >= 0)
                            ? selectElement.options[optionIndex]
                            : null
                    );
                    const isSelected = Boolean(nativeOption && nativeOption.selected);
                    const optionLi = anchor.closest('li.node');
                    if (optionLi) {
                        optionLi.classList.toggle('node-selected', isSelected);
                    }
                    if (isSelected) {
                        selectedLabels.push((anchor.textContent || '').trim());
                    }
                });

                const selectedOptionLabel = (selectedLabels.length > 0
                    ? selectedLabels.join(', ')
                    : (thisInstance.isValue(selectElement.getAttribute('data-default'))
                        ? selectElement.getAttribute('data-default')
                        : thisInstance.language[thisInstance.currentLangCode]['pleaseSelect']));

                const resultAnchor = selectWrap.querySelector('div.virtual > a.result');
                if (resultAnchor) {
                    resultAnchor.textContent = selectedOptionLabel;
                    resultAnchor.setAttribute('aria-disabled', String(selectElement.matches(':disabled')));
                }
            }

            // ---- File input preview ----
            else if (target.closest('div.iweby-input-file') && !target.closest('div.iweby-files-dropzone')) {
                const wrapper = target.closest('div.iweby-input-file');
                renderFilePreview(wrapper);
            }

            // ---- Checkbox group ----
            else if (target.closest('div.iweby-checkbox')) {
                const root = target.getRootNode();
                const candidates = ((root && typeof root.querySelectorAll === 'function')
                    ? Array.from(root.querySelectorAll('input[type="checkbox"]'))
                    : []);
                if (!candidates.includes(target)) { candidates.push(target); }
                const relatedObject = (target.name
                    ? candidates.filter(checkbox => checkbox.name === target.name && checkbox.form === target.form)
                    : [target]);

                relatedObject.forEach(function(relatedCheckbox) {
                    const cbWrap = relatedCheckbox.closest('div.iweby-checkbox');
                    if (!cbWrap) { return; }
                    cbWrap.classList.toggle('checked', relatedCheckbox.checked);
                    cbWrap.classList.remove('error');
                });
                if (target.closest('div.iweby-checkbox-set')) {
                    const oriSmallTips = target.closest('div.iweby-checkbox-set').querySelector('small.tips');
                    if (oriSmallTips) { oriSmallTips.remove(); }
                }
            }

            // ---- Radio group ----
            else if (target.closest('div.iweby-radio')) {
                const root = target.getRootNode();
                const candidates = ((root && typeof root.querySelectorAll === 'function')
                    ? Array.from(root.querySelectorAll('input[type="radio"]'))
                    : []);
                if (!candidates.includes(target)) { candidates.push(target); }
                const relatedObject = (target.name
                    ? candidates.filter(radio => radio.name === target.name && radio.form === target.form)
                    : [target]);

                // The browser already enforces native radio selection. Only mirror
                // the actual checked state; never compare values case-insensitively.
                relatedObject.forEach(function(relatedRadio) {
                    const rbWrap = relatedRadio.closest('div.iweby-radio');
                    if (!rbWrap) { return; }
                    rbWrap.classList.toggle('checked', relatedRadio.checked);
                    rbWrap.classList.remove('error');
                });
                if (target.closest('div.iweby-radio-set')) {
                    const oriSmallTips = target.closest('div.iweby-radio-set').querySelector('small.tips');
                    if (oriSmallTips) { oriSmallTips.remove(); }
                }
            }
        });

        // ---- Apply persisted font size ----
        const defaultFontSize = thisInstance.getCookie('iweb_font_size');
        // Treat persisted value as untrusted: only known tokens are accepted.
        if (FONT_SIZES.includes(defaultFontSize)) {
            document.documentElement.classList.remove(...fontSizeClasses);
            document.documentElement.classList.add(defaultFontSize + '-font');
            fontButtons.forEach(function(btn) {
                btn.classList.toggle('current', thisInstance.isMatch(btn.getAttribute('data-size'), defaultFontSize));
            });
        }

        /**
         * Render a preview list for the selected files of a file input.
         * Declared as a function so it is hoisted and available to the change
         * handler registered above.
         * @param {HTMLElement} wrapper - The div.iweby-input-file container.
         */
        function renderFilePreview(wrapper) {
            const inputEl = wrapper.querySelector('input[type="file"]');
            if (!inputEl) { return; }

            const oldPreview = wrapper.querySelector('div.preview');
            if (oldPreview) { oldPreview.remove(); }

            const files = Array.from(inputEl.files || []);
            if (files.length === 0) { return; }

            const previewArea = document.createElement('div');
            previewArea.classList.add('preview');

            files.forEach(function(file, i) {
                const blockdiv = document.createElement('div');
                const span = document.createElement('span');

                span.textContent = file.name;
                span.addEventListener('click', function(ev) {
                    ev.stopPropagation();
                    const blobURL = URL.createObjectURL(file);
                    window.open(blobURL, '_blank', 'noopener,noreferrer');
                    // Revoke after a delay to let the new tab load.
                    setTimeout(() => URL.revokeObjectURL(blobURL), 10000);
                });

                const deleteBtn = document.createElement('a');
                deleteBtn.setAttribute('data-index', i);
                deleteBtn.innerHTML = '<i class="fa fa-times" aria-hidden="true"></i>';
                deleteBtn.addEventListener('click', function(ev) {
                    ev.stopPropagation();
                    const idx = parseInt(deleteBtn.getAttribute('data-index'), 10);
                    const currentFiles = Array.from(inputEl.files || []);
                    if (!Number.isNaN(idx) && idx >= 0 && idx < currentFiles.length) {
                        currentFiles.splice(idx, 1);
                    }
                    // Replace the input with a fresh one carrying the updated FileList.
                    const newInput = inputEl.cloneNode(false);
                    const dt = new DataTransfer();
                    currentFiles.forEach(f => dt.items.add(f));
                    newInput.files = dt.files;
                    inputEl.parentNode.replaceChild(newInput, inputEl);

                    renderFilePreview(wrapper);
                });

                blockdiv.appendChild(span);
                blockdiv.appendChild(deleteBtn);
                previewArea.appendChild(blockdiv);
            });

            wrapper.appendChild(previewArea);
        }
    }


    /**
    * Initialize components: form controls, flex lists, editors, responsive
    * tables, iframes/videos, and forms.
    *
    * NOTE: inputBox/selectBox/checkBox/radioBox must be idempotent (guard with
    * an internal 'inited' marker) because initComponent may run more than once
    * (e.g. after an AJAX dialog is opened).
    */
    initComponent() {
        const thisInstance = this;
        
        // Delay (ms) before initializing iframes/videos/responsive layouts.
        const IFRAME_INIT_DELAY = 500;

        // Form-control wrappers (must be idempotent internally).
        thisInstance.inputBox();
        thisInstance.selectBox();
        thisInstance.checkBox();
        thisInstance.radioBox();

        // Defer iframe/video/responsive init until layout has settled.
        setTimeout(() => {
            thisInstance.iframe();
            thisInstance.video();
            thisInstance.responsive();
        }, IFRAME_INIT_DELAY);

        // ---- ul.iweby-flex: apply data-gap as CSS gap ----
        const uls = document.querySelectorAll('ul.iweby-flex');
        uls.forEach(ul => {
            const gap = ul.dataset.gap;
            // Only numeric values are accepted (e.g. "10", "1.5"); "10px" is ignored.
            if (thisInstance.isNumber(gap) && !ul.classList.contains('inited')) {
                ul.style.gap = Math.max(0, parseFloat(gap)) + 'px';
                ul.removeAttribute('data-gap');
                ul.classList.add('inited');
            }
        });

        // ---- div.iweby-editor: add clearboth before/after content ----
        const editors = document.querySelectorAll('div.iweby-editor');
        editors.forEach(editor => {
            if (editor.classList.contains('inited')) { return; }

            const clearBefore = document.createElement('div');
            clearBefore.className = 'clearboth';
            editor.insertAdjacentElement('afterbegin', clearBefore);

            const clearAfter = document.createElement('div');
            clearAfter.className = 'clearboth';
            editor.insertAdjacentElement('beforeend', clearAfter);

            editor.classList.add('inited');
        });

        // ---- table.iweby-table: wrap cell contents in a div ----
        const rtable = document.querySelectorAll('table.iweby-table');
        rtable.forEach(function(table) {
            // Skip tables already processed (avoids re-scanning large tables).
            if (table.classList.contains('inited')) { return; }

            table.querySelectorAll('th, td').forEach(cell => {
                // Guard against nested wrappers if initComponent runs again.
                if (cell.querySelector(':scope > div.iweby-table-cell-content')) { return; }
                const wrapper = document.createElement('div');
                wrapper.className = 'iweby-table-cell-content';
                while (cell.firstChild) {
                    wrapper.appendChild(cell.firstChild);
                }
                cell.appendChild(wrapper);
            });

            table.classList.add('inited');
        });

        // Initialize forms (guard in case the method is not defined).
        if (typeof thisInstance.initForm === 'function') {
            thisInstance.initForm();
        }
    }

    /**
    * Normalize an input target (string selector / Element / NodeList / Array)
    * into an array of elements. Shared by selectBox / checkBox / radioBox.
    *
    * @param {*} target
    * @param {string} defaultSelector - Selector used when target is empty.
    * @returns {Element[]}
    */
    normalizeTargets(target, defaultSelector) {
        // An omitted/null/blank-string target requests the default selector.
        // An explicitly empty array or NodeList remains empty rather than selecting every input.
        if (typeof target === 'undefined' || target === null ||
            (typeof target === 'string' && target.trim() === '')) {
            return Array.from(document.querySelectorAll(defaultSelector));
        }
        if (typeof target === 'string') {
            return Array.from(document.querySelectorAll(target.trim()));
        }
        if ((typeof Element !== 'undefined') && (target instanceof Element)) {
            return [target];
        }
        if (Array.isArray(target) || (target && typeof target.length === 'number')) {
            return Array.from(target).filter(item =>
                (typeof Element === 'undefined') || (item instanceof Element)
            );
        }
        return [];
    }

    /**
    * Wrap form inputs/textareas in .iweby-input containers and add
    * type-specific UI (password toggle, color sync, autocomplete).
    *
    * Idempotent: inputs already inside .iweby-input are skipped.
    *
    * @param {string|Element|NodeList|Array} [inputObject] - Target inputs.
    *        Omit to process default input types.
    * @param {Function} [callBack] - Called after initialization.
    */
    inputBox(inputObject, callBack) {
        const thisInstance = this;
        
        const defaultInput = [
            'input[type="text"]',
            'input[type="password"]',
            'input[type="datetime-local"]',
            'input[type="date"]',
            'input[type="time"]',
            'input[type="color"]',
            'input[type="tel"]',
            'input[type="email"]',
            'input[type="number"]',
            'input[type="file"]',
            'textarea'
        ];
        inputObject = thisInstance.normalizeTargets(inputObject, defaultInput.join(', '));

        if (inputObject.length > 0) {
            inputObject.forEach(function(input) {
                // Skip inputs already wrapped.
                if (input.closest('div.iweby-input')) { return; }

                // Skip detached inputs (no parent to insert before).
                if (!input.parentNode) { return; }

                const inputType = input.type;
                const isAutocomplete = (thisInstance.isMatch(input.getAttribute('data-autocomplete'), 1) || thisInstance.isMatch(input.getAttribute('data-autocomplete'), true));

                const wrapperDiv = document.createElement('div');
                wrapperDiv.classList.add('iweby-input');
                wrapperDiv.classList.add(isAutocomplete ? 'iweby-input-autocomplete' : 'iweby-input-' + (thisInstance.isValue(input.type) ? input.type : 'text'));
                input.parentNode.insertBefore(wrapperDiv, input);
                wrapperDiv.appendChild(input);

                if (!isAutocomplete) {
                    if (thisInstance.isMatch(inputType, 'password')) {
                        // Password visibility toggle.
                        const BtnSwitchType = document.createElement('button');
                        BtnSwitchType.type = 'button';
                        BtnSwitchType.classList.add('switch-pwd-type');

                        const eyeSlashIcon = document.createElement('i');
                        eyeSlashIcon.classList.add('fa', 'fa-eye-slash', 'hide');
                        eyeSlashIcon.style.display = 'block';
                        const eyeIcon = document.createElement('i');
                        eyeIcon.classList.add('fa', 'fa-eye', 'show');
                        eyeIcon.style.display = 'none';

                        BtnSwitchType.appendChild(eyeSlashIcon);
                        BtnSwitchType.appendChild(eyeIcon);
                        wrapperDiv.appendChild(BtnSwitchType);
                    } else if (thisInstance.isMatch(inputType, 'color')) {
                        // Overlay a text input for hex editing; the native color
                        // input stays on top (zIndex 1) for the swatch.
                        input.style.position = 'relative';
                        input.style.zIndex = 1;

                        const inputColorCode = document.createElement('input');
                        inputColorCode.type = 'text';
                        inputColorCode.maxLength = 7;
                        inputColorCode.value = input.value;
                        inputColorCode.style.position = 'absolute';
                        inputColorCode.style.top = '0px';
                        inputColorCode.style.left = '0px';
                        inputColorCode.style.right = '0px';
                        inputColorCode.style.bottom = '0px';
                        inputColorCode.style.paddingLeft = '42px';
                        wrapperDiv.appendChild(inputColorCode);
                    }
                } else {
                    // ---- Autocomplete mode ----
                    const validationArray = (thisInstance.isValue(input.getAttribute('data-validation')) ? input.getAttribute('data-validation').toString().split('|') : []);
                    const canNew = thisInstance.isMatch(input.getAttribute('data-cannew'), 1);

                    const fillText = document.createElement('input');
                    fillText.type = 'text';
                    if (canNew) {
                        // Derive a visible text input name from the original name.
                        if (input.name) {
                            fillText.name = input.name.toString().replace(/(\w+)(\[\])?$/, '$1_txt$2');
                        }
                        // Copy validation and custom error attributes to fillText.
                        if (validationArray.length > 0) {
                            fillText.setAttribute('data-validation', validationArray.join('|'));
                        }
                        const dataRegex = input.getAttribute('data-regex');
                        if (dataRegex) { fillText.setAttribute('data-regex', dataRegex); }
                        const dataError = input.getAttribute('data-error');
                        if (dataError) { fillText.setAttribute('data-error', dataError); }
                    }

                    fillText.placeholder = (input.getAttribute('data-placeholder') || '');
                    fillText.classList.add('fill-text');
                    fillText.style.display = 'block';
                    fillText.style.width = '100%';
                    fillText.autocomplete = 'off';
                    wrapperDiv.appendChild(fillText);

                    // Optional pre-selected default value.
                    const defaultText = input.getAttribute('data-default');
                    input.removeAttribute('data-default');
                    if (thisInstance.isValue(defaultText)) {
                        // data-value stores the underlying ID; data-default stores label.
                        fillText.setAttribute('data-value', input.value);
                        fillText.setAttribute('data-default', defaultText);
                        fillText.setAttribute('value', defaultText);
                        fillText.readOnly = true;

                        const fillReset = document.createElement('a');
                        fillReset.classList.add('fill-reset');
                        const fillResetIcon = document.createElement('i');
                        fillResetIcon.classList.add('fa', 'fa-times');
                        fillReset.appendChild(fillResetIcon);
                        wrapperDiv.appendChild(fillReset);
                    }

                    input.type = 'hidden';
                    input.classList.add('fill-id');
                    if (!canNew && validationArray.includes('required')) {
                        // Require a real selected ID; typed but unselected text is not enough.
                        input.setAttribute('data-validation', 'required');
                    } else {
                        input.removeAttribute('data-validation');
                    }
                    input.removeAttribute('data-cannew');
                    input.removeAttribute('data-autocomplete');
                }

                // Color input is a small inline swatch; others are full-width blocks.
                input.style.display = thisInstance.isMatch(inputType, 'color') ? 'inline-block' : 'block';
                input.style.width = thisInstance.isMatch(inputType, 'color') ? '36px' : '100%';
                input.autocomplete = 'off';
            });
        }

        // Lazy-init date picker (guard in case iDatePicker is not loaded).
        if (!thisInstance.isValue(thisInstance.datePicker) && (typeof iDatePicker !== 'undefined')) {
            thisInstance.datePicker = new iDatePicker(thisInstance.currentLangCode);
        }
        if (thisInstance.datePicker) {
            thisInstance.datePicker.render('input[type="date"]');
        }

        // Lazy-init time picker.
        if (!thisInstance.isValue(thisInstance.timePicker) && (typeof iTimePicker !== 'undefined')) {
            thisInstance.timePicker = new iTimePicker();
        }
        if (thisInstance.timePicker) {
            thisInstance.timePicker.render('input[type="time"]');
        }

        if (typeof callBack === 'function') { callBack(); }
    }
    
    /**
    * Wrap <select> elements in .iweby-select containers.
    * Virtual mode (data-virtual) builds a custom dropdown list.
    *
    * Idempotent: selects already inside .iweby-select are skipped.
    *
    * @param {string|Element|NodeList|Array} [selectObject]
    * @param {Function} [callBack]
    */
    selectBox(selectObject, callBack) {
        const thisInstance = this;

        // Global counter for unique filter input ids / data-index values.
        if (!thisInstance.selectUid) { thisInstance.selectUid = 0; }

        selectObject = thisInstance.normalizeTargets(selectObject, 'select');

        if (selectObject.length > 0) {
            selectObject.forEach(function(select) {
                if (select.closest('div.iweby-select')) { return; }
                if (!select.parentNode) { return; }

                const isMultiple = select.multiple === true;
                const isVirtual = (
                    thisInstance.isMatch(select.getAttribute('data-virtual'), 1) ||
                    thisInstance.isMatch(select.getAttribute('data-virtual'), true)
                );
                const isFilter = (
                    thisInstance.isMatch(select.getAttribute('data-filter'), 1) ||
                    thisInstance.isMatch(select.getAttribute('data-filter'), true)
                );
                const isPositionTop = (
                    thisInstance.isMatch(select.getAttribute('data-top'), 1) ||
                    thisInstance.isMatch(select.getAttribute('data-top'), true)
                );

                if (isVirtual) {
                    const uid = ++thisInstance.selectUid;

                    const wrapperDiv = document.createElement('div');
                    wrapperDiv.classList.add('iweby-select');
                    if (isMultiple) { wrapperDiv.classList.add('iweby-select-multiple'); }

                    const realDiv = document.createElement('div');
                    realDiv.classList.add('real', 'hidden');

                    select.parentNode.insertBefore(realDiv, select);
                    realDiv.appendChild(select);

                    realDiv.parentNode.insertBefore(wrapperDiv, realDiv);
                    wrapperDiv.appendChild(realDiv);

                    const virtualDiv = document.createElement('div');
                    virtualDiv.classList.add('virtual');

                    const resultLink = document.createElement('a');
                    resultLink.classList.add('result');
                    if (select.matches(':disabled')) {
                        resultLink.setAttribute('aria-disabled', 'true');
                    }
                    virtualDiv.appendChild(resultLink);

                    const optionsDiv = document.createElement('div');
                    optionsDiv.classList.add('options');
                    if (isPositionTop) optionsDiv.classList.add('top');

                    const optionsList = document.createElement('ul');
                    optionsList.setAttribute('data-index', 'iss' + uid);

                    if (isFilter) {
                        const filterLi = document.createElement('li');
                        filterLi.classList.add('filter');
                        const placeHolderText = (select.getAttribute('data-placeholder') || '');
                        const filterInput = document.createElement('input');
                        filterInput.id = 'fkw_' + uid;
                        filterInput.type = 'text';
                        filterInput.placeholder = placeHolderText.trim();
                        filterLi.appendChild(filterInput);
                        optionsList.appendChild(filterLi);
                    }

                    // Build virtual options from native options / optgroups.
                    let virtualSelect = '';
                    if (select.children.length > 0) {
                        Array.from(select.children).forEach(function(optionGroup) {
                            if (optionGroup.tagName === 'OPTGROUP') {
                                // Optgroup: render a parent node with child nodes.
                                const parentLi = document.createElement('li');
                                parentLi.classList.add('node', 'node-parent');
                                const parentLink = document.createElement('a');
                                parentLink.textContent = (optionGroup.getAttribute('label') || '');
                                if (select.matches(':disabled') || optionGroup.disabled) {
                                    parentLi.classList.add('node-disabled');
                                    parentLink.setAttribute('aria-disabled', 'true');
                                    parentLink.style.opacity = '0.5';
                                    parentLink.style.cursor = 'not-allowed';
                                }
                                parentLi.appendChild(parentLink);

                                const childUl = document.createElement('ul');
                                Array.from(optionGroup.children).forEach(function(option) {
                                    if (option.hasAttribute('value') || option.value !== '') {
                                        // An option is effectively disabled when either it
                                        // or its containing optgroup is disabled.
                                        const isOptionDisabled = (
                                            select.matches(':disabled') || option.matches(':disabled') || optionGroup.disabled
                                        );
                                        const childLi = document.createElement('li');
                                        childLi.classList.add('node');
                                        if (isOptionDisabled) {
                                            childLi.classList.add('node-disabled');
                                        }
                                        if (option.selected) {
                                            childLi.classList.add('node-selected');
                                            childLi.setAttribute('data-ori', 'selected');
                                            virtualSelect += ((virtualSelect ? ', ' : '') + option.textContent);
                                        }
                                        const childLink = document.createElement('a');
                                        childLink.setAttribute('data-value', option.value);
                                        childLink.setAttribute('data-option-index', option.index);
                                        childLink.textContent = option.textContent;
                                        if (isOptionDisabled) {
                                            childLink.setAttribute('aria-disabled', 'true');
                                            childLink.style.opacity = '0.5';
                                            childLink.style.cursor = 'not-allowed';
                                        }
                                        childLi.appendChild(childLink);
                                        childUl.appendChild(childLi);
                                    }
                                });
                                parentLi.appendChild(childUl);
                                optionsList.appendChild(parentLi);
                            } else {
                                // Single option.
                                const singleLi = document.createElement('li');
                                singleLi.classList.add('node');
                                const singleLink = document.createElement('a');
                                singleLink.setAttribute('data-value', optionGroup.value);
                                singleLink.setAttribute('data-option-index', optionGroup.index);
                                singleLink.textContent = optionGroup.textContent;
                                if (select.matches(':disabled') || optionGroup.matches(':disabled')) {
                                    singleLi.classList.add('node-disabled');
                                    singleLink.setAttribute('aria-disabled', 'true');
                                    singleLink.style.opacity = '0.5';
                                    singleLink.style.cursor = 'not-allowed';
                                }
                                if (optionGroup.selected) {
                                    singleLi.classList.add('node-selected');
                                    singleLi.setAttribute('data-ori', 'selected');
                                    virtualSelect += ((virtualSelect ? ', ' : '') + optionGroup.textContent);
                                }
                                singleLi.appendChild(singleLink);
                                optionsList.appendChild(singleLi);
                            }
                        });
                    }

                    if (!thisInstance.isValue(virtualSelect)) {
                        virtualSelect = (thisInstance.isValue(select.getAttribute('data-default')) ? select.getAttribute('data-default') : thisInstance.language[thisInstance.currentLangCode]['pleaseSelect']);
                    }
                    resultLink.textContent = virtualSelect;

                    optionsDiv.appendChild(optionsList);
                    virtualDiv.appendChild(optionsDiv);
                    wrapperDiv.appendChild(virtualDiv);
                } else {
                    // Native select: just wrap in .iweby-select > .real.
                    const wrapperDiv = document.createElement('div');
                    wrapperDiv.classList.add('iweby-select');
                    const realDiv = document.createElement('div');
                    realDiv.classList.add('real');

                    select.parentNode.insertBefore(realDiv, select);
                    realDiv.appendChild(select);

                    realDiv.parentNode.insertBefore(wrapperDiv, realDiv);
                    wrapperDiv.appendChild(realDiv);
                }

                // Mark as processed so a re-run skips this select.
                select.removeAttribute('data-virtual');
                select.removeAttribute('data-filter');
            });
        }

        if (typeof callBack === 'function') { callBack(); }
    }

    /**
    * Wrap checkbox inputs (and optional following label) in .iweby-checkbox.
    * Idempotent: checkboxes already inside .iweby-checkbox are skipped.
    *
    * @param {string|Element|NodeList|Array} [checkboxObject]
    * @param {Function} [callBack]
    */
    checkBox(checkboxObject, callBack) {
        const thisInstance = this;

        checkboxObject = thisInstance.normalizeTargets(checkboxObject, 'input[type="checkbox"]');

        if (checkboxObject.length > 0) {
            checkboxObject.forEach(function(checkbox) {
                if (checkbox.closest('div.iweby-checkbox')) { return; }
                if (!checkbox.parentNode) { return; }

                const findCheckboxLabel = checkbox.nextElementSibling;
                const wrapperDiv = document.createElement('div');
                wrapperDiv.classList.add('iweby-checkbox');
                if (checkbox.checked) { wrapperDiv.classList.add('checked'); }

                checkbox.parentNode.insertBefore(wrapperDiv, checkbox);
                wrapperDiv.appendChild(checkbox);

                if (findCheckboxLabel && thisInstance.isMatch(findCheckboxLabel.tagName, 'label')) {
                    // Move the wrapper (already in DOM) before the label, then absorb the label.
                    findCheckboxLabel.parentNode.insertBefore(wrapperDiv, findCheckboxLabel);
                    wrapperDiv.appendChild(findCheckboxLabel);
                }
            });
        }

        if (typeof callBack === 'function') { callBack(); }
    }

    /**
    * Programmatically set checkbox checked state and sync wrapper class.
    *
    * @param {string|Element|NodeList|Array} checkboxObject
    * @param {boolean} [isChecked=false]
    * @param {Function} [callBack]
    */
    setCheckBox(checkboxObject, isChecked = false, callBack) {
        const thisInstance = this;

        if (thisInstance.isValue(checkboxObject)) {
            const checkboxes = thisInstance.normalizeTargets(
                checkboxObject,
                'input[type="checkbox"]'
            ).filter(checkbox => checkbox.matches?.('input[type="checkbox"]'));

            checkboxes.forEach(function(checkbox) {
                checkbox.checked = Boolean(isChecked);

                const wrapper = checkbox.closest('div.iweby-checkbox');
                if (wrapper) {
                    wrapper.classList.toggle('checked', checkbox.checked);
                }
            });
        }

        if (typeof callBack === 'function') { callBack(); }
    }

    /**
    * Wrap radio inputs (and optional following label) in .iweby-radio.
    * Idempotent: radios already inside .iweby-radio are skipped.
    *
    * @param {string|Element|NodeList|Array} [radioObject]
    * @param {Function} [callBack]
    */
    radioBox(radioObject, callBack) {
        const thisInstance = this;

        radioObject = thisInstance.normalizeTargets(radioObject, 'input[type="radio"]');

        if (radioObject.length > 0) {
            radioObject.forEach(function(radio) {
                if (radio.closest('div.iweby-radio')) { return; }
                if (!radio.parentNode) { return; }

                const findRadioLabel = radio.nextElementSibling;
                const wrapperDiv = document.createElement('div');
                wrapperDiv.classList.add('iweby-radio');
                if (radio.checked) { wrapperDiv.classList.add('checked'); }

                radio.parentNode.insertBefore(wrapperDiv, radio);
                wrapperDiv.appendChild(radio);

                if (findRadioLabel && thisInstance.isMatch(findRadioLabel.tagName, 'label')) {
                    findRadioLabel.parentNode.insertBefore(wrapperDiv, findRadioLabel);
                    wrapperDiv.appendChild(findRadioLabel);
                }
            });
        }

        if (typeof callBack === 'function') { callBack(); }
    }

    /**
    * Programmatically set radio checked state and sync wrapper classes.
    *
    * For a single radio with isChecked=true, behaves like native selection:
    * other radios in the same group (same form/scope + name) are unchecked.
    * For multiple radios or isChecked=false, all listed radios are assigned,
    * then every affected group's wrapper classes are refreshed to match the
    * browser's final state.
    *
    * @param {string|Element|NodeList|Array} radioObject
    * @param {boolean} [isChecked=false]
    * @param {Function} [callBack]
    */
    setRadioBox(radioObject, isChecked = false, callBack) {
        const thisInstance = this;

        if (thisInstance.isValue(radioObject)) {
            const radios = thisInstance.normalizeTargets(
                radioObject,
                'input[type="radio"]'
            ).filter(radio => radio.matches?.('input[type="radio"]'));

            const checked = Boolean(isChecked);

            // Get radios belonging to the same native radio group.
            const getRadioGroup = (radio) => {
                if (!radio.name) { return [radio]; }

                const root = radio.getRootNode();

                const candidates = (
                    root && typeof root.querySelectorAll === 'function'
                        ? Array.from(root.querySelectorAll('input[type="radio"]'))
                        : []
                );

                // Include the radio itself when it is detached from the DOM.
                if (!candidates.includes(radio)) {
                    candidates.push(radio);
                }

                return candidates.filter(peer =>
                    peer.name === radio.name &&
                    peer.form === radio.form
                );
            };

            // Synchronize wrapper classes with the actual checked state.
            const syncRadioGroup = (radio) => {
                getRadioGroup(radio).forEach(function(peer) {
                    const wrapper = peer.closest('div.iweby-radio');

                    if (wrapper) {
                        wrapper.classList.toggle('checked', peer.checked);
                    }
                });
            };

            if (
                radios.length === 1 &&
                checked &&
                radios[0].name
            ) {
                // Single radio selected: mirror native group behavior.
                const selected = radios[0];

                getRadioGroup(selected).forEach(function(radio) {
                    radio.checked = (radio === selected);
                });

                syncRadioGroup(selected);

            } else {
                // Assign checked state to all listed radios.
                radios.forEach(function(radio) {
                    radio.checked = checked;
                });

                // Refresh every affected group.
                radios.forEach(function(radio) {
                    syncRadioGroup(radio);
                });
            }
        }

        if (typeof callBack === 'function') { callBack(); }
    }

    /**
    * Wrap iframes/videos/objects/embeds inside editor containers with
    * .iweby-responsive wrappers and record their intrinsic width/height.
    *
    * Idempotent: elements already inside .iweby-responsive are skipped.
    *
    * @param {string} [element='div.iweby-editor'] - Container selector.
    * @param {Function} [callBack]
    */
    iframe(element = 'div.iweby-editor', callBack) {
        const thisInstance = this;

        if (thisInstance.isValue(element)) {
            ['iframe', 'video', 'object', 'embed'].forEach(function(value) {
                // NOTE: `element + ' ' + value` assumes `element` is a single
                // selector. If it contains commas, wrap it in :is() externally.
                const elements = document.querySelectorAll(element + ' ' + value);
                elements.forEach(function(e) {
                    if (e.closest('div.iweby-responsive')) { return; }
                    if (!e.parentNode) { return; }

                    const wrapper = document.createElement('div');
                    wrapper.className = 'iweby-responsive';
                    wrapper.setAttribute('data-width', (e.getAttribute('width') || e.offsetWidth));
                    wrapper.setAttribute('data-height', (e.getAttribute('height') || e.offsetHeight));

                    e.classList.add('vframe');
                    e.parentNode.insertBefore(wrapper, e);
                    wrapper.appendChild(e);
                });
            });
        }

        // Callback always runs, even if `element` was invalid (consistent with
        // other init methods).
        if (typeof callBack === 'function') { callBack(); }
    }

    /**
    * Enhance <video class="iweby-video"> elements with custom controls.
    *
    * - Wraps in .iweby-video.iweby-responsive (or reuses an existing
    *   .iweby-responsive ancestor).
    * - Supports lazy loading via data-source (fetched as a Blob).
    * - Builds custom play/pause, duration, volume, fullscreen, and progress UI.
    *
    * NOTE: Processing is async per element and callBack is invoked after the
    * synchronous setup loop, not after every async fetch completes.
    *
    * @param {Function} [callBack]
    */
    video(callBack) {
        const thisInstance = this;

        // Delay (ms) after canplay before measuring dimensions.
        const CANPLAY_DELAY = 500;

        const elements = document.querySelectorAll('video.iweby-video');
        elements.forEach(async function(e) {
            if (e.closest('div.iweby-video') || e.dataset.iwebyVideoInitializing === '1') { return; }
            if (!e.parentNode) { return; }
            // The setup may await a lazy source fetch; guard against initComponent()
            // starting a second setup while the first one is still pending.
            e.dataset.iwebyVideoInitializing = '1';

            e.removeAttribute('controls');

            const included_rdiv = thisInstance.isValue(e.closest('div.iweby-responsive'));

            // Only create a new wrapper when the video is not already inside one.
            let wrapper = null;
            if (!included_rdiv) {
                wrapper = document.createElement('div');
                wrapper.className = 'iweby-video iweby-responsive';
                wrapper.setAttribute('data-width', (e.getAttribute('width') || e.offsetWidth));
                wrapper.setAttribute('data-height', (e.getAttribute('height') || e.offsetHeight));
            }

            // ---- Optional lazy load from data-source ----
            const sourceEl = e.querySelector('source');
            if (sourceEl && !thisInstance.isValue(sourceEl.getAttribute('src')) && thisInstance.isValue(e.getAttribute('data-source'))) {
                try {
                    const response = await fetch(e.getAttribute('data-source'));
                    if (!response.ok) {
                        throw new Error('HTTP ' + response.status + ' ' + response.statusText);
                    }
                    const blob = await response.blob();
                    if (!e.isConnected || !e.parentNode) {
                        delete e.dataset.iwebyVideoInitializing;
                        return;
                    }
                    const blobUrl = URL.createObjectURL(blob);
                    sourceEl.src = blobUrl;
                    e.load();

                    // Only remove data-source on success so failures can be retried.
                    e.removeAttribute('data-source');

                    e.addEventListener('canplay', function(v) {
                        setTimeout(function() {
                            let width = (parseInt(e.getAttribute('width') || e.offsetWidth, 10) || 0);
                            let height = (parseInt(e.getAttribute('height') || e.offsetHeight, 10) || 0);
                            if (width <= 0 || height <= 0) {
                                width = 300;
                                height = 250;
                            }
                            const videoWrapper = v.target.closest('div.iweby-video');
                            if (videoWrapper) {
                                videoWrapper.setAttribute('data-width', width);
                                videoWrapper.setAttribute('data-height', height);
                            }
                            thisInstance.responsive();
                        }, CANPLAY_DELAY);
                    });
                } catch (err) {
                    console.warn('Failed to load video from ' + e.getAttribute('data-source'), err);
                }
            }

            if (!e.isConnected || !e.parentNode) {
                delete e.dataset.iwebyVideoInitializing;
                return;
            }

            e.classList.remove('vframe');

            // Disable context menu on the video.
            e.addEventListener('contextmenu', function(v) {
                v.preventDefault();
            });

            // ---- Duration display ----
            e.addEventListener('loadedmetadata', function(v) {
                const videoWrapper = v.target.closest('div.iweby-video');
                if (!videoWrapper) { return; }
                const durationEl = videoWrapper.querySelector('span.v-duration');
                if (durationEl) {
                    durationEl.textContent = (thisInstance.formatTime(0) + ' / ' + thisInstance.formatTime(e.duration));
                }
            });

            // ---- Time updates ----
            e.addEventListener('timeupdate', function(v) {
                const videoWrapper = v.target.closest('div.iweby-video');
                if (!videoWrapper) { return; }
                if (!(e.duration > 0)) { return; }

                const durEl = videoWrapper.querySelector('span.v-duration');
                if (durEl) {
                    durEl.textContent = (thisInstance.formatTime(e.currentTime) + ' / ' + thisInstance.formatTime(e.duration));
                }
                const progEl = videoWrapper.querySelector('input.v-progress-bar');
                if (progEl) {
                    progEl.value = ((e.currentTime / e.duration) * 100);
                }
                if (e.currentTime >= e.duration - 0.1) {
                    const playEl = videoWrapper.querySelector('button.v-play-btn');
                    if (playEl) {
                        playEl.innerHTML = '<svg viewBox="0 0 20 20" fill="#ffffff" stroke="#ffffff"><path d="M2.067,0.043C2.21-0.028,2.372-0.008,2.493,0.085l13.312,8.503c0.094,0.078,0.154,0.191,0.154,0.313 c0,0.12-0.061,0.237-0.154,0.314L2.492,17.717c-0.07,0.057-0.162,0.087-0.25,0.087l-0.176-0.04 c-0.136-0.065-0.222-0.207-0.222-0.361V0.402C1.844,0.25,1.93,0.107,2.067,0.043z"></path></svg>';
                    }
                }
            });

            // ---- Wrap or reuse existing responsive container ----
            if (!included_rdiv) {
                e.parentNode.insertBefore(wrapper, e);
                wrapper.appendChild(e);
            } else {
                const existing = e.closest('div.iweby-responsive');
                if (existing) { existing.classList.add('iweby-video'); }
            }

            // ---- Custom controls ----
            const controls = document.createElement('div');
            controls.className = 'controls';

            const playDiv = document.createElement('div');
            const playBtn = document.createElement('button');
            playBtn.type = 'button';
            playBtn.setAttribute('aria-label', 'Play or pause video');
            playBtn.className = 'v-play-btn';
            playBtn.innerHTML = '<svg viewBox="0 0 20 20" fill="#ffffff" stroke="#ffffff"><path d="M2.067,0.043C2.21-0.028,2.372-0.008,2.493,0.085l13.312,8.503c0.094,0.078,0.154,0.191,0.154,0.313 c0,0.12-0.061,0.237-0.154,0.314L2.492,17.717c-0.07,0.057-0.162,0.087-0.25,0.087l-0.176-0.04 c-0.136-0.065-0.222-0.207-0.222-0.361V0.402C1.844,0.25,1.93,0.107,2.067,0.043z"></path></svg>';

            playBtn.addEventListener('click', function(ev) {
                const target = ev.target;
                const videoWrapper = target.closest('div.iweby-video');
                if (!videoWrapper) { return; }
                const volume = videoWrapper.querySelector('div.volume');
                if (volume) { volume.classList.remove('show'); }
                const video = videoWrapper.querySelector('video');
                if (!video) { return; }

                if (video.paused) {
                    // play() returns a Promise; ignore autoplay rejection.
                    video.play().catch(function() { /* autoplay may be blocked */ });
                    const playEl = videoWrapper.querySelector('button.v-play-btn');
                    if (playEl) {
                        playEl.innerHTML = '<svg viewBox="0 0 26 24" fill="#ffffff" stroke="#ffffff"><path fill-rule="evenodd" clip-rule="evenodd" d="M5.163 3.819C5 4.139 5 4.559 5 5.4v13.2c0 .84 0 1.26.163 1.581a1.5 1.5 0 0 0 .656.655c.32.164.74.164 1.581.164h.2c.84 0 1.26 0 1.581-.163a1.5 1.5 0 0 0 .656-.656c.163-.32.163-.74.163-1.581V5.4c0-.84 0-1.26-.163-1.581a1.5 1.5 0 0 0-.656-.656C8.861 3 8.441 3 7.6 3h-.2c-.84 0-1.26 0-1.581.163a1.5 1.5 0 0 0-.656.656zm9 0C14 4.139 14 4.559 14 5.4v13.2c0 .84 0 1.26.164 1.581a1.5 1.5 0 0 0 .655.655c.32.164.74.164 1.581.164h.2c.84 0 1.26 0 1.581-.163a1.5 1.5 0 0 0 .655-.656c.164-.32.164-.74.164-1.581V5.4c0-.84 0-1.26-.163-1.581a1.5 1.5 0 0 0-.656-.656C17.861 3 17.441 3 16.6 3h-.2c-.84 0-1.26 0-1.581.163a1.5 1.5 0 0 0-.655.656z" fill="#ffffff"></path></svg>';
                    }
                } else {
                    video.pause();
                    const playEl = videoWrapper.querySelector('button.v-play-btn');
                    if (playEl) {
                        playEl.innerHTML = '<svg viewBox="0 0 20 20" fill="#ffffff" stroke="#ffffff"><path d="M2.067,0.043C2.21-0.028,2.372-0.008,2.493,0.085l13.312,8.503c0.094,0.078,0.154,0.191,0.154,0.313 c0,0.12-0.061,0.237-0.154,0.314L2.492,17.717c-0.07,0.057-0.162,0.087-0.25,0.087l-0.176-0.04 c-0.136-0.065-0.222-0.207-0.222-0.361V0.402C1.844,0.25,1.93,0.107,2.067,0.043z"></path></svg>';
                    }
                }
            });
            playDiv.appendChild(playBtn);

            const durationDiv = document.createElement('div');
            const durationSpan = document.createElement('span');
            durationSpan.className = 'v-duration';
            durationSpan.textContent = '00:00 / 00:00';
            durationDiv.appendChild(durationSpan);

            const soundDiv = document.createElement('div');
            const soundBtn = document.createElement('button');
            soundBtn.type = 'button';
            soundBtn.setAttribute('aria-label', 'Toggle volume controls');
            soundBtn.className = 'v-sound-btn';
            soundBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff"><path d="M3 11V13M6 8V16M9 10V14M12 7V17M15 4V20M18 9V15M21 11V13" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

            soundBtn.addEventListener('click', function(ev) {
                const target = ev.target;
                const videoWrapper = target.closest('div.iweby-video');
                if (!videoWrapper) { return; }
                const volume = videoWrapper.querySelector('div.volume');
                if (volume) { volume.classList.toggle('show'); }
            });

            const volumeDiv = document.createElement('div');
            volumeDiv.className = 'volume';
            const volumeRange = document.createElement('input');
            volumeRange.type = 'range';
            volumeRange.className = 'v-volume-bar';
            volumeRange.min = '0';
            volumeRange.max = '1';
            volumeRange.step = '0.01';
            volumeRange.value = '1';
            volumeRange.addEventListener('input', function(ev) {
                const target = ev.target;
                const videoWrapper = target.closest('div.iweby-video');
                if (!videoWrapper) { return; }
                const video = videoWrapper.querySelector('video');
                if (video) { video.volume = ev.target.value; }
            });
            volumeDiv.appendChild(volumeRange);
            soundDiv.appendChild(soundBtn);
            soundDiv.appendChild(volumeDiv);

            const fullscreenDiv = document.createElement('div');
            const fullscreenBtn = document.createElement('button');
            fullscreenBtn.type = 'button';
            fullscreenBtn.setAttribute('aria-label', 'Toggle video fullscreen');
            fullscreenBtn.className = 'v-fullscreen-btn';
            fullscreenBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff"><path d="M21 9V8C21 5.79086 18.9853 4 16.5 4H15.25M21 15V16C21 18.2091 18.9853 20 16.5 20H15.25M3 15V16C3 18.2091 5.01472 20 7.5 20H8.75M3 9V8C3 5.79086 5.01472 4 7.5 4H8.75" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

            fullscreenBtn.addEventListener('click', function(ev) {
                const target = ev.target;
                const videoWrapper = target.closest('div.iweby-video');
                if (!videoWrapper) { return; }
                const target_video = videoWrapper.querySelector('video');
                if (!target_video) { return; }

                if (target_video.requestFullscreen) {
                    target_video.requestFullscreen();
                } else if (target_video.mozRequestFullScreen) {
                    target_video.mozRequestFullScreen();
                } else if (target_video.webkitRequestFullscreen) {
                    target_video.webkitRequestFullscreen(Element.ALLOW_KEYBOARD_INPUT);
                } else if (target_video.msRequestFullscreen) {
                    target_video.msRequestFullscreen();
                }

                const volume = videoWrapper.querySelector('div.volume');
                if (volume) { volume.classList.remove('show'); }
            });
            fullscreenDiv.appendChild(fullscreenBtn);

            const progressDiv = document.createElement('div');
            const progressRange = document.createElement('input');
            progressRange.type = 'range';
            progressRange.className = 'v-progress-bar';
            progressRange.min = '0';
            progressRange.max = '100';
            progressRange.value = '0';
            progressRange.addEventListener('input', function(ev) {
                const target = ev.target;
                const videoWrapper = target.closest('div.iweby-video');
                if (!videoWrapper) { return; }
                const video = videoWrapper.querySelector('video');
                if (video && Number.isFinite(video.duration) && video.duration > 0) {
                    video.currentTime = (Number(ev.target.value) / 100) * video.duration;
                }
                const volume = videoWrapper.querySelector('div.volume');
                if (volume) { volume.classList.remove('show'); }
            });
            progressDiv.appendChild(progressRange);

            controls.appendChild(playDiv);
            controls.appendChild(durationDiv);
            controls.appendChild(soundDiv);
            controls.appendChild(fullscreenDiv);
            controls.appendChild(progressDiv);

            if (!included_rdiv) {
                wrapper.appendChild(controls);
            } else {
                const existing = e.closest('div.iweby-responsive');
                if (existing) { existing.appendChild(controls); }
            }
            delete e.dataset.iwebyVideoInitializing;
        });

        if (typeof callBack === 'function') { callBack(); }
    }

    /**
    * Resize .iweby-responsive containers based on their data-width/data-height
    * ratio and current client width.
    */
    responsive() {
        const responsiveElements = document.querySelectorAll('div.iweby-responsive');
        if (responsiveElements.length > 0) {
            responsiveElements.forEach(function(e) {
                const currentWidth = e.clientWidth;
                // Hidden elements have no measurable width; skip them.
                if (currentWidth === 0) { return; }

                const defineRatioWidth = parseInt(e.getAttribute('data-width'), 10);
                const defineRatioHeight = parseInt(e.getAttribute('data-height'), 10);
                let newHeight = 0;
                if (defineRatioWidth > 0 && defineRatioHeight > 0) {
                    newHeight = Math.round((currentWidth * defineRatioHeight) / defineRatioWidth);
                }
                e.style.height = (newHeight > 0 ? newHeight + 'px' : 'auto');
            });
        }
    }

    /**
    * Make table.iweby-table responsive by injecting vlabel divs into cells
    * when the viewer width is at or below the table's switch width.
    *
    * data-rw on the table sets the switch width (default 800).
    * Idempotent: vlabel divs are not duplicated; they are removed when the
    * table returns to non-responsive mode.
    */
    responsiveTable() {
        const thisInstance = this;

        const rtable = document.querySelectorAll('table.iweby-table');
        if (rtable.length === 0) { return; }

        // Fall back to window width when viewer width is unavailable.
        const effectiveWidth = (thisInstance.viewerWidth > 0 ? thisInstance.viewerWidth : window.innerWidth);

        rtable.forEach(function(table) {
            const switch_width = (parseInt(table.dataset.rw, 10) || 800);
            const headerTxts = Array.from(table.querySelectorAll('thead th'), th => th.textContent.trim());

            if (effectiveWidth <= switch_width) {
                let headerBackground = [];
                let headerBackgrounds = [];
                if (headerTxts.length > 0) {
                    const theadTr = table.querySelector('thead tr');
                    headerBackground = (theadTr ? window.getComputedStyle(theadTr).backgroundColor : 'rgba(0, 0, 0, 0)');
                    headerBackgrounds = Array.from(
                        table.querySelectorAll('thead th'),
                        th => window.getComputedStyle(th).backgroundColor
                    );
                    table.classList.add('responsive');
                } else {
                    table.classList.add('responsive');
                    table.classList.add('non-head');
                }

                table.querySelectorAll('tbody tr').forEach(function(tr) {
                    tr.querySelectorAll('td').forEach(function(td, index) {
                        if (thisInstance.isValue(td.querySelector('div.vlabel'))) { return; }

                        let setBackground = 'rgba(0, 0, 0, 0)';
                        if (headerTxts.length > 0) {
                            setBackground = (thisInstance.isMatch(
                                (headerBackgrounds[index] || 'rgba(0, 0, 0, 0)'),
                                'rgba(0, 0, 0, 0)'
                                )
                                ? headerBackground
                                : (headerBackgrounds[index] || 'rgba(0, 0, 0, 0)')
                            );
                        }

                        const wrapper = document.createElement('div');
                        wrapper.classList.add('vlabel');
                        if (headerTxts.length > 0) {
                            wrapper.textContent = (headerTxts[index] || '');
                        }
                        if (!thisInstance.isMatch(setBackground, 'rgba(0, 0, 0, 0)')) {
                            wrapper.style.background = setBackground;
                            const rgbMatch = setBackground.match(/\d+/g);
                            if (rgbMatch && rgbMatch.length >= 3) {
                                const [r, g, b] = rgbMatch.map(Number);
                                const brightness = (r * 299 + g * 587 + b * 114) / 1000;
                                if (brightness < 128) { wrapper.style.color = '#fff'; }
                            }
                        }
                        td.insertBefore(wrapper, td.firstChild);
                    });
                });
            } else {
                table.classList.remove('responsive');
                table.classList.remove('non-head');
                table.querySelectorAll('tbody td').forEach(function(td) {
                    const vlabel = td.querySelector('div.vlabel');
                    if (thisInstance.isValue(vlabel)) { vlabel.remove(); }
                });
            }
        });
    }
    
    /**
    * Add/remove a required red dot on labels associated with inputs that have
    * data-validation="required".
    *
    * Idempotent: existing markers are not duplicated; markers are removed when
    * 'required' is no longer present.
    */
    setLabelDot() {
        // Build a label lookup map once (label[for] -> label) to avoid O(N*M) scans.
        const labelMap = new Map();
        document.querySelectorAll('label[for]').forEach(function(label) {
            if (label.htmlFor) { labelMap.set(label.htmlFor, label); }
        });

        document.querySelectorAll('input[data-validation], select[data-validation], textarea[data-validation]').forEach(function(input) {
            const validation = input.getAttribute('data-validation');
            if (!validation) { return; }

            let id = (input.id || input.name);
            if (!id) { return; }

            if (input.classList.contains('fill-text')) {
                // fillText.name is derived as original_txt or original_txt[].
                id = id.replace(/_txt(\[\])?$/, '$1');
            }

            const label = (labelMap.get(id) || null);
            if (!label) { return; }

            // Parse validation rules exactly rather than substring matching
            // (avoids false positives like 'not-required').
            const rules = validation.split('|').map(v => v.trim());
            const isRequired = rules.includes('required');

            if (isRequired) {
                if (!label.querySelector('small.required-red-dot')) {
                    const marker = document.createElement('small');
                    marker.className = 'required-red-dot';
                    marker.textContent = '*';
                    label.append(' ', marker);
                }
            } else {
                const marker = label.querySelector('small.required-red-dot');
                if (marker) {
                    // Remove the single space we added before the marker.
                    const precedingSpace = marker.previousSibling;
                    if (precedingSpace && precedingSpace.nodeType === Node.TEXT_NODE) {
                        precedingSpace.textContent = precedingSpace.textContent.replace(/\s+$/, '');
                    }
                    marker.remove();
                }
            }
        });
    }

    /**
    * Initializes pagination widgets matching the selector.
    * @param {*} element - Element value.
    */
    pagination(element) {
        document.querySelectorAll(element).forEach(function(e) {
            new iPagination(e, {
                mode: (e.getAttribute('data-mode') || 1),
                size: (e.getAttribute('data-size') || 5),
                total: (e.getAttribute('data-totalpage') || 1),
                placeHolder: (e.getAttribute('data-placeHolder') || '')
            });
        });
    }

    /**
    * Convenience wrapper for doRequest() using POST as the default method.
    * @param {Object} requestData - Request URL, payload, and request options.
    * @param {Function} callBack - Called with parsed response data on success.
    * @param {Function} finalCallBack - Called once after request completion.
    * @param {Function} progressCallBack - Optional upload progress callback.
    * @param {Function} errorCallBack - Optional error callback.
    */
    doPost(requestData, callBack, finalCallBack, progressCallBack, errorCallBack) {
        return this.doRequest(requestData, callBack, finalCallBack, progressCallBack, errorCallBack);
    }

    /**
    * Convenience wrapper for doRequest() using GET and no CSRF query token
    * unless the caller explicitly enables it in requestData.
    * @param {Object} requestData - Request URL, query payload, and options.
    * @param {Function} callBack - Called with parsed response data on success.
    * @param {Function} finalCallBack - Called once after request completion.
    * @param {Function} progressCallBack - Optional progress callback.
    * @param {Function} errorCallBack - Optional error callback.
    */
    doFetch(requestData, callBack, finalCallBack, progressCallBack, errorCallBack) {
        requestData = Object.assign({
            method: 'GET',
            includedToken: false
        }, requestData);
        return this.doRequest(requestData, callBack, finalCallBack, progressCallBack, errorCallBack);
    }

    /**
    * Sends an asynchronous XMLHttpRequest and maintains the shared busy counter.
    *
    * `requestData` supports method, url, payload, includedToken, dataType,
    * showBusy, multiThread, bearerToken, xAuthToken, timeout, suppressErrorAlert,
    * and allowCrossOriginAuth. Authentication headers are same-origin only by
    * default; enable cross-origin auth only for an explicitly trusted HTTPS API
    * with a correct CORS policy. `payload` is encoded as FormData for non-GET
    * requests and URLSearchParams for GET.
    *
    * Callback order on success is: finalCallBack(), then callBack(response).
    * On failure, finalCallBack() runs before errorCallBack(error, xhr). The
    * optional fifth callback is additive and preserves the original four-argument API.
    *
    * @param {Object} requestData - Request configuration.
    * @param {Function} callBack - Successful response callback.
    * @param {Function} finalCallBack - Always-run cleanup callback.
    * @param {Function} progressCallBack - Upload progress callback (0-100).
    * @param {Function} errorCallBack - Optional failure callback.
    * @returns {boolean|undefined} False when request is rejected immediately.
    */
    doRequest(requestData, callBack, finalCallBack, progressCallBack, errorCallBack) {
        const thisInstance = this;

        const unsafePayloadNames = new Set(['__proto__', 'prototype', 'constructor']);
        const isSafePayloadKey = key => String(key).split(/[\[\].]+/).filter(Boolean).every(segment => !unsafePayloadNames.has(segment.toLowerCase()));

        requestData = Object.assign(Object.create(null), {
            method: 'POST',
            url: '',
            payload: {},
            includedToken: true,
            dataType: 'json',
            showBusy: true,
            multiThread: true,
            bearerToken: '',
            xAuthToken: '',
            timeout: 30000,
            suppressErrorAlert: false,
            allowCrossOriginAuth: false
        }, requestData);

        const rejectBeforeSend = (error, showAlert = true) => {
            // A rejected request never increments busyCount, but consumers may
            // still rely on finalCallBack() to restore their own UI state.
            if (typeof finalCallBack === 'function') {
                try { finalCallBack(); }
                catch (callbackError) { console.error('Request final callback failed:', callbackError); }
            }
            if (typeof errorCallBack === 'function') {
                try { errorCallBack(error, null); }
                catch (callbackError) { console.error('Request error callback failed:', callbackError); }
            }
            if (showAlert && !requestData.suppressErrorAlert) {
                alert(error && error.message ? error.message : 'Request failed.');
            }
            return false;
        };

        if (!requestData.multiThread && thisInstance.isBusy) {
            return rejectBeforeSend(new Error('Another request is already in progress.'), false);
        }
        if (!thisInstance.isValue(requestData.url)) {
            return rejectBeforeSend(new Error('A non-empty request URL is required.'));
        }

        let formData = null;
        if (thisInstance.isValue(requestData.url)) {
            requestData.method = String(requestData.method || 'POST').toUpperCase();
            requestData.url = String(requestData.url);
            const localTime = thisInstance.formatDateTime();

            // GET payloads are placed in the URL. Do not put secrets or
            // long-lived credentials in GET payloads: URLs may be logged.
            if (requestData.method.toUpperCase() === 'GET') {
                const params = new URLSearchParams();

                if (thisInstance.isValue(thisInstance.csrfToken) && thisInstance.isMatch(requestData.includedToken, true)) {
                    params.append('itoken', window.btoa(
                        thisInstance.md5.hash(thisInstance.csrfToken + '#dt' + localTime) + '%' + localTime
                    ));
                }

                if (requestData.payload) {
                    for (const key of Object.keys(requestData.payload)) {
                        // Refuse prototype-related names rather than forwarding
                        // surprising object keys from untrusted form data.
                        if (!isSafePayloadKey(key)) { continue; }
                        const value = requestData.payload[key];
                        if (value === undefined || value === null) { continue; }
                        const isBlobValue = ((typeof Blob !== 'undefined') && (value instanceof Blob));
                        if ((typeof value === 'object') && !isBlobValue) {
                            for (const subKey of Object.keys(value)) {
                                if (!isSafePayloadKey(subKey)) { continue; }
                                const subValue = value[subKey];
                                if (subValue !== undefined && subValue !== null) {
                                    params.append(key + '[' + subKey + ']', String(subValue));
                                }
                            }
                        } else {
                            params.append(key, String(value));
                        }
                    }
                }
                if (params.toString()) {
                    const fragmentIndex = requestData.url.indexOf('#');
                    const urlWithoutFragment = (fragmentIndex >= 0
                        ? requestData.url.slice(0, fragmentIndex)
                        : requestData.url);
                    const fragment = (fragmentIndex >= 0
                        ? requestData.url.slice(fragmentIndex)
                        : '');
                    requestData.url = urlWithoutFragment +
                        (urlWithoutFragment.includes('?') ? '&' : '?') +
                        params.toString() + fragment;
                }
            } else {
                formData = new FormData();

                if (thisInstance.isValue(thisInstance.csrfToken) && thisInstance.isMatch(requestData.includedToken, true)) {
                    formData.append('itoken', window.btoa(
                        thisInstance.md5.hash(thisInstance.csrfToken + '#dt' + localTime) + '%' + localTime
                    ));
                }

                const activePayloadObjects = new WeakSet();
                const appendFormData = (formData, data, parentKey = '', depth = 0) => {
                    if (depth > 32) {
                        throw new TypeError('Request payload nesting exceeds the supported depth of 32.');
                    }
                    if (data === null || data === undefined) {
                        if (parentKey) { formData.append(parentKey, ''); }
                        return;
                    }
                    const isFile = ((typeof File !== 'undefined') && (data instanceof File));
                    const isBlob = ((typeof Blob !== 'undefined') && (data instanceof Blob));
                    if ((typeof data === 'object') && !isFile && !isBlob) {
                        if (activePayloadObjects.has(data)) {
                            throw new TypeError('Circular request payloads are not supported.');
                        }
                        activePayloadObjects.add(data);
                        try {
                            Object.keys(data).forEach(key => {
                                // Prevent prototype-pollution keys in nested payloads.
                                if (!isSafePayloadKey(key)) { return; }
                                const value = data[key];
                                const fullKey = parentKey ? `${parentKey}[${key}]` : key;
                                appendFormData(formData, value, fullKey, depth + 1);
                            });
                        } finally {
                            activePayloadObjects.delete(data);
                        }
                    } else {
                        formData.append(parentKey, data);
                    }
                };
                try {
                    appendFormData(formData, requestData.payload);
                } catch (serializationError) {
                    return rejectBeforeSend(serializationError);
                }
            }

            let requestFinalized = false;
            const safeFinalFunc = () => {
                if (requestFinalized) { return; }
                requestFinalized = true;
                thisInstance.busyCount = Math.max(0, thisInstance.busyCount - 1);
                thisInstance.isBusy = (thisInstance.busyCount > 0);

                if (thisInstance.busyCount === 0 && !thisInstance.isMatch(requestData.showBusy, 2)) {
                    thisInstance.showBusy(false);
                }
                if (typeof finalCallBack === 'function') {
                    try {
                        finalCallBack();
                    } catch (callbackError) {
                        console.error('Request final callback failed:', callbackError);
                    }
                }
            };

            try {
                thisInstance.busyCount++;
                thisInstance.isBusy = true;
                thisInstance.showBusy(true, (
                    thisInstance.isMatch(requestData.showBusy, 1) ||
                    thisInstance.isMatch(requestData.showBusy, true)
                ) ? 50 : 0);

                const xhr = new XMLHttpRequest();
                const method = String(requestData.method || 'POST').toUpperCase();
                const dataType = String(requestData.dataType || 'json').toLowerCase();
                const requestUrl = new URL(requestData.url, window.location.href);
                const hasAuthHeader = Boolean(requestData.bearerToken || requestData.xAuthToken);
                const includesCsrfToken = thisInstance.isValue(thisInstance.csrfToken) &&
                    thisInstance.isMatch(requestData.includedToken, true);
                const isCrossOrigin = (requestUrl.origin !== window.location.origin);
                if (isCrossOrigin && (hasAuthHeader || includesCsrfToken) &&
                    (!requestData.allowCrossOriginAuth || requestUrl.protocol !== 'https:')) {
                    throw new Error('Refusing to send authentication or CSRF tokens to an untrusted origin. Cross-origin credentials require an explicitly trusted HTTPS API.');
                }
                if (!['http:', 'https:'].includes(requestUrl.protocol)) {
                    throw new Error('Only HTTP and HTTPS request URLs are supported.');
                }
                xhr.open(method, requestUrl.href, true);
                if (Number.isFinite(Number(requestData.timeout)) && Number(requestData.timeout) > 0) {
                    xhr.timeout = Number(requestData.timeout);
                }

                if (dataType === 'blob') {
                    xhr.responseType = 'blob';
                }

                if (requestData.bearerToken) {
                    xhr.setRequestHeader('Authorization', 'Bearer ' + requestData.bearerToken);
                }
                
                if (requestData.xAuthToken) {
                    xhr.setRequestHeader('X-Auth-Token', requestData.xAuthToken);
                }

                if (xhr.upload && (typeof progressCallBack === 'function')) {
                    // Upload progress is reported by XMLHttpRequestUpload, not by
                    // the main XHR `progress` event (which tracks the response).
                    xhr.upload.onprogress = function(event) {
                        // `total` is the most reliable guard across browsers. Some
                        // implementations may not set lengthComputable consistently.
                        if (event && Number(event.total) > 0) {
                            const percentComplete = Math.min(100, Math.max(0,
                                Math.round((Number(event.loaded) / Number(event.total)) * 100)
                            ));
                            try { progressCallBack(percentComplete, event); }
                            catch (callbackError) {
                                console.error('Upload progress callback failed:', callbackError);
                            }
                        }
                    };
                    xhr.upload.onload = function(event) {
                        // All request bytes have left the browser. The server may
                        // still be processing the upload, so final success is only
                        // displayed after the main XHR receives its response.
                        try { progressCallBack(100, event); }
                        catch (callbackError) {
                            console.error('Upload completion callback failed:', callbackError);
                        }
                    };
                }

                const notifyRequestError = (error) => {
                    if (typeof errorCallBack === 'function') {
                        try {
                            errorCallBack(error, xhr);
                        } catch (callbackError) {
                            console.error('Request error callback failed:', callbackError);
                        }
                    }
                };

                xhr.onload = function() {
                    safeFinalFunc();
                    if (xhr.status >= 200 && xhr.status < 300) {
                        let responseData;
                        try {
                            switch (dataType) {
                                case 'json':
                                    responseData = xhr.responseText ? JSON.parse(xhr.responseText) : null;
                                    break;
                                case 'blob':
                                    responseData = xhr.response;
                                    break;
                                default:
                                    responseData = xhr.responseText;
                                    break;
                            }
                        } catch (parseErr) {
                            console.error('Response parse error:', parseErr);
                            notifyRequestError(parseErr);
                            if (!requestData.suppressErrorAlert) { alert('Invalid server response.'); }
                            return;
                        }
                        if (typeof callBack === 'function') { callBack(responseData); }
                    } else {
                        const requestError = new Error('HTTP ' + xhr.status + ' ' + xhr.statusText);
                        console.error('Request failed:', xhr.status, xhr.statusText);
                        notifyRequestError(requestError);
                        if (!requestData.suppressErrorAlert) { alert(xhr.status + ' ' + xhr.statusText); }
                    }
                };

                xhr.onerror = function() {
                    safeFinalFunc();
                    const requestError = new Error('Unstable network, please check your network connection.');
                    notifyRequestError(requestError);
                    if (!requestData.suppressErrorAlert) { alert(requestError.message); }
                };

                xhr.onabort = function() {
                    safeFinalFunc();
                    const requestError = new Error('Request aborted.');
                    notifyRequestError(requestError);
                    if (!requestData.suppressErrorAlert) { alert(requestError.message); }
                };

                xhr.ontimeout = function() {
                    safeFinalFunc();
                    const requestError = new Error('Request timed out.');
                    notifyRequestError(requestError);
                    if (!requestData.suppressErrorAlert) { alert(requestError.message); }
                };

                xhr.send(formData);
            } catch (error) {
                safeFinalFunc();
                if (typeof errorCallBack === 'function') {
                    try { errorCallBack(error, null); }
                    catch (callbackError) { console.error('Request error callback failed:', callbackError); }
                }
                let alertMessage = error && error.message ? error.message : 'Request failed.';
                if (error && error.message && error.message.includes('NetworkError')) {
                    alertMessage = 'Unstable network, please check your network connection.';
                } else if (error && error.message && error.message.includes('404')) {
                    alertMessage = 'The requested page not found.';
                } else if (error && error.message && error.message.includes('500')) {
                    alertMessage = 'Internal Server Error.';
                }
                if (!requestData.suppressErrorAlert) { alert(alertMessage); }
                return false;
            }
        }
    }

    /**
    * Navigates only to an HTTP(S) URL. This prevents API response data from
    * turning a normal form redirect into a `javascript:` or `data:` execution.
    * Relative URLs are resolved against the current page. External HTTP(S)
    * redirects remain possible for applications that intentionally use them;
    * applications with stricter requirements should additionally enforce
    * same-origin redirects on the server.
    *
    * @param {string} destination - Relative or absolute navigation URL.
    * @returns {boolean} True when navigation was requested; false if rejected.
    */
    navigateTo(destination) {
        if ((typeof destination !== 'string') || !destination.trim() || (destination.trim() === '#')) {
            return false;
        }
        try {
            const url = new URL(destination.trim(), window.location.href);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') { return false; }
            window.location.assign(url.href);
            return true;
        } catch (error) {
            console.warn('Blocked invalid navigation URL:', error);
            return false;
        }
    }

    /**
    * Attaches validation and asynchronous submission behavior to forms.
    *
    * Forms marked with `data-ajax="1"` are validated in the browser and then
    * serialized into a POST request. Server-side validation remains mandatory.
    * Optional callback hooks are read from `data-vfunc`, `data-cfunc`, and
    * `data-efunc`; define those functions explicitly on `window` when used.
    *
    * @param {Element|NodeList|Array<Element>} formObject - Form or form collection.
    */
    initForm(formObject) {
        const thisInstance = this;

        if (typeof formObject === 'undefined' || formObject === null) {
            formObject = document.querySelectorAll('form[data-ajax="1"]');
        } else if (typeof formObject === 'string') {
            const selector = formObject.trim();
            formObject = (selector
                ? document.querySelectorAll(selector)
                : document.querySelectorAll('form[data-ajax="1"]'));
        } else if ((typeof Element !== 'undefined') && (formObject instanceof Element)) {
            formObject = [formObject];
        } else if (Array.isArray(formObject) || (formObject && typeof formObject.length === 'number')) {
            formObject = Array.from(formObject);
        } else {
            formObject = [];
        }

        if (formObject.length > 0) {
            formObject.forEach(function(form) {
                if (!form || form.tagName !== 'FORM' || thisInstance.initializedForms.has(form)) { return; }
                thisInstance.initializedForms.add(form);

                const isExplicitlyFalse = (value => (
                    value === false || value === 0 ||
                    (typeof value === 'string' && ['false', '0', 'no', 'off'].includes(value.trim().toLowerCase()))
                ));
                const showTips = !isExplicitlyFalse(form.getAttribute('data-showtips'));
                const busyMode = (thisInstance.isValue(form.getAttribute('data-busy'))
                    ? form.getAttribute('data-busy')
                    : true);

                const alertAttr = form.getAttribute('data-alert');
                const alertResult = (thisInstance.isValue(alertAttr) && !isExplicitlyFalse(alertAttr));

                form.removeAttribute('data-ajax');
                form.removeAttribute('data-showtips');
                form.removeAttribute('data-busy');
                form.removeAttribute('data-alert');
                form.method = 'post';
                form.autocomplete = 'off';

                form.addEventListener('submit', function(e) {
                    e.preventDefault();
                    
                    if (form.dataset.submitting === '1') { return false; }
                    
                    const tipsMessageArea = document.querySelector('div.iweby-tips-message');
                    if (tipsMessageArea) {
                        tipsMessageArea.classList.remove('error');
                        tipsMessageArea.classList.remove('success');
                        tipsMessageArea.innerHTML = '';
                    }

                    const errorElements = form.querySelectorAll('.error');
                    errorElements.forEach(function(el) {
                        if (!el.closest('div.iweby-tips-message')) {
                            el.classList.remove('error');
                        }
                    });

                    const tipsElements = form.querySelectorAll('small.tips');
                    tipsElements.forEach(function(tips) {
                        tips.remove();
                    });

                    let canSubmit = true;
                    const requiredInputs = Array.from(form.elements).filter(input =>
                        input.matches && input.matches(
                            'input[data-validation]:not(:disabled), select[data-validation]:not(:disabled), textarea[data-validation]:not(:disabled)'
                        )
                    );
                    if (requiredInputs.length > 0) {
                        requiredInputs.forEach(function(input) {
                            const validationArray = input.getAttribute('data-validation').toString().split('|');

                            if (thisInstance.isMatch(input.type, 'checkbox')) {
                                if (validationArray.includes('required')) {
                                    // A dedicated wrapper defines the group when present. Without
                                    // one, use same-name checkboxes within this form (or this
                                    // input alone) so required validation is never silently skipped.
                                    const checkboxSet = input.closest('div.iweby-checkbox-set');
                                    const sameNameCheckboxes = (input.name
                                        ? Array.from(form.elements)
                                            .filter(peer => peer.matches && peer.matches('input[type="checkbox"]') && peer.name === input.name)
                                        : [input]);
                                    const checkboxGroup = (checkboxSet
                                        ? Array.from(checkboxSet.querySelectorAll('input[type="checkbox"]'))
                                        : (sameNameCheckboxes.length > 1 ? sameNameCheckboxes : [input]));
                                    const hasCheckedOption = checkboxGroup.some(peer => peer.checked);
                                    if (!hasCheckedOption) {
                                        const errorContainer = (checkboxSet || input.closest('div.iweby-checkbox') || input.parentElement);
                                        if (showTips && errorContainer && !errorContainer.querySelector('small.tips')) {
                                            const errorTips = document.createElement('small');
                                            errorTips.classList.add('tips');
                                            errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                            errorContainer.appendChild(errorTips);
                                        }
                                        if (errorContainer) { errorContainer.classList.add('error'); }
                                        canSubmit = false;
                                    }
                                }
                            } else if (thisInstance.isMatch(input.type, 'radio')) {
                                if (validationArray.includes('required')) {
                                    // Radio groups are scoped to the current form to avoid
                                    // accidentally matching a same-name control in another form.
                                    const radioSet = input.closest('div.iweby-radio-set');
                                    const sameNameRadios = (input.name
                                        ? Array.from(form.elements)
                                            .filter(peer => peer.matches && peer.matches('input[type="radio"]') && peer.name === input.name)
                                        : [input]);
                                    const radioGroup = (radioSet
                                        ? Array.from(radioSet.querySelectorAll('input[type="radio"]'))
                                        : (sameNameRadios.length > 1 ? sameNameRadios : [input]));
                                    const hasSelectedOption = radioGroup.some(peer => peer.checked);
                                    if (!hasSelectedOption) {
                                        const errorContainer = (radioSet || input.closest('div.iweby-radio') || input.parentElement);
                                        if (showTips && errorContainer && !errorContainer.querySelector('small.tips')) {
                                            const errorTips = document.createElement('small');
                                            errorTips.classList.add('tips');
                                            errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                            errorContainer.appendChild(errorTips);
                                        }
                                        if (errorContainer) { errorContainer.classList.add('error'); }
                                        canSubmit = false;
                                    }
                                }
                            } else if (thisInstance.isMatch(input.type, 'select-one') ||
                                       thisInstance.isMatch(input.type, 'select-multiple')) {
                                const hasSelectedValue = (input.multiple
                                    ? Array.from(input.selectedOptions).some(option => thisInstance.isValue(option.value))
                                    : thisInstance.isValue(input.value));
                                const selectWrap = input.closest('div.iweby-select') || input.parentElement || form;
                                if (validationArray.includes('required') && !hasSelectedValue) {
                                    if (showTips && selectWrap && !selectWrap.querySelector('small.tips')) {
                                        const errorTips = document.createElement('small');
                                        errorTips.classList.add('tips');
                                        errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                        selectWrap.appendChild(errorTips);
                                    }
                                    if (selectWrap) { selectWrap.classList.add('error'); }
                                    canSubmit = false;
                                }
                            } else {
                                const inputWrap = input.closest('div.iweby-input') || input.parentElement || form;
                                if (validationArray.includes('required') && !thisInstance.isValue(input.value)) {
                                    if (showTips && inputWrap && !inputWrap.querySelector('small.tips')) {
                                        const errorTips = document.createElement('small');
                                        errorTips.classList.add('tips');
                                        errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                        inputWrap.appendChild(errorTips);
                                    }
                                    if (inputWrap) { inputWrap.classList.add('error'); }
                                    canSubmit = false;
                                } else if (thisInstance.isValue(input.value)) {
                                    let nextRegex = true;
                                    const addError = (msgKey) => {
                                        if (showTips && inputWrap && !inputWrap.querySelector('small.tips')) {
                                            const errorTips = document.createElement('small');
                                            errorTips.classList.add('tips');
                                            errorTips.textContent = thisInstance.language[thisInstance.currentLangCode][msgKey];
                                            inputWrap.appendChild(errorTips);
                                        }
                                        if (inputWrap) { inputWrap.classList.add('error'); }
                                        canSubmit = false;
                                        nextRegex = false;
                                    };

                                    if (validationArray.includes('number') && !thisInstance.isNumber(input.value)) {
                                        addError('errorNumberFormat');
                                    } else if (validationArray.includes('email') && !thisInstance.isEmail(input.value)) {
                                        addError('errorEmailFormat');
                                    } else if (validationArray.includes('password') && !thisInstance.isPassword(input.value)) {
                                        addError('errorPasswordFormat');
                                    } else if (validationArray.includes('date') && !thisInstance.isDate(input.value)) {
                                        addError('errorDateFormat');
                                    } else if (validationArray.includes('time') && !thisInstance.isTime(input.value)) {
                                        addError('errorTimeFormat');
                                    } else if (validationArray.includes('ge0')) {
                                        if (!thisInstance.isNumber(input.value)) {
                                            addError('errorNumberFormat');
                                        } else if (Number(input.value) < 0) {
                                            addError('errorGE0');
                                        }
                                    } else if (validationArray.includes('gt0')) {
                                        if (!thisInstance.isNumber(input.value)) {
                                            addError('errorNumberFormat');
                                        } else if (parseFloat(input.value) <= 0) {
                                            addError('errorGT0');
                                        }
                                    }

                                    if (nextRegex && validationArray.includes('regex')) {
                                        const regexSource = (input.getAttribute('data-regex') || '');
                                        const regexError = input.getAttribute('data-error');
                                        let regex = null;
                                        try {
                                            if (!regexSource.trim()) { throw new Error('Validation pattern is empty.'); }
                                            if (regexSource.length > 256) { throw new Error('Validation pattern is too long.'); }
                                            regex = new RegExp(regexSource);
                                        } catch (regexConfigError) {
                                            console.error('Invalid data-regex configuration:', regexConfigError);
                                            const fieldWrap = inputWrap;
                                            if (fieldWrap) {
                                                fieldWrap.classList.add('error');
                                                if (showTips && !fieldWrap.querySelector('small.tips')) {
                                                    const errorTips = document.createElement('small');
                                                    errorTips.classList.add('tips');
                                                    errorTips.textContent = 'Invalid validation configuration.';
                                                    fieldWrap.appendChild(errorTips);
                                                }
                                            }
                                            canSubmit = false;
                                            nextRegex = false;
                                        }
                                        if (regex && !regex.test(input.value.toString())) {
                                            if (showTips && inputWrap && !inputWrap.querySelector('small.tips') && thisInstance.isValue(regexError)) {
                                                const errorTips = document.createElement('small');
                                                errorTips.classList.add('tips');
                                                errorTips.textContent = regexError.toString();
                                                inputWrap.appendChild(errorTips);
                                            }
                                            if (inputWrap) { inputWrap.classList.add('error'); }
                                            canSubmit = false;
                                        }
                                    }
                                }
                            }
                        });
                    }

                    let extraCanSubmit = true;
                    const validationFunc = form.getAttribute('data-vfunc');
                    if (canSubmit && (typeof window[validationFunc] === 'function')) {
                        // Preserve the legacy contract: the custom validator must
                        // return a truthy value to allow submission.
                        try {
                            extraCanSubmit = Boolean(window[validationFunc](canSubmit));
                        } catch (validationError) {
                            console.error('Custom form validator failed:', validationError);
                            extraCanSubmit = false;
                            const tipsMessageArea = document.querySelector('div.iweby-tips-message');
                            if (tipsMessageArea) {
                                thisInstance.tipsMsg('An error occurred during form validation. Please refresh the page and try again.', false);
                            }
                        }
                    }

                    if (canSubmit && extraCanSubmit) {
                        form.dataset.submitting = '1';

                        const requestData = {
                            method: 'POST',
                            url: form.action,
                            payload: Object.create(null),
                            includedToken: true,
                            dataType: 'json',
                            showBusy: busyMode,
                            // Form errors are rendered inline below instead of showing a
                            // second browser alert from the low-level request helper.
                            suppressErrorAlert: true
                        };

                        const formData = new FormData(form);
                        const blockedFieldNames = new Set(['__proto__', 'prototype', 'constructor']);
                        const hasUnsafeSegment = fieldName => String(fieldName)
                            .split(/[\[\].]+/).filter(Boolean)
                            .some(segment => blockedFieldNames.has(segment.toLowerCase()));

                        // Parse `name` into path segments: "a[b][c]" -> ['a', 'b', 'c']; "items[]" -> ['items', '']
                        const parseFieldPath = (key) => {
                            const parts = [];
                            const re = /^([^\[\]]+)|\[([^\]]*)\]/g;
                            let m;
                            while ((m = re.exec(key)) !== null) {
                                parts.push((m[1] !== undefined) ? m[1] : m[2]);
                            }
                            return parts;
                        };

                        // Write a nested payload based on a path; scalars with the same name are automatically converted into arrays; empty segments '[]' result in an append operation.
                        const setNestedValue = (target, path, value) => {
                            let node = target;
                            for (let i = 0; i < path.length; i++) {
                                const seg = path[i];
                                if (hasUnsafeSegment(seg)) { return; }
                                const isLast = (i === path.length - 1);
                                if (isLast) {
                                    if (seg === '') {
                                        if (Array.isArray(node)) { node.push(value); }
                                        return;
                                    }
                                    if (Array.isArray(node)) {
                                        const idx = Number(seg);
                                        if (Number.isInteger(idx) && idx >= 0) { node[idx] = value; }
                                        else { node.push(value); }
                                        return;
                                    }
                                    if (Object.prototype.hasOwnProperty.call(node, seg)) {
                                        if (!Array.isArray(node[seg])) { node[seg] = [node[seg]]; }
                                        node[seg].push(value);
                                    } else {
                                        node[seg] = value;
                                    }
                                } else {
                                    const nextSeg = path[i + 1];
                                    const needArray = (nextSeg === '' || /^\d+$/.test(nextSeg));
                                    if (node[seg] === undefined || node[seg] === null || (typeof node[seg] !== 'object')) {
                                        node[seg] = (needArray ? [] : Object.create(null));
                                    }
                                    node = node[seg];
                                }
                            }
                        };

                        formData.forEach(function(value, key) {
                            const path = parseFieldPath(key);
                            if (path.length === 0) { return; }
                            if (path.some(hasUnsafeSegment)) { return; }
                            setNestedValue(requestData.payload, path, value);
                        });
                        
                        thisInstance.doRequest(requestData, function(responseData) {
                            // A successful HTTP response can still contain an empty
                            // body or JSON null. Normalize it before reading properties.
                            const result = ((responseData && (typeof responseData === 'object'))
                                ? responseData
                                : { status: 0, message: 'The server returned an empty or invalid response.' });
                            const completeFunc = form.getAttribute('data-cfunc');
                            const extraFunc = form.getAttribute('data-efunc');
                            if (typeof window[completeFunc] === 'function') {
                                window[completeFunc](result);
                            } else {
                                if (thisInstance.isMatch(result.status, 200) && thisInstance.isValue(result.url)) {
                                    const continueNavigation = () => {
                                        if (thisInstance.isMatch(result.url, '#')) {
                                            window.location.reload();
                                        } else if (!thisInstance.navigateTo(result.url)) {
                                            thisInstance.tipsMsg('The server returned an invalid redirect URL.', false);
                                        }
                                    };
                                    if (alertResult) {
                                        thisInstance.alert(result.message || 'Operation completed.', continueNavigation);
                                    } else {
                                        continueNavigation();
                                    }
                                    return;
                                }

                                thisInstance.tipsMsg(
                                    result.message || 'The request could not be completed.',
                                    thisInstance.isMatch(result.status, 200)
                                );
                                if (typeof window[extraFunc] === 'function') {
                                    window[extraFunc](result);
                                }
                            }
                        }, function() {
                            setTimeout(() => { form.dataset.submitting = '0'; }, 500);
                        }, null, function(requestError) {
                            // Always surface transport/HTTP errors to the form user. This
                            // callback also runs for busy-state rejection and request timeout.
                            const errorMessage = ((requestError && requestError.message)
                                ? requestError.message
                                : 'The request could not be completed. Please try again.');
                            thisInstance.tipsMsg(errorMessage, false);
                        });
                    } else if (!canSubmit && extraCanSubmit) {
                        const tipsMessageArea = document.querySelector('div.iweby-tips-message');
                        if (tipsMessageArea) {
                            thisInstance.tipsMsg(thisInstance.language[thisInstance.currentLangCode]['errorRequiredAll'], false);
                        }
                        thisInstance.scrollTo('.error');
                    }

                    return false;
                });

                form.addEventListener('reset', thisInstance.deBounce(function() {
                    const resetElements = Array.from(form.elements).filter(element =>
                        element.matches && element.matches('input, select, textarea')
                    );
                    if (resetElements.length > 0) {
                        resetElements.forEach(function(element) {
                            if (thisInstance.isMatch(element.type, 'checkbox') ||
                                thisInstance.isMatch(element.type, 'select-one') ||
                                thisInstance.isMatch(element.type, 'select-multiple')) {
                                element.dispatchEvent(new Event('change', { bubbles: true }));
                            } 
                            else if (thisInstance.isMatch(element.type, 'radio')) {
                                const rbWrap = element.closest('div.iweby-radio');
                                if (rbWrap) {
                                    rbWrap.classList.toggle('checked', element.checked);
                                    rbWrap.classList.remove('error');
                                }
                            }
                            else {
                                if (element.closest('div.iweby-input-autocomplete')) {
                                    const ac = element.closest('div.iweby-input-autocomplete');
                                    ac.classList.remove('error');
                                    const oriSmallTips = ac.querySelector('small.tips');
                                    if (oriSmallTips) { oriSmallTips.remove(); }

                                    const fillID = ac.querySelector('input.fill-id');
                                    const fillText = ac.querySelector('input.fill-text');
                                    const oriFillReset = ac.querySelector('a.fill-reset');
                                    if (oriFillReset) { oriFillReset.remove(); }
                                    if (!fillID || !fillText) { return; }

                                    if (thisInstance.isValue(fillText.getAttribute('data-value')) &&
                                        thisInstance.isValue(fillText.getAttribute('data-default'))) {
                                        fillID.value = fillText.getAttribute('data-value');
                                        fillText.value = fillText.getAttribute('data-default');
                                        fillText.readOnly = true;

                                        const fillReset = document.createElement('a');
                                        fillReset.classList.add('fill-reset');
                                        const fillResetIcon = document.createElement('i');
                                        fillResetIcon.classList.add('fa', 'fa-times');
                                        fillResetIcon.style.color = '#d73d32';
                                        fillReset.appendChild(fillResetIcon);
                                        ac.appendChild(fillReset);
                                    }
                                } else {
                                    element.dispatchEvent(new Event('input', { bubbles: true }));
                                }
                            }
                        });
                    }
                }, 250, false));
            });
        }
    }

    /**
    * Opens the multi-file upload dialog and manages selected file state.
    *
    * Client-side extension/size checks are only convenience feedback. The
    * receiving server must inspect file bytes, enforce size limits, check the
    * user's authorization, generate safe storage names, and prevent execution.
    *
    * @param {Object} options - Upload URL, payload, allowedTypes, maxFileSize,
    *   maxFiles, custom messages, button markup, and autoClose options.
    * @param {Function} callBack - Optional callback after the dialog closes.
    */
    uploader(options, callBack) {
        const thisInstance = this;
        
        if (document.querySelector('div.iweby-info-dialog.uploader')) {
            console.warn('uploader: another upload dialog is already open.');
            return;
        }
        document.querySelectorAll('input[type="file"][data-iweby-temp-uploader="1"]').forEach(el => {
            el.closest('div')?.remove() || el.remove();
        });

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.multiple = true;
        fileInput.setAttribute('data-iweby-temp-uploader', '1');
        fileInput.addEventListener('change', thisInstance.deBounce(function(e) {

            const target = e.target;
            const inputEl = target;

            // Cap queue size to keep preview creation and DOM updates bounded.
            const requestedMaxFiles = ((thisInstance.isValue(options) && thisInstance.isValue(options.maxFiles))
                ? parseInt(options.maxFiles, 10)
                : 8);
            const maxFiles = (Number.isFinite(requestedMaxFiles)
                ? Math.min(100, Math.max(1, requestedMaxFiles))
                : 8);
            let selectedFiles = inputEl.files;
            if (selectedFiles.length > maxFiles) {
                selectedFiles = Array.from(selectedFiles).slice(0, maxFiles);
            }
            thisInstance.uploaderFiles.selectedFiles = selectedFiles;
            thisInstance.uploaderFilesIgnore.selectedFiles = [-1];
            thisInstance.uploaderOptions.selectedFiles = {
                method: 'POST',
                url: '',
                payload: {},
                includedToken: true,
                dataType: 'json',
                showBusy: false,

                allowedTypes: '',
                maxFileSize: 64,
                typeErrorMessage: thisInstance.language[thisInstance.currentLangCode]['errorFileType'],
                maxErrorMessage: thisInstance.language[thisInstance.currentLangCode]['errorMaxFileSize'],
                btnStartAll: '<i class="fa fa-cloud-upload" aria-hidden="true" style="display:block;"></i>',
                btnClose: '<i class="fa fa-close" aria-hidden="true" style="display:block;"></i>',
                btnStart: '<i class="fa fa-cloud-upload" aria-hidden="true" style="display:block;"></i>',
                btnRemove: '<i class="fa fa-trash" aria-hidden="true" style="display:block;"></i>',
                autoClose: true
            };
            if (thisInstance.isValue(options)) {
                Object.assign(thisInstance.uploaderOptions.selectedFiles, options);
            }
            const selectedAllowedTypes = thisInstance.uploaderOptions.selectedFiles.allowedTypes;
            thisInstance.uploaderOptions.selectedFiles.allowedTypes = (Array.isArray(selectedAllowedTypes)
                ? selectedAllowedTypes.map(type => String(type).trim().toLowerCase()).filter(Boolean)
                : (((typeof selectedAllowedTypes === 'string') && selectedAllowedTypes.trim())
                    ? selectedAllowedTypes.split('|').map(type => type.trim().toLowerCase()).filter(Boolean)
                    : []));
            const selectedMaxSize = Number(thisInstance.uploaderOptions.selectedFiles.maxFileSize);
            thisInstance.uploaderOptions.selectedFiles.maxFileSize = (Number.isFinite(selectedMaxSize) && selectedMaxSize >= 0 ? selectedMaxSize : 64);
            thisInstance.uploaderOptions.selectedFiles.maxErrorMessage =
                String(thisInstance.uploaderOptions.selectedFiles.maxErrorMessage || 'Maximum allowed file size is {num}M.')
                    .replace('{num}', thisInstance.uploaderOptions.selectedFiles.maxFileSize);

            if (thisInstance.isValue(thisInstance.uploaderOptions.selectedFiles.url) &&
                thisInstance.uploaderFiles.selectedFiles.length > 0) {
                const uploaderDiv = document.createElement('div');
                uploaderDiv.classList.add('action');

                const startAllButton = document.createElement('button');
                startAllButton.type = 'button';
                startAllButton.classList.add('start-all');
                startAllButton.innerHTML = thisInstance.uploaderOptions.selectedFiles.btnStartAll;

                const closeAllButton = document.createElement('button');
                closeAllButton.type = 'button';
                closeAllButton.classList.add('close');
                closeAllButton.innerHTML = thisInstance.uploaderOptions.selectedFiles.btnClose;

                uploaderDiv.appendChild(startAllButton);
                uploaderDiv.appendChild(closeAllButton);

                const listContainer = document.createElement('div');
                listContainer.classList.add('list');

                const dialogContent = document.createElement('div');
                dialogContent.appendChild(uploaderDiv);
                dialogContent.appendChild(listContainer);

                thisInstance.dialog(dialogContent.innerHTML, function() {
                    thisInstance.uploaderPreview(thisInstance.uploaderFiles.selectedFiles);
                    
                    const listEl = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > div > div.list');
                    if (!listEl) { return; }

                    const startAllBtn = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > div > div.action > button.start-all');
                    const closeAllBtn = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > div > div.action > button.close');
            
                    if (startAllBtn) {
                        startAllBtn.addEventListener('click', thisInstance.deBounce(function() {
                            const items = listEl.querySelectorAll('div.item');
                            const loopUploadIndex = [];
                            items.forEach(function(item) {
                                loopUploadIndex.push(item.getAttribute('data-index').toString());
                            });
                            thisInstance.uploaderStart(-1, loopUploadIndex, loopUploadIndex[loopUploadIndex.length - 1]);
                        }));
                    }

                    if (closeAllBtn) {
                        closeAllBtn.addEventListener('click', thisInstance.deBounce(function() {
                            const btnClose = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > button.btn-close');
                            if (btnClose) { btnClose.dispatchEvent(new Event('click', { bubbles: true })); }
                        }));
                    }
                    
                    listEl.querySelectorAll('div.item > button.start').forEach(function(button) {
                        button.addEventListener('click', thisInstance.deBounce(function(e1) {
                            const target = e1.target.closest('button');
                            thisInstance.uploaderStart(
                                target.closest('div.item').getAttribute('data-index')
                            );
                        }));
                    });

                    listEl.querySelectorAll('div.item > button.remove').forEach(function(button) {
                        button.addEventListener('click', thisInstance.deBounce(function(e2) {
                            const target = e2.target.closest('button');
                            thisInstance.uploaderFilesIgnore.selectedFiles.push(
                                target.closest('div.item').getAttribute('data-index').toString()
                            );
                            target.closest('div.item').remove();
                            if (listEl.querySelectorAll('div.item').length === 0) {
                                const btnClose = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > button.btn-close');
                                if (btnClose) { btnClose.dispatchEvent(new Event('click', { bubbles: true })); }
                            }
                        }));
                    });
                }, function() {
                    document.querySelectorAll('input[type="file"][data-iweby-temp-uploader="1"]').forEach(el => {
                        el.closest('div')?.remove() || el.remove();
                    });
                    if (typeof callBack === 'function') { callBack(); }
                }, 'uploader');
            }
        }));

        fileInput.style.display = 'none';
        document.body.appendChild(fileInput);
        fileInput.click();
    }

    /**
    * Attaches an inline upload queue to an existing file input element.
    * The input's original name is removed because files are sent individually
    * through the AJAX queue rather than through the parent form submission.
    * Server-side validation and storage safety are still required.
    *
    * @param {string} fileInputID - ID of the existing file input.
    * @param {Object} options - Upload endpoint and validation/display settings.
    * @param {Function} callBack - Optional callback after the queue is cleared.
    */
    uploaderArea(fileInputID, options, callBack) {
        const thisInstance = this;

        const fileInput = document.getElementById(fileInputID);
        if (!fileInput || fileInput.type !== 'file') {
            console.warn('uploaderArea: a valid file input ID is required.');
            return;
        }
        fileInput.removeAttribute('name');
        fileInput.multiple = true;
        fileInput.addEventListener('change', thisInstance.deBounce(function(e) {

            const target = e.target;
            const inputEl = target;
            const key = 'inline_selectedFiles_' + thisInstance.md5.hash(fileInputID);

            // Cap queue size to keep preview creation and DOM updates bounded.
            const requestedMaxFiles = ((thisInstance.isValue(options) && thisInstance.isValue(options.maxFiles))
                ? parseInt(options.maxFiles, 10)
                : 8);
            const maxFiles = (Number.isFinite(requestedMaxFiles)
                ? Math.min(100, Math.max(1, requestedMaxFiles))
                : 8);
            let selectedFiles = inputEl.files;
            if (selectedFiles.length > maxFiles) {
                selectedFiles = Array.from(selectedFiles).slice(0, maxFiles);
            }
            thisInstance.uploaderFiles[key] = selectedFiles;
            thisInstance.uploaderFilesIgnore[key] = [-1];
            thisInstance.uploaderOptions[key] = {
                method: 'POST',
                url: '',
                payload: {},
                includedToken: true,
                dataType: 'json',
                showBusy: false,

                allowedTypes: '',
                maxFileSize: 64,
                typeErrorMessage: thisInstance.language[thisInstance.currentLangCode]['errorFileType'],
                maxErrorMessage: thisInstance.language[thisInstance.currentLangCode]['errorMaxFileSize'],
                btnStartAll: '<i class="fa fa-cloud-upload" aria-hidden="true" style="display:block;"></i>',
                btnClose: '<i class="fa fa-close" aria-hidden="true" style="display:block;"></i>',
                btnStart: '<i class="fa fa-cloud-upload" aria-hidden="true" style="display:block;"></i>',
                btnRemove: '<i class="fa fa-trash" aria-hidden="true" style="display:block;"></i>',
                autoClose: true
            };
            if (thisInstance.isValue(options)) {
                thisInstance.uploaderOptions[key] = Object.assign(
                    thisInstance.uploaderOptions[key], options
                );
            }
            const inlineAllowedTypes = thisInstance.uploaderOptions[key].allowedTypes;
            thisInstance.uploaderOptions[key].allowedTypes = (Array.isArray(inlineAllowedTypes)
                ? inlineAllowedTypes.map(type => String(type).trim().toLowerCase()).filter(Boolean)
                : (((typeof inlineAllowedTypes === 'string') && inlineAllowedTypes.trim())
                    ? inlineAllowedTypes.split('|').map(type => type.trim().toLowerCase()).filter(Boolean)
                    : []));
            const inlineMaxSize = Number(thisInstance.uploaderOptions[key].maxFileSize);
            thisInstance.uploaderOptions[key].maxFileSize = (Number.isFinite(inlineMaxSize) && inlineMaxSize >= 0 ? inlineMaxSize : 64);
            thisInstance.uploaderOptions[key].maxErrorMessage =
                String(thisInstance.uploaderOptions[key].maxErrorMessage || 'Maximum allowed file size is {num}M.')
                    .replace('{num}', thisInstance.uploaderOptions[key].maxFileSize);

            if (thisInstance.isValue(thisInstance.uploaderOptions[key].url) && inputEl.files.length > 0) {
                const dropzoneRoot = target.closest('div.iweby-files-dropzone');
                if (!dropzoneRoot) { return; }
                const uploaderAreDiv = dropzoneRoot.querySelector('div.iweby-files-uploader');
                if (!uploaderAreDiv) { return; }
                // Clear the list from the previous selection to prevent DOM accumulation during multiple selections
                uploaderAreDiv.innerHTML = '';

                const uploaderDiv = document.createElement('div');
                uploaderDiv.className = 'action';

                const startAllButton = document.createElement('button');
                startAllButton.className = 'start-all';
                startAllButton.type = 'button';
                startAllButton.title = 'Start All';
                startAllButton.innerHTML = '<i class="fa fa-cloud-upload" aria-hidden="true" style="display:block;"></i>';

                const closeAllButton = document.createElement('button');
                closeAllButton.className = 'close';
                closeAllButton.type = 'button';
                closeAllButton.innerHTML = '<i class="fa fa-close" aria-hidden="true" style="display:block;"></i>';

                const listContainer = document.createElement('div');
                listContainer.classList.add('list');

                uploaderDiv.appendChild(startAllButton);
                uploaderDiv.appendChild(closeAllButton);
                uploaderAreDiv.appendChild(uploaderDiv);
                uploaderAreDiv.appendChild(listContainer);

                thisInstance.uploaderPreview(thisInstance.uploaderFiles[key], 0, fileInputID);

                startAllButton.addEventListener('click', thisInstance.deBounce(function() {
                    const items = listContainer.querySelectorAll('div.item');
                    const loopUploadIndex = [];
                    items.forEach(function(item) {
                        loopUploadIndex.push(item.getAttribute('data-index').toString());
                    });
                    thisInstance.uploaderStart(-1, loopUploadIndex, loopUploadIndex[loopUploadIndex.length - 1], fileInputID);
                }));

                closeAllButton.addEventListener('click', thisInstance.deBounce(function() {
                    uploaderAreDiv.innerHTML = '';
                    inputEl.value = '';
                    if (typeof callBack === 'function') { callBack(); }
                }));

                listContainer.querySelectorAll('div.item > button.start').forEach(function(button) {
                    button.addEventListener('click', thisInstance.deBounce(function(e1) {
                        const target = e1.target.closest('button');
                        thisInstance.uploaderStart(
                            target.closest('div.item').getAttribute('data-index'),
                            null, null, fileInputID
                        );
                    }));
                });

                listContainer.querySelectorAll('div.item > button.remove').forEach(function(button) {
                    button.addEventListener('click', thisInstance.deBounce(function(e2) {
                        const target = e2.target.closest('button');
                        thisInstance.uploaderFilesIgnore[key].push(
                            target.closest('div.item').getAttribute('data-index').toString()
                        );
                        target.closest('div.item').remove();
                        if (listContainer.querySelectorAll('div.item').length === 0) {
                            uploaderAreDiv.innerHTML = '';
                            inputEl.value = '';
                        }
                    }));
                });
            }
        }));

        const parent = fileInput.parentElement;
        if (!parent) { return; }
        const expectedId = fileInputID + '-iweby-files-dropzone';
        if (!parent.id) {
            parent.id = expectedId;
        } else if (parent.id !== expectedId) {
            parent.setAttribute('data-iweby-dropzone', fileInputID);
        }
        parent.classList.add('iweby-files-dropzone');

        const uploaderDiv = document.createElement('div');
        uploaderDiv.className = 'iweby-files-uploader';
        parent.appendChild(uploaderDiv);
    }

    /**
    * Renders a preview for a selected file.
    * @param {*} selectingFiles - SelectingFiles value.
    * @param {*} key - Key value.
    * @param {*} fileInputID - FileInputID value.
    */
    uploaderPreview(selectingFiles, key = 0, fileInputID) {
        const thisInstance = this;
        // Match a real image extension at the end of the filename.
        const regex = /\.(?:jpe?g|gif|png|bmp)$/i;

        if (key >= selectingFiles.length) { return; }

        const file = selectingFiles[key];
        const extension = file.name.split('.').pop().toLowerCase();
        let checking = true;

        const itemDiv = document.createElement('div');
        itemDiv.classList.add('item');
        itemDiv.setAttribute('data-index', key);

        const photoDiv = document.createElement('div');
        photoDiv.classList.add('photo');
        const imgElement = document.createElement('img');

        if (regex.test(file.name.toLowerCase()) && (typeof FileReader !== 'undefined')) {
            const reader = new FileReader();
            reader.onload = function(e) {
                imgElement.src = e.target.result;
                photoDiv.appendChild(imgElement);
            };
            reader.readAsDataURL(file);
        } else {
            const fileIcons = {
                pdf: '<i class="fa fa-file-pdf-o" aria-hidden="true" style="color:#ef4130;"></i>',
                doc: '<i class="fa fa-file-word-o" aria-hidden="true" style="color:#5091cd;"></i>',
                docx: '<i class="fa fa-file-word-o" aria-hidden="true" style="color:#5091cd;"></i>',
                xls: '<i class="fa fa-file-excel-o" aria-hidden="true" style="color:#66cdaa;"></i>',
                xlsx: '<i class="fa fa-file-excel-o" aria-hidden="true" style="color:#66cdaa;"></i>',
                ppt: '<i class="fa fa-file-powerpoint-o" aria-hidden="true" style="color:#f7b002;"></i>',
                pptx: '<i class="fa fa-file-powerpoint-o" aria-hidden="true" style="color:#f7b002;"></i>',
                txt: '<i class="fa fa-file-text-o" aria-hidden="true"></i>',
                avi: '<i class="fa fa-file-video-o" aria-hidden="true" style="color:#5091cd;"></i>',
                mov: '<i class="fa fa-file-video-o" aria-hidden="true" style="color:#5091cd;"></i>',
                mp4: '<i class="fa fa-file-video-o" aria-hidden="true" style="color:#5091cd;"></i>',
                ogg: '<i class="fa fa-file-video-o" aria-hidden="true" style="color:#5091cd;"></i>',
                wmv: '<i class="fa fa-file-video-o" aria-hidden="true" style="color:#5091cd;"></i>',
                webm: '<i class="fa fa-file-video-o" aria-hidden="true" style="color:#5091cd;"></i>',
                mp3: '<i class="fa fa-file-audio-o" aria-hidden="true" style="color:#66cdaa;"></i>',
                wav: '<i class="fa fa-file-audio-o" aria-hidden="true" style="color:#66cdaa;"></i>',
                rar: '<i class="fa fa-file-zip-o" aria-hidden="true" style="color:#f7b002;"></i>',
                zip: '<i class="fa fa-file-zip-o" aria-hidden="true" style="color:#f7b002;"></i>'
            };
            photoDiv.innerHTML = (fileIcons[extension] || '<i class="fa fa-file-code-o" aria-hidden="true"></i>');
        }

        itemDiv.appendChild(photoDiv);

        const infoDiv = document.createElement('div');
        infoDiv.classList.add('info');

        const titleDiv = document.createElement('div');
        titleDiv.classList.add('title');

        titleDiv.textContent = file.name;
        infoDiv.appendChild(titleDiv);

        const sizeDiv = document.createElement('div');
        sizeDiv.classList.add('size');
        sizeDiv.textContent = thisInstance.formatBytes(file.size, 0);
        infoDiv.appendChild(sizeDiv);

        const hashKey = (thisInstance.isValue(fileInputID)
            ? 'inline_selectedFiles_' + thisInstance.md5.hash(fileInputID)
            : 'selectedFiles');

        const options = thisInstance.uploaderOptions[hashKey];
        if (!options) {
            console.warn('uploaderPreview: upload options were not initialized.');
            return;
        }
        const allowedTypes = (Array.isArray(options.allowedTypes)
            ? options.allowedTypes
            : (((typeof options.allowedTypes === 'string') && options.allowedTypes) ? options.allowedTypes.split('|') : []));
        const configuredMaxSize = Number(options.maxFileSize);
        const maxFileSize = ((Number.isFinite(configuredMaxSize) && configuredMaxSize >= 0)
            ? configuredMaxSize
            : 64) * 1024 * 1024;

        if (allowedTypes.length && allowedTypes.indexOf(extension) < 0) {
            const tipsDiv = document.createElement('div');
            tipsDiv.classList.add('tips');
            const small = document.createElement('small');
            small.textContent = options.typeErrorMessage;
            tipsDiv.appendChild(small);
            infoDiv.appendChild(tipsDiv);
            checking = false;
        } else if (file.size > maxFileSize) {
            const tipsDiv = document.createElement('div');
            tipsDiv.classList.add('tips');
            const small = document.createElement('small');
            small.textContent = options.maxErrorMessage;
            tipsDiv.appendChild(small);
            infoDiv.appendChild(tipsDiv);
            checking = false;
        } else {
            const progressBar = document.createElement('div');
            progressBar.classList.add('progress-bar');
            progressBar.innerHTML = '<div class="percent"></div>';
            infoDiv.appendChild(progressBar);
        }

        itemDiv.appendChild(infoDiv);

        if (checking) {
            const startButton = document.createElement('button');
            startButton.type = 'button';
            startButton.classList.add('start');
            startButton.innerHTML = '<i class="fa fa-cloud-upload" aria-hidden="true" style="display:block;"></i>';
            itemDiv.appendChild(startButton);
        }

        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.classList.add('remove');
        removeButton.innerHTML = '<i class="fa fa-trash" aria-hidden="true" style="display:block;"></i>';
        itemDiv.appendChild(removeButton);

        let dropzoneElement = null;
        if (thisInstance.isValue(fileInputID)) {
            const dropzoneRoot = document.getElementById(fileInputID + '-iweby-files-dropzone') ||
                Array.from(document.querySelectorAll('[data-iweby-dropzone]'))
                    .find(element => element.getAttribute('data-iweby-dropzone') === fileInputID);
            dropzoneElement = (dropzoneRoot
                ? dropzoneRoot.querySelector('div.iweby-files-uploader > div.list')
                : null);
        } else {
            dropzoneElement = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > div > div.list');
        }
        if (!dropzoneElement) {
            console.warn('uploaderPreview: upload list container was not found.');
            thisInstance.uploaderPreview(selectingFiles, key + 1, fileInputID);
            return;
        }
        dropzoneElement.appendChild(itemDiv);

        thisInstance.uploaderPreview(selectingFiles, key + 1, fileInputID);
    }

    /**
    * Uploads a queued file and updates its progress state.
    * @param {*} index - Index value.
    * @param {*} loopUploadIndex - LoopUploadIndex value.
    * @param {*} lastUploadIndex - LastUploadIndex value.
    * @param {*} fileInputID - FileInputID value.
    */
    uploaderStart(index, loopUploadIndex, lastUploadIndex, fileInputID) {
        const thisInstance = this;

        const mainIndex = (thisInstance.isValue(fileInputID)
            ? 'inline_selectedFiles_' + thisInstance.md5.hash(fileInputID)
            : 'selectedFiles');

        const uploaderDialog = (thisInstance.isValue(fileInputID)
            ? (document.getElementById(fileInputID + '-iweby-files-dropzone') ||
               Array.from(document.querySelectorAll('[data-iweby-dropzone]'))
                   .find(element => element.getAttribute('data-iweby-dropzone') === fileInputID))
            : document.querySelector('div.iweby-info-dialog.uploader'));

        if (!uploaderDialog) { return; }
        if (!thisInstance.uploaderActiveQueues) {
            thisInstance.uploaderActiveQueues = new Set();
        }
        // A queue is sequential; reject a second start-all/item-start for the same
        // uploader until the current queue has completed or failed.
        if (thisInstance.uploaderActiveQueues.has(mainIndex)) { return; }
        thisInstance.uploaderActiveQueues.add(mainIndex);

        const inlineFileInput = (thisInstance.isValue(fileInputID)
            ? document.getElementById(fileInputID)
            : null);
        const originalFileInputDisabled = (inlineFileInput ? inlineFileInput.disabled : null);
        uploaderDialog.classList.add('busy');

        let queueEnded = false;
        const safeEndFunction = () => {
            if (queueEnded) { return; }
            queueEnded = true;
            try {
                const startCount = uploaderDialog.querySelectorAll('div.list > div.item > button.start').length;
                if (startCount === 0) {
                    const oriBtnStartAll = uploaderDialog.querySelector('div.action > button.start-all');
                    if (oriBtnStartAll) { oriBtnStartAll.remove(); }
                    if (thisInstance.uploaderOptions[mainIndex] && thisInstance.uploaderOptions[mainIndex].autoClose) {
                        const closeBtn = uploaderDialog.querySelector('div.action > button.close');
                        if (closeBtn) { closeBtn.dispatchEvent(new Event('click', { bubbles: true })); }
                    }
                }
            } finally {
                uploaderDialog.classList.remove('busy');
                if (inlineFileInput && originalFileInputDisabled !== null) {
                    inlineFileInput.disabled = originalFileInputDisabled;
                }
                thisInstance.uploaderActiveQueues.delete(mainIndex);
            }
        };

        let queue;
        if (!thisInstance.isValue(loopUploadIndex)) {
            queue = [String(index)];
        } else {
            queue = loopUploadIndex.map(String);
        }

        const ignoreList = thisInstance.uploaderFilesIgnore[mainIndex] || [];
        queue = queue.filter(i => !ignoreList.includes(i));

        if (queue.length === 0) {
            safeEndFunction();
            return;
        }
        // Inline mode uses the same input as the next-selection trigger. Keep it
        // disabled during the active queue so a new selection cannot replace the
        // FileList that the remaining queue entries still need to upload.
        if (inlineFileInput) { inlineFileInput.disabled = true; }

        const showUploadQueueError = (itemIndex, message) => {
            const itemDiv = uploaderDialog.querySelector('div.list > div.item[data-index="' + itemIndex + '"]');
            if (itemDiv) {
                const info = itemDiv.querySelector('div.info');
                if (info) {
                    const small = document.createElement('small');
                    small.textContent = String(message);
                    info.appendChild(small);
                }
            }
        };

        const processNext = () => {
            if (queue.length === 0) {
                safeEndFunction();
                return;
            }
            const currentIndex = queue.shift();
            if (!thisInstance.uploaderFilesIgnore[mainIndex]) {
                thisInstance.uploaderFilesIgnore[mainIndex] = [];
            }
           
            const selectingFiles = thisInstance.uploaderFiles[mainIndex];
            const file = (selectingFiles && selectingFiles[currentIndex]);
            if (!file) {
                processNext();
                return;
            }

            const extension = file.name.split('.').pop().toLowerCase();
            const opts = thisInstance.uploaderOptions[mainIndex];
            if (!opts || !opts.url) {
                showUploadQueueError(currentIndex, 'Upload endpoint is not configured.');
                processNext();
                return;
            }
            let checking = true;
            if (thisInstance.isValue(opts.allowedTypes) &&
                opts.allowedTypes.length > 0 &&
                !opts.allowedTypes.includes(extension)) {
                checking = false;
            } else if (file.size > opts.maxFileSize * 1024 * 1024) {
                checking = false;
            }
            if (!checking) {
                processNext();
                return;
            }

            // Keep the file as a File value in the payload. doRequest() will
            // serialize it to FormData without converting it into a lossy object.
            const payload = Object.assign(Object.create(null), {
                page_action: 'file_upload'
            });
            if (opts.payload && (typeof opts.payload === 'object')) {
                Object.keys(opts.payload).forEach(key => {
                    if (!['__proto__', 'prototype', 'constructor', 'myfile'].includes(key)) {
                        payload[key] = opts.payload[key];
                    }
                });
            }
            payload.myfile = file;

            const showUploadResult = (message, successful) => {
                const itemDiv = uploaderDialog.querySelector(
                    'div.list > div.item[data-index="' + currentIndex + '"]'
                );
                if (itemDiv) {
                    const oriProgressBar = itemDiv.querySelector('div.info > div.progress-bar');
                    if (oriProgressBar) { oriProgressBar.remove(); }
                    const oriProgressText = itemDiv.querySelector('.progress-text');
                    if (oriProgressText) { oriProgressText.remove(); }

                    const infoDiv = itemDiv.querySelector('div.info');
                    const tipsDiv = document.createElement('div');
                    tipsDiv.classList.add('tips');
                    if (!successful) { tipsDiv.classList.add('error'); }
                    const small = document.createElement('small');
                    small.textContent = String(message || (successful ? 'Upload completed.' : 'Upload failed.'));
                    tipsDiv.appendChild(small);
                    infoDiv.appendChild(tipsDiv);

                    if (successful) {
                        // If successful, record 'ignore' and remove the 'start' button; if it fails, keep the button to allow a retry.
                        if (thisInstance.uploaderFilesIgnore[mainIndex] &&
                            !thisInstance.uploaderFilesIgnore[mainIndex].includes(currentIndex)) {
                            thisInstance.uploaderFilesIgnore[mainIndex].push(currentIndex);
                        }
                        const startBtn = itemDiv.querySelector('button.start');
                        if (startBtn) { startBtn.remove(); }
                    } else {
                        // Failure: Remove from `ignore` (if present), keep the Start button
                        if (thisInstance.uploaderFilesIgnore[mainIndex]) {
                            thisInstance.uploaderFilesIgnore[mainIndex] = thisInstance.uploaderFilesIgnore[mainIndex].filter(i => i !== currentIndex);
                        }
                        const startBtn = itemDiv.querySelector('button.start');
                        if (startBtn) { startBtn.style.display = ''; }
                    }
                }
            };

            // Update both the visual fill and a readable percentage label.
            // Inline styles provide a visible fallback even when the page's
            // optional uploader stylesheet does not define progress-bar colors.
            const updateUploadProgress = (progressValue) => {
                const itemDiv = uploaderDialog.querySelector(
                    'div.list > div.item[data-index="' + currentIndex + '"]'
                );
                if (!itemDiv) { return; }

                const progressBar = itemDiv.querySelector('div.info > div.progress-bar');
                if (!progressBar) { return; }

                const percent = Math.min(100, Math.max(0, Number(progressValue) || 0));
                const fill = progressBar.querySelector('.percent');
                progressBar.setAttribute('role', 'progressbar');
                progressBar.setAttribute('aria-label', 'File upload progress');
                progressBar.setAttribute('aria-valuemin', '0');
                progressBar.setAttribute('aria-valuemax', '100');
                progressBar.setAttribute('aria-valuenow', String(percent));
                progressBar.title = percent + '%';
                Object.assign(progressBar.style, {
                    display: 'block',
                    position: 'relative',
                    width: '100%',
                    height: '8px',
                    overflow: 'hidden',
                    backgroundColor: '#e5e7eb',
                    borderRadius: '999px'
                });

                if (fill) {
                    Object.assign(fill.style, {
                        display: 'block',
                        width: percent + '%',
                        height: '100%',
                        minHeight: '8px',
                        backgroundColor: '#2783d8',
                        borderRadius: '999px',
                        transition: 'width 120ms ease'
                    });
                }

                let label = itemDiv.querySelector('.progress-text');
                if (!label) {
                    label = document.createElement('small');
                    label.className = 'progress-text';
                    Object.assign(label.style, {
                        display: 'block',
                        marginTop: '3px',
                        fontSize: '11px',
                        lineHeight: '1.3',
                        color: '#666',
                        textAlign: 'right'
                    });
                    progressBar.insertAdjacentElement('afterend', label);
                }
                label.textContent = Math.round(percent) + '%';
            };

            // Show 0% immediately so the user can see that this file has started.
            updateUploadProgress(0);

            thisInstance.doRequest({
                method: 'POST',
                url: opts.url,
                payload,
                includedToken: true,
                dataType: 'json',
                showBusy: false,
                suppressErrorAlert: true
            }, function(responseData) {
                try {
                    const result = ((responseData && (typeof responseData === 'object'))
                        ? responseData
                        : { status: 0, message: 'Empty upload response.' });
                    const successful = String(result.status) === '200' || result.success === true;
                    showUploadResult(result.message || (successful ? 'Upload completed.' : 'Upload failed.'), successful);
                } finally {
                    processNext();
                }
            }, null, function(percentComplete) {
                // Fourth doRequest() argument is the upload-progress callback.
                updateUploadProgress(percentComplete);
            }, function(error) {
                // Network/HTTP/timeout failures must not strand the queue in
                // its busy state. Mark this item and continue with the next one.
                try {
                    showUploadResult(error && error.message, false);
                } finally {
                    processNext();
                }
            });
        };

        processNext();
    }

    /**
    * Displays a dismissible information dialog.
    * @param {*} message - Message value.
    * @param {*} callBack - CallBack value.
    * @param {*} customizeClassName - CustomizeClassName value.
    */
    alert(message, callBack, customizeClassName) {

        if (document.querySelectorAll('div.iweby-alert-dialog').length > 0) {
            return;
        }

        const thisInstance = this;
        if (thisInstance.isValue(message)) {

            const alertDialog = document.createElement('div');
            alertDialog.classList.add('iweby-alert-dialog');
            if (thisInstance.isValue(customizeClassName)) {
                String(customizeClassName).split(/\s+/).filter(Boolean).forEach(className => alertDialog.classList.add(className));
            }

            const innerDiv = document.createElement('div');
            const contentDiv = document.createElement('div');
            contentDiv.classList.add('content');
            contentDiv.style.transition = 'transform 0.5s ease, opacity 0.5s ease';
            contentDiv.style.transform = 'translateY(-320%)';
            contentDiv.style.opacity = '0';

            const detailsDiv = document.createElement('div');
            // Alert messages are plain text by default. Use dialog()/modalDialog()
            // for trusted markup; never insert an API response with innerHTML.
            detailsDiv.textContent = String(message);

            const closeButton = document.createElement('button');
            closeButton.type = 'button';
            closeButton.classList.add('btn');
            closeButton.classList.add('btn-close');
            closeButton.textContent = thisInstance.language[thisInstance.currentLangCode]['btnConfirm'];
            closeButton.addEventListener('click', thisInstance.deBounce(function(e) {
                const target = e.target;
                contentDiv.style.transform = 'translateY(-320%)';
                contentDiv.style.opacity = '0';
                contentDiv.addEventListener('transitionend', function() {
                    target.closest('div.iweby-alert-dialog').remove();
                    if (document.querySelectorAll('div.iweby-alert-dialog').length === 0 && document.querySelectorAll('div.iweby-info-dialog').length === 0) {
                        document.body.classList.remove('iweby-disable-scroll');
                    }

                    if (typeof callBack === 'function') {
                        callBack();
                    }
                }, {
                    once: true
                });
            }));

            const viewer = (document.querySelector('div.iweby-viewer') || document.body);
            innerDiv.appendChild(contentDiv);
            contentDiv.appendChild(detailsDiv);
            contentDiv.appendChild(closeButton);
            alertDialog.appendChild(innerDiv);
            viewer.insertBefore(alertDialog, viewer.firstChild);
            document.body.classList.add('iweby-disable-scroll');

            setTimeout(function() {
                thisInstance.showBusy(false);
                contentDiv.style.transform = 'translateY(0)';
                contentDiv.style.opacity = '1';
            }, 100);
        }
        else {

            if (typeof callBack === 'function') {
                callBack();
            }
        }
    }

    /**
    * Displays a confirmation dialog and reports the selected action.
    * @param {*} message - Message value.
    * @param {*} callBack - CallBack value.
    * @param {*} customizeClassName - CustomizeClassName value.
    */
    confirm(message, callBack, customizeClassName) {

        if (document.querySelectorAll('div.iweby-alert-dialog').length > 0) {
            return;
        }

        const thisInstance = this;
        if (thisInstance.isValue(message)) {

            const alertDialog = document.createElement('div');
            alertDialog.classList.add('iweby-alert-dialog');
            if (thisInstance.isValue(customizeClassName)) {
                String(customizeClassName).split(/\s+/).filter(Boolean).forEach(className => alertDialog.classList.add(className));
            }

            const innerDiv = document.createElement('div');
            const contentDiv = document.createElement('div');
            contentDiv.classList.add('content');
            contentDiv.style.transition = 'transform 0.5s ease, opacity 0.5s ease';
            contentDiv.style.transform = 'translateY(-320%)';
            contentDiv.style.opacity = '0';

            const detailsDiv = document.createElement('div');
            // Confirmation prompts are plain text to keep server messages inert.
            detailsDiv.textContent = String(message);

            const yesButton = document.createElement('button');
            yesButton.type = 'button';
            yesButton.classList.add('btn');
            yesButton.classList.add('btn-yes');
            yesButton.textContent = thisInstance.language[thisInstance.currentLangCode]['btnYes'];
            yesButton.addEventListener('click', thisInstance.deBounce(function(e) {
                const target = e.target;
                contentDiv.style.transform = 'translateY(-320%)';
                contentDiv.style.opacity = '0';
                contentDiv.addEventListener('transitionend', function() {
                    target.closest('div.iweby-alert-dialog').remove();
                    if (document.querySelectorAll('div.iweby-alert-dialog').length === 0 && document.querySelectorAll('div.iweby-info-dialog').length === 0) {
                        document.body.classList.remove('iweby-disable-scroll');
                    }

                    if (typeof callBack === 'function') {
                        callBack(true);
                    }
                }, {
                    once: true
                });
            }));

            const noButton = document.createElement('button');
            noButton.type = 'button';
            noButton.classList.add('btn');
            noButton.classList.add('btn-no');
            noButton.textContent = thisInstance.language[thisInstance.currentLangCode]['btnNo'];
            noButton.addEventListener('click', thisInstance.deBounce(function(e) {
                const target = e.target;
                contentDiv.style.transform = 'translateY(-320%)';
                contentDiv.style.opacity = '0';
                contentDiv.addEventListener('transitionend', function() {
                    target.closest('div.iweby-alert-dialog').remove();
                    if (document.querySelectorAll('div.iweby-alert-dialog').length === 0 && document.querySelectorAll('div.iweby-info-dialog').length === 0) {
                        document.body.classList.remove('iweby-disable-scroll');
                    }

                    if (typeof callBack === 'function') {
                        callBack(false);
                    }
                }, {
                    once: true
                });
            }));

            const viewer = document.querySelector('div.iweby-viewer') || document.body;
            innerDiv.appendChild(contentDiv);
            contentDiv.appendChild(detailsDiv);
            contentDiv.appendChild(yesButton);
            contentDiv.appendChild(noButton);
            alertDialog.appendChild(innerDiv);
            viewer.insertBefore(alertDialog, viewer.firstChild);
            document.body.classList.add('iweby-disable-scroll');

            setTimeout(function() {
                thisInstance.showBusy(false);
                contentDiv.style.transform = 'translateY(0)';
                contentDiv.style.opacity = '1';
            }, 100);
        }
        else {

            if (typeof callBack === 'function') {
                callBack();
            }
        }
    }

    /**
    * Displays a blocking information dialog containing caller-supplied markup.
    *
    * SECURITY: `htmlContent` is inserted as HTML. Only pass static application
    * templates or content sanitized with a maintained HTML sanitizer. Never
    * pass raw user input or an untrusted API response.
    *
    * @param {string|Node} htmlContent - Trusted markup string or prepared DOM node.
    * @param {Function} initFunc - Optional callback after the dialog is mounted.
    * @param {Function} callBack - Optional callback after the dialog closes.
    * @param {string} customizeClassName - Optional CSS class for this dialog.
    */
    dialog(htmlContent, initFunc, callBack, customizeClassName) {

        if (document.querySelector('div.iweby-info-dialog')) {
            return;
        }

        const thisInstance = this;
        const isNodeContent = (typeof Node !== 'undefined' && htmlContent instanceof Node);
        if (isNodeContent || thisInstance.isValue(htmlContent)) {

            const infoDialog = document.createElement('div');
            infoDialog.classList.add('iweby-info-dialog');
            if (thisInstance.isValue(customizeClassName)) {
                String(customizeClassName).split(/\s+/).filter(Boolean).forEach(className => infoDialog.classList.add(className));
            }

            const innerDiv = document.createElement('div');
            const contentDiv = document.createElement('div');
            contentDiv.classList.add('content');
            contentDiv.style.transition = 'transform 0.5s ease, opacity 0.5s ease';
            contentDiv.style.transform = 'translateY(-320%)';
            contentDiv.style.opacity = '0';

            const detailsDiv = document.createElement('div');
            if (typeof htmlContent === 'string') {
                detailsDiv.insertAdjacentHTML('beforeend', htmlContent);
            }
            else {
                detailsDiv.appendChild(htmlContent);
            }

            const closeButton = document.createElement('button');
            closeButton.type = 'button';
            closeButton.classList.add('btn');
            closeButton.classList.add('btn-close');
            closeButton.addEventListener('click', thisInstance.deBounce(function(e) {
                const target = e.target;
                contentDiv.style.transform = 'translateY(-320%)';
                contentDiv.style.opacity = '0';
                contentDiv.addEventListener('transitionend', function() {
                    target.closest('div.iweby-info-dialog').remove();
                    if (document.querySelectorAll('div.iweby-alert-dialog').length === 0 && document.querySelectorAll('div.iweby-info-dialog').length === 0) {
                        document.body.classList.remove('iweby-disable-scroll');
                    }

                    if (typeof callBack === 'function') {
                        callBack();
                    }
                }, {
                    once: true
                });
            }));

            const viewer = document.querySelector('div.iweby-viewer') || document.body;
            innerDiv.appendChild(contentDiv);
            contentDiv.appendChild(detailsDiv);
            contentDiv.appendChild(closeButton);
            infoDialog.appendChild(innerDiv);
            viewer.insertBefore(infoDialog, viewer.firstChild);
            document.body.classList.add('iweby-disable-scroll');

            setTimeout(function() {
                thisInstance.showBusy(false);
                thisInstance.initComponent();
                if (typeof initFunc === 'function') {
                    initFunc();
                }
                contentDiv.style.transform = 'translateY(0)';
                contentDiv.style.opacity = '1';
            }, 100);
        }
    }

    /**
    * Opens the standalone iModalDialog component.
    *
    * SECURITY: htmlContent is interpreted as HTML. Only pass trusted templates
    * or sanitized markup. For plain text, create a text node and wrap it in an
    * element before passing it, or use a text-only alert/confirm message.
    *
    * @param {string|Node} htmlContent - Trusted content inserted into the modal.
    * @param {Function} initFunc - Optional callback after modal creation.
    * @param {Object} options - Title, className/ClassName, width, and height.
    */
    modalDialog(htmlContent, initFunc, options) {
        const thisInstance = this;
        const isNodeContent = (typeof Node !== 'undefined' && htmlContent instanceof Node);
        if (isNodeContent || thisInstance.isValue(htmlContent)) {
            options = Object.assign({
                title: '',
                className: '',
                ClassName: '', // Legacy spelling retained for older callers.
                width: 0,
                height: 0,
                init: initFunc
            }, options);
            const configuredClass = options.className || options.ClassName || 'default';
            options.className = configuredClass;
            return new iModalDialog(htmlContent, options);
        }
        return null;
    }

    /**
    * Displays a success or error message in the configured tips area.
    * @param {*} message - Message value.
    * @param {*} isSuccess - IsSuccess value.
    * @param {*} callBack - CallBack value.
    */
    tipsMsg(message, isSuccess = false, callBack) {
        const thisInstance = this;

        if (thisInstance.isValue(message)) {
            let tipsMessageArea = null;
            const popupDialog = document.querySelector('div.iweby-info-dialog') || document.querySelector('div.imodal-dialog.current');
            if(thisInstance.isValue(popupDialog)) {
                tipsMessageArea = popupDialog.querySelector('div.iweby-tips-message');
            }
            else {
                tipsMessageArea = document.querySelector('div.iweby-tips-message');
            }

            if (thisInstance.isValue(tipsMessageArea)) {
                const defaultOffset = Math.max(0, (tipsMessageArea.getAttribute('data-offset') || 0));
                tipsMessageArea.classList.remove('error');
                tipsMessageArea.classList.remove('success');
                tipsMessageArea.classList.add(((isSuccess) ? 'success' : 'error'));
                tipsMessageArea.innerHTML = '';
                const divElement = document.createElement('div');
                const closeButton = document.createElement('a');
                closeButton.className = 'close';
                closeButton.textContent = '×';
                const messageSpan = document.createElement('span');
                messageSpan.textContent = message;
                divElement.appendChild(closeButton);
                divElement.appendChild(messageSpan);
                tipsMessageArea.appendChild(divElement);
                thisInstance.scrollTo('div.iweby-tips-message', defaultOffset);

                if (typeof callBack === 'function') {
                    callBack();
                }
            }
            else {
                thisInstance.alert(message, callBack);
            }
        }
        else {
            if (typeof callBack === 'function') {
                callBack();
            }
        }
    }
    
    showBusy(status, value) {
        const thisInstance = this;

        if (thisInstance.isMatch(status, 1) || thisInstance.isMatch(status, true)) {
            if (thisInstance.busyTimer) {
                clearTimeout(thisInstance.busyTimer);
                thisInstance.busyTimer = null;
            }
            if (document.querySelectorAll('div.iweby-processing').length === 0) {

                let opacity = 1;
                if (thisInstance.isNumber(value, true)) {
                    opacity = (Math.round(parseInt(value) / 100 * 100) / 100);
                }

                const processingDiv = document.createElement('div');
                processingDiv.classList.add('iweby-processing');
                if (parseFloat(opacity) === 0) {
                    processingDiv.style.opacity = 0;
                }
                else {
                    processingDiv.style.background = 'rgba(255, 255, 255, ' + opacity + ')';
                    processingDiv.style.backdropFilter = 'blur(5px)';
                }

                const loadingDiv = document.createElement('div');
                loadingDiv.classList.add('loading');

                const svgElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svgElement.setAttribute('width', '48px');
                svgElement.setAttribute('height', '48px');
                svgElement.setAttribute('viewBox', '0 0 100 100');
                svgElement.setAttribute('preserveAspectRatio', 'xMidYMid');

                const circleElement = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                circleElement.setAttribute('cx', '50');
                circleElement.setAttribute('cy', '50');
                circleElement.setAttribute('fill', 'none');
                circleElement.setAttribute('stroke', '#dddddd');
                circleElement.setAttribute('stroke-width', '10');
                circleElement.setAttribute('r', '36');
                circleElement.setAttribute('stroke-dasharray', '169.64600329384882 58.548667764616276');

                const animateTransform = document.createElementNS('http://www.w3.org/2000/svg', 'animateTransform');
                animateTransform.setAttribute('attributeName', 'transform');
                animateTransform.setAttribute('type', 'rotate');
                animateTransform.setAttribute('repeatCount', 'indefinite');
                animateTransform.setAttribute('dur', '1s');
                animateTransform.setAttribute('values', '0 50 50;360 50 50');
                animateTransform.setAttribute('keyTimes', '0;1');

                circleElement.appendChild(animateTransform);

                svgElement.appendChild(circleElement);

                loadingDiv.appendChild(svgElement);

                processingDiv.appendChild(loadingDiv);

                document.body.insertBefore(processingDiv, document.body.firstChild);
            }
        }
        else {
            let microsecond = 0;
            if (thisInstance.isNumber(value, true)) {
                microsecond = parseInt(value);
            }
            if (thisInstance.busyTimer) clearTimeout(thisInstance.busyTimer);
            thisInstance.busyTimer = setTimeout(function() {
                if (thisInstance.busyCount > 0) return;
                const processingDivs = document.querySelectorAll('div.iweby-processing');
                processingDivs.forEach(function(div) { div.remove(); });
                thisInstance.busyTimer = null;
            }, microsecond);
        }
    }

    /**
    * Registers one delegated event handler for a CSS selector.
    * The callback receives the closest matching element and the original event.
    * Use unBindEvent() with the same eventType/selector pair to remove it.
    * @param {string} eventType - DOM event name (click, input, change, etc.).
    * @param {string} selector - Valid CSS selector for matching descendants.
    * @param {Function} callBack - Function invoked as (matchedElement, event).
    */
    bindEvent(eventType, selector, callBack) {
        const thisInstance = this;
        if (typeof eventType !== 'string' || !eventType.trim() ||
            typeof selector !== 'string' || !selector.trim() ||
            typeof callBack !== 'function') {
            throw new TypeError('bindEvent requires an event name, CSS selector, and callback function.');
        }
        // Validate the selector up front so invalid selectors fail at registration time.
        document.createDocumentFragment().querySelector(selector);

        if (!thisInstance.eventMap[eventType]) {
            thisInstance.eventMap[eventType] = [];
        }

        if (!thisInstance.eventListeners[eventType]) {
            thisInstance.eventListeners[eventType] = function(e) {
                const eventTarget = ((e.target instanceof Element) ? e.target : (e.target && e.target.parentElement));
                if (!eventTarget) { return; }
                (thisInstance.eventMap[eventType] || []).slice().forEach(function(item) {
                    const target = eventTarget.closest(item.selector);
                    if (target) { item.callBack(target, e); }
                });
            };
            document.addEventListener(eventType, thisInstance.eventListeners[eventType]);
        }

        thisInstance.eventMap[eventType].push({
            selector,
            callBack
        });
    }

    /**
    * Removes delegated callbacks registered for a selector.
    * @param {*} eventType - EventType value.
    * @param {*} selector - Selector value.
    */
    unBindEvent(eventType, selector) {
        if (this.eventMap[eventType]) {
            this.eventMap[eventType] = this.eventMap[eventType].filter(item => item.selector !== selector);
        }
    }

    /**
    * Dispatches a bubbling event on the first element matching a selector.
    * @param {*} eventType - EventType value.
    * @param {*} selector - Selector value.
    */
    triggerEvent(eventType, selector) {
        const target = document.querySelector(selector);
        if (target) {
            const customEvent = new Event(eventType, {
                bubbles: true,
                cancelable: true
            });
            target.dispatchEvent(customEvent);
        }
    }

    /**
    * Determine whether a value is considered "present" / non-empty.
    *
    * Rules:
    *   - undefined / null          -> false
    *   - false                     -> false  (explicitly treated as empty)
    *   - NaN                       -> false  (explicitly treated as empty)
    *   - 0 / -0 / 0n               -> true by default; false when zeroAsEmpty is true
    *   - HTMLElement               -> true if attached to DOM or has non-empty outerHTML
    *   - Array                     -> true if length > 0
    *   - Plain object              -> true if it has at least one own enumerable key
    *   - Other primitives          -> true if their string form is non-empty after trim
    */
    isValue(value, zeroAsEmpty = false) {
        // Nullish values are always considered empty.
        if ((typeof value === 'undefined') || value === null) {
            return false;
        }

        // Booleans: false is treated as empty, true as present.
        if (typeof value === 'boolean') {
            return value;
        }

        // NaN is treated as empty. Use Number.isNaN (not global isNaN) so that
        // numeric strings like 'abc' are not misclassified.
        if ((typeof value === 'number') && Number.isNaN(value)) {
            return false;
        }

        // Numeric zero is configurable. Note: `-0 === 0` is true, so this also
        // covers negative zero. BigInt zero is handled separately.
        if (zeroAsEmpty) {
            if ((typeof value === 'number') && value === 0) {
                return false;
            }
            if ((typeof value === 'bigint') && value === 0n) {
                return false;
            }
        }

        // DOM element: treat as present when it is connected to the document
        // OR when its serialized HTML is non-empty.
        // The typeof guard keeps this safe in non-browser environments (SSR/Worker).
        if ((typeof HTMLElement !== 'undefined') && (value instanceof HTMLElement)) {
            return (value.isConnected || (value.outerHTML.trim() !== ''));
        }

        // Collections: non-empty array or object with at least one own key.
        if (typeof value === 'object') {
            if (Array.isArray(value)) { return value.length > 0; }
            if (value instanceof Date) { return !Number.isNaN(value.getTime()); }
            if (value instanceof Map) { return value.size > 0; }
            if (value instanceof Set) { return value.size > 0; }
            return Object.keys(value).length > 0;
        }

       // Primitives: non-empty after trimming whitespace.
       // Note: 0 falls through here and returns true ('0' is non-empty),
       // which matches the intended "0 is a valid value" semantics.
       return (value.toString().trim() !== '');
    }

    /**
    * Compare two values for equality after normalizing them to trimmed strings.
    *
    * Normalization:
    *   - Both values must be "present" per isValue(); otherwise returns false.
    *   - Each value is converted via toString() and trimmed of whitespace.
    *   - When caseSensitive is false (default), comparison is case-insensitive.
    *
    * Notes:
    *   - Objects/arrays are compared by their toString() form (e.g. '[object Object]',
    *     '1,2'), so distinct objects may compare equal. Restrict inputs to primitives
    *     if that is not desired.
    *
    * @param {*} value1
    * @param {*} value2
    * @param {boolean} [caseSensitive=false] - When true, comparison is case-sensitive.
    * @returns {boolean}
    */
    isMatch(value1, value2, caseSensitive = false) {
        // Both sides must be considered present (non-empty).
        if (this.isValue(value1) && this.isValue(value2)) {
            // Normalize to trimmed strings.
            const trimmedValue1 = value1.toString().trim();
            const trimmedValue2 = value2.toString().trim();

            // Case-sensitive vs case-insensitive comparison.
            return (caseSensitive
                ? trimmedValue1 === trimmedValue2
                : trimmedValue1.toLowerCase() === trimmedValue2.toLowerCase());
        }

        return false;
    }

    /**
    * Validate an email address.
    *
    * Returns false for empty/missing values (per isValue()).
    * Note: the regex is intentionally pragmatic, not full RFC 5322.
    * It rejects some technically valid addresses (e.g. 'user+tag@example.com')
    * and accepts a few malformed ones (e.g. consecutive dots).
    * Tighten the pattern if stricter validation is required.
    *
    * @param {*} value
    * @returns {boolean}
    */
    isEmail(value) {
        // Only test values that are considered present.
        if (!this.isValue(value)) {
            return false;
        }
        
        // Normalize input to a trimmed string.
        const trimmedValue = value.toString().trim();
        
        // Local-part and domain: letters, digits, underscore, hyphen, dot.
        // TLD: at least two ASCII letters.
        const reg = /^([A-Za-z0-9_\-\.])+@([A-Za-z0-9_\-\.])+\.[A-Za-z]{2,}$/;
        return reg.test(trimmedValue);
    }
    
    /**
    * Validate a password.
    *
    * Requirements (matches i18n errorPasswordFormat):
    *   - At least 6 characters
    *   - Contains at least one digit
    *   - Contains at least one lowercase letter
    *   - Contains at least one uppercase letter
    *
    * Returns false for empty/missing values (per isValue()).
    * Note: the pattern allows any character for the length check, including
    * whitespace. Add \S{6,} or (?!.*\s) if whitespace should be rejected.
    *
    * @param {*} value
    * @returns {boolean}
    */
    isPassword(value) {
        // Only test values that are considered present.
        if (!this.isValue(value)) {
            return false;
        }
        
        // Normalize input to a trimmed string.
        const trimmedValue = value.toString().trim();
        
        // Lookaheads enforce the character-class requirements; .{6,} enforces length.
        const reg = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{6,}$/;
        return reg.test(trimmedValue);
    }
    
    /**
    * Validate a numeric string (or number, coerced to string).
    *
    * Modes:
    *   - digitalMode = true  : digits only, non-negative integer (no sign, no decimal).
    *   - digitalMode = false : optional leading '-', optional decimal part.
    *                           Accepts '123', '-123', '123.', '.5', '-0.5'.
    *                           Rejects '+1', '1e3', whitespace, 'Infinity', 'NaN'.
    *
    * Returns false for empty/missing values (per isValue()).
    *
    * @param {*} value
    * @param {boolean} [digitalMode=false] - When true, only non-negative integers.
    * @returns {boolean}
    */
    isNumber(value, digitalMode = false) {
        // Only test values that are considered present.
        if (!this.isValue(value)) {
            return false;
        }
        
        // Normalize input to a trimmed string.
        const trimmedValue = value.toString().trim();
        
        return (digitalMode
            // Non-negative integer: one or more digits, nothing else.
            ? /^\d+$/.test(trimmedValue)
            // Signed decimal: optional '-', then either 'digits[.digits?]' or '.digits'.
            // Number.isFinite additionally guards against huge strings that
            // overflow to Infinity (e.g. 400 nines).
            : /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmedValue)
                && Number.isFinite(Number(trimmedValue)));
        
    }

    /**
    * Validate a date string against one of the supported formats.
    *
    * Supported formats (literal separators, 4-digit year, 2-digit month/day):
    *   'Y-m-d'  e.g. 2024-03-15
    *   'd-m-Y'  e.g. 15-03-2024
    *   'Y/m/d'  e.g. 2024/03/15
    *   'd/m/Y'  e.g. 15/03/2024
    *
    * Returns false for empty/missing values (per isValue()).
    * Rejects non-existent dates such as 2024-02-30 or 31-04-2024.
    *
    * @param {*} value
    * @param {string} [format='Y-m-d'] - One of the supported formats above.
    * @returns {boolean}
    */
    isDate(value, format = 'Y-m-d') {
        // Only test values that are considered present.
        if (!this.isValue(value)) {
            return false;
        }

        // Normalize input to a trimmed string.
        const trimmedValue = value.toString().trim();

        // Map each supported format to: [regex source, token order].
        // Token order tells us how to read the captured groups back.
        const formatMap = {
            'Y-m-d': [/^(\d{4})-(\d{2})-(\d{2})$/, ['Y', 'm', 'd']],
            'd-m-Y': [/^(\d{2})-(\d{2})-(\d{4})$/, ['d', 'm', 'Y']],
            'Y/m/d': [/^(\d{4})\/(\d{2})\/(\d{2})$/, ['Y', 'm', 'd']],
            'd/m/Y': [/^(\d{2})\/(\d{2})\/(\d{4})$/, ['d', 'm', 'Y']]
        };

        const entry = formatMap[format];
        if (!entry) {
            // Unknown format: fail closed.
            return false;
        }

        const [regex, tokenOrder] = entry;
        const match = regex.exec(trimmedValue);
        if (!match) {
            return false;
        }

        // Map captured groups back to token names.
        const parts = {};
        tokenOrder.forEach((token, index) => {
            parts[token] = Number(match[index + 1]);
        });

        const year = parts.Y;
        const month = parts.m;
        const day = parts.d;

        // Range checks before constructing Date.
        if (month < 1 || month > 12) { return false; }
        if (day < 1 || day > 31) { return false; }

        // setFullYear avoids the 1900 offset for years 0001-0099.
        // Verify no overflow (e.g. Feb 30 -> Mar 1).
        const date = new Date(0);
        date.setHours(0, 0, 0, 0);
        date.setFullYear(year, month - 1, day);
        if (
            year < 1 ||
            date.getFullYear() !== year ||
            date.getMonth() !== month - 1 ||
            date.getDate() !== day
        ) {
            return false;
        }

        return true;
    }

    /**
    * Validate a time string in 24-hour 'HH:mm' format.
    *
    * Rules:
    *   - Exactly two digits for hour (00-23) and two digits for minute (00-59).
    *   - Separator must be a colon ':'.
    *   - Leading/trailing whitespace is trimmed before validation.
    *
    * Returns false for empty/missing values (per isValue()).
    *
    * @param {*} value
    * @returns {boolean}
    */
    isTime(value) {
        // Only test values that are considered present.
        if (!this.isValue(value)) {
            return false;
        }

        // Normalize input to a trimmed string.
        const trimmedValue = value.toString().trim();

        // Match exactly HH:mm (two-digit hour and minute).
        const reg = /^(\d{2}):(\d{2})$/;

        const match = reg.exec(trimmedValue);
        if (match) {
            const hours = Number(match[1]);
            const minutes = Number(match[2]);
            // Hour: 00-23 (non-negative is guaranteed by \d{2}).
            // Minute: 00-59.
            return (hours <= 23 && minutes <= 59);
        }

        // No match: not a valid 'HH:mm' string.
        return false;
    }

    /**
    * Format a byte count into a human-readable string (e.g. '1.5 MB').
    *
    * @param {*} bytes - Number or numeric string. Non-finite or <= 0 returns '0 Bytes'.
    * @param {number} [decimals=2] - Decimal places, clamped to 0-20.
    * @returns {string}
    */
    formatBytes(bytes, decimals = 2) {
        const size = Number(bytes);
        if (!Number.isFinite(size) || size <= 0) { return '0 Bytes'; }

        const k = 1024;
        // Clamp precision to 0-20; fall back to 2 for null/undefined/non-numeric.
        const rawDecimals = ((decimals === null || (typeof decimals === 'undefined')) ? 2 : Number(decimals));
        const precision = (Number.isFinite(rawDecimals) ? Math.max(0, Math.min(20, Math.floor(rawDecimals))) : 2);

        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
        const index = Math.min(sizes.length - 1, Math.floor(Math.log(size) / Math.log(k)));
        return parseFloat((size / Math.pow(k, index)).toFixed(precision)) + ' ' + sizes[index];
    }

    /**
    * Format a number, optionally with thousands separators (currency mode).
    *
    * Returns a string on success, or the number 0 on invalid input.
    * NOTE: return type is inconsistent (string vs number). Callers should
    * coerce or check before string operations.
    *
    * @param {*} value
    * @param {*} currencyMode - Truthy (true or 'true') enables thousands separators.
    * @param {number} [decimal=2] - Decimal places (must be a positive integer).
    * @param {boolean} [autoBeautify=true] - Trim trailing zeros.
    * @returns {string|number}
    */
    formatNumber(value, currencyMode, decimal = 2, autoBeautify = true) {
        if (value === null || (typeof value === 'undefined')) { return 0; }

        // Strip everything except digits, '-', '.'; isNumber() below still strictly validates.
        value = String(value).replace(/[^\d\-\.]/g, '');

        if (this.isNumber(value)) {
            // Only apply decimal rounding when decimal is a positive integer.
            const dec = Number(decimal);
            if (Number.isInteger(dec) && dec > 0) {
                const power10 = Math.pow(10, dec);
                value = value * power10;
                value = (Math.round(value) / power10).toString();

                // Pad with trailing zeros up to the requested decimal places.
                let dpp = value.indexOf('.');
                if (dpp < 0) {
                    dpp = value.length;
                    value += '.';
                }
                while (value.length <= dpp + dec) {
                    value += '0';
                }
            }

            if (autoBeautify) {
                value = value.toString().replace(/(\.\d+?)0+$/g, '$1');
                value = value.toString().replace(/(\.0)$/g, '');
            }

            // Explicit check instead of isMatch(currencyMode, true) for clarity.
            if (currencyMode === true || currencyMode === 'true') {
                const [integerPart, decimalPart] = value.toString().split('.');
                const formattedInteger = integerPart.replace(/(\d)(?=(\d{3})+$)/g, '$1,');
                return (decimalPart ? (formattedInteger + '.' + decimalPart) : formattedInteger);
            }

            return value;
        }

        return 0;
    }

    /**
    * Format a Date (or date-like value) using one of the supported patterns.
    *
    * Supported formats:
    *   'Y-m-d H:i:s', 'Y-m-d H:i', 'd/m/Y H:i:s', 'd/m/Y H:i',
    *   'Y-m-d', 'd/m/Y', 'H:i:s', 'H:i',
    *   'Y', 'm', 'd', 'h', 'i', 's'
    *
    * Unknown format returns '' (empty string).
    * ISO date-only strings ('YYYY-MM-DD') are treated as local calendar dates;
    * other date/time strings are parsed using the browser's Date parser.
    *
    * @param {*} value - Date, timestamp, or date string. Missing/invalid uses now.
    * @param {string} [format='Y-m-d H:i:s']
    * @returns {string}
    */
    formatDateTime(value, format = 'Y-m-d H:i:s') {
        let now;
        if (!this.isValue(value)) {
            now = new Date();
        } else if (value instanceof Date) {
            now = new Date(value.getTime());
        } else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
            // ISO date-only strings are parsed as UTC by JavaScript. Treat this
            // format as a local calendar date to avoid a one-day shift in
            // negative UTC offsets (e.g. America/Los_Angeles).
            const [year, month, day] = value.trim().split('-').map(Number);
            now = new Date(0);
            now.setHours(0, 0, 0, 0);
            now.setFullYear(year, month - 1, day);
            if (now.getFullYear() !== year || now.getMonth() !== month - 1 || now.getDate() !== day) {
                now = new Date(NaN);
            }
        } else {
            now = new Date(value);
        }
        if (Number.isNaN(now.getTime())) now = new Date();

        const pad2 = (n) => String(n).padStart(2, '0');

        const year = now.getFullYear();
        const month = pad2(now.getMonth() + 1);
        const day = pad2(now.getDate());
        const hour = pad2(now.getHours());
        const minute = pad2(now.getMinutes());
        const second = pad2(now.getSeconds());

        switch (format) {
            case 'Y-m-d H:i:s': return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
            case 'Y-m-d H:i':   return `${year}-${month}-${day} ${hour}:${minute}`;
            case 'd/m/Y H:i:s': return `${day}/${month}/${year} ${hour}:${minute}:${second}`;
            case 'd/m/Y H:i':   return `${day}/${month}/${year} ${hour}:${minute}`;
            case 'Y-m-d':       return `${year}-${month}-${day}`;
            case 'd/m/Y':       return `${day}/${month}/${year}`;
            case 'H:i:s':       return `${hour}:${minute}:${second}`;
            case 'H:i':         return `${hour}:${minute}`;
            case 'Y':           return `${year}`;
            case 'm':           return `${month}`;
            case 'd':           return `${day}`;
            case 'h':           return `${hour}`;
            case 'i':           return `${minute}`;
            case 's':           return `${second}`;
            default:            return ''; // Unknown format: fail closed.
        }
    }

    /**
    * Format a duration in seconds as 'MM:SS' or 'HH:MM:SS'.
    *
    * Non-finite or negative input is treated as 0.
    *
    * @param {number} [seconds=0]
    * @returns {string}
    */
    formatTime(seconds = 0) {
        const total = Number(seconds);
        const safe = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;

        const hrs = Math.floor(safe / 3600);
        const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
        const secs = String(safe % 60).padStart(2, '0');

        return ((hrs > 0) ? (String(hrs).padStart(2, '0') + ':' + mins + ':' + secs) : (mins + ':' + secs));
    }

    /**
    * Write a cookie.
    *
    * @param {string} key
    * @param {*} value - Coerced to string and URI-encoded.
    * @param {number} [exdays=14] - Days until expiry. Non-finite falls back to 14.
    */
    setCookie(key, value, exdays = 14) {
       if (!navigator.cookieEnabled) {
           alert('Cookies Blocked or not supported by your browser.');
           return;
       }
       if (!this.isValue(key)) { return; }

       // Validate exdays; fall back to 14 for non-finite input.
       const days = Number(exdays);
       const safeDays = Number.isFinite(days) ? days : 14;

       const d = new Date();
       d.setTime(d.getTime() + (safeDays * 24 * 60 * 60 * 1000));
       const expires = 'expires=' + d.toUTCString();

       const pathParts = window.location.pathname.split('/');
       const projectFolder = ((pathParts.length > 1 && pathParts[1] !== '') ? '/' + pathParts[1] + '/' : '/');
       const secure = window.location.protocol === 'https:' ? ';Secure' : '';

       document.cookie = encodeURIComponent(String(key)) + '='
           + encodeURIComponent(String(value)) + ';'
           + expires + ';path=' + projectFolder + ';SameSite=Lax' + secure;
    }

    /**
    * Read a cookie by key. Returns '' if missing or cookies are disabled.
    *
    * @param {string} key
    * @returns {string}
    */
    getCookie(key) {
       if (!navigator.cookieEnabled) {
           alert('Cookies Blocked or not supported by your browser.');
           return '';
       }
       if (!this.isValue(key)) { return ''; }

       const name = encodeURIComponent(String(key)) + '=';
       const ca = document.cookie.split(';');
       for (let i = 0; i < ca.length; i++) {
           const c = ca[i].trim();
           if (c.indexOf(name) === 0) {
               const rawValue = c.substring(name.length, c.length);
               try { return decodeURIComponent(rawValue); } catch (error) { return rawValue; }
           }
       }
       return '';
    }

    /**
    * Delete a cookie by setting it to an expired value.
    * NOTE: relies on setCookie()'s path derivation; if the path changed since
    * the cookie was set, this may not remove it.
    *
    * @param {string} key
    */
    deleteCookie(key) {
       this.setCookie(key, '', -1);
    }

    /**
    * Store a value in localStorage with type metadata (Date/Map/Set preserved).
    * NOTE: nested Map/Set inside arrays/objects are NOT recursively serialized.
    *
    * @param {string} key
    * @param {*} value
    */
    setLocalStorage(key, value) {
       if (!this.isValue(key)) return;
       try {
           const data = {
               type: this.typeOfValue(value),
               value: this.serializeValue(value)
           };
           localStorage.setItem(key, JSON.stringify(data));
       } catch (error) {
           alert(`Write Storage failed [${key}]: ${error}`);
       }
    }

    /**
    * Read a value from localStorage. Returns defaultValue if missing or corrupt.
    *
    * @param {string} key
    * @param {*} [defaultValue=null]
    * @returns {*}
    */
    getLocalStorage(key, defaultValue = null) {
       if (!this.isValue(key)) return defaultValue;
       try {
           const item = localStorage.getItem(key);
           if (!item) return defaultValue;

           const { type, value } = JSON.parse(item);
           return this.deserializeValue(type, value);
       } catch (error) {
           // Corrupt or non-JSON data: warn instead of alert to avoid noisy UX.
           console.warn(`Read Storage failed [${key}]:`, error);
           return defaultValue;
       }
    }

    /**
    * Remove one key, or clear all storage when key is empty/falsy.
    *
    * @param {string} [key] - Omit or pass '' to clear all localStorage.
    * @returns {boolean} - true on success, false on failure.
    */
    deleteLocalStorage(key) {
       try {
           if (this.isValue(key)) localStorage.removeItem(key);
           else localStorage.clear();
       } catch (error) {
           console.warn('Delete Storage failed:', error);
           return false;
       }
       return true;
    }

    /**
    * Return a type tag for a value, used for localStorage serialization.
    * @param {*} value
    * @returns {string}
    */
    typeOfValue(value) {
       if (value === null) { return 'null'; }
       if (value === undefined) { return 'undefined'; }
       if (value instanceof Date) { return 'date'; }
       if (value instanceof Map) { return 'map'; }
       if (value instanceof Set) { return 'set'; }
       if (Array.isArray(value)) { return 'array'; }
       return (typeof value);
    }

    /**
    * Convert a value into a JSON-safe form for storage.
    * @param {*} value
    * @returns {*}
    */
    serializeValue(value) {
       if (value === undefined) { return null; }
       if (value instanceof Date) { return value.toISOString(); }
       if (value instanceof Map) { return Array.from(value.entries()); }
       if (value instanceof Set) { return Array.from(value); }
       return value;
    }

    /**
    * Reconstruct a value from its stored type and payload.
    * @param {string} type
    * @param {*} value
    * @returns {*}
    */
    deserializeValue(type, value) {
       switch (type) {
           case 'date': return new Date(value);
           case 'map': return new Map(value);
           case 'set': return new Set(value);
           case 'undefined': return undefined;
           default: return value;
       }
    }
    
    /**
    * Escape HTML special characters in a string.
    *
    * '&' is replaced first so that entities produced by later replacements
    * are not double-escaped.
    *
    * @param {*} str - Coerced to string.
    * @returns {string}
    */
    escapeHTML(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        // Optional: also escape backtick for unquoted attributes / inline scripts:
        // .replace(/`/g, '&#96;');
    }

    /**
    * Wrap a function so it can only run once per lock window.
    *
    * The lock is released after lockMs via setTimeout, regardless of whether
    * the wrapped function threw. If the wrapped function returns a Promise,
    * the lock is NOT held until the Promise settles — it is time-based only.
    *
    * During the lock window, calls return false.
    *
    * @param {Function} fn
    * @param {number} [lockMs=500] - Lock duration in ms; non-finite falls back to 500.
    * @returns {Function}
    */
    onceWrapper(fn, lockMs = 500) {
        if (typeof fn !== 'function') {
            throw new TypeError('onceWrapper expects a function.');
        }

        // Clamp to a non-negative finite number; fall back to 500 for invalid input.
        const safeLockMs = (Number.isFinite(Number(lockMs))
            ? Math.max(0, Number(lockMs))
            : 500);
        let locked = false;

        return function(...args) {
            // Block re-entrant calls within the lock window.
            if (locked) { return false; }
            locked = true;
            try {
                return fn.apply(this, args);
            } finally {
                // Release the lock after safeLockMs (async, on next tick for 0).
                setTimeout(() => { locked = false; }, safeLockMs);
            }
        };
    }

    /**
    * Debounce a callback: it runs delay ms after the last invocation.
    *
    * @param {Function} callBack
    * @param {number} [delay=100] - Delay in ms; non-finite falls back to 100.
    * @param {boolean} [prevent=true] - Call e.preventDefault() on each invocation
    *        when the event object provides it (useful for form submit buttons).
    * @returns {Function}
    */
    deBounce(callBack, delay = 100, prevent = true) {
        if (typeof callBack !== 'function') {
            throw new TypeError('deBounce expects a function.');
        }
        const safeDelay = Number.isFinite(Number(delay)) ? Math.max(0, Number(delay)) : 100;
        let timeout;

        return function(e) {
            // Optionally prevent default on every call (e.g. repeated submits).
            if (prevent) {
                if (e && (typeof e.preventDefault === 'function')) {
                    e.preventDefault();
                }
            }

            clearTimeout(timeout);

            // Preserve `this` and full arguments for the eventual callback.
            const context = this;
            const args = arguments;

            timeout = setTimeout(() => callBack.apply(context, args), safeDelay);
        };
    }

    /**
    * Smooth-scroll to an element, offset by `offset` px from the top.
    * Callback fires when scrolling finishes (scrollend or position stabilized).
    */
    scrollTo(element, offset, callBack) {
        const targetElement = document.querySelector(element);

        let elementScrollTopValue = 0;
        if (targetElement) {
            offset = (this.isValue(offset) ? parseInt(offset, 10) : 80);
            elementScrollTopValue = Math.max(0,
                parseInt(targetElement.getBoundingClientRect().top, 10)
                + window.pageYOffset - offset);
        }

        window.scrollTo({
            top: elementScrollTopValue,
            behavior: 'smooth'
        });

        if (typeof callBack !== 'function') { return; }

        let done = false;
        const finish = () => {
            if (done) { return; }
            done = true;
            callBack();
        };

        if ('onscrollend' in window) {
            window.addEventListener('scrollend', finish, { once: true });
            // Safety timeout in case scrollend never fires (no actual scroll).
            setTimeout(finish, 1000);
        } else {
            const poll = () => {
                if (Math.abs(window.pageYOffset - elementScrollTopValue) <= 1) {
                    finish();
                } else {
                    setTimeout(poll, 50);
                }
            };
            poll();
            setTimeout(finish, 2000);
        }
    }

    /**
    * Build a URL from the current page (without query) plus an optional
    * path segment. The hash fragment is preserved before any appended segment.
    */
    getURL(extra) {
        const url = new URL(window.location.href);
        url.search = '';
        if (this.isValue(extra)) {
            const segment = String(extra).replace(/^\/+/, '');
            url.pathname = url.pathname.replace(/\/+$/, '') + '/' + segment;
        }
        return url.toString();
    }

    /**
    * Get a decoded URL query parameter, or '' if missing.
    */
    getURLParam(name) {
        if (!this.isValue(name)) return '';
        const params = new URLSearchParams(window.location.search);
        const value = params.get(String(name));
        return (value !== null ? value : '');
    }

    /**
    * Random integer in [min, max] inclusive.
    * Non-numeric min/max fall back to 0/1; negative min is clamped to 0.
    */
    randomNum(min, max) {
        let lo = Number(min);
        let hi = Number(max);
        if (!Number.isFinite(lo) || lo < 0) { lo = 0; }
        if (!Number.isFinite(hi) || hi < 0) { hi = 1; }
        lo = Math.floor(lo);
        hi = Math.floor(hi);
        if (lo > hi) { lo = 0; hi = 1; }
        return Math.floor(Math.random() * (hi + 1 - lo) + lo);
    }

    /**
    * Random alphanumeric string using Math.random (NOT cryptographically secure).
    * @param {number} [length=8] - Integer length; non-numeric falls back to 8.
    */
    randomString(length) {
        const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
        let len = Number(length);
        if (!Number.isFinite(len) || len < 0) { len = 8; }
        len = Math.floor(len);

        let result = '';
        for (let i = 0; i < len; i++) {
            result += chars[Math.floor(Math.random() * chars.length)];
        }
        return result;
    }

    /**
    * Generate a password with at least one uppercase, lowercase, and digit.
    * Uses crypto.getRandomValues; throws if unavailable.
    * Length is clamped to at least 3.
    */
    randomPassword(length) {
        const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const lowercase = 'abcdefghijklmnopqrstuvwxyz';
        const numbers = '0123456789';

        let len = Number(length);
        if (!Number.isFinite(len)) { len = 8; }
        len = Math.max(3, Math.floor(len));

        const allChars = uppercase + lowercase + numbers;

        // Fail closed if no cryptographically secure RNG is available.
        if (!window.crypto || (typeof window.crypto.getRandomValues !== 'function')) {
            throw new Error('Secure random generation is unavailable. Use HTTPS in a modern browser.');
        }

        // Rejection sampling to avoid modulo bias.
        const secureIndex = (max) => {
            const range = 256 - (256 % max);
            const bytes = new Uint8Array(1);
            do { window.crypto.getRandomValues(bytes); } while (bytes[0] >= range);
            return bytes[0] % max;
        };

        const chars = [
            uppercase[secureIndex(uppercase.length)],
            lowercase[secureIndex(lowercase.length)],
            numbers[secureIndex(numbers.length)]
        ];
        while (chars.length < len) { chars.push(allChars[secureIndex(allChars.length)]); }

        // Fisher–Yates shuffle.
        for (let i = chars.length - 1; i > 0; i--) {
            const j = secureIndex(i + 1);
            [chars[i], chars[j]] = [chars[j], chars[i]];
        }
        return chars.join('');
    }

    /**
    * Remove common malicious patterns from text inputs.
    *
    * WARNING: This is a client-side UX aid, NOT a security boundary.
    * Always validate and escape on the server. The filter is incomplete
    * (e.g. unclosed <script> tags are not removed).
    */
    filterMaliciousCode(ignore_script_iframe = false) {
        this.maliciousInputFilterIgnoreScriptIframe = Boolean(ignore_script_iframe);
        if (this.maliciousInputFilterBound) return;
        this.maliciousInputFilterBound = true;

        // Cache patterns per flag value to avoid rebuilding on every input.
        let cachedPatterns = null;
        let cachedFlag = null;
        const getPatterns = () => {
            if (cachedPatterns && (cachedFlag === this.maliciousInputFilterIgnoreScriptIframe)) {
                return cachedPatterns;
            }
            const patterns = [
                /<script\b[^>]*>[\s\S]*?<\/script>/gi,
                /<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi,
                /<(input|textarea|select|form)\b[^>]*>[\s\S]*?<\/?(input|textarea|select|form)\b[^>]*>/gi,
                /\b((javascript|vbscript|wscript|jscript|vbs)\s*:\s*["']?\s*\w+\s*\([^)]*\)\s*[,;]?["']?)/gi,
                /\b((document|(document\.)?window)\.(location|on\w*))/gi,
                /\b(expression\s*\([^)]*\)\s*[,;]?)/gi,
                /\b(Redirect\s+30\d)/gi,
                /\b(on\w+\s*=\s*["']?\s*\w+\s*\(.*\)\s*[,;]?["']?)/gi
            ];
            cachedFlag = this.maliciousInputFilterIgnoreScriptIframe;
            cachedPatterns = (cachedFlag ? patterns.slice(2) : patterns);
            return cachedPatterns;
        };

        const filterInputValue = (value) => {
            let filtered = String(value);
            getPatterns().forEach((pattern) => {
                filtered = filtered.replace(pattern, '');
            });
            return filtered;
        };

        // Re-entrancy guard: prevents dispatch loop when we re-dispatch 'input'.
        let filtering = false;

        document.addEventListener('input', function(event) {
            if (filtering) return;
            const target = event.target;
            if (!((target instanceof HTMLInputElement) || (target instanceof HTMLTextAreaElement))) { return; }

            const original = target.value;
            const filtered = filterInputValue(original);
            if (filtered !== original) {
                filtering = true;
                target.value = filtered;
                target.dispatchEvent(new Event('input', { bubbles: true }));
                filtering = false;
            }
        });
    }

    /* Copyright */
    copyright() {
        const startYear = 2023;
        const currentYear = new Date().getFullYear();
        const yearText = ((startYear === currentYear)
            ? `${currentYear}`
            : `${startYear}–${currentYear}`);
        const author = 'KaiyunChan';
        const text = [
            'iWeby Kit - to easily build web applications with the most commonly used features already included.',
            'Copyright © ' + yearText + ' ' + author,
            'License: Personal/educational use only. Modifications and commercial use require permission.'
        ];
        console.log(`%c${text.join('\n')}`, 'color: #525896; font-weight: bold;');
    }
}

/**
 * Pure-JS MD5 implementation (Joseph Myers style).
 *
 * WARNING: MD5 is cryptographically broken (collision attacks). Do NOT use
 * for password hashing or signatures. Acceptable for checksums / cache keys.
 *
 * Input is encoded as UTF-8 before hashing, so non-ASCII text (e.g. Chinese,
 * emoji) produces standard MD5 digests.
 */
class iMD5 {
    constructor() {
        // Hex digit lookup table (lowercase).
        this.hexChr = '0123456789abcdef'.split('');
    }

    /** Add two 32-bit integers modulo 2^32 (result is signed 32-bit). */
    add32(a, b) {
        return (a + b) & 0xFFFFFFFF;
    }

    /** Core MD5 mixing step: rotate-left and add. */
    cmn(q, a, b, x, s, t) {
        // Compute the shared sub-expression once.
        const sum = this.add32(this.add32(a, q), this.add32(x, t));
        return this.add32((sum << s) | (sum >>> (32 - s)), b);
    }

    /** Round 1 auxiliary function: F(b,c,d) = (b & c) | (~b & d). */
    ff(a, b, c, d, x, s, t) {
        return this.cmn((b & c) | ((~b) & d), a, b, x, s, t);
    }

    /** Round 2 auxiliary function: G(b,c,d) = (b & d) | (c & ~d). */
    gg(a, b, c, d, x, s, t) {
        return this.cmn((b & d) | (c & (~d)), a, b, x, s, t);
    }

    /** Round 3 auxiliary function: H(b,c,d) = b ^ c ^ d. */
    hh(a, b, c, d, x, s, t) {
        return this.cmn(b ^ c ^ d, a, b, x, s, t);
    }

    /** Round 4 auxiliary function: I(b,c,d) = c ^ (b | ~d). */
    ii(a, b, c, d, x, s, t) {
        return this.cmn(c ^ (b | (~d)), a, b, x, s, t);
    }

    /**
    * Process one 512-bit block (16 little-endian 32-bit words) into state.
    * @param {number[]} x - State array [a, b, c, d] (mutated in place).
    * @param {number[]} k - 16 32-bit words of the block.
    */
    md5cycle(x, k) {
        let a = x[0], b = x[1], c = x[2], d = x[3];

        // Round 1
        a = this.ff(a, b, c, d, k[0], 7, -680876936);
        d = this.ff(d, a, b, c, k[1], 12, -389564586);
        c = this.ff(c, d, a, b, k[2], 17, 606105819);
        b = this.ff(b, c, d, a, k[3], 22, -1044525330);
        a = this.ff(a, b, c, d, k[4], 7, -176418897);
        d = this.ff(d, a, b, c, k[5], 12, 1200080426);
        c = this.ff(c, d, a, b, k[6], 17, -1473231341);
        b = this.ff(b, c, d, a, k[7], 22, -45705983);
        a = this.ff(a, b, c, d, k[8], 7, 1770035416);
        d = this.ff(d, a, b, c, k[9], 12, -1958414417);
        c = this.ff(c, d, a, b, k[10], 17, -42063);
        b = this.ff(b, c, d, a, k[11], 22, -1990404162);
        a = this.ff(a, b, c, d, k[12], 7, 1804603682);
        d = this.ff(d, a, b, c, k[13], 12, -40341101);
        c = this.ff(c, d, a, b, k[14], 17, -1502002290);
        b = this.ff(b, c, d, a, k[15], 22, 1236535329);

        // Round 2
        a = this.gg(a, b, c, d, k[1], 5, -165796510);
        d = this.gg(d, a, b, c, k[6], 9, -1069501632);
        c = this.gg(c, d, a, b, k[11], 14, 643717713);
        b = this.gg(b, c, d, a, k[0], 20, -373897302);
        a = this.gg(a, b, c, d, k[5], 5, -701558691);
        d = this.gg(d, a, b, c, k[10], 9, 38016083);
        c = this.gg(c, d, a, b, k[15], 14, -660478335);
        b = this.gg(b, c, d, a, k[4], 20, -405537848);
        a = this.gg(a, b, c, d, k[9], 5, 568446438);
        d = this.gg(d, a, b, c, k[14], 9, -1019803690);
        c = this.gg(c, d, a, b, k[3], 14, -187363961);
        b = this.gg(b, c, d, a, k[8], 20, 1163531501);
        a = this.gg(a, b, c, d, k[13], 5, -1444681467);
        d = this.gg(d, a, b, c, k[2], 9, -51403784);
        c = this.gg(c, d, a, b, k[7], 14, 1735328473);
        b = this.gg(b, c, d, a, k[12], 20, -1926607734);

        // Round 3
        a = this.hh(a, b, c, d, k[5], 4, -378558);
        d = this.hh(d, a, b, c, k[8], 11, -2022574463);
        c = this.hh(c, d, a, b, k[11], 16, 1839030562);
        b = this.hh(b, c, d, a, k[14], 23, -35309556);
        a = this.hh(a, b, c, d, k[1], 4, -1530992060);
        d = this.hh(d, a, b, c, k[4], 11, 1272893353);
        c = this.hh(c, d, a, b, k[7], 16, -155497632);
        b = this.hh(b, c, d, a, k[10], 23, -1094730640);
        a = this.hh(a, b, c, d, k[13], 4, 681279174);
        d = this.hh(d, a, b, c, k[0], 11, -358537222);
        c = this.hh(c, d, a, b, k[3], 16, -722521979);
        b = this.hh(b, c, d, a, k[6], 23, 76029189);
        a = this.hh(a, b, c, d, k[9], 4, -640364487);
        d = this.hh(d, a, b, c, k[12], 11, -421815835);
        c = this.hh(c, d, a, b, k[15], 16, 530742520);
        b = this.hh(b, c, d, a, k[2], 23, -995338651);

        // Round 4
        a = this.ii(a, b, c, d, k[0], 6, -198630844);
        d = this.ii(d, a, b, c, k[7], 10, 1126891415);
        c = this.ii(c, d, a, b, k[14], 15, -1416354905);
        b = this.ii(b, c, d, a, k[5], 21, -57434055);
        a = this.ii(a, b, c, d, k[12], 6, 1700485571);
        d = this.ii(d, a, b, c, k[3], 10, -1894986606);
        c = this.ii(c, d, a, b, k[10], 15, -1051523);
        b = this.ii(b, c, d, a, k[1], 21, -2054922799);
        a = this.ii(a, b, c, d, k[8], 6, 1873313359);
        d = this.ii(d, a, b, c, k[15], 10, -30611744);
        c = this.ii(c, d, a, b, k[6], 15, -1560198380);
        b = this.ii(b, c, d, a, k[13], 21, 1309151649);
        a = this.ii(a, b, c, d, k[4], 6, -145523070);
        d = this.ii(d, a, b, c, k[11], 10, -1120210379);
        c = this.ii(c, d, a, b, k[2], 15, 718787259);
        b = this.ii(b, c, d, a, k[9], 21, -343485551);

        x[0] = this.add32(a, x[0]);
        x[1] = this.add32(b, x[1]);
        x[2] = this.add32(c, x[2]);
        x[3] = this.add32(d, x[3]);
    }

    /**
    * Hash a UTF-16 string and return the internal state array.
    * NOTE: input is encoded as UTF-8 bytes first so non-ASCII works.
    */
    md51(s) {
        // Encode the string as UTF-8 bytes (standard MD5 operates on bytes).
        const bytes = new TextEncoder().encode(String(s));
        const n = bytes.length;

        let state = [1732584193, -271733879, -1732584194, 271733878];
        let i;

        // Process full 64-byte blocks.
        for (i = 64; i <= n; i += 64) {
            this.md5cycle(state, this.md5blk(bytes.subarray(i - 64, i)));
        }

        // Remaining bytes (< 64).
        const tail = new Array(16).fill(0);
        const rem = bytes.subarray(i - 64);
        for (let j = 0; j < rem.length; j++) {
            tail[j >> 2] |= rem[j] << ((j % 4) << 3);
        }

        // Append 0x80 padding bit.
        tail[rem.length >> 2] |= 0x80 << ((rem.length % 4) << 3);

        // If remaining length > 55, process this block and start a new one.
        if (rem.length > 55) {
            this.md5cycle(state, tail);
            tail.fill(0);
        }

        // Append original message length in bits (low 32 bits).
        tail[14] = n * 8;

        this.md5cycle(state, tail);

        return state;
    }

    /**
    * Convert a 64-byte block into 16 little-endian 32-bit words.
    * @param {Uint8Array} s - 64-byte block.
    * @returns {number[]}
    */
    md5blk(s) {
        const md5blks = [];
        for (let i = 0; i < 64; i += 4) {
            md5blks[i >> 2] =
                s[i] +
                (s[i + 1] << 8) +
                (s[i + 2] << 16) +
                (s[i + 3] << 24);
        }
        return md5blks;
    }

    /** Convert a 32-bit word to an 8-char lowercase hex string (LE order). */
    rhex(n) {
        let s = '';
        for (let j = 0; j < 4; j++) {
            s += this.hexChr[(n >> (j * 8 + 4)) & 0x0F] +
                 this.hexChr[(n >> (j * 8)) & 0x0F];
        }
        return s;
    }

    /** Convert a state array of 32-bit words to a hex string. */
    hex(x) {
        for (let i = 0; i < x.length; i++) {
            x[i] = this.rhex(x[i]);
        }
        return x.join('');
    }

    /**
    * Compute the MD5 hex digest of a value (coerced to string).
    * @param {*} s
    * @returns {string} 32-char lowercase hex
    */
    hash(s) {
        return this.hex(this.md51(s));
    }
}


/**
* Lightweight date picker.
*
* Usage:
*   const picker = new iDatePicker('en', 'YYYY-MM-DD');
*   picker.render('input.date');
*
* Supported dateFormat values: 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'.
* Per-input options via data attributes:
*   data-min="2024-01-01"
*   data-max="2024-12-31"
*   data-disabled-date="2024-03-15,2024-*-01"
*   data-disabled-week="0,6"   (0 = Sunday)
*/
class iDatePicker {
    constructor(lang = 'en', dateFormat = 'YYYY-MM-DD') {
        this.lang = lang;
        this.dateFormat = dateFormat;

        // Explicit state initialization (previously bare expressions).
        this.calendarElement = null;
        this.currentDate = new Date();
        this.selectedDate = null;
        this.minDate = null;
        this.maxDate = null;
        this.activeInputElement = null;
        this.disabledDates = [];
        this.disabledWeekdays = [];

        // Bind the global click handler once per class (not per instance),
        // and dispatch to the currently active picker instance.
        if (!iDatePicker.clickBound) {
            iDatePicker.clickBound = true;
            document.addEventListener('click', (e) => {
                const target = ((e.target instanceof Element) ? e.target : (e.target && e.target.parentElement));
                if (!target) { return; }

                const inst = iDatePicker.activeInstance;
                if (!inst || !inst.calendarElement) { return; }

                const insideInput = target.closest('input.idatepicker');
                const insideCalendar = target.closest('div.idatepicker-calendar');
                const isNavButton = ((target.id === 'idatepicker-prev-month') || (target.id === 'idatepicker-next-month'));

                if (!insideInput && !insideCalendar && !isNavButton) {
                    inst.hideCalendar();
                } else if (insideInput && (inst.activeInputElement !== insideInput)) {
                    inst.onFocusInput(insideInput);
                }
            });
        }
    }

    /**
    * Mark matching inputs as date-picker inputs and bind focus handling.
    * @param {string} elements - CSS selector for input elements.
    */
    render(elements) {
        const inputElements = document.querySelectorAll(elements);
        inputElements.forEach((inputElement) => {
            if (!inputElement.classList.contains('idatepicker')) {
                inputElement.type = 'text';
                inputElement.classList.add('idatepicker');
            }
            // Bind focus once per input (guard via dataset flag).
            if (!inputElement.dataset.idatepickerBound) {
                inputElement.dataset.idatepickerBound = '1';
                inputElement.addEventListener('focus', () => this.onFocusInput(inputElement));
            }
        });
    }

    /**
    * Initialize picker state from an input and open the calendar.
    * @param {HTMLInputElement} inputElement
    */
    onFocusInput(inputElement) {
        let inputValue = inputElement.value;

        if (!(inputValue && this.isValidDateFormat(inputValue))) {
            inputValue = this.formatDate(new Date());
        }

        this.currentDate = this.parseDate(inputValue);
        this.selectedDate = new Date(this.currentDate);

        // data-min: validate via isValidDateFormat (already checks format + real date).
        const minAttr = inputElement.getAttribute('data-min');
        this.minDate = (minAttr ? minAttr.trim() : null);
        if (this.minDate && !this.isValidDateFormat(this.minDate)) {
            console.warn('iDatePicker: Ignoring invalid data-min value:', this.minDate);
            this.minDate = null;
        }

        // data-max: same.
        const maxAttr = inputElement.getAttribute('data-max');
        this.maxDate = (maxAttr ? maxAttr.trim() : null);
        if (this.maxDate && !this.isValidDateFormat(this.maxDate)) {
            console.warn('iDatePicker: Ignoring invalid data-max value:', this.maxDate);
            this.maxDate = null;
        }

        const disabledDatesAttr = inputElement.getAttribute('data-disabled-date');
        this.disabledDates = (disabledDatesAttr
            ? disabledDatesAttr.split(',').map(d => d.trim()).filter(Boolean)
            : []);

        const disabledWeekdaysAttr = inputElement.getAttribute('data-disabled-week');
        this.disabledWeekdays = (disabledWeekdaysAttr
            ? disabledWeekdaysAttr
                .split(',')
                .map(d => parseInt(d.trim(), 10))
                .filter(n => Number.isFinite(n))
            : []);

        this.activeInputElement = inputElement;
        iDatePicker.activeInstance = this;
        this.showCalendar(inputElement);
    }

    /**
    * Render and position the calendar near the input.
    * @param {HTMLInputElement} inputElement
    */
    showCalendar(inputElement) {
        if (this.calendarElement) {
            this.calendarElement.remove();
        }

        this.calendarElement = this.createElement('div', {
            position: 'absolute',
            backgroundColor: '#fff',
            fontSize: '12px',
            padding: '8px',
            border: '2px solid #e6e6e6',
            borderRadius: '4px',
            boxSizing: 'border-box',
            marginTop: '2px',
            zIndex: '100'
        }, 'idatepicker-calendar');

        document.body.appendChild(this.calendarElement);

        const rect = inputElement.getBoundingClientRect();
        this.calendarElement.style.top = (rect.bottom + window.scrollY) + 'px';
        this.calendarElement.style.left = (rect.left + window.scrollX) + 'px';

        this.buildCalendar();
    }

    hideCalendar() {
        if (this.calendarElement) {
            this.calendarElement.remove();
            this.calendarElement = null;
        }
    }

    buildCalendar() {
        const currentYear = this.currentDate.getFullYear();
        const currentMonth = this.currentDate.getMonth();
        this.calendarElement.innerHTML = '';

        const headerDiv = this.createHeader();
        const table = this.createCalendarTable(currentYear, currentMonth);

        this.calendarElement.appendChild(headerDiv);
        this.calendarElement.appendChild(table);
    }

    createHeader() {
        const headerDiv = this.createElement('div', {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '5px 0px 10px 0px'
        });

        const prevButton = this.createButton('🞀', 'idatepicker-prev-month', () => this.changeMonth(-1));
        const monthYearSpan = this.createElement('span', {
            fontSize: '15px',
            fontWeight: 'bold'
        });

        // Normalize locale: 'en' -> 'en', everything else -> 'zh'.
        const locale = (this.lang === 'en') ? 'en' : 'zh';
        monthYearSpan.textContent = this.currentDate.toLocaleString(locale, {
            month: 'short'
        }) + ' / ' + this.currentDate.getFullYear();

        const nextButton = this.createButton('🞂', 'idatepicker-next-month', () => this.changeMonth(1));

        headerDiv.appendChild(prevButton);
        headerDiv.appendChild(monthYearSpan);
        headerDiv.appendChild(nextButton);

        return headerDiv;
    }

    createButton(text, id, onClick) {
        const button = this.createElement('button', {
            position: 'relative',
            backgroundColor: '#1da1f2',
            fontSize: '12px',
            color: '#fff',
            padding: '3px 6px',
            border: 'none',
            borderRadius: '3px',
            boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2)',
            boxSizing: 'border-box',
            cursor: 'pointer'
        });
        button.type = 'button';
        button.id = id;
        button.textContent = text;
        button.addEventListener('click', (e) => {
            e.preventDefault();
            onClick();
        });
        return button;
    }

    changeMonth(delta) {
        // Move from the first day to avoid month overflow for dates like Jan 31.
        this.currentDate.setDate(1);
        this.currentDate.setMonth(this.currentDate.getMonth() + Number(delta || 0));
        this.buildCalendar();
    }

    createCalendarTable(year, month) {
        const table = this.createElement('table', {
            width: '100%',
            borderCollapse: 'collapse'
        });
        const thead = this.createTableHeader();
        const tbody = this.createTableBody(year, month);

        table.appendChild(thead);
        table.appendChild(tbody);
        return table;
    }

    createTableHeader() {
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');
        const days = (this.lang === 'en')
            ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
            : ['日', '一', '二', '三', '四', '五', '六'];

        days.forEach((day) => {
            const th = this.createElement('th', {
                width: '36px',
                height: '28px',
                fontSize: '12px',
                color: '#1da1f2',
                padding: '4px',
                border: '2px solid #e6e6e6',
                boxSizing: 'border-box',
                textAlign: 'center'
            });
            th.textContent = day;
            headerRow.appendChild(th);
        });
        thead.appendChild(headerRow);
        return thead;
    }

    createTableBody(year, month) {
        const tbody = document.createElement('tbody');
        const makeLocalDate = (dateYear, dateMonth, dateDay) => {
            const date = new Date(0);
            date.setHours(0, 0, 0, 0);
            date.setFullYear(dateYear, dateMonth, dateDay);
            return date;
        };
        const firstDayOfMonth = makeLocalDate(year, month, 1).getDay();
        const daysInMonth = makeLocalDate(year, month + 1, 0).getDate();
        const prevMonthDays = makeLocalDate(year, month, 0).getDate();

        // Precompute selected date string once (avoid per-cell formatDate calls).
        const selectedStr = (this.selectedDate ? this.formatDate(this.selectedDate) : null);

        let startDay = prevMonthDays - firstDayOfMonth + 1;
        let day = 1;
        let nextMonthDay = 1;

        for (let rowIndex = 0; rowIndex < 6; rowIndex++) {
            const row = document.createElement('tr');

            for (let colIndex = 0; colIndex < 7; colIndex++) {
                let td;

                if (rowIndex === 0 && colIndex < firstDayOfMonth) {
                    // Leading days from previous month.
                    const dateObj = this.formatDate(makeLocalDate(year, month - 1, startDay++));
                    td = this.createDateCell(startDay - 1, dateObj, true, selectedStr);
                } else if (day > daysInMonth) {
                    // Trailing days from next month.
                    const dateObj = this.formatDate(makeLocalDate(year, month + 1, nextMonthDay));
                    td = this.createDateCell(nextMonthDay++, dateObj, true, selectedStr);
                } else {
                    // Current month day.
                    const dateObj = this.formatDate(makeLocalDate(year, month, day));
                    td = this.createDateCell(day++, dateObj, false, selectedStr);
                }

                row.appendChild(td);
            }

            tbody.appendChild(row);
        }

        return tbody;
    }

    /**
    * Build one date cell.
    * @param {number} day - Display day number.
    * @param {string} dateObj - Formatted date string for this cell.
    * @param {boolean} isOtherMonth - True for leading/trailing month days.
    * @param {string|null} selectedStr - Precomputed selected date string.
    */
    createDateCell(day, dateObj, isOtherMonth, selectedStr) {
        let canSelect = true;
        let isHoliday = false;
        const dateObjParsed = this.parseDate(dateObj);
        const candidateTimestamp = dateObjParsed.getTime();

        // Range checks against normalized min/max.
        if (this.minDate !== null) {
            const minTimestamp = this.parseDate(this.minDate).getTime();
            if (Number.isFinite(minTimestamp) && candidateTimestamp < minTimestamp) {
                canSelect = false;
            }
        }
        if (this.maxDate !== null) {
            const maxTimestamp = this.parseDate(this.maxDate).getTime();
            if (Number.isFinite(maxTimestamp) && candidateTimestamp > maxTimestamp) {
                canSelect = false;
            }
        }

        // Disabled dates (exact match or wildcard pattern using '*').
        if (this.disabledDates.length > 0) {
            const dateStr = this.formatDate(dateObjParsed);
            if (this.disabledDates.some(disabledDate => {
                if (disabledDate.includes('*')) {
                    // Escape regex metacharacters; '*' becomes one-or-more digits.
                    const pattern = disabledDate
                        .split('*')
                        .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
                        .join('\\d+');
                    const regex = new RegExp('^' + pattern + '$');
                    return regex.test(dateStr);
                }
                return dateStr === disabledDate;
            })) {
                canSelect = false;
                isHoliday = true;
            }
        }

        // Disabled weekdays.
        if (this.disabledWeekdays.length > 0) {
            const weekday = dateObjParsed.getDay();
            if (this.disabledWeekdays.includes(weekday)) {
                canSelect = false;
                isHoliday = true;
            }
        }

        const isSelected = (selectedStr !== null && dateObj === selectedStr);

        const td = this.createElement('td', {
            backgroundColor: (isHoliday ? '#f6f6f6' : (isSelected ? '#1da1f2' : '')),
            width: '36px',
            height: '28px',
            fontSize: '12px',
            color: ((!canSelect || isOtherMonth)
                ? (isHoliday ? '#f93a37' : '#aaa')
                : (isSelected ? '#fff' : '')),
            padding: '4px',
            border: '2px solid #e6e6e6',
            boxSizing: 'border-box',
            textAlign: 'center',
            cursor: canSelect ? 'pointer' : 'not-allowed'
        });

        // dataset.date stores the formatted date string (not a Date object).
        td.dataset.date = dateObj;
        td.textContent = day;

        if (canSelect) {
            td.addEventListener('click', () => this.onDateSelect(dateObj));
        }
        return td;
    }

    onDateSelect(dateObj) {
        const selectedDate = this.parseDate(dateObj);
        if (this.activeInputElement && Number.isFinite(selectedDate.getTime())) {
            this.activeInputElement.value = this.formatDate(selectedDate);
            this.activeInputElement.dispatchEvent(new Event('change', {
                bubbles: true
            }));
            this.selectedDate = selectedDate;
            // Calendar is hidden immediately, so no need to rebuild it.
            this.hideCalendar();
        }
    }

    createElement(tag, styles = {}, className) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        Object.assign(el.style, styles);
        return el;
    }

    /**
    * Check whether a string matches the configured dateFormat and is a real date.
    */
    isValidDateFormat(dateString) {
        if (typeof dateString !== 'string') { return false; }
        const format = String(this.dateFormat || 'YYYY-MM-DD').toUpperCase();
        if (format === 'DD/MM/YYYY') { return this.isRealDateString(dateString, 'd/m/Y'); }
        if (format === 'MM/DD/YYYY') { return this.isRealDateString(dateString, 'm/d/Y'); }
        return this.isRealDateString(dateString, 'Y-m-d');
    }

    /**
    * Validate a date string against an explicit order pattern.
    * @param {*} value
    * @param {'Y-m-d'|'d/m/Y'|'m/d/Y'} order
    */
    isRealDateString(value, order) {
        const patterns = {
            'Y-m-d': /^(\d{4})-(\d{2})-(\d{2})$/,
            'd/m/Y': /^(\d{2})\/(\d{2})\/(\d{4})$/,
            'm/d/Y': /^(\d{2})\/(\d{2})\/(\d{4})$/
        };
        const pattern = patterns[order];
        if (!pattern) { return false; }
        const match = String(value).match(pattern);
        if (!match) { return false; }

        const parts = (order === 'Y-m-d'
            ? { year: +match[1], month: +match[2], day: +match[3] }
            : (order === 'd/m/Y'
                ? { day: +match[1], month: +match[2], year: +match[3] }
                : { month: +match[1], day: +match[2], year: +match[3] }));

        // setFullYear avoids the 1900 offset applied by the Date constructor
        // for years 0-99.
        const date = new Date(0);
        date.setHours(0, 0, 0, 0);
        date.setFullYear(parts.year, parts.month - 1, parts.day);

        return (parts.year >= 1
            && date.getFullYear() === parts.year
            && date.getMonth() === parts.month - 1
            && date.getDate() === parts.day);
    }

    /**
    * Parse a date string according to the configured dateFormat.
    * Returns Invalid Date for malformed input.
    */
    parseDate(dateString) {
        const format = String(this.dateFormat || 'YYYY-MM-DD').toUpperCase();
        let year, month, day;

        if (format === 'DD/MM/YYYY') {
            [day, month, year] = String(dateString).split('/').map(Number);
        } else if (format === 'MM/DD/YYYY') {
            [month, day, year] = String(dateString).split('/').map(Number);
        } else {
            [year, month, day] = String(dateString).split('-').map(Number);
        }

        const parsed = new Date(0);
        parsed.setHours(0, 0, 0, 0);
        parsed.setFullYear(year, month - 1, day);
        return parsed;
    }

    /**
    * Format a Date according to the configured dateFormat.
    */
    formatDate(date) {
        const year = String(date.getFullYear()).padStart(4, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');

        const dateFormat = String(this.dateFormat || 'YYYY-MM-DD').toUpperCase();
        if (dateFormat === 'DD/MM/YYYY') { return (day + '/' + month + '/' + year); }
        if (dateFormat === 'MM/DD/YYYY') { return (month + '/' + day + '/' + year); }
        return (year + '-' + month + '-' + day);
    }
}

// Class-level shared state for the single global click listener.
iDatePicker.clickBound = false;
iDatePicker.activeInstance = null;


/**
 * Lightweight time picker.
 *
 * Usage:
 *   const picker = new iTimePicker();
 *   picker.render('input.time');
 *
 * Per-input data attributes:
 *   data-start="600"           - Start time as HHMM number (600 = 06:00).
 *   data-end="2200"            - End time as HHMM number (2200 = 22:00).
 *   data-interval="5"          - Step in minutes (1-60, default 5).
 *   data-disabled-range="09:00-12:00,13:00-14:00"
 *                              - Disabled ranges [start, end), comma-separated.
 */
class iTimePicker {
    constructor() {
        this.activeInput = null;
        this.disabledTimeRanges = [];
        this.pickerElement = null;

        // Bind the global click handler once per class (not per instance),
        // and dispatch to the currently active picker instance.
        if (!iTimePicker.clickBound) {
            iTimePicker.clickBound = true;
            document.addEventListener('click', (e) => {
                const target = ((e.target instanceof Element) ? e.target : (e.target && e.target.parentElement));
                if (!target) { return; }

                const inst = iTimePicker.activeInstance;
                if (!inst) { return; }

                // Clicking inside the input or the picker list should not close.
                if (target.closest('input.itimepicker') || target.closest('div.time-picker-list')) {
                    return;
                }
                inst.hidePicker();
            });
        }
    }

    /**
    * Mark matching inputs as time-picker inputs and bind open handlers.
    * @param {string} elements - CSS selector for input elements.
    */
    render(elements) {
        const inputElements = document.querySelectorAll(elements);
        inputElements.forEach((inputElement) => {
            if (!inputElement.classList.contains('itimepicker')) {
                inputElement.type = 'text';
                inputElement.classList.add('itimepicker');
                inputElement.placeholder = 'HH:MM';
            }
            // Bind open handlers once per input.
            if (!inputElement.dataset.itimepickerBound) {
                inputElement.dataset.itimepickerBound = '1';
                const open = () => {
                    if (this.activeInput === inputElement && this.pickerElement?.isConnected) {
                        this.formatInputTime(inputElement);
                        return;
                    }
                    this.showTimePicker(inputElement);
                    this.formatInputTime(inputElement);
                };
                inputElement.addEventListener('focus', open);
                inputElement.addEventListener('click', open);
            }
        });
    }

    /**
    * Render and position the picker near the input, then scroll to and
    * highlight the currently selected time.
    * @param {HTMLInputElement} input
    */
    showTimePicker(input) {
        this.hidePicker();
        this.activeInput = input;
        iTimePicker.activeInstance = this;

        const parseClock = (raw, fallback) => {
            const value = ((raw === null || raw.trim() === '') ? fallback : Number(raw));
            if (!Number.isInteger(value)) { return fallback; }
            const hour = Math.floor(value / 100);
            const minute = value % 100;
            return ((hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)
                ? value
                : fallback);
        };
        const startTime = parseClock(input.getAttribute('data-start'), 600);
        const endTime = parseClock(input.getAttribute('data-end'), 2200);
        const rawInterval = Number(input.getAttribute('data-interval'));
        const interval = ((Number.isInteger(rawInterval) && rawInterval >= 1 && rawInterval <= 60)
            ? rawInterval
            : 5);

        const disabledRangesAttr = input.getAttribute('data-disabled-range');
        this.disabledTimeRanges = this.parseDisabledRanges(disabledRangesAttr);

        // Normalize the current input value once; pass it down for highlight + scroll.
        const selectedTime = this.normalizeTimeValue(input.value);

        const picker = this.createPicker(startTime, endTime, interval, selectedTime);
        document.body.appendChild(picker);
        this.pickerElement = picker;

        const { top, left, height } = input.getBoundingClientRect();
        picker.style.position = 'absolute';
        picker.style.top = (top + window.scrollY + height) + 'px';
        picker.style.left = (left + window.scrollX) + 'px';

        this.scrollToSelectedTime(picker, selectedTime);
    }

    hidePicker() {
        // Only remove our own picker; avoid touching other instances.
        if (this.pickerElement) {
            this.pickerElement.remove();
            this.pickerElement = null;
        }
    }

    /**
    * Build the picker DOM with time options.
    * @param {number} startTime - HHMM number.
    * @param {number} endTime - HHMM number.
    * @param {number} interval - Step in minutes.
    * @param {string|null} selectedTime - Normalized 'HH:MM' to highlight, or null.
    * @returns {HTMLElement}
    */
    createPicker(startTime, endTime, interval, selectedTime = null) {
        const picker = document.createElement('div');
        picker.classList.add('time-picker-list');

        Object.assign(picker.style, {
            border: '2px solid #e6e6e6',
            backgroundColor: '#fff',
            padding: '10px',
            marginTop: '2px',
            maxHeight: '200px',
            overflow: 'auto',
            zIndex: '100',
            borderRadius: '4px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
        });

        const times = this.generateTimeOptions(startTime, endTime, interval);

        if (times.length === 0) {
            const emptyMsg = document.createElement('div');
            emptyMsg.textContent = 'No time options available';
            emptyMsg.style.padding = '10px';
            emptyMsg.style.color = '#999';
            emptyMsg.style.textAlign = 'center';
            picker.appendChild(emptyMsg);
            return picker;
        }

        times.forEach(time => {
            const timeOption = document.createElement('div');
            timeOption.textContent = time;
            timeOption.classList.add('time-option');

            const isDisabled = this.isTimeDisabled(time);
            const isSelected = (selectedTime !== null && time === selectedTime);

            // Base style; selected state overrides background/color/font-weight below.
            Object.assign(timeOption.style, {
                padding: '8px 12px',
                cursor: isDisabled ? 'not-allowed' : 'pointer',
                borderBottom: '1px solid #f0f0f0',
                color: isDisabled ? '#aaa' : '#333',
                backgroundColor: isDisabled ? '#f5f5f5' : 'transparent',
                transition: 'background-color 0.15s ease'
            });

            if (isSelected) {
                timeOption.classList.add('selected');
                // Selected highlight takes priority over disabled styling.
                timeOption.style.backgroundColor = '#e8f4fd';
            }

            if (!isDisabled) {
                timeOption.addEventListener('mouseenter', () => {
                    // Do not overwrite the selected highlight on hover.
                    if (!timeOption.classList.contains('selected')) {
                        timeOption.style.backgroundColor = '#e8f4fd';
                    }
                });
                timeOption.addEventListener('mouseleave', () => {
                    if (!timeOption.classList.contains('selected')) {
                        timeOption.style.backgroundColor = 'transparent';
                    }
                });

                timeOption.addEventListener('click', () => {
                    if (this.activeInput) {
                        this.activeInput.value = time;
                        this.activeInput.dispatchEvent(new Event('change', { bubbles: true }));
                        this.activeInput.dispatchEvent(new Event('input', { bubbles: true }));
                        this.hidePicker();
                    }
                });
            } else {
                timeOption.title = 'This time is disabled';
            }

            picker.appendChild(timeOption);
        });

        return picker;
    }

    /**
    * Scroll the picker list so the selected time option is centered.
    * If the exact time is not in the list, scroll to the closest option.
    * @param {HTMLElement} picker
    * @param {string|null} selected - Normalized 'HH:MM' or null.
    */
    scrollToSelectedTime(picker, selected) {
        if (!selected) { return; }

        const options = picker.querySelectorAll('.time-option');
        let target = null;
        let closestDiff = Infinity;

        for (const option of options) {
            if (option.textContent === selected) {
                target = option;
                break;
            }
            const optMinutes = this.timeToMinutes(option.textContent);
            const selMinutes = this.timeToMinutes(selected);
            if (optMinutes !== null && selMinutes !== null) {
                const diff = Math.abs(optMinutes - selMinutes);
                if (diff < closestDiff) {
                    closestDiff = diff;
                    target = option;
                }
            }
        }
        if (!target) { return; }

        const pickerHeight = picker.clientHeight;
        const targetTop = target.offsetTop;
        const targetHeight = target.offsetHeight;
        const scrollTop = targetTop - (pickerHeight / 2) + (targetHeight / 2);
        picker.scrollTop = Math.max(0, scrollTop);
    }

    /**
    * Normalize a raw input value to 'HH:MM' if it represents a valid time.
    * Accepts '18:30', '1830', '9:05', '905' (3-digit padded), etc.
    * @param {string} raw
    * @returns {string|null}
    */
    normalizeTimeValue(raw) {
        if (typeof raw !== 'string') { return null; }
        const trimmed = raw.trim();
        if (!trimmed) { return null; }

        // Already 'HH:MM' or 'H:MM'.
        const colonMatch = trimmed.match(/^(\d{1,2}):(\d{2})$/);
        if (colonMatch) {
            const h = Number(colonMatch[1]);
            const m = Number(colonMatch[2]);
            if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
                return (String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'));
            }
            return null;
        }

        // Numeric 'HHMM' or 'HMM' (e.g. '1830', '930').
        if (/^\d{3,4}$/.test(trimmed)) {
            const padded = trimmed.padStart(4, '0');
            const h = Number(padded.slice(0, 2));
            const m = Number(padded.slice(2, 4));
            if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
                return (String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'));
            }
        }

        return null;
    }

    /**
    * Generate 'HH:MM' option strings between start and end.
    * @param {number} startTime - HHMM number.
    * @param {number} endTime - HHMM number.
    * @param {number} interval - Step in minutes.
    * @returns {string[]}
    */
    generateTimeOptions(startTime, endTime, interval) {
        const times = [];
        const isValidClock = value => Number.isInteger(value) &&
            Math.floor(value / 100) >= 0 && Math.floor(value / 100) <= 23 &&
            value % 100 >= 0 && value % 100 <= 59;

        if (!isValidClock(startTime) || !isValidClock(endTime) ||
            !Number.isInteger(interval) || interval < 1 || interval > 60) {
            console.warn('iTimePicker: Invalid range or interval; no options were generated.');
            return times;
        }

        const startMinutes = Math.floor(startTime / 100) * 60 + (startTime % 100);
        const endMinutes = Math.floor(endTime / 100) * 60 + (endTime % 100);
        if (endMinutes < startMinutes) {
            console.warn('iTimePicker: End time must be on or after start time.');
            return times;
        }

        // Loop condition uses <= before adding interval, so the last option
        // never exceeds endMinutes.
        for (let totalMinutes = startMinutes; totalMinutes <= endMinutes; totalMinutes += interval) {
            const hour = Math.floor(totalMinutes / 60);
            const minute = totalMinutes % 60;
            times.push(this.formatTime(hour, minute));
        }
        return times;
    }

    formatTime(hour, minute) {
        const formattedHour = String(hour).padStart(2, '0');
        const formattedMinute = String(minute).padStart(2, '0');
        return formattedHour + ':' + formattedMinute;
    }

    /**
    * Format raw numeric input (e.g. '0930') into 'HH:MM'.
    * Only 4-digit input is formatted; shorter input is left untouched.
    */
    formatInputTime(input) {
        if (!input || (typeof input.value !== 'string')) { return; }
        const value = input.value.replace(/\D/g, '');
        if (value.length > 4) { return; }

        if (value.length === 4) {
            const hour = parseInt(value.slice(0, 2), 10);
            const minute = parseInt(value.slice(2, 4), 10);

            if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
                input.value = this.formatTime(hour, minute);
            }
        }
    }

    parseDisabledRanges(disabledRangesAttr) {
        if (!disabledRangesAttr) return [];

        const ranges = [];
        const rangeStrings = disabledRangesAttr.split(',').map(s => s.trim());

        rangeStrings.forEach(rangeStr => {
            const parts = rangeStr.split('-');
            if (parts.length === 2) {
                const start = this.timeToMinutes(parts[0].trim());
                const end = this.timeToMinutes(parts[1].trim());
                // Require start < end; empty ranges are ignored.
                if (start !== null && end !== null && start < end) {
                    ranges.push({ start, end });
                } else {
                    console.warn('iTimePicker: Invalid disabled range format:', rangeStr);
                }
            }
        });

        return ranges;
    }

    timeToMinutes(timeStr) {
        if (typeof timeStr !== 'string') { return null; }
        // Accept 1- or 2-digit hours (e.g. '9:00' or '09:00').
        const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
        if (!match) { return null; }
        const hour = Number(match[1]);
        const minute = Number(match[2]);
        if (hour >= 0 && hour < 24 && minute >= 0 && minute < 60) {
            return hour * 60 + minute;
        }
        return null;
    }

    /**
    * Return true if the given 'HH:MM' falls in any disabled range.
    * Ranges are half-open [start, end): the end time itself is NOT disabled.
    */
    isTimeDisabled(timeStr) {
        if (this.disabledTimeRanges.length === 0) return false;

        const timeMinutes = this.timeToMinutes(timeStr);
        if (timeMinutes === null) { return false; }

        for (const range of this.disabledTimeRanges) {
            if (timeMinutes >= range.start && timeMinutes < range.end) {
                return true;
            }
        }

        return false;
    }

    /**
    * Return the current value of the active input (or '' if none).
    * NOTE: activeInput is not cleared on hidePicker().
    */
    getValue() {
        return (this.activeInput ? this.activeInput.value : '');
    }

    /**
    * Set the active input value programmatically.
    * NOTE: does not check disabledTimeRanges (disabled applies to UI only).
    * @param {string} time - Must match /^(?:[01]\d|2[0-3]):[0-5]\d$/
    * @returns {boolean}
    */
    setValue(time) {
        if (!this.activeInput || (typeof time !== 'string') ||
            !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
            return false;
        }
        this.activeInput.value = time;
        this.activeInput.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }
}

// Class-level shared state for the single global click listener.
iTimePicker.clickBound = false;
iTimePicker.activeInstance = null;


/**
* Simple URL-based pagination.
*
* @param {HTMLElement} el - Container element (NOT a selector string).
* @param {Object} [options]
* @param {number} [options.mode=1] - 1: icon ellipsis, 2: numeric ellipsis.
* @param {number} [options.size=5] - Visible page links (clamped 1-50).
* @param {number} [options.total=1] - Total pages.
* @param {string} [options.placeHolder=''] - Jump input placeholder.
*/
class iPagination {
    /**
    * @param {HTMLElement|string} el - Container element or CSS selector.
    * @param {Object} [options]
    * @param {number} [options.mode=1]
    * @param {number} [options.size=5]
    * @param {number} [options.total=1]
    * @param {string} [options.placeHolder='']
    */
    constructor(el, options) {
        // Accept a selector string for convenience.
        if (typeof el === 'string') {
            el = document.querySelector(el);
        }
        if (!el) {
            throw new Error('iPagination: container element not found.');
        }
        this.element = el;

        this.options = Object.assign({
            mode: 1,
            size: 5,
            total: 1,
            placeHolder: ''
        }, options);

        this.currentPage = 1;
        this.url = new URL(window.location.href);
        this.searchParams = new URLSearchParams(this.url.search);

        // Read the initial page from the URL, if present.
        if (this.searchParams.has('page')) {
            const rawPage = (this.searchParams.get('page') || '').trim();
            const requestedPage = (/^\d+$/.test(rawPage) ? Number(rawPage) : 1);
            this.currentPage = ((Number.isSafeInteger(requestedPage) && requestedPage > 0)
                ? requestedPage
                : 1);
        }

        // Remove 'page' from the base query so we can append it cleanly.
        this.searchParams.delete('page');
        const query = this.searchParams.toString();
        // baseUrl never ends with a bare '?'.
        this.baseUrl = this.url.origin + this.url.pathname + (query ? '?' + query : '');

        this.renderPagination(el);
    }

    /**
    * Build a page URL by appending (or replacing) the page parameter.
    * @param {number} page
    * @returns {string}
    */
    createPageUrl(page) {
        const sep = (this.baseUrl.includes('?') ? '&' : '?');
        return this.baseUrl + sep + 'page=' + encodeURIComponent(page);
    }

    /**
    * Bind Enter-to-jump behavior on the jump input.
    * @param {HTMLInputElement} inputElement
    */
    jumpToPage(inputElement) {
        // Use keydown (keypress is deprecated).
        inputElement.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const maxPage = Math.max(1, parseInt(inputElement.getAttribute('data-max'), 10) || 1);
                const rawPage = inputElement.value.trim();
                if (!/^\d+$/.test(rawPage)) { return; }
                const requestedPage = Number(rawPage);
                if (!Number.isSafeInteger(requestedPage)) { return; }
                const jumpToPage = Math.min(Math.max(requestedPage, 1), maxPage);
                window.location.href = this.createPageUrl(jumpToPage);
            }
        });
    }

    /**
    * Create an element with optional class and inner HTML.
    * NOTE: content is internally trusted HTML (page numbers, <i>, <span>).
    */
    createPaginationElement(tag, className = '', content = '') {
        const element = document.createElement(tag);
        if (className) { element.className = className; }
        if (content) { element.innerHTML = content; }
        return element;
    }

    /**
    * Render pagination into the container (no-op if already rendered).
    * @param {HTMLElement} element
    */
    renderPagination(element) {
        if (element.querySelector('div.iweby-pagination')) { return; }

        // Bound visible page links and parse positive integer settings strictly.
        const parsePositiveInteger = (value, fallback) => {
            const raw = String(value ?? '').trim();
            if (!/^\d+$/.test(raw)) { return fallback; }
            const number = Number(raw);
            return (Number.isSafeInteger(number) && number > 0) ? number : fallback;
        };
        let pageSize = parsePositiveInteger(
            element.getAttribute('data-size'),
            parsePositiveInteger(this.options.size, 5)
        );
        pageSize = Math.min(50, Math.max(1, pageSize));
        const totalPage = parsePositiveInteger(
            element.getAttribute('data-totalpage'),
            parsePositiveInteger(this.options.total, 1)
        );
        // Keep the public options state aligned with the effective DOM setting.
        this.options.total = totalPage;

        this.currentPage = Math.min(this.currentPage, totalPage);

        const firstPage = 1;
        const prevPage = Math.max(this.currentPage - 1, firstPage);
        const nextPage = Math.min(this.currentPage + 1, totalPage);
        const lastPage = totalPage;
        const diffPageNum = Math.floor(pageSize / 2);

        let startPageNum = Math.max(this.currentPage - diffPageNum, firstPage);
        let endPageNum = Math.min(this.currentPage + diffPageNum, lastPage);

        // Ensure the visible window has exactly pageSize links when possible.
        if (endPageNum - startPageNum + 1 < pageSize) {
            if (this.currentPage < firstPage + diffPageNum) {
                endPageNum = Math.min(lastPage, startPageNum + pageSize - 1);
            } else {
                startPageNum = Math.max(firstPage, endPageNum - pageSize + 1);
            }
        }

        // A single page needs no pagination UI.
        if (totalPage <= 1) { return; }

        const paginationContainer = this.createPaginationElement('div', 'iweby-pagination');
        const paginationList = this.createPaginationElement('ul');

        // ---- First ----
        const firstPageContent = ((Number(this.options.mode) === 2 && this.currentPage > diffPageNum)
            ? '<span>' + firstPage + '..</span>'
            : '<i></i><i></i>');
        const firstPageLink = this.createPaginationElement('a', 'first', firstPageContent);
        firstPageLink.href = this.createPageUrl(firstPage);
        firstPageLink.title = 'First Page';
        if (this.currentPage === firstPage) {
            firstPageLink.classList.add('disabled');
            firstPageLink.href = 'javascript:void(0);';
        }
        const firstLi = this.createPaginationElement('li');
        firstLi.appendChild(firstPageLink);
        paginationList.appendChild(firstLi);

        // ---- Prev ----
        const prevPageLink = this.createPaginationElement('a', 'prev', '<i></i>');
        prevPageLink.href = this.createPageUrl(prevPage);
        prevPageLink.title = 'Previous Page';
        if (this.currentPage === firstPage) {
            prevPageLink.classList.add('disabled');
            prevPageLink.href = 'javascript:void(0);';
        }
        const prevLi = this.createPaginationElement('li');
        prevLi.appendChild(prevPageLink);
        paginationList.appendChild(prevLi);

        // ---- Page numbers ----
        for (let i = startPageNum; i <= endPageNum; i++) {
            const isCurrent = i === this.currentPage;
            const pageLink = this.createPaginationElement(
                'a',
                'num' + (isCurrent ? ' current' : ''),
                '<span>' + i + '</span>'
            );
            pageLink.href = this.createPageUrl(i);
            if (isCurrent) {
                pageLink.href = 'javascript:void(0);';
            }
            const pageLi = this.createPaginationElement('li');
            pageLi.appendChild(pageLink);
            paginationList.appendChild(pageLi);
        }

        // ---- Next ----
        const nextPageLink = this.createPaginationElement('a', 'next', '<i></i>');
        nextPageLink.href = this.createPageUrl(nextPage);
        nextPageLink.title = 'Next Page';
        if (this.currentPage === lastPage) {
            nextPageLink.classList.add('disabled');
            nextPageLink.href = 'javascript:void(0);';
        }
        const nextLi = this.createPaginationElement('li');
        nextLi.appendChild(nextPageLink);
        paginationList.appendChild(nextLi);

        // ---- Last ----
        const lastPageContent = ((Number(this.options.mode) === 2 && this.currentPage < totalPage - diffPageNum)
            ? '<span>..' + lastPage + '</span>'
            : '<i></i><i></i>');
        const lastPageLink = this.createPaginationElement('a', 'last', lastPageContent);
        lastPageLink.href = this.createPageUrl(lastPage);
        lastPageLink.title = 'Last Page';
        if (this.currentPage === lastPage) {
            lastPageLink.classList.add('disabled');
            lastPageLink.href = 'javascript:void(0);';
        }
        const lastLi = this.createPaginationElement('li');
        lastLi.appendChild(lastPageLink);
        paginationList.appendChild(lastLi);

        // ---- Jump input ----
        const inputLi = this.createPaginationElement('li');
        const jumpInput = this.createPaginationElement('input', 'jumpto_page');
        jumpInput.type = 'text';
        jumpInput.placeholder = this.options.placeHolder;
        jumpInput.setAttribute('data-max', totalPage);
        jumpInput.setAttribute('aria-label', 'Jump to page');
        this.jumpToPage(jumpInput);
        inputLi.appendChild(jumpInput);
        paginationList.appendChild(inputLi);

        paginationContainer.appendChild(paginationList);
        element.appendChild(paginationContainer);
    }

    /**
    * Update the total page count and re-render.
    * @param {number} newTotal
    * @param {HTMLElement} element
    */
    updateTotal(newTotal, element) {
        const rawTotal = String(newTotal ?? '').trim();
        const parsedTotal = (/^\d+$/.test(rawTotal) ? Number(rawTotal) : 1);
        const normalizedTotal = (Number.isSafeInteger(parsedTotal) && parsedTotal > 0) ? parsedTotal : 1;
        this.options.total = normalizedTotal;
        element.setAttribute('data-totalpage', String(normalizedTotal));

        const existing = element.querySelector('.iweby-pagination');
        if (existing) { existing.remove(); }
        this.renderPagination(element);
    }

    /**
    * @returns {number} Current page number.
    */
    getCurrentPage() {
        return this.currentPage;
    }

    /**
    * Navigate to a page (clamped to [1, total]).
    * @param {number} page
    */
    goToPage(page) {
        const totalPage = Math.max(1, parseInt(this.options.total, 10) || 1);
        const rawPage = String(page ?? '').trim();
        const requestedPage = (/^\d+$/.test(rawPage) ? Number(rawPage) : 1);
        const targetPage = Math.min(Math.max(requestedPage, 1), totalPage);
        if (targetPage !== this.currentPage) {
            window.location.href = this.createPageUrl(targetPage);
        }
    }
}

/**
* Standalone draggable/resizable modal window. Its content API intentionally
* accepts trusted HTML; build plain text with textContent before calling it.
*/
class iModalDialog {
    /**
    * Creates a new instance and initializes its internal state.
    * @param {*} content - Content value.
    * @param {*} options - Options value.
    */
    constructor(content = '', options) {
        this.options = Object.assign({
            title: '',
            width: 0,
            height: 0,
            className: null,
            init: null
        }, options);

        this.isMaximized = false;
        this.normalState = { width: '', height: '', left: '', top: '' };
        this.documentListeners = [];

        this.createModal(content);
        this.makeDraggable();
        this.makeResizable();
        this.makeMaximizable();
    }

    /**
    * Creates and attaches the modal DOM structure.
    * @param {*} content - Content value.
    */
    createModal(content) {
        this.modal = document.createElement('div');
        this.modal.classList.add('imodal-dialog');
        const modalClassName = (this.options.className || this.options.ClassName);
        if (typeof modalClassName === 'string') {
            modalClassName.split(/\s+/).filter(Boolean).forEach(className => {
                // DOMTokenList rejects whitespace-containing values; add tokens individually.
                this.modal.classList.add(className);
            });
        }
        if (this.options.width > 0 && this.options.height > 0) {
            this.modal.style.width = this.options.width + 'px';
            this.modal.style.height = this.options.height + 'px';
        }

        const topBar = document.createElement('div');
        topBar.classList.add('top');

        const titleSpan = document.createElement('span');
        titleSpan.classList.add('title');
        titleSpan.textContent = this.options.title;

        const actionsDiv = document.createElement('div');
        actionsDiv.classList.add('actions');

        const fullscreenBtn = document.createElement('button');
        fullscreenBtn.classList.add('fullscreen');
        fullscreenBtn.setAttribute('aria-label', 'Toggle fullscreen');
        const fullscreenIcon = document.createElement('i');
        fullscreenIcon.classList.add('fa', 'fa-clone');
        fullscreenBtn.appendChild(fullscreenIcon);

        const closeBtn = document.createElement('button');
        closeBtn.classList.add('close');
        closeBtn.setAttribute('aria-label', 'Close dialog');
        const closeIcon = document.createElement('i');
        closeIcon.classList.add('fa', 'fa-times');
        closeBtn.appendChild(closeIcon);

        actionsDiv.appendChild(fullscreenBtn);
        actionsDiv.appendChild(closeBtn);

        topBar.appendChild(titleSpan);
        topBar.appendChild(actionsDiv);

        const contentDiv = document.createElement('div');
        contentDiv.classList.add('content');
        if (typeof Node !== 'undefined' && content instanceof Node) {
            contentDiv.appendChild(content);
        } else {
            contentDiv.innerHTML = String(content ?? '');
        }

        const resizeHandle = document.createElement('div');
        resizeHandle.classList.add('resize-handle');

        this.modal.appendChild(topBar);
        this.modal.appendChild(contentDiv);
        this.modal.appendChild(resizeHandle);

        document.body.appendChild(this.modal);

        this.modal.style.left = ((document.documentElement.clientWidth - this.modal.offsetWidth) / 2) + (Math.random() * 100 - 50) + 'px';
        this.modal.style.top = ((document.documentElement.clientHeight - this.modal.offsetHeight) / 2) + (Math.random() * 100 - 50) + 'px';

        this.modal.querySelector('button.close').addEventListener('click', () => this.close());
        this.modal.querySelector('button.fullscreen').addEventListener('click', () => this.toggleMaximize());

        this.bringToFront();
        this.modal.addEventListener('mousedown', () => this.bringToFront());

        if (typeof this.options.init === 'function') {
            this.options.init();
        }
    }

    /**
    * Raises this modal above other open modals.
    * @returns {void}
    */
    bringToFront() {
        let maxZ = 200;

        document.querySelectorAll('div.imodal-dialog').forEach((modal) => {
            modal.classList.remove('current');
            const zIndex = parseInt(window.getComputedStyle(modal).zIndex, 10);
            if (!isNaN(zIndex)) {
                maxZ = Math.max(maxZ, zIndex);
            }
        });

        this.modal.classList.add('current');
        this.modal.style.zIndex = maxZ + 1;
    }

    /**
    * Enables dragging the modal by its title bar.
    * @returns {void}
    */
    makeDraggable() {
        let offsetX, offsetY, isDragging = false;

        this.modal.querySelector('div.top').addEventListener('mousedown', (e) => {
            isDragging = true;
            offsetX = e.clientX - this.modal.offsetLeft;
            offsetY = e.clientY - this.modal.offsetTop;
            this.bringToFront();
        });

        const onMouseMove = (e) => {
            if (!isDragging) return;

            let x = e.clientX - offsetX;
            let y = e.clientY - offsetY;
            x = Math.max(0, Math.min(x, document.documentElement.clientWidth - this.modal.offsetWidth));
            y = Math.max(0, Math.min(y, document.documentElement.clientHeight - this.modal.offsetHeight));

            requestAnimationFrame(() => {
                this.modal.style.left = x + 'px';
                this.modal.style.top = y + 'px';
            });
        };

        const onMouseUp = () => { isDragging = false; };
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        this.documentListeners.push(['mousemove', onMouseMove], ['mouseup', onMouseUp]);
    }

    /**
    * Enables resizing the modal from its resize handle.
    * @returns {void}
    */
    makeResizable() {
        let isResizing = false, startX, startY, startWidth, startHeight;
        const handle = this.modal.querySelector('div.resize-handle');

        handle.addEventListener('mousedown', (e) => {
            isResizing = true;
            startX = e.clientX;
            startY = e.clientY;
            startWidth = this.modal.offsetWidth;
            startHeight = this.modal.offsetHeight;
            this.bringToFront();
            e.preventDefault();
        });

        const onMouseMove = (e) => {
            if (!isResizing) { return; }

            let newWidth = startWidth + (e.clientX - startX);
            let newHeight = startHeight + (e.clientY - startY);
            newWidth = Math.max(200, Math.min(newWidth, document.documentElement.clientWidth - this.modal.offsetLeft));
            newHeight = Math.max(150, Math.min(newHeight, document.documentElement.clientHeight - this.modal.offsetTop));

            requestAnimationFrame(() => {
                this.modal.style.width = newWidth + 'px';
                this.modal.style.height = newHeight + 'px';
            });
        };

        const onMouseUp = () => { isResizing = false; };
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        this.documentListeners.push(['mousemove', onMouseMove], ['mouseup', onMouseUp]);
    }

    /**
    * Adds maximize and restore behavior to the modal.
    * @returns {void}
    */
    makeMaximizable() {
        this.isMaximized = false;
        this.normalState = { width: '', height: '', left: '', top: '' };

        this.toggleMaximize = () => {
            if (this.isMaximized) {

                this.modal.style.width = this.normalState.width;
                this.modal.style.height = this.normalState.height;
                this.modal.style.left = this.normalState.left;
                this.modal.style.top = this.normalState.top;

                const icon = this.modal.querySelector('button.fullscreen i');
                icon.className = 'fa fa-clone';
            } else {

                this.normalState = {
                    width: this.modal.style.width,
                    height: this.modal.style.height,
                    left: this.modal.style.left,
                    top: this.modal.style.top
                };

                this.modal.style.width = document.documentElement.clientWidth + 'px';
                this.modal.style.height = document.documentElement.clientHeight + 'px';
                this.modal.style.left = '0px';
                this.modal.style.top = '0px';

                const icon = this.modal.querySelector('button.fullscreen i');
                icon.className = 'fa fa-window-restore';
            }
            this.isMaximized = !this.isMaximized;
        };
    }

    /**
    * Removes the modal and releases its document-level event listeners.
    * @returns {void}
    */
    close() {
        this.documentListeners.forEach(([eventType, handler]) => {
            document.removeEventListener(eventType, handler);
        });
        this.documentListeners = [];
        if (this.modal && this.modal.isConnected) { this.modal.remove(); }
    }

    /**
    * Replaces the modal body with trusted HTML content.
    * @param {*} newContent - NewContent value.
    */
    setContent(newContent) {
        if (!this.modal || !this.modal.isConnected) { return; }
        const contentDiv = this.modal.querySelector('.content');
        if (contentDiv) {
            contentDiv.replaceChildren();
            if (typeof Node !== 'undefined' && newContent instanceof Node) {
                contentDiv.appendChild(newContent);
            } else {
                contentDiv.innerHTML = String(newContent ?? '');
            }
        }
    }

    /**
    * Updates the modal title text.
    * @param {*} newTitle - NewTitle value.
    * @returns {void}
    */
    setTitle(newTitle) {
        const titleSpan = this.modal.querySelector('.title');
        if (titleSpan) {
            titleSpan.textContent = newTitle;
        }
    }
}