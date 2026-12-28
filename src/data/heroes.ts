export type HeroId = 'tiger' | 'goose' | 'fox' | 'bear' | 'elephant';

export interface HeroConfig {
  id: HeroId;
  name: string;
  title: string;
  role: string;
  element: string;
  videoUrl: string;
  /** Center X fraction (0-1) inside the 2720x1530 5-panel filmstrip */
  portraitCenterX: number;
  /** Center Y fraction (0-1) inside the 2720x1530 5-panel filmstrip */
  portraitCenterY: number;
  /** Vibrant primary hero color */
  accentHex: string;
  /** Secondary highlight color */
  secondaryHex: string;
  /** Deep tint for arena atmosphere */
  deepHex: string;
  /** Die accent & numeral palette for 3D arena */
  dieTrimHex: string;
  dieGlowHex: string;
  dieInkHex: string;
  /** Exact video timestamp (seconds) where the thrown 2D6 fill the camera for a seamless match-cut */
  cutAtSec: number;
  /** Theme track title displayed cleanly in audio control */
  themeTitle: string;
}

export const ROSTER_SHEET_URL =
  '/assets/aistudio/e7f7bae7-b84b-45f7-9fd5-4241c0fc75b3.webp_ef7b8cd6_02360fcc.jpg';

export const HEROES: HeroConfig[] = [
  {
    id: 'tiger',
    name: 'Tiger',
    title: 'Blaze Fighter',
    role: 'Fighter',
    element: 'Inferno',
    videoUrl: '/assets/aistudio/Tiger_warrior_throwing_dice_5b8c3041_b9084758.mp4',
    portraitCenterX: 0.105,
    portraitCenterY: 0.44,
    accentHex: '#F97316',
    secondaryHex: '#FACC15',
    deepHex: '#2A0D07',
    dieTrimHex: '#EF4444',
    dieGlowHex: '#FF6B1A',
    dieInkHex: '#1C0A05',
    cutAtSec: 7.02,
    themeTitle: 'Crimson Fang Shred',
  },
  {
    id: 'goose',
    name: 'Goose',
    title: 'Solar Paladin',
    role: 'Paladin',
    element: 'Radiance',
    videoUrl: '/assets/aistudio/Goose_paladin_tossing_dice_469d2957_5d8aa988.mp4',
    portraitCenterX: 0.302,
    portraitCenterY: 0.43,
    accentHex: '#FACC15',
    secondaryHex: '#FEF08A',
    deepHex: '#231B06',
    dieTrimHex: '#EAB308',
    dieGlowHex: '#FDE047',
    dieInkHex: '#1F1604',
    cutAtSec: 6.32,
    themeTitle: 'Wings of Thunder',
  },
  {
    id: 'fox',
    name: 'Fox',
    title: 'Gale Rogue',
    role: 'Rogue',
    element: 'Tempest',
    videoUrl: '/assets/aistudio/Fox_rogue_throwing_dice_dd242576_819616b8.mp4',
    portraitCenterX: 0.5,
    portraitCenterY: 0.45,
    accentHex: '#10B981',
    secondaryHex: '#6EE7B7',
    deepHex: '#062019',
    dieTrimHex: '#059669',
    dieGlowHex: '#34D399',
    dieInkHex: '#051C14',
    cutAtSec: 7.02,
    themeTitle: 'Emerald Cyclone',
  },
  {
    id: 'bear',
    name: 'Bear',
    title: 'Storm Cleric',
    role: 'Cleric',
    element: 'Lightning',
    videoUrl: '/assets/aistudio/Bear_cleric_throwing_dice_11abbf5f_21722c02.mp4',
    portraitCenterX: 0.698,
    portraitCenterY: 0.43,
    accentHex: '#38BDF8',
    secondaryHex: '#BAE6FD',
    deepHex: '#071B2C',
    dieTrimHex: '#0284C7',
    dieGlowHex: '#38BDF8',
    dieInkHex: '#061523',
    cutAtSec: 7.02,
    themeTitle: 'Thunderclaw Anthem',
  },
  {
    id: 'elephant',
    name: 'Elephant',
    title: 'Astral Shaman',
    role: 'Shaman',
    element: 'Arcane',
    videoUrl: '/assets/aistudio/Elephant_shaman_casting_dice_spell_181dfc46_49d8fd5d.mp4',
    portraitCenterX: 0.895,
    portraitCenterY: 0.44,
    accentHex: '#A855F7',
    secondaryHex: '#E9D5FF',
    deepHex: '#1D0A2E',
    dieTrimHex: '#9333EA',
    dieGlowHex: '#C084FC',
    dieInkHex: '#1A0729',
    cutAtSec: 6.32,
    themeTitle: 'Vortex of the Ancients',
  },
];

export const HERO_MAP: Record<HeroId, HeroConfig> = HEROES.reduce(
  (acc, hero) => {
    acc[hero.id] = hero;
    return acc;
  },
  {} as Record<HeroId, HeroConfig>
);

export interface RollRecord {
  id: string;
  timestamp: number;
  heroId: HeroId;
  values: [number, number];
  total: number;
  isDoubles: boolean;
}
