/* base.js (fix pass, Dec 2026; design pack 12.3.8): the one script every page loads after motion.js. The database
   address the forms need, the theme toggle, toasts, the progress bar and back-to-top, and the Menu dialog. Everything
   else loads only where its markup is (main.js + v7.js: events, numbers, the map, admin; forms.js: the forms;
   globe.js: International; v5.js: admin.html). Moved here word for word from main.js, v7.js and menu.js. */
const SB_URL='https://vtvniushkftodhlvdkom.supabase.co';
const SB_ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ0dm5pdXNoa2Z0b2RobHZka29tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYxMTY4NzAsImV4cCI6MjA5MTY5Mjg3MH0.a8R36vH_KRnruIcj39ivrkTuVNtH7YX8OXabbSn3jgg';

/* ─── DARK MODE TOGGLE ──────────────────────────────────────────────── */
/* The toggle's sun/moon are CSS-driven SVGs keyed off body.dark (rotate-morph
   in the stylesheet) — no icon swapping here. The browser chrome (address bar)
   is kept in sync by driving the single theme-color meta from JS. */
function _rlSyncThemeMeta(isDark){
  const mt=document.querySelector('meta[name="theme-color"]');
  if(mt)mt.setAttribute('content',isDark?'#000000':'#FFFFFF');
  // Root-level color-scheme keeps native scrollbars/pickers/autofill in step
  // (must live on <html>, matching body — see the comment in the stylesheet).
  document.documentElement.style.colorScheme=isDark?'dark':'light';
  const cs=document.querySelector('meta[name="color-scheme"]');
  if(cs)cs.setAttribute('content',isDark?'dark':'light');
  const btn=document.getElementById('theme-toggle');
  if(btn)btn.setAttribute('aria-pressed',isDark?'true':'false');
}
function toggleTheme(){
  const isDark=document.body.classList.toggle('dark');
  try{localStorage.setItem('rl_theme',isDark?'dark':'light');}catch(e){} /* blocked site data: still switch, just not remembered */
  _rlSyncThemeMeta(isDark);
}

function applyStoredTheme(){
  let stored=null;try{stored=localStorage.getItem('rl_theme');}catch(e){} /* blocked site data must not stop the boot */
  // Default to DARK mode (Joe, 19 Oct 2026). Only go light if the visitor chose it
  // with the toggle (toggleTheme is the only writer of rl_theme). The OS preference
  // is still ignored: the site's own toggle decides.
  const useDark=stored!=='light';
  document.body.classList.toggle('dark',useDark);
  _rlSyncThemeMeta(useDark);
}
applyStoredTheme();

/* ── v7.11 TOASTS ─────────────────────────────────────────────────── */
window.showToast=function(msg){
  const wrap=document.getElementById('toast-wrap');
  if(!wrap)return;
  const t=document.createElement('div');
  t.className='toast';
  t.textContent=msg;
  wrap.appendChild(t);
  requestAnimationFrame(()=>t.classList.add('in'));
  setTimeout(()=>{t.classList.remove('in');setTimeout(()=>t.remove(),380);},2600);
};

/* ── v7.10 SCROLL PROGRESS + BACK-TO-TOP (A+ rebuild, upgrade 10; design pack 12.3.7) ──
   No layout read per scroll. Where the browser has scroll-driven animations, the progress bar is pure CSS
   (site.css block A+4: animation-timeline: scroll()), and this script leaves it alone. Elsewhere one rAF-coalesced
   passive handler writes transform:scaleX from scrollY and a page length cached by a ResizeObserver (read when the
   page changes size, never per scroll). Back-to-top shows once a 1px marker 600px down the page has left the top of
   the screen (an IntersectionObserver), as before (scrollTop > 600). */
(function(){
  const bar=document.getElementById('scroll-progress');
  const btn=document.getElementById('back-top');
  if(btn&&'IntersectionObserver' in window){
    const mark=document.createElement('div');
    mark.setAttribute('aria-hidden','true');
    mark.style.cssText='position:absolute;top:600px;left:0;width:1px;height:1px;pointer-events:none';
    document.body.appendChild(mark);
    new IntersectionObserver(function(es){
      const e=es[es.length-1];
      btn.classList.toggle('show',!e.isIntersecting&&e.boundingClientRect.top<0);
    }).observe(mark);
  }
  if(!bar||(window.CSS&&CSS.supports&&CSS.supports('animation-timeline: scroll()')))return;
  let max=0,ticking=false;
  const measure=()=>{const h=document.documentElement;max=h.scrollHeight-h.clientHeight;};
  const paint=()=>{ticking=false;bar.style.transform='scaleX('+(max>0?Math.min(1,Math.max(0,window.scrollY/max)):0)+')';};
  measure();
  if('ResizeObserver' in window)new ResizeObserver(()=>{measure();paint();}).observe(document.body);
  window.addEventListener('resize',measure,{passive:true});
  window.addEventListener('scroll',()=>{if(!ticking){ticking=true;requestAnimationFrame(paint);}},{passive:true});
  paint();
})();
/* "How we handle your details" links open the privacy note in the footer before the
   anchor jump lands on it; a visit straight to #privacy opens it too. */
(function(){
  function openPrivacy(){ const d=document.getElementById('privacy'); if(d)d.open=true; }
  document.addEventListener('click',function(ev){ if(ev.target.closest&&ev.target.closest('a.privacy-link'))openPrivacy(); });
  if(location.hash==='#privacy')openPrivacy();
})();

/* Menu dialog (A+ rebuild, Joe's decisions of 4 Dec 2026; design pack 12.3.2; CSS site.css block A+1).
   The phone bar's Menu button opens a native modal <dialog>: the browser makes the page behind inert, keeps focus
   inside and fires 'cancel' on Esc. This script only animates it (opacity and transform, via .is-open), keeps
   aria-expanded in step, stops the page scrolling behind it and returns focus to the Menu button. Nothing runs on
   scroll. Without JavaScript the Menu button is hidden by CSS (html:not(.js)) and the footer lists every page. */
(function(){
  var btns=document.querySelectorAll('.rl-menu-open'), dlg=document.getElementById('rl-menu'), x=document.getElementById('rl-menu-close');
  var btn=btns[0];
  if(!btn||!dlg||typeof dlg.showModal!=='function')return;
  document.documentElement.classList.add('rl-menu-ok');
  var timer=0, opener=null;
  function done(){ clearTimeout(timer); timer=0; }
  function open(){
    if(dlg.open)return;
    done(); opener=document.activeElement;
    dlg.showModal();
    document.documentElement.classList.add('rl-menu-lock');
    Array.prototype.forEach.call(btns,function(b){ b.setAttribute('aria-expanded','true'); });
    requestAnimationFrame(function(){ dlg.classList.add('is-open'); });
  }
  function close(){
    if(!dlg.open)return;
    dlg.classList.remove('is-open');
    Array.prototype.forEach.call(btns,function(b){ b.setAttribute('aria-expanded','false'); });
    var ms=parseFloat(getComputedStyle(dlg).transitionDuration)*1000||0;
    done();
    timer=setTimeout(function(){
      timer=0; dlg.close();
      document.documentElement.classList.remove('rl-menu-lock');
      (opener&&opener.focus?opener:btn).focus({preventScroll:true});
    },ms);
  }
  Array.prototype.forEach.call(btns,function(b){ b.addEventListener('click',open); });
  if(x)x.addEventListener('click',close);
  dlg.addEventListener('cancel',function(e){ e.preventDefault(); close(); });
  /* a press on the dialog's own ground (outside its content box) closes it, as Esc does */
  dlg.addEventListener('click',function(e){ if(e.target===dlg)close(); });
  /* a link to this same page (#help on Quiet Battles, or the current page) closes the menu so the jump is seen */
  dlg.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('a[href]'); if(!a)return;
    var u=new URL(a.href,location.href);
    if(u.pathname===location.pathname){ close(); }
  });
  /* the dialog belongs to the phone bar and the 900-979 px masthead: if the window widens past them while open, close it */
  if(window.matchMedia){ var mq=matchMedia('(min-width:980px)'); var f=function(){ if(mq.matches)close(); };
    if(mq.addEventListener)mq.addEventListener('change',f); else if(mq.addListener)mq.addListener(f); }
})();
