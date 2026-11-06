"""Refine the existing Blender presentation without rebuilding the export meshes."""
import bpy
from pathlib import Path
from mathutils import Vector

out = Path(__file__).resolve().parents[1] / 'output' / 'maimai' / 'blender'
bpy.ops.wm.open_mainfile(filepath=str(out / 'Maimai.blend'))
scene = bpy.context.scene
coat = next(o for o in scene.objects if o.type == 'MESH' and 'ContinuousCoat' in o.name)
sub = coat.modifiers.get('SmoothCoat_Subdivision') or coat.modifiers.new('SmoothCoat_Subdivision', 'SUBSURF')
sub.levels = 1
sub.render_levels = 2
scene.render.resolution_x = 1800
scene.render.resolution_y = 1800
scene.cycles.samples = 96
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.025
camera = scene.camera
for name, location, target, scale in [
    ('Face_HD', (0,-3,0.66), (0,0,0.66), 0.54),
    ('ThreeQuarter_HD', (2,-3,0.7), (0,0,0.46), 1.18),
]:
    camera.location = location
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    camera.data.ortho_scale = scale
    scene.render.filepath = str(out / ('Preview_' + name + '.png'))
    bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'Maimai.blend'))
print('HD_PREVIEWS_COMPLETE')
