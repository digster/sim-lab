"""PNG read/write and box-filter shrinking for the harnesses (numpy + zlib)."""
import struct, zlib
import numpy as np

def decode(data):
    pos, idat = 8, b""
    while pos < len(data):
        n, = struct.unpack(">I", data[pos:pos+4]); kind = data[pos+4:pos+8]; body = data[pos+8:pos+8+n]
        if kind == b"IHDR": w, h, bd, ct = struct.unpack(">IIBB", body[:10])
        if kind == b"IDAT": idat += body
        pos += 12 + n
    ch = {6: 4, 2: 3, 0: 1}[ct]; raw = np.frombuffer(zlib.decompress(idat), np.uint8); stride = w * ch
    rows = raw.reshape(h, stride + 1); out = np.zeros((h, stride), np.int32); prev = np.zeros(stride, np.int32)
    for y in range(h):
        f = rows[y, 0]; line = rows[y, 1:].astype(np.int32)
        if f == 0: cur = line
        elif f == 2: cur = (line + prev) & 255
        else:
            cur = np.zeros(stride, np.int32)
            for x in range(stride):
                a = cur[x-ch] if x >= ch else 0; b = prev[x]; c = prev[x-ch] if x >= ch else 0
                if f == 1: v = line[x] + a
                elif f == 3: v = line[x] + (a + b) // 2
                else:
                    p = a + b - c; pa, pb, pc = abs(p-a), abs(p-b), abs(p-c)
                    v = line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)
                cur[x] = v & 255
        out[y] = cur; prev = cur
    img = out.reshape(h, w, ch).astype(np.uint8)
    if ch == 3: img = np.concatenate([img, np.full((h, w, 1), 255, np.uint8)], 2)
    return img

def encode(img):
    img = np.ascontiguousarray(img.astype(np.uint8)); h, w = img.shape[:2]
    if img.shape[2] == 3: img = np.concatenate([img, np.full((h, w, 1), 255, np.uint8)], 2)
    raw = b"".join(b"\x00" + img[y].tobytes() for y in range(h))
    chunk = lambda k, b: struct.pack(">I", len(b)) + k + b + struct.pack(">I", zlib.crc32(k + b) & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")

def fit(img, width=640, height=400):
    """Area-average into width x height, letterboxed (contain), like the app's thumbnails."""
    h, w = img.shape[:2]; s = min(width / w, height / h)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    ys = (np.arange(nh + 1) * h / nh).astype(int); xs = (np.arange(nw + 1) * w / nw).astype(int)
    f = img.astype(np.float64); out = np.zeros((nh, nw, 4))
    c = f.cumsum(0).cumsum(1); c = np.pad(c, ((1, 0), (1, 0), (0, 0)))
    for i in range(nh):
        y0, y1 = ys[i], max(ys[i + 1], ys[i] + 1)
        tot = c[y1][xs[1:].clip(min=xs[:-1] + 1)] - c[y0][xs[1:].clip(min=xs[:-1] + 1)] - c[y1][xs[:-1]] + c[y0][xs[:-1]]
        out[i] = tot / ((y1 - y0) * (xs[1:].clip(min=xs[:-1] + 1) - xs[:-1]))[:, None]
    canvas = np.zeros((height, width, 4)); canvas[..., 3] = 255
    oy, ox = (height - nh) // 2, (width - nw) // 2
    canvas[oy:oy + nh, ox:ox + nw] = out
    return canvas.round().astype(np.uint8)
