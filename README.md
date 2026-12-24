# KNIJÍZDA – Generátor modelové knihy jízd

**Aplikace: https://janmensik.github.io/kniha-jizd-generator/**

Stránka sestaví pro jedno vozidlo **modelovou** knihu jízd ze stavu tachometru, dnů provozu a lokalit, kam se jezdí. Pověřená osoba ji porovná se skutečnou knihou jízd od zaměstnance a snáz pozná, co nedává smysl.

![Ukázka modelové knihy jízd se smyšlenými údaji](docs/nahled.png)

> Jízdy v modelu jsou dopočtené, ne skutečné. Model nenahrazuje evidenci jízd. Každá tabulka náhledu, každá tištěná stránka i každý list XLSX proto nese popisek „KNIJÍZDA – modelová kniha jízd pro kontrolu“. Popisek nejde vypnout a hlídají ho testy.

## Jak na to

1. **Vozidlo:** vyplňte RZ, spotřebu a objem nádrže.
2. **Období a kilometry:** zadejte období, stav tachometru na začátku a na konci a soukromé km.
3. **Dny jízd:** zvolte, kdy se smí jezdit, případně že vozidlo vyjíždí každý povolený den. Doplňte výluky, třeba dovolenou.
4. **Lokality:** zadejte hlavní adresu a místa, kam se jezdí, s četností, délkou zastávky a důvody jízdy. Vzdálenost vyplňte ručně, nebo ji nechte dohledat.
5. **Tankování (nepovinné):** nahrajte CSV a stanice po trase přiřaďte k lokalitám.
6. Vygenerujte knihu, zkontrolujte upozornění a uložte ji jako **XLSX**, nebo ji vytiskněte do **PDF**.

## Tankování

CSV má středníky, desetinnou čárku a kódování UTF-8 nebo Windows-1250. Povinné sloupce jsou `datum`, `litry` a `misto`. Jinak pojmenované sloupce přiřadíte při nahrání. Popis všech sloupců je na stránce, vzor v [ukazky/tankovani.csv](ukazky/tankovani.csv).

```
datum;cas;rz;palivo;litry;cena_celkem;misto;tachometr;doklad
15.01.2026;07:42;1AB2345;nafta;48,20;1735,00;Kladno;101050;FP26-0012
```

Po nahrání stránka ukáže doporučený nájezd: litry natankované v období / spotřeba vozidla × 100. Zadaný tachometr nemění.

Tabulka tankování ve výsledku má u každého řádku stav:

| Stav | Význam |
|---|---|
| v pořádku | tankování sedí s modelem |
| poznámka | není to chyba, třeba svátek nebo stanice bez přiřazené lokality |
| problém | nesedí místo, objem nádrže nebo tachometr |
| mimo období | nepočítá se do součtů |

## Jak se počítá

- Nájezd je rozdíl stavů tachometru. Po odečtení soukromých km zbývá cíl pro služební cesty.
- Cesty se vybírají podle zadané četnosti lokalit. Tachometr se nikdy nepřekročí, zbytek je v řádku „nevysvětlené km“. Nad 2 % nájezdu se zobrazí upozornění.
- Délka zastávky se losuje v rozmezí zadaném u lokality.
- Den tankování je vždy dnem jízdy, i když je to svátek, víkend nebo výluka. Cesty se kvůli tankování jen přesouvají, jejich počet ani km se nemění.
- Stanice se s lokalitou spojí podle obce. Stanici po trase jde ručně přiřadit i k více lokalitám.
- Vzdálenosti se zaokrouhlují na celé km. Soukromé km jsou souhrnně na konci měsíce.

## Vaše data

- Zadání i výsledek zůstávají v local storage vašeho prohlížeče. Aplikace nemá server a nic nesbírá.
- Ven jdou data jen při dohledání vzdáleností: adresy, případně názvy lokalit bez adresy, dostane [openrouteservice](https://openrouteservice.org) (HeiGIT, Německo). Potřebujete k tomu vlastní bezplatný klíč z [account.heigit.org](https://account.heigit.org). Km můžete zadat i ručně.
- Na sdíleném počítači má k datům přístup každý, kdo používá stejný profil prohlížeče.

**Přenos mezi počítači nebo z místního souboru na web:** ve staré stránce dejte **Uložit zálohu**, v nové **Obnovit zálohu**. Klíč openrouteservice v záloze není, zadejte ho znovu. Zálohu do tohoto veřejného repozitáře neukládejte, jsou v ní RZ, adresy i tankování.

## Vývoj

Čisté HTML, CSS a JavaScript bez závislostí a sestavení. Místně stačí otevřít `index.html`. Změny ve větvi `main` se na web nasadí samy.

| Soubor | Obsah |
|---|---|
| `js/core.js` | výpočet, kontrola zadání, čtení CSV |
| `js/app.js` | formulář, ukládání, zálohy |
| `js/export.js`, `js/xlsx.js` | náhled, tisk a XLSX |
| `js/distance.js` | dohledání vzdáleností |

Testy potřebují jen Node.js:

```
node --test tests/*.test.js
```
