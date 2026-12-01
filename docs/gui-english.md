# English building generator UI

The building generator GUI now uses English for static controls, tooltips, accessibility labels, status messages, walkthrough prompts, materials and export controls. `uiEnglish.ts` translates generated family, floor, room, opening and lift labels at presentation boundaries, preserving internal model names and serialized values.

Validation: production build passed. Browser checks covered the full house view, upper-floor plan and room names, and regeneration of a residential building with lift controls. Label audits covered 28 types, civic oval/rotunda forms and multiple seeds. Local preview: http://127.0.0.1:3001/.

Full suite: 213 / 216 tests passed. Three failures are in untouched catalog tests/model code: two glass-capacity checks at the tower maximum and an assertion that 25 tower floors must be rejected, while the existing profile allows 44. No model limits or renderer capacities were changed for this translation. Published on 2026-11-27 at https://play.forgeng.dev/buildings/current/ as release `20261127T211311Z-4b1c3be3abca`. All 291 public release files passed checksum, cache and content-type verification. The production browser rendered the house and English building type controls successfully.

Deployment initially failed because the VPS disk was full. Seven duplicate upload archives (20261113T180710Z through 20261114T195238Z) were removed only after verifying their SHA-256 hashes against retained local archives and confirming retained deployed releases. All published releases and rollback targets remain intact.
