# Draws the app icons ("morning muggulu": a green dot for you and a pink dot for your partner,
# one rice-flour loop around both, on swept-earth ground with a ring of pulli dots) as PNGs into icons/.
# Run from the repo root: python scripts/make-icons.py   (standard library only)
import math, os, struct, zlib

EARTH = (19, 17, 14)
RICE = (241, 236, 226)
ME = (56, 191, 120)
PT = (238, 106, 160)


def rounded(x, y, x0, y0, x1, y1, r):
    if not (x0 <= x < x1 and y0 <= y < y1):
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def draw(size, scale, corner):
    """scale: share of the canvas the motif spans (smaller for the maskable safe zone)."""
    ss = 4  # supersampling for smooth edges
    n = size * ss
    c = n / 2
    span = n * scale
    dot_r = span * 0.16
    off = span * 0.17
    loop_r = span * 0.39
    loop_w = span * 0.028
    pulli_r = span * 0.028
    pulli = [(c + loop_r * 1.18 * math.cos(a), c + loop_r * 1.18 * math.sin(a)) for a in [i * math.pi / 4 for i in range(8)]]
    rad = n * corner

    def colour(x, y):
        if corner and not rounded(x, y, 0, 0, n, n, rad):
            return None
        d = math.hypot(x - c, y - c)
        if (x - (c - off)) ** 2 + (y - c) ** 2 <= dot_r ** 2:
            return ME
        if (x - (c + off)) ** 2 + (y - c) ** 2 <= dot_r ** 2:
            return PT
        if abs(d - loop_r) <= loop_w / 2:
            return RICE
        for px, py in pulli:
            if (x - px) ** 2 + (y - py) ** 2 <= pulli_r ** 2:
                return tuple(round(e * 0.55 + g * 0.45) for e, g in zip(RICE, EARTH))
        return EARTH

    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            acc = [0, 0, 0]
            hits = 0
            for sy in range(ss):
                for sx in range(ss):
                    col = colour(px * ss + sx + 0.5, py * ss + sy + 0.5)
                    if col is None:
                        continue
                    hits += 1
                    acc[0] += col[0]; acc[1] += col[1]; acc[2] += col[2]
            if hits:
                row += bytes([round(acc[0] / hits), round(acc[1] / hits), round(acc[2] / hits), round(255 * hits / (ss * ss))])
            else:
                row += bytes([0, 0, 0, 0])
        rows.append(bytes(row))
    raw = b''.join(rows)

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)

    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


os.makedirs('icons', exist_ok=True)
jobs = {
    'icon-192.png': (192, 0.78, 0.22),
    'icon-512.png': (512, 0.78, 0.22),
    'maskable-512.png': (512, 0.6, 0),      # full-bleed; motif inside the 80% safe zone
    'apple-touch-icon.png': (180, 0.74, 0),  # iOS rounds the corners itself
}
for name, args in jobs.items():
    with open(os.path.join('icons', name), 'wb') as f:
        f.write(draw(*args))
    print('wrote icons/' + name)
