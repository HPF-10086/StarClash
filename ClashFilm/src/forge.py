"""Flowing automotive shells in a local +X longitudinal frame."""
import bpy
from math import pi, sin, cos, exp, sqrt
from mathutils import Vector, Matrix
V = Vector
TAU=2*pi

def section(name):
    col=bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    bpy.context.view_layer.active_layer_collection=bpy.context.view_layer.layer_collection.children[col.name]
    return col

def obj(name,data=None,parent=None,xyz=(0,0,0)):
    o=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(o)
    o.parent=parent
    o.location=xyz
    if data is None:
        o.empty_display_type='PLAIN_AXES'
        o.empty_display_size=.09
    return o

def mesh(name,vs,fs,mats,parent,slots=None):
    d=bpy.data.meshes.new(name)
    d.from_pydata(vs,[],fs)
    for mat in mats:
        d.materials.append(mat)
    d.polygons.foreach_set('use_smooth',[True]*len(fs))
    if slots is not None:
        d.polygons.foreach_set('material_index',slots)
    d.update()
    return obj(name,d,parent)

def material(name,color,metal=.0,rough=.32,coat=0,emit=0,ec=None):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    mat.diffuse_color=(*color,1)
    p=mat.node_tree.nodes.get('Principled BSDF')
    for k,a in [('Base Color',(*color,1)),('Metallic',metal),('Roughness',rough),
                ('Coat Weight',coat),('Coat Roughness',.095),('Coat IOR',1.51),
                ('Emission Color',(*(ec or color),1)),('Emission Strength',emit)]:
        p.inputs[k].default_value=a
    return mat

def palette(bull):
    hue=(.009,.41,.024) if bull else (.5,.004,.008)
    neon=(.092,1,.036) if bull else (1,.008,.002)
    name='Viridian · ' if bull else 'Crimson · '
    shade=lambda mult: tuple(mult*i for i in hue)
    m=dict(paint=material(name+'Candy clearcoat',shade(.62),.79,.159,.93),
           deep=material(name+'Oxide',shade(.14),.81,.26,.33),
           edge=material(name+'Polished shoulder',shade(1.18),.81,.121,.65),
           black=material(name+'Graphite',(.009,.011,.016),.37,.31,.12),
           chrome=material(name+'Black nickel',(.109,.128,.147),.94,.22,.42),
           glow=material(name+'Fibre',neon,.24,.21,.28,3.2),
           eye=material(name+'Core',(1,.89,.53),.18,.16,.32,11,neon),
           ivory=material(name+'Ivory',(.83,.66,.39),.12,.23,.31),
           silver=material(name+'Tungsten',(.59,.54,.47),.83,.22,.25),
           trim=material(name+'Anodized bevel',shade(.82),.68,.2,.37,.35,neon))
    for key in ['paint','edge','deep']:
        mat=m[key]
        nodes=mat.node_tree.nodes
        links=mat.node_tree.links
        p=nodes.get('Principled BSDF')
        r=nodes.new('ShaderNodeLayerWeight')
        r.location=(-660,120)
        ramp=nodes.new('ShaderNodeValToRGB')
        ramp.location=(-410,150)
        stops=ramp.color_ramp.elements
        base=tuple(mat.diffuse_color)[:3]
        stops[0].color=(*[v*.46 for v in base],1)
        stops[1].color=(*[v*1.45 for v in base],1)
        stops.new(.54).color=(*base,1)
        links.new(r.outputs['Facing'],ramp.inputs[0])
        links.new(ramp.outputs[0],p.inputs['Base Color'])
        noise=nodes.new('ShaderNodeTexNoise')
        noise.location=(-610,-240)
        noise.inputs['Scale'].default_value=165
        noise.inputs['Detail'].default_value=2
        ran=nodes.new('ShaderNodeMapRange')
        ran.location=(-330,-200)
        ran.inputs['To Min'].default_value=p.inputs['Roughness'].default_value-.043
        ran.inputs['To Max'].default_value=p.inputs['Roughness'].default_value+.043
        links.new(noise.outputs[0],ran.inputs[0])
        links.new(ran.outputs[0],p.inputs['Roughness'])
    return m

def interp(rows,t):
    i=min(len(rows)-2,int(t))
    u=t-i
    return tuple(b+u*.5*(c-a+u*(2*a-5*b+4*c-d+u*(3*b-3*c+d-a)))
              for a,b,c,d in zip(rows[max(i-1,0)],rows[i],rows[i+1],rows[min(i+2,len(rows)-1)]))

def ringmesh(name,parent,mats,sections,sector,slot,n):
    vs=[]
    fs=[]
    slots=[]
    for i,s in enumerate(sections):
        k=len(vs)
        for j in range(n):
            vs.append(sector(s,TAU*j/n))
            if i:
                b=k+(j+1)%n
                fs.append((k+j-n,b-n,b,k+j))
                slots.append(slot(i,j))
    fs.extend([tuple(reversed(range(n))),tuple(range(k,k+n))])
    slots.extend([0,0])
    return mesh(name,vs,fs,mats,parent,slots)

def tube(parent,name,profile,mat,n=24,steps=4):
    # Four-tuples are xyz/radius. The local cross-section remains perpendicular at bends.
    p=[interp(profile,i/steps) for i in range((len(profile)-1)*steps+1)]
    sec=[]
    side=V((0,1,0))
    for i,a in enumerate(p):
        t=(V(p[min(len(p)-1,i+1)][:3])-V(p[max(i-1,0)][:3])).normalized()
        if abs(t.dot(side))>.98: side=V((0,0,1)) if abs(t.z)<.9 else V((1,0,0))
        side=(side-t*t.dot(side)).normalized()
        sec.append((V(a[:3]),side*a[3],t.cross(side)*a[-1]))
    return ringmesh(name,parent,[mat],sec,lambda s,a:s[0]+cos(a)*s[1]+sin(a)*s[2],lambda i,j:0,n)

def shell(parent,name,m,rows,joins=(),n=56,steps=5,base='paint',flute=0.,sweep=0.,crest=0.):
    # x, section half width, dorsal height, ventral height, center z, lateral offset.
    # Narrow recessed joints cut into the same cross-section as the armour.
    sections=[]
    cuts={}
    for at,width,depth in joins:
        for d,s,k in [(-1,1,0),(-.61,1.006,0),(-.38,.994,2),(-.22,1-depth,1),
                      (.1,1-depth,3),(.25,1-depth+.005,3),(.44,.996,1),(.63,1.006,4),(1,1,0)]:
            cuts[at+d*width]=(s,k)
    ts=[i/steps for i in range((len(rows)-1)*steps+1) if all(abs(i/steps-a)>b for a,b,c in joins)]
    for t in sorted(ts+list(cuts)):
        s,k=cuts.get(t,(1,0))
        sections.append((interp(rows,t),s,k,sin(pi*t/(len(rows)-1))))
    def point(section,a):
        (x,w,h,b,z,y),s,_,f=section
        v=sin(a)
        u=cos(a)
        blade=1+flute*f*cos(4*a+.8*x)+crest*f*exp(-60*(v-.13-.54*sin(x*2.4))**2)
        return (x+sweep*f*(.75*v-.36*v*v),y+u*w*s*blade,z+v*(h if v>0 else b)*s*blade)
    mats=[m[k] for k in (base,'deep','edge','black','trim')]
    return ringmesh(name,parent,mats,sections,point,lambda i,j:sections[i][2],n)

def body(root,m,bull):
    chassis=obj('Axial · scapula to pelvis',None,root)
    s=1 if bull else 1.06
    rows=[(-1.91,.035,.045,.045,-.16,0),(-1.83,.34,.30,.31,-.14,0),
          (-1.63,.61,.545,.58,-.095,0),(-1.27,.751,.69,.657,-.045,0),
          (-.97,.727,.68,.61,-.033,0),(-.58,.654,.646,.546,-.053,0),
          (-.23,.721,.79,.645,-.06,0),(.15,.814,.965,.794,-.055,0),
          (.63,.89,1.122,.87,-.026,0),(.97,.87,1.095,.851,-.012,0),
          (1.25,.765,.921,.78,-.035,0),(1.5,.585,.671,.599,-.09,0),
          (1.7,.285,.34,.37,-.1,0),(1.76,.03,.04,.033,-.09,0)]
    if not bull:
        rows=[(x,w*s,h+(.08 if 3<i<7 else 0),b*1.04,z,y) for i,(x,w,h,b,z,y) in enumerate(rows)]
    shell(chassis,'Monocoque · withers and loin',m,rows,[(3.79,.115,.05),(7.58,.12,.049),(10.26,.13,.055)],96,8,flute=.013,sweep=-.215,crest=.044)
    for j in (-1,1):
        line=[(-1.22,.472,-.176,.008),(-.88,.596,-.16,.096),(-.52,.633,-.27,.104),
              (-.08,.678,-.433,.133),(.46,.62,-.49,.135),(.98,.43,-.41,.012)]
        tube(chassis,'Costal blade',[(x,j*y*s,z,r,r*.82) for x,y,z,r in line],m['deep'],32)
        tube(chassis,'Lateral seam',[(x,j*(y*s+r*.875),z-.033,.009 if i in (1,2,3,4) else .001) for i,(x,y,z,r) in enumerate(line)],m['trim'],12)
    tail=None
    if bull:
        tail=obj('Tail · whip',None,chassis,(-1.69,.03,.006))
        path=[(0,0,0,.102),(-.38,.045,.044,.065),(-.7,.08,.28,.044),(-.73,.158,.563,.039),
              (-.53,.21,.827,.034),(-.145,.245,.94,.029),(.095,.216,.92,.036),
              (.175,.18,.858,.068),(.075,.138,.784,.065),(-.17,.11,.756,.003)]
        tube(tail,'Whiplash',path,m['paint'],24,8)
        tube(tail,'Tail rim',[(x,y-r*.88,z,.007) for x,y,z,r in path[:-2]],m['trim'],10)
    mount=obj('Atlas · articulated cowl',None,root)
    shell(mount,'Neck · clavicle',m,[(-.36,.19,.21,.22,0,0),(-.17,.62,.66,.61,0,0),(.1,.76,.76,.67,.02,0),
       (.42,.712,.713,.608,.028,0),(.72,.599,.638,.54,.06,0),(.94,.52,.535,.46,0,0),(1.19,.13,.128,.13,0,0)],
        [(3.37,.168,.058),(4.11,.16,.064)],72,6,flute=.035,sweep=-.13,crest=.042)
    return chassis,mount,tail

def paw(p,m,bull,front):
    if bull:
        # Cloven hoof with two flattened soles and a swept coronet.
        for j in (-1,1):
            rings=[(-.216,.322,.131,.069),(-.209,.338,.137,.067),(-.184,.339,.138,.067),
                   (-.137,.326,.136,.056),(.061,.269,.119,.012),(.123,.226,.104,-.002),(.147,.206,.091,-.018)]
            ringmesh('Cloven · sole',p,[m['chrome'],m['silver']],rings,
                     lambda r,a:(r[3]+r[1]*cos(a),j*(r[2]+.006)+r[2]*sin(a),r[0]),lambda i,j:1 if i==2 else 0,36)
        rings=[(.057,.256,.245),(.086,.268,.251),(.102,.262,.246),(.148,.233,.218),(.202,.166,.182),(.235,.109,.124)]
        ringmesh('Coronet',p,[m['paint'],m['trim'],m['black']],rings,
                 lambda r,a:(r[1]*cos(a)-.018,r[2]*sin(a),r[0]),lambda i,j:2 if i==1 else 1 if i==2 else 0,40)
    else:
        shell(p,'Carpal · pad',m,[(-.303,.03,.017,.017,.018,0),(-.219,.289,.153,.16,.012,0),
              (-.058,.391,.243,.183,-.008,0),(.179,.39,.171,.17,-.02,0),(.302,.17,.066,.055,-.021,0),(.32,.02,.02,.02,0,0)],
              [(2.41,.14,.068)],44,6,flute=.017,sweep=-.055)
        for i in range(-2,3):
            dx=.17-.026*i*i
            y=i*.161
            tube(p,'Digit %02d'%(i+3),[(dx-.19,y*.62,.043,.044,.074),(dx-.046,y*.94,.018,.106,.159),
                 (dx+.104,y,-.02,.101,.174),(dx+.181,y*1.07,-.044,.081,.127),(dx+.21,y*1.075,-.067,.03,.042)],m['paint'],24,5)
            tube(p,'Claw · tungsten',[(dx+.123,y,.001,.047),(dx+.173,y*1.05,.022,.079),
                 (dx+.244,y*1.108,-.006,.072),(dx+.324,y*1.133,-.079,.046),
                 (dx+.364,y*1.15,-.159,.022),(dx+.37,y*1.15,-.207,.002)],m['silver'],24)
    if not front:p.scale=(.92,.92,1)
    elif not bull:p.scale=(1.035,1.052,1)


def leg(root,m,bull,front,side):
    name=('Fore' if front else 'Hind')+(' • L' if side>0 else ' • R')
    parts=[obj(name+' | '+label,None,root) for label in ('Proximal','Extensor','Pastern','Foot')]
    a,b,c,p=parts
    if front:
        prof=[(-.632,.04,.04,.045,0,0),(-.534,.303,.361,.341,0,0),(-.315,.446,.566,.502,.02,.028),
         (0,.513,.641,.546,.017,.049),(.231,.49,.629,.536,.0,.049),(.506,.429,.503,.46,-.018,.03),
         (.754,.34,.366,.357,-.006,0),(.971,.296,.278,.343,0,0),(1.142,.213,.213,.236,0,0),(1.212,.012,.012,.015,0,0)]
    else:
        prof=[(-.58,.026,.046,.046,0,0),(-.49,.286,.339,.369,-.02,0),(-.22,.414,.525,.535,0,0),
           (.105,.505,.595,.622,0,.01),(.41,.463,.571,.602,-.008,.042),
           (.667,.391,.47,.482,-.033,.034),(.905,.289,.34,.32,-.009,0),
           (1.089,.219,.218,.22,0,0),(1.204,.03,.04,.046,0,0)]
    scale=(.862 if bull else .983) if front else (.87 if bull else .934)
    shell(a,name+' · deltoid' if front else name+' · femoral',m,[(x,w*scale,h*scale,l*scale,z,y*side) for x,w,h,l,z,y in prof],
         [(5.61,.171,.095),(6.21,.181,.074)] if front else [(5.75,.166,.076)],64,7,flute=.032,sweep=-.169,crest=.073)
    width=(.8 if bull else 1.241) if front else (.84 if bull else .99)
    prof=[(-.24,.02,0),(-.167,.2,.01),(.011,.294,.0),(.208,.336,.014),(.392,.314,.014),(.69,.236,-.016),
           (.893,.184,-.025),(1,.184,-.015),(1.113,.141,0),(1.17,.016,0)]
    shell(b,name+' · extensor',m,[(x,r*width,r*width*1.11,r*width,z,0) for x,r,z in prof],
          [(3.66,.154,.073),(6.24,.17,.081)],48,6,flute=.047,sweep=.134,crest=.052)
    width=(.796 if bull else 1.36) if front else (.88 if bull else 1.23)
    shell(c,name+' · gauntlet',m,[(x,r*width,r*width,r*width,0,0) for x,r in [(-.25,.02),(-.19,.128),(.03,.2),(.25,.202),
         (.58,.177),(.8,.184),(.95,.198),(1.07,.128),(1.14,.01)]],[(3.21,.168,.065),(5.79,.14,.072)],44,5,flute=.034,sweep=-.088)
    paw(p,m,bull,front)
    return parts
