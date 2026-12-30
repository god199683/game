"""
Patches the original Funcorn Factory v1.1 SWF (funcorn_v1.1.swf) cleanly and reproducibly:
1. Preserves original paid Butter/Sweet helper prices (고급 100k/120k, 초급 50k/60k) untouched.
2. Embeds 5 custom Funitto-style transparent chibi character sprites directly inside the SWF
   (DefineBitsLossless2 + DefineShape + DefineSprite + ExportAssets):
     - spr_freeBt  (무료 버터 도우미 · 견습 고양이)
     - spr_freeSw  (무료 달콤가루 도우미 · 견습 소녀)
     - spr_ordFree (주문·배달 도우미 · 무료 민트)
     - spr_ordBeg  (주문·배달 도우미 · 초급 블루)
     - spr_ordPro  (주문·배달 도우미 · 고급 골드핑크)
3. Injects a clean 3-card character helper panel right inside FUNSHOP's '도우미 구인'
   (x=368, y=360, w=330, h=86 — zero overlap with '고용하기' above or '시작하기' below!).
4. Injects GameStart (Frame 30) live character animation & helper engine:
   - Free Butter / Sweet helpers appear as their apprentice character sprites on the butter/sweet rails
     with below-초급 performance (more frequent naps with floating 'ZzZ', 0 fun, no level limit).
   - Order & Delivery helper character physically walks along the factory floor between the popcorn tray
     and waiting customer counter seats, taking orders and delivering real boxed popcorn!
"""

import struct
import zlib
import os

SRC_ORIG = r"C:\Users\god19\Downloads\펀콘공장_저장가능버전_v1.1.swf"
OUT_SWF = r"F:\game\게임\public\swf\funcorn_v1.1.swf"
SPRITE_DIR = r"F:\game\게임\scripts\helper-sprites"


# ---------- Pure-Python PNG (RGBA 8-bit) Decoder -> SWF DefineBitsLossless2 ----------
def decode_png_rgba(path):
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"Not PNG: {path}"
    pos = 8
    w = h = bit_depth = color_type = 0
    idat = bytearray()
    while pos < len(data):
        clen = struct.unpack_from(">I", data, pos)[0]
        ctype = data[pos + 4 : pos + 8]
        cdata = data[pos + 8 : pos + 8 + clen]
        pos += 12 + clen
        if ctype == b"IHDR":
            w, h, bit_depth, color_type = struct.unpack_from(">IIBB", cdata, 0)
        elif ctype == b"IDAT":
            idat.extend(cdata)
        elif ctype == b"IEND":
            break
    assert bit_depth == 8 and color_type == 6, f"Expected 8-bit RGBA PNG, got {bit_depth}/{color_type}"
    raw = zlib.decompress(bytes(idat))
    bpp = 4
    stride = w * bpp
    recon = bytearray(h * stride)

    def paeth(a, b, c):
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        return b if pb <= pc else c

    src = 0
    for y in range(h):
        ftype = raw[src]
        src += 1
        row_off = y * stride
        prev_off = (y - 1) * stride
        for x in range(stride):
            v = raw[src]
            src += 1
            a = recon[row_off + x - bpp] if x >= bpp else 0
            b = recon[prev_off + x] if y > 0 else 0
            c = recon[prev_off + x - bpp] if (x >= bpp and y > 0) else 0
            if ftype == 0:
                val = v
            elif ftype == 1:
                val = (v + a) & 0xFF
            elif ftype == 2:
                val = (v + b) & 0xFF
            elif ftype == 3:
                val = (v + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                val = (v + paeth(a, b, c)) & 0xFF
            else:
                raise ValueError(f"Unsupported PNG filter {ftype}")
            recon[row_off + x] = val
    return w, h, bytes(recon)


class BitWriter:
    def __init__(self):
        self.bits = []

    def write_ub(self, nbits, val):
        for i in range(nbits - 1, -1, -1):
            self.bits.append((val >> i) & 1)

    def write_sb(self, nbits, val):
        if val < 0:
            val = (1 << nbits) + val
        self.write_ub(nbits, val)

    def align(self):
        while len(self.bits) % 8 != 0:
            self.bits.append(0)

    def to_bytes(self):
        self.align()
        out = bytearray()
        for i in range(0, len(self.bits), 8):
            byte = 0
            for j in range(8):
                byte = (byte << 1) | self.bits[i + j]
            out.append(byte)
        return bytes(out)


def bits_needed_signed(*vals):
    m = max(abs(v) for v in vals) if vals else 0
    if m == 0:
        return 1
    nb = 1
    while (1 << (nb - 1)) <= m:
        nb += 1
    return nb + 1


def encode_rect(xmin, xmax, ymin, ymax):
    nb = bits_needed_signed(xmin, xmax, ymin, ymax)
    bw = BitWriter()
    bw.write_ub(5, nb)
    bw.write_sb(nb, xmin)
    bw.write_sb(nb, xmax)
    bw.write_sb(nb, ymin)
    bw.write_sb(nb, ymax)
    return bw.to_bytes()


def encode_matrix(scale_x=1.0, scale_y=1.0, tx=0, ty=0):
    bw = BitWriter()
    if scale_x != 1.0 or scale_y != 1.0:
        bw.write_ub(1, 1)  # HasScale
        sx = int(round(scale_x * 65536))
        sy = int(round(scale_y * 65536))
        nb = bits_needed_signed(sx, sy)
        bw.write_ub(5, nb)
        bw.write_sb(nb, sx)
        bw.write_sb(nb, sy)
    else:
        bw.write_ub(1, 0)
    bw.write_ub(1, 0)  # HasRotate = 0
    nt = bits_needed_signed(tx, ty)
    bw.write_ub(5, nt)
    bw.write_sb(nt, tx)
    bw.write_sb(nt, ty)
    return bw.to_bytes()


def make_swf_tag(tag_type, payload):
    length = len(payload)
    if length < 0x3F:
        header = struct.pack("<H", (tag_type << 6) | length)
    else:
        header = struct.pack("<HI", (tag_type << 6) | 0x3F, length)
    return header + payload


def build_embedded_sprite_tags(png_path, bmp_id, shape_id, sprite_id):
    """
    Creates SWF tags to embed a transparent PNG as an attachable MovieClip centered horizontally
    with origin at top-left (0,0) and exact size (w x h px, or scaled cleanly via _xscale/_yscale):
      1. Tag 36 (DefineBitsLossless2): 32-bit premultiplied ARGB
      2. Tag 2  (DefineShape): Bitmap-filled rectangle [0..w*20, 0..h*20]
      3. Tag 39 (DefineSprite): 1-frame sprite placing shape_id at depth 1
    """
    w, h, rgba = decode_png_rgba(png_path)
    # Convert RGBA -> SWF premultiplied ARGB
    argb = bytearray(w * h * 4)
    for i in range(0, w * h * 4, 4):
        r, g, b, a = rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]
        if a == 0:
            argb[i] = argb[i + 1] = argb[i + 2] = argb[i + 3] = 0
        elif a == 255:
            argb[i] = 255
            argb[i + 1] = r
            argb[i + 2] = g
            argb[i + 3] = b
        else:
            argb[i] = a
            argb[i + 1] = (r * a + 127) // 255
            argb[i + 2] = (g * a + 127) // 255
            argb[i + 3] = (b * a + 127) // 255

    t36_payload = struct.pack("<HBHH", bmp_id, 5, w, h) + zlib.compress(bytes(argb), 9)

    # Tag 2: DefineShape (bitmap fill 0x41 = clipped smoothed bitmap, matrix scale=20 twips/px!)
    tw, th = w * 20, h * 20
    shape_buf = bytearray()
    shape_buf.extend(struct.pack("<H", shape_id))
    shape_buf.extend(encode_rect(0, tw, 0, th))
    # FillStyleArray: count=1, type=0x41 (clipped bitmap), bmp_id, matrix(scale=20, 20)
    shape_buf.append(1)
    shape_buf.append(0x41)
    shape_buf.extend(struct.pack("<H", bmp_id))
    shape_buf.extend(encode_matrix(20.0, 20.0, 0, 0))
    # LineStyleArray: count=0
    shape_buf.append(0)
    # NumFillBits=1, NumLineBits=0
    bw = BitWriter()
    bw.write_ub(4, 1)
    bw.write_ub(4, 0)
    # StyleChangeRecord: MoveTo(0,0), FillStyle1=1
    bw.write_ub(1, 0)  # TypeFlag=0 (non-edge)
    bw.write_ub(1, 0)  # StateNewStyles
    bw.write_ub(1, 0)  # StateLineStyle
    bw.write_ub(1, 1)  # StateFillStyle1
    bw.write_ub(1, 0)  # StateFillStyle0
    bw.write_ub(1, 1)  # StateMoveTo
    bw.write_ub(5, 1)  # MoveBits=1
    bw.write_sb(1, 0)  # MoveDeltaX=0
    bw.write_sb(1, 0)  # MoveDeltaY=0
    bw.write_ub(1, 1)  # FillStyle1=1

    # 4 StraightEdgeRecords forming rectangle (0,0)->(tw,0)->(tw,th)->(0,th)->(0,0)
    def write_straight(dx, dy):
        bw.write_ub(1, 1)  # Edge
        bw.write_ub(1, 1)  # Straight
        nb = max(2, bits_needed_signed(dx, dy))
        bw.write_ub(4, nb - 2)
        bw.write_ub(1, 0)  # not general
        if dy == 0:
            bw.write_ub(1, 0)  # horizontal
            bw.write_sb(nb, dx)
        else:
            bw.write_ub(1, 1)  # vertical
            bw.write_sb(nb, dy)

    write_straight(tw, 0)
    write_straight(0, th)
    write_straight(-tw, 0)
    write_straight(0, -th)
    # EndShapeRecord (6 zero bits)
    bw.write_ub(6, 0)
    shape_buf.extend(bw.to_bytes())

    # Tag 39: DefineSprite (sprite_id, frameCount=1, PlaceObject2 shape_id at depth 1, ShowFrame, End)
    place_payload = struct.pack("<BHH", 0x02, 1, shape_id)  # HasCharacter only (identity matrix)
    sprite_payload = (
        struct.pack("<HH", sprite_id, 1)
        + make_swf_tag(26, place_payload)
        + make_swf_tag(1, b"")
        + make_swf_tag(0, b"")
    )
    return [
        [36, bytearray(t36_payload)],
        [2, bytearray(shape_buf)],
        [39, bytearray(sprite_payload)],
    ]


# ---------- Minimal, exact AS2 Bytecode Assembler ----------
class AS2Builder:
    def __init__(self):
        self.code = bytearray()
        self.labels = {}
        self.fixups = []

    def label(self, name):
        self.labels[name] = len(self.code)

    def op(self, opcode, payload=b""):
        self.code.append(opcode)
        if opcode >= 0x80:
            self.code.extend(struct.pack("<H", len(payload)))
            self.code.extend(payload)

    def push_str(self, s):
        self.op(0x96, b"\x00" + s.encode("utf-8") + b"\x00")

    def push_int(self, n):
        self.op(0x96, b"\x07" + struct.pack("<i", n))

    def push_bool(self, v):
        self.op(0x96, b"\x05" + (b"\x01" if v else b"\x00"))

    def get_var(self, name):
        self.push_str(name)
        self.op(0x1C)

    def get_member(self, name):
        self.push_str(name)
        self.op(0x4E)

    def set_member(self):
        self.op(0x4F)

    def call_method(self, method_name, argc):
        self.push_str(method_name)
        self.op(0x52)

    def call_func(self, func_name, argc):
        self.push_str(func_name)
        self.op(0x3D)

    def new_obj(self, class_name, argc):
        self.push_str(class_name)
        self.op(0x40)

    def jump(self, lbl):
        self.code.append(0x99)
        self.code.extend(struct.pack("<H", 2))
        pos = len(self.code)
        self.code.extend(b"\x00\x00")
        self.fixups.append((pos, len(self.code), lbl))

    def jump_if(self, lbl):
        self.code.append(0x9D)
        self.code.extend(struct.pack("<H", 2))
        pos = len(self.code)
        self.code.extend(b"\x00\x00")
        self.fixups.append((pos, len(self.code), lbl))

    def jump_if_not(self, lbl):
        self.op(0x12)
        self.jump_if(lbl)

    def def_func_anon(self, body_bytes):
        header = b"\x00" + struct.pack("<HH", 0, len(body_bytes))
        self.op(0x9B, header)
        self.code.extend(body_bytes)

    def finish(self, with_end=True):
        if with_end:
            self.code.append(0x00)
        for pos, base, lbl in self.fixups:
            rel = self.labels[lbl] - base
            struct.pack_into("<h", self.code, pos, rel)
        return bytes(self.code)


def emit_root_get(b, prop):
    b.get_var("_root")
    b.get_member(prop)


def emit_root_get_dyn(b, prefix, var_idx):
    b.get_var("_root")
    b.push_str(prefix)
    b.get_var(var_idx)
    b.op(0x47)
    b.op(0x4E)


def emit_draw_box(b, mc_expr_fn, w, h, fill_rgb, line_rgb, line_w=1, alpha=100):
    b.push_int(0); mc_expr_fn(); b.call_method("clear", 0); b.op(0x17)
    b.push_int(100); b.push_int(line_rgb); b.push_int(line_w); b.push_int(3); mc_expr_fn(); b.call_method("lineStyle", 3); b.op(0x17)
    b.push_int(alpha); b.push_int(fill_rgb); b.push_int(2); mc_expr_fn(); b.call_method("beginFill", 2); b.op(0x17)
    for meth, px, py in [("moveTo", 0, 0), ("lineTo", w, 0), ("lineTo", w, h), ("lineTo", 0, h), ("lineTo", 0, 0)]:
        b.push_int(py); b.push_int(px); b.push_int(2); mc_expr_fn(); b.call_method(meth, 2); b.op(0x17)
    b.push_int(0); mc_expr_fn(); b.call_method("endFill", 0); b.op(0x17)


def emit_make_tf(b, parent_fn, name, depth, x, y, w, h, text, size, color, bold=True, align="center"):
    b.push_int(h); b.push_int(w); b.push_int(y); b.push_int(x); b.push_int(depth); b.push_str(name)
    b.push_int(6); parent_fn(); b.call_method("createTextField", 6); b.op(0x17)

    b.push_str("_tf"); parent_fn(); b.get_member(name); b.op(0x1D)
    b.get_var("_tf"); b.push_str("selectable"); b.push_bool(False); b.set_member()
    b.get_var("_tf"); b.push_str("text"); b.push_str(text); b.set_member()

    b.push_str("_fmt")
    b.push_bool(bold); b.push_int(color); b.push_int(size); b.push_str("_sans")
    b.push_int(4); b.new_obj("TextFormat", 4)
    b.op(0x1D)

    b.get_var("_fmt"); b.push_str("align"); b.push_str(align); b.set_member()
    b.get_var("_fmt"); b.push_int(1); b.get_var("_tf"); b.call_method("setNewTextFormat", 1); b.op(0x17)
    b.get_var("_fmt"); b.push_int(1); b.get_var("_tf"); b.call_method("setTextFormat", 1); b.op(0x17)


def emit_attach_sprite(b, parent_fn, link_name, inst_name, depth, x, y, scale_pct):
    # parent.attachMovie(link_name, inst_name, depth)
    b.push_int(depth); b.push_str(inst_name); b.push_str(link_name); b.push_int(3)
    parent_fn(); b.call_method("attachMovie", 3); b.op(0x17)
    b.push_str("_sp"); parent_fn(); b.get_member(inst_name); b.op(0x1D)
    b.get_var("_sp"); b.push_str("_x"); b.push_int(x); b.set_member()
    b.get_var("_sp"); b.push_str("_y"); b.push_int(y); b.set_member()
    b.get_var("_sp"); b.push_str("_xscale"); b.push_int(scale_pct); b.set_member()
    b.get_var("_sp"); b.push_str("_yscale"); b.push_int(scale_pct); b.set_member()


def build_funshop_panel_doaction():
    """
    Injected on Frame 20 (Store / FUNSHOP) right before ShowFrame.
    Positioned cleanly inside the '도우미 구인' white space BELOW '고용하기' and ABOVE '시작하기':
      x = 368, y = 362, w = 330, h = 84
    3 Character Helper Cards:
      [Card 1: 무료 버터 도우미 (w=82)]  [Card 2: 무료 달콤 도우미 (w=82)]  [Card 3: 주문·배달 도우미 (w=154)]
    Each card displays its custom chibi character portrait!
    """
    b = AS2Builder()

    b.push_int(0); emit_root_get(b, "mc_extraHelperPanel"); b.call_method("removeMovieClip", 0); b.op(0x17)

    for vname, default_val in [("freeBtHelper", 0), ("freeSwHelper", 0), ("orderHelperTier", 0)]:
        emit_root_get(b, vname)
        b.op(0x96, b"\x03")
        b.op(0x49)
        b.jump_if_not(f"init_ok_{vname}")
        b.get_var("_root"); b.push_str(vname); b.push_int(default_val); b.set_member()
        b.label(f"init_ok_{vname}")

    # Reset paid orderHelperTier (2 or 3) on re-entering FUNSHOP so player isn't auto-charged next day
    emit_root_get(b, "orderHelperTier"); b.push_int(1); b.op(0x67); b.jump_if_not("keep_tier")
    b.get_var("_root"); b.push_str("orderHelperTier"); b.push_int(0); b.set_member()
    b.label("keep_tier")
    b.get_var("_root"); b.push_str("extraHelperErr"); b.push_str(""); b.set_member()

    # Create panel on _root at depth 9990
    b.push_str("pnl")
    b.push_int(9990); b.push_str("mc_extraHelperPanel"); b.push_int(2)
    b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("pnl"); b.push_str("_x"); b.push_int(368); b.set_member()
    b.get_var("pnl"); b.push_str("_y"); b.push_int(362); b.set_member()

    # Outer Funitto panel background (330 x 84)
    emit_draw_box(b, lambda: b.get_var("pnl"), 330, 84, 0xFFF7FA, 0xF472B6, 2, 100)

    # ---- Card 1: 무료 버터 도우미 (x=4, y=4, w=82, h=76) ----
    b.push_str("c1")
    b.push_int(10); b.push_str("cardFreeBt"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c1"); b.push_str("_x"); b.push_int(4); b.set_member()
    b.get_var("c1"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_attach_sprite(b, lambda: b.get_var("c1"), "spr_freeBt", "pic", 2, 19, 1, 46)  # 96*0.46 = 44px
    emit_make_tf(b, lambda: b.get_var("c1"), "t1", 3, 0, 44, 82, 16, "버터 무료", 10, 0x92400E, True, "center")
    emit_make_tf(b, lambda: b.get_var("c1"), "t2", 4, 0, 58, 82, 16, "초급↓ · OFF", 9, 0x64748B, True, "center")

    cb1 = AS2Builder()
    cb1.get_var("_root"); cb1.push_str("extraHelperErr"); cb1.push_str(""); cb1.set_member()
    emit_root_get(cb1, "freeBtHelper"); cb1.push_int(1); cb1.op(0x49); cb1.jump_if("b_off")
    cb1.get_var("_root"); cb1.push_str("freeBtHelper"); cb1.push_int(1); cb1.set_member(); cb1.jump("b_ref")
    cb1.label("b_off")
    cb1.get_var("_root"); cb1.push_str("freeBtHelper"); cb1.push_int(0); cb1.set_member()
    cb1.label("b_ref")
    cb1.push_int(0); cb1.get_var("_root"); cb1.call_method("refreshExtraHelperUI", 0); cb1.op(0x17)
    b.get_var("c1"); b.push_str("onRelease"); b.def_func_anon(cb1.finish(with_end=False)); b.set_member()

    # ---- Card 2: 무료 달콤 도우미 (x=90, y=4, w=82, h=76) ----
    b.push_str("c2")
    b.push_int(11); b.push_str("cardFreeSw"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c2"); b.push_str("_x"); b.push_int(90); b.set_member()
    b.get_var("c2"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_attach_sprite(b, lambda: b.get_var("c2"), "spr_freeSw", "pic", 2, 19, 1, 46)
    emit_make_tf(b, lambda: b.get_var("c2"), "t1", 3, 0, 44, 82, 16, "달콤 무료", 10, 0x9D174D, True, "center")
    emit_make_tf(b, lambda: b.get_var("c2"), "t2", 4, 0, 58, 82, 16, "초급↓ · OFF", 9, 0x64748B, True, "center")

    cb2 = AS2Builder()
    cb2.get_var("_root"); cb2.push_str("extraHelperErr"); cb2.push_str(""); cb2.set_member()
    emit_root_get(cb2, "freeSwHelper"); cb2.push_int(1); cb2.op(0x49); cb2.jump_if("s_off")
    cb2.get_var("_root"); cb2.push_str("freeSwHelper"); cb2.push_int(1); cb2.set_member(); cb2.jump("s_ref")
    cb2.label("s_off")
    cb2.get_var("_root"); cb2.push_str("freeSwHelper"); cb2.push_int(0); cb2.set_member()
    cb2.label("s_ref")
    cb2.push_int(0); cb2.get_var("_root"); cb2.call_method("refreshExtraHelperUI", 0); cb2.op(0x17)
    b.get_var("c2"); b.push_str("onRelease"); b.def_func_anon(cb2.finish(with_end=False)); b.set_member()

    # ---- Card 3: 주문·배달 도우미 (x=176, y=4, w=150, h=76) ----
    b.push_str("c3")
    b.push_int(12); b.push_str("cardOrd"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c3"); b.push_str("_x"); b.push_int(176); b.set_member()
    b.get_var("c3"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_draw_box(b, lambda: b.get_var("c3"), 150, 76, 0xF0F9FF, 0x38BDF8, 2, 100)

    # Character portraits inside Card 3 (all 3 attached, visibility toggled by tier!)
    emit_attach_sprite(b, lambda: b.get_var("c3"), "spr_ordFree", "pic1", 2, 2, 3, 46)
    emit_attach_sprite(b, lambda: b.get_var("c3"), "spr_ordBeg", "pic2", 3, 2, 3, 46)
    emit_attach_sprite(b, lambda: b.get_var("c3"), "spr_ordPro", "pic3", 4, 2, 3, 46)

    emit_make_tf(b, lambda: b.get_var("c3"), "tHead", 5, 46, 2, 102, 16, "주문·배달 도우미", 10, 0x0369A1, True, "center")
    emit_make_tf(b, lambda: b.get_var("c3"), "tSub", 6, 2, 57, 146, 16, "선택 안함", 9, 0x475569, True, "center")

    def make_ord_btn(bname, depth, bx, by, bw, bh, lbl, tier, cost):
        b.push_str("_ob")
        b.push_int(depth); b.push_str(bname); b.push_int(2); b.get_var("c3"); b.call_method("createEmptyMovieClip", 2)
        b.op(0x1D)
        b.get_var("_ob"); b.push_str("_x"); b.push_int(bx); b.set_member()
        b.get_var("_ob"); b.push_str("_y"); b.push_int(by); b.set_member()
        emit_make_tf(b, lambda: b.get_var("_ob"), "lbl", 2, 0, 1, bw, bh - 1, lbl, 9, 0x0F172A, True, "center")

        oc = AS2Builder()
        if cost > 0:
            emit_root_get(oc, "total_GameMoney"); oc.push_int(cost); oc.op(0x48); oc.jump_if("no_money")
        oc.get_var("_root"); oc.push_str("extraHelperErr"); oc.push_str(""); oc.set_member()
        oc.get_var("_root"); oc.push_str("orderHelperTier"); oc.push_int(tier); oc.set_member()
        oc.jump("o_ref")
        if cost > 0:
            oc.label("no_money")
            oc.get_var("_root"); oc.push_str("extraHelperErr"); oc.push_str(f"잔액 부족! ({cost // 10000}만 fun)"); oc.set_member()
        oc.label("o_ref")
        oc.push_int(0); oc.get_var("_root"); oc.call_method("refreshExtraHelperUI", 0); oc.op(0x17)
        b.get_var("_ob"); b.push_str("onRelease"); b.def_func_anon(oc.finish(with_end=False)); b.set_member()

    # 2x2 grid of crisp buttons on the right of the character portrait inside Card 3
    make_ord_btn("b0", 10, 48, 19, 46, 17, "없음", 0, 0)
    make_ord_btn("b1", 11, 98, 19, 48, 17, "무료 0", 1, 0)
    make_ord_btn("b2", 12, 48, 39, 46, 17, "초급4만", 2, 40000)
    make_ord_btn("b3", 13, 98, 39, 48, 17, "고급8만", 3, 80000)

    # ---- _root.refreshExtraHelperUI() ----
    rb = AS2Builder()

    # Style Card 1 (freeBtHelper)
    rb.push_str("_c"); emit_root_get(rb, "mc_extraHelperPanel"); rb.get_member("cardFreeBt"); rb.op(0x1D)
    emit_root_get(rb, "freeBtHelper"); rb.push_int(1); rb.op(0x49); rb.jump_if("c1_on")
    emit_draw_box(rb, lambda: rb.get_var("_c"), 82, 76, 0xFFFFFF, 0xCBD5E1, 2, 100)
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("text"); rb.push_str("초급↓ · OFF"); rb.set_member()
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("textColor"); rb.push_int(0x64748B); rb.set_member()
    rb.jump("c1_end")
    rb.label("c1_on")
    emit_draw_box(rb, lambda: rb.get_var("_c"), 82, 76, 0xDCFCE7, 0x16A34A, 2, 100)
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("text"); rb.push_str("0 fun · ON!"); rb.set_member()
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("textColor"); rb.push_int(0x15803D); rb.set_member()
    rb.label("c1_end")

    # Style Card 2 (freeSwHelper)
    rb.push_str("_c"); emit_root_get(rb, "mc_extraHelperPanel"); rb.get_member("cardFreeSw"); rb.op(0x1D)
    emit_root_get(rb, "freeSwHelper"); rb.push_int(1); rb.op(0x49); rb.jump_if("c2_on")
    emit_draw_box(rb, lambda: rb.get_var("_c"), 82, 76, 0xFFFFFF, 0xCBD5E1, 2, 100)
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("text"); rb.push_str("초급↓ · OFF"); rb.set_member()
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("textColor"); rb.push_int(0x64748B); rb.set_member()
    rb.jump("c2_end")
    rb.label("c2_on")
    emit_draw_box(rb, lambda: rb.get_var("_c"), 82, 76, 0xDCFCE7, 0x16A34A, 2, 100)
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("text"); rb.push_str("0 fun · ON!"); rb.set_member()
    rb.get_var("_c"); rb.get_member("t2"); rb.push_str("textColor"); rb.push_int(0x15803D); rb.set_member()
    rb.label("c2_end")

    # Style Card 3 (orderHelperTier)
    rb.push_str("_c3"); emit_root_get(rb, "mc_extraHelperPanel"); rb.get_member("cardOrd"); rb.op(0x1D)

    # Toggle character portrait visibility: pic1 (tier 0 or 1), pic2 (tier 2), pic3 (tier 3)
    for pic_name, check_tier in [("pic1", 1), ("pic2", 2), ("pic3", 3)]:
        rb.get_var("_c3"); rb.get_member(pic_name); rb.push_str("_visible")
        if check_tier == 1:
            emit_root_get(rb, "orderHelperTier"); rb.push_int(2); rb.op(0x48)  # tier < 2 -> show mint char
        else:
            emit_root_get(rb, "orderHelperTier"); rb.push_int(check_tier); rb.op(0x49)
        rb.set_member()

    # Dim portrait slightly when tier == 0
    rb.get_var("_c3"); rb.get_member("pic1"); rb.push_str("_alpha")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(0); rb.op(0x49); rb.jump_if("p1_dim")
    rb.push_int(100); rb.jump("p1_set")
    rb.label("p1_dim"); rb.push_int(55)
    rb.label("p1_set"); rb.set_member()

    # Style 4 order tier buttons
    for bname, bw, bh, tier_val, fill_c, line_c in [
        ("b0", 46, 17, 0, 0x475569, 0x0F172A),
        ("b1", 48, 17, 1, 0x16A34A, 0x14532D),
        ("b2", 46, 17, 2, 0x2563EB, 0x1E3A8A),
        ("b3", 48, 17, 3, 0xDB2777, 0x831843),
    ]:
        rb.push_str("_ob"); rb.get_var("_c3"); rb.get_member(bname); rb.op(0x1D)
        emit_root_get(rb, "orderHelperTier"); rb.push_int(tier_val); rb.op(0x49); rb.jump_if(f"obon_{bname}")
        emit_draw_box(rb, lambda: rb.get_var("_ob"), bw, bh, 0xFFFFFF, 0x94A3B8, 1, 100)
        rb.get_var("_ob"); rb.get_member("lbl"); rb.push_str("textColor"); rb.push_int(0x334155); rb.set_member()
        rb.jump(f"obend_{bname}")
        rb.label(f"obon_{bname}")
        emit_draw_box(rb, lambda: rb.get_var("_ob"), bw, bh, fill_c, line_c, 1, 100)
        rb.get_var("_ob"); rb.get_member("lbl"); rb.push_str("textColor"); rb.push_int(0xFFFFFF); rb.set_member()
        rb.label(f"obend_{bname}")

    # Card 3 bottom subtitle
    emit_root_get(rb, "extraHelperErr"); rb.push_str(""); rb.op(0x49); rb.jump_if("c3_noerr")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); emit_root_get(rb, "extraHelperErr"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0xDC2626); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_noerr")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(3); rb.op(0x49); rb.jump_if("c3_t3")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(2); rb.op(0x49); rb.jump_if("c3_t2")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(1); rb.op(0x49); rb.jump_if("c3_t1")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("자동 주문·팝콘 배달 (미사용)"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0x64748B); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_t1")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("무료(초급↓·0 fun): 느리게 배달"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0x15803D); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_t2")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("초급(4만 fun): 보통 속도 배달"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0x1D4ED8); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_t3")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("고급(8만 fun): 초고속 배달!"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0xBE185D); rb.set_member()
    rb.label("c3_done")

    b.get_var("_root"); b.push_str("refreshExtraHelperUI"); b.def_func_anon(rb.finish(with_end=False)); b.set_member()

    # Initial paint
    b.push_int(0); b.get_var("_root"); b.call_method("refreshExtraHelperUI", 0); b.op(0x17)
    return b.finish(with_end=True)


def build_free_limiter_enterframe():
    """
    Animates & manages our custom Free Apprentice Butter & Sweet helper characters on stage,
    AND enforces below-초급 performance (slightly more frequent naps with floating 'ZzZ'!).
    """
    b = AS2Builder()

    emit_root_get(b, "gameStat"); b.push_str("Playing"); b.op(0x49); b.jump_if_not("lim_done")

    b.push_str("_anim"); b.get_var("_anim"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.push_str("_lt"); b.get_var("_lt"); b.push_int(1); b.op(0x47); b.op(0x1D)

    # Sync custom free Butter character sprite with mc_btHelper position & sleep state
    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if_not("sync_fsw")
    emit_root_get(b, "mc_btHelper"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    # Gentle bob while working; show ZzZ while sleeping!
    emit_root_get(b, "mc_btHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.get_member("sleep")
    b.push_bool(True); b.op(0x49); b.jump_if("fbt_sleep_vis")
    emit_root_get(b, "mc_freeBtChar"); b.get_member("zzz"); b.push_str("text"); b.push_str(""); b.set_member()
    # bob: y = 178 + ((_anim >> 3) & 1) * 2
    emit_root_get(b, "mc_freeBtChar"); b.push_str("_y"); b.push_int(158); b.get_var("_anim"); b.push_int(12); b.op(0x3F); b.push_int(6); b.op(0x48); b.jump_if("fb_up")
    b.push_int(0); b.jump("fb_sety")
    b.label("fb_up"); b.push_int(2)
    b.label("fb_sety"); b.op(0x0B); b.set_member()
    b.jump("sync_fsw")
    b.label("fbt_sleep_vis")
    emit_root_get(b, "mc_freeBtChar"); b.get_member("zzz"); b.push_str("text"); b.push_str("ZzZ (무료)"); b.set_member()

    b.label("sync_fsw")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("chk_nap")
    emit_root_get(b, "mc_swHelper"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    emit_root_get(b, "mc_swHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.get_member("sleep")
    b.push_bool(True); b.op(0x49); b.jump_if("fsw_sleep_vis")
    emit_root_get(b, "mc_freeSwChar"); b.get_member("zzz"); b.push_str("text"); b.push_str(""); b.set_member()
    emit_root_get(b, "mc_freeSwChar"); b.push_str("_y"); b.push_int(158); b.get_var("_anim"); b.push_int(12); b.op(0x3F); b.push_int(6); b.op(0x48); b.jump_if("fs_up")
    b.push_int(0); b.jump("fs_sety")
    b.label("fs_up"); b.push_int(2)
    b.label("fs_sety"); b.op(0x0B); b.set_member()
    b.jump("chk_nap")
    b.label("fsw_sleep_vis")
    emit_root_get(b, "mc_freeSwChar"); b.get_member("zzz"); b.push_str("text"); b.push_str("ZzZ (무료)"); b.set_member()

    # Periodic below-초급 nap trigger (every 84 frames ~3.5s)
    b.label("chk_nap")
    b.get_var("_lt"); b.push_int(84); b.op(0x48); b.jump_if("lim_done")
    b.push_str("_lt"); b.push_int(0); b.op(0x1D)

    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if_not("nap_sw")
    b.push_int(2); b.op(0x30); b.push_int(0); b.op(0x49); b.jump_if_not("nap_sw")
    emit_root_get(b, "mc_btHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.push_str("sleep"); b.push_bool(True); b.set_member()
    b.push_str("sleep"); b.push_int(1); emit_root_get(b, "mc_btHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.call_method("gotoAndPlay", 1); b.op(0x17)

    b.label("nap_sw")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("lim_done")
    b.push_int(2); b.op(0x30); b.push_int(0); b.op(0x49); b.jump_if_not("lim_done")
    emit_root_get(b, "mc_swHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.push_str("sleep"); b.push_bool(True); b.set_member()
    b.push_str("sleep"); b.push_int(1); emit_root_get(b, "mc_swHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.call_method("gotoAndPlay", 1); b.op(0x17)

    b.label("lim_done")
    return b.finish(with_end=False)


def build_on_enter_frame_body():
    """
    Runs inside mc_autoOrderHelper.onEnterFrame on Frame 30 (GameStart):
    - Smoothly animates our Order & Delivery Helper character (_root.mc_orderHelperChar)
      gliding between the counter seats (x=235..445, y=335) and popcorn tray (x=495, y=335)
      with a lively walking bounce and floating status tag ('주문!', '배달!', '대기')!
    - Performs real order-taking and real popcorn boxing/delivery at tier speed!
    """
    b = AS2Builder()

    emit_root_get(b, "gameStat"); b.push_str("Playing"); b.op(0x49); b.jump_if_not("done")

    # ---- Smooth character movement toward _tx, _ty every frame ----
    b.push_str("ch"); emit_root_get(b, "mc_orderHelperChar"); b.op(0x1D)
    b.push_str("_step"); b.get_var("_step"); b.push_int(1); b.op(0x47); b.op(0x1D)

    # dx = _tx - ch._x
    b.push_str("dx"); b.get_var("_tx"); b.get_var("ch"); b.get_member("_x"); b.op(0x0B); b.op(0x1D)
    # if (dx > 5) ch._x += 5; else if (dx < -5) ch._x -= 5;
    b.get_var("dx"); b.push_int(5); b.op(0x67); b.jump_if("mv_right")
    b.get_var("dx"); b.push_int(-5); b.op(0x48); b.jump_if("mv_left")
    b.get_var("ch"); b.push_str("_y"); b.push_int(330); b.set_member()
    b.jump("mv_done")

    b.label("mv_right")
    b.get_var("ch"); b.push_str("_x"); b.get_var("ch"); b.get_member("_x"); b.push_int(6); b.op(0x47); b.set_member()
    b.jump("mv_bob")
    b.label("mv_left")
    b.get_var("ch"); b.push_str("_x"); b.get_var("ch"); b.get_member("_x"); b.push_int(6); b.op(0x0B); b.set_member()
    b.label("mv_bob")
    # Cute bounce while walking!
    b.get_var("ch"); b.push_str("_y"); b.push_int(330); b.get_var("_step"); b.push_int(6); b.op(0x3F); b.push_int(3); b.op(0x48); b.jump_if("bob_hi")
    b.push_int(0); b.jump("bob_apply")
    b.label("bob_hi"); b.push_int(4)
    b.label("bob_apply"); b.op(0x0B); b.set_member()
    b.label("mv_done")

    # ---- Tick timer ----
    b.push_str("_t"); b.get_var("_t"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_t"); b.get_var("_interval"); b.op(0x48); b.jump_if("done")
    b.push_str("_t"); b.push_int(0); b.op(0x1D)

    # Free tier (초급 이하) has 1-in-3 hesitation chance
    b.get_var("_tier"); b.push_int(1); b.op(0x49); b.jump_if_not("no_hesitate")
    b.push_int(3); b.op(0x30); b.push_int(0); b.op(0x49); b.jump_if_not("no_hesitate")
    b.get_var("ch"); b.get_member("tag"); b.push_str("text"); b.push_str("휴식중..."); b.set_member()
    b.jump("done")
    b.label("no_hesitate")

    emit_root_get(b, "itemFunction7"); b.push_int(0); b.op(0x67); b.jump_if("set_max5")
    b.push_str("maxT"); b.push_int(4); b.op(0x1D); b.jump("after_max")
    b.label("set_max5")
    b.push_str("maxT"); b.push_int(5); b.op(0x1D)
    b.label("after_max")

    # ===== PHASE 1: AUTO ORDER-TAKING =====
    b.push_str("n"); b.push_int(1); b.op(0x1D)
    b.label("ord_loop")
    b.get_var("n"); b.get_var("maxT"); b.op(0x67); b.jump_if("ord_loop_end")

    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "n"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("ord_next")
    emit_root_get_dyn(b, "visitorOrder", "n"); b.push_bool(True); b.op(0x49); b.jump_if("ord_next")

    b.get_var("_root"); b.push_str("visitorOrder"); b.get_var("n"); b.op(0x47); b.push_bool(True); b.set_member()
    # Move character to counter slot n (x = 195 + n * 48) and show '주문 완료!'
    b.push_str("_tx"); b.push_int(195); b.get_var("n"); b.push_int(48); b.op(0x0C); b.op(0x47); b.op(0x1D)
    b.get_var("ch"); b.get_member("tag"); b.push_str("text"); b.push_str("주문 접수!"); b.set_member()
    b.get_var("_tier"); b.push_int(1); b.op(0x49); b.jump_if("ord_loop_end")

    b.label("ord_next")
    b.push_str("n"); b.get_var("n"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("ord_loop")
    b.label("ord_loop_end")

    # ===== PHASE 2: AUTO POPCORN DELIVERY =====
    emit_root_get(b, "mc_fnTray"); b.get_member("hoseWorking"); b.push_bool(True); b.op(0x49); b.jump_if("done")

    b.push_str("n"); b.push_int(1); b.op(0x1D)
    b.label("del_loop")
    b.get_var("n"); b.get_var("maxT"); b.op(0x67); b.jump_if("idle_pos")

    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "n"); b.op(0x1D)
    b.push_str("mcBox"); emit_root_get_dyn(b, "mc_sellBox", "n"); b.op(0x1D)

    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("del_next")
    emit_root_get_dyn(b, "visitorOrder", "n"); b.push_bool(True); b.op(0x49); b.jump_if_not("del_next")
    emit_root_get_dyn(b, "visitorGetBox", "n"); b.push_bool(True); b.op(0x49); b.jump_if("del_next")
    b.get_var("mcBox"); b.get_member("_visible"); b.push_bool(True); b.op(0x49); b.jump_if("del_next")

    b.push_str("ff")
    b.get_var("mc"); b.get_member("mc_stayGauge"); b.get_member("mc_fnicon"); b.get_member("_currentframe")
    b.op(0x1D)

    b.push_str("ord"); b.push_int(0); b.op(0x1D)
    b.get_var("ff"); b.push_int(10); b.op(0x48); b.jump_if("del_next")
    b.get_var("ff"); b.push_int(30); b.op(0x48); b.jump_if("chk_ord2")
    b.push_str("ord"); b.push_int(3); b.op(0x1D); b.jump("got_ord")
    b.label("chk_ord2")
    b.get_var("ff"); b.push_int(20); b.op(0x48); b.jump_if("set_ord1")
    b.push_str("ord"); b.push_int(2); b.op(0x1D); b.jump("got_ord")
    b.label("set_ord1")
    b.push_str("ord"); b.push_int(1); b.op(0x1D)

    b.label("got_ord")
    emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.get_var("ord"); b.op(0x48); b.jump_if("del_next")

    b.get_var("ord"); b.push_int(3); b.op(0x49); b.jump_if("box_3")
    b.get_var("ord"); b.push_int(2); b.op(0x49); b.jump_if("box_2")
    emit_root_get(b, "itemMaterial5"); b.push_int(1); b.op(0x48); b.jump_if("del_next")
    b.get_var("_root"); b.push_str("itemMaterial5"); emit_root_get(b, "itemMaterial5"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum1"); emit_root_get(b, "usedBoxNum1"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial5"); b.push_int(0); b.op(0x49); b.jump_if_not("after_box")
    emit_root_get(b, "mc_getBox1"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    b.jump("after_box")

    b.label("box_2")
    emit_root_get(b, "itemMaterial4"); b.push_int(1); b.op(0x48); b.jump_if("del_next")
    b.get_var("_root"); b.push_str("itemMaterial4"); emit_root_get(b, "itemMaterial4"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum2"); emit_root_get(b, "usedBoxNum2"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial4"); b.push_int(0); b.op(0x49); b.jump_if_not("after_box")
    emit_root_get(b, "mc_getBox2"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    b.jump("after_box")

    b.label("box_3")
    emit_root_get(b, "itemMaterial3"); b.push_int(1); b.op(0x48); b.jump_if("del_next")
    b.get_var("_root"); b.push_str("itemMaterial3"); emit_root_get(b, "itemMaterial3"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum3"); emit_root_get(b, "usedBoxNum3"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial3"); b.push_int(0); b.op(0x49); b.jump_if_not("after_box")
    emit_root_get(b, "mc_getBox3"); b.push_str("_visible"); b.push_bool(False); b.set_member()

    b.label("after_box")
    b.push_str("qSum"); b.push_int(0); b.op(0x1D)
    b.push_str("framesArr"); b.push_int(0); b.op(0x42); b.op(0x1D)
    b.push_str("s"); b.push_int(0); b.op(0x1D)

    b.label("pull_loop")
    b.get_var("s"); b.get_var("ord"); b.op(0x48); b.jump_if_not("pull_end")
    b.push_str("q"); emit_root_get(b, "fnQualityArray"); emit_root_get(b, "outFunnyNum"); b.op(0x4E); b.op(0x1D)
    b.get_var("q"); b.push_int(1); b.call_func("isNaN", 1); b.jump_if_not("q_ok")
    b.push_str("q"); b.push_int(90); b.op(0x1D)
    b.label("q_ok")
    b.push_str("qSum"); b.get_var("qSum"); b.get_var("q"); b.op(0x47); b.op(0x1D)
    b.get_var("_root"); b.push_str("outFunnyNum"); emit_root_get(b, "outFunnyNum"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "mc_fnTray"); b.push_str("num"); emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.push_int(1); b.op(0x0B); b.set_member()
    b.push_str("fnMc"); emit_root_get(b, "mc_fnTray"); b.get_member("mc_funnyall"); b.push_str("mc_funny"); emit_root_get(b, "outFunnyNum"); b.op(0x47); b.op(0x4E); b.op(0x1D)

    b.push_str("k"); b.push_int(1); b.op(0x1D)
    b.label("cap_loop")
    b.get_var("k"); b.push_int(12); b.op(0x67); b.jump_if("cap_end")
    b.get_var("framesArr"); b.get_var("k"); b.get_var("fnMc"); b.push_str("mc_fn"); b.get_var("k"); b.op(0x47); b.op(0x4E); b.get_member("_currentframe"); b.set_member()
    b.push_str("k"); b.get_var("k"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("cap_loop")
    b.label("cap_end")

    b.push_int(1); b.push_int(1); b.get_var("fnMc"); b.call_method("swapDepths", 1); b.op(0x17)
    b.push_int(0); b.get_var("fnMc"); b.call_method("removeMovieClip", 0); b.op(0x17)
    b.push_str("s"); b.get_var("s"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("pull_loop")
    b.label("pull_end")

    b.get_var("mcBox"); b.push_str("fnQuality"); b.get_var("qSum"); b.set_member()
    b.get_var("mcBox"); b.push_str("boxType"); b.get_var("ord"); b.set_member()
    b.get_var("mcBox"); b.push_str("funnyNum"); b.get_var("ord"); b.set_member()
    b.push_str("box"); b.get_var("ord"); b.op(0x47); b.push_int(1); b.get_var("mcBox"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_str("funny"); b.get_var("ord"); b.op(0x47); b.push_str("_"); b.op(0x47); b.get_var("ord"); b.op(0x47)
    b.push_int(1); b.get_var("mcBox"); b.get_member("mc_funny"); b.call_method("gotoAndStop", 1); b.op(0x17)

    b.push_str("k"); b.push_int(1); b.op(0x1D)
    b.label("apply_loop")
    b.get_var("k"); b.push_int(12); b.op(0x67); b.jump_if("apply_end")
    b.push_str("kf"); b.get_var("framesArr"); b.get_var("k"); b.op(0x4E); b.op(0x1D)
    b.get_var("kf"); b.push_int(1); b.op(0x48); b.jump_if_not("kf_ok")
    b.push_str("kf"); b.push_int(1); b.op(0x1D)
    b.label("kf_ok")
    b.get_var("mcBox"); b.get_member("mc_funny"); b.push_str("fn"); b.get_var("k"); b.op(0x47); b.get_var("kf"); b.set_member()
    b.get_var("kf"); b.push_int(1); b.get_var("mcBox"); b.get_member("mc_funny"); b.push_str("mc_fn"); b.get_var("ord"); b.op(0x47); b.push_str("_"); b.op(0x47); b.get_var("k"); b.op(0x47); b.op(0x4E); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_str("k"); b.get_var("k"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("apply_loop")
    b.label("apply_end")

    b.get_var("mcBox"); b.push_str("_visible"); b.push_bool(True); b.set_member()
    b.push_str("giveFunny"); b.push_int(3); b.op(0x30); b.op(0x47); b.push_int(1); emit_root_get(b, "mc_variousSound"); b.call_method("gotoAndPlay", 1); b.op(0x17)

    # Walk character over to delivered customer slot & show '배달 완료!'
    b.push_str("_tx"); b.push_int(195); b.get_var("n"); b.push_int(48); b.op(0x0C); b.op(0x47); b.op(0x1D)
    b.get_var("ch"); b.get_member("tag"); b.push_str("text"); b.push_str("팝콘 배달!"); b.set_member()
    b.jump("done")

    b.label("del_next")
    b.push_str("n"); b.get_var("n"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("del_loop")

    b.label("idle_pos")
    # Glide back near popcorn tray / counter ready position
    b.push_str("_tx"); b.push_int(465); b.op(0x1D)
    b.get_var("ch"); b.get_member("tag"); b.push_str("text"); b.push_str("배달 대기"); b.set_member()

    b.label("done")
    return b.finish(with_end=False)


def build_gamestart_doaction():
    """
    Runs on Frame 30 (GameStart) right after FrameLabel 'GameStart' (before mc_btHelper/mc_swHelper mount):
    1. Cleans up FUNSHOP panel
    2. Mounts Free Apprentice Butter / Sweet character sprites on stage if free tier selected
    3. Deducts paid Order/Delivery fee if selected, mounts animated Order & Delivery Helper character on stage!
    """
    b = AS2Builder()

    for cname in ("mc_extraHelperPanel", "mc_autoOrderHelper", "mc_freeTierLimiter", "mc_freeBtChar", "mc_freeSwChar", "mc_orderHelperChar"):
        b.push_int(0); emit_root_get(b, cname); b.call_method("removeMovieClip", 0); b.op(0x17)

    b.get_var("_root"); b.push_str("_usingFreeBt"); b.push_int(0); b.set_member()
    b.get_var("_root"); b.push_str("_usingFreeSw"); b.push_int(0); b.set_member()

    # --- Free Butter Helper (초급 이하 + custom apprentice cat character sprite on butter rail!) ---
    emit_root_get(b, "freeBtHelper"); b.push_int(1); b.op(0x49); b.jump_if_not("skip_fbt")
    emit_root_get(b, "itemHelper1"); b.push_int(1); b.op(0x49); b.jump_if("skip_fbt")
    b.get_var("_root"); b.push_str("itemHelper1"); b.push_int(1); b.set_member()
    b.get_var("_root"); b.push_str("itemHelper1_grade"); b.push_int(0); b.set_member()
    b.get_var("_root"); b.push_str("_usingFreeBt"); b.push_int(1); b.set_member()

    b.push_str("fbc")
    b.push_int(9994); b.push_str("mc_freeBtChar"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("fbc"); b.push_str("_x"); b.push_int(232); b.set_member()
    b.get_var("fbc"); b.push_str("_y"); b.push_int(158); b.set_member()
    emit_attach_sprite(b, lambda: b.get_var("fbc"), "spr_freeBt", "pic", 1, 0, 0, 68)
    emit_make_tf(b, lambda: b.get_var("fbc"), "zzz", 2, -8, -14, 80, 16, "", 10, 0x15803D, True, "center")
    b.label("skip_fbt")

    # --- Free Sweet Helper (초급 이하 + custom apprentice girl character sprite on sweet rail!) ---
    emit_root_get(b, "freeSwHelper"); b.push_int(1); b.op(0x49); b.jump_if_not("skip_fsw")
    emit_root_get(b, "itemHelper2"); b.push_int(1); b.op(0x49); b.jump_if("skip_fsw")
    b.get_var("_root"); b.push_str("itemHelper2"); b.push_int(1); b.set_member()
    b.get_var("_root"); b.push_str("itemHelper2_grade"); b.push_int(0); b.set_member()
    b.get_var("_root"); b.push_str("_usingFreeSw"); b.push_int(1); b.set_member()

    b.push_str("fsc")
    b.push_int(9995); b.push_str("mc_freeSwChar"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("fsc"); b.push_str("_x"); b.push_int(505); b.set_member()
    b.get_var("fsc"); b.push_str("_y"); b.push_int(158); b.set_member()
    emit_attach_sprite(b, lambda: b.get_var("fsc"), "spr_freeSw", "pic", 1, 0, 0, 68)
    emit_make_tf(b, lambda: b.get_var("fsc"), "zzz", 2, -8, -14, 80, 16, "", 10, 0xBE185D, True, "center")
    b.label("skip_fsw")

    # Mount free-tier limiter & animator if either free helper is active
    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if("mount_lim")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("skip_lim")
    b.label("mount_lim")
    b.push_str("lmc")
    b.push_int(9997); b.push_str("mc_freeTierLimiter"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("lmc"); b.push_str("_lt"); b.push_int(0); b.set_member()
    b.get_var("lmc"); b.push_str("_anim"); b.push_int(0); b.set_member()
    b.get_var("lmc"); b.push_str("onEnterFrame"); b.def_func_anon(build_free_limiter_enterframe()); b.set_member()
    b.label("skip_lim")

    # --- Order & Delivery Helper + Animated Factory Character ---
    b.push_str("ot"); emit_root_get(b, "orderHelperTier"); b.op(0x1D)
    b.get_var("ot"); b.push_int(1); b.op(0x48); b.jump_if("all_done")

    b.push_str("ocost"); b.push_int(0); b.op(0x1D)
    b.push_str("oint"); b.push_int(72); b.op(0x1D)
    b.push_str("ospr"); b.push_str("spr_ordFree"); b.op(0x1D)

    b.get_var("ot"); b.push_int(2); b.op(0x49); b.jump_if_not("chk_t3")
    b.push_str("ocost"); b.push_int(40000); b.op(0x1D)
    b.push_str("oint"); b.push_int(30); b.op(0x1D)
    b.push_str("ospr"); b.push_str("spr_ordBeg"); b.op(0x1D)
    b.jump("pay_ord")

    b.label("chk_t3")
    b.get_var("ot"); b.push_int(3); b.op(0x49); b.jump_if_not("pay_ord")
    b.push_str("ocost"); b.push_int(80000); b.op(0x1D)
    b.push_str("oint"); b.push_int(10); b.op(0x1D)
    b.push_str("ospr"); b.push_str("spr_ordPro"); b.op(0x1D)

    b.label("pay_ord")
    b.get_var("ocost"); b.push_int(0); b.op(0x67); b.jump_if_not("launch_ord")
    emit_root_get(b, "total_GameMoney"); b.get_var("ocost"); b.op(0x48); b.jump_if("fallback_free")
    b.get_var("_root"); b.push_str("total_GameMoney"); emit_root_get(b, "total_GameMoney"); b.get_var("ocost"); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("today_EmploymentPrice"); emit_root_get(b, "today_EmploymentPrice"); b.get_var("ocost"); b.op(0x47); b.set_member()
    b.jump("launch_ord")

    b.label("fallback_free")
    b.push_str("ot"); b.push_int(1); b.op(0x1D)
    b.push_str("oint"); b.push_int(72); b.op(0x1D)
    b.push_str("ospr"); b.push_str("spr_ordFree"); b.op(0x1D)

    b.label("launch_ord")
    # Mount animated character sprite on factory floor behind counter!
    b.push_str("och")
    b.push_int(9996); b.push_str("mc_orderHelperChar"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("och"); b.push_str("_x"); b.push_int(465); b.set_member()
    b.get_var("och"); b.push_str("_y"); b.push_int(330); b.set_member()

    # Attach the chosen tier's sprite (64x64 px)
    b.push_int(1); b.push_str("pic"); b.get_var("ospr"); b.push_int(3); b.get_var("och"); b.call_method("attachMovie", 3); b.op(0x17)
    b.get_var("och"); b.get_member("pic"); b.push_str("_xscale"); b.push_int(66); b.set_member()
    b.get_var("och"); b.get_member("pic"); b.push_str("_yscale"); b.push_int(66); b.set_member()
    emit_make_tf(b, lambda: b.get_var("och"), "tag", 2, -6, -13, 76, 15, "배달 대기", 9, 0x0F172A, True, "center")

    # Mount controller clip
    b.push_str("hmc")
    b.push_int(9998); b.push_str("mc_autoOrderHelper"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("hmc"); b.push_str("_t"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_step"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_tx"); b.push_int(465); b.set_member()
    b.get_var("hmc"); b.push_str("_tier"); b.get_var("ot"); b.set_member()
    b.get_var("hmc"); b.push_str("_interval"); b.get_var("oint"); b.set_member()
    b.get_var("hmc"); b.push_str("onEnterFrame"); b.def_func_anon(build_on_enter_frame_body()); b.set_member()

    b.label("all_done")
    return b.finish(with_end=True)


def patch_swf():
    assert os.path.exists(SRC_ORIG), f"Original SWF missing: {SRC_ORIG}"
    raw = open(SRC_ORIG, "rb").read()
    assert raw[:3] == b"CWS", "Expected CWS compressed SWF"
    ver = raw[3]
    body = zlib.decompress(raw[8:])
    nbits = body[0] >> 3
    header_len = ((5 + nbits * 4 + 7) // 8) + 4
    swf_header_body = body[:header_len]

    pos = header_len
    tags = []
    while pos < len(body):
        h = struct.unpack_from("<H", body, pos)[0]
        pos += 2
        t = h >> 6
        l = h & 0x3F
        if l == 0x3F:
            l = struct.unpack_from("<I", body, pos)[0]
            pos += 4
        tags.append([t, bytearray(body[pos : pos + l])])
        pos += l
        if t == 0:
            break

    # 1) Embed our 5 transparent chibi character sprites + ExportAssets right after SetBackgroundColor (Frame 1)
    sprite_defs = [
        ("char_free_butter.png", 2001, 2011, 2021, "spr_freeBt"),
        ("char_free_sweet.png", 2002, 2012, 2022, "spr_freeSw"),
        ("char_order_free.png", 2003, 2013, 2023, "spr_ordFree"),
        ("char_order_beg.png", 2004, 2014, 2024, "spr_ordBeg"),
        ("char_order_pro.png", 2005, 2015, 2025, "spr_ordPro"),
    ]
    asset_tags = []
    export_buf = bytearray(struct.pack("<H", len(sprite_defs)))
    for fname, bid, sid, spid, exp_name in sprite_defs:
        p = os.path.join(SPRITE_DIR, fname)
        assert os.path.exists(p), f"Missing sprite PNG: {p}"
        asset_tags.extend(build_embedded_sprite_tags(p, bid, sid, spid))
        export_buf.extend(struct.pack("<H", spid) + exp_name.encode("utf-8") + b"\x00")
    asset_tags.append([56, export_buf])  # ExportAssets

    # Insert asset tags right after tag 2 (SetBackgroundColor) on Frame 1
    for offset, atag in enumerate(asset_tags):
        tags.insert(3 + offset, atag)
    print(f"Embedded {len(sprite_defs)} transparent character sprites + ExportAssets on Frame 1")

    # 2) Inject FUNSHOP 3-card character helper panel on Frame 20 (Store) right before ShowFrame
    store_idx = next(i for i, (t, d) in enumerate(tags) if t == 43 and d.startswith(b"Store\x00"))
    store_show_idx = next(i for i in range(store_idx, len(tags)) if tags[i][0] == 1)
    funshop_bytes = build_funshop_panel_doaction()
    tags.insert(store_show_idx, [12, bytearray(funshop_bytes)])
    print(f"Injected FUNSHOP 3-card character helper panel ({len(funshop_bytes)} bytes) at tag index {store_show_idx}")

    # 3) Inject GameStart DoAction right after FrameLabel 'GameStart'
    gamestart_idx = next(i for i, (t, d) in enumerate(tags) if t == 43 and d.startswith(b"GameStart\x00"))
    gamestart_bytes = build_gamestart_doaction()
    tags.insert(gamestart_idx + 1, [12, bytearray(gamestart_bytes)])
    print(f"Injected GameStart animated helper DoAction ({len(gamestart_bytes)} bytes) at tag index {gamestart_idx + 1}")

    # 4) Inject GameEnd & Tutorial cleanup DoActions
    def make_cleanup():
        bc = AS2Builder()
        for cname in ("mc_autoOrderHelper", "mc_freeTierLimiter", "mc_extraHelperPanel", "mc_freeBtChar", "mc_freeSwChar", "mc_orderHelperChar"):
            bc.push_int(0); emit_root_get(bc, cname); bc.call_method("removeMovieClip", 0); bc.op(0x17)
        return bc.finish(with_end=True)

    cleanup_bytes = make_cleanup()
    for lbl in (b"GameEnd\x00", b"Tutorial\x00"):
        l_idx = next(i for i, (t, d) in enumerate(tags) if t == 43 and d.startswith(lbl))
        s_idx = next(i for i in range(l_idx, len(tags)) if tags[i][0] == 1)
        tags.insert(s_idx, [12, bytearray(cleanup_bytes)])

    out_body = bytearray(swf_header_body)
    for t, d in tags:
        out_body.extend(make_swf_tag(t, bytes(d)))

    uncompressed_len = 8 + len(out_body)
    compressed = zlib.compress(bytes(out_body), 9)
    out_swf = b"CWS" + bytes([ver]) + struct.pack("<I", uncompressed_len) + compressed
    open(OUT_SWF, "wb").write(out_swf)
    print(f"Wrote patched SWF with character sprites: {OUT_SWF} ({len(out_swf):,} bytes)")


if __name__ == "__main__":
    patch_swf()
