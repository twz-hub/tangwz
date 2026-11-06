"""Neutral white short-fur material study, preserving the editable source."""
import bpy
from pathlib import Path
from mathutils import Vector

out = Path(__file__).resolve().parents[1] / 'output' / 'maimai' / 'blender'
bpy.ops.wm.open_mainfile(filepath=str(out / 'Maimai.blend'))
scene = bpy.context.scene
coat = next(o for o in scene.objects if o.type == 'MESH' and 'ContinuousCoat' in o.name)
mat = coat.data.materials[0]
nodes, links = mat.node_tree.nodes, mat.node_tree.links
shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
for link in list(shader.inputs['Base Color'].links):
    links.remove(link)
shader.inputs['Base Color'].default_value = (0.72,0.73,0.74,1)
shader.inputs['Sheen Weight'].default_value = 0.25
shader.inputs['Specular IOR Level'].default_value = 0.2
coordinates = nodes.new('ShaderNodeTexCoord')
mapping = nodes.new('ShaderNodeVectorMath')
mapping.operation = 'MULTIPLY'
mapping.inputs[1].default_value = (1,1,0.14)
links.new(coordinates.outputs['Object'], mapping.inputs[0])
noise = nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 850
noise.inputs['Detail'].default_value = 2
links.new(mapping.outputs[0], noise.inputs['Vector'])
bump = nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.32
bump.inputs['Distance'].default_value = 0.0012
links.new(noise.outputs['Fac'], bump.inputs['Height'])
links.new(bump.outputs['Normal'], shader.inputs['Normal'])
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.35
scene.render.resolution_x = scene.render.resolution_y = 1400
scene.cycles.samples = 64
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.03
camera = scene.camera
camera.location = (0,-3,0.66)
camera.rotation_euler = (Vector((0,0,0.66))-camera.location).to_track_quat('-Z','Y').to_euler()
camera.data.ortho_scale = 0.54
scene.render.filepath = str(out / 'Preview_ShortFur.png')
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'Maimai_ShortFur.blend'))
