# Plugins and audit

## Introduction

A plugin adds to the panel without changing it: a change log, webhooks, a search index. It uses three public
hooks on `Kabinet\Panel` — an event for every record change, routes under a record, and extra keys in a
resource's schema. The audit plugin, `kabinet/audit`, is built on these hooks alone and is a good example.

## The record-changed event

To react to every change the panel makes, listen for `Kabinet\RecordChanged` with `Panel::listen()`. It
fires once per record for a create, an update, a delete, a restore, or an action that changed the record.

```php
use Kabinet\Change;
use Kabinet\RecordChanged;

$panel->listen(function (RecordChanged $change) use ($logger) {
    if ($change->resource === ProductResource::NAME && $change->type === Change::Updated) {
        $logger->info("{$change->user->name} changed product {$change->key}", [
            'before' => $change->before,
            'after' => $change->after,
        ]);
    }
});
```

| Property | Holds |
| --- | --- |
| `resource` | the resource's name, such as `products` |
| `key` | the record's key, as a string |
| `type` | `Change::Created`, `Updated`, `Deleted`, `Restored` or `Action` |
| `before`, `after` | every form field's value, as the API shows it; `null` where there is no record |
| `user` | who made the change |
| `action` | the action's name, for a change made by an action |

An action that deletes or restores its record is reported as `Deleted` or `Restored`, with `action` set. An
update or action that changed none of the form's fields fires nothing.

::: tip
Listeners run inside the change's database transaction: Symfony's event dispatcher calls them synchronously.
What they write commits with the change, and an exception in a listener rolls the change back.
:::

::: warning
`before` and `after` hold every field, including those the user may not see. Filter them by the reader's
access before showing them, as the audit plugin does.
:::

## Hooks

To serve a plugin's own API under a record, add a record route with `Panel::recordRoute()`. It answers
`GET /kabinet/resources/{resource}/records/{id}/{name}` with the panel's own middleware: signed-in users only,
JSON out. The handler gets the core's request and the route's resource name and record key, and returns a
`Kabinet\Http\Response`. It is plain PHP, so the same plugin runs on every PHP adapter.

```php
use Kabinet\Http\{HttpError, Request, Response};

$panel->recordRoute('history', function (Request $request, string $resource, string $id) use ($panel, $history) {
    $panel->get($resource, $request->user)->find($request->user, $id) ?? throw new HttpError(404);

    return Response::json(['data' => $history->of($resource, $id)]);
});
```

`$panel->get()` returns the resource only if the user may open it, and `find()` reads the record through the
voter's `scope`. Use both, so your route follows the same access rules as the panel's own. The panel's own
record routes (`view`, `restore`, …) win over a plugin's of the same name.

To tell the frontend that a resource has the plugin, add a key to its schema with `Panel::extendSchema()`:

```php
$panel->extendSchema(fn (Resource $resource, $user) => $resource::NAME === 'products' ? ['history' => true] : []);
```

## Audit plugin

The audit plugin records who changed what and when, and shows it on the record's page as History. Enable it
where you build the panel, with the resources to audit and how many events to keep per record:

```php
use Kabinet\Audit\Audit;
use Kabinet\Audit\Store;

public function __construct(private readonly Store $auditStore) {}

public function create(): Panel
{
    $panel = (new Panel)->resource(ProductResource::class);
    Audit::enable($panel, $this->auditStore, [ProductResource::NAME => 20]);

    return $panel->validate();
}
```

The plugin depends on `kabinet/core` only; where its events live is the adapter's. With `kabinet/audit`
installed, `kabinet/symfony` registers `Kabinet\Audit\Store` as `kabinet/doctrine`'s store and maps the
`AuditEvent` entity (`kabinet_audit_events`); generate and run a migration for it
(`doctrine:migrations:diff`, `doctrine:migrations:migrate`). Only the listed resources
are audited, and a record keeps its newest 20 events here; older ones are deleted in the same transaction.

Each event stores the change type, the action's name if any, the user, the time, and the fields that
changed as `{ from, to }`. A create stores its filled fields; a delete or restore stores none.

The events are served newest first:

```http
GET /kabinet/resources/products/records/42/audit
```

```json
{
    "data": [
        {
            "id": "17",
            "type": "action",
            "action": "restock",
            "user": { "id": "3", "name": "Ann" },
            "at": "2026-12-03T10:15:30Z",
            "changes": { "quantity": { "from": 0, "to": 12 } }
        }
    ]
}
```

The route follows the resource's rules: the user must be able to see the record (one in the trash too), and
the changes are cut to the form fields that user may see. An update left with no visible change is left out.
A resource that isn't audited answers `404`.
