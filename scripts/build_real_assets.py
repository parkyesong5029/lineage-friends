import struct, os, io, json, base64
from PIL import Image

REF = "/home/antigravity/lineage163_ref/extracted"
OUT = "/home/antigravity/lineage163/real_assets"
os.makedirs(OUT, exist_ok=True)

def read_idx(path):
    with open(path, "rb") as f:
        data = f.read()
    count = struct.unpack_from("<I", data, 0)[0]
    out = {}
    for i in range(count):
        off, raw_name, sz = struct.unpack_from("<I20sI", data, 4 + i * 28)
        name = raw_name.split(b"\x00", 1)[0].decode("cp949", errors="replace")
        out[name.lower()] = (off, sz)
    return out

def rgb555(v, mask=None):
    if mask is not None and v == mask:
        return (0, 0, 0, 0)
    return (
        ((v >> 10) & 0x1F) * 255 // 31,
        ((v >> 5) & 0x1F) * 255 // 31,
        (v & 0x1F) * 255 // 31,
        255,
    )

def decode_img(data, keep_mask=True):
    w, h, fl, msk = struct.unpack_from("<HHHH", data, 0)
    if 8 + w * h * 2 != len(data):
        return None
    im = Image.new("RGBA", (w, h))
    px = im.load()
    use_m = msk if (keep_mask and (fl & 1)) else None
    pos = 8
    for y in range(h):
        for x in range(w):
            v = struct.unpack_from("<H", data, pos)[0]
            pos += 2
            px[x, y] = rgb555(v, use_m)
    return im

def decode_tbt(data):
    xoff, yoff, w, h = struct.unpack_from("<BBBB", data, 0)
    if w == 0 or h == 0:
        return None
    im = Image.new("RGBA", (max(1, xoff + w), max(1, yoff + h)), (0, 0, 0, 0))
    px = im.load()
    pos = 4
    for y in range(h):
        if pos >= len(data): break
        segs = data[pos]; pos += 1; x = 0
        for _ in range(segs):
            if pos + 2 > len(data): break
            skip = data[pos]; cnt = data[pos + 1]; pos += 2
            x += skip // 2
            for _ in range(cnt):
                if pos + 2 > len(data): break
                v = struct.unpack_from("<H", data, pos)[0]; pos += 2
                if 0 <= x + xoff < im.width and 0 <= y + yoff < im.height:
                    px[x + xoff, y + yoff] = rgb555(v)
                x += 1
    return im

def decode_spr(data, frame_idx=0):
    pos = 0
    fc = data[pos]; pos += 1
    if fc == 0 or fc == 255:
        return None
    frames = []
    for _ in range(fc):
        if pos + 14 > len(data): return None
        x1, y1, x2, y2 = struct.unpack_from("<hhhh", data, pos); pos += 8
        pos += 4
        bc = struct.unpack_from("<H", data, pos)[0]; pos += 2
        if pos + bc * 5 > len(data): return None
        blocks = [struct.unpack_from("<bbBH", data, pos + i * 5) for i in range(bc)]
        pos += bc * 5
        frames.append((x1, y1, x2, y2, blocks))
    if pos + 4 > len(data): return None
    tb = struct.unpack_from("<I", data, pos)[0]; pos += 4
    if tb == 0 or tb > 20000 or pos + tb * 4 + 4 > len(data): return None
    offs = struct.unpack_from(f"<{tb}I", data, pos); pos += tb * 4
    pos += 4
    base = pos
    x1, y1, x2, y2, blocks = frames[min(frame_idx, fc - 1)]
    pts = []
    for bx, by, fl, bidx in blocks:
        if bidx >= tb: continue
        bo = base + offs[bidx]
        if bo + 4 > len(data): continue
        sx, sy, bw, bh = struct.unpack_from("<BBBB", data, bo)
        p2 = bo + 4
        a = (bx + 1) // 2
        b = bx // 2
        ox = 24 * (a + by) + sx
        oy = 12 * (by - b) + sy
        for ry in range(bh):
            if p2 >= len(data): break
            segs = data[p2]; p2 += 1; rx = 0
            for _ in range(segs):
                if p2 + 2 > len(data): break
                skip = data[p2]; cnt = data[p2 + 1]; p2 += 2
                rx += skip // 2
                for _ in range(cnt):
                    if p2 + 2 > len(data): break
                    v = struct.unpack_from("<H", data, p2)[0]; p2 += 2
                    pts.append((ox + rx, oy + ry, v))
                    rx += 1
    if not pts:
        return None
    mnx = min(p[0] for p in pts); mxx = max(p[0] for p in pts)
    mny = min(p[1] for p in pts); mxy = max(p[1] for p in pts)
    im = Image.new("RGBA", (mxx - mnx + 1, mxy - mny + 1), (0, 0, 0, 0))
    px = im.load()
    for x, y, v in pts:
        px[x - mnx, y - mny] = rgb555(v)
    im.info["anchor"] = (24 - mnx, 16 - mny)
    return im

def decode_til_block(blk):
    if len(blk) != 577: return None
    im = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
    px = im.load(); pos = 1
    for y in range(24):
        w = (y + 1) * 2 if y < 12 else (23 - y) * 2
        x0 = (24 - w) // 2
        for dx in range(w):
            v = struct.unpack_from("<H", blk, pos)[0]; pos += 2
            px[x0 + dx, y] = rgb555(v)
    return im

def to_b64_png(im, quantize_colors=None, opt=True):
    buf = io.BytesIO()
    if quantize_colors:
        q = im.quantize(colors=quantize_colors, method=Image.Quantize.FASTOCTREE, dither=0)
        q.save(buf, format="PNG", optimize=opt)
    else:
        im.save(buf, format="PNG", optimize=opt)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii"), len(buf.getvalue())

spr_idx = read_idx(f"{REF}/Sprite.idx")
til_idx = read_idx(f"{REF}/Tile.idx")

with open(f"{REF}/Sprite.pak", "rb") as sf, open(f"{REF}/Tile.pak", "rb") as tf:
    # 1. REAL 1.63 UI SKINS
    ui_out = {}
    for key, fname, qcols in [
        ("hudClassic", "387.img", 128),
        ("hudElf",     "388.img", 128),
        ("hudKnight",  "389.img", 128),
    ]:
        off, sz = spr_idx[fname]
        sf.seek(off)
        im = decode_img(sf.read(sz), keep_mask=True)
        b64, nbytes = to_b64_png(im, quantize_colors=qcols)
        ui_out[key] = {"url": b64, "w": im.width, "h": im.height}
        print(f"UI {key}: {im.width}x{im.height} -> {nbytes//1024} KB")

    # Classic mottled stone window texture from 18.img (crop interior cleanly!)
    off, sz = spr_idx["18.img"]
    sf.seek(off)
    w18 = decode_img(sf.read(sz), keep_mask=False)
    stone = w18.crop((14, 24, 142, 152))
    b64, nbytes = to_b64_png(stone, quantize_colors=64)
    ui_out["stone"] = {"url": b64, "w": stone.width, "h": stone.height}
    print(f"UI stone: {stone.width}x{stone.height} -> {nbytes//1024} KB")

    # 2. REAL 1.63 ITEM & SPELL ICONS (.tbt -> packed atlas)
    # Verified visually from tbt_0_159.png, tbt_160_319.png, tbt_320_479.png, tbt_480_639.png!
    ICON_MAP = {
        # Consumables
        "pot_red": 80, "pot_orange": 78, "pot_clear": 81, "pot_blue": 75,
        "pot_green": 77, "pot_brave": 79, "food_meat": 124, "whetstone": 121,
        "lantern": 140, "boat_ticket": 138,
        # Scrolls (original 1.63 icon 91 restored for weapon/armor enchant scrolls!)
        "scr_tel": 464, "scr_ret": 479, "scr_morph": 473,
        "scr_dai": 91, "scr_bdai": 91, "scr_cdai": 91,
        "scr_zel": 91, "scr_bzel": 91, "scr_czel": 91,
        "scr_td1": 464, "scr_td2": 464,
        "scr_ad1": 464, "scr_ad2": 464, "scr_ad3": 464, "scr_ad4": 464,
        "scr_gd1": 464, "scr_gd2": 464, "scr_gd3": 464, "scr_gd4": 464, "scr_gd5": 464, "scr_gd6": 464, "scr_gd7": 464,
        # Spellbooks (real 1.63 colored spellbooks!)
        "bk_shield": 248, "bk_enwep": 249, "bk_gheal": 250, "bk_haste": 251,
        "bk_erupt": 253, "bk_turn": 254, "bk_fheal": 255, "bk_meteor": 257,
        # Weapons (verified matches!)
        "wp_longsword": 106, "wp_rapier": 103, "wp_damascus": 21, "wp_katana": 58,
        "wp_2hand": 66, "wp_ssang": 105, "wp_dk_flame": 438,
        "wp_elven_bow": 18, "wp_crossbow": 279, "wp_moonbow": 283,
        "wp_mana_staff": 117, "wp_power_stf": 116, "wp_bapho_stf": 294,
        # Armors (verified matches — fixed helm/armor/cloak/boots/gloves!)
        "ar_tshirt": 94, "ar_helm_kn": 55, "ar_helm_mr": 166, "ar_helm_dk": 507,
        "ar_arm_scale": 26, "ar_arm_bronze": 459, "ar_arm_elven": 89, "ar_arm_bapho": 541, "ar_arm_dk": 539,
        "ar_clk_prot": 27, "ar_clk_mr": 28, "ar_clk_inv": 272,
        "ar_shd_elven": 114, "ar_shd_refl": 508,
        "ar_glv_pow": 327, "ar_bts_steel": 509, "ar_bts_dk": 435, "ar_rng_morph": 87,
        # Special
        "adena": 5,
        # Spells (real 1.63 spell parchment icons!)
        "sp_heal": 185, "sp_light": 186, "sp_shield": 187, "sp_ebolt": 188,
        "sp_enwep": 193, "sp_gheal": 196, "sp_haste": 203, "sp_erupt": 214,
        "sp_turn": 210, "sp_fheal": 225, "sp_meteor": 228, "sp_shock": 216,
        "sp_triple": 217, "sp_aura": 221,
    }
    uniq_tbts = sorted(set(ICON_MAP.values()))
    tbt_coords = {}
    cols = 12
    cell = 32
    rows = (len(uniq_tbts) + cols - 1) // cols
    icon_atlas = Image.new("RGBA", (cols * cell, rows * cell), (0, 0, 0, 0))
    for i, tid in enumerate(uniq_tbts):
        k = f"{tid}.tbt"
        if k not in spr_idx:
            print("MISSING TBT:", k); continue
        off, sz = spr_idx[k]
        sf.seek(off)
        im = decode_tbt(sf.read(sz))
        if not im:
            print("FAIL TBT:", k); continue
        im.thumbnail((30, 30), Image.NEAREST)
        cx = (i % cols) * cell; cy = (i // cols) * cell
        icon_atlas.alpha_composite(im, (cx + (cell - im.width) // 2, cy + (cell - im.height) // 2))
        tbt_coords[tid] = [cx, cy, cell, cell]
    icon_b64, icon_kb = to_b64_png(icon_atlas, quantize_colors=256)
    icon_atlas.save(f"{OUT}/icons_atlas.png")
    print(f"Icons atlas: {icon_atlas.size} ({len(uniq_tbts)} icons) -> {icon_kb//1024} KB")

    # 3. REAL 1.63 ISOMETRIC TILES (Tile.pak -> 60x30 crisp diamond atlas)
    # Using exact visually verified Tile IDs from til_catalog.png
    TILE_MAP = {
        "grassA": (54, 1), "grassB": (55, 1),
        "plazaA": (15, 1), "plazaB": (50, 1),
        "dirt":   (13, 1),
        "wood":   (3, 1),
        "dungA":  (10, 1), "dungB": (30, 1),
        "tunnel": (49, 1),
        "water":  (34, 1),
    }
    def get_clean_tile(tid, pref_idx=1):
        nm = f"{tid}.til"
        if nm not in til_idx: return None
        o, s = til_idx[nm]; tf.seek(o); d = tf.read(s)
        cnt = struct.unpack_from("<I", d, 0)[0]
        offs = struct.unpack_from(f"<{cnt}I", d, 4)
        base = 4 + cnt * 4
        # Pick 577-byte bright diamond tile
        candidates = []
        for i in range(cnt - 1):
            b = d[base + offs[i]: base + offs[i+1]]
            if len(b) == 577:
                im = decode_til_block(b)
                if im:
                    pts = [p for p in im.get_flattened_data() if p[3] > 0]
                    avg = sum((p[0]+p[1]+p[2]) for p in pts) / (len(pts)*3)
                    if avg > 24:
                        candidates.append(im)
        if not candidates: return None
        return candidates[min(pref_idx, len(candidates) - 1)]

    tile_atlas = Image.new("RGBA", (len(TILE_MAP) * 60, 30), (0, 0, 0, 0))
    tile_coords = {}
    for i, (tname, (tid, pi)) in enumerate(TILE_MAP.items()):
        im = get_clean_tile(tid, pi)
        if not im:
            print("MISSING TILE:", tname, tid); continue
        # Clip to exact clean diamond to remove 1px engine marker at top/bottom tip
        im_c = im.crop((1, 1, 23, 23)).resize((60, 30), Image.NEAREST)
        dpx = im_c.load()
        for yy in range(30):
            hw = (yy + 0.5) * 2 if yy < 15 else (29.5 - yy) * 2
            xlo = int(round(30 - hw)); xhi = int(round(30 + hw))
            for xx in range(60):
                if xx < xlo or xx >= xhi:
                    dpx[xx, yy] = (0, 0, 0, 0)
        tile_atlas.alpha_composite(im_c, (i * 60, 0))
        tile_coords[tname] = [i * 60, 0, 60, 30]
    tile_b64, tile_kb = to_b64_png(tile_atlas, quantize_colors=256)
    tile_atlas.save(f"{OUT}/tiles_atlas.png")
    print(f"Tiles atlas: {tile_atlas.size} -> {tile_kb//1024} KB")

    # 4. REAL 1.63 CHARACTER, MONSTER, NPC, PROP & FX SPRITES (.spr -> packed atlas!)
    # From spr_dirs_0.png, Lineage 1.63 walk direction index (sub 0..7):
    #   0=NW? Wait look carefully at spr_dirs_0.png:
    #   sub 0: SW-back? (facing SW/left-up -> wait: facing up-left=NW, cape on left)
    #   sub 1: N (straight back, facing UP)
    #   sub 2: NE (facing up-right)
    #   sub 3: E (facing right)
    #   sub 4: SE (facing down-right)
    #   sub 5: S (facing straight down/front)
    #   sub 6: SW (facing down-left)
    #   sub 7: W (facing left)
    # Our game dir8 is: 0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW!
    # So Lineage sub = (dir8 + 1) % 8 !!
    SPR_8DIR = {
        "prince":      0,
        "knight":      61,
        "elf":         138,
        "wizard":      734,
        "orc":         56,
        "dwarf":       54,
        "lycan":       1110,
        "blackknight": 110,
        "skeleton":    30,
        "ghoul":       52,
        "spartoi":     145,
        "skelboss":    1106,
        "ungoliant":   95,
        "bugbear":     152,
        "kingbugbear": 894,
        "crabman":     1610,
        "cerberus":    951,
        "necro":       183,
        "scorpion":    1047,
        "basilisk":    1041,
        "cockatrice":  1052,
        "ogre":        1020,
        "ant":         1037,
        "ant_soldier": 1039,
        "ant_queen":   1390,
        "goblin":      1022,
        "kobold":      1059,
        "gnoll":       1477,
        "orc_zombie":  1121,
        "hobgoblin":   1206,
        "skel_axe":    1104,
        "imp":         1152,
        "caspa":       173,
        "kurtz":       111,
    }
    SPR_STATIC = {
        "scarecrow": ("114-0.spr", 0),
        "npc_shop":  ("98-5.spr", 0),
        "npc_ware":  ("259-5.spr", 0),
        "npc_inn":   ("1286-5.spr", 0),
        "npc_ferry": ("1282-5.spr", 0),
        "npc_guard": ("51-5.spr", 0),
        "ferry_ship":("104-0.spr", 0),
        "stall_shop":("106-0.spr", 0),
        "tree":      ("847-0.spr", 0),
        "portal":    ("2245-0.spr", 0),
        "fx_heal":   ("192-0.spr", 0),
        "fx_erupt":  ("245-0.spr", 0),
        "fx_bolt":   ("10-0.spr", 0),
        "fx_turn":   ("198-0.spr", 0),
    }

    # Pack frames tightly using shelf-packing!
    items = []  # (key, Image)
    def get_spr_fc(name):
        k = name.lower()
        if k not in spr_idx: return 0
        sf.seek(spr_idx[k][0])
        b = sf.read(1)
        return b[0] if b else 0

    def load_spr_im(name, fidx=0, max_dim=72):
        k = name.lower()
        if k not in spr_idx: return None
        o, s = spr_idx[k]
        if s > 2_000_000: return None
        sf.seek(o)
        im = decode_spr(sf.read(s), fidx)
        if not im: return None
        ax, ay = im.info.get("anchor", (im.width // 2, im.height - 4))
        ow, oh = im.width, im.height
        if max(ow, oh) > max_dim:
            im.thumbnail((max_dim, max_dim), Image.NEAREST)
            ax = round(ax * im.width / ow)
            ay = round(ay * im.height / oh)
        im.info["anchor"] = (ax, ay)
        return im

    # Verified visually from mob_actions_sheet.png:
    # name -> (sid, walk_base, atk_base, die_base, die_is_single)
    MONSTER_ANIMS = {
        "orc":         (56,   0,  8, 24, False),
        "dwarf":       (54,   0,  8, 24, False),
        "lycan":       (1110, 0,  8, 40, False),
        "blackknight": (110,  0,  8, 24, False),
        "skeleton":    (30,   0,  8, 24, False),
        "ghoul":       (52,   0,  8, 24, False),
        "spartoi":     (145,  0,  8, 24, False),
        "skelboss":    (1106, 0,  8, 40, False),
        "ungoliant":   (95,   0,  8, 24, False),
        "bugbear":     (152,  0,  8, 48, False),
        "kingbugbear": (894,  0,  8, 40, False),
        "crabman":     (1610, 0, 16, 40, False),
        "cerberus":    (951,  0,  8, 40, False),
        "necro":       (183,  0,  8, 32, True),
        "scorpion":    (1047, 0, 16, 40, False),
        "basilisk":    (1041, 0,  8, 40, False),
        "cockatrice":  (1052, 0,  8, 40, False),
        "ogre":        (1020, 0,  8, 40, False),
        "ant":         (1037, 0,  8, 32, False),
        "ant_soldier": (1039, 0,  8, 32, False),
        "ant_queen":   (1390, 0,  8, 32, False),
        "goblin":      (1022, 0,  8, 40, False),
        "kobold":      (1059, 0,  8, 32, False),
        "gnoll":       (1477, 0,  8, 40, False),
        "orc_zombie":  (1121, 0,  8, 32, False),
        "hobgoblin":   (1206, 0,  8, 40, False),
        "skel_axe":    (1104, 0,  8, 40, False),
        "imp":         (1152, 0,  8, 32, False),
        "caspa":       (173,  0,  8, 32, True),
        "kurtz":       (111,  0,  8, 24, False),
    }

    def center_walk_x(im):
        # Lineage walk frames advance across one tile horizontally;
        # center X so smooth movement glides in place, keep Y anchor for grounded feet.
        _, ay = im.info.get("anchor", (im.width // 2, im.height - 6))
        im.info["anchor"] = (im.width // 2, ay)
        return im

    for name, sid in SPR_8DIR.items():
        md = 82 if name in ("kingbugbear", "bugbear", "necro", "blackknight", "ungoliant", "ant_queen", "kurtz", "caspa", "ogre", "basilisk", "scorpion") else 60
        for sub in range(8):
            im = load_spr_im(f"{sid}-{sub}.spr", 0, md)
            if not im:
                im = load_spr_im(f"{sid}-0.spr", 0, md)
            if im:
                items.append((f"{name}_{sub}", center_walk_x(im) if name in MONSTER_ANIMS else im))
                if name in ("prince", "knight", "elf", "wizard"):
                    im2 = load_spr_im(f"{sid}-{sub}.spr", 1, md)
                    if im2:
                        items.append((f"{name}_{sub}_f1", im2))
        if name in MONSTER_ANIMS:
            msid, wbase, abase, dbase, dsingle = MONSTER_ANIMS[name]
            # 2nd walk frame (all 8 dirs)
            for sub in range(8):
                wn = f"{msid}-{wbase + sub}.spr"
                wfc = get_spr_fc(wn)
                if wfc >= 2:
                    wf = wfc // 2
                    imw = load_spr_im(wn, wf, md)
                    if imw:
                        items.append((f"{name}_{sub}_f1", center_walk_x(imw)))
            # 3-frame attack sequence (_a0 windup, _a1 strike, _a2 follow-through) across 8 dirs
            for sub in range(8):
                an = f"{msid}-{abase + sub}.spr"
                afc = get_spr_fc(an)
                if afc > 0:
                    for fi in range(3):
                        src_f = min(afc - 1, int(round(fi * (afc - 1) / 2))) if afc > 1 else 0
                        ima = load_spr_im(an, src_f, min(md + 10, 86))
                        if ima:
                            items.append((f"{name}_{sub}_a{fi}", ima))
            # Fallen death corpse frame (_die0 mid-fall, _die1 resting corpse) — front-facing!
            dn = f"{msid}-{dbase if dsingle else dbase + 4}.spr"
            dfc = get_spr_fc(dn)
            if dfc == 0 and not dsingle:
                dn = f"{msid}-{dbase}.spr"
                dfc = get_spr_fc(dn)
            if dfc > 0:
                mid_f = max(0, dfc // 2 - 1)
                imd0 = load_spr_im(dn, mid_f, md)
                imd1 = load_spr_im(dn, dfc - 1, md)
                if imd0: items.append((f"{name}_die0", center_walk_x(imd0)))
                if imd1: items.append((f"{name}_die1", center_walk_x(imd1)))

    # Real 1.63 Weapon-Equipped Stances with TRUE MULTI-FRAME WALK & ATTACK CYCLES!
    # Format: key -> (spr_id, walk_sub_base, atk_sub_base, atk_max_frames)
    SPR_WEAPON_8DIR = {
        "prince_sword": (0,   192, 168, 4),
        "prince_bow":   (0,    88,  64, 4),
        "knight_sword": (61,   24,  32, 4),
        "knight_bow":   (61,  136, 128, 4),
        "elf_bow":      (138, 144, 152, 4),
        "elf_sword":    (138,  32,  40, 4),
        "wizard_staff": (734, 208, 208, 4),
        "deathknight":  (240,   8,  16, 4),
        "darkelf":      (3151,  0,  16, 4),
        "baphomet":     (53,    8,   0, 4),
    }
    for name, (sid, walk_base, atk_base, n_atk) in SPR_WEAPON_8DIR.items():
        for d in range(8):
            # Walk frames (f0 & f1) — centered X to avoid stride teleporting
            wname = f"{sid}-{walk_base + d}.spr"
            wfc = get_spr_fc(wname)
            im_w0 = load_spr_im(wname, 0, 82)
            if im_w0:
                items.append((f"{name}_{d}", center_walk_x(im_w0)))
            im_w1 = load_spr_im(wname, 2 if wfc >= 3 else 0, 82)
            if im_w1:
                items.append((f"{name}_{d}_f1", center_walk_x(im_w1)))
            # Multi-frame attack/slash/draw/cast sequence (_a0.._a3) — exact foot anchor!
            aname = f"{sid}-{atk_base + d}.spr"
            fc = get_spr_fc(aname)
            if fc > 0:
                for fi in range(n_atk):
                    src_f = min(fc - 1, int(round(fi * (fc - 1) / max(1, n_atk - 1)))) if fc > 1 else 0
                    im_a = load_spr_im(aname, src_f, 92)
                    if im_a:
                        items.append((f"{name}_{d}_a{fi}", im_a))

    # Real 1.63 8-Direction Flying Arrow sprite (66-0..7.spr)
    for d in range(8):
        im_ar = load_spr_im(f"66-{d}.spr", 0, 48)
        if im_ar:
            items.append((f"arrow_{d}", im_ar))

    for name, (fname, fidx) in SPR_STATIC.items():
        md = 156 if name == "ferry_ship" else (112 if name in ("tree", "stall_shop") else 78)
        im = load_spr_im(fname, fidx, md)
        if not im:
            # Try -0.spr fallback
            base = fname.split("-")[0]
            im = load_spr_im(f"{base}-0.spr", 0, md)
        if im:
            items.append((name, im))
        else:
            print("MISSING STATIC SPR:", name, fname)

    # Shelf pack into 2048px wide atlas
    AW = 2048
    items.sort(key=lambda x: x[1].height, reverse=True)
    x = 1; y = 1; row_h = 0
    placed = []
    for k, im in items:
        if x + im.width + 1 > AW:
            x = 1; y += row_h + 1; row_h = 0
        placed.append((k, x, y, im))
        x += im.width + 1
        row_h = max(row_h, im.height)
    AH = y + row_h + 1
    spr_atlas = Image.new("RGBA", (AW, AH), (0, 0, 0, 0))
    spr_coords = {}
    for k, px, py, im in placed:
        spr_atlas.alpha_composite(im, (px, py))
        ax, ay = im.info.get("anchor", (im.width // 2, im.height - 4))
        spr_coords[k] = [px, py, im.width, im.height, ax, ay]
    spr_atlas.save(f"{OUT}/sprites_atlas.png")
    # Save sprites_atlas as crisp WebP (q=88) and compare with PNG-256
    wb = io.BytesIO()
    spr_atlas.save(wb, format="WEBP", quality=88, method=4)
    png_b64, png_kb = to_b64_png(spr_atlas, quantize_colors=256)
    if len(wb.getvalue()) < png_kb * 0.85:
        spr_b64 = "data:image/webp;base64," + base64.b64encode(wb.getvalue()).decode("ascii")
        spr_kb = len(wb.getvalue())
        fmt = "WEBP-q88"
    else:
        spr_b64 = png_b64
        spr_kb = png_kb
        fmt = "PNG-256"
    print(f"Sprites atlas ({fmt}): {spr_atlas.size} ({len(placed)} frames) -> {spr_kb//1024} KB (png={png_kb//1024}KB, webp={len(wb.getvalue())//1024}KB)")

    bundle = {
        "ui": ui_out,
        "icons": {"url": icon_b64, "coords": tbt_coords, "map": ICON_MAP},
        "tiles": {"url": tile_b64, "coords": tile_coords},
        "sprites": {"url": spr_b64, "coords": spr_coords},
    }
    js_path = f"{OUT}/real_assets.js"
    js_txt = "window.L163_ASSETS = " + json.dumps(bundle, separators=(",", ":")) + ";"
    with open(js_path, "w", encoding="utf-8") as outf:
        outf.write(js_txt)
    print(f"\nTOTAL real_assets.js size: {len(js_txt)/1024/1024:.2f} MB")
