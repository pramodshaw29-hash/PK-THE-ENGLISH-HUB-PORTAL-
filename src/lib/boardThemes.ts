import type {
  BoardBackground,
  BoardPattern,
  BoardThemeId,
  FavoritePenPreset,
  OverlayRect,
} from '../types';

export interface BoardThemeDef {
  id: Exclude<BoardThemeId, 'custom'>;
  label: string;
  category: 'solid' | 'gradient';
  colorA: string;
  colorB?: string;
  isDark: boolean;
  swatchCss: string;
  suggestedPenColor: string;
}

export const BOARD_THEMES: BoardThemeDef[] = [
  // Solid & Classroom Themes
  {
    id: 'pure_white',
    label: 'Pure White',
    category: 'solid',
    colorA: '#FFFFFF',
    isDark: false,
    swatchCss: '#FFFFFF',
    suggestedPenColor: '#0B1220',
  },
  {
    id: 'soft_ivory',
    label: 'Soft Exam Ivory',
    category: 'solid',
    colorA: '#F7F3E8',
    isDark: false,
    swatchCss: '#F7F3E8',
    suggestedPenColor: '#1E293B',
  },
  {
    id: 'royal_navy',
    label: 'Deep Royal Navy',
    category: 'solid',
    colorA: '#0B1220',
    isDark: true,
    swatchCss: '#0B1220',
    suggestedPenColor: '#F5B942',
  },
  {
    id: 'chalk_green',
    label: 'Chalkboard Green',
    category: 'solid',
    colorA: '#143326',
    isDark: true,
    swatchCss: '#143326',
    suggestedPenColor: '#FFFFFF',
  },
  {
    id: 'obsidian',
    label: 'Matte Obsidian',
    category: 'solid',
    colorA: '#0D0F14',
    isDark: true,
    swatchCss: '#0D0F14',
    suggestedPenColor: '#38BDF8',
  },
  {
    id: 'chalk_teal',
    label: 'Deep Chalk Teal',
    category: 'solid',
    colorA: '#0E3A42',
    isDark: true,
    swatchCss: '#0E3A42',
    suggestedPenColor: '#F5B942',
  },
  // Attractive Gradient / Neon Teaching Themes (PK Exam Guru style)
  {
    id: 'midnight_royal',
    label: 'Midnight Royal Blue',
    category: 'gradient',
    colorA: '#071024',
    colorB: '#162B4E',
    isDark: true,
    swatchCss: 'linear-gradient(135deg, #071024 0%, #162B4E 100%)',
    suggestedPenColor: '#F5B942',
  },
  {
    id: 'cosmic_indigo',
    label: 'Deep Cosmic Indigo',
    category: 'gradient',
    colorA: '#0D0C22',
    colorB: '#231942',
    isDark: true,
    swatchCss: 'linear-gradient(135deg, #0D0C22 0%, #231942 100%)',
    suggestedPenColor: '#FFFFFF',
  },
  {
    id: 'emerald_studio',
    label: 'Dark Emerald Studio',
    category: 'gradient',
    colorA: '#071E18',
    colorB: '#11382E',
    isDark: true,
    swatchCss: 'linear-gradient(135deg, #071E18 0%, #11382E 100%)',
    suggestedPenColor: '#FDE047',
  },
  {
    id: 'sunset_slate',
    label: 'Warm Sunset Slate',
    category: 'gradient',
    colorA: '#1F1524',
    colorB: '#382138',
    isDark: true,
    swatchCss: 'linear-gradient(135deg, #1F1524 0%, #382138 100%)',
    suggestedPenColor: '#F5B942',
  },
  {
    id: 'neon_blueprint',
    label: 'Neon Dark Blueprint',
    category: 'gradient',
    colorA: '#081B2C',
    colorB: '#0D2F4A',
    isDark: true,
    swatchCss: 'linear-gradient(135deg, #081B2C 0%, #0D2F4A 100%)',
    suggestedPenColor: '#38BDF8',
  },
  {
    id: 'soft_mint',
    label: 'Soft Mint / Sky',
    category: 'gradient',
    colorA: '#EFF7FA',
    colorB: '#E2EEF5',
    isDark: false,
    swatchCss: 'linear-gradient(135deg, #EFF7FA 0%, #E2EEF5 100%)',
    suggestedPenColor: '#0F172A',
  },
];

export const BOARD_PATTERNS: Array<{ id: BoardPattern; label: string; short: string }> = [
  { id: 'blank', label: 'Blank', short: 'None' },
  { id: 'ruled', label: 'Ruled Notebook', short: 'Ruled' },
  { id: 'four_line', label: '4-Line English Grid', short: '4-Line' },
  { id: 'square_grid', label: 'Square Math Grid', short: 'Math' },
  { id: 'fine_graph', label: 'Fine Graph Grid', short: 'Graph' },
  { id: 'dots', label: 'Dotted Bullet Grid', short: 'Dots' },
  { id: 'split_divider', label: 'Left / Right Split', short: 'Split' },
];

export function resolveSlideThemeAndPattern(
  bgTheme?: BoardThemeId,
  bgPattern?: BoardPattern,
  legacyBg?: BoardBackground
): { theme: BoardThemeId; pattern: BoardPattern } {
  if (bgTheme) {
    return { theme: bgTheme, pattern: bgPattern || 'blank' };
  }
  switch (legacyBg) {
    case 'white':
      return { theme: 'pure_white', pattern: bgPattern || 'blank' };
    case 'paper':
      return { theme: 'soft_ivory', pattern: bgPattern || 'blank' };
    case 'ruled':
      return { theme: 'soft_ivory', pattern: bgPattern || 'ruled' };
    case 'blackboard':
      return { theme: 'chalk_green', pattern: bgPattern || 'blank' };
    case 'grid':
      return { theme: 'royal_navy', pattern: bgPattern || 'square_grid' };
    case 'dots':
      return { theme: 'royal_navy', pattern: bgPattern || 'dots' };
    default:
      return { theme: 'royal_navy', pattern: bgPattern || 'dots' };
  }
}

export function isHexColorDark(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.52;
}

export function getThemeInfo(themeId: BoardThemeId, customHex?: string): {
  isDark: boolean;
  colorA: string;
  colorB?: string;
  suggestedPenColor: string;
} {
  if (themeId === 'custom' && customHex) {
    const dark = isHexColorDark(customHex);
    return {
      isDark: dark,
      colorA: customHex,
      suggestedPenColor: dark ? '#F5B942' : '#0B1220',
    };
  }
  const found = BOARD_THEMES.find((t) => t.id === themeId) || BOARD_THEMES[6]; // midnight_royal
  return {
    isDark: found.isDark,
    colorA: found.colorA,
    colorB: found.colorB,
    suggestedPenColor: found.suggestedPenColor,
  };
}

export const DEFAULT_FAVORITE_PENS: FavoritePenPreset[] = [
  { id: 'fav_1', label: 'Gold 4', tool: 'pen', color: '#F5B942', size: 4 },
  { id: 'fav_2', label: 'Red 3', tool: 'pen', color: '#EF4444', size: 3 },
  { id: 'fav_3', label: 'Cyan HL', tool: 'highlighter', color: '#38BDF8', size: 6 },
];

const FAVORITE_PENS_KEY = 'pk_sb_favorite_pens_v1';

export function loadFavoritePens(): FavoritePenPreset[] {
  try {
    const raw = localStorage.getItem(FAVORITE_PENS_KEY);
    if (!raw) return DEFAULT_FAVORITE_PENS;
    const parsed = JSON.parse(raw) as FavoritePenPreset[];
    if (Array.isArray(parsed) && parsed.length === 3) return parsed;
  } catch {
    // ignore
  }
  return DEFAULT_FAVORITE_PENS;
}

export function saveFavoritePens(presets: FavoritePenPreset[]): void {
  try {
    localStorage.setItem(FAVORITE_PENS_KEY, JSON.stringify(presets.slice(0, 3)));
  } catch {
    // ignore
  }
}

export const OVERLAY_KEYS = {
  toolbox: 'pk_overlay_toolbox_v2',
  pollControl: 'pk_overlay_poll_control_v2',
  chat: 'pk_overlay_chat_v2',
  result: 'pk_overlay_result_v2',
  leaderboard: 'pk_overlay_leaderboard_v2',
  miniTimer: 'pk_overlay_minitimer_v2',
} as const;

export type OverlayId = keyof typeof OVERLAY_KEYS;

export function getDefaultOverlayRect(id: OverlayId): OverlayRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
  const mobile = vw < 640;

  switch (id) {
    case 'toolbox':
      return {
        x: mobile ? 8 : 14,
        y: mobile ? Math.max(66, vh - 190) : 76,
        width: mobile ? Math.min(vw - 16, 390) : 320,
        height: mobile ? 172 : Math.min(vh - 150, 520),
        locked: false,
        collapsed: false,
      };
    case 'pollControl':
      return {
        x: Math.max(8, Math.round((vw - (mobile ? Math.min(vw - 16, 380) : 520)) / 2)),
        y: Math.max(54, vh - (mobile ? 116 : 74)),
        width: mobile ? Math.min(vw - 16, 380) : 520,
        height: mobile ? 104 : 60,
        locked: false,
      };
    case 'chat':
      return {
        x: Math.max(8, vw - (mobile ? Math.min(vw - 16, 340) : 360) - 14),
        y: mobile ? 66 : 76,
        width: mobile ? Math.min(vw - 16, 340) : 360,
        height: mobile ? Math.min(vh - 190, 420) : Math.min(vh - 165, 490),
        locked: false,
      };
    case 'result':
      return {
        x: Math.max(8, vw - (mobile ? Math.min(vw - 16, 350) : 410) - 18),
        y: mobile ? 72 : 82,
        width: mobile ? Math.min(vw - 16, 350) : 410,
        height: mobile ? Math.min(vh - 180, 410) : 440,
        locked: false,
      };
    case 'leaderboard':
      return {
        x: Math.max(8, vw - (mobile ? Math.min(vw - 16, 340) : 360) - 18),
        y: mobile ? 72 : 84,
        width: mobile ? Math.min(vw - 16, 340) : 360,
        height: mobile ? Math.min(vh - 180, 400) : 440,
        locked: false,
      };
    case 'miniTimer':
      return {
        x: Math.max(8, vw - 220),
        y: 72,
        width: 204,
        height: 112,
        locked: false,
      };
  }
}

export function clampOverlayRect(rect: OverlayRect, minW = 170, minH = 52): OverlayRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
  const width = Math.max(minW, Math.min(vw - 12, rect.width));
  const height = Math.max(minH, Math.min(vh - 12, rect.height));
  const x = Math.max(4, Math.min(Math.max(4, vw - width - 4), rect.x));
  const y = Math.max(4, Math.min(Math.max(4, vh - Math.min(height, 64) - 4), rect.y));
  return { ...rect, x, y, width, height };
}

export function loadOverlayRect(id: OverlayId): OverlayRect {
  try {
    const raw = localStorage.getItem(OVERLAY_KEYS[id]);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OverlayRect>;
      const base = getDefaultOverlayRect(id);
      if (
        typeof parsed.x === 'number' &&
        typeof parsed.y === 'number' &&
        typeof parsed.width === 'number' &&
        typeof parsed.height === 'number'
      ) {
        return clampOverlayRect({
          x: parsed.x,
          y: parsed.y,
          width: parsed.width,
          height: parsed.height,
          locked: Boolean(parsed.locked),
          collapsed: Boolean(parsed.collapsed),
        });
      }
      return base;
    }
  } catch {
    // ignore
  }
  return clampOverlayRect(getDefaultOverlayRect(id));
}

export function saveOverlayRect(id: OverlayId, rect: OverlayRect): void {
  try {
    localStorage.setItem(OVERLAY_KEYS[id], JSON.stringify(rect));
  } catch {
    // ignore
  }
}

export function resetAllOverlayRects(): Record<OverlayId, OverlayRect> {
  const keys = Object.keys(OVERLAY_KEYS) as OverlayId[];
  const out = {} as Record<OverlayId, OverlayRect>;
  for (const k of keys) {
    try {
      localStorage.removeItem(OVERLAY_KEYS[k]);
    } catch {
      // ignore
    }
    out[k] = clampOverlayRect(getDefaultOverlayRect(k));
  }
  return out;
}
