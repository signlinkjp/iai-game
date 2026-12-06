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
# FBX arrive as chat attachments, one folder per day; a listing names its file and
# the build looks it up in each folder in turn.
SRC_DIRS = [
    '/workspace/attachments/2026-12-06',
    '/workspace/attachments/2026-12-05',
]
SRC = SRC_DIRS[-1]
OUT = os.path.join(ROOT, '3d-proto/assets/mixamo/clips.json')


def resolve(fname):
    for d in SRC_DIRS:
        p = os.path.join(d, fname)
        if os.path.exists(p):
            return p
    return os.path.join(SRC_DIRS[0], fname)


CLIPS = [
    # clip name        source FBX
    ('idle',           'Great Sword Idle-96f78b061602488382c8f9e3abf50d77.fbx'),
    ('slashOut',       'Stable Sword Outward Slash-49eb2020bcf240f4aface565f9b19563.fbx'),
    ('slashShield',    'Sword And Shield Slash-1a5d9e612d934138bdd4b5d0c3fb3228.fbx'),
    ('slashGreat2',    'Great Sword Slash 2-586197dbf63d42d7bca90cc9d89153de.fbx'),
    ('deathSword',     'Two Handed Sword Death-f57f9181ee714b02831b420a86ca83d4.fbx'),
    ('deathBack',      'Standing Death Backward 01-2831507a6d56410791a9446fcf94c7f8.fbx'),
    ('sheath',         'Sheathing Sword-a7b5202880154f0a87b3d13ee2aa8667.fbx'),
    # 勝ち名乗りは最初の数秒しか映らない（ポーズは 2.6 秒で止まる）ので短く持つ
    ('victory',        'Victory-abdc8da29be348c483379eab8c1894e4.fbx', 3.0),
    # 2026-12-06 の追加9本（Two Handed Sword Death 2 は転送が途中で切れていて使えない）
    ('idleGreat2',     'Great Sword Idle 2-27c62fffabad45fe8f48f17b987c2f12.fbx'),
    ('crouchGreat2',   'Great Sword Crouching 2-1e8db4508ed946a4b4df099b32ab3b6b.fbx'),
    ('crouchShield',   'Sword And Shield Crouch Idle-73eef2752bff4d54b3d388a18c2c85e2.fbx'),
    ('slashGreat3',    'Great Sword Slash 3-c103f7ad810443c3b73bb22ac4dde3fe.fbx'),
    ('impact',         'Great Sword Impact-d67c16f9aa1b4d49b5ce8cf421da63aa.fbx'),
    ('deathShield2',   'Sword And Shield Death 2-c85fc679dfb54862bc85677f4df3aba0.fbx'),
]

EXTRA = [
    # 一閃には 0.32 秒の切り口に間に合う山場が要る。Two Hand Sword Combo は
    # 振りかぶりが長く（0.4 秒まで胴が動かない）、本編では Slash 3 を使う。
    # 比較用に clip-lab.html からだけ読める形で残す。
    ('slashCombo',    'Two Hand Sword Combo-7aef2c5cdb2f4e9796cb2d26e417301f.fbx'),
    ('slashGreat',    'Great Sword Slash-4cbc5f54d269420caeba3ada270f82b9.fbx'),
    ('crouch',        'Great Sword Crouching-7264d8c04d4d4cf9a870a5cbb9da8331.fbx'),
    ('deathKneel',    'Sword And Shield Death-d83306329d7c44568d265f73a334ebcb.fbx'),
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
    src = None
    if '--src' in sys.argv:
        src = sys.argv[sys.argv.index('--src') + 1]
    all_takes = '--all' in sys.argv
    wanted = CLIPS + (EXTRA if all_takes else [])
    bundle = {}
    for entry in wanted:
        name, fname = entry[0], entry[1]
        max_sec = entry[2] if len(entry) > 2 else None
        path = os.path.join(src, fname) if src else resolve(fname)
        if not os.path.exists(path):
            print('!! missing', path)
            continue
        if not complete(path):
            print('!! truncated upload, skipped:', fname)
            continue
        clip = convert(path, name, max_seconds=max_sec)
        bundle[name] = clip
        print('%-16s %3d frames %5.2fs %5.1f KB' % (
            name, clip['frames'], clip['duration'], len(json.dumps(clip)) / 1024))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump(bundle, f, separators=(',', ':'))
    print('wrote', OUT, round(os.path.getsize(OUT) / 1024, 1), 'KB')


if __name__ == '__main__':
    main()
