# Actions

## Introduction

An action is a command a user runs from the panel: on one record, on the selected records, or on none.
Use one for anything that is not a plain edit — restocking a product, changing prices in bulk, sending a
file. The panel finds the record through the scope, checks the policy, validates the form and runs your
handler in a database transaction; the handler only does the work. See
[concepts](/guide/concepts#actions).

## Record and bulk actions

A record action gets one record; a bulk action gets each selected record in turn. Add them to the
resource's `Actions`:

```go
Actions: []*kabinet.Action[models.Product, models.User]{
	kabinet.RecordAction("restock", restock),
	kabinet.BulkAction("deactivate", deactivate).Confirm("Deactivate the selected products?"),
	// Options:
	kabinet.RecordAction("discard", discard).Label("Discard draft").Group("More").
		Destructive().Confirm("Discard this draft?").Authorize(models.CanDeleteProducts),
},
```

The handler receives the user, the record and the form values. An action without a form takes
`kabinet.NoValues`:

```go
func deactivate(ctx context.Context, _ *models.User, product *models.Product, _ kabinet.NoValues) error {
	return model.Update(ctx, product, db.Values{"active": false})
}
```

A standalone action has no records of its own. Its handler gets a query over the records the user may see.
An action's form belongs to no column, so each of its fields may be left empty (`null`, the zero value of the
handler's type) unless it is `Required`:

```go
kabinet.StandaloneAction("restock_empty", restockEmpty).Label("Restock empty").Authorize(models.CanSeeStock),

func restockEmpty(ctx context.Context, _ *models.User, products *model.Builder[models.Product], values RestockEmpty) (*kabinet.Effect, error) {
	restocked, err := products.WhereEq("quantity", 0).Update(ctx, db.Values{"quantity": values.Amount})
	if err != nil {
		return nil, err
	}
	return kabinet.ShowMessage(fmt.Sprintf("Restocked %d products.", restocked)), nil
}
```

| Option | Meaning |
| --- | --- |
| `Label`, `Group` | the button text; actions of one group share a dropdown |
| `Confirm`, `Destructive` | ask before running; show a danger button |
| `Icon("send")` | an icon on its button: a name the frontend's icons have (Lucide's) |
| `ShowOn(kabinet.ShowOnTable, kabinet.ShowOnEdit)` | where a record action shows: a table's rows (`ShowOnTable`), the view page (`ShowOnView`), the edit form (`ShowOnEdit`); without it, table and view |
| `Button(kabinet.ButtonIcon)` | how its button shows: `ButtonIcon`, `ButtonLabel` or `ButtonBoth`; the panel's [`WithButtons`](./index#setup) by default |
| `Authorize(ability)` | who may run it at all; others don't see it and get `403`. A standalone action, with no record for a policy, also needs the resource's `CanViewAny` |
| `Policy(func(*M) auth.Ability[U])` | the per-record check; default is the resource's `CanUpdate` |
| `Visible(func(*M) bool)` | offer it only on records in this state, such as paid orders; others get `403` |

A bulk action answers with `{ total, succeeded, failed, failures }`. Each record is authorized on its own
and runs in its own transaction, so one refused record doesn't stop the others.

To run once on all the selected records, such as one export of the selection, use `BulkTogetherAction`.
The handler gets the records as a slice. Each is still found and authorized as for a bulk action; one that
isn't is left out and counted as failed. The handler runs in one transaction, so if it fails, every record
fails. A together action can't be `Queued`: for a list too long for one request, use a standalone action.

```go
kabinet.BulkTogetherAction("print_labels", printLabels),

func printLabels(ctx context.Context, _ *models.User, products []*models.Product, _ kabinet.NoValues) error { /* … */ }
```

Each record says which record actions this user may run on it now, in `can.actions` (`["ship"]`): the
panel runs every check the action's endpoint does — `Authorize`, the record's state, `Visible`, the policy — so
the frontend shows only buttons that work. A resource without record actions writes no `can.actions`.
`Visible` is for the record's state, so the handler needn't check it again:

```go
kabinet.RecordAction("ship", ship).Authorize(models.CanManageSales).
	Visible(func(order *models.Order) bool { return order.Status == models.Paid })
```

Running it on another record is `403 {"message": "This action is not available for this record."}`, before
the handler.

A deleted record (`SoftDeletes`) runs no record action, not even one that only reads it: running one is
`409 {"message": "This record is deleted."}`, and the record has no `can.actions`. Restore it first.

::: tip
An action that only reads its record (a label, a report) should use `.Policy(models.CanViewProduct)`, so
users who can see but not edit the record can run it.
:::

## Action forms

To ask for input, add fields with `Field` and take a struct with the same JSON names:

```go
type Restock struct {
	Amount int64  `json:"amount"`
	Price  *int64 `json:"price"` // nil: the price stays
}

kabinet.RecordAction("restock", restock).
	Field(kabinet.NumberInput("amount").Label("Amount").Required().Min(1)).
	Field(kabinet.NumberInput("price").Label("New price").Min(0).ReadOnly(kabinet.Denied(models.CanSetPrices))),

func restock(ctx context.Context, _ *models.User, product *models.Product, values Restock) error {
	if err := model.Increment(ctx, product, "quantity", values.Amount); err != nil {
		return err
	}
	if values.Price == nil {
		return nil
	}
	return model.Update(ctx, product, db.Values{"price": *values.Price})
}
```

Action fields follow the same rules as form fields: validation, `Visible` and `ReadOnly`.

::: warning
A form key that the values struct doesn't have stops the app at startup: its value would never reach the
handler.
:::

## Queued actions

A long bulk action can run on the queue instead of in the request. Add `Queued()`:

```go
kabinet.BulkAction("reprice", reprice).Label("Change prices").Queued().Authorize(models.CanSetPrices).
	Field(kabinet.NumberInput("percent").Label("Percent").Required().Min(-90)),
```

The request validates the form and answers `202` with a run id; a worker (`go run . queue:work`) does one
job per record. The frontend follows the run at `GET /kabinet/runs/{run}` and the user gets a notification
when it finishes. Each record is changed exactly once, even if a worker dies mid-run. The worker checks its
user again: one deleted or no longer allowed into the panel (`Allow`) fails the run quietly, with no
notification; one who may no longer run the action (`CanViewAny`, `Authorize`) fails it. See
[runs](/guide/concepts#runs).

::: tip
Only bulk actions can be queued. The built-in export and import are queued too, and their run carries the
resulting file.
:::

## Effects

An action can tell the frontend what to do next. Use the `…WithEffect` variant (standalone actions always
may) and return an effect:

```go
kabinet.RecordActionWithEffect("replicate", replicate).Label("Duplicate"),

func replicate(ctx context.Context, _ *models.User, product *models.Product, values Replicate) (*kabinet.Effect, error) {
	copied := *product
	copied.ID, copied.SKU, copied.Quantity = 0, values.SKU, 0
	if err := model.Create(ctx, &copied); err != nil {
		return nil, err
	}
	return kabinet.OpenRecord("products", copied.ID), nil
}
```

| Effect | What the frontend does |
| --- | --- |
| `kabinet.ShowMessage(text)` | shows a message |
| `kabinet.OpenRecord(resource, key)` | opens the record: its view page, or its form |
| `kabinet.OpenRecordPage(resource, key, page)` | opens the record's [record page](./resources#record-pages) |
| `kabinet.DownloadFile(name, content)` | downloads the file; only this user can fetch it |
| `kabinet.Modal(title, component, props)` | shows a frontend component, such as `"KeyValue"`, in a dialog |
| `kabinet.OpenURL(url, newTab)` | goes to an http(s) address or a same-site path, such as `"/previews/7"`, here or in a new tab |
| `kabinet.Event(name, payload)` | hands an event to your custom components |

You don't return an effect for a deleted record: when an action removes its record, the panel answers
with a `deleted` effect itself and the frontend closes it.
