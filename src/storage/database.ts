import { SqlDatabase } from './sqlStore';

/**
 * Browsers: no SQLite. expo-sqlite can run there, but only with extra server settings, so the browser keeps
 * using its own storage. Phones use database.native.ts instead of this file.
 */
export async function openDatabase(): Promise<SqlDatabase | null> {
  return null;
}
