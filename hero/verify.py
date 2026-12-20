"""用空白 Blender 文件回导正式 GLB，检查骨架、几何和贴图是否随包保留。"""
from math import isfinite
from pathlib import Path

import bpy


# 发结的内衬并入红绸材质。睫毛与上眼睑使用同一闭眼曲线，避免闭眼时分离。
LAYERS = {
    "Bell", "Bronze", "Face", "Fibers", "Hair", "Hide", "Leaf1", "Leaf2", "Leaf3",
    "Lid", "Lash", "Cornea", "Runes", "Silk", "Skin", "Steel", "Tassel",
}


def main():
    location = Path(__file__).resolve().parents[1] / "game" / "hero.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    result = bpy.ops.import_scene.gltf(filepath=str(location))
    assert result == {"FINISHED"}
    # 回导器另建一枚无材质的骨骼显示球，统计时只取角色部件。
    models = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.material_slots]
    rig, = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    bones = rig.data.bones
    assert len(bones) == 50
    for name in ("HandR", "HandL", "Jian", "FootL", "FootR", "Sheath", "BackHemL", "BackHemR", "TempleL", "TempleR", "Chime"):
        assert name in bones, name
    materials = {s.material for o in models for s in o.material_slots}
    assert len(models) == len(materials) == len(LAYERS)
    assert {mat.name for mat in materials} == LAYERS
    head = next(o for o in models if o.active_material.name == "Face")
    # 顶点色承载发际和颌下的接触阴影，检查导出时有没有被当成常量丢掉。
    ambient = head.data.color_attributes.active_color
    assert ambient is not None
    values = [x.color[1] for x in ambient.data]
    assert min(values) < .83 and max(values) > .95
    resolve = head.data.shape_keys.key_blocks["Resolve"]
    offsets = [(v.co - p.co).length for v,p in zip(resolve.data,head.data.vertices)]
    assert .001 < max(offsets) < .003 and sum(d > .0001 for d in offsets) > 100
    lid = next(o for o in models if o.active_material.name == "Lid")
    assert {"Half", "Closed"}.issubset(lid.data.shape_keys.key_blocks.keys())
    lid.data.calc_loop_triangles()
    assert len(lid.data.loop_triangles) == 2 * 57 * 11 * 2
    lashes = next(o for o in models if o.active_material.name == "Lash")
    lashes.data.calc_loop_triangles()
    assert len(lashes.data.loop_triangles) == 2 * (43 * 4 + 24 * 3) * 2
    assert {"Half","Closed"}.issubset(lashes.data.shape_keys.key_blocks.keys())
    eyes = next(o for o in models if o.active_material.name == "Cornea")
    assert eyes.data.uv_layers.active and len(eyes.data.vertices) == 2 * 61 * 24
    assert all(v.co.z > 1.58 and abs(v.co.x) > .014 for v in eyes.data.vertices)
    hands = next(o for o in models if o.active_material.name == "Skin")
    assert {"Loose", "Relaxed"}.issubset(hands.data.shape_keys.key_blocks.keys())
    vertex_count = 0
    triangle_count = 0
    max_error = 0
    for obj in models:
        mesh = obj.data
        assert any(m.type == "ARMATURE" and m.object == rig for m in obj.modifiers)
        assert not mesh.validate(), obj.name
        assert all(g.name in bones for g in obj.vertex_groups)
        for vertex in mesh.vertices:
            assert all(isfinite(value) for value in vertex.co)
            weight = sum(g.weight for g in vertex.groups)
            max_error = max(max_error, abs(weight - 1))
        mesh.calc_loop_triangles()
        vertex_count += len(mesh.vertices)
        triangle_count += len(mesh.loop_triangles)
    assert max_error < 0.0001
    face = bpy.data.materials["Face"]
    image, = [n.image for n in face.node_tree.nodes if n.type == "TEX_IMAGE"]
    assert min(image.size) >= 512
    assert image.packed_file is not None
    assert triangle_count > 200000
    print(
        f"PASS meshes={len(models)} vertices={vertex_count} triangles={triangle_count} "
        f"bones={len(bones)} max_weight_error={max_error:.8f} "
        f"face={tuple(image.size)} bytes={location.stat().st_size}"
    )


def verify_source():
    """单独重开可编辑源文件，确保脱离生成目录后仍能找到纹理与形态键。"""
    location = Path(__file__).with_name("SwordMaiden.blend")
    result = bpy.ops.wm.open_mainfile(filepath=str(location), load_ui=False)
    assert result == {"FINISHED"}
    models = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    arm, = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    assert len(arm.data.bones) == 50
    assert len(models) == len(LAYERS)
    assert {obj.active_material.name for obj in models} == LAYERS
    for material, names in (
        ("Face", {"Resolve"}), ("Lid", {"Half", "Closed"}), ("Lash", {"Half", "Closed"}),
        ("Skin", {"Loose", "Relaxed"})
    ):
        layer = next(obj for obj in models if obj.active_material.name == material)
        assert names.issubset(layer.data.shape_keys.key_blocks.keys()), material
    image, = [node.image for node in bpy.data.materials["Face"].node_tree.nodes
              if node.type == "TEX_IMAGE"]
    assert image.packed_file and image.packed_file.size > 100000
    assert tuple(image.size) == (1254, 1254)
    print(f"PASS source={location.name} face={image.packed_file.size}B bones={len(arm.data.bones)}")


if __name__ == "__main__":
    main()
    verify_source()
