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
| `HideFromMenu` | leaves it out of the menu made from the resources; its pages, relation managers and endpoints stay |
| `ReadOnly` | nobody creates or edits its records, whatever `CanCreate` and `CanUpdate` say; view, delete and actions work as before |
| `Rules` | checks over several form fields (see [Checks over several fields](#checks-over-several-fields)) |
| `FormMode` | `kabinet.FormPage` (default), `kabinet.FormModal` or `kabinet.FormDrawer` |
| `ViewMode` | how the view page opens, the same values; as `FormMode` when unset |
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
	kabinet.RichEditor("about").Label("About"),
	kabinet.CodeEditor("integration").Label("Integration settings").Language("json"),
	kabinet.ImageUpload("photo").Label("Photo").MaxSize(1 << 20),
	kabinet.FileUpload("spec_sheet").Label("Spec sheet").Accept(".pdf", ".txt").MaxSize(512 << 10),
},
```

Without `Label` a field is labelled from its key: `unit_price` is "Unit price", `category.name` "Category name".
Columns, filters and infolist entries are labelled the same way. A `RichEditor`'s value is HTML: the server keeps
only its markup (below), both on save and when it sends the value, so HTML that reached the column another way
is never sent as it is. On the view page, `HtmlEntry` shows such HTML formatted, cleaned to the markup of its
column's `RichEditor` (the panel's default for a computed value or a column without one). A `CodeEditor` keeps its text exactly as typed;
`Language` is only a hint for highlighting. `JSON()` makes it edit a whole JSON column (a `db.JSON[T]`) as JSON
text: the editor shows the value formatted, what is typed must be valid JSON that fits `T`, and it is stored
decoded; an empty editor stores null. A `db.JSON[jsontext.Value]` keeps its keys' order; a map's come sorted.
`HelperText("…")` shows a hint under a field, in resource and action forms alike.
`FullWidth()` gives a field the form's whole width instead of the column the other fields share, such as a rich text editor.

A file field keeps its files on the panel's disk unless `Disk("archive")` (or `DiskOf`, per record) names another;
`Directory("dealers/avatars")` puts its new files in a folder of their own there, each at
`dealers/avatars/{upload}/{name}`. The column keeps the whole path, so files saved before still open from where
they are. An `ImageUpload` limits the image's size with `Dimensions(maxWidth, maxHeight, ratio)`, `0` for any,
read from the image's header on upload: `Dimensions(200, 200, 1)` takes a square of at most 200 × 200, a pixel
off the ratio either way still fitting. A wrong size is refused with "The image must be at most 200 pixels wide."
(or high), a wrong shape with "The image must have a width to height ratio of 1.".

### Rich text markup

By default a `RichEditor` keeps the built-in editor's markup: `p`, `br`, `strong`, `em`, `u`, `s`, `code`, `pre`,
`blockquote`, `h2`, `h3`, `ul`, `ol`, `li`, `hr`, `a` with `href`, and tables (`table`, `caption`, `colgroup`,
`col`, `thead`, `tbody`, `tfoot`, `tr`, `th`, `td`, with `colspan` and `rowspan` on `th`/`td` and `span` on
`col`/`colgroup`). A field changes that with one of three:

```go
// The built-in markup and these: the attributes on every element kept.
kabinet.RichEditor("text").Allow([]string{"div", "span"}, []string{"class", "style"}),
// Safe HTML at large without these.
kabinet.RichEditor("text").Disallow([]string{"img"}, []string{"style"}),
// Nothing cleaned.
kabinet.RichEditor("text").Raw(),
```

Safe HTML at large, what `Disallow` takes from, is the elements `a abbr address article aside b bdi bdo blockquote
br caption center cite code col colgroup dd del details dfn div dl dt em figcaption figure font footer h1–h6
header hr i img ins kbd li mark ol p pre q rp rt ruby s samp section small span strong sub summary sup table
tbody td tfoot th thead time tr u ul var wbr` with the attributes `class style id title lang dir align valign
width height colspan rowspan span href target rel src alt cite datetime start reversed type color face size
border cellpadding cellspacing scope headers abbr open` on any of them.

An element that isn't kept loses only its tag, its content stays (`<div><p>x</p></div>` without `div` is
`<p>x</p>`); the unsafe elements below go with their content. Whatever is kept, `href`, `src` and `cite` keep only `http`, `https`, `mailto` and relative URLs. Elements and
attributes that run code or load other documents (`script`, `style`, `iframe`, `object`, `embed`, `form`,
`input`, `textarea`, `button`, `link`, `meta`, `base`, any `on…` attribute, `srcdoc`, `formaction`,
`xlink:href`) can't be allowed: naming one stops the app at startup, as does a field with two of `Allow`,
`Disallow` and `Raw`. Use `Raw()` only for content trusted users write: the panel's own display still drops what
can run, but anything else that reads the column gets the HTML as stored.

A `RichEditor` with none of the three keeps the panel's default, the built-in markup unless `kabinet.New` is
given a `kabinet.RichText` part (once):

```go
panel := kabinet.New(
	kabinet.RichText(kabinet.Markup{Disallow: &kabinet.Tags{Elements: []string{"img"}}}),
	productResource, orderResource,
)
```

`kabinet.Markup` sets one of `Allow` (`*kabinet.Tags`), `Disallow` (`*kabinet.Tags`) and `Raw`; its zero value is
the built-in markup. The schema tells the client what the server keeps, so its editor keeps the same: a field
(and an `HtmlEntry` over its column) sends `props.markup` (`{"elements": […], "attributes": […]}`, the whole set,
sorted) when it isn't the built-in markup, or `props.raw: true`; never both.

A `kabinet.RichTextComponent` part (once) sends every `RichEditor` without a `Component` of its own by the app's
editor, its props merged as a field's own component's; the name is checked at startup the same way:

```go
kabinet.New(kabinet.RichTextComponent("kabinet/TinyMce", kabinet.Object{{Key: "license_key", Value: "gpl"}}), …)
```

A file or image field takes files up to 10 MB
(`kabinet.MaxFileSize`) unless it sets `MaxSize`; a `FileUpload` without `Accept` stops the app at startup.

A file field keeps its files on the panel's disk (the default one, `FILESYSTEM_DISK`) unless it names another
disk of `config.Filesystems.Disks`, or picks one per record, such as a tenant's:

```go
kabinet.FileUpload("contract").Accept(".pdf").Disk("s3"),
kabinet.ImageUpload("logo").DiskOf(func(company *models.Company) string { return "tenant-" + company.Tenant }),
```

`DiskOf` must pick the same disk for a record every time: the column keeps only the path, so the disk is chosen
again whenever the file is served, replaced or deleted. `""` is the panel's disk. An upload still waits on the
panel's disk; the save copies it onto the field's disk at the same path, and the waiting copy goes once the save
commits.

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
	VisibleWhen(kabinet.In(kabinet.Ref("status"), kabinet.Value([]models.ProductStatus{models.Draft, models.Archived}))).
	WhenHidden(func(any) any { return nil }),
```

The server evaluates `VisibleWhen` and `DependsOn` against every field of the record, those the user can't see
too (on a create, their `Default`), but never returns or writes a hidden field. A field `VisibleWhen` hides
takes no part in a save: it isn't validated, so a hidden `Required()` can't block one, what was sent for it is
ignored and nothing is written, so the record keeps what it holds (a file field its file, a many-to-many field
its links). `WhenHidden(func(record any) any)` says what a save writes instead while the field is hidden, as is,
unchecked: above, `nil` clears the reason once the product is published. `record` is the `*M` saved, `nil` on a
create and for a `Source`'s record; the form's `Rules` see that value, or the stored one without `WhenHidden`. When an update changes a field,
the fields that read it are checked again with their stored values: only whether they're required and still an
option, not their own rules, so a value saved before a rule doesn't block an unrelated edit. `Default` takes a
single value (text, a number, a boolean), and `DependsOn()` with no keys is none.

A field reads its value with `Value(func(record any) any)` instead of its column, `record` being the `*M` read,
as the client edits it: `TextInput("heading").Value(func(record any) any { return
strings.ToUpper(record.(*Article).Title) })` shows a heading from the title. Only the read: a save still writes the
field's column.

### Checks over several fields

`Unique()` is checked against every other record; `UniqueWhere` only against those that share the values of
other fields, such as a code unique within its type:

```go
kabinet.TextInput("code").Label("Code").Required().UniqueWhere("type_id"),
```

The values are the ones the record will hold after the save: what was sent, else what is stored. The keys
must be fields of the same form; another key stops the app at startup.

A check that reads several fields goes into the resource's `Rules`. It gets the values the record will hold
after the save (the stored ones with the sent ones over them; on a create what was sent, with the defaults of
the fields the user can't write), as JSON has them (a key as text), and the record before the save, nil on a
create. It returns the problems by field key:

```go
Rules: []kabinet.FormRule[models.Item]{checkParent},

func checkParent(ctx context.Context, values map[string]any, item *models.Item) (validation.Errors, error) {
	var invalid validation.Errors
	if values["kind"] == "new_code" && values["right"] != nil {
		invalid.Add("right", "A new code has no right side.")
	}
	return invalid, nil
}
```

Rules run in order, and only once every field passed its own checks, so a user fixes one set of messages at a
time. Their problems are a `422` like any field's. An action takes the same check with `Rule(fn)`: the values are
its form's, the record the one a record action runs on (nil for bulk and standalone actions).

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

### Dates

`DatePicker` is a day: `"2026-12-07"`, never shifted by a time zone, in a `date.Date` column (`*date.Date` if
it may be empty; `go.laravel.com/date`). `DateTimePicker` is a moment: ISO 8601 in UTC with `Z`, in a `time.Time`
column (`*time.Time`), which the client shows and takes in the user's time zone:

```go
kabinet.DatePicker("placed_on").Label("Placed on"),
kabinet.DateTimePicker("shipped_at").Label("Shipped at"),
```

A day must be a real date written `YYYY-MM-DD` (`2026-02-30` is not), anything else is "The Placed on field must
be a date (YYYY-MM-DD)."; a moment takes any fraction of a second but no other zone than `Z` ("… must be a date
and time (ISO 8601 in UTC)."). A moment is saved and sent to the second: `2026-12-07T08:15:30.250Z` comes back
as `2026-12-07T08:15:30Z`. Laravel Go keeps every time in UTC, so the panel converts nothing. An import also
reads `07.12.2026` as a day, and `2026-12-07 10:15` (UTC) as a moment. Both may be a Repeater's row fields.

A moment is shown and entered in each user's own time zone, unless the panel names one for everyone
(`WithTimezone`, see [the introduction](./index)) or a moment names its own with `Timezone`, an IANA name:

```go
kabinet.DateTimePicker("shipped_at").Label("Shipped at").Timezone("Europe/Kyiv"),
kabinet.DateColumn("shipped_at").Label("Shipped at").Timezone("Europe/Kyiv"), // implies Time()
```

`DateColumn`, `DateEntry` and `DateRangeFilter` take it too, and it makes them moments. Only what the client shows
changes: the wire stays UTC and the server reads and stores moments the same way. A name that isn't an IANA zone
(`Kyiv`, `""`, `Local`) panics at startup.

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

A new password or another secret. The server never sends the stored one: the field's value is always `null` (in the form, the
change listeners' snapshots and exports alike), and the input starts blank.

```go
kabinet.Password("password").Label("Password"),
```

A password must be at least 8 characters (characters, not bytes); anything else is "The Password field must be at
least 8 characters." `MinLength(n)` sets another shortest, `0` for any (a token of another service), and sends
`props.minLength` (protocol 1.5). `Multiline()` edits it in a textarea, its line breaks kept, such as a PEM key
(`props.multiline: true`). `null` or a blank one keeps the current password: the panel doesn't write it, on a create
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

`Inline()` puts a row's fields on one line, like a table's, their labels once above the rows; a narrow screen
stacks them again.

A row field that may be left empty needs a pointer type, as a column does. The client gets a list, `[]` for a NULL
column, and every row has each field's key, in order; a save keeps only those keys and stores `null` as no rows.
`MinItems` and `MaxItems` bound the count. The list is checked first, then each row by its fields, as a create
would check them: an error is keyed `contacts.1.name`. A row field is a `TextInput`, `MarkdownEditor`,
`NumberInput`, `DatePicker`, `DateTimePicker`, `Select` or `Toggle` with no `Visible`, `ReadOnly`, `Unique`, `Sync`, `Default`, `DependsOn` or
`VisibleWhen`, and its key is a JSON name of the row type: anything else panics.

On the view page, `TableEntry` shows the rows as a small table, one plain entry (`TextEntry`, `NumberEntry`,
`DateEntry`, `BadgeEntry`, `BooleanEntry`) per row key. Its value is the rows, `[]` when there are none, and it is hidden from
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
		kabinet.DateColumn("created_at").Label("Created").Sortable().Time(),
	},
	// Optional:
	PerPageOptions: []int{10, 25, 50, 100},
	Refresh:        60, // reload every 60 seconds
},
```

A `DateColumn` (and a `DateEntry` on the view page) shows a day, or with `Time()` a moment in the user's time zone.

`PerPage` (10 unless set) is 1 to 100, as a client's `per_page` is; another value stops the app at startup.

`NoSearchBox: true` hides the search box though columns are searchable, and the resource gives no global search hits;
pickers that list it still search. `FiltersDropdown: new(true)` puts the filters behind a Filters button
(`filters_dropdown: true` in the schema), `new(false)` above the table; nil: as the panel's
[`WithFiltersDropdown`](./index#setup) says. `ActionsColumn: []kabinet.RowButton{kabinet.RowView,
kabinet.RowEdit}` shows those buttons on each row, next to its actions, and a click on the row opens nothing
(`actions_column: ["view", "edit"]` in the schema; `RowDelete` too); `NoActionsColumn: true` opens rows on a
click; neither: as the panel's [`WithActionsColumn`](./index#setup) says. With its own column, `ActionsMenu: true`
puts the buttons in the row's ⋯ menu instead of icons (`actions_menu: true`).
Summaries are counted over every filtered row, not just the current page. `SummarizeAs(kabinet.Sum, "Разом")` shows a
summary under the app's own name (`Разом 33 695`); `SummarizeAs(kabinet.Sum, "")` shows the value alone (`33 695`).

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

### Links

`URL` shows a column's or an entry's value as a link to the address its func, a `func(record *M) string`, gives
for the record; `""` means no link for that record. The second argument opens it in a new tab:

```go
kabinet.TextColumn("email").URL(func(c *models.Client) string { return "mailto:" + c.Email }, true),
```

An address is `http(s)`, `mailto:`, `tel:` or one on this site (`/…`, not `//…`); any other, such as
`javascript:…`, is a bug in the app, and reading the record panics, naming the column. Rows and the view page carry
the links under `urls`, beside `values` (`{"email": {"url": "mailto:…", "new_tab": true}}`, absent when there's
none). A func that doesn't take the resource's model panics at startup; a file or image entry has no link.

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
	kabinet.DateRangeFilter("placed_on").Label("Placed on"),
	kabinet.DateRangeFilter("shipped_at").Label("Shipped at").Time(),
},
```

A `TextFilter` is a text field: by default the column must equal the text; `Query` matches it your own way,
such as a phone number normalized and looked up exactly. The value arrives trimmed; a blank one is a `422`,
"Must be text.", and a blank field sends none.

```go
kabinet.TextFilter("phone").Label("Phone").Query(func(clients *model.Builder[Client], phone any) *model.Builder[Client] {
	return clients.WhereEq("phone", e164(phone.(string)))
}),
```

A `RangeFilter` is `filter[price][min]=100&filter[price][max]=500`, either end may be left out. Its bounds are
whole numbers, as JSON writes them; on a decimal column add `Decimal()` and they may have a fractional part
(`9.99`; still not `.5`, `1e2` or `007`), bound as text so the database compares them without losing a digit. A
wrong bound is a `422`: "Must be a number.".

A `DateRangeFilter` is `filter[placed_on][from]=2026-12-01&filter[placed_on][before]=2026-12-08`: `from` inclusive,
`before` exclusive, either may be left out. Its bounds are days, or with `Time()` moments (the client turns the
days a user picks into the moments they begin in the user's time zone); a day on a date-time column is its
midnight. A wrong bound is a `422`: "Must be a date (YYYY-MM-DD).", "Must be a date and time (ISO 8601 in UTC).",
"Unknown range end `to`; use from or before.".

To put a filter in a column's header instead of the filter bar, name it on the column:

```go
kabinet.BadgeColumn[models.ProductStatus]("status").Label("Status").Filter("status"),
```

`Edit(key)`: the user can change the form field `key` from the cell (a pencil opens it with the fields that
depend on it).

Any filter may take `Query(fn)` to narrow the records by your own condition instead of `where key …`. The filter
still checks the value first, then `fn` gets it: a `bool`, an option's value, a related key, a `kabinet.Range`
(`Min`, `Max`, each `*int64`; of a `Decimal()` one a `kabinet.DecimalRange`, each `*string`) or a `kabinet.DateRange` (`From`, `Before`, each `*time.Time`; a day is its midnight
in UTC). The condition is grouped, so an `OR` in it stays inside the user's scope. See
Computed columns.

`Default(value)` starts a filter on a value: an option, `true`, a range's `map[string]any{"min": 5}`; a
`func() any` is asked on every request. `Required()` keeps it from being cleared: without a value the list takes
the default, so a link or an export without the filter shows the same rows. A required filter without a default
fails at startup:

```go
kabinet.SelectFilter[models.OrderStatus]("status").Label("Status").Default(models.Paid).Required(),
```

The table's search box searches every `Searchable()` column, ignoring case; `%`, `_` and `\` in the search are
literal on every database. The table's `Search` replaces that with your own query for the term, such as an exact
lookup on an indexed column picked by what the term looks like; the table is then searchable without
`Searchable()` columns. It runs in a where-group of its own, so its `OrWhere` doesn't escape the filters:

```go
Search: func(clients *model.Builder[Client], term string) *model.Builder[Client] {
	if strings.Contains(term, "@") {
		return clients.WhereEq("email", term)
	}
	return clients.WhereEq("phone", e164(term)).OrWhereEq("code", term)
},
```

The table's `Query` changes the list's query after its search, filters and sort, given the filter values as the
client sends them (defaults filled in): a computed column then reads what it eager loaded, narrowed by a filter,
without a query per row:

```go
Query: func(clients *model.Builder[Client], filters map[string]any) *model.Builder[Client] {
	return clients.WithQuery[Management]("managements", func(m *model.Builder[Management]) *model.Builder[Management] {
		return m.WhereEq("project_id", filters["project"])
	})
},
```

A source searches by itself: `Search` and `Query` on a `SourceResource`'s table fail at startup. Global search, across resources, covers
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
see. A related model with no resource of its own, such as a client's contact, has no scope to give: pass
`nil` (and name the related model and the user, which `nil` doesn't tell Go), and each related record is seen
through the record that names it. Every relationship takes its own
scope, so a scope can also narrow the related records further than their resource does.

To narrow options by another field, add `Narrow` and `DependsOn`:

```go
supplier := kabinet.BelongsTo[models.Product]("supplier", "name", models.SuppliersOf).Narrow(models.SuppliersFor)

kabinet.RelationshipSelect(supplier).Label("Supplier").DependsOn("category_id"),
```

When the narrowing is "this column holds the other field's value", `NarrowBy` says so, from each key the field
depends on to the column of the related model, which may have another name:

```go
toItem := kabinet.BelongsTo[models.Mapping, models.Item, models.User]("to_item", "code", nil).NarrowBy(map[string]string{"to_type_id": "type_id"})

kabinet.RelationshipSelect(toItem).Label("To").DependsOn("to_type_id"),
```

A key without a value narrows nothing. A filter over the same relationship narrows the same way.

The options endpoint checks each `depends[...]` value against the parent's own options (a related record the
user may see, or one of a select's options): for one the parent doesn't offer it answers no options.

To pick several records of a many-to-many relation, hand the select a `BelongsToMany`: the field's value is the
linked records' keys, and a save links the records picked and unlinks the rest, once the record itself is saved.

```go
products := kabinet.BelongsToMany[models.Supplier]("products", "name", models.ProductsOf)

kabinet.RelationshipSelect(products).Label("Products"),
kabinet.RelationshipColumn(products).Label("Products").Searchable(),
```

The form shows, and a save unlinks, only records the related scope lets the user see: a link to a record they
can't see stays. A save without the field leaves the links as they are.

A belongs-to column sorts by the related title with `Sortable()` (and `DefaultSort: "category.name"`): a
subquery per row, through the related scope, so a title the user can't see sorts as none. A many-to-many column
has no one title to sort by: `Sortable()` on it stops the app at startup.

Its column, `products.name`, is a list of the linked records' titles the user may see, ordered by title (`[]`
for none), loaded for the whole page in one query. Searchable, it matches a row when any of those titles does.

A morph-to relationship, such as a customer's `referrer`, names a record of one of several resources: the user
picks its type, then the record. Each type picks through that resource, as the user sees its records there:

```go
kabinet.MorphToSelect("referrer", kabinet.Morph("customers", "name"), kabinet.Morph("suppliers", "name")).Label("Referred by"),
```

The value is `{"type": "suppliers", "key": "…"}` (a resource's name and a record key) or null. The model stores it
in two nullable text fields, `referrer_type` and `referrer_id` (`*string`): the type as the framework's morph name
of the resource's model (`model.MorphName`), the id as text, so the types may have keys of any kind. A stored type
the field doesn't offer reads as null. Each type's options come from the field's options URL with `?type=`.

A column or an entry shows the record by its title with `Morph` and the same types:

```go
kabinet.TextColumn("referrer").Label("Referred by").Morph(kabinet.Morph("customers", "name"), kabinet.Morph("suppliers", "name")),
kabinet.TextEntry("referrer").Label("Referred by").Morph(kabinet.Morph("customers", "name"), kabinet.Morph("suppliers", "name")),
```

The cell is the title, or null for none and for a record the user can't see there; a list loads the titles per type for
the whole page, as a `To` column does. It reads `referrer_type` and `referrer_id` itself, so it needs no field. Like a
computed column, it can't be searched, summarized or sorted but by `SortBy`. A `SourceResource` has no morph-to.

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
from a customer's page: `kabinet.RelationBlock[models.Customer, models.Order]("orders", "orders").FormMode(kabinet.FormDrawer)`.

The view page may open apart from the form: with `ViewMode: kabinet.FormPage` and `FormMode: kabinet.FormDrawer` a
customer's card is a page, and its **Edit** opens the form in a drawer over it; after a save the card under it
reloads. A block's `ViewMode` does the same for the records it opens:
`kabinet.RelationBlock[models.Customer, models.Order]("orders", "orders").ViewMode(kabinet.FormPage).FormMode(kabinet.FormDrawer)`.

### A column of a related record

A field may edit a column of the record's has-one or morph-one related record: `Of` takes the relation, declared
with `HasOne`, and the field's key becomes `info.surname`. The form reads it from the related record and writes it
there after saving the record; a record without one reads null and gets it made, tied to the record (its foreign
key, and its morph type for a morph-one). Fields of one relation go in one save.

```go
type Client struct {
	ID    int64
	Email string
	Info  *ClientInfo `json:"info,omitzero" model:"morph_one,name=client"`
}

info := kabinet.HasOne[models.Client, models.ClientInfo]("info")

Form: kabinet.Form{
	kabinet.TextInput("surname").Label("Surname").Required().Of(info),
	kabinet.TextInput("name").Label("Name").Of(info),
	kabinet.TextInput("email").Label("Email"),
},
```

`HasOne` stops the app at startup unless the model has a `has_one` or `morph_one` field by that name, of the
related type; a dotted field without `Of` (or with another model's relation) stops it with "`info` must be a
has-one or morph-one relation of the model, one level deep." The field's rules are the form's: the related
column's NOT NULL doesn't make it required. It has no `Unique`, `UniqueWhere`, `WhenHidden` or `Value`.

### Relation managers

`RelationBlock` lists a to-many relation of the page's record with another resource: its table, filters and
actions, narrowed to the related records. Name the model's relation (its field's name in snake case, as the
framework names it) and the resource that lists its model; the type arguments are the two models, which Go
needs to query the relation. The panel reads the rest from the relation's tag and checks it all at startup.

```go
// Customer: Orders []Order `model:"has_many"`
View: []*kabinet.Block{kabinet.InfolistBlock("customers"), kabinet.RelationBlock[models.Customer, models.Order]("orders", "orders")},

// Product: Suppliers []Supplier `model:"belongs_to_many"`
Edit: []*kabinet.Block{kabinet.FormBlock("products"), kabinet.RelationBlock[models.Product, models.Supplier]("suppliers", "suppliers")},
```

- **Has-many** (and morph-many): **+ New** makes a record of the relation, its foreign key (and morph type) set by
  the server.
- **Many-to-many** (`belongs_to_many`, `morph_to_many`, `morphed_by_many`): **Attach** links an existing record and
  **Detach** unlinks one; the record stays. Both need `CanUpdate` on the page's record, and offer only records the
  user may see in the other resource.

The list is the other resource's own: its scope, its policies. `RecordFilter` still works for a filter that
isn't a relation.

Every row is the page record's, so the table leaves out the columns that only say so: a has-many's foreign key, a
morph-many's type and id columns (`imageable_type`, `imageable_id`), those of them it has. `ColumnKeys` picks the
columns instead, in order: `kabinet.RelationBlock[models.Customer, models.Order]("orders", "orders").ColumnKeys("number", "total")`.

::: tip
Keys are strings in the protocol whatever the column type: the demo's suppliers use UUIDs.
:::

## Record pages

A record may have pages besides its view and edit pages, built of the same blocks as the view page:
`/resources/clients/5/finance`.

```go
RecordPages: []kabinet.RecordPage[models.Client, models.User]{{
	Name: "finance", Label: "Finance",
	Blocks: []*kabinet.Block{
		kabinet.InfolistBlock("clients"),
		kabinet.RelationBlock[models.Client, models.Payment]("payments", "payments"),
	},
	Authorize: policies.SeeFinance,
}},
```

Nothing links to a record page by itself: an action opens it, so you decide who sees the way there and where:
`kabinet.OpenRecordPage("clients", client.ID, "finance")`.

Its address can still be typed, so the page checks for itself: who may view the record may open it, and
`Authorize` (a `func(record *M) auth.Ability[U]`, nil for none) narrows that further (a 403 otherwise). A name is
lowercase letters, digits, `_` and `-`, and not `index`, `create`, `view` or `edit`; a bad name, or one there
twice, panics at startup. Its tree is in the schema's `pages` under its name, so other modules add tabs and blocks
to it as to any page; the schema lists the pages in `record_pages`. Without an infolist, the page reads the
record's values as `{}`.

## Extending from another module

In a modular app, one module owns a resource and others add to it: a sales module adds a field to the managers
of a dealers module, without the dealers module knowing about sales. The owner adds nothing; the other module
gives `kabinet.New` an extension of the resource, by its name:

```go
// in the sales module
func ManagerExtension() *kabinet.Extension[models.Manager, models.User] {
	return kabinet.Extend(kabinet.Extension[models.Manager, models.User]{
		Resource: "managers",
		Fields:   kabinet.Form{kabinet.TextInput("phone_ext").Label("Phone extension")},
		Columns:  []*kabinet.Column{kabinet.TextColumn("phone_ext").Label("Phone extension")},
		Filters:  []*kabinet.Filter{kabinet.BooleanFilter("on_call")},
		Actions:  []*kabinet.Action[models.Manager, models.User]{call},
	})
}

// in the app
panel := kabinet.New(dealers.Managers(), sales.ManagerExtension())
```

What a module adds goes after the resource's own fields, columns, filters and actions, in the order `New` gets
the extensions. To put it somewhere else, the resource places it itself:

```go
Form: kabinet.Form{kabinet.TextInput("name"), kabinet.ExtensionFields(), kabinet.TextInput("notes")},
Table: kabinet.Table{
	Columns: []*kabinet.Column{kabinet.TextColumn("name"), kabinet.ExtensionColumns()},
	Filters: []*kabinet.Filter{kabinet.ExtensionFilters()},
},
```

`Blocks` adds blocks to the end of the resource's pages, by page (`index`, `create`, `view`, `edit`), such as a
relation manager of the module's own resource:

```go
kabinet.Extend(kabinet.Extension[models.Dealer, models.User]{
	Resource: "dealers",
	Blocks: map[string][]*kabinet.Block{
		"edit": {kabinet.RelationBlock[models.Dealer, models.Commission]("commissions", "commissions").FormMode(kabinet.FormDrawer)},
	},
})
```

Or tabs at the end of the resource's tabs, when the resource names them (`Named`), by that name. `Sort` orders
the added tabs among themselves; the name stays on the server:

```go
// the clients resource
Pages: kabinet.Pages{Edit: []*kabinet.Block{
	kabinet.FormBlock("clients"),
	kabinet.Tabs(kabinet.Tab("Phones" /* ... */)).Named("client"),
}},

// in the orders module
kabinet.Extend(kabinet.Extension[models.Client, models.User]{
	Resource: "clients",
	Tabs: map[string][]kabinet.AddedTab{
		"client": {{Label: "Orders", Blocks: []*kabinet.Block{kabinet.RelationBlock[models.Client, models.Order]("orders", "orders")}, Sort: 20}},
	},
})
```

Tabs of one name on several pages (`view` and `edit`) all get the tab.
To put the added tabs in the middle of its own, the resource places them by hand, in any tabs block; tabs of that
name then don't also get them at the end:

```go
kabinet.Tabs(kabinet.Tab("Phones" /* ... */), kabinet.ExtensionTabs("client"), kabinet.Tab("Groups" /* ... */))
```

- **Any order.** An extension may come before its resource in `New`, or name one the panel doesn't have (its
  module is off).
- **Same access.** Added fields, columns and actions pass the same checks as the resource's own: `Visible`, the
  abilities, `Authorize`.
- **Clashes fail the startup.** A key the resource or another module already uses panics, naming the function
  that called `Extend`: so do a relation already on the page, a tab label already in its tabs, a block for a page
  the resource doesn't have, and a tab for tabs it doesn't name.
