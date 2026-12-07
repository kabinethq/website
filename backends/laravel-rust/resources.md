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
| `FORM_MODE` | `FormMode::Page` | open create and edit on a page, in a `Modal` or in a `Drawer` |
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
| `TextInput`, `MarkdownEditor` | `String`, `Option<String>` |
| `NumberInput` | `i32`, `i64`, `f64` and their `Option` |
| `Toggle` | `bool` |
| `Select`, `Select::optional` | an enum that implements `kabinet::options::Options` |
| `RelationshipSelect` | a foreign key, see [Relationships](#relationships) |
| `CheckboxList` | `Option<serde_json::Value>` (a JSON column), see [Checkbox list](#checkbox-list) |
| `Password` | `PasswordHash`, `Option<PasswordHash>`, see [Password](#password) |
| `FileUpload`, `ImageUpload` | `Option<String>`: the column keeps the stored file |

A field, column, filter or entry without `label()` is labelled from its key: `unit_price` is "Unit price".
A file field takes 10 MB unless it sets `max_size()`, and a `FileUpload` needs `accept()`: without it the
app stops at startup, since the field would refuse every file. Uploads no save took are deleted after a
day (`kabinet:prune-uploads`).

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
    .options_when("status", Draft, &[PendingReview, MissingPhotos])
    .options_when("status", Archived, &[Discontinued, Seasonal])
```

::: tip
When a field's state needs the database, use `Form::synced(field, &["supplier_id"], rule)` instead. The
server decides the state (`FieldState::fixed(false)`, `FieldState::required()`) while the user types, and
again on save.
:::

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

A record shows the rows with every row field's key, in order, a missing one `null`; a NULL column is `[]`.
A save stores only the row fields' keys, and `null` stores no rows. The server checks the list first
(`required`, `min_items`, `max_items`), then each row by its fields, as on a create; a row's error is keyed
`contacts.0.name`. A row field that isn't required accepts `null`.

Row fields are `TextInput`, `MarkdownEditor`, `NumberInput`, `Select` or `Toggle`, with a `component` if you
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
| `TextColumn` | text; `TextColumn::relationship` shows the related record's title |
| `NumberColumn` | a number; `.summarize(Summary::Sum)` or `Summary::Avg` adds a total over the filtered rows |
| `BooleanColumn` | yes or no |
| `BadgeColumn` | an `Options` enum, by its label |

Any column takes `.width("8rem")`. `.refresh(60)` reloads the rows every 60 seconds.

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

### Computed columns

A Repeater's rows show on the view page as a `TableEntry`: one value per row key, each a `TextEntry`,
`NumberEntry`, `BooleanEntry` or `BadgeEntry` made with `key`. Its value is the rows, `[]` when there are none.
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
unknown sort. Any column takes `sortable_by` for an order of your own, such as a related title by a subquery.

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
```

`query` replaces a filter's own condition (`column = value`, or the range) with yours, for the value the filter
has checked: `BooleanFilter::new(Product::active).query(|on| ...)`, `SelectFilter::new(..).query(|option| ...)`,
`RangeFilter::new(..).query(|min, max| ...)`. `computed(key, query)` on each makes a filter with no column of
its own, such as for a computed column.

To put a filter in a column's header instead of the filter bar, name it on the column:

```rust
.column(BadgeColumn::new(Product::status).label("Status").filter("status"))
```

`edit(key)`: the user can change the form field `key` from the cell (a pencil opens it with the fields that
depend on it).

The search box covers every column marked `.searchable()`, the related title included. Global search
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

The other direction, a category's products, is a relation manager: a table limited to the parent record.
Put it on the parent's edit page, or its view page (below the infolist):

```rust
// In `impl Resource for CategoryResource`.
fn pages() -> ResourcePages {
    let products = Block::table(ProductResource::NAME).record_filter("category_id");
    ResourcePages { edit: vec![Block::form(Self::NAME), Block::tabs([("Products", vec![products])])], ..ResourcePages::new(Self::NAME) }
}
```

A table may open its records differently from the resource's `FORM_MODE`: `form_mode` applies to the records it
opens, their edit form and its **+ New**. Orders can open as pages from their own list and in a drawer from a
customer's page: `Block::table(OrderResource::NAME).record_filter("customer_id").form_mode(FormMode::Drawer)`.

::: tip
On the wire, every key is an opaque string, whether the column is an integer or a UUID.
:::
