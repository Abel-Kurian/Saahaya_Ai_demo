import { Platform } from 'react-native';
import { Send } from '../sync/sync';
import { native } from './native';

/** Set EXPO_PUBLIC_SERVER_URL to use the server. Without it everything stays on this device, as before. */
export const SERVER_URL = (process.env.EXPO_PUBLIC_SERVER_URL ?? '').replace(/\/+$/, '');
export const usesServer = SERVER_URL !== '';
if (usesServer && !__DEV__ && !SERVER_URL.startsWith('https://')) throw new Error('The server address must start with https://');

const TIMEOUT_MS = 20_000;
const KEY = 'sahaaya.token';

/** The sign-in token is kept in the phone's encrypted store. A browser keeps it only until the tab closes. */
const store = {
  read: async () => (Platform.OS === 'web' ? sessionStorage.getItem(KEY) : ((await native.secureStore()?.getItemAsync(KEY)) ?? null)),
  write: async (v: string) => (Platform.OS === 'web' ? sessionStorage.setItem(KEY, v) : native.secureStore()?.setItemAsync(KEY, v)),
  remove: async () => (Platform.OS === 'web' ? sessionStorage.removeItem(KEY) : native.secureStore()?.deleteItemAsync(KEY)),
};
let token: string | null | undefined;

export async function setToken(value: string | null): Promise<void> {
  token = value;
  await (value ? store.write(value) : store.remove());
}

/** Sends one request. Status 0 means the server could not be reached. */
export const callServer: Send = async (method, path, body) => {
  if (token === undefined) token = await store.read();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(SERVER_URL + path, {
      method,
      signal: stop.signal,
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  } catch {
    // No signal, no answer in time, or something other than the server answered.
    return { status: 0, body: {} };
  } finally {
    clearTimeout(timer);
  }
};
