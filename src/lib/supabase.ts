import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_PROGRESS, createStarterInventory } from '../game/config';
import { PersistentProgress } from '../game/types';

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

const PLAYER_ID_KEY = 'funcorn_orig_player_id';
const LOCAL_SAVE_KEY = 'funcorn_orig_save_v1';

export function getOrCreatePlayerId(): string {
  try {
    const existing = localStorage.getItem(PLAYER_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const code = 'FC-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    localStorage.setItem(PLAYER_ID_KEY, code);
    return code;
  } catch {
    return 'FC-LOCAL';
  }
}

export function setPlayerId(customId: string): string {
  const clean = customId.trim().toUpperCase().slice(0, 24);
  if (!clean) return getOrCreatePlayerId();
  try {
    localStorage.setItem(PLAYER_ID_KEY, clean);
  } catch {
    // ignore
  }
  return clean;
}

function hydrate(raw?: Partial<PersistentProgress> | null): PersistentProgress {
  if (!raw) return { ...DEFAULT_PROGRESS, inventory: createStarterInventory() };
  return {
    ...DEFAULT_PROGRESS,
    ...raw,
    inventory: { ...createStarterInventory(), ...(raw.inventory || {}) },
    lastDaySales: { ...DEFAULT_PROGRESS.lastDaySales, ...(raw.lastDaySales || {}) },
  };
}

export function loadLocalProgress(): PersistentProgress {
  try {
    const raw = localStorage.getItem(LOCAL_SAVE_KEY);
    if (!raw) return hydrate(null);
    return hydrate(JSON.parse(raw) as Partial<PersistentProgress>);
  } catch {
    return hydrate(null);
  }
}

export function saveLocalProgress(progress: PersistentProgress): void {
  try {
    localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(progress));
  } catch {
    // ignore
  }
}

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('could not find the table') || msg.includes('does not exist');
}

export async function syncProgressToCloud(
  progress: PersistentProgress
): Promise<{ status: CloudStatus; message?: string }> {
  saveLocalProgress(progress);
  const playerId = getOrCreatePlayerId();
  try {
    const { error } = await supabase.from('factory_saves').upsert(
      {
        player_id: playerId,
        player_name: progress.playerName.trim() || 'Funitto',
        save_data: progress,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
    if (error) {
      if (isMissingTable(error)) return { status: 'schema_needed', message: '로컬 저장됨 (SQL 테이블 생성 필요)' };
      return { status: 'offline', message: error.message };
    }
    return { status: 'online' };
  } catch (err) {
    return { status: 'offline', message: err instanceof Error ? err.message : '네트워크 오류' };
  }
}

export async function loadProgressFromCloud(
  targetPlayerId?: string
): Promise<{ progress: PersistentProgress | null; status: CloudStatus; message?: string }> {
  const playerId = (targetPlayerId || getOrCreatePlayerId()).trim().toUpperCase();
  try {
    const { data, error } = await supabase
      .from('factory_saves')
      .select('save_data, player_name')
      .eq('player_id', playerId)
      .maybeSingle();

    if (error) {
      if (isMissingTable(error)) return { progress: null, status: 'schema_needed', message: '테이블 미생성' };
      return { progress: null, status: 'offline', message: error.message };
    }
    if (!data || !data.save_data) {
      return { progress: null, status: 'online', message: '저장 기록이 없습니다.' };
    }
    const merged = hydrate(data.save_data as Partial<PersistentProgress>);
    if (data.player_name) merged.playerName = data.player_name;
    saveLocalProgress(merged);
    return { progress: merged, status: 'online' };
  } catch (err) {
    return { progress: null, status: 'offline', message: err instanceof Error ? err.message : '네트워크 오류' };
  }
}
