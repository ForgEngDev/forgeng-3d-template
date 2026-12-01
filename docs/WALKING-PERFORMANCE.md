# Obilazak i osvetljenje — v0.49

## Promene bez snižavanja kvaliteta

Koliziona mreža sada uključuje visinu: ćelije su 8 × 4 × 8 m. Upit koristi
celu visinu igrača i vertikalni raspon njegovog kretanja, uključujući pad i skok.
Kose površine se indeksiraju prema ekstremima svih temena. Stari upit bez
visine ostaje dostupan; redosled razrešavanja kontakata ostaje isti. Pokretna
vrata i kabine liftova i dalje ulaze u zasebnu dinamičku listu.
Indeks dodaje reference na postojeće kolizione oblike; ne duplira render
geometriju. To troši nešto dodatne CPU memorije radi jeftinijih upita.

Pet PBR shader putanja preskače ugašena svetla pre proračuna njihovog pravca.
Direktno svetlo koje daje tačno nulu (van dometa, van spot konusa ili iza
geometrijske površine) preskače BRDF, reljefno samosenčenje i uzorkovanje senke.
Dopuna plafona se računa pre te provere, jer mora raditi iznad konusa sijalice.
Nema promene intenziteta, dometa, broja sijalica, PCF uzoraka, rezolucije senki,
tekstura, geometrije, LOD pragova ili rezolucije slike.

Izvodi položaja za receiver-plane shadow bias računaju se jednom pre petlje
svetala, u uniformnom toku. Prosleđuju se kroz
`getLightRadianceWithDerivatives` i `calculateShadowWithDerivatives`.
Postojeći ulazi ostaju kompatibilni. Ne isključivati WGSL proveru uniformnosti;
`dpdx`/`dpdy` se ne smeju vratiti u granu zavisnu od pojedinačnog piksela.
Tri zajedničke kopije runtime-a sadrže iste nove pomoćne funkcije.

## Izmereno

[Svi uzorci i uslovi](performance/walking-v049.json).

Lokalni development build, isti IAB i statičan noćni hodnik prizemlja Y tornja
od 80 etaža, kompaktan gabarit, varijanta 1, canvas 948 × 650. Dva merenja od
10 s, svako posle 5 s zagrevanja. Tokom merenja nisu pokretani build/testovi.
Stari probni tabovi zatvoreni su pre oba poređenja. Stanje napajanja nije
kontrolisano. Nema hardverskih GPU vremenskih oznaka.

| Metrika | Pre | Posle |
|---|---:|---:|
| Medijana procesorskog dela scene | 3,2 / 3,2 ms | 0,6 / 0,6 ms |
| P95 procesorskog dela scene | 7,7 / 7,9 ms | 1,4 / 1,4 ms |
| Medijana razmaka frejmova | 16,2 / 16,1 ms | 15,4 / 15,5 ms |
| P95 razmaka frejmova | 24,0 / 24,0 ms | 24,3 / 25,2 ms |
| Y kolizioni kandidati u istom upitu | 4.895 | 84 |

Procesorsko opterećenje je manje, ali ova provera ne dokazuje veći FPS ili
uklanjanje svih zastajkivanja na drugom laptopu. Rep dužih frejmova u ovom
merenju nije poboljšan. Promene shadera nisu izolovano GPU profilisane.

Zasebna ponovljiva CPU provera kolizija: `node tools/benchmark-walking.mjs`.
Poredi isti Walker sa starim upitom po XZ i novim upitom po XYZ; jedan warmup,
četiri naizmenična uzorka, po 600 update poziva. Medijana po pozivu:
kuća 0,522 → 0,353 ms; stambena 0,738 → 0,348; poslovna 0,446 → 0,191;
neboder 1,624 → 0,294; Y 3,084 → 0,076. Ovo nisu FPS brojevi.

`?profile=1` prikazuje dugme za merenje ritma frejmova i CPU update-a scene.
Normalan prikaz ne kreira profiler. Skriven tab prekida merenje. Potrebno je
ostaviti isti model, kadar, režim, viewport i ostale aktivne programe.

## Provere

Regresije porede putanje hodanja/skoka/pada pre i posle za kuću, stambenu,
poslovnu, neboder i Y; proveravaju kose površine, granice ćelija, redosled
kontakata, liftove i očuvanje dopune plafona. Vizuelna provera istog Y kadra
ima srednju apsolutnu razliku manju od 0,11 po RGB kanalu (skala 0–255), uz
JPEG kompresiju; dodatno proveriti dan/noć i kuću pri svakoj promeni shadera.
