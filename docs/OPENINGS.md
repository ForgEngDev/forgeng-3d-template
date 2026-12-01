# Vrata i prozori za igru

Generator ostavlja arhitektonske otvore i fiksne okvire u `SiteModel`. `generateJoinery(model)` iz tih istih podataka pravi pokretna krila, šarke, kvake i staklo. Prolazi između hodnika i hola ostaju bez krila. ID otvora se nasleđuje iz modela; ID krila je `<opening-id>:leaf-0` ili `:leaf-1`. ID-jevi važe u okviru jednog objekta; u svetu sa više zgrada kombinovati ih sa ID-jem instance zgrade.

Vrata se otvaraju ka prostoriji; široka vrata i kapije imaju dva krila. Prozori se otvaraju unutra, a fiksna staklena fasada ostaje nepokretna. Najveći ugao je 90°. Krila, kvake i šarke su zasebni delovi.

Od v0.51 zatvorena krila naležu preko fiksnog falca: 4 mm bočnog zazora ostaje u ravni otvaranja, a iza krila je 8 mm preklopa. Kod dvokrilnih otvora pokretna preklopna lajsna zatvara srednji spoj i putuje sa prvim krilom. Fiksni višedelni paneli takođe imaju pokrivene srednje spojeve. Falcevi se izrezuju prema stvarnom preseku zakošenih/ovalnih okvira, da ne nastanu preklopljena tela. To je vizuelno i geometrijsko naleganje, bez simulacije vazduha ili pritiska zaptivke.

## Komande iz igre

```ts
const interaction = scene.getOpeningController();
const definitions = scene.getOperableOpenings();
const id = definitions.find(item => item.type === "door")!.id;

interaction.toggle(id);             // npr. igrač pritisne E
interaction.setOpen(id, true);      // otvori
interaction.setOpen(id, false);     // zatvori
interaction.setLocked(id, false);   // otključaj posle provere ključa u igri
const state = interaction.getState(id);
```

`GameScene` već poziva `update(dt)` jednom po kadru, sa vremenom u sekundama. Drugi potrošači samostalnog `OpeningController` moraju to raditi sami. Ne pozivati ga još jednom iz igračke interakcije. Pun hod traje 0,85 s za vrata i 1,05 s za prozor, sa ublaženim početkom i krajem. Promena cilja tokom animacije nastavlja iz trenutnog ugla, bez skoka položaja.

`setOpen`, `toggle`, `setLocked` i `setAmount` vraćaju `{ accepted: true }` ili `{ accepted: false, reason }`. Razlozi su `locked`, `not-closed` i `fixed` (fiksna fasada). Zaključavanje je dozvoljeno tek kad su krila potpuno zatvorena i nema komande za otvaranje. Sistem ključeva, dozvole i server autoritet ostaju odgovornost igre. Nepoznat ID i neispravne numeričke vrednosti izazivaju grešku.

`setAmount(id, 0..1)` odmah postavlja ugao za editor/proveru i zaustavlja trenutnu animaciju. U pregledu klizač koristi ovu komandu. Runtime komande za normalnu interakciju su `toggle` i `setOpen`.

## Kolizije i stanje sveta

```ts
const colliders = interaction.getColliders();
// Svaki zapis: { id, openingId, type: "obb", matrix: Float32Array(16) }.
// Kolonska matrica preslikava jediničnu kocku [-0.5, +0.5] u svetske metre.
// Povezati je sa kinematičkim telom odgovarajućeg physics adaptera.

const unsubscribe = interaction.subscribe(() => {
  const poses = interaction.getColliders();
  // Ovde ažurirati postojeća kinematička tela i/ili prompt za interakciju.
});

const saved = interaction.snapshot();
interaction.restore(saved);
unsubscribe();
```

Otvoreno krilo zadržava svoj OBB; kolajder se pomera sa šarkom i ne nestaje kada ugao dostigne 90°. Jedan dvokrilni prozor ima dva kolajdera. Dekorativne kvake i šarke nisu deo ovih pojednostavljenih kolajdera. Stanje sačuvano usred animacije nastavlja ka sačuvanom cilju, od sačuvanog položaja. Validacija zapisa je atomska; neispravan zapis ne menja nijedno stanje. Nepostojeći ID-jevi iz druge varijante se ignorišu. Regeneracija kuće u pregledu vraća stolariju u zatvoreno, otključano stanje.

Ovaj prototip daje podatke i animaciju; nije povezan sa fizičkim telom igrača. Sprečavanje zatvaranja preko igrača, provera prepreka tokom igre, interakcioni raycast, zvuk i mrežna replikacija tek se povezuju u konkretnoj igri. Statički testovi proveravaju da putanja krila ne udara u generisane zidove, grede, okvire i druge čvrste delove kuće. Prikaz preseka, skrivanje slojeva i razmicanje elemenata ne menjaju stanje kolizija sveta.

## Renderer i pregled

Krila, okviri i kvake koriste tri instancirane grupe. Staklene ploče su zasebni providni mesh-evi da ih engine može sortirati pojedinačno. Animacija ažurira samo stolariju; statička kuća se ne prepisuje po kadru. Presek sklanja i pripadajuća krila. Izbor otvora označava krilo, ali ne pomera kameru. Početni pogled prikazuje ceo sklop sa krovom i terenom.

Staklo koristi ForgeNG `ClearGlass`: alpha 0,25, roughness 0,04 i aproksimiranu transmisiju. Dnevno IBL okruženje daje refleksiju neba koja zavisi od ugla površine; skybox ostaje skriven. Ovo nije ray-traced odraz okolnih zgrada niti fizički precizno prelamanje. SSR ostaje isključen; dnevne i odabrane noćne senke koriste zajednički kontroler osvetljenja.

Lokalna ispravka ForgeNG 3.4.2 čuva neprovidne instance kada su prisutni providni objekti. Uzrok, obim i regresioni testovi opisani su u [RENDERER-PATCH.md](RENDERER-PATCH.md).

Katalog koristi `Opening.level` i `baseY` za broj etaže i stvarnu kotu poda. Fiksni paneli (`fixed`) odbijaju komande otvaranja, ručno postavljanje ugla i vraćanje otvorenog snimljenog stanja. UI ih izostavlja iz izbora pokretnih krila.
