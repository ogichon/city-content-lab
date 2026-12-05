#!/usr/bin/env python3
"""CCL EXP-083 (T3) — Tokyo on a Desk (Blender film lane).
One rule: everything is wood. The layout is PLATEAU's real data, untouched.

The Takeshiba integrated OBJ (the EXP-022/068/079 film asset: 4,127
buildings, LOD1/2/3/4) is scaled to a desk miniature (default 1:2000,
so the data field becomes a 1.30 x 1.125 m board) and EVERY material
is replaced with wood: buildings are wooden blocks, the ground is the
board's top face with the real map stained into the wood as a darker
inlay (the GSI photo is used ONLY as the stain's source drawing — it
is never displayed as a photograph), the board and the desk under it
are wood too. No sky, no haze: a dark room, one warm lamp, real
shadows. Set dressing is declared: desk + room are furniture, the
city on the board is 100% real data at real relative heights.

Design questions the session-1 stills settle (EXP-083.md):
  Q1 tight framing — does the opening read as "aerial city" first?
  Q2 wide framing  — does the pull-back read as "a model on a desk",
     and does the board's cut edge read as a crafted board edge?
  Q3 board inlay   — does the stained map stay legible under blocks?

Usage:
  blender -b -noaudio -P build_desk_scene.py -- --framing tight \
      --out output/blender/exp083-still-tight.png \
      [--samples 32] [--width 960] [--height-px 540] [--device GPU]
  --framing wide for the reveal frame. --cam/--target override either.
"""
import bpy, os, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def argval(flag, default):
    return argv[argv.index(flag) + 1] if flag in argv else default

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OBJ = argval("--obj", os.path.join(ROOT, "data/takeshiba/takeshiba-integrated.obj"))
BASEMAP = argval("--basemap", os.path.join(ROOT, "assets/basemap/takeshiba-photo.jpg"))
OUT = argval("--out", "/tmp/desk-check.png")
SAMPLES = int(argval("--samples", "32"))
SCALE = float(argval("--scale", "0.0005"))            # 1:2000 miniature
HERO = "bldg_4ab21821-b73b-4ef2-95b4-de2859999fc7"    # Tokyo Port City Takeshiba (LOD4)
EXTENT = [float(v) for v in argval("--basemap-extent", "-1250 1350 -700 1550").split()]
BC = Vector(((EXTENT[0] + EXTENT[1]) / 2 * SCALE,    # board centre (miniature m)
             (EXTENT[2] + EXTENT[3]) / 2 * SCALE, 0.0))
BOARD = ((EXTENT[1] - EXTENT[0]) * SCALE, (EXTENT[3] - EXTENT[2]) * SCALE)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=OBJ, up_axis='Z', forward_axis='Y')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
print(f"CCL DESK: imported {len(meshes)} mesh objects", flush=True)

# --- Datum / hero (sibling discipline) --------------------------------------
import collections
hist = collections.Counter()
hero_c, hero_top = None, None
for o in meshes:
    corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
    hist[round(min(c.z for c in corners))] += 1
    if o.name.startswith(HERO):
        hero_c = sum(corners, Vector()) / 8.0
        hero_top = max(c.z for c in corners)
mode_z = hist.most_common(1)[0][0]
if hero_c is None:
    hero_c = Vector((-107.4, 12.1, 0.0))
    print("CCL DESK: WARNING hero not found, using recorded centre", flush=True)
print(f"CCL DESK: building-base Z mode = {mode_z} m; hero centre = "
      f"({hero_c.x:.1f}, {hero_c.y:.1f}), hero top Z = {hero_top:.1f} m", flush=True)

# --- Scale the city to a desk miniature (layout untouched, uniform scale) ---
for o in meshes:
    o.scale = (SCALE, SCALE, SCALE)
    o.location = (o.location.x * SCALE, o.location.y * SCALE,
                  (o.location.z - mode_z) * SCALE)
hero_m = Vector((hero_c.x * SCALE, hero_c.y * SCALE, 0.0))
print(f"CCL DESK: miniature scale 1:{round(1 / SCALE)}; board "
      f"{BOARD[0]:.2f} x {BOARD[1]:.2f} m at centre ({BC.x:.3f}, {BC.y:.3f}); "
      f"hero top = {hero_top * SCALE * 100:.1f} cm", flush=True)

# --- Wood materials -----------------------------------------------------------
def wood_material(name, tone_a, tone_b, grain_scale, roughness=0.6):
    """Two wood tones mixed by large-scale noise + faint horizontal
    lamination bands (Object coords = data metres, hence tiny scales)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.inputs["Roughness"].default_value = roughness
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (grain_scale, grain_scale, grain_scale)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    noise.inputs["Detail"].default_value = 4.0
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'Z'
    wave.inputs["Scale"].default_value = 2.0
    wave.inputs["Distortion"].default_value = 2.0
    mix1 = nt.nodes.new("ShaderNodeMix")
    mix1.data_type = 'RGBA'
    mix1.inputs["A"].default_value = tone_a
    mix1.inputs["B"].default_value = tone_b
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[1].position = 0.65
    # faint lamination: multiply the tone mix by subtle wave bands
    mult = nt.nodes.new("ShaderNodeMix")
    mult.data_type = 'RGBA'
    mult.blend_type = 'MULTIPLY'
    mult.inputs[0].default_value = 1.0
    band_ramp = nt.nodes.new("ShaderNodeValToRGB")
    band_ramp.color_ramp.elements[0].position = 0.3
    band_ramp.color_ramp.elements[0].color = (0.86, 0.86, 0.86, 1.0)
    band_ramp.color_ramp.elements[1].position = 0.7
    band_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix1.inputs[0])
    nt.links.new(wave.outputs["Color"], band_ramp.inputs["Fac"])
    nt.links.new(mix1.outputs["Result"], mult.inputs["A"])
    nt.links.new(band_ramp.outputs["Color"], mult.inputs["B"])
    nt.links.new(mult.outputs["Result"], b.inputs["Base Color"])
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return m

wood_block = wood_material("CCL_wood_block",
                           (0.84, 0.69, 0.50, 1.0), (0.60, 0.43, 0.27, 1.0),
                           0.012, roughness=0.58)
wood_hero = wood_material("CCL_wood_hero",
                          (0.56, 0.36, 0.20, 1.0), (0.38, 0.23, 0.12, 1.0),
                          0.03, roughness=0.5)
n_hero = 0
for o in meshes:
    o.data.materials.clear()
    if o.name.startswith(HERO):
        o.data.materials.append(wood_hero)
        n_hero += 1
    else:
        o.data.materials.append(wood_block)
print(f"CCL DESK: wood on {len(meshes)} buildings (hero parts: {n_hero})", flush=True)

# --- The board: wooden box + stained-map inlay on its top face ---------------
board_mat = wood_material("CCL_wood_board",
                          (0.50, 0.32, 0.17, 1.0), (0.34, 0.20, 0.10, 1.0),
                          0.8, roughness=0.62)
bpy.ops.mesh.primitive_cube_add(location=(BC.x, BC.y, -0.0175))
board = bpy.context.active_object
board.name = "CCL_board"
board.scale = (BOARD[0] / 2, BOARD[1] / 2, 0.0175)
bpy.ops.object.transform_apply(scale=True)
bev = board.modifiers.new("edge", 'BEVEL')
bev.width = 0.004
bev.segments = 2
board.data.materials.append(board_mat)

# Inlay: the real map drawn as dark stain in the wood (photo = source only)
tex = bpy.data.images.load(os.path.abspath(BASEMAP))
im = bpy.data.materials.new("CCL_board_inlay")
im.use_nodes = True
nt = im.node_tree
nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputMaterial")
b = nt.nodes.new("ShaderNodeBsdfPrincipled")
b.inputs["Roughness"].default_value = 0.62
tc = nt.nodes.new("ShaderNodeTexCoord")
mapnode = nt.nodes.new("ShaderNodeTexImage")
mapnode.image = tex
sep = nt.nodes.new("ShaderNodeSeparateColor")
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = 0.25
ramp.color_ramp.elements[0].color = (0.30, 0.19, 0.10, 1.0)   # dark stain (water/roads)
ramp.color_ramp.elements[1].position = 0.75
ramp.color_ramp.elements[1].color = (0.70, 0.54, 0.36, 1.0)   # pale board wood (blocks)
nt.links.new(tc.outputs["Generated"], mapnode.inputs["Vector"])
nt.links.new(mapnode.outputs["Color"], sep.inputs["Color"])
nt.links.new(sep.outputs["Red"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
nt.links.new(b.outputs[0], out.inputs["Surface"])
bpy.ops.mesh.primitive_plane_add(location=(BC.x, BC.y, 0.0012))
inlay = bpy.context.active_object
inlay.name = "CCL_board_inlay"
inlay.scale = (BOARD[0] / 2, BOARD[1] / 2, 1)
inlay.data.materials.append(im)
print("CCL DESK: board + stained-map inlay placed", flush=True)

# --- The desk (set dressing, declared): one big dark-walnut surface ---------
desk_mat = wood_material("CCL_wood_desk",
                         (0.36, 0.25, 0.15, 1.0), (0.18, 0.11, 0.06, 1.0),
                         0.35, roughness=0.7)
bpy.ops.mesh.primitive_plane_add(location=(BC.x, BC.y, -0.035))
desk = bpy.context.active_object
desk.name = "CCL_desk"
desk.scale = (3.5, 2.5, 1)
desk.data.materials.append(desk_mat)

# --- World: a dark room, no sky ----------------------------------------------
world = bpy.data.worlds.new("CCL_room")
bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = (0.012, 0.009, 0.006, 1.0)
bg.inputs[1].default_value = float(argval("--world-strength", "0.35"))
print("CCL DESK: dark-room world (no sky)", flush=True)

# --- One warm lamp (spot), low enough for long shadows across the model ------
lamp_data = bpy.data.lights.new("Lamp", 'SPOT')
lamp_data.energy = float(argval("--lamp-energy", "130.0"))
lamp_data.color = (1.0, 0.84, 0.66)
lamp_data.spot_size = math.radians(float(argval("--lamp-angle", "75.0")))
lamp_data.spot_blend = 0.5
lamp_data.shadow_soft_size = 0.02
lamp = bpy.data.objects.new("Lamp", lamp_data)
bpy.context.scene.collection.objects.link(lamp)
lamp.location = BC + Vector((0.95, -0.72, 1.35))
lamp.rotation_euler = (BC - lamp.location).to_track_quat('-Z', 'Y').to_euler()
print(f"CCL DESK: lamp at {tuple(round(v, 2) for v in lamp.location)}", flush=True)

# --- Grade ---------------------------------------------------------------------
vs = bpy.context.scene.view_settings
try:
    vs.look = argval("--look", "AgX - High Contrast")
except Exception as e:
    print(f"CCL DESK: look set failed: {e}", flush=True)
vs.exposure = float(argval("--exposure", "0.0"))

# --- Camera: two design framings ------------------------------------------------
cam_data = bpy.data.cameras.new("Cam")
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam
cam_data.clip_end = 100

FRAMING = argval("--framing", "tight")
if "--cam" in argv and "--target" in argv:
    ci, ti = argv.index("--cam"), argv.index("--target")
    cam.location = Vector(tuple(float(argv[ci + k]) for k in range(1, 4)))
    tgt = Vector(tuple(float(argv[ti + k]) for k in range(1, 4)))
    cam_data.lens = float(argval("--lens", "40.0"))
elif FRAMING == "tight":
    # Low over the miniature, aimed at the hero's terraced base (v2):
    # camera sits below the hero's top so the slab exits the frame top.
    tgt = hero_m + Vector((0, 0, hero_top * SCALE * 0.22))
    cam.location = hero_m + Vector((0.30, -0.10, 0.062))
    cam_data.lens = float(argval("--lens", "50.0"))
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = 2.0
    cam_data.dof.focus_distance = (tgt - cam.location).length
else:  # wide: the whole board on the desk, room falling to darkness
    tgt = BC + Vector((0, 0, 0.01))
    cam.location = BC + Vector((0.92, -1.02, 0.66))
    cam_data.lens = float(argval("--lens", "32.0"))
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = 8.0
    cam_data.dof.focus_distance = (tgt - cam.location).length
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
print(f"CCL DESK: framing={FRAMING} cam={tuple(round(v, 3) for v in cam.location)} "
      f"target={tuple(round(v, 3) for v in tgt)} lens={cam_data.lens}", flush=True)

if "--mask" in argv:
    # Occupancy measurement pass: flat emission by class, no light, no DoF.
    # buildings = white (1.0), board+inlay = grey (0.45), desk/world = black.
    def flat_mat(name, v):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (v, v, v, 1.0)
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(em.outputs[0], out.inputs["Surface"])
        return m
    m_w, m_g, m_k = flat_mat("M_white", 1.0), flat_mat("M_grey", 0.45), flat_mat("M_black", 0.0)
    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(m_w)
    for obj, mat in ((board, m_g), (inlay, m_g), (desk, m_k)):
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    bg.inputs[0].default_value = (0.0, 0.0, 0.0, 1.0)
    bg.inputs[1].default_value = 0.0
    cam_data.dof.use_dof = False
    SAMPLES = 4
    print("CCL DESK: MASK mode (occupancy pass)", flush=True)

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.use_adaptive_sampling = True
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.render.resolution_x = int(argval("--width", "960"))
scene.render.resolution_y = int(argval("--height-px", "540"))
if argval("--device", "CPU") == "GPU":
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    for dev in prefs.devices:
        dev.use = True
    scene.cycles.device = 'GPU'
    print("CCL DESK: cycles device = GPU (METAL)", flush=True)
else:
    scene.cycles.device = 'CPU'

if "--anim" in argv:
    # Preview: the only animated quantity is the camera pull-back,
    # tight (v2c) -> wide, with a smootherstep ease and ~1 s holds at
    # both ends. Lens and DoF interpolate with the move.
    tight_cam = hero_m + Vector((0.30, -0.10, 0.062))
    tight_tgt = hero_m + Vector((0, 0, hero_top * SCALE * 0.22))
    wide_cam = BC + Vector((0.92, -1.02, 0.66))
    wide_tgt = BC + Vector((0, 0, 0.01))
    N = int(argval("--frames", "288"))
    outdir = argval("--outdir", "/tmp/desk-frames")
    os.makedirs(outdir, exist_ok=True)
    scene.frame_start, scene.frame_end = 1, N
    for f in range(1, N + 1):
        t = (f - 1) / (N - 1)
        u = min(max((t - 0.08) / 0.84, 0.0), 1.0)
        s = u * u * u * (u * (u * 6 - 15) + 10)
        cam.location = tight_cam.lerp(wide_cam, s)
        tgt = tight_tgt.lerp(wide_tgt, s)
        cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam_data.lens = 50.0 + (32.0 - 50.0) * s
        cam_data.dof.use_dof = True
        cam_data.dof.aperture_fstop = 2.0 + (8.0 - 2.0) * s
        cam_data.dof.focus_distance = (tgt - cam.location).length
        scene.frame_set(f)
        scene.render.filepath = os.path.join(outdir, f"frame_{f:04d}.png")
        bpy.ops.render.render(write_still=True)
        if f % 24 == 0:
            print(f"CCL DESK: anim frame {f}/{N}", flush=True)
    print(f"CCL DESK: anim done {N} frames -> {outdir}", flush=True)
else:
    scene.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print(f"CCL DESK: rendered {OUT}", flush=True)
