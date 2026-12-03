#!/usr/bin/env python3
"""CCL EXP-068 (N4) — Shadow Signature (Blender film lane).
One rule: the buildings are not drawn. Only their real shadows, cast by
an animated sun, draw the city on the photo ground.

Film treatment of S1 (EXP-026/065, live). In Cycles the setup is the
shadow-catcher arrangement: every building object has ray visibility
camera/diffuse/glossy/transmission OFF and shadow ON, so buildings cast
but never render; the GSI photo basemap plane receives the shadows.
Nothing else is on screen: ground, shadows, and the light changing.

Sun arc (design, from EXP-065's CHECK lessons — legibility is
phase-dependent: mid phases read, low-sun phases merge into one mass,
near-noon phases shrink shadows to spots):
  azimuth 118 deg (ESE) -> 244 deg (WSW), crossing south;
  elevation is a shallow dome over the arc, 14.5 deg at both ends and
  32.5 deg at culmination — the floor stays above the merge zone
  (shadow length <= ~3.9x height) and the cap stays below the
  spot-shrink zone (shadow length >= ~1.6x height).
  Time is eased so the sun moves ~4x slower through the golden middle
  band than through the entry/exit: u = t + 0.6*sin(2*pi*t)/(2*pi),
  du/dt in [0.4, 1.6]. The arc LINGERS at midday.
Frame: EXP-022 framing A (the established wide), slow 8% push-in.

Usage:
  Still at one arc phase (t in 0..1):
    blender -b -noaudio -P build_shadow_scene.py -- --phase 0.5 \
        --out output/blender/exp068-still-mid.png \
        [--samples 32] [--width 960] [--height-px 540] \
        [--cam X Y Z --target X Y Z --lens MM] [--device CPU|GPU]
  Preview animation (PNG sequence, resumable like the expo pattern):
    blender -b -noaudio -P build_shadow_scene.py -- --anim \
        --out FRAMES_DIR [--frames 144] [--frame-start N] [--frame-end N] \
        [--samples 32] [--width 960] [--height-px 540] [--device CPU|GPU]
"""
import bpy, os, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def argval(flag, default):
    return argv[argv.index(flag) + 1] if flag in argv else default

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OBJ = argval("--obj", os.path.join(ROOT, "data/takeshiba/takeshiba-integrated.obj"))
BASEMAP = argval("--basemap", os.path.join(ROOT, "assets/basemap/takeshiba-photo.jpg"))
OUT = argval("--out", "/tmp/shadow-check.png")
SAMPLES = int(argval("--samples", "32"))
HERO = "bldg_4ab21821-b73b-4ef2-95b4-de2859999fc7"  # Tokyo Port City Takeshiba (LOD4)
HERO_CENTRE = Vector((-94, 7, 0))

# --- Sun arc -------------------------------------------------------------
AZ0, AZ1 = 118.0, 244.0        # ESE -> WSW, crossing south
EL_MIN, EL_MAX = 14.5, 32.5    # shallow dome: floor above merge, cap below spots

def arc_ease(t):
    return t + 0.6 * math.sin(2.0 * math.pi * t) / (2.0 * math.pi)

def sun_angles(t):
    """Normalised arc time -> (azimuth deg from north CW, elevation deg)."""
    u = arc_ease(t)
    az = AZ0 + (AZ1 - AZ0) * u
    el = EL_MIN + (EL_MAX - EL_MIN) * math.sin(math.pi * u)
    return az, el

def sun_to_vector(az_deg, el_deg):
    """Unit vector TOWARD the sun. Scene frame: +X east, +Y north, +Z up."""
    a, e = math.radians(az_deg), math.radians(el_deg)
    return Vector((math.cos(e) * math.sin(a),
                   math.cos(e) * math.cos(a),
                   math.sin(e)))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=OBJ, up_axis='Z', forward_axis='Y')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
print(f"CCL SHADOW: imported {len(meshes)} mesh objects", flush=True)

# --- Datum check (same as the sink family) -------------------------------
import collections
hist = collections.Counter()
hero_top = None
for o in meshes:
    zmin = min((o.matrix_world @ Vector(c)).z for c in o.bound_box)
    hist[round(zmin)] += 1
    if o.name.startswith(HERO):
        hero_top = max((o.matrix_world @ Vector(c)).z for c in o.bound_box)
mode_z = hist.most_common(1)[0][0]
print(f"CCL SHADOW: building-base Z mode = {mode_z} m; hero top Z = {hero_top:.1f} m",
      flush=True)

# --- Buildings: cast but do not render ------------------------------------
caster_mat = bpy.data.materials.new("CCL_shadow_caster")
caster_mat.use_nodes = True
n_hidden = 0
for o in meshes:
    o.data.materials.clear()
    o.data.materials.append(caster_mat)
    o.visible_camera = False
    o.visible_diffuse = False
    o.visible_glossy = False
    o.visible_transmission = False
    o.visible_shadow = True
    if not o.visible_camera and o.visible_shadow:
        n_hidden += 1
print(f"CCL SHADOW: {n_hidden}/{len(meshes)} buildings cast-only "
      f"(camera/diffuse/glossy/transmission OFF, shadow ON)", flush=True)

# --- Basemap ground (GSI photo, same local frame as EXP-008/022) ----------
ex = [float(v) for v in argval("--basemap-extent", "-1250 1350 -700 1550").split()]
tex = bpy.data.images.load(os.path.abspath(BASEMAP))
bm = bpy.data.materials.new("CCL_basemap")
bm.use_nodes = True
bsdf = bm.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Roughness"].default_value = 1.0
node = bm.node_tree.nodes.new("ShaderNodeTexImage")
node.image = tex
bm.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
bpy.ops.mesh.primitive_plane_add(location=((ex[0] + ex[1]) / 2, (ex[2] + ex[3]) / 2, 0.0))
g = bpy.context.active_object
g.name = "CCL_basemap"
g.scale = ((ex[1] - ex[0]) / 2, (ex[3] - ex[2]) / 2, 1)
g.data.materials.append(bm)
print(f"CCL SHADOW: basemap over x[{ex[0]},{ex[1]}] y[{ex[2]},{ex[3]}] (receives shadows)",
      flush=True)

# --- World: flat light + Nishita sky for the camera only (EXP-009) --------
world = bpy.data.worlds.new("CCL_world")
bpy.context.scene.world = world
world.use_nodes = True
nt = world.node_tree
bg = nt.nodes["Background"]
bg.inputs[0].default_value = (0.72, 0.78, 0.84, 1.0)
bg.inputs[1].default_value = float(argval("--world-strength", "0.20"))
sky = nt.nodes.new("ShaderNodeTexSky")
sky.sky_type = 'NISHITA'
sky.altitude = 0.0
bg_cam = nt.nodes.new("ShaderNodeBackground")
bg_cam.inputs[1].default_value = float(argval("--sky-strength", "0.55"))
nt.links.new(sky.outputs["Color"], bg_cam.inputs[0])
lp = nt.nodes.new("ShaderNodeLightPath")
wmix = nt.nodes.new("ShaderNodeMixShader")
out = nt.nodes["World Output"]
nt.links.new(lp.outputs["Is Camera Ray"], wmix.inputs[0])
nt.links.new(bg.outputs[0], wmix.inputs[1])
nt.links.new(bg_cam.outputs[0], wmix.inputs[2])
nt.links.new(wmix.outputs[0], out.inputs[0])
print("CCL SHADOW: nishita camera-sky, flat world lights", flush=True)

# --- Sun -------------------------------------------------------------------
sun_data = bpy.data.lights.new("Sun", 'SUN')
sun_data.energy = float(argval("--sun-energy", "4.0"))
sun_data.color = (1.0, 0.72, 0.47)
sun = bpy.data.objects.new("Sun", sun_data)
bpy.context.scene.collection.objects.link(sun)

def set_sun(t):
    az, el = sun_angles(t)
    to_sun = sun_to_vector(az, el)
    # A lamp emits along its local -Z: point -Z from the sun toward the
    # scene, i.e. along -to_sun. (Verified empirically in session 1: at
    # t=0 the hero's shadow must fall toward WNW, -X/+Y.)
    sun.rotation_euler = (-to_sun).to_track_quat('-Z', 'Y').to_euler()
    sky.sun_elevation = math.radians(el)
    return az, el

# --- Grade ------------------------------------------------------------------
vs = bpy.context.scene.view_settings
try:
    vs.look = argval("--look", "AgX - High Contrast")
except Exception as e:
    print(f"CCL SHADOW: look set failed: {e}", flush=True)
vs.exposure = float(argval("--exposure", "-0.1"))

# --- Camera: EXP-022 framing A, the established wide ------------------------
cam_data = bpy.data.cameras.new("Cam")
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam
if "--cam" in argv and "--target" in argv:
    ci, ti = argv.index("--cam"), argv.index("--target")
    cam.location = Vector(tuple(float(argv[ci + k]) for k in range(1, 4)))
    tgt = Vector(tuple(float(argv[ti + k]) for k in range(1, 4)))
else:
    cam.location = Vector((700, -740, 252))
    tgt = Vector((-50, 45, 25))
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam_data.lens = float(argval("--lens", "35"))
cam_data.clip_end = 30000
print(f"CCL SHADOW: camera {tuple(round(v) for v in cam.location)} -> "
      f"{tuple(round(v) for v in tgt)} lens {cam_data.lens}", flush=True)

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
    print("CCL SHADOW: cycles device = GPU (METAL)", flush=True)
else:
    scene.cycles.device = 'CPU'

if "--anim" in argv:
    frames = int(argval("--frames", "144"))
    push = float(argval("--push", "0.08"))
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.frame_start = int(argval("--frame-start", "1"))
    scene.frame_end = int(argval("--frame-end", str(frames)))

    # Sun keys every 6 frames (arc is smooth; LINEAR between keys is
    # indistinguishable at this spacing). Sky elevation follows.
    step = 6
    key_frames = list(range(1, frames + 1, step))
    if key_frames[-1] != frames:
        key_frames.append(frames)
    for f in key_frames:
        t = (f - 1) / (frames - 1)
        az, el = set_sun(t)
        sun.keyframe_insert("rotation_euler", frame=f)
        sky.keyframe_insert("sun_elevation", frame=f)
    for fc_ in sun.animation_data.action.fcurves:
        for kp in fc_.keyframe_points:
            kp.interpolation = 'LINEAR'
    # Node keyframes live on the world node tree's animation_data
    # (shader nodes themselves expose no animation_data attribute).
    if nt.animation_data and nt.animation_data.action:
        for fc_ in nt.animation_data.action.fcurves:
            if "sun_elevation" in fc_.data_path:
                for kp in fc_.keyframe_points:
                    kp.interpolation = 'LINEAR'

    # Slow push-in, re-aimed at the fixed target throughout (EXP-022 grammar).
    start_loc = cam.location.copy()
    end_loc = start_loc + (tgt - start_loc) * push
    cam.keyframe_insert("location", frame=1)
    cam.keyframe_insert("rotation_euler", frame=1)
    cam.location = end_loc
    cam.rotation_euler = (tgt - end_loc).to_track_quat('-Z', 'Y').to_euler()
    cam.keyframe_insert("location", frame=frames)
    cam.keyframe_insert("rotation_euler", frame=frames)
    for fc_ in cam.animation_data.action.fcurves:
        for kp in fc_.keyframe_points:
            kp.interpolation = 'LINEAR'

    # Self-verification: sun angles at the arc's sample phases.
    dg = bpy.context.evaluated_depsgraph_get()
    for t in (0.0, 0.25, 0.5, 0.75, 1.0):
        f = 1 + round(t * (frames - 1))
        scene.frame_set(f)
        az, el = sun_angles(t)
        print(f"CCL SHADOW ANIM: f{f} t={t}: az={az:.1f} el={el:.1f} "
              f"(shadow length x{1.0 / math.tan(math.radians(el)):.2f} of height)",
              flush=True)
    scene.frame_set(scene.frame_start)

    os.makedirs(OUT, exist_ok=True)
    scene.render.filepath = os.path.join(OUT, "f_")
    scene.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(animation=True)
    print(f"CCL SHADOW ANIM: rendered frames {scene.frame_start}..{scene.frame_end} -> {OUT}",
          flush=True)
else:
    t = float(argval("--phase", "0.5"))
    az, el = set_sun(t)
    print(f"CCL SHADOW: still at t={t}: az={az:.1f} el={el:.1f} "
          f"(shadow length x{1.0 / math.tan(math.radians(el)):.2f} of height)", flush=True)
    scene.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print(f"CCL SHADOW: rendered {OUT}", flush=True)
