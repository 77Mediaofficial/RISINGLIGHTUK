
/* SECURITY: RL_TOKEN is a real Supabase JWT set only after email+password
   authentication against /auth/v1/token. It is NEVER set client-side from
   a URL param or hardcoded password. The anon key above is safe to expose
   only for public reads — all writes require RL_TOKEN. */
let RL_TOKEN=null;

let allEvents=[];
let currentFilter='all';
let currentCountry='all';
let isUploading=false;
let currentPDF=null;
let currentPDFData=null;
let currentPage=1;
let totalPages=0;

/* Country flag emoji map. Add more as you expand to new countries. */
const COUNTRY_FLAGS={
  'UK':'🇬🇧','USA':'🇺🇸','India':'🇮🇳','Kenya':'🇰🇪','Nepal':'🇳🇵',
  'Bangladesh':'🇧🇩','Pakistan':'🇵🇰','Nigeria':'🇳🇬','South Africa':'🇿🇦',
  'Ghana':'🇬🇭','Uganda':'🇺🇬','Ethiopia':'🇪🇹','Guatemala':'🇬🇹','Other':'🌍'
};

/* Detect country from event name. Searches case-insensitively for keywords.
   Falls back to "Other" if no match. Add aliases as needed. */
function detectCountry(name){
  if(!name)return'Other';
  const n=name.toLowerCase();
  const aliases={
    'UK':['uk','united kingdom','britain','london','surrey','manchester','birmingham','england','scotland','wales'],
    'USA':['usa','united states','america','arizona','phoenix','new york','los angeles','chicago','texas','florida','california'],
    'India':['india','mumbai','delhi','bangalore','kolkata','chennai'],
    'Kenya':['kenya','nairobi'],
    'Nepal':['nepal','kathmandu'],
    'Bangladesh':['bangladesh','dhaka'],
    'Pakistan':['pakistan','karachi','lahore','islamabad'],
    'Nigeria':['nigeria','lagos','abuja'],
    'South Africa':['south africa','cape town','johannesburg'],
    'Ghana':['ghana','accra'],
    'Uganda':['uganda','kampala'],
    'Ethiopia':['ethiopia','addis ababa'],
    'Guatemala':['guatemala','guatemala city']
  };
  for(const [country,keywords] of Object.entries(aliases)){
    if(keywords.some(k=>n.includes(k)))return country;
  }
  return'Other';
}

/* pdf.js loads on first use (22 Oct 2026). Only opening an event's PDF needs it, so no page downloads
   it up front any more. Same file, integrity hash and attributes as the old <script> tag. */
let _rlPdfP=null;
function rlPdfReady(){
  if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
  if(_rlPdfP)return _rlPdfP;
  _rlPdfP=new Promise((res,rej)=>{
    const s=document.createElement('script');
    s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.integrity='sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==';
    s.crossOrigin='anonymous';s.referrerPolicy='no-referrer';
    s.onload=()=>{window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';res(window.pdfjsLib);};
    s.onerror=()=>{_rlPdfP=null;s.remove();rej(new Error('pdf.js did not load'));};
    document.head.appendChild(s);
  });
  return _rlPdfP;
}

const fileInput=document.getElementById('file-input');
const uploadZone=document.getElementById('upload-zone');
const uploadStatus=document.getElementById('upload-status');

/* the upload box is on the Events page only (22 Oct 2026: the site became separate pages) */
if(fileInput&&uploadZone){
fileInput.addEventListener('change',handleFiles);
uploadZone.addEventListener('dragover',e=>{e.preventDefault();uploadZone.classList.add('dragover')});
uploadZone.addEventListener('dragleave',()=>uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop',e=>{
  e.preventDefault();
  uploadZone.classList.remove('dragover');
  handleFiles({target:{files:e.dataTransfer.files}});
});
}

async function handleFiles(e){
  /* SECURITY FIX: Require a verified admin JWT (RL_TOKEN), not just
     a client-side sessionStorage flag.
     ARCHITECTURE FIX: Upload to Supabase Storage (binary), store only the
     public URL in the DB. Old approach stored base64 (~4-5× larger) directly
     in the postgres column, which hits row-size limits and bloats the DB. */
  if(!RL_TOKEN){
    uploadStatus.textContent='✗ Admin sign-in required to upload events.';
    uploadStatus.className='upload-status error';
    return;
  }
  if(isUploading){
    uploadStatus.textContent='⏳ Please wait for current upload to finish...';
    uploadStatus.className='upload-status';
    return;
  }

  const MAX_BYTES=10*1024*1024; /* 10 MB */
  const files=Array.from(e.target.files);

  isUploading=true;
  uploadStatus.textContent='Uploading...';
  uploadStatus.className='upload-status';

  for(const file of files){
    if(file.type!=='application/pdf'){
      uploadStatus.textContent='✗ Please upload PDF files only.';
      uploadStatus.className='upload-status error';
      isUploading=false;
      break;
    }
    if(file.size>MAX_BYTES){
      uploadStatus.textContent=`✗ File too large (${(file.size/1024/1024).toFixed(1)} MB). Maximum is 10 MB.`;
      uploadStatus.className='upload-status error';
      isUploading=false;
      break;
    }

    try{
      /* Step 1: Upload binary PDF to Supabase Storage */
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
      const storagePath=`${Date.now()}-${safeName}`;

      const storageR=await fetch(`${SB_URL}/storage/v1/object/event-pdfs/${storagePath}`,{
        method:'POST',
        headers:{
          'Authorization':`Bearer ${RL_TOKEN}`,
          'Content-Type':'application/pdf',
          'x-upsert':'false'
        },
        body:file
      });

      if(storageR.status===401||storageR.status===403){
        clearAdminSession();
        uploadStatus.textContent='✗ Session expired — please sign in again.';
        uploadStatus.className='upload-status error';
        isUploading=false;
        return;
      }
      if(!storageR.ok){
        const errTxt=await storageR.text().catch(()=>'');
        throw new Error(`Storage upload failed (${storageR.status}): ${errTxt}`);
      }

      /* Step 2: Build the public URL — bucket must be set to public in Supabase */
      const publicUrl=`${SB_URL}/storage/v1/object/public/event-pdfs/${storagePath}`;

      /* Step 3: Insert DB row with pdf_url (not base64) */
      const dbR=await fetch(`${SB_URL}/rest/v1/risinglight_events`,{
        method:'POST',
        headers:{
          'apikey':SB_ANON,
          'Authorization':`Bearer ${RL_TOKEN}`,
          'Content-Type':'application/json',
          'Prefer':'return=representation'
        },
        body:JSON.stringify({
          name:file.name.replace(/\.pdf$/i,''),
          size:(file.size/1024).toFixed(1)+' KB',
          pdf_url:publicUrl
        })
      });

      if(dbR.status===401||dbR.status===403){
        clearAdminSession();
        uploadStatus.textContent='✗ Session expired — please sign in again.';
        uploadStatus.className='upload-status error';
        isUploading=false;
        return;
      }
      if(dbR.ok){
        uploadStatus.textContent='✓ Upload successful! Ready for next upload.';
        uploadStatus.className='upload-status success';
        await loadEvents();
        setTimeout(()=>{uploadStatus.textContent='';},3000);
      }else{
        const errTxt=await dbR.text().catch(()=>'');
        throw new Error(`DB insert failed (${dbR.status}): ${errTxt}`);
      }
    }catch(err){
      uploadStatus.textContent=`✗ Upload error: ${err.message}`;
      uploadStatus.className='upload-status error';
    }finally{
      isUploading=false;
    }
  }
  fileInput.value='';
}

async function loadEvents(){
  const grid=document.getElementById('events-grid');
  const fail=msg=>{if(grid){grid.classList.remove('is-loading');grid.innerHTML=`<div class="empty"><p class="empty-sub">The events list could not load. ${msg}</p></div>`;}
    /* the request has settled (badly): the calendar leaves its skeleton and shows this month */
    window._rlEventsSettled=true;if(typeof renderCalendar==='function')renderCalendar();};

  /* Network layer: a thrown fetch is a connection problem; a non-OK status is a
     server problem. The OLD code only handled r.ok and the catch — a 4xx/5xx
     left the skeleton loaders spinning forever with no message. */
  let r;
  try{
    r=await fetch(`${SB_URL}/rest/v1/risinglight_events?order=created_at.desc`,{
      headers:{'apikey':SB_ANON,'Authorization':`Bearer ${SB_ANON}`}
    });
  }catch(e){
    fail('Check your connection and try again.');
    return;
  }
  if(!r.ok){
    fail(`Server returned ${r.status}. Please try again later.`);
    return;
  }
  try{
    allEvents=await r.json();
  }catch(e){
    fail('The response could not be read.');
    return;
  }
  window._rlEventsSettled=true; /* the calendar may now paint a real month (see renderCalendar) */
  window._rlEventsOk=true;      /* the headline event count may now count the real list (rlAutoStats) */
  /* Events page: the month grid and the calendar show only once there are events (Joe, 23 Oct 2026) */
  {const mom=document.getElementById('momentum');if(mom)mom.classList.toggle('mom-empty',!allEvents.length);}

  /* Rendering is isolated from the network try/catch so a rendering exception
     can't masquerade as a "failed to load" message — it surfaces in the console
     instead, and loadEvents still resolves so boot-time counters animate. */
  try{
    /* Impact numbers recalculate from the events just loaded — unless an admin
       has pinned a value, which rlApplyStats honours. */
    if(typeof rlApplyStats==='function')rlApplyStats();
    if(!window._rlCalTouched){calView=null;if(typeof renderCalendar==='function')renderCalendar();}
    if(typeof rlFillStatsForm==='function')rlFillStatsForm();
    renderCountryFilters();
    if(window.rlOnEventsLoaded)window.rlOnEventsLoaded(); // v7: heatmap etc.
  }catch(e){
    console.error('[Rising Light] post-load render failed:',e);
  }
  /* The ticker and the events list sit below CH.03 and are the heavy part of this render (layout and
     text shaping of every new card). They run after the next frame, so CH.03's own updates paint first,
     and while CH.03's goal is counting up they wait for it to land, so the count never freezes
     mid-climb (16 Oct 2026). The wait is capped at 2 s (a hidden tab pauses the count). After the count
     lands they still wait one frame, so its final number paints before this render (18 Oct 2026). */
  const _rest=()=>{try{renderTicker();renderEvents();}catch(e){console.error('[Rising Light] post-load render failed:',e);}
    requestAnimationFrame(rlSettleHash); /* the list has its real height now (22 Oct 2026) */};
  const _next=()=>requestAnimationFrame(()=>setTimeout(_rest,0));
  const _goal=document.getElementById('goal-card');
  const _listAfterGoal=!!(_goal&&grid&&(_goal.compareDocumentPosition(grid)&Node.DOCUMENT_POSITION_FOLLOWING));
  if(window.rlGoalBusy&&_listAfterGoal)Promise.race([window.rlGoalBusy,new Promise(r=>setTimeout(r,2000))]).then(_next);
  else _next();
}

function filterEvents(filter){
  currentFilter=filter;
  // Activate the matching tab by its filter — works whether called from a click
  // OR from a keyboard shortcut (which has no global `event`).
  document.querySelectorAll('.filter-tab').forEach(t=>{
    const oc=t.getAttribute('onclick')||'';
    t.classList.toggle('active', oc.includes("'"+filter+"'"));
  });
  const grid=document.getElementById('events-grid');
  if(grid){grid.style.opacity='0.6';grid.style.transform='translateY(4px)';
    setTimeout(()=>{grid.style.opacity='';grid.style.transform='';renderEvents();},200);
  }else{renderEvents();}
}

function renderEvents(){
  const grid=document.getElementById('events-grid');
  if(!grid)return; /* the list lives on the Events page only */
  grid.classList.remove('is-loading');
  const count=document.getElementById('event-count');

  let filtered=allEvents.filter(e=>{
    const country=detectCountry(e.name);
    const matchesCountry=currentCountry==='all'||country===currentCountry;
    if(!matchesCountry)return false;
    if(currentFilter==='all')return true;
    const daysDiff=Math.floor((new Date()-new Date(e.created_at))/(1000*60*60*24));
    if(currentFilter==='recent')return daysDiff<=7;
    return true;
  });

  if(count){
    count.textContent=filtered.length+' event'+(filtered.length!==1?'s':'');
    count.style.display=filtered.length?'':'none'; /* no "0 events" pill: the empty state below says it in words */
  }

  /* country-filter reset — visible only while a filter is active */
  const clr=document.getElementById('filter-clear');
  if(clr){
    clr.classList.toggle('on',currentCountry!=='all');
    if(currentCountry!=='all')clr.textContent='Showing '+currentCountry+' — show all events ×';
  }

  if(filtered.length===0){
    grid.innerHTML=currentCountry!=='all'&&allEvents.length
      ? '<div class="empty"><p class="empty-sub">No events listed for '+escapeHtml(currentCountry)+'. Choose <strong>Show all events</strong> above to see the rest.</p></div>'
      /* fix pass (Dec 2026, finding 10): nothing at all. The build's Next up (or its own "No more events" line) is
         directly above, so an empty list adds no second empty state */
      : '';
    return;
  }

  grid.innerHTML=filtered.map(e=>{
    const daysDiff=Math.floor((new Date()-new Date(e.created_at))/(1000*60*60*24));
    const badge=daysDiff<=7?'New':'';
    const country=detectCountry(e.name);
    /* The share text travels as an HTML-escaped data attribute, never inside an inline
       onclick: encodeURIComponent leaves ' ( ) unescaped, so a name like CHARLIE'S
       PROMISE broke out of the old onclick string (and an admin-typed name could run
       code). One delegated listener (initShareButtons) reads it back. */
    const shareText=escapeHtml('Rising Light event: '+e.name);
    return `
    <div class="event-card">
      ${badge?`<div class="event-badge">${badge}</div>`:''}
      <div class="event-name">${escapeHtml(e.name)}</div>
      <div class="event-actions">
        <button class="btn btn-primary" onclick="viewEvent(${e.id})">View Details</button>
      </div>
      <div class="event-share">
        <button type="button" class="share-btn" data-share="twitter" data-text="${shareText}" aria-label="Share on X" title="Share on X">𝕏</button>
        <button type="button" class="share-btn" data-share="whatsapp" data-text="${shareText}" title="Share on WhatsApp">WhatsApp</button>
        <button type="button" class="share-btn" data-share="copy" data-text="${shareText}" title="Copy link">Copy Link</button>
      </div>
    </div>
  `}).join('');
}

function escapeHtml(s){if(!s)return'';return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}

async function deleteEvent(id){
  /* SECURITY FIX: Require RL_TOKEN (real JWT). Previously used SB_ANON as
     Bearer — any visitor who knew an event ID could DELETE it via curl. */
  if(!RL_TOKEN){alert('Admin sign-in required to delete events.');return;}
  if(!confirm('Delete this event? This cannot be undone.'))return;

  const ev=allEvents.find(e=>e.id===id);

  try{
    const r=await fetch(`${SB_URL}/rest/v1/risinglight_events?id=eq.${id}`,{
      method:'DELETE',
      headers:{
        'apikey':SB_ANON,
        'Authorization':`Bearer ${RL_TOKEN}`
      }
    });
    if(r.status===401||r.status===403){
      clearAdminSession();
      alert('Session expired — please sign in again.');
      return;
    }
    if(r.ok){
      /* Best-effort: also remove the file from Storage */
      if(ev&&ev.pdf_url){
        const match=ev.pdf_url.match(/\/event-pdfs\/(.+)$/);
        if(match){
          fetch(`${SB_URL}/storage/v1/object/event-pdfs/${match[1]}`,{
            method:'DELETE',
            headers:{'Authorization':`Bearer ${RL_TOKEN}`}
          }).catch(()=>{});
        }
      }
      await loadEvents();
    }else{
      alert('Delete failed');
    }
  }catch(err){
    alert('Delete error: '+err.message);
  }
}

/* ===== REPLACE PDF (admin) — swap the file, keep the same event row =====
   PATCHes the existing row so id / name / event_date / created_at all survive:
   the calendar date you set and the card's position don't change, only the PDF.
   Mirrors the upload (storage POST) + delete (storage cleanup) patterns. */
let replaceTargetId=null;
const replaceInput=document.createElement('input');
replaceInput.type='file';replaceInput.accept='.pdf';replaceInput.style.display='none';
document.body.appendChild(replaceInput);

function replacePdf(id){
  if(!RL_TOKEN){alert('Admin sign-in required to replace PDFs.');return;}
  replaceTargetId=id;
  replaceInput.value='';
  replaceInput.click();
}

replaceInput.addEventListener('change',async()=>{
  const file=replaceInput.files&&replaceInput.files[0];
  const id=replaceTargetId;
  if(!file||id==null)return;
  if(!RL_TOKEN){alert('Admin sign-in required to replace PDFs.');return;}
  if(file.type!=='application/pdf'){alert('Please choose a PDF file.');replaceInput.value='';return;}
  const MAX_BYTES=10*1024*1024; /* 10 MB — same cap as upload */
  if(file.size>MAX_BYTES){alert(`File too large (${(file.size/1024/1024).toFixed(1)} MB). Maximum is 10 MB.`);replaceInput.value='';return;}

  const ev=allEvents.find(e=>e.id===id);
  const oldUrl=ev?ev.pdf_url:null;

  try{
    /* Step 1: upload the new binary to a fresh storage path */
    const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    const storagePath=`${Date.now()}-${safeName}`;
    const storageR=await fetch(`${SB_URL}/storage/v1/object/event-pdfs/${storagePath}`,{
      method:'POST',
      headers:{'Authorization':`Bearer ${RL_TOKEN}`,'Content-Type':'application/pdf','x-upsert':'false'},
      body:file
    });
    if(storageR.status===401||storageR.status===403){clearAdminSession();alert('Session expired — please sign in again.');return;}
    if(!storageR.ok){const t=await storageR.text().catch(()=>'');throw new Error(`Storage upload failed (${storageR.status}): ${t}`);}

    const publicUrl=`${SB_URL}/storage/v1/object/public/event-pdfs/${storagePath}`;

    /* Step 2: PATCH the existing row — only pdf_url + size change */
    const dbR=await fetch(`${SB_URL}/rest/v1/risinglight_events?id=eq.${id}`,{
      method:'PATCH',
      headers:{'apikey':SB_ANON,'Authorization':`Bearer ${RL_TOKEN}`,'Content-Type':'application/json','Prefer':'return=minimal'},
      body:JSON.stringify({pdf_url:publicUrl,size:(file.size/1024).toFixed(1)+' KB'})
    });
    if(dbR.status===401||dbR.status===403){clearAdminSession();alert('Session expired — please sign in again.');return;}
    if(!dbR.ok){const t=await dbR.text().catch(()=>'');throw new Error(`DB update failed (${dbR.status}): ${t}`);}

    /* Step 3: best-effort delete the old storage file (mirror deleteEvent) */
    if(oldUrl){
      const m=oldUrl.match(/\/event-pdfs\/(.+)$/);
      if(m){fetch(`${SB_URL}/storage/v1/object/event-pdfs/${m[1]}`,{method:'DELETE',headers:{'Authorization':`Bearer ${RL_TOKEN}`}}).catch(()=>{});}
    }

    if(window.showToast)window.showToast('PDF replaced ✓');
    await loadEvents();
  }catch(err){
    alert('Replace error: '+err.message);
  }finally{
    replaceTargetId=null;
    replaceInput.value='';
  }
});

async function viewEvent(id){
  const e=allEvents.find(ev=>ev.id===id);
  if(!e)return;

  /* Support both new (pdf_url → Storage) and old (pdf_data → base64) records */
  const pdfSource=e.pdf_url||e.pdf_data||null;
  if(!pdfSource){
    alert('No PDF available for this event.');
    return;
  }

  document.getElementById('modal-title').textContent=e.name;
  document.getElementById('pdf-modal').classList.add('active');

  currentPDFData=pdfSource;
  currentPage=1;

  document.getElementById('pdf-container').innerHTML='<div style="color:#aaa;text-align:center;padding:40px;font-family:inherit">Loading PDF…</div>';

  try{
    const loadingTask=(await rlPdfReady()).getDocument(pdfSource);
    currentPDF=await loadingTask.promise;
    totalPages=currentPDF.numPages;
    document.getElementById('pdf-page-count').textContent=totalPages;
    await renderAllPages();
  }catch(err){
    console.error('PDF loading error:',err);
    document.getElementById('pdf-container').innerHTML='<div style="color:white;text-align:center;padding:40px">Error loading PDF. The file may have been removed.</div>';
  }
}

async function renderAllPages(){
  const container=document.getElementById('pdf-container');
  container.innerHTML='';

  // Build a horizontal track holding one slide per page. Only the active
  // page is shown at a time; the slide bar / buttons move between them.
  const track=document.createElement('div');
  track.className='pdf-track';
  track.id='pdf-track';

  for(let pageNum=1;pageNum<=totalPages;pageNum++){
    const slide=document.createElement('div');
    slide.className='pdf-slide';

    const page=await currentPDF.getPage(pageNum);
    const viewport=page.getViewport({scale:1.5});

    const canvas=document.createElement('canvas');
    canvas.className='pdf-page';
    const context=canvas.getContext('2d');
    canvas.height=viewport.height;
    canvas.width=viewport.width;

    await page.render({canvasContext:context,viewport:viewport}).promise;

    slide.appendChild(canvas);
    track.appendChild(slide);
  }

  container.appendChild(track);

  // Initialise the slide bar and hide it for single-page documents.
  const slider=document.getElementById('pdf-slider');
  slider.min=1;
  slider.max=totalPages;
  slider.value=1;
  slider.disabled=totalPages<=1;
  document.getElementById('pdf-sliderbar').style.display=totalPages>1?'flex':'none';

  goToPage(1);
}

/* Jump to a page: slides the track and keeps the bar + buttons in sync.
   Global (called from the slider's inline oninput and the Prev/Next buttons). */
function goToPage(n){
  if(!totalPages)return;
  n=Math.max(1,Math.min(totalPages,n));
  currentPage=n;
  const track=document.getElementById('pdf-track');
  if(track)track.style.transform='translateX('+(-(n-1)*100)+'%)';
  const slider=document.getElementById('pdf-slider');
  if(slider&&Number(slider.value)!==n)slider.value=n;
  updatePageControls();
}

function updatePageControls(){
  document.getElementById('pdf-prev').disabled=currentPage<=1;
  document.getElementById('pdf-next').disabled=currentPage>=totalPages;
  document.getElementById('pdf-page-num').textContent=currentPage;
}

function changePDFPage(delta){
  goToPage(currentPage+delta);
}

function downloadPDF(){
  if(!currentPDFData)return;
  const link=document.createElement('a');
  link.href=currentPDFData;
  link.download=document.getElementById('modal-title').textContent+'.pdf';
  link.click();
}

function closeViewer(){
  document.getElementById('pdf-modal').classList.remove('active');
  document.getElementById('pdf-container').innerHTML='';
  currentPDF=null;
  currentPDFData=null;
  currentPage=1;
  totalPages=0;
}

document.getElementById('pdf-modal').addEventListener('click',e=>{if(e.target.id==='pdf-modal')closeViewer()});
document.getElementById('admin-login-modal').addEventListener('click',e=>{if(e.target.id==='admin-login-modal')closeAdminModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeViewer();closeAdminModal();}});

/* ─── COUNTRY FILTERS ──────────────────────────────────────────────────── */
function renderCountryFilters(){
  // Build set of countries from events
  const found=new Set(['all']);
  allEvents.forEach(e=>found.add(detectCountry(e.name)));
  const list=Array.from(found);

  const wrap=document.getElementById('country-filters');
  if(!wrap)return; // chip bar removed from UI — map location cards still filter via filterByCountry()
  wrap.innerHTML=list.map(c=>{
    const flag=c==='all'?'🌐':(COUNTRY_FLAGS[c]||'🌍');
    const label=c==='all'?'All Countries':c;
    const active=c===currentCountry?'active':'';
    return `<button class="country-chip ${active}" onclick="filterByCountry('${c}')">${label}</button>`;
  }).join('');
}

function filterByCountry(country){
  currentCountry=country;
  renderCountryFilters();
  renderEvents();
  try{
    const u=new URL(location.href);
    if(country==='all')u.searchParams.delete('country');else u.searchParams.set('country',country);
    history.replaceState(history.state,'',u.pathname+u.search+u.hash);
  }catch(e){}
}

/* ─── TICKER ──────────────────────────────────────────────────────────── */
function renderTicker(){
  const track=document.getElementById('ticker-track');
  if(!track)return;
  /* no events: the whole "LIVE" strip steps aside rather than announce nothing (22 Oct 2026) */
  const wrap=track.closest('.ticker-wrap');
  if(!allEvents.length){track.textContent='';if(wrap)wrap.style.display='none';return;}
  if(wrap)wrap.style.display='';
  const items=allEvents.slice(0,8).map(e=>{
    const days=Math.floor((new Date()-new Date(e.created_at))/(1000*60*60*24));
    const ago=days===0?'today':days===1?'yesterday':days+' days ago';
    return `<span class="ticker-item">→ <strong>${escapeHtml(e.name)}</strong> · added ${ago}</span>`;
  }).join('');
  // Duplicate the content so the slide animation loops seamlessly
  track.innerHTML=items+items;
}

/* ─── SHARE BUTTONS ──────────────────────────────────────────────────── */
/* text and url arrive RAW (not URL-encoded); btn is the clicked button, passed in by
   the delegated listener below rather than read from the global `event`. */
function shareEvent(platform,text,url,btn){
  if(platform==='twitter'){
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,'_blank','noopener,noreferrer');
  }else if(platform==='whatsapp'){
    window.open(`https://wa.me/?text=${encodeURIComponent(text+' '+url)}`,'_blank','noopener,noreferrer');
  }else if(platform==='copy'){
    const fullText=text+' '+url;
    navigator.clipboard.writeText(fullText).then(()=>{
      // Tiny non-blocking confirmation — flash the clicked button's text
      if(btn){const orig=btn.textContent;btn.textContent='Copied ✓';setTimeout(()=>{btn.textContent=orig},1400);}
      if(window.showToast)showToast('Link copied to clipboard 🔗'); // v7
    }).catch(()=>alert('Could not copy. URL: '+url));
  }
}
/* One delegated listener for every event card's share buttons (the cards are
   re-rendered on each filter, so binding per button would leak). */
(function initShareButtons(){
  document.addEventListener('click',function(ev){
    const b=ev.target.closest&&ev.target.closest('.share-btn[data-share]');
    if(!b)return;
    shareEvent(b.dataset.share,b.dataset.text||'',location.origin+location.pathname,b);
  });
})();

/* ─── ANIMATED COUNTERS ──────────────────────────────────────────────── */
function animateCounter(el,target,duration=1400){
  /* The clock starts on the first frame (16 Oct 2026): a frame's timestamp can be older than a
     performance.now() taken just before it, which made the first value negative ("-17 / 500"). */
  let start=null,last=null;
  const startVal=0;
  function step(now){
    if(start===null)start=now;
    const elapsed=now-start;
    const progress=Math.min(Math.max(elapsed/duration,0),1);
    // ease-out for a more natural feel
    const eased=1-Math.pow(1-progress,3);
    const value=Math.floor(startVal+(target-startVal)*eased);
    if(value!==last){el.textContent=value;last=value;}
    if(progress<1)requestAnimationFrame(step);
    else el.textContent=target;
  }
  requestAnimationFrame(step);
}

function animateAllCounters(){
  // Reduced-motion: land on the final number instantly, no count-up.
  const reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches);
  document.querySelectorAll('.stat-number[data-target]').forEach(el=>{
    const target=parseInt(el.dataset.target,10);
    if(isNaN(target))return;
    if(reduce){el.textContent=target;return;}
    animateCounter(el,target);
  });
}

/* ─── ADMIN AUTH ──────────────────────────────────────────────────────
   SECURITY FIX: Replaces the old URL-param + hardcoded-password system.

   Old approach (INSECURE):
     - ADMIN_PASS='riselight2026' visible in source → anyone could become admin
     - ?admin=riselight2026 in URL → logged in browser history + shareable
     - Only a sessionStorage flag — any client-side code could set it

   New approach (SECURE):
     - Real Supabase email+password auth via /auth/v1/token
     - JWT stored in localStorage — validated against /auth/v1/user on boot
     - All writes use Authorization: Bearer ${RL_TOKEN} (real JWT)
     - RLS on the DB table enforces auth server-side, independent of client

   Setup: In Supabase → Authentication → Users, create an account for your
   admin (email + password). That person uses the lock-icon button to sign in.
*/

async function checkAdmin(){
  const token=localStorage.getItem('rl_token');
  if(!token)return;
  try{
    const r=await fetch(`${SB_URL}/auth/v1/user`,{
      headers:{'apikey':SB_ANON,'Authorization':`Bearer ${token}`}
    });
    if(r.ok){
      RL_TOKEN=token;
      document.body.classList.add('admin');
      document.dispatchEvent(new Event('rl-admin'));
    }else{
      localStorage.removeItem('rl_token');
    }
  }catch(e){
    /* Network error on boot — leave token in localStorage, user can retry */
    console.warn('Admin session check failed:',e.message);
  }
}

function promptAdmin(){
  const modal=document.getElementById('admin-login-modal');
  modal.classList.add('active');
  setTimeout(()=>document.getElementById('admin-email').focus(),80);
}

function closeAdminModal(){
  document.getElementById('admin-login-modal').classList.remove('active');
  document.getElementById('admin-email').value='';
  document.getElementById('admin-pw').value='';
  const err=document.getElementById('admin-login-err');
  err.style.display='none';
  err.textContent='';
}

async function doAdminLogin(){
  const email=document.getElementById('admin-email').value.trim();
  const pw=document.getElementById('admin-pw').value;
  const errEl=document.getElementById('admin-login-err');
  const btn=document.getElementById('admin-login-btn');

  errEl.style.display='none';
  if(!email||!pw){
    errEl.textContent='Please enter your email and password.';
    errEl.style.display='block';
    return;
  }

  btn.disabled=true;
  btn.textContent='Signing in…';

  try{
    const r=await fetch(`${SB_URL}/auth/v1/token?grant_type=password`,{
      method:'POST',
      headers:{'apikey':SB_ANON,'Content-Type':'application/json'},
      body:JSON.stringify({email,password:pw})
    });
    const data=await r.json();
    if(!r.ok){
      errEl.textContent=data.error_description||data.msg||'Invalid credentials.';
      errEl.style.display='block';
      return;
    }
    RL_TOKEN=data.access_token;
    localStorage.setItem('rl_token',RL_TOKEN);
    document.body.classList.add('admin');
    document.dispatchEvent(new Event('rl-admin'));
    closeAdminModal();
  }catch(e){
    errEl.textContent='Network error — please try again.';
    errEl.style.display='block';
  }finally{
    btn.disabled=false;
    btn.textContent='Sign In';
  }
}

function clearAdminSession(){
  RL_TOKEN=null;
  localStorage.removeItem('rl_token');
  document.body.classList.remove('admin');
  document.dispatchEvent(new Event('rl-admin'));
}

function exitAdmin(){
  clearAdminSession();
}

/* ─── REACH MAP DATA ─────────────────────────────────────────────────────
   LAND is a precomputed array of (lat, lon) pairs tracing the continents as
   dots. It powered the old rotating globe; the flat blueprint map below
   reuses it verbatim with a simple equirectangular projection. */

/* LAND itself lives in assets/js/map.js (fix pass, Dec 2026), loaded only where the map is */

/* Locations we've worked in (lat, lon, label).
   To add new locations, just push another object into this array. */
const LOCATIONS=[
  {lat:51.5074,lon:-0.1278,label:'London',country:'UK'},
  {lat:34.0489,lon:-111.0937,label:'Arizona',country:'USA'},
  {lat:15.7835,lon:-90.2308,label:'Guatemala',country:'Guatemala'}
];
/* ─── REACH MAP ──────────────────────────────────────────────────────────
   Static blueprint dot-map. Renders ONCE (and again only on resize/theme
   flip) — the globe's permanent requestAnimationFrame loop is gone.
   Canvas = land dots · SVG overlay = dashed arcs · nodes = real
   <button>s that open one shared info card. */

/* Per-location card copy + label placement (indexes match LOCATIONS). */
const MAP_INFO=[
  {co:'51.5072° N · 0.1276° W',  tag:'',       body:'Home base — outreach, The Clothes Run and events across London and Surrey.'},
  {co:'34.0489° N · 111.0937° W',tag:'tag-up', body:'One week in April 2026 — we handed out water on the streets to people who are homeless or living with addiction to fentanyl and other drugs.'},
  {co:'15.7835° N · 90.2308° W', tag:'',       body:'February to April 2026 — a one-off project caring for stray animals.'}
];
/* One view everywhere: the FULL world (Antarctica cropped). An earlier build
   cropped phones to an Atlantic window for tap spacing, but half the planet
   missing read as a broken map — full world wins; node hit areas shrink on
   small screens instead. */
function _mapView(){
  return {lon0:-180,lon1:180,lat0:-56,lat1:84};
}
function _mapXY(lat,lon,V,W,H){
  return {x:(lon-V.lon0)/(V.lon1-V.lon0)*W, y:(V.lat1-lat)/(V.lat1-V.lat0)*H};
}
let _mapW=0,_mapH=0,_mapOpenIdx=-1,_mapOpener=null;

function renderMap(){
  if(typeof LAND==='undefined')return; /* map.js has not landed yet: it calls renderMap() itself */
  const stage=document.getElementById('map-stage');
  const cv=document.getElementById('map-dots');
  const svg=document.getElementById('map-overlay');
  if(!stage||!cv||!svg)return;
  const V=_mapView();
  const W=stage.clientWidth;
  if(!W){setTimeout(renderMap,150);return;}
  const H=Math.round(W*(V.lat1-V.lat0)/(V.lon1-V.lon0));
  _mapW=W;_mapH=H;

  /* land dots on canvas, drawn once at device resolution */
  const dpr=Math.min(2.5,window.devicePixelRatio||1);
  cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
  cv.style.height=H+'px';
  const ctx=cv.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,W,H);
  const ink=getComputedStyle(document.body).getPropertyValue('--text').trim()||'#15140F';
  ctx.fillStyle=ink;ctx.globalAlpha=0.42;
  const r=Math.max(0.75,W/820);
  for(let i=0;i<LAND.length;i+=2){
    const lat=LAND[i],lon=LAND[i+1];
    if(lat<V.lat0||lat>V.lat1||lon<V.lon0||lon>V.lon1)continue;
    const p=_mapXY(lat,lon,V,W,H);
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,7);ctx.fill();
  }

  /* SVG overlay: dashed reach arcs from London (A+ rebuild, upgrade 9: no compass rose) */
  svg.setAttribute('viewBox','0 0 '+W+' '+H);
  const hq=_mapXY(LOCATIONS[0].lat,LOCATIONS[0].lon,V,W,H);
  let s='';
  for(let i=1;i<LOCATIONS.length;i++){
    const p=_mapXY(LOCATIONS[i].lat,LOCATIONS[i].lon,V,W,H);
    const mx=(hq.x+p.x)/2, my=Math.min(hq.y,p.y)-Math.hypot(p.x-hq.x,p.y-hq.y)*0.16;
    s+='<path class="map-arc" d="M'+hq.x.toFixed(1)+' '+hq.y.toFixed(1)+' Q'+mx.toFixed(1)+' '+my.toFixed(1)+' '+p.x.toFixed(1)+' '+p.y.toFixed(1)+'"/>';
  }
  svg.innerHTML=s;

  /* location nodes — created once, repositioned every render */
  LOCATIONS.forEach(function(loc,i){
    let btn=stage.querySelector('.map-node[data-idx="'+i+'"]');
    if(!btn){
      btn=document.createElement('button');
      btn.type='button';btn.className='map-node '+(MAP_INFO[i].tag||'');
      btn.dataset.idx=i;btn.setAttribute('aria-expanded','false');
      btn.setAttribute('aria-label',loc.label);
      btn.tabIndex=-1;btn.setAttribute('aria-hidden','true'); /* pointer shortcut: the legend is the keyboard route */
      /* a plain dot and the place's name: no coordinates (A+ rebuild, upgrade 9) */
      btn.innerHTML='<span class="map-node-mark" aria-hidden="true"></span>'
        +'<span class="map-node-tag" aria-hidden="true">'+loc.label.toUpperCase()+'</span>';
      stage.insertBefore(btn,document.getElementById('map-card'));
    }
    const p=_mapXY(loc.lat,loc.lon,V,W,H);
    btn.style.left=p.x+'px';btn.style.top=p.y+'px';
  });
  /* a keyboard user's focus in the card is not dropped when the card goes: back to the button that opened it
     (or, if that legend button is now hidden, the place's node), without scrolling (29 Oct 2026) */
  const card=document.getElementById('map-card'),op=_mapOpener,idx=_mapOpenIdx;
  const back=!!op&&!!card&&card.contains(document.activeElement);
  _mapCardHide(); /* geometry changed — reposition on next open */
  if(back){
    const to=op.getClientRects().length?op:stage.querySelector('.map-node[data-idx="'+idx+'"]');
    if(to)to.focus({preventScroll:true});
  }
}

function _mapCardHide(){
  const card=document.getElementById('map-card');
  if(card)card.hidden=true;
  document.querySelectorAll('.map-node[aria-expanded="true"]')
    .forEach(function(b){b.setAttribute('aria-expanded','false');});
  _mapOpenIdx=-1;_mapOpener=null;
}
/* The card's events action: "See N events ↓" when this place has events, else the
   generic "See our events ↓" (which shows the full list), for the Reach card below.
   (The CH.05 globe card shared it until the globe switched to live alerts, 15 Oct 2026.) */
function _mapEventsLink(i){
  const loc=LOCATIONS[i];
  const evs=(typeof allEvents!=='undefined'&&allEvents)||[];
  const n=loc?evs.filter(function(e){return detectCountry(e.name)===loc.country;}).length:0;
  const arrow=document.getElementById('events-grid')?' \u2193':' \u2192'; /* down on the Events page, across from Our Work */
  return n>0?{idx:i,text:'See '+n+' event'+(n===1?'':'s')+arrow}:{idx:-1,text:'See our events'+arrow};
}
/* ev: the click that opened it (a node, from the stage handler below, or a legend button, from its onclick in
   _src/pages/_reach.html). From the keyboard (Enter or Space on a button fires a click with detail 0) focus moves
   to the card's title (tabindex -1, the global focus ring), as the globe's card does, and the whole card is
   brought into view; Escape then closes it and puts focus back on that button. A mouse or touch opening leaves
   focus where it is (29 Oct 2026). */
function _mapCardShow(i,ev){
  const card=document.getElementById('map-card');
  const btn=document.querySelector('.map-node[data-idx="'+i+'"]');
  const loc=LOCATIONS[i];
  if(!card||!btn||!loc)return;
  const lk=_mapEventsLink(i);
  card.innerHTML='<div class="map-card-title" tabindex="-1">'+loc.label+'</div>'
    +'<p class="map-card-body">'+MAP_INFO[i].body+'</p>'
    +'<button type="button" class="map-card-link" onclick="_mapSeeEvents('+lk.idx+')">'+lk.text+'</button>';
  card.hidden=false;
  /* place beside the node, clamped inside the stage */
  const bx=parseFloat(btn.style.left),by=parseFloat(btn.style.top);
  const cw=card.offsetWidth,ch=card.offsetHeight;
  card.style.left=Math.max(6,Math.min(_mapW-cw-6,bx+18))+'px';
  card.style.top=Math.max(6,Math.min(_mapH-ch-6,by-ch-16>6?by-ch-16:by+22))+'px';
  document.querySelectorAll('.map-node').forEach(function(b){
    b.setAttribute('aria-expanded',b===btn?'true':'false');
  });
  _mapOpenIdx=i;
  const from=ev&&ev.detail===0&&ev.target&&ev.target.closest?ev.target.closest('.map-node,.map-legend-btn'):null;
  _mapOpener=from;
  if(from){
    card.querySelector('.map-card-title').focus({preventScroll:true});
    card.scrollIntoView({block:'nearest'}); /* moves nothing when it is already in view; html{scroll-behavior} decides */
  }
}
function _mapSeeEvents(i){
  const loc=i>=0?LOCATIONS[i]:null;
  _mapCardHide();
  /* the map is on Our Work and the list on Events (22 Oct 2026): go there, carrying the country */
  if(!document.getElementById('events-grid')){
    location.href='events.html'+(loc?'?country='+encodeURIComponent(loc.country):'')+'#events';
    return;
  }
  if(loc&&typeof filterByCountry==='function'){
    filterByCountry(loc.country);
    if(window.showToast)showToast('Showing '+loc.country+' events');
  }else if(typeof filterByCountry==='function'&&currentCountry!=='all'){
    /* the generic "See our events" always shows the full list */
    filterByCountry('all');
    if(window.showToast)showToast('Showing all events');
  }
  const target=document.getElementById('events')||document.getElementById('events-grid');
  if(target)target.scrollIntoView({block:'start'}); /* html{scroll-behavior} decides: smooth unless reduced motion */
}
/* open on tap/click; toggle; Escape or outside click closes */
(function(){
  const stage=document.getElementById('map-stage');
  if(!stage)return;
  /* one-time entrance choreography — dots, then arcs, then nodes (CSS-driven) */
  if('IntersectionObserver' in window && !(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches)){
    stage.classList.add('map-pre');
    new IntersectionObserver(function(es,io){
      if(es[0].isIntersecting){stage.classList.add('map-in');io.disconnect();}
    },{threshold:0.3}).observe(stage);
  }
  stage.addEventListener('click',function(e){
    const btn=e.target.closest('.map-node');
    if(btn){
      const i=+btn.dataset.idx;
      (i===_mapOpenIdx)?_mapCardHide():_mapCardShow(i,e);
      e.stopPropagation();
    }
  });
  document.addEventListener('click',function(e){
    if(_mapOpenIdx>=0&&!e.target.closest('.map-node,.map-card,.map-legend-btn'))_mapCardHide();
  });
  /* Escape closes the card; if a keyboard opened it and focus is still in the card (or was lost with it), focus
     goes back to the button that opened it. Focus elsewhere (a dialog, another control) is left alone. */
  document.addEventListener('keydown',function(e){
    if(e.key!=='Escape'||_mapOpenIdx<0)return;
    const card=document.getElementById('map-card'),op=_mapOpener,a=document.activeElement;
    const back=!!op&&document.contains(op)&&(!a||a===document.body||(!!card&&card.contains(a)));
    _mapCardHide();
    if(back){op.focus({preventScroll:true});op.scrollIntoView({block:'nearest'});}
  });
  /* re-render on real width changes (debounced) and on theme flips */
  let t=null,lastW=0;
  window.addEventListener('resize',function(){
    clearTimeout(t);
    t=setTimeout(function(){
      const s=document.getElementById('map-stage');
      if(s&&s.clientWidth!==lastW){lastW=s.clientWidth;renderMap();}
    },180);
  });
  new MutationObserver(function(){renderMap();})
    .observe(document.body,{attributes:true,attributeFilter:['class']});
})();

/* ─── BOOT ──────────────────────────────────────────────────────────── */
/* the theme functions live in assets/js/base.js (fix pass, Dec 2026), which loads first on every page */
checkAdmin();  /* async — restores admin session if JWT still valid */
renderMap();
/* events.html?country=UK (from the Our Work map) opens the list filtered to that country */
function rlApplyCountryParam(){
  try{
    const c=new URLSearchParams(location.search).get('country');
    if(c&&document.getElementById('events-grid')&&LOCATIONS.some(l=>l.country===c))filterByCountry(c);
  }catch(e){}
}
/* A #section address on the Events page (e.g. events.html#momentum): the list above it loads late and is
   shorter than the skeleton cards it replaces, so once it settles, put the section back at the top,
   unless the reader has already started moving. */
let _rlMoved=false;
['wheel','touchstart','keydown','mousedown'].forEach(t=>window.addEventListener(t,()=>{_rlMoved=true;},{passive:true,capture:true}));
function rlSettleHash(){
  if(_rlMoved||!location.hash)return;
  let t=null;try{t=document.getElementById(decodeURIComponent(location.hash.slice(1)));}catch(e){}
  if(!t)return;
  const h=document.documentElement,sb=h.style.scrollBehavior;h.style.scrollBehavior='auto';
  t.scrollIntoView({block:'start'});h.style.scrollBehavior=sb;
}
/* Only pages that show events read them: Events (list, calendar, momentum), About (the numbers), Our Work
   (the map card's count) and, for a signed-in owner, the Daily Brief. Home, Quiet Battles, Get Involved and
   Privacy send no request to the database at all (22 Oct 2026). */
let _rlSignedIn=false;try{_rlSignedIn=!!localStorage.getItem('rl_token');}catch(e){}
if(_rlSignedIn||document.querySelector('#events-grid,#cal-grid,#mom-grid,#map-stage,.stats-section,#admin')){
  loadEvents().then(()=>{animateAllCounters();if(window._rlEventsOk)rlApplyCountryParam();});
}
