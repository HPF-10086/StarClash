"""Inspect evaluated Alloy poses in Blender. Only the in-memory scene is advanced."""
from collections import defaultdict
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eclipse_attacks
import eclipse_endings
from alloy import array
from measure import geometry, horn_in_frame, spans


# Shot changes, impact, recoil, grip/release, collapse and recovery.
PROBES = {
    1, 43, 55, 61, 67, 79, 81, 86, 108, 140, 146, 147, 162, 177, 185, 195,
    196, 200, 201, 202, 203, 205, 209, 214, 240, 241, 250, 257, 262, 267, 284,
    356, 357, 366, 378, 383, 400, 472, 473, 494, 495, 496, 511, 513, 524, 527, 532, 535, 540,
    554, 592, 593, 615, 626, 632, 638, 643, 662, 667, 670, 677, 683, 688, 712,
}


def guard_binding(armor):
    data = armor.data.attributes
    indices = np.column_stack([array(data['Index'+str(j)].data, 'value', 1)
                               for j in range(4)]).astype(np.int32)
    weights = np.column_stack([array(data['Weight'+str(j)].data, 'value', 1)
                               for j in range(4)])
    gauge = array(data['Gauge'].data, 'value', 1)
    assert indices.min() >= 0 and indices.max() < 67*48
    assert np.allclose(weights.sum(axis=1), 1., atol=1e-6)
    return indices, weights, gauge


def guard_error(binding, evaluated_skin, vertices):
    """Recreate the expected normal-offset surface from Blender's deformed grid."""
    ids, weights, gauge = binding
    v = evaluated_skin.data.vertices
    xyz = np.einsum('ij,ijk->ik', weights, array(v, 'co')[ids])
    normal = np.einsum('ij,ijk->ik', weights, array(v, 'normal')[ids])
    return np.linalg.norm(vertices-xyz-normal*gauge, axis=1).max()


def clearance(surface, points):
    """Signed local face gap at interior points, excluding inset bevel skirts."""
    for xyz in points:
        pos, normal, _, distance = surface.find_nearest(xyz)
        yield distance if normal.dot(Vector(xyz)-pos) >= 0 else -distance


def check():
    scene = bpy.context.scene
    guards = {scene.objects[o['carrier']]: o for o in scene.objects if 'carrier' in o}
    assert len(guards) == 10 and scene.render.fps == 24
    if scene.frame_end == 240:
        eclipse_endings.build()
        eclipse_attacks.build()
    scene.frame_set(1)
    graph = bpy.context.evaluated_depsgraph_get()
    horns = {o: [t.vertices[:] for t in o.data.loop_triangles] for o in scene.objects
             if 'keratin' in o.name}
    assert len(horns) == 2
    legs, probes = {}, {}
    for skin, armor in guards.items():
        assert skin.parent == armor.parent
        if 'limb_skin' in skin:
            prefix = skin['limb_skin']+' | '
            chain = [next(o for o in skin.parent.children if o.name.startswith(prefix+k))
                     for k in ('Proximal', 'Extensor', 'Pastern', 'Foot')]
            binding = guard_binding(armor)
            legs[skin] = binding, chain, geometry(chain[-1])[0]
            probes[skin] = np.flatnonzero(binding[2].ravel() > .018)
        else:
            assert armor.modifiers[0].object == skin.modifiers[0].object
            carbon = array(armor.data.attributes['Carbon'].data, 'value', 1)
            probes[skin] = np.flatnonzero(carbon.ravel() < .98)[::9]
    assert len(legs) == 8
    issues, heights, gaps = defaultdict(list), defaultdict(list), defaultdict(list)
    joint_error = follow_error = 0.
    print('Scene', bpy.data.filepath, 'surface samples at', sorted(PROBES), flush=True)
    for f in range(1, 713):
        scene.frame_set(f)
        for skin, armor in guards.items():
            if skin in legs:
                binding, links, sole = legs[skin]
                for a, b in zip(links, links[1:]):
                    d = a.matrix_world @ Vector((1, 0, 0)) - b.matrix_world.translation
                    joint_error = max(joint_error, d.length)
                foot = links[-1].matrix_world
                z = np.asarray(foot[2])
                heights[skin].append((np.min(sole @ z[:3])+z[3], *foot.translation.xy))
            if f not in PROBES:
                continue
            ev = armor.evaluated_get(graph)
            carrier = skin.evaluated_get(graph)
            assert np.allclose(ev.matrix_world, carrier.matrix_world)
            pts = array(ev.data.vertices, 'co')
            assert np.isfinite(pts).all()
            z = np.asarray(ev.matrix_world[2])
            if np.min(pts @ z[:3])+z[3] < -.003:
                issues[skin.name+' guard below floor'].append(f)
            surface = BVHTree.FromObject(carrier, graph)
            if skin in legs:
                error = guard_error(binding, carrier, pts)
                follow_error = max(follow_error, error)
                if error > .0001:
                    issues[skin.name+' binding'].append(f)
                if surface.overlap(surface):
                    issues[skin.name+' skin fold'].append(f)
            gap = list(clearance(surface, pts[probes[skin]]))
            gaps[skin].append((min(gap), max(gap), f))
            if min(gap) < -.005:
                issues[skin.name+' exposed panel below skin'].append(f)
            if skin.name == 'Face mantle' or (skin in legs and
                    'CRIMSON' in skin.parent.name and 'Fore' in skin['limb_skin']):
                tree = BVHTree.FromObject(ev, graph)
                for horn, triangles in horns.items():
                    if horn_in_frame(horn, triangles, ev)[1].overlap(tree):
                        issues[skin.name+' armor vs horn'].append(f)
        if f % 120 == 0:
            print('Inspected', f, flush=True)
    print('All 712 frames joint error mm', round(joint_error*1000, 5))
    print(len(PROBES), 'poses GN error mm', round(follow_error*1000, 5))
    for skin, rows in gaps.items():
        low, _, f = min(rows)
        print(skin.name, 'sampled panel gap mm', round(low*1000, 2), 'at', f,
              'to', round(max(row[1] for row in rows)*1000, 2))
    for skin, rows in heights.items():
        z, x, y = np.asarray(rows).T
        plant = z <= .003
        pair = plant[:-1] & plant[1:]
        pair[np.array([240, 356, 472, 592])-1] = False  # independent cuts
        slip = np.where(pair, np.hypot(np.diff(x), np.diff(y)), 0)
        print(skin.name, 'min sole mm', round(z.min()*1000, 2), 'at', z.argmin()+1,
              'peak planted XY motion mm', round(slip.max()*1000, 2), 'at', slip.argmax()+2)
        if z.min() < -.003:
            issues[skin.name+' sole below floor'] = list(np.flatnonzero(z < -.003)+1)
    print('Review', {key: spans(value) for key, value in issues.items()}, flush=True)
    assert joint_error < .00001 and follow_error < .0001
    assert not issues, 'Inspect the frame list above'


if __name__ == '__main__':
    check()
