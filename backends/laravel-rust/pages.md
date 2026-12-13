# Pages and layout

## Introduction

A page is a tree of blocks: sections, grids, tabs, tables, forms, actions and metrics. Use a page when one
resource's list isn't enough, such as an overview of several resources or a dashboard. The server sends
each user only the blocks they may see, and a container left empty disappears. See
[concepts](/guide/concepts#pages) for how the frontend renders them.

### Declaring a page

A page is a unit struct that implements `Page`. Its layout is a list of blocks:

```rust
use kabinet::{Block, Page};

pub struct OverviewPage;

impl Page for OverviewPage {
    const NAME: &'static str = "overview";
    const LABEL: &'static str = "Overview";
    // Optional: the heading and browser tab, when they differ from the menu's label.
    const TITLE: Option<&'static str> = Some("Catalogue overview");
    // Optional: menu groups (outermost first) and an icon's name in the frontend's registry.
    const GROUP: &'static [&'static str] = &["Catalogue"];
    const ICON: Option<&'static str> = Some("layout-dashboard");
    type User = User;

    fn layout() -> Vec<Block> {
        let products = || Block::table(ProductResource::NAME);
        vec![
            Block::section("Drafts", vec![products().filter("status", "draft").with_actions(vec!["reprice"])])
                .description("Products waiting to be published."),
            Block::tabs([
                ("Published", vec![products().filter("status", "published")]),
                ("Archived", vec![products().filter("status", "archived")]),
            ]),
        ]
    }
}
```

Register it with `Panel::new().page::<OverviewPage>()`. It appears in the menu for the users who may open it; see
[Menu](./menu) to place it, or to build the menu yourself.

| Block | What it shows |
| --- | --- |
| `Block::section(label, children)` | blocks one after another, under a label; `.description(text)` adds a line |
| `Block::grid(children)` | blocks side by side, see [Grid columns](#grid-columns) |
| `Block::tabs([(label, children), …])` | one tab per entry |
| `Block::table(resource)` | a resource's list |
| `Block::metric(&metric)` | a metric's card, see [Metrics](#metrics) |
| `Block::form`, `Block::infolist`, `Block::actions` | only on a resource's own pages |

A table block takes options:

| Option | Effect |
| --- | --- |
| `.filter("status", "draft")` | a fixed filter the user neither sees nor changes; rows still go through the resource's scope |
| `.with_actions(vec!["reprice"])` | offers only these actions; without it, all of them |
| `.column_keys(["name", "price"])` | shows only these columns of the resource's table, in this order; an unknown key fails the startup check |
| `.id("categories")` | a name other blocks of the page refer to |
| `.master("categories", "category_id")` | a detail table: the row selected in `categories` fills its `category_id` filter |

A master-detail page shows categories next to the products of the selected one:

```rust
fn layout() -> Vec<Block> {
    let categories = Block::table(CategoryResource::NAME).id("categories");
    let products = Block::table(ProductResource::NAME).master("categories", "category_id");
    vec![Block::grid(vec![categories, products])]
}
```

To limit who may open a page, override `authorize`. Without it, every signed-in user may:

```rust
fn authorize(user: &User) -> bool {
    user.is_editor()
}
```

::: warning
`Panel::checked()` stops the app at startup if a page names an unknown resource, action, filter, metric or
table id, or puts a block where it can't go. Call it once everything is registered.
:::

A resource's own screens are pages too. Override `Resource::pages()` to add blocks to them, such as an
action above the edit form:

```rust
fn pages() -> ResourcePages {
    ResourcePages { edit: vec![Block::actions(Self::NAME, vec!["restock"]), Block::form(Self::NAME)], ..ResourcePages::new(Self::NAME) }
}
```

## Grid columns

A grid puts its children side by side. Give it a column count, or a weight per child out of 12:

```rust
Block::grid(vec![
    Block::section("Categories", vec![Block::table(CategoryResource::NAME)]),
    Block::section("Suppliers", vec![Block::table(SupplierResource::NAME)]),
])
.columns([1, 2])
```

| Code | Result |
| --- | --- |
| `Block::grid(children)` | one row, a column per child |
| `Block::grid(children).columns(4)` | 4 equal columns, children wrap |
| `Block::grid(children).columns([2, 10])` | one row, a weight per child: 2/12 and 10/12 |

When a user may not see a child, its weight goes with it and the row stays full. On narrow screens every
block takes the whole row.

## Metrics

A metric is a number for a dashboard. It belongs to a resource and only aggregates: the panel hands it the
user's records, so a metric can't count what the user may not see.

```rust
pub fn stock_value() -> Metric<ProductResource> {
    Metric::value("stock_value", "Stock value", async |products: Builder<Product>| {
        Ok(products.sum(db::raw!("quantity * price")).await?.unwrap_or(0))
    })
    // Options.
    .prefix("€")
    .refresh(30)
    .authorize(|user: &User| user.role != Role::Viewer)
}
```

| Kind | Shows |
| --- | --- |
| `Metric::value(name, label, aggregate)` | one number; with `.ranges(…)`, over a period and the one before |
| `Metric::progress(name, label, target, aggregate)` | a number towards `target` |
| `Metric::partition(name, label, Product::status, aggregate)` | a number per option of an enum column |
| `Metric::trend(name, label, aggregate)` | a number per day; needs `.ranges(…)` |

The aggregate returns any number: an integer, or an `f64` such as a revenue to the cent. For a count, pass
`kabinet::metric::count` as the aggregate. `.prefix("€")` and `.suffix(" pcs")` are shown before and after each
number of the card, with no space added. Ranges count by a date column:

```rust
Metric::trend("products_per_day", "New products per day", metric::count).ranges(Product::created_at, &[7, 14])
```

Register each metric on the panel, then place it on a page:

```rust
// In `panel()`.
Panel::new().resource::<ProductResource>().metric(stock_value()).page::<DashboardPage>()

// In `DashboardPage::layout()`.
let cards = [stock_value(), new_products(), stock_goal(), products_by_status()];
vec![Block::grid(cards.iter().map(Block::metric).collect()).columns(4)]
```

To make a card follow a table's filters and search, name the table on the same page:

```rust
vec![
    Block::grid(vec![Block::metric(&stock_value()).of_table("products")]),
    Block::table(ProductResource::NAME).id("products"),
]
```

::: tip
A metric's numbers come from its own route, `GET /kabinet/metrics/{name}`. A user who may not see the metric
gets no card, and the container it leaves empty disappears.
:::
