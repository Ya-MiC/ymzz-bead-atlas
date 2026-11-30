# AGENTS.md — Beads, Yours

## 0. Start here
1. Read `docs/PRODUCT_MASTER_SPEC.md` if present (the master spec v1.0-draft 2026-11-30 is held by the owner and is not yet committed to this public repo).
2. Read `docs/DESIGN_SYSTEM.md` and `docs/DATA_MODEL.md` if present.
3. Inspect the current package.json, lockfile, DSH plugin manifest, README, tests and build scripts.
4. Do not assume the documented tree matches the actual repository. Verify paths before editing.

## 1. Product boundaries
- Web is the primary entry for ordinary bead-craft users.
- DSH is an optional advanced integration, never a required dependency for Web.
- No VPS, login, PostgreSQL, native mobile app, wearable health integration or hardware work in MVP.
- Local-first means IndexedDB plus explicit project export/import; never claim browser storage is permanent.
- Multi-brand projects must model physical bead diameter, series, pegboard compatibility and separate part groups.
- Experimental foil/towel previews are visual simulations only until human-tested. Do not write unverified ironing instructions.

## 2. Existing project first
- Preserve the current @ymzz/bead-atlas package identifier unless a migration plan is approved.
- Preserve DSH Host/Client separation, Cordis patch, ModuleLoader ID and RPC security boundaries.
- Do not rewrite the Python engine until a golden regression comparison against the proposed JS engine is complete.
- Prefer a maintained package/API over copying an entire upstream application.

## 3. Design rules
- Follow the Beads, Yours design tokens. Do not hardcode arbitrary colors, radius or spacing.
- Use 4px spacing increments.
- Keep normal panels flat; use shadows only for real overlays and bead hover rendering.
- Limit major type sizes to four levels; 12px is the minimum for normal UI copy.
- Keep one primary action per action area.
- Respect reduced motion, keyboard access, IME composition and mobile safe areas.
- Desktop hover is not a mobile interaction model.

## 4. Engineering rules
- TypeScript strict mode; define domain types before UI implementation.
- Large image operations run in Web Worker when possible.
- Canvas renders large grids; do not create one DOM node per bead.
- PointerMove must not trigger React state updates for every event. Use refs + requestAnimationFrame.
- Use dirty-rectangle redraw for the 9x9 interaction layer; do not clear the full canvas every frame.
- Every async task needs real status, cancellation semantics and error recovery.
- Never show fake progress percentages.
- Use IndexedDB for projects and Blobs; JSON/ZIP project export/import is mandatory.

## 5. Safety and privacy
- Image processing stays local by default.
- Any cloud AI/image upload requires explicit informed consent for the selected file.
- Never add tracking or analytics without product-owner approval and disclosure.
- Validate file signatures and image dimensions; sanitize untrusted SVG if SVG import is added.
- Do not execute user-provided paths or commands from plugin RPC.

## 6. Change workflow
1. Create one small task branch per feature.
2. State the source files inspected and the intended behavior before editing.
3. Add/adjust tests with the implementation.
4. Run typecheck, unit tests, e2e and build relevant to the change.
5. Provide a concise PR summary, screenshots and known gaps.
6. Do not merge to main, publish npm, change License or delete user data without explicit human approval.

## 7. Definition of done
- Behavior matches the product spec.
- Tests pass and output artifacts are verified.
- UI has empty/loading/error/success states.
- Keyboard, reduced motion and responsive behavior are tested.
- README, CHANGELOG, schemas and screenshots reflect the real implementation.
- All claims distinguish implemented, tested, planned and experimental capabilities.

## 8. Repository facts (verified 2026-11-30, update when they change)
- Root package `@ymzz/bead-atlas` is the DSH plugin; published on npm since 0.1.0 (2026-11-29); check npm for the current `latest`. `files` is a whitelist: `apps/`, `packages/`, `schemas/` and `tests/` are not shipped in the npm tarball.
- `packageManager` is `pnpm@11.28.5`; lockfile v9; Node 24.
- The SkillPay ZIP (`scripts/package.py`) packs SKILL.md, LICENSE, NOTICE.md, requirements.txt, scripts/convert.py, brands.json, presets, docs/product.md, docs/evidence.md, docs/rea-analysis-summary.json and the CSV palettes. Editing any of these changes the ZIP `content_sha256`; do it only in a dedicated, approved PR.
- Palettes: 15 brands/series, 2,093 colours, from maxcleme/beadcolors (MIT) — screen reference values, not manufacturer guarantees. Count non-empty CSV lines, not `wc -l` (13 files lack a trailing newline → 2,080).
- Workspace: `packages/domain` (types, validation, JSON Schema in `schemas/`), `packages/engine-adapter` (TS port of convert.py + Pillow-exact LANCZOS), `packages/local-vault` (IndexedDB vault + `.byproj`), `apps/web` (Vite + React). All private; none is published.
- Checks: `pnpm run typecheck && pnpm test` (DSH plugin), `pnpm run typecheck:packages && pnpm run test:packages`, `pnpm run typecheck:web && pnpm run web:test && pnpm run web:build`, `pnpm run web:e2e` (Playwright Chromium 1440/390), `python -m unittest discover -s tests`. CI runs all of them.
- Privacy line on the web app is legal-reviewed and is guarded by the e2e network check (no cross-origin, no non-GET requests). Do not add telemetry, analytics, external fonts or CDNs.
- Bundled third-party code for the web app is listed in `apps/web/THIRD_PARTY_NOTICES.md`; update it when adding a runtime dependency.

