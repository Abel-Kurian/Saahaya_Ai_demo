/**
 * Words that mean much the same thing here, in English, Malayalam and Malayalam in English letters. The model
 * sees the group as well as the word, so what it learns from "snake bit my son" also covers "cobra bit uncle".
 *
 * Matched at the start of a word, because Malayalam adds endings: "അമ്മ" also finds "അമ്മയ്ക്ക്". A word ending
 * in $ has to match in full.
 */
const GROUPS: Record<string, string> = {
  person: 'my$ mother father mom$ mum$ mummy dad$ daddy papa$ husband wife son$ sons$ daughter brother sister uncle aunt grand baby babies child kid$ kids$ boy girl man$ woman lady friend neighbour neighbor someone somebody he$ she$ him$ her$ his$ they$ amma achan$ achchan achachan ammachi appachan muthach bharthavu bharya makan$ makal makante makalk mon$ mone$ mol$ mole$ kunju kunji kutti chettan chechi അമ്മ അച്ഛ ഭർത്താ ഭാര്യ മകൻ മകള മകന മക്ക കുഞ്ഞ കുട്ടി ചേട്ട ചേച്ചി മുത്തശ്ശ മുത്തച്ഛ അപ്പൂപ്പ അമ്മൂമ്മ അയാ',
  husband: 'husband bharthavu bharthav bharthaav ഭർത്താ',
  bitingAnimal: 'snake cobra viper krait scorpion dog$ dogs$ wasp bee$ bees$ spider centipede monkey pambu paambu moorkhan anali thel$ theel patti$ kadannal പാമ്പ് പാമ്പി മൂർഖ അണലി തേൾ പട്ടി കടന്നൽ നായ',
  bite: 'bit$ bite bites bitten biting stung sting kadichu kadicch kothi$ kuthi$ കടിച്ച കടിയേ കൊത്തി കുത്തി$',
  fell: 'fell$ fall$ fallen falling collapsed collapse slipped veenu veen വീണു വീണ കുഴഞ്ഞ',
  notResponding: 'unconscious faint responding waking conscious lifeless limp$ motionless anangunn mindunn ezhunn bodham ബോധ മിണ്ട അനങ്ങ എഴുന്നേ കേൾക്കുന്നില്ല വിളിച്ചിട്ട്',
  breath: 'breath breathe breathing breathless chok gasp suffocat shwasam swasam shvasam ശ്വാസ ശ്വസി',
  blood: 'blood bleed bled$ choru$ chora raktham rektham ചോര രക്ത',
  chest: 'chest heart nenj nenchu hridaya നെഞ്ച ഹൃദയ',
  poison: 'poison kerosene petrol$ phenyl acid$ pesticide bleach swallowed overdose visham manenna വിഷ മണ്ണെണ്ണ കീടനാശിനി',
  burn: 'burn burnt scald pollal polli$ പൊള്ള',
  labour: 'labour$ labor$ contraction delivery prasav പ്രസവ',
  pregnant: 'pregnan expecting garbh ഗർഭ',
  pain: 'pain ache aching hurts sore$ vedana വേദന',
  serious: 'emergency urgent urgently immediately quickly ambulance dying serious vegam$ pettenn rakshi അടിയന്ത ആംബുല രക്ഷി പെട്ടെന്ന് വേഗ',
  accident: 'accident crash injur wound electrocut electric shock$ drown apakadam murivu അപകട മുറിവ ഷോക്ക',
  hit: 'beat beats beating beaten hit$ hits$ hitting slap slaps slapping slapped kick punch thall$ thallu thalli thallum adikkunn adikkum adichu തല്ല അടിക്ക അടിച്ച ചവിട്ട',
  cruelty: 'abuse violen harass torture threat molest rape stalk dowry dirty$ badly$ touched touches forced upadrav peedan bheeshani sthreedhan ഉപദ്രവ പീഡ ഭീഷണി സ്ത്രീധന ശല്യ',
  drunk: 'drunk drink drinks alcohol liquor kudichittu kudichu madyam കുടിച്ച മദ്യ',
  die: 'suicid die$ dying$ dead$ kill$ chava chath marikk മരിക്ക ആത്മഹ ചാക ചത്ത',
  died: 'died$ death$ widow$ expired late$ marichu maranam vidhava മരിച്ച മരണ വിധവ',
  live: 'live$ living$ life$ alive jeevi jeevitha ജീവി',
  sickness: 'fever cold$ cough vomit headache rash$ itch diarrh loose$ dizzy pani$ chuma thalavedana jaladosham chardhi പനി ചുമ തലവേദന ജലദോഷ ഛർദ്ദ വയറിളക്ക',
  medicine: 'medicine medication tablet pill$ pills$ syrup insulin dose$ gulika marunnu marunn മരുന്ന ഗുളിക',
  longIllness: 'bp$ pressure$ sugar$ diabet cholesterol asthma പ്രമേഹ പ്രഷർ ഷുഗർ',
  vaccine: 'vaccin injection immuni polio drops$ shot$ shots$ jab$ kuthivep kuthivaypu വാക്സി കുത്തിവ പോളിയോ',
  when: 'when$ date$ eppo eppol eppozh ennanu$ എപ്പോ തീയതി എന്നാണ് എന്ന്$',
  howMuch: 'much$ amount rupees rupee rs$ ethra ethray thuka എത്ര തുക രൂപ',
  where: 'where$ office$ evide എവിടെ',
  how: 'how$ engane engana എങ്ങനെ',
  who: 'who$ whom$ aarkk aark$ aarok aaru$ ആർക്ക ആരാ ആര്',
  why: 'why$ reason enthukond എന്തുകൊണ്ട കാരണ',
  papers: 'document documnt paper$ papers$ certificate proof$ rekha രേഖ സർട്ടിഫ കടലാസ',
  apply: 'apply aply$ register registration enroll form$ apeksha apekshi അപേക്ഷ രജിസ്റ്റ',
  approved: 'approv sanction status$ progress pending update pass$ paas nila$ അംഗീക പാസാ നില അനുവദി',
  money: 'money cash$ paisa panam kaash fund$ funds$ പണം പണത്ത പൈസ കാശ',
  notCome: 'stopped delay delayed late$ rejected refused kittiyilla kittunnilla mudang varunnilla vannilla കിട്ടിയില്ല കിട്ടുന്നില്ല മുടങ്ങ വന്നില്ല വരുന്നില്ല വൈകി',
  bribe: 'bribe extra$ kaikkooli kaikooli കൈക്കൂലി',
  official: 'officer official clerk$ staff$ counter panchayat village$ ഉദ്യോഗ ഓഫീസ പഞ്ചായ',
  call: 'call$ phone number helpline contact speak$ talk$ vilikk samsari ഫോൺ നമ്പർ വിളിക്ക സംസാരി',
  asha: 'asha$ ashaworker ആശാ ആശയെ',
  scheme: 'scheme benefit yojana padhath sahaya sahay assistance aid$ support$ പദ്ധതി സഹായ ആനുകൂ',
  pension: 'pension penshan പെൻഷ',
  old: 'old$ aged$ elder senior$ prayam vayass vardhak vayojan പ്രായ വയസ്സ വൃദ്ധ വാർദ്ധ വാർധ വയോജ',
  house: 'house$ home$ homeless shed$ hut$ roof$ rent$ rented tent$ veedu veed veettil$ veedill വീട ഭവന കൂര$',
  land: 'land$ farm farmer farming field$ fields$ paddy crop$ krishi karshak paadam padath കൃഷി കർഷക പാട',
  fuel: 'gas$ lpg$ cylinder firewood wood$ stove smoke viraku adupp adup ഗ്യാസ വിറക അടുപ്പ',
  bedridden: 'bedridden bed$ paralys carer caregiver caretaker kidapp thalarnn കിടപ്പ തളർന്ന കിടക്കുക',
  disabled: 'disab handicap wheelchair blind$ deaf$ crippled bhinnashesh vikalang ഭിന്നശേഷ വികലാംഗ കാഴ്ച കേൾവി',
  study: 'college school$ student study studies scholarship fees$ tuition education degree padikk പഠി കോളേജ സ്കോളർ ഫീസ വിദ്യ',
  hospital: 'hospital operation surgery treatment aashupathri chikil ആശുപത്രി ഓപ്പറേ ചികിത്സ',
  weather: 'rain weather hot$ mazha choodu മഴ ചൂട കാലാവസ്ഥ',
  leisure: 'movie cinema film$ song$ joke$ match$ cricket football festival race$ player holiday paattu സിനിമ പാട്ട തമാശ ക്രിക്ക ഫുട്ബോ ഉത്സവ അവധി',
  shopping: 'price$ prices$ cost$ costs$ kilo$ laptop computer$ ticket hotel$ gold$ vila$ വില ടിക്കറ്റ് സ്വർണ്ണ',
  travel: 'bus$ train$ flight$ distance dooram ബസ് ട്രെയിൻ ദൂരം',
};

const exact = new Map<string, string[]>();
/** Starts of words, by their first two letters, so each word is compared with only a few. */
const starts = new Map<string, [string, string][]>();
for (const [group, words] of Object.entries(GROUPS)) {
  for (const word of words.split(' ')) {
    if (word.endsWith('$')) {
      const w = word.slice(0, -1);
      exact.set(w, [...(exact.get(w) ?? []), group]);
    } else {
      const key = word.slice(0, 2);
      starts.set(key, [...(starts.get(key) ?? []), [word, group]]);
    }
  }
}

export function groupsOf(word: string): string[] {
  const found = (starts.get(word.slice(0, 2)) ?? []).filter(([w]) => word.startsWith(w)).map(([, g]) => g);
  return [...(exact.get(word) ?? []), ...found];
}
