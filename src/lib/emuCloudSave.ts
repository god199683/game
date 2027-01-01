import { CloudStatus, supabase } from './supabase';

export type EmuPlatform = 'gba' | 'nds';

export interface EmuRomHint {
  name: string;
  saveKey?: string;
  fileName?: string;
}

interface SerializedBinaryEntry {
  encoding: 'gzip-b64' | 'raw-b64';
  data: string;
  size: number;
  mode?: number;
  timestamp?: number;
}

interface EmuCloudPayload {
  kind: 'emu_saves_v1';
  platform: EmuPlatform;
  savedAt: string;
  idbfsFiles: Record<string, SerializedBinaryEntry>;
  stateFiles: Record<string, SerializedBinaryEntry>;
  settings: Record<string, string>;
}

const IDBFS_DB_NAME = '/data/saves';
const IDBFS_DB_VERSION = 21;
const IDBFS_STORE_NAME = 'FILE_DATA';

const STATES_DB_NAME = 'EmulatorJS-states';
const STATES_STORE_NAME = 'states';
const EJS_KEYS_KEY = '?EJS_KEYS!';

const MAX_SINGLE_STATE_COMPRESSED_BYTES = 600 * 1024;
const MAX_TOTAL_COMPRESSED_BYTES = 2600 * 1024;

const PLATFORM_META: Record<
  EmuPlatform,
  {
    codeKey: string;
    codePrefix: string;
    playerName: string;
    label: string;
  }
> = {
  gba: {
    codeKey: 'arcade_gba_sync_code',
    codePrefix: 'GB-',
    playerName: 'ARCADE_GBA_SAVE',
    label: 'GBA',
  },
  nds: {
    codeKey: 'arcade_nds_sync_code',
    codePrefix: 'DS-',
    playerName: 'ARCADE_NDS_SAVE',
    label: '닌텐도 DS',
  },
};

export function getOrCreateEmuSyncCode(platform: EmuPlatform): string {
  const meta = PLATFORM_META[platform];
  try {
    const existing = localStorage.getItem(meta.codeKey);
    if (existing && existing.length >= 6) return existing;
    const code = meta.codePrefix + Math.random().toString(36).slice(2, 8).toUpperCase();
    localStorage.setItem(meta.codeKey, code);
    return code;
  } catch {
    return `${meta.codePrefix}LOCAL`;
  }
}

export function setEmuSyncCode(code: string, platform: EmuPlatform): string {
  const meta = PLATFORM_META[platform];
  const clean = code.trim().toUpperCase().slice(0, 24);
  if (!clean) return getOrCreateEmuSyncCode(platform);
  try {
    localStorage.setItem(meta.codeKey, clean);
  } catch {
    // ignore
  }
  return clean;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(sub));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function compressBytes(bytes: Uint8Array): Promise<{ encoding: 'gzip-b64' | 'raw-b64'; out: Uint8Array }> {
  try {
    if (typeof CompressionStream === 'function') {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      writer.write(copy);
      writer.close();
      const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      if (compressed.byteLength < bytes.byteLength) {
        return { encoding: 'gzip-b64', out: compressed };
      }
    }
  } catch {
    // fallback to raw
  }
  return { encoding: 'raw-b64', out: bytes };
}

async function decompressEntry(entry: SerializedBinaryEntry): Promise<Uint8Array> {
  const raw = base64ToUint8(entry.data);
  if (entry.encoding === 'gzip-b64') {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('이 브라우저는 압축 해제를 지원하지 않습니다. 최신 브라우저로 업데이트해 주세요.');
    }
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    writer.write(copy);
    writer.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }
  return raw;
}

function toUint8Array(val: unknown): Uint8Array | null {
  if (!val) return null;
  if (val instanceof Uint8Array) return val;
  if (ArrayBuffer.isView(val)) {
    return new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
  }
  if (val instanceof ArrayBuffer) {
    return new Uint8Array(val);
  }
  return null;
}

function extractBaseName(pathOrKey: string): string {
  const fileName = pathOrKey.split('/').pop() || pathOrKey;
  return fileName.replace(/\.(srm|sav|dsv|rtc|state|eep|fla|mpk|gba|nds)$/i, '').toLowerCase().trim();
}

function buildRomNameSet(roms: EmuRomHint[]): Set<string> {
  const set = new Set<string>();
  for (const r of roms) {
    if (r.saveKey) set.add(r.saveKey.toLowerCase().trim());
    if (r.name) set.add(r.name.toLowerCase().trim());
    if (r.fileName) set.add(extractBaseName(r.fileName));
  }
  return set;
}

function belongsToPlatformSave(
  pathKey: string,
  platform: EmuPlatform,
  targetRomNames: Set<string>,
  otherRomNames: Set<string>,
): boolean {
  const lower = pathKey.toLowerCase();
  const base = extractBaseName(pathKey);
  if (targetRomNames.has(base)) return true;
  if (otherRomNames.has(base)) return false;

  if (platform === 'nds') {
    if (lower.endsWith('.dsv')) return true;
    if (lower.endsWith('.srm') || lower.endsWith('.rtc')) return false;
    // .sav without matching ROM name: include in NDS only if it looks like NDS save or no GBA ROMs match
    return lower.endsWith('.sav');
  } else {
    if (lower.endsWith('.srm') || lower.endsWith('.rtc')) return true;
    if (lower.endsWith('.dsv')) return false;
    return lower.endsWith('.sav');
  }
}

function belongsToPlatformState(
  stateKey: string,
  platform: EmuPlatform,
  targetRomNames: Set<string>,
  otherRomNames: Set<string>,
): boolean {
  if (stateKey === EJS_KEYS_KEY) return false;
  const base = extractBaseName(stateKey);
  if (targetRomNames.has(base)) return true;
  if (otherRomNames.has(base)) return false;
  // If we cannot distinguish which platform a state belongs to, only include if the other list is empty
  return otherRomNames.size === 0 && platform === 'gba';
}

function belongsToPlatformSettings(key: string, platform: EmuPlatform): boolean {
  if (!key.startsWith('ejs-') || !key.endsWith('-settings')) return false;
  const lower = key.toLowerCase();
  if (platform === 'gba') {
    return lower.includes('-gba-') || lower.includes('-mgba-');
  }
  return lower.includes('-nds-') || lower.includes('-desmume') || lower.includes('-melonds');
}

async function openExistingDb(dbName: string): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  if (typeof indexedDB.databases === 'function') {
    try {
      const dbs = await indexedDB.databases();
      if (!dbs.some((d) => d.name === dbName)) {
        return null;
      }
    } catch {
      // fall through and attempt open
    }
  }
  return await new Promise<IDBDatabase | null>((resolve) => {
    let createdFresh = false;
    const req = indexedDB.open(dbName);
    req.onupgradeneeded = () => {
      createdFresh = true;
    };
    req.onsuccess = () => {
      const db = req.result;
      if (createdFresh && db.objectStoreNames.length === 0) {
        db.close();
        try {
          indexedDB.deleteDatabase(dbName);
        } catch {
          // ignore
        }
        resolve(null);
        return;
      }
      resolve(db);
    };
    req.onerror = () => resolve(null);
  });
}

async function openIdbfsForWrite(): Promise<IDBDatabase> {
  // Check if DB already exists with FILE_DATA store at any version
  const existing = await openExistingDb(IDBFS_DB_NAME);
  if (existing) {
    if (existing.objectStoreNames.contains(IDBFS_STORE_NAME)) {
      return existing;
    }
    const nextVersion = Math.max(IDBFS_DB_VERSION, existing.version + 1);
    existing.close();
    return await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(IDBFS_DB_NAME, nextVersion);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDBFS_STORE_NAME)) {
          db.createObjectStore(IDBFS_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IDBFS 저장소 열기 실패'));
    });
  }

  // Brand-new browser: create at Emscripten IDBFS standard version 21
  return await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(IDBFS_DB_NAME, IDBFS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDBFS_STORE_NAME)) {
        db.createObjectStore(IDBFS_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IDBFS 저장소 생성 실패'));
  });
}

async function openStatesDbForWrite(): Promise<IDBDatabase> {
  return await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(STATES_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STATES_STORE_NAME)) {
        db.createObjectStore(STATES_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('상태 저장소 열기 실패'));
  });
}

interface RawIdbfsFile {
  contents: Uint8Array;
  mode: number;
  timestamp: number;
}

async function readAllIdbfsFiles(): Promise<Record<string, RawIdbfsFile>> {
  const db = await openExistingDb(IDBFS_DB_NAME);
  if (!db) return {};
  try {
    if (!db.objectStoreNames.contains(IDBFS_STORE_NAME)) return {};
    return await new Promise<Record<string, RawIdbfsFile>>((resolve) => {
      const out: Record<string, RawIdbfsFile> = {};
      const tx = db.transaction([IDBFS_STORE_NAME], 'readonly');
      const store = tx.objectStore(IDBFS_STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(out);
          return;
        }
        const key = String(cursor.key);
        const val = cursor.value as { contents?: unknown; mode?: number; timestamp?: Date | number } | undefined;
        const bytes = toUint8Array(val?.contents);
        if (bytes && bytes.byteLength > 0) {
          const ts =
            val?.timestamp instanceof Date
              ? val.timestamp.getTime()
              : typeof val?.timestamp === 'number'
              ? val.timestamp
              : Date.now();
          out[key] = {
            contents: new Uint8Array(bytes),
            mode: typeof val?.mode === 'number' ? val.mode : 33206,
            timestamp: ts,
          };
        }
        cursor.continue();
      };
      req.onerror = () => resolve(out);
    });
  } finally {
    db.close();
  }
}

async function readAllEjsStates(): Promise<Record<string, Uint8Array>> {
  const db = await openExistingDb(STATES_DB_NAME);
  if (!db) return {};
  try {
    if (!db.objectStoreNames.contains(STATES_STORE_NAME)) return {};
    return await new Promise<Record<string, Uint8Array>>((resolve) => {
      const out: Record<string, Uint8Array> = {};
      const tx = db.transaction([STATES_STORE_NAME], 'readonly');
      const store = tx.objectStore(STATES_STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(out);
          return;
        }
        const key = String(cursor.key);
        if (key !== EJS_KEYS_KEY) {
          const bytes = toUint8Array(cursor.value);
          if (bytes && bytes.byteLength > 0) {
            out[key] = new Uint8Array(bytes);
          }
        }
        cursor.continue();
      };
      req.onerror = () => resolve(out);
    });
  } finally {
    db.close();
  }
}

async function writeIdbfsFiles(entries: Record<string, RawIdbfsFile>): Promise<number> {
  const keys = Object.keys(entries);
  if (keys.length === 0) return 0;
  const db = await openIdbfsForWrite();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([IDBFS_STORE_NAME], 'readwrite');
      const store = tx.objectStore(IDBFS_STORE_NAME);
      for (const key of keys) {
        const item = entries[key];
        store.put(
          {
            timestamp: new Date(item.timestamp || Date.now()),
            mode: item.mode || 33206,
            contents: item.contents,
          },
          key,
        );
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('인게임 세이브 복원 실패'));
    });
    return keys.length;
  } finally {
    db.close();
  }
}

async function writeEjsStates(entries: Record<string, Uint8Array>): Promise<number> {
  const keys = Object.keys(entries);
  if (keys.length === 0) return 0;
  const db = await openStatesDbForWrite();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STATES_STORE_NAME], 'readwrite');
      const store = tx.objectStore(STATES_STORE_NAME);
      const getKeysReq = store.get(EJS_KEYS_KEY);
      getKeysReq.onsuccess = () => {
        const existingKeys = Array.isArray(getKeysReq.result) ? [...(getKeysReq.result as string[])] : [];
        for (const k of keys) {
          store.put(entries[k], k);
          if (!existingKeys.includes(k)) {
            existingKeys.push(k);
          }
        }
        store.put(existingKeys, EJS_KEYS_KEY);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('퀵세이브 복원 실패'));
    });
    return keys.length;
  } finally {
    db.close();
  }
}

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export async function backupEmuSavesToCloud(
  syncCode: string,
  platform: EmuPlatform,
  targetRoms: EmuRomHint[],
  otherRoms: EmuRomHint[],
): Promise<{ status: CloudStatus; message: string }> {
  const meta = PLATFORM_META[platform];
  const targetNames = buildRomNameSet(targetRoms);
  const otherNames = buildRomNameSet(otherRoms);

  const allIdbfs = await readAllIdbfsFiles();
  const allStates = await readAllEjsStates();

  const serializedIdbfs: Record<string, SerializedBinaryEntry> = {};
  const serializedStates: Record<string, SerializedBinaryEntry> = {};
  const settings: Record<string, string> = {};

  let totalBytes = 0;
  let skippedLargeStates = 0;

  for (const [key, item] of Object.entries(allIdbfs)) {
    if (!belongsToPlatformSave(key, platform, targetNames, otherNames)) continue;
    const { encoding, out } = await compressBytes(item.contents);
    if (totalBytes + out.byteLength > MAX_TOTAL_COMPRESSED_BYTES) continue;
    totalBytes += out.byteLength;
    serializedIdbfs[key] = {
      encoding,
      data: uint8ToBase64(out),
      size: item.contents.byteLength,
      mode: item.mode,
      timestamp: item.timestamp,
    };
  }

  for (const [key, bytes] of Object.entries(allStates)) {
    if (!belongsToPlatformState(key, platform, targetNames, otherNames)) continue;
    const { encoding, out } = await compressBytes(bytes);
    if (
      out.byteLength > MAX_SINGLE_STATE_COMPRESSED_BYTES ||
      totalBytes + out.byteLength > MAX_TOTAL_COMPRESSED_BYTES
    ) {
      skippedLargeStates += 1;
      continue;
    }
    totalBytes += out.byteLength;
    serializedStates[key] = {
      encoding,
      data: uint8ToBase64(out),
      size: bytes.byteLength,
    };
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !belongsToPlatformSettings(k, platform)) continue;
      const v = localStorage.getItem(k);
      if (v !== null) settings[k] = v;
    }
  } catch {
    // ignore
  }

  const saveCount = Object.keys(serializedIdbfs).length;
  const stateCount = Object.keys(serializedStates).length;
  const settingCount = Object.keys(settings).length;

  if (saveCount === 0 && stateCount === 0 && settingCount === 0) {
    return {
      status: 'online',
      message: `아직 저장된 ${meta.label} 세이브가 없습니다. 게임 안에서 저장(인게임 세이브) 후 백업해 주세요.`,
    };
  }

  const payload: EmuCloudPayload = {
    kind: 'emu_saves_v1',
    platform,
    savedAt: new Date().toISOString(),
    idbfsFiles: serializedIdbfs,
    stateFiles: serializedStates,
    settings,
  };

  try {
    const { error } = await supabase.from('factory_saves').upsert(
      {
        player_id: syncCode,
        player_name: meta.playerName,
        save_data: payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' },
    );

    if (error) {
      if (isMissingTable(error)) {
        return { status: 'schema_needed', message: 'Supabase에 schema.sql을 먼저 실행해 주세요.' };
      }
      return { status: 'offline', message: error.message };
    }

    const parts: string[] = [];
    if (saveCount > 0) parts.push(`인게임 세이브 ${saveCount}개`);
    if (stateCount > 0) parts.push(`퀵세이브 ${stateCount}개`);
    if (settingCount > 0 && parts.length === 0) parts.push(`치트·설정 ${settingCount}개`);

    const skipNote =
      skippedLargeStates > 0 ? ` (대용량 퀵세이브 ${skippedLargeStates}개 제외, 인게임 저장 권장)` : '';

    return {
      status: 'online',
      message: `${meta.label} 클라우드 백업 완료! [${parts.join(', ')}] (코드: ${syncCode})${skipNote}`,
    };
  } catch (err) {
    return { status: 'offline', message: err instanceof Error ? err.message : '네트워크 오류' };
  }
}

export async function restoreEmuSavesFromCloud(
  targetCode: string,
  platform: EmuPlatform,
): Promise<{ status: CloudStatus; restoredCount: number; message: string }> {
  const meta = PLATFORM_META[platform];
  const clean = targetCode.trim().toUpperCase();

  try {
    const { data, error } = await supabase
      .from('factory_saves')
      .select('save_data')
      .eq('player_id', clean)
      .maybeSingle();

    if (error) {
      if (isMissingTable(error)) {
        return { status: 'schema_needed', restoredCount: 0, message: 'Supabase 테이블 미생성' };
      }
      return { status: 'offline', restoredCount: 0, message: error.message };
    }

    const payload = data?.save_data as EmuCloudPayload | null;
    if (!payload || payload.kind !== 'emu_saves_v1') {
      return {
        status: 'online',
        restoredCount: 0,
        message: `'${clean}' 코드로 저장된 ${meta.label} 클라우드 세이브가 없습니다.`,
      };
    }

    if (payload.platform !== platform) {
      const otherLabel = PLATFORM_META[payload.platform]?.label || payload.platform;
      return {
        status: 'online',
        restoredCount: 0,
        message: `'${clean}' 코드는 ${otherLabel} 전용 백업입니다. ${otherLabel} 세이브 탭에서 복원해 주세요.`,
      };
    }

    const idbfsToWrite: Record<string, RawIdbfsFile> = {};
    for (const [key, entry] of Object.entries(payload.idbfsFiles || {})) {
      const contents = await decompressEntry(entry);
      idbfsToWrite[key] = {
        contents,
        mode: entry.mode || 33206,
        timestamp: entry.timestamp || Date.now(),
      };
    }

    const statesToWrite: Record<string, Uint8Array> = {};
    for (const [key, entry] of Object.entries(payload.stateFiles || {})) {
      statesToWrite[key] = await decompressEntry(entry);
    }

    const restoredFiles = await writeIdbfsFiles(idbfsToWrite);
    const restoredStates = await writeEjsStates(statesToWrite);

    let restoredSettings = 0;
    try {
      for (const [k, v] of Object.entries(payload.settings || {})) {
        if (typeof v === 'string' && k.startsWith('ejs-')) {
          localStorage.setItem(k, v);
          restoredSettings += 1;
        }
      }
    } catch {
      // ignore
    }

    const totalRestored = restoredFiles + restoredStates + restoredSettings;
    if (totalRestored === 0) {
      return {
        status: 'online',
        restoredCount: 0,
        message: `'${clean}' 백업에 복원할 ${meta.label} 데이터가 들어 있지 않습니다.`,
      };
    }

    setEmuSyncCode(clean, platform);
    const parts: string[] = [];
    if (restoredFiles > 0) parts.push(`인게임 세이브 ${restoredFiles}개`);
    if (restoredStates > 0) parts.push(`퀵세이브 ${restoredStates}개`);
    if (restoredSettings > 0) parts.push(`설정 ${restoredSettings}개`);

    return {
      status: 'online',
      restoredCount: totalRestored,
      message: `${meta.label} 세이브('${clean}')를 복원했습니다! [${parts.join(', ')}] (같은 롬을 실행하면 이어서 플레이됩니다)`,
    };
  } catch (err) {
    return {
      status: 'offline',
      restoredCount: 0,
      message: err instanceof Error ? err.message : '복원 중 오류 발생',
    };
  }
}

export async function clearLocalEmuSaves(
  platform: EmuPlatform,
  targetRoms: EmuRomHint[],
  otherRoms: EmuRomHint[],
): Promise<number> {
  const targetNames = buildRomNameSet(targetRoms);
  const otherNames = buildRomNameSet(otherRoms);
  let removed = 0;

  const idbfsDb = await openExistingDb(IDBFS_DB_NAME);
  if (idbfsDb) {
    try {
      if (idbfsDb.objectStoreNames.contains(IDBFS_STORE_NAME)) {
        await new Promise<void>((resolve) => {
          const tx = idbfsDb.transaction([IDBFS_STORE_NAME], 'readwrite');
          const store = tx.objectStore(IDBFS_STORE_NAME);
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) return;
            const key = String(cursor.key);
            if (belongsToPlatformSave(key, platform, targetNames, otherNames)) {
              cursor.delete();
              removed += 1;
            }
            cursor.continue();
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } finally {
      idbfsDb.close();
    }
  }

  const statesDb = await openExistingDb(STATES_DB_NAME);
  if (statesDb) {
    try {
      if (statesDb.objectStoreNames.contains(STATES_STORE_NAME)) {
        await new Promise<void>((resolve) => {
          const tx = statesDb.transaction([STATES_STORE_NAME], 'readwrite');
          const store = tx.objectStore(STATES_STORE_NAME);
          const deletedKeys: string[] = [];
          const req = store.openCursor();
          req.onsuccess = () => {
            const cursor = req.result;
            if (!cursor) {
              if (deletedKeys.length > 0) {
                const kReq = store.get(EJS_KEYS_KEY);
                kReq.onsuccess = () => {
                  if (Array.isArray(kReq.result)) {
                    const next = (kReq.result as string[]).filter((k) => !deletedKeys.includes(k));
                    store.put(next, EJS_KEYS_KEY);
                  }
                };
              }
              return;
            }
            const key = String(cursor.key);
            if (belongsToPlatformState(key, platform, targetNames, otherNames)) {
              cursor.delete();
              deletedKeys.push(key);
              removed += 1;
            }
            cursor.continue();
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } finally {
      statesDb.close();
    }
  }

  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && belongsToPlatformSettings(k, platform)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      localStorage.removeItem(k);
      removed += 1;
    }
  } catch {
    // ignore
  }

  return removed;
}
