"""Two five-second actions anchored on the last Eclipse pose."""
from math import radians, sin, pi
import bpy
from mathutils import Euler, Vector
from blocking import align, keys, sample, smooth
from exchange import joints

# Absolute frame; offsets from f240 in local forward space.
# Body x, z, pitch, lateral shift; head x, z, lateral shift, roll, pitch, yaw.
REST=(0,)*10
OX=[
    (473,*REST),
    (484,-.09,-.04,3,-.09,-.14,-.18,-.12,3,7,-3),
    (495,-.33,-.29,7,.08,-.32,-.58,.13,-5,16,7),
    (501,-.23,-.21,4,.1,-.19,-.51,.13,-2,13,8),
    (507,.39,-.12,1,-.04,.42,-.34,.08,4,8,5),
    (511,.78,-.14,2,-.04,.72,-.4,.05,6,7,2),
    (513,.79,-.14,2,-.04,.72,-.4,.05,6,7,2),
    (520,.88,-.22,5,-.1,.82,-.56,.05,6,11,1),
    (524,.92,-.17,4,-.04,.87,-.45,.09,7,10,1),
    (527,1.06,.01,-1,.01,1.01,.05,.06,-1,-6,-2),
    (531,1.15,.2,-12,.09,1.02,.65,-.05,-9,-29,-9),
    (540,.93,-.03,3,.1,.89,-.18,-.17,-4,5,-6),
    (551,.54,-.11,3,-.04,.57,-.24,.03,5,10,7),
    (571,.15,.035,-2,.08,.17,.18,.08,-2,-6,-1),
    (582,-.06,-.085,2,-.04,-.04,-.14,-.15,-6,4,-7),
    (592,*REST),(593,*REST),
    (609,.24,-.05,2,.08,.18,-.19,.16,2,5,4),
    (621,.39,-.11,3,.12,.46,-.29,.21,0,6,4),
    (626,.46,-.08,1,.1,.47,-.26,.12,0,4,1),
    (628,.46,-.08,1,.1,.47,-.26,.12,0,4,1),
    (632,.24,-.23,6,-.04,.18,-.6,.018,-16,14,-6),
    (638,.13,-.26,6,-.09,.04,-.695,-.1,-18,17,-10),
    (651,.24,-.07,2,-.04,.25,-.21,-.08,-5,4,5),
    (662,.4,-.06,1,.04,.38,-.17,.025,-3,2,8),
    (667,.43,-.05,1,.02,.4,-.16,-.08,-1,2,7),
    (669,.43,-.05,1,.02,.4,-.16,-.08,-1,2,7),
    (677,.08,-.28,7,.11,-.05,-.695,-.09,12,18,3),
    (683,-.14,-.31,7,.1,-.19,-.695,-.06,10,17,0),
    (696,-.07,-.14,3,-.06,-.12,-.42,-.1,-3,10,-6),
    (705,.05,.06,-2,.03,.04,.16,.05,2,-6,1),
    (712,*REST)
]
BEAR=[
    (473,*REST),
    (484,.065,.07,-2,.07,.064,.09,.05,2,-4,3),
    (496,-.03,-.14,3,-.05,-.08,-.22,-.11,-1,7,2),
    (505,-.06,.01,0,.08,-.19,.17,.1,6,6,16),
    (511,-.19,-.03,1,.1,-.38,.22,.2,10,14,22),
    (513,-.19,-.03,1,.1,-.38,.22,.2,10,14,22),
    (518,-.4,-.19,5,.05,-.51,.06,.13,6,19,15),
    (524,-.46,-.14,4,-.03,-.53,.09,.15,3,18,16),
    (527,-.56,.03,-4,-.06,-.66,.34,.21,7,9,13),
    (532,-.98,.35,-13,-.08,-1.11,.74,.21,11,-19,11),
    (535,-1.18,.28,-10,-.09,-1.32,.64,.13,4,-16,8),
    (540,-1.25,-.22,6,-.07,-1.25,-.28,.02,3,6,7),
    (545,-1.14,-.13,5,.04,-1.09,-.18,-.1,-3,8,-4),
    (554,-.82,.06,0,.09,-.88,.19,.04,3,-8,4),
    (571,-.38,-.09,3,-.07,-.41,-.13,.09,3,5,3),
    (585,.02,.05,-1,.01,.01,.12,-.09,-3,-5,1),
    (592,*REST),(593,*REST),
    (604,-.13,-.15,5,.06,-.08,-.24,-.09,-5,7,0),
    (615,-.12,.105,-6,-.11,-.29,.37,-.19,-8,-2,13),
    (621,.01,.14,-5,-.13,-.23,.32,-.28,-8,6,13),
    (626,-.05,.015,0,-.03,-.24,.38,-.23,8,12,17),
    (628,-.05,.015,0,-.03,-.24,.38,-.23,8,12,17),
    (633,.115,-.16,4,.05,-.13,.11,-.19,11,16,19),
    (643,.055,-.05,3,.08,-.1,-.06,.04,8,9,7),
    (651,-.07,-.16,4,.09,-.13,-.2,.09,3,13,7),
    (660,-.16,.16,-6,.09,-.32,.32,.18,9,-1,23),
    (667,-.025,.035,1,.09,-.25,.19,.18,6,11,18),
    (669,-.025,.035,1,.09,-.25,.19,.18,6,11,18),
    (679,.29,-.21,5,-.04,.04,-.22,.03,-3,19,13),
    (686,.24,-.09,3,-.04,.11,-.11,.02,1,9,3),
    (698,.08,.08,-2,.08,.03,.22,-.03,6,-7,6),
    (712,*REST)
]

# Each stride is (takeoff, contact, new horizontal offset, arc height).
STEPS={
    (True,True,-1):[(481,493,-.51,.22),(498,509,.71,.38),(540,552,.27,.26),(570,582,0,.16),
                    (607,617,.35,.24),(633,642,.04,.18),(673,682,-.25,.22),(695,704,0,.21)],
    (True,True,1):[(504,515,1.11,.34),(525,536,1.36,.29),(550,561,.64,.19),(577,589,0,.23),
                   (612,623,.48,.25),(671,684,0,.22)],
    (True,False,-1):[(489,501,.17,.22),(507,518,1.18,.34),(543,556,.43,.23),(575,587,0,.21),
                     (609,620,.46,.18),(672,682,0,.21)],
    (True,False,1):[(481,491,-.29,.22),(510,522,.89,.34),(534,547,.46,.2),(561,574,0,.27),
                    (620,632,.23,.18),(680,690,0,.16)],
    (False,True,-1):[(524,540,-1.46,.05),(551,564,-.68,.28),(574,585,0,.24),
                      (610,620,.14,.21),(670,690,.35,.05),(698,709,0,.19)],
    (False,True,1):[(514,524,-.38,.19),(527,541,-1.51,.69),(544,557,-.85,.24),(565,578,0,.24),
                     (627,643,.2,.03),(684,695,0,.19)],
    (False,False,-1):[(509,519,-.42,.24),(532,542,-1.27,.32),(558,570,-.65,.23),(577,587,0,.21),
                      (621,631,-.19,.18),(657,668,.25,.23),(690,703,0,.22)],
    (False,False,1):[(521,534,-1.17,.32),(549,560,-.64,.27),(567,581,0,.24),
                     (604,614,-.21,.2),(671,681,.19,.22),(698,710,0,.23)]
}
GRIPS=[(-1,495,511,527,540),(1,607,626,632,643),(-1,649,667,677,690)]
SNARL=[(473,0),(495,-23),(506,-4),(512,-17),(520,-25),(531,7),(540,-22),
       (557,6),(573,-13),(592,0),(593,0),(604,-22),(618,6),(627,-8),
       (639,-21),(649,-17),(660,5),(668,-8),(680,-21),(698,6),(712,0)]


def pose(f,rest,track):
    x,z,r,y,hx,hz,hy,roll,pitch,yaw=sample(f,track)
    pos,rot,head,hr=rest
    return (pos+Vector((x,y,z)),Euler(Vector(rot)+Vector((-.69*y,radians(r),.46*y))),
            head+Vector((hx,hy,hz)),Euler(Vector(hr)+Vector(tuple(map(radians,(roll,pitch,yaw))))))


def stride(f,bull,fore,side,rest,ox):
    point,angle=rest[0].copy(),Vector(rest[1])
    dx=0
    for start,stop,target,lift in STEPS[bull,fore,side]:
        if f<=start:
            break
        if f<stop:
            u=(f-start)/(stop-start)
            angle.y+=(.17 if target>dx else -.11)*sin(2*pi*u)*sin(pi*u)
            point.z+=lift*sin(pi*u)**1.34
            dx+=(target-dx)*smooth(u)
            break
        dx=target
    point.x+=dx
    if not bull and fore:
        for s,begin,hit,end,land in GRIPS:
            if s!=side or not begin<f<land:
                continue
            up=smooth((f-begin)/(hit-begin))
            down=smooth((f-end)/(land-end))
            weight=up*(1-down)
            _,_,h,hr=ox
            pivot=h+hr.to_matrix()@Vector((.97,-side*1.26,.657))
            point=point.lerp(Vector((-pivot.x,-pivot.y,pivot.z-.002)),weight)
            angle=angle.lerp(Vector((-hr.x,-hr.y,hr.z)),weight)
            arc=sin(pi*up)
            release=sin(pi*down)
            point+=Vector((.097*arc+.14*release,side*(.51*arc+.57*release),
                           (1.04 if f<593 else 1.53)*arc+.86*release))
            angle+=Vector((-.18*side*arc,.44*arc+.29*release,side*.24*(arc+release)))
    return point,Euler(angle)


def build():
    scene=bpy.context.scene
    scene.frame_set(240)
    rigs=[]
    for bull,label in [(True,'VIRIDIAN'),(False,'CRIMSON')]:
        root=next(o for o in scene.objects if not o.parent and label in o.name)
        def find(prefix):
            return next(o for o in root.children if o.name.startswith(prefix))
        body,neck,head=find('Axial'),find('Atlas'),find('Cranium')
        rest=(body.location.copy(),body.rotation_euler.copy(),head.location.copy(),head.rotation_euler.copy())
        legs=[]
        for front,pair in ((True,'Fore'),(False,'Hind')):
            for side,mark in ((-1,'R'),(1,'L')):
                nodes=[find(f'{pair} • {mark} | {suffix}') for suffix in ('Proximal','Extensor','Pastern','Foot')]
                foot=nodes[-1]
                legs.append((front,side,nodes,(foot.location.copy(),foot.rotation_euler.copy())))
        rigs.append((body,neck,head,rest,legs))
    tail=bpy.data.objects['Tail · whip']
    base=Vector(tail.rotation_euler)
    jaw=bpy.data.objects['Garnet | mandible']
    for frame in range(473,713):
        ox=pose(frame,rigs[0][3],OX)
        for bull,(body,neck,head,rest,legs) in zip((True,False),rigs):
            p,r,h,hr=ox if bull else pose(frame,rest,BEAR)
            for obj,pos,rot in ((body,p,r),(head,h,hr)):
                obj.location=pos
                obj.rotation_euler=rot
                keys(obj,frame,'location','rotation_euler')
            align(neck,p+r.to_matrix()@Vector((1.025,0,.016)),h+hr.to_matrix()@Vector((-.26,0,.067)),frame)
            for front,side,nodes,rest_foot in legs:
                point,angle=stride(frame,bull,front,side,rest_foot,ox)
                chain=joints(frame,bull,front,side,p,r,point)
                for part,start,end in zip(nodes,chain,chain[1:]):
                    align(part,start,end,frame)
                foot=nodes[-1]
                foot.location=point
                foot.rotation_euler=angle
                keys(foot,frame,'location','rotation_euler')
        u=((frame-473)%120)/119
        tail.rotation_euler=Euler(base+sin(pi*u)*Vector((.21*sin(u*17),.16*sin(u*23),.31*sin(u*18))))
        keys(tail,frame,'rotation_euler')
        jaw.rotation_euler.y=radians(sample(frame,SNARL)[0])
        jaw.keyframe_insert('rotation_euler',index=1,frame=frame)
    for data in bpy.data.shape_keys:
        for k in data.key_blocks:
            if k.name in ('Jaw fold','Squint','Lift and curl','Fold back','Drive','Breath'):
                original=k.value
                for f,a in SNARL:
                    strength=min(1,abs(a)/25)
                    k.value={'Jaw fold':max(0,-a/28),'Squint':.14+.28*strength,
                             'Lift and curl':(a+28)/36,'Fold back':.19+.63*strength,
                             'Drive':.25+.73*strength,'Breath':.58+.38*strength}[k.name]
                    if f in (473,592,593,712):
                        k.value=original
                    k.keyframe_insert('value',frame=f)
    # The bull tucks this leg under its ribs on the second stagger.
    fold=scene.objects['Thoracic • L.001'].modifiers['Elbow clearance']
    for f,value in ((670,0.),(675,.95),(683,.95),(688,0.)):
        fold.factor=value
        fold.keyframe_insert('factor',frame=f)
    scene.frame_set(1)
