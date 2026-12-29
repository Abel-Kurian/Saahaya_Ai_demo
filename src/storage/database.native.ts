import { SqlDatabase } from './sqlStore';

interface SqliteModule {
  openDatabaseAsync(name: string): Promise<SqlDatabase>;
}

function sqlite(): SqliteModule | null {
  try {
    return require('expo-sqlite') as SqliteModule;
  } catch {
    return null;
  }
}

/** Null when expo-sqlite is not installed yet. Throws if it is there but the database will not open. */
export async function openDatabase(): Promise<SqlDatabase | null> {
  const module = sqlite();
  return module ? module.openDatabaseAsync('sahaaya.db') : null;
}
