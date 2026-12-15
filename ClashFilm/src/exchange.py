"""Bake the two quadrupeds together, in their respective +X forward spaces."""
from math import pi, radians, sin

import bpy
from mathutils import Euler, Matrix, Vector as V

from blocking import foot, limb, posture, sample, smooth


# Short ramps in stunt time. The camera, sound and contact frame numbers stay fixed.
TIME = [
    (1,1), (2,2), (57,57), (65,65), (72,70.7), (77,75.6), (81,81),
    (82,81.05), (83,81.3), (89,89), (96,96), (129,129), (136,136),
    (141,140), (146,146), (147,146.48), (152,152), (155,155.15), (159,158.83),
    (161,161), (162,161.21), (168,168), (176,176), (184,184),
    (190,188.9), (196,196), (197,196.09), (201,201), (204,204.22), (208,207.51),
    (211,211), (212,211.36), (219,219), (230,230), (239,239), (240,240),
]

# Additive centre of mass (m) and roll, pitch, yaw (degrees).
# Shift weight over the planted side before reaching with the other shoulder.
BEAR = [
    (1,0,0,0,0,0,0), (19,.03,.06,.03,1,-1,1), (31,.05,.08,-.03,2,1,2),
    (45,.02,-.08,0,-1,0,-2), (60,-.08,-.045,-.08,0,2,-2),
    (68,-.025,.035,-.03,1,1,-1), (76,.09,.085,.045,3,-2,4),
    (81,.03,.045,0,1,1,3), (86,-.07,.02,-.075,-3,2,-1),
    (94,.02,-.08,.035,-2,-1,1), (103,.085,-.07,-.035,-1,1.4,3),
    (113,-.02,-.1,.02,-1,-1,1), (123,-.075,.064,-.04,2,1,-2),
    (132,.02,.1,.025,3,-1,2), (140,.07,.015,-.055,-2,1,3),
    (146,.005,0,.025,0,-1,1), (153,-.09,-.11,.06,-4,-2,-5),
    (161,-.035,-.04,-.07,-2,2,-2), (166,.04,.048,.03,2,-.5,1),
    (176,0,.02,0,0,0,0), (185,-.095,.05,-.07,2,1,2),
    (191,.015,-.06,.055,-3,-2,-4), (196,.04,-.035,0,-1,1,-2),
    (201,.095,.06,-.045,3,2,-3), (206,.045,.08,.02,1,-1,1),
    (211,.035,.01,-.06,-2,2,2), (216,-.015,-.055,.025,-1,-.5,0),
    (225,-.02,.04,0,1,.5,1), (240,0,0,0,0,0,0),
]
BULL = [
    (1,0,0,0,0,0,0), (18,-.04,-.05,.015,-1,-.7,-1),
    (34,.045,.045,-.035,1,1,1), (48,-.02,.08,.01,1,0,1),
    (61,-.085,-.02,-.07,-1,1,0), (67,-.04,-.055,-.06,-2,.5,-1),
    (76,.105,-.03,.04,-1,-1,1), (81,.035,0,0,1,.5,0),
    (86,.09,-.06,-.08,3,2,2), (95,-.045,.035,.02,-1,-1,-2),
    (104,-.095,.085,-.035,-3,1,-2), (114,.085,.015,.04,-1,-1,1),
    (124,.04,-.09,-.045,2,1,2), (132,-.025,-.1,.01,3,-.5,1),
    (140,-.095,.03,-.07,-2,1,-2), (146,.04,.03,.055,-2,-2,-2),
    (152,.08,.11,.07,-3,-2,-3), (161,-.055,.015,-.04,1,1,1),
    (173,0,-.05,.015,-1,0,0), (188,.075,.055,.025,1,-1,1),
    (196,.025,0,0,0,.5,0), (202,-.10,-.06,-.06,-3,1,3),
    (210,-.055,-.065,-.055,-1,1,2), (216,.02,.05,.03,2,-1,-1),
    (227,.055,.035,0,1,0,0), (240,0,0,0,0,0,0),
]


def pose(f, bull, head_keys):
    pos, rot, _, _ = posture(f, bull)
    # Use the actual studio head keys, including the later silhouette corrections.
    h, hr = (V([curve.evaluate(f) for curve in channels]) for channels in head_keys)
    track = BULL if bull else BEAR
    x,y,z,roll,pitch,yaw = sample(f, track)
    breath = .016*sin(.27*f + (0 if bull else 2.5))
    pos += V((x, y, z+breath))
    rot = Euler(V(rot) + V(tuple(map(radians, (roll, pitch, yaw)))))
    # Momentum continues through the neck after the torso has braced.
    dx,dy,dz,r,p,a = sample(f-1.65, track)
    h += V((min(dx, .022), .77*dy, .86*dz+.5*breath))
    hr += V(tuple(map(radians, (1.24*r, 1.4*p, .9*a))))
    return pos, rot, h, Euler(hr)


def grasp(f, side, ox, tip, angle):
    start, hit, end, land = (64,81,146,161) if side < 0 else (180,196,201,211)
    if side > 0 and f > 205:
        # The old recovery step started while the paw was still over the horn.
        # Commit directly to that footprint at the splash cue instead.
        planted, flat = foot(215, False, True, side)
        settle = smooth((f-205)/(land-205))
        tip[:] = tip.lerp(planted,settle)
        angle[:] = V(angle).lerp(V(flat),settle)
    if not start < f < land:
        return
    approach, release = smooth((f-start)/(hit-start)), smooth((f-end)/(land-end))
    weight = approach*(1-release)
    wind, follow = sin(pi*approach), sin(pi*release)
    pivot = V((.97, -side*1.26, .657))
    _, _, h, hr = posture(f, True)
    _, _, head, rot = ox
    delta = head + rot.to_matrix()@pivot - h - hr.to_matrix()@pivot
    dr = V(rot)-V(hr)
    # Mirror the horn transform into the grizzly's local space. Sink the pad
    # another two millimetres at contact, relaxing before the release.
    load = smooth((f-hit+1)/1.8)*smooth((end-f)/4)
    if side < 0:
        load *= sample(f, [(82,1), (95,.25), (104,.9), (114,.3), (123,.83),
                           (132,.4), (141,1)])[0]
    tip += V((-delta.x, -delta.y, delta.z-.002*load))*weight
    dr = V((-dr.x, -dr.y, dr.z))*weight
    tip += V((-.115*wind+.07*follow, side*(.105*wind+.055*follow), .085*wind))
    if side > 0:
        # Sweep outboard and under the eye line on the return.
        tip.y += .18*follow
        tip.z -= .62*follow**2
    angle.x += dr.x + side*(.17*wind-.12*follow)
    angle.y += dr.y - .105*wind
    angle.z += dr.z + side*.125*wind


def joints(f, bull, front, s, pos, rot, tip):
    # Keep the sculpt's attachment offsets and travel limits from Performer.pose.
    attach = V((.84,s*(.575 if bull else .632),.112)) if front else V((-1.11,s*.46,-.072))
    a = pos + rot.to_matrix()@attach
    if front:
        a.x += .171*(tip.x-a.x-.46)
        a.z += .102*(tip.z-.21)
        a.y += .1*(tip.y-a.y)
        if not bull:
            a.y += s*(.046+.12*smooth((tip.z-.25)/.83))
    chain = limb(a,tip,bull,front)
    if not bull and front:
        lift = smooth((tip.z-.22)/.65)
        chain[1].y += s*(.121+.214*lift)
        chain[2].y += s*(.074+.128*lift)
        if s==1:
            brace = smooth((f-59)/13)*smooth((123-f)/25)
            chain[0].x -= .23*brace
            chain[1].x -= .167*brace
            chain[1].y += .117*brace
    return chain


def channels(obj, path):
    return sorted((c for c in obj.animation_data.action.fcurves if c.data_path == path),
                  key=lambda c: c.array_index)


def build():
    scene = bpy.context.scene
    rigs = {}
    for bull, name in [(True,'VIRIDIAN'), (False,'CRIMSON')]:
        root = next(o for o in scene.objects if not o.parent and name in o.name)
        def find(prefix):
            return next(o for o in root.children if o.name.startswith(prefix))
        head = find('Cranium')
        legs = {}
        for front, pair in [(True,'Fore'),(False,'Hind')]:
            for side, label in [(-1,'R'),(1,'L')]:
                legs[front,side] = [find(f'{pair} • {label} | {part}')
                                    for part in ('Proximal','Extensor','Pastern','Foot')]
        rigs[bull] = (find('Axial'),find('Atlas'),head,legs,
                      [channels(head, path) for path in ('location','rotation_euler')])

    # Read the entire old performance before changing a single curve.
    values = {}
    def key(obj, path, value):
        values.setdefault((obj,path), []).append(value)

    def span(obj, start, end):
        axis = end-start
        x = axis.normalized()
        z = x.cross(V((0,1,0))).normalized()
        q = Matrix((x,z.cross(x),z)).transposed().to_quaternion()
        previous = values.get((obj,'rotation_quaternion'))
        if previous and previous[-1].dot(q)<0:
            q.negate()
        key(obj,'location',start)
        key(obj,'rotation_quaternion',q)
        key(obj,'scale',(axis.length,1,1))

    for frame in range(1,241):
        f, = sample(frame, TIME)
        ox = pose(f, True, rigs[True][-1])
        for bull, (body,neck,head,legs,source) in rigs.items():
            pos,rot,h,hr = ox if bull else pose(f,False,source)
            for obj, p, r in ((body,pos,rot),(head,h,hr)):
                key(obj,'location',p)
                key(obj,'rotation_euler',r)
            span(neck,pos+rot.to_matrix()@V((1.025,0,.016)),h+hr.to_matrix()@V((-.26,0,.067)))
            for (front,s), controls in legs.items():
                tip, angle = foot(f,bull,front,s)
                if not bull and front:
                    grasp(f, s, ox, tip, angle)
                if bull and front and s==-1 and 50<f<56:
                    tip.z += .025*sin(pi*(f-50)/6)
                chain = joints(f,bull,front,s,pos,rot,tip)
                for obj, a, b in zip(controls, chain, chain[1:]):
                    span(obj,a,b)
                key(controls[-1],'location',tip)
                key(controls[-1],'rotation_euler',angle)
    for (obj,path), rows in values.items():
        for curve in channels(obj,path):
            for point, row in zip(curve.keyframe_points, rows, strict=True):
                point.co.y = row[curve.array_index]
                point.interpolation = 'LINEAR'
            curve.update()
    scene.frame_set(1)
