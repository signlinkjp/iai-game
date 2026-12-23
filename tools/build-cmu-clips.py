#!/usr/bin/env python3
"""Add the CMU swordplay beats to 3d-proto/assets/mixamo/clips.json.

    python3 tools/build-cmu-clips.py [--src DIR] [--check]

The CMU Graphics Lab Motion Capture Database (http://mocap.cs.cmu.edu) is free
for all uses, but its BVH files may not be redistributed: only the converted
keyframes go into the bundle. Point --src at a folder holding the takes
(`002_02_07.bvh`, `002_02_07` = "swordplay", 120 fps, 18.8 s):

    curl -L -o 002_02_07.bvh \\
      https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/002/02_02_07.bvh

`--check` only compares the bundle with the segments below (the e2e/test path);
without it the clips are rebuilt and merged into clips.json, leaving every
Mixamo entry untouched.
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, '3d-proto/assets/mixamo/clips.json')
SRC_DIRS = [
    os.environ.get('CMU_BVH_DIR'),
    '/workspace/downloads/motion-sources/cmu-bvh-samples',
]
CONVERT = os.path.join(ROOT, 'tools/bvh2clip.py')

# 002_02_07 = CMU "swordplay": five slow 振りかぶり→斬り下ろし cycles (0-10 s), a
# forward-driving series (10.5-15.5 s) and a still, low finish (15.5-18.8 s).
# name          bvh           start  dur  speed  what it is
SEGMENTS = [
    ('iaiNukiuchi', '002_02_07.bvh', 2.90, 0.75, 2.00),   # 上段へ振りかぶって斬り下ろす（0.30 秒で切り口）
]


def find(bvh):
    for d in SRC_DIRS:
        if not d:
            continue
        p = os.path.join(d, bvh)
        if os.path.exists(p):
            return p
    return None


def build():
    clips = {}
    for name, bvh, start, dur, speed in SEGMENTS:
        path = find(bvh)
        if not path:
            raise SystemExit('missing %s — see the docstring for the mirror' % bvh)
        tmp = os.path.join(ROOT, '3d-proto/assets/mixamo/_%s.json' % name)
        subprocess.run([sys.executable, CONVERT, path, tmp, '--name', name, '--fps', '30',
                        '--start', str(start), '--dur', str(dur), '--speed', str(speed)],
                       check=True)
        with open(tmp, encoding='utf-8') as f:
            clip = json.load(f)
        os.remove(tmp)
        clip['license'] = 'CMU Mocap — free for all uses (BVH not redistributed)'
        clips[name] = clip
    return clips


CMU_MARK = 'CMU Mocap'


def merge(built):
    with open(OUT, encoding='utf-8') as f:
        bundle = json.load(f)
    # drop a CMU clip that is no longer in SEGMENTS, keep every Mixamo entry
    for name in [n for n, c in bundle.items()
                 if str(c.get('license', '')).startswith(CMU_MARK) and n not in built]:
        del bundle[name]
    for name, clip in built.items():
        bundle[name] = clip
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(bundle, f, separators=(',', ':'))
    return bundle


def check(built):
    with open(OUT, encoding='utf-8') as f:
        bundle = json.load(f)
    bad = []
    for name, clip in built.items():
        have = bundle.get(name)
        if not have or have.get('frames') != clip['frames'] or have.get('duration') != clip['duration']:
            bad.append(name)
    return bad


def main():
    built = build()
    if '--check' in sys.argv:
        bad = check(built)
        print('CMU clips in the bundle:', ', '.join(built) or 'none')
        if bad:
            raise SystemExit('stale in clips.json: %s (run without --check)' % ', '.join(bad))
        print('OK')
        return
    bundle = merge(built)
    print('wrote %s — %d clips, %.1f KB' % (OUT, len(bundle), os.path.getsize(OUT) / 1024))
    for name, clip in built.items():
        print('  %-12s %3d frames %5.2fs' % (name, clip['frames'], clip['duration']))


if __name__ == '__main__':
    main()
