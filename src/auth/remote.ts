import { callServer, setToken } from '../platform/server';
import { householdFromCode } from '../utils/qr';
import { Account, AccountService, AccountsApi, AuthError, AuthResult, cleanUsername, NewAccount } from './accounts';

const KNOWN: AuthError[] = ['wrong', 'locked', 'disabled', 'username_taken', 'username_invalid', 'password_short', 'password_common', 'password_same', 'not_allowed', 'no_match'];

/** Turns the server's refusal into one the screens can explain. */
function refused(r: { status: number; body: Record<string, unknown> }): { ok: false; error: AuthError; waitSeconds?: number } {
  if (r.status === 0 || r.status >= 500) return { ok: false, error: 'offline' };
  const error = r.body.error === 'too_many_tries' ? 'locked' : r.body.error === 'already_exists' ? 'username_taken' : (r.body.error as AuthError);
  return { ok: false, error: KNOWN.includes(error) ? error : 'failed', waitSeconds: r.body.waitSeconds as number | undefined };
}

/**
 * Accounts kept by the server. The last person to sign in is also remembered on this device, as a hash only,
 * so they can open their own records again where there is no internet.
 */
export class RemoteAccounts implements AccountsApi {
  constructor(private local: AccountService) {}

  isEmpty = () => this.local.isEmpty();
  isDemo = async () => false;
  setUp = async (): Promise<AuthResult<{ account: Account }>> => ({ ok: false, error: 'not_allowed' });

  private async entered(body: Record<string, unknown>, password: string): Promise<AuthResult<{ account: Account }>> {
    await setToken(body.token as string);
    const account = { ...(body.account as Account), disabled: false, createdOn: '' };
    // A temporary password is not remembered: it is about to be replaced.
    if (!account.mustChange) await this.local.remember(account, password);
    return { ok: true, account };
  }

  async signIn(username: string, password: string): Promise<AuthResult<{ account: Account }>> {
    const r = await callServer('POST', '/sign-in', { username, password });
    if (r.status === 200) return this.entered(r.body, password);
    const no = refused(r);
    if (no.error === 'offline' && (await this.local.remembers(username))) return this.local.signIn(username, password);
    // Switched off by the panchayat, so it must not open without internet either.
    if (no.error === 'disabled' && (await this.local.remembers(username))) await this.local.forget();
    return no;
  }

  async signUp(input: { name: string; username: string; password: string }, _family: string | undefined, typed: { code: string; phone: string }): Promise<AuthResult<{ account: Account }>> {
    const familyCode = (householdFromCode(typed.code) ?? typed.code.trim()).toLowerCase();
    const r = await callServer('POST', '/sign-up', { ...input, familyCode, phone: typed.phone.trim() });
    return r.status === 200 ? this.entered(r.body, input.password) : refused(r);
  }

  async changePassword(_id: string, current: string, next: string): Promise<AuthResult<{ account: Account }>> {
    const r = await callServer('POST', '/password', { current, next });
    if (r.status !== 200) return refused(r);
    const me = await callServer('GET', '/me');
    if (me.status !== 200) return refused(me);
    const account = { ...(me.body as unknown as Account), disabled: false, createdOn: '' };
    await this.local.remember(account, next);
    return { ok: true, account };
  }

  /** Null when the server could not be reached. */
  async list(): Promise<Account[] | null> {
    const r = await callServer('GET', '/accounts');
    return r.status === 200 ? (r.body as unknown as Account[]) : null;
  }

  async create(_actor: Account, { password: _unused, ...input }: NewAccount): Promise<AuthResult<{ account: Account; password?: string }>> {
    const r = await callServer('POST', '/accounts', input);
    if (r.status !== 200) return refused(r);
    const account: Account = { ...input, id: r.body.id as string, username: cleanUsername(input.username), mustChange: true, disabled: false, createdOn: '' };
    return { ok: true, account, password: r.body.password as string };
  }

  async reset(_actor: Account, id: string): Promise<AuthResult<{ password: string }>> {
    const r = await callServer('POST', `/accounts/${id}/reset`, {});
    return r.status === 200 ? { ok: true, password: r.body.password as string } : refused(r);
  }

  async setDisabled(_actor: Account, id: string, disabled: boolean): Promise<AuthResult<object>> {
    const r = await callServer('PATCH', `/accounts/${id}`, { disabled });
    return r.status === 200 ? { ok: true } : refused(r);
  }

  /** The server makes the real one. */
  temporaryPassword = () => '';
}
