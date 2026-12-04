#!/usr/bin/env python3
"""Build 3d-proto/assets/mixamo/clips.json from the Mixamo FBX the user sent.

    python3 tools/build-clips.py [--src DIR] [--all]

By default it converts the clips the stage actually plays and keeps the bundle
phone-sized. --all also converts the extra takes (alternate deaths / victories)
so they can be compared in 3d-proto/clip-lab.html.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbx2clip import convert  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = '/workspace/attachments/2026-12-05'
OUT = os.path.join(ROOT, '3d-proto/assets/mixamo/clips.json')

CLIPS = [
    # clip name        source FBX
    ('idle',           'Great Sword Idle-96f78b061602488382c8f9e3abf50d77.fbx'),
    ('crouch',         'Great Sword Crouching-7264d8c04d4d4cf9a870a5cbb9da8331.fbx'),
    ('slashOut',       'Stable Sword Outward Slash-49eb2020bcf240f4aface565f9b19563.fbx'),
    ('slashGreat',     'Great Sword Slash-4cbc5f54d269420caeba3ada270f82b9.fbx'),
    ('slashShield',    'Sword And Shield Slash-1a5d9e612d934138bdd4b5d0c3fb3228.fbx'),
    ('slashGreat2',    'Great Sword Slash 2-586197dbf63d42d7bca90cc9d89153de.fbx'),
    ('deathSword',     'Two Handed Sword Death-f57f9181ee714b02831b420a86ca83d4.fbx'),
    ('deathBack',      'Standing Death Backward 01-2831507a6d56410791a9446fcf94c7f8.fbx'),
    ('deathKneel',     'Sword And Shield Death-d83306329d7c44568d265f73a334ebcb.fbx'),
    ('sheath',         'Sheath A Great Sword 1-f9ff6050ea3c4f46a8751c699d143d06.fbx'),
    ('victory',        'Victory-abdc8da29be348c483379eab8c1894e4.fbx'),
]

EXTRA = [
    ('deathBack2',     'Standing Death Backward 01 2-c36e63406bba4b8f95c97076f118e765.fbx'),
    ('deathReact',     'Standing React Death Backward-0fd3db5406324be6b57f5c8aaca33f74.fbx'),
    ('knockedOut',     'Knocked Out-e1341b88a56942779255e2a73c08d68a.fbx'),
    ('knockedOut2',    'Knocked Out 2-f753617df88744c186910cda46a1021f.fbx'),
    ('victoryIdle',    'Victory Idle-d4ca126c180c4f2a9c6a5299b439dbfe.fbx'),
    ('victoryIdle2',   'Victory Idle 2-fc41f676491b45b4b128fc2b3aa848bb.fbx'),
]

FOOTER = b'\xf8Z\x8cj\xde\xf5\xd9~\xec\xe9\x0c\xe3u\x8f)\x0b'


def complete(path):
    """A chat attachment can arrive cut short; an FBX ends with its footer."""
    with open(path, 'rb') as f:
        f.seek(-len(FOOTER), 2)
        return f.read() == FOOTER


def main():
    src = SRC
    if '--src' in sys.argv:
        src = sys.argv[sys.argv.index('--src') + 1]
    all_takes = '--all' in sys.argv
    wanted = CLIPS + (EXTRA if all_takes else [])
    bundle = {}
    for name, fname in wanted:
        path = os.path.join(src, fname)
        if not os.path.exists(path):
            print('!! missing', path)
            continue
        if not complete(path):
            print('!! truncated upload, skipped:', fname)
            continue
        clip = convert(path, name)
        bundle[name] = clip
        print('%-16s %3d frames %5.2fs %5.1f KB' % (
            name, clip['frames'], clip['duration'], len(json.dumps(clip)) / 1024))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump(bundle, f, separators=(',', ':'))
    print('wrote', OUT, round(os.path.getsize(OUT) / 1024, 1), 'KB')


if __name__ == '__main__':
    main()
