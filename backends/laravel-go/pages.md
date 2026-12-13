# Pages and layout

## Introduction

A page is a tree of blocks: sections, grids, tabs, tables, forms, actions and metrics. Use one for a
dashboard or for a screen that combines several resources. Blocks use the resources' own endpoints and
policies, so a page adds no data API: each user gets only the blocks they may see, and a container left
empty disappears. See [concepts](/guide/concepts#pages).

### Declaring a page

A page has a name, a label and a layout. Register it with `WithPages`:

```go
func Overview() *kabinet.Page {
	return &kabinet.Page{
		Name:  "overview",
		Label: "Overview",
		Layout: []*kabinet.Block{
			kabinet.Section(kabinet.TableBlock("products").Filter("status", models.Draft).Actions("reprice")).
				Label("Drafts").Description("Products waiting to be published."),
			kabinet.Grid(
				kabinet.Section(kabinet.TableBlock("categories")).Label("Categories"),
				kabinet.Section(kabinet.TableBlock("suppliers")).Label("Suppliers"),
			).Weights(1, 2),
			kabinet.Tabs(
				kabinet.Tab("Published", kabinet.TableBlock("products").Filter("status", models.Published)),
				kabinet.Tab("Archived", kabinet.TableBlock("products").Filter("status", models.Archived)),
			),
		},
	}
}

var Panel = kabinet.New(Products(), Suppliers(), Categories()).WithPages(Overview())
```

The label is the menu entry and, by default, the page's heading and browser tab. Set `Title` when those should
say more, such as `Label: "Sales", Title: "Sales overview"`. `Group` puts it in menu groups (outermost first,
`[]string{"Sales"}`), `Icon` names an icon in the frontend's registry (`"chart-line"`) and `Sort` is its place
among its siblings (see [Menu](./menu)).

To limit the whole page to some users, set `Authorize`. Others don't see it in the menu:

```go
&kabinet.Page{
	Name:      "pricing",
	Label:     "Pricing",
	Authorize: kabinet.Allowed(models.CanSetPrices),
	Layout:    []*kabinet.Block{kabinet.TableBlock("products").Actions("reprice")},
}
```

| Block | Shows |
| --- | --- |
| `Section(children...)` | a titled box: `.Label`, `.Description` |
| `Grid(children...)` | children side by side, see below |
| `Tabs(Tab(label, children...)...)` | one tab per group of blocks |
| `TableBlock(resource)` | a resource's table: `.Filter(key, value)`, `.Actions(names...)`, `.ColumnKeys(keys...)` (only these columns of its table, in order; an unknown key panics at startup) |
| `FormBlock(resource)`, `InfolistBlock(resource)` | a resource's form or view |
| `RelationBlock[P, R](relation, resource)` | on a resource's view or edit screen: the record's to-many relation ([Relation managers](./resources#relation-managers)) |
| `ActionsBlock(resource, names...)` | buttons for those actions |
| `MetricBlock(name)` | a metric, see below |

::: warning
`.Filter` on a table block narrows the list; it does not secure it. Rows still come through the
resource's scope.
:::

### Resource screens

A resource's own list, create, edit and view screens are page trees too. Leave one nil for the default,
or replace it. Here the edit screen gets an action button above the form:

```go
Pages: kabinet.Pages{
	Edit: []*kabinet.Block{kabinet.ActionsBlock("products", "restock"), kabinet.FormBlock("products")},
},
FormMode: kabinet.FormDrawer, // or FormPage (default), FormModal
```

To make one table follow another (master-detail), name the master and point the detail at it. Selecting
a category lists its products:

```go
kabinet.Grid(
	kabinet.TableBlock("categories").ID("categories"),
	kabinet.TableBlock("products").Master("categories", "category_id"),
),
```

## Grid columns

| Code | Result |
| --- | --- |
| `kabinet.Grid(children...)` | one row, a column per child |
| `kabinet.Grid(children...).Columns(4)` | 4 equal columns, children wrap |
| `kabinet.Grid(children...).Weights(2, 10)` | one row, a weight per child: 2/12 and 10/12 |

When a user may not see a child, its weight goes with it and the row stays full. On narrow screens every
block takes the whole row.

## Metrics

Metrics are numbers over a resource's records. Declare them on the resource; the panel hands each one
only the records the user may see:

```go
Metrics: []*kabinet.Metric[models.Product]{
	kabinet.ValueMetric("new_products", count).Label("New products").Ranges("created_at", 7, 30),
	kabinet.PartitionMetric[models.Product, models.ProductStatus]("products_by_status", "status").Label("By status"),
	kabinet.TrendMetric[models.Product]("products_per_day", "created_at", 7, 14).Label("New products per day"),
	// Options:
	kabinet.ProgressMetric("stock_goal", 100, totalQuantity).Label("Stock goal").Authorize(stock),
	kabinet.ValueMetric("stock_value", stockValue).Label("Stock value").Prefix("€").Refresh(30),
},

func count(ctx context.Context, products *model.Builder[models.Product]) (int, error) {
	return products.Count(ctx)
}
```

| Metric | Shows |
| --- | --- |
| `ValueMetric` | one number; with `Ranges`, over the last N days, compared to the N days before |
| `ProgressMetric` | a number towards a target |
| `PartitionMetric` | a count per value of an enum column |
| `TrendMetric` | a count per day over the last N days |

`Prefix` and `Suffix` are shown around each number of the card as they are, with no space added: `Prefix("€")`,
`Suffix(" pcs")`.

Then place them on a page by name:

```go
Layout: []*kabinet.Block{
	kabinet.Grid(
		kabinet.MetricBlock("new_products"),
		kabinet.MetricBlock("stock_goal"),
		kabinet.MetricBlock("products_by_status"),
	).Columns(3),
	kabinet.MetricBlock("products_per_day"),
},
```

To have a metric count what a table on the same page shows, with its filters and search, link it to the
table:

```go
kabinet.Grid(kabinet.MetricBlock("products_by_status").Table("products")),
kabinet.TableBlock("products").ID("products"),
```

::: tip
Metric names are global in the panel: two resources can't declare the same one.
:::
