export type BoxSize = 'S' | 'M' | 'L'; // 1인용(소), 2인용(중), 3인용(대)

export type HelperTier = 'none' | 'junior' | 'senior';

export type HelperRole = 'butter' | 'sweet';

export type StockKey = 'butter' | 'sweet' | 'boxL' | 'boxM' | 'boxS';

export type ScreenMode = 'title' | 'shop' | 'playing' | 'settlement';

export interface Inventory {
  butter: number;
  sweet: number;
  boxL: number;
  boxM: number;
  boxS: number;
}

export interface BeltCorn {
  id: number;
  x: number; // 0..1 along conveyor belt
  hasButter: boolean;
  popped: boolean;
  sweetSprinkles: number; // 0..1 (coated!)
  quality: number;
  bouncePhase: number;
  insideMachine: boolean;
}

export interface CounterCustomer {
  id: number;
  slotIndex: number; // 0..3 at bottom FUNCOON counter
  mascotType: 'green' | 'blue';
  boxSize: BoxSize;
  patience: number;
  maxPatience: number;
}

export interface HelperRuntimeState {
  tier: HelperTier;
  sleeping: boolean;
  sleepTimer: number;
  cooldown: number;
  actionFlash: number;
}

export interface BossEventState {
  active: boolean;
  clicksNeeded: number;
  clicksDone: number;
  timeLeft: number;
  maxTime: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'circle' | 'popcorn' | 'star' | 'sparkle';
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subText?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface DaySales {
  soldL: number;
  soldM: number;
  soldS: number;
}

export interface DayUsage {
  kernels: number;
  butter: number;
  sweet: number;
  boxL: number;
  boxM: number;
  boxS: number;
}

export interface DayReport {
  day: number;
  prevLevel: number;
  newLevel: number;
  leveledUp: boolean;
  sales: DaySales;
  usage: DayUsage;
  butterHelperTier: HelperTier;
  sweetHelperTier: HelperTier;
  butterHelperCost: number;
  sweetHelperCost: number;
  revenue: number;
  materialCost: number;
  helperCost: number;
  netProfit: number;
  customersServed: number;
  customersTotal: number;
  serviceSatisfaction: number;
  honeyQualityPct: number;
  wastedHoney: number;
  remainingHoney: number;
  endingInventory: Inventory;
  spoiledButter: number;
  spoiledSweet: number;
  bossDefeated: number;
}

export interface PersistentProgress {
  playerName: string;
  day: number;
  level: number;
  totalFun: number;
  totalCustomers: number;
  totalSatisfaction: number;
  inventory: Inventory;
  lastDaySales: DaySales;
  showGuideZones: boolean;
  butterHelperNext: HelperTier;
  sweetHelperNext: HelperTier;
}

export interface LiveHudSnapshot {
  day: number;
  level: number;
  clockText: string; // 08:00 ~ 18:00
  isPrepTime: boolean;
  customersServed: number;
  customersTotal: number;
  serviceSatisfaction: number;
  totalSoldBoxes: number;
  dayRevenue: number;
  readyPopcorn: number;
  honeyQualityPct: number;
  inventory: Inventory;
  customers: CounterCustomer[];
  boss: BossEventState;
  butterHelper: HelperRuntimeState;
  sweetHelper: HelperRuntimeState;
  nearbyActionLabel: string | null;
  paused: boolean;
  tipMessage: string | null;
}
