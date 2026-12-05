#!/usr/bin/env python3
"""CCL EXP-079 (S4) — Keep Descending (Blender film lane).
One rule: no cuts. Only the altitude changes.

A single continuous descent from map height to the facade detail of
Takeshiba's one LOD4 building (Tokyo Port City Takeshiba, 209 m).
At the start the GSI photo ground fills the frame and the porcelain
buildings are sub-visible: the city reads as a flat map. As the one
parameter (distance along a fixed descent axis) runs down, the real
PLATEAU massing rises out of the photograph and the descent lands on
a ~37 x 56 m patch of LOD4 facade. Sun, lens, materials and the aim
point are fixed for the whole shot — the descent is the only event,
the film-lane mirror of EXP-068 (where only the sun moved).

Recorded seed (docs/research-30daymapchallenge-2026.md, S4): "from a
flat map at 40 km, one descent to LOD4 detail". The literal 40 km is
NOT staged: the on-hand photo plane spans 2.6 x 2.25 km. The descent
is staged honestly inside it — altitude 2,400 m -> 126 m.

Session-1 design finding (from key stills): a single straight axis
cannot serve both ends of the shot — the map read wants a near-nadir
start, the facade landing wants a near-level end. The path therefore
bends like a real descent trajectory: it leaves vertically (nadir
over the waterfront, photo + roofs = the map), arcs out over the bay,
and settles onto the hero's SE corner. The ONLY animated quantity is
the descent parameter t: altitude follows a log law (constant
perceived scale-rate) and decreases monotonically; the position path
is a cubic Bezier reparametrised by that altitude law, the aim a
quadratic Bezier driven by the same progress. Sun, lens (85 mm),
materials and grade are fixed throughout.

Usage:
  Still at one descent phase (t in 0..1):
    blender -b -noaudio -P build_descent_scene.py -- --phase 0.5 \
        --out output/blender/exp079-still-mid.png \
        [--samples 16] [--width 960] [--height-px 540] \
        [--device CPU|GPU] [--sun-az DEG] [--sun-el DEG]
  Preview animation (PNG sequence, resumable like the sibling films):
    blender -b -noaudio -P build_descent_scene.py -- --anim \
        --out FRAMES_DIR [--frames 288] [--frame-start N] [--frame-end N] \
        [--samples 12] [--width 960] [--height-px 540] [--device CPU|GPU]
"""
import bpy, os, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def argval(flag, default):
    return argv[argv.index(flag) + 1] if flag in argv else default

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OBJ = argval("--obj", os.path.join(ROOT, "data/takeshiba/takeshiba-integrated.obj"))
BASEMAP = argval("--basemap", os.path.join(ROOT, "assets/basemap/takeshiba-photo.jpg"))
OUT = argval("--out", "/tmp/descent-check.png")
SAMPLES = int(argval("--samples", "16"))
HERO = "bldg_4ab21821-b73b-4ef2-95b4-de2859999fc7"  # Tokyo Port City Takeshiba (LOD4)

# --- Descent path (design, v2 — see header) --------------------------------
LENS = float(argval("--lens", "85.0"))
Z0, Z1 = 2400.0, 126.0                       # altitude law endpoints (m)
POS_CP = [Vector((100, -250, 2400)),         # start: nadir over the waterfront
          Vector((100, -250, 900)),          # the map shaft (pure vertical)
          Vector((270, -430, 270)),          # swing out over the bay
          Vector((72, -169, 126))]           # end: SSE of the hero's SE corner,
                                             # ~200 m from the aim (session-2
                                             # closer landing: the LOD4 grid
                                             # band is the payoff, land on it)
AIM_CP = [Vector((100, -250, 0)),            # nadir ground point
          Vector((-70, -30, 70)),            # glide toward the hero
          Vector((-52, -14, 105))]           # the hero's SE corner / grid bay

def smootherstep(t):
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)

def altitude_at(t):
    s = smootherstep(min(max(t, 0.0), 1.0))
    return math.exp(math.log(Z0) + (math.log(Z1) - math.log(Z0)) * s)

def _bezier(cps, u):
    p = [Vector(c) for c in cps]
    while len(p) > 1:
        p = [p[i] + (p[i + 1] - p[i]) * u for i in range(len(p) - 1)]
    return p[0]

# Position Bezier sampled once and reparametrised by altitude (its
# control-point Z values decrease monotonically, so Z is a valid key).
_POS_TABLE = []
for _i in range(401):
    _u = _i / 400.0
    _p = _bezier(POS_CP, _u)
    _POS_TABLE.append((_p.z, _p))

def pos_at(t):
    z = altitude_at(t)
    if z >= _POS_TABLE[0][0]:
        return Vector(_POS_TABLE[0][1])
    for i in range(len(_POS_TABLE) - 1):
        z_hi, p_hi = _POS_TABLE[i]
        z_lo, p_lo = _POS_TABLE[i + 1]
        if z_lo <= z <= z_hi:
            f = 0.0 if z_hi == z_lo else (z_hi - z) / (z_hi - z_lo)
            return p_hi + (p_lo - p_hi) * f
    return Vector(_POS_TABLE[-1][1])

def aim_at(t):
    z = altitude_at(t)
    q = (math.log(Z0) - math.log(z)) / (math.log(Z0) - math.log(Z1))
    return _bezier(AIM_CP, min(max(q, 0.0), 1.0))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=OBJ, up_axis='Z', forward_axis='Y')
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
print(f"CCL DESCENT: imported {len(meshes)} mesh objects", flush=True)

# --- Datum check + hero geometry (same discipline as the siblings) --------
import collections
hist = collections.Counter()
hero_c, hero_top = None, None
for o in meshes:
    corners = [o.matrix_world @ Vector(c) for c in o.bound_box]
    zmin = min(c.z for c in corners)
    hist[round(zmin)] += 1
    if o.name.startswith(HERO):
        hero_c = sum(corners, Vector()) / 8.0
        hero_top = max(c.z for c in corners)
mode_z = hist.most_common(1)[0][0]
if hero_c is None:
    hero_c = Vector((-107.4, 12.1, 0.0))
    print("CCL DESCENT: WARNING hero not found, using recorded centre", flush=True)
print(f"CCL DESCENT: building-base Z mode = {mode_z} m; hero centre = "
      f"({hero_c.x:.1f}, {hero_c.y:.1f}), hero top Z = {hero_top:.1f} m", flush=True)

print(f"CCL DESCENT: path Z {Z0:.0f} -> {Z1:.0f} m, end aim "
      f"{tuple(round(v) for v in AIM_CP[-1])}, lens {LENS}", flush=True)

# --- Buildings: ONE porcelain material (EXP-003/008/022 family) -----------
def porcelain_material():
    m = bpy.data.materials.new("CCL_descent_porcelain")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    color = (0.92, 0.89, 0.83, 1.0)
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = color
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Roughness"].default_value = 0.35
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = 1.0
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = 0.16          # the family "lift"
    nt.links.new(b.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m

porcelain = porcelain_material()
for o in meshes:
    o.data.materials.clear()
    o.data.materials.append(porcelain)
print(f"CCL DESCENT: one porcelain material on {len(meshes)} buildings", flush=True)

# --- Basemap ground (GSI photo, same local frame as EXP-008/022/068) ------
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
print(f"CCL DESCENT: basemap over x[{ex[0]},{ex[1]}] y[{ex[2]},{ex[3]}]", flush=True)

# --- World: flat light + Nishita sky for the camera only (EXP-009/022) ----
world = bpy.data.worlds.new("CCL_world")
bpy.context.scene.world = world
world.use_nodes = True
nt = world.node_tree
bg = nt.nodes["Background"]
bg.inputs[0].default_value = (0.72, 0.78, 0.84, 1.0)
bg.inputs[1].default_value = float(argval("--world-strength", "0.12"))
sky = nt.nodes.new("ShaderNodeTexSky")
sky.sky_type = 'NISHITA'
sky.sun_elevation = float(argval("--sky-elev", "6")) * math.pi / 180.0
sky.sun_rotation = float(argval("--sky-rot", "235")) * math.pi / 180.0
sky.altitude = 0.0
bg_cam = nt.nodes.new("ShaderNodeBackground")
bg_cam.inputs[1].default_value = float(argval("--sky-strength", "0.7"))
nt.links.new(sky.outputs["Color"], bg_cam.inputs[0])
lp = nt.nodes.new("ShaderNodeLightPath")
wmix = nt.nodes.new("ShaderNodeMixShader")
out = nt.nodes["World Output"]
nt.links.new(lp.outputs["Is Camera Ray"], wmix.inputs[0])
nt.links.new(bg.outputs[0], wmix.inputs[1])
nt.links.new(bg_cam.outputs[0], wmix.inputs[2])
nt.links.new(wmix.outputs[0], out.inputs[0])
print("CCL DESCENT: nishita camera-sky, flat world lights (dramatic grade)", flush=True)

# --- Sun: FIXED for the whole shot, placed by azimuth/elevation ------------
# (EXP-068's from-vector method — Euler rotations proved unreadable when
# the EXP-022 production light was reused at facade range in session 1:
# both hero faces rendered as flat white. Default: low sun in the ESE,
# raking across the hero's south face and grazing its east face.)
def sun_to_vector(az_deg, el_deg):
    """Unit vector TOWARD the sun. Scene frame: +X east, +Y north, +Z up."""
    a, e = math.radians(az_deg), math.radians(el_deg)
    return Vector((math.cos(e) * math.sin(a),
                   math.cos(e) * math.cos(a),
                   math.sin(e)))

SUN_AZ = float(argval("--sun-az", "125.0"))
SUN_EL = float(argval("--sun-el", "15.0"))
sun_data = bpy.data.lights.new("Sun", 'SUN')
sun_data.energy = float(argval("--sun-energy", "4.0"))
sun_data.color = (1.0, 0.72, 0.47)
sun = bpy.data.objects.new("Sun", sun_data)
bpy.context.scene.collection.objects.link(sun)
sun.rotation_euler = (-sun_to_vector(SUN_AZ, SUN_EL)).to_track_quat('-Z', 'Y').to_euler()
sky.sun_elevation = math.radians(SUN_EL)
sky.sun_rotation = math.radians(SUN_AZ)
print(f"CCL DESCENT: sun fixed at az {SUN_AZ} el {SUN_EL} (from-vector)", flush=True)

# --- Grade ------------------------------------------------------------------
vs = bpy.context.scene.view_settings
try:
    vs.look = argval("--look", "AgX - High Contrast")
except Exception as e:
    print(f"CCL DESCENT: look set failed: {e}", flush=True)
vs.exposure = float(argval("--exposure", "-0.3"))

# --- Camera ------------------------------------------------------------------
cam_data = bpy.data.cameras.new("Cam")
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam
cam_data.lens = LENS
cam_data.clip_end = 30000

def place_cam(t):
    if "--cam" in argv and "--target" in argv:
        ci, ti = argv.index("--cam"), argv.index("--target")
        cam.location = Vector(tuple(float(argv[ci + k]) for k in range(1, 4)))
        tgt = Vector(tuple(float(argv[ti + k]) for k in range(1, 4)))
        cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
        return
    cam.location = pos_at(t)
    cam.rotation_euler = (aim_at(t) - cam.location).to_track_quat('-Z', 'Y').to_euler()

place_cam(0.0)
print(f"CCL DESCENT: camera start {tuple(round(v) for v in cam.location)} -> aim "
      f"{tuple(round(v) for v in aim_at(0.0))} lens {cam_data.lens}", flush=True)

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
    print("CCL DESCENT: cycles device = GPU (METAL)", flush=True)
else:
    scene.cycles.device = 'CPU'

if "--anim" in argv:
    frames = int(argval("--frames", "288"))
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.frame_start = int(argval("--frame-start", "1"))
    scene.frame_end = int(argval("--frame-end", str(frames)))

    # Camera keys every 6 frames, LINEAR between (sibling grammar).
    step = 6
    key_frames = list(range(1, frames + 1, step))
    if key_frames[-1] != frames:
        key_frames.append(frames)
    for f in key_frames:
        place_cam((f - 1) / (frames - 1))
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
    for fc_ in cam.animation_data.action.fcurves:
        for kp in fc_.keyframe_points:
            kp.interpolation = 'LINEAR'

    # Self-verification: the descent ladder at sample phases, and a
    # strict-monotonicity check of altitude across every keyframe.
    prev_z = None
    mono = True
    for f in key_frames:
        z = pos_at((f - 1) / (frames - 1)).z
        if prev_z is not None and not z < prev_z:
            mono = False
        prev_z = z
    for t in (0.0, 0.25, 0.5, 0.75, 0.9, 1.0):
        p, a = pos_at(t), aim_at(t)
        print(f"CCL DESCENT ANIM: t={t}: alt={p.z:7.1f} m, range-to-aim="
              f"{(a - p).length:6.1f} m, cam=({p.x:.0f}, {p.y:.0f}, {p.z:.0f}) "
              f"aim=({a.x:.0f}, {a.y:.0f}, {a.z:.0f})", flush=True)
    print(f"CCL DESCENT ANIM: altitude strictly decreasing over keyframes: {mono}",
          flush=True)
    scene.frame_set(scene.frame_start)

    os.makedirs(OUT, exist_ok=True)
    scene.render.filepath = os.path.join(OUT, "f_")
    scene.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(animation=True)
    print(f"CCL DESCENT ANIM: rendered frames {scene.frame_start}..{scene.frame_end} -> {OUT}",
          flush=True)
else:
    t = float(argval("--phase", "0.5"))
    place_cam(t)
    p, a = cam.location, aim_at(t)
    print(f"CCL DESCENT: still at t={t}: alt={p.z:.1f} m, range-to-aim="
          f"{(a - p).length:.1f} m, cam=({p.x:.0f}, {p.y:.0f}, {p.z:.0f}) "
          f"aim=({a.x:.0f}, {a.y:.0f}, {a.z:.0f})", flush=True)
    scene.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print(f"CCL DESCENT: rendered {OUT}", flush=True)
