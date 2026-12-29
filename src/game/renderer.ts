import { BOX_INFO } from './config';
import { BUTTER_ZONE, FuncornOriginalEngine, SWEET_ZONE } from './engine';
import { spriteBank } from './sprites';
import { BeltCorn } from './types';

export const CANVAS_WIDTH = 920;
export const CANVAS_HEIGHT = 460;

const BELT_LEFT = 110;
const BELT_RIGHT = 810;
const BELT_W = BELT_RIGHT - BELT_LEFT;
const BELT_Y = 212;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawImgAnchored(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cx: number,
  bottomY: number,
  targetH: number,
  flipX = false,
  tilt = 0
) {
  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const h = targetH;
  const w = h * aspect;
  ctx.save();
  ctx.translate(cx, bottomY);
  if (tilt !== 0) ctx.rotate(tilt);
  if (flipX) ctx.scale(-1, 1);
  ctx.drawImage(img, -w / 2, -h, w, h);
  ctx.restore();
}

function drawPopcornPuff(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color = '#fef08a') {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(-r * 0.42, -r * 0.15, r * 0.62, 0, Math.PI * 2);
  ctx.arc(r * 0.42, -r * 0.15, r * 0.6, 0, Math.PI * 2);
  ctx.arc(0, -r * 0.48, r * 0.62, 0, Math.PI * 2);
  ctx.arc(0, r * 0.25, r * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(-r * 0.15, -r * 0.28, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function renderFuncornFactory(ctx: CanvasRenderingContext2D, engine: FuncornOriginalEngine) {
  ctx.save();
  if (engine.shakeTimer > 0) {
    const m = engine.shakeTimer * 18;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }

  // 1. Illustrated HD Factory Room Background (Generated gouache/cel-shaded room!)
  const bg = spriteBank.get('factory_bg');
  if (bg) {
    ctx.drawImage(bg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else {
    ctx.fillStyle = '#fef9e7';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // 2. Hired Helpers Standing Behind the Yellow Conveyor Belt
  drawHelpersBehindBelt(ctx, engine);

  // 3. Long Yellow Ribbed Conveyor Belt (Running Left -> Right)
  drawConveyorBelt(ctx, engine);

  // 4. Optional Alignment Guide Zones ("정렬 위치표시")
  if (engine.showGuideZones) {
    drawGuideZones(ctx, engine);
  }

  // 5. Left Pink Feeder Machine & Green Honey-Butter Vat
  const feeder = spriteBank.get('machine_feeder');
  if (feeder) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(82, 298, 56, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    drawImgAnchored(ctx, feeder, 84, 304, 212);
  }

  // 6. Corn Kernels / Popcorns Rolling on Conveyor Belt
  for (const corn of engine.corns) {
    if (!corn.insideMachine) {
      drawBeltCorn(ctx, corn);
    }
  }

  // 7. Center Giant Sky-Blue Robot Popper Machine
  const popper = spriteBank.get('machine_popper');
  if (popper) {
    const scaleBounce = 1 + engine.machinePopFlash * 0.06;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(460, 272, 68, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    drawImgAnchored(ctx, popper, 460, 276, 206 * scaleBounce);
  }

  // 8. Far-Right Purple Collector Chute & Stored Popcorn Counter
  const collector = spriteBank.get('machine_collector');
  if (collector) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(846, 272, 46, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    drawImgAnchored(ctx, collector, 846, 276, 182);

    // Draw stacked popcorns inside glass window + badge
    const puffs = Math.min(engine.readyPopcorn, 6);
    for (let i = 0; i < puffs; i++) {
      drawPopcornPuff(ctx, 830 + (i % 3) * 14, 205 - Math.floor(i / 3) * 14, 7.5);
    }
    rr(ctx, 806, 240, 82, 24, 11);
    ctx.fillStyle = '#fef08a';
    ctx.fill();
    ctx.strokeStyle = '#581c87';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = '#422006';
    ctx.font = '900 12px "Jua", "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`보관 ${engine.readyPopcorn}인분`, 847, 256);
  }

  // 9. Walking Player Character (Protagonist Boy with Blue Scarf!)
  drawPlayerCharacter(ctx, engine);

  // 10. Bottom-Center Iconic Green FUNCORN Counter & Waiting Mascot Customers
  drawCounterAndCustomers(ctx, engine);

  // 11. Far-Right Crimson Wizard / Boss Event ("사장님이 나타나셨어! Enter Key를 눌러 작업장을 사수해!!")
  if (engine.boss.active) {
    drawBossIntruder(ctx, engine);
  }

  // 12. Particles
  for (const p of engine.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    if (p.shape === 'popcorn') {
      drawPopcornPuff(ctx, p.x, p.y, p.size * 0.85, p.color);
    } else if (p.shape === 'star') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const b = a + Math.PI / 5;
        ctx.lineTo(p.x + Math.cos(a) * p.size, p.y + Math.sin(a) * p.size);
        ctx.lineTo(p.x + Math.cos(b) * p.size * 0.45, p.y + Math.sin(b) * p.size * 0.45);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 13. Floating Feedback Texts
  for (const ft of engine.floatingTexts) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.5);
    ctx.font = `900 ${Math.round(20 * ft.scale)}px "Jua", "Noto Sans KR", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    if (ft.subText) {
      ctx.font = '800 12px "Noto Sans KR", sans-serif';
      ctx.lineWidth = 3.5;
      ctx.strokeText(ft.subText, ft.x, ft.y + 18);
      ctx.fillStyle = '#1e293b';
      ctx.fillText(ft.subText, ft.x, ft.y + 18);
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawHelpersBehindBelt(ctx: CanvasRenderingContext2D, engine: FuncornOriginalEngine) {
  // Butter Helper (Left behind belt)
  if (engine.butterHelper.tier !== 'none') {
    const img = spriteBank.get('char_butter_helper');
    const h = engine.butterHelper;
    const bob = h.sleeping ? Math.sin(engine.elapsed * 2) * 1.5 : Math.sin(engine.elapsed * 5) * 2.5 - h.actionFlash * 9;
    if (img) drawImgAnchored(ctx, img, 275, 224 + bob, 108);
    drawHelperBadge(ctx, 275, 106 + bob, h.sleeping, h.tier === 'senior' ? '🌟 고급 버터' : '⭐ 초급 버터');
  }

  // Sweet Powder Helper (Right behind belt — blonde star-pin girl!)
  if (engine.sweetHelper.tier !== 'none') {
    const img = spriteBank.get('char_sweet_helper');
    const h = engine.sweetHelper;
    const bob = h.sleeping ? Math.sin(engine.elapsed * 2) * 1.5 : Math.sin(engine.elapsed * 5 + 1.2) * 2.5 - h.actionFlash * 9;
    if (img) drawImgAnchored(ctx, img, 645, 224 + bob, 108);
    drawHelperBadge(ctx, 645, 106 + bob, h.sleeping, h.tier === 'senior' ? '🌟 고급 달콤' : '⭐ 초급 달콤');
  }
}

function drawHelperBadge(ctx: CanvasRenderingContext2D, cx: number, y: number, sleeping: boolean, text: string) {
  ctx.save();
  rr(ctx, cx - 54, y, 108, 22, 11);
  ctx.fillStyle = sleeping ? '#ef4444' : 'rgba(255,255,255,0.92)';
  ctx.fill();
  ctx.strokeStyle = sleeping ? '#7f1d1d' : '#0284c7';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = sleeping ? '#fef08a' : '#0f172a';
  ctx.font = '900 11px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(sleeping ? '💤 졸음! 클릭!' : text, cx, y + 15);
  ctx.restore();
}

function drawConveyorBelt(ctx: CanvasRenderingContext2D, engine: FuncornOriginalEngine) {
  const y = BELT_Y;
  const h = 34;

  // Metallic support legs
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.2;
  [185, 325, 595, 735].forEach((lx) => {
    rr(ctx, lx, y + h - 2, 14, 34, 4);
    ctx.fill();
    ctx.stroke();
  });

  // Main bright yellow conveyor belt
  rr(ctx, BELT_LEFT, y, BELT_W, h, 14);
  ctx.fillStyle = '#facc15';
  ctx.fill();
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.save();
  rr(ctx, BELT_LEFT + 4, y + 4, BELT_W - 8, h - 10, 10);
  ctx.clip();
  ctx.fillStyle = '#fde047';
  ctx.fillRect(BELT_LEFT, y + 4, BELT_W, h - 10);
  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 2.6;
  for (let x = BELT_LEFT - 32 + engine.beltOffset; x < BELT_RIGHT + 32; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x + 8, y + h - 6);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#d97706';
  ctx.fillRect(BELT_LEFT + 12, y + h - 8, BELT_W - 24, 5);
}

function drawGuideZones(ctx: CanvasRenderingContext2D, engine: FuncornOriginalEngine) {
  const bx1 = BELT_LEFT + BUTTER_ZONE.min * BELT_W;
  const bw = (BUTTER_ZONE.max - BUTTER_ZONE.min) * BELT_W;
  const sx1 = BELT_LEFT + SWEET_ZONE.min * BELT_W;
  const sw = (SWEET_ZONE.max - SWEET_ZONE.min) * BELT_W;

  const hasButter = engine.corns.some((c) => !c.hasButter && !c.popped && c.x >= BUTTER_ZONE.min && c.x <= BUTTER_ZONE.max);
  const hasSweet = engine.corns.some((c) => c.popped && c.sweetSprinkles === 0 && c.x >= SWEET_ZONE.min && c.x <= SWEET_ZONE.max);

  ctx.save();
  rr(ctx, bx1, BELT_Y - 10, bw, 54, 12);
  ctx.fillStyle = hasButter ? 'rgba(250, 204, 21, 0.28)' : 'rgba(250, 204, 21, 0.08)';
  ctx.fill();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = hasButter ? '#ca8a04' : 'rgba(202, 138, 4, 0.5)';
  ctx.lineWidth = hasButter ? 3 : 2;
  ctx.stroke();
  ctx.setLineDash([]);

  rr(ctx, sx1, BELT_Y - 10, sw, 54, 12);
  ctx.fillStyle = hasSweet ? 'rgba(244, 114, 182, 0.25)' : 'rgba(244, 114, 182, 0.08)';
  ctx.fill();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = hasSweet ? '#db2777' : 'rgba(219, 39, 119, 0.5)';
  ctx.lineWidth = hasSweet ? 3 : 2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawBeltCorn(ctx: CanvasRenderingContext2D, corn: BeltCorn) {
  const x = BELT_LEFT + corn.x * BELT_W;
  const y = BELT_Y + 7 - Math.abs(Math.sin(corn.bouncePhase)) * 2.5;
  ctx.save();
  if (!corn.popped) {
    ctx.fillStyle = corn.hasButter ? '#facc15' : '#fde68a';
    ctx.strokeStyle = corn.hasButter ? '#b45309' : '#92400e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(x, y, 13, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (corn.hasButter) {
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.ellipse(x - 2, y - 4, 7.5, 3.8, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    drawPopcornPuff(ctx, x, y - 4, 13.5, corn.hasButter ? '#fde047' : '#fffbeb');
    if (corn.sweetSprinkles > 0) {
      ctx.fillStyle = '#ec4899';
      [[-8, -10], [6, -12], [0, -2], [9, -3]].forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.arc(x + sx, y + sy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }
  ctx.restore();
}

function drawPlayerCharacter(ctx: CanvasRenderingContext2D, engine: FuncornOriginalEngine) {
  const bob = engine.playerMoving ? Math.abs(Math.sin(engine.playerWalkPhase)) * 5 : Math.sin(engine.elapsed * 3) * 1.2;
  const tilt = engine.playerMoving ? Math.sin(engine.playerWalkPhase) * 0.08 : 0;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(engine.playerX, engine.playerY + 4, 24, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  const img = spriteBank.get('char_player');
  if (img) {
    drawImgAnchored(ctx, img, engine.playerX, engine.playerY + 6 - bob, 104, engine.playerFacingLeft, tilt);
  }
  ctx.restore();
}

function drawCounterAndCustomers(ctx: CanvasRenderingContext2D, engine: FuncornOriginalEngine) {
  const counter = spriteBank.get('machine_counter');
  if (counter) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(460, 404, 224, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    drawImgAnchored(ctx, counter, 460, 408, 104);
  }

  for (const cust of engine.customers) {
    const cx = 295 + cust.slotIndex * 112;
    const info = BOX_INFO[cust.boxSize];
    const canServe = engine.readyPopcorn >= info.popcornCost && engine.inventory[info.boxStockKey] > 0;
    const pct = Math.max(0, cust.patience / cust.maxPatience);

    // Cute green/blue Funitto mascot customer standing in front of counter
    const mImg = spriteBank.get(cust.mascotType === 'green' ? 'cust_green' : 'cust_blue');
    const bob = Math.sin(engine.elapsed * 5 + cust.id) * 2;
    if (mImg) {
      drawImgAnchored(ctx, mImg, cx, 452 + bob, 68);
    }

    // Order speech bubble above slot
    const bx = cx - 48;
    const by = 294;
    ctx.save();
    rr(ctx, bx, by, 96, 54, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = canServe ? '#16a34a' : pct < 0.3 ? '#ef4444' : '#64748b';
    ctx.lineWidth = canServe ? 3.2 : 2.2;
    ctx.stroke();

    rr(ctx, bx + 8, by + 6, 80, 21, 7);
    ctx.fillStyle = info.color;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px "Jua", "Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${info.servingLabel} [${info.keyHint}]`, cx, by + 21);

    ctx.fillStyle = canServe ? '#15803d' : '#64748b';
    ctx.font = '800 10px "Noto Sans KR", sans-serif';
    ctx.fillText(canServe ? '클릭 / Space!' : `펀콘 ${info.popcornCost}인분`, cx, by + 38);

    rr(ctx, bx + 10, by + 44, 76, 6, 3);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    rr(ctx, bx + 10, by + 44, 76 * pct, 6, 3);
    ctx.fillStyle = pct > 0.5 ? '#22c55e' : pct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fill();
    ctx.restore();
  }
}

function drawBossIntruder(ctx: CanvasRenderingContext2D, engine: FuncornOriginalEngine) {
  const shake = Math.sin(engine.elapsed * 22) * 3;
  const img = spriteBank.get('char_boss');

  ctx.save();
  ctx.translate(shake, 0);
  if (img) {
    drawImgAnchored(ctx, img, 818, 450, 170);
  }

  // Exact original dramatic speech bubble!
  rr(ctx, 515, 224, 275, 68, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.fillStyle = '#dc2626';
  ctx.font = '900 12.5px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('사장님이 나타나셨어!', 652, 244);
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 11.5px "Noto Sans KR", sans-serif';
  ctx.fillText('Enter Key를 눌러 작업장을 사수해!!', 652, 261);

  const pct = engine.boss.clicksDone / engine.boss.clicksNeeded;
  rr(ctx, 540, 271, 225, 11, 5);
  ctx.fillStyle = '#fee2e2';
  ctx.fill();
  rr(ctx, 540, 271, 225 * pct, 11, 5);
  ctx.fillStyle = '#16a34a';
  ctx.fill();
  ctx.restore();
}
