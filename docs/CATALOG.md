# Proceduralni katalog v0.13

`generateCatalog(preset, seed, settings)` je javni ulaz generatora. Katalog trenutno ima 40 porodica. Svaki profil daje `min/max` nadzemnih i `belowMin/belowMax` podzemnih etaža, kao i `pitch/frame/slab/partition` u milimetrima. Javni API izlistava porodice i njihove opcije kroz `listBuildings()`.

## Parametri

- `family`: identifikator iz `listBuildings()` ili izbor porodice u panelu generatora.
- `floors`: broj nadzemnih etaža uključujući prizemlje; potkrovlje se ne uračunava.
- `basementFloors`: broj podzemnih etaža. Ako nije zadat, stari `basement` boolean znači 0 ili 1. Eksplicitni broj ima prednost. Nije dozvoljeno prekoračenje profila.
- `form`: rectangle, l, u, wide, stepped, auto. Izostavljen parametar čuva staru pravougaonu osnovu; auto deterministički bira varijantu iz semena.
- `attic`: opciono naseljivo potkrovlje domaćih tipova. Bez njega ostaje nizak krov. Koliba u interfejsu koristi samo nizak krov.
- `yard`, `slope` (−20 do 20%), `clearance` (350–1000 mm): popločanje i postavljanje na teren.

Za kuće, L znači jedno nisko bočno krilo, U dva krila različite dubine, a wide dva spojena široka krila. Stepped koristi nisko krilo ispod glavnog višespratnog volumena. Svako krilo ima prostoriju, stvaran prolaz iz kuće, ispunu oko prozora i temelj; tlo i postojeće popločanje se odsecaju oko njega. Brvnare/kolibe koriste horizontalno podeljene zidne elemente, bez preklopljenih ukrasnih ravni.

Za spratne grupe, aktivna polja rastera određuju istovremeno prostorije, zidove, stubove, grede i ploče. L/U izostavljaju deo krila; wide proširuje osnovu; stepped povlači jednu stranu u nekoliko visinskih koraka. Konstrukcija zajedničke ploče nastaje jednom iz unije donje i gornje etaže. Otvorene terase imaju ogradu koja završava na licima postojećih stubova i vrata iz hodnika. Stepeništa i liftovi ostaju u trajnim poljima. Oba kraja prizemnog hodnika imaju ulaz i prilaz sa terena.

Hala koristi posebnu pravougaonu osnovu zbog slobodnog proizvodnog raspona. Supervisoki toranj koristi sopstvenu Y osnovu, promenljive dužine tri krila i spiralna povlačenja. Njihov opšti izbor oblika je zato isključen u interfejsu.

Stakleni neboder ima i oblik `cross` sa četiri krila u znaku + i oblik `ring` sa pravougaonim prstenom oko otvorenog dvorišta. Oba imaju glavni ulaz s prednje strane i dva stepenišno-liftovska jezgra. Kod prstena galerije povezuju sprat oko dvorišta, a prizemna vrata vode u dvorište.

## Arhitektura ostrva

Obalska vila, arena, plivački centar, stadion, gradska tržnica, železnička stanica, terminal, aerodromski hangar, kontrolni toranj, peronska i trajektna nadstrešnica i pijačna tezga koriste iste izvore geometrije u katalogu i na karti. Katalog prikazuje postojeću arhitekturu ovih objekata sa spoljnim prilazom. Neki objekti, poput aerodromskog terminala, modelovani su kao spoljašnje ljuske.

`seed` bira tri varijante obalske vile i tri boje tezge. `preset` bira malu ili veliku železničku halu, veličinu aerodromskog terminala i varijante hangara i nadstrešnica. Na karti se položaj, orijentacija, prilazi, nasipi i oznake određuju prema lokaciji.

## Konstrukcija i komunikacija

Potkrovlje ima obodne stubove, spojne kocke i grede na svim čvorovima izabranog rastera, uz rogove krova. Stari raster 2×2 ima osam obodnih čvorova. Zidovi se završavaju na donjoj ivici greda; prozori su smešteni u slobodno polje. Otvoreno potkrovlje nema unutrašnji stub usred prostora.

Kuća podržava 1–3 nadzemne etaže. Deljene ploče i stepenice se ponavljaju bez dupliranja, a krov/potkrovlje pomeraju na poslednju etažu. Terase ostaju konzolne. Podrum kuće je najviše jedan; kataloške grupe i Y toranj imaju više povezanih podzemnih etaža. Liftovi dobijaju stvarni negativni početni nivo.

Svaki zid na osi konstrukcije ima debljinu rama. Slobodne pregrade koriste zasebnu debljinu. Zidovi ne prolaze kroz grede, a spojne kocke nisu uklonjene iz podnih i krovnih ravni. `level` na elementima i otvorima omogućava pregled i obilazak pojedinačne etaže.

`massing` čuva zapremine aktivnih polja za LOD. `balconies`, `stairOpenings`, `shafts`, `storeys` i `circulation` opisuju pristup i raspored. JSON izvozi parametre i stvarnu geometriju; GLB izvozi materijale i postojeće animacije vrata/prozora/liftova.

## Obuhvat modela

Javni objekti su modularni prototipi: sala/scena, sedišta sa centralnim i bočnim prolazima, portik i karakterističan krov. Hotel koristi apartmane sa kupatilima, recepciju i vertikalnu komunikaciju. Nisu izrađeni puni operativni programi scenske tehnike, akustike, kuhinja hotela ili istorijskih stilova fasade. Ruralni tipovi su originalne stilizovane varijante, bez korišćenja GTA modela ili tekstura.

Ovo su pravila geometrije za igre, a ne univerzalni arhitektonski propis ili statički verifikovane dimenzije.

## Provere

Testovi proveravaju granice profila, ponovljivost, povezanost prostorija, jedinstvene ID-eve, disjunktne zapremine (uključujući kose krovove), kapacitete instanci i stakla, otvaranje vrata i prozora, nastavak stepenica i domet liftova. Novi kućni oblici proveravaju se u sva tri gabarita i na krajevima opsega spratnosti, sa i bez potkrovlja. Maksimalni profili uključuju maksimalni broj podruma i široke osnove.

## Trenutni pregled

Svaka izmena generatora pokreće pregled automatski. Brojevi i klizači ne čekaju blur ili Enter. `LivePreview` spaja događaje u jednom animacionom kadru, serijalizuje pripremu GPU resursa i odbacuje zastareli rezultat. Nevažeći/nepotpuni brojevi ostavljaju poslednji ispravan model uz poruku u panelu. Dugme Generiši ostaje opciono. L krilo domaćih tipova je na negativnoj Z strani; početni kadar za krila bira izloženi ugao i obuhvata stvarne gabarite. Promena spratnosti ili drugih brojeva čuva korisnikovu rotaciju i relativni zum.

## Raster kuće i arhitektonska kompozicija

`roomColumns` je 2–6; `roomRows` je 2 ili 4. Nula ili izostavljena vrednost znači deterministički izbor iz semena (kolone 2/3/4/6, redovi 2/4). Broj označava prostorije bez hodnika i stepenišnog hola; seme i gabarit menjaju njihove raspone. Raster konstrukcije ostaje poravnat između etaža. Sve nadzemne etaže iznad prizemlja imaju terasu dubine 2,4 m uz dnevni boravak, bez stubova ispod nje; otvor 2,4 × 2,3 m ima dva animirana zastakljena krila.

`institutionStyle`: auto, classical, palatial, courtyard, fortress, expressive, campus. Auto bira stil iz skupa primerenog nameni, a `form:auto` usklađuje osnovu (U dvorište za courtyard/campus). Eksplicitni oblik osnove ima prednost. Veliki javni objekti imaju 5/7/9 osnovnih raspona, centralnu salu i po jedno vertikalno jezgro na oba kraja. Ukrasni elementi su odvojene zapremine izvan lica zidova. Okrugli stub, kupola, poluluk i tanka krovna školjka su zatvorene mreže; GLB koristi iste mreže kao pregled.

Opsezi su pravila ovog generatora za igre. Izraz „akademska“ ili „palatna“ opisuje geometrijsku kompoziciju; kompletan funkcionalni projekat univerziteta ili istorijski precizna ornamentika nisu deo modela.

## Ovalna i kružna osnova

`form:oval` i `form:rotunda` važe samo za institucionalne grupe. Automatska varijanta koristi oval za seed % 6 = 4, krug za 5, a ostale varijante ostaju u postojećoj kompoziciji krila. Eksplicitni izbor zadržava oblik dok seme menja razmere i broj ulaza.

`ovalInstitution.ts` gradi 48 fasadnih segmenata, 16 obodnih prostorija i centralni hol po etaži. Prstenasti i radijalni zidovi, okviri i ploče su disjunktne konveksne prizme. Prostorije imaju stvarne poligone i neto površine. `curvedFootprint` čuva obod za LOD; `customJoinery` sadrži okrenute prozore i animirana vrata; `circulation`, `stairOpenings` i `shafts` povezuju etaže. Podzemne etaže prate isti obod.

Klasični, palatni i akademski stil uz uključen plato imaju obodnu kolonadu. Palatni dodaje male krovne paviljone, utvrđeni krunište, ekspresivni školjke, a dvorišni otvara krov iznad centralnog hola poslednje etaže. Nije reč o praznom spoljašnjem omotaču ili o kopiji znamenitosti.

Afine trouglaste prizme koriste korektnu transformaciju normala u dve statičke putanje `forge-pipeline-shader-stack.esm.js`. Prethodno množenje normalne vektorske veličine matricom položaja pogrešno je osvetljavalo kose fasete; korišćena je kofaktorska matrica (inverzna transponovana matrica do normalizacije). Regresioni test proverava ortogonalnost normale i tangente.
## Ravne tavanice · v0.25

Konstruktivne ispune poda i tavanice imaju istu debljinu kao pripadajući horizontalni okvir (`slab = frame`). Njihova gornja i donja ravan poklapaju se sa gredama i čvorovima; elementi se i dalje dodiruju po ivicama bez preklapanja. Kod kuće je debljina 350 mm umesto 240 mm. Pod, međuspratna konstrukcija, podrumski plafon i potkrovna ploča nasleđuju ovo pravilo. Pod i konstrukcijska krovna ispuna bočnih krila takođe su 350 mm. Završna membrana ravnog krova ostaje iznad konstrukcije.

Profili svih grupa imaju usklađene debljine, a zasebni Y toranj koristi `SLAB = C`. Visine gotovih podova, položaji otvora, liftova i stepenica nisu pomerani. Samostalne konzolne terase, kabine liftova, nameštaj i završni krovni pokrivač nisu međugredne ispune i zadržavaju svoje debljine. Testovi proveravaju profile, obe ravni spojeva u kućama sa podrumom/spratovima/potkrovljem i postojeće provere preklapanja i prohodnosti.

## Proporcije terasa · v0.26

Spratne terase kuća prate konstruktivno polje sobe: početna kuća 4,55 × 1,60 m, porodični gabarit 5,15 × 1,80 m i veliki 5,75 × 1,90 m. Dubina prati raspon uz granice 1,40–1,90 m. Konzolna ploča je 180 mm; široka vrata i ravni pristup ostaju na svakoj gornjoj etaži. LOD zadržava istu debljinu i položaj ploče.


## Enterijer kuće · v0.29

Kompaktni porodični režim čuva spoljni skelet 9,35 × 7,55 m i daje dnevnoj zoni celo levo polje: 26,37 m². Kupatilo je 4,57 m², hodnik 5,45 m², gostinska/radna soba 8,11 m². Na spratu glavna spavaća koristi levo polje, a dodatna spavaća desno zadnje polje. Prolazi ostaju vezani za hodnik i stepenišni hol. Nasumične mreže 2–6 kolona ostaju zaseban režim.

Rukohvati prate oba kraka stepeništa i ograda štiti međupodest; kopiraju se i za podrum, dodatne etaže i potkrovlje. Obloge mokrih prostorija su pločice, podruma/tehničkih prostorija beton, a stambene prostorije zadržavaju izbor iz GUI. Render razdvaja postojeće gornje trouglove poda i greda duž granica prostorija bez dodatnih preklopljenih ploha.

## Ulaz i prizemna terasa · v0.30

Prozori i spoljašnja vrata glavnih etaža kuće imaju zajedničku gornju kotu 2,30 m. Prozori zadržavaju visinu 1,20 m (kupatilo 0,70 m); parapeti su 1,10 odnosno 1,60 m. Balkonska vrata ostaju 2,40 × 2,30 m.

Glavni ulaz kompaktne kuće ima otvor 1,20 × 2,30 m, krilo debljine 70 mm sa reljefnim panelima, vertikalnim rukohvatom i spoljašnjim okvirom širine 160 mm. Veći gabariti imaju otvore 1,30/1,40 m, a kuće sa mrežom prostorija 1,40 m. Hodnik kompaktne osnove je proširen za 200 mm prema otvorenom holu da ulaz stane bez presecanja stubova; neto površina hodnika sada je 6,34 m².

Uz uključen plato, dnevni boravak dobija zastakljeni izlaz na zasebnu prizemnu terasu dubine 3 m. Njena širina prati polje dnevnog boravka: početna kuća 4,55 × 3 m (13,65 m²). Terasa je ravna sa unutrašnjim podom, nosi pločice kao spratne terase i povezana je sa obodnom stazom i ulaznim podestom. Na izdignutim ivicama dobija ogradu; isključivanje staze/terase vraća prizemni prozor, bez vrata prema praznom prostoru.

## Ugradnja i otvaranje prozora · v0.31

Operabilni pravougaoni prozori otvaraju se prema svojoj prostoriji. Kvaka prozora je samo sa unutrašnje strane, određene geometrijom zida i sobe. Fiksne staklene fasade ostaju fiksne; roletne i spoljni kapci nisu deo ovog modela.

Na kućama, brvnarama, kolibama i ruralnim objektima spoljašnja stolarija se ugrađuje unutar otvora: osa zatvorenog krila je 40 mm od unutrašnjeg lica zida, a prozori i balkonska vrata dele istu ravan. Fiksni okviri imaju dubinu 80 mm i završavaju ispred krila sa zazorom za okretanje. Ulazni ukrasni portal ostaje na spoljašnjoj fasadi. Animacija, kolizije i GLB koriste iste položaje.

Prozor stepenišnog hola je širok 800 mm i postavljen uz slobodni deo podesta; prednji prozor potkrovlja pripada levom polju, van zone stepenica i ograde. Tako krila mogu da se otvore 90° bez presecanja konstrukcije. Regresiona provera obuhvata kompaktne i proširene osnove, potkrovlje, okvire, zidove, stepenice i ograde.

