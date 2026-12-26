/* ==========================================================================
   VÝPIS: čtení PDF výpisů z České spořitelny
   --------------------------------------------------------------------------
   Vstup:  soubor PDF (běžný účet nebo kreditní karta)
   Výstup: { id, ucet, typ, od, do, start, konec, sedi, tx: [pohyby] }

   Jak to funguje: PDF nezná tabulky, jen texty s polohou na stránce.
   Proto texty seskupíme do řádků (stejná výška) a podle vodorovné polohy
   poznáme, do kterého sloupce patří.

   Jeden pohyb (tx):
     i  id pohybu            d  datum platby         p  datum zaúčtování
     a  částka (minus = výdaj)                       t  druh pohybu
     m  obchodník            l  místo                w  poslední 4 čísla karty
     q  číslo protiúčtu      n  název protistrany    x  zpráva
     f  částka v cizí měně   s  '0138' = výplata mzdy
   ========================================================================== */
const Vypis = (() => {
  const CASTKA = /^[+-]?[\d\s]+\.\d\d$/;
  const DATUM = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;

  const cislo = s => Math.round(parseFloat(s.replace(/\s/g, '').replace('+', '')) * 100) / 100;
  const iso = s => {
    const m = DATUM.exec(s);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  };
  /* 000000-0123456789 / 0800  ->  123456789/0800 */
  const cisloUctu = s => {
    const m = /(?:(\d+)-)?(\d+)\s*\/\s*(\d{4})/.exec(s || '');
    if (!m) return (s || '').trim();
    const pred = (m[1] || '').replace(/^0+/, '');
    return (pred ? pred + '-' : '') + m[2].replace(/^0+/, '') + '/' + m[3];
  };

  /* Texty jedné stránky -> řádky slov seřazené shora dolů a zleva doprava */
  async function radky(strana) {
    const obsah = await strana.getTextContent();
    const vyska = strana.view[3];
    const kusy = obsah.items
      .filter(o => o.str && o.str.trim() && Math.abs(o.transform[1]) < 0.01 && o.transform[4] > 40)
      .map(o => ({ x: o.transform[4], k: o.transform[4] + o.width, y: vyska - o.transform[5], s: o.str }));
    kusy.sort((a, b) => a.y - b.y);
    const out = [];
    for (const k of kusy) {
      const posl = out[out.length - 1];
      if (posl && Math.abs(posl.y - k.y) < 2.5) posl.w.push(k);
      else out.push({ y: k.y, w: [k] });
    }
    for (const r of out) {
      r.w.sort((a, b) => a.x - b.x);
      const slova = [];
      for (const k of r.w) {
        const p = slova[slova.length - 1];
        if (p && k.x - p.k < 3) { p.s += k.s; p.k = k.k; } else slova.push({ ...k });
      }
      r.w = slova.map(w => ({ ...w, s: w.s.replace(/\u00a0/g, ' ').trimEnd() }));
      r.t = r.w.map(w => w.s.trim());
      r.text = r.t.join(' ');
    }
    return out;
  }

  const paticka = t => /Pokračování na další|Česká spořitelna, a\.s\., Praha|zapsaná v obchodním|^SBVYN|^3334$/.test(t);

  /* ---------- Běžný účet ---------- */
  function ctiUcet(strany) {
    const v = { tx: [] };
    let uvnitr = false, cur = null;
    strany.forEach((rr, si) => {
      for (const r of rr) {
        const { t, w, text } = r, posl = t.length - 1;
        if (si > 0 && r.y < 125) continue;
        if (paticka(text)) continue;
        if (text.includes('Počáteční zůstatek:')) {
          if (text.includes('PŘEHLED')) { uvnitr = true; v.start = cislo(t[posl]); }
          continue;
        }
        if (!uvnitr) continue;
        if (t[0].startsWith('Konečný zůstatek')) { v.konec = cislo(t[posl]); uvnitr = false; cur = null; continue; }
        if (/Číslo protiúčtu|Název protiúčtu\s+Konst|Částka obratu cizí/.test(text) || text === 'Popis') continue;
        const castka = w[posl].k > 540 && CASTKA.test(t[posl]) ? cislo(t[posl]) : null;
        if (DATUM.test(t[0]) && w[0].x < 60) {
          cur = { p: iso(t[0]), a: castka, druh: '', q: '', zprava: [], jmeno: [], adresa: [], symb: [] };
          v.tx.push(cur);
          for (let i = 1; i < w.length; i++) {
            if (w[i].x < 200) cur.druh += t[i];
            else if (w[i].x < 390) cur.q = t[i];
          }
          continue;
        }
        if (!cur) continue;
        if (castka !== null) {                       /* "Ceny za služby": částka je až na dalším řádku */
          const popis = t.slice(0, -1).join(' ');
          if (cur.a === null) { cur.a = castka; cur.zprava.push(popis); }
          else { cur = { ...cur, a: castka, zprava: [popis], jmeno: [], adresa: [], symb: [] }; v.tx.push(cur); }
          continue;
        }
        /* sloupce: zpráva | jméno | adresa (u karty "země město" + obchodník) | symboly */
        const adr = w.findIndex(o => o.x >= 320 && o.x < 335);
        w.forEach((o, i) => {
          if (adr >= 0 && i >= adr) return;
          (o.x < 240 ? cur.zprava : o.x < 390 ? cur.jmeno : cur.symb).push(t[i]);
        });
        if (adr >= 0) cur.adresa.push(t.slice(adr));
      }
    });
    v.tx = v.tx.map(c => {
      const o = { p: c.p, d: c.p, a: c.a };
      const vse = c.zprava.join(' ');
      const tran = /d\.tran\.\s*(\d\d\.\d\d\.\d{4})/.exec(vse);
      if (tran) o.d = iso(tran[1]);
      const karta = /X{4,}(\d{4})/.exec(vse);
      const D = c.druh;
      if (D === 'Platba kartou' || D.startsWith('Vratka')) {
        o.t = D === 'Platba kartou' ? 'karta' : 'vratka';
        const adr = c.adresa[0] || [''];
        o.l = adr[0].replace(/^[A-Z]{2}\s+/, ''); o.m = adr.slice(1).join(' ') || o.l;
        if (karta) o.w = karta[1];
        const cizi = c.zprava.find(z => /^[A-Z]{3}\s+[\d.]+/.test(z) && !z.startsWith('CZK'));
        if (cizi) { const f = /^([A-Z]{3})\s+([\d.]+)/.exec(cizi); o.f = `${f[2]} ${f[1]}`; }
        return o;
      }
      if (D.startsWith('Výběr hotovosti')) {
        o.t = 'hotovost'; o.l = (c.adresa[0] || ['']).join(' ').replace(/^\d+\s+/, '').replace(/\s+/g, ' ');
        return o;
      }
      o.t = D.startsWith('Příchozí') ? 'prichozi' : D === 'Trvalý příkaz' ? 'prikaz' : D.startsWith('Inkaso') ? 'inkaso'
        : D.startsWith('Cen') ? 'poplatek' : D === 'Debetní úrok' ? 'urok' : D.includes('odchozí') || D.includes('platba') ? 'odchozi' : 'jiny';
      if (c.q) o.q = cisloUctu(c.q);
      const jm = [(c.adresa[0] || [''])[0], c.jmeno[0] || ''];
      const n = !jm[1] || jm[0].toUpperCase().startsWith(jm[1].slice(0, 8).toUpperCase()) ? jm[0] : jm[1];
      if (n) o.n = n;
      if (c.symb.includes('0138')) o.s = '0138';
      /* zpráva bez technických údajů (kurzy, BIC, čísla dokladů banky) */
      const kusy = c.zprava.flatMap(z => z.replace(/řádně čerpaný kontokorent/, '').split(';')).map(z => z.trim());
      const eur = kusy.find(z => /^-?[\d ]+\.\d\d [A-Z]{3}$/.test(z));
      if (eur) o.f = eur.replace('-', '');
      const x = kusy.filter(z => z && z !== eur &&
        !/^(okamžitá|Číslo instrukce.*|\d\d\.\d\d\.\d{4}|[+-]?[\d\s]+\.\d\d|\d{5,}|BIC:.*|Dispozice .*|Kurz ze dne.*|SEPA převod|číslo karty.*|částka v .*|datum návštěvy.*)$/.test(z))
        .filter((z, i, a) => a.indexOf(z) === i).join(' · ').slice(0, 120);
      if (x) o.x = x;
      if (o.t === 'jiny' || o.t === 'poplatek' || o.t === 'urok') o.m = o.t === 'poplatek' && c.zprava[0] ? c.zprava[0] : D;
      return o;
    });
    return v;
  }

  /* ---------- Kreditní karta ---------- */
  function ctiKartu(strany) {
    const v = { tx: [] };
    let uvnitr = false, cur = null, karta = '';
    strany.forEach((rr, si) => {
      for (const r of rr) {
        const { t, w, text } = r, posl = t.length - 1;
        if (text.includes('POČÁTEČNÍ ZŮSTATEK')) { uvnitr = true; v.start = cislo(t[posl]); continue; }
        if (!uvnitr) continue;
        if (text.includes('KONEČNÝ ZŮSTATEK')) { v.konec = cislo(t[posl]); uvnitr = false; continue; }
        if ((si > 0 && r.y < 110) || paticka(text) || text.startsWith('Zaúčtováno') || text === 'Provedeno') continue;
        const k = /KARTA ČÍSLO .*(\d{4})$/.exec(text);
        if (k) { karta = k[1]; continue; }
        const castka = w[posl].k > 540 && CASTKA.test(t[posl]) ? cislo(t[posl]) : null;
        if (DATUM.test(t[0]) && w[0].x < 60) {
          cur = { p: iso(t[0]), a: castka, text: [], f: '', karta, zprava: [] };
          for (let i = 1; i < w.length; i++) {
            if (w[i].x > 380 && w[i].k < 480) cur.f = t[i];
            else if (w[i].k < 480) cur.text.push(t[i]);
          }
          v.tx.push(cur);
        } else if (cur) cur.zprava.push(...t);
      }
    });
    v.tx = v.tx.map(c => {
      const o = { p: c.p, d: c.p, a: c.a }, T = c.text.join(' ');
      const tran = /d\.tran\.\s*(\d\d\.\d\d\.\d{4})/.exec(c.zprava.join(' '));
      if (tran) o.d = iso(tran[1]);
      if (c.f) o.f = c.f;
      const m = /^(Platba kartou|Vratka platby kartou|Výběr hotovosti z bankomatu|Cena za výběr hotovosti z bankomatu) (.*)$/.exec(c.text[0]);
      if (m) {
        o.w = c.karta; o.l = m[2].trim(); o.m = c.text.slice(1).join(' ') || o.l;
        o.t = { P: 'karta', V: m[1].startsWith('Vr') ? 'vratka' : 'hotovost', C: 'poplatek' }[m[1][0]];
        if (o.t === 'poplatek') o.m = 'Cena za výběr z bankomatu';
      } else if (T.startsWith('Splátka')) { o.t = 'splatka'; o.q = cisloUctu(T); }
      else if (/^(Moneyback|Odměna)/.test(T)) { o.t = 'odmena'; o.m = T.replace(/\s*\d{6}[Xx]+/, ' ').trim(); }
      else { o.t = /[úu]rok/i.test(T) ? 'urok' : /^Cen/.test(T) ? 'poplatek' : 'jiny'; o.m = T; }
      return o;
    });
    return v;
  }

  /* ---------- Hlavní funkce ---------- */
  async function precti(pdfjs, data) {
    const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    const strany = [];
    for (let i = 1; i <= pdf.numPages; i++) strany.push(await radky(await pdf.getPage(i)));
    const hlava = strany[0].map(r => r.text).join('\n');
    const ucet = /Číslo účtu\/kód banky:\s*([\d-]+\/\d{4})/.exec(hlava);
    const obd = /Období:\s*([\d.]+)\s*-\s*([\d.]+)/.exec(hlava);
    if (!ucet || !obd) throw new Error('Tohle není výpis z účtu České spořitelny.');
    const typ = /kartového účtu/.test(hlava) ? 'karta' : 'ucet';
    const v = typ === 'karta' ? ctiKartu(strany) : ctiUcet(strany);
    if (v.start === undefined || v.konec === undefined || !v.tx.length) throw new Error('Ve výpisu se nepodařilo najít pohyby.');
    const doDne = iso(obd[2]), cu = cisloUctu(ucet[1]);
    const id = `${typ}-${cu.replace(/\D/g, '-')}-${doDne.replace(/-/g, '')}`;
    const pref = (typ === 'karta' ? 'k' : 'u') + cu.replace(/\D/g, '').slice(-8, -4) + doDne.replace(/-/g, '').slice(2);
    v.tx.forEach((t, i) => { t.i = `${pref}-${i}`; });
    const soucet = v.tx.reduce((s, t) => s + (t.a || 0), 0);
    return {
      id, ucet: cu, typ, od: iso(obd[1]), do: doDne, start: v.start, konec: v.konec,
      sedi: v.tx.every(t => t.a !== null) && Math.abs(v.start + soucet - v.konec) < 0.005, tx: v.tx
    };
  }
  return { precti };
})();
