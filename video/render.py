# Рендер кадров сцены из story.blend.
# Blender -b story.blend -P render.py -- <Globe|Field> <out_dir> [--frames 1,50,100 | --range 1-345] [--pct 100] [--samples 32]
import bpy, sys, os
argv = sys.argv[sys.argv.index('--') + 1:]
scene_name, out_dir = argv[0], argv[1]
opts = dict(zip(argv[2::2], argv[3::2]))
sc = bpy.data.scenes[scene_name]
bpy.context.window_manager  # noqa
sc.render.resolution_percentage = int(opts.get('--pct', 100))
if '--samples' in opts: sc.eevee.taa_render_samples = int(opts['--samples'])
os.makedirs(out_dir, exist_ok=True)
if '--frames' in opts:
    frames = [int(x) for x in opts['--frames'].split(',')]
else:
    a, b = (int(x) for x in opts.get('--range', f'{sc.frame_start}-{sc.frame_end}').split('-'))
    frames = range(a, b + 1)
skip = opts.get('--skip-existing', '0') == '1'
for f in frames:
    path = os.path.join(out_dir, f'{f:04d}.png')
    if skip and os.path.exists(path): continue
    sc.frame_set(f)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    print('FRAME', f, flush=True)
print('RENDER DONE')
