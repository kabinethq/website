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

The panel lists your resources, pages and metrics. `checked()` stops the app at startup if a page names
a resource, action or filter that doesn't exist:

```rust
pub fn panel() -> Panel {
    Panel::new()
        .resource::<ProductResource>()
        .resource::<SupplierResource>()
        .resource::<CategoryResource>()
        .page::<OverviewPage>()
        .checked()
}
```

What `configure` sets up (the app's own `with_config` runs after it, so it can change any of it):

| Piece | Notes |
| --- | --- |
| `User` | your `#[model]` user with `#[derive(Authenticatable)]` that implements `kabinet::PanelUser` (`name`, `email`, `find`) |
| Routes | every `/kabinet/*` route, including login, `me` and logout, in the `web` group under the app's prefix; `GET /kabinet/csrf-cookie` for the SPA |
| Sessions | `Driver::Database`, so logout is final: a copied cookie stops working. Locally a fresh app key per process; elsewhere set `APP_KEY` |
| `kabinet::CheckProtocol` | global: answers `426` to a client of another protocol major (`X-Kabinet-Protocol`), before the session and CSRF check |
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

### Theme

The bootstrap tells the frontend which look the panel opens with (`system`, `light` or `dark`) and
whether the user may switch it. By default it follows the device, with no switcher:

```rust
.with_config(|config, _| {
    config.set(kabinet::Settings {
        theme: kabinet::Theme { default: kabinet::Look::System, switcher: true },
        ..Default::default()
    });
})
```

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
