# Actions

## Introduction

An action is a command a user runs from the panel: restock a product, deactivate a few suppliers, reprice
everything in a list. You write only what happens to one record. The panel finds the record through the
voter's scope, checks access, validates the action's form and runs your code in a database transaction. See
[concepts](/guide/concepts#actions) for the rules every backend follows.

The transaction flushes Doctrine's unit of work before it commits, so a handler only changes the entity:
there is no `save()` to call for a record the panel loaded.

## Record and bulk actions

To add a button to a record, return an `Action::record` from the resource's `actions()`. The handler gets
the user, the record and the form's values.

```php
use Kabinet\Action;

public function actions(): array
{
    return [
        Action::record('restock', function ($user, Product $product, array $values) {
            // No lost update under concurrent restocks: the core holds the row (`FOR UPDATE`) until the commit.
            $product->quantity += $values['amount'];
        }),
    ];
}
```

To run the same code on every selected row, use `Action::bulk`. Each record is checked and run on its own,
in its own transaction; one that fails doesn't stop the others.

```php
Action::bulk('deactivate', function ($user, Product $product) {
    // Written when the action's transaction commits, as every change of a loaded entity.
    $product->active = false;
})->confirm('Deactivate the selected products?'),
```

The answer counts the outcome: `{ total, succeeded, failed, failures }`. A user can also run a bulk action
on every record the list matches, across all pages.

For work on the list as a whole, use `Action::standalone`. Its handler gets a Doctrine `QueryBuilder` of the
records the user may see, narrowed by the list's filters; the entity's alias is `r`:

```php
use Doctrine\ORM\QueryBuilder;

Action::standalone('restock_empty', function ($user, QueryBuilder $products, array $values) {
    $empty = $products->andWhere('r.quantity = 0')->getQuery()->getResult();
    foreach ($empty as $product) {
        $product->quantity = $values['amount'];
    }
    $count = count($empty);

    return Effect::message("Restocked {$count} ".($count === 1 ? 'product' : 'products').'.');
}),
```

The options read the same on every kind:

| Method | What it does |
| --- | --- |
| `label('Duplicate')` | the button's text; the name, capitalized, by default |
| `confirm('Sure?')` | asks before running |
| `group('More')` | shows the action in a dropdown with others of the group |
| `destructive()` | shows it red |
| `authorize(fn (User $user) => …)` | who may run it at all; others don't see it |
| `ability('view')` | the voter attribute checked per record; `update` by default |

To refuse one record with a message the user sees, throw one of Symfony's HTTP exceptions with a 4xx status
in the handler:

```php
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

Action::record('discard', function ($user, Product $product) {
    $product->status === ProductStatus::Draft || throw new AccessDeniedHttpException('Only drafts can be discarded.');
    $product->deletedAt = new DateTimeImmutable('@'.time());
})->destructive()->confirm('Discard this draft?'),
```

::: tip
`bulkDeletes()`, `exports()` and `imports()` on the resource add the built-in delete, export (CSV / XLSX)
and import actions. Each returns who may use it, or `null` for none.
:::

## Action forms

When an action needs input, add fields with `field()`. They are the same fields as in the resource form,
with the same rules and the same per-user `visible()` and `readonly()`.

```php
Action::record('restock', function ($user, Product $product, array $values) {
    $product->quantity += $values['amount'];
    if (isset($values['price'])) {
        $product->price = $values['price'];
    }
})
    ->field(NumberInput::make('amount')->label('Amount')->required()->min(1))
    ->field(NumberInput::make('price')->label('New price')->min(0)
        ->readonly(fn (User $user) => $user->role !== Role::Editor)),
```

The values are validated before anything runs; a bad one is a `422` for that field.

## Queued actions

A bulk action over many records can take longer than a request. Mark it `queued()`: the request only
validates, answers `202` with a run id, and a Messenger worker does the work.

```php
Action::bulk('reprice', function ($user, Product $product, array $values) {
    $product->price = intdiv($product->price * (100 + $values['percent']), 100);
})
    ->label('Change prices')
    ->queued()
    ->field(NumberInput::make('percent')->label('Percent')->required()->min(-90)),
```

The handler is the same as a normal bulk action's. Each record is one Messenger message
(`Kabinet\Symfony\Run\RunRecord`). The frontend polls `GET /kabinet/runs/{run}` for progress and gets a
notification when the run finishes.

You need a running worker on the transport the bundle's messages are routed to (see [Setup](./#setup)):

```sh
php bin/console messenger:consume async
```

::: tip
Each record is changed exactly once, even if a worker dies mid-run: the change and its outcome commit
together, and a message delivered again skips records that are already done. With the Doctrine transport,
set `redeliver_timeout` so a dead worker's messages come back soon.
:::

A standalone action can be queued too. Its handler then also gets the `Kabinet\Run` and returns a
`Kabinet\BulkResult`; the built-in export works this way and leaves its file on the run.

::: warning
Record actions can't be queued; `queued()` on one throws a `LogicException`.
:::

## Effects

An action can tell the UI what to do next by returning a `Kabinet\Effect`. Without one, the UI just shows
the updated record or list.

A new record is saved through the panel's ports, so it goes through the same transaction:

```php
use Kabinet\Backend;

Action::record('replicate', function ($user, Product $product, array $values) {
    $copy = clone $product;            // the entity's __clone() drops the key and the files
    $copy->sku = $values['sku'];
    $copy->quantity = 0;
    Backend::records()->save($copy);

    return Effect::open(ProductResource::NAME, $copy);
})->field(TextInput::make('sku')->label('SKU')->required()->maxLength(32)->unique(Product::class)),
```

| Effect | What the UI does |
| --- | --- |
| `Effect::message('Done.')` | shows the message |
| `Effect::open('products', $record)` | opens that record |
| `Effect::download('label.txt', $contents)` | the browser saves the file |
| `Effect::modal('Stock', 'KeyValue', ['items' => …])` | shows a frontend component in a dialog |
| `Effect::event('prices.announced', [...])` | passes an event to your custom components |

A record action answers with the record's envelope (`{ id, values, can, version }`) and its effect
under `effect`; a standalone one answers `{ effect }`. If the handler deleted its record, the answer is a `deleted` effect and the UI leaves the page.

::: tip
A download only reads the record, so give it `->ability('view')`: everyone who may see the product may
download its label.
:::
