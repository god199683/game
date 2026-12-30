// Flash SharedObject (.sol / AMF0) binary codec for Ruffle localStorage sync.
// Reads and writes the exact "<hostname>//FunittoFlash_Funcorn" entry used by Ruffle.

export const SHARED_OBJECT_NAME = 'FunittoFlash_Funcorn';
export const BANJEOM_SHARED_OBJECT_NAME = 'FunittoFlash_Food';
export const DEFAULT_NICKNAME = 'Funitto';
export const DEFAULT_BANJEOM_NAME = '절대 반점';
export const PERMANENT_USES_VALUE = 9999;
const NICKNAME_STORAGE_KEY = 'funcorn_player_nickname';
const BANJEOM_NAME_STORAGE_KEY = 'banjeom_custom_name';

export interface SpecialShopItem {
  index: number;
  id: string;
  name: string;
  solKey: string; // e.g. "itemFunc10"
  usesPerBuy: number;
  originalPrice: number;
  price: number; // 1/10 of originalPrice (0 하나 뺌), paid in fun
  icon: string;
  category: 'counter' | 'machine' | 'magic';
  description: string;
  requires?: {
    solKey: string;
    name: string;
    message: string;
  };
}

export const SPECIAL_SHOP_ITEMS: SpecialShopItem[] = [
  {
    index: 0,
    id: 'tasting',
    name: '시식코너',
    solKey: 'itemFunc10',
    usesPerBuy: 10,
    originalPrice: 200000,
    price: 20000,
    icon: './shop-icons/tasting.png',
    category: 'counter',
    description: '손님들이 대기하는 카운터에 음료와 퍼니를 서비스하여 손님들의 대기 시간을 크게 늘려줍니다.',
  },
  {
    index: 1,
    id: 'hose',
    name: '퍼니호스',
    solKey: 'itemFunc11',
    usesPerBuy: 10,
    originalPrice: 200000,
    price: 20000,
    icon: './shop-icons/hose.png',
    category: 'machine',
    description: '박스에 퍼니를 담을 때 호스를 통해 더 빠르게 담깁니다.',
  },
  {
    index: 2,
    id: 'cart',
    name: '펀콘수레(중)',
    solKey: 'itemFunc3',
    usesPerBuy: 10,
    originalPrice: 200000,
    price: 20000,
    icon: './shop-icons/cart.png',
    category: 'machine',
    description: '수레로 한 번에 운반할 수 있는 펀콘 수량이 증가합니다.',
  },
  {
    index: 3,
    id: 'counter',
    name: '대기테이블',
    solKey: 'itemFunc7',
    usesPerBuy: 10,
    originalPrice: 200000,
    price: 20000,
    icon: './shop-icons/counter.png',
    category: 'counter',
    description: '기본 4명까지 대기하는 카운터를 확장해 5명까지 한 번에 손님을 받을 수 있습니다.',
  },
  {
    index: 4,
    id: 'fryer_m',
    name: '튀김통(중)',
    solKey: 'itemFunc5',
    usesPerBuy: 10,
    originalPrice: 200000,
    price: 20000,
    icon: './shop-icons/fryer_m.png',
    category: 'machine',
    description: '뒤쪽에 기계가 하나 더 생기고 한 번에 최대 20인분까지 더 빠르게 튀길 수 있습니다.',
  },
  {
    index: 5,
    id: 'fryer_l',
    name: '튀김통(대)',
    solKey: 'itemFunc6',
    usesPerBuy: 10,
    originalPrice: 150000,
    price: 15000,
    icon: './shop-icons/fryer_l.png',
    category: 'machine',
    description: '최고급 튀김기 업그레이드! 한 번에 최대 30인분까지 빠르게 튀길 수 있습니다.',
    requires: {
      solKey: 'itemFunc5',
      name: '튀김통(중)',
      message: '튀김통(중)을 먼저 영구 구매해 주세요.',
    },
  },
  {
    index: 6,
    id: 'funnel',
    name: '펀콘퍼넬',
    solKey: 'itemFunc4',
    usesPerBuy: 10,
    originalPrice: 200000,
    price: 20000,
    icon: './shop-icons/funnel.png',
    category: 'machine',
    description: '펀콘 알갱이를 최대 30인분까지 담을 수 있고 껍질을 까는 속도가 빨라집니다.',
  },
  {
    index: 7,
    id: 'tray_m',
    name: '펀콘통(중)',
    solKey: 'itemFunc1',
    usesPerBuy: 10,
    originalPrice: 200000,
    price: 20000,
    icon: './shop-icons/tray_m.png',
    category: 'machine',
    description: '카트로 옮긴 펀콘을 최대 18인분까지 보관할 수 있도록 통을 확장합니다.',
  },
  {
    index: 8,
    id: 'tray_l',
    name: '펀콘통(대)',
    solKey: 'itemFunc2',
    usesPerBuy: 10,
    originalPrice: 150000,
    price: 15000,
    icon: './shop-icons/tray_l.png',
    category: 'machine',
    description: '수레로 옮긴 펀콘을 최대 24인분까지 넉넉하게 보관할 수 있습니다.',
    requires: {
      solKey: 'itemFunc1',
      name: '펀콘통(중)',
      message: '펀콘통(중)을 먼저 영구 구매해 주세요.',
    },
  },
  {
    index: 9,
    id: 'wand',
    name: '마법봉',
    solKey: 'itemFunc8',
    usesPerBuy: 2,
    originalPrice: 150000,
    price: 15000,
    icon: './shop-icons/wand.png',
    category: 'magic',
    description: '사타넬이 나타나 손님을 쫓아낼 때 훨씬 더 쉽고 빠르게 사타넬을 물리칠 수 있습니다.',
  },
];

export type FreeHelperGrade = 0 | 1 | 2;

export interface FreeHelperSettings {
  butter: FreeHelperGrade; // 0: off, 1: 초급(무료), 2: 고급(무료)
  sweet: FreeHelperGrade; // 0: off, 1: 초급(무료), 2: 고급(무료)
  orderDeliver: boolean; // true: 주문 받기 & 팝콘 배달 도우미 (무료)
}

export type SolValue =
  | number
  | boolean
  | string
  | null
  | undefined
  | SolValue[]
  | { [key: string]: SolValue };

export interface FuncornSolRecord {
  storageKey: string;
  name: string;
  data: Record<string, SolValue>;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

class ByteReader {
  view: DataView;
  bytes: Uint8Array;
  pos = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.bytes.length - this.pos;
  }

  u8(): number {
    return this.bytes[this.pos++];
  }

  u16(): number {
    const v = this.view.getUint16(this.pos, false);
    this.pos += 2;
    return v;
  }

  u32(): number {
    const v = this.view.getUint32(this.pos, false);
    this.pos += 4;
    return v;
  }

  f64(): number {
    const v = this.view.getFloat64(this.pos, false);
    this.pos += 8;
    return v;
  }

  utf8(len: number): string {
    const slice = this.bytes.subarray(this.pos, this.pos + len);
    this.pos += len;
    return textDecoder.decode(slice);
  }
}

class ByteWriter {
  private buf: number[] = [];

  u8(v: number) {
    this.buf.push(v & 0xff);
  }

  u16(v: number) {
    this.buf.push((v >>> 8) & 0xff, v & 0xff);
  }

  u32(v: number) {
    this.buf.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }

  f64(v: number) {
    const ab = new ArrayBuffer(8);
    new DataView(ab).setFloat64(0, v, false);
    const arr = new Uint8Array(ab);
    for (let i = 0; i < 8; i++) this.buf.push(arr[i]);
  }

  raw(bytes: Uint8Array) {
    for (let i = 0; i < bytes.length; i++) this.buf.push(bytes[i]);
  }

  utf8WithU16(s: string) {
    const enc = textEncoder.encode(s);
    this.u16(enc.length);
    this.raw(enc);
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

function readAmf0Value(r: ByteReader): SolValue {
  const marker = r.u8();
  switch (marker) {
    case 0x00: // Number
      return r.f64();
    case 0x01: // Boolean
      return r.u8() !== 0;
    case 0x02: // String
      return r.utf8(r.u16());
    case 0x03: { // Object
      const obj: Record<string, SolValue> = {};
      while (r.remaining >= 3) {
        const keyLen = r.u16();
        if (keyLen === 0 && r.bytes[r.pos] === 0x09) {
          r.u8();
          break;
        }
        const key = r.utf8(keyLen);
        obj[key] = readAmf0Value(r);
      }
      return obj;
    }
    case 0x05: // Null
      return null;
    case 0x06: // Undefined
      return undefined;
    case 0x08: { // ECMA Array
      r.u32(); // associative count
      const obj: Record<string, SolValue> = {};
      while (r.remaining >= 3) {
        const keyLen = r.u16();
        if (keyLen === 0 && r.bytes[r.pos] === 0x09) {
          r.u8();
          break;
        }
        const key = r.utf8(keyLen);
        obj[key] = readAmf0Value(r);
      }
      return obj;
    }
    case 0x0a: { // Strict Array
      const count = r.u32();
      const arr: SolValue[] = [];
      for (let i = 0; i < count; i++) arr.push(readAmf0Value(r));
      return arr;
    }
    case 0x0b: { // Date
      const ms = r.f64();
      r.u16(); // timezone
      return ms;
    }
    case 0x0c: { // Long String
      const len = r.u32();
      return r.utf8(len);
    }
    default:
      throw new Error(`Unsupported AMF0 marker: 0x${marker.toString(16)}`);
  }
}

function writeAmf0Value(w: ByteWriter, val: SolValue) {
  if (val === undefined) {
    w.u8(0x06);
  } else if (val === null) {
    w.u8(0x05);
  } else if (typeof val === 'boolean') {
    w.u8(0x01);
    w.u8(val ? 1 : 0);
  } else if (typeof val === 'number') {
    w.u8(0x00);
    w.f64(Number.isFinite(val) ? val : 0);
  } else if (typeof val === 'string') {
    const enc = textEncoder.encode(val);
    if (enc.length > 0xffff) {
      w.u8(0x0c);
      w.u32(enc.length);
      w.raw(enc);
    } else {
      w.u8(0x02);
      w.u16(enc.length);
      w.raw(enc);
    }
  } else if (Array.isArray(val)) {
    w.u8(0x0a);
    w.u32(val.length);
    for (const item of val) writeAmf0Value(w, item);
  } else if (typeof val === 'object') {
    w.u8(0x03);
    for (const [k, v] of Object.entries(val)) {
      w.utf8WithU16(k);
      writeAmf0Value(w, v);
    }
    w.u16(0);
    w.u8(0x09);
  }
}

export function decodeSolBytes(bytes: Uint8Array): { name: string; data: Record<string, SolValue> } {
  const r = new ByteReader(bytes);
  const m0 = r.u8();
  const m1 = r.u8();
  if (m0 !== 0x00 || m1 !== 0xbf) {
    throw new Error('Invalid SOL header');
  }
  r.u32(); // length after header
  // "TCSO" + 0x00 0x04 0x00 0x00 0x00 0x00 (10 bytes)
  const sig = r.utf8(4);
  if (sig !== 'TCSO') throw new Error('Invalid TCSO signature');
  r.pos += 6;
  const name = r.utf8(r.u16());
  const amfVersion = r.u32();
  if (amfVersion !== 0) {
    throw new Error(`Unsupported SOL AMF version: ${amfVersion}`);
  }
  const data: Record<string, SolValue> = {};
  while (r.remaining > 2) {
    const keyLen = r.u16();
    const key = r.utf8(keyLen);
    const value = readAmf0Value(r);
    data[key] = value;
    if (r.remaining > 0) r.u8(); // trailing 0x00 padding byte
  }
  return { name, data };
}

export function encodeSolBytes(name: string, data: Record<string, SolValue>): Uint8Array {
  const body = new ByteWriter();
  // "TCSO" + 00 04 00 00 00 00
  body.raw(new Uint8Array([0x54, 0x43, 0x53, 0x4f, 0x00, 0x04, 0x00, 0x00, 0x00, 0x00]));
  body.utf8WithU16(name);
  body.u32(0); // AMF0

  for (const [key, val] of Object.entries(data)) {
    body.utf8WithU16(key);
    writeAmf0Value(body, val);
    body.u8(0x00);
  }

  const bodyBytes = body.toUint8Array();
  const full = new ByteWriter();
  full.u8(0x00);
  full.u8(0xbf);
  full.u32(bodyBytes.length);
  full.raw(bodyBytes);
  return full.toUint8Array();
}

export function getCanonicalRuffleSolKey(): string {
  const host = typeof window !== 'undefined' && window.location.hostname ? window.location.hostname : 'localhost';
  return `${host}//${SHARED_OBJECT_NAME}`;
}

export function findExistingRuffleSolKey(): string | null {
  try {
    const canonical = getCanonicalRuffleSolKey();
    if (localStorage.getItem(canonical)) return canonical;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.endsWith(`/${SHARED_OBJECT_NAME}`)) {
        return k;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function readFuncornSol(): FuncornSolRecord | null {
  try {
    const key = findExistingRuffleSolKey();
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const decoded = decodeSolBytes(base64ToBytes(raw));
    return {
      storageKey: key,
      name: decoded.name || SHARED_OBJECT_NAME,
      data: decoded.data,
    };
  } catch {
    return null;
  }
}

export function writeFuncornSol(data: Record<string, SolValue>, storageKey?: string): string {
  const key = storageKey || findExistingRuffleSolKey() || getCanonicalRuffleSolKey();
  const bytes = encodeSolBytes(SHARED_OBJECT_NAME, data);
  const b64 = bytesToBase64(bytes);
  localStorage.setItem(key, b64);
  const canonical = getCanonicalRuffleSolKey();
  if (canonical !== key) {
    localStorage.setItem(canonical, b64);
  }
  return key;
}

export function numField(data: Record<string, SolValue> | null | undefined, key: string, fallback = 0): number {
  if (!data) return fallback;
  const v = data[key];
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function readFreeHelperSettings(): FreeHelperSettings {
  const rec = readFuncornSol();
  const d = rec?.data;
  const bRaw = numField(d, 'freeHelperButter', 0);
  const sRaw = numField(d, 'freeHelperSweet', 0);
  const butter: FreeHelperGrade = bRaw === 2 ? 2 : bRaw === 1 ? 1 : 0;
  const sweet: FreeHelperGrade = sRaw === 2 ? 2 : sRaw === 1 ? 1 : 0;
  const orderDeliver = numField(d, 'freeHelperOrder', 1) !== 0; // default ON so the new helper works out-of-the-box!
  return { butter, sweet, orderDeliver };
}

export function saveFreeHelperSettings(settings: FreeHelperSettings): void {
  const rec = readFuncornSol();
  const nextData: Record<string, SolValue> = rec ? { ...rec.data } : { valid: false };
  nextData.freeHelperButter = settings.butter;
  nextData.freeHelperSweet = settings.sweet;
  nextData.freeHelperOrder = settings.orderDeliver ? 1 : 0;
  writeFuncornSol(nextData, rec?.storageKey);
}

export function ensureDefaultFreeHelpersInitialized(): FreeHelperSettings {
  const rec = readFuncornSol();
  if (!rec || rec.data.freeHelperOrder === undefined) {
    const current = readFreeHelperSettings();
    saveFreeHelperSettings(current);
    return current;
  }
  return readFreeHelperSettings();
}

export function readPlayerNickname(): string {
  try {
    const rec = readFuncornSol();
    const solNick = rec?.data?.user_id;
    if (typeof solNick === 'string' && solNick.trim().length > 0) {
      return solNick.trim().slice(0, 12);
    }
    const stored = localStorage.getItem(NICKNAME_STORAGE_KEY);
    if (stored && stored.trim().length > 0) {
      return stored.trim().slice(0, 12);
    }
  } catch {
    // ignore
  }
  return DEFAULT_NICKNAME;
}

export function savePlayerNickname(raw: string): string {
  const clean = raw.trim().slice(0, 12) || DEFAULT_NICKNAME;
  try {
    localStorage.setItem(NICKNAME_STORAGE_KEY, clean);
    const rec = readFuncornSol();
    const nextData: Record<string, SolValue> = rec ? { ...rec.data } : { valid: false };
    nextData.user_id = clean;
    writeFuncornSol(nextData, rec?.storageKey);
  } catch {
    // ignore
  }
  return clean;
}

function getCanonicalBanjeomSolKey(): string {
  const host = typeof window !== 'undefined' && window.location.hostname ? window.location.hostname : 'localhost';
  return `${host}//${BANJEOM_SHARED_OBJECT_NAME}`;
}

function findExistingBanjeomSolKey(): string | null {
  try {
    const canonical = getCanonicalBanjeomSolKey();
    if (localStorage.getItem(canonical)) return canonical;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === BANJEOM_SHARED_OBJECT_NAME || k.endsWith(`/${BANJEOM_SHARED_OBJECT_NAME}`))) {
        return k;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function readBanjeomSol(): FuncornSolRecord | null {
  try {
    const key = findExistingBanjeomSolKey();
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const decoded = decodeSolBytes(base64ToBytes(raw));
    return {
      storageKey: key,
      name: decoded.name || BANJEOM_SHARED_OBJECT_NAME,
      data: decoded.data,
    };
  } catch {
    return null;
  }
}

export function readBanjeomName(): string {
  try {
    const rec = readBanjeomSol();
    const solName = rec?.data?.restaurantname;
    if (typeof solName === 'string' && solName.trim().length > 0) {
      return solName.trim().slice(0, 12);
    }
    const stored = localStorage.getItem(BANJEOM_NAME_STORAGE_KEY);
    if (stored && stored.trim().length > 0) {
      return stored.trim().slice(0, 12);
    }
  } catch {
    // ignore
  }
  return DEFAULT_BANJEOM_NAME;
}

export function saveBanjeomName(raw: string): string {
  const clean = raw.trim().slice(0, 12) || DEFAULT_BANJEOM_NAME;
  try {
    localStorage.setItem(BANJEOM_NAME_STORAGE_KEY, clean);
    const rec = readBanjeomSol();
    if (rec) {
      const nextData: Record<string, SolValue> = { ...rec.data, restaurantname: clean };
      const bytes = encodeSolBytes(rec.name || BANJEOM_SHARED_OBJECT_NAME, nextData);
      const b64 = bytesToBase64(bytes);
      localStorage.setItem(rec.storageKey, b64);
      const canonical = getCanonicalBanjeomSolKey();
      if (canonical !== rec.storageKey) {
        localStorage.setItem(canonical, b64);
      }
    }
  } catch {
    // ignore
  }
  return clean;
}

export interface PurchaseResult {
  ok: boolean;
  message: string;
  updatedData?: Record<string, SolValue>;
}

export function isPermanentItemOwned(
  data: Record<string, SolValue> | null | undefined,
  solKey: string,
): boolean {
  if (!data) return false;
  return numField(data, solKey, 0) > 0 || numField(data, `perm_${solKey}`, 0) > 0;
}

export function purchaseSpecialItem(item: SpecialShopItem): PurchaseResult {
  const rec = readFuncornSol();
  if (!rec || rec.data.valid !== true) {
    return {
      ok: false,
      message: '펀콘 공장 본게임에서 먼저 1일차 이상 진행해 세이브를 만든 뒤 구매할 수 있습니다.',
    };
  }

  const d: Record<string, SolValue> = { ...rec.data };
  if (isPermanentItemOwned(d, item.solKey)) {
    return {
      ok: false,
      message: `'${item.name}'은(는) 이미 영구 보유 중인 아이템입니다.`,
    };
  }

  if (item.requires && !isPermanentItemOwned(d, item.requires.solKey)) {
    return {
      ok: false,
      message: item.requires.message,
    };
  }

  const money = numField(d, 'total_GameMoney', 0);
  if (money < item.price) {
    return {
      ok: false,
      message: `펀(fun)이 부족합니다. (${item.price.toLocaleString()} fun 필요 / 현재 ${money.toLocaleString()} fun)`,
    };
  }

  // Upgrade any previously owned items to permanent value as well
  for (const sp of SPECIAL_SHOP_ITEMS) {
    if (isPermanentItemOwned(d, sp.solKey)) {
      d[sp.solKey] = PERMANENT_USES_VALUE;
      d[`perm_${sp.solKey}`] = 1;
    }
  }

  d.total_GameMoney = money - item.price;
  d[item.solKey] = PERMANENT_USES_VALUE;
  d[`perm_${item.solKey}`] = 1;
  d.valid = true;
  if (d.ver === undefined) d.ver = 1.1;

  writeFuncornSol(d, rec.storageKey);
  return {
    ok: true,
    message: `'${item.name}' 영구 구매 완료! (영구 적용 · 남은 보유재산: ${(money - item.price).toLocaleString()} fun)`,
    updatedData: d,
  };
}
