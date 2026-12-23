export interface CharacterDef {
  id: string;
  name: string;
  title: string;
  quip: string;
  model: string;
  portrait: string;
  color: string;
  accentHex: number;
}

export type GameCategory = 'Street' | 'Sports' | 'Territory' | 'Hustle' | 'Chaos' | 'Brain';

export type MinigameId =
  | 'danfo-dash'
  | 'market-scramble'
  | 'street-ball'
  | 'suya-storm'
  | 'gen-sweep'
  | 'owambe-spray'
  | 'jollof-express'
  | 'hot-firecracker'
  | 'floor-lagoon'
  | 'king-bag'
  | 'eko-sprint'
  | 'quiz-rush'
  | 'lastma-stop'
  | 'sumo-shove'
  | 'egg-balance'
  | 'musical-chairs'
  | 'simon-dance'
  | 'quick-draw'
  | 'beach-volley'
  | 'pin-smash'
  | 'coconut-toss'
  | 'penalty-kick'
  | 'bumper-billiards'
  | 'tug-of-war'
  | 'turf-paint'
  | 'safe-zone'
  | 'laser-grid'
  | 'bomb-defuse'
  | 'color-floor'
  | 'memory-bridge'
  | 'okada-slalom'
  | 'water-catch'
  | 'suya-flip'
  | 'keke-park'
  | 'gen-crank'
  | 'barter-bid'
  | 'pepper-dodge'
  | 'boulder-escape'
  | 'whack-crate'
  | 'magnet-vortex'
  | 'count-crowd'
  | 'odd-one-out'
  | 'math-dash'
  | 'stop-clock';

export interface MinigameDef {
  id: MinigameId;
  category: GameCategory;
  title: string;
  subtitle: string;
  objective: string;
  controls: string;
  duration: number;
  badgeColor: string;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'sade',
    name: 'Aunty Sade',
    title: 'Balogun Boss',
    quip: 'Nobody beats her price or her pace.',
    model: '/models/chars/cozy-villager-shopkeeper.glb',
    portrait: '/portraits/cozy-villager-shopkeeper.webp',
    color: '#0B7A4B',
    accentHex: 0x0b7a4b,
  },
  {
    id: 'amara',
    name: 'Dr. Amara',
    title: 'LUTH Legend',
    quip: 'Calm under pressure, ruthless in minigames.',
    model: '/models/chars/cozy-villager-doctor.glb',
    portrait: '/portraits/cozy-villager-doctor.webp',
    color: '#0284C7',
    accentHex: 0x0284c7,
  },
  {
    id: 'kola',
    name: 'Kola Dispatch',
    title: 'Express Rider',
    quip: 'Beats Third Mainland gridlock every single time.',
    model: '/models/chars/cozy-villager-mail-carrier.glb',
    portrait: '/portraits/cozy-villager-mail-carrier.webp',
    color: '#2563EB',
    accentHex: 0x2563eb,
  },
  {
    id: 'musa',
    name: 'Oga Musa',
    title: 'Ladipo Chief',
    quip: 'Built tough, heavy kick, unstoppable hustle.',
    model: '/models/chars/cozy-villager-blacksmith.glb',
    portrait: '/portraits/cozy-villager-blacksmith.webp',
    color: '#D97706',
    accentHex: 0xd97706,
  },
  {
    id: 'zainab',
    name: 'Zainab Fresh',
    title: 'Mile 12 Queen',
    quip: 'First to spot the ripest pepper on the plaza.',
    model: '/models/chars/cozy-villager-market-vendor.glb',
    portrait: '/portraits/cozy-villager-market-vendor.webp',
    color: '#E44D2E',
    accentHex: 0xe44d2e,
  },
  {
    id: 'tobi',
    name: 'Tobi Alté',
    title: 'Yaba Creative',
    quip: 'Showed up for the vibes, stayed for the crown.',
    model: '/models/chars/cozy-villager-teen.glb',
    portrait: '/portraits/cozy-villager-teen.webp',
    color: '#7C3AED',
    accentHex: 0x7c3aed,
  },
];

export const MINIGAMES: MinigameDef[] = [
  // Original 12
  { id: 'danfo-dash', category: 'Street', title: 'Danfo Dash', subtitle: 'Third Mainland Express', objective: 'Grab gold coins & stars while dodging oncoming Lagos buses and taxis!', controls: 'WASD / Arrows to dodge · Space to hop', duration: 30, badgeColor: '#F4B400' },
  { id: 'market-scramble', category: 'Hustle', title: 'Market Scramble', subtitle: 'Mile 12 Plaza', objective: 'Snatch peppers, corn & fruit and bank them at your glowing stall!', controls: 'Move to grab · Space to dash & steal', duration: 32, badgeColor: '#0B7A4B' },
  { id: 'street-ball', category: 'Sports', title: 'Street Ball', subtitle: 'Compound 5-a-Side', objective: 'Boot the ball into the opponent goal! Final 10s count double.', controls: 'Move to dribble · Space to power-kick', duration: 34, badgeColor: '#0284C7' },
  { id: 'suya-storm', category: 'Chaos', title: 'Suya Storm', subtitle: 'Lagos Rooftop Survival', objective: 'Dodge falling fiery peppers, leap over shockwaves, and grab stars!', controls: 'Move to weave · Space to jump waves', duration: 30, badgeColor: '#E44D2E' },
  { id: 'gen-sweep', category: 'Chaos', title: 'Generator Sweep', subtitle: 'NEPA Rooftop Spin', objective: 'Leap over spinning generator bars and snag floating gold coins!', controls: 'Move around deck · Space to leap', duration: 30, badgeColor: '#D97706' },
  { id: 'owambe-spray', category: 'Street', title: 'Owambe Spray', subtitle: 'Saturday Party Floor', objective: 'Sprint into the glowing spotlight zone before the beat drops & dance!', controls: 'Run to lit zone · Space to dance-boost', duration: 32, badgeColor: '#7C3AED' },
  { id: 'jollof-express', category: 'Hustle', title: 'Jollof Express', subtitle: 'Buka Kitchen Rush', objective: 'Scoop hot Jollof from the center pot and rush it to the lit VIP table!', controls: 'Move to scoop & deliver · Space to dash', duration: 32, badgeColor: '#E44D2E' },
  { id: 'hot-firecracker', category: 'Chaos', title: 'Hot Banger', subtitle: 'Detty December Tag', objective: 'Pass the lit firework rocket before it pops! Survivors score +4.', controls: 'Chase or flee · Space to dash-tag', duration: 30, badgeColor: '#DC2626' },
  { id: 'floor-lagoon', category: 'Territory', title: 'Lagoon Drop', subtitle: 'Makoko Hex Boardwalk', objective: 'Tiles drop right after you step on them! Jump gaps & collect stars.', controls: 'Keep moving · Space to leap gaps', duration: 32, badgeColor: '#0284C7' },
  { id: 'king-bag', category: 'Hustle', title: 'King of the Bag', subtitle: 'Lagos Island Chase', objective: 'Hold the golden Loot Bag to score every second — dash rivals to steal!', controls: 'Dodge/chase · Space to dash-steal', duration: 30, badgeColor: '#F4B400' },
  { id: 'eko-sprint', category: 'Street', title: 'Eko Sprint', subtitle: 'VI Boardwalk Relay', objective: 'Weave past bouncers & rolling balls to smash through the finish arch!', controls: 'Sprint north · Space to jump obstacles', duration: 32, badgeColor: '#0B7A4B' },
  { id: 'quiz-rush', category: 'Brain', title: 'Naija Quiz Rush', subtitle: '3D Trivia Pads', objective: 'Read the question and sprint onto the right A / B / C pad before lock-in!', controls: 'Run to A, B or C · Space to dash', duration: 34, badgeColor: '#0F766E' },

  // Pack A: Street & Classic Reflex (13–18)
  { id: 'lastma-stop', category: 'Street', title: 'LASTMA Stop!', subtitle: 'Red Light Green Light', objective: 'Sprint north on GREEN, freeze dead still on RED or get blasted back!', controls: 'Move on GREEN · Release everything on RED', duration: 32, badgeColor: '#DC2626' },
  { id: 'sumo-shove', category: 'Street', title: 'Sumo Shove', subtitle: 'Lekki Ring-Out', objective: 'Shoulder-bump rivals off the elevated ring into the lagoon!', controls: 'Move to position · Space to power-shove', duration: 30, badgeColor: '#D97706' },
  { id: 'egg-balance', category: 'Street', title: 'Egg & Spoon', subtitle: 'Inter-House Sports', objective: 'Cruise smoothly between gold flags without sprinting too fast and dropping your egg!', controls: 'Gentle taps to stay balanced · Space to steady', duration: 32, badgeColor: '#F4B400' },
  { id: 'musical-chairs', category: 'Street', title: 'Owambe Chairs', subtitle: 'Grab A Seat!', objective: 'Orbit the ring while the beat plays — grab an open glowing bench when music stops!', controls: 'Move & sprint to a green seat · Space to dash', duration: 32, badgeColor: '#7C3AED' },
  { id: 'simon-dance', category: 'Street', title: 'DJ Says!', subtitle: 'Alaba Danceoff', objective: 'Obey the DJ command every 3s: JUMP, RUN, FREEZE, or DASH!', controls: 'Follow the banner command fast!', duration: 30, badgeColor: '#0B7A4B' },
  { id: 'quick-draw', category: 'Street', title: 'Oya! Quick Draw', subtitle: 'Reaction Standoff', objective: 'Wait for the green OYA! flash, then slam SPACE fastest without false-starting!', controls: 'Hold still · Slam Space on GREEN flash', duration: 30, badgeColor: '#E44D2E' },

  // Pack B: Sports & Aim Physics (19–24)
  { id: 'beach-volley', category: 'Sports', title: 'Bar Beach Volley', subtitle: 'Elegushi Spike', objective: 'Keep the giant beach ball aloft and spike it onto the rival team’s sand!', controls: 'Move under ball · Space to power-spike', duration: 34, badgeColor: '#0284C7' },
  { id: 'pin-smash', category: 'Sports', title: 'Ikeja Pin Smash', subtitle: 'Bowling Brawl', objective: 'Kick rolling balls into glowing bowling pin clusters for massive strike points!', controls: 'Aim & press Space to launch bowling ball', duration: 30, badgeColor: '#D97706' },
  { id: 'coconut-toss', category: 'Sports', title: 'Coconut Toss', subtitle: 'Badagry Target Rings', objective: 'Aim along the pier and lob coconuts through drifting golden hoops!', controls: 'Left/Right to aim · Space to lob coconut', duration: 30, badgeColor: '#0B7A4B' },
  { id: 'penalty-kick', category: 'Sports', title: 'Penalty Blitz', subtitle: 'Beat The Keeper', objective: 'Aim left, center, or right and blast penalties past the diving goalkeeper!', controls: 'Left/Right to aim · Space to shoot!', duration: 30, badgeColor: '#0B7A4B' },
  { id: 'bumper-billiards', category: 'Sports', title: 'Bumper Pool', subtitle: 'Surulere Pockets', objective: 'Dash-smash giant arcade balls into the 4 glowing corner pockets!', controls: 'Move behind ball · Space to power-shot', duration: 32, badgeColor: '#7C3AED' },
  { id: 'tug-of-war', category: 'Sports', title: 'Compound Tug', subtitle: '2v2 Rope Pull', objective: 'Press Space on the glowing green rhythm beat to pull rivals into the splash pit!', controls: 'Tap Space rapidly (2x on green pulse!)', duration: 30, badgeColor: '#E44D2E' },

  // Pack C: Territory & Strategy (25–30)
  { id: 'turf-paint', category: 'Territory', title: 'Yaba Turf Paint', subtitle: 'Graffiti Tile Clash', objective: 'Paint the 8×8 plaza in your color! Press Space for a 3×3 splash bomb.', controls: 'Run to paint · Space for 3×3 paint bomb', duration: 32, badgeColor: '#7C3AED' },
  { id: 'safe-zone', category: 'Territory', title: 'Harmattan Zone', subtitle: 'Moving Safe Ring', objective: 'Stay inside the roaming golden sanctuary while bumping rivals into the dust storm!', controls: 'Follow golden ring · Space to bump rivals', duration: 30, badgeColor: '#D97706' },
  { id: 'laser-grid', category: 'Territory', title: 'NEPA Laser Grid', subtitle: 'Voltage Weave', objective: 'Dodge sweeping electric beams, leap over low wires, and collect voltage stars!', controls: 'Weave gaps · Space to jump beams', duration: 32, badgeColor: '#0284C7' },
  { id: 'bomb-defuse', category: 'Territory', title: 'Crate Defuse', subtitle: 'Find The Live Box', objective: 'Stand on the active glowing crate pad for 1.4s to disarm it before time runs out!', controls: 'Sprint to green pulsing crate · Space to dash', duration: 32, badgeColor: '#0B7A4B' },
  { id: 'color-floor', category: 'Territory', title: 'Ankara Tiles', subtitle: 'Color Match Survival', objective: 'Sprint onto the target color tile before every other color drops into the lagoon!', controls: 'Check top color · Run & jump onto match', duration: 32, badgeColor: '#E44D2E' },
  { id: 'memory-bridge', category: 'Territory', title: 'Zuma Memory Path', subtitle: 'Safe Stone Bridge', objective: 'Memorize the glowing emerald stones, then cross from South to North without slipping!', controls: 'Step only on safe tiles · Space to hop', duration: 34, badgeColor: '#0F766E' },

  // Pack D: Nigerian Hustle & Economy (31–36)
  { id: 'okada-slalom', category: 'Hustle', title: 'Oshodi Slalom', subtitle: 'Turbo Lane Weave', objective: 'Zoom forward automatically — weave left/right past parked cars & grab coin streams!', controls: 'Left / Right to weave · Space to hop humps', duration: 30, badgeColor: '#F4B400' },
  { id: 'water-catch', category: 'Hustle', title: 'Pure Water Catch', subtitle: 'Sky Drop Rush', objective: 'Catch falling chilled packs & gold stars from above while dodging spicy bombs!', controls: 'Watch ground shadows · Space to dash-catch', duration: 30, badgeColor: '#0284C7' },
  { id: 'suya-flip', category: 'Hustle', title: 'Suya Grill Master', subtitle: 'Perfect Timing Flip', objective: 'Sprint to glowing GREEN ready grills and press Space to serve before they burn!', controls: 'Run to green grill · Space to flip & serve', duration: 32, badgeColor: '#E44D2E' },
  { id: 'keke-park', category: 'Hustle', title: 'CMS Motor Park', subtitle: 'Grab A Bay!', objective: '3 numbered bays light up for 4 players — weave cones and claim an open bay fast!', controls: 'Sprint into an unclaimed glowing bay!', duration: 32, badgeColor: '#D97706' },
  { id: 'gen-crank', category: 'Hustle', title: 'Gen Fuel & Crank', subtitle: 'Restore Power!', objective: 'Carry fuel cans from center to your corner generator, then slam Space 3× to fire it up!', controls: 'Carry fuel to corner · Tap Space 3× at gen', duration: 32, badgeColor: '#0B7A4B' },
  { id: 'barter-bid', category: 'Hustle', title: 'Alaba Auction', subtitle: 'Mystery Crates', objective: 'Watch for golden sparkles & pick the Jackpot crate before the auction gavel drops!', controls: 'Stand beside your chosen mystery crate!', duration: 32, badgeColor: '#7C3AED' },

  // Pack E: Chaotic Action Arenas (37–40)
  { id: 'pepper-dodge', category: 'Chaos', title: 'Pepper Dodgeball', subtitle: 'Throw & Duck!', objective: 'Grab glowing red chili balls off the floor and launch straight shots at rivals!', controls: 'Grab red orb · Space to throw at rivals', duration: 32, badgeColor: '#DC2626' },
  { id: 'boulder-escape', category: 'Chaos', title: 'Olumo Rock Run', subtitle: 'Rolling Boulders', objective: 'Sprint north up the sunlit rock path dodging tumbling giant coconuts to reach the flag!', controls: 'Weave uphill · Space to jump small stones', duration: 32, badgeColor: '#D97706' },
  { id: 'whack-crate', category: 'Chaos', title: 'Whack-A-Basket', subtitle: 'Apapa Dock Pop-Up', objective: 'Smash popping fruit baskets & gold stars on the 3×3 dock — avoid red fireworks!', controls: 'Run to pop-up · Space to smash!', duration: 30, badgeColor: '#0B7A4B' },
  { id: 'magnet-vortex', category: 'Chaos', title: 'Marina Vortex', subtitle: 'Pull & Push Chaos', objective: 'Fight the giant swirling vortex pulling toward the pit while scooping orbiting coins!', controls: 'Move against current · Space to dash free', duration: 30, badgeColor: '#0284C7' },

  // Pack F: Brain, Counting & Precision (41–44)
  { id: 'count-crowd', category: 'Brain', title: 'Balogun Count', subtitle: 'Sharp Eye Flash', objective: 'Count the target items before they vanish, then sprint onto the matching A/B/C pad!', controls: 'Count fast · Run onto A, B or C pad', duration: 34, badgeColor: '#0F766E' },
  { id: 'odd-one-out', category: 'Brain', title: 'Spot The Fake', subtitle: 'Market Inspector', objective: '4 giant props appear in the corners — be FIRST to stand on the one that is different!', controls: 'Spot the odd prop · Sprint & dash to it', duration: 32, badgeColor: '#7C3AED' },
  { id: 'math-dash', category: 'Brain', title: 'Conductor Change', subtitle: 'Quick Naira Math', objective: 'Calculate the bus conductor’s exact Naira change and sprint onto the right A/B/C pad!', controls: 'Solve fast · Sprint to A, B or C pad', duration: 34, badgeColor: '#F4B400' },
  { id: 'stop-clock', category: 'Brain', title: 'Lagos Timekeeper', subtitle: 'Stop At 5.00s!', objective: 'The clock hides at 2.00s — count in your head and press Space closest to 5.00s!', controls: 'Press Space ONCE as close to 5.00s as you can', duration: 32, badgeColor: '#0B7A4B' },
];

export const BOT_NAMES = ['Chidi', 'Tunde', 'Ngozi', 'Seyi', 'Bola', 'Emeka'];

export function getCharacterById(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}

export function getMinigameById(id: MinigameId): MinigameDef {
  return MINIGAMES.find((g) => g.id === id) ?? MINIGAMES[0];
}
