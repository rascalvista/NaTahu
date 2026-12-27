# Na tahu!

[Spustit kvíz](https://rascalvista.github.io/NaTahu/) · [Otázky ve formátu CSV](Na-tahu.csv)

Český domácí kvíz pro jeden až čtyři týmy u jedné obrazovky. Hra běží v prohlížeči. Nepotřebuje účet ani herní server. Nastavení, rozehraná partie, vlastní otázky, historie a osobní rekordy se ukládají do místního úložiště prohlížeče, pokud je dostupné.

## Dva telefony

[Otevřít souboj](https://rascalvista.github.io/NaTahu/dva.html) lze v prohlížeči bez účtu. Oba telefony potřebují internet. Pro hru u jedné obrazovky zůstávají k dispozici původní offline režimy.

1. Na prvním telefonu vyberte **Dva telefony → Založit hru**, počet otázek a téma. Zobrazte QR kód a PIN.
2. Na druhém telefonu naskenujte kód, otevřete sdílený odkaz nebo v nabídce **Dva telefony** zadejte šestimístný PIN.
3. Liška na prvním telefonu spustí hru. Sova na druhém uvidí stejnou otázku i pořadí odpovědí. Oba dostanou za správnou odpověď jeden bod bez časového bonusu.
4. Výsledek se odkryje po uzamčení obou odpovědí. Oba potvrdí postup dál. Po výsledcích mohou stejným způsobem spustit odvetu.

Domluvu obstarává první telefon. Druhý posílá volby, které první telefon zpracuje pouze pro daný zápas, kolo a fázi. Při výpadku otevřete znovu původní kartu. Stránku lze v téže kartě obnovit. Čekárna bez soupeře vyprší po deseti minutách a hra po 45 minutách bez tahu.

Pro přenos souboje se používá [veřejná služba EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) na zabezpečeném WebSocketu na portu 8084. Nemá zaručenou dostupnost. Pokud připojení vázne, zkuste přepnout síť. Prohlížeče odvodí z PINu adresu místnosti a klíč a šifrují zprávy pomocí Web Crypto AES-GCM. Zprávy se posílají s příznakem retain vypnutým, bez jmen a bez vlastních otázek. PIN sdílejte pouze se spoluhráčem. Síťový režim používá výhradně společnou vestavěnou sadu. Knihovny Eclipse Paho a QR Code Generator se načítají z tohoto projektu. [Licence knihoven](vendor/LICENSE.txt)

## Ovládání u jedné obrazovky

- Dvakrát stiskněte OK pro rychlý start s výchozím nastavením. U rozehrané hry je první volbou pokračování.
- V nastavení použijte na řádku počtu týmů, délky hry nebo režimu šipky doleva a doprava. Přes nabídku Otázky lze zvolit i lehčí Rodinný mix.
- Odpověď vyberte šipkami a potvrďte OK nebo Enterem. Čísla 1 až 4 rovnou potvrdí A až D. Funguje i kliknutí nebo dotyk.
- Šipka dolů ze spodní řady přejde na pomůcky a pauzu. Klávesa P pozastaví nebo obnoví hru, F přepne celou obrazovku, pokud ji prohlížeč podporuje. Esc během otázky otevře pauzu.
- Po odpovědi předejte ovladač dalšímu týmu. Teprve potvrzením se zobrazí jeho otázka.
- Ve výsledcích můžete projít odpovědi a u některých otázek si přečíst vysvětlení.

## Pravidla

Každý tým dostane 3, 5, 10 nebo 15 otázek. Výběr upřednostňuje dosud neviděná zadání. Když jich zbývá málo, doplní je nejdéle nehrané otázky. V jedné partii se otázky neopakují.

- **Klasika** přidává bod za správnou odpověď. Chybná odpověď je za nulu.
- **Soutěž** má stejné základní skóre. Jednou za hru může každý tým vyřadit dvě chybné možnosti a jednou vsadit na odpověď. Sázka přinese dva body za úspěch a odečte bod za chybu. Obě pomůcky nelze použít na stejnou otázku. V posledním kole se všechny zisky i ztráty zdvojnásobí.
- **Na čas** dává na odpověď 20 sekund. Správná odpověď je za bod. Při pauze čas neběží.

V případě remízy si mohou nejlepší týmy zahrát rozstřel po jedné otázce za bod, pokud v sadě zbývá dost otázek. V sólu se rekord počítá zvlášť pro každou kombinaci režimu, délky a sady.

## Vlastní otázky

V hlavním menu otevřete **Otázky**. Stáhněte vzor nebo celou sadu. Soubor uložte v UTF-8 se středníkem jako oddělovačem a se záhlavím. Na jeden řádek patří jedna otázka.

| Sloupec | Obsah |
| --- | --- |
| Téma | Nejvýše 28 znaků |
| Otázka | Nejvýše 155 znaků, zadání je jedinečným klíčem |
| Správně | Nejvýše 40 znaků |
| Chybně 1, 2 a 3 | Tři další různé možnosti po nejvýše 40 znacích |
| Rodinná | 1 zařadí otázku do rodinného mixu, 0 ji vynechá |
| Vysvětlení | Volitelné, nejvýše 190 znaků |

Hra přijme i původní šestisloupcovou sadu. Při importu stejné zadání aktualizuje otázku. Nová sada se přidá k dosavadním otázkám pouze v daném prohlížeči. Odebráním vlastních otázek se obnoví vestavěná sada. Jednotlivé téma musí obsahovat dost otázek pro zvolený počet týmů a délku partie.

## Úpravy a provoz bez sítě

Soubory lze otevřít přímo přes index.html. Na HTTPS si prohlížeče s podporou service workerů po prvním úspěšném načtení uloží hru i se zvuky a písmem. Dostupnost offline záleží na prohlížeči a volném úložišti. Na televizi se automaticky vypínají animace postav, pokud se prohlížeč hlásí jako televizní.

Pro změnu vestavěné sady upravte Na-tahu.csv a v kořeni projektu spusťte následující příkaz s Pythonem 3.9 nebo novějším. Používá pouze standardní knihovnu.

```sh
python3 tools/build.py --html ../Na-tahu.html
```

Příkaz zkontroluje data, sestaví questions.js, obnoví verzi mezipaměti v sw.js a vytvoří samostatné HTML se všemi prostředky. Přepínač pro HTML lze vynechat. Před publikováním změn přes GitHub Pages spusťte sestavení i po úpravách grafiky nebo kódu a zahrňte do commitu také změněný sw.js.

Grafiku postav a ikon tvoří SVG v art.js. Lokálně přibalené písmo Outfit má licenci [SIL Open Font License 1.1](OFL.txt). Zvukové znělky jsou uložené v adresáři audio.
