"""Mirrored pelage UVs and raised strands. Facial features have their own materials."""
from pathlib import Path
from math import exp, sin, pi, cos
from random import Random
from mathutils import Vector
import bpy

def finish(name,img,gain):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    n=m.node_tree.nodes
    link=m.node_tree.links.new
    m.diffuse_color=(.21,.007,.009,1)
    shader=n['Principled BSDF']
    tx=n.new('ShaderNodeTexImage')
    tx.image=img
    tx.extension='EXTEND'
    tx.location=(-840,210)
    bump=n.new('ShaderNodeBump')
    bump.location=(-330,-135)
    bump.inputs['Distance'].default_value=.0027
    bump.inputs['Strength'].default_value=.39
    link(tx.outputs[0],bump.inputs['Height'])
    link(bump.outputs[0],shader.inputs['Normal'])
    shader.inputs['Roughness'].default_value=.515
    shader.inputs['Specular IOR Level'].default_value=.064
    shader.inputs['Sheen Weight'].default_value=.13
    shader.inputs['Sheen Tint'].default_value=(.49,.023,.013,1)
    shader.inputs['Emission Strength'].default_value=.435*gain
    scale=n.new('ShaderNodeVectorMath')
    scale.operation='SCALE'
    scale.location=(-374,344)
    scale.inputs['Scale'].default_value=.64 if name.endswith('crown') else .73
    link(tx.outputs[0],scale.inputs[0])
    link(scale.outputs[0],shader.inputs['Base Color'])
    link(tx.outputs[0],shader.inputs['Emission Color'])
    return m

def coat_uv(x,y,z,kind):
    y=abs(y)
    u=671-649*x+267*y
    v=598-707*z+5*sin(18*y)+2.7*sin(x*31+z*37)
    if kind=='bridge':
        u=531-413*x+205*y
        v=591-364*z-27*(.7-x)
        u=min(382+(v-588)*.233,u)+26*sin(6*y)+4*cos(41*z)+8*sin(37*x+12*z)
    elif kind=='chin':
        u=702-595*x+286*y
        v=1096-345*(z+.73)-.36*max(0,u-359)+9*cos(25*y+16*z)
        u=max(241,u)
    elif kind=='ear':
        u=1001-493*(x+.218)+465*(y-.488)
        v=207-620*(z-.556)
    else:
        if x<.02:
            u-=max(0,u-780)*.46*max(0,min(1,(379-v)/123))
        # Keep the atlas's eye outside the orbital skin, the iris has separate geometry.
        if 387<u<505 and 438<v<516:
            v=449+.21*(v-451) if v<473 else 503+.26*(v-503)
        u=max(227+29*cos(6*x+17*y),u)
        if v>688:
            u=max(u,473+58*exp(-((v-870)/163)**2)+22*cos(x*14+11*z))
        v=max(v,78+305*max(0,(698-u)/476)**1.34+16*sin(15*x+17*y))
    return min(.999,max(.001,u/1254)),1-min(.999,max(.001,v/1254))

def lay(parent,jaw):
    img=bpy.data.images.load(str(Path(__file__).with_name('Grizzly.png')))
    img.pack()
    coats={kind:finish('Grizzly | '+kind,img,gain) for kind,gain in
           [('crown',.94),('bridge',.69),('ear',.65),('chin',.72)]}
    rng=Random(678)
    hairs=[]
    for child in list(parent.children)+list(jaw.children):
        if child.type!='MESH':continue
        name=child.name
        if name.startswith(('Garnet | nasal','Flew','Snarl crease','Buccal flange')):kind='bridge'
        elif name.startswith('Garnet | folded'):kind='ear'
        elif child.parent==jaw and name.startswith('Garnet | mandible'):kind='chin'
        elif name.startswith(('Garnet | temporal','Corrugator','Masseter','Cheek plane','Lower lid','Glower','Scruff')):kind='crown'
        else:continue
        d=child.data
        d.materials.clear()
        d.materials.append(coats[kind])
        uv=d.uv_layers.new(name='Pelage')
        coords=[coat_uv(*v.co,kind) for v in d.vertices]
        uv.data.foreach_set('uv',[a for l in d.loops for a in coords[l.vertex_index]])
        d.update()
        if kind=='ear' or name.startswith(('Garnet | temporal','Scruff','Masseter','Cheek plane','Glower')):
            hairs.append((child,kind))
    for ob,kind in hairs:
        verts,fs,uvs=[],[],[]
        d=ob.data
        for face in d.polygons:
            if len(face.vertices)!=4:continue
            a,b,c,e=[d.vertices[j] for j in face.vertices]
            for _ in range(3):
                u,v=rng.random(),rng.random()
                x=a.co.lerp(b.co,u).lerp(e.co.lerp(c.co,u),v)
                n=face.normal
                if kind=='ear':
                    direction=x-Vector((-.218,.488*(1 if x.y>0 else -1),.556))
                    size=rng.uniform(.009,.045)
                else:
                    if x.x>.41 or x.z<-.44:continue
                    direction=Vector((-1,rng.uniform(-.17,.17),.55*x.z+rng.uniform(-.13,.13)))
                    size=rng.uniform(.023,.087)
                along=direction-n*direction.dot(n)
                tangent=along.normalized()
                span=n.cross(tangent).normalized()*rng.uniform(.0011,.003)
                k=len(verts)
                base=x-n*.002
                end=x+(tangent+n*rng.uniform(.08,.59))*size
                for p in (base-span,base+span,end):
                    verts.append(p)
                    uvs.append(coat_uv(*p,kind))
                fs.append((k,k+1,k+2))
        if fs:
            geo=bpy.data.meshes.new('Fur | '+ob.name)
            geo.from_pydata(verts,[],fs)
            geo.materials.append(coats[kind])
            tex=geo.uv_layers.new(name='Pelage')
            tex.data.foreach_set('uv',[a for pt in uvs for a in pt])
            geo.update()
            o=bpy.data.objects.new(geo.name,geo)
            parent.users_collection[0].objects.link(o)
            o.parent=parent
            o.visible_shadow=False
