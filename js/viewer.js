/* Escenas coordinadas. Lenis y ScrollTrigger comparten el ticker de GSAP.
   Sin dependencias: el documento queda estático, completo y navegable. */
(function () {
  'use strict';
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const gsap = window.gsap, ST = window.ScrollTrigger;
  root.dataset.motion = reduced.matches ? 'reduced' : 'enabled';
  root.dataset.scrollEngine = gsap && ST ? 'gsap-scrolltrigger' : 'native';
  if (!gsap || !ST) return;
  gsap.registerPlugin(ST);
  gsap.ticker.lagSmoothing(0);
  const mm = gsap.matchMedia();
  let lenis = null;
  const header = () => document.querySelector('.site-header').offsetHeight;
  function visibility() { if (lenis) { if (document.hidden) lenis.stop(); else {lenis.start(); ST.refresh();} } }
  document.addEventListener('visibilitychange', visibility);
  mm.add({motion:'(prefers-reduced-motion: no-preference)', compact:'(max-width: 900px)', pinned:'(min-width: 1000px) and (min-height: 720px)'}, context => {
    const c = context.conditions;
    root.dataset.motion = c.motion ? 'enabled' : 'reduced';
    if (!c.motion) return;
    const factor = c.compact ? .25 : 1;
    if (window.Lenis) {
      lenis = new Lenis({autoRaf:false, lerp:.085, smoothWheel:true, syncTouch:false, anchors:true});
      lenis.on('scroll', ST.update);
      root.dataset.lenis = 'enabled';
    }
    const tick = time => { if (lenis && !document.hidden) lenis.raf(time*1000); };
    if (lenis) gsap.ticker.add(tick);
    document.querySelectorAll('[data-scene]').forEach(scene => {
      const pinned = c.pinned && /^(hero|origin)$/.test(scene.dataset.scene);
      const timeline = gsap.timeline({scrollTrigger:{trigger:scene,start:pinned?()=>`top top+=${header()}`:'top bottom',end:pinned?'bottom bottom':'bottom top',scrub:.45,invalidateOnRefresh:true}});
      scene.querySelectorAll('[data-layer]').forEach(layer => {
        if (layer.closest('[data-scene]') !== scene) return;
        timeline.fromTo(layer,{x:0,y:0,rotation:0,scale:1,opacity:1},{x:Number(layer.dataset.x||0)*factor,y:Number(layer.dataset.y||0)*factor,rotation:Number(layer.dataset.rotate||0)*factor,scale:1+(Number(layer.dataset.scale||1)-1)*factor,opacity:Number(layer.dataset.opacity||1),ease:'none',duration:1},0);
      });
    });
    document.querySelectorAll('[data-enter]').forEach(node => {
      gsap.fromTo(node,{y:22,opacity:.15},{y:0,opacity:1,duration:.65,ease:'power2.out',scrollTrigger:{trigger:node,start:'top 92%',once:true}});
    });
    return () => {gsap.ticker.remove(tick); if(lenis){lenis.destroy();lenis=null;root.dataset.lenis='disabled';} };
  });
  gsap.to('.reading-progress span',{scaleX:1,ease:'none',scrollTrigger:{start:0,end:'max',scrub:true}});
  document.querySelectorAll('.site-header nav a').forEach(link => {
    const target=document.querySelector(link.hash);
    ST.create({trigger:target,start:'top 45%',end:'bottom 45%',onToggle:self=>{if(self.isActive)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');}});
  });
  function refresh(){if(lenis)lenis.resize();ST.refresh();}
  function restoreAnchor(event){
    refresh();
    if(event && event.persisted) return;
    // Esperar a la restauracion nativa y al refresh de ScrollTrigger.
    if(location.hash) requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const target=document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if(target && lenis)lenis.scrollTo(target,{immediate:true,force:true});
    }));
  }
  reduced.addEventListener('change',()=>{root.dataset.motion=reduced.matches?'reduced':'enabled';});
  window.addEventListener('load',restoreAnchor,{once:true});
  window.addEventListener('pageshow',restoreAnchor);
  if(document.fonts)document.fonts.ready.then(refresh);
  document.querySelectorAll('img').forEach(image=>{if(!image.complete)image.addEventListener('load',refresh,{once:true});});
  window.MinerosScroll={refresh,get state(){return {engine:'GSAP ScrollTrigger',lenis:!!lenis,reduced:reduced.matches,triggers:ST.getAll().length};}};
}());
