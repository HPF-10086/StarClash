"""Run with blender -b Crossfire.blend -P src/measure.py. Reads the baked scene only."""
from collections import defaultdict
from math import degrees

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def spans(frames):
    runs = []
    for f in sorted(set(frames)):
        if runs and f == runs[-1][1] + 1:
            runs[-1][1] = f
        else:
            runs.append([f, f])
    return ','.join(str(a) if a == b else f'{a}-{b}' for a, b in runs) or 'none'


def geometry(parent):
    """Cache rigid mesh children in the frame of their shared animation control."""
    vertices, triangles = [], []
    for child in parent.children:
        if child.type != 'MESH':
            continue
        offset = len(vertices)
        data, transform = child.data, child.matrix_local.copy()
        vertices.extend(transform @ v.co for v in data.vertices)
        triangles.extend(tuple(offset + i for i in t.vertices) for t in data.loop_triangles)
    return np.array(vertices), BVHTree.FromPolygons(vertices, triangles, all_triangles=True)


def horn_in_frame(horn, triangles, target):
    transform = target.matrix_world.inverted() @ horn.matrix_world
    vertices = [transform @ v.co for v in horn.data.vertices]
    return vertices, BVHTree.FromPolygons(vertices, triangles, all_triangles=True)


def vertical_fit(surface, horn_points, horn_bvh, paw_points, foot, horn):
    """Compare both sets of vertices along local Z, including narrow claw tips."""
    relative = foot.matrix_world.inverted() @ horn.matrix_world
    up = relative.to_3x3().col[2]
    # BVHTree returns distances in the paw control's scaled local space.
    unit = up.length
    gaps = []
    for i, v in enumerate(horn_points):
        _, _, _, distance = surface.ray_cast(v-up, up, 2*unit)
        if distance is not None:
            gaps.append((distance/unit-1, horn.data.vertices[i].co.x))
    inv = relative.inverted()
    for v in paw_points:
        _, _, _, distance = horn_bvh.ray_cast(v+up, -up, 2*unit)
        if distance is not None:
            gaps.append((distance/unit-1, (inv @ v).x))
    return min(gaps, default=(float('inf'), 0))


def inspect():
    scene = bpy.context.scene
    scene.frame_set(1)
    legs, soles, skulls = {}, {}, {}
    for name, code in [('VIRIDIAN', 'ox'), ('CRIMSON', 'bear')]:
        root = next(o for o in scene.objects if name in o.name and o.parent is None)
        skulls[code] = next(o for o in root.children if o.name.startswith('Cranium'))
        for part in ['Fore', 'Hind']:
            for side in ['R', 'L']:
                prefix = part + ' • ' + side + ' | '
                controls = [next(o for o in root.children if o.name.startswith(prefix + label))
                            for label in ('Proximal', 'Extensor', 'Pastern', 'Foot')]
                key = code + '.' + part + '.' + side
                legs[key] = controls
                soles[key] = geometry(controls[-1])
    jaw = next(o for o in skulls['bear'].children if o.get('garnet_hinge'))
    face = [(part, geometry(part)[1]) for part in (skulls['bear'], jaw)]
    horns = [o for o in skulls['ox'].children if 'keratin' in o.name]
    horns.sort(key=lambda o: sum(v.co.y for v in o.data.vertices))
    assert len(horns) == 2
    triangles = {horn: [tuple(t.vertices) for t in horn.data.loop_triangles] for horn in horns}
    scene.frame_set(81)
    near_first = legs['bear.Fore.L'][-1].matrix_world.translation.z > legs['bear.Fore.R'][-1].matrix_world.translation.z
    windows = [(81,146), (196,201)]
    if not near_first:
        windows.reverse()
    strike = [(name, *window) for name, window in zip(('bear.Fore.L','bear.Fore.R'), windows)]
    wrists = {ctrl:geometry(ctrl)[1] for name, _, _ in strike for ctrl in legs[name][1:3]}
    points = {name:list(map(Vector, soles[name][0])) for name, _, _ in strike}
    heights, feet, lengths, angles = (defaultdict(list) for _ in range(4))
    contacts, face_hits, wrist_hits = defaultdict(list), defaultdict(list), defaultdict(list)
    fit = defaultdict(list)
    previous = {}
    separation = 0.
    for f in range(1, 241):
        scene.frame_set(f)
        for name, chain in legs.items():
            foot = chain[-1].matrix_world
            feet[name].append(tuple(foot.translation.xy))
            z = np.asarray(foot[2])
            heights[name].append(np.min(soles[name][0] @ z[:3]) + z[3])
            for start, end in zip(chain, chain[1:]):
                trans = start.matrix_world
                joint = name + '.' + start.name.split('| ')[1].split('.')[0]
                lengths[joint].append((end.matrix_world.translation-trans.translation).length)
                residual = (trans @ Vector((1,0,0)) - end.matrix_world.translation).length
                separation = max(separation, residual)
                q = trans.to_quaternion()
                if f != 1:
                    a = degrees(previous[joint].rotation_difference(q).angle)
                    angles[joint].append(min(a, 360-a))
                previous[joint] = q
        for horn, (limb, first, last) in zip(horns, strike):
            tris = triangles[horn]
            for part, surface in face:
                _, test = horn_in_frame(horn, tris, part)
                if test.overlap(surface):
                    face_hits[limb + '.' + part.name].append(f)
            for ctrl in legs[limb][1:3]:
                _, check = horn_in_frame(horn, tris, ctrl)
                if check.overlap(wrists[ctrl]):
                    wrist_hits[ctrl.name].append(f)
            paw = legs[limb][-1]
            local, test = horn_in_frame(horn, tris, paw)
            surface = soles[limb][1]
            crossing = bool(test.overlap(surface))
            gap = 0
            if not crossing and first <= f <= last:
                transform = paw.matrix_world.to_3x3()
                gap = min((transform @ (v-surface.find_nearest(v)[0])).length for v in local)
            contacts[limb].append((f, crossing, gap))
            if crossing:
                offset, x = vertical_fit(surface, local, test, points[limb], paw, horn)
                fit[limb].append((offset, f, x))
    print('Foot clearance, slipping during uninterrupted plants (threshold 3 mm):')
    for name, zs in heights.items():
        plant = np.array(zs) <= .003
        speed = np.linalg.norm(np.diff(feet[name], axis=0), axis=1)
        slip = np.where(plant[:-1] & plant[1:], speed, 0)
        print(f'{name:12} min={min(zs)*1000:.2f}mm @ {np.argmin(zs)+1}, '
              f'peak slip={max(slip)*1000:.2f}mm @ {np.argmax(slip)+2}, '
              f'below -1cm={spans(np.flatnonzero(np.array(zs)<-.01)+1)}')
    print('Joint endpoint mismatch (mm)', round(separation*1000,4))
    for name, lengths_by_frame in lengths.items():
        d = np.abs(np.diff(lengths_by_frame))
        rot = angles[name]
        if min(lengths_by_frame) < .24 or max(d) > .12 or max(rot) > 30:
            print(f'{name}: min={min(lengths_by_frame):.3f}m @ {np.argmin(lengths_by_frame)+1}, '
                  f'peak step={max(d):.3f}m @ {np.argmax(d)+2}, '
                  f'peak turn={max(rot):.1f}deg @ {np.argmax(rot)+2}')
    for name, first, last in strike:
        hits = [f for f, touch, _ in contacts[name] if touch]
        missed = [(gap,f) for f, touch, gap in contacts[name] if not touch and first<=f<=last]
        print(f'{name} vs horn: overlaps {spans(hits)}, misses {spans(f for _,f in missed)}')
        if missed:
            gap, at = max(missed)
            print(f'  peak sampled gap={1000*gap:.1f}mm @ {at}')
        for label, rows in [('hold', [r for r in fit[name] if first <= r[1] <= last]),
                            ('transition', [r for r in fit[name] if not first <= r[1] <= last])]:
            if rows:
                low, high = min(rows), max(rows)
                print(f'  {label} fit (negative = overlap) {1000*low[0]:.1f} to {1000*high[0]:.1f}mm '
                      f'@ {low[1]} / {high[1]}, horn X={low[2]:.2f} / {high[2]:.2f}')
    print('Horn vs bear face:', {key:spans(fs) for key,fs in face_hits.items()} or 'clear')
    print('Horn vs wrists:', {key:spans(fs) for key,fs in wrist_hits.items()} or 'clear')


if __name__ == '__main__':
    inspect()
