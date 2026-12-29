import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chips, Empty, Icon, Input, Screen, SearchChips, Text } from '../components/ui';
import { allCareEvents } from '../engine/careSchedule';
import { generateChatbotReply, grievanceCategory } from '../engine/chatbotEngine';
import { activeRuleFor, evaluateMemberAllSchemes } from '../engine/eligibilityEngine';
import { officialText } from '../engine/officialText';
import { scopeData } from '../engine/permissions';
import { addGrievance, newId } from '../store/actions';
import { useStore } from '../store/AppStore';
import { COLORS, RADIUS, TOUCH } from '../theme';
import { ChatMessage } from '../types/models';
import { formatDate } from '../utils/dates';
import { useLanguage } from '../utils/i18n';

export function ChatbotScreen() {
  const { data, today, session, run } = useStore();
  const { lang, tr } = useLanguage();
  const [householdId, setHouseholdId] = useState<string>(session.householdId ?? data.households[0]?.id ?? '');
  const [picking, setPicking] = useState(false);
  const people = data.members.filter((m) => m.householdId === householdId);
  const [memberId, setMemberId] = useState<string | undefined>(people[0]?.id);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lastSchemeId, setLastSchemeId] = useState<string>();
  const [suggest, setSuggest] = useState<string[]>();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const member = people.find((m) => m.id === memberId) ?? people[0];
  const household = data.households.find((h) => h.id === householdId);

  // After a scheme is explained, offer the next questions about it.
  const prompts = suggest ?? (lastSchemeId ? [
    tr('Who can get it?', 'ആർക്ക് കിട്ടും?'),
    tr('Which documents?', 'എന്തൊക്കെ രേഖകൾ?'),
    tr('Where do I apply?', 'എവിടെ അപേക്ഷിക്കണം?'),
    tr('All schemes', 'എല്ലാ പദ്ധതികളും'),
  ] : [
    tr('Explain Widow Pension', 'വിധവാ പെൻഷൻ എന്താണ്?'),
    tr('Which schemes match?', 'ഏതൊക്കെ പദ്ധതി?'),
    tr('Next vaccine due', 'അടുത്ത വാക്സിൻ'),
    tr('Can I get two pensions?', 'രണ്ട് പെൻഷൻ കിട്ടുമോ?'),
    tr('Application status', 'അപേക്ഷയുടെ നില'),
  ]);

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text) return;
    // The engine gets this household's records only, whoever is signed in.
    const one = scopeData(data, { role: 'CITIZEN', name: '', householdId });
    const reply = generateChatbotReply(text, {
      language: lang, schemes: data.schemes, household, householdMembers: one.members, member,
      results: member && household ? evaluateMemberAllSchemes(member, household, data.schemes, data.rules, { today, householdMembers: one.members }) : [],
      docsByScheme: Object.fromEntries(data.schemes.map((s) => [s.id, activeRuleFor(s.id, data.rules, today)?.docs ?? []])),
      events: allCareEvents(one, today), applications: one.applications, lastSchemeId,
    });
    if (reply.schemeId) setLastSchemeId(reply.schemeId);
    setSuggest(reply.suggest);
    if (reply.grievanceText && household) run((d, t) => addGrievance(d, t, { householdId: household.id, category: grievanceCategory(reply.grievanceText!), text: reply.grievanceText! }));
    const time = new Date().toTimeString().slice(0, 5);
    setMessages((m) => [...m, { id: newId('msg'), sender: 'user', text, timestamp: time }, { id: newId('msg'), sender: 'bot', text: reply.text, tag: reply.tag, timestamp: time, official: reply.schemeId ? officialText(reply.schemeId, text) : undefined }]);
    if (!raw) setInput('');
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  };

  const changeHousehold = (id: string) => {
    setHouseholdId(id);
    setMemberId(data.members.find((m) => m.householdId === id)?.id);
    // A new family must not see the last one's conversation.
    setMessages([]);
    setLastSchemeId(undefined);
    setSuggest(undefined);
    setPicking(false);
  };

  if (!household) {
    return (
      <Screen narrow>
        <Empty icon="chatbubbles-outline" title={tr('No family records to answer from', 'ഉത്തരം നൽകാൻ കുടുംബ വിവരങ്ങളില്ല')} note={tr('A household has to be registered first. In an emergency, call 108.', 'ആദ്യം ഒരു കുടുംബത്തെ ചേർക്കണം. അടിയന്തര സാഹചര്യത്തിൽ 108 വിളിക്കുക.')} />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: COLORS.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.context}>
        <View style={styles.inner}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text v="heading">{tr('Assistant', 'സഹായി')}</Text>
              <Text v="small">{household ? tr(`Answering for ${member?.name}, ${household.headName}’s household`, `${household.headName} – കുടുംബം, ${member?.name}`) : ''}</Text>
            </View>
            {!session.householdId && <Button small kind="quiet" label={picking ? tr('Close', 'അടയ്ക്കുക') : tr('Change family', 'കുടുംബം മാറ്റുക')} onPress={() => setPicking(!picking)} />}
          </View>
          {picking && <SearchChips label={tr('Find a family', 'കുടുംബം തിരയുക')} options={data.households.map((h) => ({ value: h.id, label: h.headName }))} value={householdId} onChange={changeHousehold} />}
          {people.length > 1 && !picking && <Chips options={people.map((m) => ({ value: m.id, label: m.name }))} value={member?.id} onChange={setMemberId} />}
        </View>
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={styles.chat}>
        <View style={styles.inner}>
          <View style={styles.bot}>
            <Text>{tr('Ask about schemes, documents, vaccine dates or an application, in your own words. I answer from this family’s records and official pages. I can’t decide eligibility or give medical advice.', 'പദ്ധതികൾ, രേഖകൾ, വാക്സിൻ തീയതി, അപേക്ഷ എന്നിവയെക്കുറിച്ച് ചോദിക്കാം. ഈ കുടുംബത്തിന്റെ രേഖകളിൽ നിന്നാണ് ഉത്തരം. അർഹത തീരുമാനിക്കാനോ വൈദ്യോപദേശം നൽകാനോ കഴിയില്ല.')}</Text>
          </View>
          {messages.map((m) => {
            const urgent = m.tag === 'EMERGENCY';
            const line = m.text.includes('14416') ? '14416' : '108';
            return (
              <View key={m.id} style={m.sender === 'user' ? styles.user : [styles.bot, urgent && styles.urgent]}>
                <Text selectable color={m.sender === 'user' ? '#FFFFFF' : urgent ? COLORS.danger : undefined}>{m.text}</Text>
                {m.official && (
                  <View style={styles.official}>
                    <Text v="small">{tr(`From the official page, checked ${formatDate(m.official.checked)}`, `ഔദ്യോഗിക പേജിൽ നിന്ന് (${formatDate(m.official.checked, 'ml')})`)}</Text>
                    {m.official.lines.map((line) => <Text key={line} selectable style={{ fontSize: 14 }}>{`“${line}”`}</Text>)}
                    <Text v="small">{m.official.publisher}</Text>
                    <Button small kind="quiet" icon="open-outline" label={tr('Open the official page', 'ഔദ്യോഗിക പേജ് തുറക്കുക')} onPress={() => { Linking.openURL(m.official!.url).catch(() => undefined); }} />
                  </View>
                )}
                {urgent && <View style={{ marginTop: 10 }}><Button kind="danger" icon="call" label={tr(`Call ${line}`, `${line} വിളിക്കുക`)} onPress={() => { Linking.openURL(`tel:${line}`).catch(() => undefined); }} /></View>}
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={styles.composer}>
        <View style={styles.inner}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            {prompts.map((p) => (
              <Pressable key={p} onPress={() => send(p)} accessibilityRole="button" style={styles.prompt}>
                <Text style={{ fontSize: 14 }} color={COLORS.brand}>{p}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Input label={tr('Your question', 'നിങ്ങളുടെ ചോദ്യം')} placeholder={tr('Type a question', 'ചോദ്യം ടൈപ്പ് ചെയ്യുക')} value={input} onChange={setInput} onSubmit={() => send()} /></View>
            <Pressable onPress={() => send()} accessibilityRole="button" accessibilityLabel={tr('Send', 'അയയ്ക്കുക')} style={styles.send}><Icon name="send" size={18} color="#FFFFFF" /></Pressable>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  context: { backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.line, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center' },
  inner: { width: '100%', maxWidth: 760, gap: 10 },
  chat: { padding: 16, alignItems: 'center' },
  bot: { alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line, borderRadius: RADIUS.md, borderBottomLeftRadius: 4, padding: 14 },
  official: { marginTop: 10, paddingTop: 10, gap: 6, borderTopWidth: 1, borderTopColor: COLORS.line },
  urgent: { backgroundColor: COLORS.dangerTint, borderColor: COLORS.danger },
  user: { alignSelf: 'flex-end', maxWidth: '80%', backgroundColor: COLORS.brand, borderRadius: RADIUS.md, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  composer: { backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.line, padding: 12, alignItems: 'center' },
  prompt: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 14, borderRadius: RADIUS.pill, backgroundColor: COLORS.brandTint },
  send: { width: TOUCH, height: TOUCH, borderRadius: RADIUS.sm + 2, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' },
});
