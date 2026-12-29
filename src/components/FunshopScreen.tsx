import React, { useState } from 'react';
import { Check, Home, Play, ShoppingCart } from 'lucide-react';
import { HELPER_OPTIONS, SHOP_STOCKS } from '../game/config';
import { sound } from '../game/sound';
import { HelperTier, PersistentProgress, StockKey } from '../game/types';

interface FunshopScreenProps {
  progress: PersistentProgress;
  onBuyCart: (cart: Record<StockKey, number>, totalCost: number) => void;
  onSetHelper: (role: 'butter' | 'sweet', tier: HelperTier) => void;
  onToggleGuideZones: (show: boolean) => void;
  onStartDay: () => void;
  onBackToTitle: () => void;
}

const EMPTY_CART: Record<StockKey, number> = {
  butter: 0,
  sweet: 0,
  boxL: 0,
  boxM: 0,
  boxS: 0,
};

export const FunshopScreen: React.FC<FunshopScreenProps> = ({
  progress,
  onBuyCart,
  onSetHelper,
  onToggleGuideZones,
  onStartDay,
  onBackToTitle,
}) => {
  const [cart, setCart] = useState<Record<StockKey, number>>({ ...EMPTY_CART });

  const cartCost = SHOP_STOCKS.reduce((sum, item) => sum + cart[item.key] * item.unitPrice, 0);
  const butterCost = HELPER_OPTIONS.butter[progress.butterHelperNext].dailyCost;
  const sweetCost = HELPER_OPTIONS.sweet[progress.sweetHelperNext].dailyCost;
  const helperCost = butterCost + sweetCost;
  const canAffordCart = progress.totalFun >= cartCost;

  const adjustCart = (key: StockKey, delta: number) => {
    setCart((prev) => ({ ...prev, [key]: Math.max(0, prev[key] + delta) }));
  };

  const handleCheckout = () => {
    if (cartCost <= 0 || !canAffordCart) {
      sound.playError();
      return;
    }
    sound.playBuy();
    onBuyCart(cart, cartCost);
    setCart({ ...EMPTY_CART });
  };

  const handleStart = () => {
    if (cartCost > 0 && canAffordCart) {
      onBuyCart(cart, cartCost);
      setCart({ ...EMPTY_CART });
    }
    onStartDay();
  };

  return (
    <div className="funitto-window">
      <div className="funitto-topbar">
        <div className="brand-emblem">☀️ FUNSHOP</div>
        <div className="top-stats-grid">
          <div className="stat-cell">
            <div className="stat-cell-label">아이디</div>
            <div className="stat-cell-value">{progress.playerName}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">진행일</div>
            <div className="stat-cell-value">{progress.day} 일차</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">레벨</div>
            <div className="stat-cell-value">{progress.level}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">전체 손님수</div>
            <div className="stat-cell-value">{progress.totalCustomers}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">전체 서비스만족</div>
            <div className="stat-cell-value">{progress.totalSatisfaction}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-cell-label">전체보유재산</div>
            <div className="stat-cell-value" style={{ color: '#dc2626' }}>
              {progress.totalFun.toLocaleString()} fun
            </div>
          </div>
        </div>
      </div>

      <div className="funitto-body">
        <div className="shop-columns">
          {/* Left: 재료 보유 및 구입 */}
          <div className="panel-box">
            <div className="panel-header green">
              <span>재료 보유 및 구입</span>
            </div>
            <div className="panel-content">
              <div style={{ background: '#f0fdf4', border: '1.5px solid #86efac', borderRadius: 10, padding: '7px 10px' }}>
                <div style={{ fontSize: 11, fontWeight: 900, color: '#166534', marginBottom: 4 }}>전일 판매 현황</div>
                <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center', fontSize: 13, fontWeight: 900 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <img src="./sprites/box_L.svg" alt="대" width={22} /> × {progress.lastDaySales.soldL}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <img src="./sprites/box_M.svg" alt="중" width={22} /> × {progress.lastDaySales.soldM}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <img src="./sprites/box_S.svg" alt="소" width={22} /> × {progress.lastDaySales.soldS}
                  </span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 900, color: '#0369a1', marginBottom: 5 }}>현재 재료 보유량</div>
                <div className="stock-grid-5">
                  {SHOP_STOCKS.map((item) => {
                    const owned = progress.inventory[item.key];
                    const buying = cart[item.key];
                    return (
                      <div key={item.key} className="stock-card" style={{ borderColor: item.color }}>
                        <img src={item.iconPath} alt={item.label} style={{ height: 34, width: 'auto' }} />
                        <span>{item.label}</span>
                        <span>보유: {owned}</span>
                        <span style={{ color: '#2563eb' }}>구입: +{buying}</span>
                        <span style={{ color: '#15803d', fontWeight: 900 }}>합계: {owned + buying}</span>
                      </div>
                    );
                  })}
                </div>
                <div style={{ marginTop: 6, fontSize: 11, fontWeight: 700, color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '4px 8px' }}>
                  ※ 버터와 달콤가루는 하루가 지나면 <b>30%씩 감소</b>됩니다. 필요한 만큼 구입해서 사용하세요.
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 900, color: '#be123c', marginBottom: 5 }}>재료 구입</div>
                <div className="stock-grid-5">
                  {SHOP_STOCKS.map((item) => (
                    <div key={item.key} className="stock-card" style={{ background: '#fff7ed' }}>
                      <img src={item.iconPath} alt={item.label} style={{ height: 30, width: 'auto' }} />
                      <span>{item.label}</span>
                      <span style={{ color: '#b45309' }}>{item.unitPrice} fun</span>
                      <div style={{ display: 'flex', gap: 3 }}>
                        <button
                          className="btn-fun btn-white"
                          style={{ padding: '2px 7px', fontSize: 11, boxShadow: '0 2px 0 #0f172a' }}
                          onClick={() => adjustCart(item.key, -item.packStep)}
                          disabled={cart[item.key] <= 0}
                        >
                          -
                        </button>
                        <button
                          className="btn-fun btn-gold"
                          style={{ padding: '2px 7px', fontSize: 11, boxShadow: '0 2px 0 #0f172a' }}
                          onClick={() => adjustCart(item.key, item.packStep)}
                        >
                          +10
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTop: '2px dashed #e2e8f0' }}>
                <div style={{ fontSize: 13, fontWeight: 900 }}>
                  재료비 합계:{' '}
                  <span style={{ color: canAffordCart ? '#2563eb' : '#dc2626', fontSize: 16 }}>
                    {cartCost.toLocaleString()} fun
                  </span>
                </div>
                <button
                  className="btn-fun btn-pink"
                  style={{ padding: '7px 16px', fontSize: 14 }}
                  disabled={cartCost <= 0 || !canAffordCart}
                  onClick={handleCheckout}
                >
                  <ShoppingCart size={15} /> 구입하기
                </button>
              </div>
            </div>
          </div>

          {/* Right: 도우미 구인 */}
          <div className="panel-box">
            <div className="panel-header pink">
              <span>도우미 구인</span>
            </div>
            <div className="panel-content">
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 900, color: '#b45309', marginBottom: 6 }}>버터 바르기 도우미</div>
                <div className="helper-choice-grid">
                  {(['none', 'junior', 'senior'] as HelperTier[]).map((tier) => {
                    const opt = HELPER_OPTIONS.butter[tier];
                    const selected = progress.butterHelperNext === tier;
                    return (
                      <button
                        key={tier}
                        className={`helper-card ${selected ? 'selected' : ''}`}
                        onClick={() => {
                          sound.playDropCorn();
                          onSetHelper('butter', tier);
                        }}
                      >
                        <img src={opt.portrait} alt={opt.name} style={{ height: 52, width: 'auto' }} />
                        <span className="font-display" style={{ fontSize: 13 }}>{opt.badge}</span>
                        <span style={{ fontSize: 11, fontWeight: 900, color: '#b91c1c' }}>
                          {opt.dailyCost === 0 ? '0 fun' : `${opt.dailyCost.toLocaleString()} fun`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 900, color: '#be185d', marginBottom: 6 }}>달콤가루 뿌리기 도우미</div>
                <div className="helper-choice-grid">
                  {(['none', 'junior', 'senior'] as HelperTier[]).map((tier) => {
                    const opt = HELPER_OPTIONS.sweet[tier];
                    const selected = progress.sweetHelperNext === tier;
                    return (
                      <button
                        key={tier}
                        className={`helper-card ${selected ? 'selected' : ''}`}
                        onClick={() => {
                          sound.playDropCorn();
                          onSetHelper('sweet', tier);
                        }}
                      >
                        <img src={opt.portrait} alt={opt.name} style={{ height: 52, width: 'auto' }} />
                        <span className="font-display" style={{ fontSize: 13 }}>{opt.badge}</span>
                        <span style={{ fontSize: 11, fontWeight: 900, color: '#b91c1c' }}>
                          {opt.dailyCost === 0 ? '0 fun' : `${opt.dailyCost.toLocaleString()} fun`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ background: '#f8fafc', border: '1.5px solid #cbd5e1', borderRadius: 10, padding: '8px 10px', fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4, marginTop: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                  <span>지출할 도우미 고용비</span>
                  <span style={{ color: '#db2777' }}>{helperCost.toLocaleString()} fun</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                  <span>지출할 재료 + 합계</span>
                  <span>{(cartCost + helperCost).toLocaleString()} fun</span>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontWeight: 800, color: '#0369a1', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={progress.showGuideZones}
                    onChange={(e) => onToggleGuideZones(e.target.checked)}
                  />
                  <Check size={14} /> 정렬 위치표시
                </label>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn-fun btn-sky" style={{ flex: 1.5, padding: '11px 14px', fontSize: 18 }} onClick={handleStart}>
                  <Play size={18} fill="currentColor" /> 시작하기
                </button>
                <button className="btn-fun btn-white" style={{ flex: 0.7, padding: '11px 10px', fontSize: 14 }} onClick={onBackToTitle}>
                  <Home size={15} /> 게임종료
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
