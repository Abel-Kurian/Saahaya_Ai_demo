import { Linking, Platform, Share } from 'react-native';
import { native } from '../platform/native';
import { CareEvent, EligibilityResult, Household, Language, Member } from '../types/models';
import { docLabel } from '../engine/documents';
import { formatDate } from './dates';
import { cardCode, qrSvg } from './qr';

export interface CardData {
  household: Household;
  member: Member;
  schemes: EligibilityResult[];
  due: { event: CareEvent; name: string }[];
  today: string;
}

/** The same content is used for the printed card, the SMS and the share sheet. */
export function cardText({ household, member, schemes, due, today }: CardData, lang: Language): string {
  const ml = lang === 'ml';
  const lines = [
    `${ml ? 'സഹായ' : 'Sahaaya'}: ${member.name}, ${household.ward}`,
    ml ? 'അപേക്ഷിക്കാവുന്ന പദ്ധതികൾ:' : 'Schemes to apply for:',
    ...schemes.map((r, i) => `${i + 1}. ${ml ? r.scheme.nameMl : r.scheme.name}`),
  ];
  if (due.length > 0) {
    lines.push(ml ? 'തീയതികൾ:' : 'Dates:');
    due.forEach(({ event, name }) => lines.push(`${name}: ${ml ? event.titleMl : event.title}, ${formatDate(event.dueDate, lang)}`));
  }
  lines.push(ml ? `അന്തിമ തീരുമാനം പഞ്ചായത്തിന്റേത്. ${formatDate(today, lang)}` : `The panchayat makes the final decision. ${formatDate(today)}`);
  return lines.join('\n');
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function cardHtml(data: CardData, lang: Language): string {
  const { household, member, schemes, due, today } = data;
  const ml = lang === 'ml';
  const e = escapeHtml;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${e(member.name)}</title><style>
@page{size:A5;margin:12mm}body{font:12pt/1.45 "Nirmala UI","Noto Sans Malayalam",system-ui,sans-serif;color:#15211F;margin:0}
h1{font-size:17pt;margin:0}h2{font-size:12pt;margin:14pt 0 4pt;border-bottom:1pt solid #999;padding-bottom:2pt}
p{margin:2pt 0}ol,ul{margin:0;padding-left:16pt}li{margin:5pt 0}small{display:block;color:#444;font-size:10pt}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm}header small{font-family:monospace;font-size:8pt;text-align:center}
</style></head><body><header><div><h1>${e(member.name)}</h1><p>${e(household.headName)}, ${e(household.ward)}, ${e(household.panchayat)}</p></div><div>${qrSvg(cardCode(household.id))}<small>${e(household.id)}</small></div></header>
<h2>${ml ? 'അപേക്ഷിക്കാവുന്ന പദ്ധതികൾ' : 'Schemes you can apply for'}</h2><ol>${schemes
    .map((r) => {
      const missing = r.docsRequired.filter((d) => !r.docsHeld.includes(d)).map((d) => docLabel(d, lang));
      return `<li><b>${e(ml ? r.scheme.nameMl : r.scheme.name)}</b><small>${e(ml ? r.scheme.benefitMl : r.scheme.benefit)}</small><small>${ml ? 'എവിടെ' : 'Where'}: ${e(r.scheme.whereToApply)}</small>${missing.length ? `<small>${ml ? 'കൊണ്ടുവരേണ്ട രേഖകൾ' : 'Still needed'}: ${e(missing.join(', '))}</small>` : ''}</li>`;
    })
    .join('')}</ol>${
    due.length
      ? `<h2>${ml ? 'ഓർക്കേണ്ട തീയതികൾ' : 'Dates to remember'}</h2><ul>${due.map(({ event, name }) => `<li>${e(name)}: ${e(ml ? event.titleMl : event.title)}, ${formatDate(event.dueDate, lang)}</li>`).join('')}</ul>`
      : ''
  }<h2>${ml ? 'സഹായം' : 'Help'}</h2><p>${ml ? 'ആശാ പ്രവർത്തകയെ ബന്ധപ്പെടുക. അടിയന്തര സാഹചര്യത്തിൽ 108 വിളിക്കുക.' : 'Ask your ASHA worker. In an emergency, call 108.'}</p>
<p><small>${ml ? 'അന്തിമ തീരുമാനം പഞ്ചായത്തിന്റേതാണ്.' : 'The panchayat makes the final decision.'} ${formatDate(today, lang)}</small></p></body></html>`;
}

export const canPrint = Platform.OS === 'web' || !!native.print();

/** Phones print or make a PDF through the system. Browsers print a hidden frame, so the app stays on screen. */
export async function printCard(data: CardData, lang: Language): Promise<void> {
  if (Platform.OS !== 'web') {
    await native.print()?.printAsync({ html: cardHtml(data, lang) });
    return;
  }
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  frame.srcdoc = cardHtml(data, lang);
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.appendChild(frame);
}

/** Shares a PDF where the phone can make one, otherwise plain text. */
export async function shareCard(data: CardData, lang: Language): Promise<void> {
  const print = native.print();
  const sharing = native.sharing();
  if (print && sharing) {
    const { uri } = await print.printToFileAsync({ html: cardHtml(data, lang) });
    return sharing.shareAsync(uri, { UTI: '.pdf', mimeType: 'application/pdf' });
  }
  await Share.share({ message: cardText(data, lang) });
}

/** Opens the phone's own SMS app with the message filled in. The ASHA worker presses send. */
export async function openSms(data: CardData, lang: Language): Promise<boolean> {
  const separator = Platform.OS === 'ios' ? '&' : '?';
  try {
    await Linking.openURL(`sms:${data.household.phone}${separator}body=${encodeURIComponent(cardText(data, lang))}`);
    return true;
  } catch {
    return false;
  }
}
