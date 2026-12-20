"""Procedural granite / joint relief map. Run blender -b -t 2 -P tools/stone.py.
No source photographs. The tile wraps in both axes. Blender writes a
greyscale material with local cavity shadows and directional relief.
"""
import bpy
import numpy as np
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
size = 1024
rng = np.random.default_rng(8761)
y, x = np.mgrid[:size,:size].astype('f')/size
def samples(x,y,table):
    n=table.shape[0]
    x=x*n
    y=y*n
    i=np.floor(x).astype('i')
    j=np.floor(y).astype('i')
    u=(x-i).astype('f')
    v=(y-j).astype('f')
    u=u*u*(3-2*u)
    v=v*v*(3-2*v)
    return ((1-v)*((1-u)*table[j%n,i%n]+u*table[j%n,(i+1)%n])
            +v*((1-u)*table[(j+1)%n,i%n]+u*table[(j+1)%n,(i+1)%n]))
def fractal(x,y,start=4,rough=.57):
    height=0
    weight=1.
    while start<=768:
        height+=weight*samples(x,y,rng.standard_normal((start,start),dtype='f'))
        weight*=rough
        start*=2
        x,y=-y,x
    return height
def joints(u,v,scale):
    a=u*scale
    b=v*scale
    ix=np.floor(a).astype('i')
    iy=np.floor(b).astype('i')
    sites=rng.random((scale,scale,3),dtype='f')
    nearest,second,stone=100.,100.,0.
    for i in range(-1,2):
        for j in range(-1,2):
            s=sites[(iy+j)%scale,(ix+i)%scale]
            d=(a-ix-i-s[:,:,0])**2+(b-iy-j-s[:,:,1])**2
            stone=np.where(d<nearest,s[:,:,2],stone)
            second=np.minimum(second,np.maximum(nearest,d))
            nearest=np.minimum(nearest,d)
    edge=np.sqrt(second)-np.sqrt(nearest)
    return (stone-.5)*np.clip(edge*10,0,1)-.94*np.exp(-edge*27)-.54*np.exp(-edge*5)
u=x+fractal(x,y,6)*.014
v=y+fractal(x,y,9)*.007
h=fractal(u,v,3,.62)*.38
h+=joints(u,v+u,6)*.66+joints(u+v,v,17)*.32+joints(u,v,50)*.13
h+=np.abs(fractal(u*2,v,11,.6))*.122
h+=fractal(x*3+y,y,14,.61)*.091
h+=fractal(x,y,98,.73)*.024
h+=.012*rng.standard_normal(h.shape,dtype='f')
ridge=fractal(u*2,v,9,.57)
val=.55+.074*h+.046*ridge
for k,amount in [(1,.081),(3,.066),(7,.071),(14,.055),(27,.043),(54,.044)]:
    l=np.roll(h, k, axis=1)
    r=np.roll(h,-k, axis=1)
    a=np.roll(h,-k, axis=0)
    b=np.roll(h, k, axis=0)
    slope=(-l+r-a+b)/(k**.62*.18)
    val+=amount*(np.tanh(slope)+np.tanh((4*h-l-r-a-b)/(.15*k**.58))*.49)
val-=.20*np.exp(-np.abs(ridge-.28)*38.)
val+=.14*np.exp(-np.abs(fractal(u,v,4)-.07)*24.)
val=np.clip(val,0,1)
tile=bpy.data.images.new("Granite",width=size,height=size,alpha=False,float_buffer=True)
tile.colorspace_settings.name='Non-Color'
data=np.ones((size,size,4),dtype='f')
data[:,:,:3]=val[:,:,None]
tile.pixels.foreach_set(data.reshape(-1))
scene=bpy.context.scene
scene.render.image_settings.file_format='JPEG'
scene.render.image_settings.color_mode='BW'
scene.render.image_settings.quality=92
scene.view_settings.view_transform='Raw'
tile.save_render(str(Path(__file__).resolve().parents[1]/"public"/"granite.jpg"),scene=scene)
