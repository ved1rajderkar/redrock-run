export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  distance: number;
  kills: number;
  hull: number;
  maxHull: number;
  combo: number;
  comboTimer: number; // 0..1 normalized
  missiles: number;
  maxMissiles: number;
  missileRecharge: number; // 0..1 normalized
  boost: number; // 0..1 normalized
  isBoosting: boolean;
  speedKnots: number;
  lockedTarget: boolean;
  callout: { id: number; text: string; tone: 'bonus' | 'kill' | 'warn' | 'heal' } | null;
  hitFlashId: number;
  muted: boolean;
  webglError: boolean;
  newRecord: boolean;
}
