import React, { useCallback, useEffect, useState } from 'react';
import { FuncoonPlayScreen } from './components/FuncoonPlayScreen';
import { FunshopScreen } from './components/FunshopScreen';
import { SettlementScreen } from './components/SettlementScreen';
import { TitleScreen } from './components/TitleScreen';
import { DEFAULT_PROGRESS, createStarterInventory } from './game/config';
import { sound } from './game/sound';
import { spriteBank } from './game/sprites';
import {
  DayReport,
  HelperTier,
  PersistentProgress,
  ScreenMode,
  StockKey,
} from './game/types';
import {
  CloudStatus,
  loadLocalProgress,
  loadProgressFromCloud,
  saveLocalProgress,
  setPlayerId,
  syncProgressToCloud,
} from './lib/supabase';

export const App: React.FC = () => {
  const [progress, setProgress] = useState<PersistentProgress>(() => loadLocalProgress());
  const [screen, setScreen] = useState<ScreenMode>('title');
  const [sessionKey, setSessionKey] = useState(1);
  const [lastReport, setLastReport] = useState<DayReport | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>('online');
  const [muted, setMuted] = useState(() => sound.isMuted());

  useEffect(() => {
    spriteBank.init();
    let mounted = true;
    loadProgressFromCloud().then((res) => {
      if (!mounted) return;
      setCloudStatus(res.status);
      if (res.progress) {
        setProgress((prev) => {
          const merged = res.progress!.day > prev.day ? res.progress! : prev;
          saveLocalProgress(merged);
          return merged;
        });
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const persist = useCallback((next: PersistentProgress) => {
    setProgress(next);
    saveLocalProgress(next);
    syncProgressToCloud(next).then((res) => setCloudStatus(res.status));
  }, []);

  const handleToggleMute = () => setMuted(sound.toggleMute());

  const handleChangeName = (name: string) => {
    const next = { ...progress, playerName: name };
    setProgress(next);
    saveLocalProgress(next);
  };

  const handleLoadCloudByCode = async (code: string) => {
    const cleaned = setPlayerId(code);
    const res = await loadProgressFromCloud(cleaned);
    setCloudStatus(res.status);
    if (res.progress) {
      setProgress(res.progress);
      alert(`클라우드 세이브(${cleaned})를 불러왔습니다!`);
    } else {
      alert(res.message || '해당 코드의 저장 기록이 없습니다.');
    }
  };

  const handleResetGame = () => {
    persist({
      ...DEFAULT_PROGRESS,
      playerName: progress.playerName,
      inventory: createStarterInventory(),
    });
  };

  const handleBuyCart = (cart: Record<StockKey, number>, totalCost: number) => {
    if (progress.totalFun < totalCost) return;
    persist({
      ...progress,
      totalFun: progress.totalFun - totalCost,
      inventory: {
        butter: progress.inventory.butter + cart.butter,
        sweet: progress.inventory.sweet + cart.sweet,
        boxL: progress.inventory.boxL + cart.boxL,
        boxM: progress.inventory.boxM + cart.boxM,
        boxS: progress.inventory.boxS + cart.boxS,
      },
    });
  };

  const handleSetHelper = (role: 'butter' | 'sweet', tier: HelperTier) => {
    const next: PersistentProgress =
      role === 'butter'
        ? { ...progress, butterHelperNext: tier }
        : { ...progress, sweetHelperNext: tier };
    setProgress(next);
    saveLocalProgress(next);
  };

  const handleToggleGuideZones = (show: boolean) => {
    const next = { ...progress, showGuideZones: show };
    setProgress(next);
    saveLocalProgress(next);
  };

  const handleStartDay = () => {
    setSessionKey((k) => k + 1);
    setScreen('playing');
  };

  const handleDayFinish = useCallback((report: DayReport) => {
    setLastReport(report);
    setProgress((prev) => {
      const next: PersistentProgress = {
        ...prev,
        day: report.day + 1,
        level: report.newLevel,
        totalFun: Math.max(0, prev.totalFun + report.revenue - report.helperCost),
        totalCustomers: prev.totalCustomers + report.customersServed,
        totalSatisfaction: prev.totalSatisfaction + report.serviceSatisfaction,
        inventory: report.endingInventory,
        lastDaySales: report.sales,
      };
      saveLocalProgress(next);
      syncProgressToCloud(next).then((res) => setCloudStatus(res.status));
      return next;
    });
    setScreen('settlement');
  }, []);

  return (
    <div className="app-root">
      {screen === 'title' && (
        <TitleScreen
          progress={progress}
          cloudStatus={cloudStatus}
          muted={muted}
          onToggleMute={handleToggleMute}
          onChangeName={handleChangeName}
          onStartShop={() => setScreen('shop')}
          onResetGame={handleResetGame}
          onLoadCloudByCode={handleLoadCloudByCode}
        />
      )}

      {screen === 'shop' && (
        <FunshopScreen
          progress={progress}
          onBuyCart={handleBuyCart}
          onSetHelper={handleSetHelper}
          onToggleGuideZones={handleToggleGuideZones}
          onStartDay={handleStartDay}
          onBackToTitle={() => setScreen('title')}
        />
      )}

      {screen === 'playing' && (
        <FuncoonPlayScreen
          key={sessionKey}
          progress={progress}
          muted={muted}
          onToggleMute={handleToggleMute}
          onRestartDay={() => setSessionKey((k) => k + 1)}
          onDayFinish={handleDayFinish}
        />
      )}

      {screen === 'settlement' && lastReport && (
        <SettlementScreen
          report={lastReport}
          progress={progress}
          onContinueNextDay={() => setScreen('shop')}
          onBackToTitle={() => setScreen('title')}
        />
      )}
    </div>
  );
};

export default App;
