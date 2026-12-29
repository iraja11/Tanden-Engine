"""Importa a hierarquia XP32 real e ajusta sua pose de repouso à personagem."""
import sys
import bpy
import math
from pathlib import Path
from mathutils import Matrix, Vector

from comum import REC
NIF_DEPS = str(REC/'anima-fullbody-assets/niftools/io_scene_niftools/dependencies')
NIF_FILE = Path(REC/'anima-xp32/Skeleton Meshes/meshes/actors/character/character assets female/skeleton_female.nif')


def bone_map():
    result = {'Root':'NPC Root [Root]', 'pelvis':'NPC Pelvis [Pelv]',
              'spine_01':'NPC Spine [Spn0]', 'spine_02':'NPC Spine1 [Spn1]',
              'spine_03':'NPC Spine2 [Spn2]', 'neck_01':'NPC Neck [Neck]', 'head':'NPC Head [Head]'}
    for s,side in [('l','L'),('r','R')]:
        for a,b,short in [('clavicle','Clavicle','Clv'),('upperarm','UpperArm','Uar'),
                          ('lowerarm','Forearm','Lar'),('hand','Hand','Hnd'),
                          ('thigh','Thigh','Thg'),('calf','Calf','Clf'),('foot','Foot','Fft'),('ball','Toe0','Toe')]:
            # O XP32 usa os códigos tradicionais do esqueleto Bethesda.
            code={'Clavicle':side+'Clv','UpperArm':side+'Uar','Forearm':side+'Lar',
                  'Hand':side+'Hnd','Thigh':side+'Thg','Calf':side+'Clf',
                  'Foot':side+'ft ','Toe0':side+'Toe'}[b]
            result[a+'_'+s]=f'NPC {side} {b} [{code}]'
        for finger,index in [('thumb',0),('index',1),('middle',2),('ring',3),('pinky',4)]:
            for segment in (1,2,3):
                digit=f'{index}{segment-1}'
                result[f'{finger}_{segment:02d}_{s}']=f'NPC {side} Finger{digit} [{side}F{digit}]'
    return result


def read_nodes():
    sys.path.insert(0,NIF_DEPS)
    import nifgen.formats.nif as N
    with NIF_FILE.open('rb') as handle:
        data=N.NifFile.from_stream(handle)
    rows=[]
    orient=Matrix.Rotation(math.pi,4,'Z')
    def visit(node,parent=None,parent_matrix=Matrix.Identity(4)):
        if not hasattr(node,'children') or not hasattr(node,'rotation'):
            return
        local=Matrix(node.get_transform().as_list()).transposed()
        world=parent_matrix @ local
        converted=orient @ world
        converted.translation=converted.translation/70
        row={'name':str(node.name),'parent':parent,'matrix':converted}
        index=len(rows);rows.append(row)
        for child in node.children:
            if child:visit(child,index,world)
    for root in data.roots:visit(root)
    return rows


def create_armature(rows,name,matrices=None,reference=None):
    data=bpy.data.armatures.new(name)
    obj=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    names=[]
    for i,row in enumerate(rows):
        matrix=(matrices or [r['matrix'] for r in rows])[i]
        bone=data.edit_bones.new(row['name'])
        bone.head=matrix.translation
        bone.tail=bone.head+matrix.to_3x3()@Vector((0,.025,0))
        bone.align_roll(matrix.to_3x3()@Vector((0,0,1)))
        if reference and row['name'] in reference:
            src=reference[row['name']]
            bone.head=src.head_local;bone.tail=src.tail_local
            bone.matrix=src.matrix_local.copy()
        if (bone.tail-bone.head).length<.001:bone.tail=bone.head+Vector((0,0,.015))
        names.append(bone.name)
    for i,row in enumerate(rows):
        if row['parent'] is not None:data.edit_bones[names[i]].parent=data.edit_bones[names[row['parent']]]
    bpy.ops.object.mode_set(mode='OBJECT')
    for i,row in enumerate(rows):data.bones[names[i]]['nome_nif']=row['name']
    obj.show_in_front=True
    return obj


def fit_xp32(provisional,objects):
    rows=read_nodes();mapping=bone_map()
    names={r['name'] for r in rows}
    missing=[n for n in mapping.values() if n not in names]
    if missing:raise ValueError('Ossos XP32 não encontrados: '+str(missing))
    reference={mapping[b.name]:b for b in provisional.data.bones if b.name in mapping}
    lookup={r['name']:i for i,r in enumerate(rows)}
    matrices=[]
    for i,row in enumerate(rows):
        if row['name'] in reference:
            matrices.append(reference[row['name']].matrix_local.copy())
        else:
            ancestor=row['parent']
            while ancestor is not None and rows[ancestor]['name'] not in reference:
                ancestor=rows[ancestor]['parent']
            if ancestor is None:matrices.append(row['matrix'].copy())
            else:
                delta=reference[rows[ancestor]['name']].matrix_local @ rows[ancestor]['matrix'].inverted_safe()
                matrices.append(delta @ row['matrix'])
    bpy.ops.object.select_all(action='DESELECT')
    original=create_armature(rows,'XP32 · referência original')
    hidden=bpy.data.collections.new('99 · XP32 original / referência')
    bpy.context.scene.collection.children.link(hidden)
    for c in list(original.users_collection):c.objects.unlink(original)
    hidden.objects.link(original);hidden.hide_render=True;hidden.hide_viewport=True
    original['fonte']=str(NIF_FILE)
    original['unidade']='NIF / 70; orientação Z girada 180 graus'
    original.select_set(False)
    rig=create_armature(rows,'Ânima · XP32',matrices,reference)
    rig['origem']='XP32 Maximum Skeleton Special Extended 5.06 / skeleton_female.nif'
    rig['adaptação']='Hierarquia e nomes preservados; repouso ajustado ao corpo. Original preservado na coleção 99.'
    rig['controle']='Pose Mode. Os ossos NPC controlam a personagem; auxiliares XP32 preservados.'
    for obj in objects:
        for old,new in mapping.items():
            if old in obj.vertex_groups:obj.vertex_groups[old].name=new
        for mod in obj.modifiers:
            if mod.type=='ARMATURE':mod.object=rig
        if obj.parent==provisional:obj.parent=rig
    bpy.data.objects.remove(provisional,do_unlink=True)
    return rig,mapping,original
