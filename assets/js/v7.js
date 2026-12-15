/* v7 — every block below is additive. Theme + fonts come entirely from the
   existing CSS variables; nothing above this script is altered by it. */

/* ── v7.9 SKELETON SHIMMER while events load ─────────────────────── */
(function(){
  const grid=document.getElementById('events-grid');
  if(grid&&grid.querySelector('.loading')){
    /* A+ rebuild (upgrade 3): no skeleton cards. The loading line is one ruled line, the same height as the
       empty line that may replace it (site.css block A+3), so nothing below moves */
    grid.classList.add('is-loading');
  }
})();

/* ── v7.8 SCROLL REVEAL: moved to assets/js/motion.js (loads first) on 29 Oct 2026 ── */

/* ── v7.12 CURSOR SPOTLIGHT on cards ─────────────────────────────── */
/* Desktop only (no listener on touch) + rAF-throttled, so it does at most one
   layout read + style write per frame instead of one per mousemove event. */
if(!(window.matchMedia&&matchMedia('(pointer:coarse)').matches)){
  let _rlSpotRaf=0,_rlSpotCard=null,_rlSpotX=0,_rlSpotY=0;
  document.addEventListener('mousemove',e=>{
    const card=e.target.closest&&e.target.closest('.event-card,.stat-card');
    if(!card)return;
    _rlSpotCard=card;_rlSpotX=e.clientX;_rlSpotY=e.clientY;
    if(_rlSpotRaf)return;
    _rlSpotRaf=requestAnimationFrame(()=>{
      _rlSpotRaf=0;
      const r=_rlSpotCard.getBoundingClientRect();
      _rlSpotCard.style.setProperty('--mx',((_rlSpotX-r.left)/r.width*100)+'%');
      _rlSpotCard.style.setProperty('--my',((_rlSpotY-r.top)/r.height*100)+'%');
    });
  },{passive:true});
}

/* ══ PUBLISHED IMPACT NUMBERS ═════════════════════════════════════════
   ★ THIS BLOCK IS THE SOURCE OF TRUTH FOR THE THREE HEADLINE STATS. ★
   There is no database — the site is a static file published from git, so
   these values ARE the published figures.

   To change what the public sees:
     1. edit the numbers below (or use the Impact Numbers panel in admin
        mode, which previews them and writes this exact block out for you),
     2. commit and push. GitHub Pages redeploys and everyone sees the change.

   null = let that number calculate itself from the events list.
   BUT countries and total_events must stay pinned while the Home impact row
   shows them: Home has no events list to count, so it would show the
   placeholder while About shows the real count. The build stops on a null
   there (_src/build.py, impact_figures).                                  */
const RL_IMPACT={
  countries:3,         /* pinned 13 Oct 2026 (Joe): UK · USA · Guatemala — matches the map, footer and FAQ; Ghana counts once that trip has happened */
  total_events:5,      /* Joe 15 Dec 2026: 5, with 9 Dec 2026 (pinned to 4 on 18 Oct 2026) — no longer counts the events list; keep it pinned (Home cannot count events: the build stops on a null) */
  lives_touched:440    /* Joe 15 Dec 2026: 320 + 120 (the 9 Dec 2026 hats-and-gloves night, one set each for 120 people); no automatic source — publish the figure here */
};
/* When you change any figure above, update the month in the "Figures as of" line under the stats. */

const RL_LIVES_FALLBACK=440;  /* used only if lives_touched is left null */
const RL_COUNTRIES_FALLBACK=3;/* shown before events load / none detected */
const RL_EVENTS_FALLBACK=2;   /* total events shown before the list loads, or if it fails — never a false 0 */

/* Working copy the admin panel previews into. Changing this only affects the
   browser you're sitting at — nothing is published until RL_IMPACT above is
   edited and pushed. */
let rlStatsOverride={...RL_IMPACT};


/* What each stat would be with nothing pinned. */
function rlAutoStats(){
  const evs=(typeof allEvents!=='undefined'&&allEvents)||[];
  const countries=new Set(evs.map(e=>detectCountry(e.name||''))).size;
  return{
    countries:countries||RL_COUNTRIES_FALLBACK,
    total_events:window._rlEventsOk?evs.length:RL_EVENTS_FALLBACK,
    lives_touched:RL_LIVES_FALLBACK
  };
}
/* THE source of truth for the three published numbers: a pinned value if there
   is one, otherwise the auto value. Anything on the site that displays these
   stats must read them from here, so nothing can contradict the headline.
   (Note `??` — a pinned 0 is a real value and is respected.) */
function rlEffectiveStats(){
  const auto=rlAutoStats();
  return{
    countries:rlStatsOverride.countries??auto.countries,
    total_events:rlStatsOverride.total_events??auto.total_events,
    lives_touched:rlStatsOverride.lives_touched??auto.lives_touched
  };
}
/* Resolve auto vs pinned and write the result into the three stat cards.
   Sets data-target too, so the count-up animation lands on the right number. */
function rlApplyStats(){
  const eff=rlEffectiveStats();
  /* each card by its data-stat (A+ rebuild, 4 Dec 2026: About's order is events, people, countries) */
  const card=k=>document.querySelector('.stats-section .stat-number[data-stat="'+k+'"]');
  const set=(el,v)=>{if(!el)return;el.dataset.target=v;el.textContent=v;};
  set(card('countries'),eff.countries);
  set(card('total_events'),eff.total_events);
  set(card('lives_touched'),eff.lives_touched);
  if(window.rlRefreshGoal)window.rlRefreshGoal(); /* keep the goal bar in step */
  return eff;
}
/* Mirror current state into the admin form; placeholders show the auto value
   so it's obvious what "blank" will fall back to. */
function rlFillStatsForm(){
  const ids=['rl-stat-countries','rl-stat-events','rl-stat-lives'];
  /* Never overwrite a field the admin is actively typing into (loadEvents can
     re-run mid-edit after an upload or delete). */
  const act=document.activeElement;
  if(act&&ids.indexOf(act.id)!==-1)return;
  const auto=rlAutoStats();
  const put=(id,val,autoVal)=>{
    const el=document.getElementById(id);
    if(!el)return;
    el.value=(val==null?'':val);
    el.placeholder='Auto — '+autoVal;
  };
  put('rl-stat-countries',rlStatsOverride.countries,auto.countries);
  put('rl-stat-events',rlStatsOverride.total_events,auto.total_events);
  put('rl-stat-lives',rlStatsOverride.lives_touched,auto.lives_touched);
}
/* Render the RL_IMPACT block for the values currently in the form. This is what
   gets pasted back into assets/js/v7.js (then py _src/build.py) — it IS the publish step. */
function rlImpactSnippet(v){
  const f=x=>(x===null?'null':x);
  return 'const RL_IMPACT={\n'+
         '  countries:'+f(v.countries)+',\n'+
         '  total_events:'+f(v.total_events)+',\n'+
         '  lives_touched:'+f(v.lives_touched)+'\n'+
         '};';
}
/* Preview the typed numbers on the page AND emit the code to publish them.
   Nothing here reaches the internet — there is no backend to save to. */
async function rlApplyAndCopy(){
  /* Blank = let it calculate itself. Anything else must be a whole number ≥ 0. */
  const read=id=>{
    const raw=(document.getElementById(id).value||'').trim();
    if(raw==='')return null;
    const n=Number(raw);
    if(!isFinite(n)||n<0||Math.floor(n)!==n)throw new Error('Use a whole number of 0 or more, or leave the field blank to calculate it automatically.');
    return n;
  };
  let next;
  try{
    next={
      countries:read('rl-stat-countries'),
      total_events:read('rl-stat-events'),
      lives_touched:read('rl-stat-lives')
    };
  }catch(err){alert(err.message);return;}

  rlStatsOverride=next;
  rlApplyStats();

  const code=rlImpactSnippet(next);
  const hint=document.getElementById('rl-stats-hint');
  const changed=JSON.stringify(next)!==JSON.stringify(RL_IMPACT);
  if(hint){
    hint.innerHTML=
      (changed
        ? '<strong>Previewing — not published yet.</strong> Replace the <code>RL_IMPACT</code> block in <code>assets/js/v7.js</code> with this, run <code>py _src/build.py</code>, then commit &amp; push:'
        : '<strong>These are already the published numbers.</strong> Nothing to push.')+
      '<pre class="stat-edit-code">'+escapeHtml(code)+'</pre>';
  }
  if(!changed)return;
  try{
    await navigator.clipboard.writeText(code);
    if(window.showToast)showToast('Code copied — paste into assets/js/v7.js, rebuild, then push');
  }catch(_){
    /* Clipboard needs a secure context; the code is on screen either way. */
    if(window.showToast)showToast('Preview applied — copy the code shown below');
  }
}
/* Blank every field → all three stats go back to calculating themselves. */
function rlClearStats(){
  ['rl-stat-countries','rl-stat-events','rl-stat-lives'].forEach(id=>{
    const el=document.getElementById(id);if(el)el.value='';
  });
  rlApplyAndCopy();
}
/* ── Impact Numbers modal ─────────────────────────────────────────── */
function openImpactModal(){
  rlFillStatsForm();
  const hint=document.getElementById('rl-stats-hint');
  if(hint)hint.innerHTML='';
  const m=document.getElementById('impact-modal');
  if(!m)return;
  m.classList.add('active');
  setTimeout(()=>{const f=document.getElementById('rl-stat-countries');if(f)f.focus();},80);
}
function closeImpactModal(){
  const m=document.getElementById('impact-modal');
  if(m)m.classList.remove('active');
}
/* Backdrop click + Escape, same as the other modals on the page. */
(function(){
  const m=document.getElementById('impact-modal');
  if(!m)return;
  m.addEventListener('click',e=>{if(e.target===m)closeImpactModal();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&m.classList.contains('active'))closeImpactModal();
  });
})();
/* Restore the page to the numbers that are actually published in this file. */
function rlRevertStats(){
  rlStatsOverride={...RL_IMPACT};
  rlApplyStats();
  rlFillStatsForm();
  const hint=document.getElementById('rl-stats-hint');
  if(hint)hint.innerHTML='';
  if(window.showToast)showToast('Reverted to the published numbers');
}

/* ── v7.5 GOAL THERMOMETER + v7.6 MONTHLY HEATMAP ────────────────── */
/* The goal (fix pass, Dec 2026; design pack 12.3.8). RL_GOAL is read by _src/build.py, which prints the figure, the
   goal, the percentage and the fill's width into events.html, so they show without JavaScript and nothing counts up
   from 0. Joe set 500 as the goal for people helped in person; whether it counts 2026 only is his to confirm (the figure
   it is measured against counts from November 2025). This only re-paints when the published figure differs from the
   printed one (an admin-pinned number). */
const RL_GOAL=500;
(function(){
  const card=document.getElementById('goal-card');
  if(!card)return;
  const fill=document.getElementById('goal-fill'),nowEl=document.getElementById('goal-now'),pctEl=document.getElementById('goal-pct');
  const livesNow=()=>{try{const v=rlEffectiveStats().lives_touched;if(v!=null&&!isNaN(+v))return +v;}catch(e){}return null;};
  function paint(){
    const lives=livesNow();
    if(lives==null||!nowEl||String(lives)===nowEl.getAttribute('data-v'))return;
    const pct=Math.min(100,Math.round(lives/RL_GOAL*100));
    nowEl.textContent=new Intl.NumberFormat('en-GB').format(lives);nowEl.setAttribute('data-v',lives);
    if(fill)fill.style.width=pct+'%';
    if(pctEl)pctEl.textContent=pct+'% of goal';
  }
  window.rlRefreshGoal=paint;
})();

/* Publish the numbers from RL_IMPACT. Must run AFTER the definitions above —
   the boot block earlier in the page is a separate <script>, so calling it
   there would throw before this block has parsed. */
rlApplyStats();
rlFillStatsForm();

const MONTHS_SHORT=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_LONG=['January','February','March','April','May','June','July','August','September','October','November','December'];
/* Group events by the month ("yyyy-mm") of their event_date, each list sorted by day. */
function _rlEventsByMonth(){
  const map={};
  ((typeof allEvents!=='undefined'&&allEvents)||[]).forEach(e=>{
    if(e&&e.event_date){const k=String(e.event_date).slice(0,7);(map[k]=map[k]||[]).push(e);}
  });
  /* plain comparison of the ISO "yyyy-mm-dd" dates, the same order as localeCompare without paying for
     Intl's collator inside the events-response task (18 Oct 2026) */
  Object.values(map).forEach(a=>a.sort((x,y)=>{const p=String(x.event_date),q=String(y.event_date);return p<q?-1:p>q?1:0;}));
  return map;
}
/* Momentum — the next 18 months as blocks; a month lights up if it holds dated events. */
function renderMomentum(){
  const grid=document.getElementById('mom-grid');
  if(!grid)return;
  const now=new Date(),pad=n=>String(n).padStart(2,'0');
  const startY=now.getFullYear(),startM=now.getMonth();
  const curK=`${startY}-${pad(startM+1)}`;
  const map=_rlEventsByMonth();
  let html='';
  for(let i=0;i<18;i++){
    const d=new Date(startY,startM+i,1),y=d.getFullYear(),m=d.getMonth();
    const k=`${y}-${pad(m+1)}`,evs=map[k]||[],has=evs.length;
    let cls='mom-block';
    if(k===curK)cls+=' cal-current';
    if(has)cls+=' cal-has';
    html+=`<div class="${cls}"${has?` data-k="${k}"`:''}>`+
      (has?`<span class="mom-n">${evs.length}</span>`:'')+
      `<span class="mom-m">${MONTHS_SHORT[m]}</span><span class="mom-y">${y}</span></div>`;
  }
  /* rebuild only when the blocks change (16 Oct 2026): the events load rebuilt all 18 even when
     nothing in the next 18 months had moved */
  if(grid._rlHtml!==html){grid.innerHTML=html;grid._rlHtml=html;}
  const det=document.getElementById('mom-detail');
  if(det&&det.firstChild)det.innerHTML='';
}
(function(){
  const g=document.getElementById('mom-grid');
  if(g)g.addEventListener('click',e=>{
    const block=e.target.closest('.cal-has');if(!block)return;
    const k=block.getAttribute('data-k'),evs=_rlEventsByMonth()[k]||[];
    const det=document.getElementById('mom-detail');if(!det)return;
    const parts=k.split('-'),label=`${MONTHS_SHORT[parseInt(parts[1],10)-1]} ${parts[0]}`;
    det.innerHTML=`<span class="cal-detail-day">${label}</span>`+
      evs.map(ev=>{
        const day=ev.event_date?String(ev.event_date).slice(8,10):'';
        return `<button class="cal-detail-ev" onclick="viewEvent(${ev.id})">${day?day+' · ':''}${escapeHtml(ev.name)}</button>`;
      }).join('');
    det.scrollIntoView({block:'nearest'}); /* html{scroll-behavior} decides: smooth unless reduced motion */
  });
})();
renderMomentum();                                  // paint now
window.rlOnEventsLoaded=function(){renderMomentum();}; // re-paint once data lands

/* ── EVENTS CALENDAR (Momentum) ──────────────────────────────────────
   Admin sets a date per PDF event (PATCH event_date — needs RL_TOKEN);
   dated events render on an in-app month calendar. Reads the same
   allEvents array, so setting a date syncs to the calendar instantly. */
let calView=null;
function _rlEventsByDate(){
  const map={};
  ((typeof allEvents!=='undefined'&&allEvents)||[]).forEach(e=>{
    if(e&&e.event_date){const k=String(e.event_date).slice(0,10);(map[k]=map[k]||[]).push(e);}
  });
  return map;
}
function renderCalendar(){
  const grid=document.getElementById('cal-grid');
  if(!grid)return;
  const now=new Date();
  /* First paint (13 Oct 2026 fix): until the events request settles, draw a neutral six-week
     skeleton instead of the current month. Painting October and then jumping to the month of the
     next event (5 rows → 6) was the load-time flash and layout shift. If the visitor taps a month
     arrow first, render for real straight away. */
  if(!window._rlEventsSettled&&!window._rlCalTouched){
    grid.setAttribute('aria-busy','true');
    grid.innerHTML=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<div class="cal-dow">${d}</div>`).join('')
      +'<div class="cal-cell cal-pad"></div>'.repeat(42);
    grid._rlHtml=null;
    return;
  }
  if(!calView){
    calView={y:now.getFullYear(),m:now.getMonth()};
    const _evd=(((typeof allEvents!=='undefined'&&allEvents)||[]).filter(e2=>e2&&e2.event_date).map(e2=>new Date(e2.event_date))).sort((a,b)=>a-b);
    if(_evd.length&&!_evd.some(d=>d.getFullYear()===calView.y&&d.getMonth()===calView.m)){
      const nx=_evd.find(d=>d>=now)||_evd[_evd.length-1];
      calView={y:nx.getFullYear(),m:nx.getMonth()};
    }
  }
  const y=calView.y,m=calView.m,pad=n=>String(n).padStart(2,'0');
  grid.removeAttribute('aria-busy');
  const monthEl=document.getElementById('cal-month');
  /* same text as toLocaleString('en',{month:'long',year:'numeric'}), without the cost of Intl's first call */
  if(monthEl){const lbl=MONTHS_LONG[m]+' '+y;if(monthEl.textContent!==lbl)monthEl.textContent=lbl;}
  const map=_rlEventsByDate();
  const dows=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const lead=(new Date(y,m,1).getDay()+6)%7;       // Monday-first
  const dim=new Date(y,m+1,0).getDate();
  const todayK=`${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
  let html=dows.map(d=>`<div class="cal-dow">${d}</div>`).join('');
  for(let i=0;i<lead;i++)html+='<div class="cal-cell cal-pad"></div>';
  for(let d=1;d<=dim;d++){
    const k=`${y}-${pad(m+1)}-${pad(d)}`;
    const has=map[k]&&map[k].length;
    let cls='cal-cell';
    if(k===todayK)cls+=' cal-today';
    if(has)cls+=' cal-has';
    html+=`<div class="${cls}"${has?` data-k="${k}"`:''}>${d}</div>`;
  }
  /* always six week rows (42 slots), so the card keeps one height whichever month is shown */
  for(let i=lead+dim;i<42;i++)html+='<div class="cal-cell cal-pad"></div>';
  /* rebuilt only when it changes: each events load used to render the calendar twice (16 Oct 2026) */
  if(grid._rlHtml!==html){grid.innerHTML=html;grid._rlHtml=html;}
  /* the first real paint fades the day numbers in once (opacity only) instead of popping */
  if(!window._rlCalShown){
    window._rlCalShown=true;
    grid.classList.add('cal-enter');
    setTimeout(()=>grid.classList.remove('cal-enter'),400);
  }
  const det=document.getElementById('cal-detail');
  if(det&&det.firstChild)det.innerHTML='';
}
function renderManage(){
  const list=document.getElementById('manage-list');
  if(!list)return;
  /* The panel is admin-only (hidden for visitors), so it is built only while signed in, and on sign-in
     (the observer below); a visitor's events load no longer pays for it (18 Oct 2026). */
  if(!document.body.classList.contains('admin')){list._rlStale=true;return;}
  list._rlStale=false;
  const evs=(((typeof allEvents!=='undefined'&&allEvents)||[]).slice())
    .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
  if(!evs.length){list.innerHTML='<div class="manage-empty">No events yet — upload one above.</div>';return;}
  list.innerHTML=evs.map(e=>`
    <div class="manage-row">
      <input type="text" class="manage-name" value="${escapeHtml(e.name)}" onchange="setEventName(${e.id},this.value)" aria-label="Event name">
      <input type="date" class="manage-date" value="${e.event_date?String(e.event_date).slice(0,10):''}" onchange="setEventDate(${e.id},this.value)" aria-label="Event date">
      <button class="btn btn-replace" onclick="replacePdf(${e.id})">Replace</button>
      <button class="btn btn-delete" onclick="deleteEvent(${e.id})">Delete</button>
    </div>`).join('');
}
async function setEventDate(id,val){
  if(!RL_TOKEN){alert('Admin sign-in required to set a date.');renderManage();return;}
  try{
    const r=await fetch(`${SB_URL}/rest/v1/risinglight_events?id=eq.${id}`,{
      method:'PATCH',
      headers:{'apikey':SB_ANON,'Authorization':`Bearer ${RL_TOKEN}`,'Content-Type':'application/json','Prefer':'return=representation'},
      body:JSON.stringify({event_date:val||null})
    });
    if(r.status===401||r.status===403){if(typeof clearAdminSession==='function')clearAdminSession();alert('Session expired — please sign in again.');return;}
    if(!r.ok){const t=await r.text().catch(()=>'');throw new Error(`Save failed (${r.status}): ${t}`);}
    const ev=((typeof allEvents!=='undefined'&&allEvents)||[]).find(x=>x.id===id);
    if(ev)ev.event_date=val||null;
    renderCalendar();renderMomentum();renderManage();
    if(window.showToast)window.showToast(val?'Date set':'Date cleared');
  }catch(err){console.error('setEventDate',err);alert('Could not save date. '+err.message);}
}
async function setEventName(id,val){
  if(!RL_TOKEN){alert('Admin sign-in required to rename events.');renderManage();return;}
  const name=(val||'').trim();
  if(!name){alert('Name cannot be empty.');renderManage();return;}
  const ev=((typeof allEvents!=='undefined'&&allEvents)||[]).find(x=>x.id===id);
  if(ev&&ev.name===name)return; /* unchanged — skip the write */
  try{
    const r=await fetch(`${SB_URL}/rest/v1/risinglight_events?id=eq.${id}`,{
      method:'PATCH',
      headers:{'apikey':SB_ANON,'Authorization':`Bearer ${RL_TOKEN}`,'Content-Type':'application/json','Prefer':'return=minimal'},
      body:JSON.stringify({name:name})
    });
    if(r.status===401||r.status===403){if(typeof clearAdminSession==='function')clearAdminSession();alert('Session expired — please sign in again.');return;}
    if(!r.ok){const t=await r.text().catch(()=>'');throw new Error(`Rename failed (${r.status}): ${t}`);}
    if(window.showToast)window.showToast('Name updated ✓');
    /* name feeds country detection, ticker, cards & calendar — reload all */
    await loadEvents();
  }catch(err){console.error('setEventName',err);alert('Could not rename. '+err.message);}
}
(function(){
  const prev=window.rlOnEventsLoaded;
  window.rlOnEventsLoaded=function(){if(prev)prev();renderCalendar();renderManage();};
  new MutationObserver(()=>{const l=document.getElementById('manage-list');if(l&&l._rlStale&&document.body.classList.contains('admin'))renderManage();})
    .observe(document.body,{attributes:true,attributeFilter:['class']});
  const stepMonth=delta=>{window._rlCalTouched=true;calView=calView||{y:new Date().getFullYear(),m:new Date().getMonth()};
    let mm=calView.m+delta,yy=calView.y;
    if(mm<0){mm=11;yy--;}else if(mm>11){mm=0;yy++;}
    calView={y:yy,m:mm};renderCalendar();};
  const p=document.getElementById('cal-prev'),n=document.getElementById('cal-next'),g=document.getElementById('cal-grid');
  if(p)p.onclick=()=>stepMonth(-1);
  if(n)n.onclick=()=>stepMonth(1);
  if(g)g.addEventListener('click',e=>{
    const cell=e.target.closest('.cal-has');if(!cell)return;
    const k=cell.getAttribute('data-k'),evs=_rlEventsByDate()[k]||[];
    const det=document.getElementById('cal-detail');if(!det)return;
    det.innerHTML=`<span class="cal-detail-day">${k}</span>`+
      evs.map(ev=>`<button class="cal-detail-ev" onclick="viewEvent(${ev.id})">${escapeHtml(ev.name)}</button>`).join('');
  });
  // Swipe to change month on touch (passive listeners — no scroll jank).
  // Horizontal-dominant gestures only, so vertical page scrolling wins.
  if(g){
    let tx=0,ty=0;
    g.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY;},{passive:true});
    g.addEventListener('touchend',e=>{
      const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;
      if(Math.abs(dx)>44&&Math.abs(dx)>Math.abs(dy)*1.5)stepMonth(dx<0?1:-1);
    },{passive:true});
  }
  renderCalendar();renderManage();
})();

/* (v7 globe arcs + pin interactivity removed with the globe — the reach map
   handles location cards + event filtering itself) */

console.log('[Rising Light v7] Reach map (blueprint dots · location cards · tap-to-filter) + impact tracker (goal bar · heatmap · country bars) + polish (reveal · skeletons · toasts · spotlight · progress · back-to-top · rays) loaded');
