# Resources

## Introduction

A resource tells the panel how to list, create, edit and view one of your models. You declare its form,
its table and who may do what; the panel builds the screens and the API from that. You need one resource
for each model that people manage in the panel. See [concepts](/guide/concepts#resources) for the big picture.

## Declaring a resource

A resource is a unit struct with two traits. `Scoped` says which records a user may see at all;
`Resource` adds the name, the form, the table and the policy checks:

```rust
use kabinet::{Ability, Form, Resource, Scoped, Table};
use laravel::db::Builder;

pub struct CategoryResource;

impl Scoped for CategoryResource {
    type Model = Category;
    type User = User;

    fn query() -> Builder<Category> {
        Category::query()
    }

    fn scope(user: &User, query: Builder<Category>) -> Builder<Category> {
        query.filter(Category::team_id.eq(user.team_id))
    }
}

impl Resource for CategoryResource {
    const NAME: &'static str = "categories";
    const LABEL: &'static str = "Categories";

    fn form() -> Form<Category, User> { /* see Form */ }
    fn table() -> Table<Category, User> { /* see Table */ }

    async fn can_view_any(user: &User) -> laravel::Result<bool> { /* see Access */ }
    async fn authorize(user: &User, ability: Ability, category: &Category) -> laravel::Result<()> { /* … */ }
    async fn can_create(user: &User) -> laravel::Result<bool> { /* … */ }
}
```

Then register it on the panel with `Panel::new().resource::<CategoryResource>()`.

The other items of `Resource` are optional:

| Item | Default | What it does |
| --- | --- | --- |
| `TITLE` | `None` | the resource's heading and browser tab, when they differ from `LABEL` (the menu's) |
| `GROUP` | `&[]` | the menu groups it sits in, outermost first: `&["Inventory", "Partners"]` |
| `ICON` | `None` | an icon's name in the frontend's registry (Lucide names), such as `Some("truck")` |
| `SORT` | `0` | its place among its siblings in the menu, lower first; see [Menu](./menu) |
| `MENU` | `true` | `false` keeps it out of the menu; it stays registered and reachable |
| `READONLY` | `false` | `true`: nobody creates or edits its records, whatever the policy says (see below) |
| `FORM_MODE` | `FormMode::Page` | open create and edit on a page, in a `Modal` or in a `Drawer` |
| `VIEW_MODE` | `None` | how the view page opens, `Some(FormMode::Page)` say; as `FORM_MODE` when `None` |
| `presets()` | none | columns the server fills on create, such as the user's team |
| `infolist()` | `None` | a read-only view page |
| `actions()` | none | see [Actions](./actions) |
| `bulk_delete()` | `None` | `Some(rule)` adds a bulk delete for the users the rule allows |
| `export()` / `import()` | off | built-in CSV and XLSX export and import |
| `search_title()` / `search_subtitle()` | `None` | what global search shows for a record; the title is also the record's `title` |
| `pages()` | list and form | the resource's own screens, see [Pages](./pages) |

A preset keeps a column out of the user's hands. Here every new category lands in the user's team:

```rust
fn presets() -> Vec<Preset<Category, User>> {
    vec![Preset::new(Category::team_id, |user: &User| user.team_id)]
}
```

A read-only resource (`const READONLY: bool = true;`) lists, shows and deletes its records by its policy, and
its actions run as usual, but `can.create` and every record's `can.update` are false, and creating, editing,
uploading to and syncing its form answer `403`, as do import and linking records to one of its records.

To keep deleted records in a trash, return the soft-delete column from `Scoped`. The panel then adds
restore and force delete:

```rust
fn deleted_at() -> Option<Column<Product, Option<Timestamp>>> {
    Some(Product::deleted_at)
}
```

::: warning
`Panel::resource` stops the app at startup if a required column comes from neither a form field nor a
preset: the resource couldn't create a record.
:::

## Form

The form decides what users can enter. Each field is typed by its column, so `TextInput::new(Product::sku)`
only compiles for a text column. Validation runs on the server, and a `422` names the field:

```rust
fn form() -> Form<Product, User> {
    Form::new()
        .field(TextInput::new(Product::sku).label("SKU").required().max_length(32).unique())
        .field(TextInput::new(Product::name).label("Name").required().max_length(255))
        .field(RelationshipSelect::new(Self::category()).label("Category").required())
        .field(NumberInput::new(Product::price).label("Price").required().min(0).default(0))
        .field(Select::new(Product::status).label("Status").required())
        .field(Toggle::new(Product::active).label("Active"))
        // Text in Markdown, and files.
        .field(MarkdownEditor::new(Product::description).label("Description"))
        .field(ImageUpload::new(Product::photo).label("Photo").max_size(1_048_576))
        .field(FileUpload::new(Product::spec_sheet).label("Spec sheet").accept(&[".pdf", ".txt"]))
}
```

| Field | Column type |
| --- | --- |
| `TextInput`, `MarkdownEditor`, `RichEditor`, `CodeEditor` | `String`, `Option<String>` |
| `NumberInput` | `i32`, `i64`, `f64` and their `Option` |
| `Toggle` | `bool` |
| `DatePicker` | `civil::Date`, `Option<civil::Date>`: a day, `2026-12-07`, see [Dates](#dates) |
| `DateTimePicker` | `Timestamp`, `Option<Timestamp>`: a moment, ISO 8601 in UTC, see [Dates](#dates) |
| `Select`, `Select::optional` | an enum that implements `kabinet::options::Options` |
| `RelationshipSelect` | a foreign key, see [Relationships](#relationships) |
| `CheckboxList` | `Option<serde_json::Value>` (a JSON column), see [Checkbox list](#checkbox-list) |
| `Password` | `PasswordHash`, `Option<PasswordHash>`, see [Password](#password) |
| `FileUpload`, `ImageUpload` | `Option<String>`: the column keeps the stored file |

A `RichEditor`'s value is HTML, and only the editor's markup is kept: `p`, `br`, `strong`, `em`, `u`, `s`, `code`,
`pre`, `blockquote`, `h2`, `h3`, `ul`, `ol`, `li`, `hr`, `a` with its `href`, and tables (`table`, `caption`,
`colgroup`, `col`, `thead`, `tbody`, `tfoot`, `tr`, `th`, `td`, with `colspan`, `rowspan` and `span`). Anything else
is removed when it is saved and when it is sent, so HTML that reached the column another way never reaches the
browser. An element that isn't kept loses its tag and keeps its content (`<div><p>x</p></div>` becomes `<p>x</p>`);
`script`, `style` and the other elements below go with their content. A URL keeps only `http`, `https`, `mailto`
or a relative address.

For HTML another editor writes, a field takes one of:

- `.allow(&["div", "span"], &["class"])`: the editor's markup plus these elements, and these attributes on every
  element it keeps.
- `.disallow(&["img"], &["style"])`: a wide set of safe HTML (`kabinet::markup::WIDE_ELEMENTS` and
  `WIDE_ATTRIBUTES`: layout, text, tables, images, `class`, `style`, `id`…) minus these.
- `.raw()`: the HTML exactly as given, never cleaned. Use it only for text trusted users write: the panel's own
  display still drops what can run, but anything else that reads the column gets the HTML as stored.

Taking two of them stops the app at startup, naming the field. So does allowing markup that runs or loads
something: `script`, `style`, `iframe`, `object`, `embed`, `form`, `input`, `textarea`, `button`, `link`, `meta`,
`base`, any `on…` attribute, `srcdoc`, `formaction` and `xlink:href`. A field with none of them takes the panel's
default, `Panel::new().rich_text(Markup::disallow(&["img"], &[]))` (also `Markup::allow` or `Markup::raw()`); with
none set there either, the editor's markup. The client learns what a field keeps from `props.markup`
(`{"elements": [...], "attributes": [...]}`, sorted, lowercase), sent only when it differs from the editor's
markup, or `props.raw`.

`Panel::new().rich_text_component("kabinet/TinyMce", json!({ "license_key": "gpl" }))` is the editor of every
`RichEditor` without its own `.component(…)`: it is named and gets its props the same way, and the field's own
component wins.

A `CodeEditor` keeps its text exactly as typed; `.language("json")` is a hint for
highlighting, not checked.

A field, column, filter or entry without `label()` is labelled from its key: `unit_price` is "Unit price".
Any field takes `.helper_text("As printed on the box.")`, a hint shown under it.
`.full_width()` gives a field the form's whole width instead of the column the other fields share, such as a rich text editor.
A file field takes 10 MB unless it sets `max_size()`, and a `FileUpload` needs `accept()`: without it the
app stops at startup, since the field would refuse every file. Uploads no save took are deleted after a
day (`kabinet:prune-uploads`).

A file field keeps its files on the panel's disk, the default storage disk, unless it names another:
`.disk("archive")`, a disk of `config.filesystems`. `.disk_for(|product: &Product| ...)` picks one per record,
such as a tenant's (`None`: the panel's); it must pick the same disk for a record every time, since the column
keeps only the file, not its disk. Uploads always wait on the panel's disk: a save copies the file onto the
field's disk and deletes the panel's copy once it commits. Serving the file, replacing it and deleting the
record for good use the field's disk.

```rust
config.filesystems.add_disk("archive", LocalDisk::new("storage/app/archive"));
```

`.directory("dealers/avatars")` puts the field's new files in a folder of their own on its disk, each at
`dealers/avatars/{upload id}`. The column keeps the whole place, so files saved before still open from where they are.

An `ImageUpload` limits the image's size with `.dimensions(max_width, max_height, ratio)`, each `None` for any,
read from the image's header on upload: `.dimensions(Some(200), Some(200), Some(1.0))` takes a square of at most
200 × 200. A pixel off the ratio either way still fits. A wrong size is refused with "The image must be at most
200 pixels wide." (or high), a wrong shape with "The image must have a width to height ratio of 1.".

A `Select` takes its options from the enum, so the labels live in one place:

```rust
impl Options for ProductStatus {
    const OPTIONS: &'static [(Self, &'static str)] =
        &[(Self::Draft, "Draft"), (Self::Published, "Published"), (Self::Archived, "Archived")];
}
```

Some fields only make sense for certain values of another field. A field can show itself and change its
options in the browser, and the server checks the same rules on save:

```rust
Select::optional(Product::status_reason)
    .label("Reason")
    .required()
    .depends_on(&["status"])
    .visible_when(Expr::field("status").is_in(Expr::value([Draft, Archived])))
    .when_hidden(|_| None)
    .options_when("status", Draft, &[PendingReview, MissingPhotos])
    .options_when("status", Archived, &[Discontinued, Seasonal])
```

A field `visible_when` hides takes no part in a save: it isn't checked, so a hidden `required` never blocks a
save, input sent for it is ignored, and what it holds stays. `.when_hidden(|record| …)` says what a save writes
instead while it is hidden, as the field's value type, for the record saved (`None` on create), written as is,
unchecked: above, `|_| None` clears the reason once a product is published. `CheckboxList` takes it too; a file
or many-to-many field always keeps its file or links.

A field reads its value with `.value(|record| …)` instead of its column, as the field's value type: such as a
heading the form shows from the title, `TextInput::new(Article::heading).value(|article: &Article|
Some(article.title.to_uppercase()))`. Only the read: a save still writes the field's column. `CheckboxList` takes it
too; a field over a related record (`of`) can't.

A field is unique within a group of rows with `unique_where`: a code once per classifier, the classifier being
another field of the form. Call it once per column. It reads the form's values as the record will hold them,
so an update that sends only the code checks it in the record's classifier, and one that sends only the
classifier re-checks the stored code there. A column that is no field of the form counts as null.

```rust
.field(TextInput::new(Item::code).required().unique_where(Item::type_id))
```

A check over several fields is a form rule. It runs after every field's own rules pass, with the form's values
as the record will hold them (the record's, under what was sent) and the record (`None` on create), and
answers the problems by field key. Several rules all run, and their problems come back as one `422`:

```rust
fn no_cycle<'a>(values: &'a Map<String, Value>, item: Option<&'a Item>) -> BoxFuture<'a, InvalidInput> {
    Box::pin(async move {
        let mut invalid = InvalidInput::new();
        if item.is_some_and(|item| values.get("parent_id") == Some(&json!(item.id.to_string()))) {
            invalid = invalid.with("parent_id", "An item can't be its own parent.");
        }
        Ok(invalid)
    })
}

Form::new().field(/* … */).rule(no_cycle)
```

A form rule doesn't run for live validation of single fields, only when the form is saved.

::: tip
When a field's state needs the database, use `Form::synced(field, &["supplier_id"], rule)` instead. The
server decides the state (`FieldState::fixed(false)`, `FieldState::required()`) while the user types, and
again on save.
:::

### Dates

A `DatePicker` edits a day (`table.date("placed_on")`, a `civil::Date` column), a `DateTimePicker` a moment
(`table.timestamp("shipped_at")`, a `Timestamp` column):

```rust
.field(DatePicker::new(Order::placed_on).label("Placed on"))
.field(DateTimePicker::new(Order::shipped_at).label("Shipped at"))
```

A day is `YYYY-MM-DD`, a real calendar date, never shifted by a time zone; anything else is "The Placed on
field must be a date (YYYY-MM-DD)." A moment is ISO 8601 in UTC with `Z`, such as `2026-12-07T08:15:30Z`.
It takes any fraction of a second and keeps the second: the column stores it, and every record shows it,
without the fraction. An offset other than `Z` is "The Shipped at field must be a date and time (ISO 8601
in UTC)." The client shows a moment, and takes it, in the user's time zone, or the panel's when the app
sets one (see [Time zone](./index#time-zone)).

A moment can name its own IANA zone, which wins over the panel's for every user. It changes only how the
client shows and takes the moment; the value stays in UTC:

```rust
.field(DateTimePicker::new(Order::shipped_at).label("Shipped at").timezone("Europe/Kyiv"))
.column(DateColumn::new(Order::shipped_at).label("Shipped at").timezone("Europe/Kyiv"))
.entry(DateEntry::new(Order::shipped_at).label("Shipped at").timezone("Europe/Kyiv"))
.filter(DateRangeFilter::new(Order::shipped_at).label("Shipped at").timezone("Europe/Kyiv"))
```

Only a `Timestamp` column takes `timezone`: on a day's column or entry it doesn't compile, and on a range
of days it panics. A name that isn't in the time zone database, spelled as it is there, panics at startup:
"Time zone `Kyiv`: expected an IANA name, such as `Europe/Kyiv` or `UTC`." On a custom source's
`DateColumn::key` or `DateEntry::key`, `timezone` makes the value a moment, as `.time()` does.

### Your own component

A field can be rendered by a component of your frontend instead of the built-in one. Name it
`vendor/Component`, so it never clashes with a built-in, and pass the props it needs:

```rust
NumberInput::new(Product::quantity).label("Quantity").required().min(0)
    .component("acme/Stepper", json!({ "step": 5 }))
```

The component gets its props next to the field's own (`label`, `required`, `min`); where both name the same
prop, the field's wins. The server still checks the value as this field: the component changes how the field
looks, not what it accepts. It panics on another name. File fields have no `component`: the client finds their uploads by the
built-in component. The component starts from the field's `default`, or empty; register it on the
frontend (see Frontend → Your own components).

Table columns and infolist entries take `component` the same way, such as a price shown as money:

```rust
NumberColumn::new(Product::price).label("Price").sortable().summarize(Summary::Sum)
    .component("acme/Money", json!({ "currency": "EUR" }))
```

The cell gets the record's value as before, and the column still sorts, searches, filters and sums as the
column it was built from. `FileEntry` and `ImageEntry` panic on `component`: the client links their files by
the built-in component.

### Repeater

A `Repeater` keeps a list of rows in one JSON column, such as a supplier's contacts. Declare the column as
`Option<serde_json::Value>` (`table.json("contacts").nullable()`), and the row fields as named inputs:

```rust
Repeater::new(Supplier::contacts)
    .label("Contacts")
    .field(TextInput::named::<String>("name").label("Name").required().max_length(100))
    .field(TextInput::named::<String>("phone").label("Phone"))
    .field(Toggle::named::<bool>("primary").label("Primary"))
    .max_items(5)
```

`inline()` puts a row's fields on one line, like a table's, their labels once above the rows; a narrow screen
stacks them again.

A record shows the rows with every row field's key, in order, a missing one `null`; a NULL column is `[]`.
A save stores only the row fields' keys, and `null` stores no rows. The server checks the list first
(`required`, `min_items`, `max_items`), then each row by its fields, as on a create; a row's error is keyed
`contacts.0.name`. A row field that isn't required accepts `null`.

Row fields are `TextInput`, `MarkdownEditor`, `NumberInput`, `DatePicker`, `DateTimePicker`, `Select` or
`Toggle` (`DatePicker::named::<Option<Date>>("due")`), with a `component` if you
like. Other fields, and `visible` or `readonly` on a row field, don't compile; `visible_when`, `depends_on` and
`default` on a row field panic at startup.

### Checkbox list

A `CheckboxList` ticks several of fixed options, such as a role's permissions. Its value is a JSON list of the
ticked options' values; declare the column as `Option<serde_json::Value>` (`table.json("permissions").nullable()`):

```rust
CheckboxList::new(Role::permissions)
    .label("Permissions")
    .options([("orders.view", "View"), ("orders.update", "Update")])
```

Options are `(value, label)` pairs, an enum's `Options` (`.options(Channel::OPTIONS)`), or
`CheckboxOption::new("orders.view", "View").group("Orders")`: options of one group sit together under its
name. `.options_from(|| ...)` reads them again on each request; it is synchronous, so options from the
database come from a cache the app keeps. `CheckboxList::named("channels")` is one in an action's form.

A record shows a NULL column as `[]`, and each value as a string. The server takes only a list of option
values, each once; anything else is "The Permissions field must be a list of the options." `required` needs
at least one ticked.

### Password

A `Password` sets a new password. Declare the column as `PasswordHash` with `#[serde(skip)]`, so the hash
never leaves the server:

```rust
Password::new(User::password).label("Password")
```

A record's value is always `null`. A save takes a string of at least 8 characters (characters, not bytes)
and stores its hash; `null` or `""` keeps the password there is. Anything else is "The Password field must
be at least 8 characters." Add `required()` where a blank password must not pass, such as a create.

`.min_length(12)` changes the minimum (`props.minLength`); `0` takes any, such as another service's token.
`.multiline()` edits it in a textarea that keeps line breaks (`props.multiline`), for a PEM key, say.

## Table

The table is the resource's list. Columns are typed like fields; mark the ones users may sort and search:

```rust
fn table() -> Table<Product, User> {
    Table::new()
        .column(TextColumn::new(Product::sku).label("SKU").sortable().searchable())
        .column(TextColumn::new(Product::name).label("Name").sortable().searchable())
        .column(TextColumn::relationship(Self::category()).label("Category"))
        .column(NumberColumn::new(Product::price).label("Price").sortable().summarize(Summary::Sum))
        .column(BadgeColumn::new(Product::status).label("Status"))
        .column(BooleanColumn::new(Product::active).label("Active"))
        // Options.
        .per_page_options([10, 25, 50, 100])
        .refresh(60)
}
```

| Column | Shows |
| --- | --- |
| `TextColumn` | text; `TextColumn::relationship` shows the related record's title, `TextColumn::to_many` the related records' |
| `NumberColumn` | a number; `.summarize(Summary::Sum)` or `Summary::Avg` adds a total over the filtered rows, `.summarize_as(Summary::Sum, "Total")` names it (`Total 33 695`), `SummaryLabel::Hidden` shows the value alone (`33 695`) |
| `BooleanColumn` | yes or no |
| `BadgeColumn` | an `Options` enum, by its label |
| `DateColumn` | a day (`civil::Date`), or a moment (`Timestamp`) in the user's time zone: the column's type decides |

The view page's `DateEntry::new(Order::shipped_at)` shows a day or a moment the same way.
`HtmlEntry::new(Supplier::about)` shows a `RichEditor`'s HTML formatted, cleaned as the editor's value is when sent:
an entry over the field's column keeps what the field keeps, unless it takes its own `allow`, `disallow` or `raw`.

Any column takes `.width("8rem")`. `.refresh(60)` reloads the rows every 60 seconds.

`.searchable(false)` hides the search box though columns are searchable, and the resource gives no global search
hits; pickers that list it still search. `.filters_dropdown(true)` puts the filters behind a Filters button
(`filters_dropdown: true` in the schema), `false` above the table; without it, as the panel's
[`filters_dropdown`](./index#filters) says. `.actions_column(true)` shows View, Edit and Delete buttons on each row,
next to its actions, and a click on the row opens nothing (`actions_column: ["view", "edit", "delete"]` in the
schema), `.actions_column_buttons([RowButton::Edit])` only those, `false` opens rows on a click; without it, as
the panel's [`actions_column`](./index#actions-column) says. With the table's own column, `.actions_menu(true)`
puts its buttons in the row's ⋯ menu instead of icons (`actions_menu: true`).

::: tip
Only the sorts and filters the table declares are accepted. Anything else is a `422`, so a crafted
request can't sort or filter by a column you didn't expose.
:::

### Display

`display` gives the text the frontend shows instead of a value, in list rows and on the view page:

```rust
NumberColumn::new(Product::quantity).label("Quantity").sortable()
    .display(|_: &Value, product: &Product| match product.quantity {
        0 => "Out of stock".to_owned(),
        quantity => format!("{quantity} in stock"),
    })
```

The closure gets the value the row carries (JSON) and the record; return a `String`, or an `Option<String>`
where `None` means no text. The row keeps the value: sorting, summaries, filters, search and export use
it, and the text goes in the record's `display`, beside its `values` (`{ "quantity": "3 in stock" }`, absent when
there's none).
Relationship columns, columns with a `component`, and infolist entries take `display` too; `FileEntry` and
`ImageEntry` panic on it. A column hidden from the user takes its text with it. Call `visible` last.

### Links

`url` shows a value as a link to the address its closure gives for the record, in a new tab;
`url_in_same_tab` opens it in the same one:

```rust
TextColumn::new(Client::email).url(|client: &Client| format!("mailto:{}", client.email))
TextColumn::new(Client::name).url_in_same_tab(|client: &Client| client.archived.then(|| format!("/archive/{}", client.id)))
```

Return a `String`, or an `Option<String>` where `None` means no link for that record. An address is `http(s)`,
`mailto:`, `tel:` or one on this site (`/…`, not `//…`); any other, such as `javascript:…`, is a bug in the app,
and reading the record panics, naming the column. Rows and the view page carry the links under `urls`, beside
`values` (`{ "email": { "url": "mailto:…", "new_tab": true } }`, absent when there's none). Relationship and
computed columns and infolist entries take `url` too.

### Computed columns

A Repeater's rows show on the view page as a `TableEntry`: one value per row key, each a `TextEntry`,
`NumberEntry`, `DateEntry` (`.time()` for a moment), `BooleanEntry` or `BadgeEntry` made with `key`. Its value is the rows, `[]` when there are none.
It hides with the Repeater field, and takes `visible` of its own:

```rust
.entry(
    TableEntry::new(Order::lines)
        .label("Lines")
        .entry(TextEntry::key("product").label("Product"))
        .entry(NumberEntry::key("quantity").label("Quantity"))
        .entry(BadgeEntry::key::<Unit>("unit").label("Unit")),
)
```

A computed column has no column in the database: its closure works the value out per record.

```rust
.column(BooleanColumn::computed("on_sale", |product: &Product| {
    product.status == ProductStatus::Published && product.active
}).label("On sale"))
```

`TextColumn`, `NumberColumn` and `BooleanColumn` (and `TextEntry`, `NumberEntry`, `BooleanEntry` in an
infolist) have `computed`; the closure returns what the column shows, such as `bool` for a `BooleanColumn`.
The value is in list rows and on the view page only, not in the form's record. It takes `label`, `width`,
`display` and `visible`, and has no `searchable` or `summarize`.

The database has no column to sort or filter by, so a computed column does both by your own query: an
`Order` for `sortable_by`, and a filter's `computed` with the `Condition` for the checked value.

```rust
fn on_sale_is(on: bool) -> Condition {
    if on {
        db::all([Product::status.eq(ProductStatus::Published), Product::active.eq(true)])
    } else {
        db::any([Product::status.ne(ProductStatus::Published), Product::active.eq(false)])
    }
}

Table::new()
    .column(BooleanColumn::computed("on_sale", on_sale).label("On sale")
        .sortable_by(|direction| db::expr(on_sale_is(true)).order(direction))
        .filter("on_sale"))
    .filter(BooleanFilter::computed("on_sale", on_sale_is).label("On sale"))
```

`?sort=-on_sale` orders by your `Order`, then by key as any sort. `filter[on_sale]=maybe` is still a `422`:
the filter checks the value as its kind does and only then calls your closure, whose condition joins the
query as one group, inside the user's scope. A plain `sortable()` on a computed column doesn't compile,
nor does a filter on a column it doesn't have; without `sortable_by`, `?sort=on_sale` is a `422` like any
unknown sort. Any column takes `sortable_by` for an order of your own.

A related title sorts too: `TextColumn::relationship(Self::category()).sortable()` orders by
`(select name from categories where categories.id = products.category_id)`, a record without one where the
database puts nulls, and `default_sort("category.name", Direction::Asc)` names it. The subquery goes through
the related scope, so a related record the user can't see sorts as null, as its cell shows no title. A to-many column
(`TextColumn::to_many`) has no `sortable`: a row has many titles.

A value that needs the database, such as a customer's number of orders, comes from `computed_page`: its
closure gets the whole page of records at once, so one query serves every row. It returns one value per
record, in their order; the sort is a count subquery.

```rust
fn order_counts(customers: &[Customer]) -> BoxFuture<'_, Vec<i64>> {
    Box::pin(async move {
        let ids: Vec<i64> = customers.iter().map(|customer| customer.id).collect();
        let owners = Order::query().filter(Order::customer_id.is_in(ids)).pluck(Order::customer_id).await?;
        Ok(customers.iter().map(|c| owners.iter().filter(|&&id| id == c.id).count() as i64).collect())
    })
}

.column(NumberColumn::computed_page("orders", order_counts).label("Orders").sortable_by(|direction| {
    if direction == Direction::Asc { Customer::orders.count().asc() } else { Customer::orders.count().desc() }
}))
```

## Filters and search

Filters narrow the list. Add one per column you want to filter by; its key is the column name:

```rust
Table::new()
    // …columns…
    .filter(BooleanFilter::new(Product::active).label("Active"))
    .filter(SelectFilter::new(Product::status).label("Status"))
    .filter(SelectFilter::relationship(Self::category()).label("Category"))
    .filter(RangeFilter::new(Product::price).label("Price"))
    .filter(DateRangeFilter::new(Order::placed_on).label("Placed on"))
```

A `DateRangeFilter` takes `filter[placed_on][from]=2026-12-01&filter[placed_on][before]=2026-12-08`: `from`
inclusive, `before` exclusive, either may be left out, and a blank one is none. On a `civil::Date` column
the ends are days; on a `Timestamp` column moments, ISO 8601 in UTC (the schema says `time`), which the
client works out from the days a user picks in their time zone. A bad end is a `422` on `filter.placed_on`:
"Must be a date (YYYY-MM-DD).", "Must be a date and time (ISO 8601 in UTC).", or "Unknown range end `to`;
use from or before."

`query` replaces a filter's own condition (`column = value`, or the range) with yours, for the value the filter
has checked: `BooleanFilter::new(Product::active).query(|on| ...)`, `SelectFilter::new(..).query(|option| ...)`,
`RangeFilter::new(..).query(|min, max| ...)`. `computed(key, query)` on each makes a filter with no column of
its own, such as for a computed column.

A `TextFilter` is a text field: by default the column must equal the text (a `String` or `Option<String>`
column); `query` matches it your own way, such as a phone number normalized and looked up exactly. The value
arrives trimmed; a blank one is a `422`, "Must be text.", and a blank field sends none.

```rust
.filter(TextFilter::new(Client::phone).label("Phone").query(|phone| Client::phone.eq(e164(&phone))))
```

A `RangeFilter` takes `filter[price][min]=100&filter[price][max]=500`, either end may be left out. Its ends
are whole numbers as JSON writes them: `1.5`, `1e2` or `007` is a `422`, "Must be a number.". On a `Decimal`
column, `.decimal()` takes a fractional part too (`9.99`, not `.5` or `1.`), compared as a decimal, so no digit
is lost; the schema says `decimal`:

```rust
.filter(RangeFilter::new(Invoice::total).decimal().label("Total"))
```

`.default(value)` starts a filter on a value: an option, `true`, a range's `json!({ "min": 5 })`;
`.default_with(|| …)` asks on every request. `.required()` after it keeps it from being cleared: without a value
the list takes the default, so a link or an export without the filter shows the same rows. A required filter
without a default fails the panel's check at startup. Both come from the `FilterDefault` trait:

```rust
use kabinet::table::FilterDefault;

.filter(SelectFilter::new(Order::status).label("Status").default(OrderStatus::Paid).required())
```

To put a filter in a column's header instead of the filter bar, name it on the column:

```rust
.column(BadgeColumn::new(Product::status).label("Status").filter("status"))
```

`edit(key)`: the user can change the form field `key` from the cell (a pencil opens it with the fields that
depend on it).

The search box covers every column marked `.searchable()`, the related title included. `Table::search`
replaces that with your own condition for the term, such as an exact lookup on an indexed column picked by what
the term looks like; the table is then searchable without `.searchable()` columns. The condition is one group,
so its `OR` doesn't escape the filters:

```rust
Table::new().search(|term| match term {
    term if term.contains('@') => Client::email.eq(term),
    term => db::any([Client::phone.eq(e164(term)), Client::code.eq(term)]),
})
```

`Table::query` changes the list's query after its search, filters and sort, given the filter values as the
client sends them (defaults filled in): a computed column then reads what it eager loaded, narrowed by a filter,
in one query for the page:

```rust
Table::new().query(|clients, filters| {
    let project = filters.get("project").and_then(Value::as_str).and_then(|key| key.parse::<i64>().ok());
    clients.with(Client::managements.query(move |managements| managements.filter(Management::project_id.eq(project))))
})
```

A custom source searches by itself: `search` and `query` on its table fail the panel's check at startup.

Global search
across resources shows the table columns whose keys you return from `search_title()` and
`search_subtitle()`, a related title too:

```rust
fn search_title() -> Option<&'static str> {
    Some("number")
}

fn search_subtitle() -> Option<&'static str> {
    Some("customer.name")
}
```

A key that isn't a column of the table fails the panel's check at startup. A column hidden from the user
leaves its title or subtitle out of their hits.

The title is also every record's `title` in the API (a list row, the record, its view page), so the UI can
name it, such as in a breadcrumb or a confirm dialog. Without `search_title()`, or with its column hidden from
the user, records have no `title`.

## Access

Access is checked on the server only. Write the rules as a Laravel `#[policy]`:

```rust
pub struct ProductPolicy;

#[policy]
impl ProductPolicy {
    pub fn view_any(_: &User) -> bool { true }
    pub fn view(user: &User, product: &Product) -> bool { user.team_id == product.team_id }
    pub fn create(user: &User) -> bool { user.role != Role::Viewer }
    pub fn update(user: &User, product: &Product) -> bool { user.team_id == product.team_id && user.role != Role::Viewer }
    pub fn delete(_: &User, product: &Product) -> Access {
        if product.quantity > 0 { Access::deny("Products in stock can't be deleted.") } else { Access::allow() }
    }
}
```

Then call the policy from the resource, one ability at a time:

```rust
async fn can_view_any(user: &User) -> laravel::Result<bool> {
    user.can(ProductPolicy::view_any, ()).await
}

async fn authorize(user: &User, ability: Ability, product: &Product) -> laravel::Result<()> {
    match ability {
        Ability::View => user.authorize(ProductPolicy::view, product).await,
        Ability::Update => user.authorize(ProductPolicy::update, product).await,
        Ability::Delete | Ability::Restore | Ability::ForceDelete => user.authorize(ProductPolicy::delete, product).await,
    }
}

async fn can_create(user: &User) -> laravel::Result<bool> {
    user.can(ProductPolicy::create, ()).await
}
```

::: warning
`Scoped::scope` must select exactly the records `view` allows. Every list, lookup and option goes through
the scope, so a record outside it is simply not found.
:::

To hide a field, column or filter from some users, give it a rule on the user. To show a field but keep
some users from changing it, make it read-only:

```rust
.field(NumberInput::new(Product::quantity).label("Quantity").visible(|user: &User| user.role != Role::Viewer))
.field(NumberInput::new(Product::price).label("Price").readonly(|user: &User| !user.is_editor()))
```

A hidden field is gone from the schema, the rows, the records, sorting, search and filters, and its input
is ignored. A read-only field is shown, and its input is dropped.

::: tip
Call `.visible` and `.readonly` last, after the field's other options.
:::

## Relationships

A `Relationship` is a belongs-to: a foreign key and the title column of the related resource. One value
backs the form field, the table column and the filter, so all three offer only the records the user may see:

```rust
impl ProductResource {
    fn category() -> Relationship<Product, CategoryResource> {
        Relationship::new(Product::category_id, Category::name)
    }
}
```

A relationship can be optional and narrowed by another field. Here the supplier list follows the chosen
category:

```rust
fn supplier() -> Relationship<Product, SupplierResource, Option<Uuid>> {
    Relationship::new(Product::supplier_id, Supplier::name).depends_on(Product::category_id, Supplier::category_id)
}
```

The form's field and the related column needn't share a name: `.depends_on(Transfer::to_type_id, Item::type_id)`
narrows the items by `items.type_id` to the value of `to_type_id`, which is what the schema's `depends_on` names.

`scope` narrows what may be picked further, past the related scope: the options, and the check on save. A record
that already points outside it keeps showing its title, and must be repointed when the field is saved:

```rust
Relationship::new(Product::category_id, Category::name).scope(|_: &User, query| query.filter(Category::active.eq(true)))
```

The related side of a relationship is any `Scoped`, not only a registered resource. For a model with no resource,
seen only through its owner, write a `Scoped` whose `scope` returns the query as it is: the owner's own scope
already decides who sees the record that points to it.

```rust
pub struct Units;

impl Scoped for Units {
    type Model = Unit;
    type User = User;

    fn query() -> Builder<Unit> { Unit::query() }
    fn scope(_: &User, query: Builder<Unit>) -> Builder<Unit> { query }
}
```

To pick several records of a many-to-many relation, use `RelationshipSelect::multiple` with the scope of the
related records (`S`), the relation and its title column. The field's value is the linked records' keys; a save
links the records picked and unlinks the rest, once the record itself is saved.

```rust
.field(RelationshipSelect::multiple::<ProductResource, _>("products", Supplier::products, Product::name).label("Products"))
```

The form shows, and a save unlinks, only records the related scope lets the user see: a link to a record they
can't see stays. A save without the field leaves the links as they are. `.scope(|user, query| …)` narrows what
may be linked, as a `Relationship`'s does.

A morph-to-many relation, a link table that several models share, works the same way with
`RelationshipSelect::morph_to_many`, named as Laravel names it: `"categorizable"` reads the `categorizables`
table, whose rows hold the record's morph name (`categorizable_type`), its key as text (`categorizable_id`) and
the category's key (`category_id`). As text, integer and UUID keys share the table. A relation manager lists the
same relation with `ToMany::morph_to_many::<Category>("categories", "categorizable")` in `relations`.

```rust
.field(RelationshipSelect::morph_to_many::<CategoryResource, _>("categories", "categorizable", Category::name).label("Categories"))
```

A table shows a to-many relation with `TextColumn::to_many`: the row's `products.name` is the list of the titles
the related scope lets the user see, ordered by title (`[]` for none), loaded for the whole page in one query.
`searchable` matches a row when any of those titles does.

```rust
.column(TextColumn::to_many::<ProductResource, _, _>("products", Supplier::products, Product::name).label("Products").searchable())
```

The other direction, a category's products, is a relation manager: a table limited to the parent record.
Put it on the parent's edit page, or its view page (below the infolist):

```rust
// In `impl Resource for CategoryResource`.
fn pages() -> ResourcePages {
    let products = Block::table(ProductResource::NAME).record_filter("category_id");
    ResourcePages { edit: vec![Block::form(Self::NAME), Block::tabs([("Products", vec![products])])], ..ResourcePages::new(Self::NAME) }
}
```

A relation in `relations` narrows its records past the related resource's scope with `ToMany::scope`, a condition
on the related model for the user: the relation manager lists only those, and only those may be linked to the
record. Its user type is the panel's; another one fails every request through the relation, rather than list
what the scope would hide.

```rust
fn relations() -> Vec<ToMany<Product>> {
    vec![ToMany::many_to_many("suppliers", Product::suppliers).scope(|_: &User| Supplier::active.eq(true))]
}
```

A table may open its records differently from the resource's `FORM_MODE`: `form_mode` applies to the records it
opens, their edit form and its **+ New**. Orders can open as pages from their own list and in a drawer from a
customer's page: `Block::table(OrderResource::NAME).record_filter("customer_id").form_mode(FormMode::Drawer)`.

The view page may open apart from the form: with `VIEW_MODE = Some(FormMode::Page)` and `FORM_MODE = FormMode::Drawer`
a customer's card is a page, and its **Edit** opens the form in a drawer over it; after a save the card under it
reloads. A table's `view_mode` does the same for the records it opens:
`Block::relation("orders", OrderResource::NAME).view_mode(FormMode::Page).form_mode(FormMode::Drawer)`.

Every row of a `Block::relation` is the page record's, so its table leaves out the column of the has-many's
foreign key (`customer_id`), if it has one. `column_keys` picks the columns instead, in order:
`Block::relation("orders", OrderResource::NAME).column_keys(["number", "total"])`. A morph-many's type and id
columns stay unless `column_keys` leaves them out.

::: tip
On the wire, every key is an opaque string, whether the column is an integer or a UUID.
:::

### A column of a related record

A field may edit a column of the record's has-one or morph-one related record: `of` turns a field of the related
model's column into one of the record's, keyed `relation.column`, with the relation's name and method. The form
reads it from the related record and writes it there after saving the record; a record without one gets it made,
tied to the record (its foreign key, and a morph's type). Fields of one relation go in one save.

```rust
#[model]
pub struct Client {
    pub id: i64,
    pub email: String,
    #[morph_one(ClientInfo::client)]
    pub info: MorphOne<Option<ClientInfo>>,
}

Form::new()
    .field(TextInput::new(ClientInfo::surname).label("Surname").required().of("info", Client::info))
    .field(TextInput::new(ClientInfo::name).label("Name").of("info", Client::info))
    .field(TextInput::new(Client::email).label("Email"))
```

The field is `info.surname` on the wire. Its rules are the form's: a new record's related one is made only from
what the form sends, so the related column's `NOT NULL` doesn't make the field required. `of` takes a has-one or
morph-one relation, one level deep; fields naming one relation over two models fail at startup. A field with
`unique`, `when_hidden` or `value`, which mean the record's own columns, can't be one.

## Record pages

A record may have pages besides its view and edit pages, built of the same blocks as the view page:
`/resources/clients/5/finance`.

```rust
use kabinet::RecordPage;

fn record_pages() -> Vec<RecordPage<Client, User>> {
    vec![
        RecordPage::new("finance", "Finance", vec![
            Block::infolist(Self::NAME),
            Block::relation("payments", PaymentResource::NAME),
        ])
        .authorize(|user: &User, client: &Client| user.team_id == client.team_id),
    ]
}
```

Nothing links to a record page by itself: an action opens it, so you decide who sees the way there and where:
`Effect::open_page::<ClientResource>(&client, "finance")`.

Its address can still be typed, so the page checks for itself: who may view the record may open it, and
`authorize` narrows that further (a 403 otherwise). A name is lowercase letters, digits, `_` and `-`, and not
`index`, `create`, `view` or `edit` (`RecordPage::new` panics); a name there twice fails the startup check. Its
tree is in the schema's `pages` under its name, so other modules add tabs and blocks to it as to any page; the
schema lists the pages in `record_pages`. Without an infolist, the page reads the record's values as `{}`.

## Extending from another module

In a modular app, one module owns a resource and others add to it, without the owner knowing about them.
Each other module calls `Panel::extend`:

```rust
panel.extend::<ManagerResource>(|extension| extension
    .field(TextInput::new(Manager::phone_ext))
    .column(TextColumn::new(Manager::phone_ext))
    .action(Action::record("call", call)))
```

What a module adds goes after the resource's own fields, columns, filters and actions, unless the resource places
it itself (`Form::extension_fields`, `Table::extension_columns`, `Table::extension_filters`).

A module can also add blocks to the end of the resource's pages (`index`, `create`, `view`, `edit`), such as a
relation manager of its own resource. The relation it lists comes along, as in `relations`:

```rust
panel.extend::<DealerResource>(|extension| extension
    .relation(ToMany::morph_many("commissions", Dealer::commissions))
    .blocks("edit", [Block::relation("commissions", CommissionResource::NAME).form_mode(FormMode::Drawer)]))
```

Or a tab at the end of the resource's tabs, when the resource names them. `sort` orders the added tabs among
themselves; the name stays on the server:

```rust
// ClientResource
fn pages() -> ResourcePages {
    ResourcePages {
        edit: vec![Block::form(Self::NAME), Block::tabs([("Phones", vec![/* ... */])]).name("client")],
        ..ResourcePages::new(Self::NAME)
    }
}

// another module
panel.extend::<ClientResource>(|extension| extension
    .relation(ToMany::has_many("orders", Client::orders, Order::client_id))
    .tab("client", "Orders", vec![Block::relation("orders", OrderResource::NAME)], 20))
```

Tabs of one name on several pages (`view` and `edit`) all get the tab.
To put the added tabs in the middle of its own, the resource places them by hand, in any tabs block; tabs of that
name then don't also get them at the end:

```rust
Block::tabs([("Phones", vec![/* ... */]).into(), Block::extension_tabs("client"), ("Groups", vec![/* ... */]).into()])
```

A module may extend a resource before it is registered, or one that never is. Added items pass the same access
checks as the resource's own. A key the resource or another module already uses fails the startup check, naming
the module: so do a relation already on the page, a tab label already in its tabs, a block for a page the resource
doesn't have, and a tab for tabs it doesn't name.
