"""Charging bull. The origin is the occipital pivot, +X points into the charge."""

from math import cos, sin, pi, tau, exp, copysign

import bpy
from mathutils import Vector


def _samples(knots, steps):
    for i in range(len(knots)-1):
        a, b = knots[max(i-1, 0)], knots[i]
        c, d = knots[i+1], knots[min(i+2, len(knots)-1)]
        for j in range(steps):
            t = j/steps
            yield tuple(q + .5*t*(r-p + t*(2*p-5*q+4*r-s + t*(3*(q-r)+s-p)))
                        for p, q, r, s in zip(a, b, c, d))
    yield knots[-1]


def _power(x, n):
    return copysign(abs(x)**n, x)


def _leather():
    mat = bpy.data.materials.new('Ox | Rhinarium • wet grain')
    mat.use_nodes = True
    mat.diffuse_color = (.018, .028, .023, 1)
    tree = mat.node_tree
    p = tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = mat.diffuse_color
    p.inputs['Roughness'].default_value = .345
    p.inputs['Coat Weight'].default_value = .26
    p.inputs['Coat Roughness'].default_value = .22
    noise = tree.nodes.new('ShaderNodeTexNoise')
    noise.location = (-560, 25)
    noise.inputs['Scale'].default_value = 69
    noise.inputs['Detail'].default_value = 4
    bump = tree.nodes.new('ShaderNodeBump')
    bump.location = (-310, 25)
    bump.inputs['Strength'].default_value = .35
    bump.inputs['Distance'].default_value = .004
    tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'], p.inputs['Normal'])
    return mat


def build(parent, m):
    materials = {**m, 'hide': _leather()}

    def loft(title, rings, slots, *, side=1, tilt=True, indices=None):
        count, n = len(rings), len(rings[0])
        verts = []
        for ring in rings:
            for x, y, z in ring:
                if tilt:
                    x, z = .8660254*x+.5*z, -.5*x+.8660254*z
                verts.append((x, side*y, z))
        faces = []
        for i in range(count-1):
            for j in range(n):
                k, l = n*i+j, n*i+(j+1)%n
                faces.append((k, l, l+n, k+n))
        faces.extend([tuple(reversed(range(n))), tuple(range(n*(count-1), n*count))])
        if side < 0:
            faces = [f[::-1] for f in faces]
        mesh = bpy.data.meshes.new('Ox | ' + title)
        mesh.from_pydata(verts, [], faces)
        for key in slots.split():
            mesh.materials.append(materials[key])
        mesh.polygons.foreach_set('use_smooth', [True]*len(faces))
        if indices is not None:
            mesh.polygons.foreach_set('material_index', indices)
        mesh.update()
        obj = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent

    def sweep(name, side, mat, knots, *, tilt=True, axis=(0,1,0), n=16, steps=5):
        rows = list(_samples(knots, steps))
        pts = [Vector(r[:3]) for r in rows]
        guide = Vector(axis)
        rings = []
        for i, (p, row) in enumerate(zip(pts, rows)):
            t = (pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
            v = t.cross(guide).normalized()
            guide = v.cross(t)
            rings.append([p + guide*(row[3]*cos(j*tau/n)) + v*(row[-1]*sin(j*tau/n))
                          for j in range(n)])
        loft(name, rings, mat, side=side, tilt=tilt)

    # Longitudinal sections in the tilted cranial plane. The bridge narrows
    # ahead of the orbit, then flares again at the lips.
    def skull(title, mat, sections):
        rings = []
        for x, w, top, low in _samples(sections, 6):
            ring = []
            for j in range(64):
                a = tau*j/64
                z = (top+low)/2 + (top-low)/2*_power(sin(a), .89)
                y = w*_power(cos(a), .91)
                if title == 'Cranium':
                    y *= 1 - .12*exp(-((x-.342)/.135)**2 - ((z-.095)/.129)**2)
                    z += .012*exp(-((x-.694)/.124)**2-(y/.214)**2)*cos(64*x-9*y*y)
                ring.append((x,y,z))
            rings.append(ring)
        loft(title, rings, mat)

    skull('Cranium', 'deep', [
        (-.76,.063,.022,-.079),(-.675,.365,.309,-.362),(-.50,.521,.444,-.488),
        (-.243,.594,.49,-.53),(.01,.579,.519,-.529),(.206,.516,.457,-.477),
        (.37,.422,.36,-.364),(.532,.333,.286,-.248),(.67,.312,.24,-.192),
        (.824,.309,.164,-.201),(.91,.223,.114,-.137),(.97,.091,.062,-.067)])
    skull('Mandible', 'deep', [
        (-.305,.19,-.327,-.407),(-.082,.434,-.175,-.568),(.184,.44,-.184,-.562),
        (.399,.316,-.15,-.466),(.623,.257,-.181,-.38),(.766,.283,-.191,-.382),
        (.891,.21,-.198,-.335),(.938,.064,-.226,-.276)])
    skull('Upper lip', 'hide', [
        (.555,.182,.046,-.177),(.684,.292,.044,-.209),(.81,.339,.032,-.23),
        (.93,.30,-.033,-.217),(1.021,.188,-.064,-.175),(1.049,.06,-.074,-.136)])

    # A single continuous wet muzzle, including recessed nostril wells and alae.
    def nares(lon, lat):
        return (((abs(lon)-.91-.2*lat)/.38)**2 + ((lat-.09)/.51)**2)**.5

    rings, ids = [], []
    n, h = 116, 52
    for i in range(h+1):
        lat = (i/h-.5)*(pi-.02)
        ring = []
        for j in range(n):
            lon = (j/n-.5)*tau
            r = nares(lon,lat)
            depth = .032*exp(-((r-1.04)/.219)**2) - .088*exp(-(r/.734)**4)
            x = .9 + (.195+depth)*_power(cos(lat)*cos(lon),.85)
            y = (.344+depth)*_power(cos(lat)*sin(lon),.855)
            z = -.003 + .173*_power(sin(lat),.83) + .042*abs(y)
            x -= .027*exp(-(y/.026)**2)*max(0, -sin(lat))
            ring.append((x,y,z))
            if i < h:
                ids.append(int(nares(lon+pi/n,lat+pi/(2*h)) < .865))
        rings.append(ring)
    loft('Muzzle • alae', rings, 'hide black', indices=ids+[0,0])

    sweep('Frontal keel',1,'paint',[
        (-.5,0,.361,.182,.04),(-.265,0,.436,.323,.094),(.02,0,.469,.339,.094),
        (.225,0,.403,.263,.096),(.44,0,.314,.16,.073),(.609,0,.256,.089,.041),
        (.785,0,.19,.005,.006)],n=28)

    for side in (-1,1):
        sweep('Auricle',side,'deep',[
            (-.216,.46,.141,.104,.063),(-.303,.617,.12,.141,.081),
            (-.437,.739,.117,.116,.054),(-.589,.831,.175,.009,.006)],axis=(0,0,1))
        sweep('Auricle • recess',side,'black',[
            (-.239,.575,.105,.023,.02),(-.313,.698,.117,.091,.031),
            (-.415,.771,.121,.062,.026),(-.568,.83,.168,.003,.002)],axis=(0,0,1))
        sweep('Masseter',side,'paint',[
            (-.53,.36,.007,.061,.114),(-.332,.455,-.092,.157,.309),
            (-.118,.471,-.154,.155,.325),(.087,.453,-.224,.109,.241),
            (.266,.362,-.253,.074,.133),(.465,.275,-.246,.009,.015)],n=28)
        sweep('Cheekbone',side,'deep',[
            (-.367,.54,.113,.026,.013),(-.142,.536,.083,.087,.083),
            (.098,.535,-.019,.084,.117),(.254,.461,-.084,.072,.094),
            (.406,.361,-.11,.055,.062),(.612,.298,-.136,.006,.005)])
        sweep('Brow crest',side,'paint',[
            (-.298,.295,.378,.062,.028),(-.071,.325,.394,.158,.131),
            (.154,.383,.315,.159,.141),(.331,.377,.235,.12,.098),
            (.472,.297,.181,.089,.078),(.56,.21,.163,.023,.022)],n=24)
        sweep('Nasal arch',side,'paint',[
            (.362,.207,.175,.064,.07),(.46,.235,.134,.102,.112),
            (.583,.224,.105,.093,.1),(.758,.212,.089,.044,.057),
            (.847,.188,.067,.009,.007)])
        sweep('Lip line',side,'black',[
            (.33,.341,-.251,.011),(.472,.305,-.218,.024),
            (.62,.292,-.19,.024),(.752,.296,-.191,.028),
            (.86,.248,-.206,.028),(.946,.148,-.202,.023),
            (.969,-.001,-.205,.019)],axis=(0,0,1))

        # Lenses integrated in the socket. Elliptical edges fall off into
        # a dark metallic eyelid with a sharply lowered inner canthus.
        eye = Vector((.345,.421,.074))
        fwd = Vector((.81,-.58,-.044)).normalized()
        normal = Vector((.56,.79,.136)).normalized()
        up = normal.cross(fwd).normalized()
        eye_rings, indices = [], []
        profile = [(1.28,-.09,0),(1.15,-.012,0),(1.02,.018,1),(.883,.024,1),
                   (.804,.018,0),(.7,.025,0),(.63,.036,1),(.475,.049,2),
                   (.30,.057,3),(.12,.06,0)]
        for i, (r,d,mat) in enumerate(profile):
            ring = []
            for j in range(32):
                a = j*tau/32
                u, v = cos(a), sin(a)
                ring.append(eye + normal*d + fwd*(r*.18*u) +
                            up*(r*.086*v*(1-.49*u*u)+.019*r*r*u*u))
            eye_rings.append(ring)
            if i:
                indices += [mat]*32
        loft('Orbital lens',eye_rings,'black deep glow eye',side=side,indices=indices+[0,0])

        # Horns sit in the parent frame, separate from the inclined skull.
        def horn(name, mat, rows, n=24):
            sweep(name, side, mat, rows, tilt=False, axis=(0,0,1), n=n)

        horn('Horn root','chrome',[
            (.021,.297,.374,.23),(.056,.427,.378,.236),
            (.09,.534,.366,.224),(.123,.583,.364,.195)])
        horn('Horn bezel','edge',[
            (.071,.475,.37,.229),(.074,.489,.37,.239),
            (.088,.533,.369,.23),(.09,.546,.367,.218)])
        horn('Horn • keratin','edge',[
            (.069,.444,.375,.213),(.123,.586,.354,.199),(.229,.749,.325,.177),
            (.38,.86,.32,.156),(.558,.918,.313,.137),(.792,.94,.323,.114),
            (.924,.94,.355,.099),(1.03,.94,.40,.083),(1.128,.937,.476,.067),
            (1.205,.932,.588,.045),(1.249,.92,.72,.023),(1.25,.91,.84,.001)], n=36)
        horn('Horn ring','deep',[
            (.136,.609,.35,.195),(.145,.624,.347,.203),
            (.157,.644,.343,.199),(.163,.654,.341,.19)])
        horn('Corona','glow',[
            (.163,.654,.341,.19),(.169,.664,.339,.196),(.175,.674,.337,.188)])
