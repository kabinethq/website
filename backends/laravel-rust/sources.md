# Data sources

## Introduction

A [resource](./resources) is a model's: its records come from a query. A resource without a model is a
`CustomResource`: it returns its own **source** from `source()`, which reads and writes its records any way it
likes: one grouped SQL query, an API, a list in memory. Register it with `Panel::custom_resource::<R>()` (or
`Menu::custom_resource` in a custom menu).

A source does only what it implements. Four narrow traits in `kabinet::source` say what that is:

| Trait | Methods | What the resource can then do |
| --- | --- | --- |
| `Lists` | `list(&self, &Query, &User) -> Page<Record>` | show a table (required) |
| `Finds<U, R>` | `find_many`, `key` (`find` comes with them) | give rows keys: open a record, its view page |
| `Writes<U, R>` | `create(values, user) -> R`, `update(record, values, user)` | create and edit through the form |
| `Deletes<U, R>` | `delete(record, user)` | delete |

`Lists` names the others: its `finds()`, `writes()` and `deletes()` return `Some(self)` for what the source
implements and `None` by default. What a source doesn't implement, the server refuses and the schema doesn't
offer: without `Finds` a record's routes answer 404, without `Writes` a create or an update answers 405,
without `Deletes` a delete answers 405, and `can` says `false` for each. A source that writes or deletes must
find its records too: the panel fails at boot otherwise.

A record is any `Serialize` struct: its fields, serialized, are the columns' values.

## A report without keys

A report grouped in SQL has rows but no records: nothing to open or change. `ArraySource::of` takes a closure
that returns every row for the filters, and does the rest in memory: search over the `searchable()` columns,
sort, the page, the summaries.

```rust
use kabinet::CustomResource;
use kabinet::source::{ArraySource, Query};
use kabinet::table::{BadgeColumn, NumberColumn, SelectFilter, Summary, Table};
use laravel::db::{self, col};

#[derive(Serialize, db::FromRow)]
pub struct CountrySales {
    pub country: Country,
    pub status: OrderStatus,
    pub orders: i64,
}

pub struct SalesByCountryResource;

impl CustomResource for SalesByCountryResource {
    const NAME: &'static str = "sales-by-country";
    const LABEL: &'static str = "Sales by country";
    const GROUP: &'static [&'static str] = &["Sales"];

    type Source = ArraySource<User, CountrySales>;

    fn source() -> Self::Source {
        ArraySource::of(async |query: Query, user: User| {
            db::table("orders")
                .join("customers", col("customers.id").eq(col("orders.customer_id")))
                .filter(col("orders.team_id").eq(user.team_id))
                .when_some(query.filter_as::<OrderStatus>("status"), |orders, status| orders.filter(col("orders.status").eq(status)))
                .group_by([col("customers.country"), col("orders.status")])
                .select((
                    col("customers.country").alias("country"),
                    col("orders.status").alias("status"),
                    col("*").count().alias("orders"),
                ))
                .get()
                .await
        })
    }

    fn table() -> Table<CountrySales, User> {
        Table::new()
            .column(BadgeColumn::key::<Country>("country").label("Country").sortable())
            .column(BadgeColumn::key::<OrderStatus>("status").label("Status").sortable())
            .column(NumberColumn::key("orders").label("Orders").sortable().summarize(Summary::Sum))
            .filter(SelectFilter::key::<OrderStatus>("status").label("Status"))
            .paginated(false)
    }

    async fn can_view_any(user: &User) -> laravel::Result<bool> {
        user.can(ReportPolicy::view_any, ()).await
    }
}
```

Without `Finds` the table has no keys (`keyed: false` in its schema): rows come without `id`, `version` and
`can`, and the frontend shows no checkboxes, no row actions and doesn't open them. Such a resource has no
global search either.

`fn export() -> bool { true }` gives a report the queued `export` (CSV or Excel) of its table as it shows, for
whoever may view it: the columns' labels, their text (a badge's option label) and the summaries last, for the
list's filters, search and order. A filter the report can't do without starts on its own value with
`.default(OrderStatus::Paid).required()` ([Filters](./resources#filters-and-search)).

`ArraySource` is for a few hundred rows. A longer list pages in its own query: implement `Lists` and return
`Page::new(records).total(total)`. `source::in_memory(rows, &query)` is what `ArraySource` does with its rows,
for a source of your own that has them all at hand.

## Columns and filters by key

A custom table names its columns and filters by key, not by a model's field: `TextColumn::key("customer")`,
`NumberColumn::key("orders")`, `BadgeColumn::key::<OrderStatus>("status")`, `DateColumn::key("due")` (`.time()` for a
moment); `SelectFilter::key::<OrderStatus>`, `BooleanFilter::key`, `RangeFilter::key::<T>`. The infolist the same:
`TextEntry::key`, `DateEntry::key`, `BadgeEntry::key::<T>`.
Key columns and filters are a custom source's: on a model's table they fail the boot, and a model's own columns
and filters (a query, a relationship, `computed`) don't fit a custom table: its record isn't a `Model`.

## The list query

`list` gets a `source::Query` that the table has already checked: a sort by a column that isn't `sortable()`,
an unknown filter or a bad filter value answers 422 before the source runs.

| Field | Value |
| --- | --- |
| `page` | the page, from 1 |
| `per_page` | the page size; `None` when the table isn't paged: every row |
| `sort` | `price` or `-price`, or `None`; `sort_key()` and `descending()` split it |
| `search` | the search text, or `None` |
| `filter` | each used filter's value, parsed: a `BooleanFilter` gives a bool, a `SelectFilter` the option, a `RangeFilter` `{"min": …, "max": …}`; `filter_as::<T>(key)` reads one as `T` |
| `searchable` | the keys of the `searchable()` columns |
| `summaries` | the summaries the table shows, by column key |

`Page::new(records)` takes the records; `.total(n)` the total (without it, the count of the records given) and
`.summaries(…)` the summaries keyed by column and summary (`{"orders": {"sum": 16}}`).

Filters on a custom table are only the UI and the value check: the source applies them in its own query.

## Records with a computed key

`Finds` gives rows keys. A key is any string; one made of several values is `source::compose([...])`, and
`source::parts(key)` gives the values back. Each part is URL-encoded, so a part may hold a `:`.

```rust
use kabinet::panel::BoxFuture;
use kabinet::source::{self, Finds, Lists, Page, Query};

pub struct OrderBuckets;

impl Lists for OrderBuckets {
    type User = User;
    type Record = OrderBucket;

    async fn list(&self, query: &Query, user: &User) -> laravel::Result<Page<OrderBucket>> { /* … */ }

    fn finds(&self) -> Option<&dyn Finds<User, OrderBucket>> {
        Some(self)
    }
}

impl Finds<User, OrderBucket> for OrderBuckets {
    /// The records of the keys the user may see; `find` is one key of these.
    fn find_many<'a>(&'a self, keys: &'a [String], user: &'a User) -> BoxFuture<'a, Vec<OrderBucket>> { /* … */ }

    fn key(&self, bucket: &OrderBucket) -> String {
        source::compose([bucket.customer_id.to_string(), options::wire(&bucket.status)])
    }
}
```

`find_many` leaves out a key the user may not see, the same as one that doesn't exist: both are 404. A
record's version, for the form's conflict check, is worked out from its serialized values. With an
`infolist()` the row opens on its view page.

## Writing

`Writes::create` gets the form's checked values and returns the new record; `update` changes the record `find`
gave. The form (`form()`, a `SourceForm` of fields by key such as `TextInput::named::<String>("text")`) is
checked first, as for a model. The create, update or delete runs in a database transaction, and the change
event (audit, realtime) goes out with it.

A field may follow sync rules, as on a model's form: `SourceForm::new().synced(field, &["title"], rule)`. The
rule gets the user and the form's values (the record's under the input; the defaults for a new one) and
returns the field's `FieldState`. `…/form/sync` answers the states, and a save applies them first: a field
the rule makes read-only takes the rule's value, not the input. A source that doesn't write answers
`…/form/sync` with 405.

A file field needs a model to keep the file on: a `FileInput` on a custom form fails the boot, so a custom
resource has no uploads.

`can_create` says who may create; `can(user, ability)`, asked with `Ability::Update` or `Ability::Delete`, who may change and delete.
Both are `false` by default.

## Relations between resources

A column, an entry or a select can name another resource's records by key with `to(resource, title)`. Any
resource whose records have keys can be the target: a model's, or a custom one whose source implements
`Finds`.

```rust
TextColumn::key("warehouse").to("warehouses", "name")
TextEntry::key("warehouse").to("warehouses", "name")
RelationshipSelect::to("warehouse", "warehouses", "name").label("Warehouse").required()
```

The column and the entry hold the key and show the target's `title` column, as the user sees it there: the
whole page's keys go to one `find_many` (a model target reads them by its scope, one query per key). A key
the user can't see there shows as null. The select's options are the target's own list and search; a save
takes only a key the target finds for the user, otherwise it answers 422 on the field.

The target must be registered, have keys and have the `title` column; otherwise the panel fails at boot. A
`to` column can't be sorted, searched or summarized yet: that fails the boot too. `to` is a custom
resource's: a model's column or entry shows a related record through its relationship.

## Metrics

A metric reads a model's query, so a custom resource's metric answers by itself: `SourceMetric::new`
takes its component and a closure that gets the list's checked filters and search (a `Query`), the user and
the range's days (`None` without ranges), and returns the data as the component shows it.

```rust
use kabinet::SourceMetric;
use kabinet::metric::Component;

let shipped = SourceMetric::<ShipmentResource>::new(Component::ValueMetric, "shipped", "Shipped", async |query, user, days| {
    let page = Shipments.list(&query, &user).await?;
    Ok(json!({ "value": page.records.len(), "previous": days }))
})
.ranges(&[7, 30]);

Panel::new().custom_resource::<ShipmentResource>().metric(shipped)
```

As a model's metric, it shows only to whoever may view its resource; an unknown range, filter or a bad
filter value answers 422. A trend needs ranges.

## Access

A model's records go to the model's policy. A custom resource has no model: `can_view_any`, `can_create` and
`can` are asked with no record, so they usually ask a policy of the resource's own:

```rust
pub struct ReportPolicy;

#[policy]
impl ReportPolicy {
    pub fn view_any(_: &User) -> bool {
        true
    }
}
```

Which records a user sees is the source's own check: it gets the user in every call.

## Without pages

`.paginated(false)` makes a table send every row at once, and the frontend hides the pager. It works on any
table, a model's too. The list's `meta` is one page of all the rows. Over 1000 rows (`source::LIMIT`) the list
isn't cut: it answers 422, keyed `list`. Narrow it with filters, or page it.

## What a custom resource doesn't have

- Actions other than the built-in `export`, presets, soft deletes and restore, import: `CustomResource` has no
  place for them.
- File fields and uploads.
- Search and sort by a `to` column.
