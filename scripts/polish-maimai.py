"""Refine facial materials and details on the editable Blender asset."""
import bpy
import math
from pathlib import Path
from mathutils import Vector

out = Path(__file__).resolve().parents[1] / 'output' / 'maimai' / 'blender'
bpy.ops.wm.open_mainfile(filepath=str(out / 'Maimai.blend'))
scene = bpy.context.scene
coat = next(o for o in scene.objects if o.type == 'MESH' and 'ContinuousCoat' in o.name)

def material(name, color, roughness):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    return mat

eye_rim = material('Maimai_SoftEyeRim', (0.12, 0.16, 0.17), 0.48)
iris = material('Maimai_DetailedBlueGrayIris', (0.20, 0.34, 0.39), 0.25)
nodes, links = iris.node_tree.nodes, iris.node_tree.links
shader = nodes.get('Principled BSDF')
shader.inputs['Coat Weight'].default_value = 0.35
shader.inputs['Coat Roughness'].default_value = 0.12
noise = nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 65
noise.inputs['Detail'].default_value = 3
ramp = nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position = 0.2
ramp.color_ramp.elements[0].color = (0.12,0.23,0.27,1)
ramp.color_ramp.elements[1].position = 0.8
ramp.color_ramp.elements[1].color = (0.36,0.51,0.55,1)
links.new(noise.outputs['Fac'], ramp.inputs[0])
links.new(ramp.outputs[0], shader.inputs['Base Color'])
for obj in list(scene.objects):
    if obj.type != 'MESH' or not obj.parent:
        continue
    if 'nest-cat-eye' in obj.parent.name:
        obj.location.y += 0.004
        if obj.scale.x > 0.036:
            obj.data.materials.clear()
            obj.data.materials.append(eye_rim)
            obj.scale.x *= 0.93
            obj.scale.z *= 0.95
        elif obj.scale.x > 0.03:
            obj.data.materials.clear()
            obj.data.materials.append(iris)
        elif obj.scale.x > 0.01:
            obj.scale.x *= 0.82
        else:
            obj.scale *= 0.7
    if 'Maimai_Ear' in obj.parent.name:
        sub = obj.modifiers.get('SoftInnerEar') or obj.modifiers.new('SoftInnerEar', 'SUBSURF')
        sub.levels = 2
        sub.render_levels = 2
        for p in obj.data.polygons:
            p.use_smooth = True
    if obj.parent.name == 'nest-cat-head' and obj.data.materials:
        bounds = [Vector(p) for p in obj.bound_box]
        width = max(p.x for p in bounds) - min(p.x for p in bounds)
        # The original two small dark tube strokes sit below the replacement smile.
        if 0.02 < width < 0.035 and obj.name != 'Maimai_Nose':
            obj.hide_render = True

fur = coat.data.materials[0]
nodes, links = fur.node_tree.nodes, fur.node_tree.links
shader = nodes.get('Principled BSDF')
shader.inputs['Sheen Weight'].default_value = 0.18
noise = nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 550
noise.inputs['Detail'].default_value = 2
bump = nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.12
bump.inputs['Distance'].default_value = 0.0008
old = shader.inputs['Normal'].links
if old:
    links.new(old[0].from_socket, bump.inputs['Normal'])
links.new(noise.outputs['Fac'], bump.inputs['Height'])
links.new(bump.outputs['Normal'], shader.inputs['Normal'])

# A continuous philtrum and curved smile replace the previously occluded mouth strokes.
lip = material('Maimai_SoftMouthLine', (0.25,0.17,0.18), 0.75)
head = bpy.data.objects.get('nest-cat-head')
def mouth(name, coordinates):
    previous = bpy.data.objects.get(name)
    if previous:
        bpy.data.objects.remove(previous, do_unlink=True)
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 24
    curve.bevel_depth = 0.0012
    curve.bevel_resolution = 4
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(coordinates)-1)
    for point, co in zip(spline.bezier_points, coordinates):
        point.co = co
        point.handle_left_type = point.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, curve)
    scene.collection.objects.link(obj)
    curve.materials.append(lip)
    if head:
        world = obj.matrix_world.copy()
        obj.parent = head
        obj.matrix_world = world
    return obj
mouth('Maimai_Philtrum', [(0,-0.26,0.582),(0,-0.269,0.567),(0,-0.269,0.559)])
mouth('Maimai_Smile_Left', [(0,-0.269,0.559),(-0.013,-0.267,0.554),(-0.027,-0.258,0.563)])
mouth('Maimai_Smile_Right', [(0,-0.269,0.559),(0.013,-0.267,0.554),(0.027,-0.258,0.563)])

scene.render.resolution_x = scene.render.resolution_y = 1800
scene.cycles.samples = 96
scene.cycles.adaptive_threshold = 0.025
camera = scene.camera
for name, location, target, scale in [
    ('Face_Polished',(0,-3,0.66),(0,0,0.66),0.54),
    ('ThreeQuarter_Polished',(2,-3,0.7),(0,0,0.46),1.18),
]:
    camera.location = location
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.ortho_scale = scale
    scene.render.filepath = str(out / ('Preview_'+name+'.png'))
    bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'Maimai_Polished.blend'))
print('POLISHED_PREVIEWS_COMPLETE')
