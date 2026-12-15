"""Export the Eclipse scene to a compact, seekable WebGL mesh and motion cache.

Run in Blender on Alloy.blend or the original Eclipse.blend. Neither is saved.
"""
import gzip
import json
from pathlib import Path
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
OUT = HERE.parents[1] / 'assets' / 'eclipse.bin'
CONTENT = bytearray()
TO_WEB = np.array(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)),np.float32)


def pack(data, dtype):
    # Offsets are relative to the first byte after the padded JSON header.
    start=len(CONTENT)
    CONTENT.extend(np.ascontiguousarray(data,dtype=dtype).tobytes())
    CONTENT.extend(bytes(-len(CONTENT)%4))
    return start


def attribute(mesh,name):
    a=mesh.attributes.get(name)
    out=np.zeros(len(mesh.vertices),np.float32)
    if a:
        a.data.foreach_get('value',out)
    return out


def coords(collection,field='co',width=3):
    a=np.empty((len(collection),width),np.float32)
    collection.foreach_get(field,a.ravel())
    return a


def finish_fields(m,ix):
    data={}
    if 'Brushed' in m.attributes:
        grain=coords(m.attributes['Brushed'].data,'vector')[ix,:2]
        assert np.max(abs(grain))<256
        data['brush']=pack(np.rint(grain*128),'<i2')
    for name in ('Liner','Tendon'):
        if name in m.attributes:
            data[name.lower()]=pack(np.rint(np.clip(attribute(m,name)[ix],0,1)*255),'u1')
    return data


def cavity_tree(root):
    """Short-range occlusion for recessed details. Do not imprint moving
    shoulders or collapsing paws on the torso during a different pose."""
    points=[]
    faces=[]
    for o in root.children_recursive:
        if o.type!='MESH' or o.hide_render or 'limb_skin' in o or 'Grid' in o.data.attributes:
            continue
        m=o.data
        indices=np.empty((len(m.loop_triangles),3),np.int32)
        m.loop_triangles.foreach_get('vertices',indices.ravel())
        faces.extend((indices+len(points)).tolist())
        points.extend(o.matrix_world@v.co for v in m.vertices)
    return BVHTree.FromPolygons(points,faces,all_triangles=True)


def occlusion(obj,tree):
    """A fixed hemisphere on each vertex plus a one-ring smoothing pass."""
    rays=[]
    for i in range(16):
        h=(i+.5)/16
        r=np.sqrt(1-h*h)
        rays.append(Vector((r*np.cos(2.39996*i),r*np.sin(2.39996*i),h)))
    m=obj.data
    world=obj.matrix_world
    transform=world.to_3x3().inverted().transposed()
    shadow=np.empty(len(m.vertices))
    for i,vert in enumerate(m.vertices):
        n=(transform@vert.normal).normalized()
        origin=world@vert.co+n*.001
        turn=n.to_track_quat('Z','Y')
        amount=0
        for ray in rays:
            dist=tree.ray_cast(origin,turn@ray,.23)[3]
            if dist is not None:
                amount+=ray.z*(1-dist/.23)**2
        shadow[i]=min(1,amount/8)
    edge=np.empty((len(m.edges),2),np.int32)
    m.edges.foreach_get('vertices',edge.ravel())
    src,dst=edge.ravel(),edge[:,::-1].ravel()
    mean=np.bincount(src,weights=shadow[dst],minlength=len(shadow))
    return .61*shadow+.39*mean/np.maximum(1,np.bincount(src,minlength=len(shadow)))


def meshdata(o,tree):
    m=o.data
    v=coords(m.vertices)
    n=coords(m.vertices,'normal')
    tri=np.empty((len(m.loop_triangles),3),np.int32)
    m.loop_triangles.foreach_get('vertices',tri.ravel())
    slots=np.empty(len(tri),np.int32)
    m.loop_triangles.foreach_get('material_index',slots)
    # Split vertices only at material boundaries.
    refs,ids=np.unique((tri+len(v)*slots[:,None]).ravel(),return_inverse=True)
    materials,ix=np.divmod(refs,len(v))
    names=[mat.name for mat in m.materials]
    uv=np.zeros((len(v),2),np.float32)
    if m.uv_layers.active:
        ids_uv=np.empty(len(m.loops),np.int32)
        m.loops.foreach_get('vertex_index',ids_uv)
        uv[ids_uv]=coords(m.uv_layers.active.data,'uv',2)
    mask=attribute(m,'Enamel')
    if o.name=='Ox | Cranium':
        mask[:]=1
    iris=attribute(m,'Iris')
    mask=np.maximum(mask,iris)
    weight=np.zeros(len(v),np.float32)
    if o.name in ('Face mantle','Ox | Cranium') or o.get('carrier'):
        weight[:]=[next((g.weight for g in p.groups if g.group==0),0) for p in m.vertices]
    if o.get('carrier'):
        attrs=np.stack([attribute(m,'Carbon'),weight,attribute(m,'Rim'),attribute(m,'Signal')],axis=1)
    else:
        attrs=np.stack([mask,weight,attribute(m,'Flank'),attribute(m,'Sweep')],axis=1)
    data=dict(count=len(ix),indices=len(ids),pos=pack(np.rint(v[ix]*4096),'<i2'),
              normal=pack(np.rint(n[ix]*127),'i1'),tri=pack(ids,'<u2'),
              uv=pack(np.rint(np.clip(uv[ix],0,1)*65535),'<u2') if m.uv_layers.active else None,
              attr=pack(np.rint(np.clip(attrs[ix],0,1)*255),'u1') if attrs.any() else None,
              slot=pack(materials,'u1') if len(names)>1 else None,materials=names)
    data.update(finish_fields(m,ix))
    if tree:
        data['cavity']=pack(np.rint(occlusion(o,tree)[ix]*255),'u1')
    if m.shape_keys:
        assert len(m.shape_keys.key_blocks)==2
        d=coords(m.shape_keys.key_blocks[1].data)-v
        data['delta']=pack(np.rint(d[ix]*16384),'<i2')
    assert len(ix)<65536 and np.abs(v).max()<8
    return data


def guard_data(obj):
    # Use the same parametric coordinates as Blender's conform modifier. A
    # single limb motion track drives the sleeve, bevels, trim and fasteners.
    mesh=obj.data
    grid=coords(mesh.attributes['Grid'].data,'vector')
    tri=np.empty((len(mesh.loop_triangles),3),np.int32)
    mesh.loop_triangles.foreach_get('vertices',tri.ravel())
    mask=np.stack([attribute(mesh,k) for k in ('Carbon','Rim','Signal')],axis=1)
    assert len(grid)<65536 and np.isfinite(grid).all()
    return dict(count=len(grid),grid=pack(grid,'<f4'),indices=tri.size,tri=pack(tri,'<u2'),
                finish=pack(np.rint(mask*255),'u1'))


def compress_limb(positions):
    # Build an orthonormal basis from the worst remaining pose. Keeping
    # coefficients separate lets the browser seek without decoding other frames.
    avg=positions.mean(axis=0)
    delta=(positions-avg).reshape(len(positions),-1)
    basis=[]
    coefficients=[]
    for _ in range(42):
        error=np.einsum('ij,ij->i',delta,delta)
        if np.max(np.abs(delta))<.002:
            break
        axis=delta[error.argmax()].copy()
        axis/=np.linalg.norm(axis)
        factors=np.einsum('ij,j->i',delta,axis)
        delta-=factors[:,None]*axis
        extent=max(abs(factors))
        basis.append(axis*extent)
        coefficients.append(factors/extent)
    peak=float(np.max(np.abs(delta)))
    print('Limb modes',len(basis),'max residual',round(peak,6),flush=True)
    assert peak<.012 and np.max(np.abs(basis))<8
    return dict(modes=len(basis),mean=pack(np.rint(avg*4096),'<i2'),
                basis=pack(np.rint(np.array(basis)*4096),'<i2'),
                coeff=pack(np.rint(np.array(coefficients).T*32767),'<i2'))


def export(preview):
    scene=bpy.context.scene
    if Path(bpy.data.filepath).name not in ('Eclipse.blend','Alloy.blend'):
        raise ValueError('Open Eclipse.blend or Alloy.blend')
    if not preview:
        import eclipse_endings,eclipse_attacks
        eclipse_endings.build()
        eclipse_attacks.build()
    scene.frame_set(1)
    objects=[]
    legs=[]
    rows=np.arange(0,67,2)
    cols=np.arange(0,48,2)
    samples=(rows[:,None]*48+cols[None,:]).ravel()
    guards={o['carrier']:o for o in scene.objects if o.get('carrier') and 'Grid' in o.data.attributes}
    for token in ('VIRIDIAN','CRIMSON'):
        root=next(o for o in scene.objects if token in o.name and not o.parent)
        tree=cavity_tree(root) if guards else None
        for o in sorted(root.children_recursive,key=lambda v:v.name):
            if o.type!='MESH' or o.hide_render:
                continue
            bull=token=='VIRIDIAN'
            info=dict(name=o.name,bull=bull)
            if o.get('carrier') in guards:
                o.hide_viewport=True
                continue
            if 'limb_skin' in o:
                assert len(o.data.vertices)==3216 and o.modifiers[-1].type=='SUBSURF'
                o.modifiers[-1].show_viewport=False
                info.update(rows=len(rows),cols=len(cols))
                info.update(finish_fields(o.data,samples))
                if o.name in guards:
                    info['guard']=guard_data(guards[o.name])
                legs.append((o,info,[]))
                continue
            info.update(meshdata(o,tree))
            if 'Foot' in o.parent.name:
                info['foot']=o.parent.name
            if o.name in ('Face mantle','Ox | Cranium') or o.get('carrier'):
                info['body']=True
            objects.append((o,info))
    assert len(legs)==8
    camera=[]
    transforms=[]
    keys=[]
    frames=240 if preview else 712
    graph=bpy.context.evaluated_depsgraph_get()
    for f in range(1,frames+1):
        scene.frame_set(f)
        mats=[]
        weights=[]
        for o,info in objects:
            mats.append((TO_WEB@np.asarray(o.matrix_world))[:3])
            if info.get('body'):
                hook=next(m for m in o.modifiers if m.type=='HOOK')
                mats.append((TO_WEB@np.asarray(hook.object.matrix_world@hook.matrix_inverse))[:3])
            if 'delta' in info:
                weights.append(o.data.shape_keys.key_blocks[1].value)
        transforms.append(mats)
        keys.append(weights)
        if f<=240:
            c=scene.camera
            mat=TO_WEB@np.asarray(c.matrix_world)
            camera.append([*mat[:3,3],*mat[:3,2],float(c.data.lens)])
        for o,_,record in legs:
            ev=o.evaluated_get(graph)
            xyz=coords(ev.data.vertices)
            assert len(xyz)==3216
            mat=TO_WEB@np.asarray(ev.matrix_world)
            record.append(xyz[samples]@mat[:3,:3].T+mat[:3,3])
        if f%60==0:
            print('Frame',f,flush=True)
    # Most children share a transform. Coalesce complete tracks losslessly.
    matrices=np.asarray(transforms,dtype='<f4')
    tracks={}
    indices=[]
    for track in matrices.transpose(1,0,2,3):
        indices.append(tracks.setdefault(track.tobytes(),len(tracks)))
    for o,info in objects:
        info['matrix']=indices.pop(0)
        if info.get('body'):
            info['body']=indices.pop(0)
    manifest=dict(frames=frames,objects=[info for _,info in objects],
                  camera=pack(camera,'<f4'),matrix=pack(np.frombuffer(b''.join(tracks),dtype='<f4'),'<f4'),
                  trackCount=len(tracks),keys=pack(keys,'<f4'),keyCount=len(keys[0]),limbs=[])
    for _,info,record in legs:
        info.update(compress_limb(np.asarray(record,dtype=np.float32)))
        manifest['limbs'].append(info)
    header=json.dumps(manifest,separators=(',',':')).encode('utf8')
    header+=b' '*(-len(header)%4)
    target=OUT.with_name('test-eclipse.bin') if preview else OUT
    with gzip.open(target,'wb',compresslevel=6) as out:
        out.write(struct.pack('<I',len(header)))
        out.write(header)
        out.write(CONTENT)
    print(target,len(CONTENT),target.stat().st_size,flush=True)


if __name__=='__main__':
    export('--preview' in sys.argv)
