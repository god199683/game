import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Gamepad2,
  Pickaxe,
  Play,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { numField, readFuncornSol, readPlayerNickname } from '../lib/sol';
import { GameSaveScope } from '../lib/supabase';

export type HanbangEdition = 'normal' | 'easy' | 'se';
export type BanjeomEdition = 'normal' | 'easy';
export type DigboyEdition = 'story' | 'classic';

export const HANBANG_EDITIONS: {
  id: HanbangEdition;
  label: string;
  desc: string;
  url: string;
}[] = [
  {
    id: 'normal',
    label: '일반',
    desc: '원작 밸런스 그대로 즐기는 기본 모드',
    url: './swf/hanbang_v2.0.swf?v=20261231q',
  },
  {
    id: 'easy',
    label: 'Easy',
    desc: '부담 없이 여유롭게 즐기는 이지 모드',
    url: './swf/hanbang_easy_v2.0.swf?v=20261231q',
  },
  {
    id: 'se',
    label: 'SE',
    desc: '특별 구성으로 즐기는 스페셜 에디션',
    url: './swf/hanbang_se_v2.0.swf?v=20261231q',
  },
];

export const BANJEOM_EDITIONS: {
  id: BanjeomEdition;
  label: string;
  desc: string;
  url: string;
}[] = [
  {
    id: 'normal',
    label: '일반',
    desc: '원작 밸런스 그대로 즐기는 기본 모드',
    url: './swf/banjeom_v1.5.swf?v=20261231s',
  },
  {
    id: 'easy',
    label: 'Easy',
    desc: '여유롭게 중식당을 경영하는 이지 모드',
    url: './swf/banjeom_easy_v1.5.swf?v=20261231s',
  },
];

export const DIGBOY_EDITIONS: {
  id: DigboyEdition;
  label: string;
  desc: string;
  url: string;
  base: string;
}[] = [
  {
    id: 'story',
    label: '완전판',
    desc: '오프닝·퀘스트·엔딩 이벤트가 모두 수록된 확장 에디션',
    url: './swf/digboy/FSADIGBOY19.swf?v=20261231p3',
    base: './swf/digboy/',
  },
  {
    id: 'classic',
    label: '클래식',
    desc: '초기 오리지널 감성으로 즐기는 클래식 에디션',
    url: './swf/digboy/FSADIGBOY10.swf?v=20261231p3',
    base: './swf/digboy/',
  },
];

interface HomePortalProps {
  hanbangEdition: HanbangEdition;
  banjeomEdition: BanjeomEdition;
  digboyEdition: DigboyEdition;
  saveVersion: number;
  onSelectHanbangEdition: (ed: HanbangEdition) => void;
  onSelectBanjeomEdition: (ed: BanjeomEdition) => void;
  onSelectDigboyEdition: (ed: DigboyEdition) => void;
  onLaunchFuncorn: () => void;
  onOpenFuncornShop: () => void;
  onLaunchHanbang: (ed?: HanbangEdition) => void;
  onLaunchBanjeom: (ed?: BanjeomEdition) => void;
  onLaunchDigboy: (ed?: DigboyEdition) => void;
  onDeleteGameSave: (scope: GameSaveScope) => void;
}

function hasSharedObjectSave(soName: string): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === soName || k.endsWith(`/${soName}`))) {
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
  banjeomEdition,
  digboyEdition,
  saveVersion,
  onSelectHanbangEdition,
  onSelectBanjeomEdition,
  onSelectDigboyEdition,
  onLaunchFuncorn,
  onOpenFuncornShop,
  onLaunchHanbang,
  onLaunchBanjeom,
  onLaunchDigboy,
  onDeleteGameSave,
}) => {
  void saveVersion;
  const funcornSol = readFuncornSol();
  const hasFuncornFile = hasSharedObjectSave('FunittoFlash_Funcorn');
  const hasFuncorn = funcornSol?.data?.valid === true;
  const fMoney = numField(funcornSol?.data, 'total_GameMoney', 0);
  const fLevel = numField(funcornSol?.data, 'total_Level', 1);
  const fDay = numField(funcornSol?.data, 'total_Workday', 0);
  const nickname = readPlayerNickname();

  const hasHanbang = hasSharedObjectSave('FunittoFlash');
  const hasBanjeom = hasSharedObjectSave('FunittoFlash_Food');
  const hasDigboy = hasSharedObjectSave('HangameFlash');

  const activeHanbang =
    HANBANG_EDITIONS.find((e) => e.id === hanbangEdition) || HANBANG_EDITIONS[0];
  const activeBanjeom =
    BANJEOM_EDITIONS.find((e) => e.id === banjeomEdition) || BANJEOM_EDITIONS[0];
  const activeDigboy =
    DIGBOY_EDITIONS.find((e) => e.id === digboyEdition) || DIGBOY_EDITIONS[0];

  const [collapsedGroups, setCollapsedGroups] = useState<Record<'funitto' | 'hangame', boolean>>({
    funitto: false,
    hangame: false,
  });

  const toggleGroup = (group: 'funitto' | 'hangame') => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  return (
    <div className="home-portal">
      {/* Compact Arcade Header */}
      <div className="home-hero">
        <div className="home-hero-left">
          <div className="home-hero-badge">
            <Gamepad2 size={14} />
            <span>RETRO FLASH ARCADE</span>
          </div>
          <h1 className="home-hero-title">추억의 플래시 게임 아케이드</h1>
          <p className="home-hero-sub">
            원하는 게임을 골라 바로 플레이하세요 · 게임별 독립 저장 · 클라우드 백업 · 2배속 지원
          </p>
        </div>
        <div className="home-hero-stats">
          <button
            type="button"
            className={`hero-stat-pill pill-funitto ${collapsedGroups.funitto ? 'is-collapsed' : ''}`}
            onClick={() => toggleGroup('funitto')}
            title="퍼니또 목록 접기/펼치기"
          >
            퍼니또 3
          </button>
          <button
            type="button"
            className={`hero-stat-pill pill-hangame ${collapsedGroups.hangame ? 'is-collapsed' : ''}`}
            onClick={() => toggleGroup('hangame')}
            title="한게임 목록 접기/펼치기"
          >
            한게임 1
          </button>
        </div>
      </div>

      {/* Group 1: FUNITTO */}
      <section className={`arcade-group ${collapsedGroups.funitto ? 'is-collapsed' : ''}`}>
        <button
          type="button"
          className="arcade-group-header arcade-group-toggle"
          onClick={() => toggleGroup('funitto')}
          aria-expanded={!collapsedGroups.funitto}
        >
          <div className="arcade-group-title-wrap">
            <span className="group-chevron">
              {collapsedGroups.funitto ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
            </span>
            <span className="group-dot dot-funitto" />
            <h2 className="arcade-group-title">퍼니또</h2>
            <span className="arcade-group-sub">FUNITTO</span>
          </div>
          <div className="arcade-group-right">
            <span className="arcade-group-count">3개 게임</span>
            <span className="arcade-group-state">{collapsedGroups.funitto ? '펼치기' : '접기'}</span>
          </div>
        </button>

        {!collapsedGroups.funitto && (
          <div className="home-games-grid">
          {/* Game 1: Funcorn Factory */}
          <article className="game-portal-card card-funcorn">
            <div className="game-card-banner banner-funcorn">
              <div className="banner-emoji-wrap">🍿</div>
              <div className="banner-meta">
                <span className="banner-tag">경영 · 타이쿤</span>
                <h3 className="banner-title">펀콘 공장</h3>
                <div className="banner-eng">FUNCORN FACTORY</div>
              </div>
            </div>

            <div className="game-card-body">
              <p className="game-card-desc">
                옥수수를 튀기고 버터·달콤가루를 입혀 주문대로 팝콘을 배달하는 원작 펀콘 공장!
                무료·주문 도우미와 영구 특수 상점을 지원합니다.
              </p>

              <div className="game-feature-pills">
                <span className="feat-pill">자동 저장</span>
                <span className="feat-pill">무료·주문 도우미</span>
                <span className="feat-pill">영구 특수상점</span>
                <span className="feat-pill">닉네임: {nickname}</span>
              </div>

              <div className={`game-save-strip ${hasFuncorn || hasFuncornFile ? 'has-save' : ''}`}>
                <span className="save-strip-text">
                  {hasFuncorn ? (
                    <>
                      💾 저장됨: <b>Lv.{fLevel}</b> · <b>{fDay}일째</b> · <b>{fMoney.toLocaleString()} fun</b>
                    </>
                  ) : hasFuncornFile ? (
                    <>💾 펀콘 공장 저장 파일 있음</>
                  ) : (
                    <>✨ 새 게임 바로 시작 가능</>
                  )}
                </span>
                {(hasFuncorn || hasFuncornFile) && (
                  <button
                    type="button"
                    className="save-del-btn"
                    onClick={() => onDeleteGameSave('funcorn')}
                    title="펀콘 공장 저장 데이터만 삭제"
                  >
                    <Trash2 size={12} /> 삭제
                  </button>
                )}
              </div>
            </div>

            <div className="game-card-footer">
              <button type="button" className="btn-fun btn-gold game-launch-btn" onClick={onLaunchFuncorn}>
                <Play size={15} /> 실행하기
              </button>
              <button type="button" className="btn-fun btn-pink" onClick={onOpenFuncornShop}>
                <ShoppingBag size={14} /> 상점
              </button>
            </div>
          </article>

          {/* Game 2: Hanbang Blues */}
          <article className="game-portal-card card-hanbang">
            <div className="game-card-banner banner-hanbang">
              <div className="banner-emoji-wrap">
                <Stethoscope size={28} />
              </div>
              <div className="banner-meta">
                <span className="banner-tag tag-hanbang">한의원 · 경영</span>
                <h3 className="banner-title">한방부르스</h3>
                <div className="banner-eng">HANBANG BLUES</div>
              </div>
            </div>

            <div className="game-card-body">
              <p className="game-card-desc">
                퍼니또의 명작 한의원 경영 게임 한방부르스!
                나의 집 상점, 영구 아이템, 1/10 할인 가격으로 쾌적하게 즐길 수 있습니다.
              </p>

              <div className="edition-picker">
                <div className="edition-picker-label">
                  <Sparkles size={12} /> 모드 선택
                </div>
                <div className="edition-btn-row cols-3">
                  {HANBANG_EDITIONS.map((ed) => (
                    <button
                      key={ed.id}
                      type="button"
                      className={`edition-pill ${ed.id === hanbangEdition ? 'active' : ''}`}
                      onClick={() => onSelectHanbangEdition(ed.id)}
                    >
                      {ed.label}
                    </button>
                  ))}
                </div>
                <div className="edition-desc">{activeHanbang.desc}</div>
              </div>

              <div className={`game-save-strip ${hasHanbang ? 'has-save' : ''}`}>
                <span className="save-strip-text">
                  {hasHanbang ? (
                    <>💾 한방부르스 저장 데이터 보유 중</>
                  ) : (
                    <>✨ 자동 저장 지원 · 3가지 모드</>
                  )}
                </span>
                {hasHanbang && (
                  <button
                    type="button"
                    className="save-del-btn"
                    onClick={() => onDeleteGameSave('hanbang')}
                    title="한방부르스 저장 데이터만 삭제"
                  >
                    <Trash2 size={12} /> 삭제
                  </button>
                )}
              </div>
            </div>

            <div className="game-card-footer">
              <button
                type="button"
                className="btn-fun btn-green game-launch-btn"
                onClick={() => onLaunchHanbang(hanbangEdition)}
              >
                <Play size={15} /> {activeHanbang.label} 실행
              </button>
            </div>
          </article>

          {/* Game 3: King of Banjeom */}
          <article className="game-portal-card card-banjeom">
            <div className="game-card-banner banner-banjeom">
              <div className="banner-emoji-wrap">
                <UtensilsCrossed size={28} />
              </div>
              <div className="banner-meta">
                <span className="banner-tag tag-banjeom">중식당 · 경영</span>
                <h3 className="banner-title">반점의 제왕</h3>
                <div className="banner-eng">KING OF BANJEOM</div>
              </div>
            </div>

            <div className="game-card-body">
              <p className="game-card-desc">
                짜장면·짬뽕·탕수육을 요리해 최고의 중식당을 키워가는 반점의 제왕!
                조리·배달 가방 단축키와 빠른 정산을 지원합니다.
              </p>

              <div className="edition-picker picker-banjeom">
                <div className="edition-picker-label label-banjeom">
                  <Sparkles size={12} /> 모드 선택
                </div>
                <div className="edition-btn-row cols-2">
                  {BANJEOM_EDITIONS.map((ed) => (
                    <button
                      key={ed.id}
                      type="button"
                      className={`edition-pill pill-banjeom ${ed.id === banjeomEdition ? 'active' : ''}`}
                      onClick={() => onSelectBanjeomEdition(ed.id)}
                    >
                      {ed.label}
                    </button>
                  ))}
                </div>
                <div className="edition-desc">{activeBanjeom.desc}</div>
              </div>

              <div className={`game-save-strip ${hasBanjeom ? 'has-save' : ''}`}>
                <span className="save-strip-text">
                  {hasBanjeom ? (
                    <>💾 반점의 제왕 저장 데이터 보유 중</>
                  ) : (
                    <>✨ 자동 저장 지원 · 2가지 모드</>
                  )}
                </span>
                {hasBanjeom && (
                  <button
                    type="button"
                    className="save-del-btn"
                    onClick={() => onDeleteGameSave('banjeom')}
                    title="반점의 제왕 저장 데이터만 삭제"
                  >
                    <Trash2 size={12} /> 삭제
                  </button>
                )}
              </div>
            </div>

            <div className="game-card-footer">
              <button
                type="button"
                className="btn-fun btn-red game-launch-btn"
                onClick={() => onLaunchBanjeom(banjeomEdition)}
              >
                <Play size={15} /> {activeBanjeom.label} 실행
              </button>
            </div>
          </article>
        </div>
        )}
      </section>

      {/* Group 2: HANGAME */}
      <section className={`arcade-group ${collapsedGroups.hangame ? 'is-collapsed' : ''}`}>
        <button
          type="button"
          className="arcade-group-header arcade-group-toggle"
          onClick={() => toggleGroup('hangame')}
          aria-expanded={!collapsedGroups.hangame}
        >
          <div className="arcade-group-title-wrap">
            <span className="group-chevron">
              {collapsedGroups.hangame ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
            </span>
            <span className="group-dot dot-hangame" />
            <h2 className="arcade-group-title">한게임</h2>
            <span className="arcade-group-sub">HANGAME</span>
          </div>
          <div className="arcade-group-right">
            <span className="arcade-group-count">1개 게임</span>
            <span className="arcade-group-state">{collapsedGroups.hangame ? '펼치기' : '접기'}</span>
          </div>
        </button>

        {!collapsedGroups.hangame && (
          <div className="home-games-grid">
          {/* Game 4: Digboy Kung */}
          <article className="game-portal-card card-digboy">
            <div className="game-card-banner banner-digboy">
              <div className="banner-emoji-wrap">
                <Pickaxe size={28} />
              </div>
              <div className="banner-meta">
                <span className="banner-tag tag-digboy">탐험 · 액션</span>
                <h3 className="banner-title">굴착소년 쿵</h3>
                <div className="banner-eng">DIGBOY KUNG</div>
              </div>
            </div>

            <div className="game-card-body">
              <p className="game-card-desc">
                땅속 광물과 유물을 캐며 장비를 업그레이드하는 추억의 굴착 어드벤처!
                1/10 상점 가격, Ctrl+클릭 구매, 마우스 휠 스크롤을 지원합니다.
              </p>

              <div className="edition-picker picker-digboy">
                <div className="edition-picker-label label-digboy">
                  <Sparkles size={12} /> 에디션 선택
                </div>
                <div className="edition-btn-row cols-2">
                  {DIGBOY_EDITIONS.map((ed) => (
                    <button
                      key={ed.id}
                      type="button"
                      className={`edition-pill pill-digboy ${ed.id === digboyEdition ? 'active' : ''}`}
                      onClick={() => onSelectDigboyEdition(ed.id)}
                    >
                      {ed.label}
                    </button>
                  ))}
                </div>
                <div className="edition-desc">{activeDigboy.desc}</div>
              </div>

              <div className={`game-save-strip ${hasDigboy ? 'has-save' : ''}`}>
                <span className="save-strip-text">
                  {hasDigboy ? (
                    <>💾 굴착소년 쿵 저장 데이터 보유 중</>
                  ) : (
                    <>✨ 자동 저장 지원 · 2가지 에디션</>
                  )}
                </span>
                {hasDigboy && (
                  <button
                    type="button"
                    className="save-del-btn"
                    onClick={() => onDeleteGameSave('digboy')}
                    title="굴착소년 쿵 저장 데이터만 삭제"
                  >
                    <Trash2 size={12} /> 삭제
                  </button>
                )}
              </div>
            </div>

            <div className="game-card-footer">
              <button
                type="button"
                className="btn-fun btn-purple game-launch-btn"
                onClick={() => onLaunchDigboy(digboyEdition)}
              >
                <Play size={15} /> {activeDigboy.label} 실행
              </button>
            </div>
          </article>
        </div>
        )}
      </section>
    </div>
  );
};

export default HomePortal;
