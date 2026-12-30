import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Chips, Empty, Icon, Input, Screen, Text } from '../components/ui';
import { allCareEvents } from '../engine/careSchedule';
import { ChatMemory, generateChatbotReply } from '../engine/chatbotEngine';
import { HELPLINES } from '../engine/helplines';
import { activeRuleFor, evaluateMemberAllSchemes } from '../engine/eligibilityEngine';
import { scopeData } from '../engine/permissions';
import { addGrievance, newId } from '../store/actions';
import { useStore } from '../store/AppStore';
import { COLORS, RADIUS, TOUCH } from '../theme';
import { ChatMessage } from '../types/models';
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
  /** What the talk is about, so "how much is it?" makes sense. On screen only, never saved. */
  const [memory, setMemory] = useState<ChatMemory>({});
  const clear = () => {
    setMessages([]);
    setMemory({});
  };
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const member = people.find((m) => m.id === memberId) ?? people[0];
  const household = data.households.find((h) => h.id === householdId);

  const prompts = [
    tr('Phone numbers for help', 'സഹായത്തിന് ഫോൺ നമ്പർ'),
    tr('Which schemes match?', 'ഏതൊക്കെ പദ്ധതി?'),
    tr('Next vaccine due', 'അടുത്ത വാക്സിൻ'),
    tr('Application status', 'അപേക്ഷയുടെ നില'),
  ];

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text) return;
    // The engine gets this household's records only, whoever is signed in.
    const one = scopeData(data, { role: 'CITIZEN', name: '', householdId });
    const reply = generateChatbotReply(text, {
      language: lang, schemes: data.schemes, household, householdMembers: one.members, member,
      results: member && household ? evaluateMemberAllSchemes(member, household, data.schemes, data.rules, { today, householdMembers: one.members }) : [],
      rulesByScheme: Object.fromEntries(data.schemes.map((s) => [s.id, activeRuleFor(s.id, data.rules, today)])),
      docsByScheme: Object.fromEntries(data.schemes.map((s) => [s.id, activeRuleFor(s.id, data.rules, today)?.docs ?? []])),
      events: allCareEvents(one, today), applications: one.applications,
    }, memory);
    setMemory(reply.memory);
    if (reply.grievanceText && household) run((d, t) => addGrievance(d, t, { householdId: household.id, category: 'Delay', text: reply.grievanceText! }));
    const time = new Date().toTimeString().slice(0, 5);
    setMessages((m) => [...m, { id: newId('msg'), sender: 'user', text, timestamp: time }, { id: newId('msg'), sender: 'bot', text: reply.text, tag: reply.tag, calls: reply.calls, asks: reply.asks, timestamp: time }]);
    if (!raw) setInput('');
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  };

  const changeHousehold = (id: string) => {
    setHouseholdId(id);
    setMemberId(data.members.find((m) => m.householdId === id)?.id);
    // A new family must not see the last one's conversation.
    clear();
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
            {messages.length > 0 && <Button small kind="quiet" label={tr('Clear chat', 'ചാറ്റ് മായ്ക്കുക')} onPress={clear} />}
            {!session.householdId && <Button small kind="quiet" label={picking ? tr('Close', 'അടയ്ക്കുക') : tr('Change family', 'കുടുംബം മാറ്റുക')} onPress={() => setPicking(!picking)} />}
          </View>
          {picking && <Chips options={data.households.map((h) => ({ value: h.id, label: h.headName }))} value={householdId} onChange={changeHousehold} />}
          {people.length > 1 && !picking && <Chips options={people.map((m) => ({ value: m.id, label: m.name }))} value={member?.id} onChange={(id) => { setMemberId(id); setMemory({}); }} />}
        </View>
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={styles.chat}>
        <View style={styles.inner}>
          <View style={styles.bot}>
            <Text>{tr('Hello! Ask me about schemes, documents, vaccine dates or an application, or for a number to call for help. You can type in English, Malayalam, or Malayalam in English letters. I can’t decide eligibility or give medical advice.', 'നമസ്കാരം! പദ്ധതികൾ, രേഖകൾ, വാക്സിൻ തീയതി, അപേക്ഷ എന്നിവയെക്കുറിച്ചോ സഹായത്തിന് വിളിക്കാനുള്ള നമ്പറോ ചോദിക്കാം. മലയാളത്തിലോ ഇംഗ്ലീഷിലോ മംഗ്ലീഷിലോ എഴുതാം. അർഹത തീരുമാനിക്കാനോ വൈദ്യോപദേശം നൽകാനോ കഴിയില്ല.')}</Text>
          </View>
          {messages.map((m) => {
            const urgent = m.tag === 'EMERGENCY';
            return (
              <View key={m.id} style={m.sender === 'user' ? styles.user : [styles.bot, urgent && styles.urgent]}>
                <Text selectable color={m.sender === 'user' ? '#FFFFFF' : urgent ? COLORS.danger : undefined}>{m.text}</Text>
                {!!m.calls?.length && (
                  <View style={{ marginTop: 10, gap: 8 }}>
                    {m.calls.map((id, i) => (
                      <Button
                        key={id}
                        small={!urgent}
                        kind={urgent && i === 0 ? 'danger' : 'secondary'}
                        icon="call"
                        label={`${tr(`Call ${HELPLINES[id].number}`, `${HELPLINES[id].number} വിളിക്കുക`)}: ${HELPLINES[id][lang]}`}
                        onPress={() => { Linking.openURL(`tel:${HELPLINES[id].number}`).catch(() => undefined); }}
                      />
                    ))}
                  </View>
                )}
              </View>
            );
          })}
          {!!messages[messages.length - 1]?.asks?.length && (
            <View style={styles.asks}>
              {messages[messages.length - 1].asks!.map((a) => (
                <Pressable key={a} onPress={() => send(a)} accessibilityRole="button" style={styles.prompt}>
                  <Text style={{ fontSize: 14 }} color={COLORS.brand}>{a}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <View style={styles.composer}>
        <View style={styles.inner}>
          {messages.length === 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            {prompts.map((p) => (
              <Pressable key={p} onPress={() => send(p)} accessibilityRole="button" style={styles.prompt}>
                <Text style={{ fontSize: 14 }} color={COLORS.brand}>{p}</Text>
              </Pressable>
            ))}
          </ScrollView>}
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
  bot: { alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, borderBottomLeftRadius: 4, padding: 14 },
  urgent: { backgroundColor: COLORS.dangerTint, borderColor: COLORS.danger },
  user: { alignSelf: 'flex-end', maxWidth: '80%', backgroundColor: COLORS.brand, borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  composer: { backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.line, padding: 12, alignItems: 'center' },
  asks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  prompt: { minHeight: 38, maxWidth: '100%', paddingVertical: 6, justifyContent: 'center', paddingHorizontal: 14, borderRadius: RADIUS.pill, backgroundColor: COLORS.brandTint },
  send: { width: TOUCH, height: TOUCH, borderRadius: RADIUS.sm + 2, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' },
});
