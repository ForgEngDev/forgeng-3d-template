# Nestajanje konstrukcije Y tornja pri zumiranju — v0.43

Reprodukovano u v0.42: početni Y toranj od 160 etaža, kompaktan profil,
automatski LOD. Nakon približavanja, HUD prijavljuje punu geometriju (79.536
elemenata, 114 grupa i 690.034 trougla neprozirne završne obrade u ovom kadru),
ali se prikazuje samo staklena opna. Isključivanje stakla ostavlja prazan kadar.
To razlikuje pogrešno odbacivanje geometrije od pogrešno izabranog LOD nivoa.

## Uzrok i ispravka

U lokalno vezanom ForgeNG 3.4.2, `InstancedMesh.getWorldBounds()` vraćao je istu
kuglu `[0, 0, 0, 150]` za svaku grupu. Približavanje sredini visokog tornja
izbacuje tu kuglu iz vidnog polja; render red odbacuje sve grupe konstrukcije,
iako njihovi stvarni elementi ostaju u kadru. Staklo je zasebna obična geometrija
sa ispravnim granicama, pa ostaje vidljivo.

`core/instance-bounds.js` sada računa zbirnu svetsku graničnu kutiju svih aktivnih
instanci iz lokalnih granica geometrije i njihovih matrica, pa oko nje opisuje
konzervativnu kuglu. Obuhvaćeni su rotacija, neujednačena skala, refleksija i
smicanje, kao i već spojena geometrija u svetskom prostoru. Dodata je mala rezerva
za Float32 zaokruživanje. Rezultat se kešira po geometriji, matricama, broju i
verziji instanci: promena kamere ne preračunava ceo skup.

`getWorldBounds` u vezanom runtime-u delegira tom modulu. Odbacivanje nevidljivih
grupa ostaje uključeno za glavni prikaz i senke. Nije povećana proizvoljna
globalna granica, nisu ugašene optimizacije i nije nametnuta puna geometrija na
svim udaljenostima. Putanja sa spoljnim GPU fizičkim baferom ostaje neizmenjena.
Ovu lokalnu kompatibilnosnu ispravku treba zadržati ili preneti pri zameni runtime-a.

## Provere

- Regresija izvršava stvarnu klasu i funkciju za proveru vidnog polja iz vezanog
  engine-a: stara kugla pada, stvarne granice prolaze u istom krupnom planu;
  zaista udaljena grupa i dalje se odbacuje.
- Granice sadrže sva temena transformisanih kutija, uključujući kose elemente,
  velike koordinate i spojene grupe. Testirani su keš, promena matrica, rast,
  smanjenje, prazna grupa i zamena geometrije.
- Provereni su puni konstruktivni elementi i oba proxy nivoa tornjeva sa
  80, 160 i 180 etaža, na različitim visinama.
- Stvarni izraz za izbor LOD-a testiran je u oba smera zumiranja od 1 do 8.000 m;
  približavanje ne bira grublji nivo, a ručno izabrana puna geometrija ostaje puna.
- Vizuelno reprodukovan kvar, zatim isti bliski kadar i dodatno približavanje
  i rotacija sa očuvanim konstruktivnim detaljima.
- Lokalno proveren ciklus LOD 2 → LOD 1 → puna geometrija i nazad, ručni izbor
  pune geometrije, kao i konstrukcija bez stakla u prethodno praznom krupnom planu.
  Svih 163 testa i produkcijski build prolaze; konzola nema greške/upozorenja.
- Javni release `20261115T160612Z-fda682c4cafd` potvrđen istim zumiranjem i
  rotacijom Y tornja od 160 etaža, uz automatski LOD; svih 291 objavljenih fajlova
  prošlo je HTTP/hash/cache/MIME proveru.
