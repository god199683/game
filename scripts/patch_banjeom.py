"""
Patch King of Banjeom (반점의 제왕) SWFs (normal & Easy):
  1) Eliminate end-of-day -> Result screen delay:
     - checkEndGameStep1: check remaining orders EVERY frame instead of every 30 frames (1.5s).
     - checkEndGameStep2: after showing "영업이 종료되었습니다" (NotifyEndGameWin), wait a crisp
       6 frames (~0.3s) instead of waiting 5-15s for runners to walk all the way back across the map
       with 30-frame polling, then hide NotifyEndGameWin and call endGame() immediately.
  2) Native Korean/English restaurant name support via Ruffle flashvars (custom_restaurant_name):
     - Wraps loadDataPZ(pz) on Frame 1 so custom_restaurant_name cleanly overrides restaurantname
       before pz.onLoad(true) runs (working for both brand-new games and existing saves).

Idempotent: strips any previous __BANJEOM_PATCH__ DoAction tags before inserting fresh bytecode.
"""
import struct
import zlib
from pathlib import Path

MARKER_F1 = "__BANJEOM_PATCH_F1__"
MARKER_F14 = "__BANJEOM_PATCH_F14__"

OP_END = 0x00
OP_LESS2 = 0x48
OP_EQUALS2 = 0x49
OP_GREATER = 0x67
OP_NOT = 0x12
OP_POP = 0x17
OP_GETVAR = 0x1C
OP_SETVAR = 0x1D
OP_DELETE = 0x3A
OP_DEFINELOCAL = 0x3C
OP_RETURN = 0x3E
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
        for ae in reversed(args_emitters):
            ae(self)
        self.push_int(len(args_emitters))
        obj_emitter(self)
        self.push_str(method)
        self.op(OP_CALLMETH)
        if pop:
            self.op(OP_POP)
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

    def bytes(self) -> bytes:
        return bytes(self.buf)


def build_f1_patch() -> bytes:
    """
    Wrap _root.loadDataPZ(pz) on Frame 1 so if _root.custom_restaurant_name is provided via
    Ruffle flashvars, pz.restaurantname is overridden right before pz.onLoad(true) runs.
    """
    a = Asm()
    a.set_member(lambda x: x.get_var("_root"), MARKER_F1, lambda x: x.push_bool(True))

    # Inner onLoad wrapper: function(ok) {
    #   if (_root.custom_restaurant_name != undefined && _root.custom_restaurant_name != "") {
    #     this.restaurantname = _root.custom_restaurant_name;
    #   }
    #   if (this.__origOnLoad != undefined) { this.__origOnLoad(ok); }
    # }
    onload_body = Asm()
    set_rn = Asm()
    set_rn.set_member(
        lambda x: x.get_var("this"),
        "restaurantname",
        lambda x: x.get_path("_root", "custom_restaurant_name"),
    )
    check_nonempty = Asm()
    check_nonempty.if_block(
        lambda x: x.get_path("_root", "custom_restaurant_name").push_str("").op(OP_EQUALS2).op(OP_NOT),
        set_rn.bytes(),
    )
    onload_body.if_block(
        lambda x: x.get_path("_root", "custom_restaurant_name").push_undef().op(OP_EQUALS2).op(OP_NOT),
        check_nonempty.bytes(),
    )
    call_orig_ol = Asm()
    call_orig_ol.call_method(lambda x: x.get_var("this"), "__origOnLoad", [lambda x: x.get_var("ok")])
    onload_body.if_block(
        lambda x: x.get_path("this", "__origOnLoad").push_undef().op(OP_EQUALS2).op(OP_NOT),
        call_orig_ol.bytes(),
    )

    # Outer loadDataPZ wrapper: function(pz) {
    #   if (pz != undefined && pz.onLoad != undefined && pz.__olWrapped != true) {
    #     pz.__origOnLoad = pz.onLoad;
    #     pz.__olWrapped = true;
    #     pz.onLoad = function(ok) { ... };
    #   }
    #   return _root.__origLoadDataPZ(pz);
    # }
    wrap_ol = Asm()
    wrap_ol.set_member(lambda x: x.get_var("pz"), "__origOnLoad", lambda x: x.get_path("pz", "onLoad"))
    wrap_ol.set_member(lambda x: x.get_var("pz"), "__olWrapped", lambda x: x.push_bool(True))
    wrap_ol.get_var("pz").push_str("onLoad").def_func("", ["ok"], onload_body.bytes()).op(OP_SETMEM)

    chk3 = Asm()
    chk3.if_block(lambda x: x.get_path("pz", "__olWrapped").push_bool(True).op(OP_EQUALS2).op(OP_NOT), wrap_ol.bytes())
    chk2 = Asm()
    chk2.if_block(lambda x: x.get_path("pz", "onLoad").push_undef().op(OP_EQUALS2).op(OP_NOT), chk3.bytes())

    ld_body = Asm()
    ld_body.if_block(lambda x: x.get_var("pz").push_undef().op(OP_EQUALS2).op(OP_NOT), chk2.bytes())
    ld_body.call_method(lambda x: x.get_var("_root"), "__origLoadDataPZ", [lambda x: x.get_var("pz")], pop=False)
    ld_body.op(OP_RETURN)

    install = Asm()
    install.set_member(lambda x: x.get_var("_root"), "__origLoadDataPZ", lambda x: x.get_path("_root", "loadDataPZ"))
    install.get_var("_root").push_str("loadDataPZ").def_func("", ["pz"], ld_body.bytes()).op(OP_SETMEM)
    install.set_member(lambda x: x.get_path("_root", "loadDataPZ"), "__isBanjeomWrap", lambda x: x.push_bool(True))

    a.if_block(
        lambda x: x.get_path("_root", "loadDataPZ", "__isBanjeomWrap").push_bool(True).op(OP_EQUALS2).op(OP_NOT),
        install.bytes(),
    )

    a.op(OP_END)
    return a.bytes()


def build_f14_patch() -> bytes:
    """
    On Frame 14 (GameMain):
      1) Wrap checkEndGameStep1 so remainOrderChecker checks EVERY frame instead of every 30 frames.
      2) Wrap checkEndGameStep2 so runnerReturnChecker1 waits only 6 frames (~0.3s) for the
         "영업이 종료되었습니다" banner, then hides it and calls endGame() immediately!
    """
    a = Asm()
    a.set_member(lambda x: x.get_var("_root"), MARKER_F14, lambda x: x.push_bool(True))

    # --- 1) checkEndGameStep1 wrapper ---
    # Fast remainOrderChecker.onEnterFrame:
    # if (gVal.getCountOrderBuilding() <= 0) {
    #   this._parent.checkEndGameStep2();
    #   delete this.onEnterFrame;
    #   this.removeMovieClip();
    # }
    fast_rem_ef = Asm()
    trigger_step2 = Asm()
    trigger_step2.call_method(lambda x: x.get_path("this", "_parent"), "checkEndGameStep2")
    trigger_step2.get_var("this").push_str("onEnterFrame").op(OP_DELETE).op(OP_POP)
    trigger_step2.call_method(lambda x: x.get_var("this"), "removeMovieClip")

    # !(gVal.getCountOrderBuilding() > 0)
    fast_rem_ef.if_block(
        lambda x: x.call_method(lambda y: y.get_var("gVal"), "getCountOrderBuilding", pop=False).push_int(0).op(OP_GREATER).op(OP_NOT),
        trigger_step2.bytes(),
    )

    step1_body = Asm()
    step1_body.call_method(lambda x: x.get_var("_root"), "__origCheckEndGameStep1")
    patch_rem = Asm()
    patch_rem.get_path("_root", "remainOrderChecker").push_str("onEnterFrame").def_func("", [], fast_rem_ef.bytes()).op(OP_SETMEM)
    step1_body.if_block(
        lambda x: x.get_path("_root", "remainOrderChecker").push_undef().op(OP_EQUALS2).op(OP_NOT),
        patch_rem.bytes(),
    )

    install1 = Asm()
    install1.set_member(lambda x: x.get_var("_root"), "__origCheckEndGameStep1", lambda x: x.get_path("_root", "checkEndGameStep1"))
    install1.get_var("_root").push_str("checkEndGameStep1").def_func("", [], step1_body.bytes()).op(OP_SETMEM)
    install1.set_member(lambda x: x.get_path("_root", "checkEndGameStep1"), "__isFastEnd", lambda x: x.push_bool(True))
    a.if_block(
        lambda x: x.get_path("_root", "checkEndGameStep1", "__isFastEnd").push_bool(True).op(OP_EQUALS2).op(OP_NOT),
        install1.bytes(),
    )

    # --- 2) checkEndGameStep2 wrapper ---
    # Fast runnerReturnChecker1.onEnterFrame:
    # this.i = this.i + 1;
    # if (this.i > 5) { // ~0.3s at 20fps
    #   _root.NotifyEndGameWin._visible = false;
    #   this._parent.endGame();
    #   delete this.onEnterFrame;
    #   this.removeMovieClip();
    # }
    fast_ret_ef = Asm()
    fast_ret_ef.set_member(
        lambda x: x.get_var("this"),
        "i",
        lambda x: x.get_path("this", "i").op(OP_INC),
    )
    do_end = Asm()
    do_end.set_member(lambda x: x.get_path("_root", "NotifyEndGameWin"), "_visible", lambda x: x.push_bool(False))
    do_end.call_method(lambda x: x.get_path("this", "_parent"), "endGame")
    do_end.get_var("this").push_str("onEnterFrame").op(OP_DELETE).op(OP_POP)
    do_end.call_method(lambda x: x.get_var("this"), "removeMovieClip")

    fast_ret_ef.if_block(
        lambda x: x.get_path("this", "i").push_int(5).op(OP_GREATER),
        do_end.bytes(),
    )

    step2_body = Asm()
    step2_body.call_method(lambda x: x.get_var("_root"), "__origCheckEndGameStep2")
    patch_ret = Asm()
    patch_ret.set_member(lambda x: x.get_path("_root", "runnerReturnChecker1"), "i", lambda x: x.push_int(0))
    patch_ret.get_path("_root", "runnerReturnChecker1").push_str("onEnterFrame").def_func("", [], fast_ret_ef.bytes()).op(OP_SETMEM)
    step2_body.if_block(
        lambda x: x.get_path("_root", "runnerReturnChecker1").push_undef().op(OP_EQUALS2).op(OP_NOT),
        patch_ret.bytes(),
    )

    install2 = Asm()
    install2.set_member(lambda x: x.get_var("_root"), "__origCheckEndGameStep2", lambda x: x.get_path("_root", "checkEndGameStep2"))
    install2.get_var("_root").push_str("checkEndGameStep2").def_func("", [], step2_body.bytes()).op(OP_SETMEM)
    install2.set_member(lambda x: x.get_path("_root", "checkEndGameStep2"), "__isFastEnd", lambda x: x.push_bool(True))
    a.if_block(
        lambda x: x.get_path("_root", "checkEndGameStep2", "__isFastEnd").push_bool(True).op(OP_EQUALS2).op(OP_NOT),
        install2.bytes(),
    )

    a.op(OP_END)
    return a.bytes()


def encode_tag(tid: int, payload: bytes) -> bytes:
    if len(payload) < 0x3F:
        return struct.pack("<H", (tid << 6) | len(payload)) + payload
    return struct.pack("<HI", (tid << 6) | 0x3F, len(payload)) + payload


def patch_swf(swf_path: Path, f1_patch: bytes, f14_patch: bytes):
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
        if tid == 12 and (MARKER_F1.encode("utf-8") in payload or MARKER_F14.encode("utf-8") in payload):
            continue
        tags.append((tid, payload))
        if tid == 0:
            break

    out_tags = []
    frame = 1
    ins_f1 = False
    ins_f14 = False
    for tid, payload in tags:
        if tid == 1 and frame == 1 and not ins_f1:
            out_tags.append((12, f1_patch))
            ins_f1 = True
        elif tid == 1 and frame == 14 and not ins_f14:
            out_tags.append((12, f14_patch))
            ins_f14 = True
        out_tags.append((tid, payload))
        if tid == 1:
            frame += 1

    assert ins_f1 and ins_f14, f"Missing target frames in {swf_path}: f1={ins_f1} f14={ins_f14}"

    new_body = bytearray(header_prefix)
    for tid, payload in out_tags:
        new_body.extend(encode_tag(tid, payload))

    uncompressed_len = 8 + len(new_body)
    if sig == b"CWS":
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + zlib.compress(bytes(new_body), 9)
    else:
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + bytes(new_body)

    swf_path.write_bytes(out)
    print(f"Patched {swf_path.name}: {len(raw):,} -> {len(out):,} bytes (F1={len(f1_patch)}B, F14={len(f14_patch)}B)")


def main():
    f1_patch = build_f1_patch()
    f14_patch = build_f14_patch()
    root = Path(__file__).resolve().parent.parent / "public" / "swf"
    for name in ("banjeom_v1.5.swf", "banjeom_easy_v1.5.swf"):
        patch_swf(root / name, f1_patch, f14_patch)


if __name__ == "__main__":
    main()
