import React, { useState } from 'react';
import { Cloud, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { PersistentProgress } from '../game/types';
import { CloudStatus, getOrCreatePlayerId } from '../lib/supabase';

interface TitleScreenProps {
  progress: PersistentProgress;
  cloudStatus: CloudStatus;
  muted: boolean;
  onToggleMute: () => void;
  onChangeName: (name: string) => void;
  onStartShop: () => void;
  onResetGame: () => void;
  onLoadCloudByCode: (code: string) => Promise<void>;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  progress,
  cloudStatus,
  muted,
  onToggleMute,
  onChangeName,
  onStartShop,
  onResetGame,
  onLoadCloudByCode,
}) => {
  const [showGuide, setShowGuide] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [syncCode, setSyncCode] = useState('');
  const [busy, setBusy] = useState(false);
  const myCode = getOrCreatePlayerId();

  const handleLoad = async () => {
    if (!syncCode.trim()) return;
    setBusy(true);
    await onLoadCloudByCode(syncCode.trim());
    setBusy(false);
    setSyncCode('');
    setShowSync(false);
  };

  return (
    <div className="funitto-window" style={{ maxWidth: 880, margin: '0 auto', width: '100%' }}>
      <div className="funcorn-title-scene">
        <div className="title-top-tools">
          <div className="title-profile-chip">
            <span>아이디</span>
            <input
              value={progress.playerName}
              maxLength={14}
              onChange={(e) => onChangeName(e.target.value)}
            />
            <span style={{ color: '#0369a1' }}>{progress.day}일차</span>
            <span style={{ color: '#b45309' }}>Lv.{progress.level}</span>
            <span style={{ color: '#dc2626' }}>{progress.totalFun.toLocaleString()} fun</span>
          </div>

          <button className="btn-fun btn-white" style={{ padding: '6px 10px' }} onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className="sky-cloud cloud-left" />
        <div className="sky-cloud cloud-right" />

        {/* Original FUNCORN FACTORY Starry Cloud Logo */}
        <div className="funcorn-logo-wrap">
          <div className="funcorn-logo-cloud">
            <div className="logo-sun">☀️</div>
            <div className="logo-word">
              <span style={{ color: '#fde047' }}>F</span>
              <span style={{ color: '#f472b6' }}>U</span>
              <span style={{ color: '#fb923c' }}>N</span>
              <span style={{ color: '#a3e635' }}>C</span>
              <span style={{ color: '#fde047' }}>O</span>
              <span style={{ color: '#4ade80' }}>R</span>
              <span style={{ color: '#a3e635' }}>N</span>
            </div>
            <div className="logo-sub">FACTORY</div>
          </div>
        </div>

        {/* Popcorn Mountain + Original Illustrated Girl & Boy Mascots + Wooden Signposts */}
        <div className="popcorn-hills">
          <img
            src="./sprites/char_sweet_helper.svg"
            alt="달콤 소녀"
            className="title-mascot-img"
          />

          <div className="wood-sign-cluster">
            <button className="wood-sign" onClick={() => setShowGuide(true)}>
              게임방법
            </button>
            <div className="wood-sign-bottom-row">
              <button className="wood-sign sign-start" onClick={onStartShop}>
                게임시작
              </button>
              <button className="wood-sign sign-exit" onClick={() => setShowSync(true)}>
                세이브관리
              </button>
            </div>
          </div>

          <img
            src="./sprites/char_player.svg"
            alt="주인공 소년"
            className="title-mascot-img"
          />
        </div>
      </div>

      {/* 게임방법 모달 */}
      {showGuide && (
        <div className="levelup-overlay" onClick={() => setShowGuide(false)}>
          <div className="levelup-card" style={{ maxWidth: 520, textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div className="font-display" style={{ fontSize: 24, color: '#0b3c7d' }}>
                🍿 펀콘 공장 게임방법
              </div>
              <button className="btn-fun btn-white" style={{ padding: '4px 8px' }} onClick={() => setShowGuide(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.75, color: '#1e293b', fontWeight: 700 }}>
              <div>1️⃣ <b>FUNSHOP (영업 전 준비)</b>: 전일 판매 현황을 보고 허니버터·달콤가루·박스(대/중/소)를 구입하고, 버터/달콤 도우미(초급·고급)를 고용하세요.</div>
              <div>2️⃣ <b>이동 & 조작</b>: 키보드 <b>방향키(←→↑↓)</b>로 주인공을 움직여 <b>Space</b>를 누르거나, 마우스로 기계·구간·손님을 직접 클릭할 수 있습니다.</div>
              <div>3️⃣ <b>펀콘 제조 순서</b>: 왼쪽 분홍 투입기(알갱이) → <b>허니버터 바르기 [A]</b> → 중앙 파란 튀김기 → <b>달콤가루 뿌리기 [S]</b> → 오른쪽 보라색 보관함!</div>
              <div>4️⃣ <b>손님 판매</b>: 하단 초록 FUNCORN 판매대에 온 손님에게 <b>1인용 소 [Q] / 2인용 중 [W] / 3인용 대 [E]</b>로 포장 판매하세요.</div>
              <div>5️⃣ <b>주의사항</b>: 초급 도우미는 가끔 졸아요(클릭/[Tab]으로 깨우기). 돌발 사장님 등장 시 <b>[Enter]</b> 연타로 작업장을 사수하세요! 하루가 지나면 버터와 달콤가루는 30%씩 감소합니다.</div>
            </div>
            <div style={{ textAlign: 'center', marginTop: 14 }}>
              <button className="btn-fun btn-gold" onClick={() => setShowGuide(false)}>
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 세이브 관리 모달 */}
      {showSync && (
        <div className="levelup-overlay" onClick={() => setShowSync(false)}>
          <div className="levelup-card" style={{ maxWidth: 460, textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div className="font-display" style={{ fontSize: 22, color: '#0b3c7d', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Cloud size={20} /> 클라우드 세이브 관리
              </div>
              <button className="btn-fun btn-white" style={{ padding: '4px 8px' }} onClick={() => setShowSync(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: '#334155' }}>
              내 동기화 코드: <b style={{ color: '#2563eb', fontSize: 15 }}>{myCode}</b>{' '}
              <span style={{ fontSize: 11, color: cloudStatus === 'online' ? '#16a34a' : '#d97706' }}>
                ({cloudStatus === 'online' ? 'Supabase 연결됨' : '로컬 저장 중'})
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <input
                value={syncCode}
                onChange={(e) => setSyncCode(e.target.value)}
                placeholder="다른 기기 코드 (FC-XXXXXX)"
                style={{ flex: 1, padding: '7px 10px', borderRadius: 10, border: '2px solid #0284c7', fontWeight: 800 }}
              />
              <button className="btn-fun btn-sky" disabled={busy} onClick={handleLoad}>
                {busy ? '로딩...' : '불러오기'}
              </button>
            </div>
            <div style={{ borderTop: '2px dashed #cbd5e1', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>1일차부터 새로 시작</span>
              <button
                className="btn-fun btn-red"
                style={{ padding: '6px 12px', fontSize: 13 }}
                onClick={() => {
                  if (window.confirm('정말 1일차부터 초기화할까요?')) {
                    onResetGame();
                    setShowSync(false);
                  }
                }}
              >
                <RotateCcw size={14} /> 초기화
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
