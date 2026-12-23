import zipfile, struct, os, json
from PIL import Image, ImageDraw

REF = "/home/antigravity/lineage163_ref/extracted"
ZIP = "/home/antigravity/lineage163_ref/client163.zip"
OUT = "/home/antigravity/lineage163_app/public/maps"
PREV = "/home/antigravity/lineage163_ref/preview"
os.makedirs(OUT, exist_ok=True)
os.makedirs(PREV, exist_ok=True)

z = zipfile.ZipFile(ZIP)
tid_raw = open(f"{REF}/Tile.idx", "rb").read()
tcnt = struct.unpack_from("<I", tid_raw, 0)[0]
til_idx = {}
for i in range(tcnt):
    off, nm, sz = struct.unpack_from("<I20sI", tid_raw, 4 + i * 28)
    til_idx[nm.split(b"\x00", 1)[0].decode("cp949", "replace").lower()] = (off, sz)

def rgb555(v, sh=False):
    if sh and v == 0:
        return (0, 0, 0, 100)
    return (((v >> 10) & 31) * 255 // 31, ((v >> 5) & 31) * 255 // 31, (v & 31) * 255 // 31, 255)

tf = open(f"{REF}/Tile.pak", "rb")
til_cache = {}
blk_cache = {}

def decode_blk(tid, sub):
    k = (tid, sub)
    if k in blk_cache:
        return blk_cache[k]
    if tid not in til_cache:
        nm = f"{tid}.til"
        if nm not in til_idx:
            til_cache[tid] = None
            return None
        o, s = til_idx[nm]
        tf.seek(o)
        d = tf.read(s)
        cnt = struct.unpack_from("<I", d, 0)[0]
        til_cache[tid] = (d, cnt, struct.unpack_from(f"<{cnt + 1}I", d, 4), 8 + cnt * 4)
    if not til_cache[tid]:
        return None
    d, cnt, offs, base = til_cache[tid]
    if sub >= cnt:
        return None
    blk = d[base + offs[sub] : base + offs[sub + 1]]
    if not blk:
        return None
    tc = blk[0]
    if tc & 2:
        if len(blk) < 5:
            return None
        xo, yo, w, h = blk[1], blk[2], blk[3], blk[4]
        if w == 0 or h == 0 or w > 128 or h > 128:
            return None
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        px = im.load()
        p = 5
        for y in range(h):
            if p >= len(blk):
                break
            segs = blk[p]; p += 1; x = 0
            for _ in range(segs):
                if p + 2 > len(blk):
                    break
                sk, c = blk[p], blk[p + 1]; p += 2; x += sk // 2
                for _ in range(c):
                    if p + 2 > len(blk):
                        break
                    v = struct.unpack_from("<H", blk, p)[0]; p += 2
                    if 0 <= x < w:
                        px[x, y] = rgb555(v, True)
                    x += 1
        blk_cache[k] = (im, xo, yo)
    elif len(blk) == 577:
        im = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
        px = im.load()
        p = 1
        for y in range(24):
            w = (y + 1) * 2 if y < 12 else (23 - y) * 2
            x0 = (24 - w) if (tc & 1) == 0 else 0
            for dx in range(w):
                px[x0 + dx, y] = rgb555(struct.unpack_from("<H", blk, p)[0])
                p += 2
        blk_cache[k] = (im, 0, 0)
    else:
        blk_cache[k] = None
    return blk_cache[k]

def iso_xy(sx, sy):
    return 24 * ((sx + 1) // 2 + sy), 12 * (sy - sx // 2)

def load_seg(fn):
    d = z.read(fn)
    s32 = fn.endswith(".s32")
    if s32:
        l1 = struct.unpack_from("<8192I", d, 0)
        l2_cnt = struct.unpack_from("<H", d, 32768)[0]
        p = 32770 + l2_cnt * 6
        attr = struct.unpack_from("<4096I", d, p); p += 16384
        l4_cnt = struct.unpack_from("<I", d, p)[0]; p += 4
        objs = []
        for _ in range(l4_cnt):
            if p + 4 > len(d):
                break
            gi, tc2 = struct.unpack_from("<HH", d, p); p += 4
            for _ in range(tc2):
                if p + 7 > len(d):
                    break
                objs.append((d[p], d[p + 1], d[p + 2], d[p + 3], d[p + 4]))
                p += 7
        return l1, attr, objs, True
    else:
        l1 = struct.unpack_from("<8192H", d, 0)
        l2_cnt = struct.unpack_from("<H", d, 16384)[0]
        p = 16386 + l2_cnt * 4
        attr = struct.unpack_from("<4096H", d, p); p += 8192
        l4_cnt = struct.unpack_from("<I", d, p)[0]; p += 4
        objs = []
        for _ in range(l4_cnt):
            if p + 4 > len(d):
                break
            gi, tc2 = struct.unpack_from("<HH", d, p); p += 4
            for _ in range(tc2):
                if p + 5 > len(d):
                    break
                objs.append((d[p], d[p + 1], d[p + 2], d[p + 3], d[p + 4]))
                p += 5
        return l1, attr, objs, False

# Bake a 40x40 game-coordinate chunk aligned 1:1 with w2s(gx, gy) where:
#   game (gx, gy) -> Lineage segment tile:
#     tx = tx0 + (39 - gy)
#     ty = ty0 + gx
#   Wait verify!
#     d(gx) = d(ty)  => iso_xy moves (+24, +12) -> scaled by 1.25 = (+30, +15) == (TW/2, TH/2)!!
#     d(gy) = -d(tx) => iso_xy moves (-24, +12) -> scaled by 1.25 = (-30, +15) == (-TW/2, TH/2)!!
#   EXACT pixel origin of game tile (0, 0) inside the baked image:
#     origin = iso_xy((tx0 + 39) * 2, ty0)  -> tile top-center pixel offset (x + 24, y + 12)!
MAP_N = 40
def bake_chunk(map_id, seg_fn, tx0, ty0, webp_q=76):
    l1, attr, objs, s32 = load_seg(seg_fn)
    # Render full 64x64 segment cleanly so tall trees/buildings overlapping border stay intact!
    W, H = 3200, 1700
    ox, oy = 40, 860
    c = Image.new("RGBA", (W, H), (14, 18, 24, 255))
    for ty in range(64):
        for tx in range(64):
            for half in (0, 1):
                v = l1[(ty * 64 + tx) * 2 + half]
                res = decode_blk((v >> 8) & (0xFFFF if s32 else 0xFF), v & 0xFF)
                if res:
                    px, py = iso_xy(tx * 2 + half, ty)
                    c.alpha_composite(res[0], (ox + px + res[1], oy + py + res[2]))
    for sx, sy, h, sub, tid in sorted(objs, key=lambda o: (o[1] - o[0] // 2, o[2], o[0])):
        res = decode_blk(tid, sub)
        if not res:
            continue
        px, py = iso_xy(sx, sy)
        fx, fy = ox + px + res[1], oy + py + res[2]
        if 0 <= fx < W - res[0].width and 0 <= fy < H - res[0].height:
            c.alpha_composite(res[0], (fx, fy))

    # Compute exact screen bounds of game square [0..39] x [0..39] in native Lineage px (48x24 tiles):
    # Top corner:    (gx=0,  gy=0)  -> tx = tx0+39, ty = ty0
    # Right corner:  (gx=39, gy=0)  -> tx = tx0+39, ty = ty0+39
    # Left corner:   (gx=0,  gy=39) -> tx = tx0,    ty = ty0
    # Bottom corner: (gx=39, gy=39) -> tx = tx0,    ty = ty0+39
    def g2lin(gx, gy):
        tx = tx0 + (MAP_N - 1 - gy)
        ty = ty0 + gx
        px, py = iso_xy(tx * 2, ty)
        # Note: tile diamond center in native px is (ox + px + 24, oy + py + 12)
        return ox + px + 24, oy + py + 12

    tlx, tly = g2lin(0, 0)
    rx, ry = g2lin(MAP_N - 1, 0)
    lx, ly = g2lin(0, MAP_N - 1)
    bx, by = g2lin(MAP_N - 1, MAP_N - 1)

    pad_x, pad_top, pad_bot = 80, 140, 60
    x0 = max(0, int(lx - pad_x))
    x1 = min(W, int(rx + pad_x))
    y0 = max(0, int(tly - pad_top))
    y1 = min(H, int(by + pad_bot))

    crop = c.crop((x0, y0, x1, y1)).convert("RGB")
    out_webp = f"{OUT}/{map_id}.webp"
    if not os.path.exists(out_webp):
        crop.save(out_webp, format="WEBP", quality=webp_q, method=5)
    kb = os.path.getsize(out_webp) // 1024

    # Origin of game (0, 0) tile center inside the cropped image!
    orig_x = tlx - x0
    orig_y = tly - y0

    # Extract exact 40x40 collision bitstring ('1' = blocked bit 0x01, '0' = walkable; preserves SafeZone bit 0x04!)
    rows = []
    blocked = 0
    for gy in range(MAP_N):
        row = []
        for gx in range(MAP_N):
            tx = tx0 + (MAP_N - 1 - gy)
            ty = ty0 + gx
            if 0 <= tx < 64 and 0 <= ty < 64:
                av = attr[ty * 64 + tx]
                is_blk = 1 if (av & 0x01) != 0 else 0
            else:
                is_blk = 1
            blocked += is_blk
            row.append(str(is_blk))
        rows.append("".join(row))

    # Save debug preview with green/red grid marker at game (0,0), (19,20), (39,39)
    dbg = crop.copy()
    dr = ImageDraw.Draw(dbg)
    for gy in range(0, MAP_N, 4):
        for gx in range(0, MAP_N, 4):
            cx, cy = g2lin(gx, gy)
            col = (255, 60, 60) if rows[gy][gx] == "1" else (80, 255, 120)
            dr.ellipse((cx - x0 - 3, cy - y0 - 3, cx - x0 + 3, cy - y0 + 3), fill=col)
    mx, my = g2lin(19, 20)
    dr.ellipse((mx - x0 - 9, my - y0 - 9, mx - x0 + 9, my - y0 + 9), outline=(255, 230, 0), width=3)
    dbg.save(f"{PREV}/baked_{map_id}_dbg.png")

    print(f"{map_id}: {crop.size[0]}x{crop.size[1]} -> {kb} KB webp | orig=({orig_x},{orig_y}) | blocked={blocked}/1600")
    return {
        "url": f"/maps/{map_id}.webp?v=1",
        "w": crop.size[0],
        "h": crop.size[1],
        "ox": orig_x,
        "oy": orig_y,
        "tileW": 48,
        "tileH": 24,
        "n": MAP_N,
        "walls": rows,
    }

meta = {}
MAP_SPECS = [
    # (map_id, seg_path, tx0, ty0, webp_q)
    ("ti_village",   "map/0/7ffa8003.s32",  14, 14, 74),
    ("ti_field",     "map/0/7ffb8003.seg",  12, 12, 72),
    ("ti_d1",        "map/1/7fff8000.s32",  12, 12, 68),
    ("ti_d2",        "map/2/7fff8000.s32",  12, 12, 68),
    ("tunnel",       "map/1/7ffe8000.s32",  12, 12, 68),
    ("gludin",       "map/4/7ffd7fff.s32",  12, 12, 72),
    ("gludio_field", "map/4/7ffe8000.s32",  12, 12, 70),
    ("desert",       "map/4/80008005.s32",  12, 12, 68),
    ("ant_d1",       "map/43/80007fff.s32", 12, 12, 68),
    ("ant_d2",       "map/44/80007fff.s32", 12, 12, 68),
    ("gludio_d1",    "map/7/7fff7fff.s32",  12, 12, 68),
    ("gludio_d2",    "map/8/7fff7fff.s32",  12, 12, 68),
    ("gludio_d3",    "map/9/7fff8000.s32",  12, 12, 68),
    ("gludio_d4",    "map/10/7fff7fff.s32", 12, 12, 68),
    ("gludio_d5",    "map/11/7fff7fff.s32", 12, 12, 68),
    ("gludio_d6",    "map/12/7fff7fff.s32", 12, 12, 68),
    ("gludio_d7",    "map/13/80007fff.s32", 12, 12, 68),
]
ns = set(z.namelist())
for mid, sp, tx0, ty0, q in MAP_SPECS:
    if sp not in ns:
        alt = sp.replace(".s32", ".seg")
        if alt in ns:
            sp = alt
        else:
            print("MISSING SEG:", mid, sp)
            continue
    meta[mid] = bake_chunk(mid, sp, tx0, ty0, webp_q=q)
    meta[mid]["url"] = f"/maps/{mid}.webp?v=2"

js_path = f"{OUT}/maps_meta.js"
with open(js_path, "w", encoding="utf-8") as f:
    f.write("window.L163_MAPS = " + json.dumps(meta, separators=(",", ":")) + ";")
print("SAVED", js_path, os.path.getsize(js_path), "bytes,", len(meta), "maps")
