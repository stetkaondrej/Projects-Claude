/* ==========================================================================
   KATEGORIE A OBCHODNÍCI
   --------------------------------------------------------------------------
   Tady se dá nejsnáz něco změnit bez znalosti programování:

   KATEGORIE  id: [název, skupina, ikona, druh, komu]
              druh: v = výdaj, p = příjem, x = přesun (nepočítá se do rozpočtu)
              komu: 'rodina' = společný výdaj, 'karta' = patří tomu, čí kartou se platilo
   ZNACKY     [vzor, název, kategorie]  podle názvu obchodníka na výpisu
   ZPRAVY     [vzor, kategorie]         podle zprávy pro příjemce u převodů

   Vzor je text velkými písmeny bez háčků a čárek. Znak | znamená "nebo",
   ^ znamená "začíná na". Platí první vzor, který sedí, proto jsou konkrétní
   značky nahoře a obecná slova (RESTAURACE, HOTEL...) dole.

   Pravidla, která si nastavíš přímo v aplikaci, mají před těmito přednost.
   ========================================================================== */

const SKUPINY = {
  domov: 'Domov',
  jidlo: 'Jídlo',
  doprava: 'Doprava',
  rodina: 'Rodina',
  volno: 'Volný čas',
  ostatni: 'Ostatní'
};

const KATEGORIE = {
  bydleni:    ['Bydlení', 'domov', 'house', 'v', 'rodina'],
  energie:    ['Energie, internet, telefon', 'domov', 'zap', 'v', 'rodina'],
  pojisteni:  ['Pojištění', 'domov', 'shield-check', 'v', 'rodina'],
  domacnost:  ['Domácnost a elektronika', 'domov', 'sofa', 'v', 'rodina'],
  potraviny:  ['Potraviny', 'jidlo', 'shopping-basket', 'v', 'rodina'],
  restaurace: ['Restaurace a kavárny', 'jidlo', 'utensils', 'v', 'karta'],
  auto:       ['Auto', 'doprava', 'car', 'v', 'rodina'],
  mhd:        ['MHD, vlaky, taxi', 'doprava', 'train-front', 'v', 'karta'],
  deti:       ['Děti a škola', 'rodina', 'backpack', 'v', 'rodina'],
  zdravi:     ['Zdraví a krása', 'rodina', 'heart-pulse', 'v', 'karta'],
  drogerie:   ['Drogerie', 'rodina', 'spray-can', 'v', 'rodina'],
  obleceni:   ['Oblečení a obuv', 'rodina', 'shirt', 'v', 'karta'],
  darky:      ['Dárky a charita', 'rodina', 'gift', 'v', 'rodina'],
  mazlicci:   ['Domácí mazlíčci', 'rodina', 'dog', 'v', 'rodina'],
  sport:      ['Sport a wellness', 'volno', 'dumbbell', 'v', 'karta'],
  kultura:    ['Kultura a zábava', 'volno', 'ticket', 'v', 'rodina'],
  predplatne: ['Předplatné a aplikace', 'volno', 'repeat', 'v', 'karta'],
  dovolena:   ['Dovolená a výlety', 'volno', 'palmtree', 'v', 'rodina'],
  online:     ['Zásilky a e-shopy', 'ostatni', 'package', 'v', 'karta'],
  hotovost:   ['Výběry hotovosti', 'ostatni', 'banknote', 'v', 'rodina'],
  revolut:    ['Dobití Revolutu', 'ostatni', 'credit-card', 'v', 'karta'],
  poplatky:   ['Poplatky, úroky, pokuty', 'ostatni', 'receipt', 'v', 'rodina'],
  ostatni:    ['Ostatní výdaje', 'ostatni', 'circle-ellipsis', 'v', 'karta'],
  nezarazeno: ['Nezařazené', 'ostatni', 'circle-help', 'v', 'karta'],
  mzda:       ['Mzda', '', 'briefcase', 'p', 'karta'],
  prijem:     ['Ostatní příjmy', '', 'coins', 'p', 'karta'],
  prevod:     ['Převody mezi účty', '', 'arrow-left-right', 'x', 'rodina'],
  sporeni:    ['Spoření a investice', '', 'piggy-bank', 'x', 'rodina']
};

/* Štítky "pro koho". Další osoby se přidávají přímo v aplikaci (Nastavení), ne tady. */
const OSOBY = { rodina: 'Rodina' };

/* Ikony nabízené pro vlastní kategorie */
const IKONY_VLASTNI = ['tag', 'user', 'briefcase', 'baby', 'bike', 'music', 'book-open', 'wrench', 'flower-2', 'wine', 'gamepad-2'];

const ZNACKY = [
  /* --- výjimky, které musí být první --- */
  [/^IKEA.*RES/, 'IKEA restaurace', 'restaurace'],
  [/^WL\*GOOGLE|^GOOGLE|^GOOGLE \*/, 'Google', 'predplatne'],
  [/^GOPAY \*IDSJM|^IDSJMK/, 'IDS JMK', 'mhd'],
  [/^GOPAY \*UNDER|^UA BR/, 'Under Armour', 'obleceni'],
  [/^GOPAY \*GEOX/, 'Geox', 'obleceni'],
  [/^GOPAY \*AQUAL|^AQUALAND/, 'Aqualand Moravia', 'sport'],
  [/^GOPAY \*CEBIA/, 'Cebia', 'auto'],
  [/^GOPAY \*VENIR/, 'Venira', 'zdravi'],
  [/^DP(MB|P)\b/, 'Městská doprava', 'mhd'],
  [/YOUNGLA/, 'YoungLA', 'sport'],
  [/^KP [A-Z]+-/, 'Katastrální úřad', 'poplatky'],
  [/^GOPAY \*ENERV/, 'Enervit', 'sport'],
  [/^GOPAY \*(MTBIK|YOGA)/, null, 'sport'],
  [/BOOK(ING)?\.COM|^BKG\*|^HOTEL AT BOOK|^TAXIS ON BOOK/, 'Booking.com', 'dovolena'],

  /* --- potraviny --- */
  [/LIDL/, 'Lidl', 'potraviny'],
  [/^BILLA/, 'Billa', 'potraviny'],
  [/^ALBERT/, 'Albert', 'potraviny'],
  [/^KAUFLAND/, 'Kaufland', 'potraviny'],
  [/^GLOBUS/, 'Globus', 'potraviny'],
  [/^TESCO/, 'Tesco', 'potraviny'],
  [/^PENNY/, 'Penny', 'potraviny'],
  [/SUPER Z/, 'Super zoo', 'mazlicci'],
  [/PET CENTER|VETERIN|^MVDR/, null, 'mazlicci'],
  [/^SPAR\b|^INTERSPAR/, 'Spar', 'potraviny'],
  [/^NORMA/, 'Norma', 'potraviny'],
  [/^ZABKA/, 'Žabka', 'potraviny'],
  [/^(ROHLIK|KOSIK)/, null, 'potraviny'],
  [/^(JEDNOTA|COOP|FLOSMAN|HRUSKA|MOJE COOP)/, null, 'potraviny'],

  /* --- drogerie, zdraví --- */
  [/^TETA/, 'Teta drogerie', 'drogerie'],
  [/^DM (DEKUJE|DROG)/, 'dm drogerie', 'drogerie'],
  [/^ROSSMANN/, 'Rossmann', 'drogerie'],
  [/^NOTINO/, 'Notino', 'drogerie'],
  [/^(MARY KAY|JARDIN BOHEME|PUPA MILANO)/, null, 'zdravi'],
  [/^DR\.? ?MAX/, 'Dr. Max', 'zdravi'],
  [/^BENU/, 'Benu lékárna', 'zdravi'],
  [/^ALENSA/, 'Alensa', 'zdravi'],
  [/LEKARN|PHARM|POLIKLIN|NEMOCNI(CE)?\b|PHYSIO|FYZIO|KADERN|KOSMETI|VITALPOINT|^CG \*MEDIC/, null, 'zdravi'],

  /* --- oblečení --- */
  [/ZALANDO/, 'Zalando', 'obleceni'],
  [/ABOUT YOU|^SCAYLE/, 'About You', 'obleceni'],
  [/^ZARA/, 'Zara', 'obleceni'],
  [/^HM CZ|^H ?& ?M/, 'H&M', 'obleceni'],
  [/^(RESERVED|BERSHKA|LINDEX|NEW YORKER|C ?& ?A |CCC |HUMANIC|ECCO|GEOX|NIKE|ADIDAS|EOBUV|ANSWEAR|KIK TEXTIL|SHEIN|PEPCO|TAKKO|SINSAY|MOHITO|MANGO|TK ?MAXX)/, null, 'obleceni'],

  /* --- domácnost --- */
  [/^IKEA/, 'IKEA', 'domacnost'],
  [/^BAUHAUS/, 'Bauhaus', 'domacnost'],
  [/^(OBI|HORNBACH|JYSK|KONDELA|XXXLUTZ|SCONTO)/, null, 'domacnost'],
  [/ALZA/, 'Alza', 'domacnost'],
  [/^DATART/, 'Datart', 'domacnost'],
  [/^PLANEO/, 'Planeo', 'domacnost'],
  [/^SMARTY/, 'Smarty', 'domacnost'],
  [/^TEDI/, 'TEDi', 'domacnost'],
  [/^(CZC\.CZ|ELECTRO WORLD|EXPERT ELEKTRO|PHILIPS|ORION|ELEKTRO|TESCOMA|ACTION|SLEEPKING|TOP GRILY|POCITARNA|GPSCENTRUM)/, null, 'domacnost'],

  /* --- auto --- */
  [/^SHELL/, 'Shell', 'auto'],
  [/^OMV/, 'OMV', 'auto'],
  [/^MOL[ *]/, 'MOL', 'auto'],
  [/^(ORLEN|BENZINA)/, 'Orlen', 'auto'],
  [/^EASYPARK/, 'EasyPark', 'auto'],
  [/EZNAMKA|EDALNICE|VIGNET|ASFINAG|AUTOBAHN/, 'Dálniční známky a mýto', 'auto'],
  [/^CNG|PARKING|PARKOM|PARKOV|PARKUM|PARKEN|^TSK PRAHA|CARWA|AUTOCENTR|AUTOSERVIS|PNEU|^SEFE MOB|^EUROOIL|^D-OIL|^(TANK ?ONO|EHRLE)/, null, 'auto'],

  /* --- doprava --- */
  [/^BOLT/, 'Bolt', 'mhd'],
  [/^UBER/, 'Uber', 'mhd'],
  [/^LIFTAGO/, 'Liftago', 'mhd'],
  [/^REGIOJET|^RJCZ/, 'RegioJet', 'mhd'],
  [/^(WWW\.CD\.CZ|CD BRNO|CD PRAHA|CESKE DRAHY)/, 'České dráhy', 'mhd'],
  [/^FLIXBUS/, 'FlixBus', 'mhd'],

  /* --- dovolená --- */
  [/^(AIRBNB|MYTRIP|KIWI\.COM|RYANAIR|WIZZ|FLYPEGASUS|SMARTWINGS|GETYOURGUIDE|TMRHOTELS|LETISKO|TRAVEL FREE|INVIA|CEDOK|FISCHER|BELBIM)/, null, 'dovolena'],

  /* --- předplatné a aplikace --- */
  [/^SPOTIFY/, 'Spotify', 'predplatne'],
  [/^NETFLIX/, 'Netflix', 'predplatne'],
  [/HBOMAX/, 'HBO Max', 'predplatne'],
  [/^PRIME VIDEO/, 'Prime Video', 'predplatne'],
  [/^APPLE\.COM/, 'Apple', 'predplatne'],
  [/^(CLAUDE|ANTHROPIC)/, 'Claude', 'predplatne'],
  [/^(OPENAI|CHATGPT)/, 'ChatGPT', 'predplatne'],
  [/^MICROSOFT\*XBO/, 'Xbox', 'predplatne'],
  [/^MICROSOFT/, 'Microsoft', 'predplatne'],
  [/^(CURSOR|MIRO\.COM|REPLIT|HEROHERO|CANVA|ADOBE|WBDSPORTS|YOUTUBE|DISNEY)/, null, 'predplatne'],

  /* --- energie, internet, telefon --- */
  [/^VODAFONE/, 'Vodafone', 'energie'],
  [/^(T-MOBILE|O2 CZ)/, null, 'energie'],
  [/^(E\.?ON|CEZ |INNOGY|DOBRA ENERGIE|PRE )/, null, 'energie'],

  /* --- sport --- */
  [/^DECATHLON/, 'Decathlon', 'sport'],
  [/^SPORTISIMO/, 'Sportisimo', 'sport'],
  [/^(KALAS|SPECIALIZED|CYKLO|KOLOSHOP|GYMBEAM|YOUNGLA|MULTISPORT|CG \*SPORT)/, null, 'sport'],
  [/FITNES|WEL+NES|SAUNA|INFINIT|SPORTCENTR|SPORTOVNI|TENIS|BADMI|KOUPALI|AQUA|^SK[IY]/, null, 'sport'],

  /* --- kultura --- */
  [/^CINEMA ?CITY/, 'Cinema City', 'kultura'],
  [/^GOOUT/, 'GoOut', 'kultura'],
  [/^(TICKETMASTER|TICKETPORTAL|WWW\.F1|ALLWYN|FANSTORE|KNIHY|KNIHYDOBR|EBOOKS|WWW\.LUXOR|LUXOR)/, null, 'kultura'],
  [/DIVADLO|MUZEUM|KARTING|JESKYN|GALERIE V|^KINO/, null, 'kultura'],

  /* --- dárky, charita --- */
  [/KVETIN|KYTIC|, KYT|KVETI$|SBIRK|DARUJME|DONIO|PTAKOVINY/, null, 'darky'],

  /* --- zásilky a e-shopy --- */
  [/^ZASILKOVNA/, 'Zásilkovna', 'online'],
  [/^DPD/, 'DPD', 'online'],
  [/^PPL/, 'PPL', 'online'],
  [/^TWISTO/, 'Twisto', 'online'],
  [/^(WWW\.)?ALIEXPRES/, 'AliExpress', 'online'],
  [/^(ONLINEDOBIRKA|SHOPTET|JOOM|TEMU|CESKA POSTA|GLS |AMAZON|SP )/, null, 'online'],

  /* --- peníze --- */
  [/^REVOLUT/, 'Revolut', 'revolut'],
  [/^AIR BANK/, 'Air Bank', 'prevod'],

  /* --- obecná slova (až nakonec) --- */
  [/^KFC/, 'KFC', 'restaurace'],
  [/MCDONALD/, "McDonald's", 'restaurace'],
  [/^BK (BRNO|PRAHA|TR)|^BURGER KING/, 'Burger King', 'restaurace'],
  [/^(QERKO|DELIKOMAT|NYX|WOLT|FOODORA|DAMEJIDLO|COSTA|STARBUCKS|DODO)/, null, 'restaurace'],
  [/RESTAU|REST[A.]?$|RISTOR|HOSTINEC|BISTR|PIZZ|KEBAB|PIVNI|PIVOVAR|\bPUB\b|\bBAR\b|KAVARN|KAVU|CAFF?E|KAFE|CUKR|GELATO|ZMRZL|BURGE|SUSHI|LANGOS|CHILLI|\bSTANEK\b|\bSTANE$|\bSTAN$|OBCERSTV|TRDELN|FOOD|JIDELN|CATER|MOTOREST|GASTR|GUSTO|WINE|VINARSTVI|VINOTEKA|WINEBAR|TOFF|BAKERY|MLIECAK|COCA-COLA|^U /, null, 'restaurace'],
  [/POTRA|ASIAN SHOP|LIHOV|TRUBI|PEKAR|PEKA|REZNI|UZENA|CHLEBA|VECERKA|SAMOOBSL|OVOCE|SYRAR|FARMA/, null, 'potraviny'],
  [/HOTEL|HOTE$|DOUBLE ?TREE|STEIGENBERGER|HOSTEL|PENZION|CHATA|CAMPING|KEMP|APARTM|TRAVEL/, null, 'dovolena'],
  [/TOBACCO|TABAK|TRAFIK/, null, 'ostatni'],
  [/^WIKY|HRACK|DRACIK|BAMBULE|POMPO/, null, 'deti'],
  [/MESTSKY URAD|MAGISTRAT|FINANCNI URAD/, null, 'poplatky']
];

/* Převody nemají obchodníka, zato mívají zprávu pro příjemce */
const ZPRAVY = [
  [/POJIST/, 'pojisteni'],
  [/PENZIJNI|DUCHODOVE SPOR/, 'sporeni'],
  [/ANUITA|HYPOTEK|NAJEM|SVJ|FOND OPRAV/, 'bydleni'],
  [/ELEKTRI|\bPLYN\b|SIPO|INTERNET|TELEVIZE|IPTV/, 'energie'],
  [/\bAJ\b|LEKCE|SKOLN|SKOLK|KROUZEK|VYTVARN|TABOR|DRUZINA|UCENI/, 'deti'],
  [/OBED|PAGODA|VECERE/, 'restaurace'],
  [/BADMINTON|BADEC|TENIS|TRENIN|SAUN|FITKO/, 'sport'],
  [/DOMEN|HOSTING/, 'predplatne'],
  [/KONCERT|\bPLES\b|DIVADLO/, 'kultura'],
  [/DAREK|DARY|NAROZENIN/, 'darky'],
  [/DOVOLEN|LETENK|UBYTO|HOTEL|CHATA|\bHORY\b/, 'dovolena'],
  [/POKUTA/, 'poplatky']
];
