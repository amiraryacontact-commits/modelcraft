# SPDX-License-Identifier: Apache-2.0
"""
Real places for Dravo Render: one 360 degree HDR photograph (equirectangular .hdr, 8K) becomes a small folder the app reads
(app/dravo/addons/render/photo.js):

  back.jpg     8192 x 4096   what is seen behind the model; sRGB of radiance / cap
  ground.jpg   4096 x 2048   the photograph's own ground as a reflectance (radiance * pi / irradiance), the rows from the horizon
                             (top) to straight down: laid under the model it looks as in the photograph and takes its shadows
  light.hdr    2048 x 1024   the light of the place with its real sun, for the path tracer and the live view
  thumb.jpg    480 x 300     the tile in the panel

and an entry in places.json: exposure, cap, the sun (direction, irradiance, colour), the ground's mean colour.

  python bake.py <raw folder> <out folder> [id ...]      raw folder: <id>/<id>_8k.hdr
"""
import json
import math
import os
import sys

os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2
import numpy as np

H_CAMERA = 1.65   # the tripod, m
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)

# what each place is: group (the tile it belongs to), the moment of its light, the detail near the model, how bright (1: as measured),
# how far the camera's white is moved to what the place's own light makes white (white: 0 … 1; snow in a blue shade)
PLACES = {
    'meadow_2': dict(group='meadow', moment='morning', near='grass'),
    'spruit_sunrise': dict(group='meadow', moment='golden', near='grass'),
    'lilienstein': dict(group='forest', moment='morning', near='grass'),
    'je_gray_02': dict(group='forest', moment='afternoon', near='grass'),
    'alps_field': dict(group='mountain', moment='morning', near='grass'),
    'champagne_castle_1': dict(group='mountain', moment='golden', near='grass'),
    'spiaggia_di_mondello': dict(group='seaside', moment='afternoon', near='sand'),
    'umhlanga_sunrise': dict(group='seaside', moment='golden', near='sand'),
    'docklands_02': dict(group='urban', moment='afternoon', near='cobble'),
    'suburban_garden': dict(group='garden', moment='noon', near='lawn'),
    # cities at a distance
    'baku_bulvar': dict(group='city', moment='morning', near='lawn', bright=1.35),       # these four are made by devshell/places/baku
    'baku_icheri': dict(group='city', moment='morning', near='lawn'),
    'baku_buxta': dict(group='city', moment='afternoon', near='lawn'),
    'baku_night': dict(group='city', moment='night', near='lawn', bright=0.42),
    'green_point_park': dict(group='city', moment='afternoon', near='lawn'),
    'circus_maximus_2': dict(group='city', moment='afternoon', near='gravel'),
    'reichstag_1': dict(group='city', moment='cloudy', near='lawn'),
    'museumplein': dict(group='city', moment='golden', near='lawn'),
    # winter, rain, mist, night
    'passendorf_snow': dict(group='field', moment='morning', near='snow', bright=1.5),
    'snowy_hillside': dict(group='wood', moment='afternoon', near='snow', bright=0.9),
    'snowy_park_01': dict(group='garden', moment='cloudy', near='snow', bright=0.95, white=0.72),
    'winter_lake_01': dict(group='sea', moment='golden', near='snow', bright=0.85),
    'overcast_soil': dict(group='field', moment='cloudy', near='grass', bright=0.72),
    'misty_farm_road': dict(group='field', moment='cloudy', near='grass', bright=0.85),
    'moonlit_golf': dict(group='garden', moment='night', near='lawn', bright=0.3),
    'dikhololo_night': dict(group='field', moment='dusk', near='grass', bright=0.34),
    'kloppenheim_04': dict(group='field', moment='night', near='grass', bright=0.34),
    'shanghai_bund': dict(group='city', moment='night', near='paving', bright=0.4),
}


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4, where=x > 0, out=np.zeros_like(x)) - 0.055)


def write_jpg(path, rgb01, q):
    img = (srgb(rgb01) * 255 + 0.5).astype(np.uint8)
    cv2.imwrite(path, img[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_PROGRESSIVE, 1, cv2.IMWRITE_JPEG_OPTIMIZE, 1])


def direction(px, py, w, h):
    """Pixel centre -> direction, Y up, as three.js reads an equirectangular picture."""
    t = ((px + 0.5) / w - 0.5) * 2 * math.pi
    p = (py + 0.5) / h * math.pi
    return np.stack([np.sin(p) * np.cos(t), np.cos(p) * np.ones_like(t), np.sin(p) * np.sin(t)], -1)


def bake(src, out, spec):
    img = cv2.imread(src, cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32)
    img = np.nan_to_num(np.maximum(img, 0), posinf=65000)
    h, w = img.shape[:2]
    os.makedirs(out, exist_ok=True)
    # the light: averaged by blocks, so no energy of the sun is lost
    k = w // 2048
    small = img.reshape(h // k, k, w // k, k, 3).mean((1, 3))
    sh, sw = small.shape[:2]
    lum = small @ LUM
    theta = (np.arange(sh) + 0.5) / sh * math.pi
    omega = (2 * math.pi / sw) * (math.pi / sh) * np.sin(theta)[:, None]
    up = np.maximum(np.cos(theta), 0)[:, None]
    irr = (small * (omega * up)[..., None]).sum((0, 1))   # on flat ground, everything
    if spec.get('white'):
        tint = ((irr @ LUM) / irr) ** spec['white']
        img, small, irr = img * tint.astype(np.float32), small * tint.astype(np.float32), irr * tint
        lum = small @ LUM
    # the sun: the brightest spot of the sky, and what stands out of its surroundings within 3 degrees
    sky = lum[: sh // 2]
    y0, x0 = np.unravel_index(np.argmax(cv2.GaussianBlur(sky, (0, 0), 1.2)), sky.shape)
    X, Y = np.meshgrid(np.arange(sw), np.arange(sh))
    D = direction(X.astype(np.float32), Y.astype(np.float32), sw, sh)
    d0 = D[y0, x0]
    ang = np.degrees(np.arccos(np.clip(D @ d0, -1, 1)))
    ring = np.median(small[(ang > 5) & (ang < 8)], 0)
    disc = ang < 3
    extra = np.maximum(small - ring, 0) * (disc * omega)[..., None]
    sun_n = extra.sum((0, 1))
    dirw = (D * (extra @ LUM)[..., None]).sum((0, 1))
    dirw = dirw / max(1e-9, np.linalg.norm(dirw))
    sun_e = float(sun_n @ LUM)
    sky_e = float(irr @ LUM) - sun_e * max(0.0, float(dirw[1]))
    has_sun = sun_e * max(0.02, float(dirw[1])) > 0.12 * sky_e or sun_e > 0.5 * sky_e
    # snow gives back about 0.8 of its light: snow in the photograph brighter than its light allows means the camera could not hold the sun
    if spec['near'] == 'snow' and has_sun:
        seen = small[int(sh * 0.56): int(sh * 0.86)] @ LUM
        need, flat = float(seen.mean()) * math.pi / 0.8, sun_e * float(dirw[1])
        more = min(5.0, max(1.0, 1 + (need - float(irr @ LUM)) / max(1e-6, flat)))
        small = small + np.maximum(small - ring, 0) * disc[..., None] * (more - 1)
        irr, sun_n, sun_e = irr + sun_n * (more - 1) * float(dirw[1]), sun_n * more, sun_e * more
        print('  the sun of the snow: times', round(more, 2))
    # how bright: a sunlit white wall and the view's middle grey both come out right
    band = (theta > math.radians(58)) & (theta < math.radians(105))
    mid = float(np.exp(np.log(lum[band] + 1e-4).mean()))
    wall = (sky_e * 0.5 + (sun_e * 0.75 if has_sun else 0)) / math.pi   # an upright surface turned to the sun
    exposure = math.exp(0.5 * math.log(0.72 / max(1e-6, wall)) + 0.5 * math.log(0.26 / max(1e-6, mid))) * spec.get('bright', 1)
    cap = 3.0 / exposure
    write_jpg(os.path.join(out, 'back.jpg'), img / cap, 89)
    # the ground: its reflectance, seen from the tripod
    low = img[h // 2:]
    alb = low * (math.pi / np.maximum(irr, 1e-6))
    alb = cv2.resize(alb, (4096, 2048), interpolation=cv2.INTER_AREA)
    near = alb[int(2048 * 0.12): int(2048 * 0.72)]
    over = float(np.percentile(near @ LUM, 99.5))
    gain = min(1.0, 0.9 / over)
    write_jpg(os.path.join(out, 'ground.jpg'), alb * gain, 88)
    mean = near.reshape(-1, 3).mean(0) * gain
    cv2.imwrite(os.path.join(out, 'light.hdr'), np.minimum(small, 60000)[..., ::-1])
    # the tile: what lies opposite the sun, as a photograph of it
    tw, th = 480, 300
    yaw = math.atan2(-dirw[2], -dirw[0]) + math.radians(spec.get('look', 24))
    f = 0.5 * tw / math.tan(math.radians(74) / 2)
    u, v = np.meshgrid(np.arange(tw) - tw / 2 + 0.5, th * 0.60 - np.arange(th))
    d = np.stack([math.cos(yaw) * f - math.sin(yaw) * u, v, math.sin(yaw) * f + math.cos(yaw) * u], -1)
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    mx = ((np.arctan2(d[..., 2], d[..., 0]) / (2 * math.pi) + 0.5) * w - 0.5).astype(np.float32)
    my = (np.arccos(np.clip(d[..., 1], -1, 1)) / math.pi * h - 0.5).astype(np.float32)
    big = cv2.GaussianBlur(np.minimum(img, cap), (0, 0), 1.5)
    t = cv2.remap(big, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP) * exposure
    write_jpg(os.path.join(out, 'thumb.jpg'), t / (1 + np.maximum(t - 0.6, 0) * 0.9), 86)
    r = lambda a, n=5: [round(float(x), n) for x in np.atleast_1d(a)]
    entry = {
        'group': spec['group'], 'moment': spec['moment'], 'near': spec['near'], 'height': H_CAMERA, 'exposure': round(exposure, 5), 'cap': round(cap, 5),
        'ground': {'gain': round(gain, 5), 'mean': r(mean), 'irradiance': r(irr)},
        'sun': {'normal': r(sun_n), 'spot': 3} if has_sun else None,
        'bright': r(dirw),
        'altitude': round(math.degrees(math.asin(float(np.clip(dirw[1], -1, 1)))), 1),
    }
    print(os.path.basename(out), json.dumps({k: entry[k] for k in ('exposure', 'cap', 'altitude')}), 'sun E', round(sun_e, 2), 'sky E', round(sky_e, 2), 'ground', entry['ground']['mean'], 'gain', entry['ground']['gain'], flush=True)
    return entry


def main():
    raw, out = sys.argv[1], sys.argv[2]
    ids = sys.argv[3:] or list(PLACES)
    path = os.path.join(out, 'places.json')
    book = json.load(open(path, encoding='utf8')) if os.path.exists(path) else {'about': 'Real places for Dravo Render, made by devshell/places/bake.py from photographs of Poly Haven (polyhaven.com), CC0. The Baku places are drawn by devshell/places/baku from the map of OpenStreetMap (openstreetmap.org/copyright), ODbL, under skies of Poly Haven, CC0.', 'places': {}}
    os.makedirs(out, exist_ok=True)
    for i in ids:
        src = os.path.join(raw, i, f'{i}_8k.hdr')
        if not os.path.exists(src):
            print(i, 'not here')
            continue
        entry = bake(src, os.path.join(out, i), PLACES[i])
        if os.path.exists(path):   # another run may have added to it meanwhile
            book = json.load(open(path, encoding='utf8'))
        book['places'][i] = entry
        book['places'] = {k: book['places'][k] for k in PLACES if k in book['places']}
        with open(path, 'w', encoding='utf8', newline='\n') as f:
            json.dump(book, f, indent=1)


main()
