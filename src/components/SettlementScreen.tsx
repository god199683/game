import React, { useState } from 'react';
import { ArrowRight, Home } from 'lucide-react';
import { BOX_INFO, HELPER_OPTIONS, KERNEL_UNIT_COST, SHOP_STOCK_MAP } from '../game/config';
import { DayReport, PersistentProgress } from '../game/types';

interface SettlementScreenProps {
  report: DayReport;
  progress: PersistentProgress;
  onContinueNextDay: () => void;
  onBackToTitle: () => void;
}

export const SettlementScreen: React.FC<SettlementScreenProps> = ({
  report,
  progress,
  onContinueNextDay,
  onBackToTitle,
}) => {
  const [showLevelUp, setShowLevelUp] = useState(report.leveledUp);
  const isProfit = report.netProfit >= 0;

  return (
    <div className="funitto-window">
      <div className="funitto-topbar">
        <div className="brand-emblem">📊 금일의 판매 결과 ({report.day}일차)</div>
        <div style={{ color: '#ffffff', fontWeight: 800, fontSize: 13 }}>
          {progress.playerName} · 레벨 {report.newLevel}
        </div>
      </div>

      <div className="funitto-body">
        <div className="settlement-grid">
          {/* Left: 금일 판매량 + 재료 사용비 + 도우미 고용비 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="panel-box">
              <div className="panel-header green">금일 판매량</div>
              <div className="panel-content" style={{ gap: 2 }}>
                <div className="acct-row">
                  <span>3인용 × {report.sales.soldL}</span>
                  <span>{(report.sales.soldL * BOX_INFO.L.sellPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>2인용 × {report.sales.soldM}</span>
                  <span>{(report.sales.soldM * BOX_INFO.M.sellPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>1인용 × {report.sales.soldS}</span>
                  <span>{(report.sales.soldS * BOX_INFO.S.sellPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-total" style={{ color: '#15803d' }}>
                  <span>판매 합계</span>
                  <span>{report.revenue.toLocaleString()} fun</span>
                </div>
              </div>
            </div>

            <div className="panel-box">
              <div className="panel-header blue">재료 사용비</div>
              <div className="panel-content" style={{ gap: 2 }}>
                <div className="acct-row">
                  <span>알갱이 × {report.usage.kernels}</span>
                  <span>{(report.usage.kernels * KERNEL_UNIT_COST).toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>허니버터 × {report.usage.butter}</span>
                  <span>{(report.usage.butter * SHOP_STOCK_MAP.butter.unitPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>달콤가루 × {report.usage.sweet}</span>
                  <span>{(report.usage.sweet * SHOP_STOCK_MAP.sweet.unitPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>박스(대) × {report.usage.boxL}</span>
                  <span>{(report.usage.boxL * SHOP_STOCK_MAP.boxL.unitPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>박스(중) × {report.usage.boxM}</span>
                  <span>{(report.usage.boxM * SHOP_STOCK_MAP.boxM.unitPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>박스(소) × {report.usage.boxS}</span>
                  <span>{(report.usage.boxS * SHOP_STOCK_MAP.boxS.unitPrice).toLocaleString()} fun</span>
                </div>
                <div className="acct-total" style={{ color: '#0369a1' }}>
                  <span>사용비 합계</span>
                  <span>{report.materialCost.toLocaleString()} fun</span>
                </div>
              </div>
            </div>

            <div className="panel-box">
              <div className="panel-header pink">도우미 고용비</div>
              <div className="panel-content" style={{ gap: 2 }}>
                <div className="acct-row">
                  <span>버터 도우미 ({HELPER_OPTIONS.butter[report.butterHelperTier].badge})</span>
                  <span>{report.butterHelperCost.toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>달콤가루 도우미 ({HELPER_OPTIONS.sweet[report.sweetHelperTier].badge})</span>
                  <span>{report.sweetHelperCost.toLocaleString()} fun</span>
                </div>
                <div className="acct-total" style={{ color: '#be185d' }}>
                  <span>고용비 합계</span>
                  <span>{report.helperCost.toLocaleString()} fun</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: 금일의 판매 결과 + 흑자/적자 도장 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="panel-box" style={{ flex: 1 }}>
              <div className="panel-header amber">금일의 판매 결과</div>
              <div className="panel-content" style={{ gap: 3 }}>
                <div className="acct-row">
                  <span>아이디 / 진행일</span>
                  <span>{progress.playerName} · {report.day} 일차</span>
                </div>
                <div className="acct-row">
                  <span>레벨</span>
                  <span style={{ color: '#2563eb', fontWeight: 900 }}>{report.newLevel}</span>
                </div>
                <div className="acct-row">
                  <span>전체 손님수 / 금일 손님수</span>
                  <span>{progress.totalCustomers} 명 ({report.customersServed} / {report.customersTotal} 명)</span>
                </div>
                <div className="acct-row">
                  <span>서비스만족 / 허니품질</span>
                  <span>{report.serviceSatisfaction} · <b style={{ color: '#15803d' }}>{report.honeyQualityPct}%</b></span>
                </div>
                <div className="acct-row">
                  <span>전체보유재산</span>
                  <span style={{ color: '#dc2626', fontWeight: 900 }}>{progress.totalFun.toLocaleString()} fun</span>
                </div>
                <div className="acct-row">
                  <span>버터재고 / 달콤가루재고 (30% 감소 후)</span>
                  <span>{report.endingInventory.butter} (-{report.spoiledButter}) / {report.endingInventory.sweet} (-{report.spoiledSweet})</span>
                </div>
                <div className="acct-row">
                  <span>박스 재고 (대 / 중 / 소)</span>
                  <span>{report.endingInventory.boxL} / {report.endingInventory.boxM} / {report.endingInventory.boxS}</span>
                </div>
                <div className="acct-row">
                  <span>버린허니 / 남은허니</span>
                  <span>{report.wastedHoney} 인분 / {report.remainingHoney} 인분</span>
                </div>
                <div className="acct-row">
                  <span>금일 매출</span>
                  <span style={{ color: '#b45309', fontWeight: 900 }}>{report.revenue.toLocaleString()} fun</span>
                </div>

                <div className="stamp-box">
                  <div className={`stamp-circle ${isProfit ? 'profit' : 'loss'}`}>
                    {isProfit ? '흑자' : '적자'}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#0369a1' }}>
                      순익 = 매출 - (재료사용비 + 도우미고용비)
                    </div>
                    <div className="font-display" style={{ fontSize: 23, color: isProfit ? '#1d4ed8' : '#dc2626', marginTop: 4 }}>
                      금일의 판매 순수익: {report.netProfit.toLocaleString()} fun
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn-fun btn-sky" style={{ flex: 1.5, padding: '12px 16px', fontSize: 18 }} onClick={onContinueNextDay}>
                계속하기 <ArrowRight size={18} />
              </button>
              <button className="btn-fun btn-white" style={{ flex: 0.7, padding: '12px 12px', fontSize: 15 }} onClick={onBackToTitle}>
                <Home size={16} /> 게임종료
              </button>
            </div>
          </div>
        </div>
      </div>

      {showLevelUp && (
        <div className="levelup-overlay" onClick={() => setShowLevelUp(false)}>
          <div className="levelup-card" onClick={(e) => e.stopPropagation()}>
            <div className="font-display" style={{ fontSize: 40, color: '#f59e0b', textShadow: '0 3px 0 #78350f', marginBottom: 8 }}>
              LEVEL UP!
            </div>
            <p style={{ fontSize: 16, fontWeight: 800, color: '#0f172a', margin: '0 0 18px', lineHeight: 1.6 }}>
              축하드립니다.
              <br />
              레벨이 <span style={{ color: '#dc2626', fontSize: 22 }}>{report.newLevel}</span>(으)로 상승 하였습니다.
            </p>
            <button className="btn-fun btn-gold" style={{ padding: '10px 28px', fontSize: 17 }} onClick={() => setShowLevelUp(false)}>
              확인
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
