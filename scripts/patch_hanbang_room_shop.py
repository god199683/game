"""
Patch Hanbang Blues SWFs (normal, Easy, SE) so the in-game Item Shop (mc_shopwin -> ItemShop)
can be opened directly from "나의 집" (mc_myroom) at any time via a matching traditional jar button
("아이템 상점") placed next to "마을로 나가기".

Idempotent: strips any previous __HANBANG_ROOM_SHOP_PATCH__ DoAction tag before inserting fresh bytecode.
"""
import struct
import zlib
from pathlib import Path

MARKER = "__HANBANG_ROOM_SHOP_PATCH__"

# --- Minimal, exact AS2 (SWF v8, UTF-8) bytecode builder ---
OP_END = 0x00
OP_ADD2 = 0x47
OP_LESS2 = 0x48
OP_EQUALS2 = 0x49
OP_GREATER = 0x67
OP_NOT = 0x12
OP_POP = 0x17
OP_GETVAR = 0x1C
OP_SETVAR = 0x1D
OP_DEFINELOCAL = 0x3C
OP_CALLFUNC = 0x3D
OP_RETURN = 0x3E
OP_NEWOBJ = 0x40
OP_GETMEM = 0x4E
OP_SETMEM = 0x4F
OP_CALLMETH = 0x52
OP_PUSH = 0x96
OP_JUMP = 0x99
OP_IF = 0x9D
OP_DEFFUNC = 0x9B


class Asm:
    def __init__(self):
        self.buf = bytearray()

    def op(self, code):
        self.buf.append(code)
        return self

    def raw(self, data: bytes):
        self.buf.extend(data)
        return self

    def push_str(self, s: str):
        b = b"\x00" + s.encode("utf-8") + b"\x00"
        self.buf.append(OP_PUSH)
        self.buf.extend(struct.pack("<H", len(b)))
        self.buf.extend(b)
        return self

    def push_int(self, n: int):
        b = b"\x07" + struct.pack("<i", int(n))
        self.buf.append(OP_PUSH)
        self.buf.extend(struct.pack("<H", len(b)))
        self.buf.extend(b)
        return self

    def push_double(self, d: float):
        raw_d = struct.pack("<d", float(d))
        # SWF double stores high 32 bits first, then low 32 bits
        b = b"\x06" + raw_d[4:8] + raw_d[0:4]
        self.buf.append(OP_PUSH)
        self.buf.extend(struct.pack("<H", len(b)))
        self.buf.extend(b)
        return self

    def push_bool(self, val: bool):
        b = bytes([5, 1 if val else 0])
        self.buf.append(OP_PUSH)
        self.buf.extend(struct.pack("<H", len(b)))
        self.buf.extend(b)
        return self

    def push_undef(self):
        b = bytes([3])
        self.buf.append(OP_PUSH)
        self.buf.extend(struct.pack("<H", len(b)))
        self.buf.extend(b)
        return self

    def get_var(self, name: str):
        return self.push_str(name).op(OP_GETVAR)

    def get_path(self, *parts: str):
        self.get_var(parts[0])
        for p in parts[1:]:
            self.push_str(p).op(OP_GETMEM)
        return self

    def set_member(self, obj_emitter, prop: str, val_emitter):
        obj_emitter(self)
        self.push_str(prop)
        val_emitter(self)
        self.op(OP_SETMEM)
        return self

    def call_method(self, obj_emitter, method: str, args_emitters=(), pop=True):
        # Push args in reverse order, then argc, then obj, then method name, then CallMethod
        for ae in reversed(args_emitters):
            ae(self)
        self.push_int(len(args_emitters))
        obj_emitter(self)
        self.push_str(method)
        self.op(OP_CALLMETH)
        if pop:
            self.op(OP_POP)
        return self

    def call_func(self, fn_name: str, args_emitters=(), pop=True):
        for ae in reversed(args_emitters):
            ae(self)
        self.push_int(len(args_emitters))
        self.push_str(fn_name)
        self.op(OP_CALLFUNC)
        if pop:
            self.op(OP_POP)
        return self

    def new_obj(self, cls_name: str, args_emitters=()):
        for ae in reversed(args_emitters):
            ae(self)
        self.push_int(len(args_emitters))
        self.push_str(cls_name)
        self.op(OP_NEWOBJ)
        return self

    def def_func(self, name: str, params, body_bytes: bytes):
        hdr = bytearray()
        hdr.extend(name.encode("utf-8") + b"\x00")
        hdr.extend(struct.pack("<H", len(params)))
        for p in params:
            hdr.extend(p.encode("utf-8") + b"\x00")
        hdr.extend(struct.pack("<H", len(body_bytes)))
        self.buf.append(OP_DEFFUNC)
        self.buf.extend(struct.pack("<H", len(hdr)))
        self.buf.extend(hdr)
        self.buf.extend(body_bytes)
        return self

    def if_block(self, cond_emitter, then_bytes: bytes, else_bytes: bytes = b""):
        # Emit cond; Not; If -> skip_then; then_bytes; [Jump -> end; else_bytes]
        cond_emitter(self)
        self.op(OP_NOT)
        if else_bytes:
            # skip_then jumps past then_bytes + 5-byte Jump
            skip_len = len(then_bytes) + 5
            self.buf.append(OP_IF)
            self.buf.extend(struct.pack("<Hh", 2, skip_len))
            self.buf.extend(then_bytes)
            self.buf.append(OP_JUMP)
            self.buf.extend(struct.pack("<Hh", 2, len(else_bytes)))
            self.buf.extend(else_bytes)
        else:
            self.buf.append(OP_IF)
            self.buf.extend(struct.pack("<Hh", 2, len(then_bytes)))
            self.buf.extend(then_bytes)
        return self

    def bytes(self) -> bytes:
        return bytes(self.buf)


def build_draw_state_body() -> bytes:
    """
    drawState(isOver): draws a warm amber/gold traditional Korean ceramic jar button
    matching Hanbang Blues' "마을로 나가기" pot button.
    """
    a = Asm()

    # this.clear();
    a.call_method(lambda x: x.get_var("this"), "clear")

    # Local color vars based on isOver
    t_over = Asm()
    t_over.push_str("fillCol").push_int(0xFFE484).op(OP_DEFINELOCAL)
    t_over.push_str("rimCol").push_int(0xFFF6C2).op(OP_DEFINELOCAL)
    t_over.push_str("darkCol").push_int(0xC27B18).op(OP_DEFINELOCAL)

    t_norm = Asm()
    t_norm.push_str("fillCol").push_int(0xF3BE4F).op(OP_DEFINELOCAL)
    t_norm.push_str("rimCol").push_int(0xFDE294).op(OP_DEFINELOCAL)
    t_norm.push_str("darkCol").push_int(0x9E5E10).op(OP_DEFINELOCAL)

    a.if_block(lambda x: x.get_var("isOver").push_bool(True).op(OP_EQUALS2), t_over.bytes(), t_norm.bytes())

    me = lambda x: x.get_var("this")

    # 1. Soft floor shadow ellipse
    a.call_method(me, "beginFill", [lambda x: x.push_int(0x000000), lambda x: x.push_int(24)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-42), lambda x: x.push_int(33)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(46), lambda x: x.push_int(42), lambda x: x.push_int(33)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(22), lambda x: x.push_int(-42), lambda x: x.push_int(33)])
    a.call_method(me, "endFill")

    # 2. Jar body silhouette
    a.call_method(me, "lineStyle", [lambda x: x.push_double(2.5), lambda x: x.push_int(0x3B2310), lambda x: x.push_int(100)])
    a.call_method(me, "beginFill", [lambda x: x.get_var("fillCol"), lambda x: x.push_int(100)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-25), lambda x: x.push_int(-29)])
    a.call_method(me, "lineTo", [lambda x: x.push_int(25), lambda x: x.push_int(-29)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(45), lambda x: x.push_int(-20), lambda x: x.push_int(45), lambda x: x.push_int(4)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(45), lambda x: x.push_int(34), lambda x: x.push_int(0), lambda x: x.push_int(34)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-45), lambda x: x.push_int(34), lambda x: x.push_int(-45), lambda x: x.push_int(4)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-45), lambda x: x.push_int(-20), lambda x: x.push_int(-25), lambda x: x.push_int(-29)])
    a.call_method(me, "endFill")

    # 3. Top opening rim (matching the grey pot rim of 마을로 나가기)
    a.call_method(me, "lineStyle", [lambda x: x.push_double(2.0), lambda x: x.push_int(0x3B2310), lambda x: x.push_int(100)])
    a.call_method(me, "beginFill", [lambda x: x.get_var("darkCol"), lambda x: x.push_int(100)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-23), lambda x: x.push_int(-25)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(-33), lambda x: x.push_int(23), lambda x: x.push_int(-25)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(-17), lambda x: x.push_int(-23), lambda x: x.push_int(-25)])
    a.call_method(me, "endFill")

    # 4. Warm ceramic shoulder highlight
    a.call_method(me, "lineStyle", [lambda x: x.push_int(0), lambda x: x.push_int(0), lambda x: x.push_int(0)])
    a.call_method(me, "beginFill", [lambda x: x.get_var("rimCol"), lambda x: x.push_int(60)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-34), lambda x: x.push_int(-8)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-27), lambda x: x.push_int(-21), lambda x: x.push_int(-13), lambda x: x.push_int(-18)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-23), lambda x: x.push_int(-8), lambda x: x.push_int(-27), lambda x: x.push_int(4)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-36), lambda x: x.push_int(2), lambda x: x.push_int(-34), lambda x: x.push_int(-8)])
    a.call_method(me, "endFill")

    return a.bytes()


def build_popup_end_wrapper_body() -> bytes:
    """
    _root.popupEnd = function(_type) { ... }
    When returning from an ItemShop opened inside MyRoom, closes mc_shopwin cleanly,
    restores gameState, BGM, mc_myroom visibility, item count, and open scroll UI
    without waking village NPCs or forcing gameState = "Playing".
    """
    a = Asm()

    in_room = Asm()
    # _root.__inRoomShop = false;
    in_room.set_member(lambda x: x.get_var("_root"), "__inRoomShop", lambda x: x.push_bool(False))
    # Mouse.show();
    in_room.call_method(lambda x: x.get_var("Mouse"), "show")
    # _root.mc_shopwin.gotoAndStop(1);
    in_room.call_method(lambda x: x.get_path("_root", "mc_shopwin"), "gotoAndStop", [lambda x: x.push_int(1)])
    # _root.gameState = _root.__savedGameState;
    in_room.set_member(lambda x: x.get_var("_root"), "gameState", lambda x: x.get_path("_root", "__savedGameState"))

    # if (_root.bgmSwitch == true) {
    #   _root.mc_bgm.gotoAndPlay("bgmStop");
    #   if (_root.__savedGameState != "First") {
    #     _root.bgmVolControl.setVolume(50);
    #     _root.mc_bgm.gotoAndPlay("bgmStart");
    #   }
    # }
    bgm_resume = Asm()
    bgm_resume.call_method(lambda x: x.get_path("_root", "bgmVolControl"), "setVolume", [lambda x: x.push_int(50)])
    bgm_resume.call_method(lambda x: x.get_path("_root", "mc_bgm"), "gotoAndPlay", [lambda x: x.push_str("bgmStart")])

    bgm_body = Asm()
    bgm_body.call_method(lambda x: x.get_path("_root", "mc_bgm"), "gotoAndPlay", [lambda x: x.push_str("bgmStop")])
    bgm_body.if_block(
        lambda x: x.get_path("_root", "__savedGameState").push_str("First").op(OP_EQUALS2).op(OP_NOT),
        bgm_resume.bytes(),
    )
    in_room.if_block(
        lambda x: x.get_path("_root", "bgmSwitch").push_bool(True).op(OP_EQUALS2),
        bgm_body.bytes(),
    )

    # if (_root.myHaveItemArray != undefined) { _root.itemTotalCount = _root.myHaveItemArray.length; }
    sync_cnt = Asm()
    sync_cnt.set_member(
        lambda x: x.get_var("_root"),
        "itemTotalCount",
        lambda x: x.get_path("_root", "myHaveItemArray", "length"),
    )
    in_room.if_block(
        lambda x: x.get_path("_root", "myHaveItemArray").push_undef().op(OP_EQUALS2).op(OP_NOT),
        sync_cnt.bytes(),
    )

    # _root.mc_myroom._visible = true;
    in_room.set_member(lambda x: x.get_path("_root", "mc_myroom"), "_visible", lambda x: x.push_bool(True))

    # if (_root.mc_myroom.mc_myinfoScroll.i_totalMoney != undefined) {
    #   _root.mc_myroom.mc_myinfoScroll.i_totalMoney.text = _root.moneyCommaView(_root.totalMoney);
    # }
    sync_money = Asm()
    sync_money.set_member(
        lambda x: x.get_path("_root", "mc_myroom", "mc_myinfoScroll", "i_totalMoney"),
        "text",
        lambda x: x.call_method(
            lambda y: y.get_var("_root"),
            "moneyCommaView",
            [lambda y: y.get_path("_root", "totalMoney")],
            pop=False,
        ),
    )
    in_room.if_block(
        lambda x: x.get_path("_root", "mc_myroom", "mc_myinfoScroll", "i_totalMoney").push_undef().op(OP_EQUALS2).op(OP_NOT),
        sync_money.bytes(),
    )

    # if (_root.mc_myroom.mc_myitemScroll._currentframe > 9) { _root.myItemView(1); }
    sync_items = Asm()
    sync_items.call_method(lambda x: x.get_var("_root"), "myItemView", [lambda x: x.push_int(1)])
    in_room.if_block(
        lambda x: x.get_path("_root", "mc_myroom", "mc_myitemScroll", "_currentframe").push_int(9).op(OP_GREATER),
        sync_items.bytes(),
    )

    # return;
    in_room.push_undef().op(OP_RETURN)

    # Outer if: _root.__inRoomShop == true && _type == "ItemShop"
    check_type = Asm()
    check_type.if_block(
        lambda x: x.get_var("_type").push_str("ItemShop").op(OP_EQUALS2),
        in_room.bytes(),
    )
    a.if_block(
        lambda x: x.get_path("_root", "__inRoomShop").push_bool(True).op(OP_EQUALS2),
        check_type.bytes(),
    )

    # Fallback: _root.__origPopupEnd(_type);
    a.call_method(lambda x: x.get_var("_root"), "__origPopupEnd", [lambda x: x.get_var("_type")])
    return a.bytes()


def build_open_shop_body() -> bytes:
    """
    _root.openShopFromMyRoom = function() { ... }
    """
    a = Asm()

    def guard_return(cond_fn):
        ret = Asm()
        ret.push_undef().op(OP_RETURN)
        a.if_block(cond_fn, ret.bytes())

    # Guards
    guard_return(lambda x: x.get_path("_root", "__inRoomShop").push_bool(True).op(OP_EQUALS2))
    guard_return(lambda x: x.get_path("_root", "mc_myroom", "_currentframe").push_int(10).op(OP_LESS2))
    guard_return(lambda x: x.get_path("_root", "mc_myroom", "_visible").push_bool(False).op(OP_EQUALS2))
    guard_return(lambda x: x.get_path("_root", "itemSlotConnection").push_bool(True).op(OP_EQUALS2))

    # _root.__inRoomShop = true;
    a.set_member(lambda x: x.get_var("_root"), "__inRoomShop", lambda x: x.push_bool(True))
    # _root.__savedGameState = _root.gameState;
    a.set_member(lambda x: x.get_var("_root"), "__savedGameState", lambda x: x.get_path("_root", "gameState"))
    # _root.mc_myroom._visible = false;
    a.set_member(lambda x: x.get_path("_root", "mc_myroom"), "_visible", lambda x: x.push_bool(False))

    # Configure mc_shopwin
    sw = lambda x: x.get_path("_root", "mc_shopwin")
    a.set_member(sw, "currentState", lambda x: x.push_str("ItemShop"))
    a.set_member(sw, "_x", lambda x: x.push_int(390))
    a.set_member(sw, "_y", lambda x: x.push_int(360))
    a.set_member(sw, "_xscale", lambda x: x.push_int(100))
    a.set_member(sw, "_yscale", lambda x: x.push_int(100))
    a.set_member(sw, "startX", lambda x: x.push_int(390))
    a.set_member(sw, "startY", lambda x: x.push_int(360))

    # _root.gameState = "Pause";
    a.set_member(lambda x: x.get_var("_root"), "gameState", lambda x: x.push_str("Pause"))

    # if (_root.bgmSwitch == true) { stop -> vol 100 -> bgmItemShop }
    bgm_shop = Asm()
    bgm_shop.call_method(lambda x: x.get_path("_root", "mc_bgm"), "gotoAndPlay", [lambda x: x.push_str("bgmStop")])
    bgm_shop.call_method(lambda x: x.get_path("_root", "bgmVolControl"), "setVolume", [lambda x: x.push_int(100)])
    bgm_shop.call_method(lambda x: x.get_path("_root", "mc_bgm"), "gotoAndPlay", [lambda x: x.push_str("bgmItemShop")])
    a.if_block(
        lambda x: x.get_path("_root", "bgmSwitch").push_bool(True).op(OP_EQUALS2),
        bgm_shop.bytes(),
    )

    # _root.mc_shopwin.gotoAndStop("ItemShop");
    a.call_method(sw, "gotoAndStop", [lambda x: x.push_str("ItemShop")])
    return a.bytes()


def build_patch_doaction() -> bytes:
    a = Asm()

    # Marker variable so patcher can recognize & strip/re-apply idempotently
    a.set_member(lambda x: x.get_var("_root"), MARKER, lambda x: x.push_bool(True))
    a.set_member(lambda x: x.get_var("_root"), "__inRoomShop", lambda x: x.push_bool(False))

    # Re-wrap popupEnd safely even if Frame 30 runs multiple times
    wrap_body = Asm()
    wrap_body.set_member(
        lambda x: x.get_var("_root"),
        "__origPopupEnd",
        lambda x: x.get_path("_root", "popupEnd"),
    )
    wrap_body.get_var("_root").push_str("popupEnd").def_func("", ["_type"], build_popup_end_wrapper_body()).op(OP_SETMEM)
    wrap_body.set_member(
        lambda x: x.get_path("_root", "popupEnd"),
        "__isRoomShopWrapper",
        lambda x: x.push_bool(True),
    )

    a.if_block(
        lambda x: x.get_path("_root", "popupEnd", "__isRoomShopWrapper").push_bool(True).op(OP_EQUALS2).op(OP_NOT),
        wrap_body.bytes(),
    )

    # Define _root.openShopFromMyRoom
    a.get_var("_root").push_str("openShopFromMyRoom").def_func("", [], build_open_shop_body()).op(OP_SETMEM)

    # Create mc_roomShopBtn inside _root.mc_myroom at depth 562 (right next to mc_gooutbtn @ 560, below scrolls @ 569+)
    create_btn = Asm()
    # var btn = _root.mc_myroom.createEmptyMovieClip("mc_roomShopBtn", 562);
    create_btn.push_str("btn")
    create_btn.call_method(
        lambda x: x.get_path("_root", "mc_myroom"),
        "createEmptyMovieClip",
        [lambda x: x.push_str("mc_roomShopBtn"), lambda x: x.push_int(562)],
        pop=False,
    )
    create_btn.op(OP_DEFINELOCAL)

    btn = lambda x: x.get_var("btn")
    create_btn.set_member(btn, "_x", lambda x: x.push_int(165))
    create_btn.set_member(btn, "_y", lambda x: x.push_int(205))
    create_btn.set_member(btn, "useHandCursor", lambda x: x.push_bool(True))
    create_btn.set_member(btn, "_visible", lambda x: x.push_bool(False))

    # btn.drawState = function(isOver) { ... };
    create_btn.get_var("btn").push_str("drawState").def_func("", ["isOver"], build_draw_state_body()).op(OP_SETMEM)
    create_btn.call_method(btn, "drawState", [lambda x: x.push_bool(False)])

    # btn.createTextField("lbl", 10, -42, -16, 84, 44);
    create_btn.call_method(
        btn,
        "createTextField",
        [
            lambda x: x.push_str("lbl"),
            lambda x: x.push_int(10),
            lambda x: x.push_int(-42),
            lambda x: x.push_int(-15),
            lambda x: x.push_int(84),
            lambda x: x.push_int(44),
        ],
    )
    lbl = lambda x: x.get_path("btn", "lbl")
    create_btn.set_member(lbl, "selectable", lambda x: x.push_bool(False))
    create_btn.set_member(lbl, "multiline", lambda x: x.push_bool(True))
    create_btn.set_member(lbl, "wordWrap", lambda x: x.push_bool(True))
    create_btn.set_member(lbl, "text", lambda x: x.push_str("아이템\n상점"))

    # var fmt = new TextFormat();
    create_btn.push_str("fmt").new_obj("TextFormat").op(OP_DEFINELOCAL)
    fmt = lambda x: x.get_var("fmt")
    create_btn.set_member(fmt, "font", lambda x: x.push_str("굴림"))
    create_btn.set_member(fmt, "size", lambda x: x.push_int(13))
    create_btn.set_member(fmt, "bold", lambda x: x.push_bool(True))
    create_btn.set_member(fmt, "color", lambda x: x.push_int(0x2B1908))
    create_btn.set_member(fmt, "align", lambda x: x.push_str("center"))
    create_btn.call_method(lbl, "setTextFormat", [fmt])

    # onRollOver
    fn_over = Asm()
    fn_over.call_method(lambda x: x.get_var("this"), "drawState", [lambda x: x.push_bool(True)])
    fn_over.set_member(lambda x: x.get_var("this"), "_xscale", lambda x: x.push_int(105))
    fn_over.set_member(lambda x: x.get_var("this"), "_yscale", lambda x: x.push_int(105))
    create_btn.get_var("btn").push_str("onRollOver").def_func("", [], fn_over.bytes()).op(OP_SETMEM)

    # onRollOut
    fn_out = Asm()
    fn_out.call_method(lambda x: x.get_var("this"), "drawState", [lambda x: x.push_bool(False)])
    fn_out.set_member(lambda x: x.get_var("this"), "_xscale", lambda x: x.push_int(100))
    fn_out.set_member(lambda x: x.get_var("this"), "_yscale", lambda x: x.push_int(100))
    create_btn.get_var("btn").push_str("onRollOut").def_func("", [], fn_out.bytes()).op(OP_SETMEM)
    create_btn.set_member(btn, "onReleaseOutside", lambda x: x.get_path("btn", "onRollOut"))

    # onRelease
    fn_rel = Asm()
    fn_rel.call_method(lambda x: x.get_var("this"), "drawState", [lambda x: x.push_bool(False)])
    fn_rel.set_member(lambda x: x.get_var("this"), "_xscale", lambda x: x.push_int(100))
    fn_rel.set_member(lambda x: x.get_var("this"), "_yscale", lambda x: x.push_int(100))
    fn_rel.call_method(lambda x: x.get_var("_root"), "openShopFromMyRoom")
    create_btn.get_var("btn").push_str("onRelease").def_func("", [], fn_rel.bytes()).op(OP_SETMEM)

    # onEnterFrame: show ONLY while mc_myroom is on MyRoom / MyRoom_In (_currentframe >= 10)
    fn_ef = Asm()
    fn_ef.set_member(
        lambda x: x.get_var("this"),
        "_visible",
        lambda x: x.get_path("this", "_parent", "_currentframe").push_int(9).op(OP_GREATER),
    )
    create_btn.get_var("btn").push_str("onEnterFrame").def_func("", [], fn_ef.bytes()).op(OP_SETMEM)

    # Only create if missing
    a.if_block(
        lambda x: x.get_path("_root", "mc_myroom", "mc_roomShopBtn").push_undef().op(OP_EQUALS2),
        create_btn.bytes(),
    )

    a.op(OP_END)
    return a.bytes()


def encode_tag(tid: int, payload: bytes) -> bytes:
    if len(payload) < 0x3F:
        return struct.pack("<H", (tid << 6) | len(payload)) + payload
    return struct.pack("<HI", (tid << 6) | 0x3F, len(payload)) + payload


def patch_swf(swf_path: Path, patch_payload: bytes):
    raw = swf_path.read_bytes()
    sig = raw[:3]
    ver = raw[3]
    assert sig in (b"CWS", b"FWS"), f"Unsupported SWF sig {sig}"
    body = zlib.decompress(raw[8:]) if sig == b"CWS" else raw[8:]

    nbits = body[0] >> 3
    rect_bytes = (5 + nbits * 4 + 7) // 8
    header_prefix = body[: rect_bytes + 4]

    # Parse tags
    pos = rect_bytes + 4
    tags = []
    while pos < len(body):
        tc = struct.unpack_from("<H", body, pos)[0]
        pos += 2
        tid = tc >> 6
        tlen = tc & 0x3F
        if tlen == 0x3F:
            tlen = struct.unpack_from("<I", body, pos)[0]
            pos += 4
        payload = body[pos : pos + tlen]
        pos += tlen
        # Strip any previously injected copy of our patch tag
        if tid == 12 and MARKER.encode("utf-8") in payload:
            continue
        tags.append((tid, payload))
        if tid == 0:
            break

    # Insert our DoAction tag right before Frame 30's ShowFrame (tid == 1)
    out_tags = []
    frame = 1
    inserted = False
    for tid, payload in tags:
        if tid == 1 and frame == 30 and not inserted:
            out_tags.append((12, patch_payload))
            inserted = True
        out_tags.append((tid, payload))
        if tid == 1:
            frame += 1

    assert inserted, f"Failed to find Frame 30 ShowFrame in {swf_path}"

    new_body = bytearray(header_prefix)
    for tid, payload in out_tags:
        new_body.extend(encode_tag(tid, payload))

    uncompressed_len = 8 + len(new_body)
    if sig == b"CWS":
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + zlib.compress(bytes(new_body), 9)
    else:
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + bytes(new_body)

    swf_path.write_bytes(out)
    print(f"Patched {swf_path.name}: {len(raw):,} -> {len(out):,} bytes (patch DoAction={len(patch_payload)}B)")


def main():
    patch_payload = build_patch_doaction()
    root = Path(__file__).resolve().parent.parent / "public" / "swf"
    for name in ("hanbang_v2.0.swf", "hanbang_easy_v2.0.swf", "hanbang_se_v2.0.swf"):
        patch_swf(root / name, patch_payload)


if __name__ == "__main__":
    main()
