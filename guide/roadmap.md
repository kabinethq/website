# Roadmap

kabinet is in the prototype stage. Each feature below was built as a separate experiment,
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
- Notifications: polling or Reverb realtime.
- Declarative pages, master-detail, dependent fields and filters.
- Delete, restore and soft delete; view pages (infolist) and action effects.
- Dashboards and metrics; import and export.
- The whole HTTP protocol described in JSON Schema — all three cores pass the same
  117 conformance tests with no schema violations.

## Open

- Protocol capability negotiation between client and server versions.
- Custom components in the protocol (level 2): today the component list is closed.
- Remaining auth flows: remember-me, password reset.
- Generating frontend types (and possibly backend DTOs) from the JSON Schema.

## Next phases

| Phase | Focus |
| --- | --- |
| Core MVP | resources, forms, tables, filters, actions, validation, policies, navigation |
| Customization | custom fields, columns, pages, slots, overrides, headless composables, themes |
| Business features | relation managers, multitenancy, uploads, widgets, audit log, realtime |
| Ecosystem | plugin SDK, CLI, starter kits, plugin registry |

## License

The core will be open source under a dual license (copyleft + commercial); the exact copyleft
license is chosen before the first release. Plugin authors choose their own license.
