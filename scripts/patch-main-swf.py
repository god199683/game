"""
Patches the original Funcorn Factory v1.1 SWF (funcorn_v1.1.swf):
1. Keeps the original base player character (mc_char / Sprite 887) 100% untouched!
2. Preserves original paid Butter/Sweet helper prices (고급 100k/120k, 초급 50k/60k) untouched.
3. Clones 100% SILENT 1-frame FUNSHOP portrait previews (orig_bt, orig_sw, orig_boy) with all StartSound
   tags stripped so FUNSHOP never triggers background snoring/shaker audio loops.
4. Injects FUNSHOP (Frame 20 '도우미 구인') native 3-card helper panel:
   - ★ 버터 무료 (초급↓ · 0 fun), ★ 달콤 무료 (초급↓ · 0 fun), 주문·배달 도우미 (없음 / 무료 0 / 초급 4만 / 고급 8만)
5. Injects GameStart (Frame 30) animated helpers:
   - Free Butter / Sweet helpers use original animated mc_btHelper / mc_swHelper (mint tint + '무료' tag)
     and actively butter/sprinkle corn with a clean, silent, self-waking 2-second rest every 10 seconds
     (never stuck sleeping forever, zero snoring sound spam!).
   - Order & Delivery Helper uses cloned animated original character (orig_char, Sprite 2887, zero StartSound)
     carrying real orig_box in a 4-state AI:
     Priority 1 = walk to customer & take order FIRST -> Priority 2 = walk to tray, pack exact ordered size,
     walk back & deliver matching popcorn box!
"""

import struct
import zlib
import os

SRC_ORIG = r"C:\Users\god19\Downloads\펀콘공장_저장가능버전_v1.1.swf"
OUT_SWF = r"F:\game\게임\public\swf\funcorn_v1.1.swf"


def make_swf_tag(tag_type, payload):
    length = len(payload)
    if length < 0x3F:
        header = struct.pack("<H", (tag_type << 6) | length)
    else:
        header = struct.pack("<HI", (tag_type << 6) | 0x3F, length)
    return header + payload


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


def encode_matrix(scale_x=1.0, scale_y=1.0, tx=0, ty=0):
    bw = BitWriter()
    if scale_x != 1.0 or scale_y != 1.0:
        bw.write_ub(1, 1)
        sx = int(round(scale_x * 65536))
        sy = int(round(scale_y * 65536))
        nb = bits_needed_signed(sx, sy)
        bw.write_ub(5, nb)
        bw.write_sb(nb, sx)
        bw.write_sb(nb, sy)
    else:
        bw.write_ub(1, 0)
    bw.write_ub(1, 0)
    nt = bits_needed_signed(tx, ty)
    bw.write_ub(5, nt)
    bw.write_sb(nt, tx)
    bw.write_sb(nt, ty)
    return bw.to_bytes()


def clone_silent_preview_sprites(tags, root_ids, offset=3000):
    """
    Clones sprite subtrees for FUNSHOP preview portraits with ALL StartSound (Tag 15) removed
    and every sprite frozen on frame 1 (except Sprite 122 which stops on frame 48 where the boy stands),
    so FUNSHOP portraits look 100% original and emit ZERO sound or runaway sleep animations!
    """
    by_id = {}
    for t, d in tags:
        if t in (2, 22, 32, 83, 39):
            by_id[struct.unpack_from("<H", d, 0)[0]] = (t, bytes(d))

    needed = []
    seen = set()
    sprite_ids = set()

    def collect(cid):
        if cid in seen or cid not in by_id:
            return
        seen.add(cid)
        t, d = by_id[cid]
        if t == 39:
            sprite_ids.add(cid)
            sp = 4
            while sp < len(d):
                sh = struct.unpack_from("<H", d, sp)[0]; sp += 2
                st = sh >> 6; sl = sh & 0x3F
                if sl == 0x3F:
                    sl = struct.unpack_from("<I", d, sp)[0]; sp += 4
                sd = d[sp : sp + sl]; sp += sl
                if st in (26, 70) and (sd[0] & 2):
                    collect(struct.unpack_from("<H", sd, 3)[0])
                if st == 0:
                    break
            needed.append(cid)

    for rid in root_ids:
        collect(rid)

    cloned_tags = []
    stop_do = make_swf_tag(12, b"\x07\x00")  # Stop; End
    for cid in needed:
        _, d = by_id[cid]
        out_sp = bytearray(struct.pack("<HH", cid + offset, struct.unpack_from("<H", d, 2)[0]))
        sp = 4
        frame_idx = 1
        inserted_stop = False
        while sp < len(d):
            sh = struct.unpack_from("<H", d, sp)[0]; sp += 2
            st = sh >> 6; sl = sh & 0x3F
            if sl == 0x3F:
                sl = struct.unpack_from("<I", d, sp)[0]; sp += 4
            sd = bytearray(d[sp : sp + sl]); sp += sl
            if st == 15:
                # Strip StartSound completely!
                continue
            if st in (26, 70) and (sd[0] & 2):
                cc = struct.unpack_from("<H", sd, 3)[0]
                if cc in sprite_ids:
                    struct.pack_into("<H", sd, 3, cc + offset)
            if st == 1:
                # Freeze every preview sprite except 122 (which FUNSHOP jumps to frame 48) on frame 1!
                if cid != 122 and frame_idx == 1 and not inserted_stop:
                    out_sp.extend(stop_do)
                    inserted_stop = True
                frame_idx += 1
            out_sp.extend(make_swf_tag(st, bytes(sd)))
            if st == 0:
                break
        cloned_tags.append([39, out_sp])
    return cloned_tags


def clone_boy_helper_sprite(tags, offset=2000):
    """
    Clones the original c_front (736) & c_left/c_right (778) character graph (with all StartSound stripped)
    into Sprite 2887 (exported as orig_char) for the Order & Delivery Helper.
    """
    by_id = {}
    for t, d in tags:
        if t in (2, 22, 32, 83, 39):
            by_id[struct.unpack_from("<H", d, 0)[0]] = (t, bytes(d))

    needed = []
    seen = set()

    def collect(cid):
        if cid in seen or cid not in by_id:
            return
        seen.add(cid)
        t, d = by_id[cid]
        if t == 39:
            sp = 4
            while sp < len(d):
                sh = struct.unpack_from("<H", d, sp)[0]; sp += 2
                st = sh >> 6; sl = sh & 0x3F
                if sl == 0x3F:
                    sl = struct.unpack_from("<I", d, sp)[0]; sp += 4
                sd = d[sp : sp + sl]; sp += sl
                if st == 26 and (sd[0] & 2):
                    collect(struct.unpack_from("<H", sd, 3)[0])
                if st == 0:
                    break
        needed.append(cid)

    collect(736)
    collect(778)

    cloned_tags = []
    for cid in needed:
        t, d = by_id[cid]
        nb = bytearray(d)
        struct.pack_into("<H", nb, 0, cid + offset)
        if t == 39:
            out_sp = bytearray(nb[:4])
            sp = 4
            while sp < len(d):
                sh = struct.unpack_from("<H", d, sp)[0]; sp += 2
                st = sh >> 6; sl = sh & 0x3F
                if sl == 0x3F:
                    sl = struct.unpack_from("<I", d, sp)[0]; sp += 4
                sd = bytearray(d[sp : sp + sl]); sp += sl
                if st == 15:
                    continue
                if st == 26 and (sd[0] & 2):
                    cc = struct.unpack_from("<H", sd, 3)[0]
                    if cc in seen:
                        struct.pack_into("<H", sd, 3, cc + offset)
                out_sp.extend(make_swf_tag(st, bytes(sd)))
                if st == 0:
                    break
            nb = out_sp
        cloned_tags.append([t, nb])

    def place_char(cid, flip_x=False):
        flags = 0x22 | (0x04 if flip_x else 0x00)
        p = bytearray(struct.pack("<BHH", flags, 1, cid))
        if flip_x:
            p.extend(encode_matrix(-1.0, 1.0, 0, 0))
        p.extend(b"char\x00")
        return make_swf_tag(26, bytes(p))

    stop_do = make_swf_tag(12, b"\x07\x00")
    rem1 = make_swf_tag(28, struct.pack("<H", 1))
    sbody = bytearray(struct.pack("<HH", 2887, 3))
    sbody.extend(make_swf_tag(43, b"c_front\x00"))
    sbody.extend(place_char(736 + offset, False))
    sbody.extend(stop_do)
    sbody.extend(make_swf_tag(1, b""))
    sbody.extend(make_swf_tag(43, b"c_left\x00"))
    sbody.extend(rem1)
    sbody.extend(place_char(778 + offset, True))
    sbody.extend(stop_do)
    sbody.extend(make_swf_tag(1, b""))
    sbody.extend(make_swf_tag(43, b"c_right\x00"))
    sbody.extend(rem1)
    sbody.extend(place_char(778 + offset, False))
    sbody.extend(stop_do)
    sbody.extend(make_swf_tag(1, b""))
    sbody.extend(make_swf_tag(0, b""))

    cloned_tags.append([39, sbody])
    return cloned_tags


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
    b.push_int(depth); b.push_str(inst_name); b.push_str(link_name); b.push_int(3)
    parent_fn(); b.call_method("attachMovie", 3); b.op(0x17)
    b.push_str("_sp"); parent_fn(); b.get_member(inst_name); b.op(0x1D)
    b.get_var("_sp"); b.push_str("_x"); b.push_int(x); b.set_member()
    b.get_var("_sp"); b.push_str("_y"); b.push_int(y); b.set_member()
    b.get_var("_sp"); b.push_str("_xscale"); b.push_int(scale_pct); b.set_member()
    b.get_var("_sp"); b.push_str("_yscale"); b.push_int(scale_pct); b.set_member()


def emit_color_tint(b, target_fn, ra, ga, ba, rb, gb, bb):
    b.push_str("_ct")
    for k, v in [("ra", ra), ("ga", ga), ("ba", ba), ("rb", rb), ("gb", gb), ("bb", bb), ("aa", 100), ("ab", 0)]:
        b.push_str(k); b.push_int(v)
    b.push_int(8)
    b.op(0x43)
    b.op(0x1D)
    b.push_str("_co")
    target_fn()
    b.push_int(1)
    b.new_obj("Color", 1)
    b.op(0x1D)
    b.get_var("_ct"); b.push_int(1); b.get_var("_co"); b.call_method("setTransform", 1); b.op(0x17)


def emit_sync_nickname(b, tag_suffix):
    """Applies custom nickname from Ruffle flashvars (_root.custom_nick) or FunittoFlash_Funcorn SharedObject."""
    # 1) Try Ruffle flashvars _root.custom_nick first (instant, full UTF-8, works even on brand-new saves!)
    b.push_str("_uid"); emit_root_get(b, "custom_nick"); b.op(0x1D)
    b.get_var("_uid"); b.op(0x96, b"\x03"); b.op(0x49); b.jump_if(f"nick_so_{tag_suffix}")
    b.get_var("_uid"); b.push_str(""); b.op(0x49); b.jump_if(f"nick_so_{tag_suffix}")
    b.get_var("_root"); b.push_str("user_id"); b.get_var("_uid"); b.set_member()
    b.jump(f"nick_skip_{tag_suffix}")

    # 2) Fallback: SharedObject FunittoFlash_Funcorn.data.user_id
    b.label(f"nick_so_{tag_suffix}")
    b.push_str("_so")
    b.push_str("/"); b.push_str("FunittoFlash_Funcorn"); b.push_int(2)
    b.get_var("SharedObject"); b.call_method("getLocal", 2)
    b.op(0x1D)
    b.push_str("_uid"); b.get_var("_so"); b.get_member("data"); b.get_member("user_id"); b.op(0x1D)
    b.get_var("_uid"); b.op(0x96, b"\x03"); b.op(0x49); b.jump_if(f"nick_skip_{tag_suffix}")
    b.get_var("_uid"); b.push_str(""); b.op(0x49); b.jump_if(f"nick_skip_{tag_suffix}")
    b.get_var("_root"); b.push_str("user_id"); b.get_var("_uid"); b.set_member()
    b.label(f"nick_skip_{tag_suffix}")


def emit_keep_permanent_items(b, tag_suffix):
    """
    Ensures every purchased Special Shop item (itemFunc1..8, 10, 11) is PERMANENT:
    once owned (> 0 in _root.itemFunctionK or SharedObject.data.itemFuncK / perm_itemFuncK),
    always keeps both _root.itemFunctionK and SharedObject.data.itemFuncK at 9999 so it never expires!
    """
    b.push_str("_pso")
    b.push_str("/"); b.push_str("FunittoFlash_Funcorn"); b.push_int(2)
    b.get_var("SharedObject"); b.call_method("getLocal", 2)
    b.op(0x1D)
    b.push_str("_pd"); b.get_var("_pso"); b.get_member("data"); b.op(0x1D)

    for k in (1, 2, 3, 4, 5, 6, 7, 8, 10, 11):
        lbl_set = f"perm_set_{tag_suffix}_{k}"
        lbl_next = f"perm_next_{tag_suffix}_{k}"
        emit_root_get(b, f"itemFunction{k}"); b.push_int(0); b.op(0x67); b.jump_if(lbl_set)
        b.get_var("_pd"); b.get_member(f"itemFunc{k}"); b.push_int(0); b.op(0x67); b.jump_if(lbl_set)
        b.get_var("_pd"); b.get_member(f"perm_itemFunc{k}"); b.push_int(0); b.op(0x67); b.jump_if_not(lbl_next)
        b.label(lbl_set)
        b.get_var("_root"); b.push_str(f"itemFunction{k}"); b.push_int(9999); b.set_member()
        b.get_var("_pd"); b.push_str(f"itemFunc{k}"); b.push_int(9999); b.set_member()
        b.get_var("_pd"); b.push_str(f"perm_itemFunc{k}"); b.push_int(1); b.set_member()
        b.label(lbl_next)


def build_funshop_panel_doaction():
    b = AS2Builder()

    emit_sync_nickname(b, "f20")
    emit_keep_permanent_items(b, "f20")
    b.push_int(0); emit_root_get(b, "mc_extraHelperPanel"); b.call_method("removeMovieClip", 0); b.op(0x17)

    for vname, default_val in [("freeBtHelper", 0), ("freeSwHelper", 0), ("orderHelperTier", 0)]:
        emit_root_get(b, vname)
        b.op(0x96, b"\x03")
        b.op(0x49)
        b.jump_if_not(f"init_ok_{vname}")
        b.get_var("_root"); b.push_str(vname); b.push_int(default_val); b.set_member()
        b.label(f"init_ok_{vname}")

    b.get_var("_root"); b.push_str("extraHelperErr"); b.push_str(""); b.set_member()

    b.push_str("pnl")
    b.push_int(9990); b.push_str("mc_extraHelperPanel"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("pnl"); b.push_str("_x"); b.push_int(368); b.set_member()
    b.get_var("pnl"); b.push_str("_y"); b.push_int(362); b.set_member()
    emit_draw_box(b, lambda: b.get_var("pnl"), 330, 84, 0xFFF5FA, 0xF472B6, 2, 100)

    # Card 1: ★ 버터 무료 (Silent cloned orig_bt)
    b.push_str("c1")
    b.push_int(10); b.push_str("cardFreeBt"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c1"); b.push_str("_x"); b.push_int(4); b.set_member()
    b.get_var("c1"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_attach_sprite(b, lambda: b.get_var("c1"), "orig_bt", "pic", 2, 41, 25, 36)
    emit_color_tint(b, lambda: (b.get_var("c1"), b.get_member("pic")), 92, 100, 95, -4, 14, 6)
    emit_make_tf(b, lambda: b.get_var("c1"), "t1", 3, 2, 46, 78, 15, "★ 버터 무료", 10, 0x15803D, True, "center")
    emit_make_tf(b, lambda: b.get_var("c1"), "t2", 4, 2, 60, 78, 14, "초급↓ · OFF", 9, 0x64748B, True, "center")

    cb1 = AS2Builder()
    emit_root_get(cb1, "freeBtHelper"); cb1.push_int(1); cb1.op(0x49); cb1.jump_if("fbt_off")
    cb1.get_var("_root"); cb1.push_str("freeBtHelper"); cb1.push_int(1); cb1.set_member()
    cb1.jump("fbt_ref")
    cb1.label("fbt_off")
    cb1.get_var("_root"); cb1.push_str("freeBtHelper"); cb1.push_int(0); cb1.set_member()
    cb1.label("fbt_ref")
    cb1.get_var("_root"); cb1.push_str("extraHelperErr"); cb1.push_str(""); cb1.set_member()
    cb1.push_int(0); cb1.get_var("_root"); cb1.call_method("refreshExtraHelperUI", 0); cb1.op(0x17)
    b.get_var("c1"); b.push_str("onRelease"); b.def_func_anon(cb1.finish(with_end=False)); b.set_member()

    # Card 2: ★ 달콤 무료 (Silent cloned orig_sw)
    b.push_str("c2")
    b.push_int(11); b.push_str("cardFreeSw"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c2"); b.push_str("_x"); b.push_int(90); b.set_member()
    b.get_var("c2"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_attach_sprite(b, lambda: b.get_var("c2"), "orig_sw", "pic", 2, 41, 25, 36)
    emit_color_tint(b, lambda: (b.get_var("c2"), b.get_member("pic")), 92, 100, 95, -4, 14, 6)
    emit_make_tf(b, lambda: b.get_var("c2"), "t1", 3, 2, 46, 78, 15, "★ 달콤 무료", 10, 0x15803D, True, "center")
    emit_make_tf(b, lambda: b.get_var("c2"), "t2", 4, 2, 60, 78, 14, "초급↓ · OFF", 9, 0x64748B, True, "center")

    cb2 = AS2Builder()
    emit_root_get(cb2, "freeSwHelper"); cb2.push_int(1); cb2.op(0x49); cb2.jump_if("fsw_off")
    cb2.get_var("_root"); cb2.push_str("freeSwHelper"); cb2.push_int(1); cb2.set_member()
    cb2.jump("fsw_ref")
    cb2.label("fsw_off")
    cb2.get_var("_root"); cb2.push_str("freeSwHelper"); cb2.push_int(0); cb2.set_member()
    cb2.label("fsw_ref")
    cb2.get_var("_root"); cb2.push_str("extraHelperErr"); cb2.push_str(""); cb2.set_member()
    cb2.push_int(0); cb2.get_var("_root"); cb2.call_method("refreshExtraHelperUI", 0); cb2.op(0x17)
    b.get_var("c2"); b.push_str("onRelease"); b.def_func_anon(cb2.finish(with_end=False)); b.set_member()

    # Card 3: 주문·배달 도우미 (Silent cloned orig_boy)
    b.push_str("c3")
    b.push_int(12); b.push_str("cardOrd"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c3"); b.push_str("_x"); b.push_int(176); b.set_member()
    b.get_var("c3"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_draw_box(b, lambda: b.get_var("c3"), 150, 76, 0xF0F9FF, 0x38BDF8, 2, 100)

    emit_attach_sprite(b, lambda: b.get_var("c3"), "orig_boy", "pic", 2, -2, 6, 18)
    b.push_int(48); b.push_int(1); b.get_var("c3"); b.get_member("pic"); b.call_method("gotoAndStop", 1); b.op(0x17)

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

    make_ord_btn("b0", 10, 48, 19, 46, 17, "없음", 0, 0)
    make_ord_btn("b1", 11, 98, 19, 48, 17, "무료 0", 1, 0)
    make_ord_btn("b2", 12, 48, 39, 46, 17, "초급4만", 2, 40000)
    make_ord_btn("b3", 13, 98, 39, 48, 17, "고급8만", 3, 80000)

    rb = AS2Builder()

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

    rb.push_str("_c3"); emit_root_get(rb, "mc_extraHelperPanel"); rb.get_member("cardOrd"); rb.op(0x1D)
    emit_root_get(rb, "orderHelperTier"); rb.push_int(3); rb.op(0x49); rb.jump_if("tint_t3")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(2); rb.op(0x49); rb.jump_if("tint_t2")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(1); rb.op(0x49); rb.jump_if("tint_t1")
    rb.get_var("_c3"); rb.get_member("pic"); rb.push_str("_alpha"); rb.push_int(55); rb.set_member()
    emit_color_tint(rb, lambda: (rb.get_var("_c3"), rb.get_member("pic")), 100, 100, 100, 0, 0, 0)
    rb.jump("tint_done")
    rb.label("tint_t1")
    rb.get_var("_c3"); rb.get_member("pic"); rb.push_str("_alpha"); rb.push_int(100); rb.set_member()
    emit_color_tint(rb, lambda: (rb.get_var("_c3"), rb.get_member("pic")), 92, 100, 94, -4, 14, 6)
    rb.jump("tint_done")
    rb.label("tint_t2")
    rb.get_var("_c3"); rb.get_member("pic"); rb.push_str("_alpha"); rb.push_int(100); rb.set_member()
    emit_color_tint(rb, lambda: (rb.get_var("_c3"), rb.get_member("pic")), 90, 96, 100, -4, 8, 22)
    rb.jump("tint_done")
    rb.label("tint_t3")
    rb.get_var("_c3"); rb.get_member("pic"); rb.push_str("_alpha"); rb.push_int(100); rb.set_member()
    emit_color_tint(rb, lambda: (rb.get_var("_c3"), rb.get_member("pic")), 100, 92, 96, 18, 4, 12)
    rb.label("tint_done")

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

    emit_root_get(rb, "extraHelperErr"); rb.push_str(""); rb.op(0x49); rb.jump_if("c3_noerr")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); emit_root_get(rb, "extraHelperErr"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0xDC2626); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_noerr")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(3); rb.op(0x49); rb.jump_if("c3_t3")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(2); rb.op(0x49); rb.jump_if("c3_t2")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(1); rb.op(0x49); rb.jump_if("c3_t1")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("주문 먼저 받고 맞춤 배달"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0x64748B); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_t1")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("무료(초급↓·0 fun): 느린 이동"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0x15803D); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_t2")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("초급(4만 fun): 빠른 배달"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0x1D4ED8); rb.set_member()
    rb.jump("c3_done")
    rb.label("c3_t3")
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("text"); rb.push_str("고급(8만 fun): 초고속 배달!"); rb.set_member()
    rb.get_var("_c3"); rb.get_member("tSub"); rb.push_str("textColor"); rb.push_int(0xBE185D); rb.set_member()
    rb.label("c3_done")

    b.get_var("_root"); b.push_str("refreshExtraHelperUI"); b.def_func_anon(rb.finish(with_end=False)); b.set_member()
    b.push_int(0); b.get_var("_root"); b.call_method("refreshExtraHelperUI", 0); b.op(0x17)
    return b.finish(with_end=True)


def build_free_limiter_enterframe():
    """
    Free Butter & Sweet helpers (below 초급) actively butter/sprinkle corn!
    To differentiate Free from paid 초급 WITHOUT ever getting stuck asleep AND with ZERO snoring sound spam:
    - Work actively awake for 240 frames (10s), then take a brief SILENT 48-frame (2s) rest (sleep=true, badge='휴식'),
      then automatically wake back up (sleep=false, badge='무료') and resume working!
    """
    b = AS2Builder()
    emit_root_get(b, "gameStat"); b.push_str("Playing"); b.op(0x49); b.jump_if_not("lim_done")

    b.get_var("_tinted"); b.push_int(1); b.op(0x49); b.jump_if("after_tint")
    b.push_str("_tinted"); b.push_int(1); b.op(0x1D)
    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if_not("tint_sw")
    emit_color_tint(b, lambda: emit_root_get(b, "mc_btHelper"), 92, 100, 95, -4, 14, 6)
    b.label("tint_sw")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("after_tint")
    emit_color_tint(b, lambda: emit_root_get(b, "mc_swHelper"), 92, 100, 95, -4, 14, 6)
    b.label("after_tint")

    # Cycle _lt from 0..287: [0..239] = active work (awake!), [240..287] = brief silent 2s rest
    b.push_str("_lt"); b.get_var("_lt"); b.push_int(1); b.op(0x47); b.op(0x1D)

    # At frame 240: start brief silent rest (NO gotoAndPlay("sleep") so zero snoring sound!)
    b.get_var("_lt"); b.push_int(240); b.op(0x49); b.jump_if_not("chk_wake")
    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if_not("rest_sw")
    emit_root_get(b, "mc_btHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.push_str("sleep"); b.push_bool(True); b.set_member()
    emit_root_get(b, "mc_freeBtTag"); b.get_member("t"); b.push_str("text"); b.push_str("휴식"); b.set_member()
    emit_root_get(b, "mc_freeBtTag"); b.get_member("t"); b.push_str("textColor"); b.push_int(0xB45309); b.set_member()
    b.label("rest_sw")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("lim_done")
    emit_root_get(b, "mc_swHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.push_str("sleep"); b.push_bool(True); b.set_member()
    emit_root_get(b, "mc_freeSwTag"); b.get_member("t"); b.push_str("text"); b.push_str("휴식"); b.set_member()
    emit_root_get(b, "mc_freeSwTag"); b.get_member("t"); b.push_str("textColor"); b.push_int(0xB45309); b.set_member()
    b.jump("lim_done")

    # At frame 288: wake right back up and reset cycle!
    b.label("chk_wake")
    b.get_var("_lt"); b.push_int(288); b.op(0x48); b.jump_if("lim_done")
    b.push_str("_lt"); b.push_int(0); b.op(0x1D)

    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if_not("wake_sw")
    emit_root_get(b, "mc_btHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.push_str("sleep"); b.push_bool(False); b.set_member()
    b.push_str("normal"); b.push_int(1); emit_root_get(b, "mc_btHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.call_method("gotoAndStop", 1); b.op(0x17)
    emit_root_get(b, "mc_freeBtTag"); b.get_member("t"); b.push_str("text"); b.push_str("무료"); b.set_member()
    emit_root_get(b, "mc_freeBtTag"); b.get_member("t"); b.push_str("textColor"); b.push_int(0x15803D); b.set_member()

    b.label("wake_sw")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("lim_done")
    emit_root_get(b, "mc_swHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.push_str("sleep"); b.push_bool(False); b.set_member()
    b.push_str("normal"); b.push_int(1); emit_root_get(b, "mc_swHelper"); b.get_member("mc_face"); b.get_member("mc_expression"); b.call_method("gotoAndPlay", 1); b.op(0x17)
    emit_root_get(b, "mc_freeSwTag"); b.get_member("t"); b.push_str("text"); b.push_str("무료"); b.set_member()
    emit_root_get(b, "mc_freeSwTag"); b.get_member("t"); b.push_str("textColor"); b.push_int(0x15803D); b.set_member()

    b.label("lim_done")
    return b.finish(with_end=False)


def build_order_helper_enterframe():
    b = AS2Builder()

    emit_root_get(b, "gameStat"); b.push_str("Playing"); b.op(0x49); b.jump_if_not("eh_done")

    b.push_str("w"); emit_root_get(b, "mc_orderHelperWrap"); b.op(0x1D)

    b.get_var("_mounted"); b.push_int(1); b.op(0x49); b.jump_if("is_mounted")
    b.push_str("_mounted"); b.push_int(1); b.op(0x1D)

    # Attach silent cloned original boy helper character (orig_char = Sprite 2887)
    b.push_int(1); b.push_str("body"); b.push_str("orig_char"); b.push_int(3); b.get_var("w"); b.call_method("attachMovie", 3); b.op(0x17)
    b.push_str("c_front"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_int(1); b.push_int(1); b.get_var("w"); b.get_member("body"); b.get_member("char"); b.call_method("gotoAndStop", 1); b.op(0x17)

    b.get_var("_tier"); b.push_int(3); b.op(0x49); b.jump_if("mt_t3")
    b.get_var("_tier"); b.push_int(2); b.op(0x49); b.jump_if("mt_t2")
    emit_color_tint(b, lambda: (b.get_var("w"), b.get_member("body")), 90, 100, 92, -6, 18, 6)
    b.jump("mt_box")
    b.label("mt_t2")
    emit_color_tint(b, lambda: (b.get_var("w"), b.get_member("body")), 88, 96, 100, -4, 10, 24)
    b.jump("mt_box")
    b.label("mt_t3")
    emit_color_tint(b, lambda: (b.get_var("w"), b.get_member("body")), 100, 90, 96, 20, 4, 14)

    b.label("mt_box")
    b.push_int(5); b.push_str("carryBox"); b.push_str("orig_box"); b.push_int(3); b.get_var("w"); b.call_method("attachMovie", 3); b.op(0x17)
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_x"); b.push_int(0); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_y"); b.push_int(8); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_xscale"); b.push_int(85); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_yscale"); b.push_int(85); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_visible"); b.push_bool(False); b.set_member()

    b.label("is_mounted")

    emit_root_get(b, "itemFunction7"); b.push_int(0); b.op(0x67); b.jump_if("mt5")
    b.push_str("maxT"); b.push_int(4); b.op(0x1D); b.jump("mt_done")
    b.label("mt5")
    b.push_str("maxT"); b.push_int(5); b.op(0x1D)
    b.label("mt_done")

    # Smooth movement toward _tx with real walking animation (only transition frames on direction change!)
    b.push_str("dx"); b.get_var("_tx"); b.get_var("w"); b.get_member("_x"); b.op(0x0B); b.op(0x1D)
    b.push_str("_arrived"); b.push_int(0); b.op(0x1D)

    b.get_var("dx"); b.get_var("_speed"); b.op(0x67); b.jump_if("step_right")
    b.get_var("dx"); b.push_int(0); b.get_var("_speed"); b.op(0x0B); b.op(0x48); b.jump_if("step_left")

    b.get_var("w"); b.push_str("_x"); b.get_var("_tx"); b.set_member()
    b.push_str("_arrived"); b.push_int(1); b.op(0x1D)
    b.get_var("_dir"); b.push_str("F"); b.op(0x49); b.jump_if("move_done")
    b.get_var("_dir"); b.push_str("T"); b.op(0x49); b.jump_if("move_done")
    b.push_str("_dir"); b.push_str("F"); b.op(0x1D)
    b.push_str("c_front"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_int(1); b.push_int(1); b.get_var("w"); b.get_member("body"); b.get_member("char"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.jump("move_done")

    b.label("step_right")
    b.get_var("w"); b.push_str("_x"); b.get_var("w"); b.get_member("_x"); b.get_var("_speed"); b.op(0x47); b.set_member()
    b.get_var("_dir"); b.push_str("R"); b.op(0x49); b.jump_if("move_done")
    b.push_str("_dir"); b.push_str("R"); b.op(0x1D)
    b.push_str("c_right"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.jump("move_done")

    b.label("step_left")
    b.get_var("w"); b.push_str("_x"); b.get_var("w"); b.get_member("_x"); b.get_var("_speed"); b.op(0x0B); b.set_member()
    b.get_var("_dir"); b.push_str("L"); b.op(0x49); b.jump_if("move_done")
    b.push_str("_dir"); b.push_str("L"); b.op(0x1D)
    b.push_str("c_left"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)

    b.label("move_done")

    b.get_var("_state"); b.push_int(1); b.op(0x49); b.jump_if("st_order")
    b.get_var("_state"); b.push_int(2); b.op(0x49); b.jump_if("st_tray")
    b.get_var("_state"); b.push_int(3); b.op(0x49); b.jump_if("st_deliver")

    # STATE 0: DECIDE (Priority 1: Take order first -> Priority 2: Fetch matching popcorn)
    b.push_str("_scan"); b.get_var("_scan"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_scan"); b.push_int(2); b.op(0x48); b.jump_if("eh_done")
    b.push_str("_scan"); b.push_int(0); b.op(0x1D)

    b.push_str("n"); b.push_int(1); b.op(0x1D)
    b.label("p1_loop")
    b.get_var("n"); b.get_var("maxT"); b.op(0x67); b.jump_if("p1_end")
    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "n"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("p1_next")
    emit_root_get_dyn(b, "visitorOrder", "n"); b.push_bool(True); b.op(0x49); b.jump_if("p1_next")

    b.push_str("_targetSlot"); b.get_var("n"); b.op(0x1D)
    b.push_str("_tx"); emit_root_get_dyn(b, "mc_sellBox", "n"); b.get_member("_x"); b.op(0x1D)
    b.push_str("_wait"); b.push_int(0); b.op(0x1D)
    b.push_str("_state"); b.push_int(1); b.op(0x1D)
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("주문 받으러!"); b.set_member()
    b.jump("eh_done")

    b.label("p1_next")
    b.push_str("n"); b.get_var("n"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("p1_loop")
    b.label("p1_end")

    b.push_str("n"); b.push_int(1); b.op(0x1D)
    b.label("p2_loop")
    b.get_var("n"); b.get_var("maxT"); b.op(0x67); b.jump_if("p2_idle")

    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "n"); b.op(0x1D)
    b.push_str("mcBox"); emit_root_get_dyn(b, "mc_sellBox", "n"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("p2_next")
    emit_root_get_dyn(b, "visitorOrder", "n"); b.push_bool(True); b.op(0x49); b.jump_if_not("p2_next")
    emit_root_get_dyn(b, "visitorGetBox", "n"); b.push_bool(True); b.op(0x49); b.jump_if("p2_next")
    b.get_var("mcBox"); b.get_member("_visible"); b.push_bool(True); b.op(0x49); b.jump_if("p2_next")

    # Strictly require the customer's order icon to be displayed on mc_stayGauge.mc_fnicon!
    # Sprite 996 labels: frame 10 = fn1 (1인분 소), frame 20 = fn2 (2인분 중), frame 30 = fn3 (3인분 대).
    # Using exact equality (== 10 / == 20 / == 30) guarantees undefined/balloon frames NEVER fall through to 3인분!
    b.push_str("ff")
    b.get_var("mc"); b.get_member("mc_stayGauge"); b.get_member("mc_fnicon"); b.get_member("_currentframe")
    b.op(0x1D)
    b.get_var("ff"); b.push_int(10); b.op(0x49); b.jump_if("p2_o1")
    b.get_var("ff"); b.push_int(20); b.op(0x49); b.jump_if("p2_o2")
    b.get_var("ff"); b.push_int(30); b.op(0x49); b.jump_if("p2_o3")
    b.jump("p2_next")

    b.label("p2_o1")
    b.push_str("ord"); b.push_int(1); b.op(0x1D); b.jump("p2_chk")
    b.label("p2_o2")
    b.push_str("ord"); b.push_int(2); b.op(0x1D); b.jump("p2_chk")
    b.label("p2_o3")
    b.push_str("ord"); b.push_int(3); b.op(0x1D)

    b.label("p2_chk")
    # Safe > (ord - 1) check so undefined/0 mc_fnTray.num ALWAYS skips cleanly in AS2!
    emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.get_var("ord"); b.push_int(1); b.op(0x0B); b.op(0x67); b.jump_if_not("p2_next")
    b.get_var("ord"); b.push_int(3); b.op(0x49); b.jump_if("p2_b3")
    b.get_var("ord"); b.push_int(2); b.op(0x49); b.jump_if("p2_b2")
    emit_root_get(b, "itemMaterial5"); b.push_int(0); b.op(0x67); b.jump_if_not("p2_next"); b.jump("p2_go")
    b.label("p2_b2")
    emit_root_get(b, "itemMaterial4"); b.push_int(0); b.op(0x67); b.jump_if_not("p2_next"); b.jump("p2_go")
    b.label("p2_b3")
    emit_root_get(b, "itemMaterial3"); b.push_int(0); b.op(0x67); b.jump_if_not("p2_next")

    b.label("p2_go")
    b.push_str("_targetSlot"); b.get_var("n"); b.op(0x1D)
    b.push_str("_targetOrd"); b.get_var("ord"); b.op(0x1D)
    b.push_str("_tx"); b.push_int(576); b.op(0x1D)
    b.push_str("_wait"); b.push_int(0); b.op(0x1D)
    b.push_str("_packStep"); b.push_int(0); b.op(0x1D)
    b.push_str("_state"); b.push_int(2); b.op(0x1D)
    b.get_var("ord"); b.push_int(3); b.op(0x49); b.jump_if("p2_lbl3")
    b.get_var("ord"); b.push_int(2); b.op(0x49); b.jump_if("p2_lbl2")
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("1인분(소) 담으러!"); b.set_member(); b.jump("eh_done")
    b.label("p2_lbl2")
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("2인분(중) 담으러!"); b.set_member(); b.jump("eh_done")
    b.label("p2_lbl3")
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("3인분(대) 담으러!"); b.set_member()
    b.jump("eh_done")

    b.label("p2_next")
    b.push_str("n"); b.get_var("n"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("p2_loop")

    b.label("p2_idle")
    b.push_str("_tx"); b.push_int(468); b.op(0x1D)
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("주문·배달 대기"); b.set_member()
    b.jump("eh_done")

    # STATE 1: WALK_TO_ORDER (Quick & responsive — takes orders FIRST!)
    b.label("st_order")
    b.get_var("_arrived"); b.push_int(1); b.op(0x49); b.jump_if_not("eh_done")
    b.push_str("_wait"); b.get_var("_wait"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_wait"); b.get_var("_orderDelay"); b.op(0x48); b.jump_if("eh_done")

    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "_targetSlot"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("ord_back0")
    b.get_var("_root"); b.push_str("visitorOrder"); b.get_var("_targetSlot"); b.op(0x47); b.push_bool(True); b.set_member()
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("주문 완료!"); b.set_member()
    b.label("ord_back0")
    b.push_str("_state"); b.push_int(0); b.op(0x1D)
    b.jump("eh_done")

    # STATE 2: WALK_TO_TRAY -> VISIBLY SCOOP & FILL BOX ONE SCOOP AT A TIME!
    b.label("st_tray")
    b.get_var("_arrived"); b.push_int(1); b.op(0x49); b.jump_if_not("eh_done")

    # Face right toward the popcorn tray while scooping!
    b.get_var("_dir"); b.push_str("T"); b.op(0x49); b.jump_if("tray_faced")
    b.push_str("_dir"); b.push_str("T"); b.op(0x1D)
    b.push_str("c_right"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_int(1); b.push_int(1); b.get_var("w"); b.get_member("body"); b.get_member("char"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.label("tray_faced")

    b.get_var("_packStep"); b.push_int(0); b.op(0x49); b.jump_if_not("tray_scoop_tick")

    # _packStep == 0: Grab the matching empty box & show it visibly in front of the tray!
    emit_root_get(b, "mc_fnTray"); b.get_member("hoseWorking"); b.push_bool(True); b.op(0x49); b.jump_if("eh_done")

    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "_targetSlot"); b.op(0x1D)
    b.push_str("mcBox"); emit_root_get_dyn(b, "mc_sellBox", "_targetSlot"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("tray_abort")
    emit_root_get_dyn(b, "visitorOrder", "_targetSlot"); b.push_bool(True); b.op(0x49); b.jump_if_not("tray_abort")
    emit_root_get_dyn(b, "visitorGetBox", "_targetSlot"); b.push_bool(True); b.op(0x49); b.jump_if("tray_abort")
    b.get_var("mcBox"); b.get_member("_visible"); b.push_bool(True); b.op(0x49); b.jump_if("tray_abort")

    emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.get_var("_targetOrd"); b.push_int(1); b.op(0x0B); b.op(0x67); b.jump_if_not("tray_abort")
    b.get_var("mc"); b.get_member("mc_stayGauge"); b.get_member("mc_fnicon"); b.get_member("_currentframe")
    b.get_var("_targetOrd"); b.push_int(10); b.op(0x0C); b.op(0x49); b.jump_if_not("tray_abort")

    b.get_var("_targetOrd"); b.push_int(3); b.op(0x49); b.jump_if("tb_3")
    b.get_var("_targetOrd"); b.push_int(2); b.op(0x49); b.jump_if("tb_2")
    emit_root_get(b, "itemMaterial5"); b.push_int(0); b.op(0x67); b.jump_if_not("tray_abort")
    b.get_var("_root"); b.push_str("itemMaterial5"); emit_root_get(b, "itemMaterial5"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum1"); emit_root_get(b, "usedBoxNum1"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial5"); b.push_int(0); b.op(0x49); b.jump_if_not("tb_done")
    emit_root_get(b, "mc_getBox1"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    b.jump("tb_done")

    b.label("tb_2")
    emit_root_get(b, "itemMaterial4"); b.push_int(0); b.op(0x67); b.jump_if_not("tray_abort")
    b.get_var("_root"); b.push_str("itemMaterial4"); emit_root_get(b, "itemMaterial4"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum2"); emit_root_get(b, "usedBoxNum2"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial4"); b.push_int(0); b.op(0x49); b.jump_if_not("tb_done")
    emit_root_get(b, "mc_getBox2"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    b.jump("tb_done")

    b.label("tb_3")
    emit_root_get(b, "itemMaterial3"); b.push_int(0); b.op(0x67); b.jump_if_not("tray_abort")
    b.get_var("_root"); b.push_str("itemMaterial3"); emit_root_get(b, "itemMaterial3"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum3"); emit_root_get(b, "usedBoxNum3"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial3"); b.push_int(0); b.op(0x49); b.jump_if_not("tb_done")
    emit_root_get(b, "mc_getBox3"); b.push_str("_visible"); b.push_bool(False); b.set_member()

    b.label("tb_done")
    b.push_str("_carryQual"); b.push_int(0); b.op(0x1D)
    b.push_str("_carryFrames"); b.push_int(0); b.op(0x42); b.op(0x1D)
    # Show EMPTY matching box held out toward tray so player sees it fill up!
    b.push_str("cb"); b.get_var("w"); b.get_member("carryBox"); b.op(0x1D)
    b.push_str("box"); b.get_var("_targetOrd"); b.op(0x47); b.push_int(1); b.get_var("cb"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_str("none"); b.push_int(1); b.get_var("cb"); b.get_member("mc_funny"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.get_var("cb"); b.push_str("_x"); b.push_int(16); b.set_member()
    b.get_var("cb"); b.push_str("_y"); b.push_int(8); b.set_member()
    b.get_var("cb"); b.push_str("_visible"); b.push_bool(True); b.set_member()
    b.push_str("_packStep"); b.push_int(1); b.op(0x1D)
    b.push_str("_wait"); b.push_int(0); b.op(0x1D)
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("담는중 (0/"); b.get_var("_targetOrd"); b.op(0x47); b.push_str(")"); b.op(0x47); b.set_member()
    b.jump("eh_done")

    # _packStep >= 1: Visibly scoop ONE batch at a time with box-bob motion!
    b.label("tray_scoop_tick")
    b.push_str("cb"); b.get_var("w"); b.get_member("carryBox"); b.op(0x1D)
    b.push_str("_wait"); b.get_var("_wait"); b.push_int(1); b.op(0x47); b.op(0x1D)

    # Gentle scooping bob motion on the held box (dip at frame 4, lift at frame 10)
    b.get_var("_wait"); b.push_int(4); b.op(0x49); b.jump_if_not("tbob_chk2")
    b.get_var("cb"); b.push_str("_y"); b.push_int(12); b.set_member()
    b.jump("tbob_done")
    b.label("tbob_chk2")
    b.get_var("_wait"); b.push_int(10); b.op(0x49); b.jump_if_not("tbob_done")
    b.get_var("cb"); b.push_str("_y"); b.push_int(5); b.set_member()
    b.label("tbob_done")

    b.get_var("_wait"); b.get_var("_packDelay"); b.op(0x48); b.jump_if("eh_done")

    # Wait if hose is busy or tray is momentarily empty
    emit_root_get(b, "mc_fnTray"); b.get_member("hoseWorking"); b.push_bool(True); b.op(0x49); b.jump_if("eh_done")
    emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.push_int(0); b.op(0x67); b.jump_if_not("eh_done")

    # Pop 1 scoop from mc_fnTray!
    b.push_str("q"); emit_root_get(b, "fnQualityArray"); emit_root_get(b, "outFunnyNum"); b.op(0x4E); b.op(0x1D)
    b.get_var("q"); b.push_int(1); b.call_func("isNaN", 1); b.jump_if_not("tq_ok")
    b.push_str("q"); b.push_int(90); b.op(0x1D)
    b.label("tq_ok")
    b.push_str("_carryQual"); b.get_var("_carryQual"); b.get_var("q"); b.op(0x47); b.op(0x1D)
    b.get_var("_root"); b.push_str("outFunnyNum"); emit_root_get(b, "outFunnyNum"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "mc_fnTray"); b.push_str("num"); emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.push_int(1); b.op(0x0B); b.set_member()

    b.push_str("fnMc"); emit_root_get(b, "mc_fnTray"); b.get_member("mc_funnyall"); b.push_str("mc_funny"); emit_root_get(b, "outFunnyNum"); b.op(0x47); b.op(0x4E); b.op(0x1D)

    b.push_str("k"); b.push_int(1); b.op(0x1D)
    b.label("tcap_loop")
    b.get_var("k"); b.push_int(12); b.op(0x67); b.jump_if("tcap_end")
    b.get_var("_carryFrames"); b.get_var("k"); b.get_var("fnMc"); b.push_str("mc_fn"); b.get_var("k"); b.op(0x47); b.op(0x4E); b.get_member("_currentframe"); b.set_member()
    b.push_str("k"); b.get_var("k"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("tcap_loop")
    b.label("tcap_end")

    b.push_int(1); b.push_int(1); b.get_var("fnMc"); b.call_method("swapDepths", 1); b.op(0x17)
    b.push_int(0); b.get_var("fnMc"); b.call_method("removeMovieClip", 0); b.op(0x17)

    # Visually update held box to show the popcorn filling up layer by layer (funnyN_1 -> funnyN_2 -> funnyN_3)!
    b.push_str("funny"); b.get_var("_targetOrd"); b.op(0x47); b.push_str("_"); b.op(0x47); b.get_var("_packStep"); b.op(0x47)
    b.push_int(1); b.get_var("cb"); b.get_member("mc_funny"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.get_var("cb"); b.push_str("_y"); b.push_int(8); b.set_member()

    b.push_str("k"); b.push_int(1); b.op(0x1D)
    b.label("cbapp_loop")
    b.get_var("k"); b.push_int(12); b.op(0x67); b.jump_if("cbapp_end")
    b.push_str("kf"); b.get_var("_carryFrames"); b.get_var("k"); b.op(0x4E); b.op(0x1D)
    b.get_var("kf"); b.push_int(1); b.op(0x48); b.jump_if_not("cbkf_ok")
    b.push_str("kf"); b.push_int(1); b.op(0x1D)
    b.label("cbkf_ok")
    b.get_var("kf"); b.push_int(1); b.get_var("cb"); b.get_member("mc_funny"); b.push_str("mc_fn"); b.get_var("_packStep"); b.op(0x47); b.push_str("_"); b.op(0x47); b.get_var("k"); b.op(0x47); b.op(0x4E); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_str("k"); b.get_var("k"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("cbapp_loop")
    b.label("cbapp_end")

    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("담는중 ("); b.get_var("_packStep"); b.op(0x47); b.push_str("/"); b.op(0x47); b.get_var("_targetOrd"); b.op(0x47); b.push_str(")"); b.op(0x47); b.set_member()

    b.push_str("_packStep"); b.get_var("_packStep"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.push_str("_wait"); b.push_int(0); b.op(0x1D)

    # More scoops left? Stay at tray and scoop the next layer!
    b.get_var("_packStep"); b.get_var("_targetOrd"); b.op(0x67); b.jump_if_not("eh_done")

    # All scoops packed! Center box in hands and walk to customer!
    b.get_var("cb"); b.push_str("_x"); b.push_int(0); b.set_member()
    b.get_var("cb"); b.push_str("_y"); b.push_int(8); b.set_member()
    b.push_str("_tx"); emit_root_get_dyn(b, "mc_sellBox", "_targetSlot"); b.get_member("_x"); b.op(0x1D)
    b.push_str("_wait"); b.push_int(0); b.op(0x1D)
    b.push_str("_state"); b.push_int(3); b.op(0x1D)
    b.get_var("_targetOrd"); b.push_int(3); b.op(0x49); b.jump_if("d_lbl3")
    b.get_var("_targetOrd"); b.push_int(2); b.op(0x49); b.jump_if("d_lbl2")
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("1인분(소) 배달중!"); b.set_member(); b.jump("eh_done")
    b.label("d_lbl2")
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("2인분(중) 배달중!"); b.set_member(); b.jump("eh_done")
    b.label("d_lbl3")
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("3인분(대) 배달중!"); b.set_member()
    b.jump("eh_done")

    b.label("tray_abort")
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    b.push_str("_state"); b.push_int(0); b.op(0x1D)
    b.jump("eh_done")

    # STATE 3: WALK_TO_DELIVER (Wait _deliverDelay at counter before placing box so delivery pace feels natural!)
    b.label("st_deliver")
    b.get_var("_arrived"); b.push_int(1); b.op(0x49); b.jump_if_not("eh_done")
    b.push_str("_wait"); b.get_var("_wait"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_wait"); b.get_var("_deliverDelay"); b.op(0x48); b.jump_if("eh_done")

    b.get_var("w"); b.get_member("carryBox"); b.push_str("_visible"); b.push_bool(False); b.set_member()

    b.push_str("dSlot"); b.get_var("_targetSlot"); b.op(0x1D)
    b.push_str("mcBox"); emit_root_get_dyn(b, "mc_sellBox", "dSlot"); b.op(0x1D)
    b.get_var("mcBox"); b.get_member("_visible"); b.push_bool(True); b.op(0x49); b.jump_if("del_abort")

    b.get_var("mcBox"); b.push_str("fnQuality"); b.get_var("_carryQual"); b.set_member()
    b.get_var("mcBox"); b.push_str("boxType"); b.get_var("_targetOrd"); b.set_member()
    b.get_var("mcBox"); b.push_str("funnyNum"); b.get_var("_targetOrd"); b.set_member()
    b.push_str("box"); b.get_var("_targetOrd"); b.op(0x47); b.push_int(1); b.get_var("mcBox"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_str("funny"); b.get_var("_targetOrd"); b.op(0x47); b.push_str("_"); b.op(0x47); b.get_var("_targetOrd"); b.op(0x47)
    b.push_int(1); b.get_var("mcBox"); b.get_member("mc_funny"); b.call_method("gotoAndStop", 1); b.op(0x17)

    b.push_str("k"); b.push_int(1); b.op(0x1D)
    b.label("dapply_loop")
    b.get_var("k"); b.push_int(12); b.op(0x67); b.jump_if("dapply_end")
    b.push_str("kf"); b.get_var("_carryFrames"); b.get_var("k"); b.op(0x4E); b.op(0x1D)
    b.get_var("kf"); b.push_int(1); b.op(0x48); b.jump_if_not("dkf_ok")
    b.push_str("kf"); b.push_int(1); b.op(0x1D)
    b.label("dkf_ok")
    b.get_var("mcBox"); b.get_member("mc_funny"); b.push_str("fn"); b.get_var("k"); b.op(0x47); b.get_var("kf"); b.set_member()
    b.get_var("kf"); b.push_int(1); b.get_var("mcBox"); b.get_member("mc_funny"); b.push_str("mc_fn"); b.get_var("_targetOrd"); b.op(0x47); b.push_str("_"); b.op(0x47); b.get_var("k"); b.op(0x47); b.op(0x4E); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_str("k"); b.get_var("k"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("dapply_loop")
    b.label("dapply_end")

    b.get_var("mcBox"); b.push_str("_visible"); b.push_bool(True); b.set_member()
    b.push_str("giveFunny"); b.push_int(3); b.op(0x30); b.op(0x47); b.push_int(1); emit_root_get(b, "mc_variousSound"); b.call_method("gotoAndPlay", 1); b.op(0x17)
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("배달 완료!"); b.set_member()

    b.label("del_abort")
    b.push_str("_state"); b.push_int(0); b.op(0x1D)

    b.label("eh_done")
    return b.finish(with_end=False)


def build_gamestart_doaction():
    b = AS2Builder()

    emit_sync_nickname(b, "f30")
    emit_keep_permanent_items(b, "f30")
    for cname in ("mc_extraHelperPanel", "mc_autoOrderHelper", "mc_freeTierLimiter", "mc_freeBtTag", "mc_freeSwTag", "mc_orderHelperWrap"):
        b.push_int(0); emit_root_get(b, cname); b.call_method("removeMovieClip", 0); b.op(0x17)

    b.get_var("_root"); b.push_str("_usingFreeBt"); b.push_int(0); b.set_member()
    b.get_var("_root"); b.push_str("_usingFreeSw"); b.push_int(0); b.set_member()

    emit_root_get(b, "freeBtHelper"); b.push_int(1); b.op(0x49); b.jump_if_not("skip_fbt")
    emit_root_get(b, "itemHelper1"); b.push_int(1); b.op(0x49); b.jump_if("skip_fbt")
    b.get_var("_root"); b.push_str("itemHelper1"); b.push_int(1); b.set_member()
    b.get_var("_root"); b.push_str("itemHelper1_grade"); b.push_int(0); b.set_member()
    b.get_var("_root"); b.push_str("_usingFreeBt"); b.push_int(1); b.set_member()

    b.push_str("btg")
    b.push_int(9994); b.push_str("mc_freeBtTag"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("btg"); b.push_str("_x"); b.push_int(232); b.set_member()
    b.get_var("btg"); b.push_str("_y"); b.push_int(108); b.set_member()
    emit_draw_box(b, lambda: b.get_var("btg"), 40, 15, 0xDCFCE7, 0x16A34A, 1, 95)
    emit_make_tf(b, lambda: b.get_var("btg"), "t", 2, 0, 0, 40, 15, "무료", 10, 0x15803D, True, "center")
    b.label("skip_fbt")

    emit_root_get(b, "freeSwHelper"); b.push_int(1); b.op(0x49); b.jump_if_not("skip_fsw")
    emit_root_get(b, "itemHelper2"); b.push_int(1); b.op(0x49); b.jump_if("skip_fsw")
    b.get_var("_root"); b.push_str("itemHelper2"); b.push_int(1); b.set_member()
    b.get_var("_root"); b.push_str("itemHelper2_grade"); b.push_int(0); b.set_member()
    b.get_var("_root"); b.push_str("_usingFreeSw"); b.push_int(1); b.set_member()

    b.push_str("stg")
    b.push_int(9995); b.push_str("mc_freeSwTag"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("stg"); b.push_str("_x"); b.push_int(550); b.set_member()
    b.get_var("stg"); b.push_str("_y"); b.push_int(102); b.set_member()
    emit_draw_box(b, lambda: b.get_var("stg"), 40, 15, 0xDCFCE7, 0x16A34A, 1, 95)
    emit_make_tf(b, lambda: b.get_var("stg"), "t", 2, 0, 0, 40, 15, "무료", 10, 0x15803D, True, "center")
    b.label("skip_fsw")

    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if("mount_lim")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("skip_lim")
    b.label("mount_lim")
    b.push_str("lmc")
    b.push_int(9997); b.push_str("mc_freeTierLimiter"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("lmc"); b.push_str("_lt"); b.push_int(0); b.set_member()
    b.get_var("lmc"); b.push_str("_tinted"); b.push_int(0); b.set_member()
    b.get_var("lmc"); b.push_str("onEnterFrame"); b.def_func_anon(build_free_limiter_enterframe()); b.set_member()
    b.label("skip_lim")

    b.push_str("ot"); emit_root_get(b, "orderHelperTier"); b.op(0x1D)
    b.get_var("ot"); b.push_int(1); b.op(0x48); b.jump_if("all_done")

    b.push_str("ocost"); b.push_int(0); b.op(0x1D)
    b.push_str("ospd"); b.push_int(4); b.op(0x1D)
    b.push_str("oord"); b.push_int(8); b.op(0x1D)
    b.push_str("opack"); b.push_int(22); b.op(0x1D)
    b.push_str("odelv"); b.push_int(18); b.op(0x1D)

    b.get_var("ot"); b.push_int(2); b.op(0x49); b.jump_if_not("chk_t3")
    b.push_str("ocost"); b.push_int(40000); b.op(0x1D)
    b.push_str("ospd"); b.push_int(6); b.op(0x1D)
    b.push_str("oord"); b.push_int(4); b.op(0x1D)
    b.push_str("opack"); b.push_int(12); b.op(0x1D)
    b.push_str("odelv"); b.push_int(10); b.op(0x1D)
    b.jump("pay_ord")

    b.label("chk_t3")
    b.get_var("ot"); b.push_int(3); b.op(0x49); b.jump_if_not("pay_ord")
    b.push_str("ocost"); b.push_int(80000); b.op(0x1D)
    b.push_str("ospd"); b.push_int(9); b.op(0x1D)
    b.push_str("oord"); b.push_int(1); b.op(0x1D)
    b.push_str("opack"); b.push_int(5); b.op(0x1D)
    b.push_str("odelv"); b.push_int(4); b.op(0x1D)

    b.label("pay_ord")
    b.get_var("ocost"); b.push_int(0); b.op(0x67); b.jump_if_not("launch_ord")
    emit_root_get(b, "total_GameMoney"); b.get_var("ocost"); b.op(0x48); b.jump_if("fallback_free")
    b.get_var("_root"); b.push_str("total_GameMoney"); emit_root_get(b, "total_GameMoney"); b.get_var("ocost"); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("today_EmploymentPrice"); emit_root_get(b, "today_EmploymentPrice"); b.get_var("ocost"); b.op(0x47); b.set_member()
    b.jump("launch_ord")

    b.label("fallback_free")
    b.push_str("ot"); b.push_int(1); b.op(0x1D)
    b.push_str("ospd"); b.push_int(4); b.op(0x1D)
    b.push_str("oord"); b.push_int(8); b.op(0x1D)
    b.push_str("opack"); b.push_int(22); b.op(0x1D)
    b.push_str("odelv"); b.push_int(18); b.op(0x1D)

    b.label("launch_ord")
    b.push_str("ow")
    b.push_int(948); b.push_str("mc_orderHelperWrap"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("ow"); b.push_str("_x"); b.push_int(468); b.set_member()
    b.get_var("ow"); b.push_str("_y"); b.push_int(316); b.set_member()
    b.get_var("ow"); b.push_str("boxHoldStat"); b.push_bool(False); b.set_member()

    b.push_str("obg")
    b.push_int(9); b.push_str("tagBg"); b.push_int(2); b.get_var("ow"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("obg"); b.push_str("_x"); b.push_int(-46); b.set_member()
    b.get_var("obg"); b.push_str("_y"); b.push_int(-74); b.set_member()
    emit_draw_box(b, lambda: b.get_var("obg"), 92, 16, 0xFFFFFF, 0x38BDF8, 1, 90)
    emit_make_tf(b, lambda: b.get_var("ow"), "tag", 10, -46, -74, 92, 16, "주문·배달 대기", 9, 0x0F172A, True, "center")

    b.push_str("hmc")
    b.push_int(9998); b.push_str("mc_autoOrderHelper"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("hmc"); b.push_str("_mounted"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_state"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_packStep"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_scan"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_wait"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_dir"); b.push_str("F"); b.set_member()
    b.get_var("hmc"); b.push_str("_tx"); b.push_int(468); b.set_member()
    b.get_var("hmc"); b.push_str("_tier"); b.get_var("ot"); b.set_member()
    b.get_var("hmc"); b.push_str("_speed"); b.get_var("ospd"); b.set_member()
    b.get_var("hmc"); b.push_str("_orderDelay"); b.get_var("oord"); b.set_member()
    b.get_var("hmc"); b.push_str("_packDelay"); b.get_var("opack"); b.set_member()
    b.get_var("hmc"); b.push_str("_deliverDelay"); b.get_var("odelv"); b.set_member()
    b.get_var("hmc"); b.push_str("onEnterFrame"); b.def_func_anon(build_order_helper_enterframe()); b.set_member()

    b.label("all_done")
    return b.finish(with_end=True)


def make_export_assets_tag(pairs):
    buf = bytearray(struct.pack("<H", len(pairs)))
    for cid, name in pairs:
        buf.extend(struct.pack("<H", cid) + name.encode("utf-8") + b"\x00")
    return [56, buf]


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

    # 1) Clone 100% SILENT 1-frame FUNSHOP portraits (122, 265, 308 -> +3000)
    silent_preview_tags = clone_silent_preview_sprites(tags, [122, 265, 308], offset=3000)
    print(f"Cloned silent FUNSHOP preview sprites ({len(silent_preview_tags)} tags, all StartSound stripped)")

    # 2) Clone untouched original boy (c_front/c_left/c_right) into IDs 2690..2887 for Order & Delivery Helper
    #    (while keeping player base character mc_char / Sprite 887 100% original and untouched!)
    boy_helper_tags = clone_boy_helper_sprite(tags, offset=2000)
    print(f"Cloned silent animated helper character ({len(boy_helper_tags)} tags -> Sprite 2887)")

    # 3) On Frame 20 (Store / FUNSHOP): insert silent preview sprites + ExportAssets + FUNSHOP panel DoAction
    store_idx = next(i for i, (t, d) in enumerate(tags) if t == 43 and d.startswith(b"Store\x00"))
    store_show_idx = next(i for i in range(store_idx, len(tags)) if tags[i][0] == 1)
    for off, stg in enumerate(silent_preview_tags):
        tags.insert(store_show_idx + off, stg)
    ins = store_show_idx + len(silent_preview_tags)
    tags.insert(ins, make_export_assets_tag([(3122, "orig_boy"), (3265, "orig_bt"), (3308, "orig_sw")]))
    funshop_bytes = build_funshop_panel_doaction()
    tags.insert(ins + 1, [12, bytearray(funshop_bytes)])

    # 4) On Frame 30 (GameStart):
    #    - Inject GameStart DoAction right after FrameLabel 'GameStart' (before mc_btHelper/mc_swHelper)
    #    - Insert cloned boy helper tags (2690..2887) + ExportAssets orig_box (752) & orig_char (2887) before ShowFrame
    gamestart_idx = next(i for i, (t, d) in enumerate(tags) if t == 43 and d.startswith(b"GameStart\x00"))
    gamestart_bytes = build_gamestart_doaction()
    tags.insert(gamestart_idx + 1, [12, bytearray(gamestart_bytes)])
    f30_show_idx = next(i for i in range(gamestart_idx + 2, len(tags)) if tags[i][0] == 1)
    for off, bt in enumerate(boy_helper_tags):
        tags.insert(f30_show_idx + off, bt)
    tags.insert(f30_show_idx + len(boy_helper_tags), make_export_assets_tag([(752, "orig_box"), (2887, "orig_char")]))

    # 5) Cleanup DoActions + nickname sync + permanent items lock on GameEnd (Frame 50) & Tutorial (Frame 60)
    bc = AS2Builder()
    emit_sync_nickname(bc, "f50")
    emit_keep_permanent_items(bc, "f50")
    for cname in ("mc_autoOrderHelper", "mc_freeTierLimiter", "mc_extraHelperPanel", "mc_freeBtTag", "mc_freeSwTag", "mc_orderHelperWrap"):
        bc.push_int(0); emit_root_get(bc, cname); bc.call_method("removeMovieClip", 0); bc.op(0x17)
    cleanup_bytes = bc.finish(with_end=True)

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
    print(f"Wrote patched SWF (Original Base Character + Silent FUNSHOP + Active Free Helpers): {OUT_SWF} ({len(out_swf):,} bytes)")


if __name__ == "__main__":
    patch_swf()
