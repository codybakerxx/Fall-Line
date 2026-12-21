"""Build the near-field BASE jumper in Blender 4.3+.
From the project root run blender -b -t 2 -P tools/pilot-hi.py
The low rig in pilot.py shares these pivots. Distances use metres, game Y up,
facing -Z. TEXCOORD_0 is tiled at approximately four repeats per metre.
"""
import bpy
from math import sin, cos, tau, pi, copysign, exp, sqrt
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path
from functools import lru_cache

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
black, graphite, edge, fabric = '0e141d','202935','485461','323e4f'
blue, marine, azure, ice = '1d72dd','133473','38aafe','dae8ed'
gold, sole = 'ff6629','12161e'
bright, steel, titanium, binding = '91d6ff','9aa8af','677587','122444'

@lru_cache(None)
def linear(s):
    c = int(s, 16)
    def channel(shift):
        val = ((c >> shift) & 255) / 255
        return val / 12.92 if val < .04045 else ((val+.055)/1.055)**2.4
    return (channel(16), channel(8), channel(0), 1)

def power(n,k):
    return copysign(abs(n)**k,n)

def shade(color,value):
    rgb=linear(color)
    return tuple(min(1,max(0,c*value)) for c in rgb[:3])+(1,)

def sections(rings,divisions):
    """Insert shaping rows between the pattern's measured cross sections."""
    src = [tuple((list(r)+[0,0])[:5]) for r in sorted(rings)]
    for j,(a,b) in enumerate(zip(src,src[1:])):
        m,n = src[max(0,j-1)],src[min(len(src)-1,j+2)]
        for k in range(divisions):
            t=k/divisions
            row=[]
            for i in range(5):
                u=(a[i]-m[i])*(b[i]-a[i])
                v=(n[i]-b[i])*(b[i]-a[i])
                # Limit the endpoint tangents on the rounded ends of a limb.
                p=0 if u<=0 else (b[i]-m[i])*.5
                q=0 if v<=0 else (n[i]-a[i])*.5
                row.append(a[i]+(b[i]-a[i])*t*t*(3-2*t)+t*(1-t)*(p*(1-t)-q*t))
            yield tuple(row)
    yield src[-1]

# Each segment, down to the individual laces, is a single glTF primitive.
class Part:
    def __init__(self, name, origin, parent=None, mat=cloth):
        self.name, self.origin, self.mat, self.parent = name,origin,mat,parent
        self.vertices, self.faces, self.colors, self.tex = [],[],[],[]

    def row(self, pts, color):
        first = len(self.vertices)
        self.vertices.extend(map(coords, pts))
        if isinstance(color,str):
            self.colors.extend([linear(color)]*len(pts))
        else:
            self.colors.extend(color)
        return list(range(first, first+len(pts)))

    def face(self,f,uv):
        self.faces.append(f)
        self.tex.extend(uv)

    def cap(self,row):
        self.face(row,[(self.vertices[i][0],-self.vertices[i][1]) for i in row])

    def join(self, a, b):
        for i in range(len(a)):
            j=(i-1)%len(a)
            self.face((a[j],b[j],b[i],a[i]),((self.u[j],self.v0),(self.u[j],self.v1),
                                                (self.u[j+1],self.v1),(self.u[j+1],self.v0)))

    def strip(self,rows):
        # Unwrap along the perimeter, opening the UV seam without splitting
        # the surface normals. Use the largest row to avoid shrinking the tip.
        pts=[[Vector(self.vertices[i]) for i in row] for row in rows]
        spans = [[(r[i]-r[i-1]).length for i in range(len(r))] for r in pts]
        lengths = max(spans,key=sum)
        self.u=[0]
        for d in lengths[1:]+lengths[:1]:
            self.u.append(self.u[-1]+d)
        self.v1=0
        for j in range(1,len(rows)):
            self.v0=self.v1
            self.v1+=sum((p-q).length for p,q in zip(pts[j],pts[j-1]))/len(pts[j])
            self.join(rows[j-1],rows[j])

    def loft(self, rings, color, n=16, k=1, rumple=0, refine=1, panel=None):
        """Horizontal cross sections (y, width radius, depth radius, z, x)."""
        rows=[]
        src=list(sections(rings,refine))
        for j,(y,w,d,z,x) in enumerate(src):
            pts,colors=[],[]
            for i in range(n):
                a=tau*i/n
                # A diagonal drag wrinkle on each bias, with smaller puckers.
                r=sin(3*a+71*y+1.6*sin(a-13*y))+.52*sin(7*a-32*y)+.4*sin(6*a+138*y)
                m=rumple*r
                if panel:
                    dy,dr,col=panel(a,y,j)
                else:
                    dy,dr,col=0,0,color
                pts.append((x+(w*(1+m)+dr)*power(cos(a),k),
                            y+min(w,d)*m*.57+dy, z+(d*(1+m)+dr)*power(sin(a),k)))
                colors.append(shade(col,1+m*3.7))
            rows.append(self.row(pts,colors))
        self.cap(rows[0])
        self.strip(rows)
        self.cap(rows[-1][::-1])

    def pad(self,c,s,col,r=.25,n=8):
        x,y,z=c
        w,h,d=[v*.5 for v in s]
        bevel=min(h,w,d)*r
        self.loft([(y+a,w-b,d-b,z,x) for a,b in
                   [(-h,bevel),(-h+bevel,0),(h-bevel,0),(h,bevel)]],
                  col,n,.28)

    def ball(self,c,s,col,n=12):
        x,y,z=c
        w,h,d=s
        self.loft([(y+h*sin(a),w*cos(a),d*cos(a),z,x)
                   for a in (-1.51,-1.06,-.59,0,.59,1.06,1.51)],col,n)

    def pipe(self,pts,r,color,n=6):
        axis = None
        pts = [Vector(p) for p in pts]
        rows=[]
        for j, p in enumerate(pts):
            forward = (pts[min(len(pts)-1,j+1)]-pts[max(0,j-1)]).normalized()
            if axis is None: axis=forward.orthogonal()
            other = axis.cross(forward).normalized()
            axis = forward.cross(other).normalized()
            radius=r if isinstance(r,(float,int)) else r[j]
            row = self.row([p + radius*(cos(i*tau/n)*axis + sin(i*tau/n)*other)
                            for i in range(n)],color)
            rows.append(row)
        self.strip(rows)

    def seam(self,pts,col,r=.0012):
        self.pipe(pts,r,col,4)

    def stitch(self,pts,col,pitch=.009):
        """Individual bar tacks along a short curved seam."""
        pts=list(map(Vector,pts))
        for p,q in zip(pts,pts[1:]):
            num=max(1,round((q-p).length/pitch))
            for i in range(num):
                self.pipe([p.lerp(q,(i+.1)/num),p.lerp(q,(i+.74)/num)],.00078,col,3)

    def tape(self,pts,width,normal,color,trim=None,thick=.003):
        """Extrude webbing oriented against the specified surface."""
        pts=list(map(Vector,pts))
        edges=[[],[]]
        rows=[]
        for j,p in enumerate(pts):
            tangent=(pts[min(j+1,len(pts)-1)]-pts[max(0,j-1)]).normalized()
            axis=tangent.cross(Vector(normal)).normalized()
            up=axis.cross(tangent).normalized()
            w=width if isinstance(width,float) else width[j]
            rows.append(self.row([p+sx*w*.5*axis+sz*thick*up
                                  for sx,sz in ((1,0),(1,1),(-1,1),(-1,0))],color))
            for side in (-1,1):
                edges[int(side>0)].append(p+side*w*.41*axis+1.1*thick*up)
        self.strip(rows)
        if trim:
            for edgepoints in edges:
                self.seam(edgepoints,trim,.0011)

    def make(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices,[],self.faces)
        mesh.update()
        uv=mesh.uv_layers.new(name='Nylon')
        uv.data.foreach_set('uv',[v*4 for tpl in self.tex for v in tpl])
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

# Side inserts follow the outer sleeve and calf. Swept piping follows a seam
# throughout flexion. Forward and rear insert edges carry different highlights.
def limb(s,base):
    def wrap(a,y,j):
        q=cos(a)*s
        seam=.74+.11*sin(y*17+1)
        c=base
        if q>seam: c=marine
        elif q>seam-.15: c=azure
        elif q<-.66: c='1656b4'
        dr=.0016*sin(a*9+2*y)-.0027*exp(-((q-seam)/.095)**2)
        # Folds gather where the tension in the fabric changes at a joint.
        wrinkle=exp(-((y+.055)/.036)**2)+exp(-((y+.248)/.053)**2)
        dr+=.0031*wrinkle*sin(165*y+3*sin(a+.4)+2.7*sin(a*2))
        return .0028*wrinkle*sin(2*a+16*y),dr,c
    return wrap
hip = Part('Pelvis',(0,0,0))
hip.loft([(-.111,.124,.082),(-.079,.165,.12,.006),(-.038,.178,.133,.009),
          (.026,.171,.123,.01),(.09,.159,.106),(.137,.144,.097)],blue,28,.84,.022,4)
hip.loft([(.032,.175,.13,.007),(.047,.177,.132,.007),(.08,.167,.122,.004)],graphite,24,.84)
hip.pad((0,.053,-.127),(.077,.044,.015),edge)
hip.pad((0,.053,-.136),(.053,.031,.015),black)
hip.pad((0,.053,-.144),(.018,.023,.007),gold)
# A webbing ladder on the hip. Narrow piping meets the leg loop at rest.
for s in (-1,1):
    hip.pipe([(s*.017,.029,-.123),(s*.042,.005,-.125),(s*.071,-.021,-.128),
              (s*.099,-.04,-.117)],.004,marine)
    hip.tape([(s*.082,.048,-.111),(s*.094,.048,-.105),(s*.132,.048,-.089),
              (s*.153,.048,-.059),(s*.17,.048,-.038)],.039,(s,0,-1),graphite,edge,.005)
    hip.pad((s*.067,.056,-.128),(.014,.057,.012),graphite)
    hip.pad((s*.07,.055,-.135),(.005,.045,.006),edge)
    hip.pad((s*.033,.053,-.146),(.006,.033,.005),titanium)
    hip.stitch([(s*.009,.019,-.126),(s*.049,-.004,-.131),
                (s*.084,-.033,-.128)],bright,.01)
    hip.tape([(s*.009,.004,.138),(s*.041,-.014,.14),(s*.08,-.028,.137),
              (s*.115,-.04,.119)],.023,(0,0,1),marine,azure)
pelvis=hip.make()

body=Part('Torso',(0,.081,0),pelvis)
body.loft([(-.03,.152,.108),(.016,.164,.114),(.06,.159,.111),
           (.12,.157,.114),(.20,.184,.129,-.004),(.264,.197,.133,-.004),
           (.316,.205,.128,-.002),(.366,.224,.122),(.399,.213,.107),
           (.432,.132,.092),(.46,.084,.082)],blue,32,.86,.022,4)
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
# The main zip teeth run down the centre front. A folded tab hangs over the
# slider. Narrow piping follows the outer edge of either riser cover.
zipline=[(0,.003,-.116),(0,.041,-.116),(0,.106,-.119),(0,.145,-.125),
         (0,.226,-.14),(0,.295,-.139),(0,.362,-.126),(0,.402,-.111),
         (0,.432,-.107),(0,.474,-.095)]
body.tape(zipline,.026,(0,0,-1),binding,azure)
body.stitch([(x,y,z-.004) for x,y,z in zipline],steel,.006)
body.pad((0,.423,-.116),(.017,.026,.009),titanium)
body.pipe([(-.005,.421,-.119),(-.006,.391,-.137),(.006,.391,-.137),
           (.005,.421,-.119)],.0021,steel)
body.pad((0,.386,-.138),(.015,.022,.008),gold)
for s in (-1,1):
    strap=[(s*x,y,z) for x,y,z in [(.142,.005,-.07),(.12,.085,-.1),
           (.105,.18,-.137),(.104,.217,-.147),(.101,.279,-.149),(.117,.316,-.144),
           (.14,.368,-.124),(.148,.4,-.105),(.149,.424,-.073),(.147,.437,-.044)]]
    body.tape(strap,.053,(0,0,-1),graphite,edge,.006)
    body.tape([(s*.143,.003,-.067),(s*.137,-.016,-.08),
               (s*.117,-.029,-.103)],.051,(s,0,-1),graphite,edge)
    body.stitch([(x+s*.018,y,z-.007) for x,y,z in strap[3:]],titanium)
    body.pipe([(s*.145,.425,-.082),(s*.14,.441,-.043),(s*.139,.446,.013),
               (s*.138,.437,.066),(s*.13,.397,.138)],.011,black)
    body.pipe([(s*.162,.419,-.076),(s*.16,.436,-.04),(s*.16,.44,.02),
               (s*.155,.429,.068),(s*.151,.396,.112)],.0034,steel)
    # Steel shoulder link, webbing keeper and paired release handles.
    body.pipe([(s*x,y,-.166) for x,y in [(.087,.302),(.087,.323),(.093,.33),
               (.119,.33),(.126,.323),(.126,.303),(.12,.298),(.093,.298),
               (.087,.302)]],.0036,steel)
    body.pad((s*.107,.311,-.169),(.029,.018,.007),black)
    body.pad((s*.107,.312,-.172),(.022,.006,.003),gold if s<0 else azure)
    body.pad((s*.105,.177,-.155),(.043,.026,.013),black)
    body.pipe([(s*.089,.185,-.157),(s*.084,.171,-.172),
               (s*.089,.147,-.175),(s*.123,.147,-.174),
               (s*.129,.17,-.17),(s*.123,.185,-.157)],.006,gold if s>0 else steel,8)
    body.tape([(s*.103,.125,-.125),(s*.069,.108,-.129),(s*.014,.084,-.12)],
              .028,(0,0,-1),graphite,edge)
    body.stitch([(s*.016,.25,-.154),(s*.079,.25,-.154)],titanium)
body.pad((.03,.244,-.17),(.009,.027,.005),steel)
for s in (-1,1):
    # Ribbed expansion panels stretch below the armpit.
    for j in range(4):
        y=.088+j*.023
        body.pipe([(s*(.139+j*.005),y,-.072),
                   (s*(.154+j*.006),y+.009,-.036),
                   (s*(.161+j*.006),y+.015,0),
                   (s*(.157+j*.005),y+.019,.03),
                   (s*(.139+j*.006),y+.023,.072)],.004,marine)
    body.pad((s*.106,.214,-.153),(.044,.022,.012),edge)
    body.pad((s*.106,.214,-.16),(.036,.013,.006),graphite)
    body.stitch([(s*.077,.217,-.154),(s*.089,.234,-.155),
                 (s*.111,.236,-.156),(s*.127,.218,-.152)],steel,.008)
    body.stitch([(s*.131,.284,-.15),(s*.133,.3,-.149),
                 (s*.16,.353,-.133),(s*.167,.384,-.118)],titanium,.009)
torso=body.make()

# Contoured BASE container, flaps, stitching, riser covers and center patch
pack=Part('Container',(0,0,0),torso)
pack.loft([(-.063,.101,.037,.126),(-.042,.149,.069,.137),
           (.021,.160,.077,.152),(.124,.157,.079,.16),(.248,.157,.079,.154),
           (.33,.152,.072,.145),(.389,.134,.055,.131),(.417,.097,.038,.109)],black,32,.45,.009,2)
pack.loft([(-.032,.11,.024,.19),(.012,.146,.027,.201),(.081,.15,.03,.205),
           (.219,.15,.034,.204),(.298,.149,.029,.194),(.36,.131,.028,.177),
           (.388,.11,.021,.156)],graphite,32,.43,.012,2)
# Tensioned side flaps. The inboard edge rolls over a continuous under-flap.
# Curve the cloth across the container instead of leaving flat armour plates.
for s in (-1,1):
    outer=[(.11,.384,.178),(.142,.35,.197),(.15,.304,.207),
           (.156,.264,.215),(.158,.185,.219),(.159,.09,.215),
           (.153,.025,.209),(.146,-.005,.192),(.128,-.033,.17)]
    pack.tape([(s*x,y,z) for x,y,z in outer],.024,(0,0,1),black,fabric,.005)
    pack.pipe([(s*x,y,z+.003) for x,y,z in outer[1:5]],.0037,azure)
    pack.stitch([(s*(x-.008),y,z+.008) for x,y,z in outer[2:-1]],titanium,.011)
    inner=[(.129,.337,.212),(.104,.31,.224),(.065,.27,.231),
           (.031,.218,.241),(.014,.157,.246),(.007,.109,.246),
           (.034,.082,.244),(.084,.047,.239),(.132,.024,.223)]
    rows=[]
    for j,(p,q) in enumerate(zip(outer,inner)):
        row,colors=[],[]
        for i in range(8):
            u=i/7
            x,y,z=[a*(1-u)+b*u for a,b in zip(p,q)]
            z+=sin(pi*u)**.5*(.013+.0015*sin(4.3*j+6*u))
            row.append((x*s,y,z))
            col=(black if i==7 else ('253140' if i<3 else graphite))
            colors.append(shade(col,.75+.26*sin(pi*u)))
        indices=pack.row(row,colors)
        if j:
            for i in range(7):
                face=(rows[-1][i],indices[i],indices[i+1],rows[-1][i+1])
                if s>0: face=face[::-1]
                pack.face(face,[(pack.vertices[k][0],pack.vertices[k][2]) for k in face])
        rows.append(indices)
    fold=[(x*s,y,z+.003) for x,y,z in inner]
    pack.pipe(fold,.0048,black)
    pack.stitch([(x+s*.006,y,z+.004) for x,y,z in fold],edge)
    # Folded aperture for the main risers and transverse compression webbing.
    pack.loft([(y,w,d,z,s*x) for x,y,z,w,d in [
        (.12,.288,.205,.024,.012),(.127,.336,.193,.027,.023),(.137,.384,.152,.029,.036),
        (.139,.422,.091,.026,.031),(.132,.433,.043,.025,.019)]],black,12,.48)
    pack.pipe([(s*.123,.321,.213),(s*.133,.365,.204),(s*.136,.393,.176),
               (s*.142,.414,.131),(s*.144,.431,.079)],.004,edge)
    pack.tape([(s*.157,.113,.209),(s*.138,.117,.232),(s*.114,.118,.241),
               (s*.061,.116,.248),(s*.019,.112,.248)],.022,(0,0,1),black,edge,.005)
    pack.pad((s*.094,.116,.25),(.027,.036,.008),titanium)
    pack.pad((s*.094,.116,.256),(.016,.024,.006),black)
    pack.pad((s*.094,.116,.261),(.005,.025,.004),edge)
    pack.pipe([(s*.104,.294,.228),(s*.092,.274,.235),(s*.074,.24,.242),
               (s*.064,.217,.246),(s*.05,.177,.25)],.0023,'537990')
    pack.pipe([(s*.138,.024,.217),(s*.119,.011,.228),(s*.068,-.01,.222),
               (s*.037,-.019,.213),(0,-.022,.209)],.0035,black)
    pack.stitch([(s*.13,.025,.225),(s*.102,.013,.234),(s*.041,-.008,.223)],edge,.011)
    # A quarter turn retaining hook on each side of the container.
    pack.pad((s*.162,.188,.162),(.012,.059,.047),black)
    pack.pad((s*.17,.186,.159),(.007,.035,.034),titanium)
    pack.pad((s*.174,.187,.158),(.005,.025,.018),graphite)
    pack.pipe([(s*.169,.18,.158),(s*.171,.161,.196),(s*.173,.147,.201)],
              .004,gold if s==1 else steel)
pack.loft([(y,w,d,z) for y,w,d,z in [(.118,.016,.008,.246),(.156,.034,.01,.245),
           (.212,.054,.01,.241),(.298,.062,.015,.221),(.361,.051,.014,.196),
           (.384,.035,.012,.177)]],'17202c',16,.38)
for s in (-1,1):
    pack.pipe([(s*.043,.216,.254),(0,.264,.247)],.0052,ice)
    pack.pipe([(s*.022,.212,.255),(0,.235,.254)],.0042,azure)
    pack.seam([(s*.056,.293,.232),(s*.051,.228,.25),(s*.039,.18,.255),
               (s*.014,.125,.255)],fabric,.002)
pack.pad((0,.092,.249),(.038,.086,.013),black)
pack.pad((0,.086,.257),(.019,.028,.008),titanium)
pack.pad((0,.087,.264),(.01,.019,.006),graphite)
pack.pad((0,.148,.257),(.026,.011,.006),gold)
# Pilot chute hackey with an orange pull cord.
pack.pipe([(-.129,-.019,.192),(-.146,-.034,.216),(-.14,-.053,.214),
           (-.089,-.053,.213),(-.082,-.042,.208),(-.094,-.018,.19)],.0076,gold,8)
pack.pad((-.115,-.054,.213),(.046,.023,.022),black)
pack.pad((-.114,-.054,.227),(.033,.008,.003),gold)
pack.make()
helm=Part('Helmet',(0,.5,-.013),torso,carbon)
helm.loft([(-.016,.074,.081,-.003),(.008,.110,.121,-.015),(.047,.13,.15,-.022),
           (.098,.134,.159,-.02),(.166,.137,.158,-.009),(.226,.121,.136,-.005),
           (.254,.093,.102),(.273,.061,.067),(.281,.022,.022)],'141a22',44,.95,0,4)
helm.loft([(-.009,.087,.10,-.041),(.009,.109,.145,-.049),
           (.029,.123,.166,-.046),(.055,.128,.159,-.05),
           (.069,.129,.149,-.048)],black,28,.8,0,2)
helm.pad((0,.051,-.208),(.073,.029,.014),fabric)
helm.pad((0,.052,-.216),(.052,.009,.005),black)
for s in (-1,1):
    helm.ball((s*.13,.126,-.021),(.009,.027,.028),edge)
    helm.ball((s*.137,.126,-.021),(.005,.016,.016),black,8)
    helm.pipe([(s*.133,.13,.035),(s*.121,.114,.065),
               (s*.088,.103,.109),(s*.042,.102,.134),(0,.108,.141)],.006,black)
    helm.pipe([(s*.132,.104,.024),(s*.114,.083,.071),
               (s*.080,.071,.106),(s*.039,.067,.131),(0,.072,.138)],.005,ice)
    helm.pipe([(s*.133,.137,.027),(s*.117,.135,.074),
               (s*.084,.134,.117),(s*.042,.139,.143),(0,.153,.150)],.004,azure)
    helm.pipe([(s*.083,.21,-.106),(s*.082,.244,-.054),
               (s*.072,.265,.001),(s*.06,.255,.077),(s*.041,.223,.127)],.005,black)
helm.pad((0,.281,.003),(.055,.013,.057),black)
helm.pad((0,.293,.002),(.025,.023,.024),graphite)
helm.pad((0,.317,-.012),(.067,.044,.034),black)
helm.pad((.016,.315,-.032),(.031,.03,.013),graphite)
helm.ball((.016,.315,-.042),(.01,.01,.007),marine,8)
# Helmet liner, low-profile visor gasket and camera quick release.
helm.loft([(-.018,.084,.119,-.035),(-.009,.095,.136,-.034),(.001,.101,.142,-.032)],
          '070b10',24,.86)
for s in (-1,1):
    helm.pipe([(s*.113,.08,-.166),(s*.131,.113,-.129),
               (s*.134,.158,-.096),(s*.112,.192,-.131),
               (s*.083,.206,-.14),(0,.211,-.158)],.0065,black)
    helm.pipe([(0,.061,-.196),(s*.07,.066,-.193),(s*.103,.08,-.177),
               (s*.126,.098,-.146),(s*.133,.114,-.11)],.0042,graphite)
    helm.ball((s*.144,.126,-.021),(.0028,.009,.009),steel,10)
    helm.pad((s*.147,.126,-.021),(.002,.011,.002),black)
    helm.pipe([(s*.119,.142,.072),(s*.116,.158,.087),(s*.10,.173,.101),
               (s*.069,.172,.128),(s*.032,.171,.148),(0,.176,.15)],.007,black)
    for j in range(3):
        y=.156+j*.014
        helm.pipe([(s*.087,y+.012,.115),(s*.067,y,.134),
                   (s*.029,y-.005,.146)],.0035,graphite)
    helm.pipe([(s*.038,.253,.089),(s*.025,.239,.111),(0,.225,.13)],
              .0024,steel)
    helm.pad((s*.021,.287,.003),(.006,.012,.044),edge)
    helm.pipe([(s*.018,.289,.018),(s*.017,.299,.012),(s*.018,.313,.001)],.004,black)
    for j in range(2):
        helm.pipe([(s*.009,.043+j*.012,-.218),(s*.027,.044+j*.012,-.217)],
                  .0014,edge)
helm.pad((0,.316,.006),(.061,.037,.006),edge)
helm.pad((0,.316,.011),(.053,.03,.005),'0b1119')
helm.ball((-.021,.325,.014),(.003,.003,.002),'ff3428',8)
helm.pad((-.016,.317,-.031),(.019,.014,.003),edge)
helm.ball((.016,.315,-.048),(.006,.006,.002),'236386',8)
# Neck gasket and integrated visor ventilation.
helm.loft([(-.017,.087,.129,-.038),(-.011,.096,.14,-.038),(-.004,.104,.147,-.035)],
          '14171b',32,.8)
for s in (-1,1):
    helm.pipe([(s*.08,.217,-.112),(s*.051,.223,-.129),(s*.019,.222,-.143)],
              .0042,black)
    helm.pipe([(s*.078,.211,-.118),(s*.049,.215,-.134),(s*.02,.215,-.146)],
              .002,edge)
    helm.ball((s*.115,.066,-.136),(.008,.011,.01),edge,10)
    helm.ball((s*.12,.066,-.14),(.004,.006,.006),black,8)
    helm.pipe([(s*.093,.044,-.182),(s*.083,.04,-.19),(s*.055,.034,-.206)],
              .0045,fabric,8)
    for j in range(3):
        dx=s*(.055+j*.009)
        helm.pipe([(dx,.031,-.208+j*.004),(dx+s*.008,.049,-.203+j*.004)],
                  .0022,black,6)
    helm.pipe([(s*.045,.09,.137),(s*.03,.09,.14),(0,.098,.141)],
              .003,steel)
    helm.pipe([(s*.061,.257,.061),(s*.042,.266,.05),
               (s*.037,.271,.033),(s*.025,.278,.02)],.004,graphite)
    helm.pad((s*.022,.295,.008),(.008,.006,.01),titanium)
helmet=helm.make()
visor=Part('Visor',(0,0,0),helmet,lens)
visor.loft([(.058,.087,.029,-.165),(.077,.112,.064,-.132),(.115,.135,.092,-.106),
            (.16,.132,.091,-.096),(.191,.114,.068,-.106),(.204,.084,.045,-.115)],'305062',40,.73,0,3)
visor.make()

for s, suffix in [(-1,'L'),(1,'R')]:
    arm=Part('Upper'+suffix,(s*.213,.366,0),torso)
    arm.loft([(.071,.022,.032),(.06,.059,.068),(.029,.078,.088),
              (-.01,.085,.092),(-.068,.081,.088),(-.148,.072,.08),
              (-.23,.065,.076),(-.265,.066,.069),(-.305,.061,.066),
              (-.334,.045,.045),(-.346,.023,.028)],blue,24,1,.031,4,limb(s,blue))
    arm.loft([(-.057,.09,.098),(-.082,.088,.098)],marine)
    arm.loft([(-.077,.09,.098),(-.084,.09,.098)],ice)
    arm.loft([(-.097,.087,.095),(-.111,.086,.095)],azure)
    arm.pipe([(s*.038,.02,.078),(s*.04,-.088,.075),
              (s*.025,-.177,.076),(s*.02,-.29,.068)],.004,marine)
    # Two-piece articulated sleeve and shoulder grip.
    arm.pipe([(s*.057,.039,.047),(s*.063,-.008,.065),(s*.065,-.068,.062),
              (s*.059,-.11,.06),(s*.053,-.154,.058),(s*.043,-.216,.056),
              (s*.04,-.245,.055),(s*.038,-.286,.053)],.0029,bright)
    arm.stitch([(s*.051,.02,.07),(s*.046,-.059,.075),
                (s*.041,-.128,.073),(s*.028,-.199,.077)],bright,.012)
    # Norwegian shoulder patch framed by a folded edge.
    arm.pad((s*.078,-.157,.002),(.016,.064,.059),binding)
    arm.pad((s*.087,-.158,.002),(.003,.035,.049),'bb273a')
    arm.pad((s*.089,-.158,-.006),(.002,.035,.011),ice)
    arm.pad((s*.089,-.158,.002),(.002,.01,.05),ice)
    arm.pad((s*.09,-.158,-.006),(.002,.035,.006),marine)
    arm.pad((s*.09,-.158,.002),(.002,.005,.05),marine)
    arm.pad((s*.087,-.131,.002),(.004,.003,.032),azure)
    arm.loft([(-.292,.066,.071),(-.28,.067,.072),(-.264,.068,.073)],
             '124c9c',22,1,.011)
    upper=arm.make()
    fore=Part('Lower'+suffix,(0,-.302,0),upper)
    fore.loft([(.042,.038,.05),(.006,.062,.067),(-.039,.066,.069),
               (-.072,.065,.066),(-.116,.058,.063),(-.184,.051,.056),
               (-.226,.046,.049),(-.261,.041,.043)],blue,24,1,.038,4,limb(s,blue))
    fore.loft([(-.207,.051,.054),(-.225,.051,.054),(-.265,.043,.047)],marine)
    fore.loft([(-.22,.051,.055),(-.23,.051,.056)],azure)
    fore.pipe([(s*.026,.006,.067),(s*.035,-.091,.058),(s*.025,-.217,.047)],.003,ice)
    fore.ball((0,.004,.051),(.049,.063,.024),marine)
    fore.loft([(-.24,.047,.051),(-.271,.046,.05),(-.277,.04,.046)],graphite)
    fore.pad((s*.042,-.256,-.004),(.017,.029,.052),edge)
    fore.pad((s*.052,-.256,-.004),(.006,.019,.039),black)
    fore.pipe([(s*.051,.009,.043),(s*.047,-.07,.051),
               (s*.04,-.126,.052),(s*.034,-.183,.046),(s*.028,-.225,.043)],
              .003,azure)
    fore.stitch([(s*.018,-.057,.067),(s*.011,-.153,.062),
                 (s*.011,-.195,.058)],bright,.012)
    for j in range(3):
        y=-.124+j*.022
        fore.pipe([(-.022,y,.06),(0,y+.003,.068),(.022,y,.06)],.0025,marine)
    fore.pad((s*.056,-.257,-.005),(.004,.006,.026),steel)
    if s<0:
        # Wrist mounted digital altimeter.
        fore.loft([(-.188,.057,.061),(-.178,.058,.062),(-.143,.059,.064)],black,20)
        fore.pad((-.057,-.165,-.006),(.026,.059,.067),graphite,n=12)
        fore.pad((-.073,-.165,-.006),(.009,.046,.051),edge,n=12)
        fore.pad((-.078,-.165,-.006),(.004,.038,.042),'051123')
        for j in range(5):
            fore.pad((-.081,-.177+j*.005,-.016),(.002,.002,.01+j*.004),bright)
        fore.pad((-.066,-.165,.03),(.008,.016,.008),gold)
    # Double-ended arm zip, tape and folded extension tab.
    path=[(s*.04,-.02,-.058),(s*.036,-.067,-.059),(s*.026,-.12,-.059),
          (s*.022,-.171,-.054),(s*.019,-.206,-.051)]
    fore.tape(path,.019,(s*.4,0,-1),marine,azure)
    fore.stitch([(x,y,z-.005) for x,y,z in path],steel,.009)
    fore.pad((s*.028,-.129,-.068),(.016,.022,.007),titanium)
    fore.pipe([(s*.032,-.128,-.07),(s*.028,-.158,-.069),(s*.023,-.158,-.069),
               (s*.023,-.128,-.07)],.0018,steel)
    fore.pad((s*.026,-.16,-.071),(.015,.017,.005),black)
    fore.pipe([(s*.046,-.243,-.026),(s*.047,-.244,.024),(s*.047,-.268,.024),
               (s*.046,-.268,-.026),(s*.046,-.243,-.026)],.0021,titanium)
    fore.pad((s*.056,-.256,.019),(.006,.017,.006),gold)
    lower=fore.make()
    hand=Part('Glove'+suffix,(0,-.267,0),lower)
    hand.loft([(.012,.036,.038),(-.032,.035,.045),(-.073,.032,.048),
               (-.091,.029,.045),(-.104,.021,.035)],black,16,.65,.012,2)
    hand.pad((s*.026,-.062,0),(.018,.047,.071),graphite)
    hand.loft([(-.039,.038,.049),(-.034,.04,.05),(-.021,.041,.05),(-.011,.039,.046)],
              graphite,16,.72)
    hand.pad((s*.038,-.028,.001),(.008,.017,.054),black)
    hand.pad((s*.043,-.028,.004),(.003,.006,.036),steel)
    for i in range(4):
        z=(i-1.5)*.022
        dy=(.004,0,.009,.018)[i]
        hand.ball((s*.025,-.084,z),(.011,.016,.011),edge,8)
        hand.pipe([(s*.014,-.084,z),(s*.014,-.1,z),(s*.009,dy-.12,z),
                   (-s*.001,dy-.132,z),(-s*.012,dy-.144,z),(-s*.024,dy-.145,z),
                   (-s*.034,dy-.14,z),(-s*.038,dy-.136,z)],
                  [.012,.012,.011,.012,.011,.01,.009,.004],graphite,8)
        hand.pipe([(s*.034,-.05,z),(s*.036,-.067,z),(s*.031,-.077,z)],
                  .0032,fabric,5)
        hand.pipe([(s*.016,dy-.112,z),(s*.017,dy-.12,z),(s*.012,dy-.127,z)],
                  .0042,black,6)
        hand.seam([(s*.035,-.061,z),(s*.035,-.072,z)],titanium)
    hand.pipe([(-s*.016,-.044,-.027),(-s*.029,-.057,-.042),(-s*.041,-.076,-.046),
               (-s*.045,-.087,-.035),(-s*.046,-.094,-.023),(-s*.043,-.096,-.017)],
              [.018,.017,.016,.014,.012,.007],graphite,10)
    # Fingertip reinforcement and articulated knuckle pads.
    for i in range(4):
        z=(i-1.5)*.022
        dy=(.004,0,.009,.018)[i]
        hand.ball((s*.019,dy-.114,z),(.004,.009,.008),edge,8)
        hand.ball((-s*.034,dy-.14,z),(.009,.009,.009),black,8)
        hand.pipe([(s*.017,-.09,z-.008),(s*.024,-.09,z),
                   (s*.017,-.09,z+.008)],.0014,titanium,4)
    hand.pad((s*.036,-.044,.005),(.009,.018,.042),fabric)
    hand.pad((s*.042,-.043,.002),(.004,.01,.031),binding)
    hand.pad((s*.045,-.044,-.002),(.003,.007,.013),azure)
    hand.pipe([(-s*.033,-.038,.023),(-s*.036,-.066,.036),
               (-s*.029,-.09,.032)],.0025,edge)
    hand.ball((-s*.043,-.096,-.017),(.008,.009,.009),graphite,8)
    hand.make()
    leg=Part('Thigh'+suffix,(s*.096,-.026,0),pelvis)
    leg.loft([(.083,.048,.061),(.04,.082,.107),(-.009,.097,.125,.008),
              (-.067,.099,.13,.003),(-.11,.101,.119),(-.181,.096,.11),
              (-.247,.088,.098),(-.302,.084,.091),(-.361,.077,.083),(-.411,.077,.079),
              (-.452,.065,.066),(-.466,.041,.044)],blue,28,.92,.028,4,limb(s,blue))
    leg.loft([(-.082,.111,.136),(-.094,.112,.136),(-.126,.11,.131)],graphite,18)
    leg.pad((s*.102,-.105,.006),(.018,.046,.068),edge)
    leg.pad((s*.112,-.105,.006),(.014,.031,.048),black)
    leg.pipe([(s*.041,-.122,.109),(s*.038,-.219,.099),(s*.022,-.325,.086),
              (s*.016,-.419,.079)],.006,marine)
    leg.pipe([(s*.055,-.127,.1),(s*.051,-.219,.092),(s*.036,-.33,.08),
              (s*.03,-.411,.075)],.004,azure)
    leg.ball((0,-.394,-.06),(.074,.093,.043),marine)
    # Thigh harness, stabiliser and knee abrasion patch.
    leg.loft([(-.133,.11,.131),(-.128,.112,.132),(-.124,.112,.134)],edge,24)
    leg.loft([(-.09,.113,.138),(-.085,.113,.138),(-.081,.111,.137)],fabric,24)
    leg.tape([(s*.107,-.105,.025),(s*.106,-.094,.049),(s*.091,-.071,.091),
              (s*.079,-.036,.108),(s*.064,.001,.12),(s*.057,.018,.113),(s*.052,.036,.084)],.032,(s,.0,1),graphite,edge)
    leg.pad((s*.12,-.106,.007),(.006,.022,.026),titanium)
    leg.pad((s*.124,-.106,.007),(.004,.011,.016),graphite)
    leg.stitch([(s*.034,-.137,.114),(s*.027,-.194,.107),
                (s*.016,-.286,.095),(s*.009,-.364,.086)],bright,.011)
    leg.pipe([(s*.082,-.144,-.071),(s*.068,-.23,-.069),(s*.043,-.307,-.079),
              (s*.04,-.357,-.089),(s*.027,-.4,-.102)],.004,marine)
    for j in range(3):
        y=-.357-j*.024
        leg.pipe([(-.042,y,-.093),(0,y-.015,-.106),(.042,y,-.093)],.003,'2158ae')
    leg.loft([(-.264,.091,.1),(-.25,.092,.102),(-.246,.092,.103)],'2165bf',20,1,.011)
    thigh=leg.make()
    shin=Part('Shin'+suffix,(0,-.42,0),thigh)
    shin.loft([(.061,.04,.046),(.015,.074,.077),(-.037,.078,.08),
               (-.108,.081,.089,.01),(-.148,.08,.092,.011),(-.22,.071,.082,.011),
               (-.285,.065,.073,.011),(-.322,.062,.068,.014),(-.363,.059,.064,.008)],blue,28,.91,.025,4,limb(s,blue))
    shin.pipe([(s*.02,0,.077),(s*.022,-.14,.103),(s*.024,-.214,.089),
               (s*.027,-.309,.073)],.006,marine)
    shin.pipe([(s*.033,0,.071),(s*.036,-.14,.098),(s*.038,-.214,.084),
               (s*.039,-.309,.068)],.003,ice)
    shin.loft([(-.287,.071,.082,.01),(-.306,.07,.08,.01),
               (-.357,.069,.078,.008)],marine)
    shin.loft([(-.304,.072,.082,.01),(-.314,.072,.081,.01)],azure)
    shin.loft([(-.354,.063,.069,.004),(-.389,.06,.064),(-.424,.05,.054)],graphite)
    shin.stitch([(s*.012,-.022,.081),(s*.012,-.119,.104),
                 (s*.016,-.18,.101),(s*.021,-.279,.085)],bright,.011)
    shin.pipe([(s*.063,-.035,-.046),(s*.055,-.12,-.064),
               (s*.036,-.201,-.069),(s*.029,-.304,-.064)],.003,azure)
    # Bootie tension zip.
    shin.pipe([(s*.064,-.287,.025),(s*.066,-.316,.017),(s*.066,-.35,.007),
               (s*.06,-.39,.002)],.0045,binding)
    shin.pad((s*.069,-.31,.015),(.007,.018,.012),steel)
    shin.pipe([(s*.075,-.313,.011),(s*.077,-.342,.003),
               (s*.077,-.343,.01),(s*.075,-.313,.02)],.0016,titanium)
    shin.pad((s*.076,-.343,.006),(.004,.016,.012),gold)
    calf=shin.make()
    boot=Part('Boot'+suffix,(0,-.406,0),calf)
    boot.loft([(-.081,.063,.144,-.063),(-.058,.065,.143,-.063),
               (-.019,.065,.136,-.06),(.007,.061,.099,-.022),
               (.045,.061,.08,-.006),(.087,.059,.072)],graphite,28,.56,.009,3)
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
    # Contrasting midsole and worn, two-density trail outsole.
    boot.loft([(-.078,.069,.149,-.063),(-.073,.069,.149,-.063),
               (-.065,.068,.148,-.063)],'cbd5da',24,.55)
    boot.loft([(-.067,.067,.148,-.064),(-.049,.067,.146,-.064),
               (-.036,.065,.144,-.064)],black,24,.55)
    for side in (-1,1):
        boot.pipe([(side*.032,.064,-.058),(side*.046,.028,-.07),
                   (side*.059,-.008,-.092),(side*.057,-.037,-.146)],.006,fabric)
        boot.pipe([(side*.061,.022,-.004),(side*.067,-.011,-.036),
                   (side*.068,-.029,-.064)],.005,edge)
        boot.pipe([(side*.042,.062,.051),(side*.059,.013,.03),
                   (side*.063,-.038,.013)],.008,black)
        boot.seam([(side*.042,.062,.058),(side*.061,.013,.038),
                   (side*.068,-.038,.017)],titanium)
        for i in range(6):
            z=.049-i*.044
            boot.pipe([(side*.051,-.106,z+.004),(side*.032,-.108,z),
                       (side*.018,-.106,z-.007)],.0037,edge if i in (0,5) else fabric,4)
    boot.pad((0,.022,.084),(.014,.054,.006),black)
    boot.pad((0,.027,.089),(.021,.009,.005),ice)
    boot.pipe([(-.014,.042,.078),(-.014,.074,.099),(0,.086,.102),
               (.014,.074,.099),(.014,.042,.078)],.0045,fabric)
    for i in range(5):
        z=-.083-i*.019
        y=.032-.011*i
        for side in (-1,1):
            boot.pipe([(side*.039,y-.01,z),(0,y+.004,z-.008),
                       (-side*.039,y-.019,z-.016)],.003,edge)
    # Reinforced toe rand and a heel counter with a ladder of lace hooks.
    for side in (-1,1):
        boot.pipe([(side*.012,-.027,-.202),(side*.034,-.027,-.198),
                   (side*.047,-.028,-.185),(side*.055,-.029,-.16),
                   (side*.063,-.034,-.122),(side*.067,-.037,-.084)],.0051,black)
        boot.seam([(side*.012,-.021,-.2),(side*.034,-.021,-.195),
                   (side*.047,-.023,-.184),(side*.055,-.025,-.16)],edge,.0015)
        boot.pipe([(side*.059,.044,.041),(side*.052,.034,.054),
                   (side*.034,.027,.071),(side*.007,.023,.079)],.0037,fabric)
        for j in range(4):
            y=.028-j*.011
            z=-.078-j*.02
            boot.ball((side*.039,y,z),(.007,.007,.007),titanium,8)
            boot.pipe([(side*.039,y+.004,z),(side*.041,y,z-.006),
                       (side*.047,y-.006,z-.012)],.003,black)
    for j in range(3):
        z=-.032-j*.044
        boot.pad((0,-.098,z),(.018,.014,.012),graphite)
    boot.make()

# Local contact shadows are baked on individual joint meshes only. Bent arms
# never carry a shadow from a neighbouring part in the original rest pose.
def occlude(mesh):
    vertices=[v.co.copy() for v in mesh.vertices]
    faces=[tuple(p.vertices) for p in mesh.polygons]
    bvh=BVHTree.FromPolygons(vertices,faces)
    attr=mesh.color_attributes['Paint']
    samples=12
    directions=[]
    for j in range(samples):
        angle=j*2.399963
        r=sqrt((j+.5)/samples)
        directions.append(Vector((r*cos(angle),r*sin(angle),sqrt(1-r*r))))
    for v in mesh.vertices:
        n=v.normal
        if n.length_squared<.01: continue
        rot=n.to_track_quat('Z','Y')
        origin=v.co+n*.0005
        c=attr.data[v.index]
        shadow=0
        for d in directions:
            hit=bvh.ray_cast(origin,rot@d,.045)[3]
            if hit is not None: shadow+=1-hit/.045
        c.color=tuple(x*(1-.64*shadow/samples) for x in c.color[:3])+(1,)
for mesh in bpy.data.meshes:
    occlude(mesh)

dest = Path(__file__).resolve().parents[1]/'public'/'pilot-hi.glb'
if '--' in sys.argv:
    dest=Path(sys.argv[-1]).resolve()
dest.parent.mkdir(exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_yup=True,
                         export_animations=False,export_cameras=False,export_lights=False)
print('Pilot GLB',dest,dest.stat().st_size,'bytes')
