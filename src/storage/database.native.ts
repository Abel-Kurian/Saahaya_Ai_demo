import { usesServer } from '../platform/server';
import { requireOptionalNativeModule } from 'expo';
import { SqlDatabase } from './sqlStore';

interface SqliteModule {
  openDatabaseAsync(name: string): Promise<SqlDatabase>;
}

function sqlite(): SqliteModule | null {
  // Asked first, because loading the package without its native half stops the app with a red screen, and a
  // try block does not catch that. It happens when Expo Go or a development build is older than the package.
  if (!requireOptionalNativeModule('ExpoSQLite')) return null;
  try {
    return require('expo-sqlite') as SqliteModule;
  } catch {
    return null;
  }
}

/** Null when expo-sqlite is not installed yet. Throws if it is there but the database will not open. */
export async function openDatabase(): Promise<SqlDatabase | null> {
  const module = sqlite();
  return module ? module.openDatabaseAsync(usesServer ? 'sahaaya-server.db' : 'sahaaya.db') : null;
}
