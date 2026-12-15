"""Garnet. Local muzzle axis X, the mandible hinges about local Y."""
from math import sin, cos, pi, exp, tau
from random import Random
import bpy
from mathutils import Vector


def smooth(points, n):
    pts = [points[0], *points, points[-1]]
    for i in range(len(pts)-3):
        for j in range(n):
            t = j/n
            yield tuple(b + .5*t*(c-a + t*(2*a-5*b+4*c-d+t*(3*b-a-3*c+d)))
                        for a,b,c,d in zip(*pts[i:i+4]))
    yield points[-1]


def surface(parent, name, mat, loops, close=True):
    width = len(loops[0])
    faces = []
    for i in range(len(loops)-1):
        for j in range(width):
            a,b = i*width+j, i*width+(j+1)%width
            faces.append((a,b,b+width,a+width))
    if close:
        faces.extend((tuple(reversed(range(width))),
                      tuple(range((len(loops)-1)*width, len(loops)*width))))
    geo = bpy.data.meshes.new(name)
    geo.from_pydata([v for row in loops for v in row], [], faces)
    geo.materials.append(mat)
    geo.update()
    geo.polygons.foreach_set('use_smooth',[True]*len(faces))
    obj = bpy.data.objects.new(name,geo)
    (parent.users_collection[0] if parent.users_collection else bpy.context.collection).objects.link(obj)
    obj.parent = parent
    if parent.get("garnet_hinge"):
        obj.location = -parent.location
    return obj


def loft(p, name, mat, stations, seg=40, steps=4, deform=None):
    loops=[]
    for x,y,z,w,h in smooth(stations,steps):
        row=[]
        for j in range(seg):
            a=tau*j/seg
            v=(x, y+w*cos(a), z+h*sin(a))
            row.append(deform(*v,a) if deform else v)
        loops.append(row)
    return surface(p,name,mat,loops)


def cord(p, name, mat, path, seg=14, steps=3, ratio=1):
    data=list(smooth(path,steps))
    pts=[Vector(t[:3]) for t in data]
    loops=[]
    u=Vector((0,1,0))
    for i,(x,y,z,r) in enumerate(data):
        axis=(pts[min(i+1,len(data)-1)] - pts[max(i-1,0)]).normalized()
        if abs(u.dot(axis))>.99:
            u=axis.orthogonal()
        v=axis.cross(u).normalized()
        u=v.cross(axis)
        loops.append([pts[i]+max(r,.0002)*(u*cos(tau*j/seg)+v*(ratio*sin(tau*j/seg)))
                      for j in range(seg)])
    return surface(p,name,mat,loops)


def finish(name, rgb, roughness, grain=0, metallic=0, comb=False, spec=.28):
    m=bpy.data.materials.new("Garnet | "+name)
    m.diffuse_color=(*rgb,1)
    m.use_nodes=True
    tree=m.node_tree
    shader=tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*rgb,1.)
    shader.inputs['Roughness'].default_value=roughness
    shader.inputs['Metallic'].default_value=metallic
    shader.inputs['Specular IOR Level'].default_value=spec
    if name in ('Tongue','Cinnamon','Vermilion','Buccal','Dentition'):
        shader.inputs['Emission Color'].default_value=(*rgb,1)
        shader.inputs['Emission Strength'].default_value=.58 if name=='Tongue' else .15
    if grain:
        tex=tree.nodes.new("ShaderNodeTexCoord")
        tex.location=(-1020,215)
        size=tree.nodes.new("ShaderNodeVectorMath")
        size.operation='MULTIPLY'
        size.inputs[1].default_value=(.105,1,1) if comb else (1,1,1)
        size.location=(-830,215)
        noise=tree.nodes.new("ShaderNodeTexNoise")
        noise.location=(-630,215)
        noise.inputs['Scale'].default_value=grain
        noise.inputs['Detail'].default_value=3
        noise.inputs['Distortion'].default_value=.17
        pigment=tree.nodes.new('ShaderNodeValToRGB')
        pigment.location=(-365,580)
        lo,hi=pigment.color_ramp.elements
        lo.position=.32
        hi.position=.66
        lo.color=(*(c*(.106 if comb else .28) for c in rgb),1)
        hi.color=(*(c*(1.55 if comb else 1.25) for c in rgb),1)
        bump=tree.nodes.new("ShaderNodeBump")
        bump.location=(-370,215)
        bump.inputs['Strength'].default_value=.53
        bump.inputs['Distance'].default_value=.016 if comb else .009
        tree.links.new(tex.outputs['Object'],size.inputs[0])
        tree.links.new(size.outputs[0],noise.inputs[0])
        tree.links.new(noise.outputs['Fac'],bump.inputs['Height'])
        tree.links.new(noise.outputs['Fac'],pigment.inputs['Fac'])
        tree.links.new(pigment.outputs['Color'],shader.inputs['Base Color'])
        tree.links.new(bump.outputs['Normal'],shader.inputs['Normal'])
    return m


def build(parent,m):
    jaw=bpy.data.objects.new('Garnet | mandible',None)
    (parent.users_collection[0] if parent.users_collection else bpy.context.collection).objects.link(jaw)
    jaw.parent=parent
    jaw['garnet_hinge']=True
    jaw.location=(.035,0,-.265)
    jaw.empty_display_size=.10
    coat=finish("Sable garnet",(.115,.0048,.007),.434,116,.19,True,.17)
    dark=finish("Velvet",(.018,.0004,.0008),.48,73,0,True,.11)
    strand=finish("Copper tips",(.184,.007,.006),.405,0,.17,spec=.16)
    hide=finish("Cinnamon",(.168,.058,.033),.57,110,spec=.22)
    skin=finish("Planum",(.008,.006,.007),.283,98)
    ink=finish("Throat",(.004,.0001,.0002),.82,spec=.008)
    gum=finish("Buccal",(.069,.0033,.005),.42,73,spec=.091)
    tongue=finish("Tongue",(.25,.016,.027),.39,49,spec=.13)
    lip=finish("Vermilion",(.027,.0022,.003),.34,71,spec=.21)
    ember=finish("Limbus",(.049,.0002,.0005),.16,spec=.38)
    hot=ember.node_tree.nodes['Principled BSDF']
    hot.inputs['Emission Color'].default_value=(1,.007,.001,1)
    hot.inputs['Emission Strength'].default_value=.66

    # Orbital recesses and middle line of the forehead, carried into both cheekbones.
    def skull(x,y,z,a):
        def bell(cx,cy,cz,sx,sy,sz):
            return exp(-((x-cx)/sx)**2-((abs(y)-cy)/sy)**2-((z-cz)/sz)**2)
        sink=bell(.45,.34,.153,.132,.226,.134)
        fold=bell(.37,.07,.327,.255,.062,.22)
        # Make room for the palate, leaving only the cheeks below the upper arcade.
        if z<-.132 and abs(y)<.36 and x>0:
            z+=(-.132-z)*min(1.,x/.147)*min(1.,(.36-abs(y))/.093)
        return (x-.077*sink, y*(1-.18*sink), z-.029*fold+.0036*cos(a*19))
    skull_mesh=loft(parent,'Garnet | temporal vault',coat,[
        (-.764,0,.021,.16,.20),(-.612,0,.015,.538,.52),(-.36,0,.034,.633,.609),
        (-.126,0,.026,.677,.658),(.083,0,.018,.642,.592),(.25,0,.009,.569,.495),
        (.389,0,.027,.489,.418),(.481,0,.064,.394,.281),(.549,0,.061,.261,.154),
        (.62,0,.025,.101,.053)],80,6,skull)
    # The upper lip curls up at the corners, exposing the roots of the large canines.
    def muzzle(x,y,z,a):
        wrinkles=.023*sin(64*x+36*y*y)*exp(-((x-.634)/.149)**2)*max(0,sin(a))**3
        return (x,y,z+wrinkles)
    loft(parent,'Garnet | nasal bridge',hide,[
        (.178,0,-.02,.311,.101),(.325,0,-.016,.373,.131),(.477,0,-.018,.378,.145),
        (.615,0,-.025,.352,.155),(.725,0,-.035,.348,.159),(.832,0,-.055,.292,.151),
        (.91,0,-.116,.081,.077)],56,9,muzzle)
    # Planum with depressed, curved nostrils and a short vertical groove.
    loops=[]
    for z,x,w,r in smooth([(-.245,.83,.042,.048),(-.199,.868,.165,.081),
                           (-.138,.879,.247,.115),(-.056,.871,.253,.112),
                           (.019,.853,.247,.111),(.079,.816,.192,.096),(.097,.787,.069,.036)],6):
        row=[]
        for j in range(100):
            a=tau*j/100
            y=.942*w*cos(a)
            d=((abs(y)-.165)/.062)**2+((z+.062+.31*(abs(y)-.17))/.053)**2
            dent=.075*exp(-d**2)+.012*exp(-(y/.013)**2)*max(0,min(1,-9*z-.74))
            row.append((x-r*sin(a)-dent*max(0,-sin(a)),y,z))
        loops.append(row)
    surface(parent,'Garnet | rhinarium',skin,loops)
    for s in (-1,1):
        cord(parent,'Naris',ink,[(.901,.105*s,-.047,.003),(.911,.158*s,-.044,.034),
             (.892,.202*s,-.067,.024),(.867,.231*s,-.095,.003)],16)
        cord(parent,'Alar ridge',skin,[(.987,.095*s,-.052,.002),(.982,.138*s,.005,.012),
             (.955,.187*s,.011,.016),(.921,.232*s,-.023,.011),(.86,.278*s,-.09,.002)])
        ear(parent,s,coat,dark)
        eye(parent,s,m,coat,dark,lip,ember,strand)
        # The forelocks arc from the stop towards the ears.
        brow=cord(parent,'Corrugator',coat,[(.616,.044*s,.129,.058),(.57,.154*s,.217,.106),
             (.48,.274*s,.309,.128),(.281,.311*s,.437,.114),
             (.091,.358*s,.491,.094),(-.225,.384*s,.47,.014)],32,6)
        cheek=loft(parent,'Masseter',coat,[(-.428,.34*s,-.122,.075,.114),
             (-.188,.448*s,-.142,.219,.399),(.027,.449*s,-.147,.212,.377),
             (.192,.432*s,-.141,.19,.298),(.341,.381*s,-.084,.134,.169),
             (.48,.311*s,-.061,.037,.083),(.536,.292*s,-.022,.007,.017)],56,5)
        jowl=cord(parent,'Cheek plane',coat,[
            (.473,.333*s,.049,.012),(.268,.451*s,.035,.079),(.059,.513*s,-.067,.146),
            (-.153,.539*s,-.154,.151),(-.38,.48*s,-.239,.122),(-.535,.4*s,-.288,.012)],36,6,1.31)
        # Lip cushions and flews.
        flew=loft(parent,'Flew',hide,[(.166,.31*s,-.318,.061,.108),(.248,.334*s,-.245,.091,.147),
             (.369,.347*s,-.134,.101,.142),(.494,.306*s,-.071,.114,.119),
             (.632,.274*s,-.071,.129,.142),(.735,.245*s,-.10,.126,.143),
             (.841,.159*s,-.133,.13,.115),(.902,.077*s,-.17,.063,.06)],40,5)
        cord(parent,'Buccal flange',coat,[(.361,.324*s,-.163,.034),(.267,.306*s,-.252,.092),
             (.192,.27*s,-.346,.108),(.124,.234*s,-.456,.102),(.125,.237*s,-.537,.064)],20,4)
        cord(parent,'Stretched lip',lip,[(.874,0,-.238,.014),(.851,.166*s,-.249,.021),
             (.735,.26*s,-.233,.018),(.592,.307*s,-.187,.024),(.458,.346*s,-.177,.025),
             (.367,.366*s,-.228,.022),(.285,.366*s,-.348,.023),(.224,.326*s,-.442,.022),
             (.178,.264*s,-.495,.012)],18,4)
    mouth(parent,jaw,m,coat,ink,gum,lip,tongue)
    loft(parent,'Scruff',coat,[(-1.14,0,.091,.093,.14),(-.945,0,.046,.544,.517),
         (-.71,0,.024,.645,.641),(-.51,0,-.008,.692,.692),
         (-.27,0,-.027,.664,.64),(-.13,0,-.08,.474,.496),(.037,0,-.09,.23,.361)],72,7)
    import pelt
    pelt.lay(parent,jaw)
    return jaw


def ear(p,s,coat,dark):
    center=Vector((-.218,.488*s,.556))
    normal=Vector((.82,.57*s,.07)).normalized()
    right=Vector((-.57*s,.82,0)).normalized()
    up=normal.cross(right)
    loops=[]
    for r,h in smooth([(.035,-.125),(.63,-.108),(.96,-.057),(1,.021),(.89,.083),
                       (.72,.092),(.59,.055),(.49,.003),(.29,-.025),(.017,-.023)],3):
        row=[]
        for j in range(40):
            a=tau*j/40
            row.append(center+r*(right*cos(a)*(.223+.012*sin(a)+.016*cos(3*a))+up*sin(a)*.242)
                       +normal*(h+.035*cos(a)*s-.038*sin(a)**2))
        loops.append(row)
    ob=surface(p,'Garnet | folded pinna',coat,loops)
    ob.data.materials.append(dark)
    for face in ob.data.polygons:
        if 40*17<=face.index<40*(len(loops)-1):
            face.material_index=1


def eye(p,s,m,coat,dark,lip,ember,strand):
    n=Vector((.772,.636*s,.0))
    w=Vector((-.636,.772*s,0))
    origin=Vector((.495,.364*s,.163))
    def patch(t,v,h):
        u=(t-.50)*.224
        return origin+w*u+Vector((0,0,v+u*.321))+n*(h-2.86*u*u-4*v*v)
    # Swept eyelid aperture. A smaller white-hot pupil gives a single focus.
    for material,height,size,name in [(dark,-.016,.087,'Socket'),(ember,.003,.052,'Cornea')]:
        pts=[]
        for i in range(30):
            t=.001+.998*i/29
            rad=size*sin(pi*t)**.82
            pts.append([patch(t,rad*cos(tau*j/20),height+.019*sin(tau*j/20)*sin(pi*t)) for j in range(20)])
        if s<0:
            pts.reverse()
        surface(p,name,material,pts)
    for direction in (-1,1):
        path=[]
        for j in range(9):
            t=j/8
            b=sin(pi*t)
            path.append((*patch(t,direction*(.057*b**.8+.003),.019),.005+.012*b))
        cord(p,'Palpebral margin',lip,path,10,2)
    loops=[]
    for r in [.046,.041,.036,.026,.019,.014,.001]:
        loops.append([patch(.478+s*r*cos(a)*4.46,r*(sin(a)-s*.321*cos(a)),.033-8*r*r)
                      for a in (tau*j/40 for j in range(40))])
    iris=surface(p,'Glowing iris',ember,loops,False)
    for mat in [m['glow'],m['eye'],dark]:
        iris.data.materials.append(mat)
    for f in iris.data.polygons:
        f.material_index=(0,1,2,2,1,3)[f.index//40]
    cord(p,'Wet glint',m['eye'],[(*patch(.394,.022,.033),.001),(*patch(.408,.024,.034),.006),
         (*patch(.424,.026,.035),.001)],10)
    upper=cord(p,'Glower',coat,[(.613,.139*s,.115,.036),(.58,.232*s,.157,.066),
         (.524,.342*s,.246,.066),(.385,.437*s,.303,.09),
         (.203,.475*s,.342,.067),(-.07,.517*s,.383,.01)],26,5)
    lower=cord(p,'Lower lid',coat,[(.543,.249*s,.065,.015),(.477,.329*s,.074,.043),
         (.374,.445*s,.115,.041),(.264,.49*s,.164,.043),(.02,.542*s,.221,.015)],20,5)
    for i in range(3):
        cord(p,'Canthal fold',dark,[(.468-i*.024,(.345+i*.039)*s,.026-i*.012,.001),
             (.378-i*.037,(.470+i*.026)*s,.057-i*.016,.008),
             (.256-i*.048,(.521+i*.019)*s,.073-i*.027,.010),
             (.166-i*.04,(.542+i*.018)*s,.129-i*.045,.001)],10)


def mouth(p,jaw,m,coat,ink,gum,lip,tongue):
    enamel=finish('Dentition',(.628,.457,.286),.294,111,spec=.26)
    loft(p,'Vault',gum,[(.22,0,-.255,.245,.065),(.375,0,-.192,.298,.073),
         (.552,0,-.151,.315,.057),(.713,0,-.201,.241,.062),(.827,0,-.227,.166,.043),
         (.866,0,-.227,.03,.021)])
    loft(p,'Gullet',ink,[(.013,0,-.319,.288,.171),(.19,0,-.355,.324,.238),
         (.28,0,-.341,.3,.209),(.319,0,-.332,.242,.148),(.34,0,-.295,.149,.102)])
    chin=loft(jaw,'Garnet | mandible',coat,[(-.193,0,-.335,.233,.116),(-.021,0,-.424,.354,.192),
         (.122,0,-.518,.339,.165),(.278,0,-.604,.309,.154),(.46,0,-.681,.26,.112),
         (.563,0,-.697,.185,.081),(.655,0,-.691,.075,.044)])
    loft(jaw,'Lower arcade',gum,[(.127,0,-.429,.269,.077),(.226,0,-.515,.273,.091),
         (.348,0,-.582,.227,.069),(.483,0,-.633,.187,.05),(.563,0,-.664,.11,.039)])
    def groove(x,y,z,a):
        return x,y,z-.024*exp(-(y/.031)**2)*max(0,sin(a))
    loft(jaw,'Tongue',tongue,[(.135,0,-.298,.131,.032),(.244,0,-.326,.172,.065),
         (.309,0,-.394,.179,.091),(.358,0,-.472,.174,.095),
         (.420,0,-.538,.143,.060),(.478,0,-.593,.110,.041),
         (.518,0,-.626,.072,.013)],44,4,groove)
    for s in (-1,1):
        cord(p,'Faucial column',gum,[(.394,.263*s,-.250,.021),(.325,.292*s,-.303,.027),
             (.299,.286*s,-.395,.025),(.310,.258*s,-.472,.008)],12)
        cord(p,'Gingival fold',gum,[(.835,0,-.251,.024),(.819,.133*s,-.25,.034),
             (.723,.211*s,-.232,.035),(.63,.26*s,-.206,.038),(.531,.287*s,-.187,.027),
             (.411,.299*s,-.22,.026),(.349,.308*s,-.308,.006)],18)
        cord(jaw,'Lingual fold',gum,[(.239,.163*s,-.340,.014),(.315,.158*s,-.410,.022),
             (.374,.151*s,-.480,.017),(.438,.125*s,-.552,.004)])
        cord(jaw,'Lower lip',lip,[(.596,0,-.692,.017),(.554,.16*s,-.68,.027),
             (.455,.229*s,-.636,.026),(.343,.279*s,-.56,.026),(.259,.317*s,-.474,.028),
             (.21,.337*s,-.34,.012)],18)
        cord(p,'Upper canine',enamel,[(.638,.253*s,-.166,.038),(.644,.258*s,-.222,.054),
             (.643,.268*s,-.277,.045),(.626,.272*s,-.338,.029),
             (.598,.274*s,-.403,.012),(.574,.27*s,-.436,.001)],22,4)
        cord(jaw,'Lower canine',enamel,[(.46,.186*s,-.674,.024),(.466,.197*s,-.628,.045),
             (.494,.209*s,-.57,.032),(.524,.207*s,-.526,.019),(.566,.198*s,-.482,.001)],20,4)
        for i in range(3):
            y=(.031+.058*i)*s
            x=.824-.009*i*i
            z=-.251+.003*i
            length=.047+.011*i
            cord(p,'Upper incisor',enamel,[(x,y,z+.022,.024),(x,y,z-.02,.029),
                 (x-.012,y,z-length*.70,.018),(x-.027,y,z-length,.004)],12)
            x=.558-.011*i*i
            z=-.674+.009*i
            cord(jaw,'Lower incisor',enamel,[(x,.86*y,z-.016,.018),(x,.86*y,z+.02,.024),
                 (x+.018,.86*y,z+.047,.016),(x+.029,.86*y,z+.058,.004)],12)
        for x,z,h in [(.739,-.238,.074),(.548,-.191,.084),(.482,-.194,.067),(.418,-.213,.052)]:
            y=(.209 if x>.7 else .278)*s
            cord(p,'Dental arcade',enamel,[(x,y,z+.028,.021),(x,y,z,.032),
                 (x-.009,y,z-.65*h,.018),(x-.029,y,z-h,.003)],12)
