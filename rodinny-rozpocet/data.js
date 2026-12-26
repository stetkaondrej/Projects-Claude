/* ==========================================================================
   DATA: paměť aplikace, zařazování do kategorií a výpočty
   (nic se tu nekreslí, o vzhled se stará app.js)
   ========================================================================== */

/* S = to, co je uložené v databázi */
const S = {
  vypisy: {},        /* id výpisu -> výpis s pohyby                       */
  kategorie: {},     /* vlastní kategorie, přejmenování a měsíční limity  */
  pravidla: {},      /* klíč obchodníka nebo účtu -> { c: kategorie, n: název } */
  zmeny: {},         /* id jednoho pohybu -> { c: kategorie, n: název }   */
  karty: {}          /* poslední 4 čísla karty -> jméno                   */
};

/* D = to, co se z toho spočítá */
const D = { kat: {}, tx: [], mesice: [], uplne: [], mes: {}, prumer: {}, klice: {} };

const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const nadpis = s => /[a-zá-ž]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s.*\-/(])([a-zá-ž])/g, (_, a, b) => a + b.toUpperCase());
const soucet = (pole, f) => pole.reduce((s, x) => s + f(x), 0);

/* ---------- Kategorie: výchozí ze souboru obchodnici.js + vlastní úpravy ---------- */
function sestavKategorie() {
  const k = {};
  for (const [id, [n, g, i, d]] of Object.entries(KATEGORIE)) k[id] = { id, n, g, i, d };
  for (const [id, z] of Object.entries(S.kategorie)) {
    if (!z) continue;
    if (!k[id]) k[id] = { id, n: 'Kategorie', g: 'ostatni', i: 'tag', d: 'v', vlastni: true };
    Object.assign(k[id], Object.fromEntries(Object.entries(z).filter(([, v]) => v !== null && v !== '')));
  }
  for (const id in k) if (k[id].pryc) delete k[id];
  return k;
}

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
  if (t.t === 'karta' || t.t === 'vratka') return 'm_' + (z && z[1] ? slug(z[1]) : slug(norm(t.m).slice(0, 13)));
  if (t.q) return 'u_' + t.q.replace(/\W+/g, '-') + (t.s === '0138' ? '_mzda' : '');
  return 't_' + t.t;
}

/* ---------- Zařazení jednoho pohybu ----------
   Pořadí: 1. ruční změna  2. tvoje pravidlo  3. druh pohybu  4. slovník obchodníků  5. zpráva */
function zarad(t, v, vlastni) {
  const karta = t.t === 'karta' || t.t === 'vratka';
  const z = znacka(karta ? t.m : t.n);
  const klic = klicPohybu(t, z);
  const zm = S.zmeny[t.i] || {}, pr = S.pravidla[klic] || {};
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
  const nazvyTypu = { hotovost: 'Výběr hotovosti', splatka: 'Splátka kreditní karty', urok: 'Úrok', odmena: 'Odměna za placení kartou' };
  const jmeno = zm.n || pr.n || (z && z[1]) || nazvyTypu[t.t]
    || (t.m ? nadpis(t.m) : t.n ? nadpis(t.n) : t.x && t.x.length < 40 ? t.x : t.q ? 'Účet ' + t.q : 'Platba');
  return {
    id: t.i, t, d: t.d, m: t.d.slice(0, 7), a: t.a, klic, jmeno, kat, duvod,
    druh: k.d, g: k.g, typ: v.typ, vypis: v.id,
    kdo: t.w ? ((S.karty[t.w] && S.karty[t.w].n) || 'Karta ' + t.w) : 'Převody a účet',
    hledat: norm([jmeno, t.m, t.n, t.x, t.l, t.q, k.n, Math.abs(t.a)].join(' '))
  };
}

/* ---------- Kalendář ---------- */
const MES = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
const MESK = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
const DEN = 864e5;
const utc = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +(s.slice(8, 10) || 1));
const dalsiMesic = m => { const r = +m.slice(0, 4), k = +m.slice(5, 7); return k === 12 ? `${r + 1}-01` : `${r}-${String(k + 1).padStart(2, '0')}`; };
const velke = s => s[0].toUpperCase() + s.slice(1);
const nazevMesice = m => m.length === 4 ? 'Rok ' + m : `${velke(MES[+m.slice(5, 7) - 1])} ${m.slice(0, 4)}`;
const denText = d => `${+d.slice(8, 10)}. ${+d.slice(5, 7)}. ${d.slice(0, 4)}`;

/* Měsíc je úplný, jen když ho celý pokrývají výpisy ze všech účtů */
function jeUplny(m, ucty) {
  const a = utc(m + '-01'), b = utc(dalsiMesic(m) + '-01');
  return ucty.length > 0 && ucty.every(vs => {
    let dni = 0;
    for (const v of vs) dni += Math.max(0, Math.min(b, utc(v.do) + DEN) - Math.max(a, utc(v.od)));
    return dni >= b - a;
  });
}

/* ---------- Součty za období ---------- */
function souhrn(tx) {
  const s = { utraceno: 0, prijmy: 0, kat: {}, g: {}, n: 0 };
  for (const r of tx) {
    if (r.druh === 'x') continue;
    const k = s.kat[r.kat] ??= { c: 0, n: 0 };
    k.c += r.druh === 'v' ? -r.a : r.a; k.n++;
    if (r.druh === 'v') { s.utraceno -= r.a; s.g[r.g] = (s.g[r.g] || 0) - r.a; s.n++; } else s.prijmy += r.a;
  }
  s.zbylo = s.prijmy - s.utraceno;
  return s;
}

function prepocti() {
  D.kat = sestavKategorie();
  const vypisy = Object.values(S.vypisy).sort((a, b) => a.od < b.od ? -1 : 1);
  const vlastni = new Set(vypisy.map(v => v.ucet));
  D.vypisy = vypisy;
  D.tx = vypisy.flatMap(v => v.tx.map(t => zarad(t, v, vlastni))).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? 1 : -1);
  D.podleId = Object.fromEntries(D.tx.map(r => [r.id, r]));
  D.klice = {};
  for (const r of D.tx) (D.klice[r.klic] ??= []).push(r);

  D.mesice = [];
  if (D.tx.length) {
    const posl = D.tx[0].m;
    for (let m = D.tx[D.tx.length - 1].m; m <= posl; m = dalsiMesic(m)) D.mesice.push(m);
  }
  const ucty = [...vlastni].map(u => vypisy.filter(v => v.ucet === u));
  D.uplne = D.mesice.filter(m => jeUplny(m, ucty));
  const podle = {};
  for (const r of D.tx) (podle[r.m] ??= []).push(r);
  D.mes = Object.fromEntries(D.mesice.map(m => [m, souhrn(podle[m] || [])]));

  const n = D.uplne.length || 1;
  D.prumer = { utraceno: 0, prijmy: 0, kat: {} };
  for (const m of D.uplne) {
    D.prumer.utraceno += D.mes[m].utraceno / n;
    D.prumer.prijmy += D.mes[m].prijmy / n;
    for (const [k, v] of Object.entries(D.mes[m].kat)) D.prumer.kat[k] = (D.prumer.kat[k] || 0) + v.c / n;
  }
  D.nezarazene = D.tx.filter(r => r.kat === 'nezarazeno');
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
      out.push({ klic, jmeno: g[0].jmeno, kat: g[0].kat, castka: med });
    }
  }
  return out.sort((a, b) => b.castka - a.castka);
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
  for (const r of D.tx) if (r.druh === 'v' && r.a <= -1000 && !['hotovost', 'revolut'].includes(r.kat)) (den[r.klic + r.d + r.a] ??= []).push(r);
  for (const g of Object.values(den)) if (g.length > 1) out.push({ d: g[0].d, klic: g[0].klic, nadpis: g[0].jmeno, text: `${g.length}× stejná částka ${kc(-g[0].a)} ve stejný den. Není to dvojí platba?` });
  return out.sort((a, b) => a.d < b.d ? 1 : -1);
}

/* ---------- Formát částek ---------- */
const NF0 = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 });
const NF2 = new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kc = (n, des = 0) => ((des ? NF2 : NF0).format(Math.abs(n) < 0.5 && !des ? 0 : n) + ' Kč').replace(/-/g, '−').replace(/ /g, '\u00a0');
const tis = n => Math.abs(n) >= 1e6 ? NF2.format(n / 1e6).replace(/,?0+$/, '') + ' mil.' : Math.round(n / 1000) + ' tis.';
