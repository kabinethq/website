# Symfony · Doctrine

::: warning Not published yet
The Composer packages `kabinet/*` are not released. The code on these pages comes from the packages in the
repository and may change.
:::

| | |
| --- | --- |
| Framework | Symfony 7.4 LTS |
| ORM | Doctrine ORM 3 |
| Requires | PHP 8.3+, Symfony 7.4, Doctrine ORM 3, DBAL 4 |
| Protocol | version 1.0, passes the conformance suite |

## Introduction

The PHP backend is a framework-free core, `kabinet/core`, and an adapter for your framework; this section is
about `kabinet/symfony`, a bundle. You describe your admin panel in PHP classes — resources, pages, actions —
and the bundle serves it as a JSON API under `/kabinet` (the prefix is yours to change). The Vue frontend renders it. It speaks the same
[protocol](/guide/protocol) as the other backends, so the frontend works with it unchanged.

Resources, fields, actions and pages are the core's classes, the same ones a Laravel app writes. What differs
is the framework around them: Doctrine entities instead of Eloquent models, voters instead of policies,
Messenger instead of Laravel's queue.

- [Resources](./resources)
- [Actions](./actions)
- [Pages and layout](./pages)
- [Plugins and audit](./plugins)

## Installation

Nothing is on Packagist yet, so an app pulls the packages from a local checkout with Composer path
repositories. The `versions` option gives them a version, because the packages have no git tags.

```json
{
    "repositories": [
        { "type": "path", "url": "../core", "options": { "symlink": true, "versions": { "kabinet/core": "0.1.0" } } },
        { "type": "path", "url": "../symfony", "options": { "symlink": true, "versions": { "kabinet/symfony": "0.1.0" } } },
        { "type": "path", "url": "../audit", "options": { "symlink": true, "versions": { "kabinet/audit": "0.1.0" } } }
    ],
    "require": {
        "kabinet/symfony": "0.1.0",
        "kabinet/audit": "0.1.0"
    }
}
```

Then enable the bundle in `config/bundles.php`:

```php
return [
    // …
    Kabinet\Symfony\KabinetBundle::class => ['all' => true],
];
```

::: tip
`kabinet/symfony` brings `kabinet/core`, `kabinet/doctrine` (the Doctrine ports), Doctrine, Messenger, Flysystem and the Pusher client (Centrifugo needs none). `kabinet/audit`
is optional.
:::

## Setup

The bundle does most of the wiring. This is what it brings and what is left to you:

| What | Who |
| --- | --- |
| Routes under `/kabinet` (or your prefix), with the protocol version check, the session and the CSRF check | bundle |
| Sign-in: `login`, `me`, `logout`, `csrf-cookie`, with a throttle of 5 failures a minute | bundle |
| Entities for the app's migrations: `kabinet_runs`, `kabinet_run_outcomes`, `kabinet_notifications`, `kabinet_uploads`; `kabinet_audit_events` with `kabinet/audit` | bundle |
| The `Kabinet\Panel` service with your resources and pages | you |
| A `kabinet` firewall and a user provider | you |
| A voter implementing `Kabinet\Symfony\Scoped` for every entity in the panel | you |
| A Messenger transport, a worker and a realtime server (Pusher-protocol or Centrifugo), if you use them | you |

Configure the bundle with your user entity and a Flysystem storage for uploads and exported files:

```yaml
# config/packages/kabinet.yaml
kabinet:
    user: App\Entity\User
    storage: default.storage
    prefix: /kabinet        # the default; tell the frontend the same: createKabinet({ base: '/kabinet' })
    theme:                  # the look the panel opens in: system (the device's, the default) | light | dark
        default: system
        switcher: true      # let users switch it; off by default
```

The client names the protocol it speaks in the `X-Kabinet-Protocol` header (`1.0`); a client of another major
version gets a 426 before anything else.

Load its routes (they are mounted under `prefix`), and give the panel a firewall on the same prefix. Sign-in
itself is the bundle's; the firewall only keeps the user in the session:

```yaml
# config/routes.yaml
kabinet:
    resource: '@KabinetBundle/config/routes.php'

# config/packages/security.yaml
security:
    providers:
        users:
            entity: { class: App\Entity\User, property: email }
    firewalls:
        kabinet:
            pattern: ^/kabinet
            lazy: false
            stateless: false
            provider: users
```

Build the panel in a factory and register it as the `Kabinet\Panel` service. The last call, `validate()`,
checks every page and action name when the panel is built, so a typo fails at once instead of on a request.

```php
use Kabinet\Audit\Audit;
use Kabinet\Audit\Store;
use Kabinet\Panel;

final class PanelFactory
{
    public function __construct(private readonly Store $auditStore) {}

    public function create(): Panel
    {
        $panel = (new Panel)
            ->resource(ProductResource::class)
            ->resource(SupplierResource::class)
            ->resource(CategoryResource::class)
            ->page(DashboardPage::class);
        Audit::enable($panel, $this->auditStore, [ProductResource::NAME => 20]);

        return $panel->validate();
    }
}
```

```yaml
# config/services.yaml
services:
    App\:
        resource: '../src/'
        exclude: ['../src/Entity/', '../src/Panel/*{Resource,Page}.php', '../src/Kernel.php']

    Kabinet\Panel:
        factory: ['@App\Panel\PanelFactory', 'create']
```

Resources and pages are not services: the panel creates them. The bundle's entities are mapped for you, so
`doctrine:migrations:diff` picks up their tables with yours.

Queued actions run on Messenger. Route the bundle's messages to a transport and run a worker. The Doctrine
transport commits a queued action's messages with the transaction that sends them:

```yaml
# config/packages/messenger.yaml
framework:
    messenger:
        transports:
            async: '%env(MESSENGER_TRANSPORT_DSN)%'   # doctrine://default?auto_setup=0&redeliver_timeout=5
        routing:
            Kabinet\Symfony\Run\RunRecord: async
            Kabinet\Symfony\Run\RunMatching: async
            Kabinet\Symfony\Run\RunStandalone: async
```

```sh
php bin/console messenger:consume async
```

### Realtime

Symfony has no broadcasting, so the bundle publishes notifications itself, over the HTTP API of the server its
`realtime` config names, and tells the frontend in the bootstrap how to connect. The frontend connects with the
client you registered for that transport (`@kabinet/realtime-pusher`, `@kabinet/realtime-centrifugo`) and polls
without one. The auth endpoint is `{prefix}/broadcasting/auth`; your user entity needs nothing extra.

| `transport` | Server | Bootstrap channel | Auth endpoint answers |
| --- | --- | --- | --- |
| `pusher` | any Pusher-protocol server: Laravel Reverb, Soketi, Pusher | `private-kabinet.users.{id}` | the channel signature, own channel only |
| `centrifugo` | Centrifugo, with user-limited channels (`channel.without_namespace.allow_user_limited_channels`) | `kabinet.users#{id}` | a connection token (JWT, `sub` = the user) |
| `none` or no `realtime` | — | `realtime: null`: the frontend polls | 403 |

```yaml
kabinet:
    realtime:
        transport: pusher              # by default the one configured below
        pusher:
            app_id: '%env(PUSHER_APP_ID)%'
            key: '%env(PUSHER_APP_KEY)%'
            secret: '%env(PUSHER_APP_SECRET)%'
            host: '%env(PUSHER_HOST)%'
            port: '%env(int:PUSHER_PORT)%'
            scheme: '%env(PUSHER_SCHEME)%'
        centrifugo:
            url: '%env(CENTRIFUGO_URL)%'           # its HTTP API; the WebSocket is {url}/connection/websocket
            api_key: '%env(CENTRIFUGO_API_KEY)%'   # http_api.key
            secret: '%env(CENTRIFUGO_SECRET)%'     # client.token.hmac_secret_key
```

`transport` may be an env var (`'%env(KABINET_REALTIME)%'`, as the demo does), so one build switches servers.

::: warning Current limits
- The panel lives on the same origin as the frontend.
- The trash is a convention: an entity with a `deletedAt` property (`deleted_at` column) soft-deletes. Your
  own DQL doesn't know about it.
- The ports are held statically, one panel per process. Long-running servers (FrankenPHP worker mode,
  RoadRunner) are not supported yet.
:::

## Running the demo

The demo is the same shop back office as the Laravel one, in `php/symfony-demo`: products, categories and
suppliers. The API runs on port 8320, the Pusher-protocol server (Reverb from the Laravel demo) on 8390. It
uses the database from the repository's `docker-compose.yml`; point `DATABASE_URL` in `.env` at any database
Doctrine supports to use another.

```sh
cd php/symfony-demo
composer install
php bin/console doctrine:schema:drop --full-database --force
php bin/console doctrine:migrations:migrate -n
php bin/console app:seed
PHP_CLI_SERVER_WORKERS=4 php -S 127.0.0.1:8320 -t public public/index.php
php bin/console messenger:consume async --sleep=0.2
```

And the Pusher-protocol server, from the Laravel demo with this app's credentials:

```sh
cd php/laravel-demo
REVERB_APP_ID=kabinet-sf REVERB_APP_KEY=kabinet-sf-key REVERB_APP_SECRET=kabinet-sf-secret \
REVERB_SERVER_PORT=8390 php artisan reverb:start --host=127.0.0.1 --port=8390
```

Run the server, the worker and Reverb in separate terminals. The frontend for this backend is `js/demo` on
port 5303.

For Centrifugo instead of Reverb, run `docker compose up -d --wait centrifugo` (port 8400) and start the server
and the worker with `KABINET_REALTIME=centrifugo`. The built-in server hides the environment from `$_SERVER`, so
it needs `-d variables_order=EGPCS` for Dotenv to keep that value:

```sh
KABINET_REALTIME=centrifugo PHP_CLI_SERVER_WORKERS=4 php -d variables_order=EGPCS -S 127.0.0.1:8320 -t public public/index.php
KABINET_REALTIME=centrifugo php bin/console messenger:consume async --sleep=0.2
```
