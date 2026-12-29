import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  KeyboardTypeOptions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text as RNText,
  TextInput,
  TextProps,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { COLORS, FONT, RADIUS, SHADOW, Tone, TONES, TOUCH, WIDE } from '../theme';
import { useLanguage } from '../utils/i18n';
import { useBottomInset } from './SafeArea';

export type IconName = keyof typeof Ionicons.glyphMap;

// ---------- Type ----------
/** Quiet text on the dark panel. */
const ON_DARK = '#B9D5D0';

type Variant = 'title' | 'heading' | 'strong' | 'body' | 'small' | 'number';

export function Text({ v = 'body', color, style, ...rest }: TextProps & { v?: Variant; color?: string }) {
  return <RNText {...rest} style={[text[v], color ? { color } : null, style]} />;
}

const text = StyleSheet.create({
  title: { fontFamily: FONT, fontSize: 24, lineHeight: 32, fontWeight: '700', color: COLORS.ink },
  heading: { fontFamily: FONT, fontSize: 18, lineHeight: 26, fontWeight: '700', color: COLORS.ink },
  strong: { fontFamily: FONT, fontSize: 16, lineHeight: 24, fontWeight: '600', color: COLORS.ink },
  body: { fontFamily: FONT, fontSize: 16, lineHeight: 24, color: COLORS.text },
  small: { fontFamily: FONT, fontSize: 14, lineHeight: 20, color: COLORS.muted },
  number: { fontFamily: FONT, fontSize: 26, lineHeight: 34, fontWeight: '700', color: COLORS.ink, fontVariant: ['tabular-nums'] },
});

export function Icon({ name, size = 20, color = COLORS.muted }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

// ---------- Layout ----------
export function useWide() {
  return useWindowDimensions().width >= WIDE;
}

export function Screen({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) {
  const wide = useWide();
  return (
    <ScrollView style={ui.screen} contentContainerStyle={wide ? ui.screenWide : ui.screenPhone} keyboardShouldPersistTaps="handled">
      <View style={{ width: '100%', maxWidth: narrow ? 720 : 1080 }}>{children}</View>
    </ScrollView>
  );
}

export function PageHeader({ title, subtitle, action, onBack }: { title: string; subtitle?: string; action?: React.ReactNode; onBack?: () => void }) {
  const { lang, tr } = useLanguage();
  return (
    <View style={ui.pageHeader}>
      {onBack && (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={tr('Back', 'പിന്നോട്ട്')} style={ui.back}>
          <Icon name="arrow-back" size={22} color={COLORS.ink} />
        </Pressable>
      )}
      <View style={[ui.pageTitle, lang === 'ml' && { flexBasis: 200 }]}>
        <Text v="title" accessibilityRole="header">{title}</Text>
        {!!subtitle && <Text v="small" style={{ fontSize: 14 }}>{subtitle}</Text>}
      </View>
      {action}
    </View>
  );
}

export function Card({ children, style, flush }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; flush?: boolean }) {
  return <View style={[ui.card, flush && { padding: 0, overflow: 'hidden' }, style]}>{children}</View>;
}

export function Section({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <View style={ui.sectionHead}>
        <View style={{ flex: 1 }}>
          <Text v="heading" accessibilityRole="header">{title}</Text>
          {!!note && <Text v="small">{note}</Text>}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Columns({ children }: { children: React.ReactNode }) {
  const wide = useWide();
  return (
    <View style={wide ? { flexDirection: 'row', gap: 20, alignItems: 'flex-start' } : undefined}>
      {React.Children.map(children, (c) => (c ? <View style={wide ? { flex: 1, minWidth: 0 } : undefined}>{c}</View> : null))}
    </View>
  );
}

export function Row({ children, style, gap = 8, wrap }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

/** The dark panel that opens a staff page: the one thing to look at first. */
export function Hero({ label, title, note, children }: { label: string; title: string; note?: string; children?: React.ReactNode }) {
  return (
    <View style={ui.hero}>
      <Text v="small" color={ON_DARK}>{label}</Text>
      <Text v="title" color="#FFFFFF" accessibilityRole="header">{title}</Text>
      {!!note && <Text v="small" color={ON_DARK}>{note}</Text>}
      {children}
    </View>
  );
}

/** A row inside the dark panel. */
export function HeroRow({ icon, text, end, onPress }: { icon?: IconName; text: string; end?: string; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'button' : undefined} style={({ pressed }) => [ui.heroRow, pressed && { opacity: 0.7 }]}>
      {icon && <Icon name={icon} color="#FFFFFF" />}
      <Text style={{ flex: 1 }} color="#FFFFFF">{text}</Text>
      {!!end && <Text v="strong" color="#FFFFFF">{end}</Text>}
      {onPress && <Icon name="chevron-forward" size={18} color={ON_DARK} />}
    </Pressable>
  );
}

/** One short row in a card. Tapping it shows the details and buttons. */
export function Fold({ title, note, badge, icon, first, startOpen = false, children }: { title: string; note?: string; badge?: React.ReactNode; icon?: { name: IconName; tone: Tone }; first?: boolean; startOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  // Malayalam words are long, so the badge goes under them instead of squeezing them.
  const below = useLanguage().lang === 'ml';
  return (
    <View style={!first && { borderTopWidth: 1, borderTopColor: COLORS.line }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title} style={({ pressed }) => [ui.foldHead, pressed && { backgroundColor: COLORS.sunken }]}>
        {icon && <View style={[ui.foldIcon, { backgroundColor: TONES[icon.tone].bg }]}><Icon name={icon.name} size={22} color={TONES[icon.tone].fg} /></View>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text v="strong">{title}</Text>
          {!!note && <Text v="small">{note}</Text>}
          {below && !!badge && <View style={{ flexDirection: 'row', marginTop: 4 }}>{badge}</View>}
        </View>
        {!below && badge}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} />
      </Pressable>
      {open && children}
    </View>
  );
}

const PAGE = 30;

/** Draws a long list a page at a time, which keeps cheap phones responsive. */
export function useShowMore<T>(rows: T[]): { shown: T[]; more: React.ReactNode } {
  const { tr } = useLanguage();
  const [count, setCount] = useState(PAGE);
  const left = rows.length - count;
  return {
    shown: rows.slice(0, count),
    more: left > 0 ? <Button kind="quiet" label={tr(`Show more (${left} left)`, `കൂടുതൽ കാണിക്കുക (${left})`)} onPress={() => setCount(count + PAGE)} /> : null,
  };
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: COLORS.line }} />;
}

// ---------- Controls ----------
interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  small?: boolean;
  grow?: boolean;
}

export function Button({ label, onPress, kind = 'primary', icon, disabled, small, grow }: ButtonProps) {
  const fg = kind === 'primary' || kind === 'danger' ? '#FFFFFF' : COLORS.brand;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        ui.button,
        small && ui.buttonSmall,
        kind === 'primary' && { backgroundColor: COLORS.brand },
        kind === 'danger' && { backgroundColor: COLORS.danger },
        kind === 'secondary' && { backgroundColor: COLORS.surface, borderColor: COLORS.lineStrong },
        grow && { flex: 1 },
        pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
        disabled && { opacity: 0.45 },
      ]}
    >
      {icon && <Icon name={icon} size={small ? 16 : 18} color={fg} />}
      <Text v="strong" color={fg} style={small ? { fontSize: 14, lineHeight: 20 } : undefined}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  return (
    <View style={[ui.badge, { backgroundColor: TONES[tone].bg }]}>
      {icon && <Icon name={icon} size={13} color={TONES[tone].fg} />}
      <Text style={ui.badgeText} color={TONES[tone].fg}>{label}</Text>
    </View>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
}

/** A row of choices. One, or several with `multiple`. */
export function Chips<T extends string>({ options, value, onChange, label }: { options: Option<T>[]; value: T | T[] | undefined; onChange: (v: T) => void; label?: string }) {
  const multiple = Array.isArray(value);
  const selected = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <View style={ui.chips} accessibilityRole={multiple ? undefined : 'radiogroup'} accessibilityLabel={label}>
      {options.map((o) => {
        const on = selected(o.value);
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole={multiple ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: on }}
            style={[ui.chip, on && { backgroundColor: COLORS.brandTint, borderColor: COLORS.brand }]}
          >
            {on && multiple && <Icon name="checkmark" size={15} color={COLORS.brand} />}
            <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: on ? '600' : '400' }} color={on ? COLORS.brand : COLORS.text}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Chips for a long list of people or families: a few at a time, with a search box. */
export function SearchChips<T extends string>({ options, value, onChange, label }: { options: Option<T>[]; value: T | undefined; onChange: (v: T) => void; label: string }) {
  const { tr } = useLanguage();
  const [query, setQuery] = useState('');
  const found = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const shown = found.slice(0, 6);
  const chosen = options.find((o) => o.value === value);
  if (chosen && !shown.includes(chosen)) shown.unshift(chosen);
  return (
    <View style={{ gap: 10 }}>
      {options.length > 6 && <Input icon="search" label={label} placeholder={label} value={query} onChange={setQuery} />}
      <Chips options={shown} value={value} onChange={onChange} />
      {found.length > 6 && <Text v="small">{tr(`${found.length} in the list. Type a name to find more.`, `പട്ടികയിൽ ${found.length} പേർ. കൂടുതൽ കാണാൻ പേര് ടൈപ്പ് ചെയ്യുക.`)}</Text>}
      {found.length === 0 && <Text v="small">{tr('No one with that name.', 'ആ പേരിൽ ആരുമില്ല.')}</Text>}
    </View>
  );
}

export function Tabs<T extends string>({ options, value, onChange }: { options: (Option<T> & { count?: number })[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={ui.tabs} contentContainerStyle={{ gap: 4, flexGrow: 1 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[ui.tab, on && { borderBottomColor: COLORS.brand }]}>
            <Text v="strong" color={on ? COLORS.brand : COLORS.muted}>{o.label}</Text>
            {!!o.count && (
              <View style={[ui.count, on && { backgroundColor: COLORS.brandTint }]}>
                <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: '600' }} color={on ? COLORS.brand : COLORS.muted}>{o.count}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <Text v="strong" style={{ fontSize: 14, marginBottom: 6 }}>{label}</Text>
      {children}
      {!!error && <Text v="small" color={COLORS.danger} style={{ marginTop: 4 }} accessibilityLiveRegion="polite">{error}</Text>}
      {!!hint && !error && <Text v="small" style={{ marginTop: 4 }}>{hint}</Text>}
    </View>
  );
}

interface InputProps {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
  keyboard?: KeyboardTypeOptions;
  maxLength?: number;
  multiline?: boolean;
  invalid?: boolean;
  icon?: IconName;
  onSubmit?: () => void;
  /** Usernames: no capital letters or spelling correction. */
  username?: boolean;
}

export function Input({ username, value, onChange, label, placeholder, keyboard, maxLength, multiline, invalid, icon, onSubmit }: InputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[ui.input, focused && { borderColor: COLORS.brand, borderWidth: 2, paddingHorizontal: 11 }, invalid && { borderColor: COLORS.danger }, multiline && { alignItems: 'flex-start' }]}>
      {icon && <Icon name={icon} size={18} />}
      <TextInput
        style={[ui.inputText, NO_OUTLINE, multiline && { minHeight: 88, textAlignVertical: 'top' }]}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={COLORS.muted}
        keyboardType={keyboard}
        maxLength={maxLength}
        multiline={multiline}
        autoCapitalize={username ? 'none' : undefined}
        autoCorrect={username ? false : undefined}
        autoComplete={username ? 'username' : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmit}
        submitBehavior={multiline ? undefined : 'submit'}
      />
    </View>
  );
}

/** The field draws its own focus border, so the browser's is not needed as well. */
export const NO_OUTLINE = Platform.OS === 'web' ? ({ outlineWidth: 0 } as object) : null;

export type Answer = 'yes' | 'no' | 'unknown';

/** Yes / No / Not asked. "Not asked" is kept apart from "No" so the rules engine can tell the difference. */
export function YesNo({ value, onChange, label, allowUnknown = true }: { value: boolean | undefined; onChange: (v: boolean | undefined) => void; label: string; allowUnknown?: boolean }) {
  const { tr } = useLanguage();
  const options: Option<Answer>[] = [
    { value: 'yes', label: tr('Yes', 'അതെ') },
    { value: 'no', label: tr('No', 'അല്ല') },
  ];
  if (allowUnknown) options.push({ value: 'unknown', label: tr('Not asked', 'ചോദിച്ചിട്ടില്ല') });
  return (
    <Chips
      label={label}
      options={options}
      value={value === undefined ? 'unknown' : value ? 'yes' : 'no'}
      onChange={(v) => onChange(v === 'unknown' ? undefined : v === 'yes')}
    />
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable onPress={() => onChange(!checked)} accessibilityRole="checkbox" accessibilityState={{ checked }} style={ui.check}>
      <Icon name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? COLORS.brand : COLORS.muted} />
      <Text style={{ flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

// ---------- Feedback ----------
const BANNER_ICON: Record<Tone, IconName> = {
  neutral: 'information-circle-outline', brand: 'information-circle-outline', info: 'information-circle-outline',
  success: 'checkmark-circle-outline', warning: 'alert-circle-outline', danger: 'warning-outline',
};

export function Banner({ tone = 'info', children, action }: { tone?: Tone; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <View style={[ui.banner, { backgroundColor: TONES[tone].bg }]}>
      <Icon name={BANNER_ICON[tone]} size={20} color={TONES[tone].fg} />
      <View style={{ flex: 1, gap: 8 }}>
        {typeof children === 'string' ? <Text style={{ fontSize: 14, lineHeight: 20 }} color={COLORS.ink}>{children}</Text> : children}
        {action}
      </View>
    </View>
  );
}

export function Empty({ icon, title, note }: { icon: IconName; title: string; note?: string }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 32 }}>
      <Icon name={icon} size={28} />
      <Text v="strong" style={{ marginTop: 8, textAlign: 'center' }}>{title}</Text>
      {!!note && <Text v="small" style={{ textAlign: 'center', marginTop: 2 }}>{note}</Text>}
    </Card>
  );
}

export function Stat({ label, value, tone, note }: { label: string; value: number | string; tone?: Tone; note?: string }) {
  return (
    <View style={ui.stat}>
      <Text v="small" color={COLORS.text}>{label}</Text>
      <Text v="number" color={tone ? TONES[tone].fg : undefined}>{value}</Text>
      {!!note && <Text v="small">{note}</Text>}
    </View>
  );
}

export function Stats({ children }: { children: React.ReactNode }) {
  return <View style={ui.stats}>{children}</View>;
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return (
    <View style={[ui.avatar, { width: size, height: size }]}>
      <Text v="strong" color={COLORS.brand} style={{ fontSize: size * 0.36 }}>{initials}</Text>
    </View>
  );
}

/** A panel over the page: slides up on a phone, centred on a wide screen. */
export function Sheet({ visible, title, onClose, children, footer }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const wide = useWide();
  const bottom = useBottomInset();
  const { tr } = useLanguage();
  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={[ui.scrim, wide && { justifyContent: 'center', padding: 32 }]}>
        <View style={[ui.sheet, wide ? { borderRadius: 14, maxHeight: '90%' } : { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '94%', paddingBottom: bottom }]} accessibilityViewIsModal>
          <View style={ui.sheetHead}>
            <Text v="heading" style={{ flex: 1, fontSize: 18 }} accessibilityRole="header">{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Close', 'അടയ്ക്കുക')} style={ui.back}>
              <Icon name="close" size={22} color={COLORS.ink} />
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">{children}</ScrollView>
          {footer && <View style={ui.sheetFoot}>{footer}</View>}
        </View>
      </View>
    </Modal>
  );
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  screenPhone: { padding: 16, paddingBottom: 40, alignItems: 'center' },
  screenWide: { paddingHorizontal: 32, paddingVertical: 28, alignItems: 'center' },
  pageHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 20 },
  pageTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  back: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.line, padding: 16, marginBottom: 12, ...SHADOW },
  hero: { backgroundColor: COLORS.brandDark, borderRadius: RADIUS.md + 4, padding: 20, marginBottom: 20 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.16)' },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 64 },
  foldIcon: { width: 40, height: 40, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginBottom: 10 },
  button: {
    minHeight: TOUCH, paddingHorizontal: 16, borderRadius: RADIUS.sm + 2, borderWidth: 1, borderColor: 'transparent',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  buttonSmall: { minHeight: TOUCH, paddingHorizontal: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADIUS.sm },
  badgeText: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: TOUCH, paddingHorizontal: 14, borderRadius: RADIUS.pill,
    borderWidth: 1, borderColor: COLORS.lineStrong, backgroundColor: COLORS.surface,
  },
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: COLORS.line, marginBottom: 16 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: TOUCH, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  count: { minWidth: 20, paddingHorizontal: 6, paddingVertical: 1, borderRadius: RADIUS.pill, backgroundColor: COLORS.sunken, alignItems: 'center' },
  input: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH, paddingHorizontal: 12, borderRadius: RADIUS.sm + 2,
    borderWidth: 1, borderColor: COLORS.lineStrong, backgroundColor: COLORS.surface,
  },
  inputText: { flex: 1, minWidth: 0, fontFamily: FONT, fontSize: 16, color: COLORS.ink, paddingVertical: 10 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: TOUCH },
  banner: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: RADIUS.md, marginBottom: 12 },
  stats: {
    flexDirection: 'row', flexWrap: 'wrap', backgroundColor: COLORS.surface, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.line,
    marginBottom: 24, paddingVertical: 6, ...SHADOW,
  },
  stat: { flexGrow: 1, flexBasis: 140, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { borderRadius: RADIUS.pill, backgroundColor: COLORS.brandTint, alignItems: 'center', justifyContent: 'center' },
  scrim: { flex: 1, backgroundColor: 'rgba(12, 28, 25, 0.5)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 600, backgroundColor: COLORS.surface, overflow: 'hidden' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  sheetFoot: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: COLORS.line },
});
