import { useEffect, useMemo, useState } from 'react'
import { jalaaliMonthLength, toGregorian } from 'jalaali-js'
import { CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock3, Download, Edit3, LogIn, LogOut, Settings2, Trash2, TrendingUp, X } from 'lucide-react'

type Entry = { checkIn: string | null; checkOut: string | null; remote?: boolean }
type Entries = Record<string, Entry>
type HolidayEvent = { description?: string; title_fa?: string; is_holiday?: boolean }
type Holiday = { is_holiday?: boolean; estimate?: boolean; events?: HolidayEvent[] }
type HolidayApiResponse = {
  year: number
  data: { year_sh: number; month_sh: number; day_sh: number; estimate?: boolean; events?: HolidayEvent[] }[]
}
const HOLIDAY_CACHE_PREFIX = 'attendance-holidays-live-v1-'
const STORAGE_KEY = 'attendance-pwa-v1'
const TARGET_KEY = 'attendance-target-minutes-v2'
const REMOTE_FACTOR_KEY = 'attendance-remote-factor-v1'
const DEFAULT_REMOTE_FACTOR = 525 / 360
const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند']
const fa = (n: number) => new Intl.NumberFormat('fa-IR', { useGrouping: false }).format(n)
const pad = (n: number) => String(n).padStart(2, '0')
const holidayKey = (year: number, month: number, day: number) => `${year}/${pad(month)}/${pad(day)}`
const normalizeHolidayYear = (payload: HolidayApiResponse, year: number): Record<string, Holiday> => {
  const result: Record<string, Holiday> = {}
  for (const item of payload.data || []) {
    const events = (item.events || []).filter(event => event.is_holiday)
    if (!events.length) continue
    result[holidayKey(item.year_sh || year, item.month_sh, item.day_sh)] = {
      is_holiday: true,
      estimate: Boolean(item.estimate),
      events
    }
  }
  return result
}
const keyOf = (y: number, m: number, d: number) => `${y}/${pad(m)}/${pad(d)}`
const datePartsTehran = () => {
  const parts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date())
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value)
  return { jy: get('year'), jm: get('month'), jd: get('day') }
}
const nowTimeTehran = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
const formatDuration = (minutes: number) => `${fa(Math.floor(minutes / 60))}:${fa(minutes % 60).padStart(2, '۰')}`
const durationOf = (entry?: Entry) => {
  if (!entry?.checkIn || !entry.checkOut) return 0
  const [ih, im] = entry.checkIn.split(':').map(Number)
  const [oh, om] = entry.checkOut.split(':').map(Number)
  const diff = oh * 60 + om - (ih * 60 + im)
  return diff >= 0 ? diff : diff + 24 * 60
}
const timeNow = () => nowTimeTehran()

export default function App() {
  const today = useMemo(datePartsTehran, [])
  const [month, setMonth] = useState({ year: today.jy, month: today.jm })
  const [selected, setSelected] = useState(keyOf(today.jy, today.jm, today.jd))
  const [entries, setEntries] = useState<Entries>(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Entries } catch { return {} }
  })
  const [target, setTarget] = useState(() => Number(localStorage.getItem(TARGET_KEY) || 525))
  const [remoteFactor, setRemoteFactor] = useState(() => {
    const saved = Number(localStorage.getItem(REMOTE_FACTOR_KEY))
    return Number.isFinite(saved) && saved > 0 ? saved : DEFAULT_REMOTE_FACTOR
  })
  const [holidays, setHolidays] = useState<Record<string, Holiday>>({})
  const [holidayStatus, setHolidayStatus] = useState<'loading' | 'live' | 'cached' | 'error'>('loading')
  const [editing, setEditing] = useState(false)
  const [draftIn, setDraftIn] = useState('')
  const [draftOut, setDraftOut] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [installPrompt, setInstallPrompt] = useState<any>(null)

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)) }, [entries])
  useEffect(() => { localStorage.setItem(TARGET_KEY, String(target)) }, [target])
  useEffect(() => { localStorage.setItem(REMOTE_FACTOR_KEY, String(remoteFactor)) }, [remoteFactor])
  useEffect(() => {
    const handler = (event: Event) => { event.preventDefault(); setInstallPrompt(event) }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])
  useEffect(() => {
    let alive = true
    const cacheKey = `${HOLIDAY_CACHE_PREFIX}${month.year}`
    const load = async () => {
      setHolidayStatus('loading')
      // Show the last successful online response immediately while refreshing it.
      try {
        const cached = localStorage.getItem(cacheKey)
        if (cached) {
          const parsed = JSON.parse(cached) as { fetchedAt: number; holidays: Record<string, Holiday> }
          if (alive && parsed.holidays) {
            setHolidays(old => ({ ...old, ...parsed.holidays }))
            setHolidayStatus('cached')
          }
        }
      } catch { /* Ignore a corrupt local cache and request fresh data. */ }

      try {
        const response = await fetch(`https://www.persian-calendar.com/api/holidays?year=${month.year}`, {
          headers: { Accept: 'application/json' }
        })
        if (!response.ok) throw new Error(`Holiday API returned ${response.status}`)
        const payload = await response.json() as HolidayApiResponse
        if (!Array.isArray(payload.data)) throw new Error('Invalid holiday API response')
        const fresh = normalizeHolidayYear(payload, month.year)
        if (!alive) return
        setHolidays(old => {
          const next = Object.fromEntries(Object.entries(old).filter(([key]) => !key.startsWith(`${month.year}/`)))
          return { ...next, ...fresh }
        })
        localStorage.setItem(cacheKey, JSON.stringify({ fetchedAt: Date.now(), holidays: fresh }))
        setHolidayStatus('live')
      } catch {
        if (alive) setHolidayStatus(current => current === 'cached' ? 'cached' : 'error')
      }
    }
    void load()
    return () => { alive = false }
  }, [month.year])

  const monthDays = jalaaliMonthLength(month.year, month.month)
  const firstG = toGregorian(month.year, month.month, 1)
  const firstOffset = (new Date(firstG.gy, firstG.gm - 1, firstG.gd).getDay() + 1) % 7
  const cells = [...Array(firstOffset).fill(null), ...Array.from({ length: monthDays }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)
  const selectedEntry = entries[selected] || { checkIn: null, checkOut: null }
  const [sy, sm, sd] = selected.split('/').map(Number)
  const selectedDate = toGregorian(sy, sm, sd)
  const selectedWeekday = WEEKDAYS[(new Date(selectedDate.gy, selectedDate.gm - 1, selectedDate.gd).getDay() + 1) % 7]
  const monthEntries = Object.entries(entries).filter(([key]) => key.startsWith(`${month.year}/${pad(month.month)}/`))
  const workedDays = monthEntries.filter(([, e]) => e.checkIn && e.checkOut).length
  const calculatedDurationOf = (entry?: Entry) => {
    const rawMinutes = durationOf(entry)
    return entry?.remote ? Math.round(rawMinutes * remoteFactor) : rawMinutes
  }
  const totalMinutes = monthEntries.reduce((sum, [, e]) => sum + calculatedDurationOf(e), 0)
  const scheduledDayKeys = Array.from({ length: monthDays }, (_, i) => i + 1).filter(day => {
    const key = keyOf(month.year, month.month, day)
    const g = toGregorian(month.year, month.month, day)
    const weekday = new Date(g.gy, g.gm - 1, g.gd).getDay()
    const holidayData = holidays[key]
    const isOfficialHoliday = holidayData?.is_holiday || holidayData?.events?.some(event => event.is_holiday)
    const isAfterToday = month.year > today.jy || (month.year === today.jy && (month.month > today.jm || (month.month === today.jm && day > today.jd)))
    return weekday !== 4 && weekday !== 5 && !isOfficialHoliday && !isAfterToday
  }).map(day => keyOf(month.year, month.month, day))
  const scheduledDays = scheduledDayKeys.length
  const unregisteredWorkDays = scheduledDayKeys.filter(key => !entries[key]?.checkIn && !entries[key]?.checkOut).length
  const expectedMinutes = scheduledDays * target
  const monthlyBalance = totalMinutes - expectedMinutes
  const selectedWorked = calculatedDurationOf(selectedEntry)
  const holiday = holidays[selected]
  const holidayNames = holiday?.events?.map(e => e.title_fa || e.description).filter((name): name is string => Boolean(name)) || []
  const isFriday = selectedWeekday === 'جمعه'
  const isThursday = selectedWeekday === 'پنجشنبه'
  const isWeeklyOff = isThursday || isFriday
  const isSelectedHoliday = isWeeklyOff || Boolean(holiday?.is_holiday || holiday?.events?.some(event => event.is_holiday))
  const selectedBalance = selectedWorked - target
  const incompleteDays = monthEntries.filter(([, e]) => Boolean(e.checkIn) !== Boolean(e.checkOut)).length

  const changeMonth = (delta: number) => {
    let y = month.year, m = month.month + delta
    if (m < 1) { m = 12; y-- }
    if (m > 12) { m = 1; y++ }
    setMonth({ year: y, month: m })
    const d = Math.min(sd, jalaaliMonthLength(y, m))
    setSelected(keyOf(y, m, d))
    setEditing(false)
  }
  const flash = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(''), 2600) }
  const stamp = () => {
    const current = entries[selected] || { checkIn: null, checkOut: null }
    const now = timeNow()
    if (!current.checkIn) {
      setEntries(old => ({ ...old, [selected]: { ...current, checkIn: now } }))
      flash(`ورود ساعت ${now} ثبت شد`)
    } else if (!current.checkOut) {
      setEntries(old => ({ ...old, [selected]: { ...current, checkOut: now } }))
      flash(`خروج ساعت ${now} ثبت شد`)
    } else {
      flash('ورود و خروج این روز قبلاً ثبت شده است؛ برای تغییر از ویرایش استفاده کن.')
    }
  }
  const startEdit = () => { setDraftIn(selectedEntry.checkIn || ''); setDraftOut(selectedEntry.checkOut || ''); setEditing(true) }
  const saveEdit = () => {
    if (!draftIn && !draftOut) setEntries(old => {
      const copy = { ...old }
      if (old[selected]?.remote) copy[selected] = { checkIn: null, checkOut: null, remote: true }
      else delete copy[selected]
      return copy
    })
    else setEntries(old => ({ ...old, [selected]: { ...old[selected], checkIn: draftIn || null, checkOut: draftOut || null, remote: Boolean(old[selected]?.remote) } }))
    setEditing(false); flash('تغییرات ذخیره شد')
  }
  const toggleRemote = (remote: boolean) => {
    setEntries(old => ({ ...old, [selected]: { ...(old[selected] || { checkIn: null, checkOut: null }), remote } }))
  }
  const removeEntry = () => {
    setEntries(old => { const copy = { ...old }; delete copy[selected]; return copy })
    setEditing(false); flash('تردد این روز حذف شد')
  }
  const install = async () => {
    if (!installPrompt) { flash('از منوی مرورگر گزینه Add to Home screen را انتخاب کن.'); return }
    await installPrompt.prompt(); setInstallPrompt(null)
  }
  const exportCsv = () => {
    const rows = [['تاریخ شمسی','ورود','خروج','دورکاری','مدت خام (دقیقه)','مدت محاسباتی (دقیقه)'], ...monthEntries.sort(([a],[b]) => a.localeCompare(b)).map(([key,e]) => [key.replaceAll('/','-'), e.checkIn || '', e.checkOut || '', e.remote ? 'بله' : 'خیر', String(durationOf(e)), String(calculatedDurationOf(e))])]
    const csv = '\uFEFF' + rows.map(row => row.join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = `attendance-${month.year}-${pad(month.month)}.csv`; a.click(); URL.revokeObjectURL(url)
  }

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-icon"><CalendarDays size={21}/></div><div><strong>تردد من</strong><span>مدیریت هوشمند حضور و غیاب</span></div></div>
      <div className="top-actions">
        <button className="icon-button install-button" onClick={install} title="نصب برنامه"><Download size={17}/><span>نصب اپ</span></button>
        <button className="icon-button" onClick={() => setSettingsOpen(true)} title="تنظیمات"><Settings2 size={19}/></button>
        <div className="avatar">م</div>
      </div>
    </header>

    <main className="main-content">
      <section className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> پنل شخصی شما</div><h1>گزارش تردد</h1><p>ورود و خروجت رو ثبت کن و وضعیت ساعت کاری ماه رو ببین.</p></div><div className="today-pill"><span>امروز</span><strong>{fa(today.jd)} {MONTHS[today.jm-1]} {fa(today.jy)}</strong></div></section>

      <section className="stats-grid">
        <article className="stat-card primary-stat"><div className="stat-top"><span>مجموع ساعات کار</span><div className="stat-icon"><Clock3 size={19}/></div></div><div className="stat-value">{formatDuration(totalMinutes)} <small>ساعت</small></div><div className="stat-foot"><TrendingUp size={14}/> مجموع زمان ثبت‌شده در این ماه</div></article>
        <article className="stat-card"><div className="stat-top"><span>روزهای تکمیل‌شده</span><div className="stat-icon green"><CheckCircle2 size={19}/></div></div><div className="stat-value">{fa(workedDays)} <small>روز</small></div><div className="stat-foot">از {fa(monthDays)} روز تقویمی</div></article>
        <article className="stat-card"><div className="stat-top"><span>کسری / اضافه‌کار ماه</span><div className="stat-icon amber"><TrendingUp size={19}/></div></div><div className="stat-value">{formatDuration(Math.abs(monthlyBalance))} <small>{monthlyBalance >= 0 ? 'اضافه' : 'کسری'}</small></div><div className="stat-foot">هدف این ماه: {fa(scheduledDays)} روز کاری</div></article>
        <article className="stat-card"><div className="stat-top"><span>ثبت ناقص</span><div className="stat-icon rose"><Clock3 size={19}/></div></div><div className="stat-value">{fa(incompleteDays)} <small>روز</small></div><div className="stat-foot">فقط ورود یا فقط خروج ثبت شده</div></article>
      </section>

      <div className="content-grid">
        <section className="panel calendar-panel">
          <div className="panel-heading"><div><h2>تقویم تردد</h2><p>برای مشاهده جزئیات، یک روز را انتخاب کن.</p></div><div className="month-switch"><button onClick={() => changeMonth(1)} aria-label="ماه بعد"><ChevronRight size={18}/></button><label className="month-select-wrap" aria-label="انتخاب ماه">
            <select className="month-select" value={month.month} onChange={event => {
              const nextMonth = Number(event.target.value)
              setMonth(current => ({ ...current, month: nextMonth }))
              const nextDay = Math.min(sd, jalaaliMonthLength(month.year, nextMonth))
              setSelected(keyOf(month.year, nextMonth, nextDay))
              setEditing(false)
            }}>
              {MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
            </select>
            <strong>{fa(month.year)}</strong>
            <ChevronDown size={14}/>
          </label><button onClick={() => changeMonth(-1)} aria-label="ماه قبل"><ChevronLeft size={18}/></button></div></div>
          <div className="calendar-grid weekday-row">{WEEKDAYS.map(day => <div key={day} className={day === 'جمعه' || day === 'پنجشنبه' ? 'friday' : ''}>{day}</div>)}</div>
          <div className="calendar-grid days-grid">{cells.map((day, index) => {
            if (!day) return <div className="day-empty" key={`empty-${index}`}/>;
            const key = keyOf(month.year, month.month, day), entry = entries[key]
            const isSelected = key === selected, isToday = key === keyOf(today.jy,today.jm,today.jd)
            const dayHoliday = holidays[key]
            const isHoliday = Boolean(dayHoliday?.is_holiday || dayHoliday?.events?.some(e => e.is_holiday))
            const done = Boolean(entry?.checkIn && entry?.checkOut), partial = Boolean(entry?.checkIn) !== Boolean(entry?.checkOut)
            const g = toGregorian(month.year,month.month,day), weekdayIndex = new Date(g.gy,g.gm-1,g.gd).getDay()
            const friday = weekdayIndex === 5, thursday = weekdayIndex === 4
            const weeklyOff = friday || thursday
            const holidayTitle = dayHoliday?.events?.map(event => event.title_fa || event.description).filter(Boolean).join('، ')
            const dayTitle = `${thursday ? 'پنجشنبه · تعطیل هفتگی' : friday ? 'جمعه · تعطیل هفتگی' : ''}${weeklyOff && holidayTitle ? ' · ' : ''}${holidayTitle || ''}`
            return <button key={key} title={dayTitle} className={`day-cell ${isSelected?'selected':''} ${isToday?'today':''} ${weeklyOff||isHoliday?'day-holiday':''} ${done?'day-done':''} ${partial?'day-partial':''}`} onClick={() => { setSelected(key); setEditing(false) }}>
              <span className="day-number">{fa(day)}</span>
              {done ? <span className="day-mark success-mark"><Check size={12}/></span> : partial ? <span className="day-mark partial-mark"/> : (weeklyOff || isHoliday) ? <span className="day-mark holiday-mark"/> : null}
              {entry?.checkIn && <span className="day-time">{entry.checkIn}</span>}
            </button>
          })}</div>
          <div className="calendar-legend"><span><i className="legend-dot green-dot"/> تکمیل‌شده</span><span><i className="legend-dot amber-dot"/> ناقص</span><span><i className="legend-dot gray-dot"/> ثبت‌نشده</span><span><i className="legend-dot red-dot"/> تعطیل</span></div>
          <div className="calendar-footer"><span><CalendarDays size={15}/> تقویم شمسی</span><span>تعطیلات رسمی آنلاین · پنجشنبه و جمعه غیرکاری</span></div>
          <div className="holiday-source">{holidayStatus === 'live' ? 'تعطیلات از تقویم ایرانی به‌روز شد' : holidayStatus === 'cached' ? 'نمایش آخرین اطلاعات ذخیره‌شده؛ در انتظار اتصال به‌روزرسانی' : holidayStatus === 'loading' ? 'در حال دریافت تعطیلات رسمی…' : 'دریافت تعطیلات ناموفق بود؛ اتصال اینترنت را بررسی کن'}</div>
        </section>

        <aside className="panel detail-panel">
          <div className="detail-heading"><div><span className="eyebrow">جزئیات روز انتخاب‌شده</span><h2>{fa(sd)} {MONTHS[sm-1]}</h2><p>{selectedWeekday}، {fa(sy)}</p></div><div className="date-icon"><CalendarDays size={22}/></div></div>
          {holidayNames.length > 0 && <div className="holiday-note">{holidayNames.slice(0,2).join('، ')}{holiday?.estimate ? ' · تاریخ قمری برآوردی' : ''}</div>}
          {isThursday && <div className="holiday-note">روز پنجشنبه · تعطیل هفتگی</div>}
          {isFriday && <div className="holiday-note">روز جمعه · تعطیل هفتگی</div>}
          <div className="time-records">
            <div className={`time-record ${selectedEntry.checkIn?'recorded':''}`}><div className="record-icon entry"><LogIn size={18}/></div><div className="record-label"><strong>ساعت ورود</strong><span>{selectedEntry.checkIn ? 'ثبت شده' : 'هنوز ثبت نشده'}</span></div><b>{selectedEntry.checkIn || '— — : — —'}</b></div>
            <div className="record-line"/>
            <div className={`time-record ${selectedEntry.checkOut?'recorded':''}`}><div className="record-icon exit"><LogOut size={18}/></div><div className="record-label"><strong>ساعت خروج</strong><span>{selectedEntry.checkOut ? 'ثبت شده' : 'هنوز ثبت نشده'}</span></div><b>{selectedEntry.checkOut || '— — : — —'}</b></div>
          </div>
          <label className="remote-toggle"><input type="checkbox" checked={Boolean(selectedEntry.remote)} onChange={event => toggleRemote(event.target.checked)}/><span><strong>دورکاری</strong><small>کارکرد این روز با ضریب دورکاری محاسبه شود</small></span></label>
          <div className="duration-box"><span>مدت کارکرد محاسباتی این روز</span><strong>{formatDuration(selectedWorked)}</strong></div>
          <div className={`daily-balance ${isSelectedHoliday ? 'neutral' : selectedBalance >= 0 ? 'positive' : 'negative'}`}><span>{isSelectedHoliday ? 'روز تعطیل؛ بدون کسری موظفی' : selectedBalance >= 0 ? 'اضافه‌کار امروز' : 'کسری کار امروز'}</span><strong>{formatDuration(isSelectedHoliday ? selectedWorked : Math.abs(selectedBalance))}</strong><small>{isSelectedHoliday ? 'کارکرد تعطیل در مجموع کار ماه محاسبه می‌شود' : `موظفی روزانه: ${formatDuration(target)}`}</small></div>
          {!editing ? <>
            <button className="primary-button" onClick={stamp} disabled={Boolean(selectedEntry.checkIn && selectedEntry.checkOut)}>{selectedEntry.checkIn ? <><LogOut size={18}/> ثبت ساعت خروج با زمان الان</> : <><LogIn size={18}/> ثبت ساعت ورود با زمان الان</>}</button>
            <div className="secondary-actions"><button className="secondary-button" onClick={startEdit}><Edit3 size={16}/> ویرایش زمان‌ها</button><button className="delete-button" onClick={removeEntry} disabled={!selectedEntry.checkIn && !selectedEntry.checkOut}><Trash2 size={16}/> حذف</button></div>
          </> : <div className="edit-box"><div className="edit-title"><strong>ویرایش زمان‌ها</strong><button onClick={() => setEditing(false)}><X size={17}/></button></div><label>ساعت ورود<input type="time" lang="en-GB" step="60" inputMode="numeric" placeholder="09:00" value={draftIn} onChange={e => setDraftIn(e.target.value)}/><small>از انتخاب‌گر ساعت استفاده کن یا زمان را دستی وارد کن.</small></label><label>ساعت خروج<input type="time" lang="en-GB" step="60" inputMode="numeric" placeholder="17:45" value={draftOut} onChange={e => setDraftOut(e.target.value)}/><small>امکان تایپ مستقیم ساعت هم وجود دارد.</small></label><div className="edit-actions"><button className="primary-button" onClick={saveEdit}>ذخیره تغییرات</button><button className="secondary-button" onClick={() => {setDraftIn('');setDraftOut('')}}>پاک‌کردن فیلدها</button></div></div>}
          <div className="quick-hint"><Clock3 size={15}/><span>ثبت خودکار با ساعت فعلی تهران انجام می‌شود.</span></div>
        </aside>
      </div>

      <section className="panel report-panel"><div className="report-heading"><div><h2>خلاصه عملکرد ماه</h2><p>مروری بر وضعیت حضور و ساعات کاری</p></div><button className="export-button" onClick={exportCsv}><Download size={16}/> خروجی Excel / CSV</button></div><div className="report-content"><div className="progress-area"><div className="progress-label"><span>پیشرفت ساعات کاری ثبت‌شده</span><b>{fa(Math.min(100, Math.round(totalMinutes / Math.max(1, expectedMinutes) * 100)))}٪</b></div><div className="progress-track"><div className="progress-fill" style={{width:`${Math.min(100,totalMinutes/Math.max(1,expectedMinutes)*100)}%`}}/></div><div className="progress-caption"><span>{formatDuration(totalMinutes)} ثبت‌شده</span><span>موظفی تا امروز: {formatDuration(expectedMinutes)}</span></div></div><div className="report-mini"><div><span>میانگین روزانه</span><b>{formatDuration(workedDays ? Math.round(totalMinutes/workedDays) : 0)}</b></div><div><span>روزهای ثبت‌نشدهٔ کاری</span><b>{fa(unregisteredWorkDays)}</b></div><div><span>ساعت کاری روزانه</span><b>{formatDuration(target)}</b></div></div></div></section>
      <footer className="footer-note">اطلاعات تردد روی همین دستگاه ذخیره می‌شود. برای استفاده روی چند دستگاه، در مرحله بعد باید حساب کاربری و پایگاه داده اضافه شود.</footer>
    </main>

    {settingsOpen && <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}><div className="settings-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><h2>تنظیمات تردد</h2><p>موظفی روزانه و ضریب محاسبه دورکاری را تنظیم کن.</p></div><button onClick={() => setSettingsOpen(false)}><X size={19}/></button></div><label>ساعت کاری موظفی روزانه<select value={target} onChange={e => setTarget(Number(e.target.value))}><option value={420}>۷ ساعت</option><option value={450}>۷ ساعت و ۳۰ دقیقه</option><option value={480}>۸ ساعت</option><option value={510}>۸ ساعت و ۳۰ دقیقه</option><option value={525}>۸ ساعت و ۴۵ دقیقه (پیش‌فرض)</option><option value={540}>۹ ساعت</option></select></label><label>ضریب دورکاری<input className="factor-input" type="number" min="1" max="3" step="0.01" value={remoteFactor} onChange={e => setRemoteFactor(Math.min(3, Math.max(1, Number(e.target.value) || 1)))}/><small>پیش‌فرض {fa(6)} ساعت دورکاری با ضریب {fa(1.46)} = {formatDuration(525)} ساعت محاسباتی. ضریب فعلی روی تمام روزهای دورکاری اعمال می‌شود.</small></label><div className="modal-info">کسری ماه از مقایسه مجموع کارکرد محاسباتی با موظفی روزهای کاری تا امروز محاسبه می‌شود؛ پنجشنبه‌ها، جمعه‌ها و تعطیلات رسمی در موظفی لحاظ نمی‌شوند. روزهای ثبت‌نشده فقط روزهای کاری گذشته و غیرتعطیل هستند.</div><button className="primary-button" onClick={() => setSettingsOpen(false)}>ذخیره تنظیمات</button></div></div>}
    {notice && <div className="toast"><CheckCircle2 size={17}/>{notice}</div>}
  </div>
}
