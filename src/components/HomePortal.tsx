import React from 'react';
import {
  Gamepad2,
  Play,
  ShoppingBag,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import { numField, readFuncornSol, readPlayerNickname } from '../lib/sol';

export type HanbangEdition = 'normal' | 'easy' | 'se';

export const HANBANG_EDITIONS: {
  id: HanbangEdition;
  label: string;
  shortLabel: string;
  desc: string;
  url: string;
  badgeColor: string;
}[] = [
  {
    id: 'normal',
    label: '일반 v2.0',
    shortLabel: '일반',
    desc: '원작 밸런스 그대로 즐기는 기본 저장가능 버전',
    url: './swf/hanbang_v2.0.swf',
    badgeColor: '#2563eb',
  },
  {
    id: 'easy',
    label: 'Easy v2.0',
    shortLabel: 'Easy',
    desc: '부담 없이 여유롭게 즐길 수 있는 이지 모드',
    url: './swf/hanbang_easy_v2.0.swf',
    badgeColor: '#16a34a',
  },
  {
    id: 'se',
    label: 'SE v2.0',
    shortLabel: 'SE',
    desc: '특별 구성으로 즐기는 스페셜 에디션 버전',
    url: './swf/hanbang_se_v2.0.swf',
    badgeColor: '#db2777',
  },
];

interface HomePortalProps {
  hanbangEdition: HanbangEdition;
  onSelectHanbangEdition: (ed: HanbangEdition) => void;
  onLaunchFuncorn: () => void;
  onOpenFuncornShop: () => void;
  onLaunchHanbang: (ed?: HanbangEdition) => void;
}

function hasHanbangSave(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.endsWith('/FunittoFlash')) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

export const HomePortal: React.FC<HomePortalProps> = ({
  hanbangEdition,
  onSelectHanbangEdition,
  onLaunchFuncorn,
  onOpenFuncornShop,
  onLaunchHanbang,
}) => {
  const funcornSol = readFuncornSol();
  const hasFuncorn = funcornSol?.data?.valid === true;
  const fMoney = numField(funcornSol?.data, 'total_GameMoney', 0);
  const fLevel = numField(funcornSol?.data, 'total_Level', 1);
  const fDay = numField(funcornSol?.data, 'total_Workday', 0);
  const nickname = readPlayerNickname();
  const hasHanbang = hasHanbangSave();
  const activeEd = HANBANG_EDITIONS.find((e) => e.id === hanbangEdition) || HANBANG_EDITIONS[0];

  return (
    <div className="home-portal">
      {/* Hero Banner */}
      <div className="home-hero">
        <div className="home-hero-badge">
          <Gamepad2 size={18} />
          <span>FUNITTO RETRO ARCADE</span>
        </div>
        <h1 className="home-hero-title">추억의 플래시 게임 아케이드</h1>
        <p className="home-hero-sub">
          원하는 게임을 골라 바로 플레이하세요! 모든 게임은 브라우저 자동 저장 · 클라우드 백업 · 2배속을 지원합니다.
        </p>
      </div>

      {/* Game Cards Grid */}
      <div className="home-games-grid">
        {/* Game 1: Funcorn Factory */}
        <article className="game-portal-card card-funcorn">
          <div className="game-card-banner banner-funcorn">
            <div className="banner-emoji-wrap">🍿</div>
            <div className="banner-meta">
              <span className="banner-tag">경영 · 타이쿤</span>
              <h2 className="banner-title">펀콘 공장</h2>
              <div className="banner-eng">FUNCORN FACTORY · v1.1</div>
            </div>
          </div>

          <div className="game-card-body">
            <p className="game-card-desc">
              옥수수를 튀기고 버터와 달콤가루를 입혀 손님 주문에 맞춰 팝콘을 배달하는 추억의 원작 펀콘 공장!
              무료 도우미, 주문·배달 도우미, 영구 특수 아이템 상점까지 모두 지원합니다.
            </p>

            <div className="game-feature-pills">
              <span className="feat-pill">저장가능 v1.1</span>
              <span className="feat-pill">무료·주문 도우미</span>
              <span className="feat-pill">영구 특수상점</span>
              <span className="feat-pill">닉네임: {nickname}</span>
            </div>

            <div className={`game-save-strip ${hasFuncorn ? 'has-save' : ''}`}>
              {hasFuncorn ? (
                <>
                  💾 저장 데이터: <b>Lv.{fLevel}</b> · <b>{fDay}일째</b> · <b>{fMoney.toLocaleString()} fun</b>
                </>
              ) : (
                <>✨ 새 게임 바로 시작 가능 (730×520 · 24fps)</>
              )}
            </div>
          </div>

          <div className="game-card-footer">
            <button type="button" className="btn-fun btn-gold game-launch-btn" onClick={onLaunchFuncorn}>
              <Play size={16} /> 펀콘 공장 실행
            </button>
            <button type="button" className="btn-fun btn-pink" onClick={onOpenFuncornShop}>
              <ShoppingBag size={15} /> 특수 상점
            </button>
          </div>
        </article>

        {/* Game 2: Hanbang Blues */}
        <article className="game-portal-card card-hanbang">
          <div className="game-card-banner banner-hanbang">
            <div className="banner-emoji-wrap">
              <Stethoscope size={34} />
            </div>
            <div className="banner-meta">
              <span className="banner-tag tag-hanbang">한의원 · 경영</span>
              <h2 className="banner-title">한방부르스</h2>
              <div className="banner-eng">HANBANG BLUES · v2.0</div>
            </div>
          </div>

          <div className="game-card-body">
            <p className="game-card-desc">
              퍼니또의 명작 한의원 경영 게임 한방부르스!
              일반(원작), Easy(이지), SE(스페셜 에디션) 3가지 저장가능 v2.0 버전을 원하는 대로 골라 바로 실행할 수 있습니다.
            </p>

            {/* Edition Picker */}
            <div className="edition-picker">
              <div className="edition-picker-label">
                <Sparkles size={13} /> 실행할 버전 선택
              </div>
              <div className="edition-btn-row">
                {HANBANG_EDITIONS.map((ed) => {
                  const selected = ed.id === hanbangEdition;
                  return (
                    <button
                      key={ed.id}
                      type="button"
                      className={`edition-pill ${selected ? 'active' : ''}`}
                      onClick={() => onSelectHanbangEdition(ed.id)}
                    >
                      {ed.label}
                    </button>
                  );
                })}
              </div>
              <div className="edition-desc">{activeEd.desc}</div>
            </div>

            <div className={`game-save-strip ${hasHanbang ? 'has-save' : ''}`}>
              {hasHanbang ? (
                <>💾 한방부르스 저장 데이터(<code>FunittoFlash</code>) 보유 중</>
              ) : (
                <>✨ 저장가능 v2.0 · 3가지 에디션 지원 (780×680 · 24fps)</>
              )}
            </div>
          </div>

          <div className="game-card-footer">
            <button
              type="button"
              className="btn-fun btn-green game-launch-btn"
              onClick={() => onLaunchHanbang(hanbangEdition)}
            >
              <Play size={16} /> 한방부르스 ({activeEd.shortLabel}) 실행
            </button>
          </div>
        </article>
      </div>
    </div>
  );
};

export default HomePortal;
