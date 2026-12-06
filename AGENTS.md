# AGENTS.md: ClinicOS

## Source of truth
- CLINIC_OS_SPEC.md defines scope, schema, roles, packs, website design, wiring. Follow it.
- Record any deviation or assumption in docs/DECISIONS.md.

## Architecture rules
- Core is specialty-agnostic. Specialty logic lives only in packages/packs/<specialty>.
- Every tenant table has clinic_id and an RLS policy. Never query without tenant context.
- All writes go through the service layer in packages/core (permissions, validation, audit, events). UI and API routes never write to the DB directly.
- Emit domain events via the transactional outbox for every important state change.
- Public website reads only published, public-flagged data. Never expose patient data.
- Website content is sections + bindings; do not hard-code doctors, services or timings in components.

## Definition of "connected"
- A fact is entered once and reused everywhere (see spec section 9).
- No mock data, no hard-coded demo arrays, no placeholder pages, no non-functional buttons.

## Quality
- Strict TypeScript, Zod validation, no unhandled promises.
- Add or update tests with every change: unit, tenant-isolation, and Playwright for user flows.
- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e` before finishing a task. Fix failures; do not skip tests.
- Migrations are forward-only and reviewed; include RLS policies in migrations.

## UI rules
- Dashboard: dense, fast, keyboard-friendly, shadcn/ui.
- Public site: hospital-grade look (see spec section 8), token-driven themes, WCAG AA, mobile-first, Lighthouse 90+.
- Every screen has loading, empty and error states.

## Work style
- Build vertical slices (DB + logic + UI + permissions + seed + tests) per phase.
- Keep commits small and descriptive. Update README, CHANGELOG, and docs as you go.
- If blocked, choose the most reasonable option, document it, and continue.
