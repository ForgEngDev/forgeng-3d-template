# Obilazak i integracija u igru — v0.10

## Kontrole

Početni pogled ostaje cela zgrada. **Obiđi zgradu** uključuje pogled iz prvog lica. WASD pomera, Shift ubrzava, Space skače, prevlačenje mišem ili strelice menjaju pogled, E otvara najbliža vrata ili poziva/otvara lift, Esc vraća pregled. Dugmad sa strelicama omogućavaju i pojedinačne korake. Promena modela izlazi iz obilaska.

Panel **Obilazak i liftovi** bira početnu etažu. **Počni u holu** je eksplicitno ponovno postavljanje igrača. **Počni u kabini** postavlja igrača u izabrani lift radi neposrednog pregleda vožnje. Odredišna etaža i **Pozovi / pošalji na etažu** rade i iz spoljnog pregleda. Pri normalnom obilasku se do lifta dolazi hodanjem. Vrata se automatski zatvaraju; E ponovo otvara vrata na stanici.

## Fizika i liftovi

`physics.ts` je nezavisan kinematički kontroler sa cilindričnim telom poluprečnika 23 cm i visine 1,78 m, gravitacijom, skokom, korakom do 24 cm i mikro-koracima protiv prolaska kroz tanke zidove. Kolizije koriste stvarne rotirane poligone, trougaone ploče, otvoreno šestougaono jezgro, podove, kosi teren i pokretne OBB-ove krila. Gable/ramp trouglovi imaju konzervativnu podelu na 32 preseka. Prostorni indeks pretražuje lokalne XZ ćelije; skrivene i udaljene površine ostaju fizički prisutne. Otvorena krila zadržavaju koliziju. Animacija krila se zaustavlja dok joj igrač blokira putanju.

`lifts.ts` definiše kabinu, klizna vrata na svakoj stanici, prag, stanje, red poziva i ubrzanje/usporenje. Kabina kreće tek sa potpuno zatvorenim vratima. Spratna vrata udaljene kabine ostaju zatvorena. Senzor praga ponovo otvara vrata kada je putnik u prolazu; putnik u centru kabine ne blokira polazak. Pomeranje platforme se prenosi igraču pre njegovog fizičkog koraka. Zahtevi van raspona se odbijaju. `snapshot()` / `restore()` proveravaju opseg etaža, konačne vrednosti, duplirane ID-jeve i zabranu otvorene kabine u vožnji.

Kuća i hala koriste stepenice/prizemlje bez naknadno izmišljenih okana. Stambena i poslovna grupa imaju po jedan lift, pravougaoni neboder dva, Y toranj šest. Nema mrežne simulacije niti opšte simulacije rigidnih tela; ovo je kontroler obilaska proceduralnog objekta.

## Enterijer i materijali

Y krila imaju dnevni/ulazni prostor, spavaću sobu ili kancelariju i kupatilo, sa vratima i vezama u grafu komunikacije. U kratkim vršnim krilima ostaju studio i kupatilo. Tehničke etaže koriste pomoćne prostorije. Pregrade se završavaju ispod greda i izbegavaju stubove. Nameštaj nije potreban za prohodnost i nije dodat.

`materials.ts` deli boju, roughness i metallic između prikaza i izvoza. Topla obrada, savremeni beton/metal i industrijska obrada menjaju zidove, podove, drvo, metal i krov. Konstruktivne boje ostaju kao poseban izbor. To su parametarski PBR materijali bez spoljne biblioteke bitmapa. Staklo zadržava providnost i postojeće refleksije dnevnog okruženja; izgled refleksije u drugom GLB pregledaču zavisi od njegovog osvetljenja.

## LOD i okruženje

- LOD 0: puna konstrukcija i stolarija; u obilasku se renderuju susedne etaže, dok kolizioni svet ostaje potpun.
- LOD 1: spoljašnji oblik sa spratnim trakama, povlačenjima i krunom.
- LOD 2: udaljena silueta sa malim brojem instanci.

Automatski pragovi zavise od rastojanja i gabarita. Izbor pojedinačne etaže, slojeva, preseka ili razdvajanja elemenata uključuje stvarnu geometriju. Kontrola **Puna geometrija** omogućava neposredno poređenje. Brojač prikazuje stvarni broj renderovanih elemenata, ne procenjeni FPS.

Okruženje ima 48 susednih zgrada iz pet grupa, sa zajedničkim jednostavnim mesh-evima i uklanjanjem udaljenih objekata/objekata iza pogleda. Susedne zgrade su kolizione fasadne scenografije bez enterijera. Aktivna glavna zgrada ima pun enterijer. Ovo je demonstracija skaliranja prikaza, bez tvrdnje o izmerenom GPU ubrzanju ili broju zgrada koji svaki uređaj može prikazati.

## Izvoz

`exporter.ts` piše samostalni **glTF 2.0 GLB** sa deljenim geometrijama, PBR materijalima i metapodacima kolizija. Smičane i afinim bazama transformisane ploče peku se u vrhove kako bi čvorovi ostali validni glTF transformi.

- `open:<opening-id>`: otvaranje krila oko stvarne šarke; reprodukcija unazad zatvara krilo.
- `lift-doors:<lift-id>:<level>`: usklađeno otvaranje kabinskih i spratnih vrata na izabranoj etaži.
- `travel:<lift-id>`: primer hoda kabine od prve do poslednje stanice, sa svim vratima zatvorenim. Za proizvoljne zahteve igra koristi `LiftController`, koji upravlja ubrzanjem, stanicama i interlock-om.

Fiksna fasada nema animaciju otvaranja. Pojednostavljeni GLB sadrži fasadni LOD bez stolarije/animacija. Ako je gradsko okruženje uključeno, njegove fasade ulaze u GLB. Izvoz pune zgrade je nezavisan od trenutno izabranog sprata ili sakrivenih slojeva.

JSON (`schema: forgeng-building`, `version: 1`, `generator: 0.10`) sadrži preset/seed/settings, delove, sobe, graf komunikacije, definicije i delove stolarije, snapshot otvora, liftove i stanje igrača. Jedinice su eksplicitne: geometrija/krila/liftovi u metrima, raspored soba i dužine podešavanja u milimetrima, uglovi u radijanima, površine u m². Za ponovno generisanje koristi `generateCatalog(recipe.preset, recipe.seed, recipe.settings)`, `prepareLifts(model)`, `generateJoinery(model)`, pa `OpeningController.restore(recipe.openingState)` i `LiftController.restore(recipe.liftState)`.

Scena izlaže `getBuildingModel()`, `getOpeningController()`, `getOperableOpenings()` i `getGameRuntime()`; runtime izlaže `walker` i `lifts`. Čista logika u `physics.ts`, `lifts.ts`, `openingController.ts`, `lod.ts` i `exporter.ts` ne zavisi od DOM-a za simulaciju/generisanje/izvoz. Dugmad za preuzimanje su odvojeni DOM sloj.

## Verifikacija

`npm test`: 48 testova. Novi testovi pokrivaju rotirane zidove i tunneling, podne otvore, uspon stvarnim stepenicama kuće/poslovne zgrade/rotiranog Y krila, prenos putnika liftom, red poziva, senzor, prekid animacije krila zbog prepreke, snapshot/restore i nevažeća stanja, konzistentne LOD siluete i kapacitet gradskog prikaza.

GLB fajlove kuće, poslovne zgrade i Y tornja proverava Khronos `gltf-validator`. U pregledaču su dodatno preuzeti puni GLB i JSON model sa 180 etaža. Završni GLB sa 1.086 lift-door klipova ima 35.210.384 bajta (33,6 MiB) i prolazi validator bez grešaka i upozorenja. Provereni su kretanje po hodniku, kabine poslovne zgrade i Y tornja, dolazak na sprat, prikaz okruženja, pun model i LOD, kao i GLB/JSON preuzimanje.

Izvozni format prati [Khronos glTF 2.0 specifikaciju](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html). PBR materijali, instanciranje i prikaz ostaju u postojećem ForgeNG 3.4.2 runtime-u; nema zamene engine-a.
