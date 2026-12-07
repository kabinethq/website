# Resources

## Introduction

A resource puts one model in the panel: how it is listed, edited and viewed, and who may do what. In Go it
is a plain struct, `kabinet.Resource[M, U]`, where `M` is the model and `U` is your user type. You write
one per model you want to manage. See [concepts](/guide/concepts#resources) for the general idea.

## Declaring a resource

A minimal resource needs a name, a form, a table and its policies:

```go
func Categories() *kabinet.Resource[models.Category, models.User] {
	return &kabinet.Resource[models.Category, models.User]{
		Name:  "categories",
		Label: "Categories",
		Form: kabinet.Form{
			kabinet.TextInput("name").Label("Name").Required().MaxLength(255),
		},
		Table: kabinet.Table{Columns: []*kabinet.Column{
			kabinet.TextColumn("name").Label("Name").Sortable().Searchable(),
		}},
		Scope:      models.CategoriesOf,
		CanViewAny: models.CanViewCategories,
		CanCreate:  models.CanCreateCategory,
		CanUpdate:  models.CanUpdateCategory,
		CanDelete:  models.CanDeleteCategory,
		// Optional:
		SearchTitle: "name",
		Presets:     map[string]func(*models.User) any{"team_id": func(u *models.User) any { return u.TeamID }},
	}
}
```

Then pass it to `kabinet.New`. Other options of `Resource`:

| Field | Meaning |
| --- | --- |
| `Title` | the heading and browser tab, when they should differ from the menu's `Label` |
| `Infolist` | entries of a read-only view page; without it a row opens the form |
| `Presets` | columns set on create from the user (team, author), never from input |
| `Group` | the menu groups it sits in, outermost first: `[]string{"Inventory", "Partners"}` |
| `Icon` | an icon's name in the frontend's registry (Lucide names), such as `"truck"` |
| `Sort` | its place in the menu among its siblings: lower first, 0 by default (see [Menu](./menu)) |
| `FormMode` | `kabinet.FormPage` (default), `kabinet.FormModal` or `kabinet.FormDrawer` |
| `SoftDeletes` | deleted records go to the trash; with `CanRestore` and `CanForceDelete` |
| `BulkDelete` | an ability that offers bulk delete (and restore, force delete) |
| `Export`, `Import` | built-in CSV / XLSX actions: `Export: true`, `Import: <ability>` |
| `SearchTitle`, `SearchSubtitle` | columns shown in global search; no title, no global search; the subtitle may be a related title (`customer.name`) |
| `Load` | what list rows and the view page read besides the columns, such as `WithCount("orders")` for a computed column |
| `Actions`, `Pages`, `Metrics` | see [Actions](./actions) and [Pages](./pages) |

::: tip
Field and column keys are the model's JSON names. A key the model doesn't have stops the app at startup.
:::

## Form

The form lists the fields a user can edit. The common fields look like this:

```go
Form: kabinet.Form{
	kabinet.TextInput("sku").Label("SKU").Required().MaxLength(32).Unique(),
	kabinet.TextInput("name").Label("Name").Required().MaxLength(255),
	kabinet.NumberInput("price").Label("Price").Required().Min(0).Default(0),
	kabinet.Select[models.ProductStatus]("status").Label("Status").Required(),
	kabinet.Toggle("active").Label("Active"),
	// More components:
	kabinet.MarkdownEditor("description").Label("Description"),
	kabinet.ImageUpload("photo").Label("Photo").MaxSize(1 << 20),
	kabinet.FileUpload("spec_sheet").Label("Spec sheet").Accept(".pdf", ".txt").MaxSize(512 << 10),
},
```

Without `Label` a field is labelled from its key: `unit_price` is "Unit price", `category.name` "Category name".
Columns, filters and infolist entries are labelled the same way. A file or image field takes files up to 10 MB
(`kabinet.MaxFileSize`) unless it sets `MaxSize`; a `FileUpload` without `Accept` stops the app at startup.

Validation runs on the server; errors come back per field. `Select[T]` reads its options from a string
type with `Cases()` and `Label()` methods:

```go
type ProductStatus string

const (
	Draft     ProductStatus = "draft"
	Published ProductStatus = "published"
	Archived  ProductStatus = "archived"
)

// Cases lists every status in the order a select shows them.
func (ProductStatus) Cases() []ProductStatus { return []ProductStatus{Draft, Published, Archived} }

func (s ProductStatus) Label() string {
	switch s {
	case Draft:
		return "Draft"
	case Published:
		return "Published"
	}
	return "Archived"
}
```

To show a field only for some values of another, use a client expression. It is a small expression tree,
not JavaScript:

```go
kabinet.Select[models.StatusReason]("status_reason").Label("Reason").Required().DependsOn("status").
	VisibleWhen(kabinet.In(kabinet.Ref("status"), kabinet.Value([]models.ProductStatus{models.Draft, models.Archived}))),
```

The server evaluates `VisibleWhen` and `DependsOn` against every field of the record, those the user can't see
too (on a create, their `Default`), but never returns or writes a hidden field. When an update changes a field,
the fields that read it are checked again with their stored values: only whether they're required and still an
option, not their own rules, so a value saved before a rule doesn't block an unrelated edit. `Default` takes a
single value (text, a number, a boolean), and `DependsOn()` with no keys is none.

When a field's state depends on data only the server has, ask the server. Here `active` turns read-only
and off when the chosen supplier is inactive:

```go
func offWithInactiveSupplier(ctx context.Context, user *models.User, values map[string]any) (kabinet.FieldState, error) {
	inactive, err := supplierInactive(ctx, user, values)
	if !inactive {
		return kabinet.FieldState{}, err
	}
	return kabinet.FieldState{ReadOnly: true, Value: false}, err
}

kabinet.Toggle("active").Label("Active").Sync(kabinet.SyncFor(offWithInactiveSupplier), "supplier_id"),
```

### CheckboxList

Several of a fixed list of options, each with its own checkbox. The value is a JSON list of the ticked values,
such as `["orders.view", "orders.update"]`, so the column is a `*db.JSON[[]string]` (or `db.JSON[[]string]`):

```go
kabinet.CheckboxList("channels",
	kabinet.Option{Value: "email", Label: "Email"},
	kabinet.Option{Value: "sms", Label: "SMS"},
).Label("Channels"),
kabinet.CheckboxList("permissions",
	kabinet.Option{Value: "orders.view", Label: "View", Group: "Orders"},
	kabinet.Option{Value: "orders.update", Label: "Update", Group: "Orders"},
),
kabinet.CheckboxList("tags").OptionsFrom(tagOptions), // func(context.Context) []kabinet.Option
```

An option's `Group` is the heading it sits under; a group's own checkbox ticks or clears all of it. `OptionsFrom`
reads the options on each request, for options from the database. The server accepts only a list of listed values,
each once; anything else is "The Channels field must be a list of the options." A save stores the ticked values
in the options' order, however the client listed them. A stored `NULL` shows as none ticked, `[]`.

### Password

A new password. The server never sends the stored one: the field's value is always `null` (in the form, the
change listeners' snapshots and exports alike), and the input starts blank.

```go
kabinet.Password("password").Label("Password"),
```

A password must be at least 8 characters (characters, not bytes); anything else is "The Password field must be at
least 8 characters." `null` or a blank one keeps the current password: the panel doesn't write it, on a create
or an update, nor one `VisibleWhen` hides. The change it makes has `"********"` (`kabinet.PasswordChanged`) as
the password in `After`, never the value. What it does write the model hashes, in its hooks:

```go
func (u *User) Creating(ctx context.Context) error {
	hashed, err := hash.Make(ctx, u.Password)
	u.Password = hashed
	return err
}

func (u *User) Updating(ctx context.Context, values db.Values) error {
	if password, ok := values["password"].(string); ok {
		hashed, err := hash.Make(ctx, password)
		values["password"] = hashed
		return err
	}
	return nil
}
```

A create still requires it when the column is `NOT NULL`. A Password can't be a Repeater's row field: a row is
shown as stored.

### Repeater

A list of rows kept in one JSON column, each row edited by the repeater's own fields. The type parameter is a row:
a struct whose JSON names are the fields' keys, so the column is a `*db.JSON[[]Contact]`:

```go
type Contact struct {
	Name    string  `json:"name"`
	Phone   *string `json:"phone"`
	Primary *bool   `json:"primary"`
}

kabinet.Repeater[models.Contact]("contacts").Label("Contacts").Fields(
	kabinet.TextInput("name").Label("Name").Required().MaxLength(100),
	kabinet.TextInput("phone").Label("Phone"),
	kabinet.Toggle("primary").Label("Primary"),
).MaxItems(5),
```

A row field that may be left empty needs a pointer type, as a column does. The client gets a list, `[]` for a NULL
column, and every row has each field's key, in order; a save keeps only those keys and stores `null` as no rows.
`MinItems` and `MaxItems` bound the count. The list is checked first, then each row by its fields, as a create
would check them: an error is keyed `contacts.1.name`. A row field is a `TextInput`, `MarkdownEditor`,
`NumberInput`, `Select` or `Toggle` with no `Visible`, `ReadOnly`, `Unique`, `Sync`, `Default`, `DependsOn` or
`VisibleWhen`, and its key is a JSON name of the row type: anything else panics.

On the view page, `TableEntry` shows the rows as a small table, one plain entry (`TextEntry`, `NumberEntry`,
`BadgeEntry`, `BooleanEntry`) per row key. Its value is the rows, `[]` when there are none, and it is hidden from
whoever the Repeater is hidden from:

```go
kabinet.TableEntry("contacts",
	kabinet.TextEntry("name").Label("Name"),
	kabinet.TextEntry("phone").Label("Phone"),
	kabinet.BooleanEntry("primary").Label("Primary"),
).Label("Contacts"),
```

It must name a Repeater of the form, with at least one entry, each on a key of its rows; a row entry has no
`Computed`, `Display` or `Component`: anything else panics.

### Your own component

A field can be rendered by a component of your frontend instead of the built-in one. Name it
`vendor/Component`, so it never clashes with a built-in, and pass the props it needs:

```go
kabinet.NumberInput("quantity").Label("Quantity").Required().Min(0).
	Component("acme/Stepper", kabinet.Object{{Key: "step", Value: 5}}),
```

The component gets its props next to the field's own (`label`, `required`, `min`); where both name the same
prop, the field's wins. The server still checks the value as this field: the component changes how the field
looks, not what it accepts. It panics on another name, and on a file field, whose uploads the client finds by the
built-in component. The component starts from the field's `default`, or empty; register it on the
frontend (see Frontend → Your own components).

A table column and a view entry take `Component` too. Their component gets the value, the record and the props;
the column still sorts, searches and sums as itself. A file or image entry keeps its component:

```go
kabinet.NumberColumn("price").Label("Price").Sortable().Component("acme/Money", kabinet.Object{{Key: "currency", Value: "EUR"}}),
kabinet.NumberEntry("price").Label("Price").Component("acme/Money", kabinet.Object{{Key: "currency", Value: "EUR"}}),
```

## Table

The table lists the columns of the index screen. Make a column sortable or searchable to let users use it:

```go
Table: kabinet.Table{
	Columns: []*kabinet.Column{
		kabinet.TextColumn("sku").Label("SKU").Sortable().Searchable().Width("8rem"),
		kabinet.TextColumn("name").Label("Name").Sortable().Searchable(),
		kabinet.NumberColumn("price").Label("Price").Sortable().Summarize(kabinet.Sum).Summarize(kabinet.Avg),
		kabinet.BadgeColumn[models.ProductStatus]("status").Label("Status"),
		kabinet.BooleanColumn("active").Label("Active"),
	},
	// Optional:
	PerPageOptions: []int{10, 25, 50, 100},
	Refresh:        60, // reload every 60 seconds
},
```

`PerPage` (10 unless set) is 1 to 100, as a client's `per_page` is; another value stops the app at startup.
Summaries are counted over every filtered row, not just the current page.

### Display

`Display` gives the server's text for a column's or an entry's value, shown instead of it. The row keeps the value
itself, so sorting, summaries, filters, search and export still use it. The func gets the value and the record of the
resource's model; `""` means no text. Rows and the view page carry the texts under `display`; a column hidden from
the user takes its text with it. A file or image entry has no display.

```go
kabinet.NumberColumn("quantity").Label("Quantity").Sortable().Display(stockText),
kabinet.NumberEntry("quantity").Label("Quantity").Display(stockText),

func stockText(_ any, product *models.Product) string {
	if product.Quantity == 0 {
		return "Out of stock"
	}
	return fmt.Sprintf("%d in stock", product.Quantity)
}
```

### Computed columns

`Computed` makes a column (or an entry) with no column in the database: the func works out its value per record,
only for list rows and the view page. The database has nothing to search or sum, so a computed column that is
`Searchable`, `Summarize`d or plain `Sortable` panics.

To sort by it, give the order in SQL with `SortBy` (any column may take one). The direction is `db.Asc` or `db.Desc`,
never the client's text. To filter by it, add a filter of the same key with its own `Query`: the filter checks the
value as usual (`filter[on_sale]=maybe` is still a `422`) and hands it over. A filter keyed like a computed column
without a `Query` panics at startup: it would query a column that isn't there.

```go
kabinet.BooleanColumn("on_sale").Label("On sale").SortBy(sortOnSale).Filter("on_sale").Computed(onSale),
// in Filters:
kabinet.BooleanFilter("on_sale").Label("On sale").Query(filterOnSale),

func sortOnSale(products *model.Builder[models.Product], direction db.Direction) *model.Builder[models.Product] {
	return products.OrderByRaw("CASE WHEN status = ? AND active THEN 1 ELSE 0 END "+direction.String(), models.Published)
}

func filterOnSale(products *model.Builder[models.Product], value any) *model.Builder[models.Product] {
	if value.(bool) {
		return products.WhereEq("status", models.Published).WhereEq("active", true)
	}
	return products.WhereNe("status", models.Published).OrWhereEq("active", false)
}
```

A value from other rows (a customer's number of orders) comes from `Load`, one query for the whole page, and its
order from a subquery:

```go
kabinet.NumberColumn("orders").Label("Orders").SortBy(sortByOrders).Computed(ordersOf),
// in the Resource:
Load: func(customers *model.Builder[models.Customer]) *model.Builder[models.Customer] { return customers.WithCount("orders") },

func ordersOf(customer *models.Customer) any { return *customer.OrdersCount } // `model:"count"`

func sortByOrders(customers *model.Builder[models.Customer], direction db.Direction) *model.Builder[models.Customer] {
	orders := db.Table("orders").SelectRaw("count(*)").WhereColumn("orders.customer_id", "=", "customers.id")
	if direction == db.Desc {
		return customers.OrderBySubDesc(orders)
	}
	return customers.OrderBySub(orders)
}
```

```go
kabinet.BooleanEntry("on_sale").Label("On sale").Computed(onSale),

func onSale(product *models.Product) any {
	return product.Status == models.Published && product.Active
}
```

Both funcs take the resource's model: one for another type panics at startup.

::: tip
The server accepts only the sorts and filters the table declares. Anything else is a `422`.
:::

## Filters and search

Filters narrow the list. Declare them next to the columns:

```go
Filters: []*kabinet.Filter{
	kabinet.BooleanFilter("active").Label("Active"),
	kabinet.SelectFilter[models.ProductStatus]("status").Label("Status"),
	kabinet.RelationshipFilter(category).Label("Category"),
	kabinet.RangeFilter("price").Label("Price"),
},
```

To put a filter in a column's header instead of the filter bar, name it on the column:

```go
kabinet.BadgeColumn[models.ProductStatus]("status").Label("Status").Filter("status"),
```

`Edit(key)`: the user can change the form field `key` from the cell (a pencil opens it with the fields that
depend on it).

Any filter may take `Query(fn)` to narrow the records by your own condition instead of `where key …`. The filter
still checks the value first, then `fn` gets it: a `bool`, an option's value, a related key, or a `kabinet.Range`
(`Min`, `Max`, each `*int64`). The condition is grouped, so an `OR` in it stays inside the user's scope. See
Computed columns.

The table's search box searches every `Searchable()` column, ignoring case; `%`, `_` and `\` in the search are
literal on every database. Global search, across resources, covers
every resource with a `SearchTitle`. That column is also the record's `title`, on every record the panel
answers with (rows, the form, the view page), to users who see the column.

## Access

Access is checked on the server, on every request. Policies are Laravel Go abilities: a function of the
user, or of the record that returns one. `Scope` is the view policy as a query:

```go
func ProductsOf(user *User, query *model.Builder[Product]) *model.Builder[Product] {
	return query.WhereEq("team_id", user.TeamID)
}

func CanUpdateProduct(product *Product) auth.Ability[User] {
	return func(user *User) error {
		return auth.Allow(user.TeamID == product.TeamID && user.Role != Viewer)
	}
}
```

| Field | When it is checked |
| --- | --- |
| `Scope` | every read; a record outside it is simply not found |
| `CanViewAny` | the menu entry and every endpoint of the resource |
| `CanCreate` | before the input is read |
| `CanUpdate`, `CanDelete` | per record |

To hide a field from some users, or make it read-only for them, wrap an ability into a rule:

```go
stock := kabinet.Allowed(models.CanSeeStock)
prices := kabinet.Denied(models.CanSetPrices)

kabinet.NumberInput("quantity").Label("Quantity").Visible(stock),
kabinet.NumberInput("price").Label("Price").ReadOnly(prices),
kabinet.NumberColumn("quantity").Label("Quantity").Visible(stock),
kabinet.RangeFilter("quantity").Label("Quantity").Visible(stock),
```

A hidden field disappears from the schema, the rows and the record, and its input is ignored. A read-only
field is shown, but its input is ignored too. A view-page entry is hidden along with the field or column
of the same key.

::: warning
`Scope` must select exactly the records the per-record view policy allows. The panel trusts it for
every list, filter, summary and lookup.
:::

## Relationships

A belongs-to relationship names the model's `model:"belongs_to"` field, the column to show, and the scope
of the related records. The foreign key follows the convention: `category` reads `category_id`.

```go
category := kabinet.BelongsTo[models.Product]("category", "name", models.CategoriesOf)

kabinet.RelationshipSelect(category).Label("Category").Required(),
kabinet.RelationshipColumn(category).Label("Category").Searchable(),
kabinet.RelationshipFilter(category).Label("Category"),
kabinet.TextEntry("category.name").Label("Category"),
```

Options and the saved value both go through the related scope, so a user can't pick a record they don't
see. To narrow options by another field, add `Narrow` and `DependsOn`:

```go
supplier := kabinet.BelongsTo[models.Product]("supplier", "name", models.SuppliersOf).Narrow(models.SuppliersFor)

kabinet.RelationshipSelect(supplier).Label("Supplier").DependsOn("category_id"),
```

The options endpoint checks each `depends[...]` value against the parent's own options (a related record the
user may see, or one of a select's options): for one the parent doesn't offer it answers no options.

For the other direction (a category's products), put the related table on the parent's screen, limited to
the parent record:

```go
Pages: kabinet.Pages{
	Edit: []*kabinet.Block{
		kabinet.FormBlock("categories"),
		kabinet.Tabs(kabinet.Tab("Products", kabinet.TableBlock("products").RecordFilter("category_id"))),
	},
},
```

A table may open its records differently from the resource's `FormMode`: `FormMode` on the block applies to the
records it opens, their edit form and its **+ New**. Orders can open as pages from their own list and in a drawer
from a customer's page: `kabinet.TableBlock("orders").RecordFilter("customer_id").FormMode(kabinet.FormDrawer)`.

::: tip
Keys are strings in the protocol whatever the column type: the demo's suppliers use UUIDs.
:::
