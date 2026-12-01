# Pomoćni objekti i garaže · v0.51

Katalog ima 28 tipova: ranijih 15 i novih 13. Novi tipovi koriste isti generator/pregled, trenutne GUI promene, razdvajanje materijala, obilazak, vrata, sobne spot izvore, prekidače i dnevni/noćni režim. Generacija je deterministička po tipu, gabaritu i varijanti.

| Tip | Nadzemne etaže | Podzemne etaže | Raspored |
| --- | --- | --- | --- |
| Kućna garaža | 1 | 0 | Široka kapija, bočna vrata, kolski prilaz |
| Kuća sa dograđenom garažom | 1–3 | 0–1 | Kuća, prizemna garaža, stvarna unutrašnja veza |
| Nadstrešnica za automobile | 1 | 0 | Tri otvorene strane, zadnji servisni zid |
| Niz gradskih garaža | 1 | 0 | 4–10 odvojenih boksova i kapija |
| Višespratna parking garaža | 2–6 | 0–2 | Parking mesta, rampe, pešačko jezgro, lift |
| Podzemna garaža | 1 izlazni paviljon | 1–3 | Podzemni parking, rampe i površinski plato |
| Šupa / ostava | 1 | 0 | Mala servisna prostorija |
| Radionica | 1 | 0 | Radni prostor, kancelarija i ostava |
| Skladište | 1 | 0 | Veliki utovarni otvor, radni i servisni deo |
| Hangar | 1 | 0 | Visok slobodan prostor i velika dvokrilna kapija |
| Portirnica | 1 | 0 | Mali objekat sa preglednim prozorima |
| Tehnički objekat | 1 | 0 | Servisni ulazi i ventilacione lamele |
| Poljoprivredni pomoćni objekat | 1 | 0 | Radni prostor, servis i ostava |

Spratnost je granica generatora za igru, a ne statički proračun. Gabarit i seme menjaju dimenzije/broj boksova. Pomoćni objekti imaju pravougaonu osnovu prema nameni; nisu svi nasumični oblici iz stambenog kataloga primenljivi.

## Geometrija i upotreba

Parking rampe su široke 6 m, povezuju susedne etaže i koriste naizmenične trake da se ne ukrštaju. Nagib je ispod 15% u podržanim gabaritima. Podesti se poklapaju sa otvorima u fasadi. Stepenište i lift su u odvojenom pešačkom jezgru; lift vozi samo po pozivu/izabranom odredištu. Ograde prate rampe i stepenice. Parking linije se ne dupliraju na zajedničkim granicama mesta.

Kolski prilaz je sastavljen od dva trougla: oba kraja uz objekat prate kotu poda, oba kraja prema terenu prate njegov stvarni poprečni nagib. I render i kolizije koriste istu transformaciju. Kuća sa garažom ima otvor kroz oba susedna zida, isečen krovni prepust na spoju prizemne varijante, usklađen teren i premeštene odvode na slobodni deo fasade.

Garaže, rampe, parking holovi, skladišta i ostave koriste tehnički pod; unutrašnja obrada ostaje bela, spoljašnja fasada je zasebna. Ravan pomoćni krov koristi membranu, kosi krov kuće zadržava crep. Svaka prostorija ima svoj spot izvor i zidni prekidač. Nadstrešnica nema lažnu stolariju; komande za otvore su onemogućene kad nema krila.

LOD pomoćnih objekata čuva otvorene strane i stvarne rampe. Dograđena garaža ulazi u siluetu kuće. Novi falcevi i srednje lajsne stolarije opisani su u OPENINGS.md.

## Provere i granica ove faze

Testovi obuhvataju minimalne/maksimalne spratnosti, jedinstvene ID-jeve, povezane prostorije, nepoklopljene konstruktivne zapremine, puni hod krila, spot izvore i prekidače, oslonac igrača, rampe i podeste, poprečni nagib prilaza, LOD i naleganje stolarije u svih 28 grupa. Vizuelno se proveravaju garaža, nadstrešnica, dograđena kuća, parking i podzemna garaža, dan/noć i vožnja lifta.

Ova faza završava geometrijski prototip pre proširenja izvoza. Postojeći GLB/JSON radi, ali GLB još ne prenosi sve teksture, svetla i logiku prekidača u drugi engine. Kapije trenutno koriste dvokrilnu animaciju, ne sekciona/rolo vrata. Oprema radionica, vozila i simulacija vožnje nisu deo generatora zgrada.
