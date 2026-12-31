"""
Patch Digboy Kung (굴착소년 쿵) SWFs (FSADIGBOY19.swf & FSADIGBOY10.swf):
  1) Divide all Shop item prices (types 2, 3, 4, 5, 6: consumables, expansions/keys, caps,
     drills, shoes) by 10 (remove one zero) inside the embedded DATABASE DefineEditText XML.
     Keep mineral sell prices (type 1: coal..diamond, type 7: special1..3) completely intact!
  2) Smooth performance optimizations for Ruffle WASM:
     - Align TileView's master setInterval(loop, 27) -> 33ms to match the SWF's 30fps cadence
       (eliminating 37Hz-vs-30Hz double-render spikes & beat-frequency stutter).
     - Wrap _global.Tilemap.prototype.render with buffer.lock() / buffer.unlock() so all ~140
       copyPixels + fillRect calls batch into ONE GPU texture upload per camera-move frame.
  3) Shop QoL enhancements:
     - Ctrl+Click on any ShopListItem buys immediately (auto-confirms ShopPopup-OK cleanly while
       preserving insufficient-funds / full-inventory error alerts).
     - Mouse wheel scrolling over ShopList smoothly scrolls up/down through all shop items
       (both FSADIGBOY19 custom scrollbar and FSADIGBOY10 ScrollPane).

Idempotent: safe to re-run repeatedly (checks XML marker + strips old __DIGBOY_PERF_PATCH__ tag).
"""
import re
import struct
import zlib
from pathlib import Path

XML_MARKER = "<!-- DIGBOY_PRICE_10X -->"
PERF_MARKER = "__DIGBOY_PERF_PATCH__"
SHOP_TYPES = {"2", "3", "4", "5", "6"}

OP_END = 0x00
OP_SUBTRACT = 0x0B
OP_NOT = 0x12
OP_POP = 0x17
OP_GETVAR = 0x1C
OP_SETVAR = 0x1D
OP_GETTIME = 0x34
OP_DEFINELOCAL = 0x3C
OP_RETURN = 0x3E
OP_NEWOBJ = 0x40
OP_ADD2 = 0x47
OP_LESS2 = 0x48
OP_EQUALS2 = 0x49
OP_GETMEM = 0x4E
OP_SETMEM = 0x4F
OP_CALLMETH = 0x52
OP_GREATER = 0x67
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

    def bytes(self) -> bytes:
        return bytes(self.buf)


def build_perf_doaction() -> bytes:
    """
    Frame 1 DoAction (runs right after all DoInitAction class definitions):
      1) Wrap _global.Tilemap.prototype.render with buffer.lock() / buffer.unlock().
      2) Wrap _global.PopupOK.create + _global.ShopListItem.prototype.onPress for instant Ctrl+Click buy.
      3) Add Mouse.onMouseWheel listener to scroll _global.ShopList.inst smoothly.
    """
    a = Asm()
    a.set_member(lambda x: x.get_var("_root"), PERF_MARKER, lambda x: x.push_bool(True))

    # --- 1) Tilemap.prototype.render lock/unlock batching ---
    lock_b = Asm()
    lock_b.call_method(lambda x: x.get_var("b"), "lock")
    unlock_b = Asm()
    unlock_b.call_method(lambda x: x.get_var("b"), "unlock")

    rbody = Asm()
    rbody.push_str("b").get_path("this", "buffer").op(OP_DEFINELOCAL)
    rbody.if_block(lambda x: x.get_var("b").push_undef().op(OP_EQUALS2).op(OP_NOT), lock_b.bytes())
    rbody.call_method(lambda x: x.get_var("this"), "__origRender")
    rbody.if_block(lambda x: x.get_var("b").push_undef().op(OP_EQUALS2).op(OP_NOT), unlock_b.bytes())

    install_render = Asm()
    install_render.set_member(
        lambda x: x.get_path("_global", "Tilemap", "prototype"),
        "__origRender",
        lambda x: x.get_path("_global", "Tilemap", "prototype", "render"),
    )
    install_render.get_path("_global", "Tilemap", "prototype").push_str("render").def_func("", [], rbody.bytes()).op(OP_SETMEM)

    chk_render = Asm()
    chk_render.if_block(
        lambda x: x.get_path("_global", "Tilemap", "prototype", "__origRender").push_undef().op(OP_EQUALS2),
        install_render.bytes(),
    )
    a.if_block(
        lambda x: x.get_path("_global", "Tilemap", "prototype", "render").push_undef().op(OP_EQUALS2).op(OP_NOT),
        chk_render.bytes(),
    )

    # --- 2) Instant Ctrl+Click purchase on ShopListItem ---
    # 2a) Wrap _global.PopupOK.create(id, px, py) to capture "ShopPopup-OK" during Ctrl+Click buy
    cap_pop = Asm()
    cap_pop.set_member(lambda x: x.get_var("_root"), "__digboyLastBuyPopup", lambda x: x.get_var("pop"))

    chk_pop_id = Asm()
    chk_pop_id.if_block(lambda x: x.get_var("pid").push_str("ShopPopup-OK").op(OP_EQUALS2), cap_pop.bytes())

    pop_create_body = Asm()
    pop_create_body.push_str("pop")
    pop_create_body.call_method(
        lambda x: x.get_path("_global", "PopupOK"),
        "__origCreate",
        [lambda x: x.get_var("pid"), lambda x: x.get_var("px"), lambda x: x.get_var("py")],
        pop=False,
    )
    pop_create_body.op(OP_DEFINELOCAL)
    pop_create_body.if_block(
        lambda x: x.get_path("_root", "__digboyCtrlBuy").push_bool(True).op(OP_EQUALS2),
        chk_pop_id.bytes(),
    )
    pop_create_body.get_var("pop").op(OP_RETURN)

    install_pop = Asm()
    install_pop.set_member(
        lambda x: x.get_path("_global", "PopupOK"),
        "__origCreate",
        lambda x: x.get_path("_global", "PopupOK", "create"),
    )
    install_pop.get_path("_global", "PopupOK").push_str("create").def_func("", ["pid", "px", "py"], pop_create_body.bytes()).op(OP_SETMEM)

    chk_pop = Asm()
    chk_pop.if_block(
        lambda x: x.get_path("_global", "PopupOK", "__origCreate").push_undef().op(OP_EQUALS2),
        install_pop.bytes(),
    )
    a.if_block(
        lambda x: x.get_path("_global", "PopupOK", "create").push_undef().op(OP_EQUALS2).op(OP_NOT),
        chk_pop.bytes(),
    )

    # 2b) Wrap _global.ShopListItem.prototype.onPress
    ctrl_pre = Asm()
    ctrl_pre.set_member(lambda x: x.get_var("_root"), "__digboyCtrlBuy", lambda x: x.push_bool(True))
    ctrl_pre.set_member(lambda x: x.get_var("_root"), "__digboyLastBuyPopup", lambda x: x.push_undef())
    ctrl_pre.set_member(lambda x: x.get_var("this"), "prevClick", lambda x: x.op(OP_GETTIME))

    call_onok = Asm()
    call_onok.call_method(lambda x: x.get_var("pop"), "onOK")

    close_pop = Asm()
    close_pop.if_block(
        lambda x: x.get_path("pop", "onOK").push_undef().op(OP_EQUALS2).op(OP_NOT),
        call_onok.bytes(),
    )
    close_pop.call_method(lambda x: x.get_var("pop"), "removeMovieClip")

    ctrl_post = Asm()
    ctrl_post.set_member(lambda x: x.get_var("_root"), "__digboyCtrlBuy", lambda x: x.push_bool(False))
    ctrl_post.set_member(lambda x: x.get_var("this"), "prevClick", lambda x: x.push_int(0))
    ctrl_post.push_str("pop").get_path("_root", "__digboyLastBuyPopup").op(OP_DEFINELOCAL)
    ctrl_post.set_member(lambda x: x.get_var("_root"), "__digboyLastBuyPopup", lambda x: x.push_undef())
    ctrl_post.if_block(
        lambda x: x.get_var("pop").push_undef().op(OP_EQUALS2).op(OP_NOT),
        close_pop.bytes(),
    )

    onpress_body = Asm()
    onpress_body.push_str("isCtrl")
    onpress_body.call_method(lambda x: x.get_var("Key"), "isDown", [lambda x: x.push_int(17)], pop=False)
    onpress_body.op(OP_DEFINELOCAL)
    onpress_body.if_block(lambda x: x.get_var("isCtrl").push_bool(True).op(OP_EQUALS2), ctrl_pre.bytes())
    onpress_body.call_method(lambda x: x.get_var("this"), "__origOnPress")
    onpress_body.if_block(lambda x: x.get_var("isCtrl").push_bool(True).op(OP_EQUALS2), ctrl_post.bytes())

    install_sli = Asm()
    install_sli.set_member(
        lambda x: x.get_path("_global", "ShopListItem", "prototype"),
        "__origOnPress",
        lambda x: x.get_path("_global", "ShopListItem", "prototype", "onPress"),
    )
    install_sli.get_path("_global", "ShopListItem", "prototype").push_str("onPress").def_func("", [], onpress_body.bytes()).op(OP_SETMEM)

    chk_sli = Asm()
    chk_sli.if_block(
        lambda x: x.get_path("_global", "ShopListItem", "prototype", "__origOnPress").push_undef().op(OP_EQUALS2),
        install_sli.bytes(),
    )
    a.if_block(
        lambda x: x.get_path("_global", "ShopListItem", "prototype", "onPress").push_undef().op(OP_EQUALS2).op(OP_NOT),
        chk_sli.bytes(),
    )

    # --- 3) Mouse wheel scrolling on ShopList (supports both FSADIGBOY19 & FSADIGBOY10) ---
    # wl.onMouseWheel = function(delta) {
    #   var sl = _global.ShopList.inst;
    #   if (sl == undefined) return;
    #   if (sl.cScrollbar_mc != undefined && sl.cScrollbar_mc.mBtn_mc != undefined) {
    #     var mb = sl.cScrollbar_mc.mBtn_mc;
    #     if (delta > 0) { mb._y = mb._y - 18; } else if (delta < 0) { mb._y = mb._y + 18; }
    #     if (mb._y < 18) { mb._y = 18; }
    #     if (mb._y > 158) { mb._y = 158; }
    #     if (sl.setScroll != undefined) { sl.setScroll(); }
    #     return;
    #   }
    #   if (sl.list_sp != undefined) {
    #     var sp = sl.list_sp;
    #     var nv = sp.vPosition;
    #     if (delta > 0) { nv = nv - 42; } else if (delta < 0) { nv = nv + 42; }
    #     if (nv < 0) { nv = 0; }
    #     if (sp.maxVPosition != undefined && nv > sp.maxVPosition) { nv = sp.maxVPosition; }
    #     sp.vPosition = nv;
    #   }
    # };
    ret_u = Asm()
    ret_u.push_undef().op(OP_RETURN)

    # 3a) FSADIGBOY19 custom scrollbar branch
    mb_up = Asm()
    mb_up.set_member(lambda x: x.get_var("mb"), "_y", lambda x: x.get_path("mb", "_y").push_int(18).op(OP_SUBTRACT))
    mb_dn = Asm()
    mb_dn.set_member(lambda x: x.get_var("mb"), "_y", lambda x: x.get_path("mb", "_y").push_int(18).op(OP_ADD2))
    mb_else_dn = Asm()
    mb_else_dn.if_block(lambda x: x.get_var("delta").push_int(0).op(OP_LESS2), mb_dn.bytes())

    mb_min = Asm()
    mb_min.set_member(lambda x: x.get_var("mb"), "_y", lambda x: x.push_int(18))
    mb_max = Asm()
    mb_max.set_member(lambda x: x.get_var("mb"), "_y", lambda x: x.push_int(158))
    call_setscroll = Asm()
    call_setscroll.call_method(lambda x: x.get_var("sl"), "setScroll")

    branch19 = Asm()
    branch19.push_str("mb").get_path("sl", "cScrollbar_mc", "mBtn_mc").op(OP_DEFINELOCAL)
    branch19.if_block(lambda x: x.get_var("delta").push_int(0).op(OP_GREATER), mb_up.bytes(), mb_else_dn.bytes())
    branch19.if_block(lambda x: x.get_path("mb", "_y").push_int(18).op(OP_LESS2), mb_min.bytes())
    branch19.if_block(lambda x: x.get_path("mb", "_y").push_int(158).op(OP_GREATER), mb_max.bytes())
    branch19.if_block(
        lambda x: x.get_path("sl", "setScroll").push_undef().op(OP_EQUALS2).op(OP_NOT),
        call_setscroll.bytes(),
    )
    branch19.push_undef().op(OP_RETURN)

    chk_mbtn = Asm()
    chk_mbtn.if_block(
        lambda x: x.get_path("sl", "cScrollbar_mc", "mBtn_mc").push_undef().op(OP_EQUALS2).op(OP_NOT),
        branch19.bytes(),
    )

    # 3b) FSADIGBOY10 ScrollPane (list_sp) branch
    sp_up = Asm()
    sp_up.push_str("nv").get_var("nv").push_int(42).op(OP_SUBTRACT).op(OP_SETVAR)
    sp_dn = Asm()
    sp_dn.push_str("nv").get_var("nv").push_int(42).op(OP_ADD2).op(OP_SETVAR)
    sp_else_dn = Asm()
    sp_else_dn.if_block(lambda x: x.get_var("delta").push_int(0).op(OP_LESS2), sp_dn.bytes())

    sp_clamp_min = Asm()
    sp_clamp_min.push_str("nv").push_int(0).op(OP_SETVAR)
    sp_set_max = Asm()
    sp_set_max.push_str("nv").get_path("sp", "maxVPosition").op(OP_SETVAR)
    sp_chk_gt_max = Asm()
    sp_chk_gt_max.if_block(lambda x: x.get_var("nv").get_path("sp", "maxVPosition").op(OP_GREATER), sp_set_max.bytes())

    branch10 = Asm()
    branch10.push_str("sp").get_path("sl", "list_sp").op(OP_DEFINELOCAL)
    branch10.push_str("nv").get_path("sp", "vPosition").op(OP_DEFINELOCAL)
    branch10.if_block(lambda x: x.get_var("delta").push_int(0).op(OP_GREATER), sp_up.bytes(), sp_else_dn.bytes())
    branch10.if_block(lambda x: x.get_var("nv").push_int(0).op(OP_LESS2), sp_clamp_min.bytes())
    branch10.if_block(
        lambda x: x.get_path("sp", "maxVPosition").push_undef().op(OP_EQUALS2).op(OP_NOT),
        sp_chk_gt_max.bytes(),
    )
    branch10.set_member(lambda x: x.get_var("sp"), "vPosition", lambda x: x.get_var("nv"))

    wheel_body = Asm()
    wheel_body.push_str("sl").get_path("_global", "ShopList", "inst").op(OP_DEFINELOCAL)
    wheel_body.if_block(lambda x: x.get_var("sl").push_undef().op(OP_EQUALS2), ret_u.bytes())
    wheel_body.if_block(
        lambda x: x.get_path("sl", "cScrollbar_mc").push_undef().op(OP_EQUALS2).op(OP_NOT),
        chk_mbtn.bytes(),
    )
    wheel_body.if_block(
        lambda x: x.get_path("sl", "list_sp").push_undef().op(OP_EQUALS2).op(OP_NOT),
        branch10.bytes(),
    )

    install_wl = Asm()
    install_wl.push_str("wl").new_obj("Object").op(OP_DEFINELOCAL)
    install_wl.get_var("wl").push_str("onMouseWheel").def_func("", ["delta"], wheel_body.bytes()).op(OP_SETMEM)
    install_wl.set_member(lambda x: x.get_var("_root"), "__digboyWheelListener", lambda x: x.get_var("wl"))
    install_wl.call_method(lambda x: x.get_var("Mouse"), "addListener", [lambda x: x.get_var("wl")])

    a.if_block(
        lambda x: x.get_path("_root", "__digboyWheelListener").push_undef().op(OP_EQUALS2),
        install_wl.bytes(),
    )

    a.op(OP_END)
    return a.bytes()


def encode_tag(tid: int, payload: bytes) -> bytes:
    if len(payload) < 0x3F:
        return struct.pack("<H", (tid << 6) | len(payload)) + payload
    return struct.pack("<HI", (tid << 6) | 0x3F, len(payload)) + payload


def discount_item_xml(xml_text: str):
    if XML_MARKER in xml_text:
        return xml_text, []

    changes = []

    def patch_item_section(m):
        section = m.group(0)

        def patch_list(lm):
            block = lm.group(0)
            tp_m = re.search(r"<type>\s*(\d+)\s*</type>", block)
            pr_m = re.search(r"<price>\s*(\d+)\s*</price>", block)
            nm_m = re.search(r"<name>(.*?)</name>", block)
            if tp_m and pr_m and tp_m.group(1) in SHOP_TYPES:
                old_p = int(pr_m.group(1))
                new_p = max(1, old_p // 10)
                changes.append((nm_m.group(1) if nm_m else "?", tp_m.group(1), old_p, new_p))
                return (
                    block[: pr_m.start()]
                    + f"<price>{new_p}</price>"
                    + block[pr_m.end() :]
                )
            return block

        return re.sub(r"<list>.*?</list>", patch_list, section, flags=re.S)

    new_xml = re.sub(r"<item\b[^>]*>.*?</item>", patch_item_section, xml_text, count=1, flags=re.S)
    assert changes, "No shop items found to discount!"
    new_xml = new_xml + XML_MARKER
    return new_xml, changes


def patch_define_edit_text(payload: bytes):
    idx = payload.find(b"<")
    assert idx != -1, "XML start '<' not found in DefineEditText"
    end_nul = payload.find(b"\x00", idx)
    if end_nul == -1:
        end_nul = len(payload)
    xml_text = payload[idx:end_nul].decode("utf-8")
    new_xml, changes = discount_item_xml(xml_text)
    new_payload = payload[:idx] + new_xml.encode("utf-8") + payload[end_nul:]
    return new_payload, changes


def patch_tileview_interval(payload: bytes):
    needle = b"\x96\x05\x00\x07\x1b\x00\x00\x00\x9b"
    repl = b"\x96\x05\x00\x07\x21\x00\x00\x00\x9b"
    if needle in payload:
        return payload.replace(needle, repl, 1), True
    return payload, False


def patch_swf(swf_path: Path, perf_doaction: bytes):
    raw = swf_path.read_bytes()
    sig = raw[:3]
    ver = raw[3]
    assert sig in (b"CWS", b"FWS"), f"Unsupported SWF sig {sig}"
    body = zlib.decompress(raw[8:]) if sig == b"CWS" else raw[8:]

    nbits = body[0] >> 3
    rect_bytes = (5 + nbits * 4 + 7) // 8
    header_prefix = body[: rect_bytes + 4]

    pos = rect_bytes + 4
    out_tags = []
    patched_xml = 0
    patched_interval = False
    inserted_perf = False
    all_changes = []
    frame = 1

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

        if tid == 12 and PERF_MARKER.encode("utf-8") in payload:
            continue

        if tid == 37 and b"<item" in payload and b"<price>" in payload and len(payload) > 500:
            payload, changes = patch_define_edit_text(payload)
            patched_xml += 1
            all_changes.extend(changes)
        elif tid == 59 and b"TileView" in payload and b"setInterval" in payload:
            payload, changed = patch_tileview_interval(payload)
            if changed:
                patched_interval = True

        if tid == 1 and frame == 1 and not inserted_perf:
            out_tags.append((12, perf_doaction))
            inserted_perf = True

        out_tags.append((tid, payload))
        if tid == 1:
            frame += 1
        if tid == 0:
            break

    assert patched_xml == 1, f"Expected 1 DATABASE DefineEditText in {swf_path.name}, got {patched_xml}"
    assert inserted_perf, f"Failed to insert perf DoAction on Frame 1 in {swf_path.name}"

    new_body = bytearray(header_prefix)
    for tid, payload in out_tags:
        new_body.extend(encode_tag(tid, payload))

    uncompressed_len = 8 + len(new_body)
    if sig == b"CWS":
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + zlib.compress(bytes(new_body), 9)
    else:
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + bytes(new_body)

    swf_path.write_bytes(out)
    print(
        f"Patched {swf_path.name}: {len(raw):,} -> {len(out):,} bytes "
        f"(price_changes={len(all_changes)}, interval_27_to_33={patched_interval}, perf_tag={len(perf_doaction)}B)"
    )


def main():
    perf_doaction = build_perf_doaction()
    root = Path(__file__).resolve().parent.parent / "public" / "swf" / "digboy"
    for name in ("FSADIGBOY19.swf", "FSADIGBOY10.swf"):
        patch_swf(root / name, perf_doaction)


if __name__ == "__main__":
    main()
