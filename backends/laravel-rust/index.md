# Laravel · Rust

::: warning Not published yet
The crate `kabinet` is not released. The code on these pages comes from the prototype and may change.
:::

## Introduction

The Rust backend runs kabinet on [Laravel Rust](https://crates.io/crates/laravel-rust). You describe your
models as resources in Rust, and the panel serves them to the kabinet frontend as JSON. The frontend
works with this backend unchanged, because every backend speaks the same [protocol](/guide/protocol).

| | |
| --- | --- |
| Framework | [Laravel Rust](https://crates.io/crates/laravel-rust) (beta 0.1.x) |
| ORM | the Laravel Rust ORM |
| Requires | Rust 1.85+ (edition 2024), Laravel Rust 0.1.4+ |
| Protocol | version **1.0**, passes the conformance suite |

There are two crates:

| Crate | What it is |
| --- | --- |
| `kabinet` | the core: resources, actions, pages, metrics, queued runs, notifications and the `/kabinet/*` routes |
| `kabinet-audit` | the audit plugin, built only on the core's public hooks |

## Installation

Nothing is on crates.io yet, so add the crates by path from a local checkout of the repo:

```toml
[dependencies]
kabinet = { path = "../kabinet/rust/kabinet" }
laravel-rust = { version = "0.1.4", default-features = false, features = ["database-postgres", "reverb"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"

# Optional: the audit plugin.
kabinet-audit = { path = "../kabinet/rust/kabinet-audit" }
```

::: tip
kabinet doesn't know your database: it uses the Laravel Rust connection and query builder. Pick the
driver on `laravel-rust` (`database-postgres`, `database-mysql` or `database-sqlite`).
:::

The API reference is in the crate docs: `cargo doc -p kabinet --open`.

## Setup

`kabinet::app::configure` sets up what every app with a panel needs. Your app adds what is its own: the
database, the user provider, plugins:

```rust
use kabinet::Panel;
use laravel::Application;
use laravel::foundation::ApplicationBuilder;
use laravel::model;

pub fn configure() -> ApplicationBuilder {
    kabinet::app::configure::<User>(Application::configure(), panel())
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
}
```

The panel lists your resources, pages and metrics, and says who may sign in. `checked()` stops the app at
startup if a page names a resource, action or filter that doesn't exist:

```rust
pub fn panel() -> Panel {
    Panel::new()
        .allow(|user: &User| user.is_staff)
        .resource::<ProductResource>()
        .resource::<SupplierResource>()
        .resource::<CategoryResource>()
        .page::<OverviewPage>()
        .checked()
}
```

Your `users` table may hold customers as well as staff, so `allow()` is required: it is checked at sign-in
and on every request after it (see [Who may sign in](#who-may-sign-in)).

What `configure` sets up (the app's own `with_config` runs after it, so it can change any of it):

| Piece | Notes |
| --- | --- |
| `User` | your `#[model]` user with `#[derive(Authenticatable)]` that implements `kabinet::PanelUser` (`name`, `email`, `find`) |
| Routes | every `/kabinet/*` route, including login, `me` and logout, in the `web` group under the app's prefix; `GET /kabinet/csrf-cookie` for the SPA |
| Sessions | `Driver::Database`, so logout is final: a copied cookie stops working. Locally a fresh app key per process; elsewhere set `APP_KEY` |
| `kabinet::CheckProtocol` | global: answers `426` to a client of another protocol major (`X-Kabinet-Protocol`), before the session and CSRF check |
| Prebuilt panel | the pages of the prebuilt panel, on `path` or `domain` (see [Frontend](#frontend)); `kabinet:install` and `kabinet:plugin` |
| `kabinet:prune-uploads` | a command, scheduled daily: deletes uploads no save took within a day. Run the scheduler (`schedule:work`, or `schedule:run` from cron) |
| `lease::ShortLease` | the `database` queue driver with a 5-second lease, so a job of a worker that died comes back quickly |
| Broadcasting | optional: notifications go out through the framework's broadcasting (see [Realtime](#realtime)). Without it, the frontend polls |

The core needs its own tables: `kabinet_runs`, `kabinet_run_outcomes`, `kabinet_downloads`, `kabinet_uploads` and
`kabinet_notifications`, plus the framework's `sessions` and queue tables (`jobs`, `failed_jobs`, `job_batches`).
`kabinet::migrate()` creates them; call it once the app has booted:

```rust
fn main() -> std::process::ExitCode {
    let app = configure();
    // `queue:work` and `reverb:start` boot the same binary: don't touch the tables there.
    if std::env::args().len() > 1 {
        return app.run();
    }
    app.booted(async |_| kabinet::migrate().await).run()
}
```

::: warning
`kabinet::migrate()` drops its tables before it creates them. It is a stand-in until the crate has real
migrations, so don't run it against data you want to keep.
:::

The same binary is the queue worker (`queue:work`) and the Reverb server (`reverb:start`).

### The prefix

The API is mounted at `/kabinet`, on the same origin as the frontend. To mount it elsewhere, set the
prefix in the app's config; the routes, the protocol check and every URL the panel sends follow it:

```rust
.with_config(|config, _| {
    config.set(kabinet::Settings { prefix: "/admin".into(), ..Default::default() });
})
```

Tell the frontend the same: `createKabinet({ base: '/admin' })`. The bootstrap doesn't carry the prefix,
since the frontend needs it to ask for the bootstrap.

### Frontend

The crate serves a prebuilt panel (`@kabinet/vue`'s `dist`, with the Ukrainian language pack and the Ledger
theme) on a path or a host of its own:

```rust
.with_config(|config, _| {
    config.set(kabinet::Settings {
        path: Some("/admin".into()),                // https://example.com/admin
        // or domain: Some("admin.example.com".into()), and both together work too
        ..Default::default()
    });
})
```

Every page there is a small HTML page that loads the panel and tells it the API prefix and its own path, so
changing either needs no rebuild. With neither `path` nor `domain` the panel would take the whole site: it is not
served, and the log says so. `domain` puts the API on that host too.

| `frontend` | The panel's files |
| --- | --- |
| `Frontend::Local` (default) | `public/vendor/kabinet`, from `kabinet:install`; until then the CDN's |
| `Frontend::Cdn` | cdn.jsdelivr.net |
| `Frontend::Off` | not served: your own build ([frontend](/guide/frontend)), with your components and themes |

`version` picks the `@kabinet/vue` release: exact (`"0.2.1"`) or a range (`"^0.2.1"`). By default it is the range
this crate speaks with. The CDN serves a range's newest release; `kabinet:install` downloads it, and running it
again after a new release fetches that one, and updates the installed plugins (below). The crate writes no
config, so `kabinet:install` only does those two: `--frontend` only downloads the panel and `--plugins` only
updates the plugins, for example in a deploy step.

```sh
./app kabinet:install
```

`plugins` adds runtime plugins (`vec!["/plugins/tabs/".into()]`: folders with a `plugin.json`); they need no
rebuild either.

`kabinet:plugin` installs a runtime plugin from npm, no Node needed:

```sh
./app kabinet:plugin install @kabinet/tinymce        # the newest release; @kabinet/tinymce@^0.1 for a range
./app kabinet:plugin update                          # each to the newest release in its range
./app kabinet:plugin list
./app kabinet:plugin remove @kabinet/tinymce
```

It puts the plugin in `public/vendor/kabinet-plugins`, checked against the registry's hash, and the panel loads it
without being listed in `plugins`. A plugin with a backend part names its crate in its `package.json`
(`"kabinet": {"cargo": "kabinet-tinymce"}`, or `"kabinet-tinymce@0.1"`), and `install` runs `cargo add` for it in
the app's directory unless the app's `Cargo.lock` has that crate already. Rebuild the app after that. `update`
keeps each plugin in the range it was installed with (`^` its release when none was given), so a new minor of a
0.x plugin waits for an `install` that names it. `remove` leaves the backend part to you. `registry` is asked first, then npmjs.org: a private registry needs to hold only
the packages that are not public, and its token is never sent to npmjs.org:

```rust
registry: std::env::var("KABINET_REGISTRY").ok().map(|url| kabinet::Registry {
    url,
    token: std::env::var("KABINET_REGISTRY_TOKEN").ok(),
}),
```

### Theme

The bootstrap tells the frontend which look the panel opens with (`system`, `light` or `dark`) and
whether the user may switch it. By default it follows the device, with no switcher:

```rust
.with_config(|config, _| {
    config.set(kabinet::Settings {
        theme: kabinet::Theme { default: kabinet::Look::System, switcher: true, ..Default::default() },
        ..Default::default()
    });
})
```

Apart from the look, the panel has a visual theme: the frontend's theme plugins name theirs (such as `slate`).
`name` is the one the panel opens in (`None`: the panel's default); `picker` lets the user choose among the
themes the frontend has, and their choice stays on their device. Without `picker`, `name` is the only theme:

```rust
kabinet::Theme { name: Some("slate".into()), picker: true, ..Default::default() }
```

### Buttons

Buttons show an icon and their label. Set `buttons` to `ButtonShow::Label` for text only, or `ButtonShow::Icon`
for icons alone (the label becomes the tooltip); an action may say its own with `.button(…)`. A button without
an icon shows its label. The bootstrap carries it as `buttons` when set:

```rust
config.set(kabinet::Settings { buttons: Some(kabinet::ButtonShow::Icon), ..Default::default() });
```

### Filters

Tables show their filters above the list. Set `filters_dropdown` to put them behind a Filters button instead,
unless a table says its own (`Table::filters_dropdown`):

```rust
config.set(kabinet::Settings { filters_dropdown: true, ..Default::default() });
```

### Actions column

Set `actions_column` to show buttons on each row, next to its actions, so a click on the row opens nothing:
`RowButton::ALL` (View, Edit and Delete) or only some of them. A table may say its own (`Table::actions_column`):

```rust
config.set(kabinet::Settings { actions_column: Some(kabinet::RowButton::ALL.into()), ..Default::default() });
```

Set `actions_menu: true` too to put those buttons in the row's ⋯ menu, above its actions, instead of icons; a table
with its own column says its own (`Table::actions_menu`).

### Time zone

Moments (`DateTimePicker`, and date columns, entries and filters on a `Timestamp` column) are shown and
entered in each user's own time zone. To use one zone for everyone, set the panel's; the bootstrap carries
it as `timezone`:

```rust
.with_config(|config, _| {
    config.set(kabinet::Settings { timezone: Some(kabinet::TimeZone::new("Europe/Kyiv")), ..Default::default() });
})
```

`TimeZone::new` panics on a name that isn't an IANA zone. A field's own `timezone` wins over the panel's.
Either changes only what the user sees: the values on the wire stay in UTC, and the server parses and stores
them the same way.

### Language

The panel's own messages (validation, sign-in, HTTP errors) are English by default. The server sends them
already translated, and the bootstrap carries their language as `locale` (`en`). kabinet ships a Ukrainian
catalog:

```rust
.with_config(|config, _| {
    config.set(kabinet::Settings { translator: std::sync::Arc::new(kabinet::Catalog::ukrainian()), ..Default::default() });
})
```

Another language is a `Catalog::new("pl", texts)`, with `texts` keyed by the exact English text, as
`kabinet/lang/uk.json` is; a text the catalog lacks stays English. Or implement `kabinet::Translator`
(`locale()` and `translate(text, params)`) to use the app's own translations. Templates come with `:name`
placeholders; `kabinet::translator::fill` fills them. The app's own labels and messages are the app's to
translate.

## Realtime

kabinet doesn't pick a transport. A notification is stored, then sent at once through Laravel Rust's
broadcasting, on the app's default connection, to the user's private channel `kabinet.users.{id}`. The
bootstrap tells the frontend how to listen, from that same broadcasting config:

| Default connection | `notifications.realtime` |
| --- | --- |
| Reverb | `{ "transport": "pusher", "key", "host", "port", "scheme", "authEndpoint", "channel", "event" }` |
| `log`, `discard`, anything else | `null`: the frontend polls |

The channel is `private-kabinet.users.{id}` and the event `notification.created`. Channels are authorized
at `POST /kabinet/broadcasting/auth` (under the prefix), which the bootstrap names as `authEndpoint`.
Laravel Rust's broadcasting has Reverb only, so there is no `centrifugo` transport on this backend yet.

The frontend picks the client: it registers the transports it ships (`@kabinet/realtime-pusher`, …) and
connects with the one the bootstrap names. Reverb itself is the framework's: set up `config.reverb` and a
`reverb` broadcasting connection, and run `reverb:start`.

## Security

The panel is an API: every request is checked on the server, whatever the frontend shows or hides.

### Who may sign in

`Panel::allow` decides who may use the panel at all:

- At sign-in, a user it refuses gets the same `422` as a wrong password, so the form doesn't tell who is staff.
- A signed-in user it stops allowing (you changed their role) gets a `403` on every route after that:
  `bootstrap`, `me` and the rest, plugin routes too.

::: warning
Without `allow()` nobody can sign in: sign-in answers a `500` and the log names the missing rule. A
forgotten rule must not open the panel to every user in the table.
:::

Routes you add under the prefix get nothing from the panel: put them behind `Authenticate` and
`kabinet::panel::AllowedUser`, as `kabinet-audit` does.

### Login throttling

Only failed attempts count: 5 a minute for one email from one address, and 30 a minute from one address
across all emails, against password spraying. The email is compared in ASCII, so `ánn@` and `ann@` share
a counter, as an accent-insensitive collation would find the same user for both. A success clears only
the email's counter. Past either limit the answer is a `429`.

### Policy scopes

A resource's `scope` is one condition of the query: the query builder groups an `OR` inside it
(`db::any`) in parentheses, so it can't swallow the search, filters and keys the panel adds after it.

### Limits

| What | Limit |
| --- | --- |
| Rows per page (`per_page`) | 100; a table's own `per_page` must be 1 to 100 |
| Page number | 1,000,000; past it the first page |
| A bulk command's `ids` | 1,000 (`422` past it) |
| A bulk command over all matching records, run in the request | 1,000 records (`422` on `all` past it); queue the action for more |
| A file or image field, an import's file | 10 MB unless the field sets `max_size()` |
| Uploads | 30 a minute per user |

A file field without `accept()` stops the app at startup: it would refuse every file.

### Record versions

Every record carries a `version`, and a write with a stale one is a `409`. The version covers every
column of the row, those the user may not see too, so it is a keyed hash (HMAC-SHA256 with the app's
`APP_KEY`): a user can't test guesses of a hidden column against it. Rotating `APP_KEY` changes every
version, so forms open at that moment get one `409`; so does a local restart, which makes a fresh key.

### Things to know

- A label defaults to its key (`unit_price` is "Unit price", `category.name` "Category name") until
  `label()` says otherwise.
- `unique()` on a field checks the whole table, not the user's `scope`. In a multi-tenant app it tells a
  user whether a value exists in another tenant.
- A plugin's route about one record gets the resource name and key unchecked: it must call
  `Panel::readable_fields` itself, as `kabinet-audit` does.

## Running the demo

The demo shop (`rust/demo`) has products, suppliers and categories in teams, custom pages, metrics and
the audit plugin on products. Every start of the server drops and re-seeds its database. It is set up for
the database in the repo's `docker-compose.yml`; set `DATABASE_URL` to use another one.

Start the database, the API, Reverb and a queue worker:

```sh
docker compose up -d --wait
cd rust
APP_ENV=local SERVER_PORT=8300 cargo run -p kabinet-demo         # API on 8300, re-seeds
APP_ENV=local cargo run -p kabinet-demo -- reverb:start          # Reverb on 8360
APP_ENV=local cargo run -p kabinet-demo -- queue:work --sleep=1  # queue worker
```

Then start the frontend, which sends `/kabinet` to the Rust demo by default:

```sh
cd js && pnpm install && pnpm --dir demo exec vite --port 5300
```

Sign in as `ann@example.test` (editor), `cal@example.test` (clerk) or `bob@example.test` (viewer). The
password is `password`. The demo's tests run with `cargo test -p kabinet-demo`.
