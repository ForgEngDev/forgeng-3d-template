# Rasterećenje prikaza v0.50

## Promene

- Tokom obilaska statične neprozirne površine mogu da se spoje po materijalu, prostornom sektoru i etaži. Čuva se samo trenutni raspon prikazanih etaža, uz granicu od 16 MiB. Dok se priprema, radi prethodni instancirani prikaz. Otkazana priprema ne može zameniti noviji model. Kontaktna lica na granici vidljivog raspona se vraćaju.
- Spajanje se bira samo kada smanjuje broj poziva najmanje 20%. Y toranj ostaje instanciran: u testu prizemlja 96 instanciranih grupa je jeftinije od 190 spojenih prostornih grupa. Presek, razdvajanje, skriveni slojevi i konstruktivne boje zadržavaju uređivi prikaz.
- Dubinske mape senki se ponovo koriste kada su kamera, geometrija, krila, liftovi, svetla i veličina prikaza nepromenjeni. Promena teksture senki ili eksplicitna invalidacija takođe obnavlja mapu. Uniforme se i dalje ažuriraju. Ovo je konzervativni keš za miran prikaz; tokom hodanja/rotacije senke se i dalje crtaju.
- Opt-in ugovor engine-a `getShadowReuseKey()` koristi se samo u ovoj sceni. Druge scene bez tog ugovora uvek crtaju senke. Buduće animirane objekte ili direktne izmene svetala treba dodati u reviziju ključa.
- Vrata, okviri i kvake imaju kapacitet prema stvarnom broju elemenata. Početna kuća ima 16 + 64 + 256 rezervisanih mesta umesto 3 × 20.000. Kapacitet raste po potrebi; zamena se aktivira pri sledećem renderovanju. Stakla ostaju pojedinačna zbog pravilnog sortiranja providnosti.
- Pri animiranju se matrice šalju samo za promenjena krila. Promena modela, etaže, materijala, teksture, prikaza ili razmaka obnavlja ceo raspored.
- Pet PBR putanja odbacuje lokalne izvore izvan dometa pre normalizacije i složenijeg računanja. Dopuna plafona je izuzeta iz tog ranog odbacivanja. Engine već izbacuje ugašena svetla iz GPU liste; ovde nije dodat clustered/tiled renderer niti novo ograničenje broja svetala.

## Provera

192 testa i produkcijski build prolaze. Testovi porede kompletne skupove trouglova i UV koordinata, uključujući izložene spojeve na granicama etaža, za kuću, stambenu/poslovnu zgradu, neboder i Y toranj. Postojeći testovi proveravaju i ostale grupe i ovalne oblike. Posebno su provereni otkazivanje asinhrone pripreme, pomeranje samo izabranih krila, stvarne transformacije stakla, vidljivost pri prelasku stepenica i invalidacija stvarnog engine shadow-pass metoda.

Primeri poziva za statične završne površine tokom obilaska (isti trouglovi):

| Testirani model / etaža | Pre | Posle |
|---|---:|---:|
| Kuća / 0 | 148 | 26 |
| Stambena / 0 | 252 | 25 |
| Poslovna / 0 | 127 | 22 |
| Neboder / 0 | 137 | 25 |
| Y80 / 0 | 96 | 96 (zadržano instanciranje) |

Ovo nisu ukupni draw pozivi scene: staklo, pokretna stolarija, oprema i dodatni prolazi se broje zasebno.

## Merenje u pregledaču

Lokalni Vite, isti prozor i kadar, canvas 948 × 650, 5 s zagrevanja + 10 s uzorka. `?profile=1&optimizations=0` isključuje nova spajanja tokom obilaska, keš senki i inkrementalnu stolariju; podrazumevani prikaz ih uključuje. Rani shader test dometa je isti u obe grane. Merenje je wall-clock razmak između frejmova i CPU scene update, ne GPU timestamp.

Y80, noć, prizemni hodnik: medijana frejma 16,1 → 15,8 ms, p95 25,3 → 24,5 ms. CPU medijana oko 0,8 ms u obe grane. Razlika nije dovoljan dokaz značajnog FPS dobitka na drugim računarima. Brojač potvrđuje preskakanje ponovnog crtanja senki u mirnom kadru; pri pomeranju kamere/lifta raste broj novih prolaza.

Sirovi rezultat: [render-v050.json](performance/render-v050.json). Poređenje screenshotova istog Y kadra u oblasti bez UI (948 × 413) daje prosečnu apsolutnu RGB razliku 0,254 / 0,247 / 0,276 na skali 0–255. Ovo je ograničena rasterska provera uz JPEG šum, ne dokaz svih mogućih kadrova.

Lokalno su provereni noćna kuća i otvaranje vrata, Y prizemlje i 40. sprat, dan/noć, i vožnja lifta sa igračem iz prizemlja na prvi sprat. Geometrija, rezolucija senki, intenziteti svetla, teksture i ograničenja vidljivosti nisu smanjivani radi ovih merenja.

Početna kuća, noć i sva vrata otvorena: 149 → 24 poziva za završne površine uz 2.584 trougla. Medijana frejma 14,1 → 14,4 ms, p95 21,6 → 21,5 ms; CPU 0,5 ms u obe grane. Dakle, ovo merenje ne pokazuje povećanje FPS-a uprkos manjem broju poziva.

Dodatno je lokalno proverena stambena zgrada sa šest etaža: noćni hodnik koristi 25 spojenih grupa / 6.252 trougla; rotacija i prelazak u dan bez prijavljenih grešaka ili nestalih površina. Kućni raster pre/posle u istoj oblasti bez UI ima prosečnu apsolutnu RGB razliku 0,174 / 0,150 / 0,174 od 255.

Objavljeno kao `20261117T153649Z-87de9f1358f2` na `/buildings/current/`. Provereni hash/cache/MIME svih 291 fajla; javni v0.50 prikaz kuće, obilazak i dan/noć bez grešaka/upozorenja u konzoli.
