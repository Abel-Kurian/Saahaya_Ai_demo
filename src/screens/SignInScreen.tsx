import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Account, AuthError, cleanUsername, MIN_PASSWORD } from '../auth/accounts';
import { DEMO_ADMIN, DEMO_PASSWORD, DEMO_USERS } from '../auth/demo';
import { authMessage } from '../auth/messages';
import { accounts } from '../auth/service';
import { PasswordInput } from '../components/PasswordInput';
import { Banner, Button, Card, Check, Field, Icon, Input, Screen, Sheet, Text } from '../components/ui';
import { usesServer } from '../platform/server';
import { Gate } from '../store/AppStore';
import { COLORS, RADIUS, TOUCH } from '../theme';
import { WelcomeScreen } from './WelcomeScreen';

type Step = 'loading' | 'unsupported' | 'setup' | 'signin' | 'signup' | 'change';

/** Everything before the app itself: first-time setup, sign-in, and replacing a temporary password. */
export function SignInScreen(gate: Gate) {
  const { lang, onLanguage, onSignedIn, timedOut } = gate;
  const tr = (en: string, ml: string) => (lang === 'ml' ? ml : en);
  const [step, setStep] = useState<Step>('loading');
  /** The slides open by themselves on a new device, and from the sign-in page when asked for. */
  const [welcome, setWelcome] = useState(false);
  const [pending, setPending] = useState<{ account: Account; password: string } | null>(null);

  const refresh = () => {
    if (!accounts) return setStep('unsupported');
    accounts.isEmpty().then((empty) => { setStep(empty && !usesServer ? 'setup' : 'signin'); setWelcome(empty); }, () => setStep('unsupported'));
  };
  useEffect(refresh, []);

  if (welcome) return <WelcomeScreen lang={lang} onLanguage={onLanguage} onDone={() => setWelcome(false)} />;

  return (
    <Screen narrow>
      <View style={styles.column}>
        <View style={styles.top}>
          <View style={styles.mark}><Icon name="people" size={24} color="#FFFFFF" /></View>
          <Pressable onPress={() => onLanguage(lang === 'en' ? 'ml' : 'en')} accessibilityRole="button" style={styles.lang}>
            <Text v="strong" color={COLORS.brand} style={{ fontSize: 14 }}>{lang === 'en' ? 'മലയാളം' : 'English'}</Text>
          </Pressable>
        </View>
        <Text v="title" style={{ fontSize: 28, lineHeight: 38 }} accessibilityRole="header">{tr('Sahaaya', 'സഹായ')}</Text>
        <Text style={{ fontSize: 16, lineHeight: 25, marginBottom: 24 }}>
          {tr('Welfare schemes and health reminders for every household.', 'എല്ലാ കുടുംബങ്ങൾക്കും ക്ഷേമ പദ്ധതികളും ആരോഗ്യ ഓർമ്മപ്പെടുത്തലുകളും.')}
        </Text>

        {step === 'loading' && <ActivityIndicator color={COLORS.brand} />}
        {step === 'unsupported' && (
          <Banner tone="danger">{tr('This phone can’t store passwords safely yet, so sign-in is off. Stop the app, run “npm install” in the project folder, then start it again.', 'ഈ ഫോണിൽ പാസ്‌വേഡ് സുരക്ഷിതമായി സൂക്ഷിക്കാൻ ഇപ്പോൾ കഴിയില്ല. പ്രോജക്റ്റ് ഫോൾഡറിൽ “npm install” പ്രവർത്തിപ്പിച്ച് വീണ്ടും തുടങ്ങുക.')}</Banner>
        )}
        {step === 'setup' && <SetUp tr={tr} onDone={onSignedIn} onSamples={gate.addSamples} onDemo={refresh} />}
        {step === 'signin' && (
          <SignIn
            tr={tr}
            timedOut={timedOut}
            unsent={gate.unsent}
            onSignUp={() => setStep('signup')}
            onErase={async () => { await gate.eraseDevice(); refresh(); }}
            onDone={(account, password) => {
              if (!account.mustChange) return onSignedIn(account);
              setPending({ account, password });
              setStep('change');
            }}
          />
        )}
        {step === 'signin' && <Button kind="quiet" icon="play-circle-outline" label={tr('See how it works', 'ആപ്പ് എങ്ങനെയെന്ന് കാണുക')} onPress={() => setWelcome(true)} />}
        {step === 'signup' && <SignUp tr={tr} findFamily={gate.findFamily} onBack={() => setStep('signin')} onDone={onSignedIn} />}
        {step === 'change' && pending && <ReplacePassword tr={tr} {...pending} onDone={onSignedIn} />}
      </View>
    </Screen>
  );
}

type Tr = (en: string, ml: string) => string;

function SetUp({ tr, onDone, onSamples, onDemo }: { tr: Tr; onDone: (a: Account) => void; onSamples: () => void; onDemo: () => void }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<AuthError | 'mismatch' | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (password !== again) return setError('mismatch');
    setBusy(true);
    const result = await accounts!.setUp({ name, username, password }, demo ? DEMO_USERS : []);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    if (demo) onSamples();
    onDone(result.account);
  };

  const tryDemo = async () => {
    if (busy) return;
    setBusy(true);
    const result = await accounts!.setUp(DEMO_ADMIN, DEMO_USERS, true);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    onSamples();
    onDemo();
  };

  return (
    <View>
    {__DEV__ && (
      <Card style={{ padding: 20, marginBottom: 16 }}>
        <Text v="heading" style={{ fontSize: 18 }}>{tr('Just trying it out?', 'പരീക്ഷിച്ചു നോക്കുകയാണോ?')}</Text>
        <Text style={{ marginTop: 4, marginBottom: 16 }}>{tr('Adds one account of each type with a simple password, and 8 sample families. Shown only while developing.', 'ഓരോ തരം അക്കൗണ്ടും ലളിതമായ പാസ്‌വേഡോടെയും 8 സാമ്പിൾ കുടുംബങ്ങളും ചേർക്കും. ഡെവലപ്മെന്റ് സമയത്ത് മാത്രം.')}</Text>
        <Button label={busy ? tr('Creating accounts', 'അക്കൗണ്ടുകൾ ഉണ്ടാക്കുന്നു') : tr('Use demo accounts', 'ഡെമോ അക്കൗണ്ടുകൾ ഉപയോഗിക്കുക')} disabled={busy} onPress={tryDemo} />
      </Card>
    )}
    <Card style={{ padding: 20 }}>
      <Text v="heading" style={{ fontSize: 18 }}>{tr('Set up this device', 'ഈ ഉപകരണം സജ്ജമാക്കുക')}</Text>
      <Text style={{ marginTop: 4, marginBottom: 16 }}>{tr('Create the panchayat admin account. The admin then gives sign-ins to field officers and the Health Inspector.', 'പഞ്ചായത്ത് അഡ്മിൻ അക്കൗണ്ട് ഉണ്ടാക്കുക. ഫീൽഡ് ഓഫീസർമാർക്കും ഹെൽത്ത് ഇൻസ്പെക്ടർക്കും അഡ്മിൻ അക്കൗണ്ട് നൽകും.')}</Text>
      {error && <Banner tone="danger">{error === 'mismatch' ? tr('The two passwords are different.', 'രണ്ട് പാസ്‌വേഡുകളും ഒന്നല്ല.') : authMessage(error, tr)}</Banner>}
      <Field label={tr('Your name', 'നിങ്ങളുടെ പേര്')}><Input label={tr('Your name', 'പേര്')} value={name} onChange={setName} /></Field>
      <Field label={tr('Username', 'യൂസർനെയിം')}><Input username label={tr('Username', 'യൂസർനെയിം')} value={username} onChange={setUsername} /></Field>
      <Field label={tr('Password', 'പാസ്‌വേഡ്')} hint={tr(`At least ${MIN_PASSWORD} characters. A few words together work well.`, `കുറഞ്ഞത് ${MIN_PASSWORD} അക്ഷരങ്ങൾ.`)}>
        <PasswordInput isNew label={tr('Password', 'പാസ്‌വേഡ്')} showLabel={tr('Show password', 'പാസ്‌വേഡ് കാണിക്കുക')} value={password} onChange={setPassword} />
      </Field>
      <Field label={tr('Password again', 'പാസ്‌വേഡ് വീണ്ടും')}>
        <PasswordInput isNew label={tr('Password again', 'പാസ്‌വേഡ് വീണ്ടും')} showLabel={tr('Show second password', 'രണ്ടാമത്തേത് കാണിക്കുക')} value={again} onChange={setAgain} onSubmit={submit} />
      </Field>
      <Check checked={demo} onChange={setDemo} label={tr('Also add three demo accounts and 8 sample families', 'മൂന്ന് ഡെമോ അക്കൗണ്ടുകളും 8 സാമ്പിൾ കുടുംബങ്ങളും ചേർക്കുക')} />
      {demo && <Text v="small" style={{ marginBottom: 12, marginLeft: 32 }}>{tr('sunitha (field officer), biju (Health Inspector) and rajan (citizen). They use the password you chose above. For demonstrations only.', 'sunitha (ഫീൽഡ് ഓഫീസർ), biju (ഹെൽത്ത് ഇൻസ്പെക്ടർ), rajan (പൗരൻ). മുകളിലെ അതേ പാസ്‌വേഡ്. ഡെമോയ്ക്ക് മാത്രം.')}</Text>}
      <Button label={busy ? tr('Creating account', 'അക്കൗണ്ട് ഉണ്ടാക്കുന്നു') : tr('Create account', 'അക്കൗണ്ട് ഉണ്ടാക്കുക')} disabled={busy || !name.trim() || !username || !password || !again} onPress={submit} />
    </Card>
    </View>
  );
}

function SignIn({ tr, timedOut, unsent, onSignUp, onDone, onErase }: { tr: Tr; timedOut: boolean; unsent: Gate['unsent']; onSignUp: () => void; onDone: (a: Account, password: string) => void | Promise<void>; onErase: () => Promise<void> }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    if (__DEV__) accounts!.isDemo().then(setDemo, () => undefined);
  }, []);

  const signIn = async (name: string, secret: string) => {
    if (busy || !name.trim() || !secret) return;
    if (unsent && cleanUsername(name) !== unsent.username) {
      return setMessage(tr(`${unsent.username} has ${unsent.count} unsent ${unsent.count === 1 ? 'change' : 'changes'} on this device. They must sign in with a connection first, so nothing is lost.`, `${unsent.username} വരുത്തിയ ${unsent.count} മാറ്റങ്ങൾ അയച്ചിട്ടില്ല. ഒന്നും നഷ്ടപ്പെടാതിരിക്കാൻ അവർ ആദ്യം കണക്ഷനോടെ സൈൻ ഇൻ ചെയ്യണം.`));
    }
    setBusy(true);
    const result = await accounts!.signIn(name, secret);
    if (result.ok) await onDone(result.account, secret);
    setBusy(false);
    if (result.ok) return;
    setPassword('');
    setMessage(authMessage(result.error, tr, result.waitSeconds));
  };
  const submit = () => signIn(username, password);

  return (
    <View>
    <Card style={{ padding: 20 }}>
      <Text v="heading" style={{ fontSize: 18, marginBottom: 16 }}>{tr('Sign in', 'സൈൻ ഇൻ')}</Text>
      {message ? <Banner tone="danger">{message}</Banner> : timedOut && <Banner>{tr('You were signed out after 15 minutes without use.', '15 മിനിറ്റ് ഉപയോഗിക്കാത്തതിനാൽ സൈൻ ഔട്ട് ചെയ്തു.')}</Banner>}
      <Field label={tr('Username', 'യൂസർനെയിം')}><Input username label={tr('Username', 'യൂസർനെയിം')} value={username} onChange={setUsername} /></Field>
      <Field label={tr('Password', 'പാസ്‌വേഡ്')}>
        <PasswordInput label={tr('Password', 'പാസ്‌വേഡ്')} showLabel={tr('Show password', 'പാസ്‌വേഡ് കാണിക്കുക')} value={password} onChange={setPassword} onSubmit={submit} />
      </Field>
      <Button label={busy ? tr('Checking', 'പരിശോധിക്കുന്നു') : tr('Sign in', 'സൈൻ ഇൻ')} disabled={busy || !username.trim() || !password} onPress={submit} />
      <View style={{ marginTop: 10 }}><Button kind="secondary" label={tr('New here? Sign up', 'പുതിയ ആളാണോ? സൈൻ അപ്പ്')} disabled={!!unsent} onPress={onSignUp} /></View>
      <View style={{ marginTop: 8 }}><Button kind="quiet" label={tr('Can’t sign in?', 'സൈൻ ഇൻ ചെയ്യാനാവുന്നില്ലേ?')} onPress={() => setHelp(true)} /></View>

      <Sheet visible={help} onClose={() => setHelp(false)} title={tr('Can’t sign in?', 'സൈൻ ഇൻ ചെയ്യാനാവുന്നില്ലേ?')}>
        <Text style={{ marginBottom: 10 }}>{tr('Families: ask your field officer for a new password.', 'കുടുംബങ്ങൾ: ഫീൽഡ് ഓഫീസറോട് പുതിയ പാസ്‌വേഡ് ചോദിക്കുക.')}</Text>
        <Text style={{ marginBottom: 20 }}>{tr('Field officers and the Health Inspector: ask the panchayat admin.', 'ഫീൽഡ് ഓഫീസർമാരും ഹെൽത്ത് ഇൻസ്പെക്ടറും: പഞ്ചായത്ത് അഡ്മിനോട് ചോദിക്കുക.')}</Text>
        <Text v="heading">{usesServer ? tr('Clear this device', 'ഈ ഉപകരണം മായ്ക്കുക') : tr('The admin password is lost', 'അഡ്മിൻ പാസ്‌വേഡ് നഷ്ടപ്പെട്ടു')}</Text>
        <Text style={{ marginTop: 4, marginBottom: 12 }}>{usesServer ? tr('This removes every record from this device. What was already sent stays on the server. Changes that were not sent will be lost.', 'ഈ ഉപകരണത്തിലെ എല്ലാ വിവരങ്ങളും മായ്ക്കും. അയച്ചവ സെർവറിലുണ്ടാകും. അയയ്ക്കാത്ത മാറ്റങ്ങൾ നഷ്ടപ്പെടും.') : tr('Passwords can’t be recovered, because the app never keeps them. You can erase this device and start again. Every account and every household record on it will be gone.', 'പാസ്‌വേഡ് വീണ്ടെടുക്കാനാവില്ല. ഈ ഉപകരണം മായ്ച്ച് വീണ്ടും തുടങ്ങാം; എല്ലാ അക്കൗണ്ടുകളും കുടുംബ വിവരങ്ങളും നഷ്ടപ്പെടും.')}</Text>
        <Field label={tr('Type ERASE to confirm', 'ഉറപ്പാക്കാൻ ERASE എന്ന് ടൈപ്പ് ചെയ്യുക')}><Input username label={tr('Type ERASE', 'ERASE')} value={confirm} onChange={setConfirm} /></Field>
        <Button kind="danger" label={tr('Erase this device', 'ഉപകരണം മായ്ക്കുക')} disabled={confirm.trim().toUpperCase() !== 'ERASE'} onPress={async () => { setHelp(false); await onErase(); }} />
      </Sheet>
    </Card>
    {__DEV__ && demo && (
      <Card style={{ padding: 20, marginTop: 16 }}>
        <Text v="heading" style={{ fontSize: 18 }}>{tr('Demo accounts', 'ഡെമോ അക്കൗണ്ടുകൾ')}</Text>
        <Text style={{ marginTop: 4, marginBottom: 12 }}>{tr(`Tap one to sign in. The password for all four is ${DEMO_PASSWORD}`, `സൈൻ ഇൻ ചെയ്യാൻ ഒന്നിൽ തൊടുക. നാലിനും പാസ്‌വേഡ് ${DEMO_PASSWORD}`)}</Text>
        {[DEMO_ADMIN, ...DEMO_USERS].map((d) => (
          <View key={d.username} style={{ marginTop: 8 }}>
            <Button kind="secondary" disabled={busy} label={`${{ ADMIN: tr('Panchayat admin', 'പഞ്ചായത്ത് അഡ്മിൻ'), ASHA: tr('Field officer', 'ഫീൽഡ് ഓഫീസർ'), HI: tr('Health Inspector', 'ഹെൽത്ത് ഇൻസ്പെക്ടർ'), CITIZEN: tr('Citizen', 'പൗരൻ') }[d.role]}: ${d.username}`} onPress={() => signIn(d.username, DEMO_PASSWORD)} />
          </View>
        ))}
      </Card>
    )}
    </View>
  );
}

/** A citizen joins a family that a field officer has already registered. */
function SignUp({ tr, findFamily, onBack, onDone }: { tr: Tr; findFamily: Gate['findFamily']; onBack: () => void; onDone: (a: Account) => void | Promise<void> }) {
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = code.trim() && phone && name.trim() && username.trim() && password && again;

  const submit = async () => {
    if (busy || !ready) return;
    if (password !== again) return setMessage(tr('The two passwords are different.', 'രണ്ട് പാസ്‌വേഡുകളും ഒന്നല്ല.'));
    setBusy(true);
    const result = await accounts!.signUp({ name, username, password }, findFamily(code, phone), { code, phone });
    if (result.ok) await onDone(result.account);
    setBusy(false);
    if (result.ok) return;
    setMessage(authMessage(result.error, tr, result.waitSeconds));
  };

  return (
    <Card style={{ padding: 20 }}>
      <Text v="heading" style={{ fontSize: 18 }}>{tr('Sign up', 'സൈൻ അപ്പ്')}</Text>
      <Text style={{ marginTop: 4, marginBottom: 16 }}>{tr('For families a field officer has already registered. The code is on your family card.', 'ഫീൽഡ് ഓഫീസർ ചേർത്ത കുടുംബങ്ങൾക്ക്. കോഡ് കുടുംബ കാർഡിലുണ്ട്.')}</Text>
      <Field label={tr('Family code', 'കുടുംബ കോഡ്')}><Input username label={tr('Family code', 'കുടുംബ കോഡ്')} value={code} onChange={setCode} /></Field>
      <Field label={tr('Mobile number', 'മൊബൈൽ നമ്പർ')} hint={tr('The number you gave the field officer.', 'ഫീൽഡ് ഓഫീസർക്ക് നൽകിയ നമ്പർ.')}><Input label={tr('Mobile number', 'മൊബൈൽ നമ്പർ')} keyboard="phone-pad" maxLength={10} value={phone} onChange={setPhone} /></Field>
      <Field label={tr('Your name', 'നിങ്ങളുടെ പേര്')}><Input label={tr('Your name', 'നിങ്ങളുടെ പേര്')} value={name} onChange={setName} /></Field>
      <Field label={tr('Choose a username', 'യൂസർനെയിം തിരഞ്ഞെടുക്കുക')}><Input username label={tr('Choose a username', 'യൂസർനെയിം തിരഞ്ഞെടുക്കുക')} value={username} onChange={setUsername} /></Field>
      <Field label={tr('Password', 'പാസ്‌വേഡ്')} hint={tr(`At least ${MIN_PASSWORD} characters.`, `കുറഞ്ഞത് ${MIN_PASSWORD} അക്ഷരങ്ങൾ.`)}>
        <PasswordInput isNew label={tr('Password', 'പാസ്‌വേഡ്')} showLabel={tr('Show password', 'പാസ്‌വേഡ് കാണിക്കുക')} value={password} onChange={setPassword} />
      </Field>
      <Field label={tr('Password again', 'പാസ്‌വേഡ് വീണ്ടും')}>
        <PasswordInput isNew label={tr('Password again', 'പാസ്‌വേഡ് വീണ്ടും')} showLabel={tr('Show second password', 'രണ്ടാമത്തേത് കാണിക്കുക')} value={again} onChange={setAgain} onSubmit={submit} />
      </Field>
      {!!message && <Banner tone="danger">{message}</Banner>}
      <Button label={busy ? tr('Creating account', 'അക്കൗണ്ട് ഉണ്ടാക്കുന്നു') : tr('Create account', 'അക്കൗണ്ട് ഉണ്ടാക്കുക')} disabled={busy || !ready} onPress={submit} />
      <View style={{ marginTop: 8 }}><Button kind="quiet" label={tr('Back to sign in', 'സൈൻ ഇന്നിലേക്ക്')} onPress={onBack} /></View>
    </Card>
  );
}

function ReplacePassword({ tr, account, password, onDone }: { tr: Tr; account: Account; password: string; onDone: (a: Account) => void }) {
  return (
    <Card style={{ padding: 20 }}>
      <Text v="heading" style={{ fontSize: 18 }}>{tr(`Welcome, ${account.name}`, `സ്വാഗതം, ${account.name}`)}</Text>
      <Text style={{ marginTop: 4, marginBottom: 16 }}>{tr('Choose your own password. The temporary one will stop working.', 'സ്വന്തം പാസ്‌വേഡ് തിരഞ്ഞെടുക്കുക. താൽക്കാലികമായത് ഇനി പ്രവർത്തിക്കില്ല.')}</Text>
      <NewPassword tr={tr} accountId={account.id} current={password} onDone={onDone} />
    </Card>
  );
}

/** Asks for a new password twice. Without `current`, asks for the present one too. */
export function NewPassword({ tr, accountId, current, onDone }: { tr: Tr; accountId: string; current?: string; onDone: (a: Account) => void }) {
  const [old, setOld] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    if (next !== again) return setMessage(tr('The two passwords are different.', 'രണ്ട് പാസ്‌വേഡുകളും ഒന്നല്ല.'));
    setBusy(true);
    const result = await accounts!.changePassword(accountId, current ?? old, next);
    setBusy(false);
    if (result.ok) onDone(result.account);
    else setMessage(result.error === 'wrong' ? tr('Your present password is not right.', 'ഇപ്പോഴത്തെ പാസ്‌വേഡ് ശരിയല്ല.') : authMessage(result.error, tr));
  };
  return (
    <View>
      {!!message && <Banner tone="danger">{message}</Banner>}
      {current === undefined && (
        <Field label={tr('Present password', 'ഇപ്പോഴത്തെ പാസ്‌വേഡ്')}><PasswordInput label={tr('Present password', 'ഇപ്പോഴത്തെ പാസ്‌വേഡ്')} showLabel={tr('Show present password', 'കാണിക്കുക')} value={old} onChange={setOld} /></Field>
      )}
      <Field label={tr('New password', 'പുതിയ പാസ്‌വേഡ്')} hint={tr(`At least ${MIN_PASSWORD} characters.`, `കുറഞ്ഞത് ${MIN_PASSWORD} അക്ഷരങ്ങൾ.`)}>
        <PasswordInput isNew label={tr('New password', 'പുതിയ പാസ്‌വേഡ്')} showLabel={tr('Show new password', 'കാണിക്കുക')} value={next} onChange={setNext} />
      </Field>
      <Field label={tr('New password again', 'പുതിയ പാസ്‌വേഡ് വീണ്ടും')}><PasswordInput isNew label={tr('New password again', 'പുതിയ പാസ്‌വേഡ് വീണ്ടും')} showLabel={tr('Show second password', 'രണ്ടാമത്തേത് കാണിക്കുക')} value={again} onChange={setAgain} onSubmit={submit} /></Field>
      <Button label={busy ? tr('Saving', 'സേവ് ചെയ്യുന്നു') : tr('Save password', 'പാസ്‌വേഡ് സേവ് ചെയ്യുക')} disabled={busy || !next || !again || (current === undefined && !old)} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 460, alignSelf: 'center' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 20 },
  mark: { width: 48, height: 48, borderRadius: 12, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' },
  lang: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 14, borderRadius: RADIUS.sm + 2, borderWidth: 1, borderColor: COLORS.lineStrong, backgroundColor: COLORS.surface },
});
