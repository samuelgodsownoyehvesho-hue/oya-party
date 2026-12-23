import type { PropKey } from '../core/assets';
import type { MinigameId } from '../core/roster';
import type { MinigameContext, MinigameInstance } from './types';

import { DanfoDashGame } from './danfoDash';
import { MarketScrambleGame } from './marketScramble';
import { StreetBallGame } from './streetBall';
import { SuyaStormGame } from './suyaStorm';
import { GenSweepGame } from './genSweep';
import { OwambeSprayGame } from './owambeSpray';
import { JollofExpressGame } from './jollofExpress';
import { HotFirecrackerGame } from './hotFirecracker';
import { FloorLagoonGame } from './floorLagoon';
import { KingBagGame } from './kingBag';
import { EkoSprintGame } from './ekoSprint';
import { QuizRushGame } from './quizRush';

import {
  EggBalanceGame,
  LastmaStopGame,
  MusicalChairsGame,
  QuickDrawGame,
  SimonDanceGame,
  SumoShoveGame,
} from './packStreet';
import {
  BeachVolleyGame,
  BumperBilliardsGame,
  CoconutTossGame,
  PenaltyKickGame,
  PinSmashGame,
  TugOfWarGame,
} from './packSports';
import {
  BombDefuseGame,
  ColorFloorGame,
  LaserGridGame,
  MemoryBridgeGame,
  SafeZoneGame,
  TurfPaintGame,
} from './packTerritory';
import {
  BarterBidGame,
  GenCrankGame,
  KekeParkGame,
  OkadaSlalomGame,
  SuyaFlipGame,
  WaterCatchGame,
} from './packHustle';
import {
  BoulderEscapeGame,
  MagnetVortexGame,
  PepperDodgeGame,
  WhackCrateGame,
} from './packChaos';
import {
  CountCrowdGame,
  MathDashGame,
  OddOneOutGame,
  StopClockGame,
} from './packBrain';

export interface MinigameEntry {
  props: PropKey[];
  create: (ctx: MinigameContext) => MinigameInstance;
}

export const MINIGAME_REGISTRY: Record<MinigameId, MinigameEntry> = {
  'danfo-dash': { props: ['city-bus', 'taxi', 'delivery-van', 'compact-car', 'spinning-coin', 'star-pickup', 'palm-tree', 'street-light', 'night-market-stall', 'skewer-grill-stall'], create: (c) => new DanfoDashGame(c) },
  'market-scramble': { props: ['chili-pepper', 'fruit-basket', 'coconut', 'corn-cob', 'night-market-stall', 'skewer-grill-stall', 'palm-tree', 'baobab-tree', 'bush'], create: (c) => new MarketScrambleGame(c) },
  'street-ball': { props: ['soccer-ball', 'goal-net', 'palm-tree', 'park-bench', 'night-market-stall', 'street-light'], create: (c) => new StreetBallGame(c) },
  'suya-storm': { props: ['chili-pepper', 'coconut', 'star-pickup', 'skewer-grill-stall', 'palm-tree'], create: (c) => new SuyaStormGame(c) },
  'gen-sweep': { props: ['rotating-sweeper-bar', 'spinning-coin', 'palm-tree'], create: (c) => new GenSweepGame(c) },
  'owambe-spray': { props: ['mixing-desk', 'bongo-drums', 'wedding-cake', 'paper-lantern', 'spinning-coin', 'palm-tree'], create: (c) => new OwambeSprayGame(c) },
  'jollof-express': { props: ['cooking-pot', 'fried-chicken', 'bumper-bouncer', 'night-market-stall'], create: (c) => new JollofExpressGame(c) },
  'hot-firecracker': { props: ['firework-rocket', 'bumper-bouncer', 'palm-tree'], create: (c) => new HotFirecrackerGame(c) },
  'floor-lagoon': { props: ['star-pickup', 'palm-tree'], create: (c) => new FloorLagoonGame(c) },
  'king-bag': { props: ['loot-bag', 'bumper-bouncer', 'park-bench', 'palm-tree'], create: (c) => new KingBagGame(c) },
  'eko-sprint': { props: ['goal-finish-arch', 'bumper-bouncer', 'beach-ball', 'bowling-pin', 'palm-tree'], create: (c) => new EkoSprintGame(c) },
  'quiz-rush': { props: ['mystery-item-box', 'paper-lantern', 'palm-tree'], create: (c) => new QuizRushGame(c) },

  'lastma-stop': { props: ['goal-finish-arch', 'street-light', 'palm-tree'], create: (c) => new LastmaStopGame(c) },
  'sumo-shove': { props: ['palm-tree'], create: (c) => new SumoShoveGame(c) },
  'egg-balance': { props: ['coconut', 'palm-tree'], create: (c) => new EggBalanceGame(c) },
  'musical-chairs': { props: ['park-bench', 'mixing-desk', 'bongo-drums', 'wedding-cake', 'palm-tree'], create: (c) => new MusicalChairsGame(c) },
  'simon-dance': { props: ['mixing-desk', 'bongo-drums', 'palm-tree'], create: (c) => new SimonDanceGame(c) },
  'quick-draw': { props: ['skewer-grill-stall', 'night-market-stall', 'palm-tree'], create: (c) => new QuickDrawGame(c) },

  'beach-volley': { props: ['beach-ball', 'palm-tree'], create: (c) => new BeachVolleyGame(c) },
  'pin-smash': { props: ['bowling-pin', 'soccer-ball', 'palm-tree'], create: (c) => new PinSmashGame(c) },
  'coconut-toss': { props: ['coconut', 'palm-tree'], create: (c) => new CoconutTossGame(c) },
  'penalty-kick': { props: ['goal-net', 'soccer-ball', 'palm-tree'], create: (c) => new PenaltyKickGame(c) },
  'bumper-billiards': { props: ['soccer-ball', 'beach-ball', 'palm-tree'], create: (c) => new BumperBilliardsGame(c) },
  'tug-of-war': { props: ['palm-tree'], create: (c) => new TugOfWarGame(c) },

  'turf-paint': { props: ['palm-tree'], create: (c) => new TurfPaintGame(c) },
  'safe-zone': { props: ['baobab-tree', 'palm-tree'], create: (c) => new SafeZoneGame(c) },
  'laser-grid': { props: ['star-pickup', 'palm-tree'], create: (c) => new LaserGridGame(c) },
  'bomb-defuse': { props: ['mystery-item-box', 'palm-tree'], create: (c) => new BombDefuseGame(c) },
  'color-floor': { props: ['palm-tree'], create: (c) => new ColorFloorGame(c) },
  'memory-bridge': { props: ['goal-finish-arch'], create: (c) => new MemoryBridgeGame(c) },

  'okada-slalom': { props: ['spinning-coin', 'taxi', 'compact-car', 'palm-tree'], create: (c) => new OkadaSlalomGame(c) },
  'water-catch': { props: ['firework-rocket', 'star-pickup', 'fruit-basket', 'palm-tree'], create: (c) => new WaterCatchGame(c) },
  'suya-flip': { props: ['skewer-grill-stall', 'palm-tree'], create: (c) => new SuyaFlipGame(c) },
  'keke-park': { props: ['city-bus', 'taxi', 'palm-tree'], create: (c) => new KekeParkGame(c) },
  'gen-crank': { props: ['loot-bag', 'mystery-item-box', 'palm-tree'], create: (c) => new GenCrankGame(c) },
  'barter-bid': { props: ['mystery-item-box', 'palm-tree'], create: (c) => new BarterBidGame(c) },

  'pepper-dodge': { props: ['chili-pepper', 'palm-tree'], create: (c) => new PepperDodgeGame(c) },
  'boulder-escape': { props: ['coconut', 'goal-finish-arch', 'baobab-tree', 'palm-tree'], create: (c) => new BoulderEscapeGame(c) },
  'whack-crate': { props: ['firework-rocket', 'star-pickup', 'fruit-basket', 'palm-tree'], create: (c) => new WhackCrateGame(c) },
  'magnet-vortex': { props: ['spinning-coin', 'palm-tree'], create: (c) => new MagnetVortexGame(c) },

  'count-crowd': { props: ['coconut', 'chili-pepper', 'corn-cob', 'palm-tree'], create: (c) => new CountCrowdGame(c) },
  'odd-one-out': { props: ['chili-pepper', 'corn-cob', 'fruit-basket', 'cooking-pot', 'soccer-ball', 'beach-ball', 'wedding-cake', 'fried-chicken', 'bongo-drums', 'bowling-pin', 'palm-tree'], create: (c) => new OddOneOutGame(c) },
  'math-dash': { props: ['palm-tree'], create: (c) => new MathDashGame(c) },
  'stop-clock': { props: ['palm-tree'], create: (c) => new StopClockGame(c) },
};
