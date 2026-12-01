# Materijali · v0.22

Uvezeno je 40 korisnikovih `*_2k.zip` kompleta iz Downloads. Originali nisu menjani.
`public/materials/catalog.json` beleži nazive arhiva, SHA-256 izvora, nazive mapa i dimenzije skenirane površine.
Priprema se ponavlja sa `python tools/import-materials.py <Downloads-path>` (Python + Pillow + NumPy).

- Boja: 2K WebP, sRGB, kvalitet 90.
- Normalna mapa: 1K lossless WebP, linearna, sačuvana konvencija izvora.
- ORM: 1K lossless WebP; R = AO (belo ako ga izvor nema), G = roughness, B = 0 za ove nemetalne površine.
- Height: 1K lossless WebP, linearna. Prednost ima displacement, zatim bump mapa; nedostajuća mapa je ravna. Dubina dolazi iz metapodataka izvora i ograničena je za stabilan prikaz.
- Dimenzije ponavljanja čitaju se iz `scanArea` / `physicalSize`, uglavnom 1×1 ili 2×2 metra.
- Kompleti se učitavaju po izboru, preko ForgeNG texture manager-a sa mipmapama i ponavljanjem. Učitavaju se samo izabrani kompleti, ne ceo katalog.

Sekcija **07 Materijali i okruženje** ima odvojene izbore za spoljašnje zidove, podove i krov. `Bez teksture` vraća prethodnu boju površine. Konstrukcijski prikaz privremeno isključuje teksture. Strane greda, stubova i spojnih kocki koje nastavljaju fasadu preuzimaju njenu obradu. Gornje strane podnog okvira preuzimaju pod; ista greda može imati podnu i fasadnu obradu na različitim stranama. Pregrade i terase ostaju odvojene. Fasadna tekstura ide samo na spoljašnja lica zidova i poravnate konstrukcije. Unutrašnja lica, pregrade, špaletne i plafoni imaju belu mat obradu. Parket se dodeljuje gornjim stranama podova i poravnatih greda; donje strane ploča nisu teksturirane parketom. Postojeći trouglovi dele se po obradi bez dodatnog sloja geometrije.

Promena ne regeneriše zgradu niti resetuje kameru. Učitavanje je atomsko, poslednji izbor ima prednost, a greška zadržava prethodni materijal. Izbor ostaje u URL-u i ulazi u JSON izvoz.

Puna geometrija koristi teksture; pojednostavljeni udaljeni LOD i okolne zgrade za sada koriste boje. GLB izvoz za sada sadrži geometriju, boje i animacije, bez teksturnih mapa; to je navedeno i uz dugmad izvoza.

Kompatibilnost: lokalni adapter koristi javne metode pinovanog ForgeNG 3.4.2 runtime-a koje nedostaju u njegovom `.d.ts`: `textureManager.load`, `setSurfaceMode`, material texture setters i `refreshMaterialBindings`. Poslednja metoda je potrebna nakon zamene mapa. Učitavač dobija apsolutne HTTP adrese, jer engine vodeću kosu crtu inače ponovo razrešava relativno prema svom asset root-u. Postojeća world-space projekcija ima režime 2 (dominantna osa) i 3 (krov). Shader je dopunjen zaštitom od nulte krovne baze na ravnoj ploči i korekcijom dužine niz nagib krova. Ranije ispravke instanciranja i normala ostaju sačuvane.

Izvori su korisnikovi materijali. Važe njihove izvorne licence; uvoz ne menja niti dodeljuje licencu.

## Kontinuitet preko konstrukcije

`frameFinish.ts` indeksira završne površine u prostornim ćelijama od 4 m i poredi orijentaciju, ravan i dodir sa konstrukcijskim stranama (tolerancija 2 mm). Postojeći trouglovi raspoređuju se u materijalne grupe; nijedan se ne duplira i ne dodaje se sloj preko postojeće površine. Istom world-space projekcijom zid, greda i čvor uzorkuju identičnu tačku teksture na spoju. Kose izložene rogove prati projekcija krova. Slobodne konstrukcijske površine koje ne nastavljaju izabranu oblogu zadržavaju osnovnu obradu.

Plan se računa pri generisanju, a promena tekstura samo osvežava GPU materijale. Prethodni sklop ostaje vidljiv tokom pripreme novih grupa; zastarela generacija ne preuzima prikaz. Neaktivne grupe uklanjaju se nakon potvrđene generacije. Konstrukcijski prikaz, slojevi, preseci, spratovi i broj elemenata ostaju dostupni. Kolizije i izvorna geometrija modela nisu promenjeni.


## Dnevno svetlo i dubina materijala

v0.16 koristi linearni PBR → ACES → izlaznu gamu 2.2. Paleta se pretvara iz sRGB u linearne vrednosti kao i teksture; prethodni gamma=1 je zatamnjivao srednje tonove. Dnevno nebo doprinosi ambijentu i refleksijama, a toplo usmereno svetlo daje stabilne PCF senke. Obuhvat senke se prilagođava modelu, ne orbiti kamere.

Normalne i visinske mape daju reljef fasadi i crepu kroz parallax occlusion mapping. Dubina se pretvara u UV pomak po stvarnoj razmeri skenirane površine. Tangentna baza prati smer world UV projekcije; zeleni kanal izvornih GL normalnih mapa se usklađuje sa smerom slike. POM koristi 12–40 koraka i 4 koraka dorade, prigušuje se na 20–50 m i pri oštrim uglovima. Ispravljeni su znak interpolacije dubine, interval binarne pretrage i smer poređenja za senku reljefa u vendor shaderu. Glatki parket nema POM, ali zadržava normalnu mapu.

Klizači **Reljef materijala** (0–150%) i **Ekspozicija** (0.6–1.6) reaguju na input događaj, bez regeneracije zgrade. Reljef 0 isključuje normalni i parallax efekat. Konstrukcijske boje ostaju dostupne.

Ovo je optička dubina površine: ne stvara pojedinačne crepove, ne menja siluetu, kolizije ili GLB geometriju. Ne predstavlja Lumen/globalno osvetljenje. Mape se mogu dopuniti bez ponovnog kodiranja boje: `python tools/import-materials.py --height-only <Downloads-path>`.


## Smanjeno ponavljanje opeke · v0.17

Pet fasada od opeke dobija izvedenu `color-even.webp` mapu. `tools/condition-masonry.py` uklanja deo ponavljajućih razlika u osvetljenosti skena u linearnom prostoru, koristeći periodično zamućenje logaritma luminanse (radijus 4 cm, jačina 85%). Srednja svetlina u linearnom prostoru je očuvana. Već ujednačena obojena opeka preskače korekciju. Originalna boja, sve normalne/ORM/visinske mape i izvorni ZIP ostaju sačuvani. Metapodaci beleže SHA-256 izvora i rezultata. Import automatski ponavlja ovu obradu; može se pokrenuti i zasebno.

UV razmera i položaj se ne menjaju. Nema rotacije pločica, nasumičnog pomeranja po elementima ili mešanja različitih redova cigle. Režim površine 4 dodaje blagu determinističku varijaciju boje prema svetskom položaju, istu na susednom zidu, gredi i spojnoj kocki. Krovni režim 3 ostaje odvojen. Varijacija boje više ne zavisi od prekidača POM reljefa.

Ovim se smanjuje uočljivost ponovljenih mrlja; izvorni mikrodetalji i geometrijski redovi opeke i dalje pripadaju ponavljajućoj teksturi. Ne predstavlja jedinstvenu teksturu za svaku ciglu. Ostali materijali zadržavaju svoje originalne mape.

Validacija: [masonry-validation.json](masonry-validation.json) poredi kontrast širokih šara pri istoj fizičkoj skali, srednju linearnu svetlinu i dimenzije slike. Za početnu fasadu `sexkaitb` kontrast filtriranog skena smanjen je oko 41%, uz promenu srednje linearne svetline od oko 0,15%. To je mera obrađene mape, ne tvrdnja da su svi ponavljajući detalji uklonjeni iz konačnog rendera.


## Pojedinačna opeka · v0.18

Početni `sexkaitb` više ne ponavlja celu fotografiju zida. `tools/build-brick-atlas.py` pronalazi fuge u visinskoj mapi i izdvaja 64 različite cele cigle. Isti izvorni pravougaonici koriste se za boju, normalnu, ORM i visinsku mapu. Atlas je 8×8 ćelija, 2048×1024 px po mapi, sa zaštitnim rubom 4 px i usklađenim malterom. `brick-atlas.json` čuva koordinate izvora, seed, razmeru i SHA-256 svih originalnih i izlaznih mapa. Originalne datoteke su sačuvane.

Režim 5 bira indeks cigle determinističkim celobrojnim hash-om svetske ćelije. Redovi su smaknuti za pola cigle, raster 18×6 cm približno prati veličinu cigala u skenu. Nema periodičnog vraćanja celog bloka 2×1 m. Ista pozicija na susednom zidu, gredi i kocki bira istu ciglu; visina redova se poklapa i na uglovima. Boja, normalna mapa, hrapavost, AO i svako POM uzorkovanje koriste isti atlas izbor. Eksplicitni gradijenti za mipmape sprečavaju lažno zamućenje na granici različitih atlas ćelija. Promena reljefa ne menja raspored.

Ovo zadržava 64 izvorne varijante koje se pojedinačno ponovo koriste; ne pravi beskonačno mnogo novih skenova. Fuge su namerno pravilne, a raspored starih velikih tamnih grupa se ne ponavlja kao pločica. Početni materijal koristi originalne boje tih cigala umesto ranije izjednačene `color-even` mape. Ostali materijali zadržavaju prethodni način mapiranja. Broj uzorkovanja/fajlova po aktivnom materijalu ostaje četiri mape; GPU memorija za početni komplet raste zbog veće rezolucije tri pomoćne mape.

Provera atlasa: [brick-atlas-validation.json](brick-atlas-validation.json) beleži raspodelu 64 varijante na 16.384 ćelije, odsustvo kratkog perioda izbora, dimenzije PBR mapa, dužine normala i skalarne kanale. SHA-256 originalnih mapa i atlasa proverava se u `tests/brick-atlas.test.mjs`.


## Opeka, kamen i udaljenost · v0.19

Atlas pojedinačnih elemenata sada koriste i Black Brick Facade (`uehgfgag`), Industrial Brick Ruin (`vcwhagu`), Red Brick Wall (`tgzpcj3bw`), Stone Pavement (`uizjbdpew`) i Thai Brick Wall (`tgshdjwk`). Fizički raster se meri iz izvornih fuga i scanArea, zasebno za svaki materijal. Svaki atlas ima 64 mesta; broj različitih izvornih isečaka je 44, 64, 39, 60 i 24. Kada sken ima manje od 64 cela elementa, oni se ravnomerno ponovo koriste, bez tvrdnje da su to novi jedinstveni skenovi. Recept i hash-evi ostaju u `brick-atlas.json` uz materijal.

Rubovi atlasa imaju boju i hrapavost maltera uzete iz svog skena. Popločanje koristi užu fugu, a Thai blokovi očišćene ivice isečka. Normale dobijaju dodatni nagib izveden iz visinske razlike na sintetisanoj ivici fuge. Red Brick je imao svetlu visinsku mapu na malteru i tamnu na ciglama: njegov izvedeni atlas obrće visinu i XY komponente normala da cigle budu ispupčene. Izvorne datoteke se ne menjaju.

Curated Stone Facade (`vjqifhu`, režim 6) zadržava nepravilne oblike skena. Koristi tri deterministička UV pomeraja na trougaonoj mreži, sa neprekidnim barycentričnim težinama i prelazima ponderisanim visinom. Sve PBR mape i POM koriste isti izbor i iste težine. Nema rotiranja kamena ili mešanja regularne opeke sa ovim postupkom. Čitljiv izvor helpera je `tools/surface-sampling.wgsl`; ugrađeni vendor shader mora odgovarati tom izvoru, što test proverava. Ovaj režim troši više uzorkovanja tekstura od jednostavnog atlasa.

Raspored ne zavisi od udaljenosti kamere. Pri udaljavanju se ne vraća stara ponavljajuća mapa: koriste se mipmape sa eksplicitnim gradijentima. POM i samosenčenje visine sada uzorkuju odgovarajući mip nivo, a optička dubina i dalje glatko slabi na 20–50 m i pri vrlo kosim uglovima. Boja, reljef, izbor elementa i nastavak preko okvira ostaju usklađeni. Reljef ne menja geometrijsku siluetu i konačni broj izvornih detalja ostaje ograničen.

Asset validacija: [surface-materials-validation.json](surface-materials-validation.json). Testovi pokrivaju sve tražene profile, fizičke mere, sinhronizovane PBR mape, hash-eve izvora i izlaza, shader helper i nezavisnost rasporeda od udaljenosti.


## Castle Floor Stone · v0.20

Castle Floor Stone (`tdblbcyt`) je isključivo podni materijal. Eksplicitna namena `floor` u nazivu izvornog paketa sada ima prednost nad opštim pravilom za kamen, mermer i beton; isto važi za Dusty Concrete Floor. Ispravka postoji i u uvozniku, pa ponovni uvoz ne vraća podne materijale među fasade. Stari URL sa Castle fasadom se odbacuje i koristi se podrazumevana fasada.

Castle koristi režim 6 i fizičku razmeru skena 2×2 m: tri pomerena uzorka sa visinski ponderisanim prelazima, zajednička za boju, normalu, hrapavost/AO i POM. Pod se mapira po svetskim XZ koordinatama, bez resetovanja uzorka na granicama podnih panela ili greda. Time se razbija ponavljanje cele kvadratne fotografije; izvorni detalji i dalje potiču iz jednog ograničenog skena. Mipmape smanjuju treperenje iz daljine, a reljef ostaje dostupan izbliza.

Provereno: odsustvo Castle iz fasadnog izbora, prisustvo među podovima, oporavak starog URL-a, prikaz poda u preseku iz daljine i izbliza, bez grešaka u browser konzoli. Testovi pokrivaju kategorije oba kataloga, odbijanje nevažeće fasade i povezivanje svih PBR mapa sa fizičkom razmerom i reljefom.


## Krovovi, rogovi i oluci · v0.21

Svih šest krovnih setova koristi atlase usklađenih isečaka skena. `tools/build-roof-atlas.py` čuva originale, granice izvora, fizički raster i SHA-256 izvora/izlaza u `roof-atlas.json`. Atlas ima 64 mesta, sa ponovljenim varijantama kada izvor sadrži manje različitih isečaka. Zajednički rubni profil je izveden iz skena: čuva preklop i oblinu crepa, bez ravnog maltera. Boja, normale, ORM i visina imaju identične isečke. Redovi i smer polaganja ostaju pravilni; hash bira pojedinačni isečak umesto ponavljanja cele fotografije. Smaknuti redovi ostaju na zaobljenom crepu i svetlim pločama.

Režimi 7 (poravnati redovi) i 9 (smaknuti redovi) koriste fizičku razmeru po nagibu krova, eksplicitne gradijente i mip nivoe, uz isti izbor za POM. Režim 8 je rezervisan za drvo. Izvorni sken je konačan: pojedinačni detalji se ponovo koriste, a pravilne linije redova nisu nedostatak koji se uklanja.

Postojeći trouglovi krovnih panela su podeljeni: pokrivač ide samo na gornje površine, a bočne i donje površine kosih panela i svi rogovi koriste Wooden Planks (`vlznbajfw`). Ne dodaju se koplanarne obloge. Rogovi postoje i kada je potkrovlje isključeno. Betonski stubovi i serklaži zadržavaju fasadnu obradu.

Kuće, brvnare, kolibe i ruralne kuće dobijaju po jedan otvoreni pravougaoni metalni oluk duž svake donje strehe glavnog dvovodnog krova, sa završecima, četiri ispusta, kolenima, vertikalnim cevima i obujmicama. Mere se izvode iz generisanog krova. Od v0.23 cevi završavaju u ravni betona, uz pretpostavljen priključak na podzemnu kišnu kanalizaciju. Elementi se uključuju u sloj krova, GLB/JSON i pojednostavljeni prikaz. Ovo je geometrijski prikaz bez simulacije vode; institucionalni krovovi nemaju ovaj automatski sistem.

Provere pokrivaju šest atlasa i hash-eve, PBR vezivanje, deljenje krovnih trouglova bez dupliranja, drvene rogove, broj i položaj oluka/cevi i postojeće testove preklapanja kuća različitih spratnosti, osnova i potkrovlja.


## Odvodi uz fasadu · v0.22

Vertikalne cevi sada prate lice bočne fasade: cev prečnika 10 cm ima 2,5 cm zazora do zida, a obujmice su povezane kratkim nosačima koji dodiruju fasadu. Položaj se računa iz gabarita zida, nezavisno od strehe. Dva povezana segmenta kolena vraćaju odvod sa oluka na strehi do cevi uz zid, i po X i po Z osi. Cevi su unutar dužine bočne fasade, umesto izvan oba ugla kuće.

Ako terasa, nadstrešnica ili otvor zauzimaju željeni položaj, generator bira najbliže slobodno mesto uz isti zid i produžava povratni segment ispod strehe. Provere pokrivaju zazor do zida, kontakt nosača sa fasadom i postojeće testove sudara za domaće grupe, različite osnove, spratnost i potkrovlje.

## Spoljašnji detalji · v0.23

Kružna kolena koriste četvrtinu torusa (cev Ø100 mm, poluprečnik savijanja 200 mm), spojenu sa kružnim ravnim segmentom. Na betonu nema površinskog izlivnog kolena. Glavni krov dobija segmentirane slemenjake koji prate oba nagiba. Ravna bočna krila imaju membranu sa padom 2%, vidljiv slivnik, bočne okapnice i opšav uz fasadu; njihov materijal je nezavisan od izbora crepa. Podzemne cevi nisu modelovane.

Spoljne klupice prozora imaju pad 8% i donju okapnicu. Ulazna nadstrešnica koristi istu odvojenu obradu ravnog pokrivača. Pristupna staza menja postojeće ćelije popločanja, bez koplanarnog sloja preko njih. Testovi preklapanja koriste prostornu konveksnu dekompoziciju za zakrivljene cevi i rotirane kose detalje, umesto pogrešnih ne-rotiranih kutija.

## Stabilna unutrašnja obrada · v0.24

`frameFinishPlan` sada razdvaja i zidne/podne/plafonske trouglove. Strana fasade određuje se prema vlasničkoj prostoriji i normali lica, nezavisno od kamere; unutrašnja obrada ostaje bela i pri promeni fasadnog materijala. Konstrukcijski prikaz zadržava dijagnostičke boje.

Ispravljena je pinovana runtime putanja brzog instanciranja: svi puni, parcijalni i dopunski prenosi sada čuvaju `surfaceGridEnable`. Ranije su brzi prenosi podrazumevali nulu, pa je promena vidljivosti providnog stakla mogla da prebaci pod sa svetskih na lokalne UV koordinate, menjajući razmeru i poreklo šare. Promena režima označava sve aktivne instance za ažuriranje. Regresioni test izvršava stvarni kolektor i pripremu GPU podataka za pojedinačne i višestruke grupe, sa staklom i bez njega, uz parcijalne izmene, rast i smanjenje broja instanci.

## Pločice na spratnim terasama · v0.27

Gornja površina podova grupe terrace koristi Decorative Stone Tiles (umekaebfw), nezavisno od izbora parketa. Bočne strane i donja strana su bele; površine se razdvajaju na postojećim trouglovima, bez preklopljenih obloga. World UV projekcija drži raspored stabilnim, a visinski reljef je ograničen na 3 mm pri 100%. Konstrukcijski prikaz isključuje teksturu. Gelenderi koriste postojeći metalni PBR materijal (metallic 0,8 / roughness 0,28); poseban metalni texture set nije prisutan u katalogu od 40 materijala.


## Usklađena stolarija · v0.28

Kontrola Materijal vrata i prozorskih okvira bira toplu belu plastiku ili prirodno drvo. Ista obrada važi za puna krila vrata, prozorska/balkonska krila i fiksne štokove označene openingId. Kvake, šarke, gelenderi i staklo ostaju odvojeni. Drvo koristi postojeći vlznbajfw set, sa lokalnim UV koordinatama vezanim za krilo i isključenim parallaxom. Izbor se odmah prikazuje i čuva u URL parametru joinery-material i JSON receptu. GLB čuva ujednačene boje i PBR faktore, uz postojeće ograničenje izvoza bez tekstura.


## Unutrašnji podovi i rasveta · v0.29

WetFloor koristi Decorative Stone Tiles (umekaebfw), UtilityFloor Dusty Concrete Floor (wckscdz). Room-floor podmreže čuvaju world UV i ukupnu površinu. Novi testovi proveravaju očuvanje površine i raspored materijala. Ambijentalni intenzitet je 0,04, IBL 0,10, SSAO ostaje isključen (trenutna putanja previše zatamnjuje i otvoreni eksterijer). Kuće imaju plafonske svetiljke i najviše 24 aktivna topla spot svetla; izvori imaju fiksna mesta u prostorijama, GUI ih može ugasiti. Ovo je raster aproksimacija rasvete, bez pune simulacije indirektnog svetla i senki svakog spot izvora. Svetiljke/rasveta su za sada deo pregleda, a postojeći GLB izvoz i dalje nema teksturne mape ni svetla.

## Plato, štokovi i pragovi · v0.32

Otklonjeno je dvostruko iscrtavanje prizemne terase: delovi kojima upravlja obrada pojedinačnih lica više se ne šalju i osnovnom rendereru. Test izvršava stvarni `Building.refresh` i proverava da svaki statički deo pripada tačno jednoj putanji.

Gornje površine celog dvorišnog popločanja i spoljašnjih stepenika sada koriste iste Decorative Stone Tiles kao prizemna i spratne terase, sa istim svetskim UV koordinatama i reljefom do 3 mm. Bokovi ostaju beli. Uklonjena je zasebna siva traka pred ulazom.

Štokovi se prikazuju kroz istu obradu lica, uz pravilan izbor plastike/drveta. Skrivene kontaktne površine na spoju sa zidom i susednim delovima štoka ne iscrtavaju se u sastavljenom modelu; vraćaju se u razmaknutom prikazu. Pokretna krila ostaju zasebna, sa istim materijalom.

Pragovi spoljašnjih vrata kuća zamenjuju gornjih 12 mm postojeće konstrukcije u otvoru, bez preklopljene ploče preko poda. Gornja površina ostaje ravna sa podom i preuzima izbor plastike/drveta, umesto parketa iz sobe. Geometrija i boja praga ulaze i u GLB; provera potvrđuje očuvanu zapreminu i odsustvo preklapanja.



## Dnevno svetlo i senke · v0.33

Uzroci nesklada: shadow strength 0,75 ostavljao je 25% direktnog sunca u zaklonu, dok su ambijent 0,04 i IBL 0,10 davali vrlo malo dopunskog svetla. Shader je vec skaliranu boju ambijenta ponovo mnozio intenzitetom, a pogled pod malim uglom dodatno gasio difuzno indirektno svetlo preko Fresnel faktora namenjenog refleksiji.

Sada sunceva senka potpuno blokira direktno svetlo; mekocu i dalje daje PCF. Ambijent je 0,16 uz blago hladnu boju, IBL 0,35; sunce i ekspozicija ostaju 2,5 i 1. Intenzitet ambijenta primenjuje se jednom. Difuzno indirektno svetlo koristi konstantni materijalni F0, a refleksija zadrzava Fresnel zavisnost od ugla. Uklonjeno je posebno propustanje senke na donjim i zadnjim licima. Geometrijska normala ogranicava direktno osvetljenje: reljef ne moze da prima sunce iza zida, uz gladak prelaz u uskoj zoni horizonta. Ovo vazi i za lokalna svetla kroz zajednicki obracun radiance.

Provereni su isti ugao pre/posle, krupan plan fasade, okviri i promena ugla kamere. Numericke regresije proveravaju neosvetljenu stranu, bacenu senku, prelaz na horizontu, linearnu jacinu ambijenta i stabilnost difuzne komponente pri promeni pogleda. Ovo ostaje raster dnevni pregled sa globalnim nebom/ambijentom: nema prostorno resene indirektne rasvete ni fizicke simulacije odbijanja svetla kroz prostorije. Refleksija neba na metalu i staklu u senci ostaje ocekivana.


## Stabilna sobna rasveta · v0.34

Uzrok skokova u osvetljenju pri rotaciji: aplikacija je sortirala do 24 svetiljke po udaljenosti od kamere, dok je uniformni GPU paket primao samo osam izvora ukupno. Sunce je zauzimalo prvi slot, pa je ostajalo sedam sobnih izvora. Rotacija i promena visine kamere zato su menjale koje su sobe zaista osvetljene, iako su sve plafonske svetiljke izgledale ukljucene.

Svaka svetiljka sada ima stabilan slot vezan za prostoriju. Izbor i redosled ne zavise od kamere. Zajednicka konstanta light-capacity.js postavlja 128 izvora u CPU alokaciji, prenosu, metapodacima senki i svim kopijama WGSL ABI-ja. Jedno mesto rezervisano je za sunce; velika kuca 6 x 4 sa tri nadzemne etaze i podrumom koristi 112 sobnih svetiljki. Nema tihog odsecanja: prekobrojni plan prijavljuje gresku pre promene modela rasvete. Bazen raste samo koliko model zahteva, a neiskorisceni izvori se iskljucuju nakon regeneracije.

Prekidac, izbor etaze, obilazak, LOD i razmicanje elemenata i dalje kontrolisu vidljivost. Svetiljke ne menjaju vlasnika pri filtriranju. Lokalna svetla bez mape senke preskacu nepotrebno uzorkovanje senke; reljef ne uzorkuje lokalne izvore van njihovog dometa. Aktivni shader i dalje obraduje stvaran broj izvora, ne svih 128 rezervisanih mesta. Ovo nije clustered lighting; cena raste s brojem aktivnih svetiljki. Sobna svetla i dalje nemaju pojedinacne senke, niti je ovo puna simulacija indirektnog osvetljenja.

Regresija izvrsava stvarni InteriorLighting i stvarni writeLightUniform: puna rotacija i tri visine kamere moraju dati identicne pozicije, jacine, stanja i GPU podatke. Dodatno se proveravaju velika kuca, prekidac, etaze, LOD, razmicanje, regeneracija i usaglasenost kapaciteta CPU/WGSL. Promena refleksije stakla pri promeni ugla i dalje je ocekivana; ona nije ukljucivanje/iskljucivanje sobne rasvete.


## Dan / Noć i spoljašnja rasveta · v0.35

Prekidač u 3D prikazu gasi sunce i dnevni IBL, postavlja tamno nebo i uključuje sijalice. Povratak na dan vraća sačuvane boje i intenzitete neba/ambijenta i gasi sijalice. Kontrola Sijalice · kuća i dvorište može nezavisno da ih uključi ili isključi u oba režima. URL parametri night i lights i JSON recept čuvaju stanje. Ekspozicija ostaje korisnikov izbor. Noćni ambijent 0,012 daje samo slabu hladnu dopunu; nema skrivenog dnevnog izvora. Automatski skybox fallback isključen je noću da renderer ne bi svakim kadrom poništavao tamno nebo.

Plafonski izvori i fasadne svetiljke koriste javni scene.add.spotLight API; niske dvorišne svetiljke koriste scene.add.pointLight. Do osam zidnih izvora prati stvarna spoljašnja vrata, a do četiri dvorišna izvora stoje na postojećim popločanim površinama. Isključivanje dvorišta uklanja te svetiljke. Kućišta i svetleća stakla prikazuju stanje sijalica. Položaji i identiteti izvora ostaju vezani za model, bez sortiranja po kameri. Regeneracija odjavljuje stare spoljašnje izvore kroz unregisterLight.

Od 128 mesta rezervisana su jedno za sunce i 12 za spoljašnje izvore. Najveća kuća i dalje staje sa 112 sobnih izvora. Noć koristi ograničenje enginea od četiri izvora sa senkama: fiksni plafonski izvori na prizemlju i spratu, prvi fasadni spot i prvi dvorišni point (šest cube lica), na kvalitetu 2048. Ostali izvori nemaju sopstvenu mapu senke; ovo nije puna indirektna rasveta i svetlo tih izvora može prolaziti kroz prepreke u dometu. Dnevni režim vraća sunčevu mapu 4096. Prikaz rasvete važi za postojeće domaće tipove kuća; svetla i kućišta još nisu deo GLB izvoza.

Regresije proveravaju ponovljeni Dan/Noć prelaz, vraćanje dnevnih podešavanja, ograničenje broja svetala, položaje na fasadi/popločanju, upotrebu stvarnog spot/point API-ja, master prekidač i odjavu pri regeneraciji. Lokalno vizuelno provereni dan, noć sa sijalicama, noć bez sijalica i regeneracija; konzola bez upozorenja i grešaka.


## Vidljivi izvori i bloom · v0.36

Svetiljke sada imaju eksplicitnu boju emisije preko javnog material.setEmissiveColor(engine, r, g, b) i učestvuju u bloom prolazu preko setBloomEnabled(true). Prethodni setEmissive poziv množio je podrazumevanu crnu emissive mapu, pa sama jačina nije davala svetleći izvor. Metalna kućišta ostaju bez emisije. Plafonski paneli koriste intenzitet emisije 6, a fasadni/dvorišni difuzori 8. Ovo ne menja jačinu spot/point osvetljenja okolnih površina.

PostFx.configureBloom postavlja strength 0,75, threshold 1,25 i radius 0,65. enableBloom prati noć, uključene sijalice i sastavljen model; dan i gašenje sijalica gase efekat. Emisija se gasi i pri razmicanju elemenata. Zadržana je engineova depth-aware obrada. Nema dodatnih billboard oreola. Svetleći deo fasadne lampe je visok 10 cm i nalazi se ispod poklopca, sa otvorenim bokovima; više nije zaklonjen kućištem.

Provereni isti kadar sa i bez bloom efekta, cela kuća, krupniji pogled na spoljne svetiljke, plafonski panel tokom obilaska, ugašene sijalice i povratak na dan. GPU konzola bez grešaka i upozorenja. Testovi izvršavaju stvarne kontrolere, proveravaju boju i prekid emisije, bloom prelaze bez ponavljanja podešavanja po kadru i odsustvo preklapanja difuzora sa neprovidnim kućištima.


## Sobni spot izvori i prekidači · v0.37

Plafonski izvori koriste javni scene.add.spotLight, usmereni nadole (innerAngle 45, outerAngle 75), sa stabilnim identitetom prostorije. Svaka prostorija postojećeg plana plafonskih svetiljki ima nezavisno on/off stanje. U početnoj kući ima 15 prekidača, uključujući hodnike i podrum. Plan i dalje obuhvata glavne pravougaone prostorije domaćih tipova; potkrovne i dodatne wing prostorije nisu deo postojećeg plana plafonske rasvete. Ispravljen je identifikator brvnare (logCabin umesto cabin), pa sada i ona dobija sobnu rasvetu.

Prekidač je na unutrašnjem licu čvrstog dela zida, na 1,10 m od gotovog poda. Prednost ima slobodna strana uz vrata, zatim druga strana i slobodan zid. Pozicija se proverava protiv stvarne geometrije i otvora. Taster menja položaj i boju; diskretna orijentaciona tačka ostaje vidljiva u mraku, bez dodatnog svetlosnog izvora. U obilasku E ili odgovarajuće HUD dugme radi samo do 1,7 m, iz iste prostorije i etaže, kada je pogled usmeren ka prekidaču. Vrata i liftovi zadržavaju E kada prekidač nije cilj.

Glavna komanda Sijalice i Dan/Noć postavljaju sva sobna stanja i spoljašnju rasvetu. Lokalni prekidač može upaliti sobu i nakon globalnog gašenja; dvorište ostaje ugašeno. Mešovito stanje prikazano je na glavnom checkboxu i brojačem upaljenih prostorija. Emisija/bloom pojedinačnog plafonskog panela prati njegov spot izvor; uključeni i isključeni paneli imaju odvojene instancirane mreže. Rotacija kamere ne menja stanja. Regeneracija uklanja stara sobna stanja i inicijalizuje novu kuću prema glavnoj komandi.

Za igru: GameScene.getRoomLightingController() vraća kontroler sa definitions, isOn(roomId), set(roomId,on), toggle(roomId), setAll(on), subscribe(fn), snapshot() i restore(snapshot). Snapshot je verzionisan; vraćanje proverava zapis pre promene stanja. JSON izvoz sadrži lighting.rooms, lighting.switches i lighting.ceilingLights sa roomId, tipom spot, položajem, smerom, uglovima konusa, dometom, intenzitetom i stanjem. GLB još ne sadrži ove svetiljke/prekidače; JSON omogućava njihovo ponovno kreiranje u igri. Individualna stanja nisu u URL-u, već u snapshotu/JSON-u.

Prošlo je 140 testova, uključujući 96 domaćih rasporeda sa potpunim poklapanjem sobnih izvora i prekidača, podršku zida i odsustvo prekidača u otvorima, nezavisno gašenje jednog GPU izvora, čuvanje/vraćanje stanja, regeneraciju i zabranu aktivacije iz druge prostorije/etaže. Lokalno vizuelno potvrđeno 15→14 uključenih prostorija pritiskom E, zatim sve ugašeno→samo hodnik uključen; bez GPU upozorenja/grešaka. Ograničenje lokalnih senki iz v0.35 ostaje isto.


## Vrata između etaža i širi sobni izvori · v0.38

Vrata su nestajala zato što je stolarija filtrirana na tačnu etažu stopala igrača, dok su zidovi u obilasku ostajali vidljivi na ±2 etaže. Stolarija sada koristi isti raspon kao konstrukcija; zaseban ručni izbor etaže i dalje radi. Regresija izvršava stvarne Building.refreshJoinery i JoineryRenderer za uzastopni prolazak kroz podrum, prizemlje i sprat, poredeći matrice vrata i vidljivo staklo.

Ostaje jedan spot po prostoriji postojećeg plana, bez dodatnih pomoćnih izvora. Intenzitet raste sa površinom sobe (2,1 + 0,16 × koren površine, najviše 4), a domet obuhvata najudaljeniji ugao pre početka slabljenja dometa. Unutrašnji poluugao je 76–84°, spoljašnji 88°, uz attenuation [1, 0.08, 0.012]. Parametri se primenjuju javnim setConeAngles/setAttenuation API-jem i izvoze u JSON-u. Test uglova proverava pod i visinu 1,10 m za kompaktne, porodične i velike osnove, sa tri semena. Nezavisni prekidači i stabilni GPU slotovi ostaju aktivni.

Lokalno vizuelno potvrđena zatvorena vrata sprata dok su stopala još na stepenicama prizemlja (y=2,52 m), kao i nakon dolaska na sprat (y=3,35 m). Osvetljenje provereno u noćnom hodniku i na stepeništu; konzola bez grešaka/upozorenja. Ograničen broj mapa senki i odsustvo potpune indirektne rasvete ostaju kao u v0.35; široki spot nije simulacija odbijanja svetla od plafona.


## Široki spot i dnevno svetlo kroz prozor · v0.39

Noćne horizontalne pruge reprodukovane su na zapadnom unutrašnjem zidu dnevne sobe. Receiver-plane korekcija u zajedničkom shadow shaderu koristila je apsolutni prag determinante 1e-9; široka projekcija od 176° smanji UV izvode ispod tog praga i preskoči korekciju na potpuno pravilnom zidu. Prag sada zavisi od proizvoda dužina UV izvoda, sa zaštitom za degenerisane izvode. Hardware PCF prebias lokalnih izvora pokriva polovinu texel otiska; prethodni plafon od šest baseBias vrednosti nije pokrivao široki spot. Directional ograničenje ostaje isto. Izmena je usklađena u core, asset i renderer kopiji zajedničkog shadera. Svetla, njihove senke i broj sobnih izvora nisu uklanjani.

Dnevni preset sada koristi popodnevni smer [-0.55, -0.65, 0.65]. Prethodni strm južni smer ostavljao je zastakljenje prizemne dnevne sobe iza balkonske ploče, dok su suprotni prozori bili na neosunčanoj fasadi. Novi smer prolazi kroz nezaštićeni prozor i daje vidljivu osunčanu površinu poda i senku okvira i kada je prozor zatvoren. Staklo i ranije ima castShadows(false); čvrsti okvir i zidovi zadržavaju senke. Ovo je promena demonstracionog položaja sunca, ne simulacija sunčeve putanje ili puna globalna iluminacija.

Regresija računa UV izvode perspektivnog spot-a na vertikalnom zidu na više rastojanja i gustina piksela, izvršava stvarne izraze shader korekcije, proverava PCF otisak i degenerisani slučaj. Zaseban test prati sunčev zrak od poda kroz prozor prema svim trouglovima konstrukcije početne kuće. Testovi proveravaju i usklađenost sve tri distribuirane kopije shadera.

Lokalna kontrola konačne verzije: noćni zid bez ponavljajućih horizontalnih traka; dnevni pod i zid primaju sunčev snop sa senkom zatvorenog prozorskog okvira. U dnevnom kadru svih 15 sobnih sijalica i dvorište su ugašeni. Konzola bez grešaka/upozorenja. Prošlo je 145 testova i produkcijski build. Indirektno dnevno osvetljenje i dalje koristi postojeći sky/ambient model, bez pune simulacije odbijanja svetlosti kroz prostorije.

## Stambena, poslovna zgrada i stakleni neboder · v0.40

Tri pravougaone porodice (`residential`, `office`, `tower`) koriste zajednički sistem završnih obloga, stolarije, pragova, dnevne/noćne rasvete i sobnih prekidača. Ovo proširenje ne obuhvata zasebni supervisoki Y toranj ni institucionalne tipove. Zadržani su njihovi rasteri, limiti etaža, jezgra, liftovi i ravni krovovi; nema nametanja kućnog kosog krova ili otvaranja fiksne staklene fasade.

Gornja površina svake međuspratne ploče i horizontalne grede deli se po čistim granicama prostorija. Parket ne ide na spoljne ivice ni otkrivene delove stepenastog gabarita. Kupatila imaju pločice, podrumi i tehničke sobe beton, a balkoni, spoljne ploče i plato dele materijal terase. Bočne i donje površine ostaju bele. Podele su stvarne disjunktne površine, bez dodatnog koplanarnog sloja; teksture i dalje koriste zajedničke world koordinate. Seče se cela gornja četvorougaona površina, što omogućava ponovnu upotrebu geometrije između spratova i izbegava hiljade pojedinačnih mesh-eva.

Spoljašnji štokovi su duboki 80 mm; ravni krila i prozora usklađene su kao na kući. Gornje kote balkonskih vrata i prozora su poravnate, balkonska vrata proširena, ulazi najmanje 1,8 m gde otvor dozvoljava. Prag od 12 mm zamenjuje vrh ploče i prati plastiku/drvo štokova. Stambeni balkoni imaju dubinu 1,4–1,8 m i ploču od 180 mm; počinju na spoljnom licu zida. Metalni gelenderi i rukohvati stepenica imaju odvojene stubove i prečke. Odvodi ravnog krova prate fasadu do betona, sa stvarnim otvorom kroz parapet. Stubovi nestaju iz neaktivnih delova L/U/stepenaste osnove.

Svaka modelovana soba, hodnik, jezgro i podrumska prostorija dobija jednu široku plafonsku spot svetiljku, vidljiv svetleći panel i zidni prekidač. U zastakljenom jezgru prekidač može biti na punom prednjem zidu lifta; svetiljka je van otvora stepeništa i liftovskog šahta. E interakcija, stanja, master komanda, bloom, snapshot i JSON plan rade kao na kući. Spoljni spot izvori su vezani za stvarne apsolutne koordinate otvora; dvorišni stubovi koriste pointLight.

Engine ostaje ograničen na 128 registrovanih izvora: sunce, do 115 sobnih spot izvora i do 12 spoljnih izvora (8 spot + 4 point). Ako soba ima više, svi paneli i stanja postoje, ali aktivni izvori daju prednost izabranoj/posećenoj etaži i susednim etažama. Promena ugla kamere ne menja dodelu. U punom noćnom prikazu velikog nebodera nisu sve etaže istovremeno detaljno osvetljene; UI to navodi. Ograničenje četiri lokalne mape senki ostaje, bez pune globalne iluminacije. GLB i dalje ne izvozi svetla, prekidače ili teksturne mape; JSON sadrži njihove definicije i stanja.

Regresije obuhvataju minimalan/maksimalan broj etaža, maksimalne podrume i pravougaone, L, U, široke i stepenaste osnove. Proveravaju odnos soba/svetiljki/prekidača, oslonce prekidača, svetiljke van šahtova, svaki trougao unutrašnje podne obloge, materijale balkona, pragove i stolariju, ponovnu upotrebu geometrije i budžet izvora pri obilasku visokih i podzemnih etaža. Kontroleri rasvete izvršavaju se sa stvarnim modelima uz mock javnog API-ja.

Lokalno su pregledani stepenasta stambena zgrada, poslovna zgrada i široki neboder od 24 etaže sa 325 prostorija. Na 23. spratu potvrđeni su osvetljen noćni hodnik, globalno gašenje i povratak dnevnog svetla. Donja strana ravnog krova i njegove bočne ivice su bele, zajedno sa gredama, bez krovne boje na plafonu poslednje etaže. Konzola nema greške/upozorenja. Svih 150 testova i produkcijski build prolaze.

## Fasadni T-spojevi i noćne svetle ivice · v0.41

Pravougaoni generator je svim X zidovima davao prednost na preseku sa Z zidom. Kada je unutrašnja pregrada završavala na spoljašnjem Z zidu, u fasadi se izrezivala cela širina pregrade, ali se ona završavala na osovini zida. Ostajao je usek dubine pola fasadnog zida, sa vidljivim belim završetkom pregrade. Noću su ga osvetljavali unutrašnji izvori. Sada spoljašnji zid ima prednost nad unutrašnjim; pravilo X/Z ostaje samo između zidova iste klase. Pregrada staje na unutrašnjem licu spoljašnjeg zida. Ispravka važi za zajednički pravougaoni katalog, uključujući njegove L/U i stepenaste osnove.

Sitne noćne tačke na rasteru greda ostajale su i pri reljefu 0%. Potpuno zaklonjena kontaktna lica zidova, greda, stubova i čvorova ipak su se rasterizovala; na spoju su se pojavljivali svetli uzorci njihovih unutrašnjih površina. Renderer sada proverava zajedničko pokriće susednim čvrstim delovima, uključujući zid podeljen na više delova oko prozora. Potpuno pokrivena lica se izostavljaju samo dok su njihovi oslonci vidljivi i model sastavljen. Vraćaju se u razmaknutom prikazu i kada se susedni deo sakrije. Geometrija za izvoz se ne briše, površine se ne proširuju preko suseda, a sobno sečenje gornjih podnih površina ostaje aktivno. Jačina svetala, reljef i shader senki nisu smanjivani radi prikrivanja problema.

Regresija proverava kontinuitet spoljašnje kože na nekoliko visina, izuzimajući projektovane otvore, za tri urbane grupe, pet oblika i dve varijante. Poseban test proverava kontakt stuba pokriven sa dva zidna dela i vraćanje njegovog lica nakon skrivanja suseda. Lokalno je upoređen isti noćni kadar pre/posle i kosi ugao kamere, sa punim reljefom; vertikalni useci i prijavljene svetle tačke više nisu vidljivi. Konzola nema greške/upozorenja.

Objavljena v0.41: svih 152 testa i produkcijski build prolaze. Javni noćni kadar potvrđen je bez prijavljenih fasadnih artefakata i bez grešaka/upozorenja u konzoli. HTTP/hash/cache/MIME provera svih 291 fajla je uspešna (`20261115T140648Z-acd3e7b8838a`).
