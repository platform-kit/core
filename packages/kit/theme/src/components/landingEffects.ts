/*
 * The landing page's effects: blocks fade in as they arrive. Everything is off
 * under prefers-reduced-motion, and everything registers a teardown so the page
 * can be left and re-entered.
 */

export function initLanding() {
  var CLEAN: any = []
  var obs = function (o: any) { CLEAN.push(function () { o.disconnect() }); return o }

var RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/* ---------- reveals ----------
   The blocks are visible until this runs (atlas.css hides .lprv only under
   .lprvwatch), so a page that never gets here loses nothing. What is already on
   screen is marked revealed before the watch begins, in the same frame, so it
   never blinks; everything below fades in as it arrives. */
var io=obs(new IntersectionObserver(function(es){
  es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('lpin'); io.unobserve(e.target); } });
},{rootMargin:'0px 0px -6% 0px',threshold:.1}));
var revs=document.querySelectorAll('.lprv');
if(revs.length&&!RM){
  var vh=window.innerHeight||document.documentElement.clientHeight;
  /* the watch goes on first and the styles are flushed, so the pieces inside a
     block that is already on screen have a hidden state to arrive from — the
     block itself is marked in the same task, before any paint, so it never blinks */
  document.documentElement.classList.add('lprvwatch');
  CLEAN.push(function(){ document.documentElement.classList.remove('lprvwatch'); });
  void document.documentElement.offsetWidth;
  /* a block on screen is shown as it is, never faded in: the page is there when it is first seen */
  var settle=function(n: any){ if(n.classList.contains('lpin')) return; var r=n.getBoundingClientRect();
    if(r.bottom>0&&r.top<(window.innerHeight||document.documentElement.clientHeight)){ n.classList.add('lpnow'); n.classList.add('lpin'); } else io.observe(n); };
  revs.forEach(settle);
  /* a block that arrives later — a section that came as its own chunk (a page drawn after another renders its
     sections a moment after the page itself), a tile the ticker doubled — is settled the same way as it lands: on
     screen, as it is; below, watched. The observer runs before the next paint, so an on-screen block never blinks */
  /* AND A BLOCK REDRAWN is settled again: Vue may replace the page root or rewrite a block's class (a hydration
     patch, a redraw after the session or new content), which drops lpin while the watch still hides .lprv — so the
     whole body is watched, for added blocks and for a block whose class lost its mark */
  var mo=obs(new MutationObserver(function(ms){
    ms.forEach(function(m){
      if(m.type==='attributes'){ var t: any=m.target; if(t.classList&&t.classList.contains('lprv')&&!t.classList.contains('lpin')) settle(t); return; }
      m.addedNodes.forEach(function(n: any){ if(n.nodeType!==1) return;
      var list=n.classList&&n.classList.contains('lprv')?[n]:[]; n.querySelectorAll&&n.querySelectorAll('.lprv').forEach(function(x: Node){ list.push(x); });
      list.forEach(settle); }); });
  }));
  mo.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  /* the foot of the page: a block in the last few percent of the viewport never crosses the margin above, so
     when the page is scrolled to its end whatever is still hidden is shown (the footer's legal line) */
  var onEnd=function(){ var d=document.documentElement; if(window.scrollY+window.innerHeight>=d.scrollHeight-4){ document.querySelectorAll('.lprv:not(.lpin)').forEach(function(n){ var r=n.getBoundingClientRect(); if(r.top<window.innerHeight){ n.classList.add('lpin'); io.unobserve(n); } }); } };
  window.addEventListener('scroll',onEnd,{passive:true}); CLEAN.push(function(){ window.removeEventListener('scroll',onEnd); });
}

  return function () { CLEAN.forEach(function (f: () => void) { try { f() } catch (e) { /* already gone */ } }); CLEAN = [] }
}
