export type KomaThemeId = 'axon';

export interface KomaTheme {
  id: KomaThemeId;
  accent: string;
  accentRgb: string;
  accentLight: string;
  accentDeep: string;
  ambientRgb: string;
  gradient: string;
  gold: string;
  goldRgb: string;
  goldDeepRgb: string;
}

/** Official AXON signature theme (obsidian + ultraviolet gradient). */
export const AXON_THEME: KomaTheme = {
  id: 'axon',
  accent: '#9474FD',
  accentRgb: '148, 116, 253',
  accentLight: '#C9B6FF',
  accentDeep: '#5B35D5',
  ambientRgb: '104, 71, 217',
  gradient: 'linear-gradient(135deg, #4D2FB5 0%, #7C58F5 48%, #B79CFF 100%)',
  gold: '#C9B6FF',
  goldRgb: '148, 116, 253',
  goldDeepRgb: '77, 47, 181',
};

export function applyKomaTheme(): KomaTheme {
  const theme = AXON_THEME;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--koma-accent', theme.accent);
    root.style.setProperty('--koma-accent-rgb', theme.accentRgb);
    root.style.setProperty('--koma-accent-light', theme.accentLight);
    root.style.setProperty('--koma-accent-deep', theme.accentDeep);
    root.style.setProperty('--koma-ambient-rgb', theme.ambientRgb);
    root.style.setProperty('--koma-gradient', theme.gradient);
    root.style.setProperty('--koma-gold', theme.gold);
    root.style.setProperty('--koma-gold-rgb', theme.goldRgb);
    root.style.setProperty('--koma-gold-deep-rgb', theme.goldDeepRgb);
    root.style.setProperty('--koma-prim-amber-400', theme.accent);
    root.dataset.komaTheme = theme.id;
  }
  return theme;
}
