/**
 * iwebyCalendar - Interactive calendar/scheduling component.
 *
 * Dates are stored internally as 'YYYY-MM-DD' strings to avoid UTC drift.
 * Times are stored as HHMM integers; arithmetic is done in minutes.
 *
 * @example
 * const calendar = new iwebyCalendar({
 *     elementID: 'myCalendar',
 *     lang: 'en',
 *     themeColor: '#525896',
 *     displayMode: 'week',
 *     date: '2024-12-25',
 *     startHm: 800,
 *     endHm: 2200,
 *     interval: 15,
 *     maxHeight: '600px',
 *     resources: '/api/resources',
 *     events: '/api/events',
 *     eventTemplate: (event) => `<strong>${event.title}</strong>`,
 *     eventClick: (event) => console.log(event)
 * }).init();
 *
 * Event shape:
 * { id, resourceId, targetDate:'YYYY-MM-DD', startHm:900, endHm:1000,
 *   title, description, content, short_content, background, textColor, allowEdit }
 */
class iwebyCalendar {
    constructor(config = {}) {
        this.selfObj = null;
        this.elementID = config.elementID || 'iwebycalendar';
        this.lang = config.lang || 'en';
        this.themeColor = config.themeColor || '#525896';
        this.displayMode = config.displayMode || 'day';
        this.displayDate = this.toYmdString(config.date || new Date());

        this.showList = false;
        this.startHm = config.startHm || 800;
        this.endHm = config.endHm || 2200;
        this.interval = config.interval || 5;
        this.maxHeight = config.maxHeight || 'none';

        this.resources = null;
        this.events = null;

        this.resourcesURL = config.resources || false;
        this.noResources = false;
        this.eventsURL = config.events || false;
        this.eventTemplate = config.eventTemplate || false;
        this.eventShortTemplate = config.eventShortTemplate || false;
        this.eventClick = config.eventClick || false;

        this.extraParas = config.extraParas || false;

        this.fixedCorner = null;
        this.fixedHeader = null;
        this.fixedLeft = null;
        this.fixedRight = null;
        this.timeSlots = null;

        this.loadingMask = null;
        this.listBtn = null;
        this.slotIndex = new Map();
    }

    // ---------------------------------------------------------------------
    // Date helpers (local time only; never touch UTC)
    // ---------------------------------------------------------------------

    /** Normalizes any input to 'YYYY-MM-DD'. */
    toYmdString(input) {
        if (input instanceof Date) return this.formatLocalYmd(input);
        const s = String(input).trim();
        const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
        return this.formatLocalYmd(new Date(s));
    }

    formatLocalYmd(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    /** Parses 'YYYY-MM-DD' as local midnight (avoids Date string UTC parsing). */
    parseYmdLocal(ymd) {
        const [y, m, d] = String(ymd).split('-').map(Number);
        return new Date(y, m - 1, d);
    }

    /** Returns the Sunday of the week containing dateStr. */
    getWeekStart(dateStr) {
        const d = this.parseYmdLocal(this.toYmdString(dateStr));
        d.setDate(d.getDate() - d.getDay());
        return this.formatLocalYmd(d);
    }

    // ---------------------------------------------------------------------
    // Time helpers (minutes are the unit of arithmetic)
    // ---------------------------------------------------------------------

    hmToMin(hm) {
        return Math.floor(hm / 100) * 60 + (hm % 100);
    }

    minToHm(min) {
        const m = ((min % 1440) + 1440) % 1440;
        return Math.floor(m / 60) * 100 + (m % 60);
    }

    /** Floors HHMM to the interval grid anchored at startHm. */
    alignToSlot(hm) {
        const base = this.hmToMin(this.startHm);
        const cur = this.hmToMin(hm);
        const interval = this.interval || 5;
        const steps = Math.floor((cur - base) / interval);
        return this.minToHm(base + steps * interval);
    }

    /** Returns the next slot after hm, using the given interval in minutes. */
    getNextTimeSlot(hm, interval) {
        return this.minToHm(this.hmToMin(hm) + interval);
    }

    // ---------------------------------------------------------------------
    // Initialization
    // ---------------------------------------------------------------------

    init(resources = null, events = null) {
        this.selfObj = document.getElementById(this.elementID);
        if (!this.selfObj) {
            throw new Error(`[iwebyCalendar] Element with ID "${this.elementID}" not found`);
        }

        if (localStorage.getItem('iwebycalendar_display_mode')) {
            this.displayMode = localStorage.getItem('iwebycalendar_display_mode');
        }

        Object.assign(this.selfObj.style, {
            position: 'relative',
            background: '#fff',
            fontFamily: 'Arial, sans-serif',
            fontSize: '13px',
            border: '1px solid #e6e6e6',
            boxSizing: 'border-box',
            overflow: 'hidden'
        });

        // Clear before re-init so repeated calls do not accumulate DOM.
        this.selfObj.innerHTML = '';

        this.addBaseStyle();

        this.resources = resources || this.resources;
        this.events = events || this.events;
        this.setupElements();

        if (resources === null && this.resourcesURL) {
            this.fetchData(this.resourcesURL, (data) => {
                this.resources = data;
                if (this.eventsURL) {
                    this.fetchData(this.eventsURL, (data2) => {
                        this.events = data2;
                        this.refresh();
                    });
                } else {
                    this.refresh();
                }
            });
        } else if (events === null && this.eventsURL) {
            this.fetchData(this.eventsURL, (data) => {
                this.events = data;
                this.refresh();
            });
        }

        return this;
    }

    refresh(resources, events) {
        const showDateEl = this.selfObj && this.selfObj.querySelector('.iwebycalendar-showdate');
        if (showDateEl) showDateEl.innerHTML = this.getDisplayDate();

        this.resources = resources || this.resources;
        this.events = events || this.events;

        this.showLoadingMask();

        try {
            if (this.resources === null && this.resourcesURL) {
                this.fetchData(this.resourcesURL, (data) => {
                    this.resources = data;
                    if (this.eventsURL) {
                        this.fetchData(this.eventsURL, (data2) => {
                            this.events = data2;
                            this.setupElements(true);
                        });
                    } else {
                        this.setupElements(true);
                    }
                });
            } else if (this.eventsURL) {
                this.fetchData(this.eventsURL, (data) => {
                    this.events = data;
                    this.setupElements(true);
                });
            } else {
                this.setupElements(true);
            }
        } catch (err) {
            // Always clear the mask on synchronous failure.
            console.error('[iwebyCalendar] refresh error:', err);
            this.hideLoadingMask();
        }
    }

    setupElements(renew = false) {
        if (!renew) {
            this.renderControls();
            this.renderBody();
            this.syncScroll();
        }
        this.setHeader();
        this.setLeft();
        this.setSlots();
        this.drawEvents(this.events);

        if (this.listBtn) {
            this.listBtn.style.background = this.showList ? this.themeColor : '#f6f6f6';
            this.listBtn.style.color = this.showList ? 'white' : '#222';
        }

        setTimeout(() => this.hideLoadingMask(), 300);
    }

    // ---------------------------------------------------------------------
    // Controls
    // ---------------------------------------------------------------------

    renderControls() {
        const controlsTable = this.createElement('table', { width: '100%' });
        const row = this.createElement('tr');
        row.append(
            this.createControlsLeftCell(),
            this.createControlsCenterCell(),
            this.createControlsRightCell()
        );
        controlsTable.appendChild(row);

        const controlsContainer = this.createElement('div', {
            position: 'relative',
            padding: '8px 4px',
            border: '1px solid #e6e6e6',
            boxSizing: 'border-box'
        });
        controlsContainer.appendChild(controlsTable);
        this.selfObj.appendChild(controlsContainer);
    }

    createControlsLeftCell() {
        const cell = this.createElement('td', { width: '30%', textAlign: 'left' });
        cell.append(
            this.createControlButton(this.lang === 'zh' ? '跳至' : 'Go To', () => this.showTodayDialog(), 'Go to date'),
            this.createControlButton(this.lang === 'zh' ? '前一個' : 'Prev', () => this.changeDate(-1), 'Previous period'),
            this.createControlButton(this.lang === 'zh' ? '後一個' : 'Next', () => this.changeDate(1), 'Next period')
        );
        return cell;
    }

    createControlsCenterCell() {
        const cell = this.createElement('td', { fontSize: '16px', textAlign: 'center' });
        // Class-based lookup keeps queries scoped to this instance.
        cell.innerHTML = `<strong class="iwebycalendar-showdate">${this.getDisplayDate()}</strong>`;
        return cell;
    }

    createControlsRightCell() {
        const cell = this.createElement('td', { width: '30%', textAlign: 'right' });

        const listBtn = this.createControlButton(
            this.lang === 'zh' ? '列表' : 'List',
            () => {
                this.showList = !this.showList;
                const right = this.selfObj.querySelector('div.fixedRight');
                if (!right) return;
                if (this.showList) {
                    right.style.transform = 'translateX(0px)';
                    listBtn.style.background = this.themeColor;
                    listBtn.style.color = 'white';
                } else {
                    right.style.transform = 'translateX(calc(100% + 4px))';
                    listBtn.style.background = '#f6f6f6';
                    listBtn.style.color = '#222';
                }
            },
            'Toggle list view'
        );
        this.listBtn = listBtn;
        cell.appendChild(listBtn);

        [
            { text: this.lang === 'zh' ? '月' : 'Month', mode: 'month' },
            { text: this.lang === 'zh' ? '週' : 'Week', mode: 'week' },
            { text: this.lang === 'zh' ? '日' : 'Day', mode: 'day' }
        ].forEach(({ text, mode }) => {
            cell.appendChild(this.createControlButton(text, () => this.changeMode(mode), `Switch to ${mode} view`));
        });

        return cell;
    }

    createControlButton(text, onClick, ariaLabel) {
        const button = this.createElement('button', {}, 'iwc-btn', {
            type: 'button',
            'aria-label': ariaLabel || text
        });
        button.textContent = text;
        button.onclick = onClick;
        return button;
    }

    showTodayDialog() {
        const existing = this.selfObj.querySelector('div.todaydialog');
        if (existing) { existing.remove(); return; }

        const div = this.createElement('div', {
            position: 'absolute',
            background: '#fff',
            top: '40px',
            left: '8px',
            padding: '8px',
            border: '2px solid #e6e6e6',
            boxSizing: 'border-box',
            borderRadius: '4px',
            overflow: 'hidden',
            zIndex: '5'
        }, 'todaydialog');

        const input = this.createElement('input', {
            border: '1px solid #e6e6e6',
            width: '140px',
            height: '28px',
            padding: '2px 8px',
            boxSizing: 'border-box'
        });
        input.type = 'date';
        input.placeholder = 'YYYY-MM-DD';
        input.value = this.displayDate;
        input.addEventListener('change', (e) => {
            const regex = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
            if (regex.test(e.target.value)) {
                this.displayDate = e.target.value;
                this.refresh();
                e.target.closest('div.todaydialog').remove();
            }
        });

        div.appendChild(input);
        this.selfObj.appendChild(div);
        input.focus();
    }

    changeDate(offset) {
        // Week view snaps to Sunday first so paging does not drift.
        if (this.displayMode === 'week') {
            const ws = this.parseYmdLocal(this.getWeekStart(this.displayDate));
            ws.setDate(ws.getDate() + offset * 7);
            this.displayDate = this.formatLocalYmd(ws);
        } else if (this.displayMode === 'day') {
            const d = this.parseYmdLocal(this.displayDate);
            d.setDate(d.getDate() + offset);
            this.displayDate = this.formatLocalYmd(d);
        } else {
            const d = this.parseYmdLocal(this.displayDate);
            d.setMonth(d.getMonth() + offset);
            this.displayDate = this.formatLocalYmd(d);
        }
        this.refresh();
    }

    changeMode(mode) {
        this.displayMode = mode;
        localStorage.setItem('iwebycalendar_display_mode', mode);
        this.refresh();
    }

    getDisplayDate() {
        if (this.displayMode === 'week') {
            const start = this.getWeekStart(this.displayDate);
            const endDate = this.parseYmdLocal(start);
            endDate.setDate(endDate.getDate() + 6);
            const end = this.formatLocalYmd(endDate);
            return this.lang === 'zh'
                ? `由 ${this.getYmd(start)} 至 ${this.getYmd(end)}`
                : `From ${this.getYmd(start)} To ${this.getYmd(end)}`;
        }
        return this.getYmd(this.displayDate, (this.displayMode === 'month') ? 'month' : 'week');
    }

    // ---------------------------------------------------------------------
    // Body layout
    // ---------------------------------------------------------------------

    renderBody() {
        const body = this.createElement('div', {
            position: 'relative',
            background: '#f6f6f6',
            boxSizing: 'border-box',
            overflow: 'hidden'
        }, 'details');

        this.fixedCorner = this.createElement('div', {
            position: 'absolute',
            background: '#f6f6f6',
            top: '0px', left: '0px',
            width: '61px', height: '47px',
            border: '1px solid #e6e6e6',
            boxSizing: 'border-box',
            zIndex: '5'
        }, 'fixedCorner');

        this.fixedHeader = this.createElement('div', {
            position: 'absolute',
            top: '0px', left: '61px', right: '0px',
            overflowX: 'hidden', overflowY: 'scroll',
            zIndex: '4'
        }, 'fixedHeader');

        this.fixedLeft = this.createElement('div', {
            position: 'absolute',
            top: '46px', left: '0px',
            maxHeight: `${this.maxHeight}px`,
            zIndex: '3'
        }, 'fixedLeft');

        this.fixedRight = this.createElement('div', {
            position: 'absolute',
            background: 'rgba(255, 255, 255, 0.8)',
            top: '0px', right: '0px', bottom: '0px', width: '100%',
            border: '1px solid #e6e6e6',
            backdropFilter: 'blur(4px)',
            transform: this.showList ? 'translateX(0px)' : 'translateX(calc(100% + 4px))',
            transitionDuration: '0.5s',
            overflow: 'auto',
            zIndex: '7'
        }, 'fixedRight');
        this.fixedRight.appendChild(this.createElement('div', { position: 'relative', height: '100%' }));

        this.timeSlots = this.createElement('div', {
            position: 'relative',
            background: '#fff',
            maxHeight: `${this.maxHeight}px`,
            marginTop: '46px',
            marginLeft: '61px',
            overflowX: 'auto',
            overflowY: 'scroll'
        }, 'timeSlots');

        body.append(this.fixedCorner, this.fixedHeader, this.fixedLeft, this.fixedRight, this.timeSlots);
        this.selfObj.appendChild(body);
    }

    /** Creates an element with inline styles, an optional class, and attributes. */
    createElement(tag, styles = {}, className, attrs = {}) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        Object.assign(el.style, styles);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'dataset') Object.assign(el.dataset, v);
            else if (k === 'text') el.textContent = v;
            else if (v !== undefined && v !== null) el.setAttribute(k, v);
        }
        return el;
    }

    // ---------------------------------------------------------------------
    // Header / left column / slot grid
    // ---------------------------------------------------------------------

    setHeader() {
        this.noResources = false;
        if (!this.resources || this.resources.length === 0) {
            this.resources = [{ id: 0, name: '' }];
            this.noResources = true;
        }

        const isTimeGrid = (this.displayMode === 'week' || this.displayMode === 'day');
        this.fixedCorner.style.display = isTimeGrid ? 'block' : 'none';
        this.fixedHeader.style.left = isTimeGrid ? '61px' : '0px';
        this.fixedHeader.style.overflow = isTimeGrid ? 'hidden scroll' : 'hidden';

        this.fixedHeader.innerHTML = '';

        const headerTable = this.createElement('table', { width: '100%', borderCollapse: 'collapse' });
        const headerRow = this.createElement('tr');

        if (isTimeGrid) {
            this.resources.forEach((resource) => {
                if (this.displayMode === 'week') {
                    const startOfWeek = this.parseYmdLocal(this.getWeekStart(this.displayDate));
                    for (let w = 0; w < 7; w++) {
                        const day = new Date(startOfWeek);
                        day.setDate(startOfWeek.getDate() + w);
                        const dayCell = this.createElement('th', {
                            position: 'relative',
                            background: '#f6f6f6',
                            width: `calc(100% / ${this.resources.length * 7})`,
                            minWidth: '180px',
                            height: '46px',
                            padding: '4px',
                            textAlign: 'center',
                            border: '1px solid #e6e6e6',
                            boxSizing: 'border-box'
                        });
                        dayCell.innerHTML = (resource.id)
                            ? `${this.escapeHtml(resource.name)}<br/><small>${this.getYmd(day, 'week')}</small>`
                            : `${this.getYmd(day, 'week')}`;
                        headerRow.appendChild(dayCell);
                    }
                } else {
                    const dayCell = this.createElement('th', {
                        position: 'relative',
                        background: '#f6f6f6',
                        width: `calc(100% / ${this.resources.length})`,
                        minWidth: '180px',
                        height: '46px',
                        padding: '4px',
                        textAlign: 'center',
                        border: '1px solid #e6e6e6',
                        boxSizing: 'border-box'
                    });
                    dayCell.innerHTML = (resource.id)
                        ? `${this.escapeHtml(resource.name)}`
                        : (this.lang === 'zh' ? '今天' : 'Today');
                    headerRow.appendChild(dayCell);
                }
            });
        } else {
            const daysOfWeek = this.lang === 'zh'
                ? ['日', '一', '二', '三', '四', '五', '六']
                : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            daysOfWeek.forEach((d) => {
                const dayCell = this.createElement('th', {
                    position: 'relative',
                    background: '#f6f6f6',
                    width: `calc(100% / ${daysOfWeek.length})`,
                    height: '46px',
                    padding: '4px',
                    textAlign: 'center',
                    border: '1px solid #e6e6e6',
                    boxSizing: 'border-box'
                });
                dayCell.textContent = d;
                headerRow.appendChild(dayCell);
            });
        }

        headerTable.appendChild(headerRow);
        this.fixedHeader.appendChild(headerTable);

        // Measure after layout so the corner and left column match the real header height.
        requestAnimationFrame(() => {
            if (!this.fixedHeader) return;
            const h = this.fixedHeader.offsetHeight || 46;
            this.fixedCorner.style.height = h + 'px';
            this.fixedLeft.style.top = h + 'px';
            this.timeSlots.style.marginTop = h + 'px';
        });
    }

    setLeft() {
        const isTimeGrid = (this.displayMode === 'week' || this.displayMode === 'day');
        this.fixedLeft.style.display = isTimeGrid ? 'block' : 'none';
        this.fixedLeft.innerHTML = '';
        if (!isTimeGrid) return;

        const leftTable = this.createElement('table', { width: '100%', borderCollapse: 'collapse' });
        let currentTime = this.startHm;
        while (currentTime <= this.endHm) {
            const row = this.createElement('tr');
            const cell = this.createElement('th', {
                position: 'relative',
                background: '#f6f6f6',
                width: '60px',
                height: '30px',
                padding: '4px',
                border: '1px solid #e6e6e6',
                boxSizing: 'border-box',
                textAlign: 'center'
            });
            const s = String(currentTime).padStart(4, '0');
            cell.textContent = `${s.slice(0, 2)}:${s.slice(2)}`;
            row.appendChild(cell);
            leftTable.appendChild(row);
            currentTime = this.getNextTimeSlot(currentTime, this.interval);
        }
        this.fixedLeft.appendChild(leftTable);
    }

    setSlots() {
        const isTimeGrid = (this.displayMode === 'week' || this.displayMode === 'day');
        this.timeSlots.style.marginLeft = isTimeGrid ? '61px' : '0px';
        this.timeSlots.style.maxHeight = isTimeGrid ? (this.maxHeight + 'px') : 'none';
        this.timeSlots.style.overflow = isTimeGrid ? 'auto scroll' : 'hidden';
        this.timeSlots.innerHTML = '';
        this.slotIndex.clear();

        if (isTimeGrid) {
            if (!this.resources) return;
            const table = this.createElement('table', { width: '100%', borderCollapse: 'collapse' });

            let currentTime = this.startHm;
            while (currentTime <= this.endHm) {
                const row = this.createElement('tr');

                this.resources.forEach((resource) => {
                    if (this.displayMode === 'week') {
                        const startOfWeek = this.parseYmdLocal(this.getWeekStart(this.displayDate));
                        for (let w = 0; w < 7; w++) {
                            const day = new Date(startOfWeek);
                            day.setDate(startOfWeek.getDate() + w);
                            const key = `${resource.id}_${this.formatLocalYmd(day)}_${currentTime}`;
                            const cell = this.createElement('td', {
                                position: 'relative',
                                background: '#fff',
                                width: `calc(100% / ${this.resources.length * 7})`,
                                minWidth: '180px',
                                height: '30px',
                                padding: '4px',
                                border: '1px solid #e6e6e6',
                                boxSizing: 'border-box'
                            }, null, { 'data-timeslot': key });
                            this.slotIndex.set(key, cell);
                            row.appendChild(cell);
                        }
                    } else {
                        const key = `${resource.id}_${this.displayDate}_${currentTime}`;
                        const cell = this.createElement('td', {
                            position: 'relative',
                            background: '#fff',
                            width: `calc(100% / ${this.resources.length})`,
                            minWidth: '180px',
                            height: '30px',
                            padding: '4px',
                            border: '1px solid #e6e6e6',
                            boxSizing: 'border-box'
                        }, null, { 'data-timeslot': key });
                        this.slotIndex.set(key, cell);
                        row.appendChild(cell);
                    }
                });

                table.appendChild(row);
                currentTime = this.getNextTimeSlot(currentTime, this.interval);
            }
            this.timeSlots.appendChild(table);
        } else {
            const target = this.parseYmdLocal(this.displayDate);
            const year = target.getFullYear();
            const month = target.getMonth();
            const firstDay = new Date(year, month, 1);
            const lastDay = new Date(year, month + 1, 0);
            const startDay = firstDay.getDay();
            const daysInMonth = lastDay.getDate();

            const table = this.createElement('table', { width: '100%', borderCollapse: 'collapse' });
            let row = this.createElement('tr');

            for (let i = 0; i < startDay; i++) {
                row.appendChild(this.createElement('td', {
                    position: 'relative',
                    width: 'calc(100% / 7)',
                    padding: '4px',
                    border: '1px solid #e6e6e6',
                    boxSizing: 'border-box',
                    verticalAlign: 'top',
                    overflow: 'hidden'
                }));
            }

            for (let day = 1; day <= daysInMonth; day++) {
                const ymd = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const cell = this.createElement('td', {
                    position: 'relative',
                    width: 'calc(100% / 7)',
                    padding: '4px',
                    border: '1px solid #e6e6e6',
                    boxSizing: 'border-box',
                    verticalAlign: 'top',
                    overflow: 'hidden',
                    minHeight: '90px'
                }, null, { 'data-timeslot': ymd });
                cell.innerHTML = this.createSvgSquare(day);
                this.slotIndex.set(ymd, cell);
                row.appendChild(cell);

                if ((day + startDay) % 7 === 0) {
                    table.appendChild(row);
                    row = this.createElement('tr');
                }
            }

            const tail = row.querySelectorAll('td').length;
            if (tail > 0 && tail < 7) {
                for (let i = tail; i < 7; i++) {
                    row.appendChild(this.createElement('td', {
                        position: 'relative',
                        width: 'calc(100% / 7)',
                        padding: '4px',
                        border: '1px solid #e6e6e6',
                        boxSizing: 'border-box',
                        verticalAlign: 'top',
                        overflow: 'hidden'
                    }));
                }
            }
            if (row.querySelectorAll('td').length > 0) table.appendChild(row);

            this.timeSlots.appendChild(table);
        }
    }

    /** Renders the day number for a month cell as an inline SVG. */
    createSvgSquare(day) {
        return `<svg viewBox="0 0 40 40" preserveAspectRatio="xMidYMid meet" style="position: relative; width: 100%; height: 100%; display: block; cursor: pointer;"><rect x="0" y="0" width="40" height="40" style="fill: #fff;"></rect><text x="36" y="6" alignment-baseline="middle" text-anchor="middle" style="fill: #e6e6e6; font-size: 8px;">${day}</text></svg>`;
    }

    /** Keeps the fixed header and left column in sync with the scroll container. */
    syncScroll() {
        this.timeSlots.onscroll = () => {
            const headerTable = this.fixedHeader.querySelector('table');
            const leftTable = this.fixedLeft.querySelector('table');
            if (headerTable) headerTable.style.transform = `translateX(${-this.timeSlots.scrollLeft}px)`;
            if (leftTable) leftTable.style.transform = `translateY(${-this.timeSlots.scrollTop}px)`;
        };
    }

    // ---------------------------------------------------------------------
    // Event rendering
    // ---------------------------------------------------------------------

    escapeHtml(str) {
        return String(str ?? '').replace(/[&<>"']/g, (c) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    /**
     * Runs a user-supplied template, falling back on error or null output.
     * Template return values are treated as trusted HTML.
     */
    safeTemplate(fn, evt, fallback) {
        if (typeof fn !== 'function') return fallback;
        try {
            const out = fn(evt);
            return (out == null) ? fallback : String(out);
        } catch (e) {
            console.error('[iwebyCalendar] template error:', e);
            return fallback;
        }
    }

    drawEvents(events) {
        this.events = events || this.events;
        const eventList = this.events;

        this.timeSlots.querySelectorAll('div.ievent').forEach((el) => el.remove());
        const listViewArea = this.selfObj.querySelector('div.fixedRight > div');
        if (listViewArea) {
            listViewArea.querySelectorAll('div.ievent').forEach((el) => el.remove());
        }

        if (!eventList || !listViewArea) return;

        const formatTime = (t) => {
            const s = String(t).padStart(4, '0');
            return `${s.slice(0, -2)}:${s.slice(-2)}`;
        };

        const makeEditBtn = (evt) => {
            const btn = this.createElement('button', {
                position: 'absolute',
                background: 'none',
                top: '0px', right: '0px',
                padding: '8px',
                border: 'none',
                cursor: 'pointer'
            }, null, { type: 'button', 'aria-label': 'Edit event' });
            btn.innerHTML = `<svg viewBox="0 0 512 512" width="13" height="13" fill="${evt.textColor || 'white'}" aria-hidden="true"><path d="M320 0c-17.7 0-32 14.3-32 32s14.3 32 32 32h82.7L201.4 265.4c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L448 109.3V192c0 17.7 14.3 32 32 32s32-14.3 32-32V32c0-17.7-14.3-32-32-32H320zM80 32C35.8 32 0 67.8 0 112V432c0 44.2 35.8 80 80 80H400c44.2 0 80-35.8 80-80V320c0-17.7-14.3-32-32-32s-32 14.3-32 32V432c0 8.8-7.2 16-16 16H80c-8.8 0-16-7.2-16-16V112c0-8.8 7.2-16 16-16H192c17.7 0 32-14.3 32-32s-14.3-32-32-32H80z"/></svg>`;
            btn.onclick = (e) => {
                e.stopPropagation();
                if (typeof this.eventClick === 'function') this.eventClick(evt);
            };
            return btn;
        };

        const createListBlock = (evt) => {
            const resourceName = (this.resources?.find((r) => r.id === evt.resourceId)?.name) ?? evt.resourceId;
            let html = `<div style="position:relative;color:${evt.textColor || 'white'};">`;
            html += '<strong style="display:block;padding-right:12px;padding-bottom:8px;margin-bottom:8px;border-bottom:1px solid;">'
                + `${this.escapeHtml(resourceName)} | ${this.escapeHtml(evt.targetDate)} | ${formatTime(evt.startHm)} ~ ${formatTime(evt.endHm)}`
                + '</strong>';
            html += this.safeTemplate(this.eventTemplate, evt, this.escapeHtml(evt.content));
            html += '</div>';

            const block = this.createElement('div', {
                position: 'relative',
                background: evt.background || '#3788d8',
                padding: '8px',
                border: '1px solid #e6e6e6',
                boxSizing: 'border-box',
                borderRadius: '8px',
                wordBreak: 'break-all',
                overflow: 'hidden',
                cursor: 'pointer',
                margin: '8px'
            }, `ievent ${this.displayMode} iwc-event`, {
                'data-id': evt.id || 0,
                'data-targetDate': evt.targetDate || '',
                'data-startHm': evt.startHm || '',
                'data-endHm': evt.endHm || ''
            });
            block.innerHTML = html;
            if (evt.allowEdit) block.append(makeEditBtn(evt));
            return block;
        };

        const sorted = [...eventList].sort((a, b) => {
            if (a.targetDate === b.targetDate) return a.startHm - b.startHm;
            return this.parseYmdLocal(a.targetDate) - this.parseYmdLocal(b.targetDate);
        });

        sorted.forEach((evt) => {
            if (this.displayMode === 'week' || this.displayMode === 'day') {
                const startHm = Math.max(this.startHm, evt.startHm);
                const endHm = Math.min(this.endHm, evt.endHm);
                if (endHm <= startHm) return;

                // Snap the event start to the slot grid so non-grid times still land in a cell.
                const alignedStart = this.alignToSlot(startHm);
                const slotKey = `${!this.noResources ? evt.resourceId : 0}_${evt.targetDate}_${alignedStart}`;
                const slot = this.slotIndex.get(slotKey) || this.timeSlots.querySelector(`[data-timeslot="${slotKey}"]`);
                if (!slot) return;

                const blockCount = slot.querySelectorAll('div.ievent').length;
                const durationMinutes = this.hmToMin(endHm) - this.hmToMin(alignedStart);
                const height = (Math.ceil(durationMinutes / this.interval) + 1) * 30;

                let displayHtml = `<div style="position:relative;padding-top:12px;color:${evt.textColor || 'white'};">`;
                if (typeof this.eventTemplate === 'function') {
                    displayHtml += this.safeTemplate(this.eventTemplate, evt, this.escapeHtml(evt.content));
                } else {
                    displayHtml += this.escapeHtml(evt.content ?? `${formatTime(evt.startHm)} ~ ${formatTime(evt.endHm)}`);
                }
                displayHtml += '</div>';

                const block = this.createElement('div', {
                    position: 'absolute',
                    background: evt.background || '#3788d8',
                    top: '0px',
                    left: `${blockCount * 40}px`,
                    right: '0px',
                    height: `${height}px`,
                    padding: '8px',
                    border: '1px solid #e6e6e6',
                    boxSizing: 'border-box',
                    borderRadius: '8px',
                    wordBreak: 'break-all',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    opacity: '0.9',
                    zIndex: 1
                }, `ievent ${this.displayMode} iwc-event`, {
                    'data-id': evt.id || 0,
                    'data-targetDate': evt.targetDate || '',
                    'data-startHm': evt.startHm || '',
                    'data-endHm': evt.endHm || '',
                    tabindex: '0',
                    role: 'button',
                    'aria-label': `${evt.title || ''} ${formatTime(evt.startHm)}-${formatTime(evt.endHm)}`
                });
                block.innerHTML = displayHtml;
                block.onclick = (e) => {
                    e.stopPropagation();
                    const cur = block.style.zIndex;
                    this.timeSlots.querySelectorAll('div.ievent').forEach((o) => o.style.zIndex = 1);
                    if (cur === '1') block.style.zIndex = 2;
                };
                if (evt.allowEdit) block.append(makeEditBtn(evt));

                slot.appendChild(block);
                listViewArea.appendChild(createListBlock(evt));
            } else {
                const slot = this.slotIndex.get(evt.targetDate) || this.timeSlots.querySelector(`[data-timeslot="${evt.targetDate}"]`);
                if (!slot) return;

                const blockCount = slot.querySelectorAll('div.ievent').length;

                let displayHtml = `<div style="position:relative;color:${evt.textColor || 'white'};line-height:20px;">`;
                if (typeof this.eventShortTemplate === 'function') {
                    displayHtml += this.safeTemplate(this.eventShortTemplate, evt, this.escapeHtml(evt.short_content));
                } else {
                    displayHtml += this.escapeHtml(evt.short_content ?? `${formatTime(evt.startHm)} ~ ${formatTime(evt.endHm)}`);
                }
                displayHtml += '</div>';

                // The first block pulls up over the SVG day-number area; later blocks stack normally.
                const block = this.createElement('div', {
                    position: 'relative',
                    background: evt.background || '#3788d8',
                    width: '100%',
                    minHeight: '25px',
                    padding: '8px',
                    marginTop: (blockCount === 0 ? '-72%' : '2px'),
                    border: '1px solid #e6e6e6',
                    boxSizing: 'border-box',
                    borderRadius: '4px',
                    wordBreak: 'break-all',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    opacity: '0.9',
                    zIndex: 1
                }, `ievent ${this.displayMode} iwc-event`, {
                    'data-id': evt.id || 0,
                    'data-targetDate': evt.targetDate || '',
                    'data-startHm': evt.startHm || '',
                    'data-endHm': evt.endHm || '',
                    tabindex: '0',
                    role: 'button',
                    'aria-label': `${evt.title || ''} ${formatTime(evt.startHm)}-${formatTime(evt.endHm)}`
                });
                block.innerHTML = displayHtml;
                block.onclick = (e) => {
                    e.stopPropagation();
                    const cur = block.style.zIndex;
                    this.timeSlots.querySelectorAll('div.ievent').forEach((o) => o.style.zIndex = 1);
                    if (cur === '1') block.style.zIndex = 2;
                };
                if (evt.allowEdit) block.append(makeEditBtn(evt));

                slot.appendChild(block);
                listViewArea.appendChild(createListBlock(evt));
            }
        });
    }

    // ---------------------------------------------------------------------
    // Date formatting helpers
    // ---------------------------------------------------------------------

    getYmd(date, format) {
        const d = this.parseYmdLocal(this.toYmdString(date));
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');

        if (format === 'month') {
            return this.lang === 'zh' ? `${m}月/${y}` : `${m}/${y}`;
        }
        if (format === 'week') {
            const weekdaysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const weekdaysZh = ['日', '一', '二', '三', '四', '五', '六'];
            const w = this.lang === 'zh' ? weekdaysZh[d.getDay()] : weekdaysEn[d.getDay()];
            return `${y}-${m}-${day} (${w})`;
        }
        return `${y}-${m}-${day}`;
    }

    getPrevNextMonth(date, offset) {
        const d = this.parseYmdLocal(this.toYmdString(date));
        d.setMonth(d.getMonth() + offset);
        return this.formatLocalYmd(d);
    }

    getMonthStartEnd(date) {
        const t = this.parseYmdLocal(this.toYmdString(date));
        const startOfMonth = new Date(t.getFullYear(), t.getMonth(), 1);
        const endOfMonth = new Date(t.getFullYear(), t.getMonth() + 1, 0);
        return {
            start: this.formatLocalYmd(startOfMonth),
            end: this.formatLocalYmd(endOfMonth)
        };
    }

    // ---------------------------------------------------------------------
    // Data fetching
    // ---------------------------------------------------------------------

    /**
     * Fetches JSON and invokes callback with the parsed body.
     * Adds a date range (and extraParas) without mutating the caller's object.
     */
    async fetchData(url, callback) {
        try {
            const extra = { ...(this.extraParas || {}) };

            if (this.displayMode === 'month') {
                const { start, end } = this.getMonthStartEnd(this.displayDate);
                extra.startDate = start;
                extra.endDate = end;
            } else if (this.displayMode === 'week') {
                const start = this.getWeekStart(this.displayDate);
                const endDate = this.parseYmdLocal(start);
                endDate.setDate(endDate.getDate() + 6);
                extra.startDate = start;
                extra.endDate = this.formatLocalYmd(endDate);
            } else {
                extra.startDate = this.displayDate;
                extra.endDate = this.displayDate;
            }

            const sep = url.includes('?') ? '&' : '?';
            const fullUrl = `${url}${sep}${new URLSearchParams(extra).toString()}`;

            const response = await fetch(fullUrl);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (typeof callback === 'function') callback(data);
            return true;
        } catch (error) {
            console.error('[iwebyCalendar] fetch failed:', error);
            this.hideLoadingMask();
            return false;
        }
    }

    // ---------------------------------------------------------------------
    // Styles and loading mask
    // ---------------------------------------------------------------------

    /** Injects the shared base stylesheet once per document. */
    addBaseStyle() {
        if (document.getElementById('iwebycalendar-base-style')) return;
        const style = document.createElement('style');
        style.id = 'iwebycalendar-base-style';
        style.innerHTML = `
            .iwc-btn { display:inline-block; background:#f6f6f6; font-size:14px; height:28px;
                padding:4px 8px; margin:0 4px; border:2px solid #e6e6e6; box-sizing:border-box;
                border-radius:4px; vertical-align:middle; cursor:pointer; line-height:16px; }
            .iwc-btn:hover { background:#ececec; }
            .iwc-btn:focus-visible { outline:2px solid #525896; outline-offset:1px; }
            .iwc-event { border:1px solid #e6e6e6; box-sizing:border-box;
                word-break:break-all; overflow:hidden; cursor:pointer; opacity:0.9; }
            .iwc-event:focus-visible { outline:2px solid #525896; outline-offset:2px; }
            .iwc-daynum { position:absolute; top:2px; right:4px; font-size:18px; color:#222;
                pointer-events:none; }
        `;
        document.head.appendChild(style);
    }

    addSpinnerAnimationStyle() {
        if (document.getElementById('iwebycalendar-spin-animation')) return;
        const style = document.createElement('style');
        style.id = 'iwebycalendar-spin-animation';
        style.innerHTML = `@keyframes iwebycalendar-spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`;
        document.head.appendChild(style);
    }

    showLoadingMask() {
        this.addSpinnerAnimationStyle();
        if (this.loadingMask) return;

        const mask = this.createElement('div', {
            position: 'absolute',
            top: '0', left: '0',
            width: '100%', height: '100%',
            backgroundColor: 'rgba(255, 255, 255, 0.7)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: '10'
        });
        const spin = this.createElement('div', {
            border: '4px solid #f3f3f3',
            borderTop: `4px solid ${this.themeColor}`,
            borderRadius: '50%',
            width: '40px',
            height: '40px',
            animation: 'iwebycalendar-spin 1s linear infinite'
        });
        mask.appendChild(spin);
        this.selfObj.appendChild(mask);
        this.selfObj.setAttribute('aria-busy', 'true');
        this.loadingMask = mask;
    }

    hideLoadingMask() {
        if (this.loadingMask) {
            this.loadingMask.remove();
            this.loadingMask = null;
        }
        if (this.selfObj) this.selfObj.setAttribute('aria-busy', 'false');
    }

    // ---------------------------------------------------------------------
    // Public API
    // ---------------------------------------------------------------------

    getCurrentDate() { return this.parseYmdLocal(this.displayDate); }
    getDisplayMode() { return this.displayMode; }
    getEvents() { return this.events; }
    getResources() { return this.resources; }
    setEvents(events) { this.events = events; this.refresh(); }
    setResources(resources) { this.resources = resources; this.refresh(); }

    /** Removes all DOM, listeners, and injected styles owned by this instance. */
    destroy() {
        this.hideLoadingMask();
        if (this.timeSlots) this.timeSlots.onscroll = null;
        this.listBtn = null;
        this.slotIndex.clear();

        if (this.selfObj) {
            this.selfObj.innerHTML = '';
            this.selfObj.removeAttribute('style');
            this.selfObj.removeAttribute('aria-busy');
        }

        const base = document.getElementById('iwebycalendar-base-style');
        if (base) base.remove();
        const spin = document.getElementById('iwebycalendar-spin-animation');
        if (spin) spin.remove();

        this.resources = null;
        this.events = null;
        this.fixedCorner = this.fixedHeader = this.fixedLeft = this.fixedRight = this.timeSlots = null;
        this.selfObj = null;
    }
}
