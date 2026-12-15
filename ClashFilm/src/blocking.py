"""24 fps stunt timing. Positions in each performer's own forward coordinate system."""
from math import sin, cos, pi, sqrt, radians
from mathutils import Vector as V, Euler, Matrix
from forge import obj, section, leg, body, palette
import emerald, garnet

def smooth(t):
    t=max(0,min(1,t))
    return t*t*(3-2*t)

def sample(f,poses):
    if f<=poses[0][0]: return poses[0][1:]
    if f>=poses[-1][0]: return poses[-1][1:]
    i=next(i for i in range(len(poses)-1) if poses[i+1][0]>=f)
    a,b,c,d=[poses[min(max(j,0),len(poses)-1)] for j in range(i-1,i+3)]
    dt=c[0]-b[0]
    u=(f-b[0])/dt
    def rate(v,w,x,l,r):
        if (w-v)*(x-w)<=0:return 0.
        return 2/(l/(w-v)+r/(x-w))
    vals=[]
    for j in range(1,len(b)):
        m=rate(a[j],b[j],c[j],b[0]-a[0],dt)
        n=rate(b[j],c[j],d[j],dt,d[0]-c[0])
        vals.append(b[j]+(c[j]-b[j])*smooth(u)+dt*u*(1-u)*((1-u)*m-u*n))
    return tuple(vals)

# frame, center x, height, pitch, head x, head height, head pitch, yaw, roll
OX=[
 (1,-3.65,1.94,3,2.06,1.71,1,-6,-3),
 (24,-3.60,1.99,2,2.09,1.81,-4,-9,1),
 (45,-3.68,1.91,5,2.09,1.64,3,-4,2),
 (57,-3.87,1.74,9,2.03,1.24,14,-8,-5),
 (65,-3.82,1.72,9,2.12,1.23,13,-6,-3),
 (72,-3.59,1.81,6,2.07,1.38,9,-2,2),
 (80,-2.94,1.86,5,2.11,1.43,8,0,0),
 (82,-2.79,1.8,7,2.10,1.25,10,0,1),
 (88,-2.78,1.68,10,2.08,1.02,14,0,5),
 (100,-2.83,1.71,9,2.09,1.08,13,1,3),
 (112,-2.74,1.76,8,2.14,1.19,11,2,2),
 (123,-2.59,1.81,8,2.13,1.28,9,0,-2),
 (132,-2.54,1.75,10,2.16,1.15,11,-2,-4),
 (140,-2.69,1.69,11,2.09,1.03,15,-4,1),
 (146,-2.52,1.95,2,2.12,1.65,-3,-4,-3),
 (151,-2.51,2.09,-6,2.02,2.22,-23,-10,-9),
 (161,-2.75,1.93,3,2.12,1.71,0,-6,-5),
 (173,-2.87,1.84,6,2.11,1.47,8,-2,3),
 (186,-2.9,1.88,4,2.09,1.65,4,-2,0),
 (195,-2.95,1.82,7,2.09,1.37,8,1,2),
 (199,-3.08,1.72,9,2.03,1.14,14,-6,-11),
 (208,-3.42,1.69,10,2.07,1.15,14,-10,-12),
 (218,-3.61,1.82,6,2.12,1.47,7,-9,-4),
 (235,-3.52,1.94,3,2.1,1.74,-3,-4,3),
 (240,-3.48,1.91,4,2.11,1.66,2,-5,2)]
GRIZZLY=[
 (1,-3.61,1.89,4,2.02,1.71,2,6,2),
 (19,-3.54,1.97,2,2.06,1.94,-8,10,4),
 (37,-3.46,1.91,4,2.12,1.79,2,5,0),
 (57,-3.51,1.78,6,2.07,1.57,6,9,-4),
 (67,-3.41,1.83,4,2.06,1.67,0,9,-1),
 (76,-3.18,2.01,-1,1.97,2.04,-3,-3,4),
 (81,-3.06,1.91,4,2.01,1.86,7,-3,4),
 (86,-3.03,1.80,7,2.05,1.65,10,-2,1),
 (100,-3.09,1.82,7,2.11,1.72,8,1,3),
 (112,-3.21,1.85,4,2.09,1.82,6,3,0),
 (124,-3.37,1.81,6,2.12,1.74,8,4,-2),
 (139,-3.32,1.74,9,2.08,1.58,11,0,-3),
 (146,-3.41,1.91,1,2,1.89,3,-1,3),
 (154,-3.79,2.04,-4,1.95,2.13,-14,12,8),
 (161,-4.04,1.67,8,2.01,1.41,9,11,7),
 (170,-3.97,1.85,5,2.09,1.82,-4,8,3),
 (178,-3.97,1.94,2,2.07,2.06,-11,6,0),
 (185,-3.91,1.71,9,2.11,1.53,5,6,-5),
 (191,-3.51,1.89,3,2.13,1.83,-1,8,-3),
 (196,-2.99,1.9,4,2.02,1.79,2,6,4),
 (202,-2.85,1.75,7,2.08,1.49,9,10,6),
 (210,-2.87,1.68,8,2.12,1.43,6,10,-1),
 (220,-3.06,1.83,4,2.09,1.74,-3,8,1),
 (234,-3.21,1.98,2,2.03,2.08,-13,8,0),
 (240,-3.23,1.96,2,2.04,2.02,-10,7,1)]

def posture(f,bull):
    x,z,p,hx,hz,hp,yaw,roll=sample(f,OX if bull else GRIZZLY)
    sign=1 if bull else -1
    z+=.013*sin(f*.24+sign)
    hz+=.017*cos(f*.217+sign)
    pos=V((x,.041*cos(.091*f+sign),z))
    rot=Euler((.046*sin(f*.081),radians(p),.042*sin(f*.073+sign)))
    head=V((x+hx,.095*sin(f*.099+sign),hz))
    strain=smooth((f-57)/21)*smooth((163-f)/13)
    recoil=smooth((f-178)/15)*smooth((219-f)/17)
    if bull:
        backoff=smooth((f-150)/15)*smooth((194-f)/10)
        pos.x-=.427*backoff
        head.x-=.5*backoff
        head.z-=.113*backoff
        roll+=strain*7-recoil*4
        yaw-=strain*3
        head.z-=.044*strain
    else:
        pos.x-=.55*strain+.343*recoil
        head.z+=.121+.248*strain+.369*recoil
        head.x-=.811*strain+.643*recoil
        head.y+=.046*strain-.279*recoil
        yaw+=13+6*strain+4*recoil+4*sin(f*.082)+5*smooth((f-161)/12)*smooth((192-f)/12)
        hp+=4*strain+5*recoil
    hr=Euler(tuple(map(radians,(roll,hp,yaw))))
    return pos,rot,head,hr

def horn(f,side):
    _,_,h,r=posture(f,True)
    return h+r.to_matrix()@V((1.03,side*.94,.4))

def keys(o,f,*attrs):
    for attr in attrs: o.keyframe_insert(data_path=attr,frame=f,group=o.name)

def align(o,a,b,f):
    axis=b-a
    x=axis.normalized()
    z=x.cross(V((0,1,0))).normalized()
    y=z.cross(x)
    q=Matrix((x,y,z)).transposed().to_quaternion()
    if f!=1 and o.rotation_quaternion.dot(q)<0:q.negate()
    o.rotation_mode='QUATERNION'
    o.location=a
    o.rotation_quaternion=q
    o.scale.x=axis.length
    keys(o,f,'location','rotation_quaternion','scale')

# Stance x in world forward units, step intervals and heights. Legs only move between plants.
TRACKS={
(True,True,-1):(-1.81,[(42,49,-1.56,.28),(50,56,-2.45,.062),(66,76,-.91,.35),(117,127,-.61,.21),(151,160,-1.55,.31),(182,191,-1.28,.15),(196,206,-1.62,.19),(210,217,-1.73,.18)]),
(True,True,1):(-2.47,[(57,66,-2.75,.15),(70,81,-1.82,.39),(103,114,-1.42,.2),(144,155,-1.57,.28),(201,211,-2.42,.27)]),
(True,False,-1):(-5.59,[(54,62,-5.78,.14),(74,85,-4.72,.33),(105,118,-4.47,.21),(129,138,-4.32,.12),(158,169,-5.13,.16),(198,208,-5.66,.26)]),
(True,False,1):(-4.59,[(47,56,-5.04,.22),(62,70,-4.67,.29),(78,89,-3.72,.23),(125,134,-3.54,.19),(149,161,-4.21,.21),(193,202,-4.37,.29),(213,223,-4.59,.17)]),
(False,True,-1):(-1.92,[(24,36,-1.57,.24),(60,72,-1.34,.4),(149,161,-2.26,.01),(184,194,-1.14,.41),(212,223,-1.43,.26)]),
(False,True,1):(-2.52,[(43,55,-2.08,.22),(65,76,-1.27,.27),(104,117,-1.6,.17),(143,156,-2.73,.32),(186,199,-1.66,.01),(207,215,-1.37,.24)]),
(False,False,1):(-5.58,[(32,43,-5.38,.19),(65,75,-5.01,.16),(123,134,-5.38,.15),(146,155,-5.98,.24),(189,199,-4.98,.28),(217,231,-5.21,.19)]),
(False,False,-1):(-4.61,[(47,58,-4.68,.17),(75,82,-4.14,.23),(110,120,-4.38,.16),(151,161,-4.99,.25),(181,189,-4.66,.21),(195,207,-3.83,.23),(219,230,-4.13,.15)])}

def foot(f,bull,front,s):
    x,steps=TRACKS[bull,front,s]
    height=.217 if bull else .208
    z=height
    pitch=0.
    for lo,hi,target,lift in steps:
        if f<=lo: break
        if f<hi:
            u=(f-lo)/(hi-lo)
            pitch=(.24 if target>x else -.16)*sin(2*pi*u)*sin(pi*u)
            x+=(target-x)*smooth(u)
            z+=lift*sin(pi*u)**1.35
            break
        x=target
    y=s*((.69 if bull else .866) if front else (.602 if bull else .682))
    if not bull and front and s==1:
        x+=.21 * (1-smooth((f-104)/13))
    if bull and front:
        x+=.267 if s==-1 else -.313
    p=V((x,y,z))
    rot=V((0,pitch,s*.065))
    if not bull and front:
        # Lock the proximal pad on the horn. Near paw counters on the second contact.
        _,_,h,hr=posture(f,True)
        g=h+hr.to_matrix()@V((.97,-s*1.26,.657))
        center=V((-g.x,-g.y,g.z))
        bind=V((-hr.x,-hr.y,hr.z))
        if s==-1 and 64<f<161:
            weight=smooth((f-64)/17)*smooth((161-f)/15)
            wind=sin(pi*smooth((f-64)/17))
            release=sin(pi*smooth((f-146)/15))
            p=p.lerp(center,weight)+V((.14*wind+.069*release,-.32*wind-.41*release,1.08*wind+1.05*release))
            rot=rot.lerp(bind,weight)+V((0,.46*wind+.26*release,-.21*wind-.23*release))
        if s==1 and 180<f<211:
            w=smooth((f-180)/16)*smooth((211-f)/10)
            wind=sin(pi*smooth((f-180)/16))
            release=sin(pi*smooth((f-201)/10))
            p=p.lerp(center,w)+V((.138*wind,.49*wind+.46*release,.954*wind+.96*release))
            rot=rot.lerp(bind,w)+V((0,.57*wind+.20*release,.23*wind+.12*release))
    return p,Euler(rot)

def limb(a,tip,bull,front):
    # Fold at the elbow or stifle, then solve the two distal links.
    x,y,z=tip-a
    if front:
        raised=smooth((tip.z-.35)/1.2)
        reach=smooth((x-.3)/1.73)
        wrist=tip+V((-.175-.16*reach-.17*raised,-.088*y,.42-.09*reach-.31*raised))
        # Distribute reach over both links. A bent wrist must not collapse the radius.
        axis=wrist-a
        v=axis.normalized()
        mid=a+axis*.515
        elbow=mid+v.cross(V((0,1,0)))*(-min(.424,.20+.34*max(0.,1.46-axis.length)))+V((0,.15*y,0))
    else:
        elbow=a+V((.413+.315*x,y*.28,-.647+.36*(tip.z-.21)))
        wrist=tip+V((-.154-.058*x,-.11*y,.497-.21*(tip.z-.21)))
    return a,elbow,wrist,tip

class Performer:
    def __init__(self,bull):
        self.bull=bull
        label='01   VIRIDIAN    /    Bull' if bull else '02   CRIMSON    /    Grizzly'
        self.col=section(label)
        m=palette(bull)
        root=self.root=obj(label)
        if not bull: root.rotation_euler.z=pi
        self.torso,self.neck,self.tail=body(root,m,bull)
        self.head=obj('Cranium pivot',None,root)
        self.jaw=(emerald if bull else garnet).build(self.head,m)
        if not bull: self.head.scale=(1.095,1.162,1.12)
        self.legs={(front,s):leg(root,m,bull,front,s) for front in (True,False) for s in (-1,1)}
        self.links={}

    def pose(self,f):
        bull=self.bull
        pos,r,h,hr=posture(f,bull)
        self.torso.location=pos
        self.torso.rotation_euler=r
        keys(self.torso,f,'location','rotation_euler')
        self.head.location=h
        self.head.rotation_euler=hr
        keys(self.head,f,'location','rotation_euler')
        align(self.neck,pos+r.to_matrix()@V((1.025,0,.016)),h+hr.to_matrix()@V((-.26,0,.067)),f)
        if bull:
            self.tail.rotation_euler=(.25*sin(f*.131),.19*sin(f*.109)-.14,.30*sin(f*.13))
            keys(self.tail,f,'rotation_euler')
        elif self.jaw:
            a=sample(f,[(1,-8),(13,2),(24,5),(47,-11),(66,-9),(76,7),(82,1),(95,-4),
                 (118,6),(135,-10),(147,8),(160,-13),(175,5),(185,-6),(195,6),(207,-11),(233,11),(240,7)])[0]
            self.jaw.rotation_euler.y=radians(a)
            keys(self.jaw,f,'rotation_euler')
        for (front,s),parts in self.legs.items():
            tip,tr=foot(f,bull,front,s)
            attach=V((.84,s*(.575 if bull else .632),.112)) if front else V((-1.11,s*.46,-.072))
            a=pos+r.to_matrix()@attach
            # Scapula follows the leading paw; prevent a stretched forearm at maximum reach.
            if front:
                a.x+=.171*(tip.x-a.x-.46)
                a.z+=.102*(tip.z-.21)
                a.y+=.10*(tip.y-a.y)
                if not bull:a.y+=s*(.046+.12*smooth((tip.z-.25)/.83))
            joints=limb(a,tip,bull,front)
            if not bull and front:
                lift=smooth((tip.z-.22)/.65)
                joints[1].y+=s*(.121+.214*lift)
                joints[2].y+=s*(.074+.128*lift)
                if s==1:
                    brace=smooth((f-59)/13)*smooth((123-f)/25)
                    joints[0].x-=.23*brace
                    joints[1].x-=.167*brace
                    joints[1].y+=.117*brace
            for part,start,end in zip(parts,joints,joints[1:]):
                align(part,start,end,f)
            p=parts[-1]
            p.location=tip
            p.rotation_euler=tr
            keys(p,f,'location','rotation_euler')
            self.links[front,s]=joints
