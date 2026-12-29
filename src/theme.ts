import { Platform } from 'react-native';

export const COLORS = {
  brand: '#0F766E',
  brandDark: '#134E4A',
  /** For small marks only. White text on it is too hard to read. */
  accent: '#F97362',
  brandTint: '#E6F5F3',
  ink: '#0F172A',
  text: '#1E293B',
  muted: '#64748B',
  bg: '#F8FAFC',
  surface: '#FFFFFF',
  sunken: '#F1F5F9',
  line: '#E2E8F0',
  lineStrong: '#CBD5E1',
  success: '#15803D',
  successTint: '#EAF8EF',
  warning: '#B45309',
  warningTint: '#FFF7E6',
  danger: '#DC2626',
  dangerTint: '#FFF5F5',
  info: '#1D5A9C',
  infoTint: '#E7F0F9',
};

export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

export const TONES: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: COLORS.text, bg: COLORS.sunken },
  brand: { fg: COLORS.brand, bg: COLORS.brandTint },
  success: { fg: COLORS.success, bg: COLORS.successTint },
  warning: { fg: COLORS.warning, bg: COLORS.warningTint },
  danger: { fg: COLORS.danger, bg: COLORS.dangerTint },
  info: { fg: COLORS.info, bg: COLORS.infoTint },
};

export const RADIUS = { sm: 10, md: 16, pill: 999 };

/** The soft shadow under cards. */
export const SHADOW = { boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)' };

/** Smallest comfortable touch target. */
export const TOUCH = 44;

/** Width at which the sidebar replaces the bottom tabs. */
export const WIDE = 900;

/** On Windows and the web, Malayalam needs a font that has it. Phones choose one by themselves. */
export const FONT = Platform.select({
  web: '"Segoe UI", "Nirmala UI", system-ui, -apple-system, Roboto, "Noto Sans Malayalam", "Manjari", sans-serif',
  default: undefined,
});
export const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
