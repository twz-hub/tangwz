"""Blender asset build. Run export-maimai.mjs first, then Blender -b -P this file."""
import bpy
import bmesh
import json
import math
import os
import sys
from pathlib import Path
from mathutils import Vector
from mathutils.kdtree import KDTree
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output' / 'maimai' / 'blender'
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT / 'output' / 'maimai' / 'Maimai.glb'))
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == 'MESH']
for obj in meshes:
    obj.data = obj.data.copy()
    if obj.name.startswith('Maimai_Iris'):
        mat = obj.data.materials[0]
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        shader = nodes.get('Principled BSDF')
        width = 512
        yy, xx = np.mgrid[0:width, 0:width].astype(np.float32)
        xx, yy = (xx + 0.5) / width * 2 - 1, (yy + 0.5) / width * 2 - 1
        radius, angle = np.hypot(xx, yy), np.arctan2(yy, xx)
        shade = 0.92 + np.sin(angle*97+radius*12)*0.045 + np.sin(angle*163-radius*7)*0.025 - np.clip((radius-0.78)/0.22,0,1)*0.3
        pixels = np.ones((width,width,4),dtype=np.float32)
        pixels[:,:,:3] = shade[:,:,None] * np.array([122,155,168],dtype=np.float32)/255
        img = bpy.data.images.get('Maimai_Iris_Detail') or bpy.data.images.new('Maimai_Iris_Detail',width=width,height=width)
        img.pixels.foreach_set(pixels.ravel())
        img.pack()
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = img
        links.new(tex.outputs['Color'],shader.inputs['Base Color'])
coat = next(o for o in meshes if o.name.startswith('Maimai_ContinuousCoat'))
for obj in meshes:
    if obj.name.startswith('Maimai_ShortFur'):
        obj.visible_shadow = False
        mat = obj.data.materials[0]
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = (0.78, 0.79, 0.80, 1)
        shader.inputs['Emission Color'].default_value = (0.65, 0.67, 0.69, 1)
        shader.inputs['Emission Strength'].default_value = 0.18

def active(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

# Rebuild a quad surface and project the original skin weights onto the new topology.
source = coat.copy()
source.data = coat.data.copy()
scene.collection.objects.link(source)
source.name = 'WeightTransfer_Source'
active(coat)
bpy.ops.object.quadriflow_remesh(target_faces=6500, use_preserve_sharp=False, use_preserve_boundary=False)
tree = KDTree(len(source.data.vertices))
for vertex in source.data.vertices:
    tree.insert(vertex.co, vertex.index)
tree.balance()
for group in source.vertex_groups:
    if group.name not in coat.vertex_groups:
        coat.vertex_groups.new(name=group.name)
for vertex in coat.data.vertices:
    blended = {}
    for _, index, distance in tree.find_n(vertex.co, 4):
        for membership in source.data.vertices[index].groups:
            name = source.vertex_groups[membership.group].name
            blended[name] = blended.get(name, 0) + membership.weight / max(distance, 0.00001)
    total = sum(blended.values())
    for name, weight in blended.items():
        coat.vertex_groups[name].add([vertex.index], weight / total, 'REPLACE')
bpy.data.objects.remove(source, do_unlink=True)
for polygon in coat.data.polygons:
    polygon.use_smooth = True
active(coat)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.018)
bpy.ops.object.mode_set(mode='OBJECT')

# Deterministic fine short-coat microtexture, with neutral white base and no beige tint.
size = 4096
rng = np.random.default_rng(607)
noise = rng.random((size, size), dtype=np.float32)
detail = (noise + np.roll(noise, 1, axis=0) + np.roll(noise, 2, axis=0)) / 3
def image(name, rgb, noncolor=False):
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    if noncolor:
        img.colorspace_settings.name = 'Non-Color'
    pixels = np.ones((size, size, 4), dtype=np.float32)
    pixels[:, :, :3] = rgb
    img.pixels.foreach_set(pixels.ravel())
    img.filepath_raw = str(OUT / (name + '.png'))
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img
base = image('Maimai_BaseColor_4K', np.repeat((0.88 + detail * 0.035)[:, :, None], 3, axis=2))
rough = image('Maimai_Roughness_4K', np.repeat((0.82 + detail * 0.12)[:, :, None], 3, axis=2), True)
dx = (detail - np.roll(detail, 1, axis=1)) * 0.12
dy = (detail - np.roll(detail, 1, axis=0)) * 0.12
normal = image('Maimai_Normal_4K', np.stack((0.5 + dx, 0.5 + dy, np.ones_like(dx)), axis=2), True)
del noise, detail, dx, dy
material = coat.data.materials[0]
material.name = 'Maimai_WhiteShortFur_PBR'
material.use_nodes = True
nodes = material.node_tree.nodes
links = material.node_tree.links
shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
for img, socket in [(base, 'Base Color'), (rough, 'Roughness')]:
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = img
    links.new(tex.outputs['Color'], shader.inputs[socket])
tex = nodes.new('ShaderNodeTexImage')
tex.image = normal
normal_node = nodes.new('ShaderNodeNormalMap')
normal_node.inputs['Strength'].default_value = 0.7
links.new(tex.outputs['Color'], normal_node.inputs['Color'])
links.new(normal_node.outputs['Normal'], shader.inputs['Normal'])
shader.inputs['Subsurface Weight'].default_value = 0.035
shader.inputs['Sheen Weight'].default_value = 0.22
for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    principled = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if principled:
        color = principled.inputs['Base Color'].default_value
        if color[0] > color[1] * 1.2 and color[1] > color[2] * 0.8:
            principled.inputs['Subsurface Weight'].default_value = 0.09

# Expressions are real mesh shape keys, including coordinated eye layers and face tilt.
expressions = ['Happy', 'Surprised', 'Sleepy', 'Curious', 'Playful']
def ancestor_named(obj, text):
    while obj:
        if text in obj.name:
            return True
        obj = obj.parent
    return False

for obj in meshes:
    if obj.name not in bpy.data.objects:
        continue
    obj.shape_key_add(name='Basis')
    is_eye = ancestor_named(obj, 'nest-cat-eye')
    is_head = ancestor_named(obj, 'nest-cat-head')
    inv = obj.matrix_world.inverted()
    for name in expressions:
        key = obj.shape_key_add(name=name)
        key.value = 0
        for i, vertex in enumerate(obj.data.vertices):
            p = vertex.co.copy()
            if is_eye:
                if name == 'Sleepy':
                    p.z *= 0.06
                elif name == 'Happy':
                    p.z *= 0.75
                elif name == 'Surprised':
                    p.z *= 1.18
                    p.x *= 1.08
                elif name == 'Playful':
                    p.z *= 0.85
            if name == 'Curious':
                world = obj.matrix_world @ p
                amount = min(1, max(0, (world.z - 0.48) / 0.13)) if obj == coat else (1 if is_head else 0)
                angle = 0.17 * amount
                x, z = world.x, world.z - 0.62
                world.x = x * math.cos(angle) - z * math.sin(angle)
                world.z = 0.62 + x * math.sin(angle) + z * math.cos(angle)
                p = inv @ world
            if obj == coat and name in ('Happy', 'Surprised', 'Playful'):
                world = obj.matrix_world @ p
                mouth = math.exp(-((world.x / 0.06)**2 + ((world.z - 0.56) / 0.045)**2 + ((world.y + 0.23) / 0.06)**2))
                world.z += mouth * (0.008 if name == 'Happy' else -0.018)
                p = inv @ world
            key.data[i].co = p

# A tongue and mouth cavity emerge only for Playful; at rest they stay inside the muzzle.
for name, color, scale in [('Maimai_Mouth', (0.08,0.025,0.035,1), (0.026,0.008,0.018)),
                           ('Maimai_Tongue', (0.72,0.30,0.34,1), (0.014,0.009,0.025))]:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, location=(0,-0.205,0.55))
    obj = bpy.context.object
    obj.name = name
    mat = bpy.data.materials.new(name + '_Material')
    mat.diffuse_color = color
    mat.use_nodes = True
    mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = color
    mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.65
    obj.data.materials.append(mat)
    for vertex in obj.data.vertices:
        vertex.co.x *= scale[0] * 0.05
        vertex.co.y *= scale[1] * 0.05
        vertex.co.z *= scale[2] * 0.05
    obj.shape_key_add(name='Basis')
    key = obj.shape_key_add(name='Playful')
    key.value = 0
    for vertex in key.data:
        vertex.co *= 20
        vertex.co.y -= 0.065
        if name == 'Maimai_Tongue':
            vertex.co.z -= 0.016
    for p in obj.data.polygons:
        p.use_smooth = True
    meshes.append(obj)
model_objects = list(scene.objects)
def set_expression(name=None):
    for obj in meshes:
        if obj.name in bpy.data.objects and obj.data.shape_keys:
            for key in obj.data.shape_keys.key_blocks:
                if key.name != 'Basis':
                    key.value = float(key.name == name)

# Validate the continuous skin before creating the studio scene.
bm = bmesh.new()
bm.from_mesh(coat.data)
report = {
    'blender': bpy.app.version_string,
    'vertices': len(coat.data.vertices),
    'faces': len(coat.data.polygons),
    'quad_faces': sum(len(p.vertices) == 4 for p in coat.data.polygons),
    'non_manifold_edges': sum(not e.is_manifold for e in bm.edges),
    'unweighted_vertices': sum(not v.groups for v in coat.data.vertices),
    'expressions': expressions,
    'pose': 'seated',
    'notes': ['Existing six-control skeleton retained; not a full production quadruped rig.',
              'Smart-projected UV islands; not hand-authored anatomical UV seams.',
              'Tongue and cavity are expression meshes, not a jaw/tongue bone rig.'],
}
bm.free()
assert report['non_manifold_edges'] == 0, report
assert report['unweighted_vertices'] == 0, report
(OUT / 'validation.json').write_text(json.dumps(report, indent=2), encoding='utf-8')

bpy.ops.object.select_all(action='DESELECT')
for obj in model_objects:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT / 'Maimai.glb'), use_selection=True, export_format='GLB', export_morph=True)
bpy.ops.export_scene.fbx(filepath=str(OUT / 'Maimai.fbx'), use_selection=True, add_leaf_bones=False,
    bake_anim=False, path_mode='COPY', embed_textures=True, use_mesh_modifiers=False)

scene.render.engine = 'CYCLES'
subdivision = coat.modifiers.new('SmoothCoat_Subdivision', 'SUBSURF')
subdivision.levels = 1
subdivision.render_levels = 2
scene.cycles.samples = 48
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.035
scene.cycles.use_denoising = True
scene.render.resolution_x = 1800
scene.render.resolution_y = 1800
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new('NeutralStudio')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.65, 0.65, 0.65, 1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.35
scene.view_settings.view_transform = 'AgX'
def point_at(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
for name, location, power, radius in [('Key',(-2,-3,4),180,3),('Fill',(3,-1,2),90,3),('Rim',(0,2,3),130,2)]:
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.shape, data.size = power, 'DISK', radius
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    point_at(obj, (0,0,0.45))
camera_data = bpy.data.cameras.new('PreviewCamera')
camera = bpy.data.objects.new('PreviewCamera', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera_data.type = 'ORTHO'
camera_data.ortho_scale = 1.18
views = [('Front',(0,-3,0.52)),('ThreeQuarter',(2,-3,0.7)),('Side',(3,0,0.52)),('Back',(0,3,0.52)),('Face',(0,-3,0.66))]
for name, location in views:
    camera.location = location
    camera_data.ortho_scale = 0.54 if name == 'Face' else 1.18
    point_at(camera, (0,0,0.66 if name == 'Face' else 0.46))
    scene.render.filepath = str(OUT / ('Preview_' + name + '.png'))
    if '--skip-renders' not in sys.argv:
        bpy.ops.render.render(write_still=True)
for name in expressions:
    set_expression(name)
    scene.render.filepath = str(OUT / ('Expression_' + name + '.png'))
    if '--skip-renders' not in sys.argv:
        bpy.ops.render.render(write_still=True)
set_expression()
camera.location = (2,-3,0.7)
camera_data.ortho_scale = 1.18
point_at(camera, (0,0,0.46))
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'Maimai.blend'))
print('MAIMAI_BUILD_COMPLETE', json.dumps(report))
