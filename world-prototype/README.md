# Obala — ForgeNG procedural neighborhood

[Otvori Obalu](https://play.forgeng.dev/obala/current/) · [Pogled na celo ostrvo](https://play.forgeng.dev/obala/current/?view=island)

## Prigradski blok · 0.9.0

Obilazak počinje na raskrsnici sa pogledom prema zajedničkom parku. Sloj **Vegetacija** uključuje krošnje, živu ogradu, cveće, travu i trsku. Položaje računa worker iz seeda vrta ili livade. Park deli geometriju staze sa proverom prostora za sadnju. Kamera u hodu proverava debla.

Fotografsko nebo je lokalna verzija panorame *Kloofendal 38d Partly Cloudy (Pure Sky)* iz projekta Formula 3D (Poly Haven, CC0). Mapa za osvetljenje i pravac sunca upareni su sa panoramom. Iz istog projekta dolaze pripremljene mreže crne jove A/B, šimšira i PBR mape za travu i pesak. Teksture tla koriste izdvojeni osnovni nivo atlasa sa mipovima koje generiše ForgeNG. Lokalni prototip koristi statične biljke i jedan nivo detalja po varijanti. Livadske vlati i cvetovi imaju sopstvenu proceduralnu geometriju.

Podloga pod drvecem koristi [Forest Floor](https://polyhaven.com/a/forest_floor), eye-candy.xyz (Poly Haven, CC0). Mape boje i normala od 1024 px ponavljaju se na 2,1 m. Pregled koristi umanjene mape od 32 px.

Glavna ulica prolazi kroz mapu. Stambena ulica sa dve poprečne veze zatvara blok. Urbanista poredi dvanaest varijanti trase prema vodi, lokalnim iskopima i nagibu. Obe unutrašnje grupe dvorišta dele jednu zadnju među. Treća grupa prati spoljnu stranu glavne ulice. Podela po uličnom frontu daje četvorougaone parcele, bankinu od približno 0,8 m i zajedničke bočne ograde. Odbijeni položaji ostaju dostupni za pregled u GUI-ju.

Širina uličnog fronta, dubina dvorišta i otklon bočnih međa variraju iz seeda. Dva suseda dobijaju iste krajnje tačke međe. Urbanista sme da pomeri kuću unutar njene parcele da sačuva dozvoljenu zonu i prilaz.

Asfalt koristi kameno zrno iz mapa boje, normala i ORM igre Formula 3D. Alat `tools/bake-street-asphalt.py` uklanja uzduzne tragove trkacke staze, ujednacava spojeve teksture i priprema tri mape od 1024 × 1024 piksela. Jedan uzorak pokriva 2,1 m. Vodoravna signalizacija je zasebna geometrija.

Registar ivica deli i delimična poklapanja, tako da dva vlasnika koriste istu fizičku ogradu i zajedničke stubove. Na prelazu pešačkog i kolskog prilaza ostaje otvor u punoj širini. Prilazi se vizuelno završavaju na ivici asfalta. Kolovoz i popločanje seku se po trouglovima terena, a materijal okolnog tla određuje prirodni reljef pre lokalnih useka i nasipa.

Odvojen prototip terena i urbanističkog rasporeda. Postojeći generator zgrada i njegovi fajlovi nisu menjani. Adapter čita njegove izvorne module iz `../src/scene`; ovo još nije nezavisan distribuirani paket niti gotov plugin API.

Glavna i sporedna ulica dobijaju svoju paletu fasada i krovova. Seed kuće određuje odstupanje od te palete. Pomoćni objekat deli završne materijale sa kućom na svojoj parceli.

## Pokretanje

Za podrazumevano ostrvo `npm run build` priprema 576 zona od 512 × 512 m u `dist/sectors/`. Svaki paket čuva izvornu geometriju terena i ulica uz kompresiju bez gubitaka. Početni pogled na White City učitava detalje prema delu ostrva koji kamera vidi. Tokom leta učitavaju se i zone u smeru kretanja. Puna scena u pozadini priprema geometriju i kolizije celog ostrva, a tokom vožnje unapred priprema teksturu podloge sledeće zone terena.

Za lokalni Vite pregled prvo napraviti build kako bi server mogao da posluži pakete. Pri sporom prenosu puna scena koristi dostupne pakete iz keša ili proceduralno priprema teren i ulice. Promenjen seed i `?fresh` koriste proceduralni generator.

U pregledaču oznaka `obala-first-city-frame` meri vreme od navigacije do prvog poslatog kadra grada. Oznaka `obala-worker-ground` beleži kako je worker pripremio geometriju. Događaj `world-ready` označava da su dostupni hodanje i vožnja.

Za pozadinsko pokretanje iz foldera `world-prototype` koristi `node tools/preview-background.mjs`. Pokretac ispisuje lokalnu adresu, a novi Vite proces nastavlja rad u pozadini. Istu komandu poziva Windows precica `POKRENI-PREGLED.cmd`. Adresa i PID novog servera ostaju u `preview-server.log`.

Iz ovog foldera, uz već instalirane zavisnosti roditeljskog projekta:

```powershell
npm ci
npm run dev
# http://127.0.0.1:3010/
npm run build
npm test
```

Koristi postojeći lokalni ForgeNG **3.4.2** runtime i njegove deklaracije. Nema WebGL zamene. Fontovi se učitavaju lokalno. Izlaz `dist/` sadrži samostalan browser build; izvorna integracija zahteva ovaj Buildings workspace.

### Pešaci u centru

White City dobija 200 odraslih muškaraca iz Humans Delivery API-ja. Svaki seed bira visinu, širinu, ten, kosu, bradu, brkove, kroj i boje svakodnevne odeće. Telo, animacije, delovi garderobe i dodaci se instanciraju iz zajedničkog paketa. Pešaci se kreću u oba smera po trotoarima i ulaze na zebru uz zeleno svetlo. Ciklus hoda prati pređene metre. Čekanje se animira do 35 m od kamere, a na većoj udaljenosti koristi statičnu pozu. Pogled **City Centre · Rear Street** prikazuje ih sa nivoa trotoara.

Vite služi Humans Delivery API 2.2.0 iz `vendor/humans`. Osnovni paket se učitava na početnom ekranu. Detaljnija geometrija Human Studija i teksture garderobe stižu kad se vidljivi pešak približi na 20 m. Igra bira detaljan prikaz za najviše šest najbližih pešaka unutar 14 m. `VITE_HUMANS_MODULE_URL` može da postavi adresu druge kopije iste verzije API-ja. Parametar `?mode=fps` otvara obilazak u prvom licu na trotoaru u centru.

## Prva etapa

1. Pregledani su [forgeng-api](https://github.com/ForgEngDev/forgeng-api), njegova uputstva i mapa javnog API-ja, [3D template](https://github.com/ForgEngDev/forgeng-3d-template) i lokalni generator. Javni API snapshot 3.4.5 ne zamenjuje potpise stvarnog lokalnog runtime-a.
2. Napravljen je deterministički teren 1024 × 1024 m: zapadna obala, niži teren, brežuljci i viši severoistočni deo. Trava, pesak i kamen biraju se prema visini i nagibu. Nema geološke simulacije.
3. Naselje se bira po pogodnosti prirodnog tla. Trase koriste visinski profil sa ograničenim uzdužnim nagibom i ravnim prilazima raskrsnicama.
4. Parcele i zone gradnje nastaju unutar planiranih blokova. Nezavisni seedovi određuju širine dvorišta, odmake i zgrade.
5. Adapter poziva stvarni `generateCatalog`, uzima temelje, arhitekturu, krovove, fasadne okvire i zatvorenu stolariju. Kuće nisu zamenske kutije. Pomoćni objekti koriste stvarnu porodicu `shed`.
6. Svet zahteva lokalne platforme, useke/nasipe, rampe i jednostavne segmentne potporne zidove. Teren izvan zahvata ostaje prirodan. Kolovoz ima prioritet nad lokalnim korekcijama; prilaz ne sme da podigne ulicu.

## Odgovornosti i moduli

| Modul                                        | Odgovornost                                                                      |
| -------------------------------------------- | -------------------------------------------------------------------------------- |
| `contracts.ts`                               | Verzija, podešavanja, ugovor parcele i rezultati                                 |
| `terrain.ts`                                 | Globalno polje visine, korekcije, voda, biomi, normale, pogodnost, delovi terena |
| `roads.ts`                                   | Izbor naselja, varijante trasa i uzdužni profili                                         |
| `planner.ts`, `blocks.ts`                    | Parcele, zone, razlozi odbijanja i blokovi                                       |
| `buildingAdapter.ts`                         | Jedino povezivanje sa modelima postojećeg generatora                             |
| `world.ts`, `earthworks.ts`, `validation.ts` | Koordinacija, lokalni zahvati i provera konačne površine                         |
| `geometry.ts`, `generation.worker.ts`        | Geometrija terena, ulica, prilaza i slojeva u workeru                            |
| `renderer.ts`, `scene.ts`, `camera.ts`       | Javni ForgeNG API, prikaz, GUI, orbit i obilazak                                 |
| `index.ts`                                   | Mali programski ulaz bez DOM-a                                                   |

```ts
import { generateWorld, Terrain } from "./src/index.ts";

const world = generateWorld({
  seed: "ForgeNG-42",
  relief: 1,
  water: 0,
  density: 12,
});
const terrain = new Terrain(world.settings, world.earthworks).enableCache();
const sample = terrain.sample(20, 30);
// height, slope (dy / horizontal distance), normal, water, biome, buildability
// terrain.surface(x,z) is the exact triangulated height used for walking/rendering.
```

## Ugovor parcele v1

| Polje                        | Značenje                                                                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `seed`, `buildingSeed` | Stabilni ID reda, dela ulice i parcele, seed parcele i nezavisan seed zgrade                                                                 |
| `boundary`, `buildable`      | Svetski XZ poligoni granice i dozvoljene zone                                                                                             |
| `coordinates`                | Metri, Y nagore; X istok, Z jug; početak mape u centru; lokalni početak na platformi; yaw u radijanima; lokalni +X je prednja strana kuće |
| `terrain`                    | Prirodne kote i najveći uzorkovani nagib zone, normala i pripremljena kota platforme                                                      |
| `street`                     | Stabilni ID ulice, front parcele, pešački i kolski pristup sa stvarnim kotama i konačnim nagibom                                          |
| `rules`                      | Dozvoljene porodice, broj etaža uključujući prizemlje, gabarit i rezervisani odmak                                                        |
| `earthworks`                 | Lokalni zahtevi cut/fill; posebne platforme i pristupi; zahtev za potpornim zidom                                                         |
| `validation`                 | Prihvaćena/odbijena parcela i svi razlozi iz faze planiranja ili razlog konačne provere                                                   |
| `blockId`, `use`             | Zatvoren blok ili spoljašnja frontage grupa; kuća ili zajednička zelena površina                                                          |

Pozitivan yaw ugovora rotira lokalni +X prema −Z. Stari `partMatrix` koristi suprotan znak; adapter tu razliku eksplicitno prevodi. Stari planovi su u milimetrima, ali `BuildingPart.center/size` već su u metrima: adapter ih ne deli ponovo sa 1000. `BuildingOutput.bounds` obuhvata rotaciju i smicanje delova.

## Granice adaptera

- Kuće koriste postojeći Buildings izbor oblika po varijanti (`form: auto`) i dve kompaktne osnove. Seed određuje bočna krila, veličinu plana i željeni ugao. Urbanista proverava položaj kuće, terase, ulaz, kolski prilaz i prostor za šupu. Kuća nosi svoje ishodište i ugao, a podrum se iskopava samo ispod glavne temeljne ploče. Oblik i ugao vide se izborom parcele.
- Kuće preuzimaju potkrovlje, ploče oko fasade, terase, stepenice i temelje iz Buildings modela. Ako je kota donje strane temelja bar 15 cm iznad zadatog nivoa vode, model ima i podrum. Teren ima otvor po spoljnim zidovima podruma. Sloj **Presek podruma** prikazuje podzemne prostorije i stepenište. Pešački pristup završava se kod najnižeg gazišta.
- Stvarni prizemni spoljni ulaz uzima se iz `generateJoinery`. Glavna kuća je prednjom stranom prema ulici; šupa ima unutrašnju pešačku vezu sa prilazom parcele.
- Završne površine određuje Buildings frameFinishPlan u lokalnim koordinatama kuće. Fasade, kosine krova, podovi i drvo koriste iste PBR mape kao pojedinačni primer. Svako staklo ima zasebnu ForgeNG ClearGlass mrežu. Vrata i prozori ostaju u zatvorenom položaju.
- Obilazak je spoljašnji: kamera prati teren, ploče i gazišta i blokira gabarite kuća/šupa. To nije sistem fizičkih kolizija enterijera niti simulacija vožnje.
- Poligonske zone su pripremljene, ali adapter ne deformiše proizvoljnu osnovu prema njima; neodgovarajući gabarit mora da se odbije.

## Kontrole i pravila prototipa

Seed, reljef, voda, cilj parcela i granica nagiba ulice pokreću novu generaciju. Promene su objedinjene tokom 180 ms; svaki nov zahtev prekida stari worker i poništava zastareli upload. Stari prikaz ostaje dok novi skup mreža ne bude spreman. Greška ostavlja prethodni svet i ispisuje razlog. Slojevi se uključuju odmah, bez ponovnog planiranja.

Orbit: levi taster i prevlačenje; Shift + prevlačenje pomera centar; točkić menja udaljenost. Obilazak: WASD/strelice, Shift ubrzava, prevlačenje menja pogled. Dugmad „Kvart” i „Cela mapa” vraćaju orbit. Izbor parcele približava kameru i otvara podatke/razloge odbijanja.

Podrazumevane granice za igru: ulica 18%, konačni prilaz 28%, prirodni nagib parcele 24%, uzorkovana korekcija kote do 2,5 m. To nisu zakonski, pristupačni niti građevinski standardi. Ulice su široke 6 m i 4,5 m. Za neprikladan teren može nastati manje parcela od cilja, uz poruku; generator ispituje do osam determinističkih položaja naselja kako bi dostigao zadati cilj.

## Determinizam i delovi terena

Rezultat određuju `VERSION`, podešavanja i seed. Zasebni hash tokovi postoje za teren, ulice, parcele i zgrade. Promena `buildingSeed` jedne parcele i ponovni `adaptBuilding` ne menjaju druge parcele niti teren. Vremena merenja nisu deo determinističkog rezultata.

Teren ima 16 delova od 64 × 64 m, mrežu od 1 m i zajedničko globalno uzorkovanje. Ivice i normale se uzorkuju u svetskim koordinatama, uključujući susede izvan dela. Kamera ne učestvuje u generisanju. Prva etapa drži sve delove učitane; streaming, LOD i prelazne mreže nisu implementirani. Za širenje treba zadržati globalno polje i dnevnik zahvata, dodati raspoređivač okolnih delova, ograničenje memorije i usklađene LOD ivice.

## Provere i ograničenja pregleda

Na podrazumevanom seedu svih 12 parcela ima ulični front. Kvart ima 11 kuća, šest pomoćnih objekata i zajedničku zelenu površinu.

Ponovljivost podrazumeva neizmenjene izvore svih generatora. Pri promeni algoritma terena, urbaniste, adaptera ili korišćenih modula postojećeg generatora zgrada potrebno je povećati `VERSION` i sačuvati odgovarajuću reviziju koda. Adapter trenutno čita iz radnog direktorijuma; ne zaključava automatski istorijsku reviziju Buildings izvora.

Automatske provere obuhvataju ponovljivost podataka, nezavisnost seedova zgrada, svih 16 spojeva terena i normala, vodu/biome i očuvan reljef, povezanost mreže, konačan nagib ulica, parcelne kolizije, izvornu geometriju, temelje, kote/pristupe i odbijanje parcela na podrazumevanom seedu i 20 dodatnih seedova. Konačna provera u samom generatoru meri stvarnu triangulisanu površinu na razmaku do 0,5 m.

GUI prikazuje vreme generisanja, vreme pripreme prikaza, FPS, p95 intervala između kadrova, broj aktivnih grupa i procenu trouglova i instanci. Broj grupa obuhvata glavnu scenu. Za ukupan broj iscrtavanja i trajanje prolaza senki potreban je profil WebGPU kadra.

Obala zadržava podatke instanci na GPU-u između kadrova i šalje izmenjene raspone. Staklo i voda čuvaju redosled iscrtavanja po dubini. Liste vidljivih objekata mogu da se koriste više puta u istom kadru kada su kamera i lista objekata iste. U prolazu za sunčevu senku preskaču se grupe potpuno izvan projekcije te kaskade. Krošnje koje mogu da se pomere na vetru ostaju u proveri iscrtavanja senke.

U lokalnom Chrome-u provereni su pregled kvarta, izbor parcele i pogled na prilaze i ograde. Trenutno je podržan jedan oblik prigradskog bloka. Sledeća etapa su druge topologije blokova i prilagođavanje složenijim oblicima obale.


### Stenovite padine

Makroreljef koristi profil kamenoloma iz projekta Formula 3D. Za manje lomove generator uzorkuje mapu visine materijala [Rock Face 03, Poly Haven](https://polyhaven.com/a/rock_face_03) u istim koordinatama kao boju i normale. Iste komprimovane teksture koristi i sipar. Parametri `x` i `z` uz `?view=rock` biraju obližnju padinu za poređenje verzija.

U lokalnom Vite prikazu sa pripremljenim paketom ostrva, `?tools&view=rock&quarryDetail=1` uključuje probnu mrežu na padini. Uzorkuje postojeće visinsko polje na 2 m unutar 96 × 96 m, sa obodom koji prati originalnu mrežu. Detaljnija mreža se prikazuje u bliskom pogledu iz leta. Za poređenje otvoriti `?tools&view=rock` u istom prozoru. Parametar `profile=desktop` meri vreme celog kadra i pojedinačnih GPU prolaza.
