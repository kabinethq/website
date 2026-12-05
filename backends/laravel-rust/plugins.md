# Plugins and audit

## Introduction

A plugin adds to the panel without changing the core, such as a change history, webhooks or a search
index. It builds on three public hooks: an event for every record change, its own routes about a record,
and a key in a resource's schema that tells the frontend the plugin is there. The audit plugin,
`kabinet-audit`, is built on nothing else.

## The record-changed event

Every change the panel makes to a record dispatches `kabinet::RecordChanged`: create, update, delete,
restore, and any action that changed the record. Listen to it like any Laravel Rust event:

```rust
use kabinet::{Change, RecordChanged};
use laravel::event::{Dispatcher, Event};

pub fn listen(events: &mut Dispatcher) {
    events.listen(log_change);
}

async fn log_change(event: Event<RecordChanged>) -> laravel::Result<()> {
    if event.resource == "products" && event.change == Change::Updated {
        // `event.before` and `event.after` hold the fields; store or send what you need.
    }
    Ok(())
}
```

Then register the listener in `configure()`: `.with_events(|events, _| listen(events))`.

| Field | Value |
| --- | --- |
| `resource` | the resource name, such as `"products"` |
| `key` | the record's key as the protocol writes it, a string |
| `change` | `Created`, `Updated`, `Deleted` (to the trash or for good), `Restored` or `Action` |
| `action` | the action's name: always for `Action`, and for a delete or restore an action did |
| `author` | `id` and `name` of the user, or of whoever started a queued run |
| `before` | the record before the change; `None` for `Created` |
| `after` | the record after the change; `None` for `Deleted` |

`before` and `after` hold the resource's form fields as the protocol shows them: keys as strings, a file
as its name. Columns outside the form aren't in them. An update or action that changed no field
dispatches nothing.

::: warning
Listeners run inside the change's transaction. What they write commits with the change, and an error rolls
the change back, so a failed save leaves no trace. Work that must wait for the commit, such as mail or a
webhook, has to defer itself.
:::

## Hooks

A plugin usually serves something about one record, under the record's own path. `Panel::readable_fields`
checks that the user may read the record, as the record's own route would, and returns the form fields
they see:

```rust
use kabinet::Panel;
use kabinet::panel::AllowedUser;
use laravel::auth::Authenticate;
use laravel::config::Config;
use laravel::prelude::*;
use serde_json::{Value, json};

/// Under the app's prefix, like the panel's own routes, for signed-in users the panel allows.
pub fn routes(config: &Config) -> impl FnOnce(&mut Router) + 'static {
    let prefix = kabinet::Settings::of(config).prefix;
    move |route| {
        route.prefix(&prefix).middleware(Authenticate).middleware(AllowedUser).group(|route| {
            route.get("/resources/{resource}/records/{id}/notes", notes);
        });
    }
}

async fn notes(panel: Inject<Panel>, Params((resource, id)): Params<(String, String)>, request: Request) -> laravel::Result<Json<Value>> {
    let fields = panel.readable_fields(&request, &resource, &id).await?;
    // Show only what concerns `fields`: the rest is hidden from this user.
    Ok(Json(json!({ "data": [], "fields": fields })))
}
```

Mount the routes in the `web` group, next to the panel's: `routing.web(my_plugin::routes(config))`.
`AllowedUser` refuses (`403`) a signed-in user the panel's `allow()` no longer lets in, as on the panel's own
routes.

To tell the frontend which resources the plugin serves, add a key to their schema:

```rust
Panel::new()
    .allow(|user: &User| user.is_staff)
    .resource::<ProductResource>()
    .schema_key(ProductResource::NAME, "notes", true)
    .checked()
```

::: tip
`checked()` stops the app at startup if a schema key names a resource that isn't registered.
:::

## Audit plugin

The audit plugin keeps the history of each audited record: who changed what, and when. Turn it on per
resource with how many events each record keeps:

```rust
use kabinet_audit::Audit;

pub fn audit() -> Audit {
    Audit::new().resource::<ProductResource>(20)
}
```

Wire it into the app: the listener, the routes, the `Audit` service, the schema mark, and its table:

```rust
Application::configure()
    .with_events(|events, _| kabinet_audit::listen(events))
    .with_services(|app| {
        app.instance(audit());
        app.instance(audit().mark(panel()).checked());
    })
    .with_routing(|routing, config| {
        routing.web(kabinet::panel::routes::<User>(config));
        routing.web(kabinet_audit::routes(config));
    })

// Once booted, after `kabinet::migrate()`.
kabinet_audit::migrate().await?;
```

Here `panel()` returns the panel before `checked()`; `audit().mark(...)` adds `audit: true` to the schema
of every audited resource, and the frontend then shows a History tab.

Each event stores:

| Field | Value |
| --- | --- |
| `type` | `created`, `updated`, `deleted`, `restored` or `action` |
| `action` | the action's name, when an action made the change |
| `user` | `id` and `name` as they were at the time |
| `at` | when, in UTC |
| `changes` | `{ field: { from, to } }`; a create lists the fields it filled, a delete or restore none |

The history is served newest first at `GET /kabinet/resources/{resource}/records/{id}/audit`:

```json
{ "data": [
  { "id": "41", "type": "updated", "user": { "id": "1", "name": "Ann" }, "at": "2026-12-03T10:15:30Z",
    "changes": { "price": { "from": 120, "to": 140 } } }
] }
```

The route reads the record as its own route would, the trash included, and cuts each event's changes to
the fields the user may see. An update that changed only hidden fields isn't shown at all. A resource that
isn't audited answers `404`.

::: tip
The event is stored in the change's own transaction, and older events beyond the limit are dropped in the
same transaction. A save that fails leaves no history behind.
:::

::: warning
`kabinet_audit::migrate()` drops and recreates the `kabinet_audit_events` table. It is a stand-in until the crate
has real migrations.
:::
