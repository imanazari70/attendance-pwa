import { useEffect, useMemo, useState } from 'react';
import { toJalaali, toGregorian, jalaaliMonthLength } from 'jalaali-js';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, LogIn, LogOut, Pencil, Trash2, CheckCircle2, AlertTriangle, Plus, Download, Home, ChartNoAxesColumn, Settings, X, CalendarCheck, Timer, Menu } from 'lucide-react';

type Rec = { entry?: string; exit?: string };
type Records = Record<string, Rec>;
const fa = (n:number|string) => new Intl.NumberFormat('fa-IR').format(Number(n));
const pad = (n:number) => String(n).padStart(2,'0');
const today = new Date();
const jToday = toJalaali(today);
const keyOf = (y:number,m:number,d:number) => `${y}/${pad(m)}/${pad(d)}`;
const parseKey = (s:string) => s.split('/').map(Number);
const monthNames = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const weekdayNames = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
const currentTime = () => `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
const toMinutes = (t?:string) => t ? Number(t.slice(0,2))*60+Number(t.slice(3,5)) : 0;
const duration = (r:Rec) => r.entry && r.exit ? Math.max(0,toMinutes(r.exit)-toMinutes(r.entry)) : 0;
const fmtHours = (mins:number) => `${fa(Math.floor(mins/60))}:${fa(mins%60).toString().padStart(2,'۰')}`;
function App(){
 const [records,setRecords] = useState<Records>(()=>{try{return JSON.parse(localStorage.getItem('attendance-records-v1')||'{}')}catch{return {}}});
 const [ym,setYm] = useState({y:jToday.jy,m:jToday.jm});
 const [selected,setSelected] = useState(keyOf(jToday.jy,jToday.jm,jToday.jd));
 const [modal,setModal] = useState(false);
 const [draft,setDraft] = useState<Rec>({});
 const [notice,setNotice] = useState('');
 const [page,setPage] = useState<'calendar'|'reports'>('calendar');
 useEffect(()=>{localStorage.setItem('attendance-records-v1',JSON.stringify(records))},[records]);
 const days = jalaaliMonthLength(ym.y,ym.m);
 const first = toGregorian(ym.y,ym.m,1);
 const offset = (new Date(first.gy,first.gm-1,first.gd).getDay()+1)%7;
 const dayKeys = Array.from({length:offset},()=>null as string|null).concat(Array.from({length:days},(_,i)=>keyOf(ym.y,ym.m,i+1)));
 const monthRecords = useMemo(()=>Object.entries(records).filter(([k])=>{const [y,m]=parseKey(k);return y===ym.y&&m===ym.m}),[records,ym]);
 const totalMins = monthRecords.reduce((a,[,r])=>a+duration(r),0);
 const complete = monthRecords.filter(([,r])=>r.entry&&r.exit).length;
 const incomplete = monthRecords.filter(([,r])=>Boolean(r.entry)!==Boolean(r.exit)).length;
 const selectedRec = records[selected] || {};
 const [sy,sm,sd] = parseKey(selected);
 const selectedJ = `${fa(sd)} ${monthNames[sm-1]} ${fa(sy)}`;
 const isToday = selected===keyOf(jToday.jy,jToday.jm,jToday.jd);
 const moveMonth=(delta:number)=>{let m=ym.m+delta,y=ym.y;if(m<1){m=12;y--}if(m>12){m=1;y++}setYm({y,m});setSelected(keyOf(y,m,1))};
 const jumpToday=()=>{setYm({y:jToday.jy,m:jToday.jm});setSelected(keyOf(jToday.jy,jToday.jm,jToday.jd))};
 const pickDay=(k:string)=>{setSelected(k)};
 const save=(r:Rec)=>{if(!r.entry&&!r.exit){const n={...records};delete n[selected];setRecords(n)}else setRecords({...records,[selected]:r});setModal(false);setNotice('تغییرات ذخیره شد');setTimeout(()=>setNotice(''),2200)};
 const quickRecord=()=>{const r={...selectedRec};if(!r.entry)r.entry=currentTime();else if(!r.exit)r.exit=currentTime();else {setDraft(r);setModal(true);return}save(r)};
 const openEdit=()=>{setDraft({...selectedRec});setModal(true)};
 const changeMonth=(v:string)=>{const [y,m]=v.split('-').map(Number);setYm({y,m});setSelected(keyOf(y,m,1))};
 const monthValue=`${ym.y}-${pad(ym.m)}`;
 const monthLabel=`${monthNames[ym.m-1]} ${fa(ym.y)}`;
 const lastSix=Array.from({length:6},(_,i)=>{let m=ym.m-5+i,y=ym.y;while(m<1){m+=12;y--}return {y,m,label:monthNames[m-1].slice(0,3)}}).map(x=>({...x,total:Object.entries(records).filter(([k,r])=>{const [y,m]=parseKey(k);return y===x.y&&m===x.m}).reduce((a,[,r])=>a+duration(r),0)}));
 const maxBar=Math.max(1,...lastSix.map(x=>x.total));
 return <div className="app-shell">
  <aside className="sidebar"><div className="brand"><div className="brand-mark"><Clock3 size={34}/></div><b>تردد من</b><small>مدیریت حضور و غیاب</small></div><nav><button className={page==='calendar'?'active':''} onClick={()=>setPage('calendar')}><CalendarDays/>تقویم ماهانه</button><button className={page==='reports'?'active':''} onClick={()=>setPage('reports')}><ChartNoAxesColumn/>گزارش‌ها</button></nav><div className="side-bottom"><div className="side-illustration"><CalendarCheck size={48}/><Clock3 size={34}/></div><span>نسخه شخصی ۱.۰</span></div></aside>
  <main className="main"><header className="topbar"><div><span className="eyebrow">داشبورد حضور و غیاب</span><h1>سلام، خوش آمدی <span>👋</span></h1></div><div className="avatar">م</div></header>
  <section className="month-toolbar"><button className="today-btn" onClick={jumpToday}><CalendarDays size={18}/> ماه جاری</button><div className="month-switch"><button aria-label="ماه بعد" onClick={()=>moveMonth(1)}><ChevronRight/></button><strong>{monthLabel}</strong><button aria-label="ماه قبل" onClick={()=>moveMonth(-1)}><ChevronLeft/></button></div><div className="month-select"><select value={monthValue} onChange={e=>changeMonth(e.target.value)} aria-label="انتخاب ماه">{Array.from({length:36},(_,i)=>{let m=jToday.jm-i,y=jToday.jy;while(m<1){m+=12;y--}return <option value={`${y}-${pad(m)}`} key={`${y}-${m}`}>{monthNames[m-1]} {fa(y)}</option>})}</select></div></section>
  <section className="stats-grid">
   <Stat icon={<CheckCircle2/>} tone="green" label="روزهای کامل" value={`${fa(complete)} روز`} sub={`از ${fa(days)} روز ماه`}/>
   <Stat icon={<Clock3/>} tone="blue" label="ساعات ثبت‌شده" value={`${fmtHours(totalMins)}`} sub="ساعت و دقیقه"/>
   <Stat icon={<AlertTriangle/>} tone="orange" label="روزهای ناقص" value={`${fa(incomplete)} روز`} sub="نیازمند تکمیل"/>
   <Stat icon={<Plus/>} tone="purple" label="روزهای دارای ثبت" value={`${fa(monthRecords.length)} روز`} sub="دارای حداقل یک زمان"/>
  </section>
  {page==='calendar'?<><div className="content-grid"><section className="panel calendar-panel"><div className="panel-heading"><div><h2>تقویم {monthLabel}</h2><p>برای مشاهده یا ثبت ساعت، یک روز را انتخاب کن.</p></div><div className="legend"><span><i className="dot green"/>کامل</span><span><i className="dot orange"/>ناقص</span><span><i className="dot blue"/>انتخاب‌شده</span></div></div><div className="calendar-grid weekdays">{weekdayNames.map(d=><div key={d}>{d}</div>)}</div><div className="calendar-grid">{dayKeys.map((k,i)=>{if(!k)return <div key={`empty-${i}`} className="empty-day"/>;const r=records[k]||{};const done=!!(r.entry&&r.exit),partial=!!(r.entry||r.exit);const chosen=k===selected;return <button key={k} onClick={()=>pickDay(k)} className={`day ${chosen?'chosen':''} ${done?'done':''} ${partial&&!done?'partial':''}`}><b>{fa(parseKey(k)[2])}</b>{done?<CheckCircle2 size={14}/>:partial?<span className="tiny-dot"/>:null}</button>})}</div><div className="calendar-foot"><span><i className="dot green"/> ثبت ورود و خروج</span><span><i className="dot orange"/> فقط یک ثبت</span><span><i className="dot gray"/> بدون ثبت</span></div></section>
  <section className="panel detail-panel"><div className="detail-head"><span>جزئیات روز انتخاب‌شده</span><b>{selectedJ}</b></div><div className="time-cards"><TimeCard label="ورود" time={selectedRec.entry} icon={<LogIn/>} tone="blue"/><TimeCard label="خروج" time={selectedRec.exit} icon={<LogOut/>} tone="green"/></div><div className={`status ${selectedRec.entry&&selectedRec.exit?'ok':selectedRec.entry||selectedRec.exit?'warn':'muted'}`}>{selectedRec.entry&&selectedRec.exit?'وضعیت: تکمیل شده':selectedRec.entry||selectedRec.exit?'وضعیت: ناقص':'هنوز ساعتی ثبت نشده'}</div><div className="detail-actions"><button className="primary-action" onClick={quickRecord} disabled={!isToday || !!(selectedRec.entry&&selectedRec.exit)}>{selectedRec.entry&&selectedRec.exit?'هر دو ساعت ثبت شده':!selectedRec.entry?'ثبت ورود با ساعت فعلی':'ثبت خروج با ساعت فعلی'} <Timer size={17}/></button><button className="outline-action" onClick={openEdit}><Pencil size={17}/> ویرایش دستی</button></div>{!isToday&&<p className="hint">برای روزهای گذشته، ساعت را از بخش «ویرایش دستی» وارد کن.</p>}{selectedRec.entry&&selectedRec.exit&&<div className="worked"><span>مدت حضور این روز</span><b>{fmtHours(duration(selectedRec))}</b></div>}</section></div>
  <section className="panel chart-panel"><div className="panel-heading"><div><h2>روند ساعات کاری</h2><p>مقایسه مجموع ساعات ثبت‌شده در شش ماه اخیر تا ماه انتخابی</p></div><span className="chart-legend"><i className="dot blue"/> ساعات کاری</span></div><div className="bars">{lastSix.map(x=><div className="bar-col" key={`${x.y}-${x.m}`}><span>{x.total?fmtHours(x.total):'—'}</span><div className="bar-track"><div className="bar" style={{height:`${Math.max(3,x.total/maxBar*100)}%`}}/></div><small>{x.label}</small></div>)}</div></section></>:<section className="panel reports-panel"><div className="panel-heading"><div><h2>گزارش ماهانه</h2><p>خلاصه عملکرد {monthLabel}</p></div><button className="outline-action" onClick={()=>setPage('calendar')}>بازگشت به تقویم</button></div><div className="report-summary"><div><small>مجموع ساعات حضور</small><strong>{fmtHours(totalMins)}</strong></div><div><small>روزهای کامل</small><strong>{fa(complete)}</strong></div><div><small>روزهای ناقص</small><strong>{fa(incomplete)}</strong></div><div><small>روزهای ثبت‌شده</small><strong>{fa(monthRecords.length)}</strong></div></div><div className="report-list"><h3>جزئیات روزها</h3>{monthRecords.sort(([a],[b])=>a.localeCompare(b)).map(([k,r])=><div className="report-row" key={k}><b>{fa(parseKey(k)[2])} {monthNames[ym.m-1]}</b><span>ورود: {r.entry||'—'}</span><span>خروج: {r.exit||'—'}</span><strong>{r.entry&&r.exit?fmtHours(duration(r)):'ناقص'}</strong><button onClick={()=>{setSelected(k);setPage('calendar')}}><Pencil size={15}/></button></div>)}{!monthRecords.length&&<div className="empty-state">برای این ماه هنوز اطلاعاتی ثبت نشده است.</div>}</div></section>}
  <footer>اطلاعات این نسخه فقط در همین مرورگر ذخیره می‌شود.</footer></main>
  {modal&&<div className="modal-backdrop" onClick={()=>setModal(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><h2>ویرایش ساعت تردد</h2><p>{selectedJ}</p></div><button className="icon-btn" onClick={()=>setModal(false)}><X/></button></div><label>ساعت ورود<input type="time" value={draft.entry||''} onChange={e=>setDraft({...draft,entry:e.target.value||undefined})}/></label><label>ساعت خروج<input type="time" value={draft.exit||''} onChange={e=>setDraft({...draft,exit:e.target.value||undefined})}/></label><div className="modal-actions"><button className="primary-action" onClick={()=>save(draft)}>ذخیره تغییرات</button><button className="delete-action" onClick={()=>{setDraft({});save({})}}><Trash2 size={17}/> حذف اطلاعات روز</button></div></div></div>}
  {notice&&<div className="toast"><CheckCircle2 size={17}/>{notice}</div>}
 </div>
}
function Stat({icon,tone,label,value,sub}:{icon:React.ReactNode,tone:string,label:string,value:string,sub:string}){return <div className={`stat ${tone}`}><div className="stat-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{sub}</small></div>}
function TimeCard({label,time,icon,tone}:{label:string,time?:string,icon:React.ReactNode,tone:string}){return <div className="time-card"><div className={`time-icon ${tone}`}>{icon}</div><span>{label}</span><b>{time||'--:--'}</b><small>{time?'ثبت شده':'ثبت نشده'}</small></div>}
export default App;