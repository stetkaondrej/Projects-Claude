/* ==========================================================================
   APLIKACE: co je vidět na obrazovce a co se stane po klepnutí
   --------------------------------------------------------------------------
   1. Pomůcky   2. Databáze   3. Přehled   4. Pohyby   5. Vyhodnocení   5b. Mandatorní výdaje
   6. Nastavení   7. Okno s detailem platby   8. Klepnutí a psaní   9. Start
   ========================================================================== */
{
/* ---------- 1. Pomůcky ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ZALOZKY = [['prehled', 'Přehled', 'chart-pie'], ['pohyby', 'Pohyby', 'list'], ['mandatorni', 'Mandatorní', 'calendar-check'], ['vyhodnoceni', 'Vyhodnocení', 'chart-column'], ['nastaveni', 'Nastavení', 'settings']];

/* P = co má uživatel právě otevřené */
const P = {
  zalozka: 'prehled', obdobi: '', zvoleno: false, rok: '',   /* zvoleno = období vybral uživatel */
  mojeOsoba: '',                               /* koho naposledy vybral u ruční platby */
  osoba: '',                                   /* Přehled jen pro jednu osobu */
  mKdy: '',                                    /* Mandatorní: který měsíc ('' = měsíční průměr) */
  vOsoba: '', vKdy: '',                        /* Vyhodnocení: pro koho a který měsíc ('' = všichni, celý rok) */
  hledej: '', kat: '', os: '', kdo: '', kdy: '', klic: '', mand: '', zobrazeno: 120, razeni: 'datum',
  hotove: [],                                  /* právě zařazení příjemci, ať hned nezmizí ze seznamu */
  adresa: 'prehled',                           /* obrazovka v adrese za #, aby fungoval i krok zpět v telefonu */
  seznam: 'pohyby',                            /* který seznam naposledy: pohyby, nebo nezarazene */
  zpet: null,                                  /* { adresa, popis } pro tlačítko „Zpět na …“ */
  pohledy: {},                                 /* opuštěné obrazovky: jejich filtry a kam byly posunuté */
  detail: null, cekaKresleni: false
};
let db = null, stazeni = null, stav = 'nacitam', upozorneni = '';

const barva = g => `var(--g-${esc(g || 'nic')})`;
const jmenoH = s => esc(s).replace(/\//g, '/<wbr>').replace(/(\d-)(?=\d{6})/g, '$1<wbr>'); // dlouhé číslo účtu se smí zlomit jen za lomítkem nebo za předčíslím
const znak = k => `<span class="znak" style="--c:${barva(k.g)}">${ikona(k.i)}</span>`;
const stitek = os => `<span class="stitek">${ikona(os === 'rodina' ? 'users' : 'user')}${esc(D.osoby[os].n)}</span>`;
/* "Podle karty" se nabízí, jen když stejnému příjemci platí víc karet */
const viceKaret = r => new Set(r.filter(x => x.t.w).map(x => x.kdo)).size > 1;
const jmenoOsoby = o => o === 'karta' ? 'podle karty' : D.osoby[o].n;
const volbyOsob = (vybrana, akce, klic = '', podleKarty = false) => `<div class="osoby" role="group" aria-label="Pro koho">${[...Object.values(D.osoby), ...(podleKarty ? [{ id: 'karta', n: 'Podle karty' }] : [])].map(o =>
  `<button data-a="${akce}" data-v="${esc(o.id)}" data-k="${esc(klic)}" aria-pressed="${o.id === vybrana}">${ikona({ rodina: 'users', karta: 'credit-card' }[o.id] || 'user')}${esc(o.n)}</button>`).join('')}</div>`;
const pocty = (pole, f) => { const m = {}; for (const x of pole) (m[f(x)] ??= []).push(x); return Object.entries(m).sort((a, b) => b[1].length - a[1].length); };
const mnoz = (n, a, b, c) => `${NF0.format(n)}\u00a0${n === 1 ? a : n > 1 && n < 5 ? b : c}`;
/* přebytek zeleně s plusem, nedostatek červeně s minusem */
const bilance = (n, text = kc(n)) => Math.abs(n) < 0.5 ? text : `<span class="bilance ${n < 0 ? 'minus' : 'plus'}">${n > 0 ? '+' : ''}${text}</span>`;
const bilanceText = n => `${n < 0 ? 'Chybělo' : 'Zbylo'} ${n >= 0.5 ? '+' : ''}${kc(n)}`;
/* pod grafem: na širokém displeji "led", na telefonu jen číslo měsíce, ať popisky nesplývají */
const mesicPopis = m => `<span class="dlouhy">${MESK[+m.slice(5) - 1]}</span><span class="kratky">${+m.slice(5)}</span>`;
const plateb = n => mnoz(n, 'platba', 'platby', 'plateb');
/* zaškrtávací řádek: stav je true, false, nebo 'mixed' (jen něco z toho) */
const ctverec = stav => `<span class="ctverec">${stav === true ? ikona('check') : stav ? '<i></i>' : ''}</span>`;
const volbaMand = (akce, stav, popis, v = '') => `<button class="mandVolba" role="checkbox" aria-checked="${stav}" data-a="${akce}" data-v="${esc(v)}">${ctverec(stav)}<span><b>Mandatorní výdaj</b><small>${popis}</small></span></button>`;

/* na telefonu na šířku se posouvá celé okno, jinak jen jeho obsah */
const oknoNahoru = () => { okno.scrollTop = 0; okno.querySelector('.telo').scrollTop = 0; };

let casHlasky;
function hlaska(text, zpet) {
  const h = $('#hlaska');
  h.innerHTML = `<span>${esc(text)}</span>` + (zpet ? `<button data-a="zpet">${ikona('undo-2')}Vrátit</button>` : '');
  hlaska.zpet = zpet;
  h.hidden = false;
  clearTimeout(casHlasky);
  casHlasky = setTimeout(() => { h.hidden = true; }, zpet ? 9000 : 5000);
}

/* ---------- 2. Databáze ---------- */
const DOKUMENTY = ['kategorie', 'pravidla', 'zmeny', 'karty', 'osoby'];
const existuje = {}, ceka = {}, fronta = {};
let nastaveniNactena = false, rucniNacteno = false, vseNacteno = false;
for (const d of DOKUMENTY) { ceka[d] = []; fronta[d] = Promise.resolve(); }

const slij = (cil, cast) => { for (const [k, v] of Object.entries(cast)) if (v === null) delete cil[k]; else cil[k] = { ...(cil[k] || {}), ...v }; };

/* pro tlačítko Vrátit: vrátí přesně to, co tam bylo předtím */
const puvodni = (dok, k) => S[dok][k] ? { m: null, ...(dok === 'kategorie' ? {} : { c: null, n: null, o: null }), ...(dok === 'zmeny' ? { cast: null } : {}), ...(dok === 'pravidla' ? { p: null } : {}), ...S[dok][k] } : null;

/* cast = { klíč: {hodnoty} }, hodnota null znamená smazat */
function uloz(dok, cast) {
  if (!db || !nastaveniNactena) { hlaska('Data se ještě načítají, zkus to za chvíli.'); return false; }
  slij(S[dok], cast);
  ceka[dok].push(cast);
  fronta[dok] = fronta[dok].then(async () => {
    const ref = db.doc('nastaveni/' + dok);
    if (existuje[dok]) await ref.update({ r: cast });
    else { await ref.set({ r: cast }); existuje[dok] = true; }
  }).catch(e => {
    hlaska(e && e.code === 'invalid_argument' ? 'Nejde uložit. Měnit data může jen vlastník a pozvaní editoři.' : 'Uložení se nepovedlo. Zkontroluj připojení a zkus to znovu.');
  }).finally(() => { ceka[dok].splice(ceka[dok].indexOf(cast), 1); });
  obnov();
  return true;
}

/* Ručně přidaná platba má v databázi vlastní dokument, aby si dva lidé nepřepisovali změny. null = smazat */
const cekaRucni = {}, frontaRucni = {};
function ulozRucni(id, data) {
  if (!db || !rucniNacteno) { hlaska('Data se ještě načítají, zkus to za chvíli.'); return false; }
  if (data) S.rucni[id] = data; else delete S.rucni[id];
  cekaRucni[id] = data;
  const ref = db.doc('rucni/' + id);
  frontaRucni[id] = (frontaRucni[id] || Promise.resolve()).then(() => data ? ref.set(data) : ref.delete())
    .catch(e => hlaska(e && e.code === 'invalid_argument' ? 'Nejde uložit. Měnit data může jen vlastník a pozvaní editoři.' : 'Platbu se nepovedlo uložit. Zkontroluj připojení a zkus to znovu.'))
    .finally(() => { if (cekaRucni[id] === data) delete cekaRucni[id]; });
  obnov();
  return true;
}

function obnov() { prepocti(); vychoziObdobi(); kresli(); }

function vychoziObdobi() {
  /* kdo si píše platby průběžně, začíná aktuálním měsícem, jinak posledním úplným */
  const ted = dnesni().slice(0, 7);
  if (!P.obdobi || (!vseNacteno && !P.zvoleno) || (P.obdobi.length === 7 && !D.mesice.includes(P.obdobi)))
    P.obdobi = D.tx.some(r => r.rucni && r.m === ted) ? ted : D.uplne.at(-1) || D.mesice.at(-1) || '';
  if (!P.rok) P.rok = (D.uplne.at(-1) || P.obdobi).slice(0, 4);
}

async function pripoj() {
  const use = n => window.claude && claude.use ? claude.use(n).catch(() => null) : Promise.resolve(null);
  use('downloads').then(d => { stazeni = d; });
  db = await use('db');
  if (!db) { stav = 'bezdb'; kresli(); return; }
  const cekam = setTimeout(() => { upozorneni = 'Databáze zatím neodpovídá. Data se doplní, jakmile bude dostupná.'; kresli(); }, 10000);
  const hotovo = { vypisy: false, nastaveni: false, rucni: false };
  const prislo = (co, snap) => {
    if (!snap.metadata.fromCache) hotovo[co] = true;
    const vse = hotovo.vypisy && hotovo.nastaveni && hotovo.rucni;
    if (vse) { clearTimeout(cekam); upozorneni = ''; stav = 'ok'; }
    else if (Object.keys(S.vypisy).length) stav = 'ok';
    obnov();
    if (vse) vseNacteno = true;
  };
  const chyba = () => { clearTimeout(cekam); upozorneni = 'Spojení s databází se přerušilo. Obnov stránku.'; if (stav === 'nacitam') stav = 'ok'; kresli(); };
  db.collection('vypisy').onSnapshot(s => {
    S.vypisy = Object.fromEntries(s.docs.map(d => [d.id, d.data()]).filter(([, v]) => v && Array.isArray(v.tx)));
    prislo('vypisy', s);
  }, chyba);
  db.collection('rucni').onSnapshot(s => {
    S.rucni = Object.fromEntries(s.docs.map(d => [d.id, d.data()]).filter(([, r]) => r && /^\d{4}-\d\d-\d\d$/.test(r.d) && Number.isFinite(r.a)));
    for (const [id, r] of Object.entries(cekaRucni)) if (r) S.rucni[id] = r; else delete S.rucni[id];
    if (!s.metadata.fromCache) rucniNacteno = true;
    prislo('rucni', s);
  }, chyba);
  db.collection('nastaveni').onSnapshot(s => {
    const docs = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
    for (const dok of DOKUMENTY) {
      S[dok] = {};
      slij(S[dok], (docs[dok] && docs[dok].r) || {});
      ceka[dok].forEach(c => slij(S[dok], c));
      if (!s.metadata.fromCache) existuje[dok] = existuje[dok] || !!docs[dok];
    }
    if (!s.metadata.fromCache) nastaveniNactena = true;
    prislo('nastaveni', s);
  }, chyba);
}

/* ---------- Kreslení: horní pás + obsah ---------- */
let klidDo = 0, casKlidu;   /* do kdy nepřekreslovat: klepnutí, kterým se opustilo pole s poznámkou, by jinak minulo cíl */
function kresli() {
  if (Date.now() < klidDo) { P.cekaKresleni = true; clearTimeout(casKlidu); casKlidu = setTimeout(kresli, klidDo - Date.now()); return; }
  const pise = document.activeElement;
  if (pise && pise.matches('#obsah input, #obsah select, #pas input') ) {
    /* někdo právě píše: nepřekresluj mu pole pod rukama, jen seznam */
    P.cekaKresleni = true;
    if (P.zalozka === 'pohyby' && $('#seznam') && !pise.closest('#seznam')) kresliSeznam();
    return;
  }
  P.cekaKresleni = false;
  const nez = D.klice ? new Set((D.nezarazene || []).map(r => r.klic)).size : 0;
  for (const nav of document.querySelectorAll('.zalozky')) {
    nav.innerHTML = ZALOZKY.map(([id, n, i]) => `<a href="#${id === 'pohyby' ? P.seznam : id}" ${P.zalozka === id ? 'aria-current="page"' : ''}>${ikona(i)}<span>${n}</span>${id === 'pohyby' && nez ? `<b class="odznak" title="K zařazení">${nez}</b>` : ''}</a>`).join('');
  }
  const [pas, obsah] = stav === 'ok' && D.tx.length ? ({ prehled, pohyby, mandatorni: strankaMand, vyhodnoceni, nastaveni }[P.zalozka])()
    : stav === 'ok' ? prazdno() : stav === 'bezdb' ? bezDb() : [`<p class="velky">Načítám data…</p>`, ''];
  $('#pas').innerHTML = pas;
  $('#obsah').innerHTML = (upozorneni ? `<p class="pozor">${ikona('triangle-alert')}${esc(upozorneni)}</p>` : '') + obsah;
  $('#nahrat').innerHTML = `${ikona('upload')}<span>Nahrát<i> výpis</i></span>`;
  $('#pridat').innerHTML = `${ikona('plus')}<span>Přidat platbu</span>`;
  $('#nahrat').hidden = $('#pridat').hidden = stav === 'nacitam' || stav === 'bezdb';
  if (P.zalozka === 'pohyby' && $('#seznam')) kresliSeznam();
  const vybrany = $('.sloupce [aria-pressed=true]');
  if (vybrany) { const s = vybrany.closest('.sloupce'); s.scrollLeft = vybrany.offsetLeft - s.clientWidth + 90; }
}

const prazdno = () => P.zalozka === 'nastaveni' ? nastaveni() : [
  `<p class="velky">Začni nahráním výpisu</p><p class="podtitul">Aplikace přečte PDF výpis z České spořitelny, rozdělí platby do kategorií a spočítá měsíce. Jednotlivé platby můžeš přidávat i ručně.</p>`,
  `<section class="uzky">${nahravani()}<p class="tlumene">Čekáš tu data, která sem nahrál někdo jiný? Vidí je jen vlastník a lidé, které pozval jako editory.</p></section>`];
const bezDb = () => [`<p class="velky">Data teď nejdou načíst</p>`, `<section class="uzky"><p>Rozpočet je uložený v soukromé databázi této stránky. Otevři stránku v Claude a přihlas se účtem, který k ní má přístup.</p></section>`];

/* ---------- 3. Přehled ---------- */
function prehled() {
  const rok = P.obdobi.length === 4, o = P.obdobi;
  const tx = txObdobi(o), s = rok ? souhrn(tx) : D.mes[o];
  const mesicu = rok ? D.uplne.filter(m => m.startsWith(o)).length : 1;
  const uplny = rok || D.uplne.includes(o);
  const dnes = dnesni(), bezi = !uplny && o === dnes.slice(0, 7);   /* právě běžící měsíc */
  const roky = [...new Set(D.uplne.map(m => m.slice(0, 4)))];
  const i = rok ? roky.indexOf(o) : D.mesice.indexOf(o), rada = rok ? roky : D.mesice;
  const rozdil = D.prumer.utraceno - s.utraceno;   /* plus = utratilo se míň než obvykle */

  const max = Math.max(...D.mesice.map(m => D.mes[m].utraceno), 1);
  const sloupce = D.mesice.map(m => {
    const v = D.mes[m], u = D.uplne.includes(m);
    return `<button data-a="mesic" data-v="${m}" aria-pressed="${rok ? m.startsWith(o) && u : m === o}" class="${u ? '' : 'neuplny'}"
      data-tip="${esc(`${nazevMesice(m)}\nVýdaje ${kc(v.utraceno)}\nPříjmy ${kc(v.prijmy)}${u ? '' : '\nNeúplný měsíc, chybí část výpisů'}`)}"
      aria-label="${esc(`${nazevMesice(m)}, výdaje ${kc(v.utraceno)}`)}"><i style="height:${Math.max(2, v.utraceno / max * 100)}%"></i><span>${mesicPopis(m)}</span></button>`;
  }).join('');

  const pas = `
    <div class="obdobi">
      <button data-a="posun" data-v="${esc(rada[i - 1] || '')}" ${i > 0 ? '' : 'disabled'} aria-label="Předchozí">${ikona('chevron-left')}</button>
      <strong>${nazevMesice(o)}</strong>
      <button data-a="posun" data-v="${esc(rada[i + 1] || '')}" ${i < rada.length - 1 ? '' : 'disabled'} aria-label="Další">${ikona('chevron-right')}</button>
      <div class="prepinac"><button data-a="rezim" data-v="mesic" aria-pressed="${!rok}">Měsíc</button><button data-a="rezim" data-v="rok" aria-pressed="${rok}">Rok</button></div>
    </div>
    <div class="hrdina">
      <div>
        <p class="popis">${rok ? `Utraceno za ${mnoz(mesicu, 'úplný měsíc', 'úplné měsíce', 'úplných měsíců')}` : bezi ? 'Utraceno zatím' : 'Utraceno'}${uplny || bezi ? '' : ' (neúplný měsíc)'}</p>
        <p class="castka">${kc(s.utraceno)}</p>
        <dl>
          ${bezi ? `<div><dt>Dnes</dt><dd>${kc(-soucet(tx.filter(r => r.d === dnes && r.druh === 'v'), r => r.u))}</dd></div>
          ${D.uplne.length ? `<div><dt>${rozdil < 0 ? 'Nad průměrem' : 'Do průměru zbývá'}</dt><dd>${bilance(rozdil)}</dd></div>` : ''}` : ''}
          <div><dt>Příjmy</dt><dd>${kc(s.prijmy)}</dd></div>
          ${bezi ? '' : `<div><dt>${s.zbylo < 0 ? 'Chybělo' : 'Zbylo'}</dt><dd>${bilance(s.zbylo)}</dd></div>`}
          ${rok ? `<div><dt>Měsíční průměr</dt><dd>${kc(s.utraceno / mesicu)}</dd></div>`
            : uplny ? `<div><dt>Proti průměru</dt><dd>${bilance(rozdil)}<small>${rozdil < 0 ? 'utraceno víc' : 'utraceno míň'}</small></dd></div>` : ''}
        </dl>
        ${bezi && D.vypisy.length ? `<p class="podtitul">Výpisy máš do ${zdroje(Date.now()).map(z => `${denText(z.do).replace(/ \d{4}$/, '').replace(' ', '\u00a0')} (${z.typ === 'karta' ? 'karta' : 'girokonto'})`).join(' a ')}. Novější platby přidej tlačítkem +.</p>` : ''}
      </div>
      <div class="graf"><div class="sloupce" style="--prumer:${D.prumer.utraceno / max}">${sloupce}<em></em></div><small>Přerušovaná čára: měsíční průměr ${kc(D.prumer.utraceno)}</small></div>
    </div>`;

  /* pro koho: všichni, nebo jen jedna osoba */
  if (P.osoba && !D.osoby[P.osoba]) P.osoba = '';
  const so = P.osoba ? souhrn(tx.filter(r => r.os === P.osoba)) : s, prumerK = prumerOsoby(P.osoba);
  const vyberOsoby = `<div class="proKoho" role="group" aria-label="Pro koho">${[['', 'Všichni', s.utraceno], ...Object.values(D.osoby).map(x => [x.id, x.n, s.os[x.id] || 0])].map(([id, n, c]) =>
    `<button data-a="osoba" data-v="${esc(id)}" aria-pressed="${P.osoba === id}"><span>${esc(n)}</span><b>${kc(c)}</b></button>`).join('')}</div>`;

  /* pruh podle skupin */
  const g = Object.keys(SKUPINY).map(id => [id, Math.max(0, so.g[id] || 0)]).filter(x => x[1] > 0);
  const gs = soucet(g, x => x[1]) || 1;
  const pruh = `<div class="pruh">${g.map(([id, c]) => `<i style="flex:${c / gs};--c:${barva(id)}" data-tip="${esc(`${SKUPINY[id]}\n${kc(c)} · ${Math.round(c / gs * 100)} %`)}" tabindex="0" aria-label="${esc(`${SKUPINY[id]} ${kc(c)}`)}"></i>`).join('')}</div>
    <ul class="legenda">${g.map(([id, c]) => `<li><i style="--c:${barva(id)}"></i>${SKUPINY[id]} <b>${Math.round(c / gs * 100)}&nbsp;%</b></li>`).join('')}</ul>`;

  /* seznam kategorií */
  const kat = Object.entries(so.kat).filter(([k]) => D.kat[k].d === 'v').sort((a, b) => b[1].c - a[1].c);
  const maxK = Math.max(...kat.map(([k, v]) => Math.max(v.c / mesicu, prumerK[k] || 0, !P.osoba && D.kat[k].lim || 0)), 1);
  const radky = kat.map(([k, v]) => {
    const c = D.kat[k], mes = v.c / mesicu, pr = prumerK[k] || 0, lim = !P.osoba && c.lim || 0;
    const pozn = v.c < 0 ? 'vrátilo se víc, než se utratilo' : lim ? (mes > lim ? `<b class="pres">${ikona('triangle-alert')}o ${kc(mes - lim)} přes limit</b>` : `do limitu zbývá ${kc(lim - mes)}`)
      : rok ? `${kc(mes)} měsíčně` : (uplny || bezi) && pr ? `průměr ${kc(pr)}` : '';
    return `<li><button data-a="kategorie" data-v="${esc(k)}">${znak(c)}<span class="r1"><span class="nazev">${esc(c.n)}</span><b class="kolik">${kc(v.c)}</b></span>
      <span class="drah"><i style="width:${Math.max(0, mes / maxK * 100)}%;--c:${barva(c.g)}"></i>${lim ? `<u class="lim" style="left:${lim / maxK * 100}%"></u>` : !rok && pr > 0 ? `<u style="left:${pr / maxK * 100}%"></u>` : ''}</span>
      <span class="r2"><small>${plateb(v.n)}</small><small class="vpravo">${pozn}</small></span></button></li>`;
  }).join('');
  const prijmy = Object.entries(s.kat).filter(([k]) => D.kat[k].d === 'p').sort((a, b) => b[1].c - a[1].c)
    .map(([k, v]) => `<li><button data-a="kategorie" data-v="${esc(k)}">${znak(D.kat[k])}<span class="r1"><span class="nazev">${esc(D.kat[k].n)}</span><b class="kolik">${kc(v.c)}</b></span><span class="r2"><small>${mnoz(v.n, 'příjem', 'příjmy', 'příjmů')}</small></span></button></li>`).join('');

  const obsah = `${nenalezeneKarta()}${kZarazeniKarta()}${bezVyberuKarta()}<div class="dva">
    <section><h2>Kam peníze šly</h2>${vyberOsoby}${kat.length ? pruh : ''}<ul class="kategorie">${radky || '<li class="tlumene">Žádné výdaje.</li>'}</ul>
      ${rok ? '' : `<p class="tlumene">Svislá čárka na pruhu je měsíční průměr. Když má kategorie limit, ukazuje čárka limit.</p>`}</section>
    <aside>${postrehy(o, s, uplny && !rok)}${zvlastKarta(tx)}
      <section><h2>Příjmy</h2><ul class="kategorie">${prijmy || '<li class="tlumene">V tomto období žádné.</li>'}</ul></section></aside></div>`;
  return [pas, obsah];
}

/* Ruční platby, které se ve výpisu neobjevily: buď tam nepatří, nebo je částka jiná a počítají se dvakrát */
function nenalezeneKarta() {
  const n = nenalezene();
  return !n.length ? '' : `<section class="nenalezene"><h2>${mnoz(n.length, 'ruční platba není', 'ruční platby nejsou', 'ručních plateb není')} ve výpisech</h2>
    <p class="tlumene">Jestli je ve výpisu s jinou částkou, smaž ji tady, ať se nepočítá dvakrát.</p><ul class="kategorie">${n.map(r => radekTx(r, true).replace('</li>', `<div class="dvojtlacitko"><button class="vedlejsi" data-a="r-nechat" data-v="${esc(r.id)}">Nechat</button><button class="vedlejsi" data-a="r-smazat" data-v="${esc(r.id)}">Smazat</button></div></li>`)).join('')}</ul></section>`;
}

function kZarazeniKarta() {
  if (!D.nezarazene.length) return '';
  const n = new Set(D.nezarazene.map(r => r.klic)).size;
  return `<section class="ukol"><div><h2>${mnoz(n, 'příjemce čeká', 'příjemci čekají', 'příjemců čeká')} na zařazení</h2>
    <p>Celkem ${kc(-soucet(D.nezarazene, r => r.a))}. Kategorii vybereš jednou, platí i pro další platby.</p></div>
    <button class="hlavni" data-a="zaradit">Zařadit</button></section>`;
}

/* Zapsané hotovostní výdaje, u kterých ještě není řečeno, z jakého výběru byly */
function bezVyberuKarta() {
  const r = cekaNaVyber();
  return !r.length ? '' : `<section class="ukol"><div><h2>${mnoz(r.length, 'hotovostní výdaj čeká', 'hotovostní výdaje čekají', 'hotovostních výdajů čeká')} na přiřazení</h2>
    <p>Celkem ${kc(-soucet(r, x => x.a))}. Dokud neurčíš výběr, počítají se vedle něj podruhé.</p></div>
    <button class="hlavni" data-a="v-ceka">Přiřadit</button></section>`;
}

/* Kategorie, které se nepočítají do rodinné útraty, ale chceš je hlídat */
function zvlastKarta(tx) {
  const vse = mimoRozpocet(D.tx), ted = mimoRozpocet(tx);
  if (!Object.keys(vse).length) return '';
  return `<section><h2>Mimo rodinnou útratu</h2><ul class="kategorie">${Object.entries(vse).map(([k, v]) => {
    const t = ted[k] || { zaplaceno: 0, vraceno: 0 }, chybi = v.zaplaceno - v.vraceno;
    return `<li><button data-a="zvlast" data-v="${esc(k)}">${znak(D.kat[k])}<span class="r1"><span class="nazev">${esc(D.kat[k].n)}</span><b class="kolik">${kc(t.zaplaceno)}</b></span><span class="r2"><small>vráceno ${kc(t.vraceno)}</small></span>
      <small class="celkem">Celkem od začátku: ${chybi >= 0.5 ? `chybí vrátit <span class="minus">${kc(chybi)}</span>` : chybi <= -0.5 ? `vrátilo se o <span class="plus">${kc(-chybi)}</span> víc` : 'vyrovnáno'}</small></button></li>`;
  }).join('')}</ul><p class="tlumene">Nepočítá se do výdajů, příjmů ani průměrů.</p></section>`;
}

function postrehy(o, s, porovnat) {
  const b = [];
  if (porovnat && D.uplne.length > 2) {
    const roz = Object.keys({ ...s.kat, ...D.prumer.kat }).filter(k => D.kat[k].d === 'v' && k !== 'nezarazeno')
      .map(k => [k, (s.kat[k]?.c || 0) - (D.prumer.kat[k] || 0)]).sort((a, c) => c[1] - a[1]);
    for (const [k, r] of roz.slice(0, 2)) if (r > 800) b.push(['trending-up', `${D.kat[k].n}: o ${kc(r)} víc než průměr`, k]);
    const [k, r] = roz.at(-1);
    if (r < -800) b.push(['trending-down', `${D.kat[k].n}: o ${kc(-r)} míň než průměr`, k]);
  }
  const nej = txObdobi(o).filter(r => r.druh === 'v').sort((a, c) => a.u - c.u)[0];
  if (nej) b.push(['receipt', `Největší platba: ${nej.jmeno}, ${kc(-nej.u)}`, '', nej.id]);
  return b.length ? `<section><h2>Čeho si všimnout</h2><ul class="postrehy">${b.map(([i, t, k, id]) => `<li><button data-a="${id ? 'detail' : 'kategorie'}" data-v="${esc(id || k)}">${ikona(i)}<span>${esc(t)}</span></button></li>`).join('')}</ul></section>` : '';
}

/* ---------- 4. Pohyby ---------- */
const volby = (pole, vybrano) => pole.map(([v, n]) => `<option value="${esc(v)}" ${v === vybrano ? 'selected' : ''}>${esc(n)}</option>`).join('');
const katVolby = (vybrano, prvni) => (prvni ? `<option value="">${prvni}</option>` : '')
  + Object.entries(SKUPINY).map(([g, n]) => `<optgroup label="${n}">${volby(Object.values(D.kat).filter(k => k.d === 'v' && k.g === g).map(k => [k.id, k.n]), vybrano)}</optgroup>`).join('')
  + `<optgroup label="Příjmy">${volby(Object.values(D.kat).filter(k => k.d === 'p').map(k => [k.id, k.n]), vybrano)}</optgroup>`
  + `<optgroup label="Mimo rozpočet">${volby(Object.values(D.kat).filter(k => k.d === 'x').map(k => [k.id, k.n]), vybrano)}</optgroup>`;

/* Účet, u kterého výpis neřekl, komu patří: poznámka se píše rovnou na místě a uloží se hned po dopsání */
const MAX_POZN = 80;
const poznamkaPole = k => !(D.klice[k] || []).some(r => bezJmena(r.t)) ? '' : `<label class="pole poznamka">Poznámka k účtu<input id="p-${esc(k)}" data-pozn="${esc(k)}" value="${esc(S.pravidla[k]?.p || '')}" maxlength="${MAX_POZN}" placeholder="Komu nebo za co platíš" autocomplete="off" enterkeyhint="done"></label>`;
function ulozPoznamku(pole) {
  const k = pole.dataset.pozn, n = pole.value.trim(), puv = puvodni('pravidla', k);
  if (n === (S.pravidla[k]?.p || '')) return;
  klidDo = Date.now() + 500;
  if (uloz('pravidla', { [k]: { p: n || null } })) hlaska(n ? 'Poznámka uložená.' : 'Poznámka smazaná.', () => uloz('pravidla', { [k]: puv }));
}

/* s filtrem mandatorních je to obyčejný seznam plateb, ne zařazování */
const vZarazeni = () => P.kat === 'nezarazeno' && !P.klic && !P.mand;

function pohyby() {
  const nez = new Set(D.nezarazene.map(r => r.klic)).size;
  const roky = [...new Set(D.uplne.map(m => m.slice(0, 4)))].reverse();
  const vNez = vZarazeni() || !!P.klic && P.zpet?.adresa === 'nezarazene', prijemce = P.klic && D.klice[P.klic]?.[0].jmeno;
  const pas = `<div class="nadpisradek"><h2 class="velky prijemce">${jmenoH(prijemce || 'Pohyby')}</h2>
      <div class="prepinac"><button data-a="seznam-vse" aria-pressed="${!vNez && !P.klic}">Všechny</button><button data-a="zaradit" aria-pressed="${vNez}">K zařazení${nez ? ` (${nez})` : ''}</button></div></div>
    <label class="hledani">${ikona('search')}<input id="hledej" type="search" placeholder="Obchod, zpráva, částka…" value="${esc(P.hledej)}" autocomplete="off" aria-label="Hledat v pohybech"></label>`;
  const obsah = `${P.zpet ? `<button class="zpatky" data-a="zpatky">${ikona('chevron-left')}Zpět na ${P.zpet.popis}</button>` : ''}${poznamkaPole(P.klic)}<div class="filtry">
      <select id="f-kdy" aria-label="Období"><option value="">Období</option>${volby([...roky.map(r => [r, 'Rok ' + r + ' (úplné měsíce)']), ...[...D.mesice].reverse().map(m => [m, nazevMesice(m)])], P.kdy)}</select>
      <select id="f-kat" aria-label="Kategorie">${katVolby(P.kat, 'Kategorie')}</select>
      <select id="f-os" aria-label="Pro koho"><option value="">Pro koho</option>${volby(Object.values(D.osoby).map(o => [o.id, 'Pro: ' + o.n]), P.os)}</select>
      <select id="f-kdo" aria-label="Kdo platil"><option value="">Kdo platil</option>${volby([...new Set(D.tx.map(r => r.kdo))].sort().map(k => [k, 'Platil: ' + k]), P.kdo)}</select>
      <select id="f-mand" aria-label="Mandatorní výdaje">${volby([['', 'Druh výdaje'], ['a', 'Mandatorní'], ['n', 'Ostatní výdaje']], P.mand)}</select>
      <select id="f-raz" aria-label="Řazení">${volby([['datum', 'Podle data'], ['castka', 'Podle částky']], P.razeni)}</select>
    </div><div id="seznam"></div>`;
  return [pas, obsah];
}

function vyber() {
  const h = norm(P.hledej).split(' ').filter(Boolean);
  let tx = P.kdy ? txObdobi(P.kdy) : D.tx;
  tx = tx.filter(r => (!P.kat || r.kat === P.kat) && (!P.os || r.os === P.os) && (!P.kdo || r.kdo === P.kdo) && (!P.klic || r.klic === P.klic) && (!P.mand || (r.druh === 'v' && r.mand === (P.mand === 'a'))) && h.every(x => r.hledat.includes(x)));
  return P.razeni === 'castka' ? [...tx].sort((a, b) => Math.abs(b.u) - Math.abs(a.u)) : tx;
}

const maStitek = r => r.druh !== 'x' || zvlast(D.kat[r.kat]);
/* u výběru hotovosti se ukazuje, kolik z něj ještě zbývá přiřadit, protože jen to se počítá do výdajů */
const denKratce = d => denText(d).replace(/ \d{4}$/, '').replace(' ', '\u00a0');
const jakZaplaceno = r => !r.rucni ? '' : !r.hotove ? 'zadáno ručně' : r.a > 0 || !r.zVyberu ? 'hotově' + (r.a > 0 ? '' : ', bez výběru') : r.zVyberu === JINA_HOTOVOST ? 'hotově' : `hotově, z výběru ${denKratce(D.podleId[r.zVyberu].d)}`;
const radekTx = (r, datum) => `<li><button data-a="detail" data-v="${esc(r.id)}">${znak(D.kat[r.kat])}<span class="r1"><span class="nazev">${jmenoH(r.jmeno)}</span><b class="kolik ${r.a > 0 ? 'plus' : ''}">${r.a > 0 ? '+' : ''}${kc(r.u)}</b></span>
  <span class="r2"><small>${esc([datum ? denText(r.d) : '', D.kat[r.kat].n, r.pozn !== r.jmeno ? r.pozn : '', r.rucni ? jakZaplaceno(r) : r.t.x && r.t.x !== r.jmeno ? r.t.x.slice(0, 60) : r.t.l || '', r.castZ ? `část z ${kc(Math.abs(r.celkem))}` : '', r.mand && P.mand !== 'a' ? 'mandatorní' : '', r.rozepsano ? (r.u ? `zbývá z ${kc(-r.a)}` : `celý rozepsaný, bylo ${kc(-r.a)}`) : ''].filter(Boolean).join(' · '))}</small><small class="vpravo">${maStitek(r) ? stitek(r.os) : ''}</small></span></button></li>`;

function kresliSeznam() {
  const tx = vyber(), el = $('#seznam');
  if (vZarazeni()) { el.innerHTML = kZarazeni(tx); return; }
  const v = tx.filter(r => r.druh === 'v'), p = tx.filter(r => r.druh === 'p'), z = Object.values(mimoRozpocet(tx));
  const casti = [plateb(pocetPlateb(tx)), v.length ? 'výdaje ' + kc(-soucet(v, r => r.u)) : '', p.length ? 'příjmy ' + kc(soucet(p, r => r.a)) : '',
    z.length ? `mimo rodinnou útratu zaplaceno ${kc(soucet(z, x => x.zaplaceno))}, vráceno ${kc(soucet(z, x => x.vraceno))}` : ''].filter(Boolean).join(' · ');
  const uk = tx.slice(0, P.zobrazeno);
  let html = '', den = '';
  if (P.razeni === 'castka') html = `<ul class="kategorie">${uk.map(r => radekTx(r, true)).join('')}</ul>`;
  else for (const r of uk) {
    if (r.d !== den) { html += `${den ? '</ul>' : ''}<h3>${denText(r.d)}</h3><ul class="kategorie">`; den = r.d; }
    html += radekTx(r);
  }
  if (den) html += '</ul>';
  /* v seznamu je jen jeden příjemce (třeba Dobití Revolutu): jeho platby jde rozdat různým lidem */
  const jediny = P.klic || (tx.length && tx.every(r => r.klic === tx[0].klic) ? tx[0].klic : '');
  const delit = D.klice[jediny]?.length > 1 ? `<button class="vedlejsi delit" data-a="rozdelit" data-v="${esc(jediny)}">${ikona('list')}Rozdělit po platbách</button>` : '';
  el.innerHTML = `<p class="souhrn"><span>${casti}</span></p>${delit}${html || '<p class="tlumene">Tomuto výběru neodpovídá žádná platba.</p>'}`
    + (tx.length > uk.length ? `<button class="vedlejsi siroke" data-a="dalsi">Zobrazit dalších ${Math.min(200, tx.length - uk.length)}</button>` : '');
}

/* Nezařazené platby seskupené podle příjemce. Právě vyřízení zůstanou vidět, aby šel doplnit i štítek. */
function kZarazeni(tx) {
  const sk = {};
  for (const r of tx) (sk[r.klic] ??= []).push(r);
  for (const k of P.hotove) if (D.klice[k] && !sk[k]) sk[k] = D.klice[k];
  const s = Object.entries(sk).sort((a, b) => soucet(a[1], r => r.a) - soucet(b[1], r => r.a));
  if (!s.length) return `<p class="prazdno">${ikona('check')}Všechno je zařazené.</p>`;
  return `<p class="souhrn"><span>Vyber kategorii a pro koho výdaj je. Uloží se to hned a platí pro všechny platby stejnému příjemci, i v dalších výpisech. Když platby patří různým lidem, rozděl je.</span></p>
    <ul class="inbox">${s.map(([k, r]) => {
      const zpravy = [...new Set(r.map(x => x.t.x || x.t.l).filter(Boolean))].slice(0, 2).join(', ');
      const kats = pocty(r, x => x.kat), osoby = pocty(r, x => x.os), vse = D.klice[k], ruzne = kats.length > 1;
      const kat = ruzne || kats[0][0] === 'nezarazeno' ? '' : kats[0][0], hotovo = !r.some(x => x.kat === 'nezarazeno'), pocet = pocetPlateb(r);
      const os = r.every(x => x.zvolena === 'karta') ? 'karta' : osoby.length === 1 ? osoby[0][0] : r.every(x => ['karta', 'bezjmena'].includes(x.duvodO)) ? 'karta' : '';
      return `<li class="${hotovo ? 'hotovo' : ''}"><button data-a="klic" data-v="${esc(k)}"><span class="r1"><span class="nazev">${hotovo ? ikona('check') : ''}${jmenoH(r[0].jmeno)}</span><b class="kolik">${kc(soucet(r, x => x.a))}</b></span>
        <small>${vse.length > pocet ? `zbývá ${plateb(pocet)} z ${vse.length}` : plateb(pocet)}, naposledy ${denText(r[0].d)}${r[0].pozn === r[0].jmeno ? ' · účet ' + jmenoH(r[0].t.q) : ''}${zpravy ? ' · ' + esc(zpravy) : ''}</small></button>
        <div class="prirad">${poznamkaPole(k)}<select data-zarad="${esc(k)}" id="z-${esc(k)}" aria-label="Kategorie pro ${esc(r[0].jmeno)}">${katVolby(kat, ruzne ? 'Různé kategorie' : kat ? '' : 'Vybrat kategorii…')}</select>${volbyOsob(os, 'tag-prijemce', k, viceKaret(vse))}
        ${osoby.length > 1 ? `<small>Teď: ${osoby.map(([o, x]) => `${esc(D.osoby[o].n)} ${x.length}×`).join(', ')}</small>` : ''}
        ${vse.length > 1 ? `<button class="vedlejsi delit" data-a="rozdelit" data-v="${esc(k)}">${ikona('list')}Rozdělit po platbách</button>` : ''}</div></li>`;
    }).join('')}</ul>`;
}

/* ---------- 5. Vyhodnocení ---------- */
const krokOsy = max => [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].map(x => x * 1000).find(x => max / x <= 5) || 1e6;
const osaCary = (vrch, krok) => `<div class="cary">${Array.from({ length: vrch / krok + 1 }, (_, i) => `<span style="bottom:${i * krok / vrch * 100}%">${i ? tis(i * krok) : '0'}</span>`).join('')}</div>`;

function vyhodnoceni() {
  const roky = [...new Set(D.uplne.map(m => m.slice(0, 4)))];
  if (!roky.length) return [`<p class="velky">Vyhodnocení</p>`, `<p class="tlumene">Vyhodnocení se objeví, až budou nahrané výpisy ze všech účtů aspoň za jeden celý měsíc.</p>`];
  if (!roky.includes(P.rok)) P.rok = roky.at(-1);
  const mes = D.uplne.filter(m => m.startsWith(P.rok)), n = mes.length, tx = txObdobi(P.rok), s = souhrn(tx);
  const minus = mes.filter(m => D.mes[m].zbylo < 0).length;

  /* pro koho a za jaké období se stránka ukazuje */
  if (!D.osoby[P.vOsoba]) P.vOsoba = '';
  if (!D.mesice.includes(P.vKdy) || !P.vKdy.startsWith(P.rok)) P.vKdy = '';
  const kdo = P.vOsoba && D.osoby[P.vOsoba].n, txO = kdo ? tx.filter(r => r.os === P.vOsoba) : tx, so = kdo ? souhrn(txO) : s;
  const poMesicich = Object.fromEntries(mes.map(m => [m, kdo ? souhrn(D.mes[m].tx.filter(r => r.os === P.vOsoba)) : D.mes[m]]));
  const vyberRoku = roky.length > 1 ? `<select id="v-rok" aria-label="Rok">${volby(roky.map(r => [r, r]), P.rok)}</select>` : '';
  const nejdrazsi = [...mes].sort((a, b) => poMesicich[b].utraceno - poMesicich[a].utraceno)[0];
  const pas = kdo ? `<div class="nadpisradek"><h2 class="velky">${esc(kdo)}: ${kc(so.utraceno / n)} měsíčně</h2>${vyberRoku}</div>
    <dl><div><dt>Za rok ${P.rok}</dt><dd>${kc(so.utraceno)}</dd></div><div><dt>Podíl na výdajích</dt><dd>${Math.round(so.utraceno / (s.utraceno || 1) * 100)} %</dd></div><div><dt>Nejdražší měsíc</dt><dd>${MES[+nejdrazsi.slice(5) - 1]}<small>${kc(poMesicich[nejdrazsi].utraceno)}</small></dd></div></dl>
    <p class="podtitul">Počítá se ${mnoz(n, 'úplný měsíc', 'úplné měsíce', 'úplných měsíců')} a jen platby se štítkem ${esc(kdo)}.</p>`
  : `<div class="nadpisradek"><h2 class="velky">${s.zbylo >= 0 ? `V roce ${P.rok} zbývalo měsíčně ${bilance(s.zbylo / n)}` : `V roce ${P.rok} chybělo měsíčně ${bilance(s.zbylo / n)}`}</h2>
    ${vyberRoku}</div>
    <dl><div><dt>Výdaje měsíčně</dt><dd>${kc(s.utraceno / n)}</dd></div><div><dt>Příjmy měsíčně</dt><dd>${kc(s.prijmy / n)}</dd></div><div><dt>Měsíce s mínusem</dt><dd>${minus} z ${n}</dd></div></dl>
    <p class="podtitul">Počítá se ${mnoz(n, 'úplný měsíc', 'úplné měsíce', 'úplných měsíců')}. Převody mezi vlastními účty a spoření se do výdajů nepočítají.</p>`;

  /* graf příjmy a výdaje */
  const max = Math.max(...mes.flatMap(m => [D.mes[m].utraceno, D.mes[m].prijmy]));
  const krok = krokOsy(max), vrch = Math.ceil(max / krok) * krok;
  const graf = `<div class="osa">${osaCary(vrch, krok)}<div class="dvojice">${mes.map(m => { const v = D.mes[m];
    return `<button data-a="mesic-detail" data-v="${m}" data-tip="${esc(`${nazevMesice(m)}\nPříjmy ${kc(v.prijmy)}\nVýdaje ${kc(v.utraceno)}\n${bilanceText(v.zbylo)}`)}" aria-label="${esc(`${nazevMesice(m)}: příjmy ${kc(v.prijmy)}, výdaje ${kc(v.utraceno)}`)}">
      <i class="prijem" style="height:${v.prijmy / vrch * 100}%"></i><i class="vydaj" style="height:${v.utraceno / vrch * 100}%"></i><span>${mesicPopis(m)}</span></button>`; }).join('')}</div></div>
    <ul class="legenda"><li><i style="--c:var(--prijem)"></i>Příjmy</li><li><i style="--c:var(--vydaj)"></i>Výdaje</li></ul>`;

  /* tabulka kategorie × měsíc: čím sytější políčko, tím víc nad obvyklou útratou */
  const kat = Object.keys(so.kat).filter(k => D.kat[k].d === 'v').sort((a, b) => so.kat[b].c - so.kat[a].c);
  const hlava = `<tr><th class="name">Kategorie</th><th>Celý rok</th><th>Měsíčně</th>${mes.map(m => `<th>${MESK[+m.slice(5) - 1]}</th>`).join('')}</tr>`;
  const telo = kat.map(k => {
    const h = mes.map(m => poMesicich[m].kat[k]?.c || 0), mx = Math.max(...h, 1);
    return `<tr><th class="name">${esc(D.kat[k].n)}</th><td><b>${cislo(so.kat[k].c)}</b></td><td>${cislo(so.kat[k].c / n)}</td>${h.map((c, i) => `<td class="tepl"><button data-a="bunka" data-v="${esc(k)}" data-m="${esc(mes[i])}" data-o="${esc(P.vOsoba)}" style="--s:${Math.round(Math.max(0, c) / mx * 62)}%" ${c ? '' : 'disabled'}>${c ? cislo(c) : '·'}</button></td>`).join('')}</tr>`;
  }).join('');
  const radekSouctu = (nazev, f, barevne) => `<tr><th class="name">${nazev}</th><td><b>${cislo(f(so), barevne)}</b></td><td>${cislo(f(so) / n, barevne)}</td>${mes.map(m => `<td>${cislo(f(poMesicich[m]), barevne)}</td>`).join('')}</tr>`;
  const tabulka = `<div class="scroll pevna" tabindex="0"><table><thead>${hlava}</thead><tbody>${telo}</tbody><tfoot>${radekSouctu('Výdaje', x => x.utraceno)}${kdo ? '' : radekSouctu('Příjmy', x => x.prijmy) + radekSouctu('Rozdíl', x => x.zbylo, true)}</tfoot></table></div>`;

  /* žebříčky */
  const zebricek = (skup, f, akce, kolik) => {
    const m = {};
    for (const r of txO) if (r.druh === 'v') { const e = m[f(r)] ??= { c: 0, n: 0, r }; e.c -= r.u; e.n++; }
    const s = Object.entries(m).sort((a, b) => b[1].c - a[1].c).filter(x => x[1].c > 0).slice(0, kolik), mx = s[0]?.[1].c || 1;
    return `<ul class="zebricek">${s.map(([k, e]) => `<li><button data-a="${akce}" data-v="${esc(k)}"><span class="r1"><span class="nazev">${jmenoH(skup === 'klic' ? e.r.jmeno : k)}</span><b class="kolik">${kc(e.c)}</b></span><span class="drah"><i style="width:${e.c / mx * 100}%"></i></span><small>${plateb(e.n)}</small></button></li>`).join('')}</ul>`;
  };
  const prav = pravidelne(), pod = podezrele(), ps = soucet(prav, p => p.castka);
  const nejasne = (so.kat.revolut?.c || 0) + (so.kat.hotovost?.c || 0) + (so.kat.nezarazeno?.c || 0);

  const obsah = `
    ${podleOsob(s, tx, mes)}
    ${kdo ? '' : `<section><h2>Příjmy a výdaje po měsících</h2>${graf}</section>`}
    <section><h2>Kategorie po měsících${kdo ? `: ${esc(kdo)}` : ''}</h2>${tabulka}<p class="tlumene">V korunách. Čím sytější políčko, tím blíž nejdražšímu měsíci dané kategorie. Klepnutím na částku otevřeš platby.</p></section>
    <div class="dva"><section><h2>${kdo ? `Kam šlo nejvíc: ${esc(kdo)}` : 'Komu platíte nejvíc'}</h2>${zebricek('klic', r => r.klic, 'klic-rok', 12)}</section>
    <div><section><h2>Kdo platil</h2>${zebricek('kdo', r => r.kdo, 'kdo-rok', 8)}
      <p class="tlumene">Rozdělené podle karty, kterou se platilo. Převody a trvalé příkazy z účtu nejsou nikomu přiřazené.</p></section>
      ${nejasne > 0 ? `<section><h2>Co není vidět</h2><p>${kc(nejasne)} (${Math.round(nejasne / so.utraceno * 100)} % výdajů) jsou výběry hotovosti, dobití Revolutu a nezařazené platby. U nich výpis neříká, za co se utratilo. K výběru hotovosti můžeš přiřadit výdaje, které si zapíšeš.</p></section>` : ''}</div></div>
    ${pod.length && !kdo ? `<section><h2>K prověření</h2><ul class="proverit">${pod.slice(0, 8).map(p => `<li><button data-a="klic" data-v="${esc(p.klic)}">${ikona('triangle-alert')}<span class="nazev">${esc(p.nadpis)}</span><small>${esc(p.text)} Naposledy ${denText(p.d)}.</small></button></li>`).join('')}</ul></section>` : ''}
    ${kdo ? '' : `<section><h2>Pravidelné platby</h2><p>Zhruba ${kc(ps)} měsíčně, tedy ${kc(ps * 12)} ročně. Vybrané jsou platby, které se opakují skoro každý měsíc v podobné výši.</p>
      <ul class="kategorie sloupcove">${prav.map(p => `<li><button data-a="klic" data-v="${esc(p.klic)}">${znak(D.kat[p.kat])}<span class="r1"><span class="nazev">${jmenoH(p.jmeno)}</span><b class="kolik">${kc(p.castka)}</b></span><span class="r2"><small>${esc(D.kat[p.kat].n)}</small><small class="vpravo">${kc(p.castka * 12)} ročně</small></span></button></li>`).join('')}</ul></section>`}`;
  return [pas, obsah];
}

const cislo = (n, barevne) => { const t = NF0.format(Math.round(n)).replace('-', '−'); return barevne ? bilance(n, t) : t; };

/* Barva patří osobě, ne pořadí: Rodina má vždy první, ostatní podle pořadí štítků */
const barvaOsoby = id => id === 'rodina' ? 'var(--o-rodina)' : `var(--o-${Math.min(4, Object.keys(D.osoby).filter(x => x !== 'rodina').indexOf(id) + 1)})`;

/* ---------- Vyhodnocení podle osob: pro koho × za jaké období × kategorie ---------- */
function podleOsob(s, tx, mes) {
  const os = Object.values(D.osoby), kdy = P.vKdy, n = mes.length, o = P.vOsoba;
  const vsechny = D.mesice.filter(m => m.startsWith(P.rok));
  const popisMes = m => velke(MES[+m.slice(5) - 1]) + (mes.includes(m) ? '' : ' (neúplný)');
  const za = kdy ? D.mes[kdy] : s, txKdy = kdy ? D.mes[kdy].tx : tx, castka = (x, id) => id ? x.os[id] || 0 : x.utraceno;
  const obdobi = kdy ? `${MES[+kdy.slice(5) - 1]} ${P.rok}` : `celý rok ${P.rok}`;

  const vyber = `<div class="nadpisradek"><h2>Podle osob</h2><select id="v-kdy" aria-label="Období">${volby([['', `Celý rok ${P.rok}`], ...vsechny.map(m => [m, popisMes(m)])], kdy)}</select></div>
    <div class="proKoho" role="group" aria-label="Pro koho">${[['', 'Všichni'], ...os.map(x => [x.id, x.n])].map(([id, jm]) => `<button data-a="v-osoba" data-v="${esc(id)}" aria-pressed="${o === id}"><span>${id ? `<i class="bod" style="--c:${barvaOsoby(id)}"></i>` : ''}${esc(jm)}</span><b>${kc(castka(za, id))}</b><small>${id ? Math.round(castka(za, id) / (za.utraceno || 1) * 100) + ' %' : 'výdaje celkem'}</small></button>`).join('')}</div>`;

  /* graf po měsících: všichni = sloupec složený z osob, jedna osoba = jen její výdaje */
  const max = Math.max(...vsechny.map(m => castka(D.mes[m], o)), 1), krok = krokOsy(max), vrch = Math.ceil(max / krok) * krok;
  const vrstvy = o ? [D.osoby[o]] : [...os].reverse();   /* odspodu: Rodina, pak ostatní */
  const graf = `<div class="osa">${osaCary(vrch, krok)}<div class="dvojice">${vsechny.map(m => { const v = D.mes[m];
    return `<button data-a="v-mesic" data-v="${m}" aria-pressed="${kdy === m}" class="${mes.includes(m) ? '' : 'neuplny'}" data-tip="${esc(`${nazevMesice(m)}${mes.includes(m) ? '' : ' (neúplný)'}\n${(o ? [D.osoby[o]] : os).map(x => `${x.n} ${kc(v.os[x.id] || 0)}`).join('\n')}${o ? '' : `\nCelkem ${kc(v.utraceno)}`}`)}" aria-label="${esc(`${nazevMesice(m)}, ${kc(castka(v, o))}`)}">
      <span class="stoh">${vrstvy.map(x => `<i style="height:${Math.max(0, v.os[x.id] || 0) / vrch * 100}%;--c:${barvaOsoby(x.id)}"></i>`).join('')}</span><span class="popisek">${mesicPopis(m)}</span></button>`; }).join('')}</div></div>
    ${o ? '' : `<ul class="legenda">${os.map(x => `<li><i style="--c:${barvaOsoby(x.id)}"></i>${esc(x.n)}</li>`).join('')}</ul>`}
    <p class="tlumene">Klepnutím na měsíc ukážeš jeho kategorie níž, dalším klepnutím zase celý rok.</p>`;

  return `<section>${vyber}<h3>Výdaje po měsících${o ? `: ${esc(D.osoby[o].n)}` : ''}</h3>${graf}
      <h3 id="v-kategorie">Kategorie${o ? ` (${esc(D.osoby[o].n)})` : ''}: ${obdobi}</h3>${o ? kategorieOsoby(o, txKdy, kdy, n) : tabulkaOsob(za, txKdy, kdy)}
      <p class="tlumene">Klepnutím na částku otevřeš platby. Štítek u platby změníš v jejím detailu. Bez ruční změny patří společné kategorie Rodině, osobní tomu, čí kartou se platilo.</p></section>
    ${o ? '' : `<section><h2>Měsíce podle osob</h2>${tabulkaMesicu(s, mes, vsechny)}</section>`}`;
}

/* Kategorie jedné osoby za měsíc (proti jejímu průměru), nebo za rok */
function kategorieOsoby(o, tx, kdy, n) {
  const s = souhrn(tx.filter(r => r.os === o)), pr = prumerOsoby(o);
  const kat = Object.entries(s.kat).filter(([k]) => D.kat[k].d === 'v').sort((a, b) => b[1].c - a[1].c);
  const mx = Math.max(...kat.map(([k, v]) => Math.max(v.c, kdy ? pr[k] || 0 : 0)), 1);
  return !kat.length ? '<p class="tlumene">Žádné výdaje.</p>' : `<ul class="kategorie">${kat.map(([k, v]) => { const c = D.kat[k];
    return `<li><button data-a="bunka" data-v="${esc(k)}" data-m="${esc(kdy)}" data-o="${esc(o)}">${znak(c)}<span class="r1"><span class="nazev">${esc(c.n)}</span><b class="kolik">${kc(v.c)}</b></span>
      <span class="drah"><i style="width:${Math.max(0, v.c / mx * 100)}%;--c:${barva(c.g)}"></i>${kdy && pr[k] > 0 ? `<u style="left:${pr[k] / mx * 100}%"></u>` : ''}</span>
      <span class="r2"><small>${plateb(v.n)}</small><small class="vpravo">${kdy ? pr[k] ? `průměr ${kc(pr[k])}` : '' : `${kc(v.c / n)} měsíčně`}</small></span></button></li>`; }).join('')}</ul>`;
}

/* Tabulka kategorie × osoba za zvolené období. Na telefonu se z řádku stane dlaždice, viz styl.css */
function tabulkaOsob(s, tx, kdy) {
  const os = Object.values(D.osoby), po = Object.fromEntries(os.map(o => [o.id, souhrn(tx.filter(r => r.os === o.id))]));
  const kat = Object.keys(s.kat).filter(k => D.kat[k].d === 'v').sort((a, b) => s.kat[b].c - s.kat[a].c);
  return `<table class="tabOsoby"><thead><tr><th class="name">Kategorie</th>${os.map(o => `<th>${esc(o.n)}</th>`).join('')}<th>Celkem</th></tr></thead>
    <tbody>${kat.map(k => { const nej = Math.max(...os.map(o => po[o.id].kat[k]?.c || 0), s.kat[k].c, 1);
      return `<tr><th class="name">${esc(D.kat[k].n)}</th>${os.map(o => { const v = po[o.id].kat[k]?.c || 0;
        return `<td class="tepl" data-l="${esc(o.n)}"><button data-a="bunka" data-v="${esc(k)}" data-m="${esc(kdy)}" data-o="${esc(o.id)}" aria-label="${esc(`${D.kat[k].n}, ${o.n} ${kc(v)}`)}" style="--s:${Math.round(Math.max(0, v) / nej * 62)}%" ${v ? '' : 'disabled'}>${v ? cislo(v) : '·'}</button></td>`; }).join('')}<td class="celkem"><b>${cislo(s.kat[k].c)}</b></td></tr>`; }).join('')}</tbody>
    <tfoot><tr><th class="name">Výdaje</th>${os.map(o => `<td data-l="${esc(o.n)}"><b>${cislo(po[o.id].utraceno)}</b></td>`).join('')}<td class="celkem"><b>${cislo(s.utraceno)}</b></td></tr></tfoot></table>`;
}

/* Tabulka měsíc × osoba. Neúplný měsíc je vidět, ale do součtů se nepočítá. */
function tabulkaMesicu(s, mes, vsechny) {
  const os = Object.values(D.osoby), n = mes.length, nej = Object.fromEntries(os.map(o => [o.id, Math.max(...vsechny.map(m => D.mes[m].os[o.id] || 0), 1)]));
  /* na telefonu je popisek součtu na vlastním řádku, jinak by se velká čísla nevešla */
  const soucty = (nazev, f) => `<tr class="popisSouctu" aria-hidden="true"><th colspan="${os.length + 2}">${nazev}</th></tr><tr><th class="name"><span>${nazev}</span></th>${os.map(o => `<td><b>${f(s.os[o.id] || 0)}</b></td>`).join('')}<td><b>${f(s.utraceno)}</b></td></tr>`;
  return `<div class="scroll" tabindex="0"><table class="tabMesice"><thead><tr><th class="name">Měsíc</th>${os.map(o => `<th>${esc(o.n)}</th>`).join('')}<th>Celkem</th></tr></thead>
    <tbody>${vsechny.map(m => `<tr class="${mes.includes(m) ? '' : 'neuplny'}"><th class="name">${velke(MESK[+m.slice(5) - 1])}${mes.includes(m) ? '' : '*'}</th>${os.map(o => { const v = D.mes[m].os[o.id] || 0;
      return `<td class="tepl"><button data-a="bunka" data-v="" data-m="${m}" data-o="${esc(o.id)}" aria-label="${esc(`${nazevMesice(m)}, ${o.n} ${kc(v)}`)}" style="--s:${Math.round(Math.max(0, v) / nej[o.id] * 62)}%" ${v ? '' : 'disabled'}>${v ? cislo(v) : '·'}</button></td>`; }).join('')}<td>${cislo(D.mes[m].utraceno)}</td></tr>`).join('')}</tbody>
    <tfoot>${soucty('Celý rok', cislo)}${soucty('Měsíčně', x => cislo(x / n))}${soucty('Podíl', x => Math.round(x / (s.utraceno || 1) * 100) + ' %')}</tfoot></table></div>
    ${vsechny.length > n ? '<p class="tlumene">* Neúplný měsíc, chybí část výpisů. Do celého roku ani do průměru se nepočítá.</p>' : ''}`;
}

/* ---------- 5b. Mandatorní výdaje ----------
   Co je mandatorní, určuje uživatel: celou kategorii, příjemce, nebo jednotlivou platbu. Aplikace jen nabízí, co se opakuje. */
function strankaMand() {
  const x = mandatorni(), n = D.uplne.length, navrhy = navrhyMand(!x.n);
  const pridat = (trida, text) => `<button class="${trida}" data-a="m-vybrat">${ikona('plus')}${text}</button>`;
  if (!x.n) return [`<p class="velky">Mandatorní výdaje</p><p class="podtitul">Nutné platby, které se pořád opakují: bydlení, energie, pojištění, školka… Označ je a uvidíš, kolik stojí v průměru měsíčně a jak se mění.</p>`,
    `<section class="uzky"><h2>Zatím není nic označené</h2><p>Vyber celé kategorie, jednotlivé příjemce, nebo označ platbu přímo v jejím detailu v Pohybech.</p>${pridat('hlavni', 'Vybrat z plateb')}</section>${navrhy}`];
  if (!D.mesice.includes(P.mKdy)) P.mKdy = '';
  const posl3 = D.uplne.slice(-3), p3 = soucet(posl3, m => x.mes[m] || 0) / (posl3.length || 1), zbyva = D.prumer.prijmy - x.prumer;
  const pas = `<div><p class="popis">Mandatorní výdaje, měsíční průměr</p><p class="castka">${kc(x.prumer)}</p></div>
    <dl><div><dt>Podíl na výdajích</dt><dd>${Math.round(x.prumer / (D.prumer.utraceno || 1) * 100)} %</dd></div>
      ${D.prumer.prijmy > 0 ? `<div><dt>Z příjmů po nich zbývá</dt><dd>${bilance(zbyva)}</dd></div>` : ''}
      ${n > 3 ? `<div><dt>Poslední 3 měsíce</dt><dd>${kc(p3)}<small>${Math.abs(p3 - x.prumer) < 0.5 ? 'stejně jako průměr' : `o ${kc(Math.abs(p3 - x.prumer))} ${p3 > x.prumer ? 'víc' : 'míň'} než průměr`}</small></dd></div>` : ''}</dl>
    <p class="podtitul">${n ? `Průměr je z ${mnoz(n, 'úplného měsíce', 'úplných měsíců', 'úplných měsíců')}, stejně jako v Nastavení.` : 'Průměr se spočítá, až budou nahrané výpisy ze všech účtů aspoň za jeden celý měsíc.'}</p>`;
  const zmeny = mandZmeny(x);
  return [pas, `<section><h2>Vývoj v čase</h2>${grafMand(x)}</section>
    <div class="dva"><section><div class="nadpisradek"><h2>Z čeho se skládají</h2><select id="m-kdy" aria-label="Období">${volby([['', 'Měsíční průměr'], ...[...D.mesice].reverse().map(m => [m, nazevMesice(m) + (D.uplne.includes(m) ? '' : ' (neúplný)')])], P.mKdy)}</select></div>
      ${seznamMand(x)}${pridat('vedlejsi siroke', 'Přidat nebo odebrat výdaje')}</section>
    <div>${zmeny.length ? `<section><h2>Co se změnilo</h2><ul class="postrehy">${zmeny.slice(0, 6).map(radekZmeny).join('')}</ul></section>` : ''}${navrhy}</div></div>
    <section><h2>Po měsících</h2>${tabulkaMand(x)}</section>`];
}

/* graf: posledních 13 měsíců, ať jde porovnat stejný měsíc před rokem */
function grafMand(x) {
  const mes = D.mesice.slice(-13), sk = Object.keys(SKUPINY).filter(g => mes.some(m => (x.g[m]?.[g] || 0) > 0));
  const max = Math.max(...mes.map(m => x.mes[m] || 0), x.prumer, 1), krok = [100, 200, 500].find(k => max / k <= 5) || krokOsy(max), vrch = Math.ceil(max / krok) * krok;
  return `<div class="osa">${osaCary(vrch, krok)}<div class="dvojice">${mes.map(m => { const c = x.mes[m] || 0, u = D.uplne.includes(m), vydaje = D.mes[m].utraceno;
    return `<button data-a="m-mesic" data-v="${m}" aria-pressed="${P.mKdy === m}" class="${u ? '' : 'neuplny'}" data-tip="${esc(`${nazevMesice(m)}${u ? '' : ' (neúplný)'}\nMandatorní ${kc(c)}${sk.length > 1 ? sk.map(g => x.g[m]?.[g] > 0 ? `\n${SKUPINY[g]} ${kc(x.g[m][g])}` : '').join('') : ''}${vydaje > 0 ? `\n${Math.round(c / vydaje * 100)} % všech výdajů` : ''}`)}" aria-label="${esc(`${nazevMesice(m)}, mandatorní výdaje ${kc(c)}`)}">
      <span class="stoh">${sk.map(g => `<i style="height:${Math.max(0, x.g[m]?.[g] || 0) / vrch * 100}%;--c:${barva(g)}"></i>`).join('')}</span><span class="popisek">${mesicPopis(m)}</span></button>`; }).join('')}</div>
    ${D.uplne.length ? `<div class="cary prumerna"><em style="bottom:${x.prumer / vrch * 100}%"></em></div>` : ''}</div>
    ${sk.length > 1 ? `<ul class="legenda">${sk.map(g => `<li><i style="--c:${barva(g)}"></i>${SKUPINY[g]}</li>`).join('')}</ul>` : ''}
    <p class="tlumene">Přerušovaná čára je měsíční průměr ${kc(x.prumer)}. Klepnutím na měsíc ho porovnáš s průměrem.${mes.some(m => !D.uplne.includes(m)) ? ' Světlejší sloupec je neúplný měsíc, do průměru se nepočítá.' : ''}</p>`;
}

/* kategorie a pod nimi příjemci: průměr, nebo zvolený měsíc proti průměru */
function seznamMand(x) {
  const m = P.mKdy, hod = e => m ? e.mes[m] || 0 : e.prumer, kat = Object.values(x.kat).sort((a, b) => hod(b) - hod(a) || b.prumer - a.prumer), mx = Math.max(...kat.map(k => Math.max(hod(k), k.prumer)), 1);
  const proti = e => !m || !D.uplne.includes(m) ? '' : Math.abs(e.prumer - hod(e)) < 0.5 ? 'jako průměr' : `průměr ${kc(e.prumer)}`;
  const prijemce = p => `<li><button data-a="m-bunka" data-v="${esc(p.kat)}" data-k="${esc(p.klic)}" data-m="${m}"><span class="r1"><span class="nazev">${jmenoH(p.jmeno)}</span><span class="kolik">${kc(hod(p))}</span></span>
    <small>${m ? proti(p) : `naposledy ${denText(p.posl.d)}: ${p.posl.u > 0 ? 'vráceno ' : ''}${kc(Math.abs(p.posl.u))}`}</small></button></li>`;
  const celkem = m && D.uplne.includes(m) ? `<p class="souhrn"><span><b>${kc(hod(x))}</b>, proti průměru</span>${bilance(x.prumer - hod(x))}</p>` : m ? `<p class="souhrn"><b>${kc(hod(x))}</b> zatím, měsíc není úplný</p>` : '';
  return `${celkem}<ul class="kategorie">${kat.map(k => { const c = D.kat[k.id], prij = Object.values(k.prij).sort((a, b) => hod(b) - hod(a) || b.prumer - a.prumer), jeden = prij.length === 1 && prij[0];
    const pod = `<ul class="mandPrij">${prij.map(prijemce).join('')}</ul>`;
    return `<li><button data-a="m-bunka" data-v="${esc(k.id)}" data-m="${m}">${znak(c)}<span class="r1"><span class="nazev">${esc(c.n)}</span><b class="kolik">${kc(hod(k))}</b></span>
      <span class="drah"><i style="width:${Math.max(0, hod(k) / mx * 100)}%;--c:${barva(c.g)}"></i>${m && k.prumer > 0 ? `<u style="left:${k.prumer / mx * 100}%"></u>` : ''}</span>
      <span class="r2"><small>${jeden ? jmenoH(jeden.jmeno) : mnoz(prij.length, 'příjemce', 'příjemci', 'příjemců')}</small><small class="vpravo">${m ? proti(k) : `${Math.round(k.prumer / (x.prumer || 1) * 100)} % mandatorních`}</small></span></button>
      ${jeden ? '' : prij.length > 6 ? `<details><summary>Zobrazit příjemce</summary>${pod}</details>` : pod}</li>`; }).join('')}</ul>`;
}

function radekZmeny({ druh, p, ted, driv, od }) {
  const posl = velke(MES[+D.uplne.at(-1).slice(5) - 1]);
  const text = druh === 'chybi' ? `${p.jmeno}: ${posl.toLowerCase()} je bez platby, jindy kolem ${kc(driv)}` : druh === 'nova' ? `${p.jmeno}: nově od ${MES2[+od.slice(5) - 1]}, ${kc(ted)} měsíčně` : `${p.jmeno}: poslední 3 měsíce ${kc(ted)}, předtím ${kc(driv)}`;
  return `<li><button data-a="m-bunka" data-v="${esc(p.kat)}" data-k="${esc(p.klic)}">${ikona({ chybi: 'triangle-alert', nova: 'plus', vic: 'trending-up', min: 'trending-down' }[druh])}<span>${esc(text)}</span></button></li>`;
}
const MES2 = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];

/* tabulka kategorie × měsíc, od nejnovějšího */
function tabulkaMand(x) {
  const mes = [...D.mesice].reverse(), kat = Object.values(x.kat).sort((a, b) => b.prumer - a.prumer), u = m => D.uplne.includes(m);
  const rok = m => mes.some(q => q.slice(0, 4) !== mes[0].slice(0, 4)) ? ` ${m.slice(2, 4)}` : '';
  const radek = (nazev, prvni, f) => `<tr><th class="name">${nazev}</th><td><b>${prvni}</b></td>${mes.map(m => `<td>${f(m)}</td>`).join('')}</tr>`;
  return `<div class="scroll pevna" tabindex="0"><table><thead><tr><th class="name">Kategorie</th><th>Průměr</th>${mes.map(m => `<th>${MESK[+m.slice(5) - 1]}${rok(m)}${u(m) ? '' : '*'}</th>`).join('')}</tr></thead>
    <tbody>${kat.map(k => { const mx = Math.max(...mes.map(m => k.mes[m] || 0), 1);
      return `<tr><th class="name">${esc(D.kat[k.id].n)}</th><td><b>${cislo(k.prumer)}</b></td>${mes.map(m => { const c = k.mes[m] || 0; return `<td class="tepl"><button data-a="m-bunka" data-v="${esc(k.id)}" data-m="${m}" aria-label="${esc(`${D.kat[k.id].n}, ${nazevMesice(m)} ${kc(c)}`)}" style="--s:${Math.round(Math.max(0, c) / mx * 62)}%" ${c ? '' : 'disabled'}>${c ? cislo(c) : '·'}</button></td>`; }).join('')}</tr>`; }).join('')}</tbody>
    <tfoot>${radek('Mandatorní', cislo(x.prumer), m => `<b>${cislo(x.mes[m] || 0)}</b>`)}${radek('Podíl na výdajích', `${Math.round(x.prumer / (D.prumer.utraceno || 1) * 100)} %`, m => D.mes[m].utraceno > 0 ? `${Math.round((x.mes[m] || 0) / D.mes[m].utraceno * 100)} %` : '·')}</tfoot></table></div>
    <p class="tlumene">V korunách. Klepnutím na částku otevřeš platby.${mes.every(u) ? '' : ' * Neúplný měsíc, do průměru se nepočítá.'}</p>`;
}

/* Platby, které se opakují a zatím o nich uživatel nerozhodl. Samy se nepřidají nikdy. */
function navrhyMand(prvni) {
  const n = pravidelne().filter(p => !p.mand && !p.odmitnuto), kolik = prvni ? 8 : 5;
  return !n.length ? '' : `<section class="${prvni ? 'uzky' : ''}"><h2>Opakuje se každý měsíc</h2><p class="tlumene">Skoro každý měsíc podobná částka. Přidej ty, které jsou pro vás nutné.</p>
    <ul class="kategorie">${n.slice(0, kolik).map(p => `<li><button data-a="klic" data-v="${esc(p.klic)}">${znak(D.kat[p.kat])}<span class="r1"><span class="nazev">${jmenoH(p.jmeno)}</span><b class="kolik">${kc(p.castka)}</b></span><span class="r2"><small>${esc([D.kat[p.kat].n, p.zprava !== p.jmeno && p.zprava.slice(0, 40)].filter(Boolean).join(' · '))}</small></span></button>
      <div class="dvojtlacitko"><button class="vedlejsi" data-a="m-pridat" data-v="${esc(p.pod)}" data-n="${esc(p.jmeno)}">${ikona('plus')}Přidat</button><button class="vedlejsi" data-a="m-odmitnout" data-v="${esc(p.pod)}" data-n="${esc(p.jmeno)}">Nepatří sem</button></div></li>`).join('')}</ul>
    ${n.length > kolik ? `<p class="tlumene">${n.length - kolik > 4 ? 'Dalších' : 'Další'} ${mnoz(n.length - kolik, 'návrh se ukáže', 'návrhy se ukážou', 'návrhů se ukáže')}, až rozhodneš o těchhle.</p>` : ''}</section>`;
}

/* --- označení --- */
const stavMand = tx => { const a = tx.filter(r => r.mand).length; return !a ? false : a === tx.length || 'mixed'; };
/* zruší jen údaj o mandatorním výdaji, zbytek pravidla nechá */
const bezMand = (dok, k) => Object.entries(S[dok][k]).some(([f, v]) => f !== 'm' && v !== null) ? { m: null } : null;

function zapisMand(zmeny) {
  const vratit = {};
  for (const [dok, cast] of Object.entries(zmeny)) if (Object.keys(cast).length) vratit[dok] = Object.fromEntries(Object.keys(cast).map(k => [k, puvodni(dok, k)]));
  for (const dok in vratit) if (!uloz(dok, zmeny[dok])) return null;
  return vratit;
}
const vratMand = z => { for (const dok in z) uloz(dok, z[dok]); };

/* 'příjemce__část' na dvě poloviny; dvě podtržítka může mít i sám název příjemce, proto podle známých příjemců */
function rozlozKlic(k) {
  for (let i = k.length; i > 0; i = k.lastIndexOf('__', i - 1)) if (D.klice[k.slice(0, i)]) return [k.slice(0, i), k.slice(i + 2)];
  const i = k.indexOf('__');
  return i < 0 ? [k, ''] : [k.slice(0, i), k.slice(i + 2)];
}

/* pod = klíč příjemce, nebo jen část jeho plateb (stejná částka). natvrdo = zapsat, i když to už platí samo */
function oznacMand(pod, ano, natvrdo) {
  const [klic, cast] = rozlozKlic(pod), pravidla = {}, zmeny = {};
  const platby = (D.klice[klic] || []).filter(r => !cast || CASTI[cast[0]](r.t) === cast.slice(2));
  /* přesnější nastavení téhož by to nové přebilo */
  for (const k in S.pravidla) if (S.pravidla[k].m && k !== pod && !cast && rozlozKlic(k)[0] === klic) pravidla[k] = bezMand('pravidla', k);
  for (const r of platby) if (S.zmeny[r.id]?.m) zmeny[r.id] = bezMand('zmeny', r.id);
  const samo = platby.every(r => jeMand(D.kat[r.kat], cast && S.pravidla[klic]?.m) === (ano && r.druh === 'v'));
  if (!samo || natvrdo) pravidla[pod] = { m: ano ? 'a' : 'n' };
  else if (S.pravidla[pod]?.m) pravidla[pod] = bezMand('pravidla', pod);
  return zapisMand({ pravidla, zmeny });
}

/* celá kategorie: zruší i výjimky u příjemců, kteří do ní patří všemi platbami */
function oznacMandKat(kat, ano) {
  const pravidla = {}, zmeny = {}, kategorie = ano ? { [kat]: { m: 'a' } } : S.kategorie[kat]?.m ? { [kat]: bezMand('kategorie', kat) } : {};
  const jinde = new Set(D.tx.filter(r => r.druh === 'v' && r.kat !== kat).map(r => r.klic));
  for (const klic of new Set(D.tx.filter(r => r.kat === kat).map(r => r.klic))) {
    if (jinde.has(klic)) continue;
    for (const k in S.pravidla) if (S.pravidla[k].m && rozlozKlic(k)[0] === klic) pravidla[k] = bezMand('pravidla', k);
    for (const r of D.klice[klic]) if (S.zmeny[r.id]?.m) zmeny[r.id] = bezMand('zmeny', r.id);
  }
  return zapisMand({ kategorie, pravidla, zmeny });
}

/* --- okno s výběrem: kategorie a pod nimi příjemci --- */
function otevriVyberMand() {
  P.detail = { druh: 'mand', hledej: '', otevrene: [], hotovo: null };
  okno.innerHTML = `<div class="hlavicka"><div><p>Co je mandatorní</p><small>Zaškrtni celou kategorii, nebo ji rozbal a vyber příjemce. Ukládá se hned a platí i pro další výpisy.</small></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><input id="m-hledej" class="siroke" type="search" placeholder="Hledat příjemce nebo kategorii" autocomplete="off" aria-label="Hledat příjemce nebo kategorii"><div id="m-seznam"></div></div><div class="pata lista" id="m-pata"></div>`;
  kresliVyberMand();
  if (!okno.open) okno.showModal();
  oknoNahoru();
}

function kresliVyberMand() {
  const p = P.detail, h = norm(p.hledej).split(' ').filter(Boolean), x = mandatorni(), n = D.uplne.length || 1, uplne = new Set(D.uplne), sk = {};
  for (const r of D.tx) if (r.druh === 'v') ((sk[r.kat] ??= {})[r.klic] ??= []).push(r);
  const prumer = tx => soucet(tx, r => uplne.has(r.m) ? -r.u : 0) / n, sedi = t => h.every(y => t.includes(y));
  const mel = document.activeElement?.closest?.('#m-seznam') ? { ...document.activeElement.dataset } : null;
  const kat = Object.entries(sk).map(([id, pr]) => ({ id, tx: Object.values(pr).flat(), pr: Object.entries(pr).map(([klic, tx]) => ({ klic, tx, c: prumer(tx) })).sort((a, b) => b.c - a.c || b.tx.length - a.tx.length) }))
    .map(k => ({ ...k, c: prumer(k.tx), cela: sedi(norm(D.kat[k.id].n)) })).sort((a, b) => b.c - a.c);
  const radekP = ({ klic, tx, c }) => { const stav = stavMand(tx), pl = pocetPlateb(tx);
    return `<li><button role="checkbox" aria-checked="${stav}" data-a="m-prijemce" data-v="${esc(klic)}">${ctverec(stav)}<span class="r1"><span class="nazev">${jmenoH(tx[0].jmeno)}</span><span class="kolik">${kc(c)}</span></span>
      <span class="r2"><small>${stav === 'mixed' ? `${pocetPlateb(tx.filter(r => r.mand))} z ${plateb(pl)}` : plateb(pl)}, naposledy ${denText(tx[0].d)}</small></span></button><button class="ikonove" data-a="klic" data-v="${esc(klic)}" aria-label="Otevřít platby: ${esc(tx[0].jmeno)}">${ikona('list')}</button></li>`; };
  $('#m-seznam').innerHTML = kat.map(k => {
    const prij = !h.length || k.cela ? k.pr : k.pr.filter(q => sedi(norm(q.tx[0].jmeno + ' ' + (q.tx[0].t.x || '')))), stav = stavMand(k.tx), otevr = h.length && !k.cela || p.otevrene.includes(k.id);
    if (!prij.length) return '';
    return `<section class="mandKat"><div class="mandHlava"><button role="checkbox" aria-checked="${stav}" data-a="m-kategorie" data-v="${esc(k.id)}">${ctverec(stav)}<span class="r1"><span class="nazev">${esc(D.kat[k.id].n)}</span><b class="kolik">${kc(k.c)}</b></span><span class="r2"><small>celá kategorie, ${mnoz(k.pr.length, 'příjemce', 'příjemci', 'příjemců')}</small></span></button>
      <button class="ikonove rozbal" data-a="m-rozbal" data-v="${esc(k.id)}" aria-expanded="${!!otevr}" aria-label="Příjemci: ${esc(D.kat[k.id].n)}">${ikona('chevron-right')}</button></div>${otevr ? `<ul>${prij.map(radekP).join('')}</ul>` : ''}</section>`;
  }).join('') || '<p class="tlumene">Nic takového v platbách není.</p>';
  $('#m-pata').innerHTML = `<p class="vybrano" role="status"><b>Mandatorní: ${kc(x.prumer)} měsíčně</b></p>${p.hotovo ? `<button class="vedlejsi" data-a="m-zpet">${ikona('undo-2')}Vrátit změnu</button>` : ''}<button class="hlavni" data-a="zavri">Hotovo</button>`;
  if (mel?.a) [...okno.querySelectorAll(`[data-a="${mel.a}"]`)].find(b => b.dataset.v === mel.v)?.focus({ preventScroll: true });
}

/* ---------- 6. Nastavení ---------- */
let vysledkyNahrani = [], noveKarty = [], souhrnNahrani = '';
const volbyKarty = w => `<option value="">Bez jména</option>${volby(Object.values(D.osoby).map(o => [o.id, o.n]), osobaKarty(w))}`;

/* Řádek pro každý zdroj: girokonto a kreditní karta každé osoby */
function radkyZdroju() {
  const vyber = (popis, stavText, chybi) => `<li><span><b>${esc(popis)}</b><small class="${chybi ? 'chybi' : ''}">${esc(stavText)}</small></span>
    <label class="vedlejsi soubor">${ikona('upload')}Nahrát PDF<input class="soubory" type="file" accept="application/pdf,.pdf" multiple aria-label="Nahrát výpis: ${esc(popis)}"></label></li>`;
  const z = zdroje(Date.now()), out = [];
  for (const x of z) {
    const text = `máš do ${denText(x.do)}, ${x.chybi ? `chybí výpis do ${denText(x.dalsi)}` : `další bude po ${denText(x.dalsi)}`}`;
    if (x.typ === 'karta') for (const o of x.osoby.length ? x.osoby : ['']) out.push(vyber(`Kreditní karta ${o}`.trim(), text, x.chybi));
    else out.push(vyber('Girokonto', text, x.chybi));
  }
  if (!z.length) out.push(vyber('Girokonto', 'zatím nic'), vyber('Kreditní karta', 'zatím nic'));
  const spolecna = z.find(x => x.osoby.length > 1);
  return `<ul class="radky zdroje">${out.join('')}</ul>${spolecna ? `<p class="tlumene">Karty ${esc(spolecna.osoby.join(' a '))} patří k jednomu účtu a banka je dává do stejného výpisu. Stačí nahrát jeden, druhý aplikace pozná a nezapočítá podruhé.</p>` : ''}`;
}

const nahravani = () => `<div class="nahravani">${radkyZdroju()}
  ${souhrnNahrani ? `<div class="vysledek" role="status">${souhrnNahrani}</div>` : ''}
  ${noveKarty.length ? `<div class="vysledek"><b>Nová karta na výpisu. Čí je?</b><ul class="radky">${noveKarty.map(w => `<li><label for="nk-${esc(w)}">•••• ${esc(w)}</label><select id="nk-${esc(w)}" data-karta="${esc(w)}">${volbyKarty(w)}</select></li>`).join('')}</ul></div>` : ''}
  <ul class="vysledky">${vysledkyNahrani.map(v => `<li class="${v.druh}">${ikona({ ok: 'check', stejny: 'file-text', chyba: 'triangle-alert' }[v.druh])}<span>${esc(v.text)}</span></li>`).join('')}</ul></div>`;
const prekresliNahravani = () => { for (const el of document.querySelectorAll('.nahravani')) el.outerHTML = nahravani(); };

function otevriNahravani() {
  P.detail = { druh: 'nahrat' };
  vysledkyNahrani = []; noveKarty = []; souhrnNahrani = '';
  okno.innerHTML = `<div class="hlavicka"><div><p>Nahrát výpis</p></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><p>Vyber PDF výpis z George, klidně víc najednou. Účet i kartu aplikace pozná sama a tvoje dřívější zařazení použije i na nové platby.</p>${nahravani()}</div>`;
  if (!okno.open) okno.showModal();
}

function nastaveni() {
  const pas = `<h2 class="velky">Nastavení</h2><p class="podtitul">Výpisy, štítky, karty, kategorie s limity a zapamatovaná pravidla.</p>`;
  const vyp = [...(D.vypisy || [])].reverse();
  const osoby = Object.values(D.osoby);
  const karty = [...new Set((D.platby || []).map(r => r.t.w).filter(Boolean))].map(w => { const r = D.platby.filter(x => x.t.w === w); return { w, n: r.length, od: r.at(-1).d, do: r[0].d, typ: r[0].typ }; });
  const prav = Object.entries(S.pravidla).filter(([, p]) => p && ((p.c && D.kat[p.c]) || p.o || p.n || p.m || p.p)).map(([k, p]) => [k, p, D.klice[rozlozKlic(k)[0]]?.[0]]).sort((a, b) => (a[2]?.jmeno || a[0]).localeCompare(b[2]?.jmeno || b[0], 'cs'));
  const obsah = `<div class="dva"><div>
    <section><h2>Výpisy</h2>${nahravani()}
      ${vyp.length ? `<details><summary>${mnoz(vyp.length, 'nahraný výpis', 'nahrané výpisy', 'nahraných výpisů')}</summary><ul class="radky">${vyp.map(v => `<li><span><b>${v.typ === 'karta' ? 'Kreditní karta' : 'Běžný účet'}</b><small>${denText(v.od)} až ${denText(v.do)} · ${mnoz(v.tx.length, 'pohyb', 'pohyby', 'pohybů')} · ${v.sedi ? 'zůstatek sedí' : 'zůstatek nesedí'}</small></span><button class="ikonove" data-a="smaz-vypis" data-v="${esc(v.id)}" aria-label="Smazat výpis">${ikona('trash-2')}</button></li>`).join('')}</ul></details>` : ''}
      <button class="vedlejsi" data-a="csv">${ikona('download')}Stáhnout vše do CSV (Excel)</button></section>
    <section><h2>Štítky pro koho</h2><p class="tlumene">Komu nebo čemu výdaj patří. Každá platba má jeden štítek.</p>
      <ul class="radky">${osoby.map(o => `<li>${ikona(o.id === 'rodina' ? 'users' : 'user')}<label for="os-${esc(o.id)}"><b>${esc(o.n)}</b><small>průměr ${kc(soucet(Object.values(prumerOsoby(o.id)), x => x))} měsíčně</small></label>${o.id in OSOBY ? '' : `<input id="os-${esc(o.id)}" data-osoba="${esc(o.id)}" value="${esc(o.n)}" maxlength="20"><button class="ikonove" data-a="smaz-osobu" data-v="${esc(o.id)}" aria-label="Smazat štítek ${esc(o.n)}">${ikona('trash-2')}</button>`}</li>`).join('')}
      <li><label for="nova-osoba"><b>Další štítek</b></label><input id="nova-osoba" maxlength="20" placeholder="Třeba Děti"><button class="ikonove" data-a="pridej-osobu" aria-label="Přidat štítek">${ikona('plus')}</button></li></ul></section>
    <section><h2>Karty</h2><p class="tlumene">Čí je která karta. Osobní výdaje pak dostanou správný štítek samy.</p>
      <ul class="radky">${karty.map(k => `<li><label for="karta-${esc(k.w)}"><b>•••• ${esc(k.w)}</b><small>${k.typ === 'karta' ? 'kreditní' : 'debetní'} · ${plateb(k.n)} · ${denText(k.od)} až ${denText(k.do)}</small></label><select id="karta-${esc(k.w)}" data-karta="${esc(k.w)}">${volbyKarty(k.w)}</select></li>`).join('')}</ul></section>
    <section><h2>Tvoje pravidla</h2><p class="tlumene">${prav.length ? `${mnoz(prav.length, 'pravidlo má', 'pravidla mají', 'pravidel má')} přednost před automatickým zařazením.` : 'Vzniknou, když platbu zařadíš do kategorie pro celého příjemce.'}</p>
      ${prav.length ? `<details><summary>Zobrazit pravidla</summary><ul class="radky">${prav.map(([k, p, r]) => `<li><span><b>${esc(p.n || r?.jmeno || rozlozKlic(k)[0].slice(2))}</b><small>${esc([D.kat[p.c]?.n, (D.osoby[p.o] || p.o === 'karta') && 'pro: ' + jmenoOsoby(p.o), { a: 'mandatorní', n: 'není mandatorní' }[p.m], p.p && (p.n ? 'poznámka: ' + p.p : 'poznámka k účtu'), k.includes('__') ? popisCasti(k.split('__')[1][0], k.split('__')[1].slice(2)) : plateb(D.klice[k]?.length || 0)].filter(Boolean).join(' · '))}</small></span><button class="ikonove" data-a="smaz-pravidlo" data-v="${esc(k)}" aria-label="Smazat pravidlo">${ikona('trash-2')}</button></li>`).join('')}</ul></details>` : ''}</section>
    </div><div><section><h2>Kategorie a měsíční limity</h2><p class="tlumene">Limit je nepovinný. Přehled pak ukáže, kolik do něj zbývá.</p>
      ${Object.entries(SKUPINY).map(([g, n]) => `<h3>${n}</h3><ul class="radky limity">${Object.values(D.kat).filter(k => k.d === 'v' && k.g === g && k.id !== 'nezarazeno').map(k => `<li>${znak(k)}<label for="lim-${esc(k.id)}"><b>${esc(k.n)}</b><small>průměr ${kc(D.prumer.kat?.[k.id] || 0)} · ${k.os === 'karta' ? 'podle karty' : esc((D.osoby[k.os] || D.osoby.rodina).n)}</small></label>
        <input id="lim-${esc(k.id)}" data-lim="${esc(k.id)}" inputmode="numeric" value="${esc(k.lim || '')}" placeholder="limit Kč" size="8">
        <button class="ikonove" data-a="uprav-kat" data-v="${esc(k.id)}" aria-label="Upravit ${esc(k.n)}">${ikona('pencil')}</button></li>`).join('')}</ul>`).join('')}
      ${Object.values(D.kat).some(zvlast) ? `<h3>Mimo rodinnou útratu</h3><ul class="radky">${Object.values(D.kat).filter(zvlast).map(k => `<li>${znak(k)}<span><b>${esc(k.n)}</b><small>${plateb(D.tx.filter(r => r.kat === k.id).length)} · ${k.os === 'karta' ? 'podle karty' : esc((D.osoby[k.os] || D.osoby.rodina).n)}</small></span><button class="ikonove" data-a="uprav-kat" data-v="${esc(k.id)}" aria-label="Upravit ${esc(k.n)}">${ikona('pencil')}</button></li>`).join('')}</ul>` : ''}
      <button class="vedlejsi" data-a="uprav-kat" data-v="">${ikona('plus')}Přidat kategorii</button></section></div></div>`;
  return [pas, obsah];
}

/* Knihovna na čtení PDF se stáhne až ve chvíli, kdy je potřeba. Otisky hlídají, že ji nikdo nepodvrhl: jiný soubor prohlížeč nespustí. */
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let pdfjs;
const skript = (soubor, otisk) => new Promise((ok, ne) => { const s = document.createElement('script'); s.crossOrigin = 'anonymous'; s.integrity = 'sha512-' + otisk; s.src = PDFJS + soubor; s.onload = ok; s.onerror = () => ne(new Error('Nepodařilo se stáhnout knihovnu na čtení PDF.')); document.head.append(s); });
const nactiPdfjs = () => pdfjs ??= (async () => { await skript('pdf.min.js', 'q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ=='); await skript('pdf.worker.min.js', 'BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw=='); return window.pdfjsLib || window['pdfjs-dist/build/pdf']; })().catch(e => { pdfjs = null; throw e; });

async function nahraj(soubory) {
  if (!db || !nastaveniNactena) { hlaska('Databáze není dostupná, výpisy teď nejde uložit.'); return; }
  if (!okno.open && P.zalozka !== 'nastaveni') otevriNahravani();   /* ať výsledek nezmizí, když se stránka překreslí */
  vysledkyNahrani = []; noveKarty = []; souhrnNahrani = `Čtu ${mnoz(soubory.length, 'soubor', 'soubory', 'souborů')}…`;
  prekresliNahravani();
  const pis = (druh, text) => { vysledkyNahrani.push({ druh, text }); prekresliNahravani(); };
  const nove = [], znameKarty = new Set(D.tx.map(r => r.t.w));
  for (const f of soubory) {
    try {
      const v = await Vypis.precti(await nactiPdfjs(), new Uint8Array(await f.arrayBuffer()));
      const popis = `${v.typ === 'karta' ? 'Kreditní karta' : 'Girokonto'} ${denText(v.od)} až ${denText(v.do)}`, p = porovnejVypis(v);
      if (p.stav === 'mas') { pis('stejny', `${popis}: tyhle platby už máš nahrané, nic se nepočítá dvakrát (${f.name}).`); continue; }
      if (p.stav === 'prekryv') { pis('chyba', `${popis}: překrývá se s výpisem ${denText(p.stare[0].od)} až ${denText(p.stare[0].do)}. Některé platby by se počítaly dvakrát, proto se neuložil.`); continue; }
      await db.doc('vypisy/' + v.id).set(v);
      if (p.stav === 'nahradi') {
        const cast = prenesZmeny(p.stare, v);
        if (Object.keys(cast).length) uloz('zmeny', cast);
        for (const x of p.stare) if (x.id !== v.id) { await db.doc('vypisy/' + x.id).delete(); delete S.vypisy[x.id]; }
      }
      S.vypisy[v.id] = v; nove.push(v.id); obnov();
      pis(v.sedi ? 'ok' : 'chyba', `${popis}: ${mnoz(v.tx.length, 'pohyb', 'pohyby', 'pohybů')}, ${v.sedi ? 'zůstatek sedí.' : 'ale součet nesedí na konečný zůstatek. Zkontroluj ho prosím ručně.'}`);
    } catch (e) {
      pis('chyba', `${f.name}: ${{ PasswordException: 'PDF je zamčené heslem, ulož ho bez hesla.', InvalidPDFException: 'soubor není platné PDF.' }[e?.name] || (e && e.code ? 'nejde uložit, chybí oprávnění nebo připojení.' : (e && e.message) || 'nepovedlo se přečíst.')}`);
    }
  }
  if (nove.length) sparuj(pis);
  const tx = D.platby.filter(r => nove.includes(r.vypis)), ceka = tx.filter(r => r.kat === 'nezarazeno').length, podlePravidel = tx.filter(r => r.duvod === 'pravidlo' || r.duvod === 'rucne').length;
  noveKarty = [...new Set(tx.map(r => r.t.w).filter(w => w && !znameKarty.has(w) && !osobaKarty(w)))];
  souhrnNahrani = tx.length ? `<b>${mnoz(tx.length, 'nová platba', 'nové platby', 'nových plateb')}</b><p>${podlePravidel} zařazeno podle tvých pravidel, ${tx.length - ceka - podlePravidel} poznáno automaticky, ${ceka} čeká na zařazení.</p>${ceka ? '<button class="hlavni" data-a="zaradit">Zařadit</button>' : ''}` : '<b>Žádné nové platby</b>';
  kresli(); prekresliNahravani();
}

/* Ruční platby se po nahrání výpisu spojí s těmi z banky a předají jim kategorii, osobu a název */
function sparuj(pis) {
  const pary = najdiPary(D.platby.filter(r => r.rucni && !r.hotove).map(r => ({ id: r.id, d: r.d, a: r.a, n: r.jmeno })));
  if (!pary.length) return;
  const cast = {};
  for (const { r, x } of pary) {
    const m = D.podleId[r.id], ma = S.zmeny[x.id] || {};
    cast[x.id] = { ...(m.kat !== 'nezarazeno' && !ma.c ? { c: m.kat } : {}), ...(ma.o ? {} : { o: m.os }), ...(!ma.n && (x.klic.startsWith('u_') || x.klic.startsWith('t_')) ? { n: m.jmeno } : {}), ...(S.zmeny[r.id]?.m && !ma.m ? { m: S.zmeny[r.id].m } : {}), ...(S.zmeny[r.id]?.cast && !ma.cast ? { cast: S.zmeny[r.id].cast } : {}) };
    pis('ok', `Spárováno: ${m.jmeno} ${kc(Math.abs(r.a), 2)} (${denText(r.d)}) je ve výpisu jako ${x.jmeno} ${kc(Math.abs(x.a), 2)}. Počítá se jednou.`);
  }
  uloz('zmeny', cast);
  for (const { r, x } of pary) ulozRucni(r.id, { ...S.rucni[r.id], sp: x.id });
}

async function stahniCsv() {
  const b = s => `"${String(s ?? '').replace(/"/g, '""').replace(/^([=+@-])/, "'$1")}"`;
  const cisl = n => String(n).replace('.', ',');
  const radky = [['Datum', 'Zaúčtováno', 'Částka', 'Kategorie', 'Skupina', 'Druh', 'Název', 'Místo', 'Zpráva', 'Pro koho', 'Kdo platil', 'Účet', 'Mandatorní', 'Počítá se', 'Z výběru hotovosti', 'Poznámka'].join(';'),
    ...D.tx.map(r => [r.d, r.t.p, cisl(r.a), b(D.kat[r.kat].n), b(SKUPINY[r.g] || ''), zvlast(D.kat[r.kat]) ? 'mimo rozpočet' : { v: 'výdaj', p: 'příjem', x: 'přesun' }[r.druh], b(r.jmeno), b(r.t.l), b(r.t.x), b(maStitek(r) ? D.osoby[r.os].n : ''), b(r.kdo), { karta: 'kreditní karta', ucet: 'běžný účet', rucni: 'přidáno ručně' }[r.typ], r.mand ? 'ano' : '', cisl(r.u), D.podleId[r.zVyberu]?.d || '', b(r.pozn)].join(';'))];
  if (!stazeni) { hlaska('Stahování v tomhle zobrazení nefunguje. Otevři stránku v prohlížeči na claude.ai.'); return; }
  try { await stazeni.save({ filename: 'rozpocet.csv', data: '\ufeff' + radky.join('\r\n') }); }
  catch (e) { if (e.code !== 'declined') hlaska('Soubor se nepodařilo uložit.'); }
}

/* ---------- 7. Okno s detailem ---------- */
const okno = $('#okno');
function otevriDetail(id, rozepsano) {
  const r = D.podleId[id];
  if (!r) return;
  if (r.castZ || r.casti) { otevriCasti(r.castZ || id); return; }
  if (r.rucni) { otevriRucni(id); return; }
  const t = r.t, vsechny = D.klice[r.klic];
  /* části, pro které jde pravidlo omezit: karta, zpráva, částka */
  const casti = Object.entries(CASTI).map(([typ, f]) => [typ, f(t)]).filter(x => x[1]).map(([typ, h]) => ({ typ, h, k: klicCasti(r.klic, typ, h), n: vsechny.filter(x => CASTI[typ](x.t) === h).length }));
  const plati = x => x && (x.c || x.n || x.o || x.m);
  const rozsah = plati(S.zmeny[id]) ? 'jedna' : casti.filter(c => plati(S.pravidla[c.k])).at(-1)?.typ || 'vse';
  const os = r.zvolena === 'karta' ? 'karta' : r.os;
  P.detail = { druh: 'tx', id, kat: r.kat, os, puvOs: os, mand: r.mand, rozsah, puvRozsah: rozsah, ...rozepsano };
  const p = P.detail;
  const udaje = [['Datum platby', denText(r.d)], t.p !== t.d && ['Zaúčtováno', denText(t.p)], t.l && ['Místo', t.l], t.m && nadpis(t.m) !== r.jmeno && ['Na výpisu', t.m], t.n && ['Protistrana', t.n], t.q && ['Účet', t.q], t.x && ['Zpráva', t.x], t.f && ['V cizí měně', t.f],
    ['Zaplaceno z', r.typ === 'karta' ? 'Kreditní karta' : 'Girokonto'], t.w && ['Karta', `•••• ${t.w} (${r.kdo})`]].filter(Boolean);
  const duvod = { rucne: 'nastaveno ručně', pravidlo: 'podle tvého pravidla', slovnik: 'podle názvu obchodníka', zprava: 'podle zprávy', druh: 'podle druhu pohybu' }[r.duvod] || 'čeká na zařazení';
  const duvodO = { rucne: 'nastaveno ručně', pravidlo: 'podle tvého pravidla', kategorie: 'společná kategorie', karta: 'podle karty', vratka: 'podle nákupu ve stejném obchodě', bezjmena: 'karta zatím nemá jméno', ucet: 'placeno z účtu' }[r.duvodO];
  const skupina = (nadp, ks) => ks.length ? `<h4>${nadp}</h4><div class="volby">${ks.map(k => `<button data-a="vyber-kat" data-v="${esc(k.id)}" aria-pressed="${k.id === p.kat}">${znak(k)}<span>${esc(k.n)}</span></button>`).join('')}</div>` : '';
  const vse = Object.values(D.kat);
  okno.innerHTML = `<div class="hlavicka"><div><p>${jmenoH(r.jmeno)}</p><strong>${r.a > 0 ? '+' : ''}${kc(r.a, 2)}</strong><small>${esc([denText(r.d), t.x || t.l].filter(Boolean).join(' · '))}</small></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo">${castVyberu(id)}${bezJmena(t) ? `<label class="pole poznamka">Poznámka k účtu<input id="d-pozn" value="${esc(p.pozn ?? r.pozn)}" maxlength="${MAX_POZN}" placeholder="Komu nebo za co platíš" autocomplete="off" enterkeyhint="done"><small>${vsechny.length > 1 ? `Ukáže se u všech plateb s tímhle účtem (${vsechny.length}), i u příštích.` : 'Ukáže se i u příštích plateb s tímhle účtem.'}</small></label>` : ''}<h3>Pro koho <small>${duvodO}</small></h3>${volbyOsob(p.os, 'vyber-os', '', viceKaret(vsechny))}
      <div id="d-mand" ${D.kat[p.kat].d === 'v' ? '' : 'hidden'}>${volbaDetailu()}</div>
      <div class="rozdeleni"><button class="vedlejsi" data-a="castka" data-v="${esc(id)}">${ikona('split')}Rozdělit částku na části</button>
        ${vsechny.length > 1 ? `<button class="vedlejsi" data-a="rozdelit" data-v="${esc(r.klic)}">${ikona('list')}Rozdělit po platbách (${vsechny.length})</button>` : ''}</div>
      <h3>Kategorie <small>${esc(D.kat[r.kat].n)}, ${duvod}</small></h3>
      ${Object.entries(SKUPINY).map(([g, n]) => skupina(n, vse.filter(k => k.d === 'v' && k.g === g))).join('')}
      ${skupina('Příjmy', vse.filter(k => k.d === 'p'))}${skupina('Mimo rozpočet (nepočítá se)', vse.filter(k => k.d === 'x'))}
      <h3>Podrobnosti</h3><label class="pole">Název<input id="d-nazev" value="${esc(p.nazev ?? r.jmeno)}" maxlength="60"></label>
      <dl class="udaje">${udaje.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></div>
    <div class="pata"><label class="rozsah" for="d-rozsah">Zapamatovat pro<select id="d-rozsah">${volby([
      ['vse', `všechny platby (${vsechny.length}) i příští`],
      ...casti.filter(c => c.typ === rozsah || (c.n < vsechny.length && (c.n > 1 || c.typ === 'z'))).map(c => [c.typ, `${popisCasti(c.typ, c.h)} (${c.n}) i příští`]),
      ['jedna', 'jen tuhle platbu']], p.rozsah)}</select></label>
      <button class="hlavni" data-a="uloz-detail">Uložit</button></div>`;
  if (!okno.open) okno.showModal();
  oknoNahoru();
}

/* v detailu platby: je to mandatorní výdaj? Dokud to uživatel nezmění, řídí se kategorií */
const PROC_MAND = { a: 'označeno tebou', n: 'vyřazeno tebou' };
function volbaDetailu() {
  const p = P.detail, r = D.podleId[p.id];
  return volbaMand('vyber-mand', p.mand, p.mandVybrana ? 'platí podle volby Zapamatovat pro' : PROC_MAND[r.mandE] || (p.mand ? `celá kategorie ${esc(D.kat[p.kat].n)}` : 'nutná platba, která se opakuje'));
}

/* Štítek, který by platba dostala sama po přesunu do jiné kategorie */
function osobaPoZmene(r, kat) {
  if (r.zvolena) return r.zvolena;
  const o = D.kat[kat].os;
  return D.osoby[o] ? o : osobaKarty(r.t.w) || (r.duvodO === 'vratka' ? r.os : 'rodina');
}
const oznacOsobu = os => { P.detail.os = os; okno.querySelectorAll('.osoby button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === os)); };

function ulozDetail() {
  const { id, kat, os, puvOs, osVybrana, mand, mandVybrana, rozsah, puvRozsah } = P.detail, r = D.podleId[id], klic = r.klic;
  const n = $('#d-nazev').value.trim(), pozn = $('#d-pozn')?.value.trim() ?? r.pozn;
  okno.close();
  /* ukládá se jen to, co se opravdu změnilo, zbytek dál funguje automaticky */
  const jinam = rozsah !== puvRozsah, pole = {};
  const prenest = jinam && !(mandVybrana && kat === r.kat && !osVybrana);   /* mění se jen "mandatorní": kategorie a osoba zůstanou, kde jsou */
  if (kat !== r.kat || (prenest && r.kat !== 'nezarazeno')) pole.c = kat;
  if ((osVybrana && (os !== puvOs || kat !== r.kat)) || (prenest && r.zvolena)) pole.o = os;
  if (n && n !== r.jmeno) pole.n = n;
  /* [dokument, klíč] od nejobecnějšího po nejpřesnější; přesnější nastavení téhož pole se zruší, jinak by nové přebilo */
  const urovne = [['pravidla', klic, 'vse'], ...Object.entries(CASTI).map(([typ, f]) => [typ, f(r.t)]).filter(x => x[1]).map(([typ, h]) => ['pravidla', klicCasti(klic, typ, h), typ]), ['zmeny', id, 'jedna']], cil = urovne.findIndex(u => u[2] === rozsah);
  if (D.kat[kat].d === 'v' && (mandVybrana || (jinam && r.mandE))) {
    /* co by platilo samo: obecnější pravidlo, jinak celá kategorie. Zapisuje se jen odchylka */
    const samo = urovne.slice(0, cil).map(([dok, k]) => S[dok][k]?.m).filter(Boolean).at(-1) || D.kat[kat].m;
    pole.m = (samo === 'a') === mand ? null : mand ? 'a' : 'n';
    if (!pole.m && !urovne.slice(cil).some(([dok, k]) => S[dok][k]?.m)) delete pole.m;
  }
  const puvPravidlo = puvodni('pravidla', klic), novaPozn = pozn !== r.pozn;   /* poznámka patří k účtu, na volbě Zapamatovat pro nezáleží */
  if (novaPozn && !uloz('pravidla', { [klic]: { p: pozn || null } })) return;
  if (!Object.keys(pole).length) {
    if (novaPozn) hlaska(pozn ? 'Poznámka uložená.' : 'Poznámka smazaná.', () => uloz('pravidla', { [klic]: puvPravidlo }));
    return;
  }
  const vratit = [], prazdne = Object.fromEntries(Object.keys(pole).map(f => [f, null]));
  let ok = true;
  urovne.forEach(([dok, k], i) => {
    if (i < cil || (i > cil && !S[dok][k])) return;
    vratit.push([dok, k, puvodni(dok, k)]);
    if (i === cil) { ok = uloz(dok, { [k]: pole }); return; }
    const zbyde = ['c', 'n', 'o', 'm', 'cast'].some(f => S[dok][k][f] && !(f in pole));
    ok = uloz(dok, { [k]: zbyde ? prazdne : null }) && ok;
  });
  if (ok) hlaska(`${n || r.jmeno}: ${D.kat[kat].n}, ${D.osoby[D.podleId[id].os].n}${'m' in pole ? mand ? ', mandatorní' : ', není mandatorní' : ''}`, () => { vratit.forEach(([dok, k, p]) => uloz(dok, { [k]: p })); if (novaPozn) uloz('pravidla', { [klic]: puvPravidlo }); });
}

/* "jen platby 600 Kč", "jen placené kartou (jméno)", "jen zprávu Obědy…" */
function popisCasti(typ, h) {
  return typ === 'a' ? `jen platby ${kc(parseInt(h, 10) / 100)}` : typ === 'k' ? `jen placené kartou ${D.osoby[h]?.n || h}` : `jen zprávu „${velke(h.toLowerCase())}…“`;
}

const cisloZ = text => Math.round(parseFloat(text.replace(/[\s\u00a0]|Kč/g, '').replace(',', '.')) * 100) / 100;
const doPole = n => String(n).replace('.', ',');

/* ---------- Ručně přidaná platba ---------- */
const dvojice = (akce, vybrana, moznosti) => `<div class="osoby">${moznosti.map(([v, n, i]) => `<button data-a="${akce}" data-v="${v}" aria-pressed="${v === vybrana}">${ikona(i)}${n}</button>`).join('')}</div>`;

/* zpet = okno výběru hotovosti, ze kterého se sem přišlo a kam se zase vrátí */
function otevriRucni(id, zpet) {
  const r = id && D.podleId[id], z = r && S.rucni[id], vyb = zpet && D.vybery[zpet.id];
  P.detail = { druh: 'rucni', id: id || '', smer: r && r.a > 0 ? 'p' : 'v', cim: z ? z.h ? 'hotove' : 'karta' : vyb ? 'hotove' : 'karta', vyber: z ? r.zVyberu || z.v || '' : vyb ? zpet.id : '', zpet: zpet || null, kat: r && (r.zakladKat || r.kat) !== 'nezarazeno' ? r.zakladKat || r.kat : '', os: r ? r.zakladOs || r.os : P.mojeOsoba || 'rodina', katVybrana: !!r, osVybrana: !!r, mand: !!r?.mand };
  const p = P.detail, jmena = [...new Set(D.tx.map(x => x.jmeno))].slice(0, 200);
  okno.innerHTML = `<div class="hlavicka"><div><p>${r ? 'Upravit platbu' : vyb ? 'Přidat výdaj z výběru' : 'Přidat platbu'}</p></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo rucni">${zpet ? `<button class="vedlejsi zpetVyber" data-a="zavri">${ikona('chevron-left')}Zpět na ${zpet.id ? 'výběr' : 'seznam'}</button>` : ''}${r ? castVyberu(id) : ''}<label class="pole velke">Částka v Kč<input id="r-castka" inputmode="decimal" autocomplete="off" placeholder="0" value="${r ? String(Math.abs(r.a)).replace('.', ',') : ''}"></label>
      <p class="chyba" id="r-chyba" role="alert" hidden></p>
      ${dvojice('r-smer', p.smer, [['v', 'Výdaj', 'trending-down'], ['p', 'Příjem', 'trending-up']])}
      <label class="pole">Kde nebo za co<input id="r-nazev" list="r-jmena" maxlength="60" autocomplete="off" placeholder="Třeba Lidl nebo oběd" value="${esc(r ? r.jmeno : '')}"></label><datalist id="r-jmena">${jmena.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <label class="pole">Kategorie<select id="r-kat">${katVolby(p.kat, 'Vybrat kategorii…')}</select></label>
      <div class="pole">Pro koho${volbyOsob(p.os, 'r-osoba')}</div>
      <div id="r-mand" ${jdeMandRucni() ? '' : 'hidden'}>${volbaMand('r-mandat', p.mand, 'nutná platba, která se opakuje')}</div>
      <label class="pole">Datum<input type="date" id="r-datum" max="${dnesni()}" value="${r ? r.d : vyb ? vyb.r.d : dnesni()}"></label>
      <div class="pole" id="r-zaplaceno"><div class="pole" id="r-cimPole">Zaplaceno${dvojice('r-cim', p.cim, [['karta', 'Kartou nebo z účtu', 'credit-card'], ['hotove', 'Hotově', 'banknote']])}</div>
        <label class="pole" id="r-vyberPole">Z kterého výběru hotovosti<select id="r-vyber"></select></label><small id="r-napoveda" role="status"></small></div>
      ${r ? `<button class="vedlejsi" data-a="castka" data-v="${esc(id)}">${ikona('split')}${r.casti ? 'Upravit rozdělení na části' : 'Rozdělit částku na části'}</button>` : ''}</div>
    <div class="pata">${r ? `<button class="vedlejsi" data-a="r-smazat" data-v="${esc(id)}">Smazat</button>` : ''}<button class="hlavni" data-a="r-uloz">${r ? 'Uložit' : 'Přidat'}</button></div>`;
  kresliPuvod();
  if (!okno.open) okno.showModal();
  oknoNahoru();
  if (!r) $('#r-castka').focus();
}
/* Kolik z výběru jde ještě přiřadit. Když se platba upravuje, její vlastní částka se nepočítá */
const volneVe = (v, id) => naHalere(v.zbyva - (v.vydaje.find(r => r.id === id)?.a || 0));
/* Nabídka výběrů od nejnovějšího. Celé rozepsané v ní nejsou, protože se do nich už nic nevejde */
function volbyVyberu(vybrany, d, { id = '', castka = 0.01, prvni = 'Zatím nepřiřazovat' } = {}) {
  const vse = Object.values(D.vybery).filter(v => v.r.id === vybrany || volneVe(v, id) >= castka).sort((a, b) => a.r.d < b.r.d ? 1 : -1);
  const skupina = (nadp, vs) => vs.length ? `<optgroup label="${nadp}">${volby(vs.map(v => [v.r.id, `${denText(v.r.d)}, zbývá ${kcPresne(volneVe(v, id))}`]), vybrany)}</optgroup>` : '';
  const chybi = vybrany && vybrany !== JINA_HOTOVOST && !D.vybery[vybrany] ? [[vybrany, 'Výběr teď není nahraný']] : [];
  return volby([['', prvni], ...chybi, [JINA_HOTOVOST, 'Jiná hotovost, ne z výběru']], vybrany) + skupina('Výběry do dne platby', vse.filter(v => v.r.d <= d)) + skupina('Pozdější výběry', vse.filter(v => v.r.d > d));
}

/* Čím se platilo a u hotovosti i z kterého výběru peníze byly */
const jeZapisVyberu = () => P.detail.smer === 'v' && P.detail.kat === 'hotovost';
const jeVydajHotove = () => P.detail.smer === 'v' && P.detail.cim === 'hotove' && !jeZapisVyberu();
function kresliPuvod() {
  const p = P.detail;
  $('#r-cimPole').hidden = jeZapisVyberu();
  $('#r-vyberPole').hidden = !jeVydajHotove();
  if (jeVydajHotove()) $('#r-vyber').innerHTML = volbyVyberu(p.vyber, $('#r-datum').value || dnesni(), { id: p.id });
  kresliNapovedu();
}
function kresliNapovedu() {
  const p = P.detail, v = D.vybery[p.vyber], el = $('#r-napoveda'), castka = cisloZ($('#r-castka').value) || 0;
  const zbude = v ? naHalere(volneVe(v, p.id) - castka) : 0;
  el.className = jeVydajHotove() && zbude < 0 ? 'chyba' : '';
  el.textContent = jeZapisVyberu() ? 'Zápis výběru hotovosti. Výdaje, které z něj zaplatíš, k němu pak přiřadíš.'
    : p.cim !== 'hotove' ? 'Až nahraješ výpis, aplikace ji tam najde a spočítá jen jednou.'
    : p.smer === 'p' ? 'Přičte se k příjmům.'
    : p.vyber === JINA_HOTOVOST ? 'Počítá se jako samostatný výdaj a z žádného výběru se neodečte.'
    : !v ? 'Přiřadit ho můžeš i později. Do té doby se počítá vedle výběrů jako další výdaj.'
    : zbude < 0 ? `Ve výběru zbývá jen ${kcPresne(volneVe(v, p.id))}. Výdaj je o ${kcPresne(-zbude)} větší.`
    : `Odečte se z výběru, zbude v něm ${kcPresne(zbude)}.${v.r.d > $('#r-datum').value ? ' Pozor, výběr je až po datu platby.' : ''}`;
}
const vyznac = (akce, v) => okno.querySelectorAll(`[data-a="${akce}"]`).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v));

/* příjem ani přesun mandatorní výdaj být nemůže */
const jdeMandRucni = () => P.detail.smer === 'v' && (!P.detail.kat || D.kat[P.detail.kat].d === 'v');
function kresliMandRucni() { const p = P.detail; $('#r-mand').hidden = !jdeMandRucni(); $('#r-mand').innerHTML = volbaMand('r-mandat', p.mand, 'nutná platba, která se opakuje'); }

/* Podle názvu doplní kategorii a osobu, dokud je uživatel nevybere sám */
function doplnPodleNazvu() {
  const p = P.detail, n = norm($('#r-nazev').value), znam = n && D.tx.find(r => norm(r.jmeno) === n), z = n.length > 2 && znacka(n);
  if (!p.katVybrana) { const k = znam && znam.kat !== 'nezarazeno' ? znam.kat : z ? z[2] : p.smer === 'p' ? 'prijem' : ''; p.kat = D.kat[k] ? k : ''; $('#r-kat').value = p.kat; }
  if (!p.osVybrana) { const o = p.kat && D.kat[p.kat].os; p.os = znam ? znam.os : D.osoby[o] ? o : P.mojeOsoba || 'rodina'; vyznac('r-osoba', p.os); }
  if (!p.mandVybrana) { const t = { t: 'rucni', m: n }; p.mand = jeMand(D.kat[p.kat || 'nezarazeno'], (p.id && S.zmeny[p.id]?.m) || (n && najdiPravidlo(t, klicPohybu(t, znacka(n))).m)); }
  kresliMandRucni();
  kresliPuvod();
}

/* Podmínka: k výběru nejde přiřadit víc, než v něm zbývá, a výběr nejde zmenšit pod to, co už je přiřazené */
function hlidejVyber(castka) {
  const p = P.detail, z = jeVydajHotove() && D.vybery[p.vyber], ja = D.vybery[p.id];
  if (z && castka > volneVe(z, p.id)) return [`Ve výběru zbývá jen ${kcPresne(volneVe(z, p.id))}. Uprav částku, nebo dole vyber jiný výběr.`, '#r-castka'];
  if (ja && ja.prirazeno > castka) return [`K výběru už jsou přiřazené výdaje za ${kcPresne(ja.prirazeno)}, menší být nemůže.`, '#r-castka'];
  return null;
}

function ulozFormular() {
  const p = P.detail, castka = cisloZ($('#r-castka').value), d = $('#r-datum').value;
  const chyba = (!(castka > 0) ? ['Zadej částku, třeba 249,90.', '#r-castka'] : !d ? ['Vyber datum.', '#r-datum'] : d > dnesni() ? ['Datum je v budoucnosti.', '#r-datum'] : null) || hlidejVyber(castka);
  if (chyba) { $('#r-chyba').textContent = chyba[0]; $('#r-chyba').hidden = false; $(chyba[1]).focus(); $(chyba[1]).closest('.pole').scrollIntoView({ block: 'center' }); return; }
  const stara = p.id ? S.rucni[p.id] : null, a = p.smer === 'p' ? castka : -castka;
  const data = { d, a, n: $('#r-nazev').value.trim() || (p.kat ? D.kat[p.kat].n : 'Platba'), c: p.kat || null, o: p.os, h: p.cim === 'hotove' && !jeZapisVyberu(), v: jeVydajHotove() && p.vyber ? p.vyber : null, sp: null, ok: !!(stara && stara.ok && stara.a === a && stara.d === d) };
  const m = jdeMandRucni() ? p.mandVybrana ? p.mand ? 'a' : 'n' : (p.id && S.zmeny[p.id]?.m) || '' : '';
  const id = p.id || 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  /* není to platba, která už přišla ve výpisu? */
  const par = !p.id && !data.h && najdiPary([{ id, ...data }])[0];
  if (par) { zeptejSeNaPar(par.x, id, data, m); return; }
  dokonciRucni(id, data, stara, m);
}

function dokonciRucni(id, data, stara, m) {
  const zpet = P.detail.zpet;
  if (!zpet) okno.close();
  if (data.o) P.mojeOsoba = data.o;
  if (!stara && !zpet) { P.obdobi = data.d.slice(0, 7); P.zvoleno = true; }
  const zm = puvodni('zmeny', id), menit = !!(zm || m);   /* kategorie z rozdělení plateb, formulář ji nahrazuje */
  if (menit) uloz('zmeny', { [id]: zm?.cast || m ? { ...(zm ? { c: null, n: null, o: null } : {}), m: m || null } : null });   /* rozdělení na části zůstává */
  if (!ulozRucni(id, data)) return;
  const text = `${stara ? 'Uloženo' : 'Přidáno'}: ${data.n}, ${kc(Math.abs(data.a), data.a % 1 ? 2 : 0)}`, z = { id, puv: stara || null, ...(menit ? { zm } : {}) };
  if (zpet) vratSeNaVyber(zpet, { text, z }); else hlaska(text, () => vratRucni(z));
}
/* z = { id, puv: jak platba vypadala předtím, zm: její ruční změny } */
function vratRucni({ id, puv, zm }) { if (zm !== undefined) uloz('zmeny', { [id]: zm }); ulozRucni(id, puv); }

/* ---------- Výběr hotovosti: za co se utratil ---------- */
const castVyberu = id => D.vybery[id] ? `<div class="vyberHotovosti" id="v-cast">${obsahVyberu(id)}</div>` : '';
const radekVydaje = (r, akce, pozn = '') => `<li><button data-a="${akce}" data-v="${esc(r.id)}" ${pozn ? 'disabled' : ''}>${znak(D.kat[r.kat])}<span class="r1"><span class="nazev">${jmenoH(r.jmeno)}</span><b class="kolik">${kcPresne(r.a)}</b></span>
  <span class="r2"><small>${esc([denText(r.d), r.casti ? 'na části' : D.kat[r.kat].n, pozn].filter(Boolean).join(' · '))}</small><small class="vpravo">${maStitek(r) ? stitek(r.os) : ''}</small></span></button></li>`;

function obsahVyberu(id) {
  const v = D.vybery[id], h = P.detail.hotovo, celkem = -v.r.a, naCasti = naHalere(celkem - v.volne);
  const blizko = r => Math.abs(utc(r.d) - utc(v.r.d)), volne = v.zbyva > 0 ? bezVyberu().sort((a, b) => blizko(a) - blizko(b)) : [];
  return `<h3>Za co se hotovost utratila</h3>
    <span class="drah"><i style="width:${Math.min(100, (celkem - v.zbyva) / celkem * 100)}%"></i></span>
    <p class="stavVyberu"><span>Přiřazeno <b>${kcPresne(v.prirazeno)}</b></span><span>Zbývá <b>${kcPresne(v.zbyva)}</b></span></p>
    ${naCasti ? `<p class="tlumene">Dalších ${kcPresne(naCasti)} je rozdělených na části.</p>` : ''}
    ${v.zbyva ? '' : `<p class="vybrano"><b>${ikona('check')}Celý výběr je rozepsaný</b></p>`}
    ${v.vydaje.length ? `<ul class="kategorie">${v.vydaje.map(r => radekVydaje(r, 'v-vydaj')).join('')}</ul>` : v.zbyva ? '<p class="tlumene">Zatím k němu není přiřazený žádný výdaj.</p>' : ''}
    ${zpravaVyberu(h)}
    ${v.zbyva ? `<button class="vedlejsi" data-a="v-pridat">${ikona('plus')}Přidat výdaj</button>` : ''}
    ${volne.length ? `<details ${P.detail.rozbaleno ? 'open' : ''}><summary>Přiřadit už zapsaný výdaj (${volne.length})</summary><ul class="kategorie">${volne.map(r => radekVydaje(r, 'v-prirad', -r.a > v.zbyva ? 'víc, než zbývá' : '')).join('')}</ul></details>` : ''}
    ${v.prirazeno && v.zbyva ? `<p class="tlumene">Kategorie a osoba výběru platí už jen pro zbytek ${kcPresne(v.zbyva)}.</p>` : ''}`;
}
const zpravaVyberu = h => h ? `<div class="zpravaVyberu"><p class="vybrano" role="status"><b>${ikona('check')}${esc(h.text)}</b></p><button class="vedlejsi" data-a="v-vratit">${ikona('undo-2')}Vrátit</button></div>` : '';

/* Cesta zpět z okna výdaje: { id, stav } je okno výběru tak, jak bylo, i s tím, co v něm není uložené.
   Bez id je to seznam výdajů, které na výběr čekají. */
const odkudVydaj = () => P.detail.druh === 'ceka' ? {} : { id: P.detail.id, stav: { ...P.detail, hotovo: null } };
function vratSeNaVyber({ id, stav }, hotovo) {
  if (!id) { otevriCekajici(hotovo); return; }
  if (!D.podleId[id]) { okno.close(); return; }
  if (stav.druh === 'casti') { P.detail = stav; kresliCasti(); oknoNahoru(); }
  else otevriDetail(id, stav.druh === 'tx' ? stav : undefined);
  P.detail.hotovo = hotovo || null;
  prekresliVyber();
}
function prekresliVyber() {
  if (P.detail.druh === 'ceka') { otevriCekajici(P.detail.hotovo); return; }
  if ($('#v-cast')) $('#v-cast').innerHTML = obsahVyberu(P.detail.id);
  if (P.detail.druh === 'casti') $('#cast-zbytek').innerHTML = textZbytku();
}

/* Přiřazení zapsaného výdaje k výběru jedním klepnutím. Vrátí, co je potřeba pro tlačítko Vrátit */
function priradVyberu(id, v) {
  const puv = S.rucni[id], r = D.podleId[id];
  if (!ulozRucni(id, { ...puv, v })) return null;
  return { text: `${r.jmeno}, ${kcPresne(-r.a)}: ${v === JINA_HOTOVOST ? 'jiná hotovost' : `z výběru ${denKratce(D.podleId[v].d)}`}`, z: { id, puv } };
}

/* Okno se všemi hotovostními výdaji, které ještě nemají výběr */
function otevriCekajici(hotovo) {
  P.detail = { druh: 'ceka', hotovo: hotovo || null };
  const r = cekaNaVyber(), posun = okno.querySelector('.telo')?.scrollTop || 0;
  okno.innerHTML = `<div class="hlavicka"><div><p>Hotovostní výdaje bez výběru</p><small>${r.length ? 'Vyber, ze kterého výběru byly peníze.' : 'Všechno přiřazené.'}</small></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><ul class="inbox">${r.map(x => { const vejde = Object.values(D.vybery).some(v => v.zbyva >= -x.a);
      return `<li><button data-a="v-vydaj" data-v="${esc(x.id)}"><span class="r1"><span class="nazev">${jmenoH(x.jmeno)}</span><b class="kolik">${kcPresne(x.a)}</b></span><small>${esc(`${denText(x.d)} · ${D.kat[x.kat].n} · ${D.osoby[x.os].n}`)}</small></button><div class="prirad"><select data-z-vyberu="${esc(x.id)}" id="zv-${esc(x.id)}" aria-label="Výběr pro ${esc(x.jmeno)}">${volbyVyberu('', x.d, { castka: -x.a, prvni: 'Vybrat výběr…' })}</select>${vejde ? '' : '<small>Do žádného výběru se celý nevejde. Otevři ho, zmenši částku a zbytek zapiš jako další výdaj.</small>'}</div></li>`; }).join('')}</ul></div>
    <div class="pata lista">${zpravaVyberu(hotovo)}<button class="hlavni" data-a="zavri">Hotovo</button></div>`;
  if (!okno.open) okno.showModal();
  okno.querySelector('.telo').scrollTop = posun;
}

function zeptejSeNaPar(x, id, data, m) {
  P.detail = { druh: 'par', id, data, m, x: x.id };
  okno.innerHTML = `<div class="hlavicka"><div><p>Tahle platba už možná ve výpisu je</p></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><ul class="kategorie">${radekTx(x, true).replace(/data-a="detail"/, 'disabled')}</ul><p>Je to ta samá? Pak ji jen zařadím do tvé kategorie a k vybrané osobě a nebude se počítat dvakrát.</p></div>
    <div class="pata lista"><button class="hlavni" data-a="par-ano">Ano, je to ona</button><button class="vedlejsi" data-a="par-ne">Ne, přidat jako další platbu</button></div>`;
}

/* ---------- Rozdělení plateb jednoho příjemce mezi víc kategorií nebo osob ---------- */
function otevriDeleni(klic) {
  P.detail = { druh: 'deleni', klic, vyb: [], kat: '', os: '', pamatovat: null, hotovo: null };
  okno.innerHTML = '';
  kresliDeleni();
  if (!okno.open) okno.showModal();
}

/* platby rozdělené na části mají kategorie a osoby u částí, hromadně se nemění */
const celePlatby = klic => (D.klice[klic] || []).filter(r => !r.casti);

/* Dá se výběr zapamatovat i pro příští platby? Jen když pokrývá celou skupinu, která jde poznat.
   samo = zaškrtnuté předem; ne, když už část skupiny patří jinam */
function zapamatovatelne(vse, vyb) {
  const v = vse.filter(r => vyb.includes(r.id)), klic = P.detail.klic;
  if (!v.length) return null;
  if (v.length === vse.length) return { klice: [klic], text: 'všechny další platby tomuto příjemci', samo: true };
  for (const typ of ['z', 'k', 'a']) {
    const h = [...new Set(v.map(r => CASTI[typ](r.t)))];
    if (h.length > 3 || h.includes('')) continue;
    const skupiny = h.map(x => vse.filter(r => CASTI[typ](r.t) === x)), je = r => vyb.includes(r.id);
    if (skupiny.every(s => s.every(r => je(r) || r.kat !== 'nezarazeno') && (s.length > 1 || typ === 'z'))) return { klice: h.map(x => klicCasti(klic, typ, x)), text: h.map((x, i) => i ? popisCasti(typ, x).replace(/^jen (platby |placené kartou |zprávu )/, '') : popisCasti(typ, x).slice(4)).join(', '), samo: skupiny.every(s => s.every(je)) };
  }
  const zbyva = vse.filter(r => r.kat === 'nezarazeno');
  if (zbyva.length && zbyva.every(r => vyb.includes(r.id))) return { klice: [klic], text: 'další platby, které nepoznám jinak', samo: false };
  return null;
}

function kresliDeleni() {
  const p = P.detail, vsechny = D.klice[p.klic] || [], vse = celePlatby(p.klic), roz = vsechny.filter(r => r.casti), v = vse.filter(r => p.vyb.includes(r.id));
  const nez = vse.filter(r => r.kat === 'nezarazeno'), zar = vse.filter(r => r.kat !== 'nezarazeno'), zdroj = nez.length ? nez : vse;
  const posun = okno.querySelector('.telo')?.scrollTop || 0, mel = document.activeElement?.closest?.('#okno') ? { ...document.activeElement.dataset, id: document.activeElement.id } : null;

  /* rychlý výběr: podle karty, zprávy a opakující se částky */
  const cipy = [['Všechny', zdroj]];
  const karty = pocty(zdroj, r => r.kdo), slova = pocty(zdroj, r => slovoZpravy(r.t)), castky = pocty(zdroj, r => r.a);
  if (karty.length > 1) for (const [k, r] of karty) cipy.push([/^Karta /.test(k) || !r[0].t.w ? k : 'Kartou ' + k, r]);
  if (slova.length > 1) for (const [s, r] of slova.slice(0, 6)) cipy.push([s ? velke(s.toLowerCase()) : 'Bez zprávy', r]);
  if (castky.length > 1) for (const [, r] of castky.filter(x => x[1].length > 1).slice(0, 6)) cipy.push([kc(Math.abs(r[0].a)), r]);
  p.cipy = cipy.map(([, r]) => r.map(x => x.id));

  const radek = r => { const je = p.vyb.includes(r.id), info = [r.t.w ? r.kdo : '', r.t.x || r.t.l].filter(Boolean).join(' · ');
    return `<li><button role="checkbox" aria-checked="${je}" data-a="del-platba" data-v="${esc(r.id)}"><span class="ctverec">${je ? ikona('check') : ''}</span>
      <span class="r1"><span class="nazev">${denText(r.d)}</span><b class="kolik ${r.a > 0 ? 'plus' : ''}">${r.a > 0 ? '+' : ''}${kc(r.a)}</b></span>
      <span class="r2"><small>${esc([r.kat === 'nezarazeno' ? '' : D.kat[r.kat].n, info].filter(Boolean).join(' · '))}</small><small class="vpravo">${stitek(r.os)}</small></span></button></li>`; };
  const cast = (nadpis, r, f = radek) => r.length ? `<h3>${nadpis} <small>${plateb(r.length)}</small></h3><ul class="kategorie deleni">${r.map(f).join('')}</ul>` : '';
  const radekRoz = r => `<li><button data-a="castka" data-v="${esc(r.id)}"><span class="ctverec bez">${ikona('split')}</span><span class="r1"><span class="nazev">${denText(r.d)}</span><b class="kolik ${r.a > 0 ? 'plus' : ''}">${r.a > 0 ? '+' : ''}${kc(r.a)}</b></span>
      <span class="r2"><small>${r.casti.map(x => `${kc(Math.abs(x.a))} ${esc(D.kat[x.kat].n)}, ${esc(D.osoby[x.os].n)}`).join('<br>')}</small></span></button></li>`;

  /* spodní lišta: co s vybranými */
  const pam = zapamatovatelne(vse, p.vyb), pamatovat = pam && (p.pamatovat ?? pam.samo);
  const samo = [...new Set(v.map(r => p.kat ? osobaPoZmene(r, p.kat) : r.zvolena || r.os))];
  const pata = v.length ? `<p class="vybrano"><b>${mnoz(v.length, 'vybraná platba', 'vybrané platby', 'vybraných plateb')}</b> za ${kc(Math.abs(soucet(v, r => r.a)))}</p>
      <select id="del-kat" aria-label="Kategorie pro vybrané platby">${katVolby(p.kat, 'Vybrat kategorii…')}</select>
      ${volbyOsob(p.os || (samo.length === 1 ? samo[0] : ''), 'del-osoba')}
      ${pam ? `<label class="zapamatuj"><input type="checkbox" id="del-pam" ${pamatovat ? 'checked' : ''}><span>Příště zařadit stejně: ${esc(pam.text)}</span></label>` : ''}
      <button class="hlavni" data-a="del-uloz" ${p.kat || p.os ? '' : 'disabled'}>Přiřadit</button>
      ${v.length === 1 ? `<button class="vedlejsi" data-a="castka" data-v="${esc(v[0].id)}">${ikona('split')}Rozdělit částku na části</button>` : ''}`
    : `${p.hotovo ? `<p class="vybrano"><b>${ikona('check')}${esc(p.hotovo.text)}</b></p><button class="vedlejsi" data-a="del-zpet">${ikona('undo-2')}Vrátit změnu</button>` : '<p class="vybrano">Klepni na platby, které patří k sobě.</p>'}
      <button class="${nez.length ? 'vedlejsi' : 'hlavni'}" data-a="zavri">${ikona('chevron-left')}Zpět na ${P.klic ? 'platby' : popisPohledu()}</button>`;

  okno.innerHTML = `<div class="hlavicka"><div><p>${jmenoH(vsechny[0]?.jmeno || '')}</p><small>${nez.length ? `Zbývá zařadit ${nez.length} z ${plateb(vsechny.length)}` : `Všechno zařazené, ${plateb(vsechny.length)}`}</small></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><div class="cipy" role="group" aria-label="Rychlý výběr">${cipy.map(([n, r], i) => `<button class="cip" data-a="del-skupina" data-v="${i}" aria-pressed="${r.every(x => p.vyb.includes(x.id))}">${esc(n)} (${r.length})</button>`).join('')}</div>
      ${cast('Nezařazené', nez)}${cast('Zařazené', zar)}${cast('Rozdělené na části', roz, radekRoz)}</div>
    <div class="pata lista deleniPata">${pata}</div>`;
  okno.querySelector('.telo').scrollTop = posun;
  if (mel) (mel.id ? $('#' + mel.id) : mel.a ? [...okno.querySelectorAll(`[data-a="${mel.a}"]`)].find(x => x.dataset.v === mel.v) : null)?.focus({ preventScroll: true });
}

function ulozDeleni() {
  const p = P.detail, vse = celePlatby(p.klic), pam = zapamatovatelne(vse, p.vyb), pamatovat = pam && (p.pamatovat ?? pam.samo);
  const pole = { ...(p.kat ? { c: p.kat } : {}), ...(p.os ? { o: p.os } : {}) };
  const pred = Object.fromEntries(vse.map(r => [r.id, { c: r.kat, o: r.os }])), vratit = { pravidla: {}, zmeny: {} };
  const zapis = (dok, cast) => { for (const k in cast) if (!(k in vratit[dok])) vratit[dok][k] = puvodni(dok, k); return uloz(dok, cast); };

  if (pamatovat) {
    const cast = Object.fromEntries(pam.klice.map(k => [k, pole]));
    /* všechny platby najednou: dřívější pravidla pro části téhož příjemce už neplatí */
    if (p.vyb.length === vse.length) for (const k in S.pravidla) if (k.startsWith(p.klic + '__')) cast[k] = Object.fromEntries(Object.keys(pole).map(f => [f, null]));
    if (!zapis('pravidla', cast)) return;
    /* vybraným, na které pravidlo nestačí, a ostatním, které by změnilo, se zařazení připíše jednotlivě */
    const rucne = {};
    for (const { id } of vse) {
      const r = D.podleId[id], ma = p.vyb.includes(id) ? { c: p.kat || r.kat, o: p.os || r.os } : pred[id], zm = {};
      if (r.kat !== ma.c) zm.c = ma.c;
      if (r.os !== ma.o) zm.o = ma.o;
      if (Object.keys(zm).length) rucne[id] = zm;
    }
    if (Object.keys(rucne).length) zapis('zmeny', rucne);
  } else if (!zapis('zmeny', Object.fromEntries(p.vyb.map(id => [id, pole])))) return;

  const n = p.vyb.length;
  Object.assign(p, { vyb: [], kat: '', os: '', pamatovat: null, hotovo: { text: `${plateb(n)}: ${[pole.c && D.kat[pole.c].n, pole.o && D.osoby[pole.o].n].filter(Boolean).join(', ')}`, vratit } });
  kresliDeleni();
}

/* ---------- Rozdělení jedné částky na části ----------
   Třeba převod na Revolut: 2 000 Kč potraviny pro Rodinu, 1 500 Kč oblečení pro jednoho, zbytek nech být. */
function otevriCasti(id) {
  const r = D.podleId[id], ulozene = r.casti ? S.zmeny[id].cast : [], zDeleni = okno.open && P.detail?.druh === 'deleni';
  const zaklad = { kat: r.zakladKat || r.kat, os: r.zakladOs || r.os };
  P.detail = { druh: 'casti', id, zaklad, zDeleni, bylo: !!ulozene.length, chyba: '',
    casti: ulozene.length ? ulozene.map(x => ({ castka: doPole(x.a), kat: D.kat[x.c] ? x.c : zaklad.kat, os: D.osoby[x.o] ? x.o : zaklad.os, osVybrana: true, m: x.m || '' })) : [{ castka: '', ...zaklad }] };
  kresliCasti();
  if (!okno.open) okno.showModal();
  oknoNahoru();
  if (!ulozene.length) $('#cast-0').focus();
}

/* mandatorní může být i jen část platby; bez výběru platí totéž co pro celou platbu nebo kategorii */
const mandCasti = x => jeMand(D.kat[x.kat], x.m || D.podleId[P.detail.id].mandE);
const volbaCasti = i => { const x = P.detail.casti[i]; return D.kat[x.kat].d === 'v' ? volbaMand('cast-mand', mandCasti(x), 'jen tahle část', i) : ''; };

const zbytekCasti = () => { const p = P.detail; return naHalere(Math.round(Math.abs(D.podleId[p.id].a) * 100 - soucet(p.casti, x => Math.round((cisloZ(x.castka) || 0) * 100))) / 100 - prirazenoZ(p.id)); };
/* co je z výběru hotovosti přiřazené k výdajům, to už se na části dělit nedá */
const prirazenoZ = id => D.vybery[id]?.prirazeno || 0;
/* desetinná místa jen tam, kde jsou */
const kcPresne = n => kc(n, n % 1 ? 2 : 0);
function textZbytku() {
  const { zaklad } = P.detail, z = zbytekCasti();
  return z < 0 ? `<b class="minus">Části jsou o ${kcPresne(-z)} větší než ${prirazenoZ(P.detail.id) ? 'to, co ve výběru zbývá' : 'celá platba'}.</b>` : z ? `Zbytek <b>${kcPresne(z)}</b> zůstane: ${esc(D.kat[zaklad.kat].n)}, ${esc(D.osoby[zaklad.os].n)}` : `<b class="plus">Rozděleno celé, nic nezbývá.</b>`;
}

function kresliCasti() {
  const p = P.detail, r = D.podleId[p.id], posun = okno.querySelector('.telo')?.scrollTop || 0;
  okno.innerHTML = `<div class="hlavicka"><div><p>Rozdělit: ${jmenoH(r.jmeno)}</p><strong>${kc(Math.abs(r.a), 2)}</strong><small>${esc([denText(r.d), r.t.x || r.t.l].filter(Boolean).join(' · '))}</small></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo">${p.bylo || prirazenoZ(p.id) ? castVyberu(p.id) : ''}${p.casti.map((x, i) => `<fieldset class="cast"><legend>${i + 1}. část</legend>
        <div class="castRadek"><input id="cast-${i}" data-cast="${i}" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(x.castka)}" aria-label="Částka ${i + 1}. části v Kč"><span>Kč</span>
          ${p.casti.length > 1 ? `<button class="ikonove" data-a="cast-pryc" data-v="${i}" aria-label="Odebrat ${i + 1}. část">${ikona('trash-2')}</button>` : ''}</div>
        <select id="cast-kat-${i}" data-cast-kat="${i}" aria-label="Kategorie ${i + 1}. části">${katVolby(x.kat === 'nezarazeno' ? '' : x.kat, p.zaklad.kat === 'nezarazeno' ? 'Vybrat kategorii…' : '')}</select>
        ${volbyOsob(x.os, 'cast-osoba', i)}<div data-cast-mand="${i}">${volbaCasti(i)}</div></fieldset>`).join('')}
      <div class="rozdeleni"><button class="vedlejsi" data-a="cast-dalsi">${ikona('plus')}Přidat další část</button>
        ${p.casti.length > 1 ? `<button class="vedlejsi" data-a="cast-rovne">Rozdělit rovným dílem</button>` : ''}
        ${r.rucni && p.bylo ? `<button class="vedlejsi" data-a="cast-platba" data-v="${esc(p.id)}">${ikona('pencil')}Upravit celou platbu</button>` : ''}</div></div>
    <div class="pata lista"><p class="zbytek" id="cast-zbytek" role="status">${textZbytku()}</p><p class="chyba" id="cast-chyba" role="alert" ${p.chyba ? '' : 'hidden'}>${p.chyba}</p>
      <button class="hlavni" data-a="cast-uloz">Uložit rozdělení</button>${p.bylo ? `<button class="vedlejsi" data-a="cast-zrus">${ikona('undo-2')}Zrušit rozdělení</button>` : ''}</div>`;
  okno.querySelector('.telo').scrollTop = posun;
}
function chybaCasti(text, pole) { P.detail.chyba = text; $('#cast-chyba').textContent = text; $('#cast-chyba').hidden = !text; if (pole) $(pole).focus(); }

function ulozCasti() {
  const p = P.detail, { id, zaklad } = p, r = D.podleId[id];
  const spatne = p.casti.findIndex(x => x.castka.trim() ? !(cisloZ(x.castka) > 0) : p.casti.length === 1);
  if (spatne >= 0) { chybaCasti('Zadej částku, třeba 1500.', `#cast-${spatne}`); return; }
  const casti = p.casti.filter(x => x.castka.trim());
  if (!casti.length) { chybaCasti('Zadej částku aspoň u jedné části.', '#cast-0'); return; }
  if (zbytekCasti() < 0) { chybaCasti(`Uber z některé části, dohromady jsou větší než ${prirazenoZ(id) ? 'to, co ve výběru zbývá' : 'platba'}.`); return; }
  /* kategorie stejná jako u celé platby se neukládá, část ji přebírá i po pozdější změně */
  dokonciCasti({ cast: casti.map(x => ({ a: cisloZ(x.castka), o: x.os, ...(x.kat && x.kat !== zaklad.kat ? { c: x.kat } : {}), ...(x.m ? { m: x.m } : {}) })) }, `${r.jmeno}: rozděleno na ${mnoz(casti.length + (zbytekCasti() > 0 ? 1 : 0), 'část', 'části', 'částí')}`);
}
function dokonciCasti(zmena, text) {
  const { id, zDeleni } = P.detail, klic = D.podleId[id].klic, puv = puvodni('zmeny', id);
  if (!uloz('zmeny', { [id]: zmena })) return;
  if (!zDeleni) { okno.close(); hlaska(text, () => uloz('zmeny', { [id]: puv })); return; }
  otevriDeleni(klic);
  P.detail.hotovo = { text, vratit: { pravidla: {}, zmeny: { [id]: puv } } };
  kresliDeleni();
}

function otevriKategorii(id) {
  const k = D.kat[id];
  P.detail = { druh: 'kat', id };
  okno.innerHTML = `<div class="hlavicka"><div><p>${k ? 'Upravit kategorii' : 'Nová kategorie'}</p></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><label class="pole">Název<input id="k-nazev" value="${esc(k?.n || '')}" maxlength="40" placeholder="Například Pes"></label>
      <label class="pole">Skupina<select id="k-skupina">${volby(Object.entries(SKUPINY), k?.g || 'ostatni')}</select></label>
      <label class="pole">Pro koho, když není řečeno jinak<select id="k-osoba">${volby([['karta', 'Podle karty, kterou se platilo'], ...Object.values(D.osoby).map(o => [o.id, o.n])], k?.os || 'karta')}</select></label>
      ${k && !k.vlastni ? '' : `<label class="pole">Počítat do rodinné útraty<select id="k-pocita">${volby([['v', 'Ano'], ['x', 'Ne, sledovat zvlášť (třeba firemní výdaje)']], k?.d || 'v')}</select></label><h3>Ikona</h3><div class="ikony">${IKONY_VLASTNI.map(i => `<label><input type="radio" name="k-ikona" value="${i}" ${i === (k?.i || 'tag') ? 'checked' : ''}><span>${ikona(i)}</span></label>`).join('')}</div>`}</div>
    <div class="pata">${k?.vlastni ? `<button class="vedlejsi" data-a="smaz-kat" data-v="${esc(id)}">Smazat</button>` : ''}<button class="hlavni" data-a="uloz-kat">Uložit</button></div>`;
  okno.showModal();
}

/* Ptá se před smazáním (okno prohlížeče "Opravdu?" tu není dostupné) */
function zeptejSe(text, tlacitko, co) {
  P.detail = { druh: 'dotaz', co };
  okno.innerHTML = `<div class="hlavicka"><div><p>${esc(text)}</p></div></div><div class="pata"><button class="vedlejsi" data-a="zavri">Nechat být</button><button class="hlavni" data-a="potvrd">${esc(tlacitko)}</button></div>`;
  okno.showModal();
}

/* ---------- 8. Klepnutí a psaní ---------- */
/* Každá obrazovka má svou adresu za #. Záložka Pohyby má tři: všechny platby, nezařazené a platby jednoho příjemce.
   Do adresy nepatří nic soukromého, který příjemce to je, si pamatuje jen P. */
const POD_POHYBY = ['pohyby', 'nezarazene', 'prijemce'];
const bezFiltru = () => ({ hledej: '', kat: '', os: '', kdo: '', kdy: '', klic: '', mand: '', razeni: 'datum', zobrazeno: 120, hotove: [], zpet: null });
const popisPohledu = () => P.zalozka !== 'pohyby' ? { prehled: 'přehled', mandatorni: 'mandatorní výdaje', vyhodnoceni: 'vyhodnocení', nastaveni: 'nastavení' }[P.zalozka] : P.kat === 'nezarazeno' && !P.mand ? 'nezařazené' : 'pohyby';

/* než se odejde jinam, zapamatuje si filtry a posunutí */
function uschovejPohled() {
  const filtry = P.zalozka === 'pohyby' ? Object.fromEntries(Object.keys(bezFiltru()).map(k => [k, P[k]])) : {};
  P.pohledy[P.adresa] = { filtry, y: scrollY };
}
function nastavAdresu(a) {
  P.adresa = a; P.zalozka = POD_POHYBY.includes(a) ? 'pohyby' : a;
  if (a === 'pohyby' || a === 'nezarazene') P.seznam = a;
}
function vykresliPohled(y) { document.activeElement?.blur(); klidDo = 0; kresli(); scrollTo(0, y); }

/* cesta dál: nová obrazovka od začátku */
function jdi(a, filtry) {
  if (okno.open) okno.close();
  uschovejPohled();
  if (filtry) Object.assign(P, bezFiltru(), filtry);
  nastavAdresu(a);
  if (location.hash !== '#' + a) location.hash = a;
  vykresliPohled(0);
}
/* cesta zpět nebo klepnutí na záložku: obrazovka, jak byla opuštěná */
function obnovPohled(a) {
  const u = P.pohledy[a];
  if (a === 'prijemce' && !u?.filtry.klic) { a = 'pohyby'; location.replace('#' + a); }   /* po novém otevření stránky už se neví, který příjemce to byl */
  if (POD_POHYBY.includes(a)) Object.assign(P, bezFiltru(), a === 'nezarazene' ? { kat: 'nezarazeno' } : {}, P.pohledy[a]?.filtry);
  nastavAdresu(a);
  vykresliPohled(P.pohledy[a]?.y || 0);
}
const naPohyby = f => jdi(f.klic ? 'prijemce' : f.kat === 'nezarazeno' && !f.mand ? 'nezarazene' : 'pohyby', f);
/* rozkliknutí podrobností: navíc tlačítko zpět tam, odkud se přišlo */
const naPodrobnosti = f => naPohyby({ ...f, zpet: { adresa: P.adresa, popis: popisPohledu() } });
let navrat = '';
function zpatky() {
  if (!P.zpet) return;
  const odkud = P.adresa; navrat = P.zpet.adresa;
  history.back();
  setTimeout(() => { if (navrat && P.adresa === odkud) location.hash = navrat; }, 400);   /* kdyby krok zpět nešel */
}

const AKCE = {
  mesic: v => { P.obdobi = v; P.zvoleno = true; kresli(); },
  posun: v => { if (v) { P.obdobi = v; P.zvoleno = true; kresli(); } },
  rezim: v => { P.zvoleno = true; P.obdobi = v === 'rok' ? (D.uplne.at(-1) || P.obdobi).slice(0, 4) : P.obdobi.length === 4 ? D.uplne.filter(m => m.startsWith(P.obdobi)).at(-1) || D.mesice.at(-1) : P.obdobi; kresli(); },
  'mesic-detail': v => { P.obdobi = v; P.zvoleno = true; jdi('prehled'); },
  kategorie: v => naPodrobnosti({ kat: v, kdy: P.obdobi, os: P.osoba }),
  zvlast: v => naPodrobnosti({ kat: v }),
  'v-osoba': v => { P.vOsoba = v; kresli(); },
  'v-mesic': v => { P.vKdy = P.vKdy === v ? '' : v; kresli(); },
  bunka: (v, b) => naPodrobnosti({ kat: v, kdy: b.dataset.m || P.rok, os: b.dataset.o || '' }),
  'm-mesic': v => { P.mKdy = P.mKdy === v ? '' : v; kresli(); },
  'm-bunka': (v, b) => naPodrobnosti({ kat: v, klic: b.dataset.k || '', kdy: b.dataset.m || '', mand: 'a' }),
  'm-vybrat': otevriVyberMand,
  'm-pridat': (v, b) => { const z = oznacMand(v, true); if (z) hlaska(`${b.dataset.n}: přidáno mezi mandatorní`, () => vratMand(z)); },
  'm-odmitnout': (v, b) => { const z = oznacMand(v, false, true); if (z) hlaska(`${b.dataset.n}: není mandatorní, už ho nenabídnu`, () => vratMand(z)); },
  'm-prijemce': v => { const p = P.detail, ano = stavMand(D.tx.filter(r => r.klic === v && r.druh === 'v')) !== true; p.hotovo = oznacMand(v, ano); kresliVyberMand(); },
  'm-kategorie': v => { const p = P.detail, ano = stavMand(D.tx.filter(r => r.kat === v && r.druh === 'v')) !== true; p.hotovo = oznacMandKat(v, ano); kresliVyberMand(); },
  'm-rozbal': v => { const p = P.detail; p.otevrene = p.otevrene.includes(v) ? p.otevrene.filter(x => x !== v) : [...p.otevrene, v]; kresliVyberMand(); },
  'm-zpet': () => { const z = P.detail.hotovo; P.detail.hotovo = null; vratMand(z); kresliVyberMand(); },
  osoba: v => { P.osoba = v; kresli(); },
  klic: v => naPodrobnosti({ klic: v }),
  'klic-rok': v => naPodrobnosti({ klic: v, kdy: P.rok, os: P.vOsoba }),
  'kdo-rok': v => naPodrobnosti({ kdo: v, kdy: P.rok, os: P.vOsoba }),
  zpatky,
  zaradit: () => { naPohyby({ kat: 'nezarazeno' }); },
  'seznam-vse': () => naPohyby({}),
  dalsi: () => { P.zobrazeno += 200; kresliSeznam(); },
  detail: v => otevriDetail(v),
  'tag-prijemce': (v, b) => {
    const k = b.dataset.k, puv = puvodni('pravidla', k), jm = D.klice[k][0].jmeno;
    if (!P.hotove.includes(k)) P.hotove.push(k);
    if (uloz('pravidla', { [k]: { o: v } })) hlaska(`${jm}: pro koho ${jmenoOsoby(v)}`, () => uloz('pravidla', { [k]: puv }));
  },
  'vyber-os': v => { P.detail.osVybrana = true; oznacOsobu(v); },
  'vyber-mand': () => { const p = P.detail; p.mand = !p.mand; p.mandVybrana = true; $('#d-mand').innerHTML = volbaDetailu(); $('#d-mand button').focus(); },
  pridat: () => otevriRucni(''),
  'r-smer': v => { P.detail.smer = v; vyznac('r-smer', v); doplnPodleNazvu(); },
  'r-cim': v => { P.detail.cim = v; vyznac('r-cim', v); kresliPuvod(); },
  'v-pridat': () => otevriRucni('', odkudVydaj()),
  'v-vydaj': v => otevriRucni(v, odkudVydaj()),
  'v-prirad': v => { P.detail.rozbaleno = true; P.detail.hotovo = priradVyberu(v, P.detail.id); prekresliVyber(); },
  'v-vratit': () => { const { z } = P.detail.hotovo; P.detail.hotovo = null; vratRucni(z); prekresliVyber(); },
  'v-ceka': () => otevriCekajici(),
  'r-mandat': () => { const p = P.detail; p.mand = !p.mand; p.mandVybrana = true; kresliMandRucni(); $('#r-mand button').focus(); },
  'r-osoba': v => { P.detail.os = v; P.detail.osVybrana = true; vyznac('r-osoba', v); },
  'r-uloz': () => ulozFormular(),
  'r-smazat': v => { const puv = S.rucni[v], zpet = okno.open && P.detail.zpet; if (okno.open && !zpet) okno.close(); if (!ulozRucni(v, null)) return;
    if (zpet) vratSeNaVyber(zpet, { text: `Smazáno: ${puv.n}`, z: { id: v, puv } }); else hlaska('Platba smazaná.', () => ulozRucni(v, puv)); },
  'r-nechat': v => { ulozRucni(v, { ...S.rucni[v], ok: true }); },
  'par-ano': () => { const { data, x, m } = P.detail, puv = puvodni('zmeny', x), r = D.podleId[x]; okno.close(); if (uloz('zmeny', { [x]: { ...(data.c ? { c: data.c } : {}), o: data.o, ...(m ? { m } : {}) } })) hlaska(`${r.jmeno}: zařazeno, nic se nepočítá dvakrát`, () => uloz('zmeny', { [x]: puv })); },
  'par-ne': () => { const { id, data, m } = P.detail; dokonciRucni(id, data, null, m); },
  rozdelit: v => otevriDeleni(v),
  'del-platba': v => { const p = P.detail; p.vyb = p.vyb.includes(v) ? p.vyb.filter(x => x !== v) : [...p.vyb, v]; p.pamatovat = null; kresliDeleni(); },
  'del-skupina': v => { const p = P.detail, s = p.cipy[v], ma = s.every(x => p.vyb.includes(x)); p.vyb = ma ? p.vyb.filter(x => !s.includes(x)) : [...new Set([...p.vyb, ...s])]; p.pamatovat = null; kresliDeleni(); },
  'del-osoba': v => { P.detail.os = v; kresliDeleni(); },
  castka: v => otevriCasti(v),
  'cast-dalsi': () => { const p = P.detail, z = zbytekCasti(); p.chyba = ''; p.casti.push({ castka: z > 0 && p.casti.some(x => x.castka.trim()) ? doPole(z) : '', ...p.zaklad }); kresliCasti(); const n = $(`#cast-${p.casti.length - 1}`); n.closest('fieldset').scrollIntoView({ block: 'nearest' }); n.focus({ preventScroll: true }); n.select(); },
  'cast-pryc': v => { const p = P.detail; p.casti.splice(+v, 1); p.chyba = ''; kresliCasti(); },
  'cast-rovne': () => { const p = P.detail, n = p.casti.length, cely = Math.round((Math.abs(D.podleId[p.id].a) - prirazenoZ(p.id)) * 100), krok = cely % (n * 100) ? 1 : 100, dil = Math.floor(cely / n / krok) * krok;
    p.casti.forEach((x, i) => { x.castka = doPole((i === n - 1 ? cely - dil * (n - 1) : dil) / 100); }); p.chyba = ''; kresliCasti(); },
  'cast-osoba': (v, b) => { const x = P.detail.casti[+b.dataset.k]; x.os = v; x.osVybrana = true; b.closest('.osoby').querySelectorAll('button').forEach(q => q.setAttribute('aria-pressed', q === b)); },
  'cast-mand': v => { const x = P.detail.casti[+v], chce = !mandCasti(x); x.m = ''; if (mandCasti(x) !== chce) x.m = chce ? 'a' : 'n'; const b = okno.querySelector(`[data-cast-mand="${v}"]`); b.innerHTML = volbaCasti(+v); b.firstChild.focus(); },
  'cast-platba': v => otevriRucni(v),
  'cast-uloz': ulozCasti,
  'cast-zrus': () => { const { id } = P.detail, z = S.zmeny[id]; dokonciCasti(z.c || z.n || z.o || z.m ? { cast: null } : null, `${D.podleId[id].jmeno}: rozdělení zrušené`); },
  'del-uloz': ulozDeleni,
  'del-zpet': () => { const p = P.detail, z = p.hotovo.vratit; p.hotovo = null; for (const dok in z) if (Object.keys(z[dok]).length) uloz(dok, z[dok]); kresliDeleni(); },
  nahrat: () => otevriNahravani(),
  'pridej-osobu': () => { const n = $('#nova-osoba').value.trim(); if (!n) { $('#nova-osoba').focus(); return; }
    $('#nova-osoba').value = ''; document.activeElement.blur();
    uloz('osoby', { [(slug(n).toLowerCase() || 'osoba') + '-' + Date.now().toString(36)]: { n, p: Object.keys(D.osoby).length } }); hlaska(`Štítek ${n} přidaný.`); },
  'smaz-osobu': v => { const puv = { ...S.osoby[v] }; if (uloz('osoby', { [v]: null })) hlaska(`Štítek ${puv.n} smazaný, jeho platby se zařadí automaticky.`, () => uloz('osoby', { [v]: puv })); },
  'vyber-kat': (v, b) => { P.detail.kat = v; if (!P.detail.osVybrana) oznacOsobu(osobaPoZmene(D.podleId[P.detail.id], v)); if (!P.detail.mandVybrana) P.detail.mand = jeMand(D.kat[v], D.podleId[P.detail.id].mandE); $('#d-mand').hidden = D.kat[v].d !== 'v'; $('#d-mand').innerHTML = volbaDetailu(); okno.querySelectorAll('.volby button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
  'uloz-detail': ulozDetail,
  zavri: () => { if (P.detail?.zpet) vratSeNaVyber(P.detail.zpet); else okno.close(); },   /* z výdaje zpátky na výběr hotovosti */
  zpet: () => { const f = hlaska.zpet; $('#hlaska').hidden = true; if (f) f(); },
  csv: stahniCsv,
  'uprav-kat': v => otevriKategorii(v),
  'uloz-kat': () => {
    const n = $('#k-nazev').value.trim();
    if (!n) { $('#k-nazev').focus(); return; }
    const id = P.detail.id || (slug(n).toLowerCase() || 'kat') + '-' + Date.now().toString(36);
    const ik = okno.querySelector('[name=k-ikona]:checked');
    const nova = { n, g: $('#k-skupina').value, os: $('#k-osoba').value, ...(ik ? { i: ik.value } : {}), ...($('#k-pocita') ? { d: $('#k-pocita').value } : {}) };
    okno.close(); uloz('kategorie', { [id]: nova });
  },
  'smaz-kat': v => { okno.close(); zeptejSe(`Smazat kategorii ${D.kat[v].n}? Platby v ní se zařadí automaticky, nebo spadnou do Nezařazených.`, 'Smazat', () => uloz('kategorie', { [v]: null })); },
  'smaz-pravidlo': v => { const puv = puvodni('pravidla', v); if (uloz('pravidla', { [v]: null })) hlaska('Pravidlo smazané.', () => uloz('pravidla', { [v]: puv })); },
  'smaz-vypis': v => { const x = S.vypisy[v]; zeptejSe(`Smazat výpis ${denText(x.od)} až ${denText(x.do)}? Zmizí ${mnoz(x.tx.length, 'pohyb', 'pohyby', 'pohybů')}. Kdykoli ho můžeš nahrát znovu z PDF.`, 'Smazat výpis', async () => { try { await db.doc('vypisy/' + v).delete(); hlaska('Výpis smazaný.'); } catch { hlaska('Výpis se nepodařilo smazat.'); } }); },
  potvrd: () => { const f = P.detail.co; okno.close(); f(); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'), z = e.target.closest('.zalozky a');
  if (z && z.hash.slice(1) === P.adresa) { e.preventDefault(); scrollTo(0, 0); }   /* už otevřená záložka: nahoru */
  if (b && document.activeElement?.dataset.pozn) ulozPoznamku(document.activeElement);   /* iPhone při klepnutí na tlačítko pole neopustí */
  if (b) klidDo = 0;
  if (b && !b.disabled) AKCE[b.dataset.a](b.dataset.v, b);
  else if (e.target === okno) okno.close();
});
document.addEventListener('input', e => {
  if (e.target.id === 'hledej') { P.hledej = e.target.value; P.zobrazeno = 120; kresliSeznam(); }
  if (e.target.dataset.cast) { P.detail.casti[+e.target.dataset.cast].castka = e.target.value; $('#cast-zbytek').innerHTML = textZbytku(); chybaCasti(''); }
  if (e.target.id === 'm-hledej') { P.detail.hledej = e.target.value; kresliVyberMand(); }
  if (e.target.id === 'd-nazev') P.detail.nazev = e.target.value;
  if (e.target.id === 'd-pozn') P.detail.pozn = e.target.value;
  if (e.target.id === 'r-nazev') doplnPodleNazvu();
  if (e.target.id === 'r-castka') { $('#r-chyba').hidden = true; kresliNapovedu(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  const f = { 'f-kdy': 'kdy', 'f-kat': 'kat', 'f-os': 'os', 'f-kdo': 'kdo', 'f-mand': 'mand', 'f-raz': 'razeni' }[t.id];
  if (f) { P[f] = t.value; P.zobrazeno = 120; t.blur(); kresli(); }
  if (t.id === 'v-rok') { P.rok = t.value; t.blur(); kresli(); }
  if (t.id === 'm-kdy') { P.mKdy = t.value; t.blur(); kresli(); }
  if (t.id === 'v-kdy') { P.vKdy = t.value; t.blur(); kresli(); }
  if (t.id === 'd-rozsah') P.detail.rozsah = t.value;
  if (t.id === 'del-kat') { P.detail.kat = t.value; kresliDeleni(); }
  if (t.dataset.castKat) {   /* podle kategorie se nabídne i osoba, dokud ji uživatel nevybere sám */
    const x = P.detail.casti[+t.dataset.castKat], o = t.value && D.kat[t.value].os;
    x.kat = t.value || P.detail.zaklad.kat;
    if (!x.osVybrana) { x.os = !t.value || x.kat === P.detail.zaklad.kat ? P.detail.zaklad.os : D.osoby[o] ? o : osobaKarty(D.podleId[P.detail.id].t.w) || P.detail.zaklad.os; t.closest('fieldset').querySelectorAll('.osoby button').forEach(q => q.setAttribute('aria-pressed', q.dataset.v === x.os)); }
    okno.querySelector(`[data-cast-mand="${t.dataset.castKat}"]`).innerHTML = volbaCasti(+t.dataset.castKat);
  }
  if (t.id === 'del-pam') P.detail.pamatovat = t.checked;
  if (t.id === 'r-vyber') { P.detail.vyber = t.value; $('#r-chyba').hidden = true; kresliNapovedu(); }
  if (t.id === 'r-datum') kresliPuvod();
  if (t.dataset.zVyberu && t.value) { const h = priradVyberu(t.dataset.zVyberu, t.value); t.blur(); otevriCekajici(h); }
  if (t.id === 'r-kat') { const p = P.detail; p.kat = t.value; p.katVybrana = !!t.value; if (t.value && D.kat[t.value].d !== 'x') { p.smer = D.kat[t.value].d; vyznac('r-smer', p.smer); } doplnPodleNazvu(); }
  if (t.matches('.soubory') && t.files.length) { const s = [...t.files]; t.blur(); nahraj(s); t.value = ''; }
  if (t.dataset.zarad && t.value) {
    const k = t.dataset.zarad, puv = puvodni('pravidla', k), r = D.klice[k][0], kat = t.value;
    t.blur();
    if (!P.hotove.includes(k)) P.hotove.push(k);
    if (uloz('pravidla', { [k]: { c: kat } })) hlaska(`${r.jmeno}: ${D.kat[kat].n}`, () => uloz('pravidla', { [k]: puv }));
  }
  if (t.dataset.pozn) ulozPoznamku(t);
  if (t.dataset.lim) { const n = Math.round(+t.value.replace(/[^\d]/g, '')); uloz('kategorie', { [t.dataset.lim]: { lim: n || 0 } }); hlaska(n ? `Limit ${kc(n)} uložený.` : 'Limit zrušený.'); }
  if (t.dataset.karta) { const o = t.value; t.blur(); if (uloz('karty', { [t.dataset.karta]: { o: o || null, n: null } })) hlaska(o ? `Karta •••• ${t.dataset.karta}: ${D.osoby[o].n}` : 'Karta je bez jména.'); prekresliNahravani(); }
  if (t.dataset.osoba) { const n = t.value.trim(); if (n) uloz('osoby', { [t.dataset.osoba]: { n } }); else t.value = D.osoby[t.dataset.osoba].n; }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('.poznamka input')) e.target.blur(); });
okno.addEventListener('cancel', e => { if (P.detail?.zpet) { e.preventDefault(); AKCE.zavri(); } });
document.addEventListener('focusout', () => setTimeout(() => { if (P.cekaKresleni) kresli(); }, 0));

/* bublina s čísly u grafů */
const tip = $('#tip');
const ukazTip = e => {
  const el = e.target.closest?.('[data-tip]');
  if (!el) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect(), s = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - s.width - 8, r.left + r.width / 2 - s.width / 2)) + 'px';
  const nad = r.top - s.height - 8, pod = r.bottom + 8;
  tip.style.top = (nad > 0 ? nad : Math.max(8, Math.min(innerHeight - s.height - 8, pod))) + 'px';
};
document.addEventListener('pointerover', ukazTip);
document.addEventListener('focusin', ukazTip);
document.addEventListener('scroll', () => { tip.hidden = true; }, true);

/* ---------- 9. Start ---------- */
const zAdresy = () => { const a = location.hash.slice(1); return POD_POHYBY.includes(a) || ZALOZKY.some(x => x[0] === a) ? a : 'prehled'; };
try { history.scrollRestoration = 'manual'; } catch {}   /* posunutí si řeší uschovejPohled */
addEventListener('hashchange', () => {
  const a = zAdresy(), cil = navrat;
  navrat = '';
  if (a === P.adresa) return;
  if (okno.open) { okno.close(); location.hash = P.adresa; return; }   /* krok zpět nejdřív zavře otevřené okno */
  if (cil && a !== cil) { location.hash = cil; return; }               /* předchozí obrazovka byla jiná, než slibuje tlačítko */
  uschovejPohled();
  obnovPohled(a);
});

function start(ulozeno) {
  const { detail, ...zbytek } = ulozeno || {};
  Object.assign(P, zbytek, { detail: null, cekaKresleni: false });
  prepocti();
  if (location.hash && zAdresy() !== P.adresa) obnovPohled(zAdresy()); else kresli();
  pripoj().then(() => { if (detail && detail.druh === 'tx') { const cekej = setInterval(() => { if (D.podleId[detail.id]) { clearInterval(cekej); otevriDetail(detail.id, detail); } }, 300); setTimeout(() => clearInterval(cekej), 8000); } });
}
const hot = window.claude && window.claude.hot;
hot?.snapshot?.(() => ({ ...P, detail: okno.open && P.detail?.druh === 'tx' ? P.detail : null }));
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
