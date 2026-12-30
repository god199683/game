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

const SYNC_CODE_KEY = 'funcorn_swf_sync_code';

export function getOrCreateSyncCode(): string {
  try {
    const existing = localStorage.getItem(SYNC_CODE_KEY);
    if (existing && existing.length >= 6) return existing;
    const code = 'FC-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    localStorage.setItem(SYNC_CODE_KEY, code);
    return code;
  } catch {
    return 'FC-LOCAL';
  }
}

export function setSyncCode(code: string): string {
  const clean = code.trim().toUpperCase().slice(0, 24);
  if (!clean) return getOrCreateSyncCode();
  try {
    localStorage.setItem(SYNC_CODE_KEY, clean);
  } catch {
    // ignore
  }
  return clean;
}

// Collect all Ruffle SharedObject entries stored in localStorage (e.g. FunittoFlash_Funcorn)
export function exportRuffleSharedObjects(): Record<string, string> {
  const snapshot: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k === SYNC_CODE_KEY) continue;
      // Ruffle stores SharedObjects under keys containing the origin/path or FunittoFlash_Funcorn
      if (k.includes('FunittoFlash_Funcorn') || k.includes('//') || k.startsWith('ruffle')) {
        const val = localStorage.getItem(k);
        if (val !== null) snapshot[k] = val;
      }
    }
  } catch {
    // ignore
  }
  return snapshot;
}

export function importRuffleSharedObjects(data: Record<string, string>): number {
  let count = 0;
  try {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    for (const [k, v] of Object.entries(data)) {
      if (typeof v === 'string') {
        localStorage.setItem(k, v);
        // Also remap hostname prefix so cloud saves work seamlessly across localhost / github.io
        if (host && k.includes('//')) {
          const tail = k.split('//').slice(1).join('//');
          const remapped = `${host}//${tail}`;
          if (remapped !== k) {
            localStorage.setItem(remapped, v);
          }
        }
        count += 1;
      }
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
  return code === '42P01' || code === 'PGRST205' || msg.includes('could not find the table') || msg.includes('does not exist');
}

export async function backupSharedObjectsToCloud(
  syncCode: string
): Promise<{ status: CloudStatus; message: string }> {
  const entries = exportRuffleSharedObjects();
  const keys = Object.keys(entries);
  if (keys.length === 0) {
    return {
      status: 'online',
      message: '아직 저장된 게임 세이브(SharedObject)가 없습니다. 게임 내에서 하루 진행 후 저장해 보세요.',
    };
  }
  try {
    const { error } = await supabase.from('factory_saves').upsert(
      {
        player_id: syncCode,
        player_name: 'FUNCORN_SWF',
        save_data: { sharedObjects: entries, savedAt: new Date().toISOString() },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
    if (error) {
      if (isMissingTable(error)) {
        return { status: 'schema_needed', message: 'Supabase에 schema.sql을 먼저 실행해 주세요.' };
      }
      return { status: 'offline', message: error.message };
    }
    return { status: 'online', message: `클라우드 백업 완료! (${keys.length}개 세이브 슬롯 저장됨)` };
  } catch (err) {
    return { status: 'offline', message: err instanceof Error ? err.message : '네트워크 오류' };
  }
}

export async function restoreSharedObjectsFromCloud(
  targetCode: string
): Promise<{ status: CloudStatus; restoredCount: number; message: string }> {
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
      return { status: 'online', restoredCount: 0, message: `'${clean}' 코드로 저장된 백업이 없습니다.` };
    }
    const restoredCount = importRuffleSharedObjects(raw.sharedObjects);
    setSyncCode(clean);
    return {
      status: 'online',
      restoredCount,
      message: `'${clean}' 세이브를 불러왔습니다! 플레이어를 새로고침합니다.`,
    };
  } catch (err) {
    return {
      status: 'offline',
      restoredCount: 0,
      message: err instanceof Error ? err.message : '네트워크 오류',
    };
  }
}
