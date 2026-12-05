/* ── MOTION FOUNDATION: the scroll reveal (.rl-sr / .rl-sr-in) ──────────────────────────────────────────────
   29 Oct 2026, UI upgrade surface B; rebuilt for the A+ rebuild (upgrade 10, Dec 2026; design pack 12.3.7) so that it
   reads NO layout: no getBoundingClientRect or getComputedStyle at boot, per scroll or at a scroll end. Every "is it
   on screen?" answer comes from an IntersectionObserver, which the browser computes off the parser's back.
   It loads first, so a throw in any other script cannot leave content hidden. The CSS is block 7 of site.css.
   - The hidden start state waits for html.rl-sr-live, which this file adds once the markup pass below has
     sorted the page; that also stands the head's 3 s fail-safe down (without it, html.rl-sr-off shows every .rl-sr).
   - WHO is revealed: elements with class="rl-sr" in the markup; the chapter list below; event cards as they
     render; and anything passed to window.rlReveal(el | NodeList | array). Never anything already on screen:
     each batch is first sorted by a one-shot observer (sortOut): what is on screen, or above it, simply shows;
     only what is below the screen is hidden and watched. Until the markup pass has sorted, html.rl-sr-live is off,
     so nothing is painted hidden on the first screen.
   - A #fragment visit hides nothing from the markup or the chapter list (the landing jump would race the sort);
     event cards and rlReveal still come in below the screen.
   - WHEN: once, when 15% of it is above the bottom 10% of the screen (threshold .15, rootMargin -10% at the
     bottom); at the end of any scroll (scrollend), whatever waiting item has any part on screen (a second
     observer keeps that set, so the scroll end reads nothing); and at the very end of the page (a 1px sentinel).
     So a page at rest never keeps a blank band at the bottom.
   - STAGGER: items that come in together get --i = 0, 1, 2 … in reading order, capped at 5; the CSS turns
     that into a 60 ms step (300 ms at most). An inline style="--i:n" wins.
   - AFTER: .rl-sr is removed once the reveal has played (0.6 s + its step), leaving .rl-sr-in as a marker,
     so the element's own transitions, hovers and transforms are back in charge.
   - HOOK: as an element comes in it gets a 'rl-sr-in' event (no bubbling). Listen with {once:true}, and check for
     the class first in case it came in before your script ran.
   The hidden state sets transform, so put .rl-sr on a wrapper, never on an element with a transform of its own.
   Never reuse the class names for anything else (.rl-vh is the visually-hidden helper), and never put .rl-sr on
   the Events goal or calendar cards: on a phone fling the observer reports them late (18 Oct 2026). ── */
(function(){
  var root=document.documentElement, STEP=60, DUR=600, pending=new Set(), onScreen=new Set(), io=null, seen=null;
  var IO='IntersectionObserver' in window, hashed=location.hash.length>1;

  function playIn(list){
    // reading order, so a row or a list comes in from its first item
    list.sort(function(a,b){return a.compareDocumentPosition(b)&4?-1:1;});
    var k=0;
    list.forEach(function(el){
      if(io){io.unobserve(el);seen.unobserve(el);}
      pending.delete(el);onScreen.delete(el);
      var i=parseFloat(el.style.getPropertyValue('--i'));
      if(isNaN(i)){i=Math.min(k++,5);el.style.setProperty('--i',i);}
      el.classList.add('rl-sr-in');
      try{el.dispatchEvent(new CustomEvent('rl-sr-in'));}catch(e){}
      setTimeout(function(){el.classList.remove('rl-sr');},DUR+Math.min(Math.max(i,0),5)*STEP+50);
    });
  }
  if(IO){
    io=new IntersectionObserver(function(es){
      var inn=[];
      es.forEach(function(e){if(e.isIntersecting)inn.push(e.target);});
      if(inn.length)playIn(inn);
    },{threshold:0.15,rootMargin:'0px 0px -10% 0px'});
    // any part on screen: the set the scroll end reads
    seen=new IntersectionObserver(function(es){
      es.forEach(function(e){if(e.isIntersecting)onScreen.add(e.target);else onScreen.delete(e.target);});
    });
    // the end of the page in view: whatever is still waiting comes in
    var end=document.createElement('div');
    end.setAttribute('aria-hidden','true');
    end.style.cssText='height:1px;margin-top:-1px;pointer-events:none';
    document.body.appendChild(end);
    new IntersectionObserver(function(es){
      if(es[es.length-1].isIntersecting&&pending.size)playIn(Array.from(pending));
    }).observe(end);
    // the end of any scroll: waiting items with any part on screen come in. One call per scroll end; no reads.
    if('onscrollend' in window)addEventListener('scrollend',function(){
      var on=Array.from(pending).filter(function(el){return onScreen.has(el);});
      if(on.length)playIn(on);
    },{passive:true});
  }
  function watch(el){
    if(el.classList.contains('rl-sr-in')||pending.has(el))return;
    el.classList.add('rl-sr');
    if(io){pending.add(el);io.observe(el);seen.observe(el);}else playIn([el]);
  }
  // sortOut: one observer per batch; its first report says, for each element, whether any part is on screen or
  // above it (shown as it is) or it is below the screen (cb(el, true): hide and watch). The entry's boxes come
  // with the report, so nothing here reads layout.
  function sortOut(els,cb,done){
    if(!els.length){if(done)done();return;}
    if(!IO){els.forEach(function(el){cb(el,false);});if(done)done();return;}
    var left=new Set(els),o=new IntersectionObserver(function(es){
      es.forEach(function(e){
        if(!left.has(e.target))return;
        left.delete(e.target);o.unobserve(e.target);
        var below=!e.isIntersecting&&e.boundingClientRect.top>=(e.rootBounds?e.rootBounds.bottom:window.innerHeight);
        cb(e.target,below);
      });
      if(!left.size){o.disconnect();if(done)done();}
    });
    els.forEach(function(el){o.observe(el);});
  }
  function attach(list,stepOf){
    var els=Array.prototype.filter.call(list,function(el){return !el.classList.contains('rl-sr-in')&&!pending.has(el);});
    var at=new Map();els.forEach(function(el,n){at.set(el,n);});
    sortOut(els,function(el,below){
      if(!below&&!el.classList.contains('rl-sr'))return;   // already arrived hidden (.rl-sr): watched wherever it is
      if(stepOf)el.style.setProperty('--i',stepOf(at.get(el)));
      watch(el);
    });
  }
  window.rlReveal=function(t){attach(t&&t.nodeType===1?[t]:(t||[]));};

  // markup .rl-sr (pack 7.3): what is on (or above) the first screen loses .rl-sr and simply shows; the rest are
  // watched. Only then does html.rl-sr-live switch the hidden state on, so nothing on screen is painted hidden.
  var marked=Array.prototype.slice.call(document.querySelectorAll('.rl-sr'));
  if(hashed){
    marked.forEach(function(el){el.classList.remove('rl-sr');});
    root.classList.add('rl-sr-live');
  }else{
    sortOut(marked,function(el,below){if(below){if(io){pending.add(el);io.observe(el);seen.observe(el);}}else el.classList.remove('rl-sr');},
      function(){root.classList.add('rl-sr-live');});
    // the chapters revealed since v7.8 (the Events goal and calendar cards deliberately not among them)
    attach(document.querySelectorAll('#impact,.map-section,.ticker-wrap,.events-header,.rl-globe,.upload-section,.rl-ig,.faq-section,.give-section,.footer'));
  }
  // event cards arrive after the page and re-render on a filter: each new batch steps 0–5 (at most 300 ms)
  var grid=document.getElementById('events-grid');
  if(grid&&'MutationObserver' in window){
    new MutationObserver(function(){
      attach(grid.querySelectorAll('.event-card'),function(n){return n%6;});
    }).observe(grid,{childList:true});
  }
})();

/* ── KEYBOARD FOCUS vs THE STICKY CHROME ── html scroll-padding (site.css block 7) keeps a focused item clear of
   the masthead and the phone bar, but for a text field Chrome brings only the caret line into view, so a tall
   field could sit partly under them (a textarea was 33% under the phone bar at 768 px). After a Tab press, a
   field that takes focus is brought wholly into view: block 'nearest' moves nothing when it already is, and
   html{scroll-behavior} decides smooth or instant. One call per Tab press, never per frame or per scroll. */
(function(){
  var tabbed=false;
  addEventListener('keydown',function(e){tabbed=e.key==='Tab';},{capture:true,passive:true});
  addEventListener('pointerdown',function(){tabbed=false;},{capture:true,passive:true});
  addEventListener('focusin',function(e){
    var t=e.target;
    if(tabbed&&t&&(t.tagName==='TEXTAREA'||t.tagName==='INPUT'))t.scrollIntoView({block:'nearest'});
  });
})();
