# Optimizacija prikaza v0.42

Novija optimizacija obilaska, kolizija i svetlosnih proračuna, sa merenjima
v0.48/v0.49: [WALKING-PERFORMANCE.md](WALKING-PERFORMANCE.md).

Optimizacija je zajednička za svih 15 porodica. Ne menja dimenzije, teksture,
otvore, koliziju, sobe, vrata/prozore, svetla ili detaljnost modela.

## Šta se menja

- Potpuno pokrivena kontaktna lica ostaju izostavljena u sastavljenom modelu
  (uvedeno u v0.41). Lice se vraća kada se susedni element sakrije ili konstrukcija
  razmakne. Provera pokrivenosti je konzervativna: kose/zakrivljene spojeve ne
  uklanjamo na osnovu približne granične kutije.
- Neprozirne statične površine istog materijala spajaju se u manje grupa. Svaki
  postojeći aktivni trougao, redosled njegovih temena i UV koordinate ostaju sačuvani.
  Normale se transformišu inverznom transponovanom matricom. Prostorne grupe su
  širine 32 m, sa najviše 12.000 trouglova, umesto jedne ogromne grupe za celu zgradu.
- Koristimo spajanje samo ako broj grupa padne bar 20%, uz najviše 32 MiB dodatne
  geometrije. Y toranj zadržava instanciranje: ponovljena geometrija se ne umnožava.
- Presek, skelet, skriveni slojevi/etaže, obilazak, razmaknuti elementi, konstruktivne
  boje i isključene teksture koriste originalnu putanju sa pojedinačnim elementima.
  Obe putanje nikada nisu istovremeno vidljive.
- Transparentno staklo ostaje odvojeno zbog sortiranja; pokretna stolarija i liftovi
  ostaju nezavisni. Nema novog agresivnog zaklanjanja po kameri ili smanjivanja LOD-a.
- Veličina instancnih bafera prati stvaran broj delova. Male grupe više ne rezervišu
  najmanje 128 mesta. Ostali konstruktivni slojevi više ne rezervišu po 30.000 mesta,
  a renderer liftova priprema samo oblik koji koristi.
- Mirujući lift čuva pripremljenu geometriju i ne šalje iste matrice svakog frejma.
  Rasveta i prekidači proveravaju promenu stanja pre prolaska kroz sve prostorije.
- Proračun površina ima manje privremenih nizova; podne zone se traže po visini,
  a već izračunate površine se ponovo koriste. Izgradnja velikog broja mreža/stakala
  predaje kontrolu UI-ju po vremenskom budžetu, umesto jednog čekanja za svaki element.

## Merenje

Referenca je v0.41, release `20261115T140648Z-acd3e7b8838a`. Isti računar,
Node v25.2.0, `family` gabarit, varijanta 1, pravougaona osnova, podrazumevani broj
etaža porodice, bez potkrovlja, ravan teren, jedan podrum gde je dozvoljen.
Jedno zagrevanje i medijana tri ponavljanja. Pojedinačni uzorci su u
[referenci](performance/baseline-v041.json) i [rezultatu](performance/candidate-v042.json).

Broj grupa obuhvata samo neprozirne završne površine, ne celo GPU iscrtavanje,
staklo, animiranu stolariju, senke i postproces. CPU vreme obuhvata pripremu plana
i, u v0.42, dodatno spajanje geometrije. Ne uključuje GPU upload, učitavanje tekstura
ili ceo startup. Rezervisani slotovi su za taj isti renderer, uključujući njegovu
putanju za uređivanje; nisu ukupna VRAM memorija. CPU merenje nije izolovano od
drugih procesa. Ovo nisu FPS/GPU frame-time rezultati.

| Porodica | Aktivne grupe pre → posle | Priprema CPU ms pre → posle | Slotovi pre → posle |
|---|---:|---:|---:|
| house | 147 → 10 | 141 → 103 | 28672 → 2552 |
| residential | 281 → 8 | 196 → 180 | 47232 → 5060 |
| office | 140 → 7 | 170 → 131 | 28544 → 4732 |
| tower | 201 → 14 | 596 → 500 | 42112 → 15528 |
| supertall | 121 → 121 | 9601 → 4088 | 127104 → 112343 |
| industrial | 60 → 12 | 15 → 14 | 14080 → 627 |
| hotel | 358 → 9 | 256 → 221 | 56704 → 6581 |
| theater | 147 → 48 | 488 → 272 | 33792 → 7075 |
| opera | 132 → 47 | 242 → 174 | 29952 → 6245 |
| assembly | 147 → 48 | 673 → 418 | 35200 → 10503 |
| university | 149 → 49 | 792 → 453 | 35584 → 10505 |
| palace | 145 → 47 | 724 → 479 | 34944 → 10492 |
| logCabin | 167 → 10 | 170 → 114 | 30592 → 2076 |
| hut | 105 → 9 | 131 → 71 | 20224 → 1383 |
| rural | 167 → 10 | 128 → 76 | 30592 → 1683 |

Broj aktivnih trouglova se nije promenio u odnosu na v0.41. Na primer, stambeni
model ima 7.322 aktivna trougla završne obrade, prema 16.852 kada se uključe i
kontaktna lica. Ne pripisujemo v0.42 uštedu trouglova već ostvarenu u v0.41.

Ponoviti: `node tools/benchmark-buildings.mjs .releases/performance/current.json`.
`BENCH_RUNS` menja broj ponavljanja. `?profile=1` prikazuje aktivnu putanju, broj
grupa i trouglova stvarnog prikaza; `GameScene.getBuildingRenderStatistics()` daje
iste podatke integratoru. Izveštaj u prikazu osvežava se jednom u sekundi.

## Provera i prenos u igre

158 testova i produkcijski build prolaze. Nove provere porede kompletan skup
trouglova, njihove materijale i UV za svih 15 grupa, uključujući ovalne/rotunda
varijante; proveravaju normale kosih površina, povratak kontaktnih lica, prelazak
između putanja, otkazivanje regeneracije, kapacitete i invalidaciju keša liftova.

Za ForgeNG integraciju koristiti `FrameFinishRenderer` sa `frameFinishPlan` i
`compileStaticBatches` iz `src/scene/`. Prvo ukloniti statične zamene pokretnih
liftova pomoću `prepareLifts`, kao u `Building`. Izvorni model ostaje dostupan za
koliziju, upite po sobama i interakciju. Pri skrivanju delova ili razdvajanju
koristiti putanju za uređivanje; samostalni rezultat kompajlera je statičan.

Postojeći GLB izvoz je zaseban put i ovom promenom nije dobio teksture, rasvetu
ili optimizovano pakovanje statičnih površina. Za drugi engine potrebna je njegova
integracija ili proširenje izvoza. Sledeći korak za FPS optimizaciju u konkretnoj
igri je GPU profil sa njenim brojem zgrada, kamerom, senkama i ciljanim hardverom;
spajanje stakla ili agresivno zaklanjanje nije uključeno jer može narušiti prikaz.
