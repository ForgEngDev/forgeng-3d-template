# Liftovi na poziv — v0.45

Liftovi ostaju u režimu na zahtev. Bez poziva ili izabranog odredišta miruju;
nije dodat automatski saobraćaj.

Postojeći kontroler podržava ubrzavanje/usporavanje, red zahteva, vrata kabine
i etaže, blokiranje zatvaranja na pragu i prenošenje igrača zajedno sa kabinom.
Vožnja se ažurira nezavisno od LOD-a; u udaljenom prikazu kabina se ne crta kroz
neprozirnu zamensku zgradu.

Ispravke u v0.45:

- Komanda „Idi na izabranu etažu“ tokom obilaska koristi lift kod igrača, uz
  usklađivanje izbora u panelu i očuvanje odredišta. Ranije je mogla da pošalje
  prethodno izabrani lift iz drugog jezgra. Izvan dometa liftova ta komanda ne
  šalje udaljenu kabinu.
- Eksplicitna komanda u panelu i dalje upravlja izabranim liftom, uključujući
  pozivanje udaljene kabine.
- E na etaži može da upiše poziv i kada je kabina u pokretu. E putnika koji
  stoji u kabini u vožnji ne dodaje lažnu stanicu između spratova.

## Provere

`tests/lift-service.test.mjs` proverava svaku generisanu grupu: stambenu,
poslovnu, neboder, Y toranj, hotel, pozorište, operu, skupštinu, univerzitet i
palatu. Svaka kabina stiže na gornju etažu i u podrum po zahtevu, zatvara vrata
i ostaje parkirana bez narednog zahteva. Grupe koje nemaju lift ga ne dobijaju.

Fizička simulacija potvrđuje prevoz putnika u svim tim grupama, svih šest
rotiranih Y kabina i ovalnoj instituciji. Stvarni kod komandi obilaska proverava
izbor prave kabine, očuvanje odredišta, udaljene komande panela i poziv kabine
u vožnji. Prolaze i postojeće provere praga, reda zahteva, zapisa stanja i GLB.

Svih 173 testa i produkcijski build prolaze. Lokalno potvrđena vožnja putnika
u stambenoj zgradi iz prizemlja (0,35 m) na prvi sprat (3,55 m).
Lokalno potvrđen i četvrti Y lift: iz kabine je namerno izabran prvi lift
u panelu, zatim je komanda obilaska pravilno vratila četvrtu kabinu i prevezla
igrača na drugi sprat (8,35 m). Konzola bez grešaka/upozorenja.

Objavljeno kao `20261115T173904Z-f65d61a42ca8`. Javno potvrđena vožnja putnika
0,35 → 3,55 m i ponovno otvaranje vrata na prvom spratu; konzola bez grešaka
i upozorenja. HTTP/hash/cache/MIME provera svih 291 fajla je uspešna.
