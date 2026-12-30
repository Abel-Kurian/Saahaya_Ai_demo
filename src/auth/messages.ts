import { AuthError, MIN_PASSWORD } from './accounts';

type Tr = (en: string, ml: string) => string;

export function authMessage(error: AuthError, tr: Tr, waitSeconds = 0): string {
  const wait = waitSeconds >= 60 ? tr(`${Math.ceil(waitSeconds / 60)} minutes`, `${Math.ceil(waitSeconds / 60)} മിനിറ്റ്`) : tr(`${waitSeconds} seconds`, `${waitSeconds} സെക്കൻഡ്`);
  switch (error) {
    case 'wrong': return tr('That username or password is not right.', 'യൂസർനെയിമോ പാസ്‌വേഡോ ശരിയല്ല.');
    case 'locked': return tr(`Too many wrong tries. Wait ${wait}, then try again.`, `പലതവണ തെറ്റി. ${wait} കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക.`);
    case 'disabled': return tr('This account is switched off. Ask whoever gave it to you.', 'ഈ അക്കൗണ്ട് നിർത്തിവച്ചിരിക്കുന്നു. അക്കൗണ്ട് നൽകിയവരോട് ചോദിക്കുക.');
    case 'username_taken': return tr('Someone already has that username. Choose another.', 'ഈ യൂസർനെയിം നിലവിലുണ്ട്. മറ്റൊന്ന് തിരഞ്ഞെടുക്കുക.');
    case 'username_invalid': return tr('Use 3 to 30 English letters or numbers, with no spaces.', '3 മുതൽ 30 വരെ ഇംഗ്ലീഷ് അക്ഷരങ്ങളോ അക്കങ്ങളോ, ഇടവിടാതെ.');
    case 'password_short': return tr(`Use at least ${MIN_PASSWORD} characters.`, `കുറഞ്ഞത് ${MIN_PASSWORD} അക്ഷരങ്ങൾ വേണം.`);
    case 'password_common': return tr('That is too easy to guess. Avoid common words, repeated letters and the username.', 'ഇത് എളുപ്പത്തിൽ ഊഹിക്കാം. സാധാരണ വാക്കുകളും യൂസർനെയിമും ഒഴിവാക്കുക.');
    case 'password_same': return tr('Choose a password you are not using now.', 'ഇപ്പോഴുള്ളതല്ലാത്ത പാസ്‌വേഡ് തിരഞ്ഞെടുക്കുക.');
    case 'name_missing': return tr('Enter a name.', 'പേര് നൽകുക.');
    case 'last_admin': return tr('This is the only admin account, so it has to stay on.', 'ഇത് ഒരേയൊരു അഡ്മിൻ അക്കൗണ്ടാണ്; നിർത്താനാവില്ല.');
    case 'no_match': return tr('These details don’t match. Check the family code and mobile number, or ask your field officer.', 'വിവരങ്ങൾ യോജിക്കുന്നില്ല. കുടുംബ കോഡും മൊബൈൽ നമ്പറും പരിശോധിക്കുക, അല്ലെങ്കിൽ ഫീൽഡ് ഓഫീസറോട് ചോദിക്കുക.');
    case 'offline': return tr('The server can’t be reached. Check the internet connection and try again.', 'സെർവറുമായി ബന്ധപ്പെടാനായില്ല. ഇന്റർനെറ്റ് കണക്ഷൻ പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കുക.');
    case 'failed': return tr('The server did not accept this. Check what you typed.', 'സെർവർ ഇത് സ്വീകരിച്ചില്ല. നൽകിയ വിവരങ്ങൾ പരിശോധിക്കുക.');
    case 'not_allowed': return tr('Your account can’t do that.', 'നിങ്ങളുടെ അക്കൗണ്ടിന് ഇത് ചെയ്യാനാവില്ല.');
  }
}
