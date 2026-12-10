# Draws the app icons (two berths: green = me, pink = partner) as PNGs into icons/.
# Run from the repo root: python scripts/make-icons.py   (standard library only)
import os, struct, zlib

PAPER = (247, 249, 246)
NIGHT = (13, 20, 36)
ME = (22, 151, 90)
PT = (216, 56, 122)


def rounded(x, y, x0, y0, x1, y1, r):
    if not (x0 <= x < x1 and y0 <= y < y1):
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def draw(size, bg, scale, corner):
    """scale: share of the canvas the two berths span (smaller for maskable safe zone)."""
    ss = 4  # supersampling for smooth edges
    n = size * ss
    span = n * scale
    gap = span * 0.1
    w = (span - gap) / 2
    h = span * 0.72
    left = (n - span) / 2
    top = (n - h) / 2
    r = w * 0.2
    boxes = [(left, top, left + w, top + h, ME), (left + w + gap, top, left + span, top + h, PT)]
    rad = n * corner
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(ss):
                for sx in range(ss):
                    x, y = px * ss + sx + 0.5, py * ss + sy + 0.5
                    if corner and not rounded(x, y, 0, 0, n, n, rad):
                        continue
                    col = bg
                    for x0, y0, x1, y1, c in boxes:
                        if rounded(x, y, x0, y0, x1, y1, r):
                            col = c
                    acc[0] += col[0]; acc[1] += col[1]; acc[2] += col[2]; acc[3] += 255
            k = ss * ss
            a = acc[3] / k
            if a:
                row += bytes([round(acc[0] / (acc[3] / 255)), round(acc[1] / (acc[3] / 255)), round(acc[2] / (acc[3] / 255)), round(a)])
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
    'icon-192.png': (192, PAPER, 0.62, 0.22),
    'icon-512.png': (512, PAPER, 0.62, 0.22),
    'maskable-512.png': (512, PAPER, 0.5, 0),   # full-bleed; berths inside the 80% safe zone
    'apple-touch-icon.png': (180, PAPER, 0.6, 0),  # iOS rounds the corners itself
}
for name, args in jobs.items():
    with open(os.path.join('icons', name), 'wb') as f:
        f.write(draw(*args))
    print('wrote icons/' + name)
