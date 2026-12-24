# SPDX-License-Identifier: Apache-2.0
"""
Baku for Dravo Render, the steps round bake.js:

  python pano.py sky  <sky folder> <work folder>                 the skies (Poly Haven's pure skies, CC0), turned so their sun stands where it does
  python pano.py join <sky folder> <work folder> <raw folder> [shot ...]   the eight pictures become <raw folder>/<shot>/<shot>_8k.hdr, which bake.py takes as a photograph
"""
import math
import os
import sys

import cv2
import numpy as np

# the sky of each, where its sun stands (degrees from north, clockwise); gain: the blue hour, when the town's lamps are as bright as the sky
SHOTS = {
    'baku_bulvar': dict(sky='rustig_koppie_puresky', sun=128),
    'baku_icheri': dict(sky='table_mountain_2_puresky', sun=98),
    'baku_buxta': dict(sky='qwantani_late_afternoon_puresky', sun=172),
    'baku_night': dict(sky='qwantani_dusk_2_puresky', sun=282, gain=(0.018, 0.025, 0.043)),
}
W, H, F, TOP = 1152, 1600, 1360, 0.713   # as in bake.js


def sky(folder, s):
    a = cv2.imread(f"{folder}/{s['sky']}.hdr", cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32)
    a = np.nan_to_num(np.maximum(a, 0), posinf=65000) * np.array(s.get('gain', (1, 1, 1)), np.float32)
    h, w = a.shape[:2]
    lum = cv2.GaussianBlur(cv2.resize(a[: h // 2].mean(2), (1024, 256), interpolation=cv2.INTER_AREA), (0, 0), 2)
    u0 = np.unravel_index(np.argmax(lum), lum.shape)[1] / 1024
    b = math.radians(s['sun'])
    u = 0.5 + math.atan2(-math.cos(b), math.sin(b)) / (2 * math.pi)   # x east, z south
    return np.roll(a, int(round((u - u0) * w)), 1)


def half(a, path):
    a = np.concatenate([np.minimum(a, 60000), np.ones((*a.shape[:2], 1), np.float32)], 2)[::-1]
    a.astype(np.float16).tofile(path)


def waves(path, n=1024, size=70.0):
    """The sea's slopes: waves of a light breeze, a tile of 70 m."""
    r = np.random.default_rng(4)
    k = np.fft.fftfreq(n, size / n) * 2 * math.pi
    kx, ky = np.meshgrid(k, k)
    q = np.hypot(kx, ky)
    q[0, 0] = 1
    wind, L = np.array([0.8, 0.6]), 4.2 ** 2 / 9.81
    spec = np.exp(-1 / (q * L) ** 2) / q ** 4 * (0.25 + ((kx * wind[0] + ky * wind[1]) / q) ** 2) * np.exp(-(q * 0.03) ** 2)
    spec[0, 0] = 0
    f = np.fft.ifft2((r.normal(size=(n, n)) + 1j * r.normal(size=(n, n))) * np.sqrt(spec)).real
    gx, gy = np.roll(f, -1, 1) - np.roll(f, 1, 1), np.roll(f, -1, 0) - np.roll(f, 1, 0)
    k = 0.13 / math.sqrt((gx ** 2 + gy ** 2).mean())
    gx, gy = gx * k, gy * k
    m = np.stack([-gx, gy, np.ones_like(gx)], -1)
    m /= np.linalg.norm(m, axis=-1, keepdims=True)
    cv2.imwrite(path, np.clip(m[..., ::-1] * 127.5 + 128, 0, 255).astype(np.uint8))


def join(sky_dir, work, raw, name):
    s = SHOTS[name]
    back = sky(sky_dir, s)
    if back.shape[1] != 8192:
        back = cv2.resize(back, (8192, 4096), interpolation=cv2.INTER_CUBIC)
        back = np.maximum(back, 0)
    # the air's own colour over the horizon, all the way round
    ring = cv2.resize(back[int(4096 * (0.5 - 4 / 180)): int(4096 * (0.5 - 1 / 180))], (720, 1), interpolation=cv2.INTER_AREA)
    cap = np.percentile(ring.mean(2), 80) * 1.6
    ring = np.minimum(ring, cap)
    ring = cv2.GaussianBlur(np.tile(ring, (1, 3, 1)), (0, 0), 25, borderType=cv2.BORDER_REPLICATE)[:, 720:1440]
    ring = cv2.resize(ring, (8192, 1), interpolation=cv2.INTER_CUBIC)
    out = np.zeros_like(back)
    weight = np.zeros((4096, 8192), np.float32)
    v = (np.arange(4096) + 0.5) / 4096
    el = (0.5 - v) * math.pi
    for i in range(8):
        read = lambda k: np.fromfile(f'{work}/{name}_{i}_{k}.bin', np.float16).reshape(H, -1, 4)[:, :W].astype(np.float32)
        light, air = read('light')[..., :3], read('air')
        mid = ((i + 0.5) / 8 - 0.5) * 2 * math.pi
        x0 = i * 1024 - 24
        xs = np.arange(x0, x0 + 1024 + 48)
        az = ((xs + 0.5) / 8192 - 0.5) * 2 * math.pi - mid
        rows = np.where((el < math.atan(TOP) * 0.99) & (el > math.atan(TOP - H / F) * 0.8))[0]
        A, L = np.meshgrid(az, el[rows])
        X = (np.tan(A) * F + W / 2 - 0.5).astype(np.float32)
        tan = np.tan(L) / np.cos(A)
        Y = ((TOP - tan) * F - 0.5).astype(np.float32)
        ok = (Y > 0) & (Y < H - 1) & (X > 0) & (X < W - 1)
        c = cv2.remap(light, X, Y, cv2.INTER_CUBIC)
        a = cv2.remap(air, X, Y, cv2.INTER_LINEAR)
        thin, clear = np.clip(a[..., :1], 0, 1), np.clip(a[..., 1:2], 0, 1)
        col = xs % 8192
        b = back[rows][:, col]
        c = np.where(clear > 0.995, b, np.maximum(c, 0) * thin + ring[:, col] * 0.92 * (1 - thin))
        edge = np.clip(1 - (np.abs(az) - (math.pi / 8 - 24 / 8192 * 2 * math.pi)) / (48 / 8192 * 2 * math.pi), 0, 1)[None, :] * ok
        out[rows[:, None], col[None, :]] += c * edge[..., None]
        weight[rows[:, None], col[None, :]] += edge
    done = weight > 0.02
    out = np.where(done[..., None], out / np.maximum(weight, 0.02)[..., None], back)
    # straight down: what the lowest rows show, smoothed on
    low = int(np.where(done.all(1))[0].max())
    foot = cv2.GaussianBlur(np.tile(cv2.resize(out[low - 40: low], (256, 1), interpolation=cv2.INTER_AREA), (1, 3, 1)), (0, 0), 20)[:, 256:512]
    foot = cv2.resize(foot, (8192, 1), interpolation=cv2.INTER_CUBIC)
    k = np.clip((np.arange(4096) - (low - 160)) / 160, 0, 1)[:, None, None]
    grain = 1 + (cv2.resize(np.random.default_rng(2).random((512, 1024)).astype(np.float32), (8192, 4096)) - 0.5) * 0.25
    out = np.where(np.arange(4096)[:, None, None] > low - 160, out * (1 - k) + foot * grain[..., None] * k, out)
    os.makedirs(f'{raw}/{name}', exist_ok=True)
    cv2.imwrite(f'{raw}/{name}/{name}_8k.hdr', out[..., ::-1].astype(np.float32))
    print(name, 'joined; rows to', low, 'air', np.round(ring.mean((0, 1)), 3))


if sys.argv[1] == 'sky':
    waves(f'{sys.argv[3]}/waves.png')
    for name, s in ((n, SHOTS[n]) for n in sys.argv[4:] or SHOTS):
        a = sky(sys.argv[2], s)
        h, w = a.shape[:2]
        half(a.reshape(1024, h // 1024, 2048, w // 2048, 3).mean((1, 3)), f'{sys.argv[3]}/{name}_env.bin')
        half(cv2.resize(a, (4096, 2048), interpolation=cv2.INTER_AREA) if w > 4096 else a, f'{sys.argv[3]}/{name}_back.bin')
        print(name, w, h)
else:
    for name in sys.argv[5:] or SHOTS:
        join(sys.argv[2], sys.argv[3], sys.argv[4], name)
