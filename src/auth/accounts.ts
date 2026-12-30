import { UserRole } from '../types/models';

/**
 * Accounts and password checks. Pure logic: the hashing, random numbers and storage are passed in, so the
 * same code runs in the app and in the tests.
 *
 * The password itself is never stored, logged or returned. What is kept is a random salt and the result of
 * hundreds of thousands of rounds of hashing, which cannot be turned back into the password.
 */

export interface Credential {
  algorithm: 'pbkdf2-sha256';
  iterations: number;
  salt: string;
  hash: string;
}

export interface Account {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  /** What the admin calls this person’s post. Shown only; the role decides access. */
  jobTitle?: string;
  ward?: string;
  householdId?: string;
  /** True for a password someone else chose. It must be replaced at first sign-in. */
  mustChange: boolean;
  disabled: boolean;
  createdOn: string;
}

interface StoredAccount extends Account {
  credential: Credential;
}

interface AccountBook {
  accounts: StoredAccount[];
  /** Set up with the public demo password, so the sign-in screen may show it. */
  demo?: boolean;
  /** Failed tries by username, including names that do not exist, so the two look the same. */
  failures: Record<string, { count: number; lockedUntil: number }>;
}

export interface AuthDeps {
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  randomBytes: (n: number) => Uint8Array;
  deriveKey: (password: string, salt: Uint8Array, iterations: number) => Promise<Uint8Array>;
  iterations: number;
  now: () => number;
}

export type AuthError = 'wrong' | 'locked' | 'disabled' | 'username_taken' | 'username_invalid' | 'password_short' | 'password_common' | 'password_same' | 'name_missing' | 'not_allowed' | 'last_admin' | 'no_match' | 'offline' | 'failed';
export type AuthResult<T> = ({ ok: true } & T) | { ok: false; error: AuthError; waitSeconds?: number };

export const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
const FREE_TRIES = 5;
const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 15 * 60_000;

const COMMON = ['password', 'passw0rd', 'qwerty', '12345678', '123456789', '1234567890', '11111111', 'iloveyou', 'admin123', 'welcome1', 'kerala123', 'sahaaya', 'abcd1234', 'asha1234'];

/** Wrong family details are counted under this. No username can start with a plus sign. */
const SIGN_UP = '+signup';

export const cleanUsername = (s: string) => s.trim().toLowerCase();

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));

/** Compares every byte, so the time taken says nothing about where two values differ. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function passwordProblem(password: string, username: string): AuthError | null {
  const p = password.normalize('NFKC');
  if (p.length < MIN_PASSWORD || p.length > MAX_PASSWORD) return 'password_short';
  const low = p.toLowerCase();
  const user = cleanUsername(username);
  if (new Set(low).size < 4 || COMMON.some((c) => low === c || low.replace(/[!@#.\d]+$/, '') === c) || (user.length >= 3 && low.includes(user))) return 'password_common';
  return null;
}

/** Who may create, reset or switch off which accounts. */
export function canManage(actor: Pick<Account, 'role' | 'ward'>, target: Pick<Account, 'role'>): boolean {
  if (actor.role === 'ADMIN') return target.role !== 'CITIZEN';
  // An ASHA worker gives sign-ins to families in her care. The caller also checks the household is hers.
  return actor.role === 'ASHA' && target.role === 'CITIZEN';
}

export interface NewAccount {
  username: string;
  name: string;
  role: UserRole;
  password: string;
  jobTitle?: string;
  ward?: string;
  householdId?: string;
}

/** What the screens use, whether accounts are kept on this device or by the server. */
export interface AccountsApi {
  isEmpty(): Promise<boolean>;
  isDemo(): Promise<boolean>;
  setUp(admin: Omit<NewAccount, 'role'>, extras?: Omit<NewAccount, 'password'>[], demo?: boolean): Promise<AuthResult<{ account: Account }>>;
  signIn(username: string, password: string): Promise<AuthResult<{ account: Account }>>;
  signUp(input: { name: string; username: string; password: string }, householdId: string | undefined, typed: { code: string; phone: string }): Promise<AuthResult<{ account: Account }>>;
  changePassword(accountId: string, current: string, next: string): Promise<AuthResult<{ account: Account }>>;
  /** Null when the list could not be fetched. */
  list(actor: Account): Promise<Account[] | null>;
  /** `password` is returned when the server chose it. */
  create(actor: Account, input: NewAccount): Promise<AuthResult<{ account: Account; password?: string }>>;
  reset(actor: Account, accountId: string): Promise<AuthResult<{ password: string }>>;
  setDisabled(actor: Account, accountId: string, disabled: boolean): Promise<AuthResult<object>>;
  temporaryPassword(): string;
}

export class AccountService implements AccountsApi {
  /** Changes run one after another, so two quick taps cannot overwrite each other. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private deps: AuthDeps) {}

  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async load(): Promise<AccountBook> {
    const raw = await this.deps.read();
    return raw ? (JSON.parse(raw) as AccountBook) : { accounts: [], failures: {} };
  }

  private save(book: AccountBook): Promise<void> {
    return this.deps.write(JSON.stringify(book));
  }

  private async hash(password: string): Promise<Credential> {
    const salt = this.deps.randomBytes(16);
    const key = await this.deps.deriveKey(password.normalize('NFKC'), salt, this.deps.iterations);
    return { algorithm: 'pbkdf2-sha256', iterations: this.deps.iterations, salt: toHex(salt), hash: toHex(key) };
  }

  private async matches(password: string, c: Credential): Promise<boolean> {
    const key = await this.deps.deriveKey(password.normalize('NFKC').slice(0, MAX_PASSWORD), fromHex(c.salt), c.iterations);
    return sameBytes(key, fromHex(c.hash));
  }

  /** Drops the credential, so hashes never reach a screen. */
  private publicView({ credential: _credential, ...account }: StoredAccount): Account {
    return account;
  }

  async isEmpty(): Promise<boolean> {
    return (await this.load()).accounts.length === 0;
  }

  async isDemo(): Promise<boolean> {
    return (await this.load()).demo === true;
  }

  /** Keeps only this person, so they can open their own records without internet. The server checked the password. */
  remember(account: Account, password: string): Promise<void> {
    return this.exclusive(async () => this.save({ accounts: [{ ...account, credential: await this.hash(password) }], failures: {} }));
  }

  async remembers(username: string): Promise<boolean> {
    return (await this.load()).accounts.some((a) => a.username === cleanUsername(username));
  }

  forget(): Promise<void> {
    return this.exclusive(() => this.save({ accounts: [], failures: {} }));
  }

  async list(actor: Account): Promise<Account[]> {
    return (await this.load()).accounts.filter((a) => canManage(actor, a)).map((a) => this.publicView(a));
  }

  private async add(book: AccountBook, input: NewAccount, mustChange: boolean): Promise<AuthResult<{ account: Account }>> {
    const username = cleanUsername(input.username);
    if (!input.name.trim()) return { ok: false, error: 'name_missing' };
    if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username)) return { ok: false, error: 'username_invalid' };
    if (book.accounts.some((a) => a.username === username)) return { ok: false, error: 'username_taken' };
    const problem = passwordProblem(input.password, username);
    if (problem) return { ok: false, error: problem };
    const account: StoredAccount = {
      id: `acc_${toHex(this.deps.randomBytes(8))}`,
      username,
      name: input.name.trim(),
      role: input.role,
      jobTitle: input.jobTitle?.trim() || undefined,
      ward: input.role === 'ASHA' ? input.ward : undefined,
      householdId: input.role === 'CITIZEN' ? input.householdId : undefined,
      mustChange,
      disabled: false,
      createdOn: new Date(this.deps.now()).toISOString().slice(0, 10),
      credential: await this.hash(input.password),
    };
    book.accounts.push(account);
    return { ok: true, account: this.publicView(account) };
  }

  /** The first account on a device is the panchayat admin. Works only while there are no accounts. */
  setUp(admin: Omit<NewAccount, 'role'>, extras: Omit<NewAccount, 'password'>[] = [], demo = false): Promise<AuthResult<{ account: Account }>> {
    return this.exclusive(async () => {
      const book = await this.load();
      if (book.accounts.length > 0) return { ok: false, error: 'not_allowed' };
      const result = await this.add(book, { ...admin, role: 'ADMIN' }, false);
      if (!result.ok) return result;
      for (const extra of extras) {
        const added = await this.add(book, { ...extra, password: admin.password }, false);
        if (!added.ok) return added;
      }
      if (demo) book.demo = true;
      await this.save(book);
      return result;
    });
  }

  create(actor: Account, input: NewAccount): Promise<AuthResult<{ account: Account }>> {
    return this.exclusive(async () => {
      if (!canManage(actor, input)) return { ok: false, error: 'not_allowed' };
      const book = await this.load();
      const result = await this.add(book, input, true);
      if (result.ok) await this.save(book);
      return result;
    });
  }

  /** Counts a wrong try, and locks for longer each time once the free tries are used up. */
  private async failed(book: AccountBook, key: string, error: AuthError): Promise<{ ok: false; error: AuthError; waitSeconds?: number }> {
    const now = this.deps.now();
    const count = (book.failures[key]?.count ?? 0) + 1;
    const wait = count >= FREE_TRIES ? Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (count - FREE_TRIES)) : 0;
    // Old entries are dropped so made-up names cannot fill the storage.
    const recent = Object.entries(book.failures).filter(([, f]) => f.lockedUntil > now - 86_400_000).slice(-50);
    book.failures = { ...Object.fromEntries(recent), [key]: { count, lockedUntil: now + wait } };
    await this.save(book);
    return wait ? { ok: false, error: 'locked', waitSeconds: wait / 1000 } : { ok: false, error };
  }

  /** A citizen makes their own account. `householdId` is the family whose code and phone number they gave, if both matched. */
  signUp(input: { name: string; username: string; password: string }, householdId: string | undefined): Promise<AuthResult<{ account: Account }>> {
    return this.exclusive(async () => {
      const book = await this.load();
      const past = book.failures[SIGN_UP];
      const now = this.deps.now();
      if (past && past.lockedUntil > now) return { ok: false, error: 'locked', waitSeconds: Math.ceil((past.lockedUntil - now) / 1000) };
      if (!householdId) return this.failed(book, SIGN_UP, 'no_match');
      // A family whose sign-in was switched off cannot get back in by making another.
      if (book.accounts.some((a) => a.householdId === householdId && a.disabled)) return { ok: false, error: 'disabled' };
      const { name, username, password } = input;
      const result = await this.add(book, { name, username, password, role: 'CITIZEN', householdId }, false);
      if (!result.ok) return result;
      delete book.failures[SIGN_UP];
      await this.save(book);
      return result;
    });
  }

  signIn(usernameRaw: string, password: string): Promise<AuthResult<{ account: Account }>> {
    return this.exclusive(async () => {
      const book = await this.load();
      const username = cleanUsername(usernameRaw).slice(0, 30);
      const now = this.deps.now();
      const past = book.failures[username];
      if (past && past.lockedUntil > now) return { ok: false, error: 'locked', waitSeconds: Math.ceil((past.lockedUntil - now) / 1000) };

      const found = book.accounts.find((a) => a.username === username);
      // An unknown name costs the same work as a wrong password, so the two cannot be told apart.
      const credential = found?.credential ?? { algorithm: 'pbkdf2-sha256', iterations: this.deps.iterations, salt: '00'.repeat(16), hash: '00'.repeat(32) };
      const right = await this.matches(password, credential);

      if (!found || !right) {
        return this.failed(book, username, 'wrong');
      }
      // Said only to someone who knows the password.
      if (found.disabled) return { ok: false, error: 'disabled' };
      const weak = found.credential.iterations < this.deps.iterations;
      // Strengthen an older hash while the password is at hand.
      if (weak) found.credential = await this.hash(password);
      delete book.failures[username];
      // An ordinary sign-in changes nothing, and writing to a phone's encrypted store is slow.
      if (weak || past) await this.save(book);
      return { ok: true, account: this.publicView(found) };
    });
  }

  changePassword(accountId: string, current: string, next: string): Promise<AuthResult<{ account: Account }>> {
    return this.exclusive(async () => {
      const book = await this.load();
      const account = book.accounts.find((a) => a.id === accountId);
      if (!account || !(await this.matches(current, account.credential))) return { ok: false, error: 'wrong' };
      if (current === next) return { ok: false, error: 'password_same' };
      const problem = passwordProblem(next, account.username);
      if (problem) return { ok: false, error: problem };
      account.credential = await this.hash(next);
      account.mustChange = false;
      await this.save(book);
      return { ok: true, account: this.publicView(account) };
    });
  }

  /** Gives someone a new temporary password. They choose their own at the next sign-in. */
  reset(actor: Account, accountId: string): Promise<AuthResult<{ password: string }>> {
    return this.exclusive(async () => {
      const book = await this.load();
      const target = book.accounts.find((a) => a.id === accountId);
      if (!target || target.id === actor.id || !canManage(actor, target)) return { ok: false, error: 'not_allowed' };
      const password = this.temporaryPassword();
      target.credential = await this.hash(password);
      target.mustChange = true;
      delete book.failures[target.username];
      await this.save(book);
      return { ok: true, password };
    });
  }

  setDisabled(actor: Account, accountId: string, disabled: boolean): Promise<AuthResult<object>> {
    return this.exclusive(async () => {
      const book = await this.load();
      const target = book.accounts.find((a) => a.id === accountId);
      if (!target || !canManage(actor, target)) return { ok: false, error: 'not_allowed' };
      const admins = book.accounts.filter((a) => a.role === 'ADMIN' && !a.disabled);
      if (disabled && target.role === 'ADMIN' && admins.length <= 1) return { ok: false, error: 'last_admin' };
      target.disabled = disabled;
      await this.save(book);
      return { ok: true };
    });
  }

  /** Ten characters from an alphabet without look-alikes (no 0/O, 1/l/I). */
  temporaryPassword(): string {
    const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
    let out = '';
    while (out.length < 10) {
      // Skips values that would make some letters likelier than others.
      for (const b of this.deps.randomBytes(16)) if (b < 256 - (256 % letters.length) && out.length < 10) out += letters[b % letters.length];
    }
    return passwordProblem(out, '') ? this.temporaryPassword() : out;
  }
}
