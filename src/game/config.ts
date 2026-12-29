import { BoxSize, HelperRole, HelperTier, Inventory, PersistentProgress, StockKey } from './types';

export const BOX_INFO: Record<
  BoxSize,
  {
    id: BoxSize;
    label: string;
    servingLabel: string;
    popcornCost: number;
    sellPrice: number;
    boxStockKey: 'boxS' | 'boxM' | 'boxL';
    boxUnitCost: number;
    keyHint: string;
    color: string;
  }
> = {
  S: {
    id: 'S',
    label: '박스(소)',
    servingLabel: '1인용',
    popcornCost: 1,
    sellPrice: 8000,
    boxStockKey: 'boxS',
    boxUnitCost: 100,
    keyHint: 'Q',
    color: '#ef4444',
  },
  M: {
    id: 'M',
    label: '박스(중)',
    servingLabel: '2인용',
    popcornCost: 2,
    sellPrice: 18000,
    boxStockKey: 'boxM',
    boxUnitCost: 200,
    keyHint: 'W',
    color: '#f59e0b',
  },
  L: {
    id: 'L',
    label: '박스(대)',
    servingLabel: '3인용',
    popcornCost: 3,
    sellPrice: 28000,
    boxStockKey: 'boxL',
    boxUnitCost: 300,
    keyHint: 'E',
    color: '#8b5cf6',
  },
};

export const KERNEL_UNIT_COST = 50;

export interface ShopStockMeta {
  key: StockKey;
  label: string;
  unitPrice: number;
  packStep: number;
  perishable: boolean;
  color: string;
  iconPath?: string;
  emoji: string;
}

export const SHOP_STOCKS: ShopStockMeta[] = [
  { key: 'butter', label: '허니버터', unitPrice: 500, packStep: 10, perishable: true, color: '#eab308', iconPath: './sprites/item_butter.svg', emoji: '🧈' },
  { key: 'sweet', label: '달콤가루', unitPrice: 300, packStep: 10, perishable: true, color: '#ec4899', iconPath: './sprites/item_sweet.svg', emoji: '✨' },
  { key: 'boxL', label: '박스(대)', unitPrice: 300, packStep: 10, perishable: false, color: '#ef4444', iconPath: './sprites/box_L.svg', emoji: '🍿' },
  { key: 'boxM', label: '박스(중)', unitPrice: 200, packStep: 10, perishable: false, color: '#f59e0b', iconPath: './sprites/box_M.svg', emoji: '📦' },
  { key: 'boxS', label: '박스(소)', unitPrice: 100, packStep: 10, perishable: false, color: '#22c55e', iconPath: './sprites/box_S.svg', emoji: '🥤' },
];

export const SHOP_STOCK_MAP: Record<StockKey, ShopStockMeta> = SHOP_STOCKS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<StockKey, ShopStockMeta>
);

export interface HelperOptionMeta {
  role: HelperRole;
  tier: HelperTier;
  name: string;
  badge: string;
  dailyCost: number;
  accuracy: number;
  cooldownSec: number;
  canSleep: boolean;
  portrait: string;
}

export const HELPER_OPTIONS: Record<HelperRole, Record<HelperTier, HelperOptionMeta>> = {
  butter: {
    none: {
      role: 'butter',
      tier: 'none',
      name: '직접 하기',
      badge: '미고용',
      dailyCost: 0,
      accuracy: 0,
      cooldownSec: 99,
      canSleep: false,
      portrait: './sprites/char_player.svg',
    },
    junior: {
      role: 'butter',
      tier: 'junior',
      name: '초급 도우미',
      badge: '⭐ 초급',
      dailyCost: 15000,
      accuracy: 0.82,
      cooldownSec: 1.5,
      canSleep: true,
      portrait: './sprites/char_butter_helper.svg',
    },
    senior: {
      role: 'butter',
      tier: 'senior',
      name: '고급 도우미',
      badge: '🌟 고급',
      dailyCost: 35000,
      accuracy: 0.98,
      cooldownSec: 0.55,
      canSleep: false,
      portrait: './sprites/char_butter_helper.svg',
    },
  },
  sweet: {
    none: {
      role: 'sweet',
      tier: 'none',
      name: '직접 하기',
      badge: '미고용',
      dailyCost: 0,
      accuracy: 0,
      cooldownSec: 99,
      canSleep: false,
      portrait: './sprites/char_player.svg',
    },
    junior: {
      role: 'sweet',
      tier: 'junior',
      name: '초급 도우미',
      badge: '⭐ 초급',
      dailyCost: 15000,
      accuracy: 0.82,
      cooldownSec: 1.5,
      canSleep: true,
      portrait: './sprites/char_sweet_helper.svg',
    },
    senior: {
      role: 'sweet',
      tier: 'senior',
      name: '고급 도우미',
      badge: '🌟 고급',
      dailyCost: 35000,
      accuracy: 0.98,
      cooldownSec: 0.55,
      canSleep: false,
      portrait: './sprites/char_sweet_helper.svg',
    },
  },
};

export function createStarterInventory(): Inventory {
  return {
    butter: 40,
    sweet: 40,
    boxL: 15,
    boxM: 20,
    boxS: 25,
  };
}

export const DEFAULT_PROGRESS: PersistentProgress = {
  playerName: 'Funitto',
  day: 1,
  level: 1,
  totalFun: 50000,
  totalCustomers: 0,
  totalSatisfaction: 0,
  inventory: createStarterInventory(),
  lastDaySales: { soldL: 0, soldM: 0, soldS: 0 },
  showGuideZones: true,
  butterHelperNext: 'none',
  sweetHelperNext: 'none',
};

export function calculateLevel(totalFun: number, totalCustomers: number): number {
  const score = totalFun + totalCustomers * 12000;
  if (score >= 1200000) return 10;
  if (score >= 850000) return 9;
  if (score >= 600000) return 8;
  if (score >= 420000) return 7;
  if (score >= 280000) return 6;
  if (score >= 180000) return 5;
  if (score >= 120000) return 4;
  if (score >= 85000) return 3;
  if (score >= 60000) return 2;
  return 1;
}

export function getDaySettings(day: number, level: number) {
  const diff = Math.min(10, Math.max(1, Math.round((day + level) / 2)));
  return {
    durationSec: 80, // 08:00 ~ 18:00 (first 8s = 08:00~09:00 prep!)
    prepSec: 8,
    beltSpeed: 0.085 + (diff - 1) * 0.0085,
    cornAutoInterval: Math.max(1.8, 3.0 - (diff - 1) * 0.12),
    customerSpawnMin: Math.max(3.5, 6.2 - (diff - 1) * 0.28),
    customerSpawnMax: Math.max(5.5, 9.0 - (diff - 1) * 0.34),
    customerPatience: Math.max(19, 30 - (diff - 1) * 1.0),
    maxBossEvents: diff >= 2 ? 2 : 1,
  };
}
