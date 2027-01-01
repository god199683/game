import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  FastForward,
  FolderPlus,
  Home,
  Maximize2,
  RefreshCw,
  RotateCw,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserPen,
} from 'lucide-react';
import {
  GbaRomMeta,
  applyPatchToGbaRom,
  deleteGbaRom,
  listGbaRoms,
  removePatchFromGbaRom,
  renameGbaRom,
  saveGbaRom,
  touchGbaRomLastPlayed,
} from './lib/gbaStorage';
import {
  NdsRomMeta,
  applyPatchToNdsRom,
  deleteNdsRom,
  listNdsRoms,
  removePatchFromNdsRom,
  renameNdsRom,
  saveNdsRom,
  touchNdsRomLastPlayed,
} from './lib/ndsStorage';
import {
  GameSaveScope,
  backupSharedObjectsToCloud,
  clearRuffleSharedObjects,
  getOrCreateSyncCode,
  restoreSharedObjectsFromCloud,
} from './lib/supabase';
import {
  EmuPlatform,
  backupEmuSavesToCloud,
  clearLocalEmuSaves,
  getOrCreateEmuSyncCode,
  restoreEmuSavesFromCloud,
} from './lib/emuCloudSave';
import {
  DEFAULT_BANJEOM_NAME,
  DEFAULT_NICKNAME,
  readBanjeomName,
  readPlayerNickname,
  saveBanjeomName,
  savePlayerNickname,
} from './lib/sol';
import { SpecialShop } from './components/SpecialShop';
import {
  BANJEOM_EDITIONS,
  BanjeomEdition,
  DIGBOY_EDITIONS,
  DigboyEdition,
  HANBANG_EDITIONS,
  HanbangEdition,
  HomePortal,
} from './components/HomePortal';

type ActiveView =
  | 'home'
  | 'funcorn'
  | 'funcorn_shop'
  | 'hanbang'
  | 'banjeom'
  | 'digboy'
  | 'gba'
  | 'nds';

type NdsCore = 'desmume2015' | 'melonds';
type NdsRotation = 0 | 1 | 3;
type CloudPanelScope = GameSaveScope | EmuPlatform;

interface RufflePlayerElement extends HTMLElement {
  load: (
    options:
      | string
      | {
          url: string;
          base?: string;
          quality?: 'low' | 'medium' | 'high' | 'best';
          preferredRenderer?: 'webgl' | 'wgpu-webgl' | 'canvas';
          allowScriptAccess?: boolean;
          parameters?: Record<string, string>;
        },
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
  title: '펀콘 공장',
  url: './swf/funcorn_v1.1.swf?v=20261230f',
  width: 730,
  height: 520,
  fps: 24,
};

export const App: React.FC = () => {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [hanbangEdition, setHanbangEdition] = useState<HanbangEdition>('normal');
  const [banjeomEdition, setBanjeomEdition] = useState<BanjeomEdition>('normal');
  const [digboyEdition, setDigboyEdition] = useState<DigboyEdition>('story');
  const [gbaRoms, setGbaRoms] = useState<GbaRomMeta[]>([]);
  const [activeGbaRomId, setActiveGbaRomId] = useState<string | null>(null);
  const [gbaSpeed, setGbaSpeed] = useState<1 | 2>(1);
  const [gbaBusy, setGbaBusy] = useState(false);
  const [gbaNotice, setGbaNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [ndsRoms, setNdsRoms] = useState<NdsRomMeta[]>([]);
  const [activeNdsRomId, setActiveNdsRomId] = useState<string | null>(null);
  const [ndsCore, setNdsCore] = useState<NdsCore>('desmume2015');
  const [ndsRotation, setNdsRotation] = useState<NdsRotation>(0);
  const [ndsSpeed, setNdsSpeed] = useState<1 | 2>(1);
  const [ndsBusy, setNdsBusy] = useState(false);
  const [ndsNotice, setNdsNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(1);

  // Completely isolated cloud sync codes per game / platform
  const [funcornCode, setFuncornCode] = useState(() => getOrCreateSyncCode('funcorn'));
  const [hanbangCode, setHanbangCode] = useState(() => getOrCreateSyncCode('hanbang'));
  const [banjeomCode, setBanjeomCode] = useState(() => getOrCreateSyncCode('banjeom'));
  const [digboyCode, setDigboyCode] = useState(() => getOrCreateSyncCode('digboy'));
  const [gbaSyncCode, setGbaSyncCode] = useState(() => getOrCreateEmuSyncCode('gba'));
  const [ndsSyncCode, setNdsSyncCode] = useState(() => getOrCreateEmuSyncCode('nds'));
  const [cloudScope, setCloudScope] = useState<CloudPanelScope>('funcorn');
  const [restoreInput, setRestoreInput] = useState('');
  const [showCloudPanel, setShowCloudPanel] = useState(false);

  const [showNickPanel, setShowNickPanel] = useState(false);
  const [nickname, setNickname] = useState(() => readPlayerNickname());
  const [nickDraft, setNickDraft] = useState(() => readPlayerNickname());
  const [nickMsg, setNickMsg] = useState<string | null>(null);

  const [showBanjeomNamePanel, setShowBanjeomNamePanel] = useState(false);
  const [banjeomName, setBanjeomName] = useState(() => readBanjeomName());
  const [banjeomNameDraft, setBanjeomNameDraft] = useState(() => readBanjeomName());
  const [banjeomNameMsg, setBanjeomNameMsg] = useState<string | null>(null);

  const [gameSpeed, setGameSpeed] = useState<1 | 2>(1);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<RufflePlayerElement | null>(null);
  const gbaIframeRef = useRef<HTMLIFrameElement | null>(null);
  const gbaStageBoxRef = useRef<HTMLDivElement | null>(null);
  const gbaQuickAddInputRef = useRef<HTMLInputElement | null>(null);
  const ndsIframeRef = useRef<HTMLIFrameElement | null>(null);
  const ndsStageBoxRef = useRef<HTMLDivElement | null>(null);
  const ndsQuickAddInputRef = useRef<HTMLInputElement | null>(null);

  const isSwfView =
    activeView === 'funcorn' ||
    activeView === 'hanbang' ||
    activeView === 'banjeom' ||
    activeView === 'digboy';
  const isFuncornView = activeView === 'funcorn' || activeView === 'funcorn_shop';
  const isHanbangView = activeView === 'hanbang';
  const isBanjeomView = activeView === 'banjeom';
  const isDigboyView = activeView === 'digboy';
  const isGbaView = activeView === 'gba';
  const isNdsView = activeView === 'nds';

  const activeGbaRom = useMemo(
    () => gbaRoms.find((r) => r.id === activeGbaRomId) || gbaRoms[0] || null,
    [gbaRoms, activeGbaRomId],
  );

  const activeNdsRom = useMemo(
    () => ndsRoms.find((r) => r.id === activeNdsRomId) || ndsRoms[0] || null,
    [ndsRoms, activeNdsRomId],
  );

  useEffect(() => {
    listGbaRoms()
      .then((list) => {
        setGbaRoms(list);
      })
      .catch(() => {
        // ignore if IndexedDB is unavailable
      });
    listNdsRoms()
      .then((list) => {
        setNdsRoms(list);
      })
      .catch(() => {
        // ignore if IndexedDB is unavailable
      });
  }, []);

  const effectiveSaveScope: CloudPanelScope = isHanbangView
    ? 'hanbang'
    : isBanjeomView
    ? 'banjeom'
    : isDigboyView
    ? 'digboy'
    : isFuncornView
    ? 'funcorn'
    : isGbaView
    ? 'gba'
    : isNdsView
    ? 'nds'
    : cloudScope;

  const activeSyncCode =
    effectiveSaveScope === 'hanbang'
      ? hanbangCode
      : effectiveSaveScope === 'banjeom'
      ? banjeomCode
      : effectiveSaveScope === 'digboy'
      ? digboyCode
      : effectiveSaveScope === 'gba'
      ? gbaSyncCode
      : effectiveSaveScope === 'nds'
      ? ndsSyncCode
      : funcornCode;

  const currentSwf = useMemo(() => {
    if (activeView === 'hanbang') {
      const ed = HANBANG_EDITIONS.find((e) => e.id === hanbangEdition) || HANBANG_EDITIONS[0];
      return {
        title: `한방부르스 (${ed.label})`,
        url: ed.url,
        base: undefined as string | undefined,
        width: 780,
        height: 680,
        fps: 24,
        passNickname: false,
        passBanjeomName: false,
      };
    }
    if (activeView === 'banjeom') {
      const ed = BANJEOM_EDITIONS.find((e) => e.id === banjeomEdition) || BANJEOM_EDITIONS[0];
      return {
        title: `반점의 제왕 (${ed.label})`,
        url: ed.url,
        base: undefined as string | undefined,
        width: 975,
        height: 675,
        fps: 20,
        passNickname: false,
        passBanjeomName: true,
      };
    }
    if (activeView === 'digboy') {
      const ed = DIGBOY_EDITIONS.find((e) => e.id === digboyEdition) || DIGBOY_EDITIONS[0];
      return {
        title: `굴착소년 쿵 (${ed.label})`,
        url: ed.url,
        base: ed.base as string | undefined,
        width: 640,
        height: 480,
        fps: 30,
        passNickname: false,
        passBanjeomName: false,
      };
    }
    return {
      ...FUNCORN_SWF,
      base: undefined as string | undefined,
      passNickname: true,
      passBanjeomName: false,
    };
  }, [activeView, hanbangEdition, banjeomEdition, digboyEdition]);

  useEffect(() => {
    if (!isSwfView) return;

    const container = stageRef.current;
    if (!container) return;

    setLoadError(null);
    container.innerHTML = '';

    let cancelled = false;
    const preventWheelScroll = (e: WheelEvent) => {
      if (activeView === 'digboy') {
        e.preventDefault();
      }
    };
    container.addEventListener('wheel', preventWheelScroll, { passive: false });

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
        base?: string;
        quality?: 'low' | 'medium' | 'high' | 'best';
        preferredRenderer?: 'webgl' | 'wgpu-webgl' | 'canvas';
        allowScriptAccess: boolean;
        parameters?: Record<string, string>;
      } = {
        url: currentSwf.url,
        allowScriptAccess: true,
      };

      if (currentSwf.base) {
        loadOptions.base = currentSwf.base;
      }

      if (activeView === 'digboy') {
        // Digboy Kung is a BitmapData pixel-art tile game; direct WebGL + low MSAA avoids
        // wgpu-webgl readback/MSAA stalls while keeping pixel art crisp.
        loadOptions.preferredRenderer = 'webgl';
        loadOptions.quality = 'low';
      }

      if (currentSwf.passNickname) {
        loadOptions.parameters = {
          custom_nick: readPlayerNickname(),
        };
      } else if (currentSwf.passBanjeomName) {
        loadOptions.parameters = {
          custom_restaurant_name: readBanjeomName(),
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
        container.removeEventListener('wheel', preventWheelScroll);
      };
    }

    return () => {
      cancelled = true;
      playerRef.current = null;
      container.removeEventListener('wheel', preventWheelScroll);
      if (container) container.innerHTML = '';
    };
  }, [isSwfView, currentSwf, reloadNonce]);

  const handleFullscreen = () => {
    if (isGbaView) {
      gbaIframeRef.current?.contentWindow?.postMessage(
        { type: 'gba:fullscreen' },
        window.location.origin,
      );
      gbaStageBoxRef.current?.requestFullscreen?.().catch(() => {});
      return;
    }
    if (isNdsView) {
      ndsIframeRef.current?.contentWindow?.postMessage(
        { type: 'nds:fullscreen' },
        window.location.origin,
      );
      ndsStageBoxRef.current?.requestFullscreen?.().catch(() => {});
      return;
    }
    const player = playerRef.current;
    if (player?.enterFullscreen) {
      player.enterFullscreen();
      return;
    }
    stageRef.current?.requestFullscreen?.().catch(() => {});
  };

  const handleToggleSpeed = () => {
    if (isGbaView) {
      const next: 1 | 2 = gbaSpeed === 1 ? 2 : 1;
      setGbaSpeed(next);
      gbaIframeRef.current?.contentWindow?.postMessage(
        { type: 'gba:set-speed', speed: next },
        window.location.origin,
      );
      return;
    }
    if (isNdsView) {
      const next: 1 | 2 = ndsSpeed === 1 ? 2 : 1;
      setNdsSpeed(next);
      ndsIframeRef.current?.contentWindow?.postMessage(
        { type: 'nds:set-speed', speed: next },
        window.location.origin,
      );
      return;
    }
    const next: 1 | 2 = gameSpeed === 1 ? 2 : 1;
    window.__setGameSpeed?.(next);
    setGameSpeed(next);
  };

  const flushActiveEmuSave = (platform: EmuPlatform): Promise<void> => {
    const iframe =
      platform === 'gba' && isGbaView
        ? gbaIframeRef.current
        : platform === 'nds' && isNdsView
        ? ndsIframeRef.current
        : null;
    const win = iframe?.contentWindow;
    if (!win) return Promise.resolve();

    return new Promise<void>((resolve) => {
      const requestId = `flush_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMsg);
        window.clearTimeout(timer);
        resolve();
      };
      const onMsg = (ev: MessageEvent) => {
        if (ev.origin !== window.location.origin) return;
        const d = ev.data as { type?: string; requestId?: string } | null;
        if (d && d.type === 'emu:flush-done' && d.requestId === requestId) {
          done();
        }
      };
      const timer = window.setTimeout(done, 1500);
      window.addEventListener('message', onMsg);
      try {
        win.postMessage({ type: 'emu:flush-save', requestId }, window.location.origin);
      } catch {
        done();
      }
    });
  };

  const handleCloudBackup = async () => {
    setBusy(true);
    try {
      if (effectiveSaveScope === 'gba' || effectiveSaveScope === 'nds') {
        await flushActiveEmuSave(effectiveSaveScope);
        const targetRoms = effectiveSaveScope === 'gba' ? gbaRoms : ndsRoms;
        const otherRoms = effectiveSaveScope === 'gba' ? ndsRoms : gbaRoms;
        const res = await backupEmuSavesToCloud(
          activeSyncCode,
          effectiveSaveScope,
          targetRoms,
          otherRoms,
        );
        setStatusMsg(res.message);
      } else {
        const res = await backupSharedObjectsToCloud(activeSyncCode, effectiveSaveScope);
        setStatusMsg(res.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNickname = (nextRaw?: string) => {
    const saved = savePlayerNickname(nextRaw ?? nickDraft);
    setNickname(saved);
    setNickDraft(saved);
    setNickMsg(`닉네임을 '${saved}'(으)로 적용했습니다! (펀콘 공장 아이디·정산표에 자동 반영)`);
    if (activeView === 'funcorn') {
      setReloadNonce((n) => n + 1);
    }
  };

  const handleSaveBanjeomName = (nextRaw?: string) => {
    const saved = saveBanjeomName(nextRaw ?? banjeomNameDraft);
    setBanjeomName(saved);
    setBanjeomNameDraft(saved);
    setBanjeomNameMsg(`반점 이름을 '${saved}'(으)로 적용했습니다! (내 반점 간판·저장 데이터에 자동 반영)`);
    if (activeView === 'banjeom') {
      setReloadNonce((n) => n + 1);
    }
  };

  const handleCloudRestore = async () => {
    if (!restoreInput.trim()) return;
    setBusy(true);
    try {
      if (effectiveSaveScope === 'gba' || effectiveSaveScope === 'nds') {
        const res = await restoreEmuSavesFromCloud(restoreInput.trim(), effectiveSaveScope);
        setStatusMsg(res.message);
        if (res.restoredCount > 0) {
          const clean = restoreInput.trim().toUpperCase();
          if (effectiveSaveScope === 'gba') {
            setGbaSyncCode(clean);
          } else {
            setNdsSyncCode(clean);
          }
          setRestoreInput('');
          setReloadNonce((n) => n + 1);
        }
        return;
      }

      const res = await restoreSharedObjectsFromCloud(restoreInput.trim(), effectiveSaveScope);
      setStatusMsg(res.message);
      if (res.restoredCount > 0) {
        const clean = restoreInput.trim().toUpperCase();
        if (effectiveSaveScope === 'hanbang') {
          setHanbangCode(clean);
        } else if (effectiveSaveScope === 'banjeom') {
          setBanjeomCode(clean);
          const restoredBanjeom = readBanjeomName();
          setBanjeomName(restoredBanjeom);
          setBanjeomNameDraft(restoredBanjeom);
        } else if (effectiveSaveScope === 'digboy') {
          setDigboyCode(clean);
        } else {
          setFuncornCode(clean);
          const restoredNick = readPlayerNickname();
          setNickname(restoredNick);
          setNickDraft(restoredNick);
        }
        setRestoreInput('');
        setReloadNonce((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGameSave = (targetScope: GameSaveScope) => {
    const gameLabel =
      targetScope === 'hanbang'
        ? '한방부르스'
        : targetScope === 'banjeom'
        ? '반점의 제왕'
        : targetScope === 'digboy'
        ? '굴착소년 쿵'
        : '펀콘 공장';
    if (
      !window.confirm(
        `이 브라우저의 ${gameLabel} 저장 데이터만 삭제할까요?\n(다른 게임의 저장 데이터는 그대로 유지됩니다)`,
      )
    ) {
      return;
    }
    clearRuffleSharedObjects(targetScope);
    if (targetScope === 'funcorn') {
      localStorage.removeItem('funcorn_player_nickname');
      setNickname(DEFAULT_NICKNAME);
      setNickDraft(DEFAULT_NICKNAME);
    } else if (targetScope === 'banjeom') {
      localStorage.removeItem('banjeom_custom_name');
      setBanjeomName(DEFAULT_BANJEOM_NAME);
      setBanjeomNameDraft(DEFAULT_BANJEOM_NAME);
    }
    setStatusMsg(`${gameLabel} 저장 데이터를 삭제했습니다.`);
    setReloadNonce((n) => n + 1);
  };

  const handleClearLocalSave = async () => {
    if (effectiveSaveScope === 'gba' || effectiveSaveScope === 'nds') {
      const label = effectiveSaveScope === 'gba' ? 'GBA' : '닌텐도 DS';
      if (
        !window.confirm(
          `이 브라우저의 ${label} 세이브 데이터만 삭제할까요?\n(보관된 롬 파일과 다른 게임의 세이브는 그대로 유지됩니다)`,
        )
      ) {
        return;
      }
      setBusy(true);
      try {
        const targetRoms = effectiveSaveScope === 'gba' ? gbaRoms : ndsRoms;
        const otherRoms = effectiveSaveScope === 'gba' ? ndsRoms : gbaRoms;
        const removed = await clearLocalEmuSaves(effectiveSaveScope, targetRoms, otherRoms);
        setStatusMsg(
          removed > 0
            ? `${label} 로컬 세이브 데이터 ${removed}개를 삭제했습니다.`
            : `삭제할 ${label} 로컬 세이브 데이터가 없습니다.`,
        );
        setReloadNonce((n) => n + 1);
      } finally {
        setBusy(false);
      }
      return;
    }
    handleDeleteGameSave(effectiveSaveScope);
  };

  const handleGoHome = () => {
    setActiveView('home');
    setShowNickPanel(false);
    setShowBanjeomNamePanel(false);
    setStatusMsg(null);
  };

  const handleLaunchFuncorn = () => {
    setActiveView('funcorn');
    setCloudScope('funcorn');
    setShowBanjeomNamePanel(false);
    setShowCloudPanel(false);
    setStatusMsg(null);
  };

  const handleOpenFuncornShop = () => {
    setActiveView('funcorn_shop');
    setCloudScope('funcorn');
    setShowBanjeomNamePanel(false);
    setShowCloudPanel(false);
    setStatusMsg(null);
  };

  const handleLaunchHanbang = (ed?: HanbangEdition) => {
    if (ed) setHanbangEdition(ed);
    setActiveView('hanbang');
    setCloudScope('hanbang');
    setShowNickPanel(false);
    setShowBanjeomNamePanel(false);
    setShowCloudPanel(false);
    setStatusMsg(null);
  };

  const handleLaunchBanjeom = (ed?: BanjeomEdition) => {
    if (ed) setBanjeomEdition(ed);
    const currentName = readBanjeomName();
    setBanjeomName(currentName);
    setBanjeomNameDraft(currentName);
    setActiveView('banjeom');
    setCloudScope('banjeom');
    setShowNickPanel(false);
    setShowCloudPanel(false);
    setStatusMsg(null);
  };

  const handleLaunchDigboy = (ed?: DigboyEdition) => {
    if (ed) setDigboyEdition(ed);
    setActiveView('digboy');
    setCloudScope('digboy');
    setShowNickPanel(false);
    setShowBanjeomNamePanel(false);
    setShowCloudPanel(false);
    setStatusMsg(null);
  };

  const handleAddGbaFiles = async (files: FileList | File[], autoLaunch = false) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setGbaBusy(true);
    setGbaNotice(null);
    let lastAdded: GbaRomMeta | null = null;
    const errors: string[] = [];
    let addedCount = 0;

    for (const file of fileArr) {
      try {
        lastAdded = await saveGbaRom(file);
        addedCount += 1;
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    try {
      const updated = await listGbaRoms();
      setGbaRoms(updated);
    } catch {
      // ignore
    }
    setGbaBusy(false);

    if (addedCount > 0 && lastAdded) {
      setGbaNotice({
        type: 'ok',
        text:
          addedCount === 1
            ? `'${lastAdded.name}' 롬을 내 브라우저 보관함에 저장했습니다. 바로 실행할 수 있습니다!`
            : `${addedCount}개의 GBA 롬을 내 브라우저 보관함에 저장했습니다.`,
      });
      if (autoLaunch) {
        handleLaunchGbaRom(lastAdded.id);
      }
    } else if (errors.length > 0) {
      setGbaNotice({
        type: 'err',
        text: errors[0],
      });
    }
  };

  const handleLaunchGbaRom = (romId: string) => {
    setActiveGbaRomId(romId);
    setActiveView('gba');
    setShowNickPanel(false);
    setShowBanjeomNamePanel(false);
    setShowCloudPanel(false);
    setStatusMsg(null);
    touchGbaRomLastPlayed(romId)
      .then(() => listGbaRoms())
      .then((list) => setGbaRoms(list))
      .catch(() => {});
  };

  const handleDeleteGbaRom = async (romId: string) => {
    const target = gbaRoms.find((r) => r.id === romId);
    const label = target?.name || 'GBA 롬';
    if (!window.confirm(`'${label}' 롬을 이 브라우저 보관함에서 삭제할까요?`)) {
      return;
    }
    try {
      await deleteGbaRom(romId);
      const updated = await listGbaRoms();
      setGbaRoms(updated);
      setGbaNotice({
        type: 'ok',
        text: `'${label}' 롬을 보관함에서 삭제했습니다.`,
      });
      if (activeGbaRomId === romId) {
        if (updated.length > 0) {
          setActiveGbaRomId(updated[0].id);
        } else {
          setActiveGbaRomId(null);
          if (activeView === 'gba') setActiveView('home');
        }
      }
    } catch (err) {
      setGbaNotice({
        type: 'err',
        text: `삭제 실패: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleApplyGbaPatch = async (romId: string, patchFile: File) => {
    setGbaBusy(true);
    setGbaNotice(null);
    try {
      const updatedRom = await applyPatchToGbaRom(romId, patchFile);
      const updatedList = await listGbaRoms();
      setGbaRoms(updatedList);
      setGbaNotice({
        type: 'ok',
        text: `'${updatedRom.name}'에 '${patchFile.name}' 패치를 적용했습니다! 바로 실행해 보세요.`,
      });
      if (activeGbaRomId === romId) {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      setGbaNotice({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setGbaBusy(false);
    }
  };

  const handleRemoveGbaPatch = async (romId: string) => {
    setGbaBusy(true);
    setGbaNotice(null);
    try {
      const restoredRom = await removePatchFromGbaRom(romId);
      const updatedList = await listGbaRoms();
      setGbaRoms(updatedList);
      setGbaNotice({
        type: 'ok',
        text: `'${restoredRom.name}'의 패치를 해제하고 원본 롬으로 복구했습니다.`,
      });
      if (activeGbaRomId === romId) {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      setGbaNotice({
        type: 'err',
        text: `패치 해제 실패: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setGbaBusy(false);
    }
  };

  const handleRenameGbaRom = async (romId: string, nextName: string) => {
    setGbaNotice(null);
    try {
      const updatedRom = await renameGbaRom(romId, nextName);
      const updatedList = await listGbaRoms();
      setGbaRoms(updatedList);
      setGbaNotice({
        type: 'ok',
        text: `이름을 '${updatedRom.name}'(으)로 변경했습니다. (기존 세이브 그대로 유지)`,
      });
    } catch (err) {
      setGbaNotice({
        type: 'err',
        text: `이름 변경 실패: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleAddNdsFiles = async (files: FileList | File[], autoLaunch = false) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;
    setNdsBusy(true);
    setNdsNotice(null);
    let lastAdded: NdsRomMeta | null = null;
    const errors: string[] = [];
    let addedCount = 0;

    for (const file of fileArr) {
      try {
        lastAdded = await saveNdsRom(file);
        addedCount += 1;
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    try {
      const updated = await listNdsRoms();
      setNdsRoms(updated);
    } catch {
      // ignore
    }
    setNdsBusy(false);

    if (addedCount > 0 && lastAdded) {
      setNdsNotice({
        type: 'ok',
        text:
          addedCount === 1
            ? `'${lastAdded.name}' 롬을 내 브라우저 보관함에 저장했습니다. 바로 실행할 수 있습니다!`
            : `${addedCount}개의 닌텐도 DS 롬을 내 브라우저 보관함에 저장했습니다.`,
      });
      if (autoLaunch) {
        handleLaunchNdsRom(lastAdded.id);
      }
    } else if (errors.length > 0) {
      setNdsNotice({
        type: 'err',
        text: errors[0],
      });
    }
  };

  const handleLaunchNdsRom = (romId: string) => {
    setActiveNdsRomId(romId);
    setActiveView('nds');
    setShowNickPanel(false);
    setShowBanjeomNamePanel(false);
    setShowCloudPanel(false);
    setStatusMsg(null);
    touchNdsRomLastPlayed(romId)
      .then(() => listNdsRoms())
      .then((list) => setNdsRoms(list))
      .catch(() => {});
  };

  const handleDeleteNdsRom = async (romId: string) => {
    const target = ndsRoms.find((r) => r.id === romId);
    const label = target?.name || 'NDS 롬';
    if (!window.confirm(`'${label}' 롬을 이 브라우저 보관함에서 삭제할까요?`)) {
      return;
    }
    try {
      await deleteNdsRom(romId);
      const updated = await listNdsRoms();
      setNdsRoms(updated);
      setNdsNotice({
        type: 'ok',
        text: `'${label}' 롬을 보관함에서 삭제했습니다.`,
      });
      if (activeNdsRomId === romId) {
        if (updated.length > 0) {
          setActiveNdsRomId(updated[0].id);
        } else {
          setActiveNdsRomId(null);
          if (activeView === 'nds') setActiveView('home');
        }
      }
    } catch (err) {
      setNdsNotice({
        type: 'err',
        text: `삭제 실패: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleApplyNdsPatch = async (romId: string, patchFile: File) => {
    setNdsBusy(true);
    setNdsNotice(null);
    try {
      const updatedRom = await applyPatchToNdsRom(romId, patchFile);
      const updatedList = await listNdsRoms();
      setNdsRoms(updatedList);
      setNdsNotice({
        type: 'ok',
        text: `'${updatedRom.name}'에 '${patchFile.name}' 패치를 적용했습니다! 바로 실행해 보세요.`,
      });
      if (activeNdsRomId === romId) {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      setNdsNotice({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setNdsBusy(false);
    }
  };

  const handleRemoveNdsPatch = async (romId: string) => {
    setNdsBusy(true);
    setNdsNotice(null);
    try {
      const restoredRom = await removePatchFromNdsRom(romId);
      const updatedList = await listNdsRoms();
      setNdsRoms(updatedList);
      setNdsNotice({
        type: 'ok',
        text: `'${restoredRom.name}'의 패치를 해제하고 원본 롬으로 복구했습니다.`,
      });
      if (activeNdsRomId === romId) {
        setReloadNonce((n) => n + 1);
      }
    } catch (err) {
      setNdsNotice({
        type: 'err',
        text: `패치 해제 실패: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setNdsBusy(false);
    }
  };

  const handleRenameNdsRom = async (romId: string, nextName: string) => {
    setNdsNotice(null);
    try {
      const updatedRom = await renameNdsRom(romId, nextName);
      const updatedList = await listNdsRoms();
      setNdsRoms(updatedList);
      setNdsNotice({
        type: 'ok',
        text: `이름을 '${updatedRom.name}'(으)로 변경했습니다. (기존 세이브 그대로 유지)`,
      });
    } catch (err) {
      setNdsNotice({
        type: 'err',
        text: `이름 변경 실패: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleCycleNdsRotation = () => {
    setNdsRotation((prev) => (prev === 0 ? 1 : prev === 1 ? 3 : 0));
  };

  const stageMaxWidth =
    activeView === 'banjeom'
      ? 'min(980px, calc((100vh - 155px) * 975 / 675))'
      : activeView === 'hanbang'
      ? 'min(860px, calc((100vh - 155px) * 780 / 680))'
      : activeView === 'digboy'
      ? 'min(860px, calc((100vh - 155px) * 640 / 480))'
      : activeView === 'gba'
      ? 'min(920px, calc((100vh - 155px) * 3 / 2))'
      : activeView === 'nds'
      ? ndsRotation === 0
        ? 'min(760px, calc((100vh - 155px) * 4 / 5))'
        : 'min(940px, calc((100vh - 155px) * 3 / 2))'
      : 'min(920px, calc((100vh - 155px) * 730 / 520))';

  return (
    <div className="swf-app-shell">
      <div className="funitto-window">
        {/* Top Bar */}
        <div className="funitto-topbar">
          <button
            type="button"
            className="brand-emblem brand-emblem-btn"
            onClick={handleGoHome}
            title="홈으로 돌아가기"
          >
            🎮 아케이드
          </button>

          <div className="mode-tabs">
            <button
              type="button"
              className={`btn-fun ${activeView === 'home' ? 'btn-gold' : 'btn-white'}`}
              onClick={handleGoHome}
            >
              <Home size={15} /> 홈
            </button>

            {isFuncornView && (
              <>
                <button
                  type="button"
                  className={`btn-fun ${activeView === 'funcorn' ? 'btn-gold' : 'btn-white'}`}
                  onClick={() => setActiveView('funcorn')}
                >
                  <Sparkles size={15} /> 펀콘 공장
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

            {isHanbangView && (
              <>
                {HANBANG_EDITIONS.map((ed) => (
                  <button
                    key={ed.id}
                    type="button"
                    className={`btn-fun ${hanbangEdition === ed.id ? 'btn-green' : 'btn-white'}`}
                    onClick={() => setHanbangEdition(ed.id)}
                  >
                    한방부르스 {ed.label}
                  </button>
                ))}
              </>
            )}

            {isBanjeomView && (
              <>
                {BANJEOM_EDITIONS.map((ed) => (
                  <button
                    key={ed.id}
                    type="button"
                    className={`btn-fun ${banjeomEdition === ed.id ? 'btn-red' : 'btn-white'}`}
                    onClick={() => setBanjeomEdition(ed.id)}
                  >
                    반점의 제왕 {ed.label}
                  </button>
                ))}
              </>
            )}

            {isDigboyView && (
              <>
                {DIGBOY_EDITIONS.map((ed) => (
                  <button
                    key={ed.id}
                    type="button"
                    className={`btn-fun ${digboyEdition === ed.id ? 'btn-purple' : 'btn-white'}`}
                    onClick={() => setDigboyEdition(ed.id)}
                  >
                    굴착소년 쿵 {ed.label}
                  </button>
                ))}
              </>
            )}

            {isGbaView && (
              <>
                {gbaRoms.slice(0, 4).map((rom) => (
                  <button
                    key={rom.id}
                    type="button"
                    className={`btn-fun ${activeGbaRom?.id === rom.id ? 'btn-indigo' : 'btn-white'}`}
                    onClick={() => handleLaunchGbaRom(rom.id)}
                    title={rom.name}
                  >
                    {rom.name.length > 14 ? `${rom.name.slice(0, 14)}…` : rom.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn-fun btn-white"
                  onClick={() => gbaQuickAddInputRef.current?.click()}
                  title="새 .gba 파일 추가"
                >
                  <FolderPlus size={14} /> 롬 추가
                </button>
                <input
                  ref={gbaQuickAddInputRef}
                  type="file"
                  accept=".gba,.zip"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleAddGbaFiles(e.target.files, true);
                    }
                    e.target.value = '';
                  }}
                />
              </>
            )}
            {isNdsView && (
              <>
                {ndsRoms.slice(0, 3).map((rom) => (
                  <button
                    key={rom.id}
                    type="button"
                    className={`btn-fun ${activeNdsRom?.id === rom.id ? 'btn-teal' : 'btn-white'}`}
                    onClick={() => handleLaunchNdsRom(rom.id)}
                    title={rom.name}
                  >
                    {rom.name.length > 13 ? `${rom.name.slice(0, 13)}…` : rom.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn-fun btn-white"
                  onClick={() => ndsQuickAddInputRef.current?.click()}
                  title="새 .nds 파일 추가"
                >
                  <FolderPlus size={14} /> 롬 추가
                </button>
                <input
                  ref={ndsQuickAddInputRef}
                  type="file"
                  accept=".nds,.zip"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleAddNdsFiles(e.target.files, true);
                    }
                    e.target.value = '';
                  }}
                />
              </>
            )}
          </div>

          <div className="tool-actions">
            {isNdsView && (
              <>
                <button
                  type="button"
                  className="btn-fun btn-white"
                  onClick={() => setNdsCore((c) => (c === 'desmume2015' ? 'melonds' : 'desmume2015'))}
                  title="NDS 에뮬레이터 코어 전환 (DeSmuME / melonDS)"
                >
                  코어: {ndsCore === 'melonds' ? 'melonDS' : 'DeSmuME'}
                </button>
                <button
                  type="button"
                  className={`btn-fun ${ndsRotation !== 0 ? 'btn-teal' : 'btn-white'}`}
                  onClick={handleCycleNdsRotation}
                  title="북모드 게임(호텔 더스크 등)을 위한 화면 회전 전환"
                >
                  <RotateCw size={14} />{' '}
                  {ndsRotation === 0 ? '회전 0°' : ndsRotation === 1 ? '북모드 90°' : '북모드 270°'}
                </button>
              </>
            )}

            {(isSwfView || isGbaView || isNdsView) && (
              <button
                type="button"
                className={`btn-fun ${(isGbaView ? gbaSpeed : isNdsView ? ndsSpeed : gameSpeed) === 2 ? 'btn-pink' : 'btn-white'}`}
                onClick={handleToggleSpeed}
                title="게임 진행 속도 전환 (1배속 / 2배속)"
              >
                <FastForward size={15} />{' '}
                {(isGbaView ? gbaSpeed : isNdsView ? ndsSpeed : gameSpeed) === 2 ? '2배속 ON' : '1배속'}
              </button>
            )}

            {/* Funcorn-only Nickname button (hidden inside Hanbang / Banjeom) */}
            {(activeView === 'home' || isFuncornView) && (
              <button
                type="button"
                className={`btn-fun ${showNickPanel ? 'btn-pink' : 'btn-white'}`}
                onClick={() => {
                  setShowNickPanel((v) => !v);
                  setShowBanjeomNamePanel(false);
                  setShowCloudPanel(false);
                  setNickMsg(null);
                  setNickDraft(nickname);
                }}
                title="펀콘 공장 아이디(닉네임) 변경"
              >
                <UserPen size={15} /> {nickname}
              </button>
            )}

            {/* Banjeom-only Restaurant Name button (native Korean IME input) */}
            {isBanjeomView && (
              <button
                type="button"
                className={`btn-fun ${showBanjeomNamePanel ? 'btn-pink' : 'btn-white'}`}
                onClick={() => {
                  const cur = readBanjeomName();
                  setBanjeomName(cur);
                  setBanjeomNameDraft(cur);
                  setShowBanjeomNamePanel((v) => !v);
                  setShowNickPanel(false);
                  setShowCloudPanel(false);
                  setBanjeomNameMsg(null);
                }}
                title="반점의 제왕 반점 이름 변경 (한글/영문 입력 지원)"
              >
                <UserPen size={15} /> 반점 이름: {banjeomName}
              </button>
            )}

            <button
              type="button"
              className="btn-fun btn-sky"
              onClick={() => {
                setShowCloudPanel((v) => !v);
                setShowNickPanel(false);
                setShowBanjeomNamePanel(false);
                setStatusMsg(null);
                setRestoreInput('');
              }}
              title="현재 게임 전용 클라우드 세이브 백업/불러오기"
            >
              <CloudUpload size={15} />{' '}
              {isHanbangView
                ? `한방 세이브 (${hanbangCode})`
                : isBanjeomView
                ? `반점 세이브 (${banjeomCode})`
                : isDigboyView
                ? `굴착 세이브 (${digboyCode})`
                : isFuncornView
                ? `펀콘 세이브 (${funcornCode})`
                : isGbaView
                ? `GBA 세이브 (${gbaSyncCode})`
                : isNdsView
                ? `NDS 세이브 (${ndsSyncCode})`
                : '세이브 관리'}
            </button>

            {(isSwfView || isGbaView || isNdsView) && (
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

        {/* Funcorn-only Nickname Change Bar */}
        {showNickPanel && (activeView === 'home' || isFuncornView) && (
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

        {/* Banjeom-only Restaurant Name Change Bar */}
        {showBanjeomNamePanel && isBanjeomView && (
          <div className="cloud-panel">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800 }}>
                🍜 반점의 제왕 반점 이름 변경 · 한글/영문/숫자 최대 12자 (적용 시 내 반점 간판에 바로 반영됩니다)
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveBanjeomName();
                }}
                style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}
              >
                <input
                  value={banjeomNameDraft}
                  onChange={(e) => setBanjeomNameDraft(e.target.value)}
                  maxLength={12}
                  placeholder="반점 이름 입력 (최대 12자)"
                  className="code-input"
                  style={{ width: 180, textTransform: 'none' }}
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
                  onClick={() => handleSaveBanjeomName(DEFAULT_BANJEOM_NAME)}
                >
                  기본값({DEFAULT_BANJEOM_NAME})
                </button>
              </form>
            </div>
            {banjeomNameMsg && (
              <div style={{ marginTop: 6, fontSize: 12, fontWeight: 800, color: '#15803d' }}>
                ✅ {banjeomNameMsg}
              </div>
            )}
          </div>
        )}

        {/* Per-Game Isolated Cloud Save Backup/Restore Bar */}
        {showCloudPanel && (
          <div className="cloud-panel">
            {activeView === 'home' && (
              <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn-fun ${effectiveSaveScope === 'funcorn' ? 'btn-gold' : 'btn-white'}`}
                  style={{ padding: '4px 11px', fontSize: 12 }}
                  onClick={() => {
                    setCloudScope('funcorn');
                    setStatusMsg(null);
                    setRestoreInput('');
                  }}
                >
                  🍿 펀콘 공장 세이브
                </button>
                <button
                  type="button"
                  className={`btn-fun ${effectiveSaveScope === 'hanbang' ? 'btn-green' : 'btn-white'}`}
                  style={{ padding: '4px 11px', fontSize: 12 }}
                  onClick={() => {
                    setCloudScope('hanbang');
                    setStatusMsg(null);
                    setRestoreInput('');
                  }}
                >
                  🏥 한방부르스 세이브
                </button>
                <button
                  type="button"
                  className={`btn-fun ${effectiveSaveScope === 'banjeom' ? 'btn-red' : 'btn-white'}`}
                  style={{ padding: '4px 11px', fontSize: 12 }}
                  onClick={() => {
                    setCloudScope('banjeom');
                    setStatusMsg(null);
                    setRestoreInput('');
                  }}
                >
                  🍜 반점의 제왕 세이브
                </button>
                <button
                  type="button"
                  className={`btn-fun ${effectiveSaveScope === 'digboy' ? 'btn-purple' : 'btn-white'}`}
                  style={{ padding: '4px 11px', fontSize: 12 }}
                  onClick={() => {
                    setCloudScope('digboy');
                    setStatusMsg(null);
                    setRestoreInput('');
                  }}
                >
                  ⛏️ 굴착소년 쿵 세이브
                </button>
                <button
                  type="button"
                  className={`btn-fun ${effectiveSaveScope === 'gba' ? 'btn-indigo' : 'btn-white'}`}
                  style={{ padding: '4px 11px', fontSize: 12 }}
                  onClick={() => {
                    setCloudScope('gba');
                    setStatusMsg(null);
                    setRestoreInput('');
                  }}
                >
                  🎮 GBA 세이브
                </button>
                <button
                  type="button"
                  className={`btn-fun ${effectiveSaveScope === 'nds' ? 'btn-teal' : 'btn-white'}`}
                  style={{ padding: '4px 11px', fontSize: 12 }}
                  onClick={() => {
                    setCloudScope('nds');
                    setStatusMsg(null);
                    setRestoreInput('');
                  }}
                >
                  📱 닌텐도 DS 세이브
                </button>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800 }}>
                {effectiveSaveScope === 'hanbang' ? (
                  <>
                    🏥 <b>한방부르스 전용</b> 세이브(<code>FunittoFlash</code>)만 따로 백업·복원·초기화합니다. 내 코드:{' '}
                    <b style={{ color: '#15803d' }}>{hanbangCode}</b>
                  </>
                ) : effectiveSaveScope === 'banjeom' ? (
                  <>
                    🍜 <b>반점의 제왕 전용</b> 세이브(<code>FunittoFlash_Food</code>)만 따로 백업·복원·초기화합니다. 내 코드:{' '}
                    <b style={{ color: '#dc2626' }}>{banjeomCode}</b>
                  </>
                ) : effectiveSaveScope === 'digboy' ? (
                  <>
                    ⛏️ <b>굴착소년 쿵 전용</b> 세이브(<code>HangameFlash</code>)만 따로 백업·복원·초기화합니다. 내 코드:{' '}
                    <b style={{ color: '#7c3aed' }}>{digboyCode}</b>
                  </>
                ) : effectiveSaveScope === 'gba' ? (
                  <>
                    🎮 <b>GBA 전용</b> 인게임 세이브(<code>.srm</code>)·치트 설정을 PC↔모바일로 동기화합니다. 내 코드:{' '}
                    <b style={{ color: '#4f46e5' }}>{gbaSyncCode}</b>
                  </>
                ) : effectiveSaveScope === 'nds' ? (
                  <>
                    📱 <b>닌텐도 DS 전용</b> 인게임 세이브(<code>.dsv/.sav</code>)·치트 설정을 PC↔모바일로 동기화합니다. 내 코드:{' '}
                    <b style={{ color: '#0d9488' }}>{ndsSyncCode}</b>
                  </>
                ) : (
                  <>
                    🍿 <b>펀콘 공장 전용</b> 세이브(<code>FunittoFlash_Funcorn</code>)만 따로 백업·복원·초기화합니다. 내 코드:{' '}
                    <b style={{ color: '#2563eb' }}>{funcornCode}</b>
                  </>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-fun btn-green"
                  style={{ padding: '5px 11px', fontSize: 12.5 }}
                  disabled={busy}
                  onClick={handleCloudBackup}
                >
                  <CloudUpload size={14} /> 클라우드 백업
                </button>
                <input
                  value={restoreInput}
                  onChange={(e) => setRestoreInput(e.target.value)}
                  placeholder={
                    effectiveSaveScope === 'hanbang'
                      ? '한방 코드 (HB-XXXXXX)'
                      : effectiveSaveScope === 'banjeom'
                      ? '반점 코드 (BJ-XXXXXX)'
                      : effectiveSaveScope === 'digboy'
                      ? '굴착 코드 (DG-XXXXXX)'
                      : effectiveSaveScope === 'gba'
                      ? 'GBA 코드 (GB-XXXXXX)'
                      : effectiveSaveScope === 'nds'
                      ? 'NDS 코드 (DS-XXXXXX)'
                      : '펀콘 코드 (FC-XXXXXX)'
                  }
                  className="code-input"
                />
                <button
                  type="button"
                  className="btn-fun btn-sky"
                  style={{ padding: '5px 11px', fontSize: 12.5 }}
                  disabled={busy || !restoreInput.trim()}
                  onClick={handleCloudRestore}
                >
                  <CloudDownload size={14} /> 복원
                </button>
                <button
                  type="button"
                  className="btn-fun btn-red"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  onClick={handleClearLocalSave}
                >
                  <Trash2 size={14} /> 저장 삭제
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
            banjeomEdition={banjeomEdition}
            digboyEdition={digboyEdition}
            saveVersion={reloadNonce}
            onSelectHanbangEdition={setHanbangEdition}
            onSelectBanjeomEdition={setBanjeomEdition}
            onSelectDigboyEdition={setDigboyEdition}
            onLaunchFuncorn={handleLaunchFuncorn}
            onOpenFuncornShop={handleOpenFuncornShop}
            onLaunchHanbang={handleLaunchHanbang}
            onLaunchBanjeom={handleLaunchBanjeom}
            onLaunchDigboy={handleLaunchDigboy}
            onDeleteGameSave={handleDeleteGameSave}
            gbaRoms={gbaRoms}
            gbaBusy={gbaBusy}
            gbaNotice={gbaNotice}
            onAddGbaFiles={(files) => handleAddGbaFiles(files, false)}
            onLaunchGbaRom={handleLaunchGbaRom}
            onDeleteGbaRom={handleDeleteGbaRom}
            onApplyGbaPatch={handleApplyGbaPatch}
            onRemoveGbaPatch={handleRemoveGbaPatch}
            onRenameGbaRom={handleRenameGbaRom}
            ndsRoms={ndsRoms}
            ndsBusy={ndsBusy}
            ndsNotice={ndsNotice}
            onAddNdsFiles={(files) => handleAddNdsFiles(files, false)}
            onLaunchNdsRom={handleLaunchNdsRom}
            onDeleteNdsRom={handleDeleteNdsRom}
            onApplyNdsPatch={handleApplyNdsPatch}
            onRemoveNdsPatch={handleRemoveNdsPatch}
            onRenameNdsRom={handleRenameNdsRom}
          />
        ) : activeView === 'funcorn_shop' ? (
          <SpecialShop onGoToGame={handleLaunchFuncorn} />
        ) : activeView === 'gba' ? (
          <div className="swf-frame-wrap">
            <div
              ref={gbaStageBoxRef}
              className="swf-stage-box gba-stage-box"
              style={{
                aspectRatio: '3 / 2',
                maxWidth: stageMaxWidth,
              }}
            >
              {activeGbaRom ? (
                <iframe
                  key={`${activeGbaRom.id}-${reloadNonce}`}
                  ref={gbaIframeRef}
                  src={`./gba-player.html?romId=${encodeURIComponent(activeGbaRom.id)}&speed=${gbaSpeed}`}
                  className="gba-iframe"
                  title={`GBA - ${activeGbaRom.name}`}
                  allow="fullscreen; gamepad; autoplay"
                />
              ) : (
                <div className="swf-error">
                  보관된 GBA 롬이 없습니다. 홈의 게임보이 어드밴스 목록에서 .gba 파일을 추가해 주세요.
                </div>
              )}
            </div>
          </div>
        ) : activeView === 'nds' ? (
          <div className="swf-frame-wrap">
            <div
              ref={ndsStageBoxRef}
              className="swf-stage-box gba-stage-box"
              style={{
                aspectRatio: ndsRotation === 0 ? '4 / 5' : '3 / 2',
                maxWidth: stageMaxWidth,
              }}
            >
              {activeNdsRom ? (
                <iframe
                  key={`${activeNdsRom.id}-${ndsCore}-${ndsRotation}-${reloadNonce}`}
                  ref={ndsIframeRef}
                  src={`./nds-player.html?romId=${encodeURIComponent(activeNdsRom.id)}&core=${ndsCore}&rot=${ndsRotation}&speed=${ndsSpeed}`}
                  className="gba-iframe"
                  title={`NDS - ${activeNdsRom.name}`}
                  allow="fullscreen; gamepad; autoplay; microphone"
                />
              ) : (
                <div className="swf-error">
                  보관된 닌텐도 DS 롬이 없습니다. 홈의 닌텐도 DS 목록에서 .nds 파일을 추가해 주세요.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="swf-frame-wrap">
            <div
              className="swf-stage-box"
              style={{
                aspectRatio: `${currentSwf.width} / ${currentSwf.height}`,
                maxWidth: stageMaxWidth,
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
                현재 화면: <b>홈 (게임 선택)</b> · 게임별 독립 세이브 · 로컬 GBA·NDS 보관함 지원
              </>
            ) : activeView === 'funcorn_shop' ? (
              <>
                현재 화면: <b>펀콘 공장 특수 아이템 상점</b> (원가 1/10 · 1회 구매 영구 적용)
              </>
            ) : activeView === 'gba' ? (
              <>
                현재 실행 중: <b>GBA · {activeGbaRom?.name || '미선택'}</b> (240×160 · mGBA
                {gbaSpeed === 2 ? ' · 2배속' : ''})
              </>
            ) : activeView === 'nds' ? (
              <>
                현재 실행 중: <b>NDS · {activeNdsRom?.name || '미선택'}</b> (
                {ndsCore === 'melonds' ? 'melonDS' : 'DeSmuME'}
                {ndsRotation !== 0 ? ` · 북모드 ${ndsRotation === 1 ? '90°' : '270°'}` : ''}
                {ndsSpeed === 2 ? ' · 2배속' : ''})
              </>
            ) : (
              <>
                현재 실행 중: <b>{currentSwf.title}</b> (
                {gameSpeed === 2
                  ? `${currentSwf.width}×${currentSwf.height} · ${currentSwf.fps * 2}fps · 2배속`
                  : `${currentSwf.width}×${currentSwf.height} · ${currentSwf.fps}fps`}
                )
              </>
            )}
          </span>
          <span>
            {activeView === 'hanbang' ? (
              <>💡 나의 집에서 바로 <b>아이템 상점</b>을 이용할 수 있으며, 보유·구매 아이템은 <b>영구 적용</b>됩니다.</>
            ) : activeView === 'banjeom' ? (
              <>⌨️ 단축키: <b>A</b> 음식 만들기 · <b>S</b> 가방에 넣기 · <b>D</b> 가방에 모두 넣기 · <b>1~0</b> 배달원 · <b>Q~[</b> 아이템</>
            ) : activeView === 'digboy' ? (
              <>💡 상점에서 <b>Ctrl+클릭</b>으로 즉시 구매 · <b>마우스 휠</b>로 아래 항목 스크롤을 지원합니다.</>
            ) : activeView === 'gba' ? (
              <>🎮 방향키: 이동 · <b>Z</b>: A · <b>X</b>: B · <b>Q</b>: L · <b>E</b>: R · <b>Enter</b>: Start · <b>V</b>: Select · 하단 메뉴에서 세이브/키 설정</>
            ) : activeView === 'nds' ? (
              <>🖱️ <b>마우스 클릭</b>: 하단 터치 · 방향키: 이동 · <b>Z</b>: A · <b>X</b>: B · <b>A</b>: Y · <b>S</b>: X · <b>Q/E</b>: L/R · 북모드는 상단 <b>화면 회전</b></>
            ) : activeView === 'home' ? (
              <>💡 플래시 세이브는 게임별로 분리되며, GBA·NDS 롬은 서버에 업로드되지 않고 내 브라우저에만 저장됩니다.</>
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
