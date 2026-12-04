# Resources

## Introduction

A resource puts a Doctrine entity into the panel. It says how records are listed (the table), edited (the
form) and viewed (the infolist), and what can be done to them (actions). You write one resource class per
entity you want to manage. See [concepts](/guide/concepts#resources) for the ideas behind each part.

The panel speaks in columns (`team_id`, `category_id`); the bundle maps them to your entity's properties
(`teamId`) and to-one associations (`category`) through Doctrine's metadata.

## Declaring a resource

To add an entity to the panel, extend `Kabinet\Resource`, set its constants and return a form and a table.

```php
use App\Entity\Supplier;
use Kabinet\Form\{Form, TextInput, Toggle};
use Kabinet\Resource;
use Kabinet\Table\{BooleanColumn, Table, TextColumn};

class SupplierResource extends Resource
{
    public const MODEL = Supplier::class;
    public const NAME = 'suppliers';        // used in URLs: /kabinet/resources/suppliers/…
    public const LABEL = 'Suppliers';       // the menu entry
    public const FORM_MODE = 'modal';       // page (default), modal or drawer
    public const SEARCH_TITLE = 'name';     // a table column: adds the resource to global search

    public function form(): Form
    {
        return Form::make([
            TextInput::make('name')->label('Name')->required()->maxLength(255),
            Toggle::make('active')->label('Active'),
        ]);
    }

    public function table(): Table
    {
        return Table::make()->columns([
            TextColumn::make('name')->label('Name')->sortable()->searchable(),
            BooleanColumn::make('active')->label('Active'),
        ]);
    }
}
```

Then register it with `->resource(SupplierResource::class)` on the panel (see [Setup](./#setup)).

Some columns must come from the signed-in user, never from the request — a tenant or an author. Return them
from `presets()`:

```php
public function presets(): array
{
    return ['team_id' => fn ($user) => $user->teamId];
}
```

Everything else is optional:

| Method | What it returns |
| --- | --- |
| `infolist()` | the view page's entries; without it a record opens in its form |
| `actions()` | the resource's [actions](./actions) |
| `metrics()` | numbers for [dashboard blocks](./pages#metrics) |
| `bulkDeletes()`, `exports()`, `imports()` | who may use the built-in bulk delete, export and import |
| `pages()` | the resource's own screens, as [block trees](./pages) |

A property the panel must never send out, such as a cost price or a password, gets the `#[Hidden]` attribute:

```php
use Kabinet\Doctrine\Hidden;

/** Internal: never sent, not in the form. */
#[ORM\Column(type: 'bigint', options: ['default' => 0]), Hidden]
public int $cost = 0;
```

::: tip
An entity with a nullable `deletedAt` property (the `deleted_at` column) gets a trash for free: delete,
restore and delete permanently.
:::

## Form

The form decides which columns a user can edit. Each rule you add, such as `required()` or `min(0)`, is sent
to the frontend and also validated on the server, by the core: Symfony's Validator isn't involved.

```php
use Kabinet\Form\{Form, ImageUpload, NumberInput, Select, TextInput};

public function form(): Form
{
    return Form::make([
        TextInput::make('sku')->label('SKU')->required()->maxLength(32)->unique(),
        TextInput::make('name')->label('Name')->required()->maxLength(255),
        NumberInput::make('price')->label('Price')->required()->min(0)->default(0),
        Select::make('status')->options(ProductStatus::class)->label('Status')->required(),
        ImageUpload::make('photo')->label('Photo')->maxSize(1048576),
    ]);
}
```

Fields: `TextInput`, `NumberInput`, `Toggle`, `Select`, `RelationshipSelect`, `MarkdownEditor`, `FileUpload`,
`ImageUpload`, `Repeater`. `options()` takes a backed enum class or a list. A failed rule is a `422` with the message
under the field's name.

To show a field only for some values of another, give it a condition the browser can check, and the options
that fit each value:

```php
Select::make('status_reason')->label('Reason')->required()->dependsOn(['status'])
    ->visibleWhen(['op' => 'in', 'args' => [['field' => 'status'], ['value' => ['draft', 'archived']]]])
    ->options([
        ['value' => 'pending_review', 'label' => 'Pending review', 'depends' => ['status' => ['draft']]],
        ['value' => 'discontinued', 'label' => 'Discontinued', 'depends' => ['status' => ['archived']]],
    ]),
```

When only the server can tell a field's state, because it needs the database, use `sync()`. The frontend
asks again whenever a listed field changes; the rule may return `required`, `readonly` and `value`. Saving
applies the same rule.

```php
Toggle::make('active')->label('Active')
    ->sync(['supplier_id'], fn (array $values, User $user) => self::heldBySupplier($values, $user)
        ? ['readonly' => true, 'value' => false]
        : []),
```

A rule that reads other records goes through the panel's ports, so it sees only what the user may see:

```php
use Kabinet\{Backend, Key, Scope};

private static function heldBySupplier(array $values, User $user): bool
{
    $supplier = Key::find(Scope::of($user, Backend::queries()->query(Supplier::class)), $values['supplier_id'] ?? null);

    return $supplier !== null && ! $supplier->active;
}
```

### Repeater

A list of rows kept in one JSON column, each row edited by the repeater's own fields:

```php
Repeater::make('contacts')->label('Contacts')->fields([
    TextInput::make('name')->label('Name')->required()->maxLength(100),
    TextInput::make('phone')->label('Phone'),
    Toggle::make('primary')->label('Primary'),
])->maxItems(5),
```

The column is a nullable `json` one: `#[ORM\Column(type: 'json', nullable: true)] public ?array $contacts`. The client gets a list, `[]` for a NULL column, and every row has each
field's key, in order; a save keeps only those keys and stores `null` as no rows. `minItems()` and `maxItems()`
bound the count. The list is checked first, then each row by its fields, as a create would check them: an error
is keyed `contacts.1.name`. A row field is a `TextInput`, `MarkdownEditor`, `NumberInput`, `Select` or `Toggle`
with no `visible`, `readonly`, `unique`, `sync`, `default`, `dependsOn` or `visibleWhen`: anything else throws
when the panel boots.

### Your own component

A field can be rendered by a component of your frontend instead of the built-in one. Name it
`vendor/Component`, so it never clashes with a built-in, and pass the props it needs:

```php
NumberInput::make('quantity')->label('Quantity')->required()->min(0)
    ->component('acme/Stepper', ['step' => 5]),
```

The component gets its props next to the field's own (`label`, `required`, `min`); where both name the same
prop, the field's wins. The server still checks the value as this field: the component changes how the field
looks, not what it accepts. It throws on another name, and on a file field, whose uploads the client finds by the
built-in component. The component starts from the field's `default`, or empty; register it on the
frontend (see Frontend → Your own components).

A table column and a view entry take `component` the same way, with the same props rule:

```php
NumberColumn::make('price')->label('Price')->sortable()->summarize(Summary::Sum)
    ->component('acme/Money', ['currency' => 'EUR']),
NumberEntry::make('price')->label('Price')->component('acme/Money', ['currency' => 'EUR']),
```

The column still sorts, searches, filters and sums as the column it was built as, and the record's value is
sent unchanged: the component only shows it. `FileEntry` and `ImageEntry` throw, as file fields do.

## Table

The table is the resource's list. Mark the columns users may sort and search by; anything else is refused.

```php
use Kabinet\Table\{BadgeColumn, NumberColumn, Summary, Table, TextColumn};

public function table(): Table
{
    return Table::make()
        ->columns([
            TextColumn::make('sku')->label('SKU')->sortable()->searchable()->width('8rem'),
            TextColumn::make('name')->label('Name')->sortable()->searchable(),
            NumberColumn::make('price')->label('Price')->sortable()
                ->summarize(Summary::Sum)->summarize(Summary::Avg),
            BadgeColumn::make('status')->options(ProductStatus::class)->label('Status')->filter('status'),
        ])
        ->perPageOptions([10, 25, 50, 100])
        ->refresh(60); // reload the visible page every 60 seconds
}
```

Columns: `TextColumn`, `NumberColumn`, `BadgeColumn`, `BooleanColumn`. `filter('status')` puts that filter
in the column's header instead of the filter bar.

### Display

`display` gives the server's text for a value, shown instead of it. The row keeps the value itself, so
sorting, summaries, filters, search and export still use it. The closure gets the value and the record;
returning `null` means no text for that one. It works on every column and view entry, custom components
included, except `FileEntry` and `ImageEntry`, which throw.

```php
NumberColumn::make('quantity')->label('Quantity')
    ->display(fn (int $quantity) => $quantity === 0 ? 'Out of stock' : "{$quantity} in stock"),
```

The texts travel as the record's `display` in list rows and on the view page only. A column hidden from the user takes
its text with it.

### Computed columns

A computed column has no database column: its value is worked out per record and sent like any other.

```php
BooleanColumn::make('on_sale')->label('On sale')
    ->computed(fn (Product $product) => $product->status === ProductStatus::Published && $product->active),
```

Entries take `computed` too; a computed entry needs a computed column of the same key, which decides who
sees it. Computed values appear in list rows and on the view page only, not in the form's record.

A computed column has nothing to query, so the app sorts and filters by it with its own query. Pass
`sortable` a closure that gets the query and the direction, `asc` or `desc`. A filter keyed like the
column takes `query`, a closure that gets the query and the value as the filter parsed it:

```php
BooleanColumn::make('on_sale')->label('On sale')->filter('on_sale')
    ->computed(fn (Product $product) => $product->status === ProductStatus::Published && $product->active)
    ->sortable(fn (QueryBuilder $query, string $direction) => $query->addOrderBy(
        "CASE WHEN r.status = 'published' AND r.active = true THEN 1 ELSE 0 END", $direction
    )),

BooleanFilter::make('on_sale')->label('On sale')
    ->query(fn (QueryBuilder $query, bool $onSale) => $query->andWhere(
        $onSale ? "r.status = 'published' AND r.active = true" : "r.status <> 'published' OR r.active = false"
    )),
```

The list's query names the record `r`.

Plain `sortable()`, `searchable()`, summaries or a filter without `query` on a computed column fail the
panel's boot. Any column may use a sort closure, and any filter may use `query`.

## Filters and search

Filters let users narrow the list. Add them to the table; only declared filters are accepted.

```php
use Kabinet\Table\{BooleanFilter, RangeFilter, SelectFilter, TrashedFilter};

->filters([
    SelectFilter::make('status')->options(ProductStatus::class)->label('Status'),
    BooleanFilter::make('active')->label('Active'),
    RangeFilter::make('price')->label('Price'),
    SelectFilter::make('category_id')->relationship('category', 'name')->label('Category'),
    SelectFilter::make('supplier_id')->relationship('supplier', 'name')->label('Supplier')
        ->dependsOn(['category_id']),     // options narrowed by the chosen category
    TrashedFilter::make(),                // show deleted records too, or only them
])
```

A filter's `query(fn ($query, $value) => …)` replaces its own `where key …`. The value arrives already
parsed and checked: a bool, an option, or a range `['min' => ?int, 'max' => ?int]`. Keep the value as a
bound parameter. The core runs the closure in a parenthesised group of its own, so an `OR` in it
can't widen the user's scope.

The search box looks in every `searchable()` column, relation columns such as `category.name` included.
Global search uses the same search and shows `SEARCH_TITLE` and `SEARCH_SUBTITLE` for up to five records
per resource.

## Access

Access comes from Symfony's security voters. The panel asks them before anything else and hides what the
user may not do: the menu entry, buttons, records. The abilities are the attributes it votes on, with the
entity's class or one of its records as the subject:

| Attribute | Checked for |
| --- | --- |
| `viewAny` | the menu entry and every request to the resource |
| `view`, `update`, `delete` | one record |
| `create` | new records and imports |
| `restore`, `forceDelete` | a record in the trash |

A voter that implements `Kabinet\Symfony\Scoped` also turns `view` into a query condition with `scope()`, so
lists, filters and totals only ever see the user's records. The panel's queries name the entity `r`. The demo
writes its voters as policies — one method per attribute, on a small base class `PolicyVoter` (in
`php/symfony-demo/src/Security`) — but any voter works:

```php
use Doctrine\ORM\QueryBuilder;

class ProductVoter extends PolicyVoter
{
    public static function model(): string
    {
        return Product::class;
    }

    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, Product $product): bool
    {
        return $user->teamId === $product->teamId;
    }

    /** A string denies, and the user sees it as the reason. */
    public function delete(User $user, Product $product): bool|string
    {
        return match (true) {
            $user->teamId !== $product->teamId || $user->role !== Role::Editor => "You can't delete this product.",
            $product->quantity > 0 => "Products in stock can't be deleted.",
            default => true,
        };
    }

    public function scope(object $user, QueryBuilder $query): QueryBuilder
    {
        return $query->andWhere('r.teamId = :team')->setParameter('team', $user->teamId);
    }
}
```

A voter's reason for a denial (`Vote::addReason`) is the message of the `403`.

::: warning
An entity without a `Scoped` voter can't be listed: the panel refuses rather than show every row.
`scope` must select exactly the records `view` allows.
:::

To hide a field from some users, or let them see it without changing it, pass a check to `visible()` or
`readonly()`:

```php
NumberInput::make('quantity')->visible(fn (User $user) => $user->role !== Role::Viewer),
NumberInput::make('price')->readonly(fn (User $user) => $user->role !== Role::Editor),
```

A hidden field is gone for that user: not in the schema, the rows, the totals, the sorts or the input.
Input for a read-only field is ignored. Columns and filters take `visible()` too.

::: tip
Hide the matching column and filter as well. A range filter over a hidden column would let a user guess
its values.
:::

## Relationships

Relationships use the entity's Doctrine associations. To let users pick a related record, use a
`RelationshipSelect` with the association's name and the column to show:

```php
use Kabinet\Form\RelationshipSelect;

RelationshipSelect::make('category_id')->relationship('category', 'name')->label('Category')->required(),
RelationshipSelect::make('supplier_id')->relationship('supplier', 'name')->dependsOn(['category_id']),
```

The options are searched on the server and read through the related entity's voter `scope`, so users only
see records they may view. To show the related name in the table or the infolist, use a dot path:
`TextColumn::make('category.name')`.

To manage a category's products on the category's own page, add a products table narrowed to that category.
`recordFilter` names a filter of the products table that receives the category's key:

```php
public function pages(): array
{
    return [...parent::pages(), 'edit' => [
        Block::form(self::NAME),
        Block::tabs([Block::tab('Products', [Block::table(ProductResource::NAME, recordFilter: 'category_id')])]),
    ]];
}
```

For two tables side by side, where picking a row in one filters the other, see [Pages](./pages).
