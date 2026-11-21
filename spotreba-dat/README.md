# Datový hlídač

Webová aplikace pro sledování spotřeby mobilních dat u více telefonních čísel (linek).

## Co umí

- **Přehled**: u každé linky ukazuje, kolik dat je spotřebováno a kolik zbývá, kolik dní zbývá do konce období a kolik si můžeš denně dovolit.
- **Předpověď**: z dosavadního tempa odhadne spotřebu na konci zúčtovacího období. Upozorní, pokud data dojdou dřív, a řekne kdy.
- **Grafy**: průběh období, spotřeba po dnech a historie posledních 6 období.
- **Porovnání**: všechny linky vedle sebe, která spotřebuje nejvíc a jak na tom byly v minulých měsících.
- **Linky**: přidání, úprava a mazání linek a jejich záznamů, nastavení hranice upozornění.

## Jak ji používat

1. Přidej linku: název, operátor, kolik GB máš v tarifu a den, kdy začíná zúčtovací období.
2. Jednou za pár dní opiš z aplikace operátora (nebo z iPhonu: *Nastavení → Mobilní data*), kolik máš spotřebováno.
3. Aplikace vše ostatní dopočítá.

## Kde se ukládají data

- Když aplikaci otevřeš přes Claude (odkaz na artefakt), data se ukládají soukromě do tvého účtu Claude a vidíš je na všech zařízeních.
- Když otevřeš přímo soubor `index.html`, data se ukládají jen v tom prohlížeči.

## Jak je to udělané (pro učení)

Celá aplikace je jeden soubor `index.html`:

- `<style>`: vzhled (barvy, písma, rozložení). Barvy jsou nahoře jako proměnné `--bg`, `--accent` atd., takže je snadné je změnit.
- `<div class="wrap">` a další značky: kostra stránky (hlavička, spodní lišta s kartami).
- `<script>`: logika. Je rozdělená do sekcí s komentáři:
  - *Zúčtovací období*: počítá začátek a konec období podle dne v měsíci.
  - *Výpočet stavu linky*: zbývající data, předpověď, stav (V pořádku / Pozor / Nevydrží).
  - *Úložiště*: ukládání do účtu Claude, případně do prohlížeče.
  - *Grafy (SVG)*: kreslení grafů bez knihoven.
  - *Pohledy*: obsah jednotlivých karet (Přehled, Grafy, Porovnání, Linky).
  - *Formuláře*: zapsání stavu a přidání linky.

Tip na vibe coding: zkus Clauda požádat o malou změnu, třeba „přidej tmavě zelenou barvu linky“ nebo „ukaž v přehledu i spotřebu za včerejšek“, a pak se podívej, které řádky se změnily.
