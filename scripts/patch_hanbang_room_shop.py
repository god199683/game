"""
Patch Hanbang Blues SWFs (normal, Easy, SE):
  1) Enable in-game Item Shop (mc_shopwin -> ItemShop) directly from "나의 집" (mc_myroom)
     via a matching traditional amber jar button ("아이템 상점") next to "마을로 나가기".
  2) Make ALL owned & newly purchased items PERMANENT (never lose rounds/uses, never expire
     on use or at end-of-day save; all owned items stay at 999 uses/rounds permanently).
  3) Divide all Item Shop prices by 10 (remove one zero: e.g. 8,000 냥 -> 800 냥) for both
     displayed price text and actual purchase cost across all tabs and pages.

Idempotent: strips any previous __HANBANG_ROOM_SHOP_PATCH__ DoAction tag before inserting fresh bytecode.
"""
import struct
import zlib
from pathlib import Path

MARKER = "__HANBANG_ROOM_SHOP_PATCH__"

# --- Minimal, exact AS2 (SWF v8, UTF-8) bytecode builder ---
OP_END = 0x00
OP_DIVIDE = 0x0D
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
OP_INC = 0x50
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

    def push_null(self):
        b = bytes([2])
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

    def set_dyn_member(self, obj_emitter, prop_emitter, val_emitter):
        obj_emitter(self)
        prop_emitter(self)
        val_emitter(self)
        self.op(OP_SETMEM)
        return self

    def call_method(self, obj_emitter, method: str, args_emitters=(), pop=True):
        for ae in reversed(args_emitters):
            ae(self)
        self.push_int(len(args_emitters))
        obj_emitter(self)
        self.push_str(method)
        self.op(OP_CALLMETH)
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
        cond_emitter(self)
        self.op(OP_NOT)
        if else_bytes:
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

    def while_loop(self, cond_emitter, body_bytes: bytes):
        loop_start = len(self.buf)
        cond_emitter(self)
        self.op(OP_NOT)
        # If cond is false, jump past body + 5-byte backward Jump
        self.buf.append(OP_IF)
        self.buf.extend(struct.pack("<Hh", 2, len(body_bytes) + 5))
        self.buf.extend(body_bytes)
        back_off = loop_start - (len(self.buf) + 5)
        self.buf.append(OP_JUMP)
        self.buf.extend(struct.pack("<Hh", 2, back_off))
        return self

    def bytes(self) -> bytes:
        return bytes(self.buf)


def build_keep_permanent_body() -> bytes:
    """
    _root.__keepHanbangItemsPermanent = function() {
      var arr = _root.myHaveItemArray;
      if (arr != undefined) {
        var i = 0;
        while (i < arr.length) {
          var cat = _root.myHaveItemCatArray[i];
          var iid = arr[i];
          _root["gameItem0" + cat + "_" + iid] = 999;
          _root.myHaveItemWasteCountArray[i] = 0;
          i = i + 1;
        }
      }
      var sArr = _root.itemSlotItemEAArray;
      if (sArr != undefined) {
        var j = 0;
        while (j < sArr.length) {
          if (_root.itemSlotWasteTypeArray[j] == 0) {
            sArr[j] = 99;
            var slotMc = _root.mc_outframe["mc_itemslot" + (j + 1)];
            if (slotMc != undefined) {
              slotMc.putNum = 99;
            }
          }
          j = j + 1;
        }
      }
    };
    """
    a = Asm()

    # Part 1: myHaveItemArray -> set gameItem0{cat}_{id} = 999, myHaveItemWasteCountArray[i] = 0
    p1 = Asm()
    p1.push_str("i").push_int(0).op(OP_DEFINELOCAL)

    body1 = Asm()
    # var cat = _root.myHaveItemCatArray[i];
    body1.push_str("cat").get_path("_root", "myHaveItemCatArray").get_var("i").op(OP_GETMEM).op(OP_DEFINELOCAL)
    # var iid = arr[i];
    body1.push_str("iid").get_var("arr").get_var("i").op(OP_GETMEM).op(OP_DEFINELOCAL)
    # _root["gameItem0" + cat + "_" + iid] = 999;
    body1.set_dyn_member(
        lambda x: x.get_var("_root"),
        lambda x: x.push_str("gameItem0").get_var("cat").op(OP_ADD2).push_str("_").op(OP_ADD2).get_var("iid").op(OP_ADD2),
        lambda x: x.push_int(999),
    )
    # _root.myHaveItemWasteCountArray[i] = 0;
    body1.set_dyn_member(
        lambda x: x.get_path("_root", "myHaveItemWasteCountArray"),
        lambda x: x.get_var("i"),
        lambda x: x.push_int(0),
    )
    # i = i + 1;
    body1.push_str("i").get_var("i").op(OP_INC).op(OP_SETVAR)

    p1.while_loop(
        lambda x: x.get_var("i").get_path("arr", "length").op(OP_LESS2),
        body1.bytes(),
    )

    a.push_str("arr").get_path("_root", "myHaveItemArray").op(OP_DEFINELOCAL)
    a.if_block(lambda x: x.get_var("arr").push_undef().op(OP_EQUALS2).op(OP_NOT), p1.bytes())

    # Part 2: itemSlotItemEAArray -> keep wasteType == 0 active slot items at 99 so they never deplete
    p2 = Asm()
    p2.push_str("j").push_int(0).op(OP_DEFINELOCAL)

    slot_set = Asm()
    slot_set.set_dyn_member(lambda x: x.get_var("sArr"), lambda x: x.get_var("j"), lambda x: x.push_int(99))
    slot_set.push_str("slotMc")
    slot_set.get_path("_root", "mc_outframe")
    slot_set.push_str("mc_itemslot").get_var("j").push_int(1).op(OP_ADD2).op(OP_ADD2).op(OP_GETMEM)
    slot_set.op(OP_DEFINELOCAL)
    put_body = Asm()
    put_body.set_member(lambda x: x.get_var("slotMc"), "putNum", lambda x: x.push_int(99))
    slot_set.if_block(lambda x: x.get_var("slotMc").push_undef().op(OP_EQUALS2).op(OP_NOT), put_body.bytes())

    body2 = Asm()
    body2.if_block(
        lambda x: x.get_path("_root", "itemSlotWasteTypeArray").get_var("j").op(OP_GETMEM).push_int(0).op(OP_EQUALS2),
        slot_set.bytes(),
    )
    body2.push_str("j").get_var("j").op(OP_INC).op(OP_SETVAR)

    p2.while_loop(
        lambda x: x.get_var("j").get_path("sArr", "length").op(OP_LESS2),
        body2.bytes(),
    )

    a.push_str("sArr").get_path("_root", "itemSlotItemEAArray").op(OP_DEFINELOCAL)
    a.if_block(lambda x: x.get_var("sArr").push_undef().op(OP_EQUALS2).op(OP_NOT), p2.bytes())

    return a.bytes()


def build_keep_item_setting_wrapper_body() -> bytes:
    a = Asm()
    a.call_method(lambda x: x.get_var("_root"), "__keepHanbangItemsPermanent")
    a.call_method(lambda x: x.get_var("_root"), "__origKeepItemSetting")
    return a.bytes()


def build_waste_item_use_wrapper_body() -> bytes:
    """
    _root.wasteItemUseSet = function(_catNum, _itemID, _slotItemSeq) {
      // Ensure slot has >= 99 before use so original decrement never removes it from the slot
      if (_root.itemSlotItemEAArray[_slotItemSeq] != undefined) {
        _root.itemSlotItemEAArray[_slotItemSeq] = 99;
      }
      _root.__origWasteItemUseSet(_catNum, _itemID, _slotItemSeq);
      // Restore slot & inventory permanently right after use
      _root.__keepHanbangItemsPermanent();
    };
    """
    a = Asm()
    pre = Asm()
    pre.set_dyn_member(
        lambda x: x.get_path("_root", "itemSlotItemEAArray"),
        lambda x: x.get_var("_slotItemSeq"),
        lambda x: x.push_int(99),
    )
    a.if_block(
        lambda x: x.get_path("_root", "itemSlotItemEAArray").get_var("_slotItemSeq").op(OP_GETMEM).push_undef().op(OP_EQUALS2).op(OP_NOT),
        pre.bytes(),
    )
    a.call_method(
        lambda x: x.get_var("_root"),
        "__origWasteItemUseSet",
        [
            lambda x: x.get_var("_catNum"),
            lambda x: x.get_var("_itemID"),
            lambda x: x.get_var("_slotItemSeq"),
        ],
    )
    a.call_method(lambda x: x.get_var("_root"), "__keepHanbangItemsPermanent")
    return a.bytes()


def build_item_used_check_wrapper_body() -> bytes:
    """
    _root.itemUsedCheck = function() {
      _root.__keepHanbangItemsPermanent();
      _root.__origItemUsedCheck();
      _root.__keepHanbangItemsPermanent();
      // Ensure saved itemcnt{i} = 999 and item_waste_count{i} = 0
      var k = 0;
      while (k < _root.itemTotalCount) {
        _root["itemcnt" + k] = 999;
        _root["item_waste_count" + k] = 0;
        k = k + 1;
      }
    };
    """
    a = Asm()
    a.call_method(lambda x: x.get_var("_root"), "__keepHanbangItemsPermanent")
    a.call_method(lambda x: x.get_var("_root"), "__origItemUsedCheck")
    a.call_method(lambda x: x.get_var("_root"), "__keepHanbangItemsPermanent")

    a.push_str("k").push_int(0).op(OP_DEFINELOCAL)
    lbody = Asm()
    lbody.set_dyn_member(
        lambda x: x.get_var("_root"),
        lambda x: x.push_str("itemcnt").get_var("k").op(OP_ADD2),
        lambda x: x.push_int(999),
    )
    lbody.set_dyn_member(
        lambda x: x.get_var("_root"),
        lambda x: x.push_str("item_waste_count").get_var("k").op(OP_ADD2),
        lambda x: x.push_int(0),
    )
    lbody.push_str("k").get_var("k").op(OP_INC).op(OP_SETVAR)

    a.while_loop(
        lambda x: x.get_var("k").get_path("_root", "itemTotalCount").op(OP_LESS2),
        lbody.bytes(),
    )
    return a.bytes()


def build_item_list_set_wrapper_body() -> bytes:
    """
    _root.itemListSet = function(_mc, _catNum, _pageNum, _state) {
      _root.__origItemListSet(_mc, _catNum, _pageNum, _state);
      if (_mc != undefined && _mc.onEnterFrame != undefined && _mc.onEnterFrame != null) {
        _mc.__origItemListEF = _mc.onEnterFrame;
        _mc.onEnterFrame = function() {
          this.__origItemListEF();
          var k = 1;
          while (k < 10) {
            var it = this["mc_item" + k];
            if (it != undefined && it._visible == true && it.itemPrice > 0) {
              var np = Math.floor(it.itemPrice / 10);
              it.itemPrice = np;
              var info = this["mc_iteminfo" + k];
              if (info != undefined) {
                info.txt_price = _root.moneyCommaView(np) + " 냥";
              }
            }
            k = k + 1;
          }
        };
      }
    };
    """
    ef = Asm()
    ef.call_method(lambda x: x.get_var("this"), "__origItemListEF")
    ef.push_str("k").push_int(1).op(OP_DEFINELOCAL)

    # Inside loop:
    # var it = this["mc_item" + k];
    loop_body = Asm()
    loop_body.push_str("it")
    loop_body.get_var("this").push_str("mc_item").get_var("k").op(OP_ADD2).op(OP_GETMEM)
    loop_body.op(OP_DEFINELOCAL)

    # Inner body when it != undefined && it._visible == true && it.itemPrice > 0:
    update_price = Asm()
    # var np = Math.floor(it.itemPrice / 10);
    update_price.push_str("np")
    update_price.call_method(
        lambda x: x.get_var("Math"),
        "floor",
        [lambda x: x.get_path("it", "itemPrice").push_int(10).op(OP_DIVIDE)],
        pop=False,
    )
    update_price.op(OP_DEFINELOCAL)
    # it.itemPrice = np;
    update_price.set_member(lambda x: x.get_var("it"), "itemPrice", lambda x: x.get_var("np"))
    # var info = this["mc_iteminfo" + k];
    update_price.push_str("info")
    update_price.get_var("this").push_str("mc_iteminfo").get_var("k").op(OP_ADD2).op(OP_GETMEM)
    update_price.op(OP_DEFINELOCAL)
    # if (info != undefined) { info.txt_price = _root.moneyCommaView(np) + " 냥"; }
    set_txt = Asm()
    set_txt.set_member(
        lambda x: x.get_var("info"),
        "txt_price",
        lambda x: x.call_method(
            lambda y: y.get_var("_root"),
            "moneyCommaView",
            [lambda y: y.get_var("np")],
            pop=False,
        ).push_str(" 냥").op(OP_ADD2),
    )
    update_price.if_block(
        lambda x: x.get_var("info").push_undef().op(OP_EQUALS2).op(OP_NOT),
        set_txt.bytes(),
    )

    chk_price = Asm()
    chk_price.if_block(
        lambda x: x.get_path("it", "itemPrice").push_int(0).op(OP_GREATER),
        update_price.bytes(),
    )
    chk_vis = Asm()
    chk_vis.if_block(
        lambda x: x.get_path("it", "_visible").push_bool(True).op(OP_EQUALS2),
        chk_price.bytes(),
    )
    loop_body.if_block(
        lambda x: x.get_var("it").push_undef().op(OP_EQUALS2).op(OP_NOT),
        chk_vis.bytes(),
    )
    # k = k + 1;
    loop_body.push_str("k").get_var("k").op(OP_INC).op(OP_SETVAR)

    ef.while_loop(
        lambda x: x.get_var("k").push_int(10).op(OP_LESS2),
        loop_body.bytes(),
    )

    wrap_ef = Asm()
    wrap_ef.set_member(lambda x: x.get_var("_mc"), "__origItemListEF", lambda x: x.get_path("_mc", "onEnterFrame"))
    wrap_ef.get_var("_mc").push_str("onEnterFrame").def_func("", [], ef.bytes()).op(OP_SETMEM)

    chk_notnull = Asm()
    chk_notnull.if_block(
        lambda x: x.get_path("_mc", "onEnterFrame").push_null().op(OP_EQUALS2).op(OP_NOT),
        wrap_ef.bytes(),
    )
    chk_ef = Asm()
    chk_ef.if_block(
        lambda x: x.get_path("_mc", "onEnterFrame").push_undef().op(OP_EQUALS2).op(OP_NOT),
        chk_notnull.bytes(),
    )

    a = Asm()
    a.call_method(
        lambda x: x.get_var("_root"),
        "__origItemListSet",
        [
            lambda x: x.get_var("_mc"),
            lambda x: x.get_var("_catNum"),
            lambda x: x.get_var("_pageNum"),
            lambda x: x.get_var("_state"),
        ],
    )
    a.if_block(
        lambda x: x.get_var("_mc").push_undef().op(OP_EQUALS2).op(OP_NOT),
        chk_ef.bytes(),
    )
    return a.bytes()


def build_draw_state_body() -> bytes:
    a = Asm()
    a.call_method(lambda x: x.get_var("this"), "clear")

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

    # Floor shadow
    a.call_method(me, "beginFill", [lambda x: x.push_int(0x000000), lambda x: x.push_int(24)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-42), lambda x: x.push_int(33)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(46), lambda x: x.push_int(42), lambda x: x.push_int(33)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(22), lambda x: x.push_int(-42), lambda x: x.push_int(33)])
    a.call_method(me, "endFill")

    # Jar body
    a.call_method(me, "lineStyle", [lambda x: x.push_double(2.5), lambda x: x.push_int(0x3B2310), lambda x: x.push_int(100)])
    a.call_method(me, "beginFill", [lambda x: x.get_var("fillCol"), lambda x: x.push_int(100)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-25), lambda x: x.push_int(-29)])
    a.call_method(me, "lineTo", [lambda x: x.push_int(25), lambda x: x.push_int(-29)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(45), lambda x: x.push_int(-20), lambda x: x.push_int(45), lambda x: x.push_int(4)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(45), lambda x: x.push_int(34), lambda x: x.push_int(0), lambda x: x.push_int(34)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-45), lambda x: x.push_int(34), lambda x: x.push_int(-45), lambda x: x.push_int(4)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-45), lambda x: x.push_int(-20), lambda x: x.push_int(-25), lambda x: x.push_int(-29)])
    a.call_method(me, "endFill")

    # Top rim
    a.call_method(me, "lineStyle", [lambda x: x.push_double(2.0), lambda x: x.push_int(0x3B2310), lambda x: x.push_int(100)])
    a.call_method(me, "beginFill", [lambda x: x.get_var("darkCol"), lambda x: x.push_int(100)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-23), lambda x: x.push_int(-25)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(-33), lambda x: x.push_int(23), lambda x: x.push_int(-25)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(0), lambda x: x.push_int(-17), lambda x: x.push_int(-23), lambda x: x.push_int(-25)])
    a.call_method(me, "endFill")

    # Highlight
    a.call_method(me, "lineStyle", [lambda x: x.push_int(0), lambda x: x.push_int(0), lambda x: x.push_int(0)])
    a.call_method(me, "beginFill", [lambda x: x.get_var("rimCol"), lambda x: x.push_int(60)])
    a.call_method(me, "moveTo", [lambda x: x.push_int(-34), lambda x: x.push_int(-8)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-27), lambda x: x.push_int(-21), lambda x: x.push_int(-13), lambda x: x.push_int(-18)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-23), lambda x: x.push_int(-8), lambda x: x.push_int(-27), lambda x: x.push_int(4)])
    a.call_method(me, "curveTo", [lambda x: x.push_int(-36), lambda x: x.push_int(2), lambda x: x.push_int(-34), lambda x: x.push_int(-8)])
    a.call_method(me, "endFill")

    return a.bytes()


def build_popup_end_wrapper_body() -> bytes:
    a = Asm()

    in_room = Asm()
    in_room.set_member(lambda x: x.get_var("_root"), "__inRoomShop", lambda x: x.push_bool(False))
    in_room.call_method(lambda x: x.get_var("Mouse"), "show")
    in_room.call_method(lambda x: x.get_path("_root", "mc_shopwin"), "gotoAndStop", [lambda x: x.push_int(1)])
    in_room.set_member(lambda x: x.get_var("_root"), "gameState", lambda x: x.get_path("_root", "__savedGameState"))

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

    # Keep all owned/bought items permanent on return from shop
    in_room.call_method(lambda x: x.get_var("_root"), "__keepHanbangItemsPermanent")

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

    in_room.set_member(lambda x: x.get_path("_root", "mc_myroom"), "_visible", lambda x: x.push_bool(True))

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

    sync_items = Asm()
    sync_items.call_method(
        lambda x: x.get_var("_root"),
        "myItemView",
        [lambda x: x.get_path("_root", "mc_myroom", "mc_myitemScroll"), lambda x: x.push_int(1)],
    )
    in_room.if_block(
        lambda x: x.get_path("_root", "mc_myroom", "mc_myitemScroll", "_currentframe").push_int(9).op(OP_GREATER),
        sync_items.bytes(),
    )

    in_room.push_undef().op(OP_RETURN)

    check_type = Asm()
    check_type.if_block(
        lambda x: x.get_var("_type").push_str("ItemShop").op(OP_EQUALS2),
        in_room.bytes(),
    )
    a.if_block(
        lambda x: x.get_path("_root", "__inRoomShop").push_bool(True).op(OP_EQUALS2),
        check_type.bytes(),
    )

    a.call_method(lambda x: x.get_var("_root"), "__origPopupEnd", [lambda x: x.get_var("_type")])
    return a.bytes()


def build_open_shop_body() -> bytes:
    a = Asm()

    def guard_return(cond_fn):
        ret = Asm()
        ret.push_undef().op(OP_RETURN)
        a.if_block(cond_fn, ret.bytes())

    guard_return(lambda x: x.get_path("_root", "__inRoomShop").push_bool(True).op(OP_EQUALS2))
    guard_return(lambda x: x.get_path("_root", "mc_myroom", "_currentframe").push_int(10).op(OP_LESS2))
    guard_return(lambda x: x.get_path("_root", "mc_myroom", "_visible").push_bool(False).op(OP_EQUALS2))
    guard_return(lambda x: x.get_path("_root", "itemSlotConnection").push_bool(True).op(OP_EQUALS2))

    a.set_member(lambda x: x.get_var("_root"), "__inRoomShop", lambda x: x.push_bool(True))
    a.set_member(lambda x: x.get_var("_root"), "__savedGameState", lambda x: x.get_path("_root", "gameState"))
    a.set_member(lambda x: x.get_path("_root", "mc_myroom"), "_visible", lambda x: x.push_bool(False))

    sw = lambda x: x.get_path("_root", "mc_shopwin")
    a.set_member(sw, "currentState", lambda x: x.push_str("ItemShop"))
    a.set_member(sw, "_x", lambda x: x.push_int(390))
    a.set_member(sw, "_y", lambda x: x.push_int(360))
    a.set_member(sw, "_xscale", lambda x: x.push_int(100))
    a.set_member(sw, "_yscale", lambda x: x.push_int(100))
    a.set_member(sw, "startX", lambda x: x.push_int(390))
    a.set_member(sw, "startY", lambda x: x.push_int(360))

    a.set_member(lambda x: x.get_var("_root"), "gameState", lambda x: x.push_str("Pause"))

    bgm_shop = Asm()
    bgm_shop.call_method(lambda x: x.get_path("_root", "mc_bgm"), "gotoAndPlay", [lambda x: x.push_str("bgmStop")])
    bgm_shop.call_method(lambda x: x.get_path("_root", "bgmVolControl"), "setVolume", [lambda x: x.push_int(100)])
    bgm_shop.call_method(lambda x: x.get_path("_root", "mc_bgm"), "gotoAndPlay", [lambda x: x.push_str("bgmItemShop")])
    a.if_block(
        lambda x: x.get_path("_root", "bgmSwitch").push_bool(True).op(OP_EQUALS2),
        bgm_shop.bytes(),
    )

    a.call_method(sw, "gotoAndStop", [lambda x: x.push_str("ItemShop")])
    return a.bytes()


def emit_wrap_func(a: Asm, fn_name: str, orig_name: str, flag_name: str, params, body_bytes: bytes):
    wrap_body = Asm()
    wrap_body.set_member(lambda x: x.get_var("_root"), orig_name, lambda x: x.get_path("_root", fn_name))
    wrap_body.get_var("_root").push_str(fn_name).def_func("", params, body_bytes).op(OP_SETMEM)
    wrap_body.set_member(lambda x: x.get_path("_root", fn_name), flag_name, lambda x: x.push_bool(True))

    a.if_block(
        lambda x: x.get_path("_root", fn_name, flag_name).push_bool(True).op(OP_EQUALS2).op(OP_NOT),
        wrap_body.bytes(),
    )


def build_patch_doaction() -> bytes:
    a = Asm()

    a.set_member(lambda x: x.get_var("_root"), MARKER, lambda x: x.push_bool(True))
    a.set_member(lambda x: x.get_var("_root"), "__inRoomShop", lambda x: x.push_bool(False))

    # 1) Permanent items helper + wrappers
    a.get_var("_root").push_str("__keepHanbangItemsPermanent").def_func("", [], build_keep_permanent_body()).op(OP_SETMEM)
    emit_wrap_func(a, "keepItemSetting", "__origKeepItemSetting", "__isPermWrap", [], build_keep_item_setting_wrapper_body())
    emit_wrap_func(
        a,
        "wasteItemUseSet",
        "__origWasteItemUseSet",
        "__isPermWrap",
        ["_catNum", "_itemID", "_slotItemSeq"],
        build_waste_item_use_wrapper_body(),
    )
    emit_wrap_func(a, "itemUsedCheck", "__origItemUsedCheck", "__isPermWrap", [], build_item_used_check_wrapper_body())
    # Immediately upgrade any already-owned items to permanent (999)
    a.call_method(lambda x: x.get_var("_root"), "__keepHanbangItemsPermanent")

    # 1.5) 1/10 Item Shop prices (remove one zero from all item prices & labels)
    emit_wrap_func(
        a,
        "itemListSet",
        "__origItemListSet",
        "__isDiscountWrap",
        ["_mc", "_catNum", "_pageNum", "_state"],
        build_item_list_set_wrapper_body(),
    )

    # 2) In-house Item Shop popupEnd wrapper + openShopFromMyRoom
    emit_wrap_func(a, "popupEnd", "__origPopupEnd", "__isRoomShopWrapper", ["_type"], build_popup_end_wrapper_body())
    a.get_var("_root").push_str("openShopFromMyRoom").def_func("", [], build_open_shop_body()).op(OP_SETMEM)

    # 3) "아이템 상점" button inside mc_myroom at depth 562
    create_btn = Asm()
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

    create_btn.get_var("btn").push_str("drawState").def_func("", ["isOver"], build_draw_state_body()).op(OP_SETMEM)
    create_btn.call_method(btn, "drawState", [lambda x: x.push_bool(False)])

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

    create_btn.push_str("fmt").new_obj("TextFormat").op(OP_DEFINELOCAL)
    fmt = lambda x: x.get_var("fmt")
    create_btn.set_member(fmt, "font", lambda x: x.push_str("굴림"))
    create_btn.set_member(fmt, "size", lambda x: x.push_int(13))
    create_btn.set_member(fmt, "bold", lambda x: x.push_bool(True))
    create_btn.set_member(fmt, "color", lambda x: x.push_int(0x2B1908))
    create_btn.set_member(fmt, "align", lambda x: x.push_str("center"))
    create_btn.call_method(lbl, "setTextFormat", [fmt])

    fn_over = Asm()
    fn_over.call_method(lambda x: x.get_var("this"), "drawState", [lambda x: x.push_bool(True)])
    fn_over.set_member(lambda x: x.get_var("this"), "_xscale", lambda x: x.push_int(105))
    fn_over.set_member(lambda x: x.get_var("this"), "_yscale", lambda x: x.push_int(105))
    create_btn.get_var("btn").push_str("onRollOver").def_func("", [], fn_over.bytes()).op(OP_SETMEM)

    fn_out = Asm()
    fn_out.call_method(lambda x: x.get_var("this"), "drawState", [lambda x: x.push_bool(False)])
    fn_out.set_member(lambda x: x.get_var("this"), "_xscale", lambda x: x.push_int(100))
    fn_out.set_member(lambda x: x.get_var("this"), "_yscale", lambda x: x.push_int(100))
    create_btn.get_var("btn").push_str("onRollOut").def_func("", [], fn_out.bytes()).op(OP_SETMEM)
    create_btn.set_member(btn, "onReleaseOutside", lambda x: x.get_path("btn", "onRollOut"))

    fn_rel = Asm()
    fn_rel.call_method(lambda x: x.get_var("this"), "drawState", [lambda x: x.push_bool(False)])
    fn_rel.set_member(lambda x: x.get_var("this"), "_xscale", lambda x: x.push_int(100))
    fn_rel.set_member(lambda x: x.get_var("this"), "_yscale", lambda x: x.push_int(100))
    fn_rel.call_method(lambda x: x.get_var("_root"), "openShopFromMyRoom")
    create_btn.get_var("btn").push_str("onRelease").def_func("", [], fn_rel.bytes()).op(OP_SETMEM)

    fn_ef = Asm()
    fn_ef.set_member(
        lambda x: x.get_var("this"),
        "_visible",
        lambda x: x.get_path("this", "_parent", "_currentframe").push_int(9).op(OP_GREATER),
    )
    create_btn.get_var("btn").push_str("onEnterFrame").def_func("", [], fn_ef.bytes()).op(OP_SETMEM)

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
        if tid == 12 and MARKER.encode("utf-8") in payload:
            continue
        tags.append((tid, payload))
        if tid == 0:
            break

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
