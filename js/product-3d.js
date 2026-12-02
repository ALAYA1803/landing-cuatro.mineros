/* Visor WebGL bajo demanda. Geometría de estudio reemplazable por GLB/GLTF.
   Un solo ticker GSAP, render solo visible y únicamente durante cambios. */
(function(){
 'use strict';
 const host=document.querySelector('[data-product-viewer]');
 if(!host||!window.THREE)return;
 const T=window.THREE,stage=host.querySelector('.product-view-stage'),mount=host.querySelector('.product-canvas'),status=host.querySelector('[data-product-status]');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let renderer,scene,camera,assembly,visible=false,failed=false,dirty=true,frames=0,scrollAngle=0,manual=0,manualMode=false,current=0,drag=null,st,ticking=false;
 const ticker=window.gsap&&window.gsap.ticker;
 function announce(text){status.textContent=text;}
 function material(color,metal=0,rough=.45){return new T.MeshStandardMaterial({color,metalness:metal,roughness:rough});}
 function mesh(geo,mat,parent,x=0,y=0,z=0){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m;}
 function label(text,subtitle){const c=document.createElement('canvas');c.width=512;c.height=768;const ctx=c.getContext('2d');ctx.fillStyle='#f1efe6';ctx.fillRect(0,0,512,768);ctx.strokeStyle='#66766b';ctx.strokeRect(25,25,462,718);ctx.fillStyle='#26312e';ctx.textAlign='center';ctx.font='58px Georgia';ctx.fillText('CUATRO',256,215);ctx.fillText('MINEROS',256,285);ctx.font='italic 27px Georgia';ctx.fillText(text,256,390);ctx.font='22px Georgia';ctx.fillText(subtitle,256,445);ctx.beginPath();ctx.moveTo(45,650);ctx.lineTo(135,535);ctx.lineTo(215,610);ctx.lineTo(300,510);ctx.lineTo(465,650);ctx.stroke();const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;return new T.MeshStandardMaterial({map:texture,roughness:.8,side:T.DoubleSide});}
 function study(){
  const group=new T.Group(), bottle=new T.Group(),tube=new T.Group();group.add(bottle,tube);bottle.position.x=-.73;tube.position.x=.77;
  group.userData.separateRotation=true;
  // Proporciones y acabado basados en la referencia WhatsApp del 01-12-2026.
  // Geometría aproximada; el modelo Blender definitivo sustituye este estudio.
  const points=[[0,0],[.34,0],[.42,.06],[.43,.16],[.43,1.98],[.42,2.14],[.38,2.28],[.25,2.42],[.18,2.48],[.17,2.88],[.18,2.93]].map(p=>new T.Vector2(...p));
  const glass=new T.MeshPhysicalMaterial({color:'#ffffff',metalness:0,roughness:.08,transmission:0,transparent:true,opacity:.23,depthWrite:false,side:T.DoubleSide,ior:1.46,clearcoat:1,envMapIntensity:.45});
  mesh(new T.LatheGeometry(points,64),glass,bottle);
  const silver=material('#d4d3cf',.95,.22);
  mesh(new T.CylinderGeometry(.197,.197,.48,48),silver,bottle,0,3.13);
  [2.91,3.27,3.35].forEach(y=>{const ring=mesh(new T.TorusGeometry(.198,.012,8,48),silver,bottle,0,y);ring.rotation.x=Math.PI/2;});
  const front=mesh(new T.CylinderGeometry(.437,.437,1.58,48,1,true,-.71,1.42),label('El espíritu','de la tierra'),bottle,0,1.04);
  const seal=mesh(new T.CylinderGeometry(.14,.14,.035,32),silver,bottle,0,1.93,.455);seal.rotation.x=Math.PI/2;
  const cord=new T.CatmullRomCurve3([new T.Vector3(-.05,2.47,.17),new T.Vector3(-.035,2.26,.35),new T.Vector3(0,2.06,.47)]);
  mesh(new T.TubeGeometry(cord,16,.009,6,false),silver,bottle);
  const crest=new T.Group();bottle.add(crest);crest.position.set(0,1.93,.48);
  [-.7,.7].forEach(angle=>{const line=mesh(new T.CylinderGeometry(.006,.006,.16,6),material('#555953',.7,.25),crest);line.rotation.z=angle;});
  mesh(new T.CylinderGeometry(.52,.52,3.4,64),material('#efeee6',.03,.72),tube,0,1.7);
  [0.035,3.405].forEach(y=>mesh(new T.CylinderGeometry(.531,.531,.07,64),silver,tube,0,y));
  const wrap=mesh(new T.CylinderGeometry(.525,.525,3.24,64,1,true,-.98,1.96),label('El espíritu','de la tierra'),tube,0,1.7);
  // Texturas originales solo bajo HTTP. file:// conserva las texturas procedurales.
  if(location.protocol!=='file:'){
   const loader=new T.TextureLoader();
   loader.load('reference/Etiqueta parte delantera.jpg',texture=>{texture.colorSpace=T.SRGBColorSpace;texture.offset.set(.079,.059);texture.repeat.set(.84,.88);front.material.map.dispose();front.material.map=texture;front.material.needsUpdate=true;wake();},undefined,()=>{});
   loader.load('reference/DISEÑO CILINDRO.jpg',texture=>{texture.colorSpace=T.SRGBColorSpace;texture.offset.set(.61,.1);texture.repeat.set(.28,.7);wrap.material.map.dispose();wrap.material.map=texture;wrap.material.needsUpdate=true;wake();},undefined,()=>{});
  }
  group.position.y=-1.7;return group;
 }
 function environment(){
  const c=document.createElement('canvas');c.width=1024;c.height=512;const ctx=c.getContext('2d');ctx.fillStyle='#4f5551';ctx.fillRect(0,0,1024,512);
  const gradient=ctx.createLinearGradient(0,0,0,512);gradient.addColorStop(0,'#bdc5bb');gradient.addColorStop(.6,'#3b403c');gradient.addColorStop(1,'#9fa79e');ctx.fillStyle=gradient;ctx.fillRect(0,0,1024,512);
  [[90,55],[410,100],[800,38]].forEach(([x,w])=>{ctx.fillStyle='#f7f7f2';ctx.fillRect(x,30,w,380);});
  const texture=new T.CanvasTexture(c);texture.mapping=T.EquirectangularReflectionMapping;texture.colorSpace=T.SRGBColorSpace;
  const generator=new T.PMREMGenerator(renderer),target=generator.fromEquirectangular(texture);scene.environment=target.texture;texture.dispose();generator.dispose();
 }
 function resize(){if(!renderer)return;const rect=stage.getBoundingClientRect();renderer.setPixelRatio(Math.min(devicePixelRatio||1,innerWidth<700?1.25:1.5));renderer.setSize(rect.width,rect.height,false);host.dataset.pixelRatio=String(renderer.getPixelRatio());camera.aspect=rect.width/Math.max(1,rect.height);camera.position.z=camera.aspect<.8?9.4:7.2;camera.updateProjectionMatrix();dirty=true;wake();}
 function syncTicker(){host.dataset.visible=String(visible&&!document.hidden);const should=visible&&!document.hidden&&!failed;if(should&&!ticking){ticking=true;if(ticker)ticker.add(draw);else wake();}else if(!should&&ticking){ticking=false;if(ticker)ticker.remove(draw);}}
 let fallbackFrame=0;
 function wake(){dirty=true;syncTicker();if(!ticker&&visible&&!document.hidden&&!fallbackFrame)fallbackFrame=requestAnimationFrame(draw);}
 function draw(time,deltaTime){fallbackFrame=0;if(!visible||document.hidden||failed||!renderer)return;const target=manualMode?manual:scrollAngle;const difference=target-current;if(Math.abs(difference)>.0005){current+=reduced.matches?difference:difference*(1-Math.exp(-Math.min(deltaTime||16.67,100)/110));dirty=true;}if(dirty){if(assembly.userData.separateRotation)assembly.children.forEach(part=>{part.rotation.y=current;});else assembly.rotation.y=current;renderer.render(scene,camera);frames++;host.dataset.renderFrames=String(frames);host.dataset.rotation=current.toFixed(4);dirty=false;}if(!ticker&&Math.abs(target-current)>.0005)wake();}
 function fail(){failed=true;syncTicker();host.classList.remove('webgl-ready');host.querySelector('.product-view-tools').hidden=true;announce('Vista 3D no disponible. Los artes originales permanecen disponibles.');if(renderer)renderer.dispose();}
 async function loadModel(url){
  if(!url)return;
  if(location.protocol==='file:'){announce('El modelo Blender requiere la vista previa HTTP.');return;}
  if(!window.MinerosGLTF)return;
  try{const gltf=await new window.MinerosGLTF.GLTFLoader().loadAsync(url);const model=gltf.scene;const box=new T.Box3().setFromObject(model),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());model.position.sub(center);const normalized=new T.Group();normalized.add(model);normalized.scale.setScalar(3/Math.max(size.x,size.y,size.z));scene.remove(assembly);dispose(assembly);assembly=normalized;scene.add(assembly);wake();announce('Modelo Blender cargado.');}catch(error){announce('No se pudo cargar el modelo. Se conserva el estudio tridimensional.');}
 }
 function dispose(group){group.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){[].concat(o.material).forEach(m=>{if(m.map)m.map.dispose();m.dispose();});}});}
 function init(){
  try{renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});renderer.outputColorSpace=T.SRGBColorSpace;renderer.setClearColor(0,0);mount.append(renderer.domElement);scene=new T.Scene();environment();camera=new T.PerspectiveCamera(36,1,.1,50);camera.position.set(0,.35,6);camera.lookAt(0,0,0);scene.add(new T.HemisphereLight(0xffffff,0x55634e,2.5));const key=new T.DirectionalLight(0xfff7e5,3.3);key.position.set(3,5,4);scene.add(key);const rim=new T.DirectionalLight(0xc7dfdc,2);rim.position.set(-4,2,-2);scene.add(rim);assembly=study();scene.add(assembly);host.classList.add('webgl-ready');host.querySelector('.product-view-tools').hidden=false;resize();renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();fail();});loadModel(host.dataset.modelSrc);if(window.ScrollTrigger)st=ScrollTrigger.create({trigger:host,start:'top bottom',end:'bottom top',onUpdate:self=>{scrollAngle=reduced.matches?0:(self.progress-.5)*Math.PI*1.1;if(!manualMode)wake();}});
  }catch(error){fail();}
 }
 new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible&&!renderer&&!failed)init();if(!visible&&fallbackFrame){cancelAnimationFrame(fallbackFrame);fallbackFrame=0;}syncTicker();if(visible)wake();},{threshold:0}).observe(stage);
 new ResizeObserver(resize).observe(stage);
 document.addEventListener('visibilitychange',()=>{syncTicker();if(!document.hidden)wake();});
 host.querySelectorAll('[data-product-turn]').forEach(b=>b.addEventListener('click',()=>{manual= (manualMode?manual:current)+Number(b.dataset.productTurn)*Math.PI/4;manualMode=true;wake();announce('Orientación modificada.');}));
 function reset(){manual=0;manualMode=true;wake();announce('Vista frontal.');}
 host.querySelector('[data-product-reset]').addEventListener('click',reset);
 stage.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();manual=(manualMode?manual:current)+(e.key==='ArrowLeft'?-1:1)*Math.PI/12;manualMode=true;wake();}else if(e.key==='Home'){e.preventDefault();reset();}});
 stage.addEventListener('pointerdown',e=>{if(e.button===0)drag={id:e.pointerId,x:e.clientX,y:e.clientY,angle:current,active:false};});
 stage.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.active&&Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){drag=null;manualMode=false;return;}if(Math.abs(dx)>8){drag.active=true;stage.setPointerCapture(e.pointerId);manualMode=true;manual=drag.angle+dx*.012;wake();}});
 ['pointerup','pointercancel','lostpointercapture'].forEach(type=>stage.addEventListener(type,()=>{drag=null;}));
 window.addEventListener('wheel',()=>{manualMode=false;},{passive:true});
 window.addEventListener('pointerdown',e=>{if(!host.contains(e.target))manualMode=false;},{passive:true});
 window.addEventListener('keydown',e=>{if(!stage.contains(e.target)&&['PageDown','PageUp','Home','End',' '].includes(e.key))manualMode=false;});
 reduced.addEventListener('change',()=>{scrollAngle=0;current=manual;wake();});
 window.MinerosProduct={loadModel,snapshot:()=>({initialized:!!renderer,visible,rendering:ticking,frames,pixelRatio:renderer?renderer.getPixelRatio():0,failed,angle:current})};
}());
