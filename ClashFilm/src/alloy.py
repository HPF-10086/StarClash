"""Build fitted armor on an unmodified Eclipse rig. Run with Blender 4.5."""
from pathlib import Path
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'Alloy'
sys.path.insert(0, str(HERE))


def array(items, prop, width=3):
    a = np.empty((len(items), width), np.float32)
    items.foreach_get(prop, a.ravel())
    return a


def field(mesh, name, values, kind='FLOAT'):
    attr = mesh.attributes.get(name) or mesh.attributes.new(name, kind, 'POINT')
    prop = 'vector' if kind == 'FLOAT_VECTOR' else 'value'
    attr.data.foreach_set(prop, np.ascontiguousarray(values, np.float32).ravel())


def smooth(x):
    t = np.clip(x, 0, 1)
    return t*t*(3-2*t)


def ramps(tree, source, color, x, y):
    node = tree.nodes.new('ShaderNodeValToRGB')
    node.location = x,y
    tree.links.new(source, node.inputs[0])
    ramp = node.color_ramp
    ramp.elements[0].color = (*color[0],1)
    ramp.elements[1].color = (*color[-1],1)
    return node.outputs[0]


def brushed(tree, bsdf, rough, depth):
    # Surface-locked coordinates. A long fine grain breaks up the clearcoat,
    # while a second scale gives highlights broad, uneven shoulders.
    def add(name, x, y):
        node = tree.nodes.new('ShaderNode'+name)
        node.location = x,y
        return node
    wire = tree.links.new
    axis = add('Attribute',-1160,-1920)
    axis.attribute_name = 'Brushed'
    hair = add('TexNoise',-915,-1920)
    hair.inputs['Scale'].default_value = 7.1
    hair.inputs['Detail'].default_value = 2.5
    hair.inputs['Roughness'].default_value = .61
    wire(axis.outputs['Vector'], hair.inputs['Vector'])
    scratches = ramps(tree,hair.outputs[0],[(.04,)*3,(.95,)*3],-693,-1930)
    scratches.node.color_ramp.elements[0].position = .255
    scratches.node.color_ramp.elements[1].position = .64
    polish = add('MapRange',-408,-1920)
    polish.inputs['To Min'].default_value = rough+.085
    polish.inputs['To Max'].default_value = rough-.035
    wire(scratches,polish.inputs[0])
    wire(polish.outputs[0],bsdf.inputs['Roughness'])
    bump = add('Bump',-108,-1880)
    bump.inputs['Strength'].default_value = .32
    bump.inputs['Distance'].default_value = depth
    wire(scratches,bump.inputs['Height'])
    if bsdf.inputs['Normal'].is_linked:
        wire(bsdf.inputs['Normal'].links[0].from_socket,bump.inputs['Normal'])
    wire(bump.outputs[0],bsdf.inputs['Normal'])


def material(bull):
    mat = bpy.data.materials.new('Alloy | '+('Malachite' if bull else 'Cinnabar'))
    mat.use_nodes = True
    tree = mat.node_tree
    wire = tree.links.new
    p = tree.nodes.get('Principled BSDF')
    p.location = 450,0
    tree.nodes.get('Material Output').location = 800,0
    p.inputs['Metallic'].default_value = .84
    p.inputs['Coat Weight'].default_value = .52
    p.inputs['Coat Roughness'].default_value = .144
    color = (.003,.219,.039) if bull else (.338,.006,.012)
    mat.diffuse_color = (*color,1)
    def attr(name, y):
        node = tree.nodes.new('ShaderNodeAttribute')
        node.attribute_name = name
        node.location = -880,y
        return node.outputs['Fac']
    def mix(source, first, last, x, y):
        m = tree.nodes.new('ShaderNodeMixRGB')
        m.location = x,y
        wire(source,m.inputs[0])
        if isinstance(first,tuple):
            m.inputs[1].default_value = (*first,1)
        else:
            wire(first,m.inputs[1])
        m.inputs[2].default_value = (*last,1)
        return m.outputs[0]
    base = mix(attr('Carbon',240),color,(.005,.008,.016),-556,230)
    edge = mix(attr('Rim',-30),base,(.31,.36,.45),-330,180)
    wire(edge,p.inputs['Base Color'])
    glow = attr('Signal',-358)
    p.inputs['Emission Color'].default_value = (.06,1,.24,1) if bull else (1,.025,.009,1)
    intensity = tree.nodes.new('ShaderNodeMath')
    intensity.operation = 'MULTIPLY'
    intensity.location = -120,-330
    intensity.inputs[1].default_value = 4.8
    wire(glow,intensity.inputs[0])
    wire(intensity.outputs[0],p.inputs['Emission Strength'])
    brushed(tree,p,.203,.00042)
    return mat


def undercoat(skin, liner, grain):
    mesh = skin.data
    field(mesh,'Liner',liner)
    if 'Brushed' not in mesh.attributes:
        field(mesh,'Brushed',grain,'FLOAT_VECTOR')
    mat = mesh.materials[0]
    if mat.get('alloy'):
        return
    mat['alloy'] = True
    tree = mat.node_tree
    wire = tree.links.new
    bsdf = tree.nodes.get('Principled BSDF')
    attr = tree.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'Liner'
    attr.location = -630,-1420
    mix = tree.nodes.new('ShaderNodeMixRGB')
    mix.location = 352,-1410
    mix.inputs[2].default_value = (.002,.004,.009,1)
    wire(bsdf.inputs['Base Color'].links[0].from_socket,mix.inputs[1])
    wire(attr.outputs['Fac'],mix.inputs[0])
    wire(mix.outputs[0],bsdf.inputs['Base Color'])
    if 'limb_skin' in skin or skin.name=='Ox | Cranium':
        brushed(tree,bsdf,.289,.00048)
    # Reduce specular wash in the recessed graphite even under a strip light.
    rough = tree.nodes.new('ShaderNodeMixRGB')
    rough.location = 610,-1560
    rough.inputs[2].default_value = (.46,.46,.46,1)
    wire(attr.outputs['Fac'],rough.inputs[0])
    wire(bsdf.inputs['Roughness'].links[0].from_socket,rough.inputs[1])
    wire(rough.outputs[0],bsdf.inputs['Roughness'])
    coat = tree.nodes.new('ShaderNodeMixRGB')
    coat.location = 835,-1470
    coat.inputs[2].default_value = (.08,.08,.08,1)
    wire(attr.outputs['Fac'],coat.inputs[0])
    if bsdf.inputs['Coat Weight'].is_linked:
        wire(bsdf.inputs['Coat Weight'].links[0].from_socket,coat.inputs[1])
    else:
        coat.inputs[1].default_value = (.54,.54,.54,1)
    wire(coat.outputs[0],bsdf.inputs['Coat Weight'])


def follower():
    """Interpolate the evaluated skin grid after the hooks and joint smoothers.
    The eight guards reference the same node group, each with its own source.
    """
    g = bpy.data.node_groups.new('Alloy | Conform to flexion','GeometryNodeTree')
    g.interface.new_socket(name='Geometry',in_out='INPUT',socket_type='NodeSocketGeometry')
    socket = g.interface.new_socket(name='Skin',in_out='INPUT',socket_type='NodeSocketObject')
    g.interface.new_socket(name='Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry')
    def node(kind,x,y):
        n = g.nodes.new(kind)
        n.location = x,y
        return n
    link = g.links.new
    src = node('NodeGroupInput',-1300,630)
    dst = node('NodeGroupOutput',1900,630)
    info = node('GeometryNodeObjectInfo',-1070,440)
    link(src.outputs['Skin'],info.inputs['Object'])
    def read(name,x,y):
        a = node('GeometryNodeInputNamedAttribute',x,y)
        a.data_type = 'FLOAT'
        a.inputs['Name'].default_value = name
        return a.outputs['Attribute']
    def scale(value, factor, x, y):
        n = node('ShaderNodeVectorMath',x,y)
        n.operation = 'SCALE'
        link(value,n.inputs[0])
        link(factor,n.inputs['Scale'])
        return n.outputs[0]
    def add(a,b,x,y):
        n = node('ShaderNodeVectorMath',x,y)
        n.operation = 'ADD'
        link(a,n.inputs[0])
        link(b,n.inputs[1])
        return n.outputs[0]
    def interp(kind,start):
        field = node(kind,-1070,start).outputs[0]
        total = None
        for j in range(4):
            y = start-310*j
            s = node('GeometryNodeSampleIndex',-422,y)
            s.data_type = 'FLOAT_VECTOR'
            link(info.outputs['Geometry'],s.inputs['Geometry'])
            link(field,s.inputs['Value'])
            link(read('Index'+str(j),-735,y),s.inputs['Index'])
            term = scale(s.outputs['Value'],read('Weight'+str(j),-207,y),16,y)
            total = add(total,term,150+j*178,y) if total else term
        return total
    pos = interp('GeometryNodeInputPosition',260)
    normal = interp('GeometryNodeInputNormal',-1060)
    offset = scale(normal,read('Gauge',753,-2130),950,-1630)
    place = node('GeometryNodeSetPosition',1590,620)
    link(src.outputs['Geometry'],place.inputs['Geometry'])
    link(add(pos,offset,1280,268),place.inputs['Position'])
    link(place.outputs['Geometry'],dst.inputs['Geometry'])
    return g,socket.identifier


class Shell:
    """Bevelled skins in ring coordinates. x follows the spine or long bone."""
    def __init__(self, skin, cols, mat):
        self.skin, self.cols, self.mat = skin, cols, mat
        self.patches = []
        self.normals = array(skin.data.vertices,'normal')
        self.origin = array(skin.data.vertices,'co')

    def plate(self, map_uv, size, *, h=.044, dark=.04, lip=.36, stripe=0, fine=False):
        def axis(n):
            if fine:
                return np.linspace(0,1,n+1)
            return np.r_[0,.014,.038,np.linspace(.073,.927,n+1),.962,.986,1]
        u,v = np.meshgrid(axis(size[0]),axis(size[1]))
        # Inset corners without cutting across the shared dorsal silhouette.
        du = .037*(1-smooth(np.minimum(v,1-v)/.12))
        dv = .035*(1-smooth(np.minimum(u,1-u)/.10))
        x,y = map_uv(du+u*(1-2*du),dv+v*(1-2*dv))
        grid = np.arange(u.size).reshape(u.shape)
        quads = np.stack([grid[:-1,:-1],grid[:-1,1:],grid[1:,1:],grid[1:,:-1]],axis=-1)
        d = np.minimum.reduce([v,1-v,u,1-u])
        carbon = dark+(1-dark)*(1-smooth(d/.033))
        rim = lip*np.exp(-((d-.034)/.018)**2)
        t = smooth(d/.062)
        signal = stripe*t
        depth = -.009+(h*.67+.009)*smooth(d/.029)+h*.33*t
        depth += h*.23*np.sin(np.pi*u)*np.sin(np.pi*v)
        if fine:
            depth = h+.008*t
            carbon[:] = dark
            rim[:] = lip
        self.patches.append((np.stack([x,y,depth,carbon,rim,signal],axis=-1).reshape(-1,6),
                             quads.reshape(-1,4)))

    def socket(self, anchor, span, depth):
        """Recessed six-sided bolt inside a polished washer."""
        r,c = anchor
        a,t = np.meshgrid(np.linspace(0,2*np.pi,13),[1,.88,.72,.53,.41,.01])
        def rings(x):
            return np.repeat(np.asarray(x)[:,None],13,axis=1)
        table = np.arange(a.size).reshape(a.shape)
        quads = np.stack([table[:-1,:-1],table[:-1,1:],table[1:,1:],table[1:,:-1]],axis=-1)
        z = depth+rings([-.013,.002,.005,.005,.000,.000])
        face = [r+span[0]*t*np.sin(a),c+span[1]*t*np.cos(a),z,
                rings([1,1,.81,.77,1,1]),rings([0,.04,.61,.24,0,0]),a*0]
        self.patches.append((np.stack(face,axis=-1).reshape(-1,6),quads.reshape(-1,4)))

    def build(self, nodes=None):
        skin = self.skin
        points = np.concatenate([p for p,_ in self.patches])
        row,col,height,carbon,rim,signal = points.T
        assert row.min()>=0 and row.max()<len(self.origin)/self.cols-1
        r = np.floor(row).astype(int)
        c = np.floor(col).astype(int)
        a,b = row-r,col-c
        ids = r[:,None]*self.cols + np.column_stack([c,c+1,c,c+1])%self.cols
        ids[:,2:] += self.cols
        w = np.column_stack([(1-a)*(1-b),(1-a)*b,a*(1-b),a*b])
        def interp(values):
            return np.einsum('ij,ijk->ik',w,values[ids])
        normals = interp(self.normals)
        pts = interp(self.origin)+normals*height[:,None]
        quads = []
        base = 0
        for patch,q in self.patches:
            quad = q+base
            p1,p2,p3,p4 = pts[quad].transpose(1,0,2)
            facing = np.sum(np.cross(p3-p1,p4-p2)*normals[quad[:,0]])
            quads.append(quad if facing>0 else quad[:,::-1])
            base += len(patch)
        name = 'Alloy • '+skin.name
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(pts.tolist(),[],np.concatenate(quads).tolist())
        mesh.materials.append(self.mat)
        mesh.polygons.foreach_set('use_smooth',np.ones(len(mesh.polygons),bool))
        mesh.update()
        obj = bpy.data.objects.new(name,mesh)
        skin.users_collection[0].objects.link(obj)
        obj.parent = skin.parent
        obj.matrix_basis = skin.matrix_basis.copy()
        obj['carrier'] = skin.name
        obj['panels'] = len(self.patches)
        for key,values in [('Carbon',carbon),('Rim',rim),('Signal',signal)]:
            field(mesh,key,values)
        field(mesh,'Brushed',np.column_stack([row*.22,col*1.43+.94*np.sin(row*.146),np.zeros_like(col)]),'FLOAT_VECTOR')
        if nodes:
            field(mesh,'Grid',points[:,:3],'FLOAT_VECTOR')
            for i in range(4):
                field(mesh,'Index'+str(i),ids[:,i])
                field(mesh,'Weight'+str(i),w[:,i])
            field(mesh,'Gauge',height)
            mod = obj.modifiers.new('Floating joint plates','NODES')
            mod.node_group = nodes[0]
            mod[nodes[1]] = skin
        else:
            hook = skin.modifiers[0]
            weight = np.array([next((g.weight for g in v.groups if g.group==0),0)
                               for v in skin.data.vertices])
            wt = np.rint(np.sum(weight[ids]*w,axis=1)*1024).astype(int)
            group = obj.vertex_groups.new(name='Withers')
            for k in np.unique(wt):
                group.add(np.flatnonzero(wt==k).tolist(),k/1024,'REPLACE')
            bond = obj.modifiers.new('Articulated collar','HOOK')
            bond.object = hook.object
            bond.matrix_inverse = hook.matrix_inverse
            bond.vertex_group = group.name
            bond.falloff_type = 'NONE'
        print(name,len(self.patches),len(pts),flush=True)


def body(skin, bull, mat):
    cols = 64 if bull else 154
    shell = Shell(skin,cols,mat)
    start,step = (76,8) if bull else (164,7)
    def uv(x,theta):
        # Turn around the dorsal ridge, in degrees.
        if bull:
            return start+x*step,16-theta*64/360
        return start+x*step,np.sign(theta)*np.interp(abs(theta),
               [0,20,38,57,74,90,109,127,143,156,168,180], np.arange(0,78,7))
    row,col = np.divmod(np.arange(len(skin.data.vertices)),cols)
    angle = abs((col/cols-(.25 if bull else 0)+.5)%1-.5)*360
    x = (row-start)/step
    liner = smooth((x+2.7)/1.7)*smooth((8.6-x)/1.5)
    liner *= .72+.276*smooth((angle-32)/41)
    undercoat(skin,liner,np.column_stack([row*.18,col*1.2+2*np.sin(row*.078),row*0]))
    # The two collar sweeps meet a single curved bridge over the withers.
    for side in [-1,1]:
        def collar(u,v):
            a = 4+v*(82-16*u)
            return uv(-2.55+.98*u+.54*np.sin(v*np.pi)-.56*v,a*side)
        shell.plate(collar,(8,19),h=.037,dark=.28)
        def shield(u,v):
            a = 1.6+v*(70+14*np.sin(u*np.pi))
            return uv(-1.52+u*(2.94+.41*v)+.57*np.sin(v*np.pi)-.54*v,side*a)
        shell.plate(shield,(18,25),h=.059)
        # Back, haunch and croup panels carry the same flowing upper seam.
        for i,(a,b) in enumerate([(1.52,4.12),(4.24,6.32),(6.45,8.08)]):
            def panel(u,v):
                t = a+(b-a)*u
                arc = 1.9+v*(48+16*smooth((t-4)/2.6)+6*np.sin(t*.93))
                return uv(t+(.58-.096*t)*np.sin(v*2.8)-.12*v,side*arc)
            shell.plate(panel,(13,17),h=.049-i*.005,dark=.11 if i==1 else .035)
        def sweep(u,v):
            t = .62+u*6.04
            angle = 52+16*smooth((t-4)/2.6)+6*np.sin(t*.93)
            return uv(t-.74*v+.43*np.sin(v*np.pi),side*(angle+v*(40+14*np.sin(u*np.pi))))
        shell.plate(sweep,(28,12),h=.054,dark=.155)
        def tracer(u,v):
            return sweep(.31+.327*u,.155+v*.032*(.3+.7*np.sin(u*np.pi)))
        shell.plate(tracer,(21,2),h=.069,dark=.52,lip=.28,stripe=.42,fine=True)
        for k in range(3):
            def vent(u,v):
                return sweep(.49+.057*k-.08*v+.031*u,.442+.34*v)
            shell.plate(vent,(3,8),h=.068,dark=1,lip=.012,fine=True)
        for u in (.27,.687):
            shell.socket(sweep(u,.28),(.51,cols*.0048),.072)
        # A graphite ventral keel has four separated lamellae on each flank.
        for j in range(4):
            def rib(u,v):
                t = 1.14+1.29*j+1.14*u
                angle = 99+12*np.sin((t-1.2)*.62)+6*np.sin(t*.94)
                return uv(t-.71*v+.21*np.sin(np.pi*v),side*(angle+(171-angle)*v))
            shell.plate(rib,(6,12),h=.032,dark=.973 if j%2==0 else .935,lip=.23)
    shell.build()


def limb(skin, mat, nodes):
    front = 'Fore' in skin['limb_skin']
    side = 1 if 'L' in skin['limb_skin'] else -1
    shell = Shell(skin,48,mat)
    row,col = np.divmod(np.arange(67*48),48)
    lateral = np.cos(col*np.pi/24)*side
    tendon = array(skin.data.attributes['Tendon'].data,'value',1).ravel()
    liner = np.maximum(.963*smooth((lateral+.48)*2.7),tendon)
    liner = np.maximum(liner,.71*smooth((row-20)/7))
    liner *= 1-.23*np.exp(-((row-28)/3.3)**2)-.19*np.exp(-((row-46)/2.4)**2)
    liner *= smooth(row/6)*smooth((66-row)/5)
    undercoat(skin,liner,np.column_stack([row*.183,col*1.16+1.27*np.sin(.18*row),row*0]))
    def uv(r,c):
        return r,c if side==1 else 24-c
    # Split pauldrons, swept trailing lip and a recessed energy slit.
    def cap(u,v):
        c = (u-.51)*(22+6*np.sin(v*np.pi)-6*v)
        r0 = 3.1+4.2*(u-.51)**2
        r1 = (18.8 if front else 17.6)-4.6*np.sin(c*.155)-2.8*(2*u-1)**2
        return uv(r0+(r1-r0)*v,c)
    shell.plate(cap,(29,14),h=.071 if front else .056,dark=.025,lip=.43)
    def fin(u,v):
        c = (u-.51)*(16+2*v)
        x = 19.62 if front else 18.42
        return uv(x-4.6*np.sin(c*.155)-2.8*(c/8.45)**2+v*(5+2.3*np.sin(u*np.pi)),c)
    shell.plate(fin,(26,7),h=.042,dark=.23)
    def led(u,v):
        return cap(.194+.432*u,.824+.038*v)
    shell.plate(led,(18,2),h=.089 if front else .071,dark=.45,lip=.35,stripe=.78,fine=True)
    for u,v in [(.18,.52),(.72,.39),(.71,.75)]:
        shell.socket(cap(u,v),(.53,.39),(.071 if front else .056)*(1+.23*np.sin(u*np.pi)*np.sin(v*np.pi))+.004)
    for j in range(3):
        def intake(u,v):
            return cap(.31+.059*j+.049*u-.06*v,.45+.17*v)
        shell.plate(intake,(3,7),h=.086 if front else .068,dark=1,lip=.016,fine=True)
    def elbow(u,v):
        c = (u-.77)*17.2 if front else (u-.6)*10
        return uv(25.6-1.8*np.sin(c*.18)+v*(11-4.3*u),c)
    shell.plate(elbow,(17,7),h=.025,dark=.91,lip=.43)
    # Offset gaps expose the tendon below the elbow. Keep the inside flexible.
    def vambrace(u,v):
        c = (u-.55)*(18+4*np.sin(v*np.pi)) if front else (u-.26)*(21.5+5.4*np.sin(v*np.pi))
        a = 29.26-2.15*np.sin(c*.22)+.015*c*c
        return uv(a+v*(16.1-.026*c*c),c)
    shell.plate(vambrace,(23,14),h=.04,dark=.062)
    def edge(u,v):
        return vambrace(.19+.065*u+.111*v,.14+.68*v)
    shell.plate(edge,(3,14),h=.051,dark=.89,lip=.27,fine=True)
    def greave(u,v):
        c = (u-.52)*27
        return uv(47.8+2.3*np.sin(.19*c)+10.5*v,c)
    shell.plate(greave,(24,8),h=.026,dark=.64,lip=.32)
    def cuff(u,v):
        c = 32*(u-.25)
        return uv(59+1.8*np.sin(.19*c)+3.85*v,c)
    shell.plate(cuff,(24,4),h=.021,dark=.97,lip=.45)
    shell.build(nodes)


def build():
    s = bpy.context.scene
    s.frame_set(1)
    nodes = follower()
    for bull, label, name in [(True,'VIRIDIAN','Ox | Cranium'),(False,'CRIMSON','Face mantle')]:
        mat = material(bull)
        body(s.objects[name],bull,mat)
        root = next(o for o in s.objects if not o.parent and label in o.name)
        for skin in list(root.children):
            if 'limb_skin' in skin:
                limb(skin,mat,nodes)
    s.frame_set(1)
    s['Eclipse stage'] = 'Alloy'
    s.render.filepath = '//render/Take-'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Alloy.blend'),compress=True,relative_remap=True)


def preview(frames, pct=70, samples=15):
    s = bpy.context.scene
    pref = bpy.context.preferences.addons['cycles'].preferences
    pref.compute_device_type = 'OPTIX'
    pref.refresh_devices()
    for device in pref.devices:
        device.use = device.type=='OPTIX'
    s.cycles.samples = samples
    s.render.resolution_percentage = pct
    s.render.use_motion_blur = False
    s.render.image_settings.file_format = 'PNG'
    for f in frames:
        s.frame_set(f)
        s.render.filepath = str(OUT/'proof'/f'Take-{f:03}.png')
        bpy.ops.render.render(write_still=True)


if __name__=='__main__':
    args = sys.argv[sys.argv.index('--')+1:]
    if Path(bpy.data.filepath).stem=='Eclipse':
        build()
    elif Path(bpy.data.filepath).stem!='Alloy':
        raise ValueError('Expected Eclipse or Alloy')
    if args:
        preview(list(map(int,args[2:])),int(args[0]),int(args[1]))
