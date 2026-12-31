import { createClient, SupabaseClient } from '@supabase/supabase-js';

const FALLBACK_URL = 'https://vheqqjzojiashfyaxxwj.supabase.co';
const FALLBACK_KEY = 'sb_publishable_oU6QctUlHkbFFCtpoAFrig_1mUvvyUn';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || FALLBACK_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || FALLBACK_KEY;

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export type CloudStatus = 'online' | 'schema_needed' | 'offline';
export type GameSaveScope = 'funcorn' | 'hanbang' | 'banjeom' | 'digboy';

const SCOPE_META: Record<
  GameSaveScope,
  {
    codeKey: string;
    codePrefix: string;
    playerName: string;
    label: string;
    soName: string;
  }
> = {
  funcorn: {
    codeKey: 'funcorn_swf_sync_code',
    codePrefix: 'FC-',
    playerName: 'FUNCORN_SWF',
    label: '펀콘 공장',
    soName: 'FunittoFlash_Funcorn',
  },
  hanbang: {
    codeKey: 'hanbang_swf_sync_code',
    codePrefix: 'HB-',
    playerName: 'HANBANG_SWF',
    label: '한방부르스',
    soName: 'FunittoFlash',
  },
  banjeom: {
    codeKey: 'banjeom_swf_sync_code',
    codePrefix: 'BJ-',
    playerName: 'BANJEOM_SWF',
    label: '반점의 제왕',
    soName: 'FunittoFlash_Food',
  },
  digboy: {
    codeKey: 'digboy_swf_sync_code',
    codePrefix: 'DG-',
    playerName: 'DIGBOY_SWF',
    label: '굴착소년 쿵',
    soName: 'HangameFlash',
  },
};

export function isKeyForGameScope(key: string, scope: GameSaveScope): boolean {
  const so = SCOPE_META[scope].soName;
  return key === so || key.endsWith(`/${so}`);
}

export function getOrCreateSyncCode(scope: GameSaveScope = 'funcorn'): string {
  const meta = SCOPE_META[scope];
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

export function setSyncCode(code: string, scope: GameSaveScope = 'funcorn'): string {
  const meta = SCOPE_META[scope];
  const clean = code.trim().toUpperCase().slice(0, 24);
  if (!clean) return getOrCreateSyncCode(scope);
  try {
    localStorage.setItem(meta.codeKey, clean);
  } catch {
    // ignore
  }
  return clean;
}

// Collect ONLY the Ruffle SharedObject entries belonging to the specified game scope
export function exportRuffleSharedObjects(scope: GameSaveScope = 'funcorn'): Record<string, string> {
  const snapshot: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (isKeyForGameScope(k, scope)) {
        const val = localStorage.getItem(k);
        if (val !== null) snapshot[k] = val;
      }
    }
  } catch {
    // ignore
  }
  return snapshot;
}

export function clearRuffleSharedObjects(scope: GameSaveScope): number {
  const entries = exportRuffleSharedObjects(scope);
  let removed = 0;
  try {
    for (const key of Object.keys(entries)) {
      localStorage.removeItem(key);
      removed += 1;
    }
  } catch {
    // ignore
  }
  return removed;
}

export function importRuffleSharedObjects(
  data: Record<string, string>,
  scope: GameSaveScope = 'funcorn',
): number {
  let count = 0;
  try {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    for (const [k, v] of Object.entries(data)) {
      if (typeof v !== 'string') continue;
      if (!isKeyForGameScope(k, scope)) continue;
      localStorage.setItem(k, v);
      if (host && k.includes('//')) {
        const tail = k.split('//').slice(1).join('//');
        const remapped = `${host}//${tail}`;
        if (remapped !== k) {
          localStorage.setItem(remapped, v);
        }
      }
      count += 1;
    }
  } catch {
    // ignore
  }
  return count;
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

export async function backupSharedObjectsToCloud(
  syncCode: string,
  scope: GameSaveScope = 'funcorn',
): Promise<{ status: CloudStatus; message: string }> {
  const meta = SCOPE_META[scope];
  const entries = exportRuffleSharedObjects(scope);
  const keys = Object.keys(entries);
  if (keys.length === 0) {
    return {
      status: 'online',
      message: `아직 저장된 ${meta.label} 세이브(${meta.soName})가 없습니다. ${meta.label}에서 진행 후 저장해 보세요.`,
    };
  }
  try {
    const { error } = await supabase.from('factory_saves').upsert(
      {
        player_id: syncCode,
        player_name: meta.playerName,
        save_data: {
          scope,
          sharedObjects: entries,
          savedAt: new Date().toISOString(),
        },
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
    return {
      status: 'online',
      message: `${meta.label} 클라우드 백업 완료! (코드: ${syncCode})`,
    };
  } catch (err) {
    return { status: 'offline', message: err instanceof Error ? err.message : '네트워크 오류' };
  }
}

export async function restoreSharedObjectsFromCloud(
  targetCode: string,
  scope: GameSaveScope = 'funcorn',
): Promise<{ status: CloudStatus; restoredCount: number; message: string }> {
  const meta = SCOPE_META[scope];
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
    const raw = data?.save_data as { sharedObjects?: Record<string, string> } | null;
    if (!raw?.sharedObjects) {
      return {
        status: 'online',
        restoredCount: 0,
        message: `'${clean}' 코드로 저장된 ${meta.label} 백업이 없습니다.`,
      };
    }
    const restoredCount = importRuffleSharedObjects(raw.sharedObjects, scope);
    if (restoredCount === 0) {
      return {
        status: 'online',
        restoredCount: 0,
        message: `'${clean}' 백업에는 ${meta.label} 세이브(${meta.soName})가 들어 있지 않습니다.`,
      };
    }
    setSyncCode(clean, scope);
    return {
      status: 'online',
      restoredCount,
      message: `${meta.label} 세이브('${clean}')를 불러왔습니다!`,
    };
  } catch (err) {
    return {
      status: 'offline',
      restoredCount: 0,
      message: err instanceof Error ? err.message : '네트워크 오류',
    };
  }
}
