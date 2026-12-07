# MODUL — proceduralne zgrade i obilazak · v0.51

ForgeNG **3.4.2**, zasnovan na [3D template-u](https://github.com/ForgEngDev/forgeng-3d-template) i [javnom API-ju](https://github.com/ForgEngDev/forgeng-api). Vendor runtime ima dokumentovanu ispravku mešovitog providnog/neprovidnog instanciranja; statički shader normala koristi inverzno transponovanu matricu za kose i neuniformno skalirane instance.

## Pokretanje

Node.js 22.22.2+ ili noviji podržani LTS i WebGPU pregledač.

```sh
npm install
npm run dev
npm test
npm run build
```

Pregled: http://localhost:3000/. Produkcijski izlaz: `dist/`.

Online: https://play.forgeng.dev/buildings/current/. Postupak objave i verifikacije: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Teksture

40 preuzetih kompleta za fasadu, pod i krov dostupno je u odeljku **07 Materijali i okruženje**. Izbor se primenjuje bez regenerisanja, u stvarnoj razmeri površine. Početna kombinacija: cigla, orahov parket i crveni crep. Obrada prelazi preko poravnatih greda, stubova i spojnih kocki, sa istom razmerom i početkom teksture kao na susednim panelima. Unutrašnja lica zidova i konstrukcije su bela i mat; podna obloga se primenjuje samo na gornja lica. Razmera i poreklo teksture ostaju isti pri promeni vidljivosti stakla i putanje instanciranja. Priprema, poreklo i ograničenja izvoza: [docs/MATERIALS.md](docs/MATERIALS.md).

## Katalog modela

Od v0.51 dodato je 13 pomoćnih grupa: samostalna i dograđena garaža, nadstrešnica, niz garaža, višespratna i podzemna parking garaža, šupa, radionica, skladište, hangar, portirnica, tehnički i poljoprivredni objekat. Dimenzije, rampe, pristupi, rasveta i granice ove faze: [AUXILIARY-BUILDINGS.md](docs/AUXILIARY-BUILDINGS.md). Naleganje stolarije koristi fizičke falceve i pokretne preklopne lajsne: [OPENINGS.md](docs/OPENINGS.md).

Početni prikaz je kompaktna porodična kuća: spoljašnji gabarit 9,35 × 7,55 m, podrum + prizemlje + sprat, bez naseljenog potkrovlja, na ravnom terenu. Opcija „Kompaktna kuća” čuva manju osnovu; nasumični raster i eksplicitne osnove 6×2 / 6×4 ostaju dostupni. Terasa sprata ima široka balkonska vrata uz glavnu spavaću sobu.

Spoljašnji detalji v0.23: odvodi uz zid sa zaobljenim kolenima završavaju u ravni betona (podzemna kišna kanalizacija je pretpostavljena); slemenjaci prate nagib krova; ravna krila imaju membranu, pad 2%, slivnik i opšave. Prozori imaju spoljne klupice sa padom i okapnicom. Ulaz dobija nadstrešnicu, označenu stazu i poravnate pristupne stepenike na ravnom terenu. Ispod terasa nema stubova.

Katalog ima 40 tipova. Broj nadzemnih etaža uključuje prizemlje, a potkrovlje i podrumi se vode odvojeno. U grupi **Island architecture** nalaze se modeli sa mape, uključujući vile, sportske objekte, stanice i aerodromske zgrade. [Parametri kataloga](docs/CATALOG.md)

| Tip | Nadzemne etaže | Podzemne etaže |
| --- | --- | --- |
| Porodična kuća | 1–3 | 0–1 |
| Stambena zgrada | 2–6 | 0–2 |
| Poslovna zgrada | 2–10 | 0–3 |
| Stakleni neboder | 12–24 | 0–4 |
| Supervisoki Y toranj | 80–180 | 0–6 |
| Industrijska hala | 1 | 0 |
| Hotel | 2–20 | 0–3 |
| Pozorište | 1–3 | 0–2 |
| Opera | 1–4 | 0–3 |
| Skupština | 1–5 | 0–2 |
| Univerzitet | 2–5 | 0–2 |
| Palata | 1–4 | 0–2 |
| Brvnara | 1–2 | 0–1 |
| Koliba | 1 | 0 |
| Ruralna / pustinjska kuća | 1–2 | 0–1 |

**Oblik / raspored krila** bira pravougaonu, L, U, široku ili stepenastu osnovu; institucije dodatno imaju ovalnu i kružnu rotundu. **Po varijanti** bira oblik deterministički iz semena. Kuće dobijaju povezana niska bočna krila; spratne grupe koriste aktivna polja konstrukcijskog rastera. Stepenasta varijanta povlači desnu stranu viših etaža i ostavlja terase sa pristupom iz hodnika. Dva jezgra nebodera ostaju u trajnom delu osnove. Hala zadržava veliki slobodan raspon, a Y toranj sopstvena tri krila i povlačenja.

Hotel ima apartmane sa kupatilima i recepciju. Pozorište ima salu, scenu i scenski toranj; opera salu i prelomljeni krov; skupština plenarnu salu i centralnu krovnu kupolu. Javni objekti imaju portik, raspored sedišta sa prolazima i više ulaza. Ovo su modularni prototipi tipova, bez detaljne scenske tehnike ili proračuna akustike.

Brvnara, koliba i ruralna kuća imaju različite boje, horizontalne drvene/panelne elemente i trem. Potkrovlje se uključuje nezavisno, a krov ostaje i kad je ono isključeno. Obodni okvir potkrovlja ima stubove, spojne kocke i grede, sa ispunama između njihovih lica.

Kontrole čuvaju izbor u URL-u: `family`, `floors`, `below`, `preset`, `seed`, `form`, `attic`, `yard`, `slope`, `clearance`. Ceo objekat je početni prikaz; etaža se bira zasebno. [Pravila i API](docs/CATALOG.md).

## Obilazak, materijali i izvoz

Dugme **Obiđi zgradu** uključuje kretanje sa kolizijama: WASD, Shift, Space, pogled prevlačenjem, E za interakciju i Esc za povratak. Panel sadrži početnu etažu, izbor lifta i odredišta. Podovi, otvorene stepenice i pomerena krila imaju stvarne kolizione površine. Y toranj ima tri prostrana ulazna hola, šest operativnih liftova i velike salone i radne prostore na spratovima.

Tri PBR obrade i konstruktivne boje biraju se u panelu. Automatski LOD zamenjuje udaljenu geometriju fasadnim modelom, a **Gradsko okruženje** prikazuje 48 okolnih zgrada pet tipova. Te susedne zgrade su scenografija sa pojednostavljenim kolizijama; obilazak enterijera odnosi se na izabranu glavnu zgradu.

**Preuzmi GLB** izvozi ceo model sa PBR materijalima, animacijama krila, kliznih liftovskih vrata i vožnje; može i pojednostavljeni LOD. **Preuzmi JSON** čuva pravila, geometriju, veze prostorija, stolariju, liftove i položaj igrača. GLB nema spoljne zavisnosti. [Kontrole, API, format i provere](docs/GAMEPLAY.md).

## Šta je implementirano u kući

Prva porodica **betonskog skeleta**, kuća **Po+P+1+Pk sa terasama, opcionim podrumom i potkrovljem**, tri gabarita. Svaka etaža ima četiri prostorije i otvorenu komunikaciju: hodnik sa holom i stepenicama uz ulaz. Sprat ima drugačiji raspored pregrada uz iste noseće ose. Raspored je izveden iz pravila i broja varijante; isti gabarit i broj daju isti rezultat.

| Gabarit | Osovinski rasponi X | Osovinski rasponi Z | Širina hodnika između osa zidova |
| --- | --- | --- | --- |
| Kompaktan | 4,2 + 4,8 m | 3,3 + 3,9 m | 1,4 m |
| Porodični | 4,8 + 6 m | 3,6 + 4,8 m | 1,5 m |
| Prostran | 5,4 + 6,6 m | 4,2 + 5,4 m | 1,6 m |

Profil koristi stubove i grede preseka 0,35 × 0,35 m i spojne kocke 0,35 × 0,35 × 0,35 m. Svaki zid na konstrukcijskoj osi, spoljašnji ili unutrašnji, ima širinu grede 0,35 m i poravnata oba lica. Samo slobodne pregrade imaju 0,15 m. Svi zidovi i vertikalni stubovi između spojnih kocki visoki su 2,65 m.

Tri nadzemne ravni okvira imaju po 12 greda i 9 zasebnih zlatnih spojnih kocki. Paneli debljine 0,24 m su između greda, sa poravnatim gornjim površinama. Pre postavljanja na teren nivoi poda su 0,35 i 3,35 m, a gornji okvir završava se na 6,35 m. Generator terena pomera ceo sklop na zajedničku kotu prizemlja. Međuspratni okvir i paneli generišu se samo jednom: sprat nema duplirani donji okvir. U kataloškom generatoru bez potkrovlja ostaje nizak dvovodni krov. Kada je potkrovlje uključeno, oni postaju njegova podna ploča sa stepenišnim otvorom.

Stepenice su uz unutrašnje lice fasadnog zida ulaznog hola; spoljašnji krak prati zid, a sredina hola i prilaz iz hodnika ostaju slobodni. Hol je povezan sa hodnikom otvorom preko cele svetle širine polja, bez vrata, dovratnika i zida iznad prolaza. Gazišta debljine 60 mm leže na dva stepenasta nosača; prostor ispod njih je otvoren. Dva kraka imaju širinu 0,95 m, 18 uspona od 166/167 mm, gazišta 240 mm i međupodest debljine 120 mm bez nožica. Otvor 2,77 × 2,00 m koristi postojeću fasadnu gredu uz zid, a ostale ivice imaju zasebne rubne grede i ogradu od 1,10 m. Izlaz sa sprata vodi na hol uz pristup sobama i terasi. Na najnižoj etaži površina hola uključuje prostor koji zauzimaju stepenice; na svim etažama iznad nje otvor je oduzet od površine.

Terasa se produžava 2 m od desne noseće ose preko prednjeg polja. Model prikazuje konzolnu terasu: podni panel, okvir, spojne kocke i ogradu na nivou sprata, bez stubova, donjih greda ili kocki na tlu ispod nje. Izlaz je kroz vrata hodnika sprata, a ograda pokriva tri slobodne strane. Geometrija ne uključuje statički proračun konzole.

Podrum je opcioni nastavak rastera 3 m ispod prizemlja, sa četiri pomoćne prostorije i otvorenim holom. Stepenice nastavljaju istom putanjom uz fasadu; pod prizemlja dobija otvor i rubne grede, bez dupliranja postojećeg okvira. Podrumska fasada je zatvorena, a sobe imaju vrata ka hodniku. U ovoj fazi nema podrumskih prozora ni spoljnog podrumskog izlaza.

`generateSite` postavlja horizontalno prizemlje 0,35–1 m iznad najviše kote tla uz gabarit. Probni teren je jedna ravna kosa površina sa nagibom −20% do 20% duž X ose. Iskop tačno prati spoljašnja lica kuće: tlo ne ulazi u podrumske prostorije. Temeljna ploča od 30 cm, obodne sokle širine 35 cm i oslonac srednjeg stuba pružaju se ispod najniže kote terena i najniže etaže, i kada je podrum isključen. Prikaz tla se može preseći u prednjem desnom kvadrantu ili potpuno sakriti. Ovo je demonstracija pravila postavljanja; uzorkovanje proizvoljnog terena, hidroizolacija i drenaža nisu još modelovani.

Potkrovlje je jedan otvoren prostor, dostupan nastavkom stepeništa iz spratnog hola. Postojeći gornji okvir ostaje jedinstven, a pod se razlaže oko otvora; na spratu se uklanja ograda koja bi zatvarala novi uzlazni krak. Nadzidak je 2,10 m radi slobodne visine na izlazu stepenica. Sleme je još 1,80 m iznad nadzitka, duž Z ose; nagib zavisi od širine gabarita. Krov ima rogove, zasebne panele od 10 cm, strehu od 45 cm i stvarne trougaone zabate sa prozorima u pravougaonom delu zida. Boje razlikuju delove, bez crepa, izolacije i drugih završnih slojeva.

Betonska staza širine 1 m obilazi kuću, a prizemna terasa dubine 3 m proširuje je uz postojeći ulaz na desnoj fasadi. Ploče od 18 cm ravne su sa pragom prizemlja; ispod njih je podzid do tla. Kota prizemlja uzima u obzir i najviši teren ispod celog popločanja, tako da beton ne nestaje u uzbrdici. Na višoj strani parcele kratke stepenice povezuju stazu sa stvarnom kotom terena; poslednja ivica gazišta dodiruje teren, a usponi ne prelaze 17 cm. Izdignute spoljne ivice sa visinskom razlikom većom od 45 cm dobijaju ogradu od 1,10 m, sa otvorom prema stepenicama. Zemlja se izrezuje i ispod podzida staza i terase.

Ovo su radne dimenzije za proceduralni vizuelni prototip, ne propisani arhitektonski minimumi ili statički verifikovan projekat.

## Podaci i generisanje

`src/scene/buildingData.ts` definiše etažu, a `src/scene/houseData.ts` sastavlja P+1:

- `PROFILE`: dimenzije porodice konstrukcije.
- `PRESETS`: nejednaki konstrukcijski rasponi i početni parametri rasporeda.
- `generateBuilding(presetId, seed)`: deterministički model iz pravila.
- `generateHouse(presetId, seed)`: etaže, zajednički međuspratni okvir, otvor, stepenište i terasa. `group` na elementu određuje kojoj celini pripada za prikaz.
- `generateSite(presetId, seed, settings)`: opcioni podrum, zajednička kota prizemlja, temelji, sokla i stvarni iskop u kosom tlu. `settings` sadrži `basement`, `slope` (%), `clearance` (mm), `attic` i `yard`.
- `atticData.ts`: otvoreno potkrovlje, gornje stepenište, zabati i krov.
- `yardData.ts`: nepreklapajući tlocrt staza i prizemne terase.
- `shapes.ts`: ravno osenčene trougaone prizme preko javnog ForgeNG GeometryData API-ja.
- `Room`: granice po osama, svetle mere između zidnih lica i neto površina umanjena za stubove.
- `Wall`: jedinstvena zajednička granica jedne ili dve prostorije; `onFrame` razlikuje zidove na gredama od slobodnih pregrada i određuje njihovu debljinu.
- `Opening`: vrata/prozor, položaj, širina, visina, parapet i veze prostorija.
- `BuildingPart`: geometrijski deo, tip, dimenzije i položaj u sceni.
- `wallCells`: razlaganje zida oko otvora i konstrukcije na nepoklapajuće pravougaone delove.

Dimenzije arhitektonskog modela su u milimetrima, a render geometrija je u metrima. Koordinacioni korak rasporeda je 100 mm, većina otvora koristi 50 mm. Spojevi, ograda i prilaz stepeništu koriste precizne koordinate bez prisilnog zaokruživanja na taj raster.

Tok: profil → konstrukcijske ose → prostorije → zajednički zidovi → otvori → razlaganje zida oko otvora/stubova/greda → 3D instance i 2D osnova.

Varijanta pomera pregrade, bez promene konstrukcijskih osa. Stubovi mogu delimično ulaziti u prostoriju; njihova površina se oduzima pri izračunavanju neto površine. Zidovi se ne dupliraju između susednih soba. Spoljašnji zidovi imaju prednost na spojevima sa pregradama: pregrade se završavaju na unutrašnjem licu fasade. Unutar iste grupe zidovi duž X ose imaju prednost, a zidovi duž Z ose završavaju se na njihovim licima.

## Vrata i prozori

Svaka zatvorena prostorija ima vrata ka hodniku. Prizemni hodnik ima ulaz na desnoj fasadi; isti položaj na spratu služi kao izlaz na terasu. Nadzemni deo ima deset vrata, deset prozora i dva široka prolaza bez vrata; podrum dodaje četiri vrata i jedan širok prolaz. Ulazni i spratni hol povezani su stepenicama.

Otvor vrata je 1,00 × 2,15 m. Bočni i gornji okvir od 5 cm ostavljaju slobodan prolaz 0,90 × 2,10 m. Širina prozora prilagođava se slobodnom segmentu zida; standardna visina je 1,20 m i parapet 0,90 m. Kupatilo koristi manji, visoko postavljen prozor.

Generator traži slobodno mesto za otvor uzimajući u obzir stubove i grede. Zidna geometrija se stvarno prekida na otvorima, uključujući špaletne. Otvori sada imaju pokretna krila: jednokrilna vrata, dvokrilni široki prozori i jednokrilni mali prozori, sa kvakama i šarkama. Staklo je providno i koristi refleksiju dnevnog IBL okruženja. Interakcije su odvojene od renderer-a i opisane u [docs/OPENINGS.md](docs/OPENINGS.md).

## Kontrole

- **Gabarit zgrade**: bira jedan od tri profila rasporeda.
- **Sve / Podrum / Prizemlje / Sprat / Potkrovlje**: brzi izbor vidljivih celina; pojedinačni prekidači kontrolišu etaže, okvire, terasu, stepenište, temelj i tlo.
- **Podrum / Nagib terena / Pod iznad najvišeg tla**: regenerišu objekat i njegov položaj. Isključivanje podruma zadržava temelje.
- **Potkrovlje i dvovodni krov / Staza i prizemna terasa**: nezavisno uključivanje novih sklopova; izabrani tlocrt ostaje vezan za ime etaže i kada se broj etaža promeni.
- **Presek tla**: sklanja prednji desni kvadrant zemlje radi pregleda podzemnog dela, nezavisno od preseka fasade.
- **Etaža osnove i prostorija**: bira tlocrt i spisak prostorija podruma, prizemlja, sprata ili potkrovlja; osnova sprata uključuje terasu i stepenišni otvor.
- **Varijanta / Generiši / ↻**: reprodukuje ili menja raspored pregrada.
- **Osnova**: vektorski prikaz iz istih podataka kao 3D; sobe, neto površine, svetle mere, stubovi, vrata i prozori.
- **Perspektiva / Spreda / Odozgo**: vraćaju 3D prikaz.
- **Presek**: sklanja prednju/desnu fasadu i plafonske panele; zadržava pregrade, grede i spojne kocke.
- **Ceo sklop / Skelet**: svi uključeni slojevi ili stubovi, grede i spojne kocke svih okvira.
- **Razmakni elemente**: razdvaja geometrijske delove bez menjanja njihovih dimenzija.
- **Vrata i prozori**: izbor otvora bez pomeranja kamere, animirano otvaranje/zatvaranje, trenutni ugao, zaključavanje i grupne komande za prikazana krila. Stolarija i staklo mogu se zasebno sakriti.
- **Slojevi**: uključuju/isključuju trinaest kategorija, uključujući stepenište i ograde. Broj u legendi je broj geometrijskih delova, ne broj logičkih zidova.
- Prevlačenje rotira, točkić i dugmad +/− zumiraju. Fokusirano platno podržava strelice, +/− i R.

Osnova prikazuje arhitektonski raspored nezavisno od 3D slojeva i razmicanja. Izbor 3D sloja ili režima automatski vraća 3D prikaz. Svi profili imaju istu topologiju; broj varijante menja pregrade zadnjeg dela kuće, dok stepenište i glavne ose ostaju na mestu.

## Prikaz i ForgeNG kompatibilnost

Koriste se ambijentalno svetlo i jedno fiksno usmereno svetlo. Dnevno IBL okruženje daje refleksiju staklu. Dodatna studijska svetla, bloom, dinamičke senke, SSR, SSGI, AO i kontaktne senke su isključeni da ne prekrivaju boje pri rotaciji.

U template-u na commitu `bd383b84c7f04b0a70ebeb9ce983a05ba87968dd` deklaracije instanciranja odstupaju od runtime-a: setter matrice je `setInstanceMatrix(index, matrix)`, a boja prima scalar RGBA kanale. Lokalni adapter `src/scene/instances.ts` ispravlja pozive bez izmena vendor fajlova ili privatnih import-a.

Početni pogled prikazuje celu kuću. Lokalna ispravka mešovitog neprovidnog/providnog renderovanja i regresioni testovi opisani su u [docs/RENDERER-PATCH.md](docs/RENDERER-PATCH.md).

Render koristi instancirane grupe za trinaest kategorija; zidovi imaju i tri oblika trougaone prizme sa proverenim kapacitetom. Regeneracija menja podatke u postojećim baferima. Promena veličine platna ide kroz javni `engine.resize`; orbit kamera se primenjuje posle template kontrolera.

## Provere i granice

Trideset tri testa proverava po 300 varijanti prizemnog i P+1 generatora. Proveravaju se preklapanja čvrste geometrije, slobodni otvori, pristup sobama i terasi, poravnati stubovi, neduplirana međuspratna konstrukcija, kapacitet instanci i determinističko generisanje. Posebno se proveravaju usponi, prostor od 2 m iznad gazišta, gornji podest i odsustvo konstrukcije u stepenišnom otvoru.

Dodatno se proverava 180 kombinacija gabarita, nagiba, izdizanja, varijanti i podruma: bez preklapanja, spojeni temelji i stubovi, prohodne veze etaža, slobodna visina podrumskog stepeništa, prazan iskop i neprekidna kosa površina tla.

Još 36 kombinacija proverava ceo sklop sa potkrovljem i popločanjem. Preklapanja kosih panela, rogova, zabata i terena proveravaju se stvarnim konveksnim presecima, a ne samo graničnim kvadrima. Proveravaju se i visina prolaza na stepeništu i gornjem podestu, dodir spoljnog stepeništa sa tlom, ograde i kapacitet instanci.

Dodatni testovi proveravaju krila u 7 položaja otvaranja za sva tri gabarita i tri varijante, zazore prema okviru, osovine, kapacitet instanci, brzinu animacije pri različitim frekvencijama kadrova, promenu smera, zaključavanje, čuvanje stanja i pokretne OBB kolajdere.

TypeScript/Vite build i renderovanje proveravaju se odvojeno. WebGPU je obavezan; nema rezervnog 3D renderer-a.

Još nisu implementirani: proizvoljni novi konstruktivni sistemi van kataloga, neograničen broj etaža, proizvoljno neravan teren, završni slojevi krova, slobodan oblik parcele, promena topologije, automatska provera propisa/statike, fizički precizno prelamanje stakla, nameštaj i onlajn biblioteka korisničkih projekata. JSON izvoz čuva parametre, geometriju i stanje lokalno.

## Licenca

Sačuvan je originalni [LICENSE](LICENSE). Važe uslovi originalnog template-a i ForgeNG engine-a. DM Sans i Space Grotesk se služe lokalno; OFL licence su u `css/fonts/licenses/` i u produkcijskom paketu.

## Proceduralne kuće i institucije (v0.12)

Kuće koriste 2–6 kolona i 2 ili 4 reda prostorija, uz dodatne hodnike i stepenišni hol. U automatskom režimu seme bira raster i raspone; eksplicitno su dostupni 6×2 i 6×4. Gabarit menja raspone prostorija. Svaki sprat ima konzolnu terasu uz dnevni boravak, sa dvokrilnim zastakljenim vratima 2,4 × 2,3 m i postojećom animacijom.

Katalog sada uključuje univerzitet (2–5 nadzemnih, 0–2 podzemne etaže) i palatu (1–4 nadzemne, 0–2 podzemne). Za pozorište, operu, skupštinu, univerzitet i palatu bira se jedna od šest kompozicija: klasična, palatna, dvorišna, utvrđena, ekspresivna i akademska. Generator kombinuje centralni portik, široko prilazno stepenište, simetrična krila, ritam prozora, pilastre, vence, lučne ukrase, kupole, paviljone, krovne školjke i tornjeve. To su originalne kombinacije pravila, ne rekonstrukcije konkretnih znamenitosti.

Nove kontrole se primenjuju odmah, čuvaju se u URL-u i JSON receptu. Novi oblici ulaze u GLB; silueta ostaje i u LOD prikazu.

## Ovalne institucije (v0.13)

Za pozorište, operu, skupštinu, univerzitet i palatu dostupni su `form:oval` i `form:rotunda`. To su stvarne osnove sa centralnim holom, 16 obodnih prostorija po etaži, radijalnim pregradama, prstenastim okvirom, stepenicama i liftom. Seme menja proporcije i bira dva ili četiri spoljašnja ulaza. `form:auto` uključuje oba nova oblika.

Obod je podeljen u 48 ravnih fasadnih segmenata koji vizuelno prate krivinu; vrata, prozori, podovi, venci, temelji i plato koriste istu geometriju. Stil menja kolonadu i završetak krova: kupolu, male paviljone, krunište, školjke ili otvoren centralni prostor na poslednjoj etaži. 2D osnova, obilazak, animacije vrata, LOD i GLB rade i sa ovim osnovama.
