# Data sources

## Introduction

A `kabinet.Resource[M, U]` reads and writes a model: nothing on this page is needed for it. A resource
without a model is a `kabinet.SourceResource[R, U]`: its rows are a struct `R` (columns, fields and entries are
its `json` names) and they come from a `Source` of your own: one grouped SQL query, an API, a list in memory.

A source does only what it implements. Four narrow interfaces say what that is:

| Interface | Methods | What the resource can then do |
| --- | --- | --- |
| `Lists[R]` | `List(ctx, ListQuery) (Rows[R], error)` | show a table (required) |
| `Finds[R]` | `FindMany(ctx, keys []string) ([]R, error)`, `Key(R) string` | give rows keys: open a record, its view page, pick it in a field |
| `Writes[R]` | `Create(ctx, values map[string]any) (R, error)`, `Update(ctx, record R, values map[string]any) error` | create and edit through the form |
| `Deletes[R]` | `Delete(ctx, record R) error` | delete |

`Source` is a `Lists[R]`; the core asks it for the others. What it doesn't implement, the server refuses and
the schema doesn't offer: without `Finds` a record's routes answer 404, without `Writes` a create or an update
answers 405, without `Deletes` a delete answers 405, and `can` says `false` for each. A source that writes or
deletes must find its records too: `kabinet.New` panics otherwise.

The user isn't a parameter: take them from the context (`models.CurrentUser(ctx)`), as anywhere in the app.

## A report without keys

A report grouped in SQL has rows but no records: nothing to open or change. `kabinet.ArraySource[R]` is a
func that returns every row for the filters; it does the rest in memory: search over the searchable
columns, sort, the page, the summaries.

```go
type CountrySales struct {
	Country string `json:"country"`
	Status  string `json:"status"`
	Orders  int64  `json:"orders"`
}

func SalesByCountry() *kabinet.SourceResource[CountrySales, models.User] {
	return &kabinet.SourceResource[CountrySales, models.User]{
		Name:  "sales-by-country",
		Label: "Sales by country",
		Group: []string{"Sales"},
		Table: kabinet.Table{
			Columns: []*kabinet.Column{
				kabinet.TextColumn("country").Label("Country").Sortable(),
				kabinet.BadgeColumn[models.OrderStatus]("status").Label("Status").Sortable(),
				kabinet.NumberColumn("orders").Label("Orders").Sortable().Summarize(kabinet.Sum),
			},
			Filters: []*kabinet.Filter{kabinet.SelectFilter[models.OrderStatus]("status").Label("Status")},
			Unpaged: true,
		},
		Source:     kabinet.ArraySource[CountrySales](countrySales),
		CanViewAny: models.CanViewReports,
	}
}

func countrySales(ctx context.Context, query kabinet.ListQuery) ([]CountrySales, error) {
	status, filtered := query.Filter["status"].(string)
	return db.Table("orders").
		Join("customers", "customers.id", "=", "orders.customer_id").
		WhereEq("orders.team_id", models.CurrentUser(ctx).TeamID).
		When(filtered, func(orders *db.Query) *db.Query { return orders.WhereEq("orders.status", status) }).
		GroupBy("customers.country", "orders.status").
		Select("customers.country", "orders.status").
		SelectRaw("count(*) as orders").
		Get[CountrySales](ctx)
}
```

Without `Finds` the table has no keys (`keyed: false` in its schema): a row is `{values, display?}`, without
`id`, `version` and `can`, and the frontend shows no checkboxes, no row actions and doesn't open it. Such a
resource has no global search either.

`Export: true` gives a report the queued `export` (CSV or Excel) of its table as it shows, for whoever may view
it: the columns' labels, their text (a badge's option label) and the summaries last, for the list's filters,
search and order. A filter the report can't do without starts on its own value with
`.Default(models.Paid).Required()` ([Filters](./resources#filters-and-search)).

`ArraySource` is for a few hundred rows. A longer list pages in its own query: implement `List` and return
`kabinet.Rows[R]{Records: page, Total: total}`.

## The list query

`List` gets a `kabinet.ListQuery` that the table has already checked: a sort by a column that isn't
`Sortable()`, an unknown filter or a bad filter value answers 422 before the source runs.

| Field | Value |
| --- | --- |
| `Page` | the page, from 1 |
| `PerPage` | the page size; `0` when the table is unpaged: every row |
| `Sort`, `Descending` | the column key to order by (`""`: the source's own order), and its direction |
| `Search` | the search text, or `""` |
| `Filter` | each used filter's value: a `BooleanFilter` gives a `bool`, a `SelectFilter` the option's value, a `RangeFilter` a `kabinet.Range` (`Decimal()`: a `kabinet.DecimalRange`), a `DateRangeFilter` a `kabinet.DateRange` |
| `Searchable` | the keys of the searchable columns |
| `Summaries` | the summaries the table shows, by column key |

`Rows` takes the records, the total (`0`: the count of the records given) and the summaries by column and
summary (`map[string]map[kabinet.Summary]any{"orders": {kabinet.Sum: 16}}`).

Filters on a source's table are only the UI and the value check: the source applies them in its own query. A
filter's `Query`, a relationship filter and a model column's `SortBy` work on models only; on a
`SourceResource` they panic at startup.

## Records with a computed key

`Finds` gives rows keys. A key is any string; one made of several values is `kabinet.ComposeKey(...)`, and
`kabinet.KeyParts(key)` gives the values back (`nil` for a key that isn't one). Each part is URL-encoded, so a
part may hold a `:`.

```go
type orderBuckets struct{}

func (orderBuckets) List(ctx context.Context, query kabinet.ListQuery) (kabinet.Rows[OrderBucket], error) { /* … */ }

// FindMany is one query for any number of keys: a table's To column calls it once per page.
func (orderBuckets) FindMany(ctx context.Context, keys []string) ([]OrderBucket, error) { /* … */ }

func (orderBuckets) Key(bucket OrderBucket) string {
	return kabinet.ComposeKey(strconv.FormatInt(bucket.CustomerID, 10), string(bucket.Status))
}
```

There is no separate `Find`: a record opens through `FindMany` with its one key. `FindMany` leaves out a key the
user may not see, as one that doesn't exist: both are 404. A record's version, for the form's conflict check,
is worked out from its fields. With an `Infolist` the row opens on its view page.

## Writing

`Writes.Create` gets the form's checked values and returns the new record; `Update` changes the record
`FindMany` gave. The form's rules run first, as for a model. Both run inside `db.Transaction`, and the change
event (audit, realtime) is sent in it after they return, so listeners commit with the write.

A file field, a model relationship field, `Unique` and form sync need a model; on a `SourceResource` they panic
at startup.

## Relations between resources

A column or a select can name another resource's records by key with `kabinet.To(key, resource, title)`. Any
resource with keys can be the target: a model resource, or a `SourceResource` whose source implements `Finds`.

```go
warehouse := kabinet.To("warehouse_id", "warehouses", "name")

kabinet.RelationshipColumn(warehouse).Label("Warehouse"),
kabinet.RelationshipSelect(warehouse).Label("Warehouse").Required(),
```

The column holds the key and shows the target's `title` column: the whole page's keys go to one `FindMany` (one
query per key on a model target). The select searches the target's list and accepts only a key the target
finds for the user. A target that isn't registered, has no keys or no such title column panics at startup.
Searching, sorting and summing by a `To` column aren't supported yet, and a filter can't pick by one.

## Access

A model's records go to the model's policy. A `SourceResource` has none: its abilities are on it, about the
resource and not a record (`func(*models.User) error`, as `auth.Ability`):

```go
CanViewAny: models.CanViewReports, // required
CanCreate:  models.CanEditStock,   // required when the source writes
CanUpdate:  models.CanEditStock,
CanDelete:  models.CanEditStock,   // required when the source deletes
```

Which records a user sees is the source's own check: it has the user in the context of every call.

## Without pages

`Unpaged: true` makes a table send every row at once, and the frontend hides the pager (`paginated: false` in
its schema). It works on any table, a model's too. The list's `meta` is one page of all the rows. Over 1000
rows (`kabinet.MaxRows`) the list isn't cut: it answers 422, keyed `list`. Narrow it with filters, or page it.

## What a SourceResource doesn't have

- Actions other than `Export`, presets, import, bulk delete: the struct has no such fields.
- Soft deletes, restore and a trashed filter.
- Metrics read through the model: a metric on a `SourceResource` takes
  `.Using(func(ctx context.Context, query kabinet.ListQuery, days int) (kabinet.Object, error))` and returns its
  data itself.
