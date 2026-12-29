import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Icon, IconName, Text } from '../components/ui';
import { useBack } from '../platform/back';
import { COLORS, RADIUS, TOUCH } from '../theme';
import { Language } from '../types/models';

interface Slide {
  icon: IconName;
  title: [string, string];
  text: [string, string];
}

const SLIDES: Slide[] = [
  {
    icon: 'people',
    title: ['Find schemes for your family', 'കുടുംബത്തിനുള്ള പദ്ധതികൾ കണ്ടെത്താം'],
    text: ['See which government schemes each person may get, and why.', 'ഓരോരുത്തർക്കും ഏതൊക്കെ സർക്കാർ പദ്ധതികൾ കിട്ടാമെന്നും കാരണവും കാണാം.'],
  },
  {
    icon: 'calendar',
    title: ['Know what to do next', 'അടുത്തതായി ചെയ്യേണ്ടത് അറിയാം'],
    text: ['Vaccines, check-ups and missing documents are listed on one screen.', 'വാക്സിൻ, പരിശോധന, ബാക്കിയുള്ള രേഖകൾ എന്നിവ ഒറ്റ സ്ക്രീനിൽ.'],
  },
  {
    icon: 'chatbubbles',
    title: ['Ask in your own language', 'സ്വന്തം ഭാഷയിൽ ചോദിക്കാം'],
    text: ['Ask in English or Malayalam. The panchayat always makes the final decision.', 'മലയാളത്തിലോ ഇംഗ്ലീഷിലോ ചോദിക്കാം. അന്തിമ തീരുമാനം പഞ്ചായത്തിന്റേതാണ്.'],
  },
];

/** Three slides that explain the app before the first sign-in. */
export function WelcomeScreen({ lang, onLanguage, onDone }: { lang: Language; onLanguage: (lang: Language) => void; onDone: () => void }) {
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [at, setAt] = useState(0);
  const pages = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const tr = (en: string, ml: string) => (lang === 'ml' ? ml : en);
  const last = at === SLIDES.length - 1;
  useBack(true, onDone);

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <Button small kind="secondary" label={lang === 'en' ? 'മലയാളം' : 'English'} onPress={() => onLanguage(lang === 'en' ? 'ml' : 'en')} />
        <Pressable onPress={onDone} accessibilityRole="button" style={styles.skip}><Text v="strong" color={COLORS.brand}>{tr('Skip', 'ഒഴിവാക്കുക')}</Text></Pressable>
      </View>

      <View style={{ flex: 1 }} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        <ScrollView
          ref={pages}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={50}
          onScroll={(e) => { if (width > 0) setAt(Math.round(e.nativeEvent.contentOffset.x / width)); }}
        >
          {SLIDES.map((s) => (
            <View key={s.icon} style={[styles.slide, { width, height }]}>
              <View style={[styles.picture, height < 440 && styles.pictureSmall]}><Icon name={s.icon} size={height < 440 ? 40 : 72} color={COLORS.brand} /></View>
              <Text v="title" style={styles.center} accessibilityRole="header">{tr(...s.title)}</Text>
              <Text style={styles.center}>{tr(...s.text)}</Text>
            </View>
          ))}
        </ScrollView>
      </View>

      <View style={styles.bottom}>
        <View style={styles.dots} accessible accessibilityLabel={tr(`Slide ${at + 1} of ${SLIDES.length}`, `${SLIDES.length}-ൽ ${at + 1}`)}>
          {SLIDES.map((s, i) => <View key={s.icon} style={[styles.dot, i === at && styles.dotOn]} />)}
        </View>
        <Button label={last ? tr('Get started', 'തുടങ്ങാം') : tr('Next', 'അടുത്തത്')} onPress={() => (last ? onDone() : pages.current?.scrollTo({ x: width * (at + 1), animated: true }))} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  skip: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  slide: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  picture: { width: 144, height: 144, marginBottom: 16, borderRadius: RADIUS.pill, backgroundColor: COLORS.brandTint, alignItems: 'center', justifyContent: 'center' },
  pictureSmall: { width: 80, height: 80, marginBottom: 0 },
  center: { textAlign: 'center', maxWidth: 360 },
  bottom: { width: '100%', maxWidth: 460, alignSelf: 'center', padding: 24, gap: 24 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: RADIUS.pill, backgroundColor: COLORS.lineStrong },
  dotOn: { width: 24, backgroundColor: COLORS.accent },
});
