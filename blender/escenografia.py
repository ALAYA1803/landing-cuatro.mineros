# Escenografia de Cuatro Mineros (bodegon minero y parra de Quebranta).
# Ejecutar dentro de Blender: crea la escena "Escenografia_CuatroMineros" sin tocar las demas.
# Coordenadas de entrada = las de la web (x derecha, y arriba, z hacia la camara).
import bpy, bmesh, math, random, os

import numpy as np
from mathutils import Vector, Matrix, noise, Euler
random.seed(11)
SC = "Escenografia_CuatroMineros"
if SC in bpy.data.scenes:
    old = bpy.data.scenes[SC]
    for o in list(old.collection.objects): bpy.data.objects.remove(o)
    bpy.data.scenes.remove(old)
    bpy.ops.outliner.orphans_purge(do_recursive=True) if False else None
    for pool in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for block in list(pool):
            if block.users == 0: pool.remove(block)
scene = bpy.data.scenes.new(SC)
bpy.context.window.scene = scene

def P(x,y,z): return Vector((x,-z,y))
def srgb(h): return [((h>>s)&255)/255 for s in (16,8,0)]
def lin(h): return [v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in srgb(h)]

def image(name, arr, data=False):
    h,w=arr.shape[:2]
    im=bpy.data.images.new(name,w,h,alpha=True)
    if data: im.colorspace_settings.name='Non-Color'
    rgba=np.ones((h,w,4),dtype=np.float32); rgba[...,:3]=arr
    im.pixels.foreach_set(rgba[::-1].ravel()); im.pack(); return im
def fbm(size,seed,octaves=(4,8,16,32,64)):
    rng=np.random.default_rng(seed); out=np.zeros((size,size)); amp=1; tot=0
    for n in octaves:
        g=rng.random((n,n)); x=np.linspace(0,n,size,endpoint=False); i=x.astype(int); f=x-i; f=f*f*(3-2*f); j=(i+1)%n
        a=g[i][:,i]*(1-f)+g[i][:,j]*f; b=g[j][:,i]*(1-f)+g[j][:,j]*f
        out+=amp*(a*(1-f[:,None])+b*f[:,None]); tot+=amp; amp*=.6
    return out/tot

def mat(name, color, metal=0, rough=.5, vcol=False, tex=None, normal=None, rtex=None, coat=0, double=False, emit=None, alpha=1):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree
    b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*lin(color),1); b.inputs['Metallic'].default_value=metal; b.inputs['Roughness'].default_value=rough
    if coat: b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.25
    if tex:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=tex; nt.links.new(t.outputs['Color'],b.inputs['Base Color'])
    if rtex:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=rtex; s=nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'],s.inputs['Color']); nt.links.new(s.outputs['Green'],b.inputs['Roughness']); nt.links.new(s.outputs['Blue'],b.inputs['Metallic'])
    if normal:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=normal; n=nt.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value=.8
        nt.links.new(t.outputs['Color'],n.inputs['Color']); nt.links.new(n.outputs['Normal'],b.inputs['Normal'])
    if vcol:
        a=nt.nodes.new('ShaderNodeVertexColor'); a.layer_name='Col'; nt.links.new(a.outputs['Color'],b.inputs['Base Color'])
    if emit:
        b.inputs['Emission Color'].default_value=(*lin(emit),1); b.inputs['Emission Strength'].default_value=2.2
    if alpha<1:
        b.inputs['Alpha'].default_value=alpha; m.surface_render_method='BLENDED'
    m.use_backface_culling=not double
    return m

def orm(name, rough, metal, seed, spread=.16):
    n=fbm(512,seed); fine=fbm(512,seed+1,(64,128,256))
    r=rough+(n-.5)*spread*2+(fine-.5)*spread
    rng=np.random.default_rng(seed)
    for _ in range(260):
        x,y=rng.integers(0,512,2); L=rng.integers(8,44); dy=rng.uniform(-.25,.25)
        for k in range(L): r[int(y+k*dy)%512,(x+k)%512]-=.12
    r=np.clip(r,.08,.95)
    return image(name,np.dstack([np.ones_like(r),r,np.full_like(r,metal)]),True)
M={}
M['calota']=mat('Grafito_Casco',0x242522,.35,.42,rtex=orm('orm_grafito',.42,.35,2,.12),coat=.35)
M['laton']=mat('Laton_Envejecido',0x9a7840,1,.42,rtex=orm('orm_laton',.42,1,5,.2))
M['laton_osc']=mat('Bronce_Oscuro',0x5a4428,1,.55)
M['acero']=mat('Acero_Pavonado',0x74777a,1,.46,rtex=orm('orm_acero',.46,1,9,.2))
M['plata']=mat('Reflector_Plata',0xd9dbdd,1,.2)
M['cuero']=mat('Cuero_Tabaco',0x4a301c,0,.74)
M['arnes']=mat('Arnes_Textil',0x2b241c,0,.9)
M['lente']=mat('Lente_Calida',0xfff0c8,0,.15,emit=0xffe3a8)
M['llama']=mat('Llama',0xffc25a,0,.5,emit=0xffb040)
M['vidrio']=mat('Vidrio_Lampara',0xffd9a0,0,.06,alpha=.2,double=True)
u=np.linspace(0,1,512); grain=fbm(512,21,(8,16)); X=np.tile(u,(512,1))
g=.5+.5*np.sin((X*26+grain*7)*math.pi); base=np.array(srgb(0x4a301b)); light=np.array(srgb(0x805835))
M['nogal']=mat('Madera_Nogal',0xffffff,0,.55,tex=image('nogal',base+(light-base)*(g*.7+fbm(512,22,(64,128))*.3)[...,None]))
M['roca']=mat('Pizarra_Cobre',0xffffff,.22,.68,vcol=True)
M['cobre']=mat('Pepita_Cobre',0x86563f,1,.48)
M['corteza']=mat('Corteza_Sarmiento',0x4c3a28,0,.9)
M['raspon']=mat('Raspon_Verde',0x6b6a36,0,.7)

def link(name, me, parent, m=None):
    o=bpy.data.objects.new(name,me); scene.collection.objects.link(o); o.parent=parent
    if m: me.materials.append(M[m] if isinstance(m,str) else m)
    return o
def empty(name,parent=None,loc=(0,0,0),rot=(0,0,0),scale=1):
    o=bpy.data.objects.new(name,None); scene.collection.objects.link(o); o.parent=parent
    o.location=P(*loc); o.rotation_euler=rot; o.scale=(scale,)*3; return o
def uvs(me, fn):
    l=me.uv_layers.new(name='UVMap')
    for loop in me.loops: l.data[loop.index].uv=fn(me.vertices[loop.vertex_index].co)
def mesh(name,verts,faces,parent,m,smooth=True,uv=None):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts],[],faces); me.update()
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    if smooth:
        for p in me.polygons: p.use_smooth=True
        me.set_sharp_from_angle(angle=math.radians(38))
    uvs(me, uv or (lambda c:((math.atan2(c.y,c.x)/(2*math.pi))*2, c.z*1.5+c.x*.3)))
    return link(name,me,parent,m)
def revolve(name,prof,parent,m,seg=48,axis='y',deform=None):
    V=[];F=[];n=len(prof)
    for i in range(seg):
        a=i/seg*2*math.pi
        for r,h in prof:
            p=Vector((math.cos(a)*r,h,math.sin(a)*r))
            if deform: p=deform(p,a)
            if axis=='x': p=Vector((p.y,-p.x,p.z))
            V.append(P(*p))
    for i in range(seg):
        j=(i+1)%seg
        for k in range(n-1): F.append((i*n+k,j*n+k,j*n+k+1,i*n+k+1))
    return mesh(name,V,F,parent,m)
def catmull(pts,steps):
    pts=[Vector(p) for p in pts]; out=[]
    n=len(pts)-1
    for s in range(steps+1):
        t=s/steps*n; i=min(int(t),n-1); f=t-i
        p0=pts[max(i-1,0)];p1=pts[i];p2=pts[i+1];p3=pts[min(i+2,n)]
        out.append(.5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f*f+(-p0+3*p1-3*p2+p3)*f**3))
    return out
def pipe(name,pts,r0,parent,m,steps=32,sides=8,r1=None,flat=1,knots=0):
    path=[P(*p) for p in catmull(pts,steps)]; r1=r0 if r1 is None else r1
    V=[];F=[];up=Vector((0,0,1)); a=None
    for i,p in enumerate(path):
        t=(path[min(i+1,steps)]-path[max(i-1,0)]).normalized()
        if a is None: a=t.cross(up) if t.cross(up).length>.2 else t.orthogonal()
        a=(a-t*a.dot(t)).normalized(); b=t.cross(a)
        r=r0+(r1-r0)*i/steps
        if knots: r*=1+knots*max(0,math.sin(i/steps*38))**8+noise.noise(p*14)*.12
        for k in range(sides):
            g=k/sides*2*math.pi; V.append(p+a*math.cos(g)*r+b*math.sin(g)*r*flat)
    for i in range(steps):
        for k in range(sides):
            l=(k+1)%sides; F.append((i*sides+k,i*sides+l,(i+1)*sides+l,(i+1)*sides+k))
    F.append(tuple(range(sides))[::-1]); F.append(tuple(range(steps*sides,(steps+1)*sides)))
    return mesh(name,V,F,parent,m)
def torus(name,R,r,parent,m,loc,axis='y',seg=40,sides=8):
    V=[];F=[]
    for i in range(seg):
        a=i/seg*2*math.pi
        for k in range(sides):
            b=k/sides*2*math.pi; rr=R+r*math.cos(b)
            p=Vector((math.cos(a)*rr,r*math.sin(b),math.sin(a)*rr))
            if axis=='z': p=Vector((p.x,p.z,p.y))
            V.append(P(*(p+Vector(loc))))
    for i in range(seg):
        j=(i+1)%seg
        for k in range(sides):
            l=(k+1)%sides; F.append((i*sides+k,j*sides+k,j*sides+l,i*sides+l))
    return mesh(name,V,F,parent,m)
def box(name,size,parent,m,loc,bevel=.012,rot=(0,0,0)):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    bmesh.ops.scale(bm,vec=(size[0],size[2],size[1]),verts=bm.verts)
    bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bevel,segments=2,affect='EDGES',profile=.6)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth=True
    me.set_sharp_from_angle(angle=math.radians(45)); uvs(me,lambda c:(c.x*2+c.y,c.z*2))
    o=link(name,me,parent,m); o.location=P(*loc); o.rotation_euler=rot; return o
def ball(name,r,parent,m,loc,sub=1,sc=(1,1,1)):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=sub+1,radius=r)
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth=True
    uvs(me,lambda c:(c.x,c.z)); o=link(name,me,parent,m); o.location=P(*loc); o.scale=(sc[0],sc[2],sc[1]); return o

# ===== MINA (origen: centro de la base; ancho aprox. 2.7) =====
mina=empty('Mina')
casco=empty('Casco',mina,(.31,.68,.12),scale=1.06)
# giro en ejes web: cabeceo, 29 grados hacia la camara y leve alza del frente
casco.rotation_euler=(Matrix.Rotation(.1,3,'X')@Matrix.Rotation(-.5,3,'Z')@Matrix.Rotation(-.08,3,'Y')).to_euler()
def ridge(p,a):
    h=max(0,p.y)/.6; x,y,z=p
    k=0
    for off,w,amp in ((0,.05,.04),(.23,.03,.019),(-.23,.03,.019)):
        k+=amp*math.exp(-((z-off*math.sqrt(max(0,1-(x/.66)**2)))/w)**2)*min(1,h*2.2)
    q=Vector((x*1.14,y,z*.98))
    n=Vector((q.x/.65**2,q.y/.6**2,q.z/.56**2)).normalized()
    return q+n*k
prof=[]
for i in range(25):
    t=i/24*math.pi/2; prof.append((.57*max(0,math.cos(t))**.82 if i<24 else .001,.6*math.sin(t)**.92))
revolve('calota',prof,casco,'calota',88,deform=ridge)
revolve('calota_int',[(.545,.0),(.53,.2),(.43,.41),(.25,.53),(.001,.565)],casco,'arnes',48,deform=lambda p,a:Vector((p.x*1.13,p.y,p.z*.97)))
def visor(p,a):
    front=max(0,math.cos(a))**3
    d=math.hypot(p.x,p.z); out=max(0,d-.56)
    ext=1+out*front*1.35
    return Vector((p.x*1.16*ext,p.y-front*out*.28,p.z*ext))
revolve('ala',[(.548,.045),(.585,.012),(.655,-.028),(.683,-.04),(.692,-.056),(.678,-.072),(.652,-.072),(.58,-.042),(.545,-.01)],casco,'calota',88,deform=visor)
revolve('banda',[(.574,.07),(.589,.08),(.579,.158),(.562,.17)],casco,'cuero',88,deform=lambda p,a:Vector((p.x*1.14,p.y,p.z*.985)))
box('hebilla',(.11,.1,.024),casco,'laton',(.2,.118,.553),.008)
box('hebilla_hueco',(.06,.055,.028),casco,'cuero',(.2,.118,.556),.004)
for i in range(10):
    a=i/10*2*math.pi+.35; ball('remache',.017,casco,'laton',(math.cos(a)*.668,.12,math.sin(a)*.578),0)
for z in (-.3,0,.3):
    e=.52*math.sqrt(1-(z/.56)**2)
    pipe('arnes',[(-e,-.02,z),(-.2,-.12,z*.9),(.2,-.12,z*.9),(e,-.02,z)],.017,casco,'arnes',20,6,flat=.4)
pipe('barbiquejo',[(.14,-.02,.52),(.24,-.2,.46),(.14,-.3,.26),(.02,-.31,.05)],.017,casco,'cuero',24,6,flat=.45)
box('soporte_placa',(.04,.27,.25),casco,'laton_osc',(.655,.29,0),.012)
box('soporte_brazo',(.1,.08,.12),casco,'laton_osc',(.7,.29,0),.014)
for dz in (-.095,.095):
    for dy in (-.1,.1): ball('tornillo',.015,casco,'acero',(.68,.29+dy,dz),0)
lamp=empty('Linterna',casco,(.735,.295,0))
revolve('cuerpo',[(.001,-.035),(.075,-.03),(.105,-.012),(.118,.012),(.15,.04),(.158,.05),(.158,.062),(.17,.07),(.174,.13),(.168,.138),(.176,.146),(.176,.175),(.166,.186)],lamp,'laton',48,'x')
revolve('bisel',[(.166,.184),(.19,.19),(.196,.205),(.187,.222),(.167,.227),(.15,.216),(.148,.2)],lamp,'laton',48,'x')
revolve('reflector',[(.148,.205),(.12,.168),(.08,.143),(.035,.131),(.001,.129)],lamp,'plata',40,'x')
revolve('lente',[(.147,.207),(.11,.221),(.06,.231),(.001,.235)],lamp,'lente',40,'x')
for k in range(4):
    a=k*math.pi/2+math.pi/4; ball('bisel_perno',.012,lamp,'acero',(.215,math.sin(a)*.18,math.cos(a)*.18),0)
box('interruptor',(.05,.035,.045),lamp,'acero',(.1,.18,0),.008)
empty('Lente',lamp,(.25,0,0))
pipe('cable',[(.71,.2,.1),(.6,.15,.4),(.36,.2,.545),(0,.205,.607),(-.36,.2,.53),(-.63,.19,.25),(-.7,.17,.06)],.019,casco,'arnes',60,8)
for x,z in ((.36,.545),(0,.607),(-.36,.53)): box('abrazadera',(.036,.078,.028),casco,'laton_osc',(x,.2,z-.003),.006)
box('caja_cable',(.1,.13,.2),casco,'laton_osc',(-.685,.15,0),.025)

# ===== lampara de seguridad =====
la=empty('Lampara',mina,(-.86,.47,.1),scale=.9)
revolve('deposito',[(.001,0),(.285,0),(.305,.012),(.316,.035),(.312,.062),(.29,.075),(.252,.092),(.258,.11),(.276,.13),(.28,.2),(.272,.218),(.25,.232),(.255,.246),(.001,.246)],la,'laton',48)
revolve('mechero',[(.052,.246),(.046,.29),(.03,.3),(.034,.33),(.001,.332)],la,'laton_osc',20)
revolve('llama',[(.001,.33),(.038,.352),(.048,.39),(.034,.45),(.001,.535)],la,'llama',20)
empty('Llama',la,(0,.43,0))
revolve('vidrio',[(.188,.25),(.19,.655)],la,'vidrio',40)
for i in range(5):
    a=i/5*2*math.pi+.55; x,z=math.cos(a)*.235,math.sin(a)*.235
    pipe('varilla',[(x,.23,z),(x,.68,z)],.014,la,'laton',2,8)
    for y in (.255,.655): ball('collarin',.024,la,'laton',(x,y,z),0,(1,.6,1))
revolve('corona',[(.001,.655),(.225,.655),(.245,.665),(.27,.688),(.27,.722),(.25,.74),(.195,.762),(.001,.765)],la,'laton',48)
revolve('chimenea',[(.17,.76),(.158,1.022)],la,'laton_osc',40)
for i,y in enumerate((.795,.838,.881,.924,.967)): torus('aro',.171-i*.003,.009,la,'acero',(0,y,0),seg=36,sides=6)
revolve('tapa',[(.001,1.015),(.215,1.015),(.232,1.03),(.234,1.048),(.17,1.082),(.105,1.128),(.058,1.14),(.052,1.168),(.001,1.178)],la,'laton',48)
torus('asa',.115,.016,la,'laton',(0,1.28,0),'z',40,8)

# ===== pico =====
pico=empty('Pico',mina,(.74,.08,-.62),scale=.94)
pico.rotation_euler=(Matrix.Rotation(-.08,3,'X')@Matrix.Rotation(-.62,3,'Y')).to_euler()
revolve('mango',[(.001,-.005),(.07,0),(.074,.03),(.062,.09),(.05,.45),(.054,1.2),(.06,1.75),(.07,1.9),(.062,2.1),(.001,2.11)],pico,'nogal',20,deform=lambda p,a:Vector((p.x*1.18,p.y,p.z*.84)))
for y in (.1,.14): revolve('virola',[(.058,y),(.071,y+.004),(.071,y+.022),(.058,y+.026)],pico,'laton',20,deform=lambda p,a:Vector((p.x*1.16,p.y,p.z*.88)))
V=[];F=[];N=56
for i in range(N+1):
    t=i/N*2-1; x=t*.78; y=2.04-.3*abs(t)**1.9
    w=.088*max(0,1-abs(t)**1.6)+.004; d=.064*max(0,1-abs(t)**2)+.003
    for sy,sz in [(w,0),(w*.6,d*.75),(0,d),(-w*.6,d*.75),(-w,0),(-w*.6,-d*.75),(0,-d),(w*.6,-d*.75)]: V.append(P(x,y+sy,sz))
for i in range(N):
    for k in range(8): F.append((i*8+k,i*8+(k+1)%8,(i+1)*8+(k+1)%8,(i+1)*8+k))
F.append(tuple(range(8))[::-1]); F.append(tuple(range(N*8,N*8+8)))
mesh('cabeza',V,F,pico,'acero')
box('ojo',(.2,.21,.155),pico,'acero',(0,2.035,0),.03)
box('cuna',(.07,.03,.06),pico,'laton',(0,2.15,0),.008)

# ===== roca: pizarra con vetas de cobre =====
def rock(name,r,sc,loc,seed,sub,keep):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=1)
    off=Vector((seed*3.1,seed*1.7,seed*2.3))
    for v in bm.verts:
        n=v.co.normalized()
        d=noise.noise(n*1.5+off)*.26+(noise.voronoi(n*2.1+off)[0][0]-.45)*.42+noise.noise(n*5+off)*.1+noise.noise(n*13+off)*.035
        q=n*(1+d)
        if q.z<-.38: q.z=-.38+(q.z+.38)*.08
        v.co=Vector((q.x*r*sc[0],q.y*r*sc[2],q.z*r*sc[1]))
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o=link(name,me,mina)
    md=o.modifiers.new('dec','DECIMATE'); md.ratio=keep
    dg=bpy.context.evaluated_depsgraph_get(); new=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=new; me=new
    me.materials.clear(); me.materials.append(M['roca'])
    for p in me.polygons: p.use_smooth=True
    me.set_sharp_from_angle(angle=math.radians(24))
    col=me.color_attributes.new('Col','FLOAT_COLOR','CORNER')
    # color por cara: las vetas quedan nitidas sobre las facetas
    for poly in me.polygons:
        c=poly.center/r
        strata=noise.noise(Vector((c.x*1.4,c.y*1.4,c.z*7))+off)
        g=.5+.5*noise.noise(c*4+off)
        base=Vector(lin(0x2c2e31))*(.55+g*.7+strata*.4)
        if abs(noise.noise(c*1.9+off*2))<.022 and noise.noise(c*.9-off)>-.02: base=Vector(lin(0x764a35))*(.8+g*.45)
        for li in poly.loop_indices: col.data[li].color=(*base,1)
    uvs(me,lambda c:(c.x,c.y)); o.location=P(*loc); o.rotation_euler=(0,0,random.uniform(-.35,.35)); return o
rock('losa',.62,(1.45,.7,.92),(.3,.23,-.05),1,6,.16)
rock('pedestal',.43,(1.12,.9,1),(-.84,.18,.05),4,5,.2)
rock('canto_a',.2,(1.2,.9,1),(1.17,.12,.36),7,4,.45)
rock('canto_b',.14,(1,.9,1),(-.2,.09,.64),9,4,.35)
rock('canto_c',.11,(1.2,.8,1),(.62,.07,.68),12,4,.3)
for i in range(11):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=1,radius=random.uniform(.022,.05))
    for v in bm.verts: v.co*=random.uniform(.65,1.35)
    me=bpy.data.meshes.new('pepita'); bm.to_mesh(me); bm.free(); uvs(me,lambda c:(c.x,c.y))
    o=link('pepita',me,mina,'cobre'); o.location=P(random.uniform(-1.1,1.15),random.uniform(.03,.07),random.uniform(.56,.8)); o.rotation_euler=(random.random()*3,random.random()*3,0)

# ===== PARRA (origen arriba a la derecha; crece a la izquierda y abajo) =====
parra=empty('Parra')
pipe('sarmiento',[(.52,.12,-.25),(.2,-.06,-.19),(-.1,-.15,-.12),(-.42,-.14,-.07),(-.72,-.21,-.05),(-1.02,-.35,-.09),(-1.35,-.41,-.12),(-1.66,-.33,-.16),(-1.95,-.32,-.2)],.055,parra,'corteza',90,8,r1=.016,knots=.45)
pipe('rama',[(-.15,-.18,-.12),(-.06,-.45,-.09),(-.04,-.72,-.08),(.07,-.98,-.13),(.2,-1.2,-.2)],.03,parra,'corteza',40,7,r1=.009,knots=.4)
for pts,way in (([-1.95,-.32,-.2],-1),([-.72,-.24,-.05],1)):
    p0=Vector(pts); curl=[]
    for i in range(24):
        t=i/23; curl.append(p0+Vector((way*(t*.2+math.sin(t*15)*.07*t),-t*.44,math.cos(t*15)*.07*t)))
    pipe('zarcillo',curl,.009,parra,'raspon',64,5,r1=.003)
OUTL=[(0,1),(.28,.73),(.5,.53),(.8,.8),(1.05,.93),(1.34,.64),(1.6,.52),(1.93,.7),(2.25,.75),(2.6,.55),(2.9,.46),(math.pi,.13)]
def rad(a):
    s=abs(a)
    i=next((k for k in range(1,len(OUTL)) if OUTL[k][0]>=s-1e-6),len(OUTL)-1)
    a0,r0=OUTL[i-1];a1,r1=OUTL[i];t=min(1,max(0,(s-a0)/(a1-a0)));t=t*t*(3-2*t)
    saw=((s*9.2)%1); tooth=(saw/.7 if saw<.7 else (1-saw)/.3)*.075-.035
    return (r0+(r1-r0)*t)*(1+(tooth if s<2.8 else 0))
def leaf_maps(seed,hue):
    S=768; g=np.linspace(0,1,S); U,Vv=np.meshgrid(g,g[::-1]); x=(U-.5)/.45; y=(Vv-.5)/.45
    vein=np.zeros((S,S))
    def seg(a,b,w0,w1,strength):
        ax,ay=a;bx,by=b;dx,dy=bx-ax,by-ay; L=dx*dx+dy*dy
        t=np.clip(((x-ax)*dx+(y-ay)*dy)/L,0,1); d=np.hypot(x-ax-t*dx,y-ay-t*dy); w=w0+(w1-w0)*t
        np.maximum(vein,np.clip(1-d/w,0,1)**.7*strength,out=vein)
    for ang in (0,1.05,-1.05,2.25,-2.25):
        reach=rad(ang)*.93; e=(math.sin(ang)*reach,math.cos(ang)*reach); seg((0,0),e,.032 if ang==0 else .025,.004,1)
        for k in range(1,6):
            b=(e[0]*k/6.2,e[1]*k/6.2)
            for turn in (-.78,.78):
                L=reach*(.36-k*.043); seg(b,(b[0]+math.sin(ang+turn)*L,b[1]+math.cos(ang+turn)*L),.013,.002,.75)
    n1=fbm(S,seed); n2=fbm(S,seed+3,(48,96,192)); edge=np.clip((np.hypot(x,y)-.45)/.5,0,1)
    deep=np.array(srgb(hue[0])); mid=np.array(srgb(hue[1]))
    col=deep+(mid-deep)*np.clip((n1-.35)*2.2,0,1)[...,None]
    col*=(.86+n2*.28)[...,None]
    dry=np.clip((fbm(S,seed+9,(6,12,24))-.6)*5,0,1)*edge
    col=col+(np.array(srgb(0x7a5a2c))-col)*(dry*.6)[...,None]
    col=col+(np.array(srgb(0x9aa064))-col)*(vein*.75)[...,None]
    height=vein+fbm(S,seed+5,(96,128))*.22
    gy,gx=np.gradient(height); nx=-gx*5.5; ny=gy*5.5; nz=np.ones_like(nx); l=np.sqrt(nx*nx+ny*ny+nz*nz)
    nm=np.dstack([nx/l,ny/l,nz/l])*.5+.5
    return np.clip(col,0,1),nm
leafmats=[]
for i,(seed,hue) in enumerate(((31,(0x2f3f1c,0x55682c)),(57,(0x3b4a20,0x6c7634)))):
    c,nm=leaf_maps(seed,hue)
    front=mat('Hoja_Vid_%d'%i,0xffffff,0,.62,tex=image('hoja_%d'%i,c),normal=image('hoja_n_%d'%i,nm,True))
    pale=c+(np.array(srgb(0x8b9566))-c)*.45
    back=mat('Hoja_Enves_%d'%i,0xffffff,0,.8,tex=image('enves_%d'%i,pale[::2,::2]))
    leafmats.append((front,back))
def leaf(loc,size,roll,tx,ty,curl,k):
    rings,around=7,96; V=[(0,0,0)];F=[]
    local=[Vector((0,0,0))]
    for j in range(1,rings+1):
        for i in range(around+1):
            a=-math.pi+i/around*2*math.pi; r=rad(a)*(j/rings)
            x,y=math.sin(a)*r,math.cos(a)*r
            z=curl*(x*x*.4-y*y*.22)+math.sin(a*5+k)*r*r*.08-math.exp(-x*x*70)*.04*min(1,r*3)+noise.noise(Vector((x*3,y*3,k*5)))*.07*r
            local.append(Vector((x,y,z)))
    n=around+1
    for i in range(around): F.append((0,1+i+1,1+i))
    for j in range(rings-1):
        for i in range(around):
            a=1+j*n+i; b=a+n
            F.append((a,a+1,b+1,b))
    M3=(Matrix.Rotation(tx,3,'X')@Matrix.Rotation(ty,3,'Y')@Matrix.Rotation(roll,3,'Z'))
    # comprueba la orientacion: la cara frontal debe mirar a +z web
    f=F[around]; nrm=(local[f[1]]-local[f[0]]).cross(local[f[2]]-local[f[0]])
    if nrm.z<0: F=[q[::-1] for q in F]
    for side in (0,1):
        faces=[q if side==0 else q[::-1] for q in F]
        verts=[P(*(M3@(v-Vector((0,0,side*.008/size)))*size+Vector(loc))) for v in local]
        me=bpy.data.meshes.new('hoja'); me.from_pydata([tuple(v) for v in verts],[],faces); me.update()
        for p in me.polygons: p.use_smooth=True
        l=me.uv_layers.new(name='UVMap')
        for loop in me.loops:
            v=local[loop.vertex_index]; l.data[loop.index].uv=(v.x*.45+.5,v.y*.45+.5)
        link('hoja_%d'%k,me,parra,leafmats[k%2][side])
    stem=M3@Vector((0,-.34,-.03))*size+Vector(loc)
    pipe('peciolo',[loc,(Vector(loc)+stem)/2+Vector((.02,.03,-.03)),stem],.012,parra,'raspon',10,5,r1=.02)
for k,(loc,size,roll,tx,ty,curl) in enumerate((((.02,-.27,-.36),.64,2.5,-.22,.4,1),((-.64,-.13,-.33),.52,3.55,.15,-.32,.8),((-1.28,-.49,-.07),.43,2.75,-.38,.18,1.25),((-1.9,-.4,-.23),.3,3.9,.25,.48,1),((.24,-1.0,-.06),.46,2.15,.22,-.52,1.1),((-.27,-.09,.1),.38,3.75,-.48,.22,.9),((-.97,-.09,-.3),.34,.7,-.8,.12,1))):
    leaf(loc,size,roll,tx,ty,curl,k)

# ===== bayas: cuatro variantes con color y pruina horneados por vertice =====
M['uva']=mat('Piel_Uva_Quebranta',0xffffff,0,.4,vcol=True,coat=.25)
def berry(tone,seed):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=3,radius=1)
    off=Vector((seed,seed*2,seed*3))
    for v in bm.verts:
        n=v.co.normalized(); v.co=n*(1+noise.noise(n*1.3+off)*.05); v.co.z*=1.12
        if n.z>.9: v.co.z-=(n.z-.9)*.8
    me=bpy.data.meshes.new('baya_%d'%seed); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth=True
    col=me.color_attributes.new('Col','FLOAT_COLOR','CORNER')
    base=Vector(lin(tone[0])); blush=Vector(lin(tone[1])); bloom=Vector(lin(0x8f87a0))
    for li,loop in enumerate(me.loops):
        n=me.vertices[loop.vertex_index].co.normalized()
        c=base.lerp(blush,min(1,max(0,noise.noise(n*1.1+off)*1.6+.4)))
        w=min(1,max(0,noise.noise(n*2.3-off)*1.5+noise.noise(n*7+off)*.5+.15))*.34
        c=c.lerp(bloom,w)
        if n.z>.93: c=Vector(lin(0x4a3520))
        col.data[li].color=(*c,1)
    uvs(me,lambda c:(c.x,c.z)); me.materials.append(M['uva']); return me
bayas=[berry(t,i+1) for i,t in enumerate(((0x2c1230,0x4a1a2c),(0x4a1a2c,0x6e2c40),(0x38203f,0x54264a),(0x5e2536,0x8a485a)))]
def cluster(top,size,seed):
    rng=random.Random(seed); top=Vector(top); placed=[]
    pipe('raspon',[top+Vector((0,.15,0)),top,top+Vector((.03,-.35,0))*size,top+Vector((-.02,-.72,0))*size,top+Vector((.02,-.96,0))*size],.025*size,parra,'raspon',24,6,r1=.008*size)
    tries=0
    while len(placed)<int(112*size**1.2) and tries<30000:
        tries+=1; t=rng.random()
        ring=.31*math.sin(math.pi*(t*.74+.2))*(1-t*.28)
        if t<.38 and rng.random()<.2: ring*=1.25
        a=rng.random()*2*math.pi; rr=ring*(rng.random()**.28)
        q=Vector((math.cos(a)*rr,-t*.98-.08,math.sin(a)*rr*.82)); r=rng.uniform(.07,.104)*(1-t*.14)
        if all((q-o).length>(r+s)*.78 for o,s in placed): placed.append((q,r))
    for i,(q,r) in enumerate(placed):
        w=top+q*size; hub=top+Vector((q.x*.2,q.y+.09,q.z*.2))*size
        v=min(3,int(rng.random()*2.5+(1.5 if q.z>.05 else 0)))
        o=bpy.data.objects.new('uva',bayas[v]); scene.collection.objects.link(o); o.parent=parra
        o.location=P(*w); o.scale=(r*size,)*3
        up=(P(*hub)-P(*w)).normalized().lerp(Vector((0,0,1)),.35).normalized()
        o.rotation_euler=(Vector((0,0,1)).rotation_difference(up)@Matrix.Rotation(rng.random()*6.3,3,'Z').to_quaternion()).to_euler()
        if i%3==0: pipe('pedicelo',[hub,(hub+w)/2+Vector((0,.02,0))*size,w.lerp(hub,.25)],.007*size,parra,'raspon',4,4)
cluster((-.5,-.34,.08),.98,3)
cluster((-1.1,-.46,-.2),.64,8)

# ===== optimizacion: unir por material (las bayas quedan instanciadas) =====
def under(o,root):
    while o:
        if o==root: return True
        o=o.parent
    return False
bpy.context.view_layer.update()
for root in (mina,parra):
    groups={}
    for o in list(scene.collection.objects):
        if o.type=='MESH' and not o.name.startswith('uva') and under(o,root):
            groups.setdefault(o.data.materials[0].name,[]).append(o)
    for name,objs in groups.items():
        worlds=[o.matrix_world.copy() for o in objs]
        for o,mw in zip(objs,worlds):
            o.data=o.data.copy(); o.data.transform(mw)
            if mw.determinant()<0: o.data.flip_normals()
        for o in objs:
            o.parent=root; o.matrix_parent_inverse=Matrix(); o.matrix_basis=Matrix()
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active=objs[0]
        if len(objs)>1: bpy.ops.object.join()
        objs[0].name=root.name+'_'+name
bpy.context.view_layer.update()
def tris(root):
    t=0
    for o in scene.collection.objects:
        if o.type=='MESH' and under(o,root): o.data.calc_loop_triangles(); t+=len(o.data.loop_triangles)
    return t
result={"mina":tris(mina),"parra":tris(parra),"objetos":len(scene.collection.objects)}

# ===== exportacion para la web y copia editable =====
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GLB = os.path.join(ROOT, 'assets', 'modelos', 'Escenografia_CuatroMineros.glb')
for o in scene.collection.objects: o.select_set(False)
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', use_active_scene=True, export_apply=False,
    export_yup=True, export_cameras=False, export_lights=False, export_animations=False,
    export_image_format='JPEG', export_image_quality=84)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'CuatroMineros_escenografia.blend'), copy=True, compress=True)
result["glb_kb"] = os.path.getsize(GLB) // 1024
