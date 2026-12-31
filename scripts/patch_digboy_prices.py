"""
Patch Digboy Kung (굴착소년 쿵) SWFs (FSADIGBOY19.swf & FSADIGBOY10.swf):
  - Divide all Shop item prices (types 2, 3, 4, 5, 6: consumables, expansions/keys, caps,
    drills, shoes) by 10 (remove one zero) inside the embedded DATABASE DefineEditText XML.
  - Keep mineral sell prices (type 1: coal..diamond, type 7: special1..3) completely intact!

Idempotent: embeds a marker comment <!-- DIGBOY_PRICE_10X --> in the XML so re-running
never double-divides prices.
"""
import re
import struct
import zlib
from pathlib import Path

MARKER = "<!-- DIGBOY_PRICE_10X -->"
SHOP_TYPES = {"2", "3", "4", "5", "6"}


def encode_tag(tid: int, payload: bytes) -> bytes:
    if len(payload) < 0x3F:
        return struct.pack("<H", (tid << 6) | len(payload)) + payload
    return struct.pack("<HI", (tid << 6) | 0x3F, len(payload)) + payload


def discount_item_xml(xml_text: str):
    if MARKER in xml_text:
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

        patched = re.sub(r"<list>.*?</list>", patch_list, section, flags=re.S)
        return patched

    new_xml = re.sub(r"<item\b[^>]*>.*?</item>", patch_item_section, xml_text, count=1, flags=re.S)
    assert changes, "No shop items found to discount!"
    new_xml = new_xml + MARKER
    return new_xml, changes


def patch_define_edit_text(payload: bytes):
    # DefineEditText structure:
    # UI16 CharacterID, RECT Bounds, UI16 flags (bit 0x8000 = HasText in big-endian bit order -> byte[0] & 0x80),
    # optional fields, then VariableName (null-terminated) and InitialText (null-terminated, last field).
    # We locate the exact XML string ending at the final NUL byte cleanly.
    idx = payload.find(b"<")
    assert idx != -1, "XML start '<' not found in DefineEditText"
    end_nul = payload.find(b"\x00", idx)
    if end_nul == -1:
        end_nul = len(payload)
    xml_bytes = payload[idx:end_nul]
    xml_text = xml_bytes.decode("utf-8")
    new_xml, changes = discount_item_xml(xml_text)
    new_payload = payload[:idx] + new_xml.encode("utf-8") + payload[end_nul:]
    return new_payload, changes


def patch_swf(swf_path: Path):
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
    patched_count = 0
    all_changes = []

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

        if tid == 37 and b"<item" in payload and b"<price>" in payload and len(payload) > 500:
            payload, changes = patch_define_edit_text(payload)
            patched_count += 1
            all_changes.extend(changes)

        out_tags.append((tid, payload))
        if tid == 0:
            break

    assert patched_count == 1, f"Expected 1 DATABASE DefineEditText in {swf_path.name}, got {patched_count}"

    new_body = bytearray(header_prefix)
    for tid, payload in out_tags:
        new_body.extend(encode_tag(tid, payload))

    uncompressed_len = 8 + len(new_body)
    if sig == b"CWS":
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + zlib.compress(bytes(new_body), 9)
    else:
        out = sig + bytes([ver]) + struct.pack("<I", uncompressed_len) + bytes(new_body)

    swf_path.write_bytes(out)
    print(f"Patched {swf_path.name}: {len(raw):,} -> {len(out):,} bytes ({len(all_changes)} shop items discounted 1/10)")
    for nm, tp, old_p, new_p in all_changes:
        print(f"  [type={tp}] {nm}: {old_p:,} -> {new_p:,}")


def main():
    root = Path(__file__).resolve().parent.parent / "public" / "swf" / "digboy"
    for name in ("FSADIGBOY19.swf", "FSADIGBOY10.swf"):
        patch_swf(root / name)


if __name__ == "__main__":
    main()
