# Plan 0005: Dashboard redesign

Status: **approved 2026-12-15** by the developer in chat ("build everything and commit"), together with plan 0004.

## Scope

- **Shell:** sidebar layout (Overview, Users, Configuration, AI Providers) with a fixed header. The header has a profile menu: email, role, Profile, and Sign out (with a confirm dialog).
- **One page per module:** Overview, Users, User detail, Configuration (replaces the old Settings page), AI Providers (new, plan 0004), Profile, and 404.
- **Design system:** one dark theme with an indigo→violet accent, defined as tokens in `styles.css`. Shared UI components live in `src/components/ui`: buttons, inputs with inline validation, switches, cards, badges, dialogs, toasts, skeletons and dropdowns.
- **Login:** a new page with a validated email step and code step, a resend cooldown, and a clear "not an admin" screen.
- **Overview:** KPI tiles, plus charts for minutes, dictations, active users, signups, plan split and error rate. Charts follow the dataviz rules: hover tooltips and a table view.
- **Configuration:** separate blocks, each with its own Save and Discard, validation and toasts.

## Constraints

- No new dependencies: icons and charts are hand-written SVG.
- The API contract is the one in plan 0004, plus `GET /v1/admin/users/stats`.
