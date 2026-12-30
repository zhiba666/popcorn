"""Export Factory.blend's orthographic game layers in a background Blender process.

blender -b --factory-startup --gpu-backend opengl --disable-autoexec Blender/Factory.blend --python-exit-code 1 -P tools/factory/export.py -- --check
Use --out NEW_DIRECTORY instead of --check to render all sheets and atlas.json.
Add --only hall_0 00_popper_work to render just those images without publishing an index.
The exporter changes the loaded scene in memory only. Node and sharp are needed for sheets.
"""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from math import ceil, floor
from pathlib import Path

import bpy as b
from mathutils import Vector

parser = argparse.ArgumentParser(description=__doc__)
mode = parser.add_mutually_exclusive_group(required=True)
mode.add_argument(
    "--check", action="store_true", help="Verify the projection, sampling and layout without rendering"
)
mode.add_argument("--out", type=Path, help="New or empty destination outside the live masters")
parser.add_argument("--only", nargs="+", metavar="SPRITE")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
project = Path(__file__).resolve().parents[2]
source = Path(b.data.filepath)
masters = source.parent / "FactoryRenders"
if not b.app.background or source.name != "Factory.blend":
    parser.error("Run in background with Blender/Factory.blend")
if args.only and not args.out:
    parser.error("--only requires --out")
out = args.out.resolve() if args.out else None
if out:
    if out == masters.resolve() or masters.resolve() in out.parents or (out.exists() and any(out.iterdir())):
        parser.error("Choose an empty destination outside FactoryRenders")
    out.mkdir(parents=True, exist_ok=True)
nodeexe = shutil.which("node")
art = {}
subset = None


def requested(file):
    return out is not None and (not args.only or Path(file).stem in args.only)


X = Vector((1, 1, 0)).normalized()
Y = Vector((-1, 1, 2)).normalized()
Z = Vector((1, -1, 1)).normalized()


def xyz(v):
    return (v.dot(X), v.dot(Y), v.dot(Z))


def xy(v):
    return list(xyz(v)[:2])


def setup(i):
    global s, r, cols, cam, station, feeds, subset
    if subset:
        b.data.collections.remove(subset)
        subset = None
    s = b.data.scenes[i]
    b.context.window.scene = s
    cols = list(s.collection.children)
    station = {o["station_id"]: o for o in s.objects if "station_id" in o}
    feeds = {o["feed_id"]: o for o in s.objects if "feed_id" in o}
    cam = next(o for o in s.objects if o.type == "CAMERA" and "漫游" not in o.name)
    s.camera = cam
    cam.data.type = "ORTHO"
    cam.data.clip_start = 0.01
    cam.data.clip_end = 300
    cam.data.shift_x = cam.data.shift_y = 0
    r = s.render
    r.engine = "BLENDER_EEVEE"
    r.resolution_percentage = 100
    r.use_file_extension = True
    r.use_border = False
    r.use_motion_blur = False
    r.use_compositing = False
    r.use_sequencer = False
    r.film_transparent = True
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA"
    r.image_settings.color_depth = "8"
    r.image_settings.compression = 25
    r.dither_intensity = 0.25
    s.eevee.taa_render_samples = 16
    s.frame_set(1)
    b.context.view_layer.update()


def pick(indices):
    for n, c in enumerate(cols):
        c.hide_render = n not in indices and n != 0 and not any(o.type == "LIGHT" for o in c.objects)


def lens(x, y, w, h, ppm):
    cam.location = X * x + Y * y + Z * 82
    cam.data.ortho_scale = max(w, h) / ppm
    r.resolution_x = w
    r.resolution_y = h
    b.context.view_layer.update()


def render(file, samples=16, alpha=True, composite=False):
    if not requested(file):
        return
    t = time.perf_counter()
    p = out / file
    p.parent.mkdir(parents=True, exist_ok=True)
    s.eevee.taa_render_samples = samples
    r.film_transparent = alpha
    r.use_compositing = composite
    r.image_settings.file_format = "PNG" if alpha else "JPEG"
    r.image_settings.color_mode = "RGBA" if alpha else "RGB"
    if not alpha:
        r.image_settings.quality = 94
    r.filepath = str(p)
    print("start", file, r.resolution_x, r.resolution_y, flush=True)
    b.ops.render.render(write_still=True, scene=s.name)
    print("done", file, round(time.perf_counter() - t, 2), p.stat().st_size, flush=True)


def bbox(objs):
    a = [
        xyz(o.matrix_world @ Vector(v))
        for o in objs
        if o.type in ["MESH", "CURVE"] and not o.hide_render
        for v in o.bound_box
    ]
    if not a:
        return None
    u, v, _ = zip(*a)
    return [min(u), max(u), min(v), max(v)]


def roots(c):
    oc = set(c.all_objects)
    return [o for o in oc if o.parent not in oc]


def name(o):
    return o.name.split(".")[0]


# Pack while the temporary cels exist. No intermediate PNGs are kept.
def sheet(file, frames, ncol, func=None, samples=16):
    if not requested(file):
        if func:
            for idx, f in enumerate(frames):
                s.frame_set(f)
                func(idx, f)
        else:
            s.frame_set(frames[-1])
        return
    if not nodeexe:
        raise RuntimeError("Node is required to assemble sheets")
    target = out / file
    target.parent.mkdir(parents=True, exist_ok=True)
    w, h = r.resolution_x, r.resolution_y
    r.film_transparent = True
    r.use_compositing = False
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA"
    s.eevee.taa_render_samples = samples
    with tempfile.TemporaryDirectory(prefix="popcorn_factory_") as tmp:
        for idx, f in enumerate(frames):
            s.frame_set(f)
            if func:
                func(idx, f)
            b.ops.render.render(write_still=False, scene=s.name)
            b.data.images["Render Result"].save_render(str(Path(tmp) / f"{idx}.png"), scene=s)
        subprocess.run(
            [
                nodeexe,
                str(Path(__file__).with_name("sheet.cjs")),
                tmp,
                str(target),
                str(ncol),
                str(w),
                str(h),
                str(len(frames)),
            ],
            cwd=project,
            check=True,
        )


def setup_stage(i):
    global subset
    setup(i)
    pick([])
    subset = b.data.collections.new("Render subset")
    s.collection.children.link(subset)


def tree(o):
    return {o, *o.children_recursive}


def isolate(objs):
    for o in list(subset.objects):
        subset.objects.unlink(o)
    for o in sorted(objs, key=lambda o: o.name):
        if o.type in ["MESH", "CURVE", "SURFACE", "FONT"]:
            subset.objects.link(o)
    b.context.view_layer.update()


def screen(v):
    u, v = xy(v)
    return [round(u * 100, 3), round(-v * 100, 3)]


def pos(o):
    return screen(o.matrix_world.translation)


def fit(objs, ppm=108, pad=14):
    l, r, bt, tp = bbox(objs)
    x = floor(l * ppm) - pad
    y = floor(-tp * ppm) - pad
    w = ceil((r * ppm + pad - x) / 4) * 4
    h = ceil((-bt * ppm + pad - y) / 4) * 4
    lens((x + w / 2) / ppm, -(y + h / 2) / ppm, w, h, ppm)
    return x, y, w, h


def register(file, at, ppm, pivot, w, h, nx=1, n=1, fs=None, anchors=None):
    assert w * nx <= 2048 and h * ceil(n / nx) <= 2048, (file, w, h, nx, n)
    info = {
        "file": file,
        "size": [w, h],
        "pixelsPerMeter": round(ppm, 6),
        "pivot": [round(t, 3) for t in pivot],
    }
    if at is not None:
        info["at"] = at
    if n > 1:
        info.update(columns=nx, frames=n)
    if fs is not None:
        info["sourceFrames"] = list(fs)
    if anchors is not None:
        info["positions"] = anchors
    key = Path(file).stem
    if key in art:
        raise ValueError("Duplicate layer " + key)
    art[key] = info


def part(path, objs, anchor, ppm=108, pad=14, frames=None, nx=1, samples=16):
    objs = set(objs)
    isolate(objs)
    px, py, w, h = fit(objs, ppm, pad)
    pivot = [anchor[0] * ppm / 100 - px, anchor[1] * ppm / 100 - py]
    file = path + ".png"
    if frames:
        assert w * nx <= 2048 and h * ceil(len(frames) / nx) <= 2048
        sheet(file, frames, nx, samples=samples)
    else:
        render(file, samples)
    register(file, anchor, ppm, pivot, w, h, nx, len(frames) if frames else 1, frames)


def stillclip(path, objs, centre, ppm, w, h, pivot, frames, nx=4, samples=16, cb=None, positions=None):
    isolate(objs)
    file = path + ".png"
    lens(centre[0] / 100 + (w / 2 - pivot[0]) / ppm, -centre[1] / 100 - (h / 2 - pivot[1]) / ppm, w, h, ppm)
    if frames:
        sheet(file, frames, nx, func=cb, samples=samples)
    else:
        render(file, samples)
    register(
        file, centre, ppm, pivot, w, h, nx if frames else 1, len(frames) if frames else 1, frames, positions
    )


def active_meshes(objs):
    return [
        o
        for o in objs
        if o.type in ("MESH", "CURVE") and not o.hide_render and max(o.matrix_world.to_scale()) > 0.003
    ]


def unionbox(boxes):
    return [fn(t[a] for t in boxes if t) for a, fn in enumerate([min, max, min, max])]


def follow(path, objs, follow_obj, frames, nx, ppm=104, pad=10, samples=16, follow=True):
    isolate(objs)
    positions = []
    boxes = []
    for f in frames:
        s.frame_set(f)
        posi = pos(follow_obj)
        positions.append(posi)
        x, y = posi[0] / 100, -posi[1] / 100
        coords = bbox(active_meshes(objs))
        if coords:
            boxes.append([coords[0] - x, coords[1] - x, coords[2] - y, coords[3] - y])
    left, right, bot, top = unionbox(boxes)
    ppm = min(
        ppm,
        floor((2048 // nx - 2 * pad - 5) / (right - left)),
        floor((2048 // ceil(len(frames) / nx) - 2 * pad - 5) / (top - bot)),
    )
    assert ppm >= 38, (path, ppm)
    ax = pad - floor(left * ppm)
    ay = pad + ceil(top * ppm)
    w = ceil((ax + right * ppm + pad) / 4) * 4
    h = ceil((ay - bot * ppm + pad) / 4) * 4

    def update(idx, f):
        a, bx = positions[idx]
        lens(a / 100 + (w / 2 - ax) / ppm, -bx / 100 - (h / 2 - ay) / ppm, w, h, ppm)

    stillclip(
        path,
        objs,
        positions[0],
        ppm,
        w,
        h,
        [ax, ay],
        frames,
        nx,
        samples,
        update,
        positions if follow else None,
    )


names = [
    "popper",
    "rice_steamer",
    "butter_popcorn",
    "caramel_popcorn",
    "berry_popcorn",
    "nut_popcorn",
    "waffle_popcorn",
    "chocolate_popcorn",
    "milk_rice",
    "caramel_rice",
    "berry_rice",
    "nut_rice",
    "wheat_rice",
    "chocolate_rice",
    "bucket_packer",
    "rice_packer",
]
starts = [1, 1, 1, 75, 491, 445, 148, 544, 92, 114, 37, 566, 269, 85, 1, 19]
spans = [36, 36, 48, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72, 72]


def unit(idx):
    root = station[idx]
    c = root.users_collection[0]
    pick([3, 5])
    for col in [*cols[3].children, *cols[5].children]:
        col.hide_render = col != c
    start = starts[idx]
    frames = [1 + (start - 1 + spans[idx] * j // 12) % 576 for j in range(12)]
    s.frame_set(start)
    u, v = xy(root.matrix_world.translation)
    lens(u, v + 144 / 108, 384, 480, 108)
    path = f"02_machines/{idx:02}_{names[idx]}"
    hide = set()
    for o in list(c.all_objects):
        if not o.hide_render and any(
            t in name(o)
            for t in [
                "轻汽",
                "浆滴",
                "弹花",
                "飞溅",
                "翻滚花粒",
                "出料 0",
                "出料 1",
                "出模与交接",
                "滴落",
                "蒸气",
                "蒸汽",
            ]
        ):
            hide.add(o)
            hide.update(p for p in o.children_recursive if not p.hide_render)
    for o in hide:
        o.hide_render = True
    render(path + ".png", 24)
    register(path + ".png", None, 108, [192, 384], 384, 480)
    for o in hide:
        o.hide_render = False
    sheet(path + "_work.png", frames, 4, samples=16)
    register(path + "_work.png", None, 108, [192, 384], 384, 480, 4, len(frames), frames)
    for col in [*cols[3].children, *cols[5].children]:
        col.hide_render = False


def front_roots():
    return [
        o
        for o in cols[1].all_objects
        if o
        and not o.parent
        and name(o).startswith(("前围", "入口门柱", "转角饰球", "侧围", "东栏", "南栏", "总厂 · 迎宾门廊"))
    ]


def hall(i):
    setup(i)
    pick([1, 2, 7, 8] if i == 0 else [1, 2, 7])
    mesh = set(filter(None, cols[1].all_objects))
    original = {o: o.hide_render for o in [*mesh, *cols[2].all_objects] if o}
    fore = set()
    for o in front_roots():
        fore.update([o, *o.children_recursive])
    for o in fore:
        o.hide_render = True
    for o in cols[2].all_objects:
        if o and "钟盘 · 秒针" in o.name:
            o.hide_render = True
    w = [30, 36, 40, 44][i]
    h = [24, 26, 28, 30][i]
    pp = 2048 / w
    lens(1, 1, 2048, 2 * ceil(h * pp / 2), pp)
    render("01_halls/hall_" + str(i) + ".png", 32, True, True)
    register(
        "01_halls/hall_" + str(i) + ".png", [100, -100], pp, [1024, r.resolution_y // 2], 2048, r.resolution_y
    )
    pick([1])
    for o in mesh:
        o.hide_render = o not in fore
    a, bx, c, d = bbox(fore)
    left = floor((a - 1) * pp) - 7
    top = floor((1 - d) * pp) - 7
    width = ceil((bx - 1) * pp) - left + 7
    height = ceil((1 - c) * pp) - top + 7
    lens(1 + (left + width / 2) / pp, 1 - (top + height / 2) / pp, width, height, pp)
    render("01_halls/front_" + str(i) + ".png", 24, True, False)
    register("01_halls/front_" + str(i) + ".png", [100, -100], pp, [-left, -top], width, height)
    for obj, hidden in original.items():
        obj.hide_render = hidden


def background(i):
    setup(i)
    pick([10 if i == 0 else 11])
    w = [32, 38, 42, 46][i]
    h = [26, 29, 31, 33][i]
    pp = 2048 / w
    lens(1, 0.5, 2048, 2 * ceil(h * pp / 2), pp)
    render("01_halls/exterior_" + str(i) + ".jpg", 16, False, True)
    register(
        "01_halls/exterior_" + str(i) + ".jpg",
        [100, -50],
        pp,
        [1024, r.resolution_y // 2],
        2048,
        r.resolution_y,
    )


def belts(i):
    setup_stage(i)
    for sid in (16, 17):
        if sid not in station:
            continue
        s.frame_set(1)
        o = station[sid]
        objs = set(o.users_collection[0].all_objects)
        for g in feeds.values():
            if g in objs:
                objs -= tree(g)
        frames = list(range(1, 9 if i == 0 else 7))
        part(f"03_conveyors/belt_{i}_{sid}", objs, pos(o), 86, 18, frames, 2, 16)
    for k in [[0], [0, 1], [], [0, 1, 2, 4, 8, 10]][i]:
        s.frame_set(1)
        o = feeds[k]
        key = f"inlet_{min(2, i)}_{k:02}" if k < 2 else f"chute_{k:02}"
        part("03_conveyors/" + key, tree(o), pos(o), 108, 16, list(range(1, 7)), 3)


def storage():
    for i in [0, 3]:
        setup_stage(i)
        col = cols[9 + int(i > 0)]
        root = next(o for o in col.objects if "仓数" in o)
        objs = set(col.all_objects)
        for o in feeds.values():
            if o in objs:
                objs -= tree(o)
        part(
            "04_storage/" + ("silo_dual" if i else "silo_single"),
            objs,
            pos(root),
            98,
            21,
            list(range(1, 289, 24)),
            4,
        )
    s.frame_set(37)
    raw = station[18]
    ship = station[19]
    part("04_storage/raw_store", tree(raw), pos(raw), 124, 18, samples=24)
    part("04_storage/dispatch", tree(ship), pos(ship), 124, 22, [30, 28, 26, 24, 22, 20, 18, 16], 4, 20)
    hand = next(o for o in list(cols[2].all_objects) if o and "钟盘 · 秒针" in o.name)
    stillclip("01_halls/second_hand", {hand}, pos(hand), 116, 216, 216, [108, 108], list(range(1, 577, 48)))


def packing():
    setup_stage(3)
    for k in [0, 1]:
        side = ["popcorn", "rice"][k]
        c = cols[15 + k]
        fold = next(o for o in c.all_objects if "自动折箱工位" in o.name)
        boxB = next(o for o in c.all_objects if "封箱 · 乙" in o.name)
        objs = set(c.all_objects) - tree(boxB)
        frames = [(24 + 12 * j + k * 126) % 576 + 1 for j in range(24)]
        follow("05_packing/" + side + "_cartoner", objs, fold, frames, 6, 100, 12, 16, False)
        flip = {
            o
            for o in cols[14].all_objects
            if (name(o).startswith(("米饼" if k else "爆米花") + " · "))
            and ("回收口" in name(o) or "翻盘 · " in name(o))
        }
        if not k:
            # The source file contains single-slot tipper actions with no active slot.
            for obj in flip:
                ad = obj.animation_data
                if ad and ad.action and ad.action_slot is None and len(ad.action.slots) == 1:
                    ad.action_slot = ad.action.slots[0]
        if flip:
            origin = next(o for o in flip if "暗槽" in o.name)
            follow(
                "05_packing/" + side + "_tipper",
                flip,
                origin,
                [(k * 126 + 564 + 4 * j) % 576 + 1 for j in range(10)],
                5,
                172,
                10,
                16,
                False,
            )


def cargo():
    setup_stage(3)
    trays = {}
    for o in cols[14].all_objects:
        if "来源工位" in o and "倾倒时刻_秒" in o:
            trays.setdefault(int(o["来源工位"]), o)
    for uid, o in sorted(trays.items()):
        f = 1 + round((o["接料时刻_秒"] + 1.1) * 24) % 576
        s.frame_set(f)
        stillclip(
            f"06_cargo/goods_{uid:02}",
            set(o.children_recursive),
            pos(o),
            192,
            152,
            152,
            [76, 105],
            None,
            samples=24,
        )
    for u in (2, 8):
        tray = trays[u]
        t = round(tray["倾倒时刻_秒"] * 24)
        fs = [1 + (t + v) % 576 for v in [-56, -40, -30, -25, -20, -13, -8, -4, 0, 2, 4, 6]]
        follow("06_cargo/tray_" + ("popcorn" if u == 2 else "rice"), {tray}, tray, fs, 4, 168, 10, 16)
    s.frame_set(1)
    supply = cols[14].children[0]
    # Three trays have equal scale on frame 1. The third one is the published rice pose.
    rice = next(q for q in roots(supply) if name(q) == "原味 · 米饼入仓 03")
    part("06_cargo/goods_01", tree(rice), pos(rice), 192, 16, samples=24)
    for k in (0, 1):
        s.frame_set(1 + 126 * k)
        o = next(q for q in cols[15 + k].all_objects if q.type == "EMPTY" and "封箱 · 乙" in q.name)
        part("06_cargo/carton_" + ["popcorn", "rice"][k], tree(o), pos(o), 156, 12, samples=24)
    s.frame_set(1)
    grains = [
        o
        for o in cols[14].children[0].all_objects
        if "原味 · 落仓 3-0" in o.name and o.type == "MESH" and o.scale.x > 0.1
    ]
    center = [sum(pos(o)[j] for o in grains) / len(grains) for j in (0, 1)]
    part("06_cargo/goods_00", grains, center, 220, 12, samples=24)


def crew(i):
    setup_stage(i)
    index = 15 + 2 * int(i > 0)
    crewgr = cols[index]
    excluded = []
    for layer in list(s.view_layers[0].layer_collection.children):
        if layer.collection not in {subset, crewgr, cols[0]} and not any(
            o.type == "LIGHT" for o in layer.collection.objects
        ):
            if not layer.exclude:
                excluded.append(layer.collection)
            layer.exclude = True
    routes = list(crewgr.children)
    for j, c in enumerate(routes):
        cart, pieces = set(), []
        if j % 2:
            pkg = cols[14 + int(i > 0) + int(j >= 2)]
            carton = next(
                t
                for t in pkg.all_objects
                if t.type == "EMPTY" and ("封缄纸箱" in t.name or "封箱" in t.name) and "乙" in t.name
            )
            cart = tree(carton)
            pieces = [o for o in cart if o.type in ("MESH", "CURVE") and not o.hide_render]
        root = next(o for o in c.objects if "路线" in o.name)
        key = ["popcorn_supply", "popcorn_delivery", "rice_supply", "rice_delivery"][j]
        offset = round(root.get("错峰（秒）", 0) * 24)
        frames = [1 + (offset + 12 * k) % 576 for k in range(24 if j % 2 else 48)]
        pp = 76
        positions = []

        def move(idx, f, root=root, pieces=pieces, positions=positions, pp=pp):
            u, v = pos(root)
            if idx in (0, 2, 13):
                for z in pieces:
                    z.hide_render = idx != 2
            positions.append([u, v])
            lens(u / 100, -v / 100 + 64 / pp, 256, 288, pp)

        stillclip(
            f"07_crew/crew_{i}_{key}",
            tree(root) | cart,
            pos(root),
            pp,
            256,
            288,
            [128, 208],
            frames,
            8,
            12,
            move,
            positions,
        )
        for z in pieces:
            z.hide_render = False
    for layer in s.view_layers[0].layer_collection.children:
        if layer.collection in excluded:
            layer.exclude = False


def ref(tag, obj):
    assert tag in art, tag
    return {"sprite": tag, "at": pos(obj)}


def axes(o):
    tags = [
        "侧面飞轮",
        "转轴",
        "摇柄",
        "手轮",
        "驱动主轴",
        "传动主轴",
        "转台主轴",
        "压辊轴",
        "刀架",
        "升降冲头",
        "后轴合模",
        "压印轴",
        "转盘",
        "可倾锅体",
        "联动轴",
        "搅拌轴",
        "中心轴",
    ]
    px, py = pos(o)
    picks = [t for t in o.children_recursive if t.type == "EMPTY" and any(u in t.name for u in tags)]
    return [
        [round(192 + (x - px) * 1.08, 3), round(384 + (y - py) * 1.08, 3)] for x, y in (pos(q) for q in picks)
    ]


def casepos(o):
    return {"at": pos(o), "scale": round(o.scale.x / 1.2, 6)}


def traypath(o, src):
    ta = o["接料时刻_秒"]
    tb = o["倾倒时刻_秒"]
    delta = (tb - ta) % 24
    fcs = o.animation_data.action.layers[0].strips[0].channelbags[0].fcurves
    keys = {f.array_index: f for f in fcs if f.data_path == "location"}
    assert o.parent is None and len(keys) == 3
    n = ceil(delta * 4)
    points = []
    for j in range(n + 1):
        f = 1 + ((ta + delta * j / n) * 24) % 576
        v = Vector([keys[k].evaluate(f) for k in range(3)])
        points.append([round(t, 2) for t in screen(v)])
    return {
        "from": src,
        "to": 14 + int(src >= 8),
        "sourceStart": round(1 + ta * 24, 3),
        "sourceDuration": round(delta * 24, 3),
        "points": points,
    }


# Each group uses the same world axes. Partial exports never publish a partial atlas.
def export_layers():
    def needs(*prefixes):
        return not args.only or any(key.startswith(prefixes) for key in args.only)

    for stage in range(4):
        if needs(f"exterior_{stage}"):
            background(stage)
        if needs(f"hall_{stage}", f"front_{stage}"):
            hall(stage)
        if needs(f"belt_{stage}_", f"inlet_{min(stage, 2)}_", "chute_"):
            belts(stage)
    if needs(*[f"{i:02}_" for i in range(len(names))]):
        setup(3)
        for idx in range(len(names)):
            if needs(f"{idx:02}_"):
                unit(idx)
    if needs("silo_", "dispatch", "raw_store", "second_hand"):
        storage()
    if needs("rice_", "popcorn_"):
        packing()
    if needs("goods_", "tray_", "carton_"):
        cargo()
    for stage in range(4):
        if needs(f"crew_{stage}_"):
            crew(stage)


def stage_layout(i):
    setup(i)
    bg = "exterior_" + str(i)
    hall = "hall_" + str(i)
    front = "front_" + str(i)
    silo = next(o for o in cols[9 + (i > 0)].all_objects if "仓数" in o)
    slot = {
        "exterior": bg,
        "hall": hall,
        "front": front,
        "silo": ref("silo_dual" if i else "silo_single", silo),
        "machines": {},
        "chutes": {},
        "lines": {},
        "stores": {
            "18": {"sprite": "raw_store", **casepos(station[18])},
            "19": {"sprite": "dispatch", **casepos(station[19])},
        },
        "crew": [],
    }
    if i == 3:
        slot["clockHand"] = "second_hand"
    for k, root in sorted(station.items()):
        if k >= 16:
            continue
        tag = f"{k:02}_{names[k]}"
        slot["machines"][str(k)] = {**ref(tag, root), "work": tag + "_work"}
        if k < 14:
            slot["machines"][str(k)]["goods"] = f"goods_{k:02}"
        if i == 3:
            pivots = axes(root)
            if pivots:
                art[tag]["axes"] = pivots
    for k, root in sorted(feeds.items()):
        if k < 2:
            tag = f"inlet_{min(i, 2)}_{k:02}"
        else:
            chute = (8 if k >= 8 else 2) + (2 if (k - 2) % 6 in [2, 3, 5] else 0)
            tag = f"chute_{chute:02}"
        receiver = next(
            o
            for o in s.objects
            if o.type == "EMPTY"
            and o.name.startswith(f"{k:02} · ")
            and ("主带接料口" in o.name or "储料仓接料口" in o.name)
        )
        slot["chutes"][str(k)] = {**ref(tag, root), "receiver": pos(receiver)}
    tip = cols[13 + (i > 0)]
    for kind in range(1 + int(i > 0)):
        side = ("popcorn", "rice")[kind]
        belt = station[16 + kind]
        fold = next(o for o in cols[14 + (i > 0) + kind].all_objects if "自动折箱工位" in o.name)
        arms = next(
            o for o in tip.all_objects if "回收口 · 暗槽" in o.name and ("米饼" in o.name) == bool(kind)
        )
        dst = next(o for o in belt.children_recursive if "包装接料口" in o.name)
        route = {
            **ref(f"belt_{i}_{16 + kind}", belt),
            "packerInlet": pos(dst),
            "tipper": ref(side + "_tipper", arms),
            "cartoner": ref(side + "_cartoner", fold),
            "carton": "carton_" + side,
            "tray": "tray_" + side,
            "paths": [],
        }
        for o in list(tip.all_objects):
            if "倾倒时刻_秒" not in o or ("米饼" in o.name) != bool(kind):
                continue
            uid = int(o.get("来源工位", 2 if "黄油" in o.name else 3))
            if any(it["from"] == uid for it in route["paths"]):
                continue
            route["paths"].append(traypath(o, uid))
        route["paths"].sort(key=lambda e: e["from"])
        slot["lines"][str(16 + kind)] = route
        for role in ("supply", "delivery"):
            key = f"crew_{i}_{side}_{role}"
            art[key]["at"] = art[key]["positions"][0]
            slot["crew"].append(key)
    return slot


def main():
    export_layers()
    if args.only:
        missing = set(args.only) - art.keys()
        if missing:
            parser.error("Unknown sprites: " + ", ".join(sorted(missing)))
        return
    layouts = [stage_layout(i) for i in range(4)]
    dest = {
        "pixelsPerMeter": 100,
        "projection": [[round(q, 8) for q in X], [round(-q, 8) for q in Y]],
        "sourceFps": 24,
        "sprites": dict(sorted(art.items(), key=lambda item: item[1]["file"])),
        "stages": layouts,
    }

    if args.check:
        baseline = json.loads((masters / "atlas.json").read_text("utf-8"))
        if dest != baseline:
            keys = set(art) | set(baseline["sprites"])
            for key in sorted(keys):
                before = baseline["sprites"].get(key, {})
                after = art.get(key, {})
                for field in before.keys() | after.keys():
                    if before.get(field) != after.get(field):
                        print("Changed", key, field, str(before.get(field))[:76], str(after.get(field))[:76])
            for i, layout in enumerate(layouts):
                if layout != baseline["stages"][i]:
                    print("Changed stage", i)
            raise ValueError("The factory layout or sprite metadata differs from the installed masters")
    else:
        if not all((out / info["file"]).is_file() for info in art.values()):
            raise RuntimeError("Missing rendered file")
        (out / "atlas.json").write_text(
            json.dumps(dest, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"
        )
    print("Factory:", len(art), "sprite definitions,", len(layouts), "stages")


if __name__ == "__main__":
    main()
