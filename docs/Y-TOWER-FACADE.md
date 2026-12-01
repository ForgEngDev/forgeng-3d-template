# Y toranj: staklo i fasada kroz LOD — v0.44

## Uzroci

Ispravka granica instanci iz v0.43 ostaje na snazi. Drugi problem je bio u
`JoineryRenderer`: pri prelasku sa matrice krila na `Transform.setRotation`
ugao je negiran. Vezani ForgeNG Transform za +Y rotaciju okreće lokalnu X osu
ka +Z. Zato su stakla zakrenutih krila i jezgra sekla konstrukciju, iako su
centri ploča bili tačni. Ispravljena je konverzija i za pokretna prozorska krila.

Pojednostavljena geometrija imala je velike jednobojne mase sa retkim
horizontalnim crtama, bez fasadnog rastera detaljnog modela.

## Promene

- Ploče stakla prate istu matricu kao odgovarajuća konstrukcija/krilo. Test
  izvršava stvarni Transform i compose iz vezanog engine-a, na sva tri krila,
  jezgru i zatvorenim/delimično/potpuno otvorenim prozorima kuće.
- Neprozirni fasadni pojasevi visine 840 mm pokrivaju ivice ploča od 800 mm;
  ostatak etaže zadržava vidno staklo. Vertikalni metalni profili su na bočnim
  i čeonim fasadama krila i jezgra.
- Transparentne površine su podeljene u blokove do četiri etaže, umesto jedne
  ploče duž celog jezgra. Prizemni prolazi ostaju otvoreni.
- Y toranj koristi sopstveni profil fasadnog stakla: opacity 0.82, roughness
  0.16, metallic 0.08, transmission 0.25. Ostaje providnost/refleksija, uz
  slabiju dominaciju enterijera u spoljašnjem prikazu. Kućni ClearGlass se ne
  menja; ponovno korišćenje ploče vraća originalni profil. GLB prenosi boju,
  opacity, roughness i metallic; nije dodavan glTF transmission extension.
- LOD 1 preuzima iste pojaseve i profile, uz neprozirne zamenske mase umesto
  enterijera. Posebne grupe materijala čuvaju metalnost i hrapavost fasade.
  LOD 2 zadržava horizontalni ritam svake druge etaže i siluetu.

## Budžet i granice

Provereni su kompaktan, porodični i veliki gabarit, 80/160/180 etaža i sve tri
faze povlačenja krila (seeds 0/1/2). Stakla ostaju ispod 1800, pojedinačne
vrste delova ispod 30000, a proxy ispod 12000 elemenata.
Za kompaktan toranj seed 1 sa 160 etaža: LOD 1 ima 8135 delova, LOD 2 1055;
detaljni model 81892 konstruktivnih delova (bez stolarije i dodataka prikaza).
LOD 1 u matrici provere zadržava najmanje osmostruko smanjenje broja delova.
Prethodni uslov od 50x bio je preagresivan za očuvanje fasadnog rastera.
To su brojevi geometrije, ne tvrdnja o izmerenom ubrzanju FPS-a.

Zamenski LOD nema enterijer ni pravu transparentnost stakla, pa refleksije i
ton nisu piksel-identični detaljnom modelu. Na vrlo maloj projekciji sitni
profili prirodno postaju ispod jednog piksela. Ova izmena čuva kontinuitet
fasade; ne uvodi ray tracing niti simulaciju fizičkog višeslojnog stakla.

## Završena provera

Svih 169 testova i produkcijski build prolaze. Lokalno provereni LOD 0/1/2,
isti kadar u punoj i pojednostavljenoj geometriji, povratak na kuću i otvaranje
prozora. Javno potvrđeni udaljeni toranj, automatski prelaz, rotacija i
dodatno približavanje bez nestajanja fasade; konzola bez grešaka/upozorenja.
Objavljeno kao `20261115T171733Z-9441e3674d6d`; proveren hash, cache i MIME
svih 291 fajla.
