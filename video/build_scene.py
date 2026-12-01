# DriftWise: сюжет лендинга для scroll-scrub. Собирает story.blend с нуля.
# Запуск: Blender -b --factory-startup -P build_scene.py
# Сцены: Globe (глобус с ветром, приближение к Северному Казахстану), Field (поле подсолнечника), Edit (монтаж).
import bpy, bmesh, json, math, os, random
from mathutils import Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------- палитра: всё цветовое здесь, после жюри поменять и перерендерить ----------
def hexc(h, a=1.0):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, a)

PAL = {
    # «Ночная смена» (бриф smart-bloom/design/brief-creative.md, 02.12): облако красится исходом
    'target': hexc('#2BF08A'),   # в цель: точки выпуска, осевший на очаге препарат, маршрут
    'drift': hexc('#FF6B5B'),    # мимо / снос: облако сплошной обработки, кольцо улья в облаке
    'base': hexc('#000412'),     # фон
    'focus': hexc('#E6EEF2'),    # ледяной контур очагов
    'hive_glow': hexc('#E6EEF2'),  # ледяная подсветка ульев
    'wind': hexc('#C3CEDA'),     # ветер
    'bee': hexc('#C3CEDA'),
    'light': hexc('#2B4FBF'),    # только как свет (свечение у горизонта)
    'land_dot': hexc('#7F8DA3'),
}
# Грейд сцены (свет, небо, материалы): ночь, лунный холодный свет
GRADE = {
    'sky_horizon': hexc('#14213D'), 'sky_low': hexc('#0A1126'), 'sky_top': hexc('#000412'),
    'sky_sunglow': tuple(c * 0.35 for c in hexc('#2B4FBF')[:3]) + (1,), 'haze': (0.3, 0.42, 0.8, 1),
    'sun': tuple(hexc('#BFD0FF')[:3]), 'sun_energy': 2.5, 'light_elev': 24.0, 'fill': tuple(hexc('#2B4FBF')[:3]), 'fill_energy': 0.35, 'exposure': 0.6,
    'ground_a': (0.005, 0.006, 0.009, 1), 'ground_b': (0.014, 0.016, 0.022, 1), 'field_soil': (0.007, 0.008, 0.011, 1), 'road': (0.035, 0.04, 0.05, 1),
    'leaf': (0.025, 0.042, 0.034, 1), 'leaf_wilted': (0.06, 0.055, 0.05, 1), 'bud_disc': (0.02, 0.034, 0.026, 1),
    'bract': (0.045, 0.07, 0.055, 1), 'bract_wilted': (0.07, 0.062, 0.055, 1), 'grass': (0.035, 0.04, 0.046, 1),
    'tree': (0.006, 0.008, 0.012, 1), 'hive_a': (0.45, 0.5, 0.56, 1), 'hive_b': (0.2, 0.24, 0.3, 1),
}
PAL['mint'] = PAL['target']; PAL['cloud'] = PAL['drift']; PAL['risk'] = PAL['drift']
FPS = 30
GLOBE_FRAMES = 180      # отдельная вставка, в основной ролик не входит
FIELD_FRAMES = 360      # 12 с, первый кадр = постер
XFADE = 15
# сюжет: шаги в секундах итогового ролика
SEGMENTS = [
    {'id': 1, 'key': 'blanket-spray', 'start': 0.0, 'end': 2.5, 'what': 'сплошная обработка: дрон идёт по кромке, коралловое облако, ульи и очаги в кадре'},
    {'id': 2, 'key': 'drift-to-hives', 'start': 2.5, 'end': 5.5, 'what': 'ветер сносит облако мимо очагов на ульи'},
    {'id': 3, 'key': 'driftwise-plan', 'start': 5.5, 'end': 7.0, 'what': 'облако уходит, очаги ледяным контуром, зелёный маршрут и точки выпуска наветренно'},
    {'id': 4, 'key': 'targeted-release', 'start': 7.0, 'end': 9.5, 'what': 'дрон проходит маршрут, выпускает препарат в точках'},
    {'id': 5, 'key': 'settle-on-foci', 'start': 9.5, 'end': 12.0, 'what': 'ветер кладёт препарат на очаги, очаги зеленеют, ульи спокойны'},
]
# опорные секунды для src/landing/story.ts: начало кадров «поле», «сплошная», «облако у ульев», «DriftWise» и конец
BEATS = [0.0, 1.2, 4.6, 6.2, 12.0]
random.seed(7)

# ---------- утилиты ----------
def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def new_scene(name):
    sc = bpy.data.scenes.new(name)
    sc.render.fps = FPS
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
    sc.render.resolution_percentage = 100
    try:
        sc.render.engine = 'BLENDER_EEVEE'
    except TypeError as e:
        print('engine', e)
    return sc

def link(sc, ob):
    sc.collection.objects.link(ob)
    return ob

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links

def bsdf_of(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')

def emis_mat(name, col, strength=4.0, blended=False, alpha=1.0):
    m, N, L = mat(name)
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = col; em.inputs['Strength'].default_value = strength
    if blended or alpha < 1:
        tr = N.new('ShaderNodeBsdfTransparent'); mix = N.new('ShaderNodeMixShader')
        mix.inputs[0].default_value = alpha
        L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs[0])
        m.surface_render_method = 'BLENDED'
    else:
        L.new(em.outputs[0], out.inputs[0])
    return m

def scene_attr(N, name):
    a = N.new('ShaderNodeAttribute'); a.attribute_type = 'VIEW_LAYER'; a.attribute_name = name
    return a.outputs['Fac']

def key_prop(sc, name, pairs):
    for f, v in pairs:
        sc[name] = float(v); sc.keyframe_insert(f'["{name}"]', frame=f)

def key_loc(ob, pairs):
    for f, v in pairs:
        ob.location = v; ob.keyframe_insert('location', frame=f)

def key_scale(ob, pairs):
    for f, v in pairs:
        ob.scale = v; ob.keyframe_insert('scale', frame=f)

def mesh_obj(name, verts, faces, mats=None, mat_idx=None):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    if mats:
        for m in mats: me.materials.append(m)
    if mat_idx:
        me.polygons.foreach_set('material_index', mat_idx)
    for p in me.polygons: p.use_smooth = True
    return bpy.data.objects.new(name, me)

def points_obj(name, pts, attrs):
    me = bpy.data.meshes.new(name); me.from_pydata(pts, [], []); me.update()
    for k, vals in attrs.items():
        at = me.attributes.new(k, 'FLOAT', 'POINT'); at.data.foreach_set('value', vals)
    return bpy.data.objects.new(name, me)

def gn_instancer(name, inst_obj, scale_attr='s', rot_attrs=('tilt', None, 'rotz'), extra=None):
    ng = bpy.data.node_groups.new(name, 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = ng.nodes, ng.links
    gi = N.new('NodeGroupInput'); go = N.new('NodeGroupOutput')
    oi = N.new('GeometryNodeObjectInfo'); oi.inputs['Object'].default_value = inst_obj
    iop = N.new('GeometryNodeInstanceOnPoints')
    def nattr(n):
        a = N.new('GeometryNodeInputNamedAttribute'); a.data_type = 'FLOAT'; a.inputs['Name'].default_value = n
        return a.outputs['Attribute']
    comb = N.new('ShaderNodeCombineXYZ')
    for i, n in enumerate(rot_attrs):
        if n: L.new(nattr(n), comb.inputs[i])
    e2r = N.new('FunctionNodeEulerToRotation'); L.new(comb.outputs[0], e2r.inputs[0])
    L.new(gi.outputs[0], iop.inputs['Points']); L.new(oi.outputs['Geometry'], iop.inputs['Instance'])
    L.new(e2r.outputs[0], iop.inputs['Rotation'])
    if scale_attr: L.new(nattr(scale_attr), iop.inputs['Scale'])
    L.new(iop.outputs[0], go.inputs[0])
    return ng

def add_gn(ob, ng):
    md = ob.modifiers.new('GN', 'NODES'); md.node_group = ng
    return md

# ======================================================================
#                                GLOBE
# ======================================================================
def to_vec(lat, lon, r=1.0):
    la, lo = math.radians(lat), math.radians(lon)
    return Vector((r * math.cos(la) * math.cos(lo), r * math.cos(la) * math.sin(lo), r * math.sin(la)))

def build_globe():
    sc = new_scene('Globe')
    w = bpy.data.worlds.new('GlobeWorld'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.004, 0.0045, 0.0045, 1); bg.inputs['Strength'].default_value = 1
    data = json.load(open(os.path.join(HERE, 'globe.json')))
    root = link(sc, bpy.data.objects.new('GlobeRoot', None))
    # тело планеты
    bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=0.995)
    body = bpy.context.active_object; bpy.context.collection.objects.unlink(body); link(sc, body)
    body.name = 'Planet'; body.parent = root
    for p in body.data.polygons: p.use_smooth = True
    m, N, L = mat('Planet'); b = bsdf_of(m)
    b.inputs['Base Color'].default_value = (0.012, 0.014, 0.014, 1); b.inputs['Roughness'].default_value = 0.55
    b.inputs['Specular IOR Level'].default_value = 0.35
    body.data.materials.append(m)
    # точки суши: один меш из маленьких дисков (быстрее инстансов)
    def dots(name, arr, size, col, strength, filt=None):
        verts, faces = [], []
        pts = [(arr[i] / 10, arr[i + 1] / 10) for i in range(0, len(arr), 2)]
        for la, lo in pts:
            if filt and not filt(la, lo): continue
            c = to_vec(la, lo, 1.0)
            n = c.normalized(); t = n.cross(Vector((0, 0, 1)))
            if t.length < 1e-4: t = Vector((1, 0, 0))
            t.normalize(); bt = n.cross(t)
            base = len(verts)
            for k in range(10):
                a = k / 10 * math.tau
                verts.append(tuple(c + (t * math.cos(a) + bt * math.sin(a)) * size))
            faces.append(tuple(range(base, base + 10)))
        ob = mesh_obj(name, verts, faces, [emis_mat(name + 'M', col, strength)])
        ob.parent = root; link(sc, ob); return ob
    dots('Land', data['land'], 0.0034, PAL['land_dot'], 0.7)
    dots('KZ', data['kz'], 0.0021, PAL['mint'], 1.6, lambda la, lo: la < 50.5)
    dots('KZNorth', data['kz'], 0.0026, PAL['mint'], 4.0, lambda la, lo: la >= 50.5)
    # граница Казахстана: кривая
    cu = bpy.data.curves.new('KZBorder', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.0007
    for ring in data['border']:
        pts = [(ring[i], ring[i + 1]) for i in range(0, len(ring), 2)]
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for i, (la, lo) in enumerate(pts):
            v = to_vec(la, lo, 1.002); sp.points[i].co = (*v, 1)
        sp.use_cyclic_u = True
    bo = bpy.data.objects.new('KZBorder', cu); cu.materials.append(emis_mat('BorderM', PAL['mint'], 3.0))
    bo.parent = root; link(sc, bo)
    # ореол атмосферы (френель)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1.035)
    atm = bpy.context.active_object; bpy.context.collection.objects.unlink(atm); link(sc, atm); atm.name = 'Atmosphere'
    for p in atm.data.polygons: p.use_smooth = True
    m, N, L = mat('Atmo')
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial'); lw = N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.35
    ramp = N.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.45; ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 0.97; ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = tuple(0.55 * a + 0.45 * b for a, b in zip(PAL['wind'], PAL['mint']))
    em.inputs['Strength'].default_value = 1.6
    tr = N.new('ShaderNodeBsdfTransparent'); add = N.new('ShaderNodeAddShader')
    mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 1.6
    L.new(lw.outputs['Facing'], ramp.inputs[0]); L.new(ramp.outputs[0], mul.inputs[0]); L.new(mul.outputs[0], em.inputs['Strength'])
    L.new(tr.outputs[0], add.inputs[0]); L.new(em.outputs[0], add.inputs[1]); L.new(add.outputs[0], out.inputs[0])
    m.surface_render_method = 'BLENDED'; m.use_backface_culling = True
    atm.data.materials.append(m)
    # ветер: ленты по западному переносу, оболочки вращаются быстрее планеты
    wind_m, N, L = mat('WindRibbon')
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial'); uv = N.new('ShaderNodeUVMap'); sep = N.new('ShaderNodeSeparateXYZ')
    L.new(uv.outputs[0], sep.inputs[0])
    # альфа: хвост к голове (u), мягкие края (v)
    pw = N.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 2.2
    L.new(sep.outputs[0], pw.inputs[0])
    vv = N.new('ShaderNodeMath'); vv.operation = 'PINGPONG'; vv.inputs[1].default_value = 0.5
    L.new(sep.outputs[1], vv.inputs[0])
    vm = N.new('ShaderNodeMath'); vm.operation = 'MULTIPLY'; vm.inputs[1].default_value = 2.0; L.new(vv.outputs[0], vm.inputs[0])
    a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; L.new(pw.outputs[0], a.inputs[0]); L.new(vm.outputs[0], a.inputs[1])
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = PAL['wind']; em.inputs['Strength'].default_value = 3.0
    tr = N.new('ShaderNodeBsdfTransparent'); mix = N.new('ShaderNodeMixShader')
    L.new(a.outputs[0], mix.inputs[0]); L.new(tr.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs[0])
    wind_m.surface_render_method = 'BLENDED'
    for shell in range(3):
        verts, faces, uvs = [], [], []
        r = 1.012 + shell * 0.006
        for s in range(55):
            lat0 = random.uniform(30, 64); lon0 = random.uniform(-180, 180)
            length = random.uniform(18, 46); amp = random.uniform(1.5, 6); ph = random.uniform(0, 6.28)
            seg = 28; wdt = random.uniform(0.0008, 0.0018)
            base = len(verts)
            for k in range(seg + 1):
                u = k / seg; lo = lon0 + u * length; la = lat0 + amp * math.sin(ph + u * 3.0)
                c = to_vec(la, lo, r); n = c.normalized()
                nxt = to_vec(lat0 + amp * math.sin(ph + (u + 0.01) * 3.0), lo + 0.01 * length, r)
                tg = (nxt - c).normalized(); side = n.cross(tg).normalized()
                ww = wdt * (0.3 + 0.7 * math.sin(math.pi * u))
                verts += [tuple(c - side * ww), tuple(c + side * ww)]
                uvs += [(u, 0), (u, 1)]
                if k: faces.append((base + 2 * k - 2, base + 2 * k - 1, base + 2 * k + 1, base + 2 * k))
        ob = mesh_obj(f'Wind{shell}', verts, faces, [wind_m])
        uvl = ob.data.uv_layers.new(name='UVMap')
        for poly in ob.data.polygons:
            for li in poly.loop_indices:
                uvl.data[li].uv = uvs[ob.data.loops[li].vertex_index]
        ob.parent = root; link(sc, ob)
        sp = (1.0 + shell * 0.35) * math.radians(38)
        ob.rotation_euler = (0, 0, 0); ob.keyframe_insert('rotation_euler', frame=1)
        ob.rotation_euler = (0, 0, sp * GLOBE_FRAMES / FPS); ob.keyframe_insert('rotation_euler', frame=GLOBE_FRAMES)
        set_linear(ob)
    # поворот планеты: Северный Казахстан (53N 68E) к камере (-Y)
    lon = 68.0; th = math.radians(-90 - lon)
    root.rotation_euler = (0, 0, th + math.radians(75)); root.keyframe_insert('rotation_euler', frame=1)
    root.rotation_euler = (0, 0, th + math.radians(8)); root.keyframe_insert('rotation_euler', frame=120)
    root.rotation_euler = (0, 0, th); root.keyframe_insert('rotation_euler', frame=GLOBE_FRAMES)
    # свет: мягкий ключ для объёма планеты
    sun = bpy.data.lights.new('GSun', 'SUN'); sun.energy = 2.2; sun.color = (1.0, 0.82, 0.68)
    so = link(sc, bpy.data.objects.new('GSun', sun)); so.rotation_euler = Euler((math.radians(70), 0, math.radians(-120)))
    # камера
    cam = bpy.data.cameras.new('GCam'); cam.lens = 50; cam.clip_start = 0.002; cam.clip_end = 100
    co = link(sc, bpy.data.objects.new('GCam', cam)); sc.camera = co
    tgt = link(sc, bpy.data.objects.new('GTarget', None))
    tc = co.constraints.new('TRACK_TO'); tc.target = tgt; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
    p = to_vec(53, -90, 1.0)  # точка после поворота: долгота смотрит в -Y
    key_loc(co, [(1, (0.5, -5.2, 1.4)), (70, (0.3, -4.0, 1.5)), (130, tuple(p * 1.55 + Vector((0.05, -0.2, -0.35)))),
                 (165, tuple(p * 1.16 + Vector((0.0, -0.14, -0.1)))), (GLOBE_FRAMES, tuple(p * 1.075 + Vector((0, -0.07, -0.04))))])
    key_loc(tgt, [(1, (0, 0, 0.1)), (70, (0, 0, 0.3)), (130, tuple(p * 0.98)), (GLOBE_FRAMES, tuple(p * 1.0 + Vector((0, 0.06, 0.05))))])
    cam.dof.use_dof = True; cam.dof.focus_object = tgt; cam.dof.aperture_fstop = 2.8
    eevee_common(sc, samples=24, volumes=False)
    sc.frame_start, sc.frame_end = 1, GLOBE_FRAMES
    return sc

def set_linear(ob):
    try:
        ad = ob.animation_data; act = ad.action
        fcs = None
        if hasattr(act, 'fcurves'):
            fcs = act.fcurves
        else:
            cb = act.layers[0].strips[0].channelbag(ad.action_slot); fcs = cb.fcurves
        for fc in fcs:
            for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
    except Exception as e:
        print('linear', e)

def eevee_common(sc, samples=32, volumes=True):
    e = sc.eevee
    for k, v in [('taa_render_samples', samples), ('use_shadows', True), ('use_raytracing', True), ('use_fast_gi', True),
                 ('volumetric_tile_size', '4'), ('volumetric_samples', 64), ('use_volumetric_shadows', volumes),
                 ('volumetric_end', 900.0), ('volumetric_start', 0.5), ('shadow_ray_count', 2), ('shadow_step_count', 8),
                 ('use_bloom', True)]:
        try: setattr(e, k, v)
        except Exception as ex: print('eevee', k, ex)
    vs = sc.view_settings
    try:
        vs.view_transform = 'AgX'
        looks = [i.identifier for i in vs.bl_rna.properties['look'].enum_items]
        lk = next((l for l in looks if 'Medium High' in l), None) or next((l for l in looks if 'Punchy' in l), 'None')
        vs.look = lk
    except Exception as ex: print('look', ex)
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '8'
    sc.render.image_settings.compression = 30

# ======================================================================
#                                FIELD
# ======================================================================
FIELD_X, FIELD_Y = 60.0, 40.0
SKY = {'horizon': GRADE['sky_horizon'], 'low': GRADE['sky_low'], 'top': GRADE['sky_top'], 'sunglow': GRADE['sky_sunglow']}
FOCI = [(-26.0, 16.0, 8.5), (21.0, 6.0, 7.5), (-4.0, -19.0, 7.0)]
RELEASE = [(x, y + 15.0, 7.0) for x, y, r in FOCI]
HIVES_Y = -49.0
HIVES_X = [-42 + 8.4 * i for i in range(10)]

def sunflower_mesh(mats):
    V, F, MI = [], [], []
    def quad(a, b, c, d, mi):
        i = len(V); V.extend([a, b, c, d]); F.append((i, i + 1, i + 2, i + 3)); MI.append(mi)
    def tri(a, b, c, mi):
        i = len(V); V.extend([a, b, c]); F.append((i, i + 1, i + 2)); MI.append(mi)
    H = 1.75; sides = 6; ring = []
    for k in range(9):
        z = H * k / 8; bend = 0.06 * (k / 8) ** 2; r = 0.022 - 0.008 * k / 8
        ring.append([(bend + r * math.cos(a / sides * math.tau), r * math.sin(a / sides * math.tau), z) for a in range(sides)])
    for k in range(8):
        for a in range(sides):
            b2 = (a + 1) % sides
            quad(ring[k][a], ring[k][b2], ring[k + 1][b2], ring[k + 1][a], 0)
    # листья
    for j, z in enumerate([0.45, 0.75, 1.05, 1.32, 1.52]):
        ang = j * 2.4; L = 0.34 - 0.04 * j; W = 0.13 - 0.012 * j
        d = Vector((math.cos(ang), math.sin(ang), 0)); s = Vector((-d.y, d.x, 0))
        o = Vector((0.06 * (z / H) ** 2, 0, z))
        p0 = o; p1 = o + d * L * 0.35 + s * W + Vector((0, 0, 0.05)); pm = o + d * L * 0.4 + Vector((0, 0, 0.07))
        p2 = o + d * L * 0.35 - s * W + Vector((0, 0, 0.05)); tip = o + d * L + Vector((0, 0, -0.06))
        p3 = o + d * L * 0.72 + s * W * 0.6 + Vector((0, 0, 0.0)); p4 = o + d * L * 0.72 - s * W * 0.6
        quad(tuple(p0), tuple(p1), tuple(p3), tuple(pm), 0); quad(tuple(p0), tuple(pm), tuple(p4), tuple(p2), 0)
        tri(tuple(pm), tuple(p3), tuple(tip), 0); tri(tuple(pm), tuple(tip), tuple(p4), 0)
    # корзинка: смотрит на восток (+X), наклон вниз
    c = Vector((0.08, 0, H + 0.02)); n = Vector((math.cos(math.radians(55)), 0, math.sin(math.radians(55))))
    u = Vector((0, 1, 0)); v = n.cross(u).normalized()
    R = 0.075; seg = 14
    cen = c + n * 0.035
    rimp = [c + (u * math.cos(a / seg * math.tau) + v * math.sin(a / seg * math.tau)) * R for a in range(seg)]
    for a in range(seg):
        tri(tuple(cen), tuple(rimp[a]), tuple(rimp[(a + 1) % seg]), 1)
    back = c - n * 0.05
    for a in range(seg):
        tri(tuple(back), tuple(rimp[(a + 1) % seg]), tuple(rimp[a]), 0)
    for ring_i, (np_, r0, r1, w, off) in enumerate([(16, 0.06, 0.15, 0.03, 0.0), (16, 0.065, 0.13, 0.026, 0.5)]):
        for k in range(np_):
            a = (k + off) / np_ * math.tau
            dr = u * math.cos(a) + v * math.sin(a); sd = u * -math.sin(a) + v * math.cos(a)
            b0 = c + dr * r0 + sd * w * 0.5 - n * 0.005 * ring_i; b1 = c + dr * r0 - sd * w * 0.5 - n * 0.005 * ring_i
            mid = c + dr * (r0 + r1) * 0.5 + n * (0.03 + 0.01 * ring_i)
            m0 = mid + sd * w * 0.6; m1 = mid - sd * w * 0.6
            tp = c + dr * (r1 * 0.7) + n * (0.1 + 0.02 * ring_i)
            quad(tuple(b0), tuple(b1), tuple(m1), tuple(m0), 2); tri(tuple(m0), tuple(m1), tuple(tp), 2)
    ob = mesh_obj('SunflowerSrc', V, F, mats, MI)
    return ob

def plant_material(name, healthy, wilted, translucency=0.35, treated_tint=True):
    m, N, L = mat(name); b = bsdf_of(m); out = next(n for n in N if n.type == 'OUTPUT_MATERIAL')
    def iattr(n):
        a = N.new('ShaderNodeAttribute'); a.attribute_type = 'INSTANCER'; a.attribute_name = n
        return a.outputs['Fac']
    h = iattr('h'); rnd = iattr('rnd'); fid = iattr('fid')
    # лечение по очагу: treat0..2 из сцены
    tsum = None
    for i in range(3):
        cmp = N.new('ShaderNodeMath'); cmp.operation = 'COMPARE'; cmp.inputs[1].default_value = float(i); cmp.inputs[2].default_value = 0.1
        L.new(fid, cmp.inputs[0]); mm = N.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'
        L.new(cmp.outputs[0], mm.inputs[0]); L.new(scene_attr(N, f'treat{i}'), mm.inputs[1])
        if tsum is None: tsum = mm.outputs[0]
        else:
            ad = N.new('ShaderNodeMath'); ad.operation = 'ADD'; L.new(tsum, ad.inputs[0]); L.new(mm.outputs[0], ad.inputs[1]); tsum = ad.outputs[0]
    # вариация цвета
    var = N.new('ShaderNodeMix'); var.data_type = 'RGBA'
    var.inputs['A'].default_value = healthy; var.inputs['B'].default_value = tuple(min(1, c * 1.35) for c in healthy[:3]) + (1,)
    L.new(rnd, var.inputs['Factor'])
    wil = N.new('ShaderNodeMix'); wil.data_type = 'RGBA'; L.new(var.outputs['Result'], wil.inputs['A'])
    wil.inputs['B'].default_value = wilted
    # увядание тем меньше, чем больше лечение (частично)
    inv = N.new('ShaderNodeMath'); inv.operation = 'MULTIPLY_ADD'; inv.inputs[1].default_value = -0.45; inv.inputs[2].default_value = 1.0
    L.new(tsum, inv.inputs[0]); hm = N.new('ShaderNodeMath'); hm.operation = 'MULTIPLY'; L.new(h, hm.inputs[0]); L.new(inv.outputs[0], hm.inputs[1])
    L.new(hm.outputs[0], wil.inputs['Factor'])
    L.new(wil.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.62
    if treated_tint:
        e = N.new('ShaderNodeMath'); e.operation = 'MULTIPLY'; L.new(h, e.inputs[0]); L.new(tsum, e.inputs[1])
        e2 = N.new('ShaderNodeMath'); e2.operation = 'MULTIPLY'; e2.inputs[1].default_value = 0.55; L.new(e.outputs[0], e2.inputs[0])
        b.inputs['Emission Color'].default_value = PAL['mint']; L.new(e2.outputs[0], b.inputs['Emission Strength'])
    tl = N.new('ShaderNodeBsdfTranslucent'); L.new(wil.outputs['Result'], tl.inputs['Color'])
    mix = N.new('ShaderNodeMixShader'); mix.inputs[0].default_value = translucency
    L.new(b.outputs[0], mix.inputs[1]); L.new(tl.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs[0])
    return m

def volume_material(name, col, density_attr, dens=0.9, emit=0.08, scale=2.6, aniso=0.55):
    m, N, L = mat(name)
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial'); pv = N.new('ShaderNodeVolumePrincipled')
    tc = N.new('ShaderNodeTexCoord'); nz = N.new('ShaderNodeTexNoise'); nz.noise_dimensions = '4D'
    nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 6; nz.inputs['Roughness'].default_value = 0.6
    L.new(tc.outputs['Object'], nz.inputs['Vector'])
    L.new(scene_attr(N, 'cloudtime'), nz.inputs['W'])
    # мягкий эллипсоид: 1 - |p|
    ln = N.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L.new(tc.outputs['Object'], ln.inputs[0])
    fall = N.new('ShaderNodeMapRange'); fall.inputs['From Min'].default_value = 1.0; fall.inputs['From Max'].default_value = 0.25
    L.new(ln.outputs['Value'], fall.inputs['Value'])
    nr = N.new('ShaderNodeMapRange'); nr.inputs['From Min'].default_value = 0.38; nr.inputs['From Max'].default_value = 0.72
    L.new(nz.outputs['Fac'], nr.inputs['Value'])
    m1 = N.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; L.new(fall.outputs['Result'], m1.inputs[0]); L.new(nr.outputs['Result'], m1.inputs[1])
    m2 = N.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; L.new(m1.outputs[0], m2.inputs[0]); L.new(scene_attr(N, density_attr), m2.inputs[1])
    m3 = N.new('ShaderNodeMath'); m3.operation = 'MULTIPLY'; m3.inputs[1].default_value = dens; L.new(m2.outputs[0], m3.inputs[0])
    L.new(m3.outputs[0], pv.inputs['Density'])
    pv.inputs['Color'].default_value = col; pv.inputs['Anisotropy'].default_value = aniso
    pv.inputs['Emission Color'].default_value = col
    me = N.new('ShaderNodeMath'); me.operation = 'MULTIPLY'; me.inputs[1].default_value = emit * 10; L.new(m2.outputs[0], me.inputs[0])
    L.new(me.outputs[0], pv.inputs['Emission Strength'])
    L.new(pv.outputs[0], out.inputs['Volume'])
    return m

def cube(sc, name, size=(1, 1, 1), loc=(0, 0, 0), m=None):
    bpy.ops.mesh.primitive_cube_add(size=2, location=loc)
    o = bpy.context.active_object; bpy.context.collection.objects.unlink(o); link(sc, o)
    o.name = name; o.scale = size
    if m: o.data.materials.append(m)
    return o

def prim(sc, op, name, m=None, **kw):
    getattr(bpy.ops.mesh, op)(**kw)
    o = bpy.context.active_object; bpy.context.collection.objects.unlink(o); link(sc, o); o.name = name
    if m: o.data.materials.append(m)
    return o

def join(sc, objs, name):
    for o in bpy.context.view_layer.objects.selected: o.select_set(False)
    ctx_layer = sc.view_layers[0]
    with bpy.context.temp_override(scene=sc, view_layer=ctx_layer, active_object=objs[0], selected_editable_objects=objs, selected_objects=objs):
        bpy.ops.object.join()
    objs[0].name = name
    return objs[0]

def build_field():
    sc = new_scene('Field')
    # ---- мир: закатное небо и лёгкая дымка ----
    w = bpy.data.worlds.new('Dusk'); sc.world = w; w.use_nodes = True
    N, L = w.node_tree.nodes, w.node_tree.links
    bg = next(n for n in N if n.type == 'BACKGROUND')
    tcw = N.new('ShaderNodeTexCoord'); sepw = N.new('ShaderNodeSeparateXYZ'); L.new(tcw.outputs['Generated'], sepw.inputs[0])
    grad = N.new('ShaderNodeValToRGB'); cr = grad.color_ramp
    cr.elements[0].position = 0.0; cr.elements[0].color = SKY['horizon']
    cr.elements[1].position = 0.5; cr.elements[1].color = SKY['top']
    e = cr.elements.new(0.06); e.color = SKY['low']
    L.new(sepw.outputs[2], grad.inputs[0])
    # свечение у солнца (запад-юго-запад)
    sd = Vector((-math.cos(math.radians(15)), -math.sin(math.radians(15)), 0.12)).normalized()
    dp = N.new('ShaderNodeVectorMath'); dp.operation = 'DOT_PRODUCT'; dp.inputs[1].default_value = tuple(sd)
    L.new(tcw.outputs['Generated'], dp.inputs[0])
    gp = N.new('ShaderNodeMath'); gp.operation = 'POWER'; gp.inputs[1].default_value = 6.0
    cl = N.new('ShaderNodeMath'); cl.operation = 'MAXIMUM'; cl.inputs[1].default_value = 0.0; L.new(dp.outputs['Value'], cl.inputs[0]); L.new(cl.outputs[0], gp.inputs[0])
    glow = N.new('ShaderNodeMix'); glow.data_type = 'RGBA'; glow.blend_type = 'ADD'; L.new(gp.outputs[0], glow.inputs['Factor'])
    L.new(grad.outputs[0], glow.inputs['A']); glow.inputs['B'].default_value = SKY['sunglow']
    L.new(glow.outputs['Result'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1.0
    hm_, Nh, Lh = mat('Haze')
    for n in list(Nh): Nh.remove(n)
    ho = Nh.new('ShaderNodeOutputMaterial'); hv = Nh.new('ShaderNodeVolumePrincipled')
    hv.inputs['Color'].default_value = GRADE['haze']; hv.inputs['Anisotropy'].default_value = 0.65
    hmul = Nh.new('ShaderNodeMath'); hmul.operation = 'MULTIPLY'; hmul.inputs[1].default_value = 0.00022
    Lh.new(scene_attr(Nh, 'haze'), hmul.inputs[0]); Lh.new(hmul.outputs[0], hv.inputs['Density'])
    Lh.new(hv.outputs[0], ho.inputs['Volume'])
    cube(sc, 'Haze', (650, 650, 45), (0, 0, 45), hm_)
    # ---- солнце с запада, низко ----
    el = GRADE['light_elev']
    sun = bpy.data.lights.new('Sun', 'SUN'); sun.energy = GRADE['sun_energy']; sun.color = GRADE['sun']; sun.angle = math.radians(1.2)
    so = link(sc, bpy.data.objects.new('Sun', sun)); so.rotation_euler = Euler((0, math.radians(-(90 - el)), math.radians(15)))
    fill = bpy.data.lights.new('SkyFill', 'SUN'); fill.energy = GRADE['fill_energy']; fill.color = GRADE['fill']; fill.use_shadow = False
    fo = link(sc, bpy.data.objects.new('SkyFill', fill)); fo.rotation_euler = Euler((math.radians(25), 0, math.radians(160)))
    # ---- земля ----
    m, N, L = mat('Ground'); b = bsdf_of(m)
    tc = N.new('ShaderNodeTexCoord'); nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.02
    nz.inputs['Detail'].default_value = 8; L.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = N.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = GRADE['ground_a']; ramp.color_ramp.elements[1].color = GRADE['ground_b']
    L.new(nz.outputs['Fac'], ramp.inputs[0])
    # поле темнее (почва между рядами)
    sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs[0])
    ax = N.new('ShaderNodeMath'); ax.operation = 'ABSOLUTE'; L.new(sep.outputs[0], ax.inputs[0])
    ay = N.new('ShaderNodeMath'); ay.operation = 'ABSOLUTE'; L.new(sep.outputs[1], ay.inputs[0])
    cx = N.new('ShaderNodeMath'); cx.operation = 'LESS_THAN'; cx.inputs[1].default_value = FIELD_X + 0.5; L.new(ax.outputs[0], cx.inputs[0])
    cy = N.new('ShaderNodeMath'); cy.operation = 'LESS_THAN'; cy.inputs[1].default_value = FIELD_Y + 0.5; L.new(ay.outputs[0], cy.inputs[0])
    inf = N.new('ShaderNodeMath'); inf.operation = 'MULTIPLY'; L.new(cx.outputs[0], inf.inputs[0]); L.new(cy.outputs[0], inf.inputs[1])
    mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; L.new(inf.outputs[0], mx.inputs['Factor']); L.new(ramp.outputs[0], mx.inputs['A'])
    mx.inputs['B'].default_value = GRADE['field_soil']
    # дорога у ульев
    rd = N.new('ShaderNodeMath'); rd.operation = 'COMPARE'; rd.inputs[1].default_value = HIVES_Y + 4.0; rd.inputs[2].default_value = 1.6
    L.new(sep.outputs[1], rd.inputs[0])
    mx2 = N.new('ShaderNodeMix'); mx2.data_type = 'RGBA'; L.new(rd.outputs[0], mx2.inputs['Factor']); L.new(mx.outputs['Result'], mx2.inputs['A'])
    mx2.inputs['B'].default_value = GRADE['road']
    L.new(mx2.outputs['Result'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.95
    bpy.ops.mesh.primitive_plane_add(size=5000); g = bpy.context.active_object
    bpy.context.collection.objects.unlink(g); link(sc, g); g.name = 'Ground'; g.data.materials.append(m)
    # ---- подсолнечник ----
    green = plant_material('Leaf', GRADE['leaf'], GRADE['leaf_wilted'], 0.4)
    disc_m, N, L = mat('Disc'); bsdf_of(disc_m).inputs['Base Color'].default_value = GRADE['bud_disc']; bsdf_of(disc_m).inputs['Roughness'].default_value = 0.8
    petal = plant_material('Petal', GRADE['bract'], GRADE['bract_wilted'], 0.45)
    src = sunflower_mesh([green, disc_m, petal]); link(sc, src); src.location = (0, 0, -500); src.hide_render = True; src.hide_viewport = True
    pts, at = [], {'h': [], 'rnd': [], 'fid': [], 's': [], 'tilt': [], 'rotz': []}
    xs = 0.76; ys = 0.52
    nx = int(2 * FIELD_X / xs); ny = int(2 * FIELD_Y / ys)
    for i in range(nx):
        x0 = -FIELD_X + (i + 0.5) * xs
        for j in range(ny):
            y = -FIELD_Y + (j + 0.5) * ys + random.uniform(-0.12, 0.12)
            x = x0 + random.uniform(-0.08, 0.08)
            if random.random() < 0.03: continue
            hv, fid = 0.0, -1.0
            for k, (fx, fy, fr) in enumerate(FOCI):
                d = math.hypot(x - fx, y - fy) / (fr * (1 + 0.18 * math.sin(math.atan2(y - fy, x - fx) * 3 + k)))
                v = max(0.0, min(1.0, (1.15 - d) / 0.45))
                if v > hv: hv, fid = v, float(k)
            pts.append((x, y, 0.0))
            at['h'].append(hv); at['rnd'].append(random.random()); at['fid'].append(fid)
            at['s'].append(random.uniform(0.86, 1.12) * (1 - 0.14 * hv))
            at['tilt'].append(random.uniform(-0.06, 0.06) + 0.25 * hv * random.uniform(0.5, 1))
            at['rotz'].append(math.pi + 0.26 + random.uniform(-0.45, 0.45) + hv * random.uniform(-1.5, 1.5))
    print('sunflowers', len(pts))
    pf = points_obj('Sunflowers', pts, at); link(sc, pf); add_gn(pf, gn_instancer('SunflowerGN', src))
    # ---- лесополоса на севере ----
    tree_m, N, L = mat('Tree'); bsdf_of(tree_m).inputs['Base Color'].default_value = GRADE['tree']; bsdf_of(tree_m).inputs['Roughness'].default_value = 0.9
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
    tsrc = bpy.context.active_object; bpy.context.collection.objects.unlink(tsrc); link(sc, tsrc); tsrc.name = 'TreeSrc'
    for v in tsrc.data.vertices:
        v.co *= 1 + 0.16 * math.sin(v.co.x * 7.1 + 1) * math.cos(v.co.y * 6.3 + v.co.z * 5) + 0.08 * math.sin(v.co.z * 13 + v.co.x * 11)
    for poly in tsrc.data.polygons: poly.use_smooth = True
    tsrc.data.materials.append(tree_m); tsrc.location = (0, 0, -600); tsrc.hide_render = True; tsrc.hide_viewport = True
    tp, ta = [], {'s': [], 'rotz': [], 'tilt': []}
    for k in range(300):
        x = random.uniform(-120, 120); y = random.uniform(FIELD_Y + 9, FIELD_Y + 18); top = random.uniform(7, 12)
        for c in range(7):
            s = random.uniform(1.3, 2.6)
            tp.append((x + random.uniform(-2.2, 2.2), y + random.uniform(-2.2, 2.2), top * random.uniform(0.55, 1.0)))
            ta['s'].append(s); ta['rotz'].append(random.uniform(0, 6)); ta['tilt'].append(random.uniform(0, 1))
    # редкие деревья у дороги за ульями
    for k in range(26):
        x = random.choice((random.uniform(-150, -100), random.uniform(70, 140))); y = random.uniform(HIVES_Y - 30, HIVES_Y - 8)
        for c in range(5):
            s = random.uniform(1.2, 2.2); tp.append((x + random.uniform(-2, 2), y + random.uniform(-2, 2), random.uniform(3, 6)))
            ta['s'].append(s); ta['rotz'].append(random.uniform(0, 6)); ta['tilt'].append(0.3)
    tr = points_obj('Trees', tp, ta); link(sc, tr); add_gn(tr, gn_instancer('TreeGN', tsrc))
    # ---- сухая степная трава у дороги ----
    gm = plant_material('Grass', GRADE['grass'], GRADE['grass'], 0.4, treated_tint=False)
    V, F = [], []
    for k in range(6):
        a = k / 6 * math.tau + random.uniform(-0.3, 0.3); d = Vector((math.cos(a), math.sin(a), 0)); sd_ = Vector((-d.y, d.x, 0)) * 0.012
        hgt = random.uniform(0.25, 0.5); tipp = d * random.uniform(0.08, 0.2) + Vector((0, 0, hgt))
        b0 = len(V); V += [tuple(-sd_), tuple(sd_), tuple(tipp)]; F.append((b0, b0 + 1, b0 + 2))
    gsrc = mesh_obj('GrassSrc', V, F, [gm]); link(sc, gsrc); gsrc.location = (0, 0, -900); gsrc.hide_render = True; gsrc.hide_viewport = True
    gp_, ga = [], {'s': [], 'rotz': [], 'tilt': [], 'rnd': [], 'h': [], 'fid': []}
    for k in range(38000):
        x = random.uniform(-125, 100); y = random.uniform(-112, HIVES_Y - 3.5)
        gp_.append((x, y, 0)); ga['s'].append(random.uniform(0.6, 1.6)); ga['rotz'].append(random.uniform(0, 6.3)); ga['tilt'].append(random.uniform(-0.15, 0.15))
        ga['rnd'].append(random.random()); ga['h'].append(random.uniform(0, 0.6)); ga['fid'].append(-1.0)
    for k in range(9000):
        x = random.choice((random.uniform(-125, -FIELD_X - 1), random.uniform(FIELD_X + 1, 100))); y = random.uniform(HIVES_Y - 3, FIELD_Y + 8)
        gp_.append((x, y, 0)); ga['s'].append(random.uniform(0.6, 1.4)); ga['rotz'].append(random.uniform(0, 6.3)); ga['tilt'].append(0.0)
        ga['rnd'].append(random.random()); ga['h'].append(random.uniform(0, 0.6)); ga['fid'].append(-1.0)
    gobj = points_obj('Grass', gp_, ga); link(sc, gobj); add_gn(gobj, gn_instancer('GrassGN', gsrc))
    # ---- ульи ----
    hive_cols = [GRADE['hive_a'], GRADE['hive_b']]
    hm = []
    for i, col in enumerate(hive_cols):
        mm, N, L = mat(f'Hive{i}'); bsdf_of(mm).inputs['Base Color'].default_value = col; bsdf_of(mm).inputs['Roughness'].default_value = 0.6; hm.append(mm)
    roof_m, N, L = mat('HiveRoof'); bsdf_of(roof_m).inputs['Base Color'].default_value = (0.4, 0.4, 0.4, 1); bsdf_of(roof_m).inputs['Metallic'].default_value = 0.7; bsdf_of(roof_m).inputs['Roughness'].default_value = 0.35
    stand_m, N, L = mat('Stand'); bsdf_of(stand_m).inputs['Base Color'].default_value = (0.09, 0.06, 0.035, 1)
    # кольца риска / безопасности под ульями
    ring_m, N, L = mat('HiveRing')
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); tr_ = N.new('ShaderNodeBsdfTransparent'); add = N.new('ShaderNodeMixShader')
    mixc = N.new('ShaderNodeMix'); mixc.data_type = 'RGBA'; mixc.inputs['A'].default_value = PAL['hive_glow']; mixc.inputs['B'].default_value = PAL['drift']
    L.new(scene_attr(N, 'risk'), mixc.inputs['Factor']); L.new(mixc.outputs['Result'], em.inputs['Color'])
    tc = N.new('ShaderNodeTexCoord'); ln = N.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L.new(tc.outputs['Object'], ln.inputs[0])
    rr = N.new('ShaderNodeMapRange'); rr.inputs['From Min'].default_value = 1.0; rr.inputs['From Max'].default_value = 0.0
    L.new(ln.outputs['Value'], rr.inputs['Value'])
    pw = N.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 2.0; L.new(rr.outputs['Result'], pw.inputs[0])
    gl = N.new('ShaderNodeMath'); gl.operation = 'MULTIPLY'; L.new(pw.outputs[0], gl.inputs[0])
    am = N.new('ShaderNodeMath'); am.operation = 'MAXIMUM'; L.new(scene_attr(N, 'risk'), am.inputs[0]); L.new(scene_attr(N, 'safe'), am.inputs[1])
    L.new(am.outputs[0], gl.inputs[1]); L.new(gl.outputs[0], add.inputs[0])
    em.inputs['Strength'].default_value = 3.0
    L.new(tr_.outputs[0], add.inputs[1]); L.new(em.outputs[0], add.inputs[2]); L.new(add.outputs[0], out.inputs[0])
    ring_m.surface_render_method = 'BLENDED'
    for i, x in enumerate(HIVES_X):
        y = HIVES_Y + random.uniform(-0.4, 0.4); rz = random.uniform(-0.08, 0.08)
        parts = []
        parts.append(cube(sc, f'Stand{i}', (0.32, 0.27, 0.12), (x, y, 0.12), stand_m))
        for s in range(2 + (i % 2)):
            parts.append(cube(sc, f'Super{i}_{s}', (0.26, 0.22, 0.13), (x, y, 0.37 + s * 0.27), hm[(i + s) % 2]))
        top = 0.37 + (2 + (i % 2)) * 0.27 - 0.1
        parts.append(cube(sc, f'Roof{i}', (0.3, 0.26, 0.045), (x, y, top + 0.04), roof_m))
        h = join(sc, parts, f'Hive{i}')
        h.rotation_euler = (0, 0, rz); h.scale = tuple(v * 1.3 for v in h.scale)
        bpy.ops.mesh.primitive_plane_add(size=2, location=(x, y + 0.6, 0.03))
        rg = bpy.context.active_object; bpy.context.collection.objects.unlink(rg); link(sc, rg); rg.name = f'HiveGlow{i}'
        rg.scale = (2.2, 2.2, 1); rg.data.materials.append(ring_m)
    # ---- пчёлы: GN, кружат над ульями ----
    bee_m = emis_mat('Bee', PAL['bee'], 6.0, blended=True)
    Nb, Lb = bee_m.node_tree.nodes, bee_m.node_tree.links
    Lb.new(scene_attr(Nb, 'bees'), next(n for n in Nb if n.type == 'MIX_SHADER').inputs[0])
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.045)
    bsrc = bpy.context.active_object; bpy.context.collection.objects.unlink(bsrc); link(sc, bsrc); bsrc.name = 'BeeSrc'
    bsrc.data.materials.append(bee_m); bsrc.location = (0, 0, -700); bsrc.hide_render = True; bsrc.hide_viewport = True
    bp, ba = [], {'ph': [], 'r': [], 'w': [], 'zz': []}
    for x in HIVES_X:
        for k in range(26):
            bp.append((x, HIVES_Y, 0.0)); ba['ph'].append(random.uniform(0, 6.28)); ba['r'].append(random.uniform(0.6, 3.2))
            ba['w'].append(random.uniform(1.5, 4.0) * random.choice((-1, 1))); ba['zz'].append(random.uniform(0.5, 2.6))
    bees = points_obj('Bees', bp, ba); link(sc, bees)
    ng = bpy.data.node_groups.new('BeeGN', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    sk = ng.interface.new_socket('Amount', in_out='INPUT', socket_type='NodeSocketFloat'); sk.default_value = 1.0
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    Nn, Ll = ng.nodes, ng.links
    gi = Nn.new('NodeGroupInput'); go = Nn.new('NodeGroupOutput'); st = Nn.new('GeometryNodeInputSceneTime')
    def na(n):
        a = Nn.new('GeometryNodeInputNamedAttribute'); a.data_type = 'FLOAT'; a.inputs['Name'].default_value = n; return a.outputs['Attribute']
    def mth(op, a, b=None, c=None):
        m_ = Nn.new('ShaderNodeMath'); m_.operation = op
        for idx, val in enumerate((a, b, c)):
            if val is None: continue
            if isinstance(val, (int, float)): m_.inputs[idx].default_value = val
            else: Ll.new(val, m_.inputs[idx])
        return m_.outputs[0]
    ang = mth('ADD', mth('MULTIPLY', st.outputs['Seconds'], na('w')), na('ph'))
    r = na('r')
    ox = mth('MULTIPLY', mth('COSINE', ang), r); oy = mth('MULTIPLY', mth('SINE', ang), mth('MULTIPLY', r, 0.7))
    oz = mth('ADD', na('zz'), mth('MULTIPLY', mth('SINE', mth('MULTIPLY', ang, 2.3)), 0.35))
    comb = Nn.new('ShaderNodeCombineXYZ'); Ll.new(ox, comb.inputs[0]); Ll.new(mth('ADD', oy, 0.8), comb.inputs[1]); Ll.new(oz, comb.inputs[2])
    sp = Nn.new('GeometryNodeSetPosition'); Ll.new(gi.outputs[0], sp.inputs['Geometry']); Ll.new(comb.outputs[0], sp.inputs['Offset'])
    oi = Nn.new('GeometryNodeObjectInfo'); oi.inputs['Object'].default_value = bsrc
    iop = Nn.new('GeometryNodeInstanceOnPoints'); Ll.new(sp.outputs[0], iop.inputs['Points']); Ll.new(oi.outputs['Geometry'], iop.inputs['Instance'])
    Ll.new(gi.outputs[1], iop.inputs['Scale']); Ll.new(iop.outputs[0], go.inputs[0])
    bmd = add_gn(bees, ng)
    # ---- ветер: штрихи, текут на юг (к ульям) ----
    wind_m, N, L = mat('WindStreak')
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial'); uv = N.new('ShaderNodeUVMap'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(uv.outputs[0], sep.inputs[0])
    pp = N.new('ShaderNodeMath'); pp.operation = 'POWER'; pp.inputs[1].default_value = 2.0; L.new(sep.outputs[0], pp.inputs[0])
    vv = N.new('ShaderNodeMath'); vv.operation = 'PINGPONG'; vv.inputs[1].default_value = 0.5; L.new(sep.outputs[1], vv.inputs[0])
    a1 = N.new('ShaderNodeMath'); a1.operation = 'MULTIPLY'; L.new(pp.outputs[0], a1.inputs[0]); L.new(vv.outputs[0], a1.inputs[1])
    a2 = N.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; L.new(a1.outputs[0], a2.inputs[0]); L.new(scene_attr(N, 'wind'), a2.inputs[1])
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = PAL['wind']; em.inputs['Strength'].default_value = 4.0
    trn = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader')
    L.new(a2.outputs[0], mx.inputs[0]); L.new(trn.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
    wind_m.surface_render_method = 'BLENDED'
    # штрих: две скрещённые ленты длиной 5 м вдоль -Y
    V, F = [], []
    for side in (Vector((0.045, 0, 0)),):
        b0 = len(V)
        for k in range(9):
            y = 7.0 - 14 * k / 8
            V += [tuple(Vector((0, y, 0)) - side), tuple(Vector((0, y, 0)) + side)]
            if k: F.append((b0 + 2 * k - 2, b0 + 2 * k - 1, b0 + 2 * k + 1, b0 + 2 * k))
    ws = mesh_obj('StreakSrc', V, F, [wind_m])
    uvl = ws.data.uv_layers.new(name='UVMap')
    for poly in ws.data.polygons:
        for li in poly.loop_indices:
            vi = ws.data.loops[li].vertex_index; k = vi // 2
            uvl.data[li].uv = (1 - k / 8, vi % 2)
    link(sc, ws); ws.location = (0, 0, -800); ws.hide_render = True; ws.hide_viewport = True
    wp, wa = [], {'y0': [], 'zz': []}
    for k in range(40):
        wp.append((random.uniform(-75, 75), 0.0, 0.0)); wa['y0'].append(random.uniform(0, 140)); wa['zz'].append(random.uniform(2.6, 4.2))
    wobj = points_obj('Wind', wp, wa); link(sc, wobj)
    ng = bpy.data.node_groups.new('WindGN', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    Nn, Ll = ng.nodes, ng.links
    gi = Nn.new('NodeGroupInput'); go = Nn.new('NodeGroupOutput'); st = Nn.new('GeometryNodeInputSceneTime')
    pos = Nn.new('GeometryNodeInputPosition'); sx = Nn.new('ShaderNodeSeparateXYZ'); Ll.new(pos.outputs[0], sx.inputs[0])
    trav = mth('FLOORED_MODULO', mth('ADD', mth('MULTIPLY', st.outputs['Seconds'], 9.0), na('y0')), 140.0)
    yy = mth('SUBTRACT', 72.0, trav)
    zz = mth('ADD', na('zz'), mth('MULTIPLY', mth('SINE', mth('ADD', mth('MULTIPLY', trav, 0.08), na('y0'))), 0.25))
    xx = mth('ADD', sx.outputs[0], mth('MULTIPLY', mth('SINE', mth('MULTIPLY', trav, 0.05)), 2.0))
    comb = Nn.new('ShaderNodeCombineXYZ'); Ll.new(xx, comb.inputs[0]); Ll.new(yy, comb.inputs[1]); Ll.new(zz, comb.inputs[2])
    spn = Nn.new('GeometryNodeSetPosition'); Ll.new(gi.outputs[0], spn.inputs['Geometry']); Ll.new(comb.outputs[0], spn.inputs['Position'])
    scl = mth('SINE', mth('MULTIPLY', trav, math.pi / 140))
    oi = Nn.new('GeometryNodeObjectInfo'); oi.inputs['Object'].default_value = ws
    iop = Nn.new('GeometryNodeInstanceOnPoints'); Ll.new(spn.outputs[0], iop.inputs['Points']); Ll.new(oi.outputs['Geometry'], iop.inputs['Instance'])
    Ll.new(scl, iop.inputs['Scale']); Ll.new(iop.outputs[0], go.inputs[0])
    add_gn(wobj, ng)
    # ---- облако сплошной обработки ----
    cloud_m = volume_material('BlanketCloud', PAL['drift'], 'blanket', dens=0.12, emit=0.03, scale=2.2)
    blanket = cube(sc, 'Blanket', (8, 6, 4), (40, FIELD_Y - 2, 4), cloud_m)
    # ---- точечные облачка DriftWise ----
    puffs = []
    for i, (rx, ry, rz) in enumerate(RELEASE):
        pm = volume_material(f'Puff{i}', PAL['target'], f'puff{i}', dens=0.9, emit=0.1, scale=3.2)
        p = cube(sc, f'Puff{i}', (0.5, 0.5, 0.5), (rx, ry, rz), pm); puffs.append(p)
    # ---- метки: кольца на очагах (риск -> мята), лучи точек выпуска ----
    rings, pins = [], []
    for i, (fx, fy, fr) in enumerate(FOCI):
        rm, N, L = mat(f'FocusRing{i}')
        for n in list(N): N.remove(n)
        out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); trn = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader')
        cm = N.new('ShaderNodeMix'); cm.data_type = 'RGBA'; cm.inputs['A'].default_value = PAL['focus']; cm.inputs['B'].default_value = PAL['target']
        L.new(scene_attr(N, f'treat{i}'), cm.inputs['Factor']); L.new(cm.outputs['Result'], em.inputs['Color']); em.inputs['Strength'].default_value = 4
        L.new(scene_attr(N, 'rings'), mx.inputs[0]); L.new(trn.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
        rm.surface_render_method = 'BLENDED'
        rg = prim(sc, 'primitive_torus_add', f'FocusRing{i}', rm, major_radius=fr * 1.08, minor_radius=0.06, major_segments=96, minor_segments=6, location=(fx, fy, 2.15))
        rings.append(rg)
        pin_m = emis_mat(f'PinM{i}', PAL['mint'], 1.0, blended=True, alpha=1.0)
        # прозрачность луча из сцены
        Np, Lp = pin_m.node_tree.nodes, pin_m.node_tree.links
        mixn = next(n for n in Np if n.type == 'MIX_SHADER'); Lp.new(scene_attr(Np, f'pin{i}'), mixn.inputs[0])
        next(n for n in Np if n.type == 'EMISSION').inputs['Strength'].default_value = 12
        rx, ry, rz = RELEASE[i]
        pn = prim(sc, 'primitive_cylinder_add', f'Pin{i}', pin_m, radius=0.05, depth=rz + 6, vertices=8, location=(rx, ry, (rz + 6) / 2))
        dk = prim(sc, 'primitive_torus_add', f'PinRing{i}', pin_m, major_radius=0.9, minor_radius=0.05, major_segments=48, minor_segments=5, location=(rx, ry, 2.2))
        pins.append((pn, dk))
    # ---- дрон ----
    drone = build_drone(sc)
    # ---- маршрут DriftWise (зелёный), рисуется по ходу ----
    cu = bpy.data.curves.new('Route', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.07; cu.bevel_resolution = 2
    order = [0, 2, 1]; rpts = [(-50, 34, 8.5)] + [(RELEASE[k][0], RELEASE[k][1], 7.2) for k in order] + [(36, 30, 14)]
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(rpts) - 1)
    for k, pt in enumerate(rpts):
        bp_ = sp.bezier_points[k]; bp_.co = pt; bp_.handle_left_type = bp_.handle_right_type = 'AUTO'
    route_m = emis_mat('RouteM', PAL['target'], 6.0, blended=True)
    Nr, Lr = route_m.node_tree.nodes, route_m.node_tree.links
    Lr.new(scene_attr(Nr, 'route'), next(n for n in Nr if n.type == 'MIX_SHADER').inputs[0])
    cu.materials.append(route_m); route = link(sc, bpy.data.objects.new('Route', cu))
    for f, v in [(1, 0.0), (186, 0.0), (214, 1.0)]:
        cu.bevel_factor_end = v; cu.keyframe_insert('bevel_factor_end', frame=f)
    # ---- камера ----
    cam = bpy.data.cameras.new('Cam'); cam.lens = 35; cam.clip_start = 0.1; cam.clip_end = 6000
    co = link(sc, bpy.data.objects.new('Cam', cam)); sc.camera = co
    tgt = link(sc, bpy.data.objects.new('CamTarget', None))
    tc = co.constraints.new('TRACK_TO'); tc.target = tgt; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
    focus = link(sc, bpy.data.objects.new('Focus', None))
    cam.dof.use_dof = True; cam.dof.focus_object = focus; cam.dof.aperture_fstop = 2.0
    key_loc(co, [(1, (-52, -96, 36)), (75, (-48, -100, 28)), (165, (-30, -95, 9)),
                 (205, (-64, -112, 44)), (285, (-52, -86, 38)), (FIELD_FRAMES, (-86, -128, 72))])
    key_loc(tgt, [(1, (0, -6, 0)), (75, (-2, -16, 2)), (165, (-8, -48, 2.5)),
                  (205, (0, -4, 1)), (285, (0, 6, 2)), (FIELD_FRAMES, (0, -4, 0))])
    key_loc(focus, [(1, (0, -6, 0)), (75, (-6, -30, 2)), (165, (-14, -49, 1)),
                    (205, (0, -4, 1)), (285, (0, 6, 2)), (FIELD_FRAMES, (0, -4, 0))])
    for f, l in [(1, 32), (75, 36), (165, 42), (205, 33), (FIELD_FRAMES, 30)]:
        cam.lens = l; cam.keyframe_insert('lens', frame=f)
    for f, s_ in [(1, 5.6), (75, 3.2), (165, 1.6), (205, 4.5), (FIELD_FRAMES, 5.6)]:
        cam.dof.aperture_fstop = s_; cam.dof.keyframe_insert('aperture_fstop', frame=f)
    # ---- сюжет: свойства сцены ----
    key_prop(sc, 'haze', [(1, 1.0), (FIELD_FRAMES, 1.0)])
    key_prop(sc, 'cloudtime', [(1, 0.0), (FIELD_FRAMES, 4.0)])
    key_prop(sc, 'wind', [(1, 0.4), (FIELD_FRAMES, 0.4)])
    key_prop(sc, 'rings', [(1, 0.85), (70, 0.85), (100, 0.35), (175, 0.35), (195, 1), (FIELD_FRAMES, 1)])
    key_prop(sc, 'route', [(1, 0), (186, 0), (196, 1), (300, 1), (330, 0.45), (FIELD_FRAMES, 0.45)])
    key_prop(sc, 'blanket', [(1, 0.8), (60, 1.0), (160, 0.95), (180, 0.85), (200, 0.0)])
    key_prop(sc, 'risk', [(1, 0), (115, 0), (148, 1), (182, 1), (202, 0)])
    key_prop(sc, 'safe', [(1, 0.2), (115, 0.2), (148, 0), (205, 0), (240, 0.25), (FIELD_FRAMES, 0.3)])
    key_prop(sc, 'bees', [(1, 0.0), (FIELD_FRAMES, 0.0)])
    key_loc(blanket, [(1, (22, FIELD_Y - 6, 5)), (60, (-2, FIELD_Y - 10, 5.5)), (110, (-6, 0, 6)), (160, (-6, -40, 6)), (200, (-6, -54, 7))])
    key_scale(blanket, [(1, (40, 11, 6)), (60, (58, 14, 6.5)), (110, (66, 20, 8)), (160, (70, 18, 9)), (200, (74, 18, 10))])
    rp = RELEASE
    dk = [(1, (-6, 37, 8)), (60, (-62, 37, 8)), (186, (-50, 34, 8.5)),
          (214, (rp[0][0], rp[0][1], 7.2)), (228, (rp[0][0], rp[0][1], 7.2)),
          (250, (rp[2][0], rp[2][1], 7.2)), (262, (rp[2][0], rp[2][1], 7.2)),
          (284, (rp[1][0], rp[1][1], 7.2)), (296, (rp[1][0], rp[1][1], 7.2)), (330, (36, 30, 14)), (FIELD_FRAMES, (42, 33, 16))]
    key_loc(drone, dk)
    drone.rotation_euler = (0, 0, math.radians(180)); drone.keyframe_insert('rotation_euler', frame=1)
    drone.rotation_euler = (0, 0, math.radians(180)); drone.keyframe_insert('rotation_euler', frame=60)
    drone.rotation_euler = (0, 0, math.radians(300)); drone.keyframe_insert('rotation_euler', frame=214)
    starts = [218, 252, 286]
    for i, s0 in enumerate(starts):
        rx, ry, rz = RELEASE[i]; fx, fy, fr = FOCI[i]
        key_loc(puffs[i], [(s0, (rx, ry, rz - 1)), (s0 + 12, (rx, ry - 6, rz - 2)), (s0 + 30, (fx, fy + 1, 2.8)), (s0 + 44, (fx, fy, 2.0))])
        key_scale(puffs[i], [(s0, (0.6, 0.6, 0.6)), (s0 + 12, (3.2, 3.6, 2.6)), (s0 + 30, (fr * 0.95, fr * 0.95, 2.2)), (s0 + 44, (fr * 1.05, fr * 1.05, 1.3))])
        key_prop(sc, f'puff{i}', [(1, 0), (s0, 0), (s0 + 6, 1), (s0 + 28, 0.9), (s0 + 50, 0.0)])
        key_prop(sc, f'treat{i}', [(1, 0), (s0 + 18, 0), (s0 + 40, 1)])
        key_prop(sc, f'pin{i}', [(1, 0), (186, 0), (198 + 4 * i, 0.9), (s0 + 8, 0.9), (s0 + 22, 0.15), (FIELD_FRAMES, 0.15)])
    eevee_common(sc, samples=32, volumes=True)
    sc.view_settings.exposure = GRADE['exposure']
    sc.frame_start, sc.frame_end = 1, FIELD_FRAMES
    return sc

def bmd_key(md, pairs):
    sock = next(s for s in md.node_group.interface.items_tree if getattr(s, 'name', '') == 'Amount')
    ident = sock.identifier
    for f, v in pairs:
        md[ident] = v; md.id_data.keyframe_insert(f'modifiers["{md.name}"]["{ident}"]', frame=f)

def build_drone(sc):
    root = link(sc, bpy.data.objects.new('Drone', None))
    def pm(name, col, metal=0.0, rough=0.4):
        m, N, L = mat(name); b = bsdf_of(m); b.inputs['Base Color'].default_value = col; b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
        return m
    body_m = pm('DroneBody', (0.035, 0.038, 0.04, 1), 0.2, 0.32)
    arm_m = pm('DroneArm', (0.02, 0.02, 0.022, 1), 0.5, 0.3)
    tank_m = pm('DroneTank', (0.75, 0.78, 0.78, 1), 0.0, 0.25)
    mint_m = emis_mat('DroneLED', PAL['mint'], 25)
    red_m = emis_mat('DroneNavR', PAL['risk'], 20)
    blade_m, N, L = mat('Blade'); bb = bsdf_of(blade_m); bb.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1); bb.inputs['Alpha'].default_value = 0.35
    blade_m.surface_render_method = 'BLENDED'
    S = 2.4  # масштаб: ~3 м в размахе, чтобы читался с высоты
    parts = []
    parts.append(prim(sc, 'primitive_cube_add', 'DBody', body_m, size=1, location=(0, 0, 0.42 * S), scale=(0.55 * S, 0.4 * S, 0.22 * S)))
    bv = parts[-1].modifiers.new('bev', 'BEVEL'); bv.width = 0.06 * S; bv.segments = 3
    parts.append(prim(sc, 'primitive_cylinder_add', 'DTank', tank_m, radius=0.2 * S, depth=0.42 * S, vertices=24, location=(0, 0, 0.16 * S)))
    parts.append(prim(sc, 'primitive_cube_add', 'DLed', mint_m, size=1, location=(0.28 * S, 0, 0.42 * S), scale=(0.02 * S, 0.3 * S, 0.03 * S)))
    for k in range(6):
        a = math.radians(30 + 60 * k); d = Vector((math.cos(a), math.sin(a), 0))
        L_ = 0.95 * S; mid = d * L_ * 0.5 + Vector((0, 0, 0.45 * S))
        arm = prim(sc, 'primitive_cylinder_add', f'DArm{k}', arm_m, radius=0.03 * S, depth=L_, vertices=10, location=tuple(mid),
                   rotation=(0, math.radians(90), a))
        parts.append(arm)
        tipp = d * L_ + Vector((0, 0, 0.45 * S))
        parts.append(prim(sc, 'primitive_cylinder_add', f'DMotor{k}', arm_m, radius=0.065 * S, depth=0.1 * S, vertices=16, location=tuple(tipp + Vector((0, 0, 0.05 * S)))))
        parts.append(prim(sc, 'primitive_cylinder_add', f'DNoz{k}', tank_m, radius=0.018 * S, depth=0.14 * S, vertices=8, location=tuple(tipp - Vector((0, 0, 0.08 * S)))))
        parts.append(prim(sc, 'primitive_uv_sphere_add', f'DNav{k}', mint_m if k < 3 else red_m, radius=0.025 * S, segments=10, ring_count=6, location=tuple(tipp - Vector((0, 0, 0.0)) + d * 0.08 * S)))
        rot = prim(sc, 'primitive_cylinder_add', f'DRotor{k}', blade_m, radius=0.42 * S, depth=0.006, vertices=40, location=tuple(tipp + Vector((0, 0, 0.12 * S))))
        parts.append(rot)
    for sgn in (-1, 1):
        parts.append(prim(sc, 'primitive_cylinder_add', 'DSkid', arm_m, radius=0.018 * S, depth=0.9 * S, vertices=8, location=(0, sgn * 0.28 * S, -0.08 * S), rotation=(0, math.radians(90), 0)))
        for sx in (-1, 1):
            parts.append(prim(sc, 'primitive_cylinder_add', 'DLeg', arm_m, radius=0.015 * S, depth=0.4 * S, vertices=8, location=(sx * 0.22 * S, sgn * 0.24 * S, 0.1 * S), rotation=(sgn * 0.25, 0, 0)))
    # штанга опрыскивателя
    parts.append(prim(sc, 'primitive_cylinder_add', 'DBoom', arm_m, radius=0.014 * S, depth=1.4 * S, vertices=8, location=(0, 0, 0.0), rotation=(math.radians(90), 0, 0)))
    for o in parts:
        o.parent = root
    return root

# ======================================================================
#                                EDIT (монтаж)
# ======================================================================
def build_edit(globe, field):
    sc = new_scene('Edit')
    sc.frame_start = 1; sc.frame_end = FIELD_FRAMES
    sed = sc.sequence_editor_create()
    coll = sed.strips if hasattr(sed, 'strips') else sed.sequences
    def img_strip(name, folder, n, ch, start):
        files = [f'{i:04d}.png' for i in range(1, n + 1)]
        s = coll.new_image(name=name, filepath=os.path.join(HERE, 'frames', folder, files[0]), channel=ch, frame_start=start)
        for f in files[1:]: s.elements.append(f)
        return s
    img_strip('Field', 'field', FIELD_FRAMES, 1, 1)
    sc.view_settings.view_transform = 'Standard'
    return sc

if __name__ == '__main__':
    clean()
    g = build_globe(); f = build_field(); e = build_edit(g, f)
    for s in list(bpy.data.scenes):
        if s.name not in ('Globe', 'Field', 'Edit'): bpy.data.scenes.remove(s)
    json.dump({'fps': FPS, 'duration': FIELD_FRAMES / FPS, 'frames': FIELD_FRAMES, 'poster_frame': 1, 'beats': BEATS, 'segments': SEGMENTS},
              open(os.path.join(HERE, 'segments.json'), 'w'), indent=2, ensure_ascii=False)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'story.blend'))
    print('BUILD OK')
