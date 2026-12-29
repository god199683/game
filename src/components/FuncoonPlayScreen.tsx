import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Flag, Pause, Play, RotateCcw, ShieldAlert, Volume2, VolumeX } from 'lucide-react';
import { FuncornOriginalEngine } from '../game/engine';
import { CANVAS_HEIGHT, CANVAS_WIDTH, renderFuncornFactory } from '../game/renderer';
import { DayReport, LiveHudSnapshot, PersistentProgress } from '../game/types';

interface FuncoonPlayScreenProps {
  progress: PersistentProgress;
  muted: boolean;
  onToggleMute: () => void;
  onRestartDay: () => void;
  onDayFinish: (report: DayReport) => void;
}

export const FuncoonPlayScreen: React.FC<FuncoonPlayScreenProps> = ({
  progress,
  muted,
  onToggleMute,
  onRestartDay,
  onDayFinish,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FuncornOriginalEngine | null>(null);
  const [hud, setHud] = useState<LiveHudSnapshot | null>(null);

  useEffect(() => {
    const engine = new FuncornOriginalEngine(progress, {
      onHudUpdate: (snap) => setHud(snap),
      onDayFinish,
    });
    engineRef.current = engine;
    setHud(engine.getSnapshot());

    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      engine.update(dt);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const tw = CANVAS_WIDTH * dpr;
          const th = CANVAS_HEIGHT * dpr;
          if (canvas.width !== tw || canvas.height !== th) {
            canvas.width = tw;
            canvas.height = th;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderFuncornFactory(ctx, engine);
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      const k = e.key.toLowerCase();
      eng.keys.add(k);

      if (k === ' ') {
        e.preventDefault();
        eng.triggerSpaceAction();
      } else if (k === 'a' || k === '1') {
        e.preventDefault();
        eng.applyButter(true);
      } else if (k === 's' || k === '2') {
        e.preventDefault();
        eng.applySweet(true);
      } else if (k === 'q') {
        e.preventDefault();
        eng.serveBoxSize('S');
      } else if (k === 'w') {
        e.preventDefault();
        eng.serveBoxSize('M');
      } else if (k === 'e') {
        e.preventDefault();
        eng.serveBoxSize('L');
      } else if (k === 'enter') {
        e.preventDefault();
        eng.hitBossEvent();
      } else if (k === 'tab') {
        e.preventDefault();
        eng.wakeHelper();
      } else if (k === 'p' || k === 'escape') {
        e.preventDefault();
        eng.togglePause();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      engineRef.current?.keys.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const eng = engineRef.current;
    if (!canvas || !eng) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    eng.handleCanvasClick(x, y);
  };

  if (!hud) return null;
  const anySleeping = hud.butterHelper.sleeping || hud.sweetHelper.sleeping;

  return (
    <div className="funitto-window">
      {/* Top Glossy Blue FUNCORN Header (matching original right panel!) */}
      <div className="funitto-topbar">
        <div className="brand-emblem">☀️ FUNCORN</div>
        <div className="top-stats-grid">
          <div className="stat-cell">
            <div className="stat-cell-label">아이디</div>
            <div className="stat-cell-value">{progress.playerName}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">{hud.isPrepTime ? '준비시간' : '시간'}</div>
            <div className="stat-cell-value" style={{ color: hud.isPrepTime ? '#d97706' : '#0369a1' }}>
              {hud.clockText}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">레벨</div>
            <div className="stat-cell-value">{hud.level}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">손님수</div>
            <div className="stat-cell-value">
              {hud.customersServed} / {hud.customersTotal}
            </div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">서비스만족</div>
            <div className="stat-cell-value">{hud.serviceSatisfaction}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">판매량</div>
            <div className="stat-cell-value">{hud.totalSoldBoxes}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">수입</div>
            <div className="stat-cell-value" style={{ color: '#b91c1c' }}>
              {hud.dayRevenue.toLocaleString()}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 5 }}>
          <button className="btn-fun btn-white" style={{ padding: '6px 9px' }} onClick={onToggleMute} title="음소거">
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            className="btn-fun btn-white"
            style={{ padding: '6px 9px' }}
            onClick={() => engineRef.current?.togglePause()}
            title="일시정지"
          >
            {hud.paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
        </div>
      </div>

      {/* Illustrated Factory Room Canvas */}
      <div className="canvas-wrapper">
        {hud.tipMessage && <div className="live-tip-banner">{hud.tipMessage}</div>}
        {hud.nearbyActionLabel && <div className="nearby-hint-bar">{hud.nearbyActionLabel}</div>}
        <canvas ref={canvasRef} className="funcoon-canvas" onClick={handleCanvasClick} />

        {hud.paused && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.58)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              zIndex: 10,
            }}
          >
            <div className="font-display" style={{ fontSize: 34, color: '#fef08a' }}>
              ⏸ 일시정지
            </div>
            <button
              className="btn-fun btn-green"
              style={{ padding: '10px 24px', fontSize: 18 }}
              onClick={() => engineRef.current?.togglePause()}
            >
              <Play size={18} /> 계속하기
            </button>
          </div>
        )}
      </div>

      {/* Bottom Glossy Blue Inventory & Action Strip (exact original bottom bar!) */}
      <div className="bottom-stock-bar">
        <div className="bottom-stock-pills">
          <div className={`bottom-stock-pill ${hud.inventory.butter <= 5 ? 'low' : ''}`}>
            <img src="./sprites/item_butter.svg" alt="허니버터" style={{ height: 24 }} />
            <div>
              <div>허니버터</div>
              <b>× {hud.inventory.butter}</b>
            </div>
          </div>
          <div className={`bottom-stock-pill ${hud.inventory.sweet <= 5 ? 'low' : ''}`}>
            <img src="./sprites/item_sweet.svg" alt="달콤가루" style={{ height: 24 }} />
            <div>
              <div>달콤가루</div>
              <b>× {hud.inventory.sweet}</b>
            </div>
          </div>
          <div className={`bottom-stock-pill ${hud.inventory.boxL <= 3 ? 'low' : ''}`}>
            <img src="./sprites/box_L.svg" alt="박스 대" style={{ height: 24 }} />
            <div>
              <div>박스(대)</div>
              <b>× {hud.inventory.boxL}</b>
            </div>
          </div>
          <div className={`bottom-stock-pill ${hud.inventory.boxM <= 3 ? 'low' : ''}`}>
            <img src="./sprites/box_M.svg" alt="박스 중" style={{ height: 24 }} />
            <div>
              <div>박스(중)</div>
              <b>× {hud.inventory.boxM}</b>
            </div>
          </div>
          <div className={`bottom-stock-pill ${hud.inventory.boxS <= 3 ? 'low' : ''}`}>
            <img src="./sprites/box_S.svg" alt="박스 소" style={{ height: 24 }} />
            <div>
              <div>박스(소)</div>
              <b>× {hud.inventory.boxS}</b>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          {anySleeping && (
            <button className="btn-fun btn-red" style={{ padding: '7px 10px', fontSize: 13 }} onClick={() => engineRef.current?.wakeHelper()}>
              <BellRing size={14} /> 깨우기 [Tab]
            </button>
          )}
          {hud.boss.active && (
            <button className="btn-fun btn-red" style={{ padding: '7px 10px', fontSize: 13 }} onClick={() => engineRef.current?.hitBossEvent()}>
              <ShieldAlert size={14} /> 사수 [Enter]
            </button>
          )}
          <button className="btn-fun btn-sky" style={{ padding: '7px 12px', fontSize: 13 }} onClick={onRestartDay}>
            <RotateCcw size={14} /> 다시하기
          </button>
          <button className="btn-fun btn-white" style={{ padding: '7px 12px', fontSize: 13 }} onClick={() => engineRef.current?.endDayEarly()}>
            <Flag size={14} /> 게임종료
          </button>
        </div>
      </div>
    </div>
  );
};
