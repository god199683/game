import React, { useEffect, useRef, useState } from 'react';
import {
  CloudDownload,
  CloudUpload,
  Maximize2,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  backupSharedObjectsToCloud,
  exportRuffleSharedObjects,
  getOrCreateSyncCode,
  restoreSharedObjectsFromCloud,
} from './lib/supabase';

type ActiveSwf = 'game' | 'shop';

interface RufflePlayerElement extends HTMLElement {
  load: (options: string | { url: string; allowScriptAccess?: boolean }) => Promise<void>;
  enterFullscreen?: () => void;
}

declare global {
  interface Window {
    RufflePlayer?: {
      newest: () => {
        createPlayer: () => RufflePlayerElement;
      };
      config?: Record<string, unknown>;
    };
  }
}

const SWF_META: Record<
  ActiveSwf,
  {
    title: string;
    url: string;
    width: number;
    height: number;
    badge: string;
  }
> = {
  game: {
    title: '펀콘공장 본게임 (저장가능버전 v1.1)',
    url: './swf/funcorn_v1.1.swf',
    width: 730,
    height: 520,
    badge: '730×520 · 24fps',
  },
  shop: {
    title: '펀콘공장 특수 상점 (v1.0)',
    url: './swf/funcorn_shop_v1.0.swf',
    width: 1000,
    height: 800,
    badge: '1000×800 · 아이템 상점',
  },
};

export const App: React.FC = () => {
  const [activeSwf, setActiveSwf] = useState<ActiveSwf>('game');
  const [reloadNonce, setReloadNonce] = useState(1);
  const [syncCode, setSyncCodeState] = useState(() => getOrCreateSyncCode());
  const [restoreInput, setRestoreInput] = useState('');
  const [showCloudPanel, setShowCloudPanel] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<RufflePlayerElement | null>(null);

  const meta = SWF_META[activeSwf];

  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    setLoadError(null);
    container.innerHTML = '';

    let cancelled = false;

    const mountRuffle = () => {
      if (cancelled) return;
      const ruffle = window.RufflePlayer?.newest?.();
      if (!ruffle) {
        setLoadError('Ruffle 플래시 런타임을 불러오는 중입니다. 잠시 후 새로고침을 눌러주세요.');
        return;
      }

      const player = ruffle.createPlayer();
      player.style.width = '100%';
      player.style.height = '100%';
      player.style.display = 'block';
      container.appendChild(player);
      playerRef.current = player;

      player
        .load({
          url: meta.url,
          allowScriptAccess: true,
        })
        .catch((err) => {
          if (!cancelled) {
            setLoadError(`SWF 로드 오류: ${err instanceof Error ? err.message : String(err)}`);
          }
        });
    };

    if (window.RufflePlayer?.newest) {
      mountRuffle();
    } else {
      const timer = window.setTimeout(mountRuffle, 400);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    return () => {
      cancelled = true;
      playerRef.current = null;
      if (container) container.innerHTML = '';
    };
  }, [activeSwf, reloadNonce, meta.url]);

  const handleFullscreen = () => {
    const player = playerRef.current;
    if (player?.enterFullscreen) {
      player.enterFullscreen();
      return;
    }
    stageRef.current?.requestFullscreen?.().catch(() => {});
  };

  const handleCloudBackup = async () => {
    setBusy(true);
    const res = await backupSharedObjectsToCloud(syncCode);
    setStatusMsg(res.message);
    setBusy(false);
  };

  const handleCloudRestore = async () => {
    if (!restoreInput.trim()) return;
    setBusy(true);
    const res = await restoreSharedObjectsFromCloud(restoreInput.trim());
    setStatusMsg(res.message);
    setBusy(false);
    if (res.restoredCount > 0) {
      setSyncCodeState(restoreInput.trim().toUpperCase());
      setReloadNonce((n) => n + 1);
    }
  };

  const handleClearLocalSave = () => {
    if (!window.confirm('이 브라우저의 펀콘공장 저장 데이터(SharedObject)를 초기화할까요?')) return;
    const saved = exportRuffleSharedObjects();
    for (const key of Object.keys(saved)) {
      localStorage.removeItem(key);
    }
    setStatusMsg('로컬 세이브를 초기화했습니다.');
    setReloadNonce((n) => n + 1);
  };

  return (
    <div className="swf-app-shell">
      <div className="funitto-window">
        {/* Top Glossy Funitto Bar */}
        <div className="funitto-topbar">
          <div className="brand-emblem">🍿 FUNCORN FACTORY · 원작 복구판</div>

          <div className="mode-tabs">
            <button
              className={`btn-fun ${activeSwf === 'game' ? 'btn-gold' : 'btn-white'}`}
              onClick={() => setActiveSwf('game')}
            >
              <Sparkles size={15} /> 본게임 (저장가능 v1.1)
            </button>
            <button
              className={`btn-fun ${activeSwf === 'shop' ? 'btn-pink' : 'btn-white'}`}
              onClick={() => setActiveSwf('shop')}
            >
              <ShoppingBag size={15} /> 특수 아이템 상점 (v1.0)
            </button>
          </div>

          <div className="tool-actions">
            <button
              className="btn-fun btn-sky"
              onClick={() => setShowCloudPanel((v) => !v)}
              title="클라우드 세이브 백업/불러오기"
            >
              <CloudUpload size={15} /> 세이브 ({syncCode})
            </button>
            <button
              className="btn-fun btn-white"
              onClick={() => setReloadNonce((n) => n + 1)}
              title="플레이어 다시 불러오기"
            >
              <RefreshCw size={15} />
            </button>
            <button
              className="btn-fun btn-white"
              onClick={handleFullscreen}
              title="전체화면"
            >
              <Maximize2 size={15} />
            </button>
          </div>
        </div>

        {/* Optional Cloud Save Backup/Restore Bar */}
        {showCloudPanel && (
          <div className="cloud-panel">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800 }}>
                💾 본게임(v1.1)과 상점(v1.0)은 같은 세이브(<code>FunittoFlash_Funcorn</code>)를 자동으로 공유합니다.
                내 클라우드 코드: <b style={{ color: '#2563eb' }}>{syncCode}</b>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button className="btn-fun btn-green" style={{ padding: '5px 11px', fontSize: 12.5 }} disabled={busy} onClick={handleCloudBackup}>
                  <CloudUpload size={14} /> 클라우드 백업
                </button>
                <input
                  value={restoreInput}
                  onChange={(e) => setRestoreInput(e.target.value)}
                  placeholder="복원할 코드 (FC-XXXXXX)"
                  className="code-input"
                />
                <button className="btn-fun btn-sky" style={{ padding: '5px 11px', fontSize: 12.5 }} disabled={busy || !restoreInput.trim()} onClick={handleCloudRestore}>
                  <CloudDownload size={14} /> 복원
                </button>
                <button className="btn-fun btn-red" style={{ padding: '5px 10px', fontSize: 12.5 }} onClick={handleClearLocalSave}>
                  <Trash2 size={14} /> 초기화
                </button>
              </div>
            </div>
            {statusMsg && (
              <div style={{ marginTop: 6, fontSize: 12, fontWeight: 800, color: '#15803d' }}>
                ℹ️ {statusMsg}
              </div>
            )}
          </div>
        )}

        {/* Exact Aspect-Ratio SWF Stage */}
        <div className="swf-frame-wrap">
          <div
            className="swf-stage-box"
            style={{
              aspectRatio: `${meta.width} / ${meta.height}`,
              maxWidth:
                activeSwf === 'game'
                  ? 'min(920px, calc((100vh - 155px) * 730 / 520))'
                  : 'min(920px, calc((100vh - 155px) * 1000 / 800))',
            }}
          >
            {loadError && <div className="swf-error">{loadError}</div>}
            <div ref={stageRef} className="swf-mount" />
          </div>
        </div>

        {/* Footer Info Bar */}
        <div className="swf-footer">
          <span>
            현재 실행 중: <b>{meta.title}</b> ({meta.badge})
          </span>
          <span>
            💡 <b>본게임(v1.1)</b>에서 번 <b>fun</b>으로 <b>특수 아이템 상점(v1.0)</b> 탭에서 아이템을 구매하면 세이브가 즉시 연동됩니다.
          </span>
        </div>
      </div>
    </div>
  );
};

export default App;
