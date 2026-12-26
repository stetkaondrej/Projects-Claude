/* ==========================================================================
   APLIKACE: co je vidět na obrazovce a co se stane po klepnutí
   --------------------------------------------------------------------------
   1. Pomůcky   2. Databáze   3. Přehled   4. Pohyby   5. Vyhodnocení
   6. Nastavení   7. Okno s detailem platby   8. Klepnutí a psaní   9. Start
   ========================================================================== */
{
/* ---------- 1. Pomůcky ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ZALOZKY = [['prehled', 'Přehled', 'chart-pie'], ['pohyby', 'Pohyby', 'list'], ['vyhodnoceni', 'Vyhodnocení', 'chart-column'], ['nastaveni', 'Nastavení', 'settings']];

/* P = co má uživatel právě otevřené */
const P = {
  zalozka: 'prehled', obdobi: '', rok: '',
  hledej: '', kat: '', kdo: '', kdy: '', klic: '', zobrazeno: 120, razeni: 'datum',
  detail: null, cekaKresleni: false
};
let db = null, stazeni = null, stav = 'nacitam', upozorneni = '';

const barva = g => `var(--g-${g || 'nic'})`;
const znak = k => `<span class="znak" style="--c:${barva(k.g)}">${ikona(k.i)}</span>`;
const mnoz = (n, a, b, c) => `${NF0.format(n)}\u00a0${n === 1 ? a : n > 1 && n < 5 ? b : c}`;
const plateb = n => mnoz(n, 'platba', 'platby', 'plateb');

let casHlasky;
function hlaska(text, zpet) {
  const h = $('#hlaska');
  h.innerHTML = `<span>${esc(text)}</span>` + (zpet ? `<button data-a="zpet">${ikona('undo-2')}Zpět</button>` : '');
  hlaska.zpet = zpet;
  h.hidden = false;
  clearTimeout(casHlasky);
  casHlasky = setTimeout(() => { h.hidden = true; }, zpet ? 9000 : 5000);
}

/* ---------- 2. Databáze ---------- */
const DOKUMENTY = ['kategorie', 'pravidla', 'zmeny', 'karty'];
const existuje = {}, ceka = {}, fronta = {};
let nastaveniNactena = false;
for (const d of DOKUMENTY) { ceka[d] = []; fronta[d] = Promise.resolve(); }

const slij = (cil, cast) => { for (const [k, v] of Object.entries(cast)) if (v === null) delete cil[k]; else cil[k] = { ...(cil[k] || {}), ...v }; };

/* pro tlačítko Zpět: vrátí přesně to, co tam bylo předtím */
const puvodni = (dok, k) => S[dok][k] ? { c: null, n: null, ...S[dok][k] } : null;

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

function obnov() { prepocti(); vychoziObdobi(); kresli(); }

function vychoziObdobi() {
  if (!P.obdobi || (P.obdobi.length === 7 && !D.mesice.includes(P.obdobi))) P.obdobi = D.uplne.at(-1) || D.mesice.at(-1) || '';
  if (!P.rok) P.rok = (D.uplne.at(-1) || P.obdobi).slice(0, 4);
}

async function pripoj() {
  const use = n => window.claude && claude.use ? claude.use(n).catch(() => null) : Promise.resolve(null);
  use('downloads').then(d => { stazeni = d; });
  db = await use('db');
  if (!db) { stav = 'bezdb'; kresli(); return; }
  const cekam = setTimeout(() => { upozorneni = 'Databáze zatím neodpovídá. Data se doplní, jakmile bude dostupná.'; kresli(); }, 10000);
  const hotovo = { vypisy: false, nastaveni: false };
  const prislo = (co, snap) => {
    if (!snap.metadata.fromCache) hotovo[co] = true;
    if (hotovo.vypisy && hotovo.nastaveni) { clearTimeout(cekam); upozorneni = ''; stav = 'ok'; }
    else if (Object.keys(S.vypisy).length) stav = 'ok';
    obnov();
  };
  const chyba = () => { clearTimeout(cekam); upozorneni = 'Spojení s databází se přerušilo. Obnov stránku.'; if (stav === 'nacitam') stav = 'ok'; kresli(); };
  db.collection('vypisy').onSnapshot(s => {
    S.vypisy = Object.fromEntries(s.docs.map(d => [d.id, d.data()]).filter(([, v]) => v && Array.isArray(v.tx)));
    prislo('vypisy', s);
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
function kresli() {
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
    nav.innerHTML = ZALOZKY.map(([id, n, i]) => `<a href="#${id}" ${P.zalozka === id ? 'aria-current="page"' : ''}>${ikona(i)}<span>${n}</span>${id === 'pohyby' && nez ? `<b class="odznak" title="K zařazení">${nez}</b>` : ''}</a>`).join('');
  }
  const [pas, obsah] = stav === 'ok' && D.tx.length ? ({ prehled, pohyby, vyhodnoceni, nastaveni }[P.zalozka])()
    : stav === 'ok' ? prazdno() : stav === 'bezdb' ? bezDb() : [`<p class="velky">Načítám data…</p>`, ''];
  $('#pas').innerHTML = pas;
  $('#obsah').innerHTML = (upozorneni ? `<p class="pozor">${ikona('triangle-alert')}${esc(upozorneni)}</p>` : '') + obsah;
  if (P.zalozka === 'pohyby' && $('#seznam')) kresliSeznam();
  const vybrany = $('.sloupce [aria-pressed=true]');
  if (vybrany) { const s = vybrany.closest('.sloupce'); s.scrollLeft = vybrany.offsetLeft - s.clientWidth + 90; }
}

const prazdno = () => P.zalozka === 'nastaveni' ? nastaveni() : [
  `<p class="velky">Začni nahráním výpisu</p><p class="podtitul">Aplikace přečte PDF výpis z České spořitelny, rozdělí platby do kategorií a spočítá měsíce.</p>`,
  `<section class="uzky">${nahravani()}<p class="tlumene">Čekáš tu data, která sem nahrál někdo jiný? Vidí je jen vlastník a lidé, které pozval jako editory.</p></section>`];
const bezDb = () => [`<p class="velky">Data teď nejdou načíst</p>`, `<section class="uzky"><p>Rozpočet je uložený v soukromé databázi této stránky. Otevři stránku v Claude a přihlas se účtem, který k ní má přístup.</p></section>`];

/* ---------- 3. Přehled ---------- */
function prehled() {
  const rok = P.obdobi.length === 4, o = P.obdobi;
  const tx = txObdobi(o), s = rok ? souhrn(tx) : D.mes[o];
  const mesicu = rok ? D.uplne.filter(m => m.startsWith(o)).length : 1;
  const uplny = rok || D.uplne.includes(o);
  const roky = [...new Set(D.uplne.map(m => m.slice(0, 4)))];
  const i = rok ? roky.indexOf(o) : D.mesice.indexOf(o), rada = rok ? roky : D.mesice;
  const rozdil = s.utraceno - D.prumer.utraceno;

  const max = Math.max(...D.mesice.map(m => D.mes[m].utraceno), 1);
  const sloupce = D.mesice.map(m => {
    const v = D.mes[m], u = D.uplne.includes(m);
    return `<button data-a="mesic" data-v="${m}" aria-pressed="${rok ? m.startsWith(o) && u : m === o}" class="${u ? '' : 'neuplny'}"
      data-tip="${esc(`${nazevMesice(m)}\nVýdaje ${kc(v.utraceno)}\nPříjmy ${kc(v.prijmy)}${u ? '' : '\nNeúplný měsíc, chybí část výpisů'}`)}"
      aria-label="${esc(`${nazevMesice(m)}, výdaje ${kc(v.utraceno)}`)}"><i style="height:${Math.max(2, v.utraceno / max * 100)}%"></i><span>${MESK[+m.slice(5) - 1]}</span></button>`;
  }).join('');

  const pas = `
    <div class="obdobi">
      <button data-a="posun" data-v="${rada[i - 1] || ''}" ${i > 0 ? '' : 'disabled'} aria-label="Předchozí">${ikona('chevron-left')}</button>
      <strong>${nazevMesice(o)}</strong>
      <button data-a="posun" data-v="${rada[i + 1] || ''}" ${i < rada.length - 1 ? '' : 'disabled'} aria-label="Další">${ikona('chevron-right')}</button>
      <div class="prepinac"><button data-a="rezim" data-v="mesic" aria-pressed="${!rok}">Měsíc</button><button data-a="rezim" data-v="rok" aria-pressed="${rok}">Rok</button></div>
    </div>
    <div class="hrdina">
      <div>
        <p class="popis">${rok ? `Utraceno za ${mnoz(mesicu, 'úplný měsíc', 'úplné měsíce', 'úplných měsíců')}` : 'Utraceno'}${uplny ? '' : ' (neúplný měsíc)'}</p>
        <p class="castka">${kc(s.utraceno)}</p>
        <dl>
          <div><dt>Příjmy</dt><dd>${kc(s.prijmy)}</dd></div>
          <div><dt>${s.zbylo < 0 ? 'Chybělo' : 'Zbylo'}</dt><dd>${kc(Math.abs(s.zbylo))}</dd></div>
          ${rok ? `<div><dt>Měsíční průměr</dt><dd>${kc(s.utraceno / mesicu)}</dd></div>`
            : uplny ? `<div><dt>Proti průměru</dt><dd>${rozdil > 0 ? '+' : ''}${kc(rozdil)}</dd></div>` : ''}
        </dl>
      </div>
      <div class="graf"><div class="sloupce" style="--prumer:${D.prumer.utraceno / max}">${sloupce}<em></em></div><small>Přerušovaná čára: měsíční průměr ${kc(D.prumer.utraceno)}</small></div>
    </div>`;

  /* pruh podle skupin */
  const g = Object.keys(SKUPINY).map(id => [id, Math.max(0, s.g[id] || 0)]).filter(x => x[1] > 0);
  const gs = soucet(g, x => x[1]) || 1;
  const pruh = `<div class="pruh">${g.map(([id, c]) => `<i style="flex:${c / gs};--c:${barva(id)}" data-tip="${esc(`${SKUPINY[id]}\n${kc(c)} · ${Math.round(c / gs * 100)} %`)}" tabindex="0" aria-label="${esc(`${SKUPINY[id]} ${kc(c)}`)}"></i>`).join('')}</div>
    <ul class="legenda">${g.map(([id, c]) => `<li><i style="--c:${barva(id)}"></i>${SKUPINY[id]} <b>${Math.round(c / gs * 100)}&nbsp;%</b></li>`).join('')}</ul>`;

  /* seznam kategorií */
  const kat = Object.entries(s.kat).filter(([k]) => D.kat[k].d === 'v').sort((a, b) => b[1].c - a[1].c);
  const maxK = Math.max(...kat.map(([k, v]) => Math.max(v.c / mesicu, D.prumer.kat[k] || 0, D.kat[k].lim || 0)), 1);
  const radky = kat.map(([k, v]) => {
    const c = D.kat[k], mes = v.c / mesicu, pr = D.prumer.kat[k] || 0, lim = c.lim || 0;
    const pozn = v.c < 0 ? 'vrátilo se víc, než se utratilo' : lim ? (mes > lim ? `<b class="pres">${ikona('triangle-alert')}o ${kc(mes - lim)} přes limit</b>` : `do limitu zbývá ${kc(lim - mes)}`)
      : rok ? `průměrně ${kc(mes)} měsíčně` : uplny ? `průměr ${kc(pr)}` : '';
    return `<li><button data-a="kategorie" data-v="${k}">${znak(c)}<span class="nazev">${esc(c.n)}</span><b class="kolik">${kc(v.c)}</b>
      <span class="drah"><i style="width:${Math.max(0, mes / maxK * 100)}%;--c:${barva(c.g)}"></i>${lim ? `<u class="lim" style="left:${lim / maxK * 100}%"></u>` : !rok && pr > 0 ? `<u style="left:${pr / maxK * 100}%"></u>` : ''}</span>
      <small>${plateb(v.n)}</small><small class="vpravo">${pozn}</small></button></li>`;
  }).join('');
  const prijmy = Object.entries(s.kat).filter(([k]) => D.kat[k].d === 'p').sort((a, b) => b[1].c - a[1].c)
    .map(([k, v]) => `<li><button data-a="kategorie" data-v="${k}">${znak(D.kat[k])}<span class="nazev">${esc(D.kat[k].n)}</span><b class="kolik">${kc(v.c)}</b><small>${mnoz(v.n, 'příjem', 'příjmy', 'příjmů')}</small></button></li>`).join('');

  const obsah = `${kZarazeniKarta()}<div class="dva">
    <section><h2>Kam peníze šly</h2>${pruh}<ul class="kategorie">${radky}</ul>
      ${rok ? '' : `<p class="tlumene">Svislá čárka na pruhu je měsíční průměr. Když má kategorie limit, ukazuje čárka limit.</p>`}</section>
    <aside>${postrehy(o, s, uplny && !rok)}
      <section><h2>Příjmy</h2><ul class="kategorie">${prijmy || '<li class="tlumene">V tomto období žádné.</li>'}</ul></section></aside></div>`;
  return [pas, obsah];
}

function kZarazeniKarta() {
  if (!D.nezarazene.length) return '';
  const n = new Set(D.nezarazene.map(r => r.klic)).size;
  return `<section class="ukol"><div><h2>${mnoz(n, 'příjemce čeká', 'příjemci čekají', 'příjemců čeká')} na zařazení</h2>
    <p>Celkem ${kc(-soucet(D.nezarazene, r => r.a))}. Kategorii vybereš jednou, platí i pro další platby.</p></div>
    <button class="hlavni" data-a="zaradit">Zařadit</button></section>`;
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
  const nej = txObdobi(o).filter(r => r.druh === 'v').sort((a, c) => a.a - c.a)[0];
  if (nej) b.push(['receipt', `Největší platba: ${nej.jmeno}, ${kc(-nej.a)}`, '', nej.id]);
  return b.length ? `<section><h2>Čeho si všimnout</h2><ul class="postrehy">${b.map(([i, t, k, id]) => `<li><button data-a="${id ? 'detail' : 'kategorie'}" data-v="${id || k}">${ikona(i)}<span>${esc(t)}</span></button></li>`).join('')}</ul></section>` : '';
}

/* ---------- 4. Pohyby ---------- */
const volby = (pole, vybrano) => pole.map(([v, n]) => `<option value="${esc(v)}" ${v === vybrano ? 'selected' : ''}>${esc(n)}</option>`).join('');
const katVolby = (vybrano, prvni) => (prvni ? `<option value="">${prvni}</option>` : '')
  + Object.entries(SKUPINY).map(([g, n]) => `<optgroup label="${n}">${volby(Object.values(D.kat).filter(k => k.d === 'v' && k.g === g).map(k => [k.id, k.n]), vybrano)}</optgroup>`).join('')
  + `<optgroup label="Příjmy">${volby(Object.values(D.kat).filter(k => k.d === 'p').map(k => [k.id, k.n]), vybrano)}</optgroup>`
  + `<optgroup label="Mimo rozpočet">${volby(Object.values(D.kat).filter(k => k.d === 'x').map(k => [k.id, k.n]), vybrano)}</optgroup>`;

function pohyby() {
  const nez = new Set(D.nezarazene.map(r => r.klic)).size;
  const roky = [...new Set(D.uplne.map(m => m.slice(0, 4)))].reverse();
  const pas = `<div class="nadpisradek"><h2 class="velky">Pohyby</h2>
      <div class="prepinac"><button data-a="seznam-vse" aria-pressed="${P.kat !== 'nezarazeno'}">Všechny</button><button data-a="zaradit" aria-pressed="${P.kat === 'nezarazeno'}">K zařazení${nez ? ` (${nez})` : ''}</button></div></div>
    <label class="hledani">${ikona('search')}<input id="hledej" type="search" placeholder="Obchod, zpráva, částka…" value="${esc(P.hledej)}" autocomplete="off" aria-label="Hledat v pohybech"></label>`;
  const obsah = `<div class="filtry">
      <select id="f-kdy" aria-label="Období"><option value="">Celá historie</option>${volby([...roky.map(r => [r, 'Rok ' + r + ' (úplné měsíce)']), ...[...D.mesice].reverse().map(m => [m, nazevMesice(m)])], P.kdy)}</select>
      <select id="f-kat" aria-label="Kategorie">${katVolby(P.kat, 'Všechny kategorie')}</select>
      <select id="f-kdo" aria-label="Kdo platil"><option value="">Všichni</option>${volby([...new Set(D.tx.map(r => r.kdo))].sort().map(k => [k, k]), P.kdo)}</select>
      <select id="f-raz" aria-label="Řazení">${volby([['datum', 'Podle data'], ['castka', 'Podle částky']], P.razeni)}</select>
    </div><div id="seznam"></div>`;
  return [pas, obsah];
}

function vyber() {
  const h = norm(P.hledej).split(' ').filter(Boolean);
  let tx = P.kdy ? txObdobi(P.kdy) : D.tx;
  tx = tx.filter(r => (!P.kat || r.kat === P.kat) && (!P.kdo || r.kdo === P.kdo) && (!P.klic || r.klic === P.klic) && h.every(x => r.hledat.includes(x)));
  return P.razeni === 'castka' ? [...tx].sort((a, b) => Math.abs(b.a) - Math.abs(a.a)) : tx;
}

const radekTx = (r, datum) => `<li><button data-a="detail" data-v="${r.id}">${znak(D.kat[r.kat])}<span class="nazev">${esc(r.jmeno)}</span><b class="kolik ${r.a > 0 ? 'plus' : ''}">${r.a > 0 ? '+' : ''}${kc(r.a)}</b>
  <small>${esc([datum ? denText(r.d) : '', D.kat[r.kat].n, r.t.x && r.t.x !== r.jmeno ? r.t.x.slice(0, 60) : r.t.l || ''].filter(Boolean).join(' · '))}</small><small class="vpravo">${r.t.w ? esc(r.kdo) : ''}</small></button></li>`;

function kresliSeznam() {
  const tx = vyber(), el = $('#seznam');
  if (P.kat === 'nezarazeno' && !P.klic) { el.innerHTML = kZarazeni(tx); return; }
  const v = tx.filter(r => r.druh === 'v'), p = tx.filter(r => r.druh === 'p');
  const casti = [plateb(tx.length), v.length ? 'výdaje ' + kc(-soucet(v, r => r.a)) : '', p.length ? 'příjmy ' + kc(soucet(p, r => r.a)) : ''].filter(Boolean).join(' · ');
  const uk = tx.slice(0, P.zobrazeno);
  let html = '', den = '';
  if (P.razeni === 'castka') html = `<ul class="kategorie">${uk.map(r => radekTx(r, true)).join('')}</ul>`;
  else for (const r of uk) {
    if (r.d !== den) { html += `${den ? '</ul>' : ''}<h3>${denText(r.d)}</h3><ul class="kategorie">`; den = r.d; }
    html += radekTx(r);
  }
  if (den) html += '</ul>';
  const filtr = P.klic ? `<button class="cip" data-a="zrus-klic">${esc(D.klice[P.klic]?.[0].jmeno || '')}${ikona('x')}</button>` : '';
  el.innerHTML = `<p class="souhrn">${filtr}<span>${casti}</span></p>${html || '<p class="tlumene">Tomuto výběru neodpovídá žádná platba.</p>'}`
    + (tx.length > uk.length ? `<button class="vedlejsi siroke" data-a="dalsi">Zobrazit dalších ${Math.min(200, tx.length - uk.length)}</button>` : '');
}

/* Nezařazené platby seskupené podle příjemce */
function kZarazeni(tx) {
  if (!tx.length) return `<p class="prazdno">${ikona('check')}Všechno je zařazené.</p>`;
  const sk = {};
  for (const r of tx) (sk[r.klic] ??= []).push(r);
  const s = Object.entries(sk).sort((a, b) => soucet(a[1], r => r.a) - soucet(b[1], r => r.a));
  return `<p class="souhrn"><span>Vyber kategorii. Uloží se hned a použije se na všechny platby stejnému příjemci, i v budoucích výpisech.</span></p>
    <ul class="inbox">${s.map(([k, r]) => {
      const zpravy = [...new Set(r.map(x => x.t.x || x.t.l).filter(Boolean))].slice(0, 2).join(', ');
      return `<li><button data-a="klic" data-v="${esc(k)}"><span class="nazev">${esc(r[0].jmeno)}</span><b class="kolik">${kc(soucet(r, x => x.a))}</b>
        <small>${plateb(r.length)}, naposledy ${denText(r[0].d)}${zpravy ? ' · ' + esc(zpravy) : ''}</small></button>
        <select data-zarad="${esc(k)}" id="z-${esc(k)}" aria-label="Kategorie pro ${esc(r[0].jmeno)}">${katVolby('', 'Vybrat kategorii…')}</select></li>`;
    }).join('')}</ul>`;
}

/* ---------- 5. Vyhodnocení ---------- */
function vyhodnoceni() {
  const roky = [...new Set(D.uplne.map(m => m.slice(0, 4)))];
  if (!roky.length) return [`<p class="velky">Vyhodnocení</p>`, `<p class="tlumene">Vyhodnocení se objeví, až budou nahrané výpisy ze všech účtů aspoň za jeden celý měsíc.</p>`];
  if (!roky.includes(P.rok)) P.rok = roky.at(-1);
  const mes = D.uplne.filter(m => m.startsWith(P.rok)), n = mes.length, tx = txObdobi(P.rok), s = souhrn(tx);
  const minus = mes.filter(m => D.mes[m].zbylo < 0).length;
  const pas = `<div class="nadpisradek"><h2 class="velky">${s.zbylo >= 0 ? `V roce ${P.rok} zbývalo měsíčně ${kc(s.zbylo / n)}` : `V roce ${P.rok} chybělo měsíčně ${kc(-s.zbylo / n)}`}</h2>
    ${roky.length > 1 ? `<select id="v-rok" aria-label="Rok">${volby(roky.map(r => [r, r]), P.rok)}</select>` : ''}</div>
    <dl><div><dt>Výdaje měsíčně</dt><dd>${kc(s.utraceno / n)}</dd></div><div><dt>Příjmy měsíčně</dt><dd>${kc(s.prijmy / n)}</dd></div><div><dt>Měsíce s mínusem</dt><dd>${minus} z ${n}</dd></div></dl>
    <p class="podtitul">Počítá se ${mnoz(n, 'úplný měsíc', 'úplné měsíce', 'úplných měsíců')}. Převody mezi vlastními účty a spoření se do výdajů nepočítají.</p>`;

  /* graf příjmy a výdaje */
  const max = Math.max(...mes.flatMap(m => [D.mes[m].utraceno, D.mes[m].prijmy]));
  const krok = [10, 20, 25, 50, 100, 200, 250, 500, 1000].map(x => x * 1000).find(x => max / x <= 5) || 1e6, vrch = Math.ceil(max / krok) * krok;
  const cary = Array.from({ length: vrch / krok + 1 }, (_, i) => `<span style="bottom:${i * krok / vrch * 100}%">${i ? tis(i * krok) : '0'}</span>`).join('');
  const graf = `<div class="osa"><div class="cary">${cary}</div><div class="dvojice">${mes.map(m => { const v = D.mes[m];
    return `<button data-a="mesic-detail" data-v="${m}" data-tip="${esc(`${nazevMesice(m)}\nPříjmy ${kc(v.prijmy)}\nVýdaje ${kc(v.utraceno)}\n${v.zbylo < 0 ? 'Chybělo' : 'Zbylo'} ${kc(Math.abs(v.zbylo))}`)}" aria-label="${esc(`${nazevMesice(m)}: příjmy ${kc(v.prijmy)}, výdaje ${kc(v.utraceno)}`)}">
      <i class="prijem" style="height:${v.prijmy / vrch * 100}%"></i><i class="vydaj" style="height:${v.utraceno / vrch * 100}%"></i><span>${MESK[+m.slice(5) - 1]}</span></button>`; }).join('')}</div></div>
    <ul class="legenda"><li><i style="--c:var(--prijem)"></i>Příjmy</li><li><i style="--c:var(--vydaj)"></i>Výdaje</li></ul>`;

  /* tabulka kategorie × měsíc: čím sytější políčko, tím víc nad obvyklou útratou */
  const kat = Object.keys(s.kat).filter(k => D.kat[k].d === 'v').sort((a, b) => s.kat[b].c - s.kat[a].c);
  const hlava = `<tr><th class="name">Kategorie</th>${mes.map(m => `<th>${MESK[+m.slice(5) - 1]}</th>`).join('')}<th>Průměr</th><th>Celkem</th></tr>`;
  const telo = kat.map(k => {
    const h = mes.map(m => D.mes[m].kat[k]?.c || 0), mx = Math.max(...h, 1);
    return `<tr><th class="name">${esc(D.kat[k].n)}</th>${h.map((c, i) => `<td class="tepl"><button data-a="bunka" data-v="${k}" data-m="${mes[i]}" style="--s:${Math.round(Math.max(0, c) / mx * 62)}%" ${c ? '' : 'disabled'}>${c ? NF0.format(Math.round(c)).replace('-', '−') : '·'}</button></td>`).join('')}<td><b>${NF0.format(Math.round(s.kat[k].c / n))}</b></td><td>${NF0.format(Math.round(s.kat[k].c))}</td></tr>`;
  }).join('');
  const radekSouctu = (nazev, f) => `<tr><th class="name">${nazev}</th>${mes.map(m => `<td>${NF0.format(Math.round(f(D.mes[m]))).replace('-', '−')}</td>`).join('')}<td><b>${NF0.format(Math.round(f(s) / n)).replace('-', '−')}</b></td><td>${NF0.format(Math.round(f(s))).replace('-', '−')}</td></tr>`;
  const tabulka = `<div class="scroll" tabindex="0"><table><thead>${hlava}</thead><tbody>${telo}</tbody><tfoot>${radekSouctu('Výdaje', x => x.utraceno)}${radekSouctu('Příjmy', x => x.prijmy)}${radekSouctu('Rozdíl', x => x.zbylo)}</tfoot></table></div>`;

  /* žebříčky */
  const zebricek = (skup, f, akce, kolik) => {
    const m = {};
    for (const r of tx) if (r.druh === 'v') { const e = m[f(r)] ??= { c: 0, n: 0, r }; e.c -= r.a; e.n++; }
    const s = Object.entries(m).sort((a, b) => b[1].c - a[1].c).filter(x => x[1].c > 0).slice(0, kolik), mx = s[0]?.[1].c || 1;
    return `<ul class="zebricek">${s.map(([k, e]) => `<li><button data-a="${akce}" data-v="${esc(k)}"><span class="nazev">${esc(skup === 'klic' ? e.r.jmeno : k)}</span><b class="kolik">${kc(e.c)}</b><span class="drah"><i style="width:${e.c / mx * 100}%"></i></span><small>${plateb(e.n)}</small></button></li>`).join('')}</ul>`;
  };
  const prav = pravidelne(), pod = podezrele(), ps = soucet(prav, p => p.castka);
  const nejmene = kat.length ? s.kat : {};
  const nejasne = (nejmene.revolut?.c || 0) + (nejmene.hotovost?.c || 0) + (nejmene.nezarazeno?.c || 0);

  const obsah = `
    <section><h2>Příjmy a výdaje po měsících</h2>${graf}</section>
    <section><h2>Kategorie po měsících</h2>${tabulka}<p class="tlumene">V korunách. Čím sytější políčko, tím blíž nejdražšímu měsíci dané kategorie. Klepnutím na částku otevřeš platby.</p></section>
    <div class="dva"><section><h2>Komu platíte nejvíc</h2>${zebricek('klic', r => r.klic, 'klic-rok', 12)}</section>
    <div><section><h2>Kdo platil</h2>${zebricek('kdo', r => r.kdo, 'kdo-rok', 8)}
      <p class="tlumene">Rozdělené podle karty, kterou se platilo. Převody a trvalé příkazy z účtu nejsou nikomu přiřazené.</p></section>
      ${nejasne > 0 ? `<section><h2>Co není vidět</h2><p>${kc(nejasne)} (${Math.round(nejasne / s.utraceno * 100)} % výdajů) jsou výběry hotovosti, dobití Revolutu a nezařazené platby. U nich výpis neříká, za co se utratilo.</p></section>` : ''}</div></div>
    ${pod.length ? `<section><h2>K prověření</h2><ul class="proverit">${pod.slice(0, 8).map(p => `<li><button data-a="klic" data-v="${esc(p.klic)}">${ikona('triangle-alert')}<span class="nazev">${esc(p.nadpis)}</span><small>${esc(p.text)} Naposledy ${denText(p.d)}.</small></button></li>`).join('')}</ul></section>` : ''}
    <section><h2>Pravidelné platby</h2><p>Zhruba ${kc(ps)} měsíčně, tedy ${kc(ps * 12)} ročně. Vybrané jsou platby, které se opakují skoro každý měsíc v podobné výši.</p>
      <ul class="kategorie sloupcove">${prav.map(p => `<li><button data-a="klic" data-v="${esc(p.klic)}">${znak(D.kat[p.kat])}<span class="nazev">${esc(p.jmeno)}</span><b class="kolik">${kc(p.castka)}</b><small>${esc(D.kat[p.kat].n)}</small><small class="vpravo">${kc(p.castka * 12)} ročně</small></button></li>`).join('')}</ul></section>`;
  return [pas, obsah];
}

/* ---------- 6. Nastavení ---------- */
let vysledkyNahrani = [];
const nahravani = () => `<label class="nahrat">${ikona('upload')}<b>Nahrát výpisy v PDF</b><span>Česká spořitelna, běžný účet i kreditní karta. Můžeš vybrat víc souborů najednou.</span><input id="soubory" type="file" accept="application/pdf,.pdf" multiple></label>
  <ul id="vysledky" class="vysledky">${vysledkyNahrani.map(v => `<li class="${v.druh}">${ikona({ ok: 'check', stejny: 'file-text', chyba: 'triangle-alert' }[v.druh] || 'file-text')}<span>${esc(v.text)}</span></li>`).join('')}</ul>`;

function nastaveni() {
  const pas = `<h2 class="velky">Nastavení</h2><p class="podtitul">Výpisy, kategorie s limity, karty a pravidla pro zařazování.</p>`;
  const vyp = [...(D.vypisy || [])].reverse();
  const karty = [...new Set((D.tx || []).map(r => r.t.w).filter(Boolean))].map(w => { const r = D.tx.filter(x => x.t.w === w); return { w, n: r.length, od: r.at(-1).d, do: r[0].d, typ: r[0].typ }; });
  const prav = Object.entries(S.pravidla).filter(([, p]) => p && p.c && D.kat[p.c]).map(([k, p]) => [k, p, D.klice[k]?.[0]]).sort((a, b) => (a[2]?.jmeno || a[0]).localeCompare(b[2]?.jmeno || b[0], 'cs'));
  const obsah = `<div class="dva"><div>
    <section><h2>Výpisy</h2>${nahravani()}
      ${vyp.length ? `<details><summary>${mnoz(vyp.length, 'nahraný výpis', 'nahrané výpisy', 'nahraných výpisů')}</summary><ul class="radky">${vyp.map(v => `<li><span><b>${v.typ === 'karta' ? 'Kreditní karta' : 'Běžný účet'}</b><small>${denText(v.od)} až ${denText(v.do)} · ${mnoz(v.tx.length, 'pohyb', 'pohyby', 'pohybů')} · ${v.sedi ? 'zůstatek sedí' : 'zůstatek nesedí'}</small></span><button class="ikonove" data-a="smaz-vypis" data-v="${esc(v.id)}" aria-label="Smazat výpis">${ikona('trash-2')}</button></li>`).join('')}</ul></details>` : ''}
      <button class="vedlejsi" data-a="csv">${ikona('download')}Stáhnout vše do CSV (Excel)</button></section>
    <section><h2>Karty</h2><p class="tlumene">Podle jména u karty se počítá, kdo kolik zaplatil.</p>
      <ul class="radky">${karty.map(k => `<li><label for="karta-${k.w}"><b>•••• ${k.w}</b><small>${k.typ === 'karta' ? 'kreditní' : 'debetní'} · ${plateb(k.n)} · ${denText(k.od)} až ${denText(k.do)}</small></label><input id="karta-${k.w}" data-karta="${k.w}" value="${esc(S.karty[k.w]?.n || '')}" placeholder="Jméno" maxlength="30"></li>`).join('')}</ul></section>
    <section><h2>Tvoje pravidla</h2><p class="tlumene">${prav.length ? `${mnoz(prav.length, 'pravidlo má', 'pravidla mají', 'pravidel má')} přednost před automatickým zařazením.` : 'Vzniknou, když platbu zařadíš do kategorie pro celého příjemce.'}</p>
      ${prav.length ? `<details><summary>Zobrazit pravidla</summary><ul class="radky">${prav.map(([k, p, r]) => `<li><span><b>${esc(p.n || r?.jmeno || k.slice(2))}</b><small>${esc(D.kat[p.c].n)} · ${plateb(D.klice[k]?.length || 0)}</small></span><button class="ikonove" data-a="smaz-pravidlo" data-v="${esc(k)}" aria-label="Smazat pravidlo">${ikona('trash-2')}</button></li>`).join('')}</ul></details>` : ''}</section>
    </div><div><section><h2>Kategorie a měsíční limity</h2><p class="tlumene">Limit je nepovinný. Přehled pak ukáže, kolik do něj zbývá.</p>
      ${Object.entries(SKUPINY).map(([g, n]) => `<h3>${n}</h3><ul class="radky">${Object.values(D.kat).filter(k => k.d === 'v' && k.g === g && k.id !== 'nezarazeno').map(k => `<li>${znak(k)}<label for="lim-${k.id}"><b>${esc(k.n)}</b><small>průměr ${kc(D.prumer.kat?.[k.id] || 0)}</small></label>
        <input id="lim-${k.id}" data-lim="${k.id}" inputmode="numeric" value="${k.lim || ''}" placeholder="limit Kč" size="8">
        <button class="ikonove" data-a="uprav-kat" data-v="${k.id}" aria-label="Upravit ${esc(k.n)}">${ikona('pencil')}</button></li>`).join('')}</ul>`).join('')}
      <button class="vedlejsi" data-a="uprav-kat" data-v="">${ikona('plus')}Přidat kategorii</button></section></div></div>`;
  return [pas, obsah];
}

/* Knihovna na čtení PDF se stáhne až ve chvíli, kdy je potřeba */
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
let pdfjs;
const skript = src => new Promise((ok, ne) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ne(new Error('Nepodařilo se stáhnout knihovnu na čtení PDF.')); document.head.append(s); });
const nactiPdfjs = () => pdfjs ??= (async () => { await skript(PDFJS + 'pdf.min.js'); await skript(PDFJS + 'pdf.worker.min.js'); return window.pdfjsLib || window['pdfjs-dist/build/pdf']; })().catch(e => { pdfjs = null; throw e; });

async function nahraj(soubory) {
  if (!db) { hlaska('Databáze není dostupná, výpisy teď nejde uložit.'); return; }
  vysledkyNahrani = [];
  const pis = (druh, text) => { vysledkyNahrani.push({ druh, text }); if (document.activeElement) document.activeElement.blur(); kresli(); };
  hlaska(`Čtu ${mnoz(soubory.length, 'soubor', 'soubory', 'souborů')}…`);
  for (const f of soubory) {
    try {
      const v = await Vypis.precti(await nactiPdfjs(), new Uint8Array(await f.arrayBuffer()));
      const popis = `${v.typ === 'karta' ? 'Kreditní karta' : 'Běžný účet'} ${denText(v.od)} až ${denText(v.do)}`;
      if (S.vypisy[v.id]) { pis('stejny', `${popis}: tenhle výpis už máš nahraný (${f.name}).`); continue; }
      const { id, ...data } = v;
      await db.doc('vypisy/' + id).set({ id, ...data });
      S.vypisy[id] = v; obnov();
      pis(v.sedi ? 'ok' : 'chyba', `${popis}: ${mnoz(v.tx.length, 'pohyb', 'pohyby', 'pohybů')}, ${v.sedi ? 'zůstatek sedí.' : 'ale součet nesedí na konečný zůstatek. Zkontroluj ho prosím ručně.'}`);
    } catch (e) {
      pis('chyba', `${f.name}: ${e && e.code ? 'nejde uložit, chybí oprávnění nebo připojení.' : { PasswordException: 'PDF je zamčené heslem, ulož ho bez hesla.', InvalidPDFException: 'soubor není platné PDF.' }[e?.name] || (e && e.message) || 'nepovedlo se přečíst.'}`);
    }
  }
  hlaska('Hotovo.');
}

async function stahniCsv() {
  const b = s => `"${String(s ?? '').replace(/"/g, '""').replace(/^([=+@-])/, "'$1")}"`;
  const cisl = n => String(n).replace('.', ',');
  const radky = [['Datum', 'Zaúčtováno', 'Částka', 'Kategorie', 'Skupina', 'Druh', 'Název', 'Místo', 'Zpráva', 'Kdo', 'Účet'].join(';'),
    ...D.tx.map(r => [r.d, r.t.p, cisl(r.a), b(D.kat[r.kat].n), b(SKUPINY[r.g] || ''), { v: 'výdaj', p: 'příjem', x: 'přesun' }[r.druh], b(r.jmeno), b(r.t.l), b(r.t.x), b(r.kdo), r.typ === 'karta' ? 'kreditní karta' : 'běžný účet'].join(';'))];
  if (!stazeni) { hlaska('Stahování v tomhle zobrazení nefunguje. Otevři stránku v prohlížeči na claude.ai.'); return; }
  try { await stazeni.save({ filename: 'rozpocet.csv', data: '\ufeff' + radky.join('\r\n') }); }
  catch (e) { if (e.code !== 'declined') hlaska('Soubor se nepodařilo uložit.'); }
}

/* ---------- 7. Okno s detailem ---------- */
const okno = $('#okno');
function otevriDetail(id, rozepsano) {
  const r = D.podleId[id];
  if (!r) return;
  P.detail = { druh: 'tx', id, kat: r.kat, vse: r.duvod !== 'rucne', ...rozepsano };
  const stejnych = D.klice[r.klic].length, t = r.t;
  const udaje = [['Datum platby', denText(r.d)], t.p !== t.d && ['Zaúčtováno', denText(t.p)], t.l && ['Místo', t.l], t.m && nadpis(t.m) !== r.jmeno && ['Na výpisu', t.m], t.n && ['Protistrana', t.n], t.q && ['Účet', t.q], t.x && ['Zpráva', t.x], t.f && ['V cizí měně', t.f],
    ['Zaplaceno z', r.typ === 'karta' ? 'Kreditní karta' : 'Běžný účet'], t.w && ['Karta', `•••• ${t.w} (${r.kdo})`]].filter(Boolean);
  const duvod = { rucne: 'nastaveno ručně u téhle platby', pravidlo: 'podle tvého pravidla', slovnik: 'poznáno podle názvu obchodníka', zprava: 'poznáno podle zprávy', druh: 'podle druhu pohybu' }[r.duvod] || 'zatím nezařazeno';
  const skupina = (nadp, ks) => ks.length ? `<h3>${nadp}</h3><div class="volby">${ks.map(k => `<button data-a="vyber-kat" data-v="${k.id}" aria-pressed="${k.id === P.detail.kat}">${znak(k)}<span>${esc(k.n)}</span></button>`).join('')}</div>` : '';
  const vse = Object.values(D.kat);
  okno.innerHTML = `<div class="hlavicka"><div><p>${esc(r.jmeno)}</p><strong>${r.a > 0 ? '+' : ''}${kc(r.a, 2)}</strong></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><dl class="udaje">${udaje.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}<div><dt>Kategorie</dt><dd>${esc(D.kat[r.kat].n)} (${duvod})</dd></div></dl>
      <label class="pole">Název<input id="d-nazev" value="${esc(P.detail.nazev ?? r.jmeno)}" maxlength="60"></label>
      ${Object.entries(SKUPINY).map(([g, n]) => skupina(n, vse.filter(k => k.d === 'v' && k.g === g))).join('')}
      ${skupina('Příjmy', vse.filter(k => k.d === 'p'))}${skupina('Mimo rozpočet (nepočítá se)', vse.filter(k => k.d === 'x'))}</div>
    <div class="pata"><label class="zaskrt"><input type="checkbox" id="d-vse" ${P.detail.vse ? 'checked' : ''}><span>Použít pro všechny platby stejnému příjemci (${stejnych}) i v budoucnu</span></label>
      <button class="hlavni" data-a="uloz-detail">Uložit</button></div>`;
  if (!okno.open) okno.showModal();
  okno.querySelector('.telo').scrollTop = 0;
}

function ulozDetail() {
  const { id, kat, vse } = P.detail, r = D.podleId[id];
  const n = $('#d-nazev').value.trim(), nazev = n && n !== r.jmeno ? { n } : {};
  const klic = r.klic, puvPr = puvodni('pravidla', klic), puvZm = puvodni('zmeny', id);
  okno.close();
  if (kat === r.kat && !nazev.n && vse === (r.duvod !== 'rucne')) return;
  const ok = vse ? uloz('pravidla', { [klic]: { c: kat, ...nazev } }) && (!puvZm || uloz('zmeny', { [id]: null })) : uloz('zmeny', { [id]: { c: kat, ...nazev } });
  if (ok) hlaska(`${n || r.jmeno}: ${D.kat[kat].n}`, () => {
    if (vse) { uloz('pravidla', { [klic]: puvPr }); if (puvZm) uloz('zmeny', { [id]: puvZm }); } else uloz('zmeny', { [id]: puvZm });
  });
}

function otevriKategorii(id) {
  const k = D.kat[id];
  P.detail = { druh: 'kat', id };
  okno.innerHTML = `<div class="hlavicka"><div><p>${k ? 'Upravit kategorii' : 'Nová kategorie'}</p></div><button class="ikonove" data-a="zavri" aria-label="Zavřít">${ikona('x')}</button></div>
    <div class="telo"><label class="pole">Název<input id="k-nazev" value="${esc(k?.n || '')}" maxlength="40" placeholder="Například Pes"></label>
      <label class="pole">Skupina<select id="k-skupina">${volby(Object.entries(SKUPINY), k?.g || 'ostatni')}</select></label>
      ${k && !k.vlastni ? '' : `<h3>Ikona</h3><div class="ikony">${IKONY_VLASTNI.map(i => `<label><input type="radio" name="k-ikona" value="${i}" ${i === (k?.i || 'tag') ? 'checked' : ''}><span>${ikona(i)}</span></label>`).join('')}</div>`}</div>
    <div class="pata">${k?.vlastni ? `<button class="vedlejsi" data-a="smaz-kat" data-v="${id}">Smazat</button>` : ''}<button class="hlavni" data-a="uloz-kat">Uložit</button></div>`;
  okno.showModal();
}

/* Ptá se před smazáním (okno prohlížeče "Opravdu?" tu není dostupné) */
function zeptejSe(text, tlacitko, co) {
  P.detail = { druh: 'dotaz', co };
  okno.innerHTML = `<div class="hlavicka"><div><p>${esc(text)}</p></div></div><div class="pata"><button class="vedlejsi" data-a="zavri">Nechat být</button><button class="hlavni" data-a="potvrd">${esc(tlacitko)}</button></div>`;
  okno.showModal();
}

/* ---------- 8. Klepnutí a psaní ---------- */
function jdi(zalozka) { if (location.hash === '#' + zalozka) { P.zalozka = zalozka; kresli(); } else location.hash = zalozka; scrollTo(0, 0); }
const naPohyby = f => { Object.assign(P, { hledej: '', kat: '', kdo: '', kdy: '', klic: '', razeni: 'datum', zobrazeno: 120 }, f); jdi('pohyby'); };

const AKCE = {
  mesic: v => { P.obdobi = v; kresli(); },
  posun: v => { if (v) { P.obdobi = v; kresli(); } },
  rezim: v => { P.obdobi = v === 'rok' ? (D.uplne.at(-1) || P.obdobi).slice(0, 4) : P.obdobi.length === 4 ? D.uplne.filter(m => m.startsWith(P.obdobi)).at(-1) || D.mesice.at(-1) : P.obdobi; kresli(); },
  'mesic-detail': v => { P.obdobi = v; jdi('prehled'); },
  kategorie: v => naPohyby({ kat: v, kdy: P.obdobi }),
  bunka: (v, b) => naPohyby({ kat: v, kdy: b.dataset.m }),
  klic: v => naPohyby({ klic: v }),
  'klic-rok': v => naPohyby({ klic: v, kdy: P.rok }),
  'kdo-rok': v => naPohyby({ kdo: v, kdy: P.rok }),
  'zrus-klic': () => { P.klic = ''; kresliSeznam(); },
  zaradit: () => naPohyby({ kat: 'nezarazeno' }),
  'seznam-vse': () => naPohyby({}),
  dalsi: () => { P.zobrazeno += 200; kresliSeznam(); },
  detail: v => otevriDetail(v),
  'vyber-kat': (v, b) => { P.detail.kat = v; okno.querySelectorAll('.volby button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
  'uloz-detail': ulozDetail,
  zavri: () => okno.close(),
  zpet: () => { const f = hlaska.zpet; $('#hlaska').hidden = true; if (f) f(); },
  csv: stahniCsv,
  'uprav-kat': v => otevriKategorii(v),
  'uloz-kat': () => {
    const n = $('#k-nazev').value.trim();
    if (!n) { $('#k-nazev').focus(); return; }
    const id = P.detail.id || (slug(n).toLowerCase() || 'kat') + '-' + Date.now().toString(36);
    const ik = okno.querySelector('[name=k-ikona]:checked');
    const nova = { n, g: $('#k-skupina').value, ...(ik ? { i: ik.value } : {}), ...(P.detail.id ? {} : { d: 'v' }) };
    okno.close(); uloz('kategorie', { [id]: nova });
  },
  'smaz-kat': v => { okno.close(); zeptejSe(`Smazat kategorii ${D.kat[v].n}? Platby v ní se zařadí automaticky, nebo spadnou do Nezařazených.`, 'Smazat', () => uloz('kategorie', { [v]: null })); },
  'smaz-pravidlo': v => { const puv = puvodni('pravidla', v); if (uloz('pravidla', { [v]: null })) hlaska('Pravidlo smazané.', () => uloz('pravidla', { [v]: puv })); },
  'smaz-vypis': v => { const x = S.vypisy[v]; zeptejSe(`Smazat výpis ${denText(x.od)} až ${denText(x.do)}? Zmizí ${mnoz(x.tx.length, 'pohyb', 'pohyby', 'pohybů')}. Kdykoli ho můžeš nahrát znovu z PDF.`, 'Smazat výpis', async () => { try { await db.doc('vypisy/' + v).delete(); hlaska('Výpis smazaný.'); } catch { hlaska('Výpis se nepodařilo smazat.'); } }); },
  potvrd: () => { const f = P.detail.co; okno.close(); f(); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled) AKCE[b.dataset.a](b.dataset.v, b);
  else if (e.target === okno) okno.close();
});
document.addEventListener('input', e => {
  if (e.target.id === 'hledej') { P.hledej = e.target.value; P.zobrazeno = 120; kresliSeznam(); }
  if (e.target.id === 'd-nazev') P.detail.nazev = e.target.value;
});
document.addEventListener('change', e => {
  const t = e.target;
  const f = { 'f-kdy': 'kdy', 'f-kat': 'kat', 'f-kdo': 'kdo', 'f-raz': 'razeni' }[t.id];
  if (f) { P[f] = t.value; P.zobrazeno = 120; t.blur(); kresli(); }
  if (t.id === 'v-rok') { P.rok = t.value; t.blur(); kresli(); }
  if (t.id === 'd-vse') P.detail.vse = t.checked;
  if (t.id === 'soubory' && t.files.length) { const s = [...t.files]; t.blur(); nahraj(s); }
  if (t.dataset.zarad && t.value) {
    const k = t.dataset.zarad, puv = puvodni('pravidla', k), r = D.klice[k][0], kat = t.value;
    t.blur();
    if (uloz('pravidla', { [k]: { c: kat } })) hlaska(`${r.jmeno}: ${D.kat[kat].n}`, () => uloz('pravidla', { [k]: puv }));
  }
  if (t.dataset.lim) { const n = Math.round(+t.value.replace(/[^\d]/g, '')); uloz('kategorie', { [t.dataset.lim]: { lim: n || 0 } }); hlaska(n ? `Limit ${kc(n)} uložený.` : 'Limit zrušený.'); }
  if (t.dataset.karta) { const n = t.value.trim(); uloz('karty', { [t.dataset.karta]: n ? { n } : null }); hlaska('Jméno karty uložené.'); }
});
document.addEventListener('focusout', () => setTimeout(() => { if (P.cekaKresleni) kresli(); }, 0));

/* bublina s čísly u grafů */
const tip = $('#tip');
const ukazTip = e => {
  const el = e.target.closest?.('[data-tip]');
  if (!el) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect(), s = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - s.width - 8, r.left + r.width / 2 - s.width / 2)) + 'px';
  tip.style.top = (r.top - s.height - 8 > 0 ? r.top - s.height - 8 : r.bottom + 8) + 'px';
};
document.addEventListener('pointerover', ukazTip);
document.addEventListener('focusin', ukazTip);
document.addEventListener('scroll', () => { tip.hidden = true; }, true);

/* ---------- 9. Start ---------- */
const zAdresy = () => { const z = location.hash.slice(1); P.zalozka = ZALOZKY.some(x => x[0] === z) ? z : 'prehled'; };
addEventListener('hashchange', () => { zAdresy(); if (document.activeElement) document.activeElement.blur(); kresli(); });

function start(ulozeno) {
  const { detail, ...zbytek } = ulozeno || {};
  Object.assign(P, zbytek, { detail: null, cekaKresleni: false });
  if (location.hash || !zbytek.zalozka) zAdresy();
  prepocti(); kresli();
  pripoj().then(() => { if (detail && detail.druh === 'tx') { const cekej = setInterval(() => { if (D.podleId[detail.id]) { clearInterval(cekej); otevriDetail(detail.id, detail); } }, 300); setTimeout(() => clearInterval(cekej), 8000); } });
}
const hot = window.claude && window.claude.hot;
hot?.snapshot?.(() => ({ ...P, detail: okno.open && P.detail?.druh === 'tx' ? P.detail : null }));
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
