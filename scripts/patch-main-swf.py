"""
Patches the original Funcorn Factory v1.1 SWF (funcorn_v1.1.swf) using ONLY genuine original
Funitto vector character sprites & native animations:
  - Preserves original paid Butter/Sweet helper prices (고급 100k/120k, 초급 50k/60k) untouched.
  - Exports original vector sprites via ExportAssets:
      * orig_bt   (Sprite 265: original FUNSHOP Butter Helper)
      * orig_sw   (Sprite 308: original FUNSHOP Sweet Helper)
      * orig_boy  (Sprite 122: original Intro boy character for FUNSHOP card)
      * orig_box  (Sprite 752: original Popcorn Box box1/box2/box3 + mc_funny)
      * orig_char (Sprite 887: original 4-direction animated Funitto character)
  - FUNSHOP (Frame 20 '도우미 구인', x=368, y=362, w=330, h=84):
      3 native Funitto cards displaying the actual original characters with distinct free/tier tints:
      [버터 무료 (초급↓ · 0 fun)]  [달콤 무료 (초급↓ · 0 fun)]  [주문·배달 도우미 (없음 / 무료 0 / 초급 4만 / 고급 8만)]
  - GameStart (Frame 30):
      * Free Butter / Sweet helpers keep the ACTUAL original animated mc_btHelper / mc_swHelper
        visible with real arm/brush/sugar/sleep animations + apprentice Color transform + '무료' badge
        and below-초급 nap rate.
      * Order & Popcorn Delivery Helper uses the ACTUAL original animated character (orig_char)
        with real left/right/front walking animations (c_left / c_right / c_front + char.play())
        carrying a real original popcorn box (orig_box) in a true 4-state workflow:
          State 0 (DECIDE): Priority 1 = take waiting customer's order FIRST; Priority 2 = fetch matching popcorn
          State 1 (WALK_TO_ORDER): physically walks to waiting customer -> takes order (visitorOrder{n} = true)
          State 2 (WALK_TO_TRAY): physically walks to popcorn tray -> packs EXACT ordered size (1/2/3인분)
          State 3 (WALK_TO_DELIVER): physically carries that exact popcorn box to that exact customer -> delivers!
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
    """Apply AS2 Color.setTransform({ra,ga,ba,rb,gb,bb,aa:100,ab:0}) cleanly."""
    # _ct = {ra:..., ga:..., ba:..., rb:..., gb:..., bb:..., aa:100, ab:0}
    b.push_str("_ct")
    for k, v in [("ra", ra), ("ga", ga), ("ba", ba), ("rb", rb), ("gb", gb), ("bb", bb), ("aa", 100), ("ab", 0)]:
        b.push_str(k); b.push_int(v)
    b.push_int(8)
    b.op(0x43)  # InitObject
    b.op(0x1D)

    # _co = new Color(target)
    b.push_str("_co")
    target_fn()
    b.push_int(1)
    b.new_obj("Color", 1)
    b.op(0x1D)

    # _co.setTransform(_ct)
    b.get_var("_ct"); b.push_int(1); b.get_var("_co"); b.call_method("setTransform", 1); b.op(0x17)


def build_funshop_panel_doaction():
    """
    Injected on Frame 20 (Store / FUNSHOP) right before ShowFrame.
    Positioned inside '도우미 구인' below '고용하기' and above '시작하기':
      x = 368, y = 362, w = 330, h = 84
    Uses ACTUAL original Funitto vector sprites:
      - Card 1: orig_bt (Sprite 265) with free mint apprentice tint -> 버터 무료 (초급↓ · 0 fun)
      - Card 2: orig_sw (Sprite 308) with free mint apprentice tint -> 달콤 무료 (초급↓ · 0 fun)
      - Card 3: orig_boy (Sprite 122 stopped at popped-up frame) with live tier tint -> 주문·배달 도우미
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

    b.push_str("pnl")
    b.push_int(9990); b.push_str("mc_extraHelperPanel"); b.push_int(2)
    b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("pnl"); b.push_str("_x"); b.push_int(368); b.set_member()
    b.get_var("pnl"); b.push_str("_y"); b.push_int(362); b.set_member()

    emit_draw_box(b, lambda: b.get_var("pnl"), 330, 84, 0xFFF7FA, 0xF472B6, 2, 100)

    # ---- Card 1: 무료 버터 도우미 (Actual original Butter Helper Sprite 265!) ----
    b.push_str("c1")
    b.push_int(10); b.push_str("cardFreeBt"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c1"); b.push_str("_x"); b.push_int(4); b.set_member()
    b.get_var("c1"); b.push_str("_y"); b.push_int(4); b.set_member()
    # Attach orig_bt (Sprite 265) scaled cleanly and centered inside Card 1
    emit_attach_sprite(b, lambda: b.get_var("c1"), "orig_bt", "pic", 2, 41, 28, 33)
    emit_color_tint(b, lambda: (b.get_var("c1"), b.get_member("pic")), 92, 100, 95, -4, 14, 6)
    emit_make_tf(b, lambda: b.get_var("c1"), "t1", 3, 0, 44, 82, 16, "★ 버터 무료", 10, 0x15803D, True, "center")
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

    # ---- Card 2: 무료 달콤 도우미 (Actual original Sweet Helper Sprite 308!) ----
    b.push_str("c2")
    b.push_int(11); b.push_str("cardFreeSw"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c2"); b.push_str("_x"); b.push_int(90); b.set_member()
    b.get_var("c2"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_attach_sprite(b, lambda: b.get_var("c2"), "orig_sw", "pic", 2, 41, 27, 36)
    emit_color_tint(b, lambda: (b.get_var("c2"), b.get_member("pic")), 92, 100, 95, -4, 14, 6)
    emit_make_tf(b, lambda: b.get_var("c2"), "t1", 3, 0, 44, 82, 16, "★ 달콤 무료", 10, 0x15803D, True, "center")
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

    # ---- Card 3: 주문·배달 도우미 (Actual original Funitto Boy Sprite 122!) ----
    b.push_str("c3")
    b.push_int(12); b.push_str("cardOrd"); b.push_int(2); b.get_var("pnl"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("c3"); b.push_str("_x"); b.push_int(176); b.set_member()
    b.get_var("c3"); b.push_str("_y"); b.push_int(4); b.set_member()
    emit_draw_box(b, lambda: b.get_var("c3"), 150, 76, 0xF0F9FF, 0x38BDF8, 2, 100)

    # Attach original boy sprite (Sprite 122, stopped at frame 48 smiling pose, centered cleanly in left slot!)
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

    # ---- _root.refreshExtraHelperUI() ----
    rb = AS2Builder()

    # Card 1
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

    # Card 2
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

    # Card 3: dynamic tier tint on orig_boy portrait!
    rb.push_str("_c3"); emit_root_get(rb, "mc_extraHelperPanel"); rb.get_member("cardOrd"); rb.op(0x1D)

    emit_root_get(rb, "orderHelperTier"); rb.push_int(3); rb.op(0x49); rb.jump_if("tint_t3")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(2); rb.op(0x49); rb.jump_if("tint_t2")
    emit_root_get(rb, "orderHelperTier"); rb.push_int(1); rb.op(0x49); rb.jump_if("tint_t1")
    # Tier 0 (dimmed neutral)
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

    # Style 4 tier buttons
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
    Keeps the ACTUAL original animated mc_btHelper & mc_swHelper visible with full original
    working & sleeping animations, applies free-tier apprentice mint tint once mounted, and
    triggers slightly more frequent naps than paid 초급 (below-초급 free tier!).
    """
    b = AS2Builder()

    emit_root_get(b, "gameStat"); b.push_str("Playing"); b.op(0x49); b.jump_if_not("lim_done")

    # Apply Color transform once on frame 1 after mc_btHelper / mc_swHelper have mounted!
    b.get_var("_tinted"); b.push_int(1); b.op(0x49); b.jump_if("after_tint")
    b.push_str("_tinted"); b.push_int(1); b.op(0x1D)
    emit_root_get(b, "_usingFreeBt"); b.push_int(1); b.op(0x49); b.jump_if_not("tint_sw")
    emit_color_tint(b, lambda: emit_root_get(b, "mc_btHelper"), 92, 100, 95, -4, 14, 6)
    b.label("tint_sw")
    emit_root_get(b, "_usingFreeSw"); b.push_int(1); b.op(0x49); b.jump_if_not("after_tint")
    emit_color_tint(b, lambda: emit_root_get(b, "mc_swHelper"), 92, 100, 95, -4, 14, 6)
    b.label("after_tint")

    # Periodic below-초급 nap trigger (every 96 frames ~4.0s)
    b.push_str("_lt"); b.get_var("_lt"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_lt"); b.push_int(96); b.op(0x48); b.jump_if("lim_done")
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


def build_order_helper_enterframe():
    """
    True 4-state physical walking + order-first + exact-order delivery AI for mc_orderHelperWrap
    (using ACTUAL original animated Sprite 887 'orig_char' + original Sprite 752 'orig_box'!):

      State 0 (DECIDE):
        Priority 1 -> Find waiting customer whose order has NOT been taken (stat=='stay' && !visitorOrder{n})
                      -> walk to customer slot n (State 1: WALK_TO_ORDER)
        Priority 2 -> Find ordered customer (stat=='stay' && visitorOrder{n}==true && !visitorGetBox{n} && !mc_sellBox{n}._visible)
                      whose exact order size ord (1/2/3) is available in mc_fnTray AND matching box in inventory
                      -> walk to popcorn tray x=540 (State 2: WALK_TO_TRAY)
        Otherwise  -> walk to standby x=468, face front ('배달 대기')

      State 1 (WALK_TO_ORDER):
        Physically walks left/right with real walking legs to mc_sellBox{_targetSlot}._x!
        Arrives -> faces customer (c_front), waits _workDelay -> takes order (_root['visitorOrder'+slot] = true)!
        Returns to State 0.

      State 2 (WALK_TO_TRAY):
        Physically walks right with real walking legs to popcorn tray (x=540)!
        Arrives -> waits _workDelay -> re-verifies customer still waiting + !hoseWorking + tray.num >= _targetOrd + box > 0
        -> deducts 1 real box + pulls _targetOrd real servings from mc_fnTray
        -> displays carryBox (orig_box: box1/box2/box3 filled with real popcorn!) in helper's hands
        -> switches to State 3 (WALK_TO_DELIVER) heading to mc_sellBox{_targetSlot}._x!

      State 3 (WALK_TO_DELIVER):
        Physically walks left carrying visible popcorn box to mc_sellBox{_targetSlot}._x!
        Arrives -> faces customer (c_front), hides carryBox, places exact matching box onto mc_sellBox{slot}
        (or if that slot filled/left while walking, checks for another customer wanting the exact same _targetOrd!),
        plays giveFunny sound, returns to State 0!
    """
    b = AS2Builder()

    emit_root_get(b, "gameStat"); b.push_str("Playing"); b.op(0x49); b.jump_if_not("eh_done")

    # Local ref to wrapper clip: w = _root.mc_orderHelperWrap
    b.push_str("w"); emit_root_get(b, "mc_orderHelperWrap"); b.op(0x1D)

    # One-time setup on first Playing frame (since orig_char / orig_box are defined on Frame 30!)
    b.get_var("_mounted"); b.push_int(1); b.op(0x49); b.jump_if("is_mounted")
    b.push_str("_mounted"); b.push_int(1); b.op(0x1D)

    # Attach actual original animated character (orig_char = Sprite 887) inside w!
    b.push_int(1); b.push_str("body"); b.push_str("orig_char"); b.push_int(3); b.get_var("w"); b.call_method("attachMovie", 3); b.op(0x17)
    b.push_str("c_front"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_int(1); b.push_int(1); b.get_var("w"); b.get_member("body"); b.get_member("char"); b.call_method("gotoAndStop", 1); b.op(0x17)

    # Apply distinct uniform tint by tier so player & helper are clearly distinguishable
    b.get_var("_tier"); b.push_int(3); b.op(0x49); b.jump_if("mt_t3")
    b.get_var("_tier"); b.push_int(2); b.op(0x49); b.jump_if("mt_t2")
    # Tier 1 무료: Soft mint apprentice uniform tint (natural skin tone preserved)
    emit_color_tint(b, lambda: (b.get_var("w"), b.get_member("body")), 92, 100, 94, -4, 14, 6)
    b.jump("mt_box")
    b.label("mt_t2")
    # Tier 2 초급: Sky-blue uniform tint
    emit_color_tint(b, lambda: (b.get_var("w"), b.get_member("body")), 90, 96, 100, -4, 8, 22)
    b.jump("mt_box")
    b.label("mt_t3")
    # Tier 3 고급: Warm gold/pink ace uniform tint
    emit_color_tint(b, lambda: (b.get_var("w"), b.get_member("body")), 100, 92, 96, 18, 4, 12)

    b.label("mt_box")
    # Attach actual original popcorn box (orig_box = Sprite 752) in hands!
    b.push_int(5); b.push_str("carryBox"); b.push_str("orig_box"); b.push_int(3); b.get_var("w"); b.call_method("attachMovie", 3); b.op(0x17)
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_x"); b.push_int(0); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_y"); b.push_int(8); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_xscale"); b.push_int(85); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_yscale"); b.push_int(85); b.set_member()
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_visible"); b.push_bool(False); b.set_member()

    b.label("is_mounted")

    # Compute maxT = (itemFunction7 > 0) ? 5 : 4
    emit_root_get(b, "itemFunction7"); b.push_int(0); b.op(0x67); b.jump_if("mt5")
    b.push_str("maxT"); b.push_int(4); b.op(0x1D); b.jump("mt_done")
    b.label("mt5")
    b.push_str("maxT"); b.push_int(5); b.op(0x1D)
    b.label("mt_done")

    # ---- Helper subroutine: smooth horizontal movement toward _tx with REAL walking legs ----
    # dx = _tx - w._x
    b.push_str("dx"); b.get_var("_tx"); b.get_var("w"); b.get_member("_x"); b.op(0x0B); b.op(0x1D)
    b.push_str("_arrived"); b.push_int(0); b.op(0x1D)

    # If dx > _speed -> step right
    b.get_var("dx"); b.get_var("_speed"); b.op(0x67); b.jump_if("step_right")
    # If dx < -_speed -> step left
    b.get_var("dx"); b.push_int(0); b.get_var("_speed"); b.op(0x0B); b.op(0x48); b.jump_if("step_left")

    # Arrived! Snap to _tx, face front, stop walking legs
    b.get_var("w"); b.push_str("_x"); b.get_var("_tx"); b.set_member()
    b.push_str("_arrived"); b.push_int(1); b.op(0x1D)
    b.get_var("_dir"); b.push_str("F"); b.op(0x49); b.jump_if("stop_legs")
    b.push_str("_dir"); b.push_str("F"); b.op(0x1D)
    b.push_str("c_front"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.label("stop_legs")
    b.push_int(1); b.push_int(1); b.get_var("w"); b.get_member("body"); b.get_member("char"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.jump("move_done")

    b.label("step_right")
    b.get_var("w"); b.push_str("_x"); b.get_var("w"); b.get_member("_x"); b.get_var("_speed"); b.op(0x47); b.set_member()
    b.get_var("_dir"); b.push_str("R"); b.op(0x49); b.jump_if("play_legs")
    b.push_str("_dir"); b.push_str("R"); b.op(0x1D)
    b.push_str("c_right"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.jump("play_legs")

    b.label("step_left")
    b.get_var("w"); b.push_str("_x"); b.get_var("w"); b.get_member("_x"); b.get_var("_speed"); b.op(0x0B); b.set_member()
    b.get_var("_dir"); b.push_str("L"); b.op(0x49); b.jump_if("play_legs")
    b.push_str("_dir"); b.push_str("L"); b.op(0x1D)
    b.push_str("c_left"); b.push_int(1); b.get_var("w"); b.get_member("body"); b.call_method("gotoAndStop", 1); b.op(0x17)

    b.label("play_legs")
    # Trigger walking cycle on body.char!
    b.get_var("w"); b.get_member("body"); b.get_member("char"); b.get_member("_currentframe")
    b.push_int(1); b.op(0x49); b.jump_if_not("move_done")
    b.push_int(0); b.get_var("w"); b.get_member("body"); b.get_member("char"); b.call_method("play", 0); b.op(0x17)

    b.label("move_done")

    # ---- STATE MACHINE DISPATCH ----
    b.get_var("_state"); b.push_int(1); b.op(0x49); b.jump_if("st_order")
    b.get_var("_state"); b.push_int(2); b.op(0x49); b.jump_if("st_tray")
    b.get_var("_state"); b.push_int(3); b.op(0x49); b.jump_if("st_deliver")

    # ==================== STATE 0: DECIDE (ORDER FIRST, THEN MATCH-ORDER DELIVERY!) ====================
    # Throttle scan lightly (every 6 frames)
    b.push_str("_scan"); b.get_var("_scan"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_scan"); b.push_int(6); b.op(0x48); b.jump_if("eh_done")
    b.push_str("_scan"); b.push_int(0); b.op(0x1D)

    # PRIORITY 1: Find any waiting customer who hasn't ordered yet! (주문을 먼저 받기!)
    b.push_str("n"); b.push_int(1); b.op(0x1D)
    b.label("p1_loop")
    b.get_var("n"); b.get_var("maxT"); b.op(0x67); b.jump_if("p1_end")
    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "n"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("p1_next")
    emit_root_get_dyn(b, "visitorOrder", "n"); b.push_bool(True); b.op(0x49); b.jump_if("p1_next")

    # Found customer waiting to order -> walk to their counter seat!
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

    # PRIORITY 2: Find ordered customer whose EXACT ordered size is ready in mc_fnTray + matching box in stock!
    b.push_str("n"); b.push_int(1); b.op(0x1D)
    b.label("p2_loop")
    b.get_var("n"); b.get_var("maxT"); b.op(0x67); b.jump_if("p2_idle")

    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "n"); b.op(0x1D)
    b.push_str("mcBox"); emit_root_get_dyn(b, "mc_sellBox", "n"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("p2_next")
    emit_root_get_dyn(b, "visitorOrder", "n"); b.push_bool(True); b.op(0x49); b.jump_if_not("p2_next")
    emit_root_get_dyn(b, "visitorGetBox", "n"); b.push_bool(True); b.op(0x49); b.jump_if("p2_next")
    b.get_var("mcBox"); b.get_member("_visible"); b.push_bool(True); b.op(0x49); b.jump_if("p2_next")

    # Read exact order count from mc.mc_stayGauge.mc_fnicon._currentframe (10=1, 20=2, 30=3)
    b.push_str("ff")
    b.get_var("mc"); b.get_member("mc_stayGauge"); b.get_member("mc_fnicon"); b.get_member("_currentframe")
    b.op(0x1D)
    b.get_var("ff"); b.push_int(10); b.op(0x48); b.jump_if("p2_next")
    b.get_var("ff"); b.push_int(30); b.op(0x48); b.jump_if("p2_o2")
    b.push_str("ord"); b.push_int(3); b.op(0x1D); b.jump("p2_chk")
    b.label("p2_o2")
    b.get_var("ff"); b.push_int(20); b.op(0x48); b.jump_if("p2_o1")
    b.push_str("ord"); b.push_int(2); b.op(0x1D); b.jump("p2_chk")
    b.label("p2_o1")
    b.push_str("ord"); b.push_int(1); b.op(0x1D)

    b.label("p2_chk")
    # Check tray has enough servings for this exact order
    emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.get_var("ord"); b.op(0x48); b.jump_if("p2_next")
    # Check matching box size stock
    b.get_var("ord"); b.push_int(3); b.op(0x49); b.jump_if("p2_b3")
    b.get_var("ord"); b.push_int(2); b.op(0x49); b.jump_if("p2_b2")
    emit_root_get(b, "itemMaterial5"); b.push_int(1); b.op(0x48); b.jump_if("p2_next"); b.jump("p2_go")
    b.label("p2_b2")
    emit_root_get(b, "itemMaterial4"); b.push_int(1); b.op(0x48); b.jump_if("p2_next"); b.jump("p2_go")
    b.label("p2_b3")
    emit_root_get(b, "itemMaterial3"); b.push_int(1); b.op(0x48); b.jump_if("p2_next")

    b.label("p2_go")
    # Head to popcorn tray to pack EXACT ordered size for _targetSlot!
    b.push_str("_targetSlot"); b.get_var("n"); b.op(0x1D)
    b.push_str("_targetOrd"); b.get_var("ord"); b.op(0x1D)
    b.push_str("_tx"); b.push_int(540); b.op(0x1D)
    b.push_str("_wait"); b.push_int(0); b.op(0x1D)
    b.push_str("_state"); b.push_int(2); b.op(0x1D)
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.get_var("ord"); b.push_str("인분 담으러!"); b.op(0x47); b.set_member()
    b.jump("eh_done")

    b.label("p2_next")
    b.push_str("n"); b.get_var("n"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("p2_loop")

    b.label("p2_idle")
    b.push_str("_tx"); b.push_int(468); b.op(0x1D)
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("주문·배달 대기"); b.set_member()
    b.jump("eh_done")

    # ==================== STATE 1: WALK_TO_ORDER -> TAKE ORDER ====================
    b.label("st_order")
    b.get_var("_arrived"); b.push_int(1); b.op(0x49); b.jump_if_not("eh_done")
    b.push_str("_wait"); b.get_var("_wait"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_wait"); b.get_var("_workDelay"); b.op(0x48); b.jump_if("eh_done")

    # Take order if customer is still standing there waiting!
    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "_targetSlot"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("ord_back0")
    b.get_var("_root"); b.push_str("visitorOrder"); b.get_var("_targetSlot"); b.op(0x47); b.push_bool(True); b.set_member()
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.push_str("주문 완료!"); b.set_member()
    b.label("ord_back0")
    b.push_str("_state"); b.push_int(0); b.op(0x1D)
    b.jump("eh_done")

    # ==================== STATE 2: WALK_TO_TRAY -> PACK EXACT ORDERED POPCORN ====================
    b.label("st_tray")
    b.get_var("_arrived"); b.push_int(1); b.op(0x49); b.jump_if_not("eh_done")
    b.push_str("_wait"); b.get_var("_wait"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.get_var("_wait"); b.get_var("_workDelay"); b.op(0x48); b.jump_if("eh_done")

    # Wait if player is currently using hose
    emit_root_get(b, "mc_fnTray"); b.get_member("hoseWorking"); b.push_bool(True); b.op(0x49); b.jump_if("eh_done")

    # Re-verify customer still waiting & ordered & box not already placed
    b.push_str("mc"); emit_root_get_dyn(b, "mc_visitor", "_targetSlot"); b.op(0x1D)
    b.push_str("mcBox"); emit_root_get_dyn(b, "mc_sellBox", "_targetSlot"); b.op(0x1D)
    b.get_var("mc"); b.get_member("stat"); b.push_str("stay"); b.op(0x49); b.jump_if_not("tray_abort")
    emit_root_get_dyn(b, "visitorOrder", "_targetSlot"); b.push_bool(True); b.op(0x49); b.jump_if_not("tray_abort")
    emit_root_get_dyn(b, "visitorGetBox", "_targetSlot"); b.push_bool(True); b.op(0x49); b.jump_if("tray_abort")
    b.get_var("mcBox"); b.get_member("_visible"); b.push_bool(True); b.op(0x49); b.jump_if("tray_abort")

    # Re-verify tray servings & box stock
    emit_root_get(b, "mc_fnTray"); b.get_member("num"); b.get_var("_targetOrd"); b.op(0x48); b.jump_if("tray_abort")

    b.get_var("_targetOrd"); b.push_int(3); b.op(0x49); b.jump_if("tb_3")
    b.get_var("_targetOrd"); b.push_int(2); b.op(0x49); b.jump_if("tb_2")
    # ord == 1 (소)
    emit_root_get(b, "itemMaterial5"); b.push_int(1); b.op(0x48); b.jump_if("tray_abort")
    b.get_var("_root"); b.push_str("itemMaterial5"); emit_root_get(b, "itemMaterial5"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum1"); emit_root_get(b, "usedBoxNum1"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial5"); b.push_int(0); b.op(0x49); b.jump_if_not("tb_done")
    emit_root_get(b, "mc_getBox1"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    b.jump("tb_done")

    b.label("tb_2")
    emit_root_get(b, "itemMaterial4"); b.push_int(1); b.op(0x48); b.jump_if("tray_abort")
    b.get_var("_root"); b.push_str("itemMaterial4"); emit_root_get(b, "itemMaterial4"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum2"); emit_root_get(b, "usedBoxNum2"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial4"); b.push_int(0); b.op(0x49); b.jump_if_not("tb_done")
    emit_root_get(b, "mc_getBox2"); b.push_str("_visible"); b.push_bool(False); b.set_member()
    b.jump("tb_done")

    b.label("tb_3")
    emit_root_get(b, "itemMaterial3"); b.push_int(1); b.op(0x48); b.jump_if("tray_abort")
    b.get_var("_root"); b.push_str("itemMaterial3"); emit_root_get(b, "itemMaterial3"); b.push_int(1); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("usedBoxNum3"); emit_root_get(b, "usedBoxNum3"); b.push_int(1); b.op(0x47); b.set_member()
    emit_root_get(b, "itemMaterial3"); b.push_int(0); b.op(0x49); b.jump_if_not("tb_done")
    emit_root_get(b, "mc_getBox3"); b.push_str("_visible"); b.push_bool(False); b.set_member()

    b.label("tb_done")
    # Pull _targetOrd servings from mc_fnTray into _carryQual & _carryFrames
    b.push_str("_carryQual"); b.push_int(0); b.op(0x1D)
    b.push_str("_carryFrames"); b.push_int(0); b.op(0x42); b.op(0x1D)
    b.push_str("s"); b.push_int(0); b.op(0x1D)

    b.label("tp_loop")
    b.get_var("s"); b.get_var("_targetOrd"); b.op(0x48); b.jump_if_not("tp_end")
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

    b.push_str("s"); b.get_var("s"); b.push_int(1); b.op(0x47); b.op(0x1D)
    b.jump("tp_loop")
    b.label("tp_end")

    # Show REAL original popcorn box in helper's hands matching _targetOrd!
    b.push_str("cb"); b.get_var("w"); b.get_member("carryBox"); b.op(0x1D)
    b.push_str("box"); b.get_var("_targetOrd"); b.op(0x47); b.push_int(1); b.get_var("cb"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.push_str("funny"); b.get_var("_targetOrd"); b.op(0x47); b.push_str("_"); b.op(0x47); b.get_var("_targetOrd"); b.op(0x47)
    b.push_int(1); b.get_var("cb"); b.get_member("mc_funny"); b.call_method("gotoAndStop", 1); b.op(0x17)
    b.get_var("cb"); b.push_str("_visible"); b.push_bool(True); b.set_member()

    # Now walk to customer _targetSlot to deliver!
    b.push_str("_tx"); emit_root_get_dyn(b, "mc_sellBox", "_targetSlot"); b.get_member("_x"); b.op(0x1D)
    b.push_str("_wait"); b.push_int(0); b.op(0x1D)
    b.push_str("_state"); b.push_int(3); b.op(0x1D)
    b.get_var("w"); b.get_member("tag"); b.push_str("text"); b.get_var("_targetOrd"); b.push_str("인분 배달중!"); b.op(0x47); b.set_member()
    b.jump("eh_done")

    b.label("tray_abort")
    b.push_str("_state"); b.push_int(0); b.op(0x1D)
    b.jump("eh_done")

    # ==================== STATE 3: WALK_TO_DELIVER -> SET EXACT BOX ON CUSTOMER'S COUNTER ====================
    b.label("st_deliver")
    b.get_var("_arrived"); b.push_int(1); b.op(0x49); b.jump_if_not("eh_done")

    # Hide carryBox in hands
    b.get_var("w"); b.get_member("carryBox"); b.push_str("_visible"); b.push_bool(False); b.set_member()

    # Verify target slot is still open & matches _targetOrd; if not, check if any other slot wants _targetOrd!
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
    """
    Runs on Frame 30 (GameStart) right after FrameLabel 'GameStart' (before mc_btHelper/mc_swHelper mount):
    1. Cleans up FUNSHOP panel & old clips
    2. Activates original mc_btHelper / mc_swHelper in free below-초급 mode (grade=0 + mint tint + '무료' tag)
    3. Deducts paid Order/Delivery fee if selected, creates mc_orderHelperWrap (depth 948) and
       mounts the 4-state physical walking + order-first + exact-delivery controller!
    """
    b = AS2Builder()

    for cname in ("mc_extraHelperPanel", "mc_autoOrderHelper", "mc_freeTierLimiter", "mc_freeBtTag", "mc_freeSwTag", "mc_orderHelperWrap"):
        b.push_int(0); emit_root_get(b, cname); b.call_method("removeMovieClip", 0); b.op(0x17)

    b.get_var("_root"); b.push_str("_usingFreeBt"); b.push_int(0); b.set_member()
    b.get_var("_root"); b.push_str("_usingFreeSw"); b.push_int(0); b.set_member()

    # --- Free Butter Helper (keeps REAL animated mc_btHelper visible + '무료' tag!) ---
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

    # --- Free Sweet Helper (keeps REAL animated mc_swHelper visible + '무료' tag!) ---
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

    # Mount free-tier tint + nap limiter if either free helper is active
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

    # --- Order & Delivery Helper (Real Animated Original Funitto Character!) ---
    b.push_str("ot"); emit_root_get(b, "orderHelperTier"); b.op(0x1D)
    b.get_var("ot"); b.push_int(1); b.op(0x48); b.jump_if("all_done")

    b.push_str("ocost"); b.push_int(0); b.op(0x1D)
    b.push_str("ospd"); b.push_int(3); b.op(0x1D)   # Tier 1 무료: slow walk (3px/f)
    b.push_str("odel"); b.push_int(28); b.op(0x1D)  # Tier 1 무료: 1.2s pause

    b.get_var("ot"); b.push_int(2); b.op(0x49); b.jump_if_not("chk_t3")
    b.push_str("ocost"); b.push_int(40000); b.op(0x1D)
    b.push_str("ospd"); b.push_int(6); b.op(0x1D)   # Tier 2 초급: brisk walk (6px/f)
    b.push_str("odel"); b.push_int(10); b.op(0x1D)  # Tier 2 초급: 0.4s pause
    b.jump("pay_ord")

    b.label("chk_t3")
    b.get_var("ot"); b.push_int(3); b.op(0x49); b.jump_if_not("pay_ord")
    b.push_str("ocost"); b.push_int(80000); b.op(0x1D)
    b.push_str("ospd"); b.push_int(10); b.op(0x1D)  # Tier 3 고급: dash (10px/f)
    b.push_str("odel"); b.push_int(3); b.op(0x1D)   # Tier 3 고급: instant!

    b.label("pay_ord")
    b.get_var("ocost"); b.push_int(0); b.op(0x67); b.jump_if_not("launch_ord")
    emit_root_get(b, "total_GameMoney"); b.get_var("ocost"); b.op(0x48); b.jump_if("fallback_free")
    b.get_var("_root"); b.push_str("total_GameMoney"); emit_root_get(b, "total_GameMoney"); b.get_var("ocost"); b.op(0x0B); b.set_member()
    b.get_var("_root"); b.push_str("today_EmploymentPrice"); emit_root_get(b, "today_EmploymentPrice"); b.get_var("ocost"); b.op(0x47); b.set_member()
    b.jump("launch_ord")

    b.label("fallback_free")
    b.push_str("ot"); b.push_int(1); b.op(0x1D)
    b.push_str("ospd"); b.push_int(3); b.op(0x1D)
    b.push_str("odel"); b.push_int(28); b.op(0x1D)

    b.label("launch_ord")
    # Create isolated character wrapper at depth 948 (right beside mc_char at 950, behind counter at 1128!)
    b.push_str("ow")
    b.push_int(948); b.push_str("mc_orderHelperWrap"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("ow"); b.push_str("_x"); b.push_int(468); b.set_member()
    b.get_var("ow"); b.push_str("_y"); b.push_int(316); b.set_member()
    # Isolated helper boxHoldStat=false so Sprite 778 inside orig_char never collides with player's boxHoldStat!
    b.get_var("ow"); b.push_str("boxHoldStat"); b.push_bool(False); b.set_member()
    # Clean status badge well above spiky hair (-76 px)
    b.push_str("obg")
    b.push_int(9); b.push_str("tagBg"); b.push_int(2); b.get_var("ow"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("obg"); b.push_str("_x"); b.push_int(-42); b.set_member()
    b.get_var("obg"); b.push_str("_y"); b.push_int(-74); b.set_member()
    emit_draw_box(b, lambda: b.get_var("obg"), 84, 16, 0xFFFFFF, 0x38BDF8, 1, 90)
    emit_make_tf(b, lambda: b.get_var("ow"), "tag", 10, -42, -74, 84, 16, "주문·배달 대기", 9, 0x0F172A, True, "center")

    # Mount 4-state AI controller
    b.push_str("hmc")
    b.push_int(9998); b.push_str("mc_autoOrderHelper"); b.push_int(2); b.get_var("_root"); b.call_method("createEmptyMovieClip", 2)
    b.op(0x1D)
    b.get_var("hmc"); b.push_str("_mounted"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_state"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_scan"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_wait"); b.push_int(0); b.set_member()
    b.get_var("hmc"); b.push_str("_dir"); b.push_str("F"); b.set_member()
    b.get_var("hmc"); b.push_str("_tx"); b.push_int(468); b.set_member()
    b.get_var("hmc"); b.push_str("_tier"); b.get_var("ot"); b.set_member()
    b.get_var("hmc"); b.push_str("_speed"); b.get_var("ospd"); b.set_member()
    b.get_var("hmc"); b.push_str("_workDelay"); b.get_var("odel"); b.set_member()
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

    # 1) Export original Intro boy (122) + FUNSHOP Butter (265) & Sweet (308) on Frame 20 before ShowFrame
    store_idx = next(i for i, (t, d) in enumerate(tags) if t == 43 and d.startswith(b"Store\x00"))
    store_show_idx = next(i for i in range(store_idx, len(tags)) if tags[i][0] == 1)
    tags.insert(store_show_idx, make_export_assets_tag([(122, "orig_boy"), (265, "orig_bt"), (308, "orig_sw")]))
    funshop_bytes = build_funshop_panel_doaction()
    tags.insert(store_show_idx + 1, [12, bytearray(funshop_bytes)])
    print(f"Exported orig_boy/orig_bt/orig_sw & injected FUNSHOP panel ({len(funshop_bytes)} bytes)")

    # 2) On Frame 30 (GameStart):
    #    - Inject GameStart DoAction right after FrameLabel 'GameStart' (before mc_btHelper/mc_swHelper)
    #    - Export orig_box (752) & orig_char (887) right before Frame 30's ShowFrame (after both are defined!)
    gamestart_idx = next(i for i, (t, d) in enumerate(tags) if t == 43 and d.startswith(b"GameStart\x00"))
    gamestart_bytes = build_gamestart_doaction()
    tags.insert(gamestart_idx + 1, [12, bytearray(gamestart_bytes)])
    f30_show_idx = next(i for i in range(gamestart_idx + 2, len(tags)) if tags[i][0] == 1)
    tags.insert(f30_show_idx, make_export_assets_tag([(752, "orig_box"), (887, "orig_char")]))
    print(f"Injected GameStart animated helper DoAction ({len(gamestart_bytes)} bytes) & exported orig_box/orig_char")

    # 3) Cleanup DoActions on GameEnd (Frame 50) & Tutorial (Frame 60)
    bc = AS2Builder()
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
    print(f"Wrote patched SWF (100% original vector characters): {OUT_SWF} ({len(out_swf):,} bytes)")


if __name__ == "__main__":
    patch_swf()
