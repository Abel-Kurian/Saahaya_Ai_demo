import { Platform } from 'react-native';

export const COLORS = {
  brand: '#0F5C54',
  brandDark: '#0A3B36',
  brandTint: '#E6F0EE',
  ink: '#15211F',
  text: '#33423F',
  muted: '#5C6B68',
  bg: '#F4F6F5',
  surface: '#FFFFFF',
  sunken: '#F0F3F2',
  line: '#DFE5E3',
  lineStrong: '#C3CDCA',
  success: '#1B6E46',
  successTint: '#E5F3EB',
  warning: '#8A5207',
  warningTint: '#FCF1DE',
  danger: '#AE2A20',
  dangerTint: '#FBEAE8',
  info: '#1D5A9C',
  infoTint: '#E7F0F9',
};

export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

export const TONES: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: COLORS.muted, bg: COLORS.sunken },
  brand: { fg: COLORS.brand, bg: COLORS.brandTint },
  success: { fg: COLORS.success, bg: COLORS.successTint },
  warning: { fg: COLORS.warning, bg: COLORS.warningTint },
  danger: { fg: COLORS.danger, bg: COLORS.dangerTint },
  info: { fg: COLORS.info, bg: COLORS.infoTint },
};

export const RADIUS = { sm: 6, md: 10, pill: 999 };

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
