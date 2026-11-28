# Project Map

## Purpose
Voice-first order taking for kirana shops; see docs/IDEA.md and SPEC.md.

## Requirements
CLAUDE.md and SPEC.md.

## Components
Catalogue data layer in src/catalogue/, on local branch milestone-1-catalogue (not pushed or merged):
ee921d6 Milestone 1, d98b1b5 retired-item rule, then the negative-feedback commit.
- Chosen by learner: Dexie; products with size variants; defaults separate from owner changes;
  preferences only suggest and need confirmation; no UI in M1.
- Chosen by learner: a retired item is preserved only by an explicit change or selection, and a
  kept automatic addition is not a selection. A later rejection does not cancel that selection.
- Chosen by learner: rejections are separate from preferences, phrase-product-variant scoped, shown
  last as manual choices; every removed order line asks why, and only "wrong product" records one.
- Chosen by learner: addAlias takes an optional variantId; parser-only matches always ask first.
- Approved AI additions: separate ownerProducts and preferences stores, retired flag, alias hiding,
  new phrase learned for every offered product, latest-choice ranking, exact-variant scope,
  aliasMatched check so a parser-only item is never unique, AliasResult from addAlias.

- Parser (M2): api/parse.ts calls the model (api/_llm.ts is the only provider-aware module);
  src/parser/ validates and normalises the reply; resolve.ts calls findByAlias.
- Chosen by learner: openai/gpt-oss-120b; { text, lang } request with only the seed catalogue in
  the prompt; Vercel api/ with process.env; a spoken removal reason is only a hint.
- Approved AI additions: verbatim-phrase check, unsized first lookup to tell a loose amount from a
  pack size, confirmReasons beside LookupResult.

## Main Flow
parseOrder(text, lang) -> /api/parse -> resolveItems -> findByAlias(query, parser proposals) (read-only) -> M3/M4 adds, confirms or asks (not built)
-> recordSelection on explicit choice; recordRemoval after asking why a line was removed

## Data and Trust Boundaries
On-device IndexedDB, version 2. The data layer cannot prove the owner confirmed a choice or
answered "wrong product"; the caller must ensure both. Parser output must go through findByAlias.

## Build and Deployment
npm test, npm run build, npm run lint. npm run eval:parser is an opt-in live model check.
Hosting is Vercel; no deployment has been tried.

## Unknowns
Live model accuracy, token use, Vercel import resolution, speech, order lines and removal prompt (M3/M4), UI, customers, backup,
reloading old tabs after a database upgrade.
