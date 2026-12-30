"""Export Farm.blend's authored cameras to a new directory, from the project root.

blender -b --factory-startup --disable-autoexec Blender/Farm.blend --python-exit-code 1 -P tools/farm/export.py -- --out cocos/temp/farm-map

Default: scene 01, map frame 126. Other examples after the final --:
  --out cocos/temp/farm-info --metadata-only
  --out cocos/temp/farm-walk --scene 10 --frames 249 255 261 267 --facing 2
  --out cocos/temp/farm-poses --scene 10 11 12 --markers
  --out cocos/temp/farm-plots --scene 2 3 4 --stage 3

manifest.json lists all cameras, origins, foot anchors and action markers.
These are scene renders. The original per-sprite masks, cuts and animation
sampling are not recorded in the blend. Keep the approved FarmRenders inputs.
"""
import argparse
import json
from pathlib import Path
import sys

import bpy


def describe(scene):
    render = scene.render
    info = {
        "name": scene.name, "camera": scene.camera.name,
        "size": [render.resolution_x, render.resolution_y],
        "fps": render.fps / render.fps_base,
        "range": [scene.frame_start, scene.frame_end],
        "markers": [{"frame": m.frame, "name": m.name}
                    for m in sorted(scene.timeline_markers, key=lambda m: m.frame)],
    }
    for prop, key in [("左上角坐标", "origin"), ("脚底像素", "foot"),
                      ("地图尺寸", "worldSize"), ("出生点", "spawn"), ("首屏中心", "startFocus")]:
        if prop in scene:
            info[key] = list(scene[prop])
    return info


def validate(scenes, info):
    # Pixel contracts used by import.cjs for the full map and foot-anchored poses.
    for key, size, anchor in [
        ("01", [2806, 3250], [-158, -620]),
        ("10", [192, 192], [96, 184]),
        ("11", [176, 160], [88, 146]),
        ("12", [160, 160], [80, 149]),
    ]:
        data = info[key]
        if data["size"] != size or data.get("origin" if key == "01" else "foot") != anchor:
            raise ValueError(f"{data['name']}: expected size {size} and anchor {anchor}")
    for scene in scenes.values():
        if scene.render.resolution_percentage != 100 or scene.render.use_border:
            raise ValueError(f"{scene.name}: expected a full frame at 100%")


def render_frame(scene, frame, target):
    # The render operator takes the frame from the active scene, even when a
    # different camera scene is supplied via its scene argument.
    bpy.context.window.scene = scene
    scene.frame_set(frame)
    target.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(target)
    scene.render.image_settings.file_format = "PNG"
    # The game draws the institute, dock basket and loose sacks separately.
    # Keep the actual pallet on the background. Scene 00 shares these objects.
    hidden = []
    if scene.name.startswith("01 "):
        hidden = [bpy.data.collections["02   研究院 · 穹顶温室"]]
        hidden.extend(o for o in scene.objects if o.name.startswith("提篮 · "))
        for sack in scene.objects["集货栈板"].children:
            if sack.name.startswith("扎口粮袋"):
                hidden.extend(sack.children_recursive)
    previous = {obj: obj.hide_render for obj in hidden}
    # Bypass only these visibility drivers, leaving the rest of the farm intact.
    drivers = [d for obj in hidden if getattr(obj, "animation_data", None) for d in obj.animation_data.drivers
               if d.data_path == "hide_render" and not d.mute]
    try:
        for driver in drivers:
            driver.mute = True
        for obj in hidden:
            obj.hide_render = True
        result = bpy.ops.render.render(write_still=True)
        if "FINISHED" not in result or not target.is_file():
            raise RuntimeError(f"Render failed: {target}")
    finally:
        for obj, state in previous.items():
            obj.hide_render = state
        for driver in drivers:
            driver.mute = False


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--metadata-only", action="store_true")
    parser.add_argument("--scene", type=int, nargs="+", choices=range(13), default=[1])
    frames = parser.add_mutually_exclusive_group()
    frames.add_argument("--frames", type=int, nargs="+")
    frames.add_argument("--markers", action="store_true")
    parser.add_argument("--stage", type=int, choices=range(5), help="0 per zone, 1 unbuilt, 2 fallow, 3 ripe, 4 cut")
    parser.add_argument("--facing", type=int, choices=range(8), help="0 front, 2 right, 4 back, 6 left")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if not bpy.app.background:
        parser.error("Run in a separate background Blender process with -b")
    out = args.out.resolve()
    masters = Path(__file__).resolve().parents[2] / "Blender" / "FarmRenders"
    if out.is_relative_to(masters.resolve()) or (out.exists() and (not out.is_dir() or any(out.iterdir()))):
        parser.error("Choose an empty output directory outside Blender/FarmRenders")

    scenes = {s.name.split()[0]: s for s in bpy.data.scenes}
    info = {key: describe(scene) for key, scene in scenes.items()}
    validate(scenes, info)
    controls = scenes["00"]
    if args.stage is not None:
        controls["生产阶段"] = args.stage
    if args.facing is not None:
        controls["主角朝向"] = args.facing
    controls.update_tag()
    renders = []
    for number in dict.fromkeys(args.scene):
        key = f"{number:02}"
        scene = scenes[key]
        selected = args.frames or [scene.frame_current]
        if args.markers:
            selected = [m["frame"] for m in info[key]["markers"]]
        if not selected or any(f < scene.frame_start or f > scene.frame_end for f in selected):
            parser.error(f"{scene.name}: select frames in {info[key]['range']}")
        for frame in dict.fromkeys(selected):
            name = "01_map/sprites/map.png" if key == "01" else f"{key}/{frame:04}.png"
            renders.append({"scene": key, "frame": frame, "file": name})

    out.mkdir(parents=True, exist_ok=True)
    if not args.metadata_only:
        for item in renders:
            render_frame(scenes[item["scene"]], item["frame"], out / item["file"])
    manifest = {
        "source": Path(bpy.data.filepath).name, "blender": bpy.app.version_string,
        "stage": controls["生产阶段"], "facing": controls["主角朝向"],
        "scenes": info, "renders": [] if args.metadata_only else renders,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Farm: {len(manifest['renders'])} images in {out}")


if __name__ == "__main__":
    main()
