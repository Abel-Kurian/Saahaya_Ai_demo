import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Account, AuthError } from '../auth/accounts';
import { authMessage } from '../auth/messages';
import { accounts } from '../auth/service';
import { logAccountEvent } from '../store/actions';
import { useStore } from '../store/AppStore';
import { COLORS, MONO } from '../theme';
import { Household, UserRole } from '../types/models';
import { pick, ROLE_TEXT, useLanguage } from '../utils/i18n';
import { Badge, Banner, Button, Card, Chips, Empty, Field, Fold, Input, Row, Section, Sheet, Text } from './ui';

function useActor(): Account {
  const { session } = useStore();
  return { id: session.accountId ?? '', role: session.role, name: session.name, ward: session.ward, username: '', mustChange: false, disabled: false, createdOn: '' };
}

/** Shows a temporary password once. It can't be looked up again. */
function PasswordOnce({ username, password }: { username: string; password: string }) {
  const { tr } = useLanguage();
  return (
    <View>
      <Banner tone="warning">{tr('Write this down now. It is shown only once, and must be changed at the first sign-in.', 'ഇപ്പോൾ എഴുതിവയ്ക്കുക. ഒരിക്കൽ മാത്രമേ കാണിക്കൂ; ആദ്യ സൈൻ ഇന്നിൽ മാറ്റണം.')}</Banner>
      <View style={{ backgroundColor: COLORS.sunken, borderRadius: 10, padding: 16, gap: 4 }}>
        <Text v="small">{tr('Username', 'യൂസർനെയിം')}</Text>
        <Text selectable style={{ fontFamily: MONO, fontSize: 18 }}>{username}</Text>
        <Text v="small" style={{ marginTop: 8 }}>{tr('Temporary password', 'താൽക്കാലിക പാസ്‌വേഡ്')}</Text>
        <Text selectable testID="temporary-password" style={{ fontFamily: MONO, fontSize: 22, lineHeight: 30 }} color={COLORS.ink}>{password}</Text>
      </View>
    </View>
  );
}

/** Creates a staff account (admin) or a family's account (ASHA worker). */
export function NewAccountSheet({ household, onClose }: { household?: Household; onClose: () => void }) {
  const { run } = useStore();
  const { lang, tr } = useLanguage();
  const actor = useActor();
  const [name, setName] = useState(household?.headName ?? '');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<UserRole>(household ? 'CITIZEN' : 'ASHA');
  const [jobTitle, setJobTitle] = useState('');
  const [ward, setWard] = useState('');
  const [error, setError] = useState<AuthError | null>(null);
  const [made, setMade] = useState<{ username: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    const password = accounts!.temporaryPassword();
    const result = await accounts!.create(actor, { name, username, role, jobTitle, ward: `Ward ${Number(ward)}`, householdId: household?.id, password });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    run((d, t) => logAccountEvent(d, t, 'Account created', `${result.account.username}, ${ROLE_TEXT[role][0]}`));
    setMade({ username: result.account.username, password: result.password ?? password });
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      title={household ? tr('Sign-in for this family', 'ഈ കുടുംബത്തിനുള്ള സൈൻ ഇൻ') : tr('Add account', 'അക്കൗണ്ട് ചേർക്കുക')}
      footer={made ? <Button grow label={tr('Done', 'പൂർത്തിയായി')} onPress={onClose} /> : <Button grow disabled={busy || !name.trim() || !username || (role === 'ASHA' && !(Number(ward) > 0))} label={busy ? tr('Creating', 'ഉണ്ടാക്കുന്നു') : tr('Create account', 'അക്കൗണ്ട് ഉണ്ടാക്കുക')} onPress={submit} />}
    >
      {made ? <PasswordOnce {...made} /> : (
        <>
          {error && <Banner tone="danger">{authMessage(error, tr)}</Banner>}
          {!household && (
            <Field label={tr('Account type', 'അക്കൗണ്ട് തരം')} hint={tr('This decides what they see after signing in. Families get theirs from the field officer.', 'സൈൻ ഇൻ ചെയ്ത ശേഷം കാണുന്നത് ഇതനുസരിച്ചാണ്. കുടുംബങ്ങൾക്ക് ഫീൽഡ് ഓഫീസർ നൽകും.')}>
              <Chips options={(['ASHA', 'HI', 'ADMIN'] as UserRole[]).map((r) => ({ value: r, label: pick(lang, ROLE_TEXT[r]) }))} value={role} onChange={setRole} />
            </Field>
          )}
          {!household && <Field label={tr('Job title (optional)', 'തസ്തിക (നിർബന്ധമില്ല)')} hint={tr('For example: Anganwadi worker. It does not change what they can see.', 'ഉദാ: അങ്കണവാടി വർക്കർ. കാണാവുന്ന വിവരങ്ങൾ ഇതനുസരിച്ച് മാറില്ല.')}><Input label={tr('Job title', 'തസ്തിക')} maxLength={40} value={jobTitle} onChange={setJobTitle} /></Field>}
          {role === 'ASHA' && <Field label={tr('Ward number', 'വാർഡ് നമ്പർ')} hint={tr('They see only the families in this ward.', 'ഈ വാർഡിലെ കുടുംബങ്ങളെ മാത്രം കാണാം.')}><Input label={tr('Ward number', 'വാർഡ് നമ്പർ')} keyboard="numeric" maxLength={3} value={ward} onChange={(v) => setWard(v.replace(/\D/g, ''))} /></Field>}
          <Field label={tr('Name', 'പേര്')}><Input label={tr('Name', 'പേര്')} value={name} onChange={setName} /></Field>
          <Field label={tr('Username', 'യൂസർനെയിം')} hint={tr('English letters or numbers, no spaces.', 'ഇംഗ്ലീഷ് അക്ഷരങ്ങളോ അക്കങ്ങളോ, ഇടവിടാതെ.')}><Input username label={tr('Username', 'യൂസർനെയിം')} value={username} onChange={setUsername} /></Field>
        </>
      )}
    </Sheet>
  );
}

/** Accounts this person looks after: staff for the admin, families for the ASHA worker. */
export function AccountList({ onlyHouseholdIds }: { onlyHouseholdIds?: string[] }) {
  const { run, notify } = useStore();
  const { lang, tr } = useLanguage();
  const actor = useActor();
  const [list, setList] = useState<Account[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [reset, setReset] = useState<{ username: string; password: string } | null>(null);
  const [asking, setAsking] = useState<Account | null>(null);
  const staff = !onlyHouseholdIds;

  const refresh = () => {
    accounts!.list(actor).then((all) => (all ? setList(all.filter((a) => a.id !== actor.id && (staff || onlyHouseholdIds.includes(a.householdId ?? '')))) : notify(authMessage('offline', tr))));
  };
  useEffect(refresh, []);

  const toggle = async (a: Account) => {
    const result = await accounts!.setDisabled(actor, a.id, !a.disabled);
    if (!result.ok) return notify(authMessage(result.error, tr));
    run((d, t) => logAccountEvent(d, t, a.disabled ? 'Account switched on' : 'Account switched off', a.username));
    refresh();
  };

  return (
    <Section
      title={staff ? tr('Staff accounts', 'ജീവനക്കാരുടെ അക്കൗണ്ടുകൾ') : tr('Family sign-ins', 'കുടുംബങ്ങളുടെ സൈൻ ഇൻ')}
      note={staff ? undefined : tr('Add one from a household’s page.', 'കുടുംബത്തിന്റെ പേജിൽ നിന്ന് ചേർക്കാം.')}
      action={staff && <Button small icon="add" label={tr('Add account', 'അക്കൗണ്ട് ചേർക്കുക')} onPress={() => setAdding(true)} />}
    >
      {list?.length === 0 && <Empty icon="person-outline" title={tr('No accounts yet', 'അക്കൗണ്ടുകളില്ല')} />}
      {!!list?.length && (
        <Card flush>
          {list.map((a, i) => (
            <Fold key={a.id} first={i === 0} title={a.name} note={`${a.jobTitle || pick(lang, ROLE_TEXT[a.role])}${a.ward ? `, ${a.ward}` : ''}`} badge={a.disabled ? <Badge label={tr('Off', 'നിർത്തി')} /> : a.mustChange && <Badge tone="info" label={tr('Not used yet', 'ഉപയോഗിച്ചിട്ടില്ല')} />}>
              <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 10 }}>
                <Text v="small">{tr('Username', 'യൂസർനെയിം')}: {a.username}, {pick(lang, ROLE_TEXT[a.role])}</Text>
                <Row wrap>
                  <Button small kind="secondary" label={tr('New password', 'പുതിയ പാസ്‌വേഡ്')} onPress={() => setAsking(a)} />
                  <Button small kind="secondary" label={a.disabled ? tr('Switch on', 'തുടങ്ങുക') : tr('Switch off', 'നിർത്തുക')} onPress={() => toggle(a)} />
                </Row>
              </View>
            </Fold>
          ))}
        </Card>
      )}
      {adding && <NewAccountSheet onClose={() => { setAdding(false); refresh(); }} />}
      <Sheet
        visible={!!asking || !!reset}
        onClose={() => { setAsking(null); setReset(null); refresh(); }}
        title={tr('New password', 'പുതിയ പാസ്‌വേഡ്')}
        footer={reset ? <Button grow label={tr('Done', 'പൂർത്തിയായി')} onPress={() => { setReset(null); setAsking(null); refresh(); }} /> : (
          <Button grow label={tr('Make a new password', 'പുതിയ പാസ്‌വേഡ് ഉണ്ടാക്കുക')} onPress={async () => {
            const a = asking!;
            const result = await accounts!.reset(actor, a.id);
            if (!result.ok) return notify(authMessage(result.error, tr));
            run((d, t) => logAccountEvent(d, t, 'Password reset', a.username));
            setReset({ username: a.username, password: result.password });
          }} />
        )}
      >
        {reset ? <PasswordOnce {...reset} /> : <Text>{tr(`${asking?.name}’s present password will stop working. Give them the new one in person.`, `${asking?.name}-ന്റെ ഇപ്പോഴത്തെ പാസ്‌വേഡ് പ്രവർത്തിക്കാതാകും. പുതിയത് നേരിട്ട് നൽകുക.`)}</Text>}
      </Sheet>
    </Section>
  );
}
