import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  FastForward,
  Home,
  Maximize2,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserPen,
} from 'lucide-react';
import {
  backupSharedObjectsToCloud,
  exportRuffleSharedObjects,
  getOrCreateSyncCode,
  restoreSharedObjectsFromCloud,
} from './lib/supabase';
import { DEFAULT_NICKNAME, readPlayerNickname, savePlayerNickname } from './lib/sol';
import { SpecialShop } from './components/SpecialShop';
import { HANBANG_EDITIONS, HanbangEdition, HomePortal } from './components/HomePortal';

type ActiveView = 'home' | 'funcorn' | 'funcorn_shop' | 'hanbang';

interface RufflePlayerElement extends HTMLElement {
  load: (
    options:
      | string
      | { url: string; allowScriptAccess?: boolean; parameters?: Record<string, string> },
  ) => Promise<void>;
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
    __setGameSpeed?: (speed: 1 | 2) => number;
    __getGameSpeed?: () => number;
  }
}

const FUNCORN_SWF = {
  title: '펀콘공장 본게임 (저장가능버전 v1.1)',
  url: './swf/funcorn_v1.1.swf?v=20261230f',
  width: 730,
  height: 520,
  badge: '730×520 · 24fps',
};

export const App: React.FC = () => {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [hanbangEdition, setHanbangEdition] = useState<HanbangEdition>('normal');
  const [reloadNonce, setReloadNonce] = useState(1);
  const [syncCode, setSyncCodeState] = useState(() => getOrCreateSyncCode());
  const [restoreInput, setRestoreInput] = useState('');
  const [showCloudPanel, setShowCloudPanel] = useState(false);
  const [showNickPanel, setShowNickPanel] = useState(false);
  const [nickname, setNickname] = useState(() => readPlayerNickname());
  const [nickDraft, setNickDraft] = useState(() => readPlayerNickname());
  const [nickMsg, setNickMsg] = useState<string | null>(null);
  const [gameSpeed, setGameSpeed] = useState<1 | 2>(1);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<RufflePlayerElement | null>(null);

  const isSwfView = activeView === 'funcorn' || activeView === 'hanbang';

  const currentSwf = useMemo(() => {
    if (activeView === 'hanbang') {
      const ed = HANBANG_EDITIONS.find((e) => e.id === hanbangEdition) || HANBANG_EDITIONS[0];
      return {
        title: `한방부르스 (${ed.label})`,
        url: ed.url,
        width: 780,
        height: 680,
        badge: '780×680 · 24fps',
        passNickname: false,
      };
    }
    return {
      ...FUNCORN_SWF,
      passNickname: true,
    };
  }, [activeView, hanbangEdition]);

  useEffect(() => {
    if (!isSwfView) return;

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

      const loadOptions: {
        url: string;
        allowScriptAccess: boolean;
        parameters?: Record<string, string>;
      } = {
        url: currentSwf.url,
        allowScriptAccess: true,
      };

      if (currentSwf.passNickname) {
        loadOptions.parameters = {
          custom_nick: readPlayerNickname(),
        };
      }

      player.load(loadOptions).catch((err) => {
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
  }, [isSwfView, currentSwf, reloadNonce]);

  const handleFullscreen = () => {
    const player = playerRef.current;
    if (player?.enterFullscreen) {
      player.enterFullscreen();
      return;
    }
    stageRef.current?.requestFullscreen?.().catch(() => {});
  };

  const handleToggleSpeed = () => {
    const next: 1 | 2 = gameSpeed === 1 ? 2 : 1;
    window.__setGameSpeed?.(next);
    setGameSpeed(next);
  };

  const handleCloudBackup = async () => {
    setBusy(true);
    const res = await backupSharedObjectsToCloud(syncCode);
    setStatusMsg(res.message);
    setBusy(false);
  };

  const handleSaveNickname = (nextRaw?: string) => {
    const saved = savePlayerNickname(nextRaw ?? nickDraft);
    setNickname(saved);
    setNickDraft(saved);
    setNickMsg(`닉네임을 '${saved}'(으)로 적용했습니다! (펀콘공장 아이디·정산표에 자동 반영)`);
    if (activeView === 'funcorn') {
      setReloadNonce((n) => n + 1);
    }
  };

  const handleCloudRestore = async () => {
    if (!restoreInput.trim()) return;
    setBusy(true);
    const res = await restoreSharedObjectsFromCloud(restoreInput.trim());
    setStatusMsg(res.message);
    setBusy(false);
    if (res.restoredCount > 0) {
      setSyncCodeState(restoreInput.trim().toUpperCase());
      const restoredNick = readPlayerNickname();
      setNickname(restoredNick);
      setNickDraft(restoredNick);
      setReloadNonce((n) => n + 1);
    }
  };

  const handleClearLocalSave = () => {
    if (!window.confirm('이 브라우저의 모든 게임 저장 데이터(SharedObject)를 초기화할까요?')) return;
    const saved = exportRuffleSharedObjects();
    for (const key of Object.keys(saved)) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem('funcorn_player_nickname');
    setNickname(DEFAULT_NICKNAME);
    setNickDraft(DEFAULT_NICKNAME);
    setStatusMsg('로컬 세이브를 초기화했습니다.');
    setReloadNonce((n) => n + 1);
  };

  const handleGoHome = () => {
    setActiveView('home');
    setShowNickPanel(false);
  };

  const handleLaunchHanbang = (ed?: HanbangEdition) => {
    if (ed) setHanbangEdition(ed);
    setActiveView('hanbang');
    setShowNickPanel(false);
  };

  return (
    <div className="swf-app-shell">
      <div className="funitto-window">
        {/* Top Glossy Funitto Bar */}
        <div className="funitto-topbar">
          <button
            type="button"
            className="brand-emblem brand-emblem-btn"
            onClick={handleGoHome}
            title="홈으로 돌아가기"
          >
            🎮 FUNITTO ARCADE
          </button>

          <div className="mode-tabs">
            <button
              type="button"
              className={`btn-fun ${activeView === 'home' ? 'btn-gold' : 'btn-white'}`}
              onClick={handleGoHome}
            >
              <Home size={15} /> 홈
            </button>

            {(activeView === 'funcorn' || activeView === 'funcorn_shop') && (
              <>
                <button
                  type="button"
                  className={`btn-fun ${activeView === 'funcorn' ? 'btn-gold' : 'btn-white'}`}
                  onClick={() => setActiveView('funcorn')}
                >
                  <Sparkles size={15} /> 펀콘 공장 (v1.1)
                </button>
                <button
                  type="button"
                  className={`btn-fun ${activeView === 'funcorn_shop' ? 'btn-pink' : 'btn-white'}`}
                  onClick={() => setActiveView('funcorn_shop')}
                >
                  <ShoppingBag size={15} /> 특수 아이템 상점
                </button>
              </>
            )}

            {activeView === 'hanbang' && (
              <>
                {HANBANG_EDITIONS.map((ed) => (
                  <button
                    key={ed.id}
                    type="button"
                    className={`btn-fun ${hanbangEdition === ed.id ? 'btn-green' : 'btn-white'}`}
                    onClick={() => setHanbangEdition(ed.id)}
                  >
                    🏥 한방부르스 {ed.shortLabel}
                  </button>
                ))}
              </>
            )}
          </div>

          <div className="tool-actions">
            {isSwfView && (
              <button
                type="button"
                className={`btn-fun ${gameSpeed === 2 ? 'btn-pink' : 'btn-white'}`}
                onClick={handleToggleSpeed}
                title="게임 진행 속도 전환 (1배속 / 2배속)"
              >
                <FastForward size={15} /> {gameSpeed === 2 ? '2배속 ON' : '1배속'}
              </button>
            )}
            <button
              type="button"
              className={`btn-fun ${showNickPanel ? 'btn-pink' : 'btn-white'}`}
              onClick={() => {
                setShowNickPanel((v) => !v);
                setShowCloudPanel(false);
                setNickMsg(null);
                setNickDraft(nickname);
              }}
              title="펀콘 공장 아이디(닉네임) 변경"
            >
              <UserPen size={15} /> {nickname}
            </button>
            <button
              type="button"
              className="btn-fun btn-sky"
              onClick={() => {
                setShowCloudPanel((v) => !v);
                setShowNickPanel(false);
              }}
              title="클라우드 세이브 백업/불러오기"
            >
              <CloudUpload size={15} /> 세이브 ({syncCode})
            </button>
            {isSwfView && (
              <>
                <button
                  type="button"
                  className="btn-fun btn-white"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  title="플레이어 다시 불러오기"
                >
                  <RefreshCw size={15} />
                </button>
                <button
                  type="button"
                  className="btn-fun btn-white"
                  onClick={handleFullscreen}
                  title="전체화면"
                >
                  <Maximize2 size={15} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Nickname Change Bar */}
        {showNickPanel && (
          <div className="cloud-panel">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800 }}>
                🏷️ 펀콘 공장 아이디(닉네임) 변경 · 한글/영문/숫자 최대 12자 (FUNSHOP·본게임·정산표에 자동 표시)
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveNickname();
                }}
                style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
              >
                <input
                  value={nickDraft}
                  onChange={(e) => setNickDraft(e.target.value)}
                  maxLength={12}
                  placeholder="닉네임 입력 (최대 12자)"
                  className="code-input"
                  style={{ width: 170, textTransform: 'none' }}
                  autoFocus
                />
                <button
                  type="submit"
                  className="btn-fun btn-green"
                  style={{ padding: '5px 12px', fontSize: 12.5 }}
                >
                  <Check size={14} /> 적용
                </button>
                <button
                  type="button"
                  className="btn-fun btn-white"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  onClick={() => handleSaveNickname(DEFAULT_NICKNAME)}
                >
                  기본값({DEFAULT_NICKNAME})
                </button>
              </form>
            </div>
            {nickMsg && (
              <div style={{ marginTop: 6, fontSize: 12, fontWeight: 800, color: '#15803d' }}>
                ✅ {nickMsg}
              </div>
            )}
          </div>
        )}

        {/* Optional Cloud Save Backup/Restore Bar */}
        {showCloudPanel && (
          <div className="cloud-panel">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800 }}>
                💾 펀콘 공장(<code>FunittoFlash_Funcorn</code>)과 한방부르스(<code>FunittoFlash</code>) 세이브를 함께 백업·복원합니다.
                내 코드: <b style={{ color: '#2563eb' }}>{syncCode}</b>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" className="btn-fun btn-green" style={{ padding: '5px 11px', fontSize: 12.5 }} disabled={busy} onClick={handleCloudBackup}>
                  <CloudUpload size={14} /> 클라우드 백업
                </button>
                <input
                  value={restoreInput}
                  onChange={(e) => setRestoreInput(e.target.value)}
                  placeholder="복원할 코드 (FC-XXXXXX)"
                  className="code-input"
                />
                <button type="button" className="btn-fun btn-sky" style={{ padding: '5px 11px', fontSize: 12.5 }} disabled={busy || !restoreInput.trim()} onClick={handleCloudRestore}>
                  <CloudDownload size={14} /> 복원
                </button>
                <button type="button" className="btn-fun btn-red" style={{ padding: '5px 10px', fontSize: 12.5 }} onClick={handleClearLocalSave}>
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

        {/* Main Content: Home Portal OR Game Stage OR Funcorn Special Shop */}
        {activeView === 'home' ? (
          <HomePortal
            hanbangEdition={hanbangEdition}
            onSelectHanbangEdition={setHanbangEdition}
            onLaunchFuncorn={() => setActiveView('funcorn')}
            onOpenFuncornShop={() => setActiveView('funcorn_shop')}
            onLaunchHanbang={handleLaunchHanbang}
          />
        ) : activeView === 'funcorn_shop' ? (
          <SpecialShop onGoToGame={() => setActiveView('funcorn')} />
        ) : (
          <div className="swf-frame-wrap">
            <div
              className="swf-stage-box"
              style={{
                aspectRatio: `${currentSwf.width} / ${currentSwf.height}`,
                maxWidth:
                  activeView === 'hanbang'
                    ? 'min(860px, calc((100vh - 155px) * 780 / 680))'
                    : 'min(920px, calc((100vh - 155px) * 730 / 520))',
              }}
            >
              {loadError && <div className="swf-error">{loadError}</div>}
              <div ref={stageRef} className="swf-mount" />
            </div>
          </div>
        )}

        {/* Footer Info Bar */}
        <div className="swf-footer">
          <span>
            {activeView === 'home' ? (
              <>
                현재 화면: <b>홈 (게임 선택)</b> · 총 2개 타이틀 (4개 SWF 에디션)
              </>
            ) : activeView === 'funcorn_shop' ? (
              <>
                현재 화면: <b>펀콘 공장 특수 아이템 상점</b> (원가 1/10 · 1회 구매 영구 적용)
              </>
            ) : (
              <>
                현재 실행 중: <b>{currentSwf.title}</b> (
                {gameSpeed === 2
                  ? `${currentSwf.width}×${currentSwf.height} · 48fps · 2배속`
                  : currentSwf.badge}
                )
              </>
            )}
          </span>
          <span>
            {activeView === 'hanbang' ? (
              <>💡 상단 버튼에서 <b>일반 / Easy / SE</b> 버전을 언제든 전환하고 <b>2배속</b>을 켤 수 있습니다.</>
            ) : activeView === 'home' ? (
              <>💡 좌측 상단 <b>FUNITTO ARCADE</b> 로고나 <b>홈</b> 버튼으로 언제든 게임 선택 화면으로 돌아올 수 있습니다.</>
            ) : (
              <>💡 FUNSHOP 도우미 구인에서 <b>무료 도우미(초급 이하)</b>와 <b>주문·배달 도우미</b>를 바로 선택할 수 있습니다.</>
            )}
          </span>
        </div>
      </div>
    </div>
  );
};

export default App;
