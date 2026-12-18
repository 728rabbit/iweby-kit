/**
 * iWeby Kit - Browser-side UI and application utility library.
 *
 * MAINTENANCE GUIDE
 * -----------------
 * 1. `iwebyKit` owns shared page behavior, inputs, forms, AJAX requests, uploads,
 *    dialogs, validation, storage, and common utility functions.
 * 2. `iMD5` is a legacy MD5 implementation retained for compatibility. MD5 is
 *    NOT encryption and must never be used for password storage or as a modern
 *    authentication/signature primitive. The CSRF value produced by this file
 *    is only a client-side request value; the server must independently validate it.
 * 3. `iDatePicker` and `iTimePicker` are lightweight input widgets. Their
 *    boundaries validate user-supplied configuration so malformed attributes
 *    cannot create unbounded loops or invalid dates.
 * 4. `iPagination` builds page navigation from the current URL.
 * 5. `iModalDialog` renders caller-supplied HTML. Only pass trusted, reviewed
 *    markup to APIs explicitly documented as HTML-content APIs. For plain text,
 *    use textContent or the `iwebyKit.alert` / `iwebyKit.confirm` methods.
 *
 * SECURITY NOTES
 * --------------
 * - Client-side validation improves UX; the server must repeat all validation.
 * - File extension/size checks are convenience checks, not upload security.
 *   The server must validate content, MIME/signature, size, authorization, and storage.
 * - Never store session secrets in localStorage. Prefer HttpOnly, Secure cookies
 *   issued by the server for authentication sessions.
 * - Treat all API responses and DOM data attributes as untrusted unless their
 *   origin and integrity are guaranteed by the application.
 *
 * Keep public method names and existing argument order stable when maintaining
 * this file; add optional arguments at the end for backward compatibility.
 */
/**
 * Main facade for page initialization and commonly reused browser behaviors.
 * Instantiate once per page and call init() after the library dependencies
 * (iMD5, and any date/time widget classes in this file) are available.
 */
class iwebyKit {
    /**
     * Creates a new instance and initializes its internal state.
     */
    constructor() {

        // ---------------------------------------------------------------------
        // Locale catalog. Keep all message keys aligned across the three locales.
        // ---------------------------------------------------------------------
        this.currentLangCode = 'en';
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
                errorGE0: '数值必须大於或等於 0。',
                errorGT0: '数值必须大於 0。'
            }
        };

        // ---------------------------------------------------------------------
        // Shared runtime state: security token compatibility, timers, requests,
        // widgets, file queues, and delegated event registrations.
        // ---------------------------------------------------------------------
        this.md5;
        this.csrfToken;

        this.timer;
        this.resizeTimer;
        // Keep debounce timers per autocomplete field so typing in one field
        // does not cancel the pending request from another field.
        this.autocompleteTimers = new WeakMap();
        this.scrollTimer;
        this.isBusy = false;
        this.busyCount = 0;

        this.datePicker;
        this.timePicker;

        this.uploaderOptions = {};
        this.uploaderFiles = {};
        this.uploaderFilesIgnore = {};

        this.viewerWidth = 0;

        this.eventMap = {};
        this.eventListeners = {};
        this.initBound = false;
        this.maliciousInputFilterBound = false;
        this.maliciousInputFilterIgnoreScriptIframe = false;
        this.busyHideTimer = null;
    }

    /**
     * Escapes five HTML-sensitive characters for safe use in an HTML text/quoted
     * attribute context. Prefer textContent when creating DOM nodes directly.
     * This function does not sanitize CSS, URLs, JavaScript, or arbitrary HTML.
     * @param {*} str - Input value to convert to a string and escape.
     * @returns {string} HTML-escaped text.
     */
    escapeHTML(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Prevents rapid duplicate invocation of an event callback.
     *
     * The lock lasts for `lockMs` after the callback returns. It is intended
     * for synchronous event handlers (for example, button clicks); it is not
     * a replacement for a request-in-flight flag around asynchronous work.
     *
     * @param {Function} fn - Callback to invoke once per lock window.
     * @param {number} lockMs - Minimum lock duration in milliseconds.
     * @returns {Function} Wrapped callback preserving `this` and arguments.
     */
    onceWrapper(fn, lockMs = 500) {
        if (typeof fn !== 'function') {
            throw new TypeError('onceWrapper expects a function.');
        }

        const safeLockMs = Number.isFinite(Number(lockMs))
            ? Math.max(0, Number(lockMs))
            : 500;
        let locked = false;

        return function(...args) {
            if (locked) return false;
            locked = true;
            try {
                return fn.apply(this, args);
            } finally {
                setTimeout(() => { locked = false; }, safeLockMs);
            }
        };
    }

    /**
     * Initializes the library once for the current document.
     *
     * The method waits for DOM readiness, wraps page content in the responsive
     * viewer, initializes controls, then runs optional application lifecycle
     * hooks (`iwebyLayout`, `iwebyFunc`, and their variants). Resize and scroll
     * callbacks are debounced to avoid doing layout work on every browser event.
     *
     * @returns {iwebyKit} This instance, allowing `kit.init()` chaining.
     */
    init() {
        const thisInstance = this;
        if (thisInstance.initBound) return thisInstance;
        thisInstance.initBound = true;
        
        // Synchronously initialize MD5 in advance to prevent it from being undefined when doRequest is called before DOMContentLoaded
        if (!thisInstance.md5 && typeof iMD5 !== 'undefined') {
            thisInstance.md5 = new iMD5();
        }

        const safeCallFunc = (func, ...args) => {
            if (typeof window[func] === 'function') {
                window[func](...args);
            }
        };

        const setViewMode = (width) => {
            const BREAKPOINTS = {
                DESKTOP: 900,
                TABLET: 600
            };
            const MODES = ['desktop', 'tablet', 'mobile'];
            const viewer = document.querySelector('div.iweby-viewer');
            if (viewer) {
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
            }
        };

        const initializeDOM = function() {
            const defaultLang = document.documentElement.lang;
            const htmlLang = (defaultLang ? defaultLang.toLowerCase().replace('-', '_') : 'en');
            if (thisInstance.isValue(htmlLang) && thisInstance.isValue(thisInstance.language[htmlLang])) {
                thisInstance.currentLangCode = htmlLang;
            }

            if (!thisInstance.md5 && typeof iMD5 !== 'undefined') {
                thisInstance.md5 = new iMD5();
            }

            const metaToken = document.querySelector('meta[name="csrf-token"]');
            const csrfTokenContent = metaToken ? metaToken.content : '';
            if (thisInstance.isValue(csrfTokenContent)) {
                // This deterministic MD5-derived value is a legacy protocol
                // compatibility token, not cryptographic proof. The server must
                // validate the original CSRF secret independently.
                const hostname = (location.hostname || '/');
                thisInstance.csrfToken = thisInstance.md5.hash(
                    thisInstance.md5.hash('iweby@' + hostname) + '@' + csrfTokenContent
                );
            }

            thisInstance.initBody();
            thisInstance.initComponent();

            const viewerEl = document.querySelector('div.iweby-viewer');
            thisInstance.viewerWidth = viewerEl ? (parseInt(viewerEl.offsetWidth, 10) || 0) : 0;

            setTimeout(function() {
                document.body.style.setProperty('--iscrollbar-width', (window.innerWidth - thisInstance.viewerWidth + 'px'));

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

                thisInstance.copyright();
            }, 100);
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initializeDOM, { once: true });
        } else {
            initializeDOM();
        }

        const initializeLoad = function() {
            setTimeout(function() {
                safeCallFunc('iwebyCommonLayoutEnd', thisInstance.viewerWidth);
                safeCallFunc('iwebyLayoutEnd', thisInstance.viewerWidth);
                safeCallFunc('iwebyChildLayoutEnd', thisInstance.viewerWidth);
                safeCallFunc('iwebyExtraLayoutEnd', thisInstance.viewerWidth);

                safeCallFunc('iwebyCommonFuncEnd');
                safeCallFunc('iwebyFuncEnd');
                safeCallFunc('iwebyChildFuncEnd');
                safeCallFunc('iwebyExtraFuncEnd');
            }, 100);
        };
        if (document.readyState === 'complete') initializeLoad();
        else window.addEventListener('load', initializeLoad, { once: true });

        window.addEventListener('resize', function() {
            clearTimeout(thisInstance.resizeTimer);
            thisInstance.resizeTimer = setTimeout(() => {
                const viewerEl = document.querySelector('div.iweby-viewer');
                const newWidth = viewerEl ? (parseInt(viewerEl.offsetWidth, 10) || 0) : 0;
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

        window.addEventListener('scroll', function() {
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
     * Creates the shared `.iweby-viewer` wrapper and installs delegated handlers.
     *
     * Delegated handlers are used so dynamically-created controls (for example,
     * AJAX dialogs) receive the same behaviors without binding each element.
     * This method should normally be reached through init(), not called repeatedly
     * by application code.
     *
     * @returns {void}
     */
    initBody() {
        const thisInstance = this;

        document.body.classList.add('iweby');

        const fontSizeClasses = ['small-font', 'middle-font', 'large-font'];
        const fontButtons = document.querySelectorAll('a.font-switch');

        const wrapper = document.createElement('div');
        wrapper.classList.add('iweby-viewer');
        const bodyChildren = Array.from(document.body.childNodes);
        bodyChildren.forEach(function(node) {
            if (node.nodeType === Node.ELEMENT_NODE) {
                if (!['SCRIPT', 'NOSCRIPT', 'STYLE'].includes(node.tagName.toUpperCase())) {
                    wrapper.appendChild(node);
                }
            } else if (node.nodeType === Node.COMMENT_NODE) {
                wrapper.appendChild(node);
            } else if (node.nodeType === Node.TEXT_NODE) {

                if (node.textContent.trim() !== '') {
                    wrapper.appendChild(node);
                }
            }
        });
        if (wrapper.childNodes.length > 0) {
            document.body.prepend(wrapper);
        }

        document.addEventListener('click', function(e) {
            const target = e.target instanceof Element ? e.target : e.target && e.target.parentElement;
            if (!target) return;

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
                        if (!ac) return;
                        const fillID = ac.querySelector('input.fill-id');
                        const fillText = ac.querySelector('input.fill-text');
                        const fillReset = ac.querySelector('a.fill-reset');
                        fillID.value = '';
                        fillText.value = '';
                        fillText.readOnly = false;
                        if (fillReset) fillReset.remove();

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
                        if (['small', 'middle', 'large'].includes(newFontSize)) {
                            thisInstance.setCookie('iweb_font_size', newFontSize);
                            document.documentElement.classList.remove(...fontSizeClasses);
                            document.documentElement.classList.add(newFontSize + '-font');
                            fontButtons.forEach(function(el) {
                                el.classList.toggle('current',
                                    thisInstance.isMatch(el.getAttribute('data-size'), newFontSize));
                            });
                        }
                    }

                    else if (target.closest('a.control-stretch') && target.closest('div.widget.expand')) {
                        const expand = target.closest('div.widget.expand');
                        expand.classList.toggle('show');
                    }
                }
            }

            if (target.closest('button.switch-pwd-type')) {
                const inputWrap = target.closest('div.iweby-input');
                const InputPwd = inputWrap.querySelector('input');
                const ShowIconPwd = inputWrap.querySelector('i.show');
                const HideIconPwd = inputWrap.querySelector('i.hide');
                if (thisInstance.isMatch(InputPwd.type, 'password')) {
                    InputPwd.type = 'text';
                    ShowIconPwd.style.display = 'block';
                    HideIconPwd.style.display = 'none';
                } else {
                    InputPwd.type = 'password';
                    ShowIconPwd.style.display = 'none';
                    HideIconPwd.style.display = 'block';
                }
            }

            if (!target.closest('div.iweby-input-autocomplete')) {
                document.querySelectorAll('div.iweby-input-autocomplete ul.fill-options').forEach(function(el) {
                    el.remove();
                });
            }

            if (!target.closest('div.iweby-select')) {
                document.querySelectorAll('div.iweby-select').forEach(function(el) {
                    el.classList.remove('show');
                });
            } else {
                const virtualOptions = target.closest('div.iweby-select')
                    .querySelector('div.virtual > div.options > ul');
                if (thisInstance.isValue(virtualOptions)) {
                    if (target.closest('a.result')) {
                        target.closest('div.iweby-select').classList.toggle('show');
                    }

                    document.querySelectorAll('div.iweby-select').forEach(function(otherSelector) {
                        const otherOptions = otherSelector.querySelector('div.virtual > div.options > ul');
                        if (otherOptions) {
                            if (!thisInstance.isMatch(
                                otherOptions.getAttribute('data-index'),
                                virtualOptions.getAttribute('data-index')
                            )) {
                                otherSelector.classList.remove('show');
                            }
                        }
                    });

                    if (target.closest('a') && target.closest('li.node')) {
                        const selectWrap = target.closest('div.iweby-select');
                        const isMultiple = selectWrap.classList.contains('iweby-select-multiple');
                        const selectElement = selectWrap.querySelector('div.real > select');
                        let selectedOptions = [];

                        if (isMultiple) {
                            selectElement.querySelectorAll('option').forEach(function(optionGroup) {
                                if (optionGroup.children.length > 0) {
                                    Array.from(optionGroup.children).forEach(function(option) {
                                        if (option.selected) {
                                            selectedOptions.push(option.value.toString());
                                        }
                                    });
                                } else if (optionGroup.selected) {
                                    selectedOptions.push(optionGroup.value.toString());
                                }
                            });

                            const anchor = target.closest('a');
                            const selectedValue = (anchor && anchor.getAttribute('data-value') || '').toString();
                            if (!selectedOptions.includes(selectedValue)) {
                                selectedOptions.push(selectedValue);
                            } else {
                                selectedOptions = selectedOptions.filter(v => v !== selectedValue);
                            }

                            selectElement.querySelectorAll('option').forEach(function(option) {
                                option.selected = selectedOptions.includes(option.value.toString());
                            });
                            selectElement.dispatchEvent(new Event('change', { bubbles: true }));
                        } else {
                            selectWrap.classList.remove('show');
                            const anchor = target.closest('a');
                            selectElement.value = (anchor && anchor.getAttribute('data-value')) || '';
                            selectElement.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                    }
                } else {
                    document.querySelectorAll('div.iweby-select').forEach(function(el) {
                        el.classList.remove('show');
                    });
                }
            }
        });

        document.addEventListener('input', function(e) {
            const target = e.target instanceof Element ? e.target : e.target && e.target.parentElement;
            if (!target) return;

            if (target.closest('div.iweby-input')) {
                target.closest('div.iweby-input').classList.remove('error');
                const oriSmallTips = target.closest('div.iweby-input').querySelector('small.tips');
                if (oriSmallTips) oriSmallTips.remove();
            }

            if (target.closest('div.iweby-input-color')) {
                if (thisInstance.isMatch(target.type, 'color')) {
                    const inputColorCode = target.closest('div.iweby-input-color').querySelector('input[type="text"]');
                    if (/^#[0-9A-F]{6}$/i.test(target.value)) {
                        inputColorCode.value = target.value;
                    }
                } else {
                    const input = target.closest('div.iweby-input-color').querySelector('input[type="color"]');
                    if (!target.value.startsWith('#')) {
                        target.value = '#' + target.value;
                    }
                    if (/^#[0-9A-F]{6}$/i.test(target.value)) {
                        input.value = target.value;
                    }
                }
            }

            else if (target.closest('div.iweby-input-autocomplete') && target.closest('input.fill-text')) {
                const ac = target.closest('div.iweby-input-autocomplete');
                if (!ac) return;
                const timerKey = target;
                clearTimeout(thisInstance.autocompleteTimers.get(timerKey));
                thisInstance.autocompleteTimers.set(timerKey, setTimeout(() => {
                    if (!ac.isConnected || !target.isConnected) return;
                    ac.classList.remove('error');
                    const oriSmallTips = ac.querySelector('small.tips');
                    if (oriSmallTips) oriSmallTips.remove();
                    const oriFillOptions = ac.querySelector('ul.fill-options');
                    if (oriFillOptions) oriFillOptions.remove();

                    let extraPayload = {};
                    for (let i = 1; i <= 5; i++) {
                        const param = ac.querySelector('input.fill-id').getAttribute('data-param' + i);
                        if (thisInstance.isValue(param)) {
                            const [key, value] = param.split(':');
                            extraPayload[key] = value;
                        }
                    }

                    const keywords = target.value;
                    const url = ac.querySelector('input.fill-id').getAttribute('data-url');
                    const requestData = {
                        url: url,
                        payload: Object.assign({ keywords: keywords }, extraPayload),
                        showBusy: false,
                        multiThread: true
                    };

                    if (thisInstance.isValue(keywords)) {
                        thisInstance.doRequest(requestData, function(responseData) {

                            if (!ac.isConnected || target.value !== keywords) return;
                            if (thisInstance.isValue(responseData)) {
                                responseData = Object.values(responseData);
                                const fillOptions = document.createElement('ul');
                                fillOptions.classList.add('fill-options');
                                responseData.forEach(function(value) {
                                    const li = document.createElement('li');
                                    const a = document.createElement('a');
                                    a.setAttribute('data-id', value.id);
                                    a.setAttribute('data-value',
                                        thisInstance.isValue(value.value) ? value.value : value.name);
                                    a.textContent = value.name;
                                    a.addEventListener('click', thisInstance.deBounce(function(e1) {
                                        const clicked = e1.target.closest('a');
                                        const acInner = clicked.closest('div.iweby-input-autocomplete');
                                        const orifillReset = acInner.querySelector('a.fill-reset');
                                        if (orifillReset) orifillReset.remove();

                                        const fillID = acInner.querySelector('input.fill-id');
                                        const fillText = acInner.querySelector('input.fill-text');
                                        fillID.value = (clicked.getAttribute('data-id') || '');
                                        fillText.value = (clicked.getAttribute('data-value') || '');
                                        fillText.readOnly = true;

                                        const fillReset = document.createElement('a');
                                        fillReset.classList.add('fill-reset');
                                        const fillResetIcon = document.createElement('i');
                                        fillResetIcon.classList.add('fa', 'fa-times');
                                        fillResetIcon.style.color = '#d73d32';
                                        fillReset.appendChild(fillResetIcon);
                                        acInner.appendChild(fillReset);

                                        acInner.classList.remove('error');
                                        const oriTips = acInner.querySelector('small.tips');
                                        if (oriTips) oriTips.remove();
                                        const oriOpts = acInner.querySelector('ul.fill-options');
                                        if (oriOpts) oriOpts.remove();

                                        const selectCallBack = fillID.getAttribute('data-sfunc');
                                        if (typeof window[selectCallBack] === 'function') {
                                            window[selectCallBack](fillID.value, fillID);
                                        }
                                    }));

                                    li.appendChild(a);
                                    fillOptions.appendChild(li);
                                });
                                ac.appendChild(fillOptions);
                            } else {
                                const fillOptions = document.createElement('ul');
                                fillOptions.classList.add('fill-options');
                                const li = document.createElement('li');
                                li.classList.add('empty');
                                li.textContent = thisInstance.language[thisInstance.currentLangCode]['noRecordFound'];
                                fillOptions.appendChild(li);
                                ac.appendChild(fillOptions);
                            }
                        });
                    }
                }, 1000));
            }

            else if (target.closest('div.iweby-select') && target.closest('li.filter')) {
                const fkw = target.value;
                const selectWrap = target.closest('div.iweby-select');
                if (thisInstance.isValue(fkw)) {
                    selectWrap.querySelectorAll('div.virtual > div.options ul > li.node > a').forEach(function(anchor) {
                        const textContent = anchor.textContent || anchor.innerText;
                        if (textContent.toLowerCase().indexOf(fkw.toLowerCase()) > -1) {
                            anchor.parentElement.classList.remove('hide');
                            const parentNode = anchor.closest('li.node-parent');
                            if (parentNode) parentNode.classList.remove('hide');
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

        document.addEventListener('change', function(e) {
            const target = e.target instanceof Element ? e.target : e.target && e.target.parentElement;
            if (!target) return;

            if (target.closest('div.iweby-select')) {
                let selectedOptions = [];
                let selectedOptionLabel = '';

                const selectWrap = target.closest('div.iweby-select');
                selectWrap.classList.remove('error');
                const oriSmallTips = selectWrap.querySelector('small.tips');
                if (oriSmallTips) oriSmallTips.remove();

                Array.from(target.querySelectorAll('option')).forEach(function(option) {
                    if (option.children.length > 0) {
                        Array.from(option.children).forEach(function(childOption) {
                            if (childOption.selected) selectedOptions.push(childOption.value.toString());
                        });
                    } else if (option.selected) {
                        selectedOptions.push(option.value.toString());
                    }
                });

                if (selectWrap.querySelectorAll('div.virtual > div.options ul > li > a').length > 0) {
                    selectWrap.querySelectorAll('div.virtual > div.options ul > li > a').forEach(function(anchor) {
                        const optionValue = anchor.getAttribute('data-value');
                        if (thisInstance.isValue(optionValue)) {
                            if (selectedOptions.indexOf(optionValue) !== -1) {
                                anchor.parentElement.classList.add('node-selected');
                                if (thisInstance.isValue(selectedOptionLabel)) selectedOptionLabel += ', ';
                                selectedOptionLabel += anchor.textContent;
                            } else {
                                anchor.parentElement.classList.remove('node-selected');
                            }
                        }
                    });

                    if (!thisInstance.isValue(selectedOptionLabel)) {
                        selectedOptionLabel = thisInstance.isValue(target.getAttribute('data-default'))
                            ? target.getAttribute('data-default')
                            : thisInstance.language[thisInstance.currentLangCode]['pleaseSelect'];
                    }

                    selectWrap.querySelector('div.virtual > a.result').textContent = selectedOptionLabel;
                }
            }

            else if (target.closest('div.iweby-input-file') && !target.closest('div.iweby-files-dropzone')) {
                const wrapper = target.closest('div.iweby-input-file');
                renderFilePreview(wrapper);
            }

            else if (target.closest('div.iweby-checkbox')) {
                // Match only controls in the same form. Checkbox names can repeat
                // on unrelated forms, and names must not be interpolated into selectors.
                const controlScope = target.form || document;
                const relatedObject = Array.from(controlScope.querySelectorAll('input[type="checkbox"]'))
                    .filter(checkbox => checkbox.name === target.name);
                relatedObject.forEach(function(relatedCheckbox) {
                    const cbWrap = relatedCheckbox.closest('div.iweby-checkbox');
                    if (!cbWrap) return;
                    cbWrap.classList.toggle('checked', relatedCheckbox.checked);
                    cbWrap.classList.remove('error');
                });
                if (target.closest('div.iweby-checkbox-set')) {
                    const oriSmallTips = target.closest('div.iweby-checkbox-set').querySelector('small.tips');
                    if (oriSmallTips) oriSmallTips.remove();
                }
            }

            else if (target.closest('div.iweby-radio')) {
                const selectedValue = target.value;
                // Native radio groups are scoped to their owning form (or the
                // document for controls without a form). Mirror that same rule.
                const controlScope = target.form || document;
                const relatedObject = Array.from(controlScope.querySelectorAll('input[type="radio"]'))
                    .filter(radio => radio.name === target.name);
                relatedObject.forEach(function(relatedRadio) {
                    const rbWrap = relatedRadio.closest('div.iweby-radio');
                    if (!rbWrap) return;
                    if (thisInstance.isMatch(relatedRadio.value, selectedValue)) {
                        relatedRadio.checked = true;
                        rbWrap.classList.add('checked');
                    } else {
                        relatedRadio.checked = false;
                        rbWrap.classList.remove('checked');
                    }
                    rbWrap.classList.remove('error');
                });
                if (target.closest('div.iweby-radio-set')) {
                    const oriSmallTips = target.closest('div.iweby-radio-set').querySelector('small.tips');
                    if (oriSmallTips) oriSmallTips.remove();
                }
            }
        });

        const defaultFontSize = thisInstance.getCookie('iweb_font_size');
        // Treat persisted preferences as untrusted input just like click-handler data.
        // Only the three CSS classes shipped with this library are valid font sizes.
        if (['small', 'middle', 'large'].includes(defaultFontSize)) {
            document.documentElement.classList.remove(...fontSizeClasses);
            document.documentElement.classList.add(defaultFontSize + '-font');
            fontButtons.forEach(function(btn) {
                btn.classList.toggle('current',
                    thisInstance.isMatch(btn.getAttribute('data-size'), defaultFontSize));
            });
        }

        function renderFilePreview(wrapper) {
            const inputEl = wrapper.querySelector('input[type="file"]');
            if (!inputEl) return;

            const oldPreview = wrapper.querySelector('div.preview');
            if (oldPreview) oldPreview.remove();

            const files = Array.from(inputEl.files || []);
            if (files.length === 0) return;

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
     * Enhances the controls currently present in the document.
     *
     * The method wraps inputs/selects/checkboxes/radios, prepares responsive
     * media and tables, and binds AJAX form behavior. It is also called after a
     * dialog is mounted, so each enhancement should be idempotent.
     *
     * @returns {void}
     */
    initComponent() {
        const thisInstance = this;

        thisInstance.inputBox();
        thisInstance.selectBox();
        thisInstance.checkBox();
        thisInstance.radioBox();

        setTimeout(function() {
            thisInstance.iframe();
            thisInstance.video();
            thisInstance.responsive();
        }, 500);

        const uls = document.querySelectorAll('ul.iweby-flex');
        if (uls.length > 0) {
            uls.forEach(ul => {
                const gap = ul.dataset.gap;
                if (thisInstance.isNumber(gap)) {
                    if (!ul.classList.contains('inited')) {
                        ul.style.gap = Math.max(0, parseInt(gap, 10)) + 'px';
                        ul.removeAttribute('data-gap');
                        ul.classList.add('inited');
                    }
                }
            });
        }

        const editors = document.querySelectorAll('div.iweby-editor');
        if (editors.length > 0) {
            editors.forEach(editor => {
                if (!editor.classList.contains('inited')) {
                    const clearBefore = document.createElement('div');
                    clearBefore.className = 'clearboth';
                    editor.insertAdjacentElement('afterbegin', clearBefore);

                    const clearAfter = document.createElement('div');
                    clearAfter.className = 'clearboth';
                    editor.insertAdjacentElement('beforeend', clearAfter);

                    editor.classList.add('inited');
                }
            });
        }

        const rtable = document.querySelectorAll('table.iweby-table');
        if (rtable.length > 0) {
            rtable.forEach(function(table) {
                table.querySelectorAll('th, td').forEach(cell => {
                    // initComponent() can run more than once (for example after
                    // an AJAX dialog is opened). Mark each cell to prevent nested wrappers.
                    if (cell.querySelector(':scope > div.iweby-table-cell-content')) return;
                    const wrapper = document.createElement('div');
                    wrapper.className = 'iweby-table-cell-content';
                    while (cell.firstChild) {
                        wrapper.appendChild(cell.firstChild);
                    }
                    cell.appendChild(wrapper);
                });
            });
        }

        thisInstance.initForm();
    }

    /**
     * Enhances text-like inputs and textareas with common wrappers and widgets.
     * Password fields receive a visibility toggle; color fields receive a hex
     * text companion; inputs with data-autocomplete become hidden-ID/text pairs.
     * Date/time input enhancements are delegated to iDatePicker/iTimePicker.
     *
     * @param {NodeList|Array<Element>} inputObject - Inputs to enhance. Omit to scan the document.
     * @param {Function} callBack - Optional callback after enhancement.
     */
    inputBox(inputObject, callBack) {
        const thisInstance = this;

        if (!thisInstance.isValue(inputObject)) {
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
            inputObject = document.querySelectorAll(defaultInput.join(', '));
        } else if (typeof inputObject === 'string') {
            inputObject = document.querySelectorAll(inputObject);
        } else if (typeof Element !== 'undefined' && inputObject instanceof Element) {
            inputObject = [inputObject];
        } else if (inputObject && typeof inputObject.length === 'number') {
            inputObject = Array.from(inputObject);
        } else {
            inputObject = [];
        }

        if (inputObject.length > 0) {
            inputObject.forEach(function(input) {
                if (!input.closest('div.iweby-input')) {
                    const inputType = input.type;
                    const isAutocomplete = (
                        thisInstance.isMatch(input.getAttribute('data-autocomplete'), 1) ||
                        thisInstance.isMatch(input.getAttribute('data-autocomplete'), true)
                    );
                    const wrapperDiv = document.createElement('div');
                    wrapperDiv.classList.add('iweby-input');
                    wrapperDiv.classList.add(
                        isAutocomplete
                            ? 'iweby-input-autocomplete'
                            : 'iweby-input-' + (thisInstance.isValue(input.type) ? input.type : 'text')
                    );
                    input.parentNode.insertBefore(wrapperDiv, input);
                    wrapperDiv.appendChild(input);

                    if (!isAutocomplete) {
                        if (thisInstance.isMatch(inputType, 'password')) {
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
                        const validationArray = thisInstance.isValue(input.getAttribute('data-validation'))
                            ? input.getAttribute('data-validation').toString().split('|')
                            : [];
                        const canNew = thisInstance.isMatch(input.getAttribute('data-cannew'), 1);

                        const fillText = document.createElement('input');
                        fillText.type = 'text';
                        if (canNew) {
                            fillText.name = input.name.toString().replace(/(\w+)(\[\])?$/, '$1_txt$2');
                            // Migrate the complete validation rules, rather than just taking the 'required' constraint
                            if (validationArray.length > 0) {
                                fillText.setAttribute('data-validation', validationArray.join('|'));
                            }
                            const dataRegex = input.getAttribute('data-regex');
                            if (dataRegex) fillText.setAttribute('data-regex', dataRegex);
                            const dataError = input.getAttribute('data-error');
                            if (dataError) fillText.setAttribute('data-error', dataError);
                        }

                        fillText.placeholder = (input.getAttribute('data-placeHolder') || '');
                        fillText.classList.add('fill-text');
                        fillText.style.display = 'block';
                        fillText.style.width = '100%';
                        fillText.autocomplete = 'off';
                        wrapperDiv.appendChild(fillText);

                        const defaultText = input.getAttribute('data-default');
                        input.removeAttribute('data-default');
                        if (thisInstance.isValue(defaultText)) {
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

                    input.style.display = thisInstance.isMatch(inputType, 'color') ? 'inline-block' : 'block';
                    input.style.width = thisInstance.isMatch(inputType, 'color') ? '36px' : '100%';
                    input.autocomplete = 'off';
                }
            });
        }

        if (!thisInstance.isValue(thisInstance.datePicker)) {
            thisInstance.datePicker = new iDatePicker(thisInstance.currentLangCode);
        }
        thisInstance.datePicker.render('input[type="date"]');

        if (!thisInstance.isValue(thisInstance.timePicker)) {
            thisInstance.timePicker = new iTimePicker();
        }
        thisInstance.timePicker.render('input[type="time"]');

        if (typeof callBack === 'function') callBack();
    }

    /**
     * Wraps native select elements. With data-virtual, the native select is
     * visually replaced by a keyboard-independent custom list; data-filter
     * adds a text filter and multiple selects synchronize their selected values.
     *
     * @param {NodeList|Array<Element>} selectObject - Selects to enhance. Omit to scan the document.
     * @param {Function} callBack - Optional callback after enhancement.
     */
    selectBox(selectObject, callBack) {
        const thisInstance = this;

        if (!thisInstance.isValue(selectObject)) {
            selectObject = document.querySelectorAll('select');
        } else if (typeof selectObject === 'string') {
            selectObject = document.querySelectorAll(selectObject);
        } else if (typeof Element !== 'undefined' && selectObject instanceof Element) {
            selectObject = [selectObject];
        } else if (selectObject && typeof selectObject.length === 'number') {
            selectObject = Array.from(selectObject);
        } else {
            selectObject = [];
        }

        if (selectObject.length > 0) {
            selectObject.forEach(function(select, selectIndex) {
                if (!select.closest('div.iweby-select')) {
                    const isMultiple = (
                        thisInstance.isMatch(select.multiple, 1) ||
                        thisInstance.isMatch(select.multiple, true)
                    );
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
                        const wrapperDiv = document.createElement('div');
                        wrapperDiv.classList.add('iweby-select');
                        if (isMultiple) wrapperDiv.classList.add('iweby-select-multiple');

                        const realDiv = document.createElement('div');
                        realDiv.classList.add('real', 'hidden');

                        select.parentNode.insertBefore(realDiv, select);
                        realDiv.appendChild(select);

                        realDiv.parentNode.insertBefore(wrapperDiv, realDiv);
                        wrapperDiv.appendChild(realDiv);

                        let virtualSelect = '';
                        const virtualDiv = document.createElement('div');
                        virtualDiv.classList.add('virtual');

                        const resultLink = document.createElement('a');
                        resultLink.classList.add('result');
                        resultLink.textContent = virtualSelect;
                        virtualDiv.appendChild(resultLink);

                        const optionsDiv = document.createElement('div');
                        optionsDiv.classList.add('options');
                        if (isPositionTop) optionsDiv.classList.add('top');
                        const optionsList = document.createElement('ul');
                        optionsList.setAttribute('data-index', 'iss' + selectIndex);

                        if (isFilter) {
                            const filterLi = document.createElement('li');
                            filterLi.classList.add('filter');
                            const placeHolderText = (select.getAttribute('data-placeHolder') || '');
                            const filterInput = document.createElement('input');
                            filterInput.id = 'fkw_' + selectIndex;
                            filterInput.type = 'text';
                            filterInput.placeholder = placeHolderText.trim();
                            filterLi.appendChild(filterInput);
                            optionsList.appendChild(filterLi);
                        }

                        if (select.children.length > 0) {
                            Array.from(select.children).forEach(function(optionGroup) {
                                if (optionGroup.children.length > 0) {
                                    const parentLi = document.createElement('li');
                                    parentLi.classList.add('node', 'node-parent');
                                    const parentLink = document.createElement('a');
                                    parentLink.textContent = optionGroup.getAttribute('label');
                                    parentLi.appendChild(parentLink);

                                    const childUl = document.createElement('ul');
                                    Array.from(optionGroup.children).forEach(function(option) {
                                        if (option.hasAttribute('value') || option.value !== '') {
                                            const childLi = document.createElement('li');
                                            childLi.classList.add('node');
                                            if (option.selected) {
                                                childLi.classList.add('node-selected');
                                                childLi.setAttribute('data-ori', 'selected');
                                                virtualSelect += (virtualSelect ? ', ' : '') + option.textContent;
                                            }
                                            const childLink = document.createElement('a');
                                            childLink.setAttribute('data-value', option.value);
                                            childLink.textContent = option.textContent;
                                            childLi.appendChild(childLink);
                                            childUl.appendChild(childLi);
                                        }
                                    });
                                    parentLi.appendChild(childUl);
                                    optionsList.appendChild(parentLi);
                                } else {
                                    const singleLi = document.createElement('li');
                                    singleLi.classList.add('node');
                                    const singleLink = document.createElement('a');
                                    singleLink.setAttribute('data-value', optionGroup.value);
                                    singleLink.textContent = optionGroup.textContent;
                                    if (optionGroup.selected) {
                                        singleLi.classList.add('node-selected');
                                        singleLi.setAttribute('data-ori', 'selected');
                                        virtualSelect += (virtualSelect ? ', ' : '') + optionGroup.textContent;
                                    }
                                    singleLi.appendChild(singleLink);
                                    optionsList.appendChild(singleLi);
                                }
                            });
                        }

                        if (!thisInstance.isValue(virtualSelect)) {
                            virtualSelect = thisInstance.isValue(select.getAttribute('data-default'))
                                ? select.getAttribute('data-default')
                                : thisInstance.language[thisInstance.currentLangCode]['pleaseSelect'];
                        }
                        resultLink.textContent = virtualSelect;

                        optionsDiv.appendChild(optionsList);
                        virtualDiv.appendChild(optionsDiv);
                        wrapperDiv.appendChild(virtualDiv);
                    } else {
                        const wrapperDiv = document.createElement('div');
                        wrapperDiv.classList.add('iweby-select');
                        const realDiv = document.createElement('div');
                        realDiv.classList.add('real');

                        select.parentNode.insertBefore(realDiv, select);
                        realDiv.appendChild(select);

                        realDiv.parentNode.insertBefore(wrapperDiv, realDiv);
                        wrapperDiv.appendChild(realDiv);
                    }

                    select.removeAttribute('data-virtual');
                    select.removeAttribute('data-filter');
                }
            });
        }

        if (typeof callBack === 'function') callBack();
    }

    /**
     * Adds a wrapper around each checkbox and synchronizes its visual checked state.
     * The original input remains in the DOM and retains its name/value for forms.
     * @param {NodeList|Array<Element>} checkboxObject - Checkboxes to enhance; omitted means all checkboxes.
     * @param {Function} callBack - Optional callback after enhancement.
     */
    checkBox(checkboxObject, callBack) {
        const thisInstance = this;

        if (!thisInstance.isValue(checkboxObject)) {
            checkboxObject = document.querySelectorAll('input[type="checkbox"]');
        } else if (typeof checkboxObject === 'string') {
            checkboxObject = document.querySelectorAll(checkboxObject);
        } else if (typeof Element !== 'undefined' && checkboxObject instanceof Element) {
            checkboxObject = [checkboxObject];
        } else if (checkboxObject && typeof checkboxObject.length === 'number') {
            checkboxObject = Array.from(checkboxObject);
        } else {
            checkboxObject = [];
        }

        if (checkboxObject.length > 0) {
            checkboxObject.forEach(function(checkbox) {
                if (!checkbox.closest('div.iweby-checkbox')) {
                    const findCheckboxLabel = checkbox.nextElementSibling;
                    const wrapperDiv = document.createElement('div');
                    wrapperDiv.classList.add('iweby-checkbox');
                    if (checkbox.checked) wrapperDiv.classList.add('checked');

                    checkbox.parentNode.insertBefore(wrapperDiv, checkbox);
                    wrapperDiv.appendChild(checkbox);
                    if (findCheckboxLabel && thisInstance.isMatch(findCheckboxLabel.tagName, 'label')) {
                        findCheckboxLabel.parentNode.insertBefore(wrapperDiv, findCheckboxLabel);
                        wrapperDiv.appendChild(findCheckboxLabel);
                    }
                }
            });
        }

        if (typeof callBack === 'function') callBack();
    }

    /**
     * Sets the checked state of checkbox controls.
     * @param {*} checkboxObject - CheckboxObject value.
     * @param {*} isChecked - IsChecked value.
     * @param {*} callBack - CallBack value.
     */
    setCheckBox(checkboxObject, isChecked = false, callBack) {
        const thisInstance = this;

        if (thisInstance.isValue(checkboxObject)) {
            const checkboxes = (typeof Element !== 'undefined' && checkboxObject instanceof Element)
                ? [checkboxObject]
                : Array.from(checkboxObject || []);
            checkboxes.forEach(checkbox => {
                checkbox.checked = Boolean(isChecked);
                if (checkbox.parentElement) {
                    checkbox.parentElement.classList.toggle('checked', checkbox.checked);
                }
            });
        }

        if (typeof callBack === 'function') callBack();
    }

    /**
     * Adds a wrapper around each radio input and reflects its checked state.
     * Native radio grouping remains controlled by the input's `name` attribute.
     * @param {NodeList|Array<Element>} radioObject - Radios to enhance; omitted means all radios.
     * @param {Function} callBack - Optional callback after enhancement.
     */
    radioBox(radioObject, callBack) {
        const thisInstance = this;

        if (!thisInstance.isValue(radioObject)) {
            radioObject = document.querySelectorAll('input[type="radio"]');
        } else if (typeof radioObject === 'string') {
            radioObject = document.querySelectorAll(radioObject);
        } else if (typeof Element !== 'undefined' && radioObject instanceof Element) {
            radioObject = [radioObject];
        } else if (radioObject && typeof radioObject.length === 'number') {
            radioObject = Array.from(radioObject);
        } else {
            radioObject = [];
        }

        if (radioObject.length > 0) {
            radioObject.forEach(function(radio) {
                if (!radio.closest('div.iweby-radio')) {
                    const findRadioLabel = radio.nextElementSibling;
                    const wrapperDiv = document.createElement('div');
                    wrapperDiv.classList.add('iweby-radio');
                    if (radio.checked) wrapperDiv.classList.add('checked');

                    radio.parentNode.insertBefore(wrapperDiv, radio);
                    wrapperDiv.appendChild(radio);
                    if (findRadioLabel && thisInstance.isMatch(findRadioLabel.tagName, 'label')) {
                        findRadioLabel.parentNode.insertBefore(wrapperDiv, findRadioLabel);
                        wrapperDiv.appendChild(findRadioLabel);
                    }
                }
            });
        }

        if (typeof callBack === 'function') callBack();
    }

    /**
     * Sets radio selection while preserving the browser's one-selected-radio rule.
     * Passing one radio with `isChecked=true` selects it and clears same-name peers
     * in the same form (or document if the radio is not inside a form). A collection
     * is updated as supplied. The original native input elements remain in place.
     * @param {Element|NodeList|Array<Element>} radioObject - Target radio input(s).
     * @param {boolean} isChecked - Whether the target(s) should be checked.
     * @param {Function} callBack - Optional callback after state changes.
     */
    setRadioBox(radioObject, isChecked = false, callBack) {
        const thisInstance = this;

        if (thisInstance.isValue(radioObject)) {
            const radios = (typeof Element !== 'undefined' && radioObject instanceof Element)
                ? [radioObject]
                : Array.from(radioObject || []);

            if (radios.length === 1 && isChecked && radios[0].type === 'radio' && radios[0].name) {
                const selected = radios[0];
                const scope = selected.form || document;
                Array.from(scope.querySelectorAll('input[type="radio"]'))
                    .filter(radio => radio.name === selected.name)
                    .forEach(radio => {
                        radio.checked = radio === selected;
                        if (radio.parentElement) {
                            radio.parentElement.classList.toggle('checked', radio.checked);
                        }
                    });
            } else {
                radios.forEach(radio => { radio.checked = Boolean(isChecked); });
                // Setting one native radio automatically unchecks its peers. Refresh
                // every represented group after all assignments so wrapper classes
                // reflect the browser's final state rather than the assignment order.
                const groups = new Map();
                radios.forEach(radio => {
                    if (radio.type === 'radio' && radio.name) {
                        const scope = radio.form || document;
                        const key = scope === document ? 'document::' + radio.name : radio.name;
                        groups.set(key, { scope, name: radio.name });
                    }
                });
                groups.forEach(group => {
                    Array.from(group.scope.querySelectorAll('input[type="radio"]'))
                        .filter(radio => radio.name === group.name)
                        .forEach(radio => {
                            if (radio.parentElement) {
                                radio.parentElement.classList.toggle('checked', radio.checked);
                            }
                        });
                });
                radios.forEach(radio => {
                    if (radio.type !== 'radio' && radio.parentElement) {
                        radio.parentElement.classList.toggle('checked', radio.checked);
                    }
                });
            }
        }

        if (typeof callBack === 'function') callBack();
    }

    /**
     * Updates required-field indicators on labels.
     */
    setLabelDot() {
        document.querySelectorAll('input[data-validation], select[data-validation], textarea[data-validation]')
            .forEach(input => {
                const validation = input.getAttribute('data-validation');
                let id = (input.id || input.name);
                if (id) {
                    if (input.classList.contains('fill-text')) {
                        id = id.replace(/_txt$/, '');
                    }
                    const label = Array.from(document.querySelectorAll('label[for]'))
                        .find(candidate => candidate.htmlFor === id) || null;
                    if (validation.includes('required')) {
                        if (label && !label.querySelector('small.required-red-dot')) {
                            const marker = document.createElement('small');
                            marker.className = 'required-red-dot';
                            marker.textContent = '*';
                            label.append(' ', marker);
                        }
                    } else if (label) {
                        const marker = label.querySelector('small.required-red-dot');
                        if (marker) {
                            const precedingSpace = marker.previousSibling;
                            if (precedingSpace && precedingSpace.nodeType === Node.TEXT_NODE) {
                                precedingSpace.textContent = precedingSpace.textContent.replace(/\s+$/, '');
                            }
                            marker.remove();
                        }
                    }
                }
            });
    }

    /**
     * Initializes an embedded editor or iframe integration.
     * @param {*} element - Element value.
     * @param {*} callBack - CallBack value.
     */
    iframe(element = 'div.iweby-editor', callBack) {
        const thisInstance = this;

        if (thisInstance.isValue(element)) {
            ['iframe', 'video', 'object', 'embed'].forEach(function(value) {
                const elements = document.querySelectorAll(element + ' ' + value);
                elements.forEach(function(e) {
                    if (!e.closest('div.iweby-responsive')) {
                        const wrapper = document.createElement('div');
                        wrapper.className = 'iweby-responsive';
                        wrapper.setAttribute('data-width', (e.getAttribute('width') || e.offsetWidth));
                        wrapper.setAttribute('data-height', (e.getAttribute('height') || e.offsetHeight));

                        e.classList.add('vframe');
                        e.parentNode.insertBefore(wrapper, e);
                        wrapper.appendChild(e);
                    }
                });
            });

            if (typeof callBack === 'function') callBack();
        }
    }

    /**
     * Initializes the custom video player controls.
     * @param {*} callBack - CallBack value.
     */
    video(callBack) {
        const thisInstance = this;

        const elements = document.querySelectorAll('video.iweby-video');
        elements.forEach(async function(e) {
            if (!e.closest('div.iweby-video')) {
                e.removeAttribute('controls');

                const included_rdiv = thisInstance.isValue(e.closest('div.iweby-responsive'));
                const wrapper = document.createElement('div');
                wrapper.className = 'iweby-video iweby-responsive';
                wrapper.setAttribute('data-width', (e.getAttribute('width') || e.offsetWidth));
                wrapper.setAttribute('data-height', (e.getAttribute('height') || e.offsetHeight));

                const sourceEl = e.querySelector('source');
                if (sourceEl &&
                    !thisInstance.isValue(sourceEl.getAttribute('src')) &&
                    thisInstance.isValue(e.getAttribute('data-source'))) {
                    try {
                        const response = await fetch(e.getAttribute('data-source'));
                        const blob = await response.blob();
                        const blobUrl = URL.createObjectURL(blob);
                        sourceEl.src = blobUrl;
                        e.load();
                        e.addEventListener('canplay', (v) => {
                            setTimeout(function() {

                                let width = parseInt(e.getAttribute('width') || e.offsetWidth, 10) || 0;
                                let height = parseInt(e.getAttribute('height') || e.offsetHeight, 10) || 0;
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
                            }, 500);
                        });
                    } catch (err) {
                        console.log('Failed to load video from ' + e.getAttribute('data-source'), err);
                    }
                }
                e.removeAttribute('data-source');
                e.classList.remove('vframe');
                e.addEventListener('contextmenu', function(v) {
                    v.preventDefault();
                });
                e.addEventListener('loadedmetadata', (v) => {
                    const durationEl = v.target.closest('div.iweby-video').querySelector('span.v-duration');
                    if (durationEl) {
                        durationEl.textContent = thisInstance.formatTime(0) + ' / ' + thisInstance.formatTime(e.duration);
                    }
                });
                e.addEventListener('timeupdate', (v) => {
                    if (e.duration > 0) {
                        const durEl = v.target.closest('div.iweby-video').querySelector('span.v-duration');
                        if (durEl) {
                            durEl.textContent = thisInstance.formatTime(e.currentTime) + ' / ' + thisInstance.formatTime(e.duration);
                        }
                        const progEl = v.target.closest('div.iweby-video').querySelector('input.v-progress-bar');
                        if (progEl) {
                            progEl.value = (e.currentTime / e.duration) * 100;
                        }
                        if (e.duration > 0 && e.currentTime >= e.duration - 0.1) {
                            const playEl = v.target.closest('div.iweby-video').querySelector('button.v-play-btn');
                            if (playEl) {
                                playEl.innerHTML = '<svg viewBox="0 0 20 20" fill="#ffffff" stroke="#ffffff"><path d="M2.067,0.043C2.21-0.028,2.372-0.008,2.493,0.085l13.312,8.503c0.094,0.078,0.154,0.191,0.154,0.313 c0,0.12-0.061,0.237-0.154,0.314L2.492,17.717c-0.07,0.057-0.162,0.087-0.25,0.087l-0.176-0.04 c-0.136-0.065-0.222-0.207-0.222-0.361V0.402C1.844,0.25,1.93,0.107,2.067,0.043z"></path></svg>';
                            }
                        }
                    }
                });

                if (!included_rdiv) {
                    e.parentNode.insertBefore(wrapper, e);
                    wrapper.appendChild(e);
                } else {
                    e.closest('div.iweby-responsive').classList.add('iweby-video');
                }

                const controls = document.createElement('div');
                controls.className = 'controls';

                const playDiv = document.createElement('div');
                const playBtn = document.createElement('button');
                playBtn.type = 'button';
                playBtn.setAttribute('aria-label', 'Play or pause video');
                playBtn.className = 'v-play-btn';
                playBtn.innerHTML = '<svg viewBox="0 0 20 20" fill="#ffffff" stroke="#ffffff"><path d="M2.067,0.043C2.21-0.028,2.372-0.008,2.493,0.085l13.312,8.503c0.094,0.078,0.154,0.191,0.154,0.313 c0,0.12-0.061,0.237-0.154,0.314L2.492,17.717c-0.07,0.057-0.162,0.087-0.25,0.087l-0.176-0.04 c-0.136-0.065-0.222-0.207-0.222-0.361V0.402C1.844,0.25,1.93,0.107,2.067,0.043z"></path></svg>';
                playBtn.addEventListener('click', function(e) {
                    const target = e.target;
                    target.closest('div.iweby-video').querySelector('div.volume').classList.remove('show');
                    const video = target.closest('div.iweby-video').querySelector('video');
                    if (video.paused) {
                        video.play();
                        target.closest('div.iweby-video').querySelector('button.v-play-btn').innerHTML =
                            '<svg viewBox="0 0 26 24" fill="#ffffff" stroke="#ffffff"><path fill-rule="evenodd" clip-rule="evenodd" d="M5.163 3.819C5 4.139 5 4.559 5 5.4v13.2c0 .84 0 1.26.163 1.581a1.5 1.5 0 0 0 .656.655c.32.164.74.164 1.581.164h.2c.84 0 1.26 0 1.581-.163a1.5 1.5 0 0 0 .656-.656c.163-.32.163-.74.163-1.581V5.4c0-.84 0-1.26-.163-1.581a1.5 1.5 0 0 0-.656-.656C8.861 3 8.441 3 7.6 3h-.2c-.84 0-1.26 0-1.581.163a1.5 1.5 0 0 0-.656.656zm9 0C14 4.139 14 4.559 14 5.4v13.2c0 .84 0 1.26.164 1.581a1.5 1.5 0 0 0 .655.655c.32.164.74.164 1.581.164h.2c.84 0 1.26 0 1.581-.163a1.5 1.5 0 0 0 .655-.656c.164-.32.164-.74.164-1.581V5.4c0-.84 0-1.26-.163-1.581a1.5 1.5 0 0 0-.656-.656C17.861 3 17.441 3 16.6 3h-.2c-.84 0-1.26 0-1.581.163a1.5 1.5 0 0 0-.655.656z" fill="#ffffff"></path></svg>';
                    } else {
                        video.pause();
                        target.closest('div.iweby-video').querySelector('button.v-play-btn').innerHTML =
                            '<svg viewBox="0 0 20 20" fill="#ffffff" stroke="#ffffff"><path d="M2.067,0.043C2.21-0.028,2.372-0.008,2.493,0.085l13.312,8.503c0.094,0.078,0.154,0.191,0.154,0.313 c0,0.12-0.061,0.237-0.154,0.314L2.492,17.717c-0.07,0.057-0.162,0.087-0.25,0.087l-0.176-0.04 c-0.136-0.065-0.222-0.207-0.222-0.361V0.402C1.844,0.25,1.93,0.107,2.067,0.043z"></path></svg>';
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
                soundBtn.addEventListener('click', function(e) {
                    const target = e.target;
                    target.closest('div').querySelector('div.volume').classList.toggle('show');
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
                volumeRange.addEventListener('input', function(e) {
                    const target = e.target;
                    const video = target.closest('div.iweby-video').querySelector('video');
                    video.volume = e.target.value;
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
                fullscreenBtn.addEventListener('click', function(e) {
                    const target = e.target;
                    const target_video = target.closest('div.iweby-video').querySelector('video');
                    if (target_video.requestFullscreen) {
                        target_video.requestFullscreen();
                    } else if (target_video.mozRequestFullScreen) {
                        target_video.mozRequestFullScreen();
                    } else if (target_video.webkitRequestFullscreen) {
                        target_video.webkitRequestFullscreen(Element.ALLOW_KEYBOARD_INPUT);
                    } else if (target_video.msRequestFullscreen) {
                        target_video.msRequestFullscreen();
                    }
                    target.closest('div.iweby-video').querySelector('div.volume').classList.remove('show');
                });
                fullscreenDiv.appendChild(fullscreenBtn);

                const progressDiv = document.createElement('div');
                const progressRange = document.createElement('input');
                progressRange.type = 'range';
                progressRange.className = 'v-progress-bar';
                progressRange.min = '0';
                progressRange.max = '100';
                progressRange.value = '0';
                progressRange.addEventListener('input', function(e) {
                    const target = e.target;
                    const video = target.closest('div.iweby-video').querySelector('video');
                    if (Number.isFinite(video.duration) && video.duration > 0) {
                        video.currentTime = (Number(e.target.value) / 100) * video.duration;
                    }
                    target.closest('div.iweby-video').querySelector('div.volume').classList.remove('show');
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
                    e.closest('div.iweby-responsive').appendChild(controls);
                }
            }
        });

        if (typeof callBack === 'function') callBack();
    }

    /**
     * Applies responsive layout behavior to page elements.
     */
    responsive() {
        const responsiveElements = document.querySelectorAll('div.iweby-responsive');
        if (responsiveElements.length > 0) {
            responsiveElements.forEach(function(e) {
                const currentWidth = e.clientWidth;

                if (currentWidth === 0) return;

                const defineRatioWidth = parseInt(e.getAttribute('data-width'), 10);
                const defineRatioHeight = parseInt(e.getAttribute('data-height'), 10);
                let newHeight = 0;
                if (defineRatioWidth > 0 && defineRatioHeight > 0) {
                    newHeight = Math.round((currentWidth * defineRatioHeight) / defineRatioWidth);
                }
                e.style.height = newHeight > 0 ? newHeight + 'px' : 'auto';
            });
        }
    }

    /**
     * Applies responsive behavior to data tables.
     */
    responsiveTable() {
        const thisInstance = this;
        const rtable = document.querySelectorAll('table.iweby-table');
        if (rtable.length > 0) {
            rtable.forEach(function(table) {

                const switch_width = parseInt(table.dataset.rw, 10) || 800;
                const headerTxts = Array.from(table.querySelectorAll('thead th'), th => th.textContent.trim());
                if (thisInstance.viewerWidth <= switch_width) {
                    let headerBackground = [];
                    let headerBackgrounds = [];
                    if (headerTxts.length > 0) {
                        const theadTr = table.querySelector('thead tr');
                        headerBackground = theadTr
                            ? window.getComputedStyle(theadTr).backgroundColor
                            : 'rgba(0, 0, 0, 0)';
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
                            if (!thisInstance.isValue(td.querySelector('div.vlabel'))) {
                                let setBackground = 'rgba(0, 0, 0, 0)';
                                if (headerTxts.length > 0) {
                                    setBackground = thisInstance.isMatch((headerBackgrounds[index] || 'rgba(0, 0, 0, 0)'), 'rgba(0, 0, 0, 0)')
                                        ? headerBackground
                                        : (headerBackgrounds[index] || 'rgba(0, 0, 0, 0)');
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
                                        if (brightness < 128) wrapper.style.color = '#fff';
                                    }
                                }
                                td.insertBefore(wrapper, td.firstChild);
                            }
                        });
                    });
                } else {
                    table.classList.remove('responsive');
                    table.classList.remove('non-head');
                    table.querySelectorAll('tbody td').forEach(function(td) {
                        const vlabel = td.querySelector('div.vlabel');
                        if (thisInstance.isValue(vlabel)) vlabel.remove();
                    });
                }
            });
        }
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
        this.doRequest(requestData, callBack, finalCallBack, progressCallBack, errorCallBack);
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
        this.doRequest(requestData, callBack, finalCallBack, progressCallBack, errorCallBack);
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
        const isSafePayloadKey = key => String(key).split(/[\[\].]+/)
            .filter(Boolean)
            .every(segment => !unsafePayloadNames.has(segment.toLowerCase()));

        requestData = Object.assign(Object.create(null), {
            method: 'POST',
            url: '',
            payload: {},
            includedToken: true,
            dataType: 'json',
            showBusy: true,
            multiThread: false,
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
                        if (!isSafePayloadKey(key)) continue;
                        const value = requestData.payload[key];
                        if (value === undefined || value === null) continue;
                        const isBlobValue = typeof Blob !== 'undefined' && value instanceof Blob;
                        if (typeof value === 'object' && !isBlobValue) {
                            for (const subKey of Object.keys(value)) {
                                if (!isSafePayloadKey(subKey)) continue;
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
                    const urlWithoutFragment = fragmentIndex >= 0
                        ? requestData.url.slice(0, fragmentIndex)
                        : requestData.url;
                    const fragment = fragmentIndex >= 0
                        ? requestData.url.slice(fragmentIndex)
                        : '';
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
                        if (parentKey) formData.append(parentKey, '');
                        return;
                    }
                    const isFile = typeof File !== 'undefined' && data instanceof File;
                    const isBlob = typeof Blob !== 'undefined' && data instanceof Blob;
                    if (typeof data === 'object' && !isFile && !isBlob) {
                        if (activePayloadObjects.has(data)) {
                            throw new TypeError('Circular request payloads are not supported.');
                        }
                        activePayloadObjects.add(data);
                        try {
                            Object.keys(data).forEach(key => {
                                // Prevent prototype-pollution keys in nested payloads.
                                if (!isSafePayloadKey(key)) return;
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

                if (requestFinalized) return;
                requestFinalized = true;
                thisInstance.busyCount = Math.max(0, thisInstance.busyCount - 1);
                thisInstance.isBusy = thisInstance.busyCount > 0;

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
                const isCrossOrigin = requestUrl.origin !== window.location.origin;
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

                if (xhr.upload && typeof progressCallBack === 'function') {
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
                            if (!requestData.suppressErrorAlert) alert('Invalid server response.');
                            return;
                        }
                        if (typeof callBack === 'function') callBack(responseData);
                    } else {
                        const requestError = new Error('HTTP ' + xhr.status + ' ' + xhr.statusText);
                        console.error('Request failed:', xhr.status, xhr.statusText);
                        notifyRequestError(requestError);
                        if (!requestData.suppressErrorAlert) alert(xhr.status + ' ' + xhr.statusText);
                    }
                };

                xhr.onerror = function() {
                    safeFinalFunc();
                    const requestError = new Error('Unstable network, please check your network connection.');
                    notifyRequestError(requestError);
                    if (!requestData.suppressErrorAlert) alert(requestError.message);
                };

                xhr.onabort = function() {
                    safeFinalFunc();
                    const requestError = new Error('Request aborted.');
                    notifyRequestError(requestError);
                    if (!requestData.suppressErrorAlert) alert(requestError.message);
                };

                xhr.ontimeout = function() {
                    safeFinalFunc();
                    const requestError = new Error('Request timed out.');
                    notifyRequestError(requestError);
                    if (!requestData.suppressErrorAlert) alert(requestError.message);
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
                if (!requestData.suppressErrorAlert) alert(alertMessage);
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
        if (typeof destination !== 'string' || !destination.trim() || destination.trim() === '#') {
            return false;
        }
        try {
            const url = new URL(destination.trim(), window.location.href);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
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

        if (!thisInstance.isValue(formObject)) {
            formObject = document.querySelectorAll('form[data-ajax="1"]');
        } else if (typeof formObject === 'string') {
            formObject = document.querySelectorAll(formObject);
        } else if (typeof Element !== 'undefined' && formObject instanceof Element) {
            formObject = [formObject];
        }

        if (formObject && Number(formObject.length) > 0) {
            formObject.forEach(function(form) {
                const showTips = (
                    !thisInstance.isMatch(form.getAttribute('data-showtips'), false) &&
                    !thisInstance.isMatch(form.getAttribute('data-showtips'), 0)
                );
                const busyMode = thisInstance.isValue(form.getAttribute('data-busy'))
                    ? form.getAttribute('data-busy')
                    : true;

                const alertAttr = form.getAttribute('data-alert');
                const alertResult = thisInstance.isValue(alertAttr)
                    && !thisInstance.isMatch(alertAttr, false)
                    && !thisInstance.isMatch(alertAttr, 0);

                form.removeAttribute('data-ajax');
                form.removeAttribute('data-showtips');
                form.removeAttribute('data-busy');
                form.removeAttribute('data-alert');
                form.method = 'post';
                form.autocomplete = 'off';

                form.addEventListener('submit', function(e) {
                    e.preventDefault();
                    
                    if (form.dataset.submitting === '1') return false;
                    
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
                    const requiredInputs = form.querySelectorAll(
                        'input[data-validation]:not(:disabled), select[data-validation]:not(:disabled), textarea[data-validation]:not(:disabled)'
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
                                    const sameNameCheckboxes = input.name
                                        ? Array.from(form.querySelectorAll('input[type="checkbox"]'))
                                            .filter(peer => peer.name === input.name)
                                        : [input];
                                    const checkboxGroup = checkboxSet
                                        ? Array.from(checkboxSet.querySelectorAll('input[type="checkbox"]'))
                                        : (sameNameCheckboxes.length > 1 ? sameNameCheckboxes : [input]);
                                    const hasCheckedOption = checkboxGroup.some(peer => peer.checked);
                                    if (!hasCheckedOption) {
                                        const errorContainer = checkboxSet || input.closest('div.iweby-checkbox') || input.parentElement;
                                        if (showTips && errorContainer && !errorContainer.querySelector('small.tips')) {
                                            const errorTips = document.createElement('small');
                                            errorTips.classList.add('tips');
                                            errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                            errorContainer.appendChild(errorTips);
                                        }
                                        if (errorContainer) errorContainer.classList.add('error');
                                        canSubmit = false;
                                    }
                                }
                            } else if (thisInstance.isMatch(input.type, 'radio')) {
                                if (validationArray.includes('required')) {
                                    // Radio groups are scoped to the current form to avoid
                                    // accidentally matching a same-name control in another form.
                                    const radioSet = input.closest('div.iweby-radio-set');
                                    const sameNameRadios = input.name
                                        ? Array.from(form.querySelectorAll('input[type="radio"]'))
                                            .filter(peer => peer.name === input.name)
                                        : [input];
                                    const radioGroup = radioSet
                                        ? Array.from(radioSet.querySelectorAll('input[type="radio"]'))
                                        : (sameNameRadios.length > 1 ? sameNameRadios : [input]);
                                    const hasSelectedOption = radioGroup.some(peer => peer.checked);
                                    if (!hasSelectedOption) {
                                        const errorContainer = radioSet || input.closest('div.iweby-radio') || input.parentElement;
                                        if (showTips && errorContainer && !errorContainer.querySelector('small.tips')) {
                                            const errorTips = document.createElement('small');
                                            errorTips.classList.add('tips');
                                            errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                            errorContainer.appendChild(errorTips);
                                        }
                                        if (errorContainer) errorContainer.classList.add('error');
                                        canSubmit = false;
                                    }
                                }
                            } else if (thisInstance.isMatch(input.type, 'select-one') ||
                                       thisInstance.isMatch(input.type, 'select-multiple')) {
                                if (validationArray.includes('required') && !thisInstance.isValue(input.value)) {
                                    if (showTips && !input.closest('div.iweby-select').querySelector('small.tips')) {
                                        const errorTips = document.createElement('small');
                                        errorTips.classList.add('tips');
                                        errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                        input.closest('div.iweby-select').appendChild(errorTips);
                                    }
                                    input.closest('div.iweby-select').classList.add('error');
                                    canSubmit = false;
                                }
                            } else {
                                if (validationArray.includes('required') && !thisInstance.isValue(input.value)) {
                                    if (showTips && !input.closest('div.iweby-input').querySelector('small.tips')) {
                                        const errorTips = document.createElement('small');
                                        errorTips.classList.add('tips');
                                        errorTips.textContent = thisInstance.language[thisInstance.currentLangCode]['errorRequired'];
                                        input.closest('div.iweby-input').appendChild(errorTips);
                                    }
                                    input.closest('div.iweby-input').classList.add('error');
                                    canSubmit = false;
                                } else if (thisInstance.isValue(input.value)) {
                                    let nextRegex = true;
                                    const addError = (msgKey) => {
                                        if (showTips && !input.closest('div.iweby-input').querySelector('small.tips')) {
                                            const errorTips = document.createElement('small');
                                            errorTips.classList.add('tips');
                                            errorTips.textContent = thisInstance.language[thisInstance.currentLangCode][msgKey];
                                            input.closest('div.iweby-input').appendChild(errorTips);
                                        }
                                        input.closest('div.iweby-input').classList.add('error');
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
                                        const regexSource = input.getAttribute('data-regex') || '';
                                        const regexError = input.getAttribute('data-error');
                                        let regex = null;
                                        try {
                                            if (regexSource.length > 256) throw new Error('Validation pattern is too long.');
                                            regex = new RegExp(regexSource);
                                        } catch (regexConfigError) {
                                            console.error('Invalid data-regex configuration:', regexConfigError);
                                            const fieldWrap = input.closest('div.iweby-input');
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
                                            if (showTips &&
                                                !input.closest('div.iweby-input').querySelector('small.tips') &&
                                                thisInstance.isValue(regexError)) {
                                                const errorTips = document.createElement('small');
                                                errorTips.classList.add('tips');
                                                errorTips.textContent = regexError.toString();
                                                input.closest('div.iweby-input').appendChild(errorTips);
                                            }
                                            input.closest('div.iweby-input').classList.add('error');
                                            canSubmit = false;
                                        }
                                    }
                                }
                            }
                        });
                    }

                    let extraCanSubmit = true;
                    const validationFunc = form.getAttribute('data-vfunc');
                    if (canSubmit && typeof window[validationFunc] === 'function') {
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
                        setTimeout(() => { form.dataset.submitting = '0'; }, 500);
                        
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
                                parts.push(m[1] !== undefined ? m[1] : m[2]);
                            }
                            return parts;
                        };

                        // Write a nested payload based on a path; scalars with the same name are automatically converted into arrays; empty segments '[]' result in an append operation.
                        const setNestedValue = (target, path, value) => {
                            let node = target;
                            for (let i = 0; i < path.length; i++) {
                                const seg = path[i];
                                if (hasUnsafeSegment(seg)) return;
                                const isLast = i === path.length - 1;
                                if (isLast) {
                                    if (seg === '') {
                                        if (Array.isArray(node)) node.push(value);
                                        return;
                                    }
                                    if (Array.isArray(node)) {
                                        const idx = Number(seg);
                                        if (Number.isInteger(idx) && idx >= 0) node[idx] = value;
                                        else node.push(value);
                                        return;
                                    }
                                    if (Object.prototype.hasOwnProperty.call(node, seg)) {
                                        if (!Array.isArray(node[seg])) node[seg] = [node[seg]];
                                        node[seg].push(value);
                                    } else {
                                        node[seg] = value;
                                    }
                                } else {
                                    const nextSeg = path[i + 1];
                                    const needArray = nextSeg === '' || /^\d+$/.test(nextSeg);
                                    if (node[seg] === undefined || node[seg] === null ||
                                        typeof node[seg] !== 'object') {
                                        node[seg] = needArray ? [] : Object.create(null);
                                    }
                                    node = node[seg];
                                }
                            }
                        };

                        formData.forEach(function(value, key) {
                            const path = parseFieldPath(key);
                            if (path.length === 0) return;
                            if (path.some(hasUnsafeSegment)) return;
                            setNestedValue(requestData.payload, path, value);
                        });
                        
                        thisInstance.doRequest(requestData, function(responseData) {
                            // A successful HTTP response can still contain an empty
                            // body or JSON null. Normalize it before reading properties.
                            const result = (responseData && typeof responseData === 'object')
                                ? responseData
                                : { status: 0, message: 'The server returned an empty or invalid response.' };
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
                        }, null, null, function(requestError) {
                            // Always surface transport/HTTP errors to the form user. This
                            // callback also runs for busy-state rejection and request timeout.
                            const errorMessage = requestError && requestError.message
                                ? requestError.message
                                : 'The request could not be completed. Please try again.';
                            thisInstance.tipsMsg(errorMessage, false);
                        });
                    } else if (!canSubmit && extraCanSubmit) {
                        const tipsMessageArea = document.querySelector('div.iweby-tips-message');
                        if (tipsMessageArea) {
                            thisInstance.tipsMsg(
                                thisInstance.language[thisInstance.currentLangCode]['errorRequiredAll'],
                                false
                            );
                        }
                        thisInstance.scrollTo('.error');
                    }

                    return false;
                });

                form.addEventListener('reset', thisInstance.deBounce(function() {
                    const resetElements = form.querySelectorAll('input, select, textarea');
                    if (resetElements.length > 0) {
                        resetElements.forEach(function(element) {
                            if (thisInstance.isMatch(element.type, 'checkbox') ||
                                thisInstance.isMatch(element.type, 'radio') ||
                                thisInstance.isMatch(element.type, 'select-one') ||
                                thisInstance.isMatch(element.type, 'select-multiple')) {
                                element.dispatchEvent(new Event('change', { bubbles: true }));
                            } else {
                                if (element.closest('div.iweby-input-autocomplete')) {
                                    const ac = element.closest('div.iweby-input-autocomplete');
                                    ac.classList.remove('error');
                                    const oriSmallTips = ac.querySelector('small.tips');
                                    if (oriSmallTips) oriSmallTips.remove();

                                    const fillID = ac.querySelector('input.fill-id');
                                    const fillText = ac.querySelector('input.fill-text');
                                    const oriFillReset = ac.querySelector('a.fill-reset');
                                    if (oriFillReset) oriFillReset.remove();

                                    if (thisInstance.isValue(fillText.getAttribute('data-value')) &&
                                        thisInstance.isValue(fillText.getAttribute('data-default'))) {
                                        fillID.value = fillText.getAttribute('data-value');
                                        fillText.value = fillText.getAttribute('data-default');
                                        fillText.readOnly = false;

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
                }, 100, false));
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
            el.closest('div').remove();
        });

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.multiple = true;
        fileInput.setAttribute('data-iweby-temp-uploader', '1');
        fileInput.addEventListener('change', thisInstance.deBounce(function(e) {

            const target = e.target;
            const inputEl = target;

            // Cap queue size to keep preview creation and DOM updates bounded.
            const requestedMaxFiles = (thisInstance.isValue(options) && thisInstance.isValue(options.maxFiles))
                ? parseInt(options.maxFiles, 10)
                : 8;
            const maxFiles = Number.isFinite(requestedMaxFiles)
                ? Math.min(100, Math.max(1, requestedMaxFiles))
                : 8;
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
                btnStartAll: '<i class="fa fa-cloud-upload" aria-hidden="true"></i>',
                btnClose: '<i class="fa fa-close" aria-hidden="true"></i>',
                btnStart: '<i class="fa fa-cloud-upload" aria-hidden="true"></i>',
                btnRemove: '<i class="fa fa-trash" aria-hidden="true"></i>',
                autoClose: false
            };
            if (thisInstance.isValue(options)) {
                Object.assign(thisInstance.uploaderOptions.selectedFiles, options);
            }
            const selectedAllowedTypes = thisInstance.uploaderOptions.selectedFiles.allowedTypes;
            thisInstance.uploaderOptions.selectedFiles.allowedTypes = Array.isArray(selectedAllowedTypes)
                ? selectedAllowedTypes.map(type => String(type).trim().toLowerCase()).filter(Boolean)
                : (typeof selectedAllowedTypes === 'string' && selectedAllowedTypes.trim()
                    ? selectedAllowedTypes.split('|').map(type => type.trim().toLowerCase()).filter(Boolean)
                    : []);
            const selectedMaxSize = Number(thisInstance.uploaderOptions.selectedFiles.maxFileSize);
            thisInstance.uploaderOptions.selectedFiles.maxFileSize =
                Number.isFinite(selectedMaxSize) && selectedMaxSize >= 0 ? selectedMaxSize : 64;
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
                    if (!listEl) return;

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
                            const btnClose = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > a.btn-close');
                            if (btnClose) btnClose.dispatchEvent(new Event('click', { bubbles: true }));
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
                                const btnClose = document.querySelector('div.iweby-info-dialog.uploader > div > div.content > a.btn-close');
                                if (btnClose) btnClose.dispatchEvent(new Event('click', { bubbles: true }));
                            }
                        }));
                    });
                }, function() {
                    document.querySelectorAll('input[type="file"][data-iweby-temp-uploader="1"]').forEach(el => {
                        el.closest('div').remove();
                    });
                    if (typeof callBack === 'function') callBack();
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
            const requestedMaxFiles = (thisInstance.isValue(options) && thisInstance.isValue(options.maxFiles))
                ? parseInt(options.maxFiles, 10)
                : 8;
            const maxFiles = Number.isFinite(requestedMaxFiles)
                ? Math.min(100, Math.max(1, requestedMaxFiles))
                : 8;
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
                btnStartAll: '<i class="fa fa-cloud-upload" aria-hidden="true"></i>',
                btnClose: '<i class="fa fa-close" aria-hidden="true"></i>',
                btnStart: '<i class="fa fa-cloud-upload" aria-hidden="true"></i>',
                btnRemove: '<i class="fa fa-trash" aria-hidden="true"></i>',
                autoClose: false
            };
            if (thisInstance.isValue(options)) {
                thisInstance.uploaderOptions[key] = Object.assign(
                    thisInstance.uploaderOptions[key], options
                );
            }
            const inlineAllowedTypes = thisInstance.uploaderOptions[key].allowedTypes;
            thisInstance.uploaderOptions[key].allowedTypes = Array.isArray(inlineAllowedTypes)
                ? inlineAllowedTypes.map(type => String(type).trim().toLowerCase()).filter(Boolean)
                : (typeof inlineAllowedTypes === 'string' && inlineAllowedTypes.trim()
                    ? inlineAllowedTypes.split('|').map(type => type.trim().toLowerCase()).filter(Boolean)
                    : []);
            const inlineMaxSize = Number(thisInstance.uploaderOptions[key].maxFileSize);
            thisInstance.uploaderOptions[key].maxFileSize =
                Number.isFinite(inlineMaxSize) && inlineMaxSize >= 0 ? inlineMaxSize : 64;
            thisInstance.uploaderOptions[key].maxErrorMessage =
                String(thisInstance.uploaderOptions[key].maxErrorMessage || 'Maximum allowed file size is {num}M.')
                    .replace('{num}', thisInstance.uploaderOptions[key].maxFileSize);

            if (thisInstance.isValue(thisInstance.uploaderOptions[key].url) && inputEl.files.length > 0) {
                const dropzoneRoot = target.closest('div.iweby-files-dropzone');
                if (!dropzoneRoot) return;
                const uploaderAreDiv = dropzoneRoot.querySelector('div.iweby-files-uploader');
                if (!uploaderAreDiv) return;
                // Clear the list from the previous selection to prevent DOM accumulation during multiple selections
                uploaderAreDiv.innerHTML = '';

                const uploaderDiv = document.createElement('div');
                uploaderDiv.className = 'action';

                const startAllButton = document.createElement('button');
                startAllButton.className = 'start-all';
                startAllButton.type = 'button';
                startAllButton.title = 'Start All';
                startAllButton.innerHTML = '<i class="fa fa-cloud-upload" aria-hidden="true"></i>';

                const closeAllButton = document.createElement('button');
                closeAllButton.className = 'close';
                closeAllButton.type = 'button';
                closeAllButton.innerHTML = '<i class="fa fa-close" aria-hidden="true"></i>';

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
                    if (typeof callBack === 'function') callBack();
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

        if (key >= selectingFiles.length) return;

        const file = selectingFiles[key];
        const extension = file.name.split('.').pop().toLowerCase();
        let checking = true;

        const itemDiv = document.createElement('div');
        itemDiv.classList.add('item');
        itemDiv.setAttribute('data-index', key);

        const photoDiv = document.createElement('div');
        photoDiv.classList.add('photo');
        const imgElement = document.createElement('img');

        if (regex.test(file.name.toLowerCase()) && typeof FileReader !== 'undefined') {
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
            photoDiv.innerHTML = fileIcons[extension] || '<i class="fa fa-file-code-o" aria-hidden="true"></i>';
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

        const hashKey = thisInstance.isValue(fileInputID)
            ? 'inline_selectedFiles_' + thisInstance.md5.hash(fileInputID)
            : 'selectedFiles';

        const options = thisInstance.uploaderOptions[hashKey];
        if (!options) {
            console.warn('uploaderPreview: upload options were not initialized.');
            return;
        }
        const allowedTypes = Array.isArray(options.allowedTypes)
            ? options.allowedTypes
            : (typeof options.allowedTypes === 'string' && options.allowedTypes ? options.allowedTypes.split('|') : []);
        const configuredMaxSize = Number(options.maxFileSize);
        const maxFileSize = (Number.isFinite(configuredMaxSize) && configuredMaxSize >= 0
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
            startButton.innerHTML = '<i class="fa fa-cloud-upload" aria-hidden="true"></i>';
            itemDiv.appendChild(startButton);
        }

        const removeButton = document.createElement('button');
        removeButton.type = 'button';
        removeButton.classList.add('remove');
        removeButton.innerHTML = '<i class="fa fa-trash" aria-hidden="true"></i>';
        itemDiv.appendChild(removeButton);

        let dropzoneElement = null;
        if (thisInstance.isValue(fileInputID)) {
            const dropzoneRoot = document.getElementById(fileInputID + '-iweby-files-dropzone') ||
                Array.from(document.querySelectorAll('[data-iweby-dropzone]'))
                    .find(element => element.getAttribute('data-iweby-dropzone') === fileInputID);
            dropzoneElement = dropzoneRoot
                ? dropzoneRoot.querySelector('div.iweby-files-uploader > div.list')
                : null;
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

        const mainIndex = thisInstance.isValue(fileInputID)
            ? 'inline_selectedFiles_' + thisInstance.md5.hash(fileInputID)
            : 'selectedFiles';

        const uploaderDialog = thisInstance.isValue(fileInputID)
            ? (document.getElementById(fileInputID + '-iweby-files-dropzone') ||
               Array.from(document.querySelectorAll('[data-iweby-dropzone]'))
                   .find(element => element.getAttribute('data-iweby-dropzone') === fileInputID))
            : document.querySelector('div.iweby-info-dialog.uploader');

        if (!uploaderDialog) return;
        uploaderDialog.classList.add('busy');

        const safeEndFunction = () => {
            const startCount = uploaderDialog.querySelectorAll('div.list > div.item > button.start').length;
            if (startCount === 0) {
                const oriBtnStartAll = uploaderDialog.querySelector('div.action > button.start-all');
                if (oriBtnStartAll) oriBtnStartAll.remove();
                if (thisInstance.uploaderOptions[mainIndex] && thisInstance.uploaderOptions[mainIndex].autoClose) {
                    const closeBtn = uploaderDialog.querySelector('div.action > button.close');
                    if (closeBtn) closeBtn.dispatchEvent(new Event('click', { bubbles: true }));
                }
            }
            uploaderDialog.classList.remove('busy');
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
            const file = selectingFiles && selectingFiles[currentIndex];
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
            if (opts.payload && typeof opts.payload === 'object') {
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
                    if (oriProgressBar) oriProgressBar.remove();
                    const oriProgressText = itemDiv.querySelector('.progress-text');
                    if (oriProgressText) oriProgressText.remove();

                    const infoDiv = itemDiv.querySelector('div.info');
                    const tipsDiv = document.createElement('div');
                    tipsDiv.classList.add('tips');
                    if (!successful) tipsDiv.classList.add('error');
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
                        if (startBtn) startBtn.remove();
                    } else {
                        // Failure: Remove from `ignore` (if present), keep the Start button
                        if (thisInstance.uploaderFilesIgnore[mainIndex]) {
                            thisInstance.uploaderFilesIgnore[mainIndex] =
                                thisInstance.uploaderFilesIgnore[mainIndex].filter(i => i !== currentIndex);
                        }
                        const startBtn = itemDiv.querySelector('button.start');
                        if (startBtn) startBtn.style.display = '';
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
                if (!itemDiv) return;

                const progressBar = itemDiv.querySelector('div.info > div.progress-bar');
                if (!progressBar) return;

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
                // This uploader owns its sequential queue. Allow it to run even
                // when an unrelated page request is active.
                multiThread: true,
                suppressErrorAlert: true
            }, function(responseData) {
                const result = responseData && typeof responseData === 'object'
                    ? responseData
                    : { status: 0, message: 'Empty upload response.' };
                const successful = String(result.status) === '200' || result.success === true;
                showUploadResult(result.message || (successful ? 'Upload completed.' : 'Upload failed.'), successful);
                processNext();
            }, null, function(percentComplete) {
                // Fourth doRequest() argument is the upload-progress callback.
                updateUploadProgress(percentComplete);
            }, function(error) {
                // Network/HTTP/timeout failures must not strand the queue in
                // its busy state. Mark this item and continue with the next one.
                showUploadResult(error && error.message, false);
                processNext();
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
                String(customizeClassName).split(/\s+/).filter(Boolean)
                    .forEach(className => alertDialog.classList.add(className));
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

                    if ((typeof callBack) === 'function') {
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

            if ((typeof callBack) === 'function') {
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
                String(customizeClassName).split(/\s+/).filter(Boolean)
                    .forEach(className => alertDialog.classList.add(className));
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

                    if ((typeof callBack) === 'function') {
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

                    if ((typeof callBack) === 'function') {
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

            if ((typeof callBack) === 'function') {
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
        if (thisInstance.isValue(htmlContent)) {

            const infoDialog = document.createElement('div');
            infoDialog.classList.add('iweby-info-dialog');
            if (thisInstance.isValue(customizeClassName)) {
                String(customizeClassName).split(/\s+/).filter(Boolean)
                    .forEach(className => infoDialog.classList.add(className));
            }

            const innerDiv = document.createElement('div');
            const contentDiv = document.createElement('div');
            contentDiv.classList.add('content');
            contentDiv.style.transition = 'transform 0.5s ease, opacity 0.5s ease';
            contentDiv.style.transform = 'translateY(-320%)';
            contentDiv.style.opacity = '0';

            const detailsDiv = document.createElement('div');
            if ((typeof htmlContent) === 'string') {
                detailsDiv.insertAdjacentHTML('beforeend', htmlContent);
            }
            else {
                detailsDiv.appendChild(htmlContent);
            }

            const closeButton = document.createElement('a');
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

                    if ((typeof callBack) === 'function') {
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

                if ((typeof initFunc) === 'function') {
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
        if(thisInstance.isValue(htmlContent)) {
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
            new iModalDialog(htmlContent, options);
        }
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

                if ((typeof callBack) === 'function') {
                    callBack();
                }
            }
            else {
                thisInstance.alert(message, callBack);
            }
        }
        else {

            if ((typeof callBack) === 'function') {
                callBack();
            }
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

        if (!thisInstance.eventMap[eventType]) {
            thisInstance.eventMap[eventType] = [];
        }

        if (!thisInstance.eventListeners[eventType]) {
            thisInstance.eventListeners[eventType] = function(e) {
                const eventTarget = e.target instanceof Element
                    ? e.target
                    : e.target && e.target.parentElement;
                if (!eventTarget) return;
                (thisInstance.eventMap[eventType] || []).slice().forEach(function(item) {
                    const target = eventTarget.closest(item.selector);
                    if (target) item.callBack(target, e);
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
     * Checks whether a value is present and usable.
     * @param {*} value - Value value.
     */
    isValue(value) {
        if ((typeof value) === 'undefined' || value === null) {
            return false;
        }
        else if (typeof HTMLElement !== 'undefined' && value instanceof HTMLElement) {
            return value.isConnected || value.outerHTML.trim() !== '';
        }
        else if ((typeof value) === 'object') {
            return Array.isArray(value) ? value.length > 0 : Object.keys(value).length > 0;
        }

        return value.toString().trim() !== '';
    }

    /**
     * Compares two values with optional case sensitivity.
     * @param {*} value1 - Value1 value.
     * @param {*} value2 - Value2 value.
     * @param {*} sensitive - Sensitive value.
     */
    isMatch(value1, value2, sensitive = false) {
        const thisInstance = this;

        if (thisInstance.isValue(value1) && thisInstance.isValue(value2)) {
            const trimmedValue1 = (value1.toString().trim());
            const trimmedValue2 = (value2.toString().trim());
            return (sensitive) ? (trimmedValue1 === trimmedValue2) : (trimmedValue1.toLowerCase() === trimmedValue2.toLowerCase());
        }

        return false;
    }

    /**
     * Validates a numeric string without silently accepting locale separators.
     *
     * Normal mode accepts signed integers and decimal values (including `.5`
     * and `1.` while a user is editing). Digital mode accepts digits only.
     * Exponential notation and thousands separators are intentionally rejected.
     *
     * @param {string|number} value - Value to validate.
     * @param {boolean} digitalMode - When true, only 0-9 are accepted.
     * @returns {boolean} Whether the value matches the selected numeric rule.
     */
    isNumber(value, digitalMode = false) {
        if (value === null || typeof value === 'undefined') return false;
        const input = String(value).trim();
        if (!input) return false;
        return digitalMode
            ? /^\d+$/.test(input)
            : /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) && Number.isFinite(Number(input));
    }

    /**
     * Validates an email address.
     * @param {*} value - Value value.
     */
    isEmail(value) {
        const thisInstance = this;
        const reg = /^([A-Za-z0-9_\-\.])+@([A-Za-z0-9_\-\.])+\.[A-Za-z]{2,}$/;

        if (thisInstance.isValue(value)) {
            return reg.test(value);
        }

        return false;
    }

    /**
     * Validates the library's current password policy: at least six characters,
     * including at least one lowercase letter, uppercase letter, and digit.
     * This is a client-side convenience check, not an authentication control.
     * @param {string} value - Password candidate.
     * @returns {boolean} Whether the value satisfies the rule.
     */
    isPassword(value) {
        const thisInstance = this;
        const reg = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z]).{6,}$/;

        if (thisInstance.isValue(value)) {
            return reg.test(value);
        }

        return false;
    }

    /**
     * Validates a real calendar date in one of the documented formats.
     * Supported formats: Y-m-d / YYYY-MM-DD, d/m/Y / DD/MM/YYYY,
     * m/d/Y / MM/DD/YYYY, plus slash or dash separators for these orders.
     * Unknown formats fail closed rather than being guessed.
     *
     * @param {string} value - Date string to validate.
     * @param {string} format - Expected date layout (defaults to Y-m-d).
     * @returns {boolean} True only when year, month, and day form a real date.
     */
    isDate(value, format = 'Y-m-d') {
        if (!this.isValue(value)) return false;

        const input = String(value).trim();
        const normalizedFormat = String(format || 'Y-m-d').toUpperCase();
        const layouts = {
            'Y-M-D': { regex: /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/, order: ['year', 'month', 'day'] },
            'YYYY-MM-DD': { regex: /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/, order: ['year', 'month', 'day'] },
            'D/M/Y': { regex: /^(\d{1,2})([-/])(\d{1,2})\2(\d{4})$/, order: ['day', 'month', 'year'] },
            'DD/MM/YYYY': { regex: /^(\d{1,2})([-/])(\d{1,2})\2(\d{4})$/, order: ['day', 'month', 'year'] },
            'M/D/Y': { regex: /^(\d{1,2})([-/])(\d{1,2})\2(\d{4})$/, order: ['month', 'day', 'year'] },
            'MM/DD/YYYY': { regex: /^(\d{1,2})([-/])(\d{1,2})\2(\d{4})$/, order: ['month', 'day', 'year'] }
        };

        const layout = layouts[normalizedFormat];
        if (!layout) return false;
        const match = input.match(layout.regex);
        if (!match) return false;

        const dateParts = [match[1], match[3], match[4]];
        const parts = {};
        layout.order.forEach((part, index) => { parts[part] = Number(dateParts[index]); });
        const { year, month, day } = parts;
        if (!Number.isInteger(year) || year < 1 || year > 9999 ||
            !Number.isInteger(month) || month < 1 || month > 12 ||
            !Number.isInteger(day) || day < 1) return false;

        // Compare the resulting date parts to reject rollover dates such as Feb 31.
        const date = new Date(0);
        date.setHours(0, 0, 0, 0);
        date.setFullYear(year, month - 1, day);
        return date.getFullYear() === year &&
            date.getMonth() === month - 1 &&
            date.getDate() === day;
    }

    /**
     * Validates a time value.
     * @param {*} value - Value value.
     */
    isTime(value) {
        const thisInstance = this;
        const reg = /^(\d{2}):(\d{2})$/;

        if (thisInstance.isValue(value)) {
            const match = reg.exec(value);
            if (match) {
                const hours = parseInt(match[1], 10);
                const minutes = parseInt(match[2], 10);
                return (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59);
            }
        }
        return false;
    }

    /**
     * Formats a byte count as a human-readable size.
     * @param {*} bytes - Bytes value.
     * @param {*} decimals - Decimals value.
     */
    formatBytes(bytes, decimals = 2) {
        const size = Number(bytes);
        if (!Number.isFinite(size) || size <= 0) return '0 Bytes';

        const k = 1024;
        const precision = Number.isFinite(Number(decimals)) ? Math.max(0, Math.min(20, Number(decimals))) : 2;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
        const index = Math.min(sizes.length - 1, Math.floor(Math.log(size) / Math.log(k)));
        return parseFloat((size / Math.pow(k, index)).toFixed(precision)) + ' ' + sizes[index];
    }

    /**
     * Formats a numeric value for display.
     * @param {*} value - Value value.
     * @param {*} currencyMode - CurrencyMode value.
     * @param {*} decimal - Decimal value.
     * @param {*} autoBeautify - AutoBeautify value.
     */
    formatNumber(value, currencyMode, decimal = 2, autoBeautify = true) {
        const thisInstance = this;

        if (value === null || typeof value === 'undefined') return 0;
        value = String(value).replace(/[^\d|\-|\.]/g, '');
        if (thisInstance.isNumber(value)) {
            if (thisInstance.isNumber(decimal) && parseInt(decimal) > 0) {
                let power10 = Math.pow(10, decimal);
                value = value * power10;
                value = (Math.round(value) / power10).toString();
                let dpp = value.indexOf('.');
                if (dpp < 0) {
                    dpp = value.length;
                    value += '.';
                }
                while (value.length <= dpp + decimal) {
                    value += '0';
                }
            }
            if (autoBeautify) {
                value = value.toString().replace(/(\.\d+?)0+$/g, '$1');
                value = value.toString().replace(/(\.0)$/g, '');
            }
            if (thisInstance.isMatch(currencyMode, true)) {
                const [integerPart, decimalPart] = value.toString().split('.');
                const formattedInteger = integerPart.replace(/(\d)(?=(\d{3})+$)/g, '$1,');
                return decimalPart ? (formattedInteger + '.' + decimalPart) : formattedInteger;
            }
            else {
                return value;
            }
        }
        return 0;
    }

    /**
     * Formats a date-like input using the supported PHP-style tokens.
     * Supported patterns include Y-m-d, Y-m-d H:i:s, d/m/Y, H:i, Y, m, and d.
     * Uses local browser time; it does not convert between time zones.
     * @param {Date|string|number} value - Date input; omitted means now.
     * @param {string} format - Output format pattern.
     * @returns {string|number} Formatted date/time component.
     */
    formatDateTime(value, format = 'Y-m-d H:i:s') {
        const thisInstance = this;

        let now = ((thisInstance.isValue(value)) ? new Date(value) : new Date());
        // Invalid date input should not leak NaN fragments into generated strings.
        if (Number.isNaN(now.getTime())) now = new Date();
        let year = now.getFullYear();
        let month = now.getMonth() + 1;
        let day = now.getDate();
        let hour = now.getHours();
        let minute = now.getMinutes();
        let second = now.getSeconds();
        if (month.toString().length == 1) {
            month = '0' + month;
        }
        if (day.toString().length == 1) {
            day = '0' + day;
        }
        if (hour.toString().length == 1) {
            hour = '0' + hour;
        }
        if (minute.toString().length == 1) {
            minute = '0' + minute;
        }
        if (second.toString().length == 1) {
            second = '0' + second;
        }

        let dateTime = '';
        switch (format) {
            case 'Y-m-d H:i:s':
                dateTime = year + '-' + month + '-' + day + ' ' + hour + ':' + minute + ':' + second;
                break;
            case 'Y-m-d H:i':
                dateTime = year + '-' + month + '-' + day + ' ' + hour + ':' + minute;
                break;
            case 'd/m/Y H:i:s':
                dateTime = day + '/' + month + '/' + year + ' ' + hour + ':' + minute + ':' + second;
                break;
            case 'd/m/Y H:i':
                dateTime = day + '/' + month + '/' + year + ' ' + hour + ':' + minute;
                break;
            case 'Y-m-d':
                dateTime = year + '-' + month + '-' + day;
                break;
            case 'd/m/Y':
                dateTime = day + '/' + month + '/' + year;
                break;
            case 'H:i:s':
                dateTime = hour + ':' + minute + ':' + second;
                break;
            case 'H:i':
                dateTime = hour + ':' + minute;
                break;
            case 'Y':
                dateTime = year;
                break;
            case 'm':
                dateTime = month;
                break;
            case 'd':
                dateTime = day;
                break;
            case 'h':
                dateTime = hour;
                break;
            case 'i':
                dateTime = minute;
                break;
            case 's':
                dateTime = second;
                break;
        }
        return dateTime;
    }

    /**
     * Formats a duration in seconds as a clock value.
     * @param {*} seconds - Seconds value.
     */
    formatTime(seconds = 0) {
        const hrs = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
        const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
        return (hrs > 0) ? (hrs.toString().padStart(2, '0') + ':' + mins + ':' + secs) : (mins + ':' + secs);
    }

    /**
     * Writes a cookie using the configured project path and browser security attributes.
     * @param {*} key - Key value.
     * @param {*} value - Value value.
     * @param {*} exdays - Exdays value.
     */
    setCookie(key, value, exdays = 14) {
        const thisInstance = this;

        if (navigator.cookieEnabled) {
            if (thisInstance.isValue(key)) {
                const d = new Date();
                d.setTime(d.getTime() + (exdays * 24 * 60 * 60 * 1000));
                const expires = 'expires=' + d.toUTCString();
                const pathParts = window.location.pathname.split('/');
                const projectFolder = ((pathParts.length > 1 && pathParts[1] !== '') ? '/' + pathParts[1] + '/' : '/');
                const secure = window.location.protocol === 'https:' ? ';Secure' : '';
                document.cookie = encodeURIComponent(String(key)) + '=' + encodeURIComponent(String(value)) + ';' + expires + ';path=' + projectFolder + ';SameSite=Lax' + secure;
            }
        }
        else {
            alert('Cookies Blocked or not supported by your browser.');
        }
    }

    /**
     * Reads and decodes a cookie value by name.
     * @param {*} key - Key value.
     */
    getCookie(key) {
        const thisInstance = this;

        if (navigator.cookieEnabled) {
            if (thisInstance.isValue(key)) {
                const name = encodeURIComponent(String(key)) + '=';
                const ca = document.cookie.split(';');
                for (let i = 0; i < ca.length; i++) {
                    let c = ca[i].trim();
                    if (c.indexOf(name) === 0) {
                        const rawValue = c.substring(name.length, c.length);
                        try { return decodeURIComponent(rawValue); } catch (error) { return rawValue; }
                    }
                }
            }
        }
        else {
            alert('Cookies Blocked or not supported by your browser.');
        }
        return '';
    }

    /**
     * Expires a cookie with the specified name.
     * @param {*} key - Key value.
     */
    deleteCookie(key) {
        const thisInstance = this;
        thisInstance.setCookie(key, '', -1);
    }

    /**
     * Stores a JSON-serializable value with a small type envelope so Date, Map,
     * Set, and undefined values can be restored by getLocalStorage(). Do not
     * store authentication tokens or other secrets in localStorage.
     * @param {string} key - Storage key.
     * @param {*} value - Value to serialize.
     */
    setLocalStorage(key, value) {
        const thisInstance = this;
        try {
            const data = {
                type: thisInstance.typeOfValue(value),
                value: thisInstance.serializeValue(value)
            };
            localStorage.setItem(key, JSON.stringify(data));
        } catch (error) {
            alert(`Write Storage failed [${key}]: ${error}`);
        }
    }

    /**
     * Reads a previously stored value and restores its supported JavaScript type.
     * Returns the supplied fallback for a missing or malformed entry.
     * @param {string} key - Storage key.
     * @param {*} defaultValue - Value returned when no usable entry exists.
     * @returns {*} Stored value or defaultValue.
     */
    getLocalStorage(key, defaultValue = null) {
        const thisInstance = this;
        try {
            const item = localStorage.getItem(key);
            if (!item) { return defaultValue; }

            const { type, value } = JSON.parse(item);
            return thisInstance.deserializeValue(type, value);
        } catch (error) {
            alert(`Read Storage failed [${key}]: ${error}`);
            return defaultValue;
        }
    }

    /**
     * Removes one localStorage entry or clears the storage area.
     * @param {*} key - Key value.
     */
    deleteLocalStorage(key) {
        try {
            if (key) localStorage.removeItem(key);
            else localStorage.clear();
        } catch (error) {
            console.warn('Delete Storage failed:', error);
            return false;
        }
        return true;
    }

    /**
     * Returns the library storage type for a value.
     * @param {*} value - Value value.
     */
    typeOfValue(value) {
        if (value === null) return 'null';
        if (value === undefined) return 'undefined';
        if (value instanceof Date) return 'date';
        if (value instanceof Map) return 'map';
        if (value instanceof Set) return 'set';
        if (Array.isArray(value)) return 'array';
        return typeof value;
    }

    /**
     * Converts a supported value into a JSON-compatible representation.
     * @param {*} value - Value value.
     */
    serializeValue(value) {
        if (value === undefined) return null;
        if (value instanceof Date) return value.toISOString();
        if (value instanceof Map) return Array.from(value.entries());
        if (value instanceof Set) return Array.from(value);
        return value;
    }

    /**
     * Restores a value from its stored type and representation.
     * @param {*} type - Type value.
     * @param {*} value - Value value.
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
     * Returns a debounced callback that runs after calls stop for `delay` ms.
     * By default it prevents the triggering event's default action; pass false
     * for input/change handlers where preventing the event is not desired.
     * @param {Function} callBack - Function to invoke after the quiet period.
     * @param {number} delay - Debounce delay in milliseconds.
     * @param {boolean} prevent - Whether to call preventDefault() on the event.
     * @returns {Function} Debounced event callback.
     */
    deBounce(callBack, delay = 100, prevent = true) {
        if (typeof callBack !== 'function') {
            throw new TypeError('deBounce expects a function.');
        }
        const safeDelay = Number.isFinite(Number(delay)) ? Math.max(0, Number(delay)) : 100;
        let timeout;
        return function(e) {

            if (prevent) {
                if (e && typeof e.preventDefault === 'function') {
                    e.preventDefault();
                }
            }

            clearTimeout(timeout);

            const context = this;
            const args = arguments;

            timeout = setTimeout(() => callBack.apply(context, args), safeDelay);
        };
    }

    /**
     * Displays or removes the shared loading overlay.
     * @param {*} status - Status value.
     * @param {*} value - Value value.
     */
    showBusy(status, value) {
        const thisInstance = this;

        if (thisInstance.isMatch(status, 1) || thisInstance.isMatch(status, true)) {
            if (thisInstance.busyHideTimer) {
                clearTimeout(thisInstance.busyHideTimer);
                thisInstance.busyHideTimer = null;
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
            if (thisInstance.busyHideTimer) clearTimeout(thisInstance.busyHideTimer);
            thisInstance.busyHideTimer = setTimeout(function() {
                if (thisInstance.busyCount > 0) return;
                const processingDivs = document.querySelectorAll('div.iweby-processing');
                processingDivs.forEach(function(div) { div.remove(); });
                thisInstance.busyHideTimer = null;
            }, microsecond);
        }
    }

    /**
     * Scrolls the page to a selected element.
     * @param {*} element - Element value.
     * @param {*} offset - Offset value.
     * @param {*} callBack - CallBack value.
     */
    scrollTo(element, offset, callBack) {
        const thisInstance = this;
        const targetElement = document.querySelector(element);

        let elementScrollTopValue = 0;
        if (targetElement) {
            offset = (thisInstance.isValue(offset)) ? parseInt(offset) : 80;
            elementScrollTopValue = Math.max(0, parseInt(targetElement.getBoundingClientRect().top) + window.pageYOffset - offset);
        }

        window.scrollTo({
            top: elementScrollTopValue,
            behavior: 'smooth'
        });

        setTimeout(function() {
            if (Math.abs(window.pageYOffset - elementScrollTopValue) <= 1) {
                if ((typeof callBack) === 'function') {
                    callBack();
                }
            }
        }, 100);
    }

    /**
     * Builds the current URL with optional query parameters.
     * @param {*} extra - Extra value.
     */
    getURL(extra) {
        const thisInstance = this;
        return (window.location.href.split('?')[0]).toString() + ((thisInstance.isValue(extra)) ? ('/' + extra) : '');
    }

    /**
     * Reads a query-string parameter from the current URL.
     * @param {*} name - Name value.
     */
    getURLParam(name) {
        const thisInstance = this;

        let param = '';
        if (thisInstance.isValue(name)) {
            let urlParams = window.location.search.substring(1).split('&');
            for (let i = 0; i < parseInt(urlParams.length); i++) {
                let currentParam = urlParams[i].split('=');
                let currentParamIndex = currentParam[0];
                let currentParamValue = currentParam[1];
                if (thisInstance.isValue(currentParamIndex) && thisInstance.isValue(currentParamValue)) {
                    if (thisInstance.isMatch(currentParamIndex, name)) {
                        param = currentParamValue;
                        break;
                    }
                }
            }
        }
        return param;
    }

    /**
     * Returns a random integer within the inclusive range.
     * @param {*} min - Min value.
     * @param {*} max - Max value.
     */
    randomNum(min, max) {
        const thisInstance = this;

        if (!thisInstance.isValue(min) || parseInt(min) < 0) {
            min = 0;
        }
        if (!thisInstance.isValue(max) || parseInt(max) < 1) {
            max = 1;
        }
        min = parseInt(min);
        max = parseInt(max);
        if (parseInt(min) > parseInt(max)) {
            min = 0;
            max = 1;
        }
        return parseInt(Math.random() * (max + 1 - min) + min);
    }

    /**
     * Generates a random alphanumeric string.
     * @param {*} length - Length value.
     */
    randomString(length) {
        const thisInstance = this;

        const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXTZabcdefghiklmnopqrstuvwxyz";
        if (!thisInstance.isNumber(length)) {
            length = 8;
        }

        let result = '';
        for (let i = 0; i < length; i++) {
            let rnum = Math.floor(Math.random() * chars.length);
            result += chars.substring(rnum, rnum + 1);
        }
        return result;
    }

    /**
     * Generates a password containing uppercase, lowercase, and numeric characters.
     * Requires Web Crypto and throws when a cryptographically secure random source
     * is unavailable. Unlike randomString(), this method never falls back to Math.random.
     * @param {number} length - Desired password length (minimum 3).
     * @returns {string} Generated password.
     */
    randomPassword(length) {
        const thisInstance = this;

        const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const lowercase = 'abcdefghijklmnopqrstuvwxyz';
        const numbers = '0123456789';

        if (!thisInstance.isNumber(length)) {
            length = 8;
        }

        length = Math.max(3, Math.floor(Number(length)) || 8);
        const allChars = uppercase + lowercase + numbers;
        // Passwords are security-sensitive: fail closed if a cryptographically
        // secure random source is unavailable instead of silently using Math.random.
        if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
            throw new Error('Secure random generation is unavailable. Use HTTPS in a modern browser.');
        }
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
        while (chars.length < length) chars.push(allChars[secureIndex(allChars.length)]);

        for (let i = chars.length - 1; i > 0; i--) {
            const j = secureIndex(i + 1);
            [chars[i], chars[j]] = [chars[j], chars[i]];
        }
        return chars.join('');
    }

    /**
     * Applies best-effort legacy text cleanup to input/textarea values.
     *
     * IMPORTANT: regular-expression cleanup cannot reliably sanitize HTML or
     * prevent XSS. This helper is not a security boundary. Escape output for its
     * destination context and sanitize rich HTML with a dedicated sanitizer.
     * @param {boolean} ignore_script_iframe - Skip the script/iframe patterns.
     */
    filterMaliciousCode(ignore_script_iframe = false) {
        const thisInstance = this;
        thisInstance.maliciousInputFilterIgnoreScriptIframe = Boolean(ignore_script_iframe);
        if (thisInstance.maliciousInputFilterBound) return;
        thisInstance.maliciousInputFilterBound = true;

        const buildDangerousPatterns = () => {
            const patterns = [
                /<script\b[^>]*>[\s\S]*?<\/script>/gi,
                /<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi,
                /<(input|textarea|select|form)\b[^>]*>[\s\S]*?<\/?(input|textarea|select|form)\b[^>]*>/gi,
                /\b((javascript|vbscript|wscript|jscript|vbs)\s*:\s*["\']?\s*\w+\s*\([^)]*\)\s*[,;]?["\']?)/gi,
                /\b((document|(document\.)?window)\.(location|on\w*))/gi,
                /\b(expression\s*\([^)]*\)\s*[,;]?)/gi,
                /\b(Redirect\s+30\d)/gi,
                /\b(on\w+\s*=\s*["\']?\s*\w+\s*\(.*\)\s*[,;]?["\']?)/gi
            ];
            return thisInstance.maliciousInputFilterIgnoreScriptIframe ? patterns.slice(2) : patterns;
        };

        const filterInputValue = (value) => {
            let filtered = String(value);
            buildDangerousPatterns().forEach((pattern) => {
                filtered = filtered.replace(pattern, '');
            });
            return filtered;
        };

        document.addEventListener('input', function(event) {
            const target = event.target;
            if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;

            const original = target.value;
            const filtered = filterInputValue(original);
            if (filtered !== original) {
                target.value = filtered;
                target.dispatchEvent(new Event('input', { bubbles: true }));
            }
        });
    }

    /**
     * Writes the library copyright and license notice to the console.
     * @returns {void}
     */
    copyright() {
        const startYear = 2023;
        const currentYear = new Date().getFullYear();
        const yearText = (startYear === currentYear) ? `${currentYear}` : `${startYear}–${currentYear}`;
        const author = 'KaiyunChan';
        const text = [
            'iWeby Kit - to easily build web applications with the most commonly used features already included.',
            'Copyright © ' + yearText+ ' ' + author,
            'License: Personal/educational use only. Modifications and commercial use require permission.',
        ];
        console.log(`%c${text.join('\n')}`, 'color: #525896; font-weight: bold;');
    }
}

/**
 * Legacy MD5 digest implementation kept only for compatibility with existing
 * identifiers and server integrations. Never use this class for password
 * hashing, message authentication, digital signatures, or encryption.
 */
class iMD5 {
    /**
     * Creates a new instance and initializes its internal state.
     */
    constructor() {

        this.hexChr = '0123456789abcdef'.split('');
    }

    /**
     * Adds two 32-bit values using the MD5 arithmetic rules.
     * @param {*} a - A value.
     * @param {*} b - B value.
     */
    add32(a, b) {
        return (a + b) & 0xFFFFFFFF;
    }

    /**
     * Executes a common MD5 round operation.
     * @param {*} q - Q value.
     * @param {*} a - A value.
     * @param {*} b - B value.
     * @param {*} x - X value.
     * @param {*} s - S value.
     * @param {*} t - T value.
     */
    cmn(q, a, b, x, s, t) {
        return this.add32(
            (this.add32(this.add32(a, q), this.add32(x, t)) << s) |
            (this.add32(this.add32(a, q), this.add32(x, t)) >>> (32 - s)),
            b
        );
    }

    /**
     * Executes the MD5 F round operation.
     * @param {*} a - A value.
     * @param {*} b - B value.
     * @param {*} c - C value.
     * @param {*} d - D value.
     * @param {*} x - X value.
     * @param {*} s - S value.
     * @param {*} t - T value.
     */
    ff(a, b, c, d, x, s, t) {
        return this.cmn((b & c) | ((~b) & d), a, b, x, s, t);
    }

    /**
     * Executes the MD5 G round operation.
     * @param {*} a - A value.
     * @param {*} b - B value.
     * @param {*} c - C value.
     * @param {*} d - D value.
     * @param {*} x - X value.
     * @param {*} s - S value.
     * @param {*} t - T value.
     */
    gg(a, b, c, d, x, s, t) {
        return this.cmn((b & d) | (c & (~d)), a, b, x, s, t);
    }

    /**
     * Executes the MD5 H round operation.
     * @param {*} a - A value.
     * @param {*} b - B value.
     * @param {*} c - C value.
     * @param {*} d - D value.
     * @param {*} x - X value.
     * @param {*} s - S value.
     * @param {*} t - T value.
     */
    hh(a, b, c, d, x, s, t) {
        return this.cmn(b ^ c ^ d, a, b, x, s, t);
    }

    /**
     * Executes the MD5 I round operation.
     * @param {*} a - A value.
     * @param {*} b - B value.
     * @param {*} c - C value.
     * @param {*} d - D value.
     * @param {*} x - X value.
     * @param {*} s - S value.
     * @param {*} t - T value.
     */
    ii(a, b, c, d, x, s, t) {
        return this.cmn(c ^ (b | (~d)), a, b, x, s, t);
    }

    /**
     * Processes one 512-bit block in the MD5 state.
     * @param {*} x - X value.
     * @param {*} k - K value.
     */
    md5cycle(x, k) {
        let a = x[0], b = x[1], c = x[2], d = x[3];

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
     * Computes the MD5 state for a complete input string.
     * @param {*} s - S value.
     */
    md51(s) {
        let n = s.length;

        let state = [1732584193, -271733879, -1732584194, 271733878];
        let i;

        for (i = 64; i <= s.length; i += 64) {
            this.md5cycle(state, this.md5blk(s.substring(i - 64, i)));
        }

        s = s.substring(i - 64);

        let tail = new Array(16).fill(0);
        for (i = 0; i < s.length; i++) {
            tail[i >> 2] |= s.charCodeAt(i) << ((i % 4) << 3);
        }

        tail[i >> 2] |= 0x80 << ((i % 4) << 3);

        if (i > 55) {
            this.md5cycle(state, tail);
            tail = new Array(16).fill(0);
        }

        tail[14] = n * 8;

        this.md5cycle(state, tail);

        return state;
    }

    /**
     * Converts a 64-byte string block into MD5 words.
     * @param {*} s - S value.
     */
    md5blk(s) {
        let md5blks = [];
        for (let i = 0; i < 64; i += 4) {
            md5blks[i >> 2] =
                s.charCodeAt(i) +
                (s.charCodeAt(i + 1) << 8) +
                (s.charCodeAt(i + 2) << 16) +
                (s.charCodeAt(i + 3) << 24);
        }
        return md5blks;
    }

    /**
     * Converts a 32-bit word into hexadecimal text.
     * @param {*} n - N value.
     */
    rhex(n) {
        let s = '';
        for (let j = 0; j < 4; j++) {

            s += this.hexChr[(n >> (j * 8 + 4)) & 0x0F] +
                 this.hexChr[(n >> (j * 8)) & 0x0F];
        }
        return s;
    }

    /**
     * Converts an MD5 state array into a hexadecimal digest.
     * @param {*} x - X value.
     */
    hex(x) {
        for (let i = 0; i < x.length; i++) {
            x[i] = this.rhex(x[i]);
        }
        return x.join('');
    }

    /**
     * Returns the MD5 digest of the supplied string.
     * @param {*} s - S value.
     */
    hash(s) {
        return this.hex(this.md51(s));
    }
}

/**
 * Date input enhancement. It reads optional data-min, data-max,
 * data-disabled-date, and data-disabled-week attributes from each input.
 * The selected value is written back in the configured dateFormat.
 */
class iDatePicker {

    /**
     * Creates a new instance and initializes its internal state.
     * @param {*} lang - Lang value.
     * @param {*} dateFormat - DateFormat value.
     */
    constructor(lang = 'en', dateFormat = 'YYYY-MM-DD') {
        this.lang = lang;
        this.dateFormat = dateFormat;
        this.calendarElement;
        this.currentDate = new Date();
        this.selectedDate;
        this.minDate;
        this.maxDate;
        this.activeInputElement;
        this.disabledDates = [];
        this.disabledWeekdays = [];

        document.addEventListener('click', (e) => {
            const target = e.target instanceof Element ? e.target : e.target && e.target.parentElement;
            if (!target) return;
            if (this.calendarElement &&
                !target.closest('input.idatepicker') &&
                !target.closest('div.idatepicker-calendar') &&
                target.id !== 'idatepicker-prev-month' &&
                target.id !== 'idatepicker-next-month') {
                this.hideCalendar();
            }
            else if (target.closest('input.idatepicker')) {
                this.onFocusInput(target.closest('input.idatepicker'));
            }
        });
    }

    /**
     * Renders the component into the provided elements.
     * @param {*} elements - Elements value.
     * @returns {void}
     */
    render(elements) {
        const inputElements = document.querySelectorAll(elements);
        if (inputElements) {
            inputElements.forEach((inputElement) => {
                if (!inputElement.classList.contains('idatepicker')) {
                    inputElement.type = 'text';
                    inputElement.classList.add('idatepicker');
                }
            });
        }
    }

    /**
     * Handles focus on the associated input element.
     * @param {*} inputElement - InputElement value.
     */
    onFocusInput(inputElement) {
        let inputValue = inputElement.value;

        if (!(inputValue && this.isValidDateFormat(inputValue))) {
            inputValue = this.formatDate(new Date());
        }

        this.currentDate = this.parseDate(inputValue);
        this.selectedDate = new Date(this.currentDate);

        const minAttr = inputElement.getAttribute('data-min');
        this.minDate = minAttr ? minAttr.trim() : null;
        if (this.minDate && !this.isValidDateFormat(this.minDate)) {
            console.warn('iDatePicker: Ignoring invalid data-min value:', this.minDate);
            this.minDate = null;
        } else if (this.minDate && !this.isRealDateString(this.minDate)) {
            console.warn('iDatePicker: Ignoring impossible data-min date:', this.minDate);
            this.minDate = null;
        }

        const maxAttr = inputElement.getAttribute('data-max');
        this.maxDate = maxAttr ? maxAttr.trim() : null;
        if (this.maxDate && !this.isValidDateFormat(this.maxDate)) {
            console.warn('iDatePicker: Ignoring invalid data-max value:', this.maxDate);
            this.maxDate = null;
        } else if (this.maxDate && !this.isRealDateString(this.maxDate)) {
            console.warn('iDatePicker: Ignoring impossible data-max date:', this.maxDate);
            this.maxDate = null;
        }

        const disabledDatesAttr = inputElement.getAttribute('data-disabled-date');
        this.disabledDates = disabledDatesAttr ? disabledDatesAttr.split(',').map(d => d.trim()) : [];

        const disabledWeekdaysAttr = inputElement.getAttribute('data-disabled-week');
        this.disabledWeekdays = disabledWeekdaysAttr ? disabledWeekdaysAttr.split(',').map(d => parseInt(d.trim())) : [];

        this.activeInputElement = inputElement;
        this.showCalendar(inputElement);
    }

    /**
     * Opens the date calendar for an input element.
     * @param {*} inputElement - InputElement value.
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

    /**
     * Closes the date calendar.
     * @returns {void}
     */
    hideCalendar() {
        if (this.calendarElement) {
            this.calendarElement.remove();
            this.calendarElement = null;
        }
    }

    /**
     * Builds the calendar view for the active month.
     */
    buildCalendar() {
        const currentYear = this.currentDate.getFullYear();
        const currentMonth = this.currentDate.getMonth();
        this.calendarElement.innerHTML = '';

        const headerDiv = this.createHeader();
        const table = this.createCalendarTable(currentYear, currentMonth);

        this.calendarElement.appendChild(headerDiv);
        this.calendarElement.appendChild(table);
    }

    /**
     * Creates the calendar header and navigation controls.
     * @returns {void}
     */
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
        monthYearSpan.textContent = this.currentDate.toLocaleString(this.lang === 'en' ? 'en' : 'zh', {
            month: 'short'
        }) + ' / ' + this.currentDate.getFullYear();

        const nextButton = this.createButton('🞂', 'idatepicker-next-month', () => this.changeMonth(1));

        headerDiv.appendChild(prevButton);
        headerDiv.appendChild(monthYearSpan);
        headerDiv.appendChild(nextButton);

        return headerDiv;
    }

    /**
     * Creates a calendar button and attaches its action.
     * @param {*} text - Text value.
     * @param {*} id - Id value.
     * @param {*} onClick - OnClick value.
     */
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

    /**
     * Moves the calendar by the specified month offset.
     * @param {*} delta - Delta value.
     */
    changeMonth(delta) {
        // Move from the first day to avoid month overflow for dates like Jan 31.
        this.currentDate.setDate(1);
        this.currentDate.setMonth(this.currentDate.getMonth() + Number(delta || 0));
        this.buildCalendar();
    }

    /**
     * Creates the calendar grid for the specified month.
     * @param {*} year - Year value.
     * @param {*} month - Month value.
     */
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

    /**
     * Creates the calendar weekday header.
     * @returns {void}
     */
    createTableHeader() {
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');
        const days = (this.lang === 'en') ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['日', '一', '二', '三', '四', '五', '六'];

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

    /**
     * Creates the calendar day cells.
     * @param {*} year - Year value.
     * @param {*} month - Month value.
     */
    createTableBody(year, month) {
        const tbody = document.createElement('tbody');
        const firstDayOfMonth = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        const prevMonthDays = new Date(year, month, 0).getDate();
        let startDay = prevMonthDays - firstDayOfMonth + 1;

        let day = 1;
        let nextMonthDay = 1;

        for (let rowIndex = 0; rowIndex < 6; rowIndex++) {
            const row = document.createElement('tr');

            for (let colIndex = 0; colIndex < 7; colIndex++) {
                let td;

                if (rowIndex === 0 && colIndex < firstDayOfMonth) {

                    const dateObj = this.formatDate(new Date(year, month - 1, startDay++));
                    td = this.createDateCell(startDay - 1, dateObj, true);
                }
                else if (day > daysInMonth) {

                    const dateObj = this.formatDate(new Date(year, month + 1, nextMonthDay));
                    td = this.createDateCell(nextMonthDay++, dateObj, true);
                }
                else {

                    const dateObj = this.formatDate(new Date(year, month, day));
                    td = this.createDateCell(day++, dateObj, false);
                }

                row.appendChild(td);
            }

            tbody.appendChild(row);
        }

        return tbody;
    }

    /**
     * Creates one date cell and applies its state.
     * @param {*} day - Day value.
     * @param {*} dateObj - DateObj value.
     * @param {*} isOtherMonth - IsOtherMonth value.
     */
    createDateCell(day, dateObj, isOtherMonth) {
        let canSelect = true;
        let isHoliday = false;
        const dateObjParsed = this.parseDate(dateObj);

        const candidateTimestamp = dateObjParsed.getTime();
        // data-min/data-max are normalized once in onFocusInput(), avoiding repeated
        // validation and console warnings for each of the 42 calendar cells.
        if (this.minDate !== null) {
            const minTimestamp = this.parseDate(this.minDate).getTime();
            if (Number.isFinite(minTimestamp) && candidateTimestamp < minTimestamp) canSelect = false;
        }
        if (this.maxDate !== null) {
            const maxTimestamp = this.parseDate(this.maxDate).getTime();
            if (Number.isFinite(maxTimestamp) && candidateTimestamp > maxTimestamp) canSelect = false;
        }

        if (this.disabledDates.length > 0) {
            const dateStr = this.formatDate(dateObjParsed);
            if (this.disabledDates.some(disabledDate => {
                if (disabledDate.includes('*')) {
                    // Treat `*` as a wildcard, but escape every other regex
                    // metacharacter because this value comes from a DOM attribute.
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

        if (this.disabledWeekdays.length > 0) {
            const weekday = dateObjParsed.getDay();
            if (this.disabledWeekdays.includes(weekday)) {
                canSelect = false;
                isHoliday = true;
            }
        }

        const td = this.createElement('td', {
            backgroundColor: (isHoliday ? '#f6f6f6' : this.selectedDate && dateObj === this.formatDate(this.selectedDate) ? '#1da1f2' : ''),
            width: '36px',
            height: '28px',
            fontSize: '12px',
            color: ((!canSelect || isOtherMonth)  ? (isHoliday ? '#f93a37' : '#aaa') : (this.selectedDate && dateObj === this.formatDate(this.selectedDate) ? '#fff' : '')),
            padding: '4px',
            border: '2px solid #e6e6e6',
            boxSizing: 'border-box',
            textAlign: 'center',
            cursor: 'pointer'
        });
        td.dataset.date = dateObj;
        td.textContent = day;

        if(canSelect) {
            td.addEventListener('click', () => this.onDateSelect(dateObj));
        }
        return td;
    }

    /**
     * Applies a selected date to the active input.
     * @param {*} dateObj - DateObj value.
     */
    onDateSelect(dateObj) {
        const selectedDate = this.parseDate(dateObj);
        if (this.activeInputElement && Number.isFinite(selectedDate.getTime())) {
            this.activeInputElement.value = this.formatDate(selectedDate);
            this.activeInputElement.dispatchEvent(new Event('change', {
                bubbles: true
            }));
            this.selectedDate = selectedDate;
            this.buildCalendar();
            this.hideCalendar();
        }
    }

    /**
     * Creates a DOM element with the requested styles and class.
     * @param {*} tag - Tag value.
     * @param {*} styles - Styles value.
     * @param {*} className - ClassName value.
     */
    createElement(tag, styles = {}, className) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        Object.assign(el.style, styles);
        return el;
    }

    /**
     * Checks both the configured date layout and the actual calendar date.
     * Shape-only checks are insufficient because JavaScript normalizes dates
     * such as 2025-02-31 into a different month.
     */
    isValidDateFormat(dateString) {
        if (typeof dateString !== 'string') return false;
        const format = String(this.dateFormat || 'YYYY-MM-DD').toUpperCase();
        if (format === 'DD/MM/YYYY') return this.isRealDateString(dateString, 'd/m/Y');
        if (format === 'MM/DD/YYYY') return this.isRealDateString(dateString, 'm/d/Y');
        return this.isRealDateString(dateString, 'Y-m-d');
    }

    /**
     * Local helper used by the date picker (kept independent of iwebyKit).
     * It validates the date components without timezone-dependent parsing.
     */
    isRealDateString(value, order) {
        const patterns = {
            'Y-m-d': /^(\d{4})-(\d{2})-(\d{2})$/,
            'd/m/Y': /^(\d{2})\/(\d{2})\/(\d{4})$/,
            'm/d/Y': /^(\d{2})\/(\d{2})\/(\d{4})$/
        };
        const match = String(value).match(patterns[order]);
        if (!match) return false;
        const parts = order === 'Y-m-d'
            ? { year: +match[1], month: +match[2], day: +match[3] }
            : order === 'd/m/Y'
                ? { day: +match[1], month: +match[2], year: +match[3] }
                : { month: +match[1], day: +match[2], year: +match[3] };
        const date = new Date(0);
        date.setHours(0, 0, 0, 0);
        date.setFullYear(parts.year, parts.month - 1, parts.day);
        return parts.year >= 1 && date.getFullYear() === parts.year &&
            date.getMonth() === parts.month - 1 && date.getDate() === parts.day;
    }

    /**
     * Parses a date string into a Date instance.
     * @param {*} dateString - DateString value.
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
     * Formats a Date instance for the date-picker input.
     * @param {*} date - Date value.
     */
    formatDate(date) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');

        const dateFormat = String(this.dateFormat || 'YYYY-MM-DD').toUpperCase();
        if (dateFormat === 'DD/MM/YYYY') return day + '/' + month + '/' + year;
        if (dateFormat === 'MM/DD/YYYY') return month + '/' + day + '/' + year;
        return year + '-' + month + '-' + day;
    }
}

/**
 * Time input enhancement. Supported attributes include data-start (HHMM),
 * data-end (HHMM), data-interval (minutes), and data-disabled-range
 * (comma-separated HH:MM-HH:MM ranges).
 */
class iTimePicker {
    /**
     * Creates a new instance and initializes its internal state.
     */
    constructor() {
        this.activeInput = null;
        this.disabledTimeRanges = [];
        this.pickerElement = null;

        document.addEventListener('click', (e) => {
            const target = e.target instanceof Element ? e.target : e.target && e.target.parentElement;
            if (!target) return;
            if (!target.closest('input.itimepicker') &&
                !target.closest('div.time-picker-list')) {
                this.hidePicker();
            }
            else if (target.closest('input.itimepicker')) {
                const input = target.closest('input.itimepicker');
                this.showTimePicker(input);
                this.formatInputTime(input);
            }
        });
    }

    /**
     * Renders the component into the provided elements.
     * @param {*} elements - Elements value.
     * @returns {void}
     */
    render(elements) {
        const inputElements = document.querySelectorAll(elements);
        if (inputElements) {
            inputElements.forEach((inputElement) => {
                if (!inputElement.classList.contains('itimepicker')) {
                    inputElement.type = 'text';
                    inputElement.classList.add('itimepicker');
                    inputElement.placeholder = 'HH:MM';
                }
            });
        }
    }

    /**
     * Opens the time picker for the supplied input.
     * @param {*} input - Input value.
     */
    showTimePicker(input) {
        this.hidePicker();

        this.activeInput = input;

        // Parse and validate user-configurable ranges before rendering options.
        // Invalid values fall back to a safe default instead of freezing the UI.
        const parseClock = (raw, fallback) => {
            const value = raw === null || raw.trim() === '' ? fallback : Number(raw);
            if (!Number.isInteger(value)) return fallback;
            const hour = Math.floor(value / 100);
            const minute = value % 100;
            return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59
                ? value
                : fallback;
        };
        const startTime = parseClock(input.getAttribute('data-start'), 600);
        const endTime = parseClock(input.getAttribute('data-end'), 2200);
        const rawInterval = Number(input.getAttribute('data-interval'));
        const interval = Number.isInteger(rawInterval) && rawInterval >= 1 && rawInterval <= 60
            ? rawInterval
            : 5;

        const disabledRangesAttr = input.getAttribute('data-disabled-range');
        this.disabledTimeRanges = this.parseDisabledRanges(disabledRangesAttr);

        const picker = this.createPicker(startTime, endTime, interval);
        document.body.appendChild(picker);
        this.pickerElement = picker;

        const { top, left, height } = input.getBoundingClientRect();
        picker.style.position = 'absolute';
        picker.style.top = (top + window.scrollY + height) + 'px';
        picker.style.left = (left + window.scrollX) + 'px';
    }

    /**
     * Closes the time picker.
     * @returns {void}
     */
    hidePicker() {
        if (this.pickerElement) {
            this.pickerElement.remove();
            this.pickerElement = null;
        }

        const picker = document.querySelector('div.time-picker-list');
        if (picker) {
            picker.remove();
        }
    }

    /**
     * Builds the time-picker options for the requested range.
     * @param {*} startTime - StartTime value.
     * @param {*} endTime - EndTime value.
     * @param {*} interval - Interval value.
     */
    createPicker(startTime, endTime, interval) {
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

            Object.assign(timeOption.style, {
                padding: '8px 12px',
                cursor: isDisabled ? 'not-allowed' : 'pointer',
                borderBottom: '1px solid #f0f0f0',
                color: isDisabled ? '#aaa' : '#333',
                backgroundColor: isDisabled ? '#f5f5f5' : 'transparent',
                transition: 'background-color 0.15s ease'
            });

            if (!isDisabled) {
                timeOption.addEventListener('mouseenter', () => {
                    timeOption.style.backgroundColor = '#e8f4fd';
                });
                timeOption.addEventListener('mouseleave', () => {
                    timeOption.style.backgroundColor = 'transparent';
                });

                timeOption.addEventListener('click', () => {
                    if (this.activeInput) {
                        this.activeInput.value = time;
                        this.activeInput.dispatchEvent(new Event('change', {
                            bubbles: true
                        }));
                        this.activeInput.dispatchEvent(new Event('input', {
                            bubbles: true
                        }));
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
     * Generates the selectable time list using minute offsets.
     *
     * Using one monotonically increasing minute counter avoids an infinite loop
     * when interval is zero/negative and preserves intervals across hour changes
     * (for example, every 7 minutes remains a 7-minute step at 01:02, 01:09...).
     * A single-day range is supported; overnight ranges must be represented by
     * two separate pickers because a time value alone has no date component.
     *
     * @param {number} startTime - Start time as HHMM (for example 600).
     * @param {number} endTime - End time as HHMM (for example 2200).
     * @param {number} interval - Positive interval in minutes, 1 through 60.
     * @returns {string[]} Time values in HH:MM format.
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

        for (let totalMinutes = startMinutes; totalMinutes <= endMinutes; totalMinutes += interval) {
            const hour = Math.floor(totalMinutes / 60);
            const minute = totalMinutes % 60;
            times.push(this.formatTime(hour, minute));
        }
        return times;
    }

    /**
     * Formats a duration in seconds as a clock value.
     * @param {*} hour - Hour value.
     * @param {*} minute - Minute value.
     */
    formatTime(hour, minute) {
        const formattedHour = String(hour).padStart(2, '0');
        const formattedMinute = String(minute).padStart(2, '0');
        return formattedHour + ':' + formattedMinute;
    }

    /**
     * Normalizes a time string for display.
     * @param {*} input - Input value.
     */
    formatInputTime(input) {
        if (!input || typeof input.value !== 'string') return;
        const value = input.value.replace(/\D/g, '');
        if (value.length > 4) return;

        if (value.length === 4) {
            const hour = parseInt(value.slice(0, 2));
            const minute = parseInt(value.slice(2, 4));

            if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
                input.value = this.formatTime(hour, minute);
            }
        }
    }

    /**
     * Parses disabled time ranges from the input configuration.
     * @param {*} disabledRangesAttr - DisabledRangesAttr value.
     */
    parseDisabledRanges(disabledRangesAttr) {
        if (!disabledRangesAttr) return [];

        const ranges = [];
        const rangeStrings = disabledRangesAttr.split(',').map(s => s.trim());

        rangeStrings.forEach(rangeStr => {
            const parts = rangeStr.split('-');
            if (parts.length === 2) {
                const start = this.timeToMinutes(parts[0].trim());
                const end = this.timeToMinutes(parts[1].trim());
                if (start !== null && end !== null && start < end) {
                    ranges.push({ start, end });
                } else {
                    console.warn('iTimePicker: Invalid disabled range format:', rangeStr);
                }
            }
        });

        return ranges;
    }

    /**
     * Converts a time string into minutes after midnight.
     * @param {*} timeStr - TimeStr value.
     */
    timeToMinutes(timeStr) {
        if (typeof timeStr !== 'string') return null;
        const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
        if (!match) return null;
        const hour = Number(match[1]);
        const minute = Number(match[2]);
        if (hour >= 0 && hour < 24 && minute >= 0 && minute < 60) {
            return hour * 60 + minute;
        }
        return null;
    }

    /**
     * Checks whether a time value falls within a disabled range.
     * @param {*} timeStr - TimeStr value.
     */
    isTimeDisabled(timeStr) {
        if (this.disabledTimeRanges.length === 0) return false;

        const timeMinutes = this.timeToMinutes(timeStr);
        if (timeMinutes === null) return false;

        for (const range of this.disabledTimeRanges) {
            if (timeMinutes >= range.start && timeMinutes < range.end) {
                return true;
            }
        }

        return false;
    }

    /**
     * Returns the currently selected time value.
     */
    getValue() {
        return this.activeInput ? this.activeInput.value : '';
    }

    /**
     * Sets the selected time value.
     * @param {*} time - Time value.
     */
    setValue(time) {
        if (!this.activeInput || typeof time !== 'string' ||
            !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
            return false;
        }
        this.activeInput.value = time;
        this.activeInput.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }
}

/**
 * URL-driven pagination widget. It preserves existing query parameters and
 * adds/updates the `page` parameter when the user selects another page.
 */
class iPagination {

    /**
     * Creates a new instance and initializes its internal state.
     * @param {*} el - El value.
     * @param {*} options - Options value.
     */
    constructor(el, options) {

        this.options = Object.assign({
            mode: 1,
            size: 5,
            total: 1,
            placeHolder: ''
        }, options);

        this.currentPage = 1;
        this.url = new URL(window.location.href);
        this.searchParams = new URLSearchParams(this.url.search);

        if (this.searchParams.has('page')) {
            const requestedPage = parseInt(this.searchParams.get('page'), 10);
            this.currentPage = Number.isFinite(requestedPage) ? Math.max(requestedPage, 1) : 1;
        }

        this.searchParams.delete('page');
        this.baseUrl = this.url.origin + this.url.pathname + '?' + this.searchParams.toString();

        this.renderPagination(el);
    }

    /**
     * Builds the URL for a requested page number.
     * @param {*} page - Page value.
     */
    createPageUrl(page) {
        return (this.baseUrl + '&page=' + page).replace('?&', '?');
    }

    /**
     * Navigates to the page entered by the user.
     * @param {*} inputElement - InputElement value.
     */
    jumpToPage(inputElement) {
        inputElement.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' || e.keyCode === 13) {
                const maxPage = Math.max(1, parseInt(inputElement.getAttribute('data-max'), 10) || 1);
                const requestedPage = parseInt(inputElement.value, 10) || 1;
                const jumpToPage = Math.min(Math.max(requestedPage, 1), maxPage);
                window.location.href = this.createPageUrl(jumpToPage);
            }
        });
    }

    /**
     * Creates a pagination DOM element.
     * @param {*} tag - Tag value.
     * @param {*} className - ClassName value.
     * @param {*} content - Content value.
     */
    createPaginationElement(tag, className = '', content = '') {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (content) element.innerHTML = content;
        return element;
    }

    /**
     * Renders the pagination controls.
     * @param {*} element - Element value.
     */
    renderPagination(element) {

        if (!element.querySelector('div.iweby-pagination')) {

            // Bound the number of visible page links and normalize bad data attributes.
            let pageSize = parseInt(element.getAttribute('data-size'), 10) || Number(this.options.size) || 5;
            pageSize = Math.min(50, Math.max(1, pageSize));
            let totalPage = parseInt(element.getAttribute('data-totalpage'), 10) || Number(this.options.total) || 1;
            totalPage = Math.max(1, totalPage);

            this.currentPage = Math.min(this.currentPage, totalPage);

            let firstPage = 1;
            let prevPage = Math.max(this.currentPage - 1, firstPage);
            let nextPage = Math.min(this.currentPage + 1, totalPage);
            let lastPage = totalPage;
            let diffPageNum = Math.floor(pageSize / 2);
            let startPageNum = Math.max(this.currentPage - diffPageNum, firstPage);
            let endPageNum = Math.min(this.currentPage + diffPageNum, lastPage);

            if (endPageNum - startPageNum + 1 < pageSize) {
                if (this.currentPage < firstPage + diffPageNum) {
                    endPageNum = Math.min(lastPage, startPageNum + pageSize - 1);
                } else {
                    startPageNum = Math.max(firstPage, endPageNum - pageSize + 1);
                }
            }

            if (totalPage > 1) {

                const paginationContainer = this.createPaginationElement('div', 'iweby-pagination');
                const paginationList = this.createPaginationElement('ul');

                const firstPageContent = Number(this.options.mode) === 2 && this.currentPage > diffPageNum
                    ? '<span>' + firstPage + '..</span>'
                    : '<i></i><i></i>';
                let firstPageLink = this.createPaginationElement('a', 'first', firstPageContent);
                firstPageLink.href = this.createPageUrl(firstPage);
                firstPageLink.title = 'First Page';

                if (this.currentPage === firstPage) {
                    firstPageLink.classList.add('disabled');
                    firstPageLink.href = 'javascript:void(0);';
                }
                let firstLi = this.createPaginationElement('li');
                firstLi.appendChild(firstPageLink);
                paginationList.appendChild(firstLi);

                let prevPageLink = this.createPaginationElement('a', 'prev', '<i></i>');
                prevPageLink.href = this.createPageUrl(prevPage);
                prevPageLink.title = 'Previous Page';
                if (this.currentPage === firstPage) {
                    prevPageLink.classList.add('disabled');
                    prevPageLink.href = 'javascript:void(0);';
                }
                let prevLi = this.createPaginationElement('li');
                prevLi.appendChild(prevPageLink);
                paginationList.appendChild(prevLi);

                for (let i = startPageNum; i <= endPageNum; i++) {
                    const isCurrent = i === this.currentPage;
                    let pageLink = this.createPaginationElement(
                        'a',
                        'num' + (isCurrent ? ' current' : ''),
                        '<span>' + i + '</span>'
                    );
                    pageLink.href = this.createPageUrl(i);
                    if (isCurrent) {
                        pageLink.href = 'javascript:void(0);';
                    }
                    let pageLi = this.createPaginationElement('li');
                    pageLi.appendChild(pageLink);
                    paginationList.appendChild(pageLi);
                }

                let nextPageLink = this.createPaginationElement('a', 'next', '<i></i>');
                nextPageLink.href = this.createPageUrl(nextPage);
                nextPageLink.title = 'Next Page';
                if (this.currentPage === lastPage) {
                    nextPageLink.classList.add('disabled');
                    nextPageLink.href = 'javascript:void(0);';
                }
                let nextLi = this.createPaginationElement('li');
                nextLi.appendChild(nextPageLink);
                paginationList.appendChild(nextLi);

                const lastPageContent = Number(this.options.mode) === 2 && this.currentPage < totalPage - diffPageNum
                    ? '<span>..' + lastPage + '</span>'
                    : '<i></i><i></i>';
                let lastPageLink = this.createPaginationElement('a', 'last', lastPageContent);
                lastPageLink.href = this.createPageUrl(lastPage);
                lastPageLink.title = 'Last Page';
                if (this.currentPage === lastPage) {
                    lastPageLink.classList.add('disabled');
                    lastPageLink.href = 'javascript:void(0);';
                }
                let lastLi = this.createPaginationElement('li');
                lastLi.appendChild(lastPageLink);
                paginationList.appendChild(lastLi);

                let inputLi = this.createPaginationElement('li');
                let jumpInput = this.createPaginationElement('input', 'jumpto_page');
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
        }
    }

    /**
     * Updates the total number of records or pages.
     * @param {*} newTotal - NewTotal value.
     * @param {*} element - Element value.
     */
    updateTotal(newTotal, element) {
        // Keep both the option and the data attribute in sync; renderPagination
        // reads data-totalpage first for backwards compatibility.
        const normalizedTotal = Math.max(1, parseInt(newTotal, 10) || 1);
        this.options.total = normalizedTotal;
        element.setAttribute('data-totalpage', String(normalizedTotal));

        const existing = element.querySelector('.iweby-pagination');
        if (existing) {
            existing.remove();
        }
        this.renderPagination(element);
    }

    /**
     * Returns the active page number.
     */
    getCurrentPage() {
        return this.currentPage;
    }

    /**
     * Changes the active page and refreshes the pagination view.
     * @param {*} page - Page value.
     */
    goToPage(page) {
        const totalPage = Math.max(1, parseInt(this.options.total, 10) || 1);
        const requestedPage = parseInt(page, 10) || 1;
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
        this._documentListeners = [];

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
        const modalClassName = this.options.className || this.options.ClassName;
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
        contentDiv.innerHTML = content;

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
        this._documentListeners.push(['mousemove', onMouseMove], ['mouseup', onMouseUp]);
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
            if (!isResizing) return;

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
        this._documentListeners.push(['mousemove', onMouseMove], ['mouseup', onMouseUp]);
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
        this._documentListeners.forEach(([eventType, handler]) => {
            document.removeEventListener(eventType, handler);
        });
        this._documentListeners = [];
        if (this.modal && this.modal.isConnected) this.modal.remove();
    }

    /**
     * Replaces the modal body with trusted HTML content.
     * @param {*} newContent - NewContent value.
     */
    setContent(newContent) {
        const contentDiv = this.modal.querySelector('.content');
        if (contentDiv) {
            contentDiv.innerHTML = newContent;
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
