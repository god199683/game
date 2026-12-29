import {
  BOX_INFO,
  HELPER_OPTIONS,
  KERNEL_UNIT_COST,
  SHOP_STOCK_MAP,
  calculateLevel,
  getDaySettings,
} from './config';
import { sound } from './sound';
import {
  BeltCorn,
  BossEventState,
  BoxSize,
  CounterCustomer,
  DayReport,
  DaySales,
  DayUsage,
  FloatingText,
  HelperRole,
  HelperRuntimeState,
  Inventory,
  LiveHudSnapshot,
  Particle,
  PersistentProgress,
} from './types';

export const BUTTER_ZONE = { min: 0.13, max: 0.37 };
export const MACHINE_ZONE = { min: 0.42, max: 0.58 };
export const SWEET_ZONE = { min: 0.63, max: 0.87 };

export interface EngineCallbacks {
  onHudUpdate: (snap: LiveHudSnapshot) => void;
  onDayFinish: (report: DayReport) => void;
}

export class FuncornOriginalEngine {
  public progress: PersistentProgress;
  public day: number;
  public level: number;
  public showGuideZones: boolean;

  // Player character walking around the factory floor (original arrow-key movement!)
  public playerX = 270;
  public playerY = 275;
  public playerFacingLeft = false;
  public playerWalkPhase = 0;
  public playerMoving = false;
  public moveTarget: { x: number; y: number } | null = null;
  public keys = new Set<string>();

  public butterHelper: HelperRuntimeState;
  public sweetHelper: HelperRuntimeState;

  public durationSec: number;
  public prepSec: number;
  public elapsed = 0;
  public beltOffset = 0;
  public beltSpeed: number;

  public inventory: Inventory;
  public corns: BeltCorn[] = [];
  public customers: CounterCustomer[] = [];
  public particles: Particle[] = [];
  public floatingTexts: FloatingText[] = [];

  public readyPopcorn = 2;
  public wastedHoney = 0;
  public qualitySamples: number[] = [100];

  public sales: DaySales = { soldL: 0, soldM: 0, soldS: 0 };
  public usage: DayUsage = { kernels: 0, butter: 0, sweet: 0, boxL: 0, boxM: 0, boxS: 0 };
  public dayRevenue = 0;
  public customersServed = 0;
  public customersTotal = 0;
  public serviceSatisfaction = 0;

  public butterFlash = 0;
  public sweetFlash = 0;
  public machinePopFlash = 0;
  public collectorFlash = 0;
  public shakeTimer = 0;

  public boss: BossEventState = {
    active: false,
    clicksNeeded: 5,
    clicksDone: 0,
    timeLeft: 0,
    maxTime: 9,
  };
  public bossDefeated = 0;
  private bossTriggerTimes: number[] = [];

  public paused = false;
  public finished = false;
  public tipMessage: string | null = null;
  public nearbyActionLabel: string | null = null;
  private tipTimer = 0;

  private cornAutoTimer = 1.0;
  private cornAutoInterval: number;
  private customerSpawnTimer = 1.6;
  private customerSpawnMin: number;
  private customerSpawnMax: number;
  private customerPatience: number;
  private prepEndedAnnounced = false;
  private hudThrottle = 0;
  private seq = 1;
  private callbacks: EngineCallbacks;

  constructor(progress: PersistentProgress, callbacks: EngineCallbacks) {
    this.progress = progress;
    this.day = progress.day;
    this.level = progress.level;
    this.showGuideZones = progress.showGuideZones;
    this.inventory = { ...progress.inventory };
    this.callbacks = callbacks;

    this.butterHelper = {
      tier: progress.butterHelperNext,
      sleeping: false,
      sleepTimer: 12 + Math.random() * 10,
      cooldown: 0.6,
      actionFlash: 0,
    };
    this.sweetHelper = {
      tier: progress.sweetHelperNext,
      sleeping: false,
      sleepTimer: 15 + Math.random() * 10,
      cooldown: 0.6,
      actionFlash: 0,
    };

    const settings = getDaySettings(this.day, this.level);
    this.durationSec = settings.durationSec;
    this.prepSec = settings.prepSec;
    this.beltSpeed = settings.beltSpeed;
    this.cornAutoInterval = settings.cornAutoInterval;
    this.customerSpawnMin = settings.customerSpawnMin;
    this.customerSpawnMax = settings.customerSpawnMax;
    this.customerPatience = settings.customerPatience;

    if (settings.maxBossEvents >= 1) this.bossTriggerTimes.push(28 + Math.random() * 14);
    if (settings.maxBossEvents >= 2) this.bossTriggerTimes.push(55 + Math.random() * 12);

    this.setTip('🌅 08:00 준비시간! 방향키로 이동해 Space(또는 클릭)로 허니버터·달콤가루 펀콘을 미리 준비하세요!');
    this.spawnCorn();
    this.emitHud();
  }

  public setTip(msg: string) {
    this.tipMessage = msg;
    this.tipTimer = 2.8;
  }

  public togglePause() {
    if (this.finished) return;
    this.paused = !this.paused;
    this.emitHud();
  }

  // Context-sensitive Spacebar action based on where the player character is standing!
  public triggerSpaceAction() {
    if (this.paused || this.finished) return;

    // 1. Wake nearby sleeping helper
    if (this.butterHelper.sleeping && Math.abs(this.playerX - 275) < 95 && this.playerY < 300) {
      this.wakeHelper('butter');
      return;
    }
    if (this.sweetHelper.sleeping && Math.abs(this.playerX - 645) < 95 && this.playerY < 300) {
      this.wakeHelper('sweet');
      return;
    }

    // 2. Near left feeder machine -> pour corn!
    if (this.playerX < 185 && this.playerY < 325) {
      this.spawnCorn(true);
      return;
    }

    // 3. Near bottom FUNCOON counter -> serve closest waiting customer!
    if (this.playerY >= 295 && this.playerX >= 210 && this.playerX <= 710) {
      const closest = this.customers
        .map((c) => ({ c, dist: Math.abs(295 + c.slotIndex * 112 - this.playerX) }))
        .sort((a, b) => a.dist - b.dist)[0];
      if (closest) {
        this.serveBoxSize(closest.c.boxSize, closest.c.id);
        return;
      }
    }

    // 4. Near butter zone (left half of belt)
    if (this.playerX >= 175 && this.playerX <= 435 && this.playerY < 305) {
      this.applyButter(true);
      return;
    }

    // 5. Near sweet zone (right half of belt)
    if (this.playerX >= 490 && this.playerX <= 800 && this.playerY < 305) {
      this.applySweet(true);
      return;
    }

    // Fallback: apply whichever belt zone has ready corn
    if (this.applyButter(false)) return;
    if (this.applySweet(false)) return;
    this.spawnCorn(true);
  }

  public wakeHelper(role?: HelperRole): boolean {
    let woke = false;
    if ((!role || role === 'butter') && this.butterHelper.sleeping) {
      this.butterHelper.sleeping = false;
      this.butterHelper.sleepTimer = 14 + Math.random() * 12;
      woke = true;
      this.addFloatingText(275, 118, '😳 앗! 죄송해요!', '버터 도우미 기상!', '#2563eb', 0.95);
    }
    if ((!role || role === 'sweet') && this.sweetHelper.sleeping) {
      this.sweetHelper.sleeping = false;
      this.sweetHelper.sleepTimer = 14 + Math.random() * 12;
      woke = true;
      this.addFloatingText(645, 118, '😳 깨어났어요!', '달콤 도우미 기상!', '#db2777', 0.95);
    }
    if (woke) {
      sound.playPop();
      this.emitHud();
    }
    return woke;
  }

  public spawnCorn(isManual = false): boolean {
    if (this.paused || this.finished) return false;
    if (this.corns.some((c) => c.x < 0.09)) return false;

    this.usage.kernels += 1;
    this.corns.push({
      id: this.seq++,
      x: 0.04,
      hasButter: false,
      popped: false,
      sweetSprinkles: 0,
      quality: 45,
      bouncePhase: Math.random() * 6,
      insideMachine: false,
    });
    if (isManual) sound.playDropCorn();
    this.spawnParticles(120, 195, 5, '#fde047', 'circle');
    return true;
  }

  public applyButter(isManual = true): boolean {
    if (this.paused || this.finished) return false;
    const target = this.corns
      .filter((c) => !c.hasButter && !c.popped && c.x >= BUTTER_ZONE.min && c.x <= BUTTER_ZONE.max)
      .sort((a, b) => Math.abs(a.x - 0.25) - Math.abs(b.x - 0.25))[0];

    if (!target) {
      if (isManual) {
        sound.playError();
        this.setTip('알갱이가 버터 구간(왼쪽 노란 벨트)에 들어왔을 때 바르세요!');
      }
      return false;
    }

    if (this.inventory.butter <= 0) {
      if (isManual) {
        sound.playError();
        this.setTip('허니버터가 다 떨어졌어요! 다음 날 FUNSHOP에서 구입하세요.');
      }
      return false;
    }

    this.inventory.butter -= 1;
    this.usage.butter += 1;
    target.hasButter = true;
    target.quality = 75;
    this.butterFlash = 1;
    this.butterHelper.actionFlash = 1;

    sound.playButter();
    const px = 110 + target.x * 700;
    this.spawnParticles(px, 212, 11, '#facc15', 'sparkle');
    if (isManual) this.addFloatingText(px, 180, '🧈 허니버터!', undefined, '#ca8a04', 0.9);
    this.emitHud();
    return true;
  }

  public applySweet(isManual = true): boolean {
    if (this.paused || this.finished) return false;
    const target = this.corns
      .filter((c) => c.popped && c.sweetSprinkles === 0 && c.x >= SWEET_ZONE.min && c.x <= SWEET_ZONE.max)
      .sort((a, b) => Math.abs(a.x - 0.75) - Math.abs(b.x - 0.75))[0];

    if (!target) {
      if (isManual) {
        sound.playError();
        this.setTip('튀겨진 펀콘이 달콤가루 구간(오른쪽 노란 벨트)에 왔을 때 뿌리세요!');
      }
      return false;
    }

    if (this.inventory.sweet <= 0) {
      if (isManual) {
        sound.playError();
        this.setTip('달콤가루가 다 떨어졌어요! 다음 날 FUNSHOP에서 구입하세요.');
      }
      return false;
    }

    this.inventory.sweet -= 1;
    this.usage.sweet += 1;
    target.sweetSprinkles = 1;
    target.quality = target.hasButter ? 100 : 75;
    this.sweetFlash = 1;
    this.sweetHelper.actionFlash = 1;

    sound.playSweet();
    const px = 110 + target.x * 700;
    this.spawnParticles(px, 212, 13, '#f472b6', 'star');
    if (isManual) this.addFloatingText(px, 180, '✨ 달콤가루!', undefined, '#db2777', 0.9);
    this.emitHud();
    return true;
  }

  public serveBoxSize(size: BoxSize, specificCustomerId?: number): boolean {
    if (this.paused || this.finished) return false;
    const customer =
      specificCustomerId !== undefined
        ? this.customers.find((c) => c.id === specificCustomerId)
        : this.customers
            .filter((c) => c.boxSize === size)
            .sort((a, b) => a.patience / a.maxPatience - b.patience / b.maxPatience)[0];

    if (!customer) {
      sound.playError();
      this.setTip(`${BOX_INFO[size].servingLabel}을 주문한 손님이 없어요!`);
      return false;
    }

    const info = BOX_INFO[customer.boxSize];
    if (this.readyPopcorn < info.popcornCost) {
      sound.playError();
      this.setTip(`완성된 펀콘이 ${info.popcornCost}인분 필요해요! (보관 ${this.readyPopcorn}인분)`);
      return false;
    }
    if (this.inventory[info.boxStockKey] <= 0) {
      sound.playError();
      this.setTip(`${info.label} 재고가 없어요!`);
      return false;
    }

    this.readyPopcorn -= info.popcornCost;
    this.inventory[info.boxStockKey] -= 1;
    if (customer.boxSize === 'L') {
      this.sales.soldL += 1;
      this.usage.boxL += 1;
    } else if (customer.boxSize === 'M') {
      this.sales.soldM += 1;
      this.usage.boxM += 1;
    } else {
      this.sales.soldS += 1;
      this.usage.boxS += 1;
    }

    const earned = info.sellPrice;
    this.dayRevenue += earned;
    this.customersServed += 1;
    this.serviceSatisfaction += customer.patience / customer.maxPatience > 0.5 ? 5 : 2;

    const cx = 295 + customer.slotIndex * 112;
    this.customers = this.customers.filter((c) => c.id !== customer.id);
    sound.playServe();
    this.spawnParticles(cx, 365, 14, '#22c55e', 'star');
    this.addFloatingText(cx, 330, `+${earned.toLocaleString()} fun`, `${info.servingLabel} 판매!`, '#15803d', 1.05);
    this.emitHud();
    return true;
  }

  public hitBossEvent(): boolean {
    if (this.paused || this.finished || !this.boss.active) return false;
    this.boss.clicksDone += 1;
    this.shakeTimer = 0.1;
    sound.playPop();
    this.spawnParticles(795, 340, 12, '#f97316', 'star');

    if (this.boss.clicksDone >= this.boss.clicksNeeded) {
      this.boss.active = false;
      this.bossDefeated += 1;
      this.dayRevenue += 10000;
      this.serviceSatisfaction += 10;
      sound.playBossWin();
      this.addFloatingText(730, 290, '✨ 작업장 사수 완료!', '+10,000 fun 보너스!', '#2563eb', 1.15);
      this.setTip('사장님 점검을 무사히 넘기고 10,000 fun 보너스를 받았어요!');
    }
    this.emitHud();
    return true;
  }

  public handleCanvasClick(x: number, y: number) {
    if (this.paused || this.finished) return;

    // 1. Boss click
    if (this.boss.active && x >= 650 && y >= 220) {
      this.hitBossEvent();
      return;
    }
    // 2. Wake sleeping helpers
    if (this.butterHelper.sleeping && Math.abs(x - 275) < 55 && Math.abs(y - 165) < 60) {
      this.wakeHelper('butter');
      return;
    }
    if (this.sweetHelper.sleeping && Math.abs(x - 645) < 55 && Math.abs(y - 165) < 60) {
      this.wakeHelper('sweet');
      return;
    }
    // 3. Left corn feeder machine
    if (x <= 155 && y >= 110 && y <= 310) {
      this.moveTarget = { x: 165, y: 270 };
      this.spawnCorn(true);
      return;
    }
    // 4. Butter zone
    if (x >= 180 && x <= 395 && y >= 165 && y <= 275) {
      this.moveTarget = { x: 275, y: 272 };
      this.applyButter(true);
      return;
    }
    // 5. Sweet powder zone
    if (x >= 525 && x <= 775 && y >= 165 && y <= 275) {
      this.moveTarget = { x: 645, y: 272 };
      this.applySweet(true);
      return;
    }
    // 6. Customer at bottom FUNCOON counter
    if (y >= 295 && x >= 230 && x <= 700) {
      for (const cust of this.customers) {
        const cx = 295 + cust.slotIndex * 112;
        if (Math.abs(x - cx) <= 52) {
          this.moveTarget = { x: cx, y: 315 };
          this.serveBoxSize(cust.boxSize, cust.id);
          return;
        }
      }
    }
    // 7. Walk player smoothly to clicked floor coordinate!
    this.moveTarget = {
      x: Math.max(150, Math.min(770, x)),
      y: Math.max(255, Math.min(345, y)),
    };
  }

  public endDayEarly() {
    if (!this.finished) this.completeDay();
  }

  public getAverageQuality(): number {
    if (this.qualitySamples.length === 0) return 100;
    return Math.round(this.qualitySamples.reduce((a, b) => a + b, 0) / this.qualitySamples.length);
  }

  public update(dt: number) {
    if (this.paused || this.finished) return;
    const cdt = Math.min(dt, 0.08);
    this.elapsed += cdt;
    this.beltOffset = (this.beltOffset + cdt * this.beltSpeed * 700) % 32;

    if (this.butterFlash > 0) this.butterFlash = Math.max(0, this.butterFlash - cdt * 3.5);
    if (this.sweetFlash > 0) this.sweetFlash = Math.max(0, this.sweetFlash - cdt * 3.5);
    if (this.butterHelper.actionFlash > 0) this.butterHelper.actionFlash = Math.max(0, this.butterHelper.actionFlash - cdt * 3.5);
    if (this.sweetHelper.actionFlash > 0) this.sweetHelper.actionFlash = Math.max(0, this.sweetHelper.actionFlash - cdt * 3.5);
    if (this.machinePopFlash > 0) this.machinePopFlash = Math.max(0, this.machinePopFlash - cdt * 3.5);
    if (this.collectorFlash > 0) this.collectorFlash = Math.max(0, this.collectorFlash - cdt * 3.5);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - cdt);
    if (this.tipTimer > 0) {
      this.tipTimer -= cdt;
      if (this.tipTimer <= 0) this.tipMessage = null;
    }

    this.updatePlayerMovement(cdt);
    this.updateNearbyLabel();

    const isPrep = this.elapsed < this.prepSec;
    if (!isPrep && !this.prepEndedAnnounced) {
      this.prepEndedAnnounced = true;
      sound.playBuy();
      this.addFloatingText(460, 125, '🔔 09:00 영업 개시!', '손님들이 들어옵니다!', '#0284c7', 1.2);
      this.spawnCustomer();
    }

    // Gentle auto corn feed so belt keeps moving
    this.cornAutoTimer -= cdt;
    if (this.cornAutoTimer <= 0) {
      this.spawnCorn(false);
      this.cornAutoTimer = this.cornAutoInterval;
    }

    // Move corn along conveyor belt
    for (let i = this.corns.length - 1; i >= 0; i--) {
      const c = this.corns[i];
      c.x += this.beltSpeed * cdt;
      c.bouncePhase += cdt * 9;

      if (!c.popped && c.x >= 0.49) {
        c.popped = true;
        this.machinePopFlash = 1;
        sound.playPop();
        this.spawnParticles(460, 145, 10, '#fef08a', 'popcorn');
      }
      c.insideMachine = c.x >= MACHINE_ZONE.min && c.x <= MACHINE_ZONE.max;

      if (c.x >= 0.96) {
        this.corns.splice(i, 1);
        this.collectorFlash = 1;
        if (!c.hasButter && c.sweetSprinkles === 0) {
          this.wastedHoney += 1;
          this.qualitySamples.push(35);
          this.addFloatingText(835, 175, '버린허니!', '버터·달콤 누락', '#ef4444', 0.85);
        } else {
          this.readyPopcorn += 1;
          this.qualitySamples.push(c.hasButter && c.sweetSprinkles > 0 ? 100 : 75);
          this.spawnParticles(838, 200, 9, '#fde047', 'popcorn');
        }
      }
    }

    this.updateHelpers(cdt);

    if (!isPrep) {
      this.customerSpawnTimer -= cdt;
      if (this.customerSpawnTimer <= 0) {
        if (this.customers.length < 4) this.spawnCustomer();
        this.customerSpawnTimer =
          this.customerSpawnMin + Math.random() * (this.customerSpawnMax - this.customerSpawnMin);
      }
    }

    for (let i = this.customers.length - 1; i >= 0; i--) {
      const cust = this.customers[i];
      cust.patience -= cdt;
      if (cust.patience <= 0) {
        const cx = 295 + cust.slotIndex * 112;
        this.customers.splice(i, 1);
        this.serviceSatisfaction -= 5;
        sound.playError();
        this.addFloatingText(cx, 330, '💢 손님 퇴장!', '서비스만족 -5', '#ef4444', 0.95);
      }
    }

    // Scheduled Boss Event
    if (!this.boss.active && this.bossTriggerTimes.length > 0 && this.elapsed >= this.bossTriggerTimes[0]) {
      this.bossTriggerTimes.shift();
      this.boss = { active: true, clicksNeeded: 5, clicksDone: 0, timeLeft: 9, maxTime: 9 };
      sound.playBossAlert();
      this.setTip('🚨 사장님이 나타나셨어! Enter Key를 연타해 작업장을 사수해!!');
      this.emitHud();
    }
    if (this.boss.active) {
      this.boss.timeLeft -= cdt;
      if (this.boss.timeLeft <= 0) {
        this.boss.active = false;
        this.serviceSatisfaction -= 10;
        this.readyPopcorn = Math.max(0, this.readyPopcorn - 2);
        this.shakeTimer = 0.3;
        sound.playError();
        this.addFloatingText(750, 290, '💥 사수 실패!', '만족도 -10', '#ef4444', 1.05);
      }
    }

    // Particles & Floating Texts
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= cdt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * cdt;
      p.y += p.vy * cdt;
      p.vy += 240 * cdt;
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= cdt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * cdt;
    }

    if (this.elapsed >= this.durationSec) {
      this.completeDay();
      return;
    }

    this.hudThrottle += cdt;
    if (this.hudThrottle >= 0.08) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private updatePlayerMovement(dt: number) {
    let vx = 0;
    let vy = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a') && false) vx -= 1; // keep A for butter!
    if (this.keys.has('arrowleft')) vx -= 1;
    if (this.keys.has('arrowright')) vx += 1;
    if (this.keys.has('arrowup')) vy -= 1;
    if (this.keys.has('arrowdown')) vy += 1;

    if (vx !== 0 || vy !== 0) {
      this.moveTarget = null;
      const len = Math.hypot(vx, vy);
      vx /= len;
      vy /= len;
    } else if (this.moveTarget) {
      const dx = this.moveTarget.x - this.playerX;
      const dy = this.moveTarget.y - this.playerY;
      const dist = Math.hypot(dx, dy);
      if (dist < 6) {
        this.moveTarget = null;
      } else {
        vx = dx / dist;
        vy = dy / dist;
      }
    }

    if (vx !== 0 || vy !== 0) {
      this.playerMoving = true;
      if (vx < -0.1) this.playerFacingLeft = true;
      else if (vx > 0.1) this.playerFacingLeft = false;
      const spd = 250;
      this.playerX = Math.max(145, Math.min(770, this.playerX + vx * spd * dt));
      this.playerY = Math.max(255, Math.min(345, this.playerY + vy * spd * dt));
      this.playerWalkPhase += dt * 13;
    } else {
      this.playerMoving = false;
    }
  }

  private updateNearbyLabel() {
    if (this.boss.active) {
      this.nearbyActionLabel = '🚨 Enter 키 연타로 작업장을 사수하세요!';
      return;
    }
    if (this.butterHelper.sleeping && Math.abs(this.playerX - 275) < 95) {
      this.nearbyActionLabel = '💤 버터 도우미 깨우기 [Space / Tab]';
      return;
    }
    if (this.sweetHelper.sleeping && Math.abs(this.playerX - 645) < 95) {
      this.nearbyActionLabel = '💤 달콤 도우미 깨우기 [Space / Tab]';
      return;
    }
    if (this.playerX < 185) {
      this.nearbyActionLabel = '🌽 알갱이 투입하기 [Space]';
      return;
    }
    if (this.playerY >= 295 && this.customers.length > 0) {
      this.nearbyActionLabel = '🍿 손님에게 펀콘 판매하기 [Space / Q·W·E]';
      return;
    }
    if (this.playerX <= 435) {
      this.nearbyActionLabel = '🧈 허니버터 바르기 [Space / A]';
      return;
    }
    this.nearbyActionLabel = '✨ 달콤가루 뿌리기 [Space / S]';
  }

  private updateHelpers(dt: number) {
    const tick = (role: HelperRole, h: HelperRuntimeState) => {
      if (h.tier === 'none') return;
      const cfg = HELPER_OPTIONS[role][h.tier];
      if (cfg.canSleep) {
        if (!h.sleeping) {
          h.sleepTimer -= dt;
          if (h.sleepTimer <= 0) {
            h.sleeping = true;
            this.setTip(`💤 초급 ${role === 'butter' ? '버터' : '달콤'} 도우미가 졸고 있어요! 클릭하거나 [Tab]으로 깨워주세요!`);
          }
        }
      }
      if (h.sleeping) return;

      h.cooldown -= dt;
      if (h.cooldown > 0) return;

      if (role === 'butter') {
        const has = this.corns.some(
          (c) => !c.hasButter && !c.popped && c.x >= BUTTER_ZONE.min + 0.02 && c.x <= BUTTER_ZONE.max - 0.02
        );
        if (has && this.inventory.butter > 0) {
          if (Math.random() <= cfg.accuracy) this.applyButter(false);
          h.cooldown = cfg.cooldownSec;
        } else {
          h.cooldown = 0.25;
        }
      } else {
        const has = this.corns.some(
          (c) => c.popped && c.sweetSprinkles === 0 && c.x >= SWEET_ZONE.min + 0.02 && c.x <= SWEET_ZONE.max - 0.02
        );
        if (has && this.inventory.sweet > 0) {
          if (Math.random() <= cfg.accuracy) this.applySweet(false);
          h.cooldown = cfg.cooldownSec;
        } else {
          h.cooldown = 0.25;
        }
      }
    };
    tick('butter', this.butterHelper);
    tick('sweet', this.sweetHelper);
  }

  private spawnCustomer() {
    const used = new Set(this.customers.map((c) => c.slotIndex));
    const free = [0, 1, 2, 3].filter((s) => !used.has(s));
    if (free.length === 0) return;

    const slotIndex = free[Math.floor(Math.random() * free.length)];
    const r = Math.random();
    const boxSize: BoxSize = r < 0.44 ? 'S' : r < 0.8 ? 'M' : 'L';
    this.customersTotal += 1;
    this.customers.push({
      id: this.seq++,
      slotIndex,
      mascotType: Math.random() < 0.5 ? 'green' : 'blue',
      boxSize,
      patience: this.customerPatience,
      maxPatience: this.customerPatience,
    });
  }

  private completeDay() {
    this.finished = true;
    const materialCost =
      this.usage.kernels * KERNEL_UNIT_COST +
      this.usage.butter * SHOP_STOCK_MAP.butter.unitPrice +
      this.usage.sweet * SHOP_STOCK_MAP.sweet.unitPrice +
      this.usage.boxL * SHOP_STOCK_MAP.boxL.unitPrice +
      this.usage.boxM * SHOP_STOCK_MAP.boxM.unitPrice +
      this.usage.boxS * SHOP_STOCK_MAP.boxS.unitPrice;

    const butterHelperCost = HELPER_OPTIONS.butter[this.butterHelper.tier].dailyCost;
    const sweetHelperCost = HELPER_OPTIONS.sweet[this.sweetHelper.tier].dailyCost;
    const helperCost = butterHelperCost + sweetHelperCost;
    const netProfit = this.dayRevenue - (materialCost + helperCost);

    // Original rule: 버터와 달콤가루는 하루가 지나면 30%씩 감소
    const spoiledButter = Math.floor(this.inventory.butter * 0.3);
    const spoiledSweet = Math.floor(this.inventory.sweet * 0.3);
    const endingInventory: Inventory = {
      butter: Math.max(0, this.inventory.butter - spoiledButter),
      sweet: Math.max(0, this.inventory.sweet - spoiledSweet),
      boxL: this.inventory.boxL,
      boxM: this.inventory.boxM,
      boxS: this.inventory.boxS,
    };

    const nextTotalFun = Math.max(0, this.progress.totalFun + this.dayRevenue - helperCost);
    const nextTotalCust = this.progress.totalCustomers + this.customersServed;
    const newLevel = Math.max(this.level, calculateLevel(nextTotalFun, nextTotalCust));
    const leveledUp = newLevel > this.level;

    if (netProfit >= 0) sound.playDayClear();
    else sound.playDayLoss();

    this.callbacks.onDayFinish({
      day: this.day,
      prevLevel: this.level,
      newLevel,
      leveledUp,
      sales: { ...this.sales },
      usage: { ...this.usage },
      butterHelperTier: this.butterHelper.tier,
      sweetHelperTier: this.sweetHelper.tier,
      butterHelperCost,
      sweetHelperCost,
      revenue: this.dayRevenue,
      materialCost,
      helperCost,
      netProfit,
      customersServed: this.customersServed,
      customersTotal: this.customersTotal,
      serviceSatisfaction: this.serviceSatisfaction,
      honeyQualityPct: this.getAverageQuality(),
      wastedHoney: this.wastedHoney,
      remainingHoney: this.readyPopcorn,
      endingInventory,
      spoiledButter,
      spoiledSweet,
      bossDefeated: this.bossDefeated,
    });
  }

  public spawnParticles(x: number, y: number, count: number, color: string, shape: Particle['shape']) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * 0.9 + Math.random() * Math.PI * 0.8;
      const spd = 60 + Math.random() * 140;
      const maxLife = 0.4 + Math.random() * 0.4;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 16,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        size: shape === 'popcorn' ? 7 + Math.random() * 4 : 4 + Math.random() * 4,
        color,
        life: maxLife,
        maxLife,
        shape,
      });
    }
  }

  public addFloatingText(x: number, y: number, text: string, subText: string | undefined, color: string, scale = 1) {
    this.floatingTexts.push({ x, y, vy: -42, text, subText, color, life: 1.25, maxLife: 1.25, scale });
  }

  public getClockText(): string {
    let totalMins = 8 * 60;
    if (this.elapsed < this.prepSec) {
      totalMins = 8 * 60 + Math.floor((this.elapsed / this.prepSec) * 60);
    } else {
      const ratio = Math.min(1, (this.elapsed - this.prepSec) / (this.durationSec - this.prepSec));
      totalMins = 9 * 60 + Math.floor(ratio * 540);
    }
    const hh = Math.floor(totalMins / 60);
    const mm = Math.floor((totalMins % 60) / 5) * 5;
    return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
  }

  public getSnapshot(): LiveHudSnapshot {
    return {
      day: this.day,
      level: this.level,
      clockText: this.getClockText(),
      isPrepTime: this.elapsed < this.prepSec,
      customersServed: this.customersServed,
      customersTotal: this.customersTotal,
      serviceSatisfaction: this.serviceSatisfaction,
      totalSoldBoxes: this.sales.soldL + this.sales.soldM + this.sales.soldS,
      dayRevenue: this.dayRevenue,
      readyPopcorn: this.readyPopcorn,
      honeyQualityPct: this.getAverageQuality(),
      inventory: { ...this.inventory },
      customers: this.customers.map((c) => ({ ...c })),
      boss: { ...this.boss },
      butterHelper: { ...this.butterHelper },
      sweetHelper: { ...this.sweetHelper },
      nearbyActionLabel: this.nearbyActionLabel,
      paused: this.paused,
      tipMessage: this.tipMessage,
    };
  }

  private emitHud() {
    this.callbacks.onHudUpdate(this.getSnapshot());
  }
}
