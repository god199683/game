export type FuncornSpriteKey =
  | 'factory_bg'
  | 'machine_feeder'
  | 'machine_popper'
  | 'machine_collector'
  | 'machine_counter'
  | 'char_player'
  | 'char_butter_helper'
  | 'char_sweet_helper'
  | 'char_boss'
  | 'cust_green'
  | 'cust_blue'
  | 'item_butter'
  | 'item_sweet'
  | 'box_L'
  | 'box_M'
  | 'box_S';

class FuncornSpriteBank {
  private map = new Map<FuncornSpriteKey, HTMLImageElement>();
  private initialized = false;

  public init() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    const entries: Array<[FuncornSpriteKey, string]> = [
      ['factory_bg', './sprites/factory_bg.jpg'],
      ['machine_feeder', './sprites/machine_feeder.svg'],
      ['machine_popper', './sprites/machine_popper.svg'],
      ['machine_collector', './sprites/machine_collector.svg'],
      ['machine_counter', './sprites/machine_counter.svg'],
      ['char_player', './sprites/char_player.svg'],
      ['char_butter_helper', './sprites/char_butter_helper.svg'],
      ['char_sweet_helper', './sprites/char_sweet_helper.svg'],
      ['char_boss', './sprites/char_boss.svg'],
      ['cust_green', './sprites/cust_green.svg'],
      ['cust_blue', './sprites/cust_blue.svg'],
      ['item_butter', './sprites/item_butter.svg'],
      ['item_sweet', './sprites/item_sweet.svg'],
      ['box_L', './sprites/box_L.svg'],
      ['box_M', './sprites/box_M.svg'],
      ['box_S', './sprites/box_S.svg'],
    ];

    for (const [key, src] of entries) {
      const img = new Image();
      img.onload = () => {
        this.map.set(key, img);
      };
      img.src = src;
    }
  }

  public get(key: FuncornSpriteKey): HTMLImageElement | null {
    return this.map.get(key) || null;
  }
}

export const spriteBank = new FuncornSpriteBank();
