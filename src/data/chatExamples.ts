/**
 * Example questions the assistant learns from, in English, Malayalam, and Malayalam typed in English letters.
 * To teach it something new, add a line here. `none` is for things it must not answer.
 */
export const CHAT_EXAMPLES: Record<string, string[]> = {
  ignoaps: [
    'oldage penshan', 'old age pention', 'old age pension', 'pension for old people', 'my father is 65 years old and needs money', 'my grandmother is 70 with no income', 'monthly help for elderly parents',
    'grandparents have no one to support them', 'senior citizen monthly money', 'help for aged people without income',
    'വാർദ്ധക്യ പെൻഷൻ', 'പ്രായമായവർക്ക് പെൻഷൻ', 'അപ്പൂപ്പന് 70 വയസ്സായി', 'മുത്തശ്ശിക്ക് വരുമാനമില്ല', 'വയസ്സായ അച്ഛനും അമ്മയ്ക്കും സഹായം',
    'vardhakya pension', 'prayamaya ammakku pension', 'appooppanu pension', 'muthassikku sahayam', 'vayassaya achanu paisa', 'muthachan muthassi pension',
  ],
  agri_pension: [
    'farm worker pension', 'agricultural labourer pension', 'worked in the paddy field for years', 'my mother did farm labour for other people', 'retired from field work on farms', 'pension for people who worked in fields',
    'കർഷകത്തൊഴിലാളി പെൻഷൻ', 'പാടത്ത് പണിയെടുത്തവർക്ക്', 'വയലിൽ പണി ചെയ്ത അമ്മയ്ക്ക് പെൻഷൻ',
    'karshaka thozhilali pension', 'paadathu pani cheytha ammakku', 'vayalil pani eduthavarkku pension', 'krishi pani cheyyunna thozhilali',
  ],
  vayomithram: [
    'vayomithram', 'mobile clinic for the elderly', 'free medicines for old people in the city', 'doctor who comes to our ward for old people', 'clinic van in municipality', 'home visit by doctor for old people',
    'വയോമിത്രം', 'വയോജനങ്ങൾക്ക് സൗജന്യ മരുന്ന് ക്ലിനിക്', 'മൊബൈൽ ക്ലിനിക്', 'vayomithram clinic', 'prayamayavarkku free clinic', 'doctor vandi varunna clinic',
  ],
  widow_pension: [
    'widdo pention', 'vidow penshan', 'widow pension', 'my husband died', 'she lost her husband', 'my sister is a widow', 'husband passed away and there is no income', 'husband left me years ago', 'deserted by husband', 'help after death of husband',
    'വിധവാ പെൻഷൻ', 'ഭർത്താവ് മരിച്ചു', 'ഭർത്താവ് മരിച്ചുപോയ സ്ത്രീക്ക് സഹായം', 'ഭർത്താവ് ഉപേക്ഷിച്ചു പോയി', 'അമ്മ വിധവയാണ്',
    'vidhava pension', 'bharthavu marichu poyi', 'chechi vidhavayanu', 'bharthavu upekshichu', 'vidhavakalkku sahayam',
  ],
  unmarried_women_pension: [
    'pension for unmarried women', 'she never got married and is above 50', 'single woman aged 55', 'my aunt is not married', 'woman who did not marry',
    'അവിവാഹിതകൾക്ക് പെൻഷൻ', 'കല്യാണം കഴിക്കാത്ത സ്ത്രീക്ക് പെൻഷൻ', 'വിവാഹം കഴിക്കാത്ത ചേച്ചിക്ക് 52 വയസ്സ്',
    'avivahitha pension', 'kalyanam kazhichittilla chechikku 50 vayassu', 'vivaham kazhikkatha sthree', 'kalyanam kazhikkatha ammayi',
  ],
  sthree_suraksha: [
    'sthree suraksha', '1000 rupees a month for women', 'housewife monthly money', 'help for a woman without a job', 'unemployed woman 40 years', 'homemaker allowance',
    'സ്ത്രീ സുരക്ഷാ പദ്ധതി', 'വീട്ടമ്മമാർക്ക് മാസം ആയിരം രൂപ', 'ജോലിയില്ലാത്ത സ്ത്രീകൾക്ക് 1000 രൂപ',
    'sthree suraksha 1000 rupa', 'veettammakku masam 1000', 'joli illatha sthreekalkku paisa', 'veettamma pension',
  ],
  disability_pension: [
    'disability pension', 'my son is disabled', 'he lost his hand in the past', 'she cannot see', 'my sister is deaf', 'cannot walk since birth', 'mentally disabled child', 'uses a wheelchair', 'person who is blind needs help', 'one leg was removed', 'physically challenged',
    'ഭിന്നശേഷി പെൻഷൻ', 'കാഴ്ചയില്ല', 'കാഴ്ച ഇല്ലാത്ത ആൾക്ക് സഹായം', 'നടക്കാൻ കഴിയാത്ത മകന്', 'കേൾവിയില്ലാത്ത കുട്ടി', 'കൈ നഷ്ടപ്പെട്ടു',
    'bhinnasheshi pension', 'kaazhcha illa', 'kannu kaanilla', 'nadakkan pattatha monu', 'chevi kelkkilla', 'kaalu nashtapettu', 'vikalanga pension',
  ],
  aswasakiranam: [
    'aswasakiranam', 'money for the person who takes care of a patient', 'I take care of my bedridden father', 'caring for paralysed husband all day', 'I left my job to look after my mother', 'caregiver allowance', 'she is bedridden and I look after her',
    'ആശ്വാസകിരണം', 'കിടപ്പുരോഗിയെ നോക്കുന്നവർക്ക് സഹായം', 'കിടപ്പിലായ അമ്മയെ നോക്കുന്നു', 'പരിചരിക്കുന്ന ആൾക്ക് പണം',
    'aswasakiranam', 'kidappu rogiye nokkunnavarkku', 'kidappilaya ammaye njan nokkunnu', 'paricharikkunna aalkku paisa',
  ],
  kasp_pmjay: [
    'karunya health card', 'health insurance for family', 'hospital bill is too high', 'we cannot pay for the operation', 'surgery cost help', 'free treatment in hospital', 'cancer treatment money', 'heart surgery expense', '5 lakh health cover', 'cashless hospital card', 'dialysis cost',
    'കാരുണ്യ ആരോഗ്യ സുരക്ഷ', 'ആശുപത്രി ചെലവ്', 'ഓപ്പറേഷന് പണം വേണം', 'ശസ്ത്രക്രിയയ്ക്ക് സഹായം', 'ചികിത്സയ്ക്ക് പണമില്ല', 'സൗജന്യ ചികിത്സ കാർഡ്',
    'karunya card', 'ashupathri bill adakkan', 'operationu paisa venam', 'chikitsakku panam illa', 'surgery cheyyan sahayam', 'health card evide kittum',
  ],
  ayushman_vay_vandana: [
    'ayushman vay vandana', 'health insurance above 70', 'health cover for my 78 year old grandfather', 'insurance for grandmother', 'free treatment for people over 70', 'senior citizen health insurance',
    'വയ വന്ദന', '70 കഴിഞ്ഞവർക്ക് ഇൻഷുറൻസ്', 'മുത്തശ്ശിക്ക് ആരോഗ്യ ഇൻഷുറൻസ്', 'vaya vandana card', '70 vayassu kazhinjavarkku insurance', 'muthassikku health insurance',
  ],
  pmmvy: [
    'pregnant woman money', 'my wife is pregnant', 'expecting a baby', 'first baby benefit 5000', 'maternity benefit', 'I am three months pregnant', 'second child girl 6000',
    'ഗർഭിണിക്ക് സഹായം', 'ഭാര്യ ഗർഭിണിയാണ്', 'ആദ്യ കുഞ്ഞിന് പണം', 'മാതൃവന്ദന',
    'garbhini sahayam', 'garbhiniyaya bharyakku paisa', 'aadyathe kunjinu 5000', 'njan garbhiniyanu', 'mathru vandana yojana',
  ],
  jsy: [
    'janani suraksha', 'money after hospital delivery', 'delivery in government hospital money', 'cash for delivering baby in hospital', 'giving birth in health centre', '700 rupees for delivery',
    'ജനനി സുരക്ഷ', 'ആശുപത്രിയിൽ പ്രസവിച്ചാൽ പണം', 'പ്രസവത്തിന് 700 രൂപ', 'prasavam sarkar ashupathriyil', 'prasavathinu paisa', 'janani suraksha yojana',
  ],
  uip: [
    'free vaccines for children', 'are baby vaccines free', 'does vaccination cost money', 'universal immunization programme', 'where are free injections given for children', 'is there a charge for baby injections',
    'കുട്ടികൾക്ക് സൗജന്യ വാക്സിൻ', 'കുത്തിവയ്പ്പിന് പണം വേണോ', 'kuttikalkku free vaccine', 'kuthiveppu sowjanyam aano', 'vaccine edukkan paisa veno',
  ],
  life_mission: [
    'life mission house', 'we do not have a house', 'living in a rented house', 'want to build a house', 'we have no land and no house', 'our hut leaks in the rain', 'homeless family', 'money to construct our own home', 'staying in a shed',
    'ലൈഫ് മിഷൻ വീട്', 'വീടില്ല', 'സ്വന്തം വീട് വേണം', 'വീട് വയ്ക്കാൻ പണം', 'വാടക വീട്ടിലാണ് താമസം', 'ഭൂമിയും വീടും ഇല്ല',
    'veedu illa', 'njangalkku veedilla', 'swantham veedu venam', 'veedu vekkan paisa', 'vaadaka veettil aanu', 'sthalavum veedum illa', 'veedillatha kudumbam',
  ],
  pm_ujjwala: [
    'free gas connection', 'ujjwala', 'we use firewood for cooking', 'need lpg cylinder', 'cooking on wood stove with smoke', 'gas stove for poor family', 'new gas connection',
    'സൗജന്യ ഗ്യാസ് കണക്ഷൻ', 'വിറകടുപ്പിലാണ് പാചകം', 'ഗ്യാസ് അടുപ്പ് വേണം', 'free gas connection venam', 'virakaduppil aanu pachakam', 'gas cylinder kittan', 'viraku upayogikkunnu',
  ],
  pm_kisan: [
    'pm kisan', 'farmer 6000 a year', 'I own farm land', 'money for farmers', '2000 every four months', 'we have agricultural land and grow rice', 'small farmer support',
    'കർഷകർക്ക് 6000 രൂപ', 'കൃഷിഭൂമിയുണ്ട്', 'കർഷക സഹായം', 'കൃഷിക്കാർക്ക് പണം',
    'karshakarkku 6000', 'krishi bhoomi undu', 'krishikkaranu sahayam', 'kisan paisa', 'krishi cheyyunna bhoomi swanthamayi undu',
  ],
  pm_sym: [
    'shram yogi', 'pension for daily wage workers', 'street vendor pension', 'auto driver wants pension at 60', 'I do coolie work', 'maid pension after 60', 'pay monthly now and get 3000 pension later', 'construction worker retirement', 'I run a small tea stall',
    'കൂലിപ്പണിക്കാർക്ക് പെൻഷൻ', 'ഓട്ടോ ഡ്രൈവർക്ക് പെൻഷൻ', 'വഴിയോര കച്ചവടക്കാർക്ക്', 'koolippanikkaranu pension', 'auto odikkunnavarkku pension', 'vazhiyora kachavadam cheyyunnu', '60 vayassil 3000 pension',
  ],
  egrantz: [
    'scholarship for students', 'college fees help', 'my son is in plus one', 'daughter is studying for a degree', 'sc student fee', 'obc scholarship', 'help to pay tuition fees', 'money for higher studies', 'e grantz', 'diploma course fee',
    'സ്കോളർഷിപ്പ്', 'കോളേജ് ഫീസ്', 'മകന്റെ പഠനത്തിന് സഹായം', 'പ്ലസ് ടു പഠിക്കുന്ന കുട്ടിക്ക്', 'പഠിക്കാൻ പണമില്ല',
    'scholarship kittumo', 'college fees adakkan', 'makalude padanathinu', 'plus two padikkunna monu', 'degree padikkan paisa',
  ],
  sukanya_samriddhi: [
    'sukanya samriddhi', 'save for daughter future', 'savings account for girl', 'deposit for my little girl', 'saving for daughter wedding', 'post office scheme for girl child', 'invest for baby girl', 'save little by little for her wedding', 'keep money aside for my daughter', 'start saving for her marriage while she is a baby',
    'സുകന്യ സമൃദ്ധി', 'മകൾക്ക് വേണ്ടി നിക്ഷേപം', 'പെൺകുട്ടിയുടെ പേരിൽ അക്കൗണ്ട്', 'മകളുടെ കല്യാണത്തിന് സമ്പാദ്യം',
    'makalkku vendi nikshepam', 'penkuttikku account', 'makalude kalyanathinu paisa sookshikkan', 'sukanya account',
  ],
  kr_narayanan_housing: [
    'kr narayanan housing', 'narayanan bhavana padhathi', 'sc family wants to build a house', 'sc housing scheme 6 lakh', 'scheduled caste house construction money', 'we are sc and have land but no house', 'scheduled caste family living in a hut on our own plot', 'we own 3 cents and live in a hut', 'കെ ആർ നാരായണൻ ഭവന പദ്ധതി', 'പട്ടികജാതി കുടുംബത്തിന് വീട് പണിയാൻ', 'pattikajathi veedu nirmanam', 'sc kudumbathinu veedu paniyan',
  ],
  sc_land_purchase: [
    'buy land for a house plot', 'sc family has no land', 'landless scheduled caste family', 'money to purchase a plot', 'want to buy 5 cents of land', 'ഭൂമി വാങ്ങാൻ സഹായം', 'ഭൂരഹിത പട്ടികജാതി കുടുംബം', 'സ്ഥലം വാങ്ങാൻ പണം', 'sthalam vangan paisa', 'bhoomi vangan sahayam', 'sc bhoorahitha kudumbam',
  ],
  sc_house_repair: [
    'repair my old house', 'house renovation grant', 'roof is broken need to fix it', 'house maintenance money', 'renovate our damaged home', 'walls are cracked', 'roof may fall', 'mend the house', 'ceiling leaks', 'വീട് നന്നാക്കാൻ പണം', 'വീട് പുതുക്കിപ്പണിയാൻ', 'ഭവന പുനരുദ്ധാരണം', 'veedu nannakkan paisa', 'veedu puthukki paniyan', 'melkoora nannakkan',
  ],
  sc_marriage: [
    'marriage assistance for sc girls', 'help for my daughter wedding expenses', 'money to conduct a marriage', 'wedding cost help', 'daughter is getting married next month', 'വിവാഹ ധനസഹായം', 'മകളുടെ വിവാഹ ചെലവിന് സഹായം', 'കല്യാണം നടത്താൻ പണം', 'മകളുടെ കല്യാണ ചെലവ്', 'കല്യാണത്തിന് ധനസഹായം', 'vivaha sahayam', 'kalyanam nadathan paisa', 'makalude kalyana chelavu',
  ],
  sc_study_room: [
    'study room at home', 'build a room for my child to study', 'no space at home for studying', 'no quiet room for homework', 'children cannot study at home because it is crowded', 'padanamuri', 'school child needs a separate room', 'പഠനമുറി', 'കുട്ടിക്ക് പഠിക്കാൻ മുറി പണിയാൻ', 'padana muri paniyan', 'padikkan muri illa', 'kuttikku padikkan oru muri',
  ],
  sc_self_employment: [
    'start a small business', 'money to open a shop', 'self employment help', 'want to start my own tailoring unit', 'loan subsidy for new business', 'സ്വയം തൊഴിൽ സഹായം', 'കട തുടങ്ങാൻ പണം', 'ചെറിയ ബിസിനസ് തുടങ്ങാൻ', 'swayam thozhil', 'kada thudangan sahayam', 'business thudangan paisa',
  ],
  sc_farm_land: [
    'buy agricultural land', 'money to purchase farm land', 'want land for farming but have none', 'sc farmer land purchase', '25 cents of farm land', 'കൃഷിഭൂമി വാങ്ങാൻ', 'കൃഷിക്ക് ഭൂമി വാങ്ങാൻ സഹായം', 'കൃഷി ചെയ്യാൻ സ്ഥലം വാങ്ങണം', 'krishi bhoomi vangan', 'krishikku sthalam vanganam',
  ],
  pmsby: [
    'suraksha bima', 'pmsby', '20 rupees insurance', 'insurance for accidents', 'cover if I am hurt at work', 'bank took 20 rupees', 'അപകട ഇൻഷുറൻസ്', '20 രൂപ ഇൻഷുറൻസ്', 'സുരക്ഷാ ബീമ', 'apakada insurance', '20 roopa insurance',
  ],
  pmjjby: [
    'jeevan jyoti', 'pmjjby', 'life insurance', '436 rupees insurance', 'money for my family after my death', 'bank took 436 rupees', 'ലൈഫ് ഇൻഷുറൻസ്', 'ജീവൻ ജ്യോതി', '436 രൂപ', '436 roopa insurance', 'njan marichal kudumbathinu paisa',
  ],
  atal_pension: [
    'atal pension', 'apy', 'bank pension scheme', 'save every month for a pension', '5000 pension after 60', 'join a pension while I am young', 'അടൽ പെൻഷൻ', 'ബാങ്ക് വഴി പെൻഷൻ', 'മാസം അടച്ച് 5000 പെൻഷൻ', 'atal pension yojana', 'bankil masam adachu pension',
  ],

  // Doubts. The answers are in chatAnswers.ts.
  two_pensions: ['can I get two pensions', 'get 2 pensions', 'can a person have two pensions', 'I already get a pension can I apply for another', 'both widow and old age pension together', 'more than one pension', 'രണ്ട് പെൻഷൻ ഒരുമിച്ച് കിട്ടുമോ', 'ഒരു പെൻഷൻ ഉണ്ട് മറ്റൊന്ന് കിട്ടുമോ', 'randu pension kittumo', 'oru pension undu vere pension kittumo'],
  no_document: ['I do not have the documents', 'what if a certificate is missing', 'lost my ration card', 'income certificate is not there', 'where do I get an income certificate', 'my income certificate has expired', 'certificate is out of date', 'രേഖകൾ ഇല്ലെങ്കിൽ എന്ത് ചെയ്യും', 'വരുമാന സർട്ടിഫിക്കറ്റ് ഇല്ല', 'സർട്ടിഫിക്കറ്റിന്റെ കാലാവധി കഴിഞ്ഞു', 'rekha illenkil enthu cheyyum', 'income certificate illa', 'certificate kalavadhi kazhinju'],
  how_long: ['how long does it take', 'when will the money come after applying', 'how many months to get approval', 'why is it taking so long', 'എത്ര ദിവസം എടുക്കും', 'പണം എപ്പോൾ കിട്ടും', 'എത്ര കാലം കാത്തിരിക്കണം', 'ethra divasam edukkum', 'paisa eppol kittum', 'ethra masam kazhinju kittum'],
  fee: ['is there a fee for applying', 'does it cost money to apply', 'someone asked me for money', 'agent wants a commission', 'should I give a bribe', 'is the application free', 'must I give money to the officer', 'do we need to pay someone', 'അപേക്ഷിക്കാൻ പണം കൊടുക്കണോ', 'ഏജന്റ് പണം ചോദിക്കുന്നു', 'ഫീസ് ഉണ്ടോ', 'apekshikkan fees undo', 'agent paisa chodikkunnu', 'panam kodukkano', 'kaikkooli chodichu'],
  akshaya: ['what is an akshaya centre', 'where is the akshaya center', 'what do they do at akshaya', 'അക്ഷയ കേന്ദ്രം എന്താണ്', 'akshaya kendram enthanu', 'akshaya evide'],
  ration_card: ['what is a pink ration card', 'yellow card meaning', 'what does bpl mean', 'difference between aay and phh', 'which colour ration card do I need', 'white ration card', 'ബിപിഎൽ എന്താണ്', 'പിങ്ക് കാർഡ്', 'മഞ്ഞ കാർഡ് ആർക്ക്', 'bpl ennal enthanu', 'pink card enthanu', 'manja card'],
  rejected: ['my application was rejected', 'they refused my application', 'application denied what next', 'why did they reject it', 'can I apply again after rejection', 'അപേക്ഷ നിരസിച്ചു', 'അപേക്ഷ തള്ളി ഇനി എന്ത് ചെയ്യും', 'apeksha thalli', 'apeksha nirasichu ini enthu cheyyum', 'application reject aayi'],
  who_decides: ['who approves the application', 'who makes the final decision', 'who decides about my pension', 'does the app decide', 'who will check my application', 'ആരാണ് തീരുമാനിക്കുന്നത്', 'aaranu theerumanikkunnathu', 'aaranu approve cheyyunnathu'],
  wrong_details: ['my details are wrong', 'date of birth is incorrect in the app', 'how do I correct my name', 'phone number changed', 'wrong information in my record', 'എന്റെ വിവരങ്ങൾ തെറ്റാണ്', 'പേര് തിരുത്തണം', 'ente details thettanu', 'peru thiruthanam', 'phone number maari'],
  how_apply: ['how do I apply for a scheme', 'steps to apply', 'how to start an application', 'what should I do to apply', 'എങ്ങനെ അപേക്ഷിക്കാം', 'അപേക്ഷിക്കാൻ എന്ത് ചെയ്യണം', 'engane apekshikkam', 'apekshikkan enthu cheyyanam'],
  mustering: ['what is mustering', 'do I have to do mustering every year', 'life certificate for pension', 'pension stopped because of mustering', 'മസ്റ്ററിംഗ് എന്താണ്', 'mustering eppol cheyyanam', 'mustering enthanu'],

  none: [
    'cricket score', 'mobile phone service shop', 'my car broke down', 'fix my television', 'scooter repair shop', 'cycle repair', 'puncture repair for my scooter', 'where can I repair my watch', 'repair my phone screen', 'who won the football game', 'what is the weather', 'will it rain today', 'tell me a story', 'say something funny', 'sing a song', 'movie tickets', 'new film release', 'best phone to buy', 'laptop price', 'how to make curry', 'recipe for fish', 'bus timings', 'train to kochi',
    'who is the prime minister', 'what is the capital of india', 'gold price today', 'lottery result', 'my neighbour details', 'does my neighbour get money', 'what about the next house people', 'love advice', 'exam results date', 'translate this',
    'what schemes can I get', 'which schemes match me', 'what help is available', 'show all schemes', 'my application status', 'where do I apply', 'what documents are needed', 'how much money', 'who can get it', 'am I eligible',
    'ഇന്ന് മഴ പെയ്യുമോ', 'സിനിമ', 'കളി ജയിച്ചത് ആര്', 'ഏതൊക്കെ പദ്ധതി കിട്ടും', 'എവിടെ അപേക്ഷിക്കണം', 'എത്ര കിട്ടും', 'mazha peyyumo', 'cinema undo', 'kali aaru jayichu', 'enikku enthokke kittum', 'evide apekshikkanam', 'ethra kittum',
  ],
};
