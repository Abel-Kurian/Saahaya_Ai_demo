import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SCHEMES_CATALOG } from '../data/schemesCatalog';
import { generateChatbotReply } from '../engine/chatbotEngine';
import { evaluateMemberAllSchemes } from '../engine/eligibilityEngine';
import { COLORS, sharedStyles } from '../theme';
import {
  Application,
  ChatMessage,
  EligibilityRule,
  Household,
  Language,
  Member,
  VaccinationRecord,
} from '../types/models';

interface ChatbotScreenProps {
  language: Language;
  selectedMember?: Member;
  households: Household[];
  rules: EligibilityRule[];
  vaccinations: VaccinationRecord[];
  applications: Application[];
  onLogGrievanceFromChat: (text: string) => void;
}

const QUICK_PROMPTS = [
  'Explain Widow Pension',
  'LIFE Mission details',
  'Why is member eligible?',
  'Next vaccine due',
  'SMS: VACCINE',
  'Am I eligible for pension?',
  'Suggest medicine for fever',
  'Chest pain emergency',
  'Complaint: Pension delayed',
];

export const ChatbotScreen: React.FC<ChatbotScreenProps> = ({
  language,
  selectedMember,
  households,
  rules,
  vaccinations,
  applications,
  onLogGrievanceFromChat,
}) => {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'msg_init',
      sender: 'bot',
      tag: 'DB-GROUNDED',
      text:
        language === 'ml'
          ? 'നമസ്കാരം! ഞാൻ സഹായ AI അസിസ്റ്റന്റ്. പദ്ധതികൾ, രേഖകൾ, വാക്സിൻ തീയതികൾ എന്നിവ ഡാറ്റാബേസിൽ നിന്ന് പറഞ്ഞുതരാം. (അർഹത തീരുമാനിക്കുകയോ ചികിത്സ നിർദ്ദേശിക്കുകയോ ഇല്ല.)'
          : 'Namaskaram! I am the constrained Sahaaya AI assistant (EN / മലയാളം). Ask me about any of the 19+ schemes, required documents, stored eligibility reasons, vaccine dates, or SMS keywords. I never decide eligibility or give medical advice.',
      timestamp: '09:45',
    },
  ]);

  const sendMessage = (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query) return;

    const nowTime = new Date().toTimeString().slice(0, 5);
    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: nowTime,
    };

    const selectedHh = households.find((h) => h.id === selectedMember?.householdId);
    const storedResults =
      selectedMember && selectedHh
        ? evaluateMemberAllSchemes(selectedMember, selectedHh, SCHEMES_CATALOG, rules)
        : [];

    const reply = generateChatbotReply(query, {
      language,
      schemes: SCHEMES_CATALOG,
      selectedMember,
      selectedMemberResults: storedResults,
      vaccinations,
      applications,
      onLogGrievance: onLogGrievanceFromChat,
    });

    const botMsg: ChatMessage = {
      id: `bot_${Date.now() + 1}`,
      sender: 'bot',
      text: reply.text,
      tag: reply.tag,
      timestamp: nowTime,
    };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    if (!textToSend) setInput('');
  };

  const getTagStyle = (tag?: ChatMessage['tag']) => {
    switch (tag) {
      case 'EMERGENCY-108':
        return { bg: COLORS.dangerLight, fg: COLORS.danger };
      case 'REFUSED-POLICY':
        return { bg: COLORS.warningLight, fg: COLORS.warning };
      case 'GRIEVANCE-LOGGED':
        return { bg: COLORS.successLight, fg: COLORS.success };
      case 'SMS-KEYWORD':
        return { bg: COLORS.infoLight, fg: COLORS.info };
      default:
        return { bg: COLORS.primaryLight, fg: COLORS.primaryDark };
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Guardrail Strip */}
      <View style={styles.guardrailBar}>
        <Text style={styles.guardrailText}>
          🛡️ Constrained Bot • Context: {selectedMember ? selectedMember.name : 'General'} • Emergency → 108
        </Text>
      </View>

      {/* Quick Demo Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.quickBar}
        contentContainerStyle={{ paddingHorizontal: 12, alignItems: 'center' }}
      >
        {QUICK_PROMPTS.map((q) => (
          <Pressable key={q} style={styles.quickChip} onPress={() => sendMessage(q)}>
            <Text style={styles.quickChipText}>{q}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Messages */}
      <ScrollView style={styles.chatArea} contentContainerStyle={{ padding: 12 }}>
        {messages.map((m) => {
          const isUser = m.sender === 'user';
          const tagStyle = getTagStyle(m.tag);
          return (
            <View
              key={m.id}
              style={[styles.bubble, isUser ? styles.userBubble : styles.botBubble]}
            >
              {!isUser && m.tag && (
                <View style={[sharedStyles.badge, { backgroundColor: tagStyle.bg, marginBottom: 4 }]}>
                  <Text style={[sharedStyles.badgeText, { color: tagStyle.fg, fontSize: 10 }]}>
                    {m.tag}
                  </Text>
                </View>
              )}
              <Text style={[styles.msgText, isUser && { color: '#FFFFFF' }]}>{m.text}</Text>
              <Text style={[styles.timeText, isUser && { color: '#D1FAE5' }]}>{m.timestamp}</Text>
            </View>
          );
        })}
      </ScrollView>

      {/* Input Row */}
      <View style={styles.inputRow}>
        <TextInput
          style={[sharedStyles.input, { flex: 1, marginRight: 8 }]}
          placeholder="Ask in English or മലയാളം..."
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => sendMessage()}
        />
        <Pressable style={sharedStyles.primaryBtn} onPress={() => sendMessage()}>
          <Text style={sharedStyles.primaryBtnText}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  guardrailBar: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  guardrailText: { fontSize: 11, fontWeight: '700', color: COLORS.primaryDark },
  quickBar: {
    maxHeight: 46,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  quickChip: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    marginRight: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickChipText: { fontSize: 11, fontWeight: '600', color: COLORS.text },
  chatArea: { flex: 1 },
  bubble: {
    maxWidth: '86%',
    padding: 10,
    borderRadius: 12,
    marginBottom: 10,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: COLORS.primary,
  },
  botBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  msgText: { fontSize: 13, color: COLORS.text, lineHeight: 19 },
  timeText: { fontSize: 10, color: COLORS.textLight, marginTop: 4, alignSelf: 'flex-end' },
  inputRow: {
    flexDirection: 'row',
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    alignItems: 'center',
  },
});
