import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Gamepad2,
  HardDrive,
  Languages,
  Layers,
  Pencil,
  Pickaxe,
  Play,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { numField, readFuncornSol, readPlayerNickname } from '../lib/sol';
import { GameSaveScope } from '../lib/supabase';
import { formatRomSize, GbaRomMeta } from '../lib/gbaStorage';
import { NdsRomMeta } from '../lib/ndsStorage';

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
    url: './swf/banjeom_v1.5.swf?v=20261231t',
  },
  {
    id: 'easy',
    label: 'Easy',
    desc: '여유롭게 중식당을 경영하는 이지 모드',
    url: './swf/banjeom_easy_v1.5.swf?v=20261231t',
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
  gbaRoms: GbaRomMeta[];
  gbaBusy: boolean;
  gbaNotice: { type: 'ok' | 'err'; text: string } | null;
  onAddGbaFiles: (files: FileList | File[]) => void;
  onLaunchGbaRom: (romId: string) => void;
  onDeleteGbaRom: (romId: string) => void;
  onApplyGbaPatch: (romId: string, patchFile: File) => void;
  onRemoveGbaPatch: (romId: string) => void;
  onRenameGbaRom: (romId: string, nextName: string) => void;
  ndsRoms: NdsRomMeta[];
  ndsBusy: boolean;
  ndsNotice: { type: 'ok' | 'err'; text: string } | null;
  onAddNdsFiles: (files: FileList | File[]) => void;
  onLaunchNdsRom: (romId: string) => void;
  onDeleteNdsRom: (romId: string) => void;
  onApplyNdsPatch: (romId: string, patchFile: File) => void;
  onRemoveNdsPatch: (romId: string) => void;
  onRenameNdsRom: (romId: string, nextName: string) => void;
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
  gbaRoms,
  gbaBusy,
  gbaNotice,
  onAddGbaFiles,
  onLaunchGbaRom,
  onDeleteGbaRom,
  onApplyGbaPatch,
  onRemoveGbaPatch,
  onRenameGbaRom,
  ndsRoms,
  ndsBusy,
  ndsNotice,
  onAddNdsFiles,
  onLaunchNdsRom,
  onDeleteNdsRom,
  onApplyNdsPatch,
  onRemoveNdsPatch,
  onRenameNdsRom,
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

  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<'funitto' | 'hangame' | 'gba' | 'nds', boolean>
  >({
    funitto: true,
    hangame: true,
    gba: true,
    nds: true,
  });
  const [isDraggingGba, setIsDraggingGba] = useState(false);
  const [isDraggingNds, setIsDraggingNds] = useState(false);
  const gbaFileInputRef = useRef<HTMLInputElement | null>(null);
  const gbaPatchInputRef = useRef<HTMLInputElement | null>(null);
  const [patchTargetRomId, setPatchTargetRomId] = useState<string | null>(null);
  const ndsFileInputRef = useRef<HTMLInputElement | null>(null);
  const ndsPatchInputRef = useRef<HTMLInputElement | null>(null);
  const [ndsPatchTargetRomId, setNdsPatchTargetRomId] = useState<string | null>(null);
  const [editingRom, setEditingRom] = useState<{ kind: 'gba' | 'nds'; id: string } | null>(null);
  const [editingName, setEditingName] = useState('');

  const startRenameRom = (kind: 'gba' | 'nds', id: string, currentName: string) => {
    setEditingRom({ kind, id });
    setEditingName(currentName);
  };

  const cancelRenameRom = () => {
    setEditingRom(null);
    setEditingName('');
  };

  const commitRenameRom = (kind: 'gba' | 'nds', id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    if (kind === 'gba') {
      onRenameGbaRom(id, trimmed);
    } else {
      onRenameNdsRom(id, trimmed);
    }
    setEditingRom(null);
    setEditingName('');
  };

  const toggleGroup = (group: 'funitto' | 'hangame' | 'gba' | 'nds') => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  const handleGbaDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingGba(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddGbaFiles(e.dataTransfer.files);
    }
  };

  const handleNdsDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingNds(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddNdsFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="home-portal">
      {/* Compact Arcade Header */}
      <div className="home-hero">
        <div className="home-hero-left">
          <div className="home-hero-badge">
            <Gamepad2 size={14} />
            <span>RETRO ARCADE</span>
          </div>
          <h1 className="home-hero-title">추억의 게임 아케이드</h1>
          <p className="home-hero-sub">
            원하는 목록을 펼쳐 바로 플레이하세요 · 게임별 독립 저장 · 로컬 GBA·NDS 에뮬레이터 · 2배속 지원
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
          <button
            type="button"
            className={`hero-stat-pill pill-gba ${collapsedGroups.gba ? 'is-collapsed' : ''}`}
            onClick={() => toggleGroup('gba')}
            title="GBA 에뮬레이터 목록 접기/펼치기"
          >
            GBA {gbaRoms.length}
          </button>
          <button
            type="button"
            className={`hero-stat-pill pill-nds ${collapsedGroups.nds ? 'is-collapsed' : ''}`}
            onClick={() => toggleGroup('nds')}
            title="닌텐도 DS 에뮬레이터 목록 접기/펼치기"
          >
            NDS {ndsRoms.length}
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

      {/* Group 3: GBA Local Emulator */}
      <section className={`arcade-group ${collapsedGroups.gba ? 'is-collapsed' : ''}`}>
        <button
          type="button"
          className="arcade-group-header arcade-group-toggle"
          onClick={() => toggleGroup('gba')}
          aria-expanded={!collapsedGroups.gba}
        >
          <div className="arcade-group-title-wrap">
            <span className="group-chevron">
              {collapsedGroups.gba ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
            </span>
            <span className="group-dot dot-gba" />
            <h2 className="arcade-group-title">게임보이 어드밴스</h2>
            <span className="arcade-group-sub">GBA · 로컬 롬 보관함</span>
          </div>
          <div className="arcade-group-right">
            <span className="arcade-group-count">보관 {gbaRoms.length}개</span>
            <span className="arcade-group-state">{collapsedGroups.gba ? '펼치기' : '접기'}</span>
          </div>
        </button>

        {!collapsedGroups.gba && (
          <div className="gba-group-body">
            {gbaNotice && (
              <div className={`gba-notice ${gbaNotice.type === 'err' ? 'is-err' : 'is-ok'}`}>
                {gbaNotice.type === 'err' ? '⚠️' : '✅'} {gbaNotice.text}
              </div>
            )}

            <div className="home-games-grid">
              {/* Add Local GBA ROM Card */}
              <div
                className={`game-portal-card gba-drop-card ${isDraggingGba ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingGba(true);
                }}
                onDragLeave={() => setIsDraggingGba(false)}
                onDrop={handleGbaDrop}
              >
                <div className="game-card-banner banner-gba-add">
                  <div className="banner-emoji-wrap">
                    <FolderPlus size={28} />
                  </div>
                  <div className="banner-meta">
                    <span className="banner-tag tag-gba">로컬 전용 · 서버 미업로드</span>
                    <h3 className="banner-title">GBA 롬 추가</h3>
                    <div className="banner-eng">ADD LOCAL .GBA / .ZIP</div>
                  </div>
                </div>

                <div className="game-card-body">
                  <p className="game-card-desc">
                    내 PC의 <b>.gba</b> 또는 <b>.zip</b> 파일을 여기로 끌어다 놓거나 선택해 등록하세요.
                    서버에 올라가지 않고 <b>내 브라우저(IndexedDB)</b>에만 안전하게 보관됩니다.
                  </p>

                  <div className="gba-drop-zone" onClick={() => gbaFileInputRef.current?.click()}>
                    <Upload size={20} />
                    <span>{gbaBusy ? '보관함에 저장하는 중...' : '클릭하거나 .gba 파일을 드래그하세요'}</span>
                  </div>

                  <input
                    ref={gbaFileInputRef}
                    type="file"
                    accept=".gba,.zip"
                    multiple
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        onAddGbaFiles(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={gbaPatchInputRef}
                    type="file"
                    accept=".ips,.bps,.ups"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file && patchTargetRomId) {
                        onApplyGbaPatch(patchTargetRomId, file);
                      }
                      e.target.value = '';
                      setPatchTargetRomId(null);
                    }}
                  />
                </div>

                <div className="game-card-footer">
                  <button
                    type="button"
                    className="btn-fun btn-indigo game-launch-btn"
                    disabled={gbaBusy}
                    onClick={() => gbaFileInputRef.current?.click()}
                  >
                    <Upload size={15} /> 내 PC에서 .gba 선택
                  </button>
                </div>
              </div>

              {/* Saved Local GBA ROM Cards */}
              {gbaRoms.map((rom) => (
                <article key={rom.id} className="game-portal-card card-gba">
                  <div className="game-card-banner banner-gba">
                    <div className="banner-emoji-wrap">
                      <Gamepad2 size={28} />
                    </div>
                    <div className="banner-meta">
                      <span className="banner-tag tag-gba">GBA · 로컬 보관</span>
                      {editingRom?.kind === 'gba' && editingRom.id === rom.id ? (
                        <form
                          className="rom-rename-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitRenameRom('gba', rom.id);
                          }}
                        >
                          <input
                            className="rom-rename-input"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') cancelRenameRom();
                            }}
                            maxLength={48}
                            autoFocus
                            aria-label="GBA 롬 이름 입력"
                          />
                          <button type="submit" className="rom-rename-action is-save" title="이름 저장">
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            className="rom-rename-action is-cancel"
                            onClick={cancelRenameRom}
                            title="취소"
                          >
                            <X size={13} />
                          </button>
                        </form>
                      ) : (
                        <div className="rom-title-row">
                          <h3 className="banner-title gba-rom-title" title={rom.name}>
                            {rom.name}
                          </h3>
                          <button
                            type="button"
                            className="rom-edit-btn"
                            onClick={() => startRenameRom('gba', rom.id, rom.name)}
                            title="게임 이름 변경"
                            aria-label={`${rom.name} 이름 변경`}
                          >
                            <Pencil size={13} />
                          </button>
                        </div>
                      )}
                      <div className="banner-eng">{formatRomSize(rom.size)} · mGBA</div>
                    </div>
                  </div>

                  <div className="game-card-body">
                    <p className="game-card-desc">
                      브라우저에 저장된 로컬 GBA 게임입니다. 한글 에뮬레이터 메뉴, 로컬 한글 패치(.ips/.bps/.ups),
                      세이브, 2배속, 전체화면을 지원합니다.
                    </p>

                    <div className="game-feature-pills">
                      <span className="feat-pill pill-gba-feat">한글 메뉴</span>
                      <span className="feat-pill pill-gba-feat">인게임·상태 저장</span>
                      <span className="feat-pill pill-gba-feat">2배속 지원</span>
                    </div>

                    <div className={`gba-patch-strip ${rom.patchName ? 'has-patch' : ''}`}>
                      {rom.patchName ? (
                        <>
                          <span className="gba-patch-text" title={rom.patchName}>
                            <Languages size={12} /> 패치: <b>{rom.patchName}</b>
                          </span>
                          <button
                            type="button"
                            className="gba-patch-btn is-remove"
                            disabled={gbaBusy}
                            onClick={() => onRemoveGbaPatch(rom.id)}
                            title="적용된 한글 패치를 해제하고 원본 롬으로 복구"
                          >
                            <RotateCcw size={11} /> 해제
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="gba-patch-text">
                            <Languages size={12} /> 한글 패치 미적용
                          </span>
                          <button
                            type="button"
                            className="gba-patch-btn"
                            disabled={gbaBusy}
                            onClick={() => {
                              setPatchTargetRomId(rom.id);
                              gbaPatchInputRef.current?.click();
                            }}
                            title=".ips / .bps / .ups 한글 패치 파일 선택"
                          >
                            패치 적용
                          </button>
                        </>
                      )}
                    </div>

                    <div className="game-save-strip has-save">
                      <span className="save-strip-text">
                        <HardDrive size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                        내 브라우저 보관 중 ({formatRomSize(rom.size)})
                      </span>
                      <button
                        type="button"
                        className="save-del-btn"
                        onClick={() => onDeleteGbaRom(rom.id)}
                        title="이 GBA 롬을 브라우저 보관함에서 삭제"
                      >
                        <Trash2 size={12} /> 삭제
                      </button>
                    </div>
                  </div>

                  <div className="game-card-footer">
                    <button
                      type="button"
                      className="btn-fun btn-indigo game-launch-btn"
                      onClick={() => onLaunchGbaRom(rom.id)}
                    >
                      <Play size={15} /> 실행하기
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Group 4: Nintendo DS Local Emulator */}
      <section className={`arcade-group ${collapsedGroups.nds ? 'is-collapsed' : ''}`}>
        <button
          type="button"
          className="arcade-group-header arcade-group-toggle"
          onClick={() => toggleGroup('nds')}
          aria-expanded={!collapsedGroups.nds}
        >
          <div className="arcade-group-title-wrap">
            <span className="group-chevron">
              {collapsedGroups.nds ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
            </span>
            <span className="group-dot dot-nds" />
            <h2 className="arcade-group-title">닌텐도 DS</h2>
            <span className="arcade-group-sub">NDS · 로컬 롬 보관함</span>
          </div>
          <div className="arcade-group-right">
            <span className="arcade-group-count">보관 {ndsRoms.length}개</span>
            <span className="arcade-group-state">{collapsedGroups.nds ? '펼치기' : '접기'}</span>
          </div>
        </button>

        {!collapsedGroups.nds && (
          <div className="gba-group-body">
            {ndsNotice && (
              <div className={`gba-notice ${ndsNotice.type === 'err' ? 'is-err' : 'is-ok'}`}>
                {ndsNotice.type === 'err' ? '⚠️' : '✅'} {ndsNotice.text}
              </div>
            )}

            <div className="home-games-grid">
              {/* Add Local NDS ROM Card */}
              <div
                className={`game-portal-card nds-drop-card ${isDraggingNds ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingNds(true);
                }}
                onDragLeave={() => setIsDraggingNds(false)}
                onDrop={handleNdsDrop}
              >
                <div className="game-card-banner banner-nds-add">
                  <div className="banner-emoji-wrap">
                    <FolderPlus size={28} />
                  </div>
                  <div className="banner-meta">
                    <span className="banner-tag tag-nds">로컬 전용 · 서버 미업로드</span>
                    <h3 className="banner-title">NDS 롬 추가</h3>
                    <div className="banner-eng">ADD LOCAL .NDS / .ZIP</div>
                  </div>
                </div>

                <div className="game-card-body">
                  <p className="game-card-desc">
                    내 PC의 <b>.nds</b> 또는 <b>.zip</b> 파일을 끌어다 놓거나 선택해 등록하세요.
                    마우스 터치스크린, 북모드 화면 회전(호텔 더스크), 한글 메뉴, 세이브를 지원합니다.
                  </p>

                  <div className="gba-drop-zone nds-drop-zone" onClick={() => ndsFileInputRef.current?.click()}>
                    <Upload size={20} />
                    <span>{ndsBusy ? '보관함에 저장하는 중...' : '클릭하거나 .nds 파일을 드래그하세요'}</span>
                  </div>

                  <input
                    ref={ndsFileInputRef}
                    type="file"
                    accept=".nds,.zip"
                    multiple
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        onAddNdsFiles(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={ndsPatchInputRef}
                    type="file"
                    accept=".ips,.bps,.ups"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file && ndsPatchTargetRomId) {
                        onApplyNdsPatch(ndsPatchTargetRomId, file);
                      }
                      e.target.value = '';
                      setNdsPatchTargetRomId(null);
                    }}
                  />
                </div>

                <div className="game-card-footer">
                  <button
                    type="button"
                    className="btn-fun btn-teal game-launch-btn"
                    disabled={ndsBusy}
                    onClick={() => ndsFileInputRef.current?.click()}
                  >
                    <Upload size={15} /> 내 PC에서 .nds 선택
                  </button>
                </div>
              </div>

              {/* Saved Local NDS ROM Cards */}
              {ndsRoms.map((rom) => (
                <article key={rom.id} className="game-portal-card card-nds">
                  <div className="game-card-banner banner-nds">
                    <div className="banner-emoji-wrap">
                      <Layers size={28} />
                    </div>
                    <div className="banner-meta">
                      <span className="banner-tag tag-nds">NDS · 로컬 보관</span>
                      {editingRom?.kind === 'nds' && editingRom.id === rom.id ? (
                        <form
                          className="rom-rename-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitRenameRom('nds', rom.id);
                          }}
                        >
                          <input
                            className="rom-rename-input"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') cancelRenameRom();
                            }}
                            maxLength={48}
                            autoFocus
                            aria-label="NDS 롬 이름 입력"
                          />
                          <button type="submit" className="rom-rename-action is-save" title="이름 저장">
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            className="rom-rename-action is-cancel"
                            onClick={cancelRenameRom}
                            title="취소"
                          >
                            <X size={13} />
                          </button>
                        </form>
                      ) : (
                        <div className="rom-title-row">
                          <h3 className="banner-title gba-rom-title" title={rom.name}>
                            {rom.name}
                          </h3>
                          <button
                            type="button"
                            className="rom-edit-btn"
                            onClick={() => startRenameRom('nds', rom.id, rom.name)}
                            title="게임 이름 변경"
                            aria-label={`${rom.name} 이름 변경`}
                          >
                            <Pencil size={13} />
                          </button>
                        </div>
                      )}
                      <div className="banner-eng">{formatRomSize(rom.size)} · DeSmuME / melonDS</div>
                    </div>
                  </div>

                  <div className="game-card-body">
                    <p className="game-card-desc">
                      브라우저에 저장된 로컬 닌텐도 DS 게임입니다. 마우스 터치스크린, 북모드 화면 회전,
                      한글 메뉴, 세이브 및 2배속을 지원합니다.
                    </p>

                    <div className="game-feature-pills">
                      <span className="feat-pill pill-nds-feat">마우스 터치</span>
                      <span className="feat-pill pill-nds-feat">화면 회전</span>
                      <span className="feat-pill pill-nds-feat">한글 메뉴</span>
                    </div>

                    <div className={`gba-patch-strip ${rom.patchName ? 'has-patch' : ''}`}>
                      {rom.patchName ? (
                        <>
                          <span className="gba-patch-text" title={rom.patchName}>
                            <Languages size={12} /> 패치: <b>{rom.patchName}</b>
                          </span>
                          <button
                            type="button"
                            className="gba-patch-btn is-remove"
                            disabled={ndsBusy}
                            onClick={() => onRemoveNdsPatch(rom.id)}
                            title="적용된 패치를 해제하고 원본 롬으로 복구"
                          >
                            <RotateCcw size={11} /> 해제
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="gba-patch-text">
                            <Languages size={12} /> 한글 패치 미적용
                          </span>
                          <button
                            type="button"
                            className="gba-patch-btn"
                            disabled={ndsBusy}
                            onClick={() => {
                              setNdsPatchTargetRomId(rom.id);
                              ndsPatchInputRef.current?.click();
                            }}
                            title=".ips / .bps / .ups 한글 패치 파일 선택"
                          >
                            패치 적용
                          </button>
                        </>
                      )}
                    </div>

                    <div className="game-save-strip has-save">
                      <span className="save-strip-text">
                        <HardDrive size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
                        내 브라우저 보관 중 ({formatRomSize(rom.size)})
                      </span>
                      <button
                        type="button"
                        className="save-del-btn"
                        onClick={() => onDeleteNdsRom(rom.id)}
                        title="이 NDS 롬을 브라우저 보관함에서 삭제"
                      >
                        <Trash2 size={12} /> 삭제
                      </button>
                    </div>
                  </div>

                  <div className="game-card-footer">
                    <button
                      type="button"
                      className="btn-fun btn-teal game-launch-btn"
                      onClick={() => onLaunchNdsRom(rom.id)}
                    >
                      <Play size={15} /> 실행하기
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export default HomePortal;
