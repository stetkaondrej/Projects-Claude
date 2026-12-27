/* ==========================================================================
   DATA: paměť aplikace, zařazování do kategorií a výpočty
   (nic se tu nekreslí, o vzhled se stará app.js)
   ========================================================================== */

/* S = to, co je uložené v databázi */
const S = {
  vypisy: {},        /* id výpisu -> výpis s pohyby                       */
  kategorie: {},     /* vlastní kategorie, přejmenování a měsíční limity  */
  pravidla: {},      /* klíč příjemce -> { c: kategorie, n: název, o: osoba, m: mandatorní 'a' nebo 'n', p: poznámka k účtu } */
  zmeny: {},         /* id jednoho pohybu -> { c, n, o, m, cast: [{ a: částka, c, o, m }] } */
  karty: {},         /* poslední 4 čísla karty -> { o: osoba }            */
  rucni: {},         /* ručně přidané platby: id -> { d, a, n, c, o, h: hotově, v: id výběru hotovosti, sp: id platby z výpisu } */
  osoby: {}          /* štítky "pro koho": id -> { n: jméno }             */
};

/* D = to, co se z toho spočítá */
/* platby = jak je poslala banka, tx = totéž, ale rozdělené platby jsou v něm po částech (z toho se počítají součty) */
const D = { kat: {}, osoby: {}, podobne: {}, platby: [], tx: [], mesice: [], uplne: [], mes: {}, prumer: {}, klice: {}, vybery: {} };

const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const nadpis = s => /[a-zá-ž]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s.*\-/(])([a-zá-ž])/g, (_, a, b) => a + b.toUpperCase());
const soucet = (pole, f) => pole.reduce((s, x) => s + f(x), 0);

/* ---------- Kategorie: výchozí ze souboru obchodnici.js + vlastní úpravy ---------- */
function sestavKategorie() {
  const k = {};
  for (const [id, [n, g, i, d, os]] of Object.entries(KATEGORIE)) k[id] = { id, n, g, i, d, os };
  for (const [id, z] of Object.entries(S.kategorie)) {
    if (!z) continue;
    if (!k[id]) k[id] = { id, n: 'Kategorie', g: 'ostatni', i: 'tag', d: 'v', os: 'karta', vlastni: true };
    Object.assign(k[id], Object.fromEntries(Object.entries(z).filter(([, v]) => v !== null && v !== '')));
  }
  for (const id in k) if (k[id].pryc) delete k[id];
  return k;
}

/* ---------- Osoby: ty z Nastavení, Rodina je vždy poslední ---------- */
function sestavOsoby() {
  const o = Object.fromEntries(Object.entries(OSOBY).map(([id, n]) => [id, { id, n, p: 99 }]));
  for (const [id, z] of Object.entries(S.osoby)) if (z && z.n) o[id] = { p: 9, ...z, id };
  return Object.fromEntries(Object.values(o).sort((a, b) => a.p - b.p || a.n.localeCompare(b.n, 'cs')).map(x => [x.id, x]));
}
const osobaKarty = w => {
  const k = S.karty[w];
  if (!w || !k) return '';
  return D.osoby[k.o] ? k.o : (Object.values(D.osoby).find(o => norm(o.n) === norm(k.n)) || {}).id || '';
};

/* ---------- Klíč: podle čeho se pozná "stejný obchodník" ---------- */
const slovnik = {};
function znacka(text) {
  const t = norm(text);
  if (!t) return null;
  if (!(t in slovnik)) slovnik[t] = ZNACKY.find(z => z[0].test(t)) || null;
  return slovnik[t];
}
const slug = s => norm(s).replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');

function klicPohybu(t, z) {
  if (t.t === 'karta' || t.t === 'vratka' || (t.t === 'rucni' && t.m)) return 'm_' + (z && z[1] ? slug(z[1]) : slug(norm(t.m).slice(0, 13)));
  if (t.q) return 'u_' + t.q.replace(/\W+/g, '-') + (t.s === '0138' ? '_mzda' : '');
  return 't_' + t.t;
}

/* Pravidlo může platit i jen pro část plateb jednoho příjemce:
   k = kdo platil kartou, z = zpráva začíná stejným slovem ("Obědy..."), a = stejná částka převodu */
const slovoZpravy = t => ['karta', 'vratka', 'rucni'].includes(t.t) ? '' : (norm(t.x).match(/[A-Z]{3,}/) || [''])[0];
const CASTI = {
  k: t => t.w ? osobaKarty(t.w) || t.w : '',
  z: slovoZpravy,
  a: t => ['karta', 'vratka', 'rucni'].includes(t.t) ? '' : Math.round(Math.abs(t.a) * 100) + (t.a > 0 ? 'p' : '')
};
const klicCasti = (klic, typ, hodnota) => `${klic}__${typ}_${hodnota}`;

/* Pobočky a pokladny téhož obchodu se liší číslem na konci: "KAVARNA 12" a "KAVARNA 7" */
const zaklad = klic => {
  if (!klic.startsWith('m_') || klic.includes('__')) return '';
  const z = klic.replace(/(-[A-Z]*\d[A-Z0-9]*)+$/, '');
  return z.length >= 7 ? z : '';
};

/* Co o příjemci říkají uložená pravidla. Přesnější pravidlo přebíjí obecnější. */
function najdiPravidlo(t, klic) {
  const out = {}, casti = Object.entries(CASTI).map(([typ, f]) => { const h = f(t); return h && S.pravidla[klicCasti(klic, typ, h)]; });
  const cisloKarty = t.w && S.pravidla[klicCasti(klic, 'k', t.w)];   /* pravidlo z doby, kdy karta ještě neměla jméno */
  for (const p of [S.pravidla[D.podobne[zaklad(klic)]], S.pravidla[klic], cisloKarty, ...casti])
    if (p) for (const f of ['c', 'n', 'o']) if (p[f]) out[f] = p[f];
  for (const p of [S.pravidla[klic], cisloKarty, ...casti]) if (p?.m) out.m = p.m;   /* mandatorní se na jiné pobočky nepřenáší */
  if (S.pravidla[klic]?.p) out.p = S.pravidla[klic].p;
  return out;
}

/* Výpis u některých převodů uvádí jen číslo účtu, ne komu patří. K takovému účtu jde napsat poznámku,
   která platí pro všechny jeho platby. Dokud účet nemá název, ukazuje se poznámka místo čísla. */
const bezJmena = t => !!t.q && !t.n;

/* ---------- Zařazení jednoho pohybu ----------
   Pořadí: 1. ruční změna  2. tvoje pravidlo  3. druh pohybu  4. slovník obchodníků  5. zpráva */
function zarad(t, v, vlastni) {
  const karta = t.t === 'karta' || t.t === 'vratka';
  const rucni = t.t === 'rucni', z = znacka(karta || rucni ? t.m : t.n);
  const klic = klicPohybu(t, z);
  const zm = { ...(rucni ? { c: t.r.c, o: t.r.o } : {}), ...Object.fromEntries(Object.entries(S.zmeny[t.i] || {}).filter(x => x[1])) }, pr = najdiPravidlo(t, klic);
  let kat = '', duvod = '';
  const zkus = (k, d) => { if (!kat && k && D.kat[k]) { kat = k; duvod = d; } };
  zkus(zm.c, 'rucne');
  zkus(pr.c, 'pravidlo');
  if (!kat) {
    if (t.q && vlastni.has(t.q)) zkus('prevod', 'druh');
    if (t.t === 'splatka') zkus('prevod', 'druh');
    if (t.t === 'urok' || t.t === 'poplatek') zkus('poplatky', 'druh');
    if (t.t === 'hotovost') zkus('hotovost', 'druh');
    if (t.t === 'odmena') zkus('prijem', 'druh');
    if (t.s === '0138') zkus('mzda', 'druh');
    if (z) zkus(z[2], 'slovnik');
    if (!karta && t.x) { const x = norm(t.x), h = ZPRAVY.find(r => r[0].test(x)); if (h) zkus(h[1], 'zprava'); }
    if (t.a > 0 && !karta) zkus('prijem', 'druh');
  }
  zkus('nezarazeno', '');
  const k = D.kat[kat];

  /* pro koho: ruční změna, pravidlo, jinak podle kategorie (společná, nebo podle karty) */
  const majitel = osobaKarty(t.w);
  const osoba = o => o === 'karta' ? majitel || 'rodina' : D.osoby[o] ? o : '';
  const zvolena = osoba(zm.o) ? zm.o : osoba(pr.o) ? pr.o : '';   /* může být i "karta" = podle toho, kdo platil */
  const os = osoba(zvolena) || (D.osoby[k.os] ? k.os : majitel || 'rodina');
  const duvodO = osoba(zm.o) ? 'rucne' : osoba(pr.o) ? 'pravidlo' : D.osoby[k.os] ? 'kategorie' : majitel ? 'karta' : t.w ? 'bezjmena' : 'ucet';
  /* mandatorní výdaj: ruční změna, pravidlo, jinak podle celé kategorie. mandE = řečeno výslovně 'a' (ano), nebo 'n' (ne) */
  const mandE = zm.m || pr.m || '';
  const nazvyTypu = { hotovost: 'Výběr hotovosti', splatka: 'Splátka kreditní karty', urok: 'Úrok', odmena: 'Odměna za placení kartou' };
  const pozn = pr.p || '';
  const jmeno = zm.n || (rucni && t.m) || pr.n || (z && z[1]) || nazvyTypu[t.t]
    || (t.m ? nadpis(t.m) : t.n ? nadpis(t.n) : pozn ? pozn : t.x && t.x.length < 40 ? t.x : t.q ? 'Účet ' + t.q : 'Platba');
  return {
    id: t.i, t, d: t.d, m: t.d.slice(0, 7), a: t.a, u: t.a, klic,   /* u = kolik se počítá do součtů */
    rucni, hotove: rucni && !!t.r.h,
    jmeno, pozn, kat, duvod, os, duvodO, zvolena,
    mandE, mand: jeMand(k, mandE),
    druh: k.d, g: k.g, typ: v.typ, vypis: v.id,
    kdo: t.w ? (majitel ? D.osoby[majitel].n : (S.karty[t.w] && S.karty[t.w].n) || 'Karta ' + t.w) : rucni ? (t.r.h ? 'Hotově' : 'Přidáno ručně') : 'Převody a účet',
    hledat: textHledani(jmeno, t, kat, os, pozn)
  };
}
const jeMand = (k, vyslovne) => k.d === 'v' && (vyslovne || k.m) === 'a';
const textHledani = (jmeno, t, kat, os, pozn, castka) => norm([jmeno, pozn, t.m, t.n, t.x, t.l, t.q, D.kat[kat].n, D.osoby[os].n, Math.abs(t.a), castka].join(' '));

/* ---------- Jedna platba rozdělená na části ----------
   Každá část má svou částku, kategorii a osobu. Co se nerozdělí, je zbytek a ten zůstane zařazený jako celá platba.
   Část bez kategorie ji přebírá od celé platby. Části nikdy nedají dohromady víc, než byla platba. */
function rozdelCastku(r) {
  const casti = S.zmeny[r.id]?.cast, sm = r.a < 0 ? -1 : 1, out = [];
  if (!Array.isArray(casti)) return [r];
  let zbyva = Math.round(Math.abs(r.a) * 100);
  const cast = (id, hal, kat, os, navic) => { const a = sm * hal / 100, k = D.kat[kat];
    out.push({ ...r, id: `${r.id}#${id}`, castZ: r.id, celkem: r.a, a, u: a, kat, os, druh: k.d, g: k.g, mand: jeMand(k, navic?.mandE || r.mandE), hledat: textHledani(r.jmeno, r.t, kat, os, r.pozn, Math.abs(a)), ...navic }); };
  casti.forEach((x, i) => {
    const hal = Math.min(zbyva, Math.round(x.a * 100));
    if (!(hal > 0)) return;
    zbyva -= hal;
    cast(i, hal, D.kat[x.c] ? x.c : r.kat, D.osoby[x.o] ? x.o : r.os, { duvodO: 'rucne', zvolena: '', mandE: x.m || r.mandE });
  });
  if (!out.length) return [r];
  r.zakladKat = r.kat; r.zakladOs = r.os;
  if (zbyva) cast('z', zbyva, r.kat, r.os);
  else { const nej = [...out].sort((a, b) => Math.abs(b.a) - Math.abs(a.a))[0]; Object.assign(r, { kat: nej.kat, os: nej.os, druh: nej.druh, g: nej.g, mand: nej.mand }); }
  r.casti = out;
  return out;
}
/* kolik je to plateb, když některé jsou v seznamu po částech */
const pocetPlateb = tx => new Set(tx.map(r => r.castZ || r.id)).size;

/* ---------- Kalendář ---------- */
const MES = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
const MESK = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
const DEN = 864e5;
const utc = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +(s.slice(8, 10) || 1));
const dalsiMesic = m => { const r = +m.slice(0, 4), k = +m.slice(5, 7); return k === 12 ? `${r + 1}-01` : `${r}-${String(k + 1).padStart(2, '0')}`; };
const velke = s => s[0].toUpperCase() + s.slice(1);
const nazevMesice = m => m.length === 4 ? 'Rok ' + m : `${velke(MES[+m.slice(5, 7) - 1])} ${m.slice(0, 4)}`;
const denText = d => `${+d.slice(8, 10)}. ${+d.slice(5, 7)}. ${d.slice(0, 4)}`;

/* Měsíc je úplný, jen když ho celý pokrývají výpisy ze všech účtů.
   Nová karta se počítá až od měsíce svého prvního výpisu, starší měsíce nezneplatní.
   Bez girokonta měsíc úplný není, chyběly by v něm příjmy. */
function jeUplny(m, ucty) {
  const a = utc(m + '-01'), b = utc(dalsiMesic(m) + '-01');
  const platne = ucty.filter(vs => vs[0].od.slice(0, 7) <= m);
  const jeGiro = vs => vs[0].typ === 'ucet';
  if (!platne.length || (ucty.some(jeGiro) && !platne.some(jeGiro))) return false;
  return platne.every(vs => {
    let dni = 0;
    for (const v of vs) dni += Math.max(0, Math.min(b, utc(v.do) + DEN) - Math.max(a, utc(v.od)));
    return dni >= b - a;
  });
}

/* ---------- Součty za období ---------- */
function souhrn(tx) {
  const s = { utraceno: 0, prijmy: 0, kat: {}, g: {}, os: {}, n: 0 };
  for (const r of tx) {
    if (r.druh === 'x') continue;
    const k = s.kat[r.kat] ??= { c: 0, n: 0 };
    k.c += r.druh === 'v' ? -r.u : r.u; k.n++;
    if (r.druh === 'v') { s.utraceno -= r.u; s.g[r.g] = (s.g[r.g] || 0) - r.u; s.os[r.os] = (s.os[r.os] || 0) - r.u; s.n++; } else s.prijmy += r.u;
  }
  s.zbylo = s.prijmy - s.utraceno;
  return s;
}

function prepocti() {
  D.kat = sestavKategorie();
  D.osoby = sestavOsoby();
  D.podobne = {};
  for (const k in S.pravidla) { const p = S.pravidla[k], z = p && (p.c || p.n || p.o) && zaklad(k); if (z && (!D.podobne[z] || k === z)) D.podobne[z] = k; }
  const vypisy = Object.values(S.vypisy).sort((a, b) => a.od < b.od ? -1 : 1);
  const vlastni = new Set(vypisy.map(v => v.ucet));
  D.vypisy = vypisy;
  /* ruční platba, která už je i ve výpisu (sp), se nepočítá podruhé */
  const veVypisu = new Set(vypisy.flatMap(v => v.tx.map(t => t.i)));
  const rucni = Object.entries(S.rucni).filter(([, r]) => r && r.d && !veVypisu.has(r.sp))
    .map(([id, r]) => zarad({ i: id, d: r.d, p: r.d, a: r.a, t: 'rucni', m: r.n || '', r }, { typ: 'rucni', id: '' }, vlastni));
  D.platby = [...rucni, ...vypisy.flatMap(v => v.tx.map(t => zarad(t, v, vlastni)))].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? 1 : -1);
  /* vratka na účet nemá kartu: dostane štítek toho, kdo u stejného obchodu nakoupil naposledy */
  const kupujici = {};
  for (const r of D.platby) if (r.druh === 'v' && r.a < 0) kupujici[r.jmeno] = r.os;   /* pro vratky starší než první nákup */
  for (const r of [...D.platby].reverse()) {
    if (r.druh !== 'v') continue;
    if (r.a < 0) kupujici[r.jmeno] = r.os;
    else if (r.duvodO === 'ucet' && kupujici[r.jmeno]) { r.os = kupujici[r.jmeno]; r.duvodO = 'vratka'; r.hledat += ' ' + norm(D.osoby[r.os].n); }
  }
  D.tx = D.platby.flatMap(rozdelCastku);
  rozepisHotovost();
  D.podleId = Object.fromEntries([...D.tx, ...D.platby].map(r => [r.id, r]));
  D.klice = {};
  for (const r of D.platby) (D.klice[r.klic] ??= []).push(r);

  D.mesice = [];
  if (D.tx.length) {
    const posl = D.tx[0].m;
    for (let m = D.tx[D.tx.length - 1].m; m <= posl; m = dalsiMesic(m)) D.mesice.push(m);
  }
  const ucty = [...vlastni].map(u => vypisy.filter(v => v.ucet === u));
  D.uplne = D.mesice.filter(m => jeUplny(m, ucty));
  const podle = {};
  for (const r of D.tx) (podle[r.m] ??= []).push(r);
  D.mes = Object.fromEntries(D.mesice.map(m => [m, Object.assign(souhrn(podle[m] || []), { tx: podle[m] || [] })]));

  const n = D.uplne.length || 1;
  D.prumer = { utraceno: 0, prijmy: 0, kat: {} };
  for (const m of D.uplne) {
    D.prumer.utraceno += D.mes[m].utraceno / n;
    D.prumer.prijmy += D.mes[m].prijmy / n;
    for (const [k, v] of Object.entries(D.mes[m].kat)) D.prumer.kat[k] = (D.prumer.kat[k] || 0) + v.c / n;
  }
  D.nezarazene = D.tx.filter(r => r.kat === 'nezarazeno');
}

/* Vlastní kategorie mimo rodinnou útratu (třeba firemní výdaje): kolik se zaplatilo a kolik se vrátilo */
const zvlast = k => k.vlastni && k.d === 'x';
function mimoRozpocet(tx) {
  const m = {};
  for (const r of tx) {
    if (!zvlast(D.kat[r.kat])) continue;
    const e = m[r.kat] ??= { zaplaceno: 0, vraceno: 0, n: 0 };
    if (r.a < 0) e.zaplaceno -= r.u; else e.vraceno += r.a;
    e.n++;
  }
  return m;
}

/* ---------- Výběr hotovosti a výdaje, které se z něj zaplatily ----------
   Výběr z bankomatu je výdaj, u kterého výpis neříká, za co. Když k němu přiřadíš zapsaný hotovostní
   výdaj, výběr se o jeho částku sníží, takže se stejné peníze nepočítají dvakrát.
   D.vybery: id výběru -> { r: výběr, vydaje, prirazeno, volne: kolik šlo přiřadit, zbyva } */
const JINA_HOTOVOST = 'x';   /* výdaj v hotovosti, která není z žádného výběru */
const jeVyber = r => r.a < 0 && !r.hotove && (r.t.t === 'hotovost' || (r.zakladKat || r.kat) === 'hotovost');
const naHalere = n => Math.round(n * 100) / 100;
/* ručně zapsaný výběr se po nahrání výpisu schová za ten z banky a výdaje přejdou s ním */
const cilVyberu = v => D.vybery[v] ? v : D.vybery[S.rucni[v]?.sp] ? S.rucni[v].sp : v;

function rozepisHotovost() {
  D.vybery = {};
  for (const r of D.platby) {
    if (!jeVyber(r)) continue;
    /* co je z výběru rozdělené na pevné části, na to už se přiřazovat nedá */
    const radek = r.casti ? r.casti.find(x => x.id === r.id + '#z') : r;
    D.vybery[r.id] = { r, radek, vydaje: [], prirazeno: 0, volne: radek ? -radek.a : 0, zbyva: 0 };
  }
  for (const r of D.platby) {
    if (!r.hotove || r.a >= 0) continue;
    const id = r.t.r.v, v = id && D.vybery[cilVyberu(id)];
    for (const x of [r, ...(r.casti || [])]) x.zVyberu = v ? v.r.id : id === JINA_HOTOVOST ? id : '';
    if (v) { v.vydaje.push(r); v.prirazeno = naHalere(v.prirazeno - r.a); }
  }
  for (const v of Object.values(D.vybery)) {
    v.zbyva = Math.max(0, naHalere(v.volne - v.prirazeno));
    if (v.radek && v.prirazeno) { v.radek.rozepsano = naHalere(v.volne - v.zbyva); v.radek.u = v.zbyva ? -v.zbyva : 0; }
  }
}

/* Hotovostní výdaje bez výběru. Upozornit má smysl až ve chvíli, kdy výběr v aplikaci být může:
   datum už pokrývají výpisy, nebo je tu výběr zapsaný ručně. Do té doby by se počítaly dvakrát. */
const bezVyberu = () => D.platby.filter(r => r.hotove && r.a < 0 && !r.zVyberu);
function cekaNaVyber() {
  const volne = Object.values(D.vybery).filter(v => v.zbyva > 0);
  return bezVyberu().filter(r => volne.some(v => v.r.rucni ? v.r.d <= r.d : pokryto(r.d)));
}

/* ---------- Párování: která ruční platba je která ve výpisu ----------
   Stejný směr, částka se smí lišit o 1 Kč (zaokrouhlení) a datum o 4 dny. Bere se nejbližší shoda. */
function najdiPary(rucni) {
  const obsazene = new Set(Object.values(S.rucni).map(r => r && r.sp).filter(Boolean)), dny = (a, b) => Math.abs(utc(a) - utc(b)) / DEN;
  const moznosti = [];
  for (const r of rucni) for (const x of D.platby) {
    if (x.rucni || obsazene.has(x.id) || ['splatka', 'urok', 'odmena'].includes(x.t.t) || (x.a > 0) !== (r.a > 0)) continue;
    const rozdil = Math.abs(x.a - r.a), posun = Math.min(dny(x.d, r.d), dny(x.t.p, r.d));
    if (rozdil > 1 || posun > 4) continue;
    const podobne = norm(r.n).split(' ').some(s => s.length > 3 && x.hledat.includes(s));
    moznosti.push({ r, x, cena: rozdil * 2 + posun + (podobne ? 0 : 3) });
  }
  const pary = [], mam = new Set();
  for (const m of moznosti.sort((a, b) => a.cena - b.cena)) if (!mam.has(m.r.id) && !mam.has(m.x.id)) { mam.add(m.r.id); mam.add(m.x.id); pary.push(m); }
  return pary;
}

/* Ruční platby kartou nebo z účtu, které už měly být ve výpisech, ale nejsou */
function nenalezene() {
  return D.platby.filter(r => r.rucni && !r.hotove && !r.t.r.ok && pokryto(r.d, 5));
}
/* mají výpisy ze všech účtů i tenhle den a pár dní po něm? */
function pokryto(d, rezerva = 0) {
  const konec = {};
  for (const v of D.vypisy) if (!(konec[v.ucet] > v.do)) konec[v.ucet] = v.do;
  const konce = Object.values(konec);
  return konce.length > 0 && konce.every(k => utc(k) >= utc(d) + rezerva * DEN);
}

const dnesni = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* Měsíční průměr kategorií jen pro jednu osobu */
function prumerOsoby(os) {
  if (!os) return D.prumer.kat;
  const p = {}, n = D.uplne.length || 1;
  for (const r of D.tx) if (r.os === os && r.druh === 'v' && D.uplne.includes(r.m)) p[r.kat] = (p[r.kat] || 0) - r.u / n;
  return p;
}

/* ---------- Výpisy: co je nahrané a kdy se čeká další ---------- */
function zdroje(dnes) {
  const podle = {};
  for (const v of D.vypisy) (podle[v.ucet] ??= []).push(v);
  return Object.values(podle).map(vs => {
    const v = vs[vs.length - 1], y = +v.do.slice(0, 4), m = +v.do.slice(5, 7), d = +v.do.slice(8, 10);
    const konecMesice = utc(v.do) + DEN === utc(dalsiMesic(v.do.slice(0, 7)) + '-01');
    const dalsi = new Date(konecMesice ? Date.UTC(y, m + 1, 0) : Date.UTC(y, m, d));
    const osoby = v.typ === 'karta' ? [...new Set(v.tx.map(t => osobaKarty(t.w)).filter(Boolean))].map(o => D.osoby[o].n).sort((a, b) => a.localeCompare(b, 'cs')) : [];
    return { typ: v.typ, od: vs[0].od, do: v.do, osoby, dalsi: dalsi.toISOString().slice(0, 10), chybi: +dalsi + 3 * DEN <= dnes };
  }).sort((a, b) => a.typ < b.typ ? 1 : -1);
}

/* Než se uloží nový výpis: není už tu, nebo se nepřekrývá s jiným ze stejného účtu? */
function porovnejVypis(v) {
  const p = Object.values(S.vypisy).filter(x => x.ucet === v.ucet && x.od <= v.do && x.do >= v.od);
  if (!p.length) return { stav: 'novy' };
  if (p.some(x => x.od <= v.od && x.do >= v.do)) return { stav: 'mas' };
  return p.every(x => x.od >= v.od && x.do <= v.do) ? { stav: 'nahradi', stare: p } : { stav: 'prekryv', stare: p };
}

/* Ruční změny jednotlivých plateb se při výměně kratšího výpisu za delší přenesou */
function prenesZmeny(stare, novy) {
  const cast = {}, volne = [...novy.tx], stejna = (a, b) => a.p === b.p && a.a === b.a && a.t === b.t && (a.m || a.q || '') === (b.m || b.q || '');
  for (const v of stare) for (const t of v.tx) {
    const i = volne.findIndex(x => stejna(x, t));
    if (i < 0) continue;
    const n = volne.splice(i, 1)[0];
    if (S.zmeny[t.i] && n.i !== t.i) { cast[n.i] = { ...S.zmeny[t.i] }; cast[t.i] = null; }
  }
  return cast;
}

/* Pohyby období: "2026-11" = měsíc, "2026" = jen úplné měsíce toho roku */
const txObdobi = o => o.length === 7 ? D.tx.filter(r => r.m === o) : D.tx.filter(r => r.m.startsWith(o) && D.uplne.includes(r.m));

/* ---------- Pravidelné platby: skoro každý měsíc, podobná částka ---------- */
function pravidelne() {
  const posl = D.uplne.slice(-6), out = [];
  if (posl.length < 3) return out;
  for (const [klic, vse] of Object.entries(D.klice)) {
    const r = vse.filter(x => x.druh === 'v' && x.a < 0 && posl.includes(x.m));
    if (r.length < posl.length * 0.65) continue;
    /* víc převodů za měsíc na stejný účet: hledá se zvlášť pro každou částku (např. dvě pojistky) */
    const skupiny = klic.startsWith('u_') && r.length > new Set(r.map(x => x.m)).size * 1.5
      ? Object.values(r.reduce((o, x) => { (o[x.a] ??= []).push(x); return o; }, {})) : [r];
    for (const g of skupiny) {
      const mes = new Set(g.map(x => x.m));
      if (mes.size < Math.ceil(posl.length * 0.65) || g.length > mes.size * 1.5) continue;
      const c = g.map(x => -x.a).sort((a, b) => a - b), med = c[c.length >> 1];
      if (med < 50 || g.filter(x => Math.abs(-x.a - med) <= med * 0.3).length < g.length * 0.7) continue;
      const pod = skupiny.length > 1 ? klicCasti(klic, 'a', CASTI.a(g[0].t)) : klic;   /* pravidlo, které vybere jen tyhle platby */
      out.push({ klic, pod, jmeno: g[0].jmeno, kat: g[0].kat, castka: med, d: g[0].d, zprava: g[0].t.x || '', mand: g.every(x => x.mand), odmitnuto: g.some(x => x.mandE === 'n') });
    }
  }
  return out.sort((a, b) => b.castka - a.castka);
}

/* ---------- Mandatorní výdaje: co je označené, kolik to dělá v jednotlivých měsících a v průměru ----------
   Průměr se počítá z úplných měsíců, stejně jako průměry kategorií v Nastavení. */
function mandatorni() {
  const n = D.uplne.length || 1, uplne = new Set(D.uplne), nic = () => ({ prumer: 0, n: 0, mes: {} });
  const x = { ...nic(), g: {}, kat: {} };
  for (const r of D.tx) {
    if (!r.mand) continue;
    const k = x.kat[r.kat] ??= { ...nic(), id: r.kat, prij: {} }, p = k.prij[r.klic] ??= { ...nic(), klic: r.klic, kat: r.kat, jmeno: r.jmeno, posl: r };
    for (const e of [x, k, p]) { e.n++; e.mes[r.m] = (e.mes[r.m] || 0) - r.u; if (uplne.has(r.m)) e.prumer -= r.u / n; }
    const g = x.g[r.m] ??= {}; g[r.g] = (g[r.g] || 0) - r.u;
  }
  return x;
}

/* Co se u mandatorních výdajů změnilo: poslední 3 úplné měsíce proti těm předchozím, nová a chybějící platba */
function mandZmeny(x) {
  const u = D.uplne, nove = u.slice(-3), stare = u.slice(0, -3), out = [];
  if (stare.length < 2) return out;
  const prumer = (p, mes) => { const c = mes.map(m => p.mes[m]).filter(c => c > 0); return c.length ? soucet(c, v => v) / c.length : 0; };
  for (const p of Object.values(x.kat).flatMap(k => Object.values(k.prij))) {
    const kdy = u.filter(m => p.mes[m] > 0), ted = prumer(p, nove), driv = prumer(p, stare);
    if (!p.mes[u.at(-1)] && u.slice(-6, -1).every(m => p.mes[m] > 0)) out.push({ druh: 'chybi', p, ted: 0, driv: prumer(p, u.slice(-6, -1)), rozdil: 0 });
    else if (!driv && kdy.length > 1) out.push({ druh: 'nova', p, od: kdy[0], ted, driv, rozdil: ted });
    else if (kdy.length >= u.length * 0.65 && Math.abs(ted - driv) >= Math.max(50, driv * 0.05)) out.push({ druh: ted > driv ? 'vic' : 'min', p, ted, driv, rozdil: Math.abs(ted - driv) });
  }
  return out.sort((a, b) => (b.druh === 'chybi') - (a.druh === 'chybi') || b.rozdil - a.rozdil);
}

/* ---------- K prověření: vzorce, které se vyplatí zkontrolovat ---------- */
function podezrele() {
  const out = [];
  for (const [klic, vse] of Object.entries(D.klice)) {
    if (!klic.startsWith('m_')) continue;
    const r = vse.filter(x => x.a < 0);
    const zk = r.find(x => x.a > -2), vetsi = r.filter(x => zk && x.a < -50 && x.d >= zk.d);
    if (vetsi.length) out.push({ d: vetsi[0].d, klic, nadpis: r[0].jmeno, text: `Nejdřív zkušební platba ${kc(-zk.a, 2)}, potom ${vetsi.length}× kolem ${kc(-vetsi[0].a, 2)}. Tak začínají i nechtěná předplatná.` });
    else if (zk && r.length === 1) out.push({ d: zk.d, klic, nadpis: r[0].jmeno, text: `Jediná platba ${kc(-zk.a, 2)}. Drobné částky slouží k ověření karty, zkontroluj, jestli obchod znáš.` });
  }
  const den = {};
  for (const r of D.platby) if (r.druh === 'v' && r.a <= -1000 && !['hotovost', 'revolut'].includes(r.kat)) (den[r.klic + r.d + r.a] ??= []).push(r);
  for (const g of Object.values(den)) if (g.length > 1) out.push({ d: g[0].d, klic: g[0].klic, nadpis: g[0].jmeno, text: `${g.length}× stejná částka ${kc(-g[0].a)} ve stejný den. Není to dvojí platba?` });
  return out.sort((a, b) => a.d < b.d ? 1 : -1);
}

/* ---------- Formát částek ---------- */
const NF0 = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 });
const NF2 = new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kc = (n, des = 0) => ((des ? NF2 : NF0).format(Math.abs(n) < 0.5 && !des ? 0 : n) + ' Kč').replace(/-/g, '−').replace(/ /g, '\u00a0');
const tis = n => Math.abs(n) >= 1e6 ? NF2.format(n / 1e6).replace(/,?0+$/, '') + ' mil.' : Math.round(n / 1000) + ' tis.';
