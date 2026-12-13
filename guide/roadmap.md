# Roadmap

kabinet is at 0.x. Each feature below was built as a separate experiment,
specified as a protocol conformance suite first, and then implemented on all three cores.

## Proven in prototypes

- Typed fields over the Laravel ORM; Rust → TypeScript types.
- Vue Vapor renderer driven by schema, with a component registry and overrides.
- Runtime frontend plugins, loaded without rebuilding the panel.
- Tables: pagination, sorting, search, filters, summaries.
- Validation, policy scopes, per-record authorization.
- Enums and relationships (select, relationship select, filters without N+1).
- Opaque string keys (integers and UUIDs).
- Actions: record, bulk, standalone; queued runs on the framework's queue with a separate worker.
- Authentication (session + CSRF), field visibility and read-only fields, action permissions.
- Notifications: polling, or realtime over the Pusher protocol (Reverb) or Centrifugo, each a client package.
- Declarative pages, master-detail, dependent fields and filters.
- Delete, restore and soft delete; view pages (infolist) and action effects.
- Dashboards and metrics; import and export.
- The whole HTTP protocol described in JSON Schema.
- Layout and mobile: grid columns and weights, column widths, a stacked layout on narrow screens.
- Record versions (a stale save is a `409`) and bulk actions on "all matching records".
- Live data: action effects (download, event, modal), quiet table refresh, metrics over a table's filters.
- Search in relationship columns and exact keys; global search across resources.
- File and image fields, uploaded ahead of the save.
- Server-side form sync: a field's state (read-only, required, value) from a rule that reads the database.
- The record-changed event and an audit plugin built only on public hooks.
- Protocol versions: `major.minor` in every request (`X-Kabinet-Protocol`), `426` on another major; 1.0 is the
  first version.
- A configurable API prefix: `/kabinet` by default.
- Record pages. On PHP so far: page actions, links between records, and table settings each user keeps (columns,
  density, rows per page).
- Packages: `kabinet/laravel` (Packagist) and `@kabinet/vue` (npm) are published; the Rust and Go cores are not yet.
  PHP passes the conformance suite of protocol 1.16; Rust and Go speak 1.11 and are catching up.

## Open

- Custom components in the protocol (level 2): a `fallback` for components a client does not have.
- App wiring in the core: today each app writes its own setup (Rust) or sign-in handlers (Go).
- Remaining auth flows: remember-me, password reset.
- Generating frontend types (and possibly backend DTOs) from the JSON Schema; today they are copied by hand.
- Audit: standalone actions and records an action creates have no events; relationship values are raw keys.

## Next phases

| Phase | Focus |
| --- | --- |
| Core MVP | resources, forms, tables, filters, actions, validation, policies, navigation |
| Customization | custom fields, columns, pages, slots, overrides, headless composables, themes |
| Business features | relation managers, multitenancy, uploads, widgets, audit log, realtime |
| Ecosystem | plugin SDK, CLI, starter kits, plugin registry |

## License

The core is MIT: the protocol, the frontend and every backend, free for any use, commercial included. It covers a
complete admin panel: CRUD, queued actions, notifications and realtime, global search, form sync, basic metrics and
dashboards, basic roles, a change log and simple export. kabinet Pro adds separate packages on top: import with a
preview, page tabs, roles down to fields and records, an audit log with diffs and rollback, SSO.
Contributions to the core are MIT with a DCO sign-off. Plugin authors choose their own license.
