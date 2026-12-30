import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { native } from '../platform/native';
import { setToken, usesServer } from '../platform/server';
import { AccountsApi, AccountService, AuthDeps } from './accounts';
import { pbkdf2Sha256 } from './pbkdf2';
import { RemoteAccounts } from './remote';

/** OWASP's figure for PBKDF2-HMAC-SHA256. */
const WEB_ITERATIONS = 600_000;
/**
 * Phones have no built-in PBKDF2 for JavaScript, and the full count would take most of a minute on a cheap
 * one. The count is lower there, and the hashes are kept in the phone's encrypted keystore to make up for it.
 */
const PHONE_ITERATIONS = 30_000;

// Kept apart from accounts made on this device without a server.
const WEB_KEY = usesServer ? '@sahaaya_server_accounts_v1' : '@sahaaya_accounts_v1';
const PART_KEY = usesServer ? 'sahaaya.server.accounts' : 'sahaaya.accounts';
/** Some older iPhones refuse values above about 2,048 bytes. */
const PART_SIZE = 1800;

const utf8 = (s: string) => new TextEncoder().encode(s);

const webDeps: Omit<AuthDeps, 'now'> = {
  read: () => AsyncStorage.getItem(WEB_KEY),
  write: (v) => AsyncStorage.setItem(WEB_KEY, v),
  randomBytes: (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
  iterations: WEB_ITERATIONS,
  deriveKey: async (password, salt, iterations) => {
    const subtle = globalThis.crypto.subtle as SubtleCrypto | undefined;
    if (!subtle) return pbkdf2Sha256(utf8(password), salt, iterations);
    const key = await subtle.importKey('raw', utf8(password) as BufferSource, 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
  },
};

function phoneDeps(): Omit<AuthDeps, 'now'> | null {
  const store = native.secureStore();
  const crypto = native.crypto();
  // Never fall back to ordinary storage or weak random numbers.
  if (!store || !crypto) return null;
  return {
    read: async () => {
      const [slot, count] = ((await store.getItemAsync(`${PART_KEY}.current`)) ?? '').split(':');
      if (!count) return null;
      const parts = await Promise.all(Array.from({ length: Number(count) }, (_, i) => store.getItemAsync(`${PART_KEY}.${slot}.${i}`)));
      return parts.join('');
    },
    // Writes to the spare slot, then switches over in one step, so a crash halfway cannot lose the accounts.
    write: async (value) => {
      const current = (await store.getItemAsync(`${PART_KEY}.current`)) ?? '';
      const slot = current.startsWith('a') ? 'b' : 'a';
      const count = Math.ceil(value.length / PART_SIZE);
      for (let i = 0; i < count; i++) await store.setItemAsync(`${PART_KEY}.${slot}.${i}`, value.slice(i * PART_SIZE, (i + 1) * PART_SIZE));
      await store.setItemAsync(`${PART_KEY}.current`, `${slot}:${count}`);
    },
    randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
    iterations: PHONE_ITERATIONS,
    deriveKey: (password, salt, iterations) => pbkdf2Sha256(utf8(password), salt, iterations),
  };
}

const deps = Platform.OS === 'web' ? webDeps : phoneDeps();

/** Null when this phone cannot keep passwords safely yet. */
const local = deps ? new AccountService({ ...deps, now: Date.now }) : null;
export const accounts: AccountsApi | null = local && usesServer ? new RemoteAccounts(local) : local;

/** Ends the sign-in on this device. The next one needs the server. */
export async function forgetSignIn(): Promise<void> {
  await setToken(null);
  await local?.forget();
}

export async function eraseAccounts(): Promise<void> {
  if (usesServer) await setToken(null);
  if (Platform.OS === 'web') return AsyncStorage.removeItem(WEB_KEY);
  const store = native.secureStore();
  if (!store) return;
  await store.deleteItemAsync(`${PART_KEY}.current`);
  for (const slot of ['a', 'b']) {
    for (let i = 0; await store.getItemAsync(`${PART_KEY}.${slot}.${i}`); i++) await store.deleteItemAsync(`${PART_KEY}.${slot}.${i}`);
  }
}
