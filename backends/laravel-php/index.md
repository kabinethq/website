# Laravel · PHP

::: warning Not published yet
The Composer packages `kabinet/*` are not released. The code on these pages comes from the packages in the
repository and may change.
:::

| | |
| --- | --- |
| Framework | Laravel 9.52+ |
| ORM | Eloquent |
| Requires | PHP 8.3+, Laravel 9.52 – 13 |
| Protocol | version 1.0, passes the conformance suite |

## Introduction

The PHP backend is a framework-free core, `kabinet/core`, and an adapter for your framework; this section is
about `kabinet/laravel`. You describe your admin panel in PHP classes — resources, pages, actions — and the
adapter serves it as a JSON API under `/kabinet` (the prefix is yours to change). The Vue frontend renders it. It speaks the
same [protocol](/guide/protocol) as the Rust and Go backends, so the frontend works with it unchanged.

- [Resources](./resources), with [Fields](./fields), [Tables](./tables) and [Infolist](./infolist)
- [Files](./files)
- [Actions](./actions)
- [Pages and layout](./pages)
- [Notifications](./notifications)
- [Authentication and security](./security)
- [Plugins and audit](./plugins)

## Installation

Nothing is on Packagist yet, so an app pulls the packages from a local checkout with Composer path
repositories. The `versions` option gives them a version, because the packages have no git tags.

```json
{
    "repositories": [
        { "type": "path", "url": "../core", "options": { "symlink": true, "versions": { "kabinet/core": "0.1.0" } } },
        { "type": "path", "url": "../laravel", "options": { "symlink": true, "versions": { "kabinet/laravel": "0.1.0" } } },
        { "type": "path", "url": "../audit", "options": { "symlink": true, "versions": { "kabinet/audit": "0.1.0" } } }
    ],
    "require": {
        "kabinet/laravel": "^0.1",
        "kabinet/audit": "^0.1"
    }
}
```

::: tip
`kabinet/laravel` brings `kabinet/core`. `kabinet/audit` is optional. The adapter's service provider is
auto-discovered, so there is nothing to add to `bootstrap/providers.php`.
:::

## Setup

The adapter's service provider does most of the wiring. This is what it brings and what is left to you:

| What | Who |
| --- | --- |
| Routes under `/kabinet` (or your prefix), with the protocol version check and Laravel's `web` group (session, cookies, CSRF) | package |
| A `kabinet` session guard on the `users` provider (unless you define your own) | package |
| Sign-in: `login`, `me`, `logout`, `csrf-cookie` | package |
| Migrations: `kabinet_runs`, `kabinet_run_outcomes`, `kabinet_notifications`, `kabinet_uploads`; `kabinet_audit_events` with `kabinet/audit` | package |
| The `Panel` singleton with your resources, pages and `allow()` rule | you |
| `kabinet:prune-uploads`, scheduled daily | package; you run Laravel's scheduler |
| A policy with a `scope()` method for every model in the panel | you |
| `users`, `sessions`, `jobs`, `job_batches`, `failed_jobs` tables | you |
| A queue worker and a broadcasting server (Reverb, Pusher, Centrifugo), if you use them | you |

Register the panel in your `AppServiceProvider`. `allow()` says who may sign in: your `users` table may hold
customers too, and without the rule nobody can (see [Authentication and security](./security)). The last call,
`validate()`, checks every page and action name when the app boots, so a typo fails at start instead of on a
request.

```php
use Kabinet\Audit\Audit;
use Kabinet\Audit\Store;
use Kabinet\Panel;

public function register(): void
{
    $this->app->singleton(Panel::class, function () {
        $panel = (new Panel)
            ->allow(fn (User $user) => $user->is_staff)
            ->resource(ProductResource::class)
            ->resource(SupplierResource::class)
            ->resource(CategoryResource::class)
            ->page(DashboardPage::class);
        Audit::enable($panel, app(Store::class), [ProductResource::NAME => 20]);

        return $panel->validate();
    });
}
```

Queued actions run on Laravel's queue with job batches. Set `QUEUE_CONNECTION` (for example `database`) and
run `php artisan queue:work`. Actions that are not queued need no worker.

Your user model needs Laravel's `Notifiable` trait: the panel's notifications are Laravel notifications,
stored in the panel's own `kabinet_notifications` table (not the app's `notifications`). Those of finished queued
runs are pushed at once; see [Notifications](./notifications) for your own.

### Prefix

The API lives under `/kabinet`. To mount it elsewhere, set `kabinet.prefix` in `config/kabinet.php`; tell the
frontend the same (`createKabinet({ base: '/admin/api' })`):

```php
// config/kabinet.php
return ['prefix' => '/admin/api'];
```

The client names the protocol it speaks in the `X-Kabinet-Protocol` header (`1.0`); a client of another major
version gets a 426 before anything else.

### Theme

The panel opens in the device's look (`system`) with no switcher. Set `kabinet.theme` to start it `light` or
`dark`, or to let users switch:

```php
// config/kabinet.php
return ['theme' => ['default' => 'system', 'switcher' => true]];
```

### Realtime

kabinet doesn't choose a realtime server: notifications go through Laravel's broadcasting with your default
connection (`BROADCAST_CONNECTION`), and the bootstrap tells the frontend what that connection speaks. The
frontend connects with the client you registered for it (`@kabinet/realtime-pusher`, `@kabinet/realtime-centrifugo`)
and polls without one.

| Driver | Bootstrap `realtime` | Auth endpoint (`{prefix}/broadcasting/auth`) |
| --- | --- | --- |
| `reverb`, `pusher` | `transport: pusher`, key, host, port, scheme; channel `private-kabinet.users.{id}` | Laravel's channel auth |
| `centrifugo` | `transport: centrifugo`, WebSocket URL; channel `kabinet.users#{id}` | a connection token (JWT, `sub` = the user) |
| anything else (`log`, `null`, Ably, …) | `null`: the frontend polls | — |

Reverb: set `BROADCAST_CONNECTION=reverb` and run `php artisan reverb:start`.

Centrifugo: install a broadcaster that registers the `centrifugo` driver (the demo uses
`opekunov/laravel-centrifugo-broadcaster`) and add its connection. The package publishes; kabinet signs the
connection token with `secret` and derives the WebSocket URL from `url`. Centrifugo needs user-limited channels
(`channel.without_namespace.allow_user_limited_channels`):

```php
// config/broadcasting.php
'centrifugo' => [
    'driver' => 'centrifugo',
    'url' => env('CENTRIFUGO_URL'),        // its HTTP API, e.g. http://127.0.0.1:8000
    'secret' => env('CENTRIFUGO_SECRET'),  // client.token.hmac_secret_key
    'apikey' => env('CENTRIFUGO_APIKEY'),  // http_api.key
],
```

::: warning Current limits
- The panel lives on the same origin as the frontend.
- The panel's routes are closures, so `php artisan route:cache` does not work.
:::

## Running the demo

The demo is a small shop back office in `php/laravel-demo`: products, categories and suppliers. The API runs on
port 8310 and Reverb on 8370 (or Centrifugo from `docker-compose.yml` on 8400). It uses the database from the
repository's `docker-compose.yml`; point `.env` at any database Laravel supports to use another.

```sh
cd php/laravel-demo
composer install
php artisan migrate:fresh --seed
PHP_CLI_SERVER_WORKERS=4 php artisan serve --port=8310 --no-reload
php artisan reverb:start --host=127.0.0.1 --port=8370
php artisan queue:work --sleep=0.2
vendor/bin/phpunit
```

Run the server, Reverb and the worker in separate terminals. For Centrifugo instead of Reverb, run
`docker compose up -d --wait centrifugo` and start the server and the worker with `BROADCAST_CONNECTION=centrifugo`. The frontend for this backend is `js/demo` on
port 5301.
