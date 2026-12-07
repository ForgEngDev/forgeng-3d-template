# Supervisoki Y toranj — v0.10

Primer: `?family=supertall&floors=160&preset=family&seed=1`.
Generator: `src/scene/superTallData.ts`, kroz zajednički `generateCatalog` API.

Inspiracija je [SOM-ov opis Burj Khalife](https://www.som.com/projects/burj-khalifa/): Y osnova, šestougaono jezgro, tri krila i spiralna povlačenja prema šiljku. Model je proceduralna interpretacija za igru, a ne replika ili statički proračun.

## Pravila

- 80–180 nadzemnih etaža uključujući prizemlje. Primer ima P+159, opciono podrum, 4 m između etaža i približno 799 m od poda prizemlja do vrha.
- Tri krila na 120°. Gabarit bira radijus jezgra 11/12/13 m i početnu dužinu krila 36/40,8/45,6 m. Širina krila prati radijus jezgra. Svako krilo se povlači devet puta do 10,8 m. Varijanta bira jednu od tri faze smenjivanja povlačenja; raster ostaje stabilan.
- Ramovi i ploče 80 cm, slobodne pregrade 20 cm. Čvorovi i grede ostaju razdvojeni od ispuna. Otvoreni centralni hol povezuje tri stepenišna hola i hodnike krila.
- Tri U stepeništa u stalnom korenu krila: 24 uspona po etaži, gazišta 28 cm, krak 1,125 m, međupodest. Podne ploče imaju stvarne otvore. Nema nožica ispod stepenica.
- U prizemlju se kroz dvokrilna vrata ulazi u hol. Stubovi uz fasadu imaju dubinu 50 cm, što ostavlja 10–12 m čiste širine, zavisno od gabarita. Iznad hola su poprečne prenosne grede koje povezuju fasadne stubove s rasterom spratova. Na spratovima svako krilo ima salon i otvoreni radni prostor. Zajedničko kupatilo dodaje se gdje dužina krila ostavlja dovoljno mjesta. Podrumi i svaka 24. etaža imaju veće tehničke prostorije.
- Povlačenja završavaju krovnim terasama sa ogradama. Završna kruna i šiljak nisu nastanjive etaže.
- Centralna banka liftova ima otvor kroz ploče i modelovane ulaze. Šest kabina ima vožnju, klizna kabinska i spratna vrata, pozivanje i senzor praga.
- Temelj prati Y osnovu i plato. Poligonalno oduzimanje izrezuje podrum iz platoa. Zajednička donja kota doseže ispod najnižeg terena. Prilazne stepenice su na uzbrdnoj ivici platoa.

## Staklo, vrata i pregled

Fiksne staklene trake prate delove fasade sa istim gabaritom, umesto hiljada odvojenih prozorskih mesh-eva. Spratne prečke i vertikalni profili daju podelu fasade. Providnost i refleksija koriste postojeći ClearGlass/IBL prikaz. Izbor etaže i uključivanje prizemlja/spratova odsecaju staklene trake na odgovarajuće visine.

Vrata zona i tri dvokrilna ulaza koriste isti `OpeningController`, animaciju, zaključavanje i OBB podatke kao ostale grupe. Fiksna fasada se ne otvara. Svi operabilni otvori su u `customJoinery`; ovaj generator ne popunjava pravougaone `walls`/`openings` zapise. `circulation` povezuje zone, holove i susedne etaže. `Room.polygon` čuva rotirane osnove, a `BuildingPart.yaw` i `basis` orijentaciju geometrije. Površine zona su označene kao približne.

Početni kadar prikazuje ceo toranj. Dostupni su zasebna etaža, 2D osnova, skelet, presek, slojevi i postojeće kontrole stolarije. `tiers` omogućava dalje korišćenje opisa povlačenja. v0.10 dodaje LOD, gradsko okruženje, obilazak sa kolizijama, završne PBR obrade i GLB/JSON izvoz; vidi [GAMEPLAY.md](GAMEPLAY.md).

## Provere

Sedam testova za novi profil proverava 18 kombinacija gabarita, faze i granične spratnosti; jedinstvene ID-jeve, pozitivne dimenzije, graf pristupa svim zonama, monotona povlačenja, kapacitete do 30.000 instanci po sloju i manje od 1.800 staklenih ploča. Geometrijske provere koriste rotirane poligone: reprezentativne ramove/pregrade, stepenišne otvore, putanje vrata, spojeve šestougaonog jezgra, oduzimanje platoa i normale novih mesh-eva. Posebno se proverava odsecanje stakla pri izboru etaže i temelj na ±20% nagiba. Zajedno sa prethodnim grupama i gameplay/izvoznim testovima: 48 testova.
