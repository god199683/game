import { applyRomPatch, isSupportedPatchFile } from './romPatcher';

export interface GbaRomMeta {
  id: string;
  gameId: number;
  name: string;
  saveKey?: string;
  fileName: string;
  size: number;
  addedAt: number;
  lastPlayedAt: number | null;
  patchName?: string | null;
}

interface GbaRomRecord extends GbaRomMeta {
  data: ArrayBuffer;
  originalData?: ArrayBuffer;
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
          saveKey: rec.saveKey ?? rec.name,
          fileName: rec.fileName,
          size: rec.size,
          addedAt: rec.addedAt,
          lastPlayedAt: rec.lastPlayedAt ?? null,
          patchName: rec.patchName ?? null,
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
    saveKey: name,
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

export async function renameGbaRom(id: string, nextNameRaw: string): Promise<GbaRomMeta> {
  const cleanName = nextNameRaw.trim().slice(0, 48);
  if (!cleanName) {
    throw new Error('변경할 이름을 입력해 주세요.');
  }

  const db = await openDb();
  try {
    const rec = await new Promise<GbaRomRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as GbaRomRecord | undefined);
      req.onerror = () => reject(req.error || new Error('GBA 롬을 불러올 수 없습니다.'));
    });

    if (!rec) {
      throw new Error('대상 GBA 롬을 보관함에서 찾을 수 없습니다.');
    }

    // Keep original saveKey so existing EmulatorJS SRAM / save states stay linked!
    const updated: GbaRomRecord = {
      ...rec,
      saveKey: rec.saveKey ?? rec.name,
      name: cleanName,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('GBA 롬 이름 저장 실패'));
    });

    return {
      id: updated.id,
      gameId: updated.gameId,
      name: updated.name,
      saveKey: updated.saveKey,
      fileName: updated.fileName,
      size: updated.size,
      addedAt: updated.addedAt,
      lastPlayedAt: updated.lastPlayedAt ?? null,
      patchName: updated.patchName ?? null,
    };
  } finally {
    db.close();
  }
}

export async function applyPatchToGbaRom(romId: string, patchFile: File): Promise<GbaRomMeta> {
  if (!isSupportedPatchFile(patchFile.name)) {
    throw new Error('지원하지 않는 패치 형식입니다. .ips, .bps, .ups 파일만 적용할 수 있습니다.');
  }
  const patchBuffer = await patchFile.arrayBuffer();

  const db = await openDb();
  try {
    const rec = await new Promise<GbaRomRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(romId);
      req.onsuccess = () => resolve(req.result as GbaRomRecord | undefined);
      req.onerror = () => reject(req.error || new Error('GBA 롬을 불러올 수 없습니다.'));
    });

    if (!rec || !rec.data) {
      throw new Error('대상 GBA 롬을 보관함에서 찾을 수 없습니다.');
    }
    if (/\.zip$/i.test(rec.fileName)) {
      throw new Error(
        '압축(.zip) 롬에는 패치를 직접 적용할 수 없습니다. 압축을 푼 .gba 파일을 등록한 뒤 패치를 적용해 주세요.',
      );
    }

    const baseRom = rec.originalData ?? rec.data;
    const patched = applyRomPatch(baseRom, patchBuffer, patchFile.name);

    const updated: GbaRomRecord = {
      ...rec,
      originalData: baseRom,
      data: patched,
      size: patched.byteLength,
      patchName: patchFile.name,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('패치 적용 결과 저장 실패'));
    });

    return {
      id: updated.id,
      gameId: updated.gameId,
      name: updated.name,
      fileName: updated.fileName,
      size: updated.size,
      addedAt: updated.addedAt,
      lastPlayedAt: updated.lastPlayedAt ?? null,
      patchName: updated.patchName ?? null,
    };
  } finally {
    db.close();
  }
}

export async function removePatchFromGbaRom(romId: string): Promise<GbaRomMeta> {
  const db = await openDb();
  try {
    const rec = await new Promise<GbaRomRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(romId);
      req.onsuccess = () => resolve(req.result as GbaRomRecord | undefined);
      req.onerror = () => reject(req.error || new Error('GBA 롬을 불러올 수 없습니다.'));
    });

    if (!rec) {
      throw new Error('대상 GBA 롬을 보관함에서 찾을 수 없습니다.');
    }

    const restoredData = rec.originalData ?? rec.data;
    const updated: GbaRomRecord = {
      id: rec.id,
      gameId: rec.gameId,
      name: rec.name,
      fileName: rec.fileName,
      size: restoredData.byteLength,
      addedAt: rec.addedAt,
      lastPlayedAt: rec.lastPlayedAt ?? null,
      patchName: null,
      data: restoredData,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('원본 롬 복구 실패'));
    });

    return {
      id: updated.id,
      gameId: updated.gameId,
      name: updated.name,
      fileName: updated.fileName,
      size: updated.size,
      addedAt: updated.addedAt,
      lastPlayedAt: updated.lastPlayedAt ?? null,
      patchName: null,
    };
  } finally {
    db.close();
  }
}
