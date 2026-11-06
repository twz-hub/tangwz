"""Reopen both interchange formats and validate skin/morph/texture payloads."""
import bpy
import json
from pathlib import Path

out = Path(__file__).resolve().parents[1] / 'output' / 'maimai' / 'blender'
checks = {}
for extension in ['glb', 'fbx']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = str(out / ('Maimai.' + extension))
    if extension == 'glb':
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        bpy.ops.import_scene.fbx(filepath=path)
    coat = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and 'ContinuousCoat' in o.name)
    keys = list(coat.data.shape_keys.key_blocks.keys())
    assert all(name in keys for name in ['Happy', 'Surprised', 'Sleepy', 'Curious', 'Playful'])
    assert any(m.type == 'ARMATURE' for m in coat.modifiers)
    assert all(v.groups for v in coat.data.vertices)
    assert coat.data.uv_layers
    checks[extension] = {'vertices': len(coat.data.vertices), 'shape_keys': keys, 'rigged': True, 'uv': True}
bpy.ops.wm.open_mainfile(filepath=str(out / 'Maimai.blend'))
images = [i for i in bpy.data.images if i.name.endswith('_4K')]
assert len(images) == 3
assert all(tuple(i.size) == (4096, 4096) and i.packed_file for i in images)
checks['blend'] = {'packed_4k_textures': [i.name for i in images]}
(out / 'roundtrip-check.json').write_text(json.dumps(checks, indent=2), encoding='utf-8')
print('ROUNDTRIP_OK', json.dumps(checks))
