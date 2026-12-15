"""Two 116-frame alternate outcomes for the Eclipse web animation export.

Run build() on an in-memory copy of Eclipse.blend. No timeline changes
before frame 241, no additional objects or materials.
"""
from math import pi, radians, sin

import bpy
from mathutils import Euler, Vector as V

from blocking import align, keys, sample, smooth
from exchange import joints


# Additive surge, bow, extension and roar. The head leads the chest on the
# release. The trailing breath keeps the silhouette alive through the verdict.
WIN = [(0,0,0,0,0),(5,.61,.79,0,-18),(9,1,1,0,-24),
       (16,.55,.17,.52,-12),(25,.28,0,.96,6),(32,.23,0,1,8),
       (44,.19,0,.91,4),(51,.19,0,.94,7),(69,.13,0,.59,-9),
       (87,.17,0,.66,-2),(100,.19,0,.81,5),(115,.16,0,.68,1)]
# Forequarters go down first, rear haunches fold a few frames later.
LOSS = [(0,0,0,0,0),(5,1,.06,0,2),(11,.45,.37,.08,-12),
        (19,.13,.93,.55,-24),(23,0,1,.91,-28),(26,0,.943,1,-26),
        (31,0,.987,.965,-27),(39,0,1,1,-28),(54,0,.984,.978,-27),
        (80,0,1,1,-28),(100,0,.989,.982,-28),(115,0,.999,1,-28)]


def turn(x,y,z):
    return Euler(tuple(map(radians,(x,y,z))))


def bake(root,bull):
    def control(prefix):
        return next(o for o in root.children if o.name.startswith(prefix))
    body,head,neck=map(control,('Axial','Cranium','Atlas'))
    jaw=None if bull else next(o for o in head.children if o.get('garnet_hinge'))
    shapes=[]
    for o in root.children_recursive:
        if o.type=='MESH' and o.data.shape_keys:
            for k in o.data.shape_keys.key_blocks[1:]:
                shapes.append((k,k.value))
    legs={}
    for front,pair in ((True,'Fore'),(False,'Hind')):
        for side,label in ((1,'L'),(-1,'R')):
            links=[control(f'{pair} • {label} | {name}')
                   for name in ('Proximal','Extensor','Pastern','Foot')]
            legs[front,side]=(links,links[-1].location.copy())
    p0=body.location.copy()
    h0=head.location.copy()
    r0=body.rotation_euler.copy()
    a0=head.rotation_euler.copy()
    if bull:
        tail=next(o for o in body.children if o.name.startswith('Tail'))
        t0=tail.rotation_euler.copy()
    look=-1 if bull else 1
    for start,bull_wins in ((241,True),(357,False)):
        won=bull_wins==bull
        for t in range(116):
            frame=start+t
            push,front,rear,mouth=sample(t, WIN if won else LOSS)
            if won:
                dip,rise=front,rear
                p=p0+V((.18*push,.052*look*sin(t*.125),.126*rise-.16*dip))
                r=Euler(V(r0)+V(turn(1.6*look*sin(.143*t),3*dip-12*rise,1.9*look*push)))
                h=h0+V((.202*push-.32*rise,.066*look*sin(t*.15),(.99 if bull else .904)*rise-.35*dip))
                a=Euler(V(a0)+V(turn(4.5*look*sin(.164*t),9*dip-47*rise,look*(8+3*sin(t*.119))*rise)))
            else:
                p=p0.lerp(V((-3.64 if bull else -3.52,.024*look,1.129)),.56*front+.44*rear)
                p+=V((-.172*push,look*.14*push,.105*push))
                r=Euler(V(r0).lerp(V(turn(2*look,5,0)),rear)+V(turn(-6*look*push,15*(front-rear)-6*push,-5*look*push)))
                rest_h=V((-1.595 if bull else -1.52,.12*look,.841 if bull else .694))
                h=h0.lerp(rest_h,front)+V((-.18*push,look*.22*push,.19*push))
                a=Euler(V(a0).lerp(V(turn(4*look,9 if bull else 7,look*10)),front)+V(turn(-9*look*push,-17*push,11*look*push)))
            for obj,pos,rot in ((head,h,a),(body,p,r)):
                obj.location=pos
                obj.rotation_euler=rot
                keys(obj,frame,'location','rotation_euler')
            align(neck,p+r.to_matrix()@V((1.025,0,.016)),h+a.to_matrix()@V((-.26,0,.067)),frame)
            for (fore,side),(links,base) in legs.items():
                tip=base.copy()
                w=0.
                if won:
                    if fore and side==look:
                        step=smooth((t-4)/11)
                        tip+=V((.13*step,look*.07*step,.235*sin(pi*step)))
                else:
                    if fore:
                        w=smooth((t-(3 if side==look else 6))/15)
                        tip.x+=((-1.45 if bull else -1.08)-base.x-.134*(side!=look))*w
                        tip.y+=side*(.135 if bull else .155)*w
                    else:
                        w=smooth((t-(9 if side!=look else 11))/15)
                        tip.x+=(-5.11-.245*(side==look)-base.x)*w
                        tip.y+=side*.166*w
                joint=list(joints(240,bull,fore,side,p,r,tip))
                if not won:
                    if fore:
                        joint[1]=joint[1].lerp(V((-2.38,side*.95,.69)),w)
                        joint[2]=joint[2].lerp(tip+V((-.392,-.03*side,.27)),w)
                    else:
                        joint[1]=joint[1].lerp(V((-4.62,side*.667,.662)),w)
                        joint[2]=joint[2].lerp(tip+V((.167,-.03*side,.238)),w)
                for link,x,y in zip(links,joint,joint[1:]):
                    align(link,x,y,frame)
                links[-1].location=tip
                keys(links[-1],frame,'location')
            if bull:
                tail.rotation_euler=Euler(V(t0)+V((.16*sin(.199*t),-.16*push-.16*rear,.33*sin(.145*t))))
                keys(tail,frame,'rotation_euler')
            else:
                jaw.rotation_euler.y=radians(mouth)
                jaw.keyframe_insert('rotation_euler',index=1,frame=frame)
            effort=max(push,abs(front-rear))
            values={'Drive':.28+.51*effort if won else .6*push,
                    'Breath':.53+.39*sin(.134*t) if won else .61*push,
                    'Lift and curl':(mouth+28)/36,'Jaw fold':max(0,-mouth/28),
                    'Squint':.33*dip+.06 if won else .22*push+.99*front,
                    'Fold back':.27+.37*dip if won else .6*push+.67*front}
            for k,v in shapes:
                w=smooth(t/5)
                k.value=v+w*(values[k.name]-v)
                k.keyframe_insert('value',frame=frame)


def build():
    scene=bpy.context.scene
    scene.frame_end=472
    for name,bull in [('VIRIDIAN',True),('CRIMSON',False)]:
        scene.frame_set(240)
        root=next(o for o in scene.objects if not o.parent and name in o.name)
        bake(root,bull)
    scene.frame_set(1)
