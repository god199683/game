import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Play,
  RefreshCw,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import {
  FuncornSolRecord,
  SPECIAL_SHOP_ITEMS,
  SpecialShopItem,
  numField,
  purchaseSpecialItem,
  readFuncornSol,
} from '../lib/sol';

interface SpecialShopProps {
  onGoToGame: () => void;
}

const CATEGORY_LABEL: Record<SpecialShopItem['category'], string> = {
  counter: '카운터',
  machine: '기계 업그레이드',
  magic: '특수',
};

export const SpecialShop: React.FC<SpecialShopProps> = ({ onGoToGame }) => {
  const [solRecord, setSolRecord] = useState<FuncornSolRecord | null>(() => readFuncornSol());
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | SpecialShopItem['category']>('all');

  const refreshSave = () => {
    setSolRecord(readFuncornSol());
  };

  useEffect(() => {
    refreshSave();
  }, []);

  const hasValidSave = solRecord?.data?.valid === true;
  const data = solRecord?.data;
  const money = numField(data, 'total_GameMoney', 0);
  const level = numField(data, 'total_Level', 1);
  const workday = numField(data, 'total_Workday', 0);
  const visitor = numField(data, 'total_Visitor', 0);
  const satisfaction = numField(data, 'total_Satisfaction', 0);

  const handleBuy = (item: SpecialShopItem) => {
    const res = purchaseSpecialItem(item);
    setToast({ ok: res.ok, text: res.message });
    if (res.ok) {
      setSolRecord(readFuncornSol());
    }
  };

  const filteredItems =
    categoryFilter === 'all'
      ? SPECIAL_SHOP_ITEMS
      : SPECIAL_SHOP_ITEMS.filter((i) => i.category === categoryFilter);

  return (
    <div className="shop-shell">
      {/* Player Save Status Banner */}
      <div className="shop-profile-card">
        <div className="shop-profile-head">
          <div className="shop-title-group">
            <span className="shop-badge-icon">
              <ShoppingBag size={20} />
            </span>
            <div>
              <h2 className="shop-heading">펀콘 공장 특수 아이템 상점</h2>
              <p className="shop-sub">
                모든 특수 아이템 가격이 <b>1/10 (0 하나 할인)</b>으로 조정되어 게임 내 <b>fun</b>으로 바로 구매할 수 있습니다.
              </p>
            </div>
          </div>

          <div className="shop-profile-actions">
            <button type="button" className="btn-fun btn-white shop-mini-btn" onClick={refreshSave}>
              <RefreshCw size={14} /> 세이브 새로고침
            </button>
            <button type="button" className="btn-fun btn-gold shop-mini-btn" onClick={onGoToGame}>
              <Play size={14} /> 본게임으로 이동
            </button>
          </div>
        </div>

        {hasValidSave ? (
          <div className="shop-stats-strip">
            <div className="stat-chip stat-chip-money">
              <Coins size={16} />
              <span className="stat-label">보유 재산</span>
              <strong className="stat-val">{money.toLocaleString()} fun</strong>
            </div>
            <div className="stat-chip">
              <span className="stat-label">레벨</span>
              <strong className="stat-val">Lv.{level}</strong>
            </div>
            <div className="stat-chip">
              <span className="stat-label">운영일</span>
              <strong className="stat-val">{workday.toLocaleString()}일째</strong>
            </div>
            <div className="stat-chip">
              <span className="stat-label">누적 손님</span>
              <strong className="stat-val">{visitor.toLocaleString()}명</strong>
            </div>
            <div className="stat-chip">
              <span className="stat-label">서비스 만족</span>
              <strong className="stat-val">{satisfaction.toLocaleString()}</strong>
            </div>
          </div>
        ) : (
          <div className="shop-empty-save">
            <AlertCircle size={18} />
            <span>
              아직 본게임 세이브 데이터가 없습니다. <b>본게임 (저장가능 v1.1)</b>에서 1일차를 마쳐 <b>fun</b>을 모으면 특수 아이템을 바로 구매할 수 있습니다.
            </span>
          </div>
        )}
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div className={`shop-toast ${toast.ok ? 'ok' : 'err'}`}>
          {toast.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Special Items Section */}
      <section className="items-section">
        <div className="section-header-row">
          <div className="section-title">
            <Sparkles size={18} />
            <span>특수 업그레이드 아이템 (10종 · fun 결제)</span>
          </div>
          <div className="category-tabs">
            {(
              [
                ['all', '전체 (10)'],
                ['machine', '기계 업그레이드'],
                ['counter', '카운터'],
                ['magic', '특수'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`cat-tab ${categoryFilter === key ? 'active' : ''}`}
                onClick={() => setCategoryFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="shop-items-grid">
          {filteredItems.map((item) => {
            const ownedUses = hasValidSave ? numField(data, item.solKey, 0) : 0;
            const prereqUses =
              item.requires && hasValidSave ? numField(data, item.requires.solKey, 0) : Infinity;
            const prereqBlocked = Boolean(
              item.requires && hasValidSave && prereqUses < ownedUses + item.usesPerBuy
            );
            const canAfford = hasValidSave && money >= item.price;
            const canBuy = hasValidSave && canAfford && !prereqBlocked;

            return (
              <article key={item.id} className={`item-card ${ownedUses > 0 ? 'owned' : ''}`}>
                <div className="item-card-top">
                  <span className={`item-cat-tag cat-${item.category}`}>
                    {CATEGORY_LABEL[item.category]}
                  </span>
                  <span className={`item-owned-badge ${ownedUses > 0 ? 'has-stock' : ''}`}>
                    {hasValidSave ? `보유 ${ownedUses}회` : '세이브 대기'}
                  </span>
                </div>

                <div className="item-art-stage">
                  <img src={item.icon} alt={item.name} className="item-art-img" />
                </div>

                <div className="item-body">
                  <div className="item-name-line">
                    <h3 className="item-name">{item.name}</h3>
                    <span className="item-uses-tag">+{item.usesPerBuy}회</span>
                  </div>
                  <p className="item-desc">{item.description}</p>
                  {item.requires && (
                    <div className="item-prereq-note">
                      선행 필요: <b>{item.requires.name}</b>
                    </div>
                  )}
                </div>

                <div className="item-footer">
                  <div className="item-price-block">
                    <span className="item-price-orig">
                      {item.originalPrice.toLocaleString()}
                    </span>
                    <strong className="item-price-now">
                      {item.price.toLocaleString()} <small>fun</small>
                    </strong>
                  </div>
                  <button
                    type="button"
                    className={`btn-fun ${canBuy ? 'btn-gold' : 'btn-white'} item-buy-btn`}
                    disabled={!hasValidSave}
                    onClick={() => handleBuy(item)}
                    title={
                      !hasValidSave
                        ? '본게임에서 먼저 1일차를 진행해 세이브를 만들어 주세요'
                        : prereqBlocked
                        ? item.requires?.message
                        : !canAfford
                        ? 'fun이 부족합니다'
                        : `${item.name} 구매`
                    }
                  >
                    {!hasValidSave
                      ? '세이브 필요'
                      : prereqBlocked
                      ? '선행 필요'
                      : !canAfford
                      ? '펀 부족'
                      : '구매하기'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default SpecialShop;
