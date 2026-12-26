# Rodinný rozpočet

Aplikace přečte PDF výpisy z České spořitelny (běžný účet i kreditní karta),
rozdělí platby do kategorií a ukáže, kam peníze šly. Každou platbu jde
přeřadit do jiné kategorie, podobně jako v George.

**V tomhle repozitáři je jen kód.** Repozitář je veřejný, takže sem nepatří
žádné výpisy, jména, čísla účtů ani vlastní pravidla. Ta jsou v soukromé
databázi aplikace na claude.ai a vidí je jen vlastník a pozvaní editoři.

## Co umí

| Záložka | K čemu je |
|---|---|
| **Přehled** | Útrata, příjmy a zůstatek za měsíc nebo rok, kategorie proti průměru |
| **Pohyby** | Hledání a filtry, klepnutím na platbu změníš kategorii nebo název |
| **Pohyby › K zařazení** | Příjemci, které aplikace nepoznala. Vybereš kategorii a hotovo |
| **Vyhodnocení** | Příjmy a výdaje po měsících, tabulka kategorií, největší příjemci, pravidelné platby, co prověřit |
| **Nastavení** | Nahrání výpisů, limity, vlastní kategorie, jména ke kartám, export do CSV |

## Jak každý měsíc přidat nový výpis

1. V George nebo internetovém bankovnictví stáhni výpis v PDF.
2. V aplikaci otevři **Nastavení** a vyber soubor (může jich být víc najednou).
3. Aplikace zkontroluje, že počáteční zůstatek + pohyby = konečný zůstatek.
   Stejný výpis podruhé nenahraje.
4. V **Pohyby › K zařazení** doplň kategorie u nových příjemců.

PDF se čte přímo v prohlížeči, nikam se neposílá. Do databáze se uloží jen pohyby.

## Jak se rozhoduje o kategorii

Platí první bod, který sedí:

1. ruční změna u jedné platby
2. tvoje pravidlo pro příjemce (vzniká, když necháš zaškrtnuté „Použít pro všechny platby“)
3. druh pohybu (výběr hotovosti, úrok, mzda, převod mezi vlastními účty)
4. slovník obchodníků v souboru `obchodnici.js`
5. zpráva pro příjemce (třeba „oběd“ nebo „pojištění“)

Co nesedí nikam, skončí v Nezařazených.

## Soubory

| Soubor | Co v něm je | Obtížnost změny |
|---|---|---|
| `obchodnici.js` | Kategorie a slovník obchodníků | lehká, začni tady |
| `styl.css` | Barvy a vzhled, barvy jsou úplně nahoře | lehká |
| `index.html` | Kostra stránky | lehká |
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
- U hotovosti a dobití Revolutu výpis neříká, za co se utratilo.
