"""Build the original flight rig with Blender 4.3+.
Run from the project root with blender -b -t 2 -P tools/pilot.py
All coordinates are metres, expressed in game space (Y up, looking down -Z).
The JS animator drives the joint pivots and attaches a deformable wing to them.
"""
import bpy
from math import sin, cos, tau, pi, copysign
from mathutils import Vector
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)

def coords(p):
    return p[0], -p[2], p[1]

def material(name, roughness, metal):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    vertex = m.node_tree.nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = 'Paint'
    shader = m.node_tree.nodes.get('Principled BSDF')
    m.node_tree.links.new(vertex.outputs[0], shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    return m

cloth = material('Ballistic nylon', .61, .04)
carbon = material('Shell', .29, .27)
lens = material('Visor', .13, .52)
black, graphite, edge, fabric = '0b101a','1e2530','434d58','313b49'
blue, marine, azure, ice = '1267de','142e65','26a5f9','eaf8fc'
gold, sole = 'ff6d2a','10141c'

def linear(s):
    c = int(s, 16)
    def channel(shift):
        val = ((c >> shift) & 255) / 255
        return val / 12.92 if val < .04045 else ((val+.055)/1.055)**2.4
    return (channel(16), channel(8), channel(0), 1)

def power(n,k):
    return copysign(abs(n)**k,n)

# Each rigid segment has a single draw call including all sewn details.
class Part:
    def __init__(self, name, origin, parent=None, mat=cloth):
        self.name, self.origin, self.mat, self.parent = name,origin,mat,parent
        self.vertices, self.faces, self.colors = [],[],[]

    def row(self, pts, color):
        first = len(self.vertices)
        self.vertices.extend(map(coords, pts))
        self.colors.extend([linear(color)]*len(pts))
        return list(range(first, first+len(pts)))

    def join(self, a, b):
        for i in range(len(a)):
            self.faces.append((a[i-1],b[i-1],b[i],a[i]))

    def loft(self, rings, color, n=16, k=1, rumple=0):
        """Horizontal cross sections (y, width radius, depth radius, z, x)."""
        prev = None
        for j, r in enumerate(sorted(rings)):
            y,w,d,*center = r
            z,x = (center+[0,0])[:2]
            pts=[]
            for i in range(n):
                a=tau*i/n
                m=rumple*(sin(a*3+j*2.2)+.47*sin(a*5-j))
                pts.append((x+w*power(cos(a),k)*(1+m),
                            y+min(w,d)*m*.7, z+d*power(sin(a),k)*(1+m)))
            row = self.row(pts,color)
            if prev is None:
                self.faces.append(row)
            else:
                self.join(prev,row)
            prev=row
        self.faces.append(row[::-1])

    def pad(self,c,s,col,r=.2,n=12):
        x,y,z=c
        w,h,d=[v*.5 for v in s]
        bevel=min(h,w,d)*r
        self.loft([(y+a,w-b,d-b,z,x) for a,b in
                   [(-h,bevel),(-h+bevel,0),(h-bevel,0),(h,bevel)]],
                  col,n,.32)

    def ball(self,c,s,col,n=12):
        x,y,z=c
        w,h,d=s
        self.loft([(y+h*sin(a),w*cos(a),d*cos(a),z,x)
                   for a in (-1.51,-1.06,-.59,0,.59,1.06,1.51)],col,n)

    def pipe(self,pts,r,color,n=6):
        prev = None
        axis = None
        pts = [Vector(p) for p in pts]
        for j, p in enumerate(pts):
            forward = (pts[min(len(pts)-1,j+1)]-pts[max(0,j-1)]).normalized()
            if axis is None: axis=forward.orthogonal()
            # Axis X cross path Y gives Z so the profile has the same winding as loft.
            other = axis.cross(forward).normalized()
            axis = forward.cross(other).normalized()
            row = self.row([p + r*(cos(i*tau/n)*axis + sin(i*tau/n)*other)
                            for i in range(n)],color)
            if prev is not None: self.join(prev,row)
            prev = row

    def make(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices,[],self.faces)
        mesh.update()
        paint=mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='POINT')
        paint.data.foreach_set('color',[x for tup in self.colors for x in tup])
        mesh.color_attributes.active_color = paint
        mesh.materials.append(self.mat)
        for poly in mesh.polygons:
            poly.use_smooth = poly.loop_total == 4
        obj = bpy.data.objects.new(self.name,mesh)
        bpy.context.collection.objects.link(obj)
        if self.parent: obj.parent=self.parent
        obj.location = coords(self.origin)
        return obj

hip = Part('Pelvis',(0,0,0))
hip.loft([(-.111,.124,.082),(-.079,.165,.12,.006),(-.038,.178,.133,.009),
          (.026,.171,.123,.01),(.09,.159,.106),(.137,.144,.097)],blue,22,.84,.016)
hip.loft([(.032,.175,.13,.007),(.047,.177,.132,.007),(.08,.167,.122,.004)],graphite,24,.84)
hip.pad((0,.053,-.127),(.077,.044,.015),edge)
hip.pad((0,.053,-.136),(.053,.031,.015),black)
hip.pad((0,.053,-.144),(.018,.023,.007),gold)
pelvis=hip.make()

body=Part('Torso',(0,.081,0),pelvis)
body.loft([(-.03,.152,.108),(.016,.164,.114),(.06,.159,.111),
           (.12,.157,.114),(.20,.184,.129,-.004),(.264,.197,.133,-.004),
           (.316,.205,.128,-.002),(.366,.224,.122),(.399,.213,.107),
           (.432,.132,.092),(.46,.084,.082)],blue,24,.86,.016)
# Gusset and high collar
body.loft([(.420,.108,.106),(.46,.099,.098),(.472,.094,.09),
           (.488,.097,.089),(.511,.083,.079),(.54,.071,.072)],graphite,20,1,.017)
body.loft([(.443,.108,.102),(.45,.109,.102)],azure,20)
body.pipe([(0,.012,-.114),(0,.115,-.115),(0,.242,-.139),(0,.346,-.129),
           (0,.429,-.096),(0,.483,-.089)],.004,marine)
# Shoulder harness and cutaway hardware
for s in (-1,1):
    body.loft([(y,.028,d,z,x*s) for y,x,z,d in [
        (.003,.143,.006,.069),(.080,.121,0,.100),(.18,.104,.001,.135),
        (.28,.101,.001,.149),(.345,.132,.006,.13),(.402,.148,.003,.103),
        (.421,.145,.001,.083),(.439,.133,.002,.044)]],graphite,16,.31)
    body.pipe([(s*.118,.09,-.103),(s*.091,.214,-.147),(s*.104,.289,-.145),
               (s*.135,.374,-.115),(s*.134,.428,-.07)],.003,edge)
    body.pad((s*.109,.293,-.141),(.061,.048,.019),edge)
    body.pad((s*.109,.293,-.152),(.045,.031,.012),black)
    body.pad((s*.109,.293,-.159),(.034,.01,.007),ice)
    body.pad((s*.105,.18,-.14),(.046,.059,.028),gold if s>0 else graphite)
body.pad((0,.244,-.146),(.216,.031,.009),graphite)
body.pad((.03,.244,-.155),(.044,.039,.013),fabric)
body.pad((.03,.244,-.163),(.019,.019,.007),black)
torso=body.make()

# Contoured BASE container, flaps, stitching, riser covers and center patch
pack=Part('Container',(0,0,0),torso)
pack.loft([(-.063,.101,.037,.126),(-.042,.149,.069,.137),
           (.021,.160,.077,.152),(.124,.157,.079,.16),(.248,.157,.079,.154),
           (.33,.152,.072,.145),(.389,.134,.055,.131),(.417,.097,.038,.109)],black,24,.45)
pack.loft([(-.032,.11,.024,.19),(.012,.146,.027,.201),(.081,.15,.03,.205),
           (.219,.15,.034,.204),(.298,.149,.029,.194),(.36,.131,.028,.177),
           (.388,.11,.021,.156)],graphite,24,.43,.009)
for s in (-1,1):
    pack.pipe([(s*.115,.38,.17),(s*.144,.32,.185),(s*.154,.266,.196),
               (s*.158,.084,.199),(s*.152,.002,.196),(s*.13,-.032,.176)],.007,fabric)
    pack.pipe([(s*.134,.351,.188),(s*.147,.295,.203),
               (s*.15,.226,.216),(s*.154,.132,.219)],.0035,azure)
    pack.pipe([(s*.151,.252,.212),(s*.126,.215,.233),(s*.072,.16,.239),(0,.115,.241)],.006,black)
    pack.pipe([(s*.146,.245,.216),(s*.123,.207,.232),(s*.071,.154,.239),(0,.108,.241)],.0016,edge)
    pack.pipe([(s*.144,.038,.22),(s*.099,.065,.236),(s*.019,.098,.241)],.004,black)
    pack.pipe([(s*.110,.39,.167),(s*.080,.324,.218),(0,.28,.233)],.004,black)
    pack.pad((s*.13,.384,.128),(.042,.068,.064),graphite)
    # Split summit insignia
    pack.pipe([(s*.042,.214,.24),(0,.263,.238)],.005,ice)
    pack.pipe([(s*.021,.211,.241),(0,.233,.24)],.004,azure)
pack.pad((0,.095,.239),(.033,.093,.009),black)
pack.pad((0,.086,.245),(.019,.027,.008),edge)
pack.pad((-.124,-.027,.206),(.069,.037,.034),gold)
pack.make()

helm=Part('Helmet',(0,.5,-.013),torso,carbon)
helm.loft([(-.016,.074,.081,-.003),(.008,.110,.121,-.015),(.047,.13,.15,-.022),
           (.098,.134,.159,-.02),(.166,.137,.158,-.009),(.226,.121,.136,-.005),
           (.254,.093,.102),(.273,.061,.067),(.281,.022,.022)],graphite,28,.95)
helm.loft([(-.009,.087,.10,-.041),(.009,.109,.145,-.049),
           (.029,.123,.166,-.046),(.055,.128,.159,-.05),
           (.069,.129,.149,-.048)],black,22,.8)
helm.pad((0,.051,-.208),(.073,.029,.014),fabric)
helm.pad((0,.052,-.216),(.052,.009,.005),black)
for s in (-1,1):
    helm.ball((s*.13,.126,-.021),(.009,.027,.028),edge)
    helm.ball((s*.137,.126,-.021),(.005,.016,.016),black,8)
    helm.pipe([(s*.133,.13,.035),(s*.121,.114,.065),
               (s*.088,.103,.109),(s*.042,.102,.134),(0,.108,.141)],.006,black)
    helm.pipe([(s*.132,.104,.024),(s*.114,.083,.071),
               (s*.080,.071,.106),(s*.039,.067,.124),(0,.072,.129)],.005,ice)
    helm.pipe([(s*.133,.137,.027),(s*.117,.135,.074),
               (s*.084,.134,.117),(s*.042,.139,.143),(0,.153,.150)],.004,azure)
    helm.pipe([(s*.083,.21,-.106),(s*.082,.244,-.054),
               (s*.072,.265,.001),(s*.06,.255,.077),(s*.041,.223,.127)],.005,black)
helm.pad((0,.281,.003),(.055,.013,.057),black)
helm.pad((0,.293,.002),(.025,.023,.024),graphite)
helm.pad((0,.317,-.012),(.067,.044,.034),black)
helm.pad((.016,.315,-.032),(.031,.03,.013),graphite)
helm.ball((.016,.315,-.042),(.01,.01,.007),marine,8)
helmet=helm.make()
visor=Part('Visor',(0,0,0),helmet,lens)
visor.loft([(.058,.087,.029,-.165),(.077,.112,.064,-.132),(.115,.135,.092,-.106),
            (.16,.132,.091,-.096),(.191,.114,.068,-.106),(.204,.084,.045,-.115)],'436779',24,.73)
visor.make()

for s, suffix in [(-1,'L'),(1,'R')]:
    arm=Part('Upper'+suffix,(s*.213,.366,0),torso)
    arm.loft([(.071,.022,.032),(.06,.059,.068),(.029,.078,.088),
              (-.01,.085,.092),(-.068,.081,.088),(-.148,.072,.08),
              (-.23,.065,.076),(-.265,.066,.069),(-.305,.061,.066),
              (-.334,.045,.045),(-.346,.023,.028)],blue,16,1,.028)
    arm.loft([(-.057,.084,.092),(-.082,.081,.089)],marine)
    arm.loft([(-.077,.084,.091),(-.084,.083,.09)],ice)
    arm.loft([(-.097,.081,.088),(-.111,.08,.088)],azure)
    arm.pipe([(s*.038,.02,.078),(s*.04,-.088,.075),
              (s*.025,-.177,.076),(s*.02,-.29,.068)],.004,marine)
    arm.pad((s*.072,-.149,.004),(.017,.07,.065),marine)
    arm.pad((s*.082,-.145,.004),(.004,.016,.05),ice)
    upper=arm.make()
    fore=Part('Lower'+suffix,(0,-.302,0),upper)
    fore.loft([(.042,.038,.05),(.006,.062,.067),(-.039,.066,.069),
               (-.072,.065,.066),(-.116,.058,.063),(-.184,.051,.056),
               (-.226,.046,.049),(-.261,.041,.043)],blue,16,1,.035)
    fore.loft([(-.207,.051,.054),(-.225,.051,.054),(-.265,.043,.047)],marine)
    fore.loft([(-.22,.051,.055),(-.23,.051,.056)],azure)
    fore.pipe([(s*.026,.006,.067),(s*.035,-.091,.058),(s*.025,-.217,.047)],.003,ice)
    fore.ball((0,.004,.051),(.049,.063,.024),marine)
    fore.loft([(-.24,.047,.051),(-.271,.046,.05),(-.277,.04,.046)],graphite)
    fore.pad((s*.042,-.256,-.004),(.017,.029,.052),edge)
    fore.pad((s*.052,-.256,-.004),(.006,.019,.039),black)
    lower=fore.make()
    hand=Part('Glove'+suffix,(0,-.267,0),lower)
    hand.loft([(.012,.036,.038),(-.032,.035,.045),(-.073,.032,.048),
               (-.091,.029,.045),(-.104,.021,.035)],black,12,.65)
    hand.pad((s*.026,-.062,0),(.018,.047,.071),graphite)
    for i in range(4):
        z=(i-1.5)*.022
        dy=(.004,0,.009,.018)[i]
        hand.ball((s*.025,-.084,z),(.011,.016,.011),edge,8)
        hand.pipe([(s*.014,-.084,z),(s*.009,dy-.123,z),
                   (-s*.009,dy-.144,z),(-s*.034,dy-.14,z)],.011,graphite,8)
    hand.pipe([(-s*.016,-.044,-.027),(-s*.041,-.076,-.046),(-s*.046,-.094,-.023)],.016,graphite,8)
    hand.make()

    leg=Part('Thigh'+suffix,(s*.096,-.026,0),pelvis)
    leg.loft([(.083,.048,.061),(.04,.082,.107),(-.009,.097,.125,.008),
              (-.067,.099,.13,.003),(-.11,.101,.119),(-.181,.096,.11),
              (-.247,.088,.098),(-.302,.084,.091),(-.361,.077,.083),(-.411,.077,.079),
              (-.452,.065,.066),(-.466,.041,.044)],blue,18,.92,.024)
    leg.loft([(-.082,.105,.129),(-.094,.106,.127),(-.126,.103,.122)],graphite,18)
    leg.pad((s*.102,-.105,.006),(.018,.046,.068),edge)
    leg.pad((s*.112,-.105,.006),(.014,.031,.048),black)
    leg.pipe([(s*.041,-.122,.109),(s*.038,-.219,.099),(s*.022,-.325,.086),
              (s*.016,-.419,.079)],.006,marine)
    leg.pipe([(s*.055,-.127,.1),(s*.051,-.219,.092),(s*.036,-.33,.08),
              (s*.03,-.411,.075)],.004,azure)
    leg.ball((0,-.394,-.06),(.074,.093,.043),marine)
    thigh=leg.make()
    shin=Part('Shin'+suffix,(0,-.42,0),thigh)
    shin.loft([(.061,.04,.046),(.015,.074,.077),(-.037,.078,.08),
               (-.108,.081,.089,.01),(-.148,.08,.092,.011),(-.22,.071,.082,.011),
               (-.285,.065,.073,.011),(-.322,.062,.068,.014),(-.363,.059,.064,.008)],blue,16,.91,.022)
    shin.pipe([(s*.02,0,.077),(s*.022,-.14,.103),(s*.024,-.214,.089),
               (s*.027,-.309,.073)],.006,marine)
    shin.pipe([(s*.033,0,.071),(s*.036,-.14,.098),(s*.038,-.214,.084),
               (s*.039,-.309,.068)],.003,ice)
    shin.loft([(-.287,.067,.076,.01),(-.306,.066,.074,.01),
               (-.357,.064,.071,.008)],marine)
    shin.loft([(-.304,.067,.077,.01),(-.314,.068,.076,.01)],azure)
    shin.loft([(-.354,.063,.069,.004),(-.389,.06,.064),(-.424,.05,.054)],graphite)
    calf=shin.make()
    boot=Part('Boot'+suffix,(0,-.406,0),calf)
    boot.loft([(-.081,.063,.144,-.063),(-.058,.065,.143,-.063),
               (-.019,.065,.136,-.06),(.007,.061,.099,-.022),
               (.045,.061,.08,-.006),(.087,.059,.072)],graphite,16,.56)
    boot.loft([(-.086,.067,.146,-.063),(-.072,.067,.147,-.063)],edge,16,.55)
    boot.loft([(-.094,.063,.142,-.063),(-.087,.067,.147,-.063),
               (-.08,.068,.148,-.063)],sole,16,.55)
    boot.loft([(.062,.064,.078),(.09,.063,.074)],black,16,.61)
    for i in range(6):
        z=.049-i*.044
        for side in (1,-1):
            boot.pad((side*.033,-.10,z),(.041,.015,.028),fabric if i==0 else graphite,n=8)
    boot.pad((0,-.096,-.041),(.032,.014,.045),gold,n=8)
    boot.pad((0,.018,.071),(.036,.082,.018),black)
    boot.pad((0,.023,.082),(.028,.012,.009),ice)
    for i in range(4):
        z=-.08-i*.023
        boot.pipe([(-.041,.005-i*.005,z),(.041,.005-i*.005,z-.006)],.005,black)
    boot.make()

dest = Path(__file__).resolve().parents[1]/'public'/'pilot.glb'
dest.parent.mkdir(exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_yup=True,
                         export_animations=False,export_cameras=False,export_lights=False)
print('Pilot GLB:', dest, dest.stat().st_size, 'bytes')
