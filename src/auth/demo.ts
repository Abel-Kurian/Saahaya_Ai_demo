import { DEMO_PROFILES } from '../data/seedData';
import { NewAccount } from './accounts';

/**
 * Ready-made accounts for trying the app. The password is public, so the one-tap set-up that uses it is only
 * offered in a development run, on a device with no accounts yet. It never touches accounts that already exist.
 */
export const DEMO_PASSWORD = 'demo1234';

export const DEMO_ADMIN: NewAccount = { username: 'admin', role: 'ADMIN', name: 'Panchayat Admin', password: DEMO_PASSWORD };

export const DEMO_USERS: Omit<NewAccount, 'password'>[] = [
  { username: 'sunitha', role: 'ASHA', name: DEMO_PROFILES.asha.name, ward: DEMO_PROFILES.asha.ward },
  { username: 'biju', role: 'HI', name: DEMO_PROFILES.inspector.name },
  { username: 'rajan', role: 'CITIZEN', name: DEMO_PROFILES.citizen.name, householdId: DEMO_PROFILES.citizen.householdId },
];
