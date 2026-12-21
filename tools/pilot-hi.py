"""Blender 4.3+ source pattern for both flight rigs.

Run blender -b -t 2 -P tools/pilot-hi.py for the near model and
blender -b -t 2 -P tools/pilot.py for mobile and distance. Both use the same
cut, pivot hierarchy, baked AO and 4x/m UVs. Game space in metres, Y up,
facing -Z. Optional -- path/to/output.glb overrides the export destination.
"""
import bpy
from math import sin, cos, tau, pi, copysign, exp, sqrt
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path
from functools import lru_cache

COMPACT = globals().get("COMPACT", False)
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
blue, marine, azure, ice = '1c6adc','122f65','40a9fb','dae8ed'
gold, sole = 'ff6c28','0a0f19'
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


def fit(name,p):
    """Tailor the cross sections and their hardware together around fixed pivots."""
    x,y,z=p
    if name in ('Helmet','Visor'):
        return x*.886,y*.927,z*.901
    if name in ('Torso','Container'):
        v=min(1,max(0,(y-.1)/.29))
        return x*(.9+.075*v),y,z*(.922+.038*v)
    if name=='Pelvis':
        return x*.945,y,z*.947
    part=name[:-1]
    side = 1 if name.endswith("R") else -1
    if part=='Upper':
        # Round deltoid, slight anterior rotation of the biceps.
        v=exp(-((y+.13)/.088)**2)
        cap=exp(-((y-.005)/.063)**2)
        return x*(.862+.09*cap)-side*.008*cap,y,z*(.845+.12*cap+.043*v)-.005*v
    if part=='Lower':
        v=exp(-((y+.082)/.078)**2)
        return x*(.825+.059*v)+side*.003*v,y,z*(.856+.016*v)-.0035*v
    if part=='Glove':
        return .825*x,y*1.048,z*.937
    if part=='Thigh':
        # Keep fabric in contact at the crotch. Taper into the knee.
        v=exp(-((y+.084)/.16)**2)
        return x*(.872+.093*v)-side*.003*v,y,z*(.883+.073*v)
    if part=='Shin':
        v=exp(-((y+.13)/.082)**2)
        return x*(.845+.063*v)+side*.005*v,y,z*(.867+.045*v)+.009*v
    if part=='Boot':
        # A narrow instep, asymmetric toe box, medial arch and rockered sole.
        toe=max(0,(-z-.126)/.086)
        heel=max(0,(z-.041)/.045)
        instep=exp(-((z+.022)/.051)**2)
        sole=max(0,min(1,-y/.061))
        return (x*(.912-.146*instep)-side*.008*toe,
                y+.023*toe**2+.006*heel**2+.008*instep*sole,z*.966)
    return p

# Each segment, down to the individual laces, is a single glTF primitive.
class Part:
    def __init__(self, name, origin, parent=None, mat=cloth):
        self.name, self.origin, self.mat, self.parent = name,origin,mat,parent
        self.vertices, self.faces, self.colors, self.tex = [],[],[],[]

    def row(self, pts, color):
        first = len(self.vertices)
        self.vertices.extend(coords(fit(self.name,p)) for p in pts)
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
        if COMPACT:
            # Re-evaluate the same pattern at its measurement stations only.
            n = max(6, round(n*.29)*2) if n>=12 else 6
            refine = 1
        if not self.faces:
            self.form=[]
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
            if not self.faces:
                self.form.append((y,pts))
            rows.append(self.row(pts,colors))
        self.cap(rows[0])
        self.strip(rows)
        self.cap(rows[-1][::-1])

    def contour(self,side,y,a,offset):
        """Sample the actual cloth surface, including the gathers and puckers."""
        a=a if side>0 else pi-a
        for (base,m),(top,n) in zip(self.form,self.form[1:]):
            if top>=y:
                break
        u=(a%tau)*len(m)/tau
        i=int(u)%len(m)
        j=(i+1)%len(m)
        def sample(r):
            return Vector(r[i]).lerp(Vector(r[j]),u-int(u))
        p=sample(m).lerp(sample(n),max(0,min(1,(y-base)/(top-base))))
        return p+Vector((cos(a),0,sin(a)))*offset

    def insert(self,side,stations,col,offset=.0019):
        """Wrap a sewn overlay. Stations run down the garment: (y, angle, half-span)."""
        steps=max(1,round(max(p[2] for p in stations)*(4 if COMPACT else 8)))
        prev=None
        for (h,a,r),(k,b,s) in zip(stations,stations[1:]):
            ys=[h]+[y for y,_ in reversed(self.form) if k<y<h]+[k]
            for y in (ys if prev is None else ys[1:]):
                t=(h-y)/(h-k)
                center=a+t*(b-a)
                radius=r+t*(s-r)
                row=self.row([self.contour(side,y,center+radius*(2*i/steps-1),offset)
                              for i in range(steps+1)],col)
                if prev is not None:
                    for i in range(steps):
                        face=(prev[i],prev[i+1],row[i+1],row[i])
                        if side<0:
                            face=face[::-1]
                        uv=[(i*.018,last_y),((i+1)*.018,last_y),
                            ((i+1)*.018,y),(i*.018,y)]
                        self.face(face,uv if side>0 else uv[::-1])
                prev,last_y=row,y

    def pad(self,c,s,col,r=.25,n=8):
        x,y,z=c
        w,h,d=[v*.5 for v in s]
        if COMPACT:
            if max(s)<.035 or min(s)<.005:
                return
            self.loft([(y-h,w,d,z,x),(y+h,w,d,z,x)],col,8,.38)
            return
        bevel=min(h,w,d)*r
        self.loft([(y+a,w-b,d-b,z,x) for a,b in
                   [(-h,bevel),(-h+bevel,0),(h-bevel,0),(h,bevel)]],
                  col,n,.28)

    def ball(self,c,s,col,n=12):
        x,y,z=c
        w,h,d=s
        if COMPACT and max(s)<.019:
            return
        self.loft([(y+h*sin(a),w*cos(a),d*cos(a),z,x)
                   for a in (-1.51,-1.06,-.59,0,.59,1.06,1.51)],col,n)

    def pipe(self,pts,r,color,n=6):
        if COMPACT:
            if (r if isinstance(r,(float,int)) else max(r))<.0038:
                return
            n=max(4,n//2)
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
        if COMPACT:
            return
        pts=list(map(Vector,pts))
        for p,q in zip(pts,pts[1:]):
            num=max(1,round((q-p).length/pitch))
            for i in range(num):
                self.pipe([p.lerp(q,(i+.1)/num),p.lerp(q,(i+.74)/num)],.00078,col,3)

    def tape(self,pts,width,normal,color,trim=None,thick=.003):
        """Extrude webbing oriented against the specified surface."""
        if COMPACT and isinstance(width,float) and width<.016:
            return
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

# Bias-cut ripstop panels. Rounded double folds grow against the elbow,
# cuff, thigh harness and ankle zip. The crests converge into the seam.
def limb(s,part):
    start,end,shift={
        'shoulder':(-.056,-.263,.05),'sleeve':(-.047,-.203,.23),
        'seat':(-.147,-.373,-.21),'calf':(-.034,-.28,.06)
    }[part]
    def wrap(a,y,j):
        out=cos(a)*s
        back=sin(a)
        t=(y-start)/(end-start)
        seam=.54+.21*sin(t*3.39+shift)+.17*back
        c=blue
        if part=='shoulder':
            if t<-.09+.18*back: c=marine
            elif t<.052+.18*back: c=azure
            elif t<.10+.18*back: c=azure
            elif t>.87: c='154a99'
        if part=='sleeve' and t<.22: c='134494'
        if part=='calf' and t>.69-.27*back: c='124a9b'
        if out>seam: c=marine
        elif out>seam-.15: c='368de2'
        elif out<-.70: c='184ea7'
        pressure=exp(-((y-start)/.052)**2)+exp(-((y-end)/.058)**2)
        phase=138*y+1.8*back+1.4*sin(3*a+8*y)+s*.41
        bias=sin(phase)+.38*cos(phase*2)
        dr=.0042*pressure*bias+.0012*sin(9*a+7*y)-.0021*exp(-((out-seam)/.115)**2)
        return .005*pressure*sin(3*a+26*y),dr,c
    return wrap

def belt(a,y,j):
    # Curve over the seat and let the front rise around the femoral crease.
    return -.018*sin(a)+.012*(1-abs(cos(a))),.0005*sin(a*5),graphite

hip = Part('Pelvis',(0,0,0))
hip.loft([(-.111,.124,.082),(-.079,.165,.12,.006),(-.038,.178,.133,.009),
          (.026,.171,.123,.01),(.09,.159,.106),(.137,.144,.097)],blue,28,.92,.028,4)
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
           (.316,.205,.128,-.002),(.366,.222,.119),(.399,.204,.106),
           (.43,.138,.092),(.46,.082,.082)],blue,32,.934,.024,4)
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

def shell(rings,k):
    """Depth of a superellipse. Position seam allowances on the formed shell."""
    src=list(sections(rings,4))
    def back(x,y,offset=0):
        for a,b in zip(src,src[1:]):
            if b[0]>=y:
                break
        t=max(0,min(1,(y-a[0])/(b[0]-a[0])))
        w,d,z=[(1-t)*p+t*q for p,q in zip(a[1:4],b[1:4])]
        return (x,y,z+d*max(0,1-abs(x/w)**(2/k))**(k/2)+offset)
    return back

# A freefall container has a yielding, rounded tail, flat baseboard and
# a narrowing yoke between the shoulders. Fit the two covers over that form.
pack=Part('Container',(0,0,0),torso)
sack=[(-.071,.061,.023,.123),(-.057,.114,.05,.133),
      (-.023,.148,.071,.142),(.029,.159,.081,.151),(.108,.164,.086,.155),
      (.164,.158,.085,.154),(.241,.151,.081,.149),(.303,.141,.073,.144),
      (.359,.119,.056,.135),(.394,.09,.044,.122),(.41,.045,.027,.108)]
pack.loft(sack,'111927',32,.688,.011,3)
back=shell(sack,.688)
# Folded seams follow the cloth, raised clear of the padding. Subdivide
# diagonal edges so the stitch spacing stays even and the tapes lie flush.
def hem(coords,s,off):
    pts=[]
    for (x,y),(u,v) in zip(coords,coords[1:]):
        count=max(1,round(sqrt((x-u)**2+(y-v)**2)/.023))
        for i in range(count):
            f=i/count
            pts.append(back(s*(x+f*(u-x)),y+f*(v-y),off))
    return pts+[back(s*coords[-1][0],coords[-1][1],off)]

for s in (-1,1):
    # Panel description is the two edges of a flap heading down the back.
    outline=[(.092,.361,.068,.358),(.121,.32,.055,.308),
             (.132,.275,.042,.273),(.14,.223,.027,.235),
             (.145,.172,.012,.192),(.15,.117,.004,.154),
             (.152,.072,.006,.127),(.147,.031,.032,.101),
             (.134,-.008,.077,.061),(.116,-.031,.127,.016)]
    rows=[]
    steps=4 if COMPACT else 10
    for j,(x,y,u,v) in enumerate(outline):
        pts,colors=[],[]
        for i in range(steps+1):
            f=i/steps
            bulge=sin(pi*f)*(.009+.003*sin(8*f+2*j))
            pts.append(back(s*((1-f)*x+f*u),(1-f)*y+f*v,.006+bulge))
            colors.append(shade('253041',.56+.38*sin(pi*f)+.06*sin(17*f+2*j)))
        indices=pack.row(pts,colors)
        if j:
            for i in range(steps):
                face=(rows[-1][i],indices[i],indices[i+1],rows[-1][i+1])
                if s>0: face=face[::-1]
                pack.face(face,[(pack.vertices[k][0],pack.vertices[k][2]) for k in face])
        rows.append(indices)
    outer=[(x,y) for x,y,_,_ in outline]
    inner=[(x,y) for _,_,x,y in outline]
    pack.pipe(hem(outer,s,.007),.0055,black)
    pack.pipe(hem(inner,s,.006),.0043,'090e18')
    pack.stitch(hem([(x+.006,y) for x,y in inner],s,.011),'65758d',.008)
    pack.stitch(hem([(x-.007,y) for x,y in outer],s,.01),edge,.01)
    stripe=hem([(.12,.302),(.109,.243),(.081,.204),(.053,.177)],s,.019)
    pack.pipe(stripe,[.001+.003*sin(pi*i/(len(stripe)-1)) for i in range(len(stripe))],azure)
    # Padded riser covers turn forward over the shoulder.
    pack.loft([(y,w,d,z,s*x) for x,y,z,w,d in [
        (.116,.271,.178,.014,.015),(.117,.304,.181,.027,.029),
        (.123,.357,.147,.032,.044),(.131,.398,.113,.031,.041),
        (.142,.421,.088,.029,.039),(.138,.438,.047,.026,.022),
        (.138,.444,.032,.017,.013)]],graphite,16,.67,.012,2)
    pack.pipe([(s*x,y,z) for x,y,z in [(.115,.285,.2),(.114,.309,.212),
        (.118,.351,.194),(.128,.394,.16),(.133,.42,.128),(.138,.439,.076)]],.0037,black)
    pack.tape(hem([(.146,.03),(.11,.012),(.068,-.001),(0,-.013)],s,.009),
              .016,(0,0,1),black,edge,.004)
    pack.tape(hem([(.115,.086),(.102,.104),(.083,.124)],s,.018),
              .015,(0,0,1),fabric,edge,.003)
    pack.pipe(hem([(.108,.096),(.103,.093),(.089,.111),(.094,.116),
                   (.11,.107),(.108,.096)],s,.024),.002,titanium)
    # Embroidered split wing, visible above the pin flap in chase view.
    pack.tape([back(s*x,y,.008) for x,y in [(.048,.297),(.029,.284),(.011,.258),(.004,.244)]],
              [.002,.012,.015,.011],(0,0,1),ice,None,.003)
    pack.tape([back(s*x,y,.009) for x,y in [(.041,.271),(.025,.256),(.012,.237)]],
              [.002,.009,.008],(0,0,1),azure,None,.002)
# Covered closing pins and a woven extraction handle.
pack.tape(hem([(0,.216),(0,.152),(0,.119),(0,.092)],1,.014),
          .029,(0,0,1),black,fabric,.006)
pack.tape(hem([(0,.149),(0,.122)],1,.021),.011,(0,0,1),gold,None,.002)
pack.pipe([(-.12,-.018,.188),(-.138,-.029,.202),(-.143,-.047,.212),
           (-.131,-.057,.217),(-.096,-.062,.219),(-.081,-.053,.214),
           (-.087,-.03,.205),(-.092,-.018,.195)],.0071,gold,8)
pack.tape([(-.137,-.053,.216),(-.12,-.062,.221),(-.094,-.063,.221)],
          .019,(0,0,1),black,edge,.005)
pack.make()

helm=Part('Helmet',(0,.5,-.013),torso,carbon)
crown=[(-.015,.075,.094,-.012),(.004,.105,.129,-.016),
       (.044,.124,.147,-.017),(.093,.133,.158,-.013),(.156,.134,.156,-.007),
       (.188,.13,.15,-.006),(.228,.111,.131,-.004),(.251,.089,.104),
       (.268,.055,.062),(.277,.012,.014)]
helm.loft(crown,'151d28',44,.975,0,4)
hull=shell(crown,.975)
# Moulded chin bar, flexible gasket and breathable lining.
helm.loft([(-.017,.085,.125,-.035),(-.009,.098,.141,-.035),(.002,.107,.144,-.031)],
          '080d14',24,.9)
helm.loft([(-.008,.095,.137,-.038),(.011,.116,.158,-.042),
           (.035,.124,.168,-.048),(.058,.13,.162,-.047),
           (.076,.131,.149,-.043)],'10151d',32,.81,0,2)
helm.loft([(.019,.018,.004,-.211),(.025,.033,.006,-.215),(.04,.042,.006,-.215),
           (.051,.041,.005,-.211),(.059,.026,.004,-.208)],graphite,16,.67)
for s in (-1,1):
    # Side hinges with concentric lock and knurled latch.
    helm.ball((s*.131,.123,-.028),(.012,.028,.031),graphite,16)
    helm.ball((s*.142,.123,-.028),(.004,.016,.016),black)
    helm.ball((s*.146,.123,-.028),(.002,.008,.008),titanium,10)
    helm.pipe([(s*.148,.119,-.032),(s*.148,.127,-.024)],.0016,black)
    helm.pipe([(s*.139,.117,-.045),(s*.132,.099,-.074),(s*.126,.096,-.114)],
              [.009,.007,.004],black)
    if s>0:
        helm.pad((s*.147,.107,-.033),(.005,.007,.019),gold)
    helm.pipe([(s*.118,.058,-.149),(s*.103,.038,-.18),
               (s*.071,.031,-.2),(s*.039,.034,-.214)],.0028,fabric)
    for j in range(3):
        x=s*(.046+.012*j)
        helm.pipe([(x,.024,-.209+j*.004),(x+s*.009,.044,-.208+j*.004)],
                  .0026,black)
    # Narrow rear exhaust slots and two reflective, swept chevrons.
    for j in range(3):
        vents=[hull(s*x,y+.012*j,.003) for x,y in
               [(.098,.105),(.082,.095),(.062,.089),(.033,.08)]]
        helm.tape(vents,[.003,.007,.006,.001],(s*.45,0,1),black,None,.002)
    for y,col,w in [(.156,ice,.011),(.141,azure,.006)]:
        trace=[hull(s*x,y+dy,.0025) for x,dy in [
            (.122,.039),(.11,.023),(.086,.004),(.056,-.012),(.015,-.02)]]
        helm.tape(trace,[.001,w*.6,w,w,w*.18],(s*.33,0,1),col,None,.0014)
    helm.pipe([hull(s*x,y,.002) for x,y in
               [(.058,.26),(.06,.254),(.054,.242),(.047,.228),(.036,.215)]],
              [.001,.0042,.005,.004,.001],black)
    # Air inlet behind raised rim at the brow.
    helm.pipe([(s*.117,.17,-.122),(s*.108,.19,-.133),(s*.074,.204,-.148),
               (s*.032,.211,-.151),(0,.212,-.153)],.0054,black)
    helm.pipe([(s*.083,.213,-.124),(s*.056,.22,-.134),(s*.019,.219,-.142)],
              [.002,.005,.004],black)
    helm.pipe([(0,.062,-.198),(s*.057,.065,-.193),(s*.097,.073,-.177),
               (s*.124,.093,-.148),(s*.13,.111,-.118)],.0052,graphite)
for j in range(3):
    y=.031+j*.008
    helm.pipe([(-.025,y,-.221),(0,y-.001,-.222),(.025,y,-.221)],.0026,black)
# Faired, low profile helmet camera.
helm.loft([(.266,.033,.042,-.014),(.276,.034,.041,-.014),(.283,.031,.031,-.018),
           (.295,.03,.021,-.025),(.306,.023,.018,-.025)],black,16,.57,0,2)
helm.ball((.009,.292,-.046),(.011,.011,.007),edge)
helm.ball((.009,.292,-.05),(.008,.008,.006),'0e294f')
helm.ball((-.016,.292,-.047),(.002,.002,.002),gold,8)
helmet=helm.make()
visor=Part('Visor',(0,0,0),helmet,lens)

def mirror(a,y,j):
    # Sweep a cool horizon gradient around the wraparound lens.
    col=('102438' if y<.084 else '245979' if y<.128 else
         '387fa0' if y<.152 else '193955' if y<.185 else '101c30')
    return .011*cos(a)**2*(1 if y<.13 else -.7),0,col

visor.loft([(.064,.088,.036,-.163),(.077,.112,.065,-.137),
            (.115,.135,.096,-.11),(.154,.134,.095,-.101),
            (.19,.117,.073,-.105),(.205,.086,.046,-.114)],
           '254561',40,.768,0,4,mirror)
visor.make()

for s, suffix in [(-1,'L'),(1,'R')]:
    arm=Part('Upper'+suffix,(s*.213,.366,0),torso)
    arm.loft([(.071,.022,.032),(.06,.059,.068),(.029,.078,.088),
              (-.01,.085,.092),(-.068,.081,.088),(-.148,.072,.08),
              (-.23,.065,.076),(-.265,.066,.069),(-.305,.061,.066),
              (-.334,.045,.045),(-.346,.023,.028)],blue,28,1,.024,5,limb(s,'shoulder'))
    # Two bias-cut reflective flashes wrap over the deltoid, caught under
    # the lengthwise seam. Follow the actual folds in both LODs.
    arm.insert(s,[(.021,.63,.024),(-.061,.76,.076),(-.151,.77,.044),
                  (-.239,.92,.026),(-.265,1.02,.007)],binding)
    arm.insert(s,[(-.058,.524,.016),(-.08,1.03,.221),(-.091,1.49,.289),
                  (-.108,1.99,.133),(-.121,2.22,.013)],ice,.005 if COMPACT else .0029)
    # The Norwegian flag is embroidered flush on the curved sleeve.
    def badge(y,h,a,r,col,z):
        arm.insert(s,[(y+h,a,r),(y-h,a,r)],col,z)
    badge(-.156,.025,0,.382,binding,.002)
    badge(-.156,.019,0,.332,'ce243c',.0034)
    badge(-.156,.019,-.095,.068,ice,.0046)
    badge(-.156,.006,0,.333,ice,.0049)
    badge(-.156,.019,-.095,.036,marine,.0057)
    badge(-.156,.003,0,.333,marine,.0061)
    arm.stitch([arm.contour(s,y,.85,.0027) for y in
                [.023,-.016,-.052,-.11,-.163,-.189,-.225]],bright,.009)
    arm.loft([(-.292,.066,.071),(-.28,.067,.072),(-.264,.068,.073)],
             '124c9c',22,1,.011)
    upper=arm.make()
    fore=Part('Lower'+suffix,(0,-.302,0),upper)
    fore.loft([(.042,.038,.05),(.006,.062,.067),(-.039,.066,.069),
               (-.072,.065,.066),(-.116,.058,.063),(-.184,.051,.056),
               (-.226,.046,.049),(-.261,.041,.043)],blue,24,1,.026,5,limb(s,'sleeve'))
    fore.loft([(-.207,.051,.054),(-.225,.051,.054),(-.265,.043,.047)],marine)
    fore.loft([(-.22,.051,.055),(-.23,.051,.056)],azure)
    fore.ball((0,.004,.047),(.046,.059,.026),marine)
    fore.insert(s,[(.012,.72,.018),(-.031,.73,.082),
                   (-.116,.87,.114),(-.198,1.14,.034)],azure)
    fore.loft([(-.24,.047,.051),(-.271,.046,.05),(-.277,.04,.046)],graphite)
    fore.pad((s*.042,-.256,-.004),(.017,.029,.052),edge)
    fore.pad((s*.052,-.256,-.004),(.006,.019,.039),black)
    fore.insert(s,[(-.052,1.06,.013),(-.111,1.24,.093),
                   (-.151,1.36,.056),(-.19,1.46,.009)],ice)
    fore.stitch([fore.contour(s,y,1.53,.0017) for y in
                 [-.055,-.081,-.115,-.159,-.193]],bright,.01)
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
    # A shaped leather palm and accordion gusset wrap the wrist.
    hand.loft([(.014,.037,.038),(-.012,.033,.039),(-.036,.034,.046,-.004),
               (-.06,.032,.05,-.002),(-.084,.029,.046),(-.096,.024,.043),
               (-.104,.012,.035)],'151e2c',20,.872,.022,3)
    hand.loft([(-.039,.037,.048),(-.033,.038,.049),
               (-.02,.04,.047),(-.009,.037,.044)],graphite,16,.78)
    hand.tape([(s*.032,-.028,-.027),(s*.041,-.029,-.008),
               (s*.04,-.026,.015),(s*.031,-.022,.037)],
              .014,(s,0,0),black,edge,.003)
    for i in range(4):
        z=(i-1.5)*.022
        dy=(.004,0,.007,.019)[i]
        hand.ball((s*.025,-.084,z),(.011,.015,.011),fabric,10)
        hand.pipe([(s*.014,-.084,z),(s*.014,-.1,z),(s*.009,dy-.12,z),
                   (-s*.004,dy-.14,z),(-s*.015,dy-.15,z),(-s*.03,dy-.153,z),
                   (-s*.04,dy-.147,z),(-s*.045,dy-.141,z)],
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
        dy=(.004,0,.007,.019)[i]
        hand.ball((s*.019,dy-.114,z),(.004,.009,.008),edge,8)
        hand.ball((-s*.044,dy-.142,z),(.009,.009,.009),black,8)
        hand.pipe([(s*.017,-.09,z-.008),(s*.024,-.09,z),
                   (s*.017,-.09,z+.008)],.0014,titanium,4)
    hand.tape([(s*.036,-.04,-.023),(s*.039,-.046,-.006),
               (s*.038,-.044,.015),(s*.032,-.04,.029)],
              [.003,.01,.009,.002],(s,0,0),azure,None,.002)
    hand.pipe([(-s*.033,-.038,.023),(-s*.036,-.066,.036),
               (-s*.029,-.09,.032)],.0025,edge)
    hand.ball((-s*.043,-.096,-.017),(.008,.009,.009),graphite,8)
    hand.make()
    leg=Part('Thigh'+suffix,(s*.096,-.026,0),pelvis)
    leg.loft([(.083,.048,.061),(.04,.082,.107),(-.009,.097,.125,.008),
              (-.067,.099,.13,.003),(-.11,.101,.119),(-.181,.096,.11),
              (-.247,.088,.098),(-.302,.084,.091),(-.361,.077,.083),(-.411,.077,.079),
              (-.452,.065,.066),(-.466,.041,.044)],blue,28,.96,.026,5,limb(s,'seat'))
    # Tensioned leg loops follow the hip crease. Sparse reflective trim
    # converges down the hamstring and into the back of the knee.
    leg.loft([(-.129,.103,.126),(-.124,.108,.13),
              (-.086,.109,.133),(-.08,.105,.132)],graphite,24,.98,0,2,belt)
    leg.pad((s*.101,-.105,.006),(.02,.046,.065),edge)
    leg.pad((s*.112,-.105,.006),(.014,.031,.048),black)
    leg.insert(s,[(-.124,.76,.124),(-.17,.81,.122),(-.23,.96,.116),
                  (-.288,1.08,.098),(-.332,1.255,.061),(-.381,1.47,.018)],marine)
    leg.insert(s,[(-.128,.925,.01),(-.191,1.044,.036),(-.259,1.189,.029),
                  (-.298,1.23,.024),(-.341,1.372,.021),(-.389,1.506,.008)],azure)
    # Layered knee protection follows the patella.
    leg.insert(s,[(-.28,-1.54,.083),(-.326,-1.58,.719),
                  (-.378,-1.58,1.02),(-.412,-1.57,.95),
                  (-.438,-1.57,.754),(-.449,-1.57,.22)],'163971',.0035)
    leg.tape([(s*.107,-.105,.025),(s*.106,-.094,.049),(s*.091,-.071,.091),
              (s*.079,-.036,.108),(s*.064,.001,.12),(s*.057,.018,.113),(s*.052,.036,.084)],.032,(s,.0,1),graphite,edge)
    leg.pad((s*.12,-.106,.007),(.006,.022,.026),titanium)
    leg.pad((s*.124,-.106,.007),(.004,.011,.016),graphite)
    leg.stitch([leg.contour(s,y,a,.0025) for y,a in [(-.137,1.05),(-.186,1.15),
                (-.215,1.25),(-.284,1.33),(-.315,1.39)]],bright,.011)
    for j in range(3):
        y=-.351-j*.024
        leg.insert(s,[(y,-1.57,.51),(y-.004,-1.57,.556),
                      (y-.007,-1.57,.49)],'215091',.0046)
    thigh=leg.make()
    shin=Part('Shin'+suffix,(0,-.42,0),thigh)
    shin.loft([(.061,.04,.046),(.015,.074,.077),(-.037,.078,.08),
               (-.108,.081,.089,.01),(-.148,.08,.092,.011),(-.22,.071,.082,.011),
               (-.285,.065,.073,.011),(-.322,.062,.068,.014),(-.363,.059,.064,.008)],blue,28,.977,.023,5,limb(s,'calf'))
    shin.insert(s,[(.013,1.497,.018),(-.032,1.34,.065),
                   (-.079,1.17,.123),(-.132,1.019,.151),(-.207,.854,.169),
                   (-.259,.935,.125),(-.294,1.032,.031)],marine)
    shin.insert(s,[(-.034,1.451,.014),(-.112,1.294,.043),
                   (-.145,1.217,.038),(-.198,1.083,.029),(-.26,1.077,.008)],azure)
    shin.loft([(-.287,.071,.082,.01),(-.306,.07,.08,.01),
               (-.357,.069,.078,.008)],marine)
    shin.loft([(-.304,.072,.082,.01),(-.314,.072,.081,.01)],azure)
    shin.loft([(-.354,.063,.069,.004),(-.389,.06,.064),(-.424,.05,.054)],graphite)
    shin.stitch([shin.contour(s,y,a,.0027) for y,a in
                 [(-.045,1.49),(-.119,1.39),(-.169,1.261),(-.265,1.157)]],bright,.011)
    shin.insert(s,[(-.039,-.554,.021),(-.133,-.764,.051),
                   (-.214,-.981,.073),(-.293,-1.06,.017)],azure)
    # Bootie tension zip.
    shin.pipe([(s*.064,-.287,.025),(s*.066,-.316,.017),(s*.066,-.35,.007),
               (s*.06,-.39,.002)],.0045,binding)
    shin.pad((s*.069,-.31,.015),(.007,.018,.012),steel)
    shin.pipe([(s*.075,-.313,.011),(s*.077,-.342,.003),
               (s*.077,-.343,.01),(s*.075,-.313,.02)],.0016,titanium)
    shin.pad((s*.076,-.343,.006),(.004,.016,.012),gold)
    calf=shin.make()
    boot=Part('Boot'+suffix,(0,-.406,0),calf)
    # Gusseted approach shoe, compressed heel, vulcanised toe and a
    # split-compound tread. The rocker and arch are applied in fit().
    boot.loft([(-.078,.064,.144,-.064),(-.061,.068,.145,-.065),
               (-.039,.065,.142,-.064),(-.024,.064,.135,-.059),
               (-.012,.062,.119,-.046),(.006,.061,.097,-.024),
               (.027,.06,.083,-.012),(.046,.061,.076,-.005),
               (.074,.06,.073),(.087,.058,.067)],graphite,28,.742,.018,3)
    boot.loft([(-.101,.06,.14,-.063),(-.093,.068,.148,-.063),
               (-.077,.068,.149,-.063),(-.068,.069,.148,-.063)],sole,28,.702)
    boot.loft([(-.078,.07,.149,-.063),(-.074,.07,.15,-.063),
               (-.063,.069,.149,-.063)],'acbacb',28,.716)
    boot.loft([(-.063,.069,.149,-.063),(-.053,.069,.148,-.063),
               (-.038,.067,.146,-.063),(-.027,.064,.144,-.063)],black,28,.728)
    boot.loft([(.056,.062,.077),(.073,.066,.077),(.089,.063,.074),
               (.094,.055,.069)],black,18,.77,.014,2)
    for side in (-1,1):
        for i in range(8):
            z=.048-i*.033
            x=.026 if i in (0,7) else .037
            boot.tape([(side*(x+.014),-.098,z-.004),
                       (side*(x-.005),-.102,z+.004),(side*(x-.02),-.102,z-.004)],
                      [.015,.019,.014],(0,-1,0),fabric if i in (0,7) else graphite,None,.008)
        boot.tape([(side*.036,.064,-.062),(side*.055,.016,-.06),
                   (side*.061,-.007,-.087),(side*.058,-.034,-.139)],
                  [.023,.019,.017,.007],(side,.2,.1),fabric,edge,.003)
        boot.tape([(side*.031,.061,.062),(side*.054,.019,.049),
                   (side*.062,-.008,.029),(side*.063,-.036,.001)],
                  [.009,.022,.028,.035],(side,0,.4),black,fabric,.003)
        boot.tape([(side*.063,.022,.003),(side*.064,.002,-.02),
                   (side*.064,-.017,-.032),(side*.066,-.039,-.057)],
                  [.002,.009,.009,.002],(side,0,0),azure,None,.002)
        boot.pipe([(side*.036,.061,.055),(side*.059,.013,.038),
                   (side*.067,-.038,.011)],.0024,edge)
        boot.pipe([(side*.007,-.026,-.207),(side*.023,-.026,-.195),
                   (side*.039,-.028,-.18),(side*.055,-.029,-.153),
                   (side*.063,-.034,-.122),(side*.067,-.037,-.084)],.004,black)
        boot.seam([(side*.006,-.022,-.199),(side*.02,-.02,-.194),
                   (side*.037,-.02,-.179),(side*.055,-.025,-.153)],edge,.0017)
        for j in range(5):
            y=.037-j*.013
            z=-.076-j*.019
            x=side*(.034+.001*j)
            boot.ball((x,y-.006,z),(.006,.006,.007),titanium,8)
            boot.pipe([(x,y-.006,z),(x*.56,y+.004,z-.003),
                       (0,y+.005,z-.008),(-x*.56,y-.004,z-.014),
                       (-x,y-.019,z-.019)],.0026,'8b99aa',6)
    boot.tape([(0,.054,.078),(0,.076,.092),(0,.085,.084),(0,.077,.071)],
              .024,(0,0,1),fabric,edge,.004)
    boot.tape([(0,-.039,.084),(0,.007,.079),(0,.054,.078)],
              .026,(0,0,1),black,fabric,.004)
    boot.pad((0,.02,.084),(.024,.009,.005),ice)
    boot.pad((0,-.101,-.038),(.02,.009,.027),gold)
    for j in range(4):
        z=-.073-j*.031
        boot.pad((0,-.102,z),(.013,.014,.016),graphite)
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

dest = Path(__file__).resolve().parents[1]/'public'/('pilot.glb' if COMPACT else 'pilot-hi.glb')
if '--' in sys.argv:
    dest=Path(sys.argv[-1]).resolve()
dest.parent.mkdir(exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_yup=True,
                         export_animations=False,export_cameras=False,export_lights=False)
print('Pilot GLB',dest,dest.stat().st_size,'bytes')
