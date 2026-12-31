export interface GbaRomMeta {
  id: string;
  gameId: number;
  name: string;
  fileName: string;
  size: number;
  addedAt: number;
  lastPlayedAt: number | null;
}

interface GbaRomRecord extends GbaRomMeta {
  data: ArrayBuffer;
}

const DB_NAME = 'arcade_gba_library_v1';
const DB_VERSION = 1;
const STORE_NAME = 'roms';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 열기 실패'));
  });
}

function hashToGameId(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 900000000 + 100000000;
}

function cleanDisplayName(fileName: string): string {
  return fileName.replace(/\.(gba|zip)$/i, '').trim() || 'GBA 게임';
}

export function isSupportedGbaFile(fileName: string): boolean {
  return /\.(gba|zip)$/i.test(fileName);
}

export function formatRomSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function listGbaRoms(): Promise<GbaRomMeta[]> {
  const db = await openDb();
  try {
    return await new Promise<GbaRomMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      const items: GbaRomMeta[] = [];

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          items.sort((a, b) => (b.lastPlayedAt ?? b.addedAt) - (a.lastPlayedAt ?? a.addedAt));
          resolve(items);
          return;
        }
        const rec = cursor.value as GbaRomRecord;
        items.push({
          id: rec.id,
          gameId: rec.gameId,
          name: rec.name,
          fileName: rec.fileName,
          size: rec.size,
          addedAt: rec.addedAt,
          lastPlayedAt: rec.lastPlayedAt ?? null,
        });
        cursor.continue();
      };
      req.onerror = () => reject(req.error || new Error('GBA 목록 조회 실패'));
    });
  } finally {
    db.close();
  }
}

export async function saveGbaRom(file: File): Promise<GbaRomMeta> {
  if (!isSupportedGbaFile(file.name)) {
    throw new Error('지원하지 않는 파일 형식입니다. .gba 또는 .zip 파일만 추가할 수 있습니다.');
  }
  const buffer = await file.arrayBuffer();
  if (buffer.byteLength < 192) {
    throw new Error('유효한 GBA 롬 파일이 아닙니다.');
  }

  const name = cleanDisplayName(file.name);
  // Reuse stable id for same filename + size so re-adding updates instead of duplicating
  const id = `gba_${hashToGameId(`${file.name}:${buffer.byteLength}`)}`;
  const gameId = hashToGameId(`${name}:${buffer.byteLength}`);
  const now = Date.now();

  const record: GbaRomRecord = {
    id,
    gameId,
    name,
    fileName: file.name,
    size: buffer.byteLength,
    addedAt: now,
    lastPlayedAt: null,
    data: buffer,
  };

  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('GBA 롬 저장 실패'));
    });
  } finally {
    db.close();
  }

  return {
    id: record.id,
    gameId: record.gameId,
    name: record.name,
    fileName: record.fileName,
    size: record.size,
    addedAt: record.addedAt,
    lastPlayedAt: record.lastPlayedAt,
  };
}

export async function touchGbaRomLastPlayed(id: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const rec = getReq.result as GbaRomRecord | undefined;
        if (rec) {
          rec.lastPlayedAt = Date.now();
          store.put(rec);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('실행 기록 갱신 실패'));
    });
  } finally {
    db.close();
  }
}

export async function deleteGbaRom(id: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('GBA 롬 삭제 실패'));
    });
  } finally {
    db.close();
  }
}
