# Rodinný rozpočet

Aplikace přečte PDF výpisy z České spořitelny (běžný účet i kreditní karta),
rozdělí platby do kategorií a ukáže, kam peníze šly. U každé platby jde změnit
kategorii a štítek, pro koho je. Aplikace si to pamatuje i pro další výpisy.

**V tomhle repozitáři je jen kód.** Repozitář je veřejný, takže sem nepatří
žádné výpisy, jména, čísla účtů ani vlastní pravidla. Ta jsou v soukromé
databázi aplikace na claude.ai a vidí je jen vlastník a pozvaní editoři.

## Co umí

| Záložka | K čemu je |
|---|---|
| **Přehled** | Útrata, příjmy a zůstatek za měsíc nebo rok, kategorie proti průměru, přepínání podle osoby |
| **Nahrát výpis** (tlačítko nahoře) | Přidání dalších výpisů: girokonto i kreditní karty |
| **Pohyby** | Hledání a filtry, klepnutím na platbu změníš kategorii, štítek nebo název |
| **Pohyby › K zařazení** | Příjemci, které aplikace nepoznala. Vybereš kategorii, případně štítek, a hotovo. U účtu bez jména si připíšeš poznámku |
| **Vyhodnocení** | Příjmy a výdaje po měsících, tabulka kategorií a osob, největší příjemci, pravidelné platby, co prověřit |
| **Nastavení** | Štítky, čí je která karta, limity, vlastní kategorie, zapamatovaná pravidla, export do CSV |

## Jak každý měsíc přidat nový výpis

1. V George nebo internetovém bankovnictví stáhni výpis v PDF.
2. V aplikaci klepni nahoře na **Nahrát výpis** a vyber soubor (může jich být víc najednou).
   Účet i kartu pozná aplikace sama. Vidíš tam i to, do kdy výpisy máš a který chybí.
3. Aplikace zkontroluje, že počáteční zůstatek + pohyby = konečný zůstatek.
   Stejný výpis podruhé nezapočítá, i kdyby se soubor jmenoval jinak.
4. Známé příjemce zařadí podle tvých dřívějších voleb. Zbytek doplníš v **Pohyby › K zařazení**.

PDF se čte přímo v prohlížeči, nikam se neposílá. Do databáze se uloží jen pohyby.

## Jak se rozhoduje o kategorii

Platí první bod, který sedí:

1. ruční změna u jedné platby
2. tvoje pravidlo pro příjemce, nejdřív pro konkrétní zprávu, potom pro všechny jeho platby
3. druh pohybu (výběr hotovosti, úrok, mzda, převod mezi vlastními účty)
4. slovník obchodníků v souboru `obchodnici.js`
5. zpráva pro příjemce (třeba „oběd“ nebo „pojištění“)

Co nesedí nikam, skončí v Nezařazených.

## Poznámka k účtu bez jména

U některých převodů výpis uvádí jen číslo účtu, ne komu patří. K takovému účtu
jde napsat **Poznámka k účtu**, třeba „kapesné“:

- v *Pohyby › K zařazení* přímo u příjemce, uloží se hned po dopsání,
- v detailu kterékoli platby s tím účtem, uloží se tlačítkem *Uložit*.

Poznámka patří k účtu, ne k jedné platbě: ukáže se u všech jeho plateb i u těch
z dalších výpisů. Dokud účet nemá vlastní název, vidíš ji místo čísla. Když název
má, stojí poznámka pod ním. Najdeš podle ní platby v hledání, je i v exportu do
CSV. Kategorii sama nemění. Smažeš ji tak, že pole vyprázdníš.

## Jak se rozhoduje, pro koho výdaj je

1. ruční změna u jedné platby
2. tvoje pravidlo pro příjemce
3. společné kategorie (bydlení, potraviny, energie…) patří Rodině
4. osobní kategorie (oblečení, sport, restaurace…) tomu, čí kartou se platilo
5. vratka z obchodu dostane stejný štítek jako poslední nákup tam

Co patří Rodině a co se řídí kartou, změníš v Nastavení tužkou u kategorie.

## Rozdělení mezi víc osob nebo kategorií

Hodí se třeba pro převody na Revolut, ze kterých platí víc lidí. V detailu platby jsou dvě tlačítka:

- **Rozdělit částku na části**: každá část má svou částku, kategorii a osobu. Osoba se nabídne
  podle kategorie a jde změnit. Co se nerozdělí, zůstane zařazené jako celá platba.
- **Rozdělit po platbách**: vybereš víc plateb stejnému příjemci a přiřadíš je najednou.

Části se ukládají k platbě do `nastaveni/zmeny` jako `cast`. V kódu je z jedné platby dělá
`rozdelCastku` v `data.js`: `D.platby` jsou celé platby, `D.tx` je seznam po částech a z něj se
počítají všechny součty. Okno kreslí `kresliCasti` v `app.js`.

## Mandatorní výdaje

Záložka **Mandatorní** ukazuje nutné výdaje: měsíční průměr, vývoj po měsících, z čeho se skládají a co se
změnilo. Průměr se počítá z úplných měsíců, stejně jako průměry kategorií v Nastavení.

Co je mandatorní, určuje uživatel. Aplikace nic neoznačí sama, jen nabídne platby, které se opakují.

- **Přidat nebo odebrat výdaje** na záložce: celá kategorie, nebo jednotliví příjemci.
- **Mandatorní výdaj** v detailu platby v Pohybech: podle volby *Zapamatovat pro* platí pro celého příjemce,
  jen pro některé jeho platby, nebo pro jedinou platbu. Jde to i u části rozdělené platby a u ruční platby.

Ukládá se jako `m`: `'a'` (ano) nebo `'n'` (výjimka) u kategorie, pravidla příjemce, platby nebo její části.
Přesnější nastavení přebíjí obecnější. Počítají to `mandatorni` a `mandZmeny` v `data.js`, kreslí `strankaMand` v `app.js`.

## Vyhodnocení podle osob

Nahoře ve Vyhodnocení jsou dvě volby: **pro koho** a **za jaké období** (celý rok,
nebo jeden měsíc). Podle nich se přepočítá graf i kategorie pod ním.

- **Všichni**: sloupce po měsících složené z osob a tabulka kategorie × osoba.
- **Jedna osoba**: její měsíce, kategorie s průměrem a kam šlo nejvíc peněz.
- **Měsíce podle osob**: tabulka se součtem za rok, měsíčním průměrem a podílem.

Neúplný měsíc je vidět, ale do roku ani do průměru se nepočítá. V kódu to dělají
funkce `podleOsob`, `tabulkaOsob`, `kategorieOsoby` a `tabulkaMesicu` v `app.js`.

## Jak se v aplikaci chodí tam a zpět

Každá obrazovka má v adrese vlastní jméno za znakem `#`: `prehled`, `pohyby`,
`nezarazene`, `prijemce`, `vyhodnoceni`, `nastaveni`. Díky tomu funguje krok zpět
v prohlížeči i přejetím prstu. Když něco rozklikneš, ukáže se nahoře tlačítko
**Zpět na …** a seznam se otevře na stejném místě, kde jsi skončil(a).

V kódu to dělají funkce `jdi` (cesta dál) a `obnovPohled` (cesta zpět) v `app.js`.

## Ručně přidané platby

Tlačítkem **+** přidáš platbu hned, jak ji zaplatíš. Přehled pak ukazuje, kolik
jste utratili dnes a tento měsíc, i když ještě nemáš výpis.

Aby se nic nepočítalo dvakrát:

- **Kartou nebo z účtu**: po nahrání výpisu aplikace najde platbu se stejnou částkou
  (rozdíl nejvýš 1 Kč) a datem (nejvýš 4 dny vedle). Ruční záznam skryje a platbě
  z výpisu dá tvoji kategorii a osobu.
- **Hotově**: vybereš, ze kterého výběru hotovosti peníze byly, a výběr se o tu částku sníží
  (viz níž).
- Když se ruční platba ve výpisu nenajde, Přehled na to upozorní a necháš ji, nebo smažeš.

Funkce, které to dělají, jsou v `data.js`: `najdiPary` a `rozepisHotovost`.

## Výběr hotovosti a výdaje z něj

Z výpisu se pozná jen to, že se vybraly peníze, ne za co se utratily. Proto se k výběru dají
přiřadit výdaje, které si zapíšeš:

1. **Od výdaje**: tlačítko **+**, zaplaceno *Hotově*, a dole *Z kterého výběru hotovosti*.
2. **Od výběru**: klepni na výběr. Uvidíš, kolik je přiřazeno a kolik zbývá, přidáš výdaj
   nebo přiřadíš ten, který už máš zapsaný.

Pravidla:

- Výdaj se počítá do své kategorie a k datu, kdy vznikl. O stejnou částku klesne výběr, takže součet sedí.
- K výběru nejde přiřadit víc, než v něm zbývá. Co zbude, zůstává v kategorii *Výběry hotovosti*.
- Výdaj bez výběru se počítá navíc. Jakmile výpisy pokryjí jeho datum, Přehled na něj upozorní.
- *Jiná hotovost* je pro peníze, které z žádného výběru nejsou, třeba dárek.
- Výběr, který ještě není ve výpisu, zapíšeš tlačítkem **+** s kategorií *Výběry hotovosti*.
  Po nahrání výpisu ho aplikace spojí s tím z banky a přiřazené výdaje přejdou s ním.

V databázi je u výdaje jen odkaz `v` na výběr. Limit hlídá funkce `hlidejVyber` v `app.js`.

## Když jednomu příjemci platí víc lidí

- **Podle karty**: tlačítko se ukáže, když stejnému obchodu platí víc karet. Každá
  platba pak dostane štítek toho, čí kartou se platilo, i v příštích výpisech.
- **Rozdělit po platbách**: vybereš jednu nebo víc plateb a přiřadíš jim kategorii
  a osobu. Rychlý výběr označí najednou platby stejnou kartou, se stejnou částkou
  nebo zprávou.

## Výdaje, které se nemají počítat

Vlastní kategorie může být mimo rodinnou útratu, třeba firemní nákupy, které ti
firma proplatí. Nastavíš to tužkou u kategorie: **Počítat do rodinné útraty → Ne**.
Platby pak nezkreslí součty ani průměry. Přehled je ukáže zvlášť i s tím, kolik se
ještě nevrátilo. Aby to sedělo, dej do stejné kategorie i peníze, které přijdou zpět.

## Co si aplikace pamatuje

Když měníš platbu, dole vybereš, pro co to platí:

- **všechny platby příjemci**: použije se na staré i budoucí platby. Pobočky,
  které se liší jen číslem, bere jako jednoho obchodníka.
- **jen část plateb příjemci**: podle zprávy (třeba „Obědy“ a „Výlet“, rozhoduje
  první slovo), podle částky převodu, nebo podle toho, čí kartou se platilo.
- **jen tuhle platbu**: výjimka, která ostatní platby neovlivní.

Paměť je uložená zvlášť od výpisů. Když výpis smažeš a nahraješ znovu,
přiřazení se vrátí.

## Soubory

| Soubor | Co v něm je | Obtížnost změny |
|---|---|---|
| `obchodnici.js` | Kategorie a slovník obchodníků | lehká, začni tady |
| `styl.css` | Barvy a skleněný vzhled, barvy jsou úplně nahoře (`--svetlo1` až `4` je pozadí, `--sklo…` panely) | lehká |
| `index.html` | Kostra stránky | lehká |
| `ikona.svg`, `ikona-180.png`, `ikona-1024.png` | Ikona aplikace. Pozor: při „Přidat na plochu“ ze Safari použije iPhone ikonu, kterou artefaktu kreslí Claude, ne tuhle. Na plochu ji dostane jen aplikace Zkratky (soubor `ikona-1024.png`) | lehká |
| `data.js` | Zařazování, součty, průměry, pravidelné platby | střední |
| `app.js` | Co se kreslí a co se stane po klepnutí | střední |
| `vypis.js` | Čtení PDF výpisů | těžká |
| `ikony.js` | Ikony (Lucide, licence ISC) | neměnit |

## Zkus si první úpravu

Najdi v `obchodnici.js` řádek s Lidlem:

```js
[/LIDL/, 'Lidl', 'potraviny'],
```

Čte se to takhle: když je v názvu obchodníka `LIDL`, pojmenuj platbu „Lidl“
a dej ji do kategorie `potraviny`. Nového obchodníka přidáš tak, že řádek
zkopíruješ a změníš všechny tři části. Vzor piš velkými písmeny bez háčků.

Nebo o to řekni Claudovi, třeba: *„Přidej do slovníku obchodníků Rossmann
Slovensko jako drogerii a vysvětli mi, co jsi změnil.“*

## Omezení

- Umí jen výpisy České spořitelny. Jiná banka by potřebovala vlastní čtení v `vypis.js`.
- Do průměrů se počítají jen měsíce, které celé pokrývají výpisy ze všech účtů.
- U hotovosti a dobití Revolutu výpis neříká, za co se utratilo. Výdaje z hotovosti si můžeš dopsat.
