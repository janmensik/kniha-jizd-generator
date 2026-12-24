# GRENKO – modelová kniha jízd pro kontrolu

Statická stránka, která pro jedno vozidlo sestaví **modelovou** knihu jízd ze stavu tachometru, dnů provozu a lokalit s četností návštěv. Pověřená osoba ji porovná se skutečnou knihou jízd od zaměstnance.

Jízdy v modelu jsou dopočtené, ne skutečné. Každá tabulka náhledu, každá tištěná stránka i každý list XLSX proto nese popisek „GRENKO – modelová kniha jízd pro kontrolu“. Popisek nejde vypnout a hlídají ho testy.

## Spuštění

Otevřete `index.html` v prohlížeči. Nic se neinstaluje ani nesestavuje.

## Jak se počítá

- Nájezd je rozdíl stavů tachometru. Po odečtení soukromých km zbývá cíl pro služební cesty.
- Cesty se vybírají podle zadané četnosti lokalit. Tachometr se nikdy nepřekročí, zbytek je v řádku „nevysvětlené km“. Nad 2 % nájezdu se zobrazí upozornění.
- Délka každé zastávky se losuje v rozmezí od–do zadaném u lokality.
- Vzdálenosti se zaokrouhlují na celé km. Soukromé km jsou souhrnně na konci měsíce.
- Tankování jízdy nepřidává. Vhodná cesta se jen přesune na den tankování a nesoulad se vypíše (místo, objem nádrže, tachometr, spotřeba).

## Vzdálenosti

Km lze zadat ručně, nebo dohledat přes [openrouteservice](https://openrouteservice.org) s vlastním bezplatným klíčem. Službě se odesílají jen adresy, případně názvy lokalit bez adresy.

## CSV s tankováním

Středník, UTF-8 (čte i Windows-1250), desetinná čárka. Povinné jsou `datum`, `litry` a `misto`, popis všech sloupců je na stránce v části Tankování, vzor v `ukazky/tankovani.csv`. Jinak pojmenované sloupce se přiřadí při nahrání.

Po nahrání stránka ukáže doporučený nájezd: litry natankované v období / spotřeba vozidla × 100. Zadaný tachometr nemění.

V den tankování se v modelu vždy hledá cesta, i když je to svátek, víkend nebo výluka. Tabulka tankování vypisuje všechna načtená tankování se stavem: v pořádku, poznámka (třeba svátek nebo nepřiřazená stanice), problém (nesedí s modelem) a mimo období. Stanice se s lokalitou spojí podle obce, stanici po trase přiřadíte v části Tankování ručně, i k více lokalitám. Cesty se kvůli tankování jen přesouvají, počet cest ani km se tím nemění.

## Data

Vše zůstává v local storage prohlížeče. Zálohu do JSON uložíte tlačítkem v záhlaví, klíč openrouteservice v ní není.

## Testy

```
node --test tests/*.test.js
```
