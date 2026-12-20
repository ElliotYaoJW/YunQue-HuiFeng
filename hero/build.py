"""Blender 5.3 无界面构建，保留带可编辑骨架的场景与游戏 GLB。"""
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
from sculpt import *
from garments import torso, skirt
from limbs import arms, legs, weapon
from portrait import hair
from face import head
from pack import packed_glb

from mathutils.bvhtree import BVHTree

MATERIALS = {
    'Silk': (.69, .0), 'Skin': (.64,.0), 'Face': (.79,.0), 'Lid': (.68,.0),
    'Cornea': (.23,.0), 'Lash':(.74,.0),
    'Hair': (.45,.05), 'Fibers': (.46,.0), 'Bronze': (.39,.53), 'Steel': (.29,.34),
    'Hide': (.57,.068),
    'Tassel': (.56,.08), 'Bell': (.43,.47), 'Runes': (.4,.25),
    'Leaf1': (.3,.38), 'Leaf2': (.3,.38), 'Leaf3': (.3,.38),
}


def construct_armature():
    arm = bpy.data.armatures.new('Yunque')
    obj = bpy.data.objects.new('SwordMaiden',arm)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for key,(parent,p,l) in bones.items():
        # 各骨的局部 +Y 一致朝上，游戏 IK 可直接使用相对旋转，避免轴向歧义。
        b=arm.edit_bones.new(key)
        b.head=human(*p)
        b.tail=human(*(p+Y*l))
        b.align_roll(V((0,-1,0)))
        if parent:
            b.parent=arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    arm.display_type='OCTAHEDRAL'
    obj.show_in_front=False
    return obj


def make_mat(name):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    tree=mat.node_tree
    bs=tree.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value,bs.inputs['Metallic'].default_value=MATERIALS[name]
    if name in {'Face','Lid'}:
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.image=bpy.data.images.load(str(DIR/'FaceJian.png'),check_existing=True)
        tex.image.pack()
        tex.location=(-420,240)
        if name=='Face':
            # 只烘焙近距离遮挡，太阳与环境光仍在游戏中实时计算。
            dye=tree.nodes.new('ShaderNodeVertexColor')
            dye.layer_name='Dye'
            dye.location=(-490,-60)
            mix_color=tree.nodes.new('ShaderNodeMix')
            mix_color.data_type='RGBA'
            mix_color.blend_type='MULTIPLY'
            mix_color.inputs[0].default_value=1.
            mix_color.location=(-190,240)
            tree.links.new(tex.outputs['Color'],mix_color.inputs[6])
            tree.links.new(dye.outputs['Color'],mix_color.inputs[7])
            tree.links.new(mix_color.outputs[2],bs.inputs['Base Color'])
        else:
            tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
        return mat
    vs=tree.nodes.new('ShaderNodeVertexColor')
    vs.layer_name='Dye'
    vs.location=(-350,350)
    tree.links.new(vs.outputs['Color'],bs.inputs['Base Color'])
    return mat


def make_part(name,part,arm):
    mesh=bpy.data.meshes.new(name+'Mesh')
    mesh.from_pydata(part.pos,[],part.faces)
    mesh.validate()
    mesh.update()
    for poly,soft in zip(mesh.polygons,part.shading):
        poly.use_smooth=soft
    obj=bpy.data.objects.new(name+'Layer',mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent=arm
    mat=make_mat(name)
    mesh.materials.append(mat)
    if any(part.uv):
        uv=mesh.uv_layers.new(name='Coordinates')
        for loop in mesh.loops:
            uv.data[loop.index].uv=part.uv[loop.vertex_index] or (.5,.5)
    if name!='Lid':
        attribute = mesh.color_attributes.new(name='Dye',type='BYTE_COLOR',domain='POINT')
        for i,rgba in enumerate(part.colors):
            attribute.data[i].color=rgba
    grouped=defaultdict(list)
    for i,w in enumerate(part.skin):
        for bone,amount in w.items():
            assert bone in bones
            grouped[(bone,round(amount,5))].append(i)
    for key in {key[0] for key in grouped}:
        obj.vertex_groups.new(name=key)
    for (key,amount),indices in grouped.items():
        obj.vertex_groups[key].add(indices,amount,'REPLACE')
    mod=obj.modifiers.new('骨架','ARMATURE')
    mod.object=arm
    if hasattr(part,'targets'):
        obj.shape_key_add(name='Basis')
        for label,positions in part.targets.items():
            assert len(mesh.vertices)==len(positions)
            target=obj.shape_key_add(name=label,from_mix=False)
            for v,p in zip(target.data,positions):
                v.co=p
    return obj


def complexion_ao(meshes):
    """额角、耳前与下颌用较短的环境遮挡射线。透明碎发不当作一整片遮光体。"""
    verts,indices=[],[]
    skin=next(obj.data for obj in meshes if obj.active_material.name=='Face')
    for obj in meshes:
        if obj.active_material.name not in {'Face','Skin','Hair','Silk'}:
            continue
        mesh=obj.data
        mesh.calc_loop_triangles()
        start=len(verts)
        verts.extend([v.co.copy() for v in mesh.vertices])
        indices.extend([tuple(start+i for i in p.vertices) for p in mesh.loop_triangles])
    tree=BVHTree.FromPolygons(verts,indices,all_triangles=True)
    # 发片是透光的，只在靠近皮肤时留下轻浅的遮挡。取首层距离，
    # 避免几张透明片在同一方向上反复累积，污染眉骨与眼角的肤色。
    fine=next(obj.data for obj in meshes if obj.active_material.name=='Fibers')
    fine.calc_loop_triangles()
    strands=BVHTree.FromPolygons([v.co for v in fine.vertices],
                                [list(t.vertices) for t in fine.loop_triangles],all_triangles=True)
    probes=[]
    for i in range(20):
        a=i*2.399963
        d=(i+.5)/20
        probes.append((sqrt(1-d)*cos(a),sqrt(1-d)*sin(a),sqrt(d)))
    shade=[0.]*len(skin.vertices)
    links=[[] for _ in shade]
    for edge in skin.edges:
        i,j=edge.vertices
        links[i].append(j)
        links[j].append(i)
    for v in skin.vertices:
        normal=v.normal
        u=normal.orthogonal().normalized()
        direction=normal.cross(u)
        eye=smooth(v.co.z,1.583,1.59)*smooth(v.co.z,1.623,1.61)*smooth(abs(v.co.x),.056,.038)
        start=v.co+normal*.00051
        span=.043
        near_hair=(v.co.z>1.518 and v.co.y>-.03 and
                   (abs(v.co.x)>.033 or v.co.z>1.624))
        for x,y,z in probes:
            ray=x*u+y*direction+z*normal
            hit=tree.ray_cast(start,ray,span)[-1]
            if near_hair:
                filaments=strands.ray_cast(start,ray,min(.026,hit or span))[-1]
                if filaments is not None:
                    shade[v.index]+=.34*(1.-filaments/.026)**1.19*(1.-.56*eye)/len(probes)
            if hit is not None:
                shade[v.index]+=(1.-hit/span)**1.3*(1.-.82*eye)/len(probes)
    for _ in range(7):
        shade=[.49*v+.51*sum(shade[j] for j in ring)/max(1,len(ring))
               for v,ring in zip(shade,links)]
    attrs=skin.color_attributes['Dye'].data
    for i,occ in enumerate(shade):
        strength=min(.71,occ*.84)
        attrs[i].color=(1.-strength*.91,1.-strength,1.-strength*.996,1.)


def ambient_occlusion(meshes):
    """几何邻域的分层染色只压暗缝线和褶皱，保持动态光源自由度。"""
    verts,indices=[],[]
    for obj in meshes:
        if obj.name.startswith(('Steel','Runes','Leaf','Tassel','Lid','Cornea','Lash')):
            continue
        base=len(verts)
        mesh=obj.data
        mesh.calc_loop_triangles()
        indices.extend([tuple(base+i for i in p.vertices) for p in mesh.loop_triangles])
        verts.extend([v.co.copy() for v in mesh.vertices])
    bvh=BVHTree.FromPolygons(verts,indices,all_triangles=True)
    probes=[]
    for i in range(16):
        a=i*2.399963
        d=(i+.5)/16
        probes.append((sqrt(1-d)*cos(a),sqrt(1-d)*sin(a),sqrt(d)))
    for obj in meshes:
        if not obj.name.startswith(('Skin','Silk','Hair','Bronze','Hide')):
            continue
        mesh=obj.data
        scale=.65 if obj.name.startswith('Skin') else 1
        attrs=mesh.color_attributes['Dye'].data
        for v in mesh.vertices:
            n=v.normal.copy()
            if n.length < .5:
                continue
            org=v.co+n*.00042
            a=n.orthogonal().normalized()
            b=n.cross(a)
            occ=0.
            for x,y,z in probes:
                hit=bvh.ray_cast(org,x*a+y*b+z*n,.082*scale)
                if hit[-1] is not None:
                    occ+=1-math.sqrt(hit[-1]/(.082*scale))
            factor=1-.69*scale*occ/len(probes)
            r,g,b,_=attrs[v.index].color
            attrs[v.index].color=(r*factor,g*factor,b*factor,1.)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.scene.unit_settings.system='METRIC'
    arm=construct_armature()
    head()
    hair()
    torso()
    arms()
    legs()
    skirt()
    weapon()
    meshes=[make_part(name,part,arm) for name,part in parts.items()]
    if '--quick' not in sys.argv or '--complexion' in sys.argv:
        complexion_ao(meshes)
    if '--quick' not in sys.argv:
        ambient_occlusion(meshes)
    print('VERTEX/TRIS',sum(len(m.data.vertices) for m in meshes),sum(len(m.data.loop_triangles) for m in meshes))
    for a in bpy.context.screen.areas:
        if a.type=='VIEW_3D':
            a.spaces.active.shading.color_type='VERTEX'
            a.spaces.active.region_3d.view_distance=2.6
            a.spaces.active.region_3d.view_location=(0,0,.95)
    # 只将最终通过构建的动作骨架导出，在临时文件写完后替换游戏资源。
    preview='--preview' in sys.argv
    if not preview:
        bpy.ops.wm.save_as_mainfile(filepath=str(DIR/'SwordMaiden.blend'),compress=True)
    tmp=DIR/'hero-stage.glb'
    bpy.ops.export_scene.gltf(filepath=str(tmp),export_format='GLB',export_animations=False,
        export_yup=True,export_skins=True,export_normals=True,export_texcoords=True,
        export_image_format='JPEG',export_jpeg_quality=96,
        export_influence_nb=4,export_materials='EXPORT', export_vertex_color='MATERIAL')
    destination=DIR/'preview.glb' if preview else OUT
    packed_glb(tmp,destination)
    print('EXPORTED',destination.stat().st_size)


if __name__=='__main__':
    build()

