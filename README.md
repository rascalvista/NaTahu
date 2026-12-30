# Na tahu!

[Spustit kvíz](https://rascalvista.github.io/NaTahu/) · [Otázky ve formátu CSV](Na-tahu.csv)

Český domácí kvíz v prohlížeči bez účtu. Hrát se dá třemi způsoby:

- **TV + telefony** · otázky běží na televizi nebo notebooku, až deset lidí hlasuje z telefonů
- **Hra na mobilech** · dva až deset hráčů, každý na svém telefonu, bez televize
- **Jedna obrazovka** · jeden až čtyři týmy s jedním ovladačem, i offline

## Čeština + Español

[Mobily](https://rascalvista.github.io/NaTahu/mundo.html) · [Entrar en español](https://rascalvista.github.io/NaTahu/mundo.html?es) · [TV + telefony](https://rascalvista.github.io/NaTahu/mundo.html?tv)

V menu vyberte **CZ + ES**. Zakladatel spustí jednu místnost a ostatní načtou QR nebo zadají PIN. Nahoře na každém telefonu lze kdykoli přepnout jazyk bez změny hlasu, skóre nebo pořadí A–D. Na televizi zůstává čeština.

Elige **Español** en tu móvil. Escanea el QR o introduce el PIN y pulsa **Entrar**. Elige un avatar y pulsa **Unirme a la partida**. Las preguntas y las opciones son las mismas para todos.

Sada obsahuje 376 společných otázek v osmi tématech. Mix čerpá ze všech 376. Obtížnosti nabízejí 83 dětských, 101 středních, 102 těžších a 90 těžkých otázek. České reálie, jazykové úlohy a soukromé CSV se sem nemíchají. Při úpravě otázek aktualizujte také dvojice v `mundo-bank.js`. Párují se podle přesného zadání a všech čtyř možností. Změněná otázka do dvojjazyčné hry vstoupí až po aktualizaci překladu.

## Obtížnost

V nabídce **Nová hra** zvolte řádek **Obtížnost**. Při hře na telefonech vybírá obtížnost zakladatel u volby tématu. Nastavení platí pro celou skupinu a zůstává stejné i při odvetě.

| Volba | Co vás čeká |
| --- | --- |
| Mix | 300 otázek napříč obtížnostmi ve stejném poměru témat jako ve verzi 1.2. V tématech zůstává dostupný i užší Rodinný mix. |
| Dětská | Běžné situace, příroda, pohádky a úlohy pro děti přibližně od devíti let. |
| Střední | Všeobecný přehled pro společné hraní. |
| Těžší | Podrobnější znalosti a možnosti, které se snadno spletou. |
| Těžké | Přesné pojmy, méně známé souvislosti a vícekrokové úlohy. |

Každá ze čtyř obtížností obsahuje 150 otázek, po 15 z každého tématu. Celkem je v sadě 600 různých zadání. Otázky z původního mixu jsou součástí tohoto počtu. Na jedné obrazovce se počítá počet otázek na tým. Pokud vybrané téma nestačí, zkraťte hru nebo zvolte všechna témata. Rekordy pro jednoho hráče se evidují podle obtížnosti.

## TV + telefony

1. Na televizi otevřete [hlavní menu](https://rascalvista.github.io/NaTahu/) a zvolte **TV + telefony**, nebo rovnou [tv.html](https://rascalvista.github.io/NaTahu/tv.html). Objeví se QR kód a PIN.
2. Hráči kód načtou foťákem, nebo na telefonu zvolí **Hra na mobilech** a zadají PIN. Vyberou si zvířátko, případně přezdívku a fotku. Přidat se jde i během hry.
3. První připojený je **kapitán**. Z telefonu nastaví hru, spustí ji a posouvá na další otázku. Všechno jde ovládat i ovladačem. Když kapitán vypadne, zastoupí ho další hráč.
4. Otázku i odpovědi A až D uvidíte na televizi i na každém telefonu. Volbu jde měnit, dokud běží čas. Po posledním hlasu se na televizi i telefonech spustí závěrečný odpočet tří sekund, a to i při hře bez limitu. Kratší zbývající čas se neprodlužuje ani při návratu odpojeného hráče. Během pauzy nejde hlasovat ani otázku uzavřít. Po odhalení odpovědi se ukáže získaný bod a průběžné pořadí. Šipka u zvířátka udává počet míst, o která si hráč polepšil.
5. Při remíze rozhodne **Rozstřel** jen mezi prvními.

Přibližně po deseti sekundách bez odezvy přestane hra na telefon čekat. Po návratu na stejný odkaz pokračuje se svými body. Z jiného prohlížeče se vrátí tlačítkem **Vrátit se jako…**. Televize si hru průběžně ukládá, takže po obnovení stránky pokračuje se stejným PINem. OK na ovladači hru pozastaví.

Vlastní otázky z CSV nahrajte do telefonu kapitána přes **Otázky**. V čekárně je pak pošle na televizi tlačítkem **Poslat na TV moje otázky**.

Tříminutová jazzová smyčka s kytarovým a klavírním sólem se spustí automaticky, pokud to prohlížeč dovolí. Jinak vyberte v čekárně nebo v pauze **Zapnout hudbu** a potvrďte ovladačem. Ikona reproduktoru ovládá krátké zvukové efekty zvlášť.

### Televize a spořič

Gramodeska v rohu je součástí stránky. Hudba hraje samostatně bez videa na pozadí, aby prohlížeč televizoru neschoval otázky a výsledky. Po probuzení se hra pokusí obnovit přehrávání i místnost.

Hra žádá prohlížeč o ochranu před uspáním (Screen Wake Lock). V nabídce **Nastavení → Test televize** ([přímý odkaz](https://rascalvista.github.io/NaTahu/tv.html#test)) uvidíte, jestli je ochrana aktivní. Pokud ji prohlížeč nepodporuje, může se spustit systémový spořič.

Soubory pro televizi (`tv.js`, `tv.css`, `tvhra.js`, `spojeni.js`, `pravidla.js`) drží syntaxi ES2018 a styly podle Chromia 68, které má webOS 5. Nepoužívejte v nich `?.`, `??`, `gap` ve flexboxu ani `clamp()`.

## Hra na mobilech

1. Na prvním telefonu otevřete [Hru na mobilech](https://rascalvista.github.io/NaTahu/parta.html) a klepněte na **Založit hru**. Vyberte zvířátko, počet otázek, čas na odpověď, obtížnost a téma. Klepněte na **Ukázat QR kód a PIN**.
2. Ostatní načtou QR kód, otevřou sdílený odkaz nebo na úvodní obrazovce mobilní hry zadají šestimístný PIN. Každý si vybere volné zvířátko. Bez přezdívky se hráčům zobrazí jeho název.
3. Zakladatel zkontroluje seznam hráčů a klepne na **Spustit hru**. Na všech telefonech se objeví stejná otázka. Každý odpoví na svém telefonu. Správná odpověď má hodnotu jednoho bodu bez časového bonusu.
4. Výsledek se odkryje po poslední odpovědi, nebo když vyprší čas. Po přibližně deseti sekundách bez spojení se na hráče přestane čekat i při potvrzení další otázky ve dvojici. Zakladatel může po své odpovědi vyhodnotit otázku dřív. Ve dvojici potvrdí pokračování oba, ve větší skupině pokračuje zakladatel. Pořadí najdete vpravo nahoře. Po vyhodnocení uvidíte také tipy ostatních.
5. Při remíze může zakladatel spustit **Rozstřel** mezi prvními. Potom vrátí celou skupinu do čekárny a spustí novou hru.

[Galerii všech deseti avatarů](https://rascalvista.github.io/NaTahu/parta.html#avatary) otevřete bez dalších hráčů. Přepněte výraz a klepnutím na zvíře si ho vyberte. U části otázek lze po vyhodnocení rozbalit vysvětlení tlačítkem **Proč?**.

### Spuštění na iPhonu

V Safari otevřete [mobilní verzi](https://rascalvista.github.io/NaTahu/parta.html), zvolte **Sdílet → Přidat na plochu** a nechte zapnuté **Otevřít jako webovou aplikaci**. Spusťte hru z nové ikony. Pro připojení v již otevřené aplikaci zadejte PIN. Pozvánka otevřená v jiné aplikaci může použít její vlastní prohlížeč.

### Vlastní obličej

Při výběru zvířátka můžete klepnout na **Vyfotit se** nebo **Vybrat fotku**. Dostupnost fotoaparátu závisí na telefonu a prohlížeči. Fotku posuňte prstem, velikost upravte dvěma prsty nebo posuvníkem a potvrďte **Použít výřez**. V čekárně můžete selfie odebrat. V pořadí a ve výsledcích obrázek zvětšíte klepnutím.

Originál zůstává na zařízení. Po startu hry se ostatním hráčům posílá jen kruhový výřez v obrázku JPEG o velikosti 180 × 180 bodů. Při dalším kole se stejnou skupinou jej uvidí i noví hráči, kteří se přidali před startem. Vlastní výřez se kvůli obnovení hry uchovává v úložišti dané karty prohlížeče, výřezy spoluhráčů jen v paměti. Tlačítkem **Odejít** se údaje o místnosti na daném telefonu smažou. PIN a odkaz sdílejte pouze se spoluhráči, kterým důvěřujete.

### Připojení

Zakladatel hru řídí ze svého telefonu. Nechte na něm hru otevřenou. Při výpadku se vraťte do původní karty, znovu načtěte QR kód, nebo na úvodní obrazovce klepněte na **Vrátit se do hry**. Prohlížeče, které to umí, během hry nezhasínají displej. Čekárna bez aktivity vyprší po 12 minutách, hra po 45 minutách. Používají se pouze vestavěné otázky.

Zprávy v obou hrách s telefony přenáší [veřejná služba EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) přes zabezpečený WebSocket na portu 8084. Dostupnost služby není zaručena. Pokud připojení vázne, zkuste přepnout síť. Prohlížeče odvozují z PINu adresu místnosti a klíč pro šifrování zpráv pomocí AES-GCM. PINy her řízených televizí začínají číslicí 5 až 9, u hry na mobilech 1 až 4. Výřezy se navíc šifrují pro každou dvojici zařízení zvlášť pomocí klíče dohodnutého přes ECDH. Zprávy se posílají s vypnutým příznakem retain. Provoz nevyžaduje vlastní server. Kdo má vlastní MQTT server, změní adresu `BROKER` v `spojeni.js` (TV + telefony) a v `parta.js` (hra na mobilech). Knihovny Eclipse Paho a QR Code Generator se načítají z tohoto projektu. [Licence knihoven](vendor/LICENSE.txt)

## Ovládání u jedné obrazovky

- Dvakrát stiskněte OK pro rychlý start s výchozím nastavením. U rozehrané hry je první volbou pokračování.
- V nastavení použijte na řádku počtu týmů, délky hry nebo režimu šipky doleva a doprava. Přes nabídku Otázky lze zvolit i lehčí Rodinný mix.
- Odpověď vyberte šipkami a potvrďte OK nebo Enterem. Čísla 1 až 4 rovnou potvrdí A až D. Funguje i kliknutí nebo dotyk.
- Na začátku tahu není vybraná žádná odpověď. Šipka dolů ze spodní řady přejde na pauzu. Klávesa P pozastaví nebo obnoví hru, F přepne celou obrazovku, pokud ji prohlížeč podporuje. Esc během otázky otevře pauzu.
- Po odpovědi předejte ovladač dalšímu týmu. Teprve potvrzením se zobrazí jeho otázka.
- Ve výsledcích můžete projít odpovědi a u některých otázek si přečíst vysvětlení.

## Pravidla

Každý tým dostane 3, 5, 10 nebo 15 otázek. Výběr upřednostňuje dosud neviděná zadání. Když jich zbývá málo, doplní je nejdéle nehrané otázky. V jedné partii se otázky neopakují.

- **Klasika** přidává bod za správnou odpověď. Chybná odpověď je za nulu.
- **Soutěž** přidává bod za správnou odpověď a dva body v posledním kole. Když tým chybuje, může další tým otázku ukrást za jeden bod. Vybírá ze zbývajících tří možností.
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
| Obtížnost | 1 pro dětskou, 2 pro střední, 3 pro těžší, 4 pro těžké otázky |
| Původní mix | 1 zařadí otázku také do původního mixu, 0 ji nabídne pouze v její obtížnosti |

Hra přijme i původní šesti- a osmisloupcové sady. Chybějící obtížnost se pro rodinné otázky doplní jako dětská, u ostatních jako střední. Bez příznaku původního mixu se otázka do mixu zahrne. Při importu stejné zadání aktualizuje otázku. Nová sada se přidá k dosavadním otázkám pouze v daném prohlížeči. Odebráním vlastních otázek se obnoví vestavěná sada. Jednotlivé téma musí obsahovat dost otázek pro zvolený počet týmů a délku partie.

## Úpravy a provoz bez sítě

Soubory lze otevřít přímo přes index.html. Na HTTPS si prohlížeče s podporou service workerů po prvním úspěšném načtení uloží hru i se zvuky a písmem. Dostupnost offline záleží na prohlížeči a volném úložišti. Na televizi se automaticky vypínají animace postav, pokud se prohlížeč hlásí jako televizní.

Pro změnu vestavěné sady upravte Na-tahu.csv a v kořeni projektu spusťte následující příkaz s Pythonem 3.9 nebo novějším. Používá pouze standardní knihovnu.

```sh
python3 tools/build.py --html ../Na-tahu.html
```

Příkaz zkontroluje data, sestaví questions.js, obnoví verzi mezipaměti v sw.js a vytvoří samostatné HTML pro hru u jedné obrazovky. Přepínač pro HTML lze vynechat. Před publikováním změn přes GitHub Pages spusťte sestavení i po úpravách grafiky nebo kódu a zahrňte do commitu také změněný sw.js.

Grafiku postav a ikon tvoří SVG v souborech art.js, zvirata.js a selfie.js. Lokálně přibalené písmo Outfit má licenci [SIL Open Font License 1.1](OFL.txt). Zvukové znělky jsou uložené v adresáři audio.
