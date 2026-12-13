# Actions

## Introduction

An action is a command users run from the panel: on one record, on a selection of records, or on its
own. Use one when a change is more than editing a form, such as restocking a product or changing many
prices at once. An action can ask for input, run in the background, and tell the UI what to do next.
See [concepts](/guide/concepts#actions) for the rules every backend follows.

## Record and bulk actions

Return the resource's actions from `Resource::actions()`. Each one names a handler, a plain async function:

```rust
fn actions() -> Vec<Action<Self>> {
    vec![
        Action::record("deactivate_one", deactivate),
        Action::bulk("deactivate", deactivate).confirm("Deactivate the selected products?"),
        // Options.
        Action::record("discard", discard)
            .label("Discard draft")
            .group("More")
            .destructive()
            .icon("trash-2")
            .button(ButtonShow::Icon)
            .confirm("Discard this draft?")
            .authorize(User::is_editor),
    ]
}

async fn deactivate(_: User, mut product: Product, _: NoValues) -> laravel::Result<()> {
    update!(product { active: false }).await?;
    Ok(())
}
```

`.icon("send")` puts an icon on the button: a name the frontend's icons have (Lucide's). `.button(…)` says how
the button shows, `ButtonShow::Icon`, `Label` or `Both`; the panel's [`buttons`](./index#buttons) by default.
`.show_on([Place::Table, Place::Edit])` says where a record action shows: a table's rows, the view page, the edit
form; without it, table and view.

| Kind | Handler gets | Runs on |
| --- | --- | --- |
| `Action::record` | the user, the record, the form values | one record, in its own transaction |
| `Action::bulk` | the same, once per record | each selected record, in its own transaction |
| `Action::standalone` | the user, a query of the records they may see, the form values | no selection: it picks its own records |

A standalone action works on a query, so it can change many records at once:

```rust
// In `actions()`.
Action::standalone("restock_empty", restock_empty).label("Restock empty"),

async fn restock_empty(_: User, products: Builder<Product>, values: RestockEmpty) -> laravel::Result<Effect> {
    let restocked = products.filter(Product::quantity.eq(0)).update().quantity(values.amount).await?;
    Ok(Effect::message(format!("Restocked {restocked} products.")))
}
```

Every action is checked on the server before the record is even looked up:

- `.authorize(rule)` decides who may run the action at all. For everyone else it isn't in the schema,
  and running it is a `403`.
- Each record also needs an ability from the resource's `authorize`: `Update` by default, or the one
  `.requires(Ability::View)` names.
- A standalone action has no record: it needs the policy's `view_any` on the model, as every route of the
  resource does, so whoever may list the records may run it unless `.authorize(rule)` says otherwise.
  `.requires(…)` on one panics at startup. An export re-checks `view_any` on the queue worker too.
- `.visible(rule)` offers a record action only on records for which the rule holds, as they are now:

  ```rust
  Action::record("ship", ship).visible(|order: &Order| order.status == OrderStatus::Paid)
  ```

  On any other record, running it is `403 { "message": "This action is not available for this record." }`
  before the handler runs. Only record actions take it.

Each record says which of its record actions the user may run now, by everything above: `can.actions`, in the
order of `actions()`, such as `["ship"]` on a paid order and `[]` on the rest. The UI shows only those. It is
there when the resource has record actions. A deleted record has none: it takes no record action, not even one
that only `requires(Ability::View)`, and running one is `409 { "message": "This record is deleted." }`.

A bulk action names at most 1,000 records (`ids`), and one over all matching records (`all: true`) runs in
the request on at most 1,000; past either it is a `422`. Queue the action for more. A bulk action checks
each record on its own. A record that is refused or fails doesn't stop the others; the answer counts them:

```json
{ "total": 3, "succeeded": 2, "failed": 1, "failures": [{ "id": "7", "reason": "forbidden" }] }
```

To run once on all the selected records, such as one export of the selection, use `Action::bulk_together`.
The handler gets the records as a `Vec`. Each is still found and authorized as for a bulk action; one that
isn't is left out and counted as failed. The handler runs in one transaction, so if it fails, every record
fails. A together action can't be queued: for a list too long for one request, use a standalone action.

```rust
Action::bulk_together("print_labels", print_labels),

async fn print_labels(_: User, products: Vec<Product>, _: NoValues) -> laravel::Result<()> { /* … */ }
```

::: tip
`Resource::bulk_delete()` adds the built-in bulk delete, and `export()` / `import()` add CSV and XLSX
transfer. You don't write handlers for those.
:::

## Action forms

When an action needs input, give it fields. They are the same fields a form uses; `named` makes a field
that isn't a model column:

```rust
Action::record("restock", restock)
    .field(NumberInput::named::<i64>("amount").label("Amount").required().min(1))
    .field(NumberInput::named::<Option<i64>>("price").label("New price").min(0).readonly(|u: &User| !u.is_editor()))
```

The handler receives the validated values as a struct of yours:

```rust
#[derive(Deserialize)]
pub struct Restock {
    amount: i64,
    price: Option<i64>,
}

async fn restock(_: User, mut product: Product, values: Restock) -> laravel::Result<()> {
    update!(product { quantity += values.amount }).await?;
    if let Some(price) = values.price {
        update!(product { price: price }).await?;
    }
    Ok(())
}
```

An action without a form takes `NoValues`. Invalid input is a `422` that names the field, before the
handler runs. `.rule(rule)` adds a check over several fields, a form rule as in [Form](./resources#form): it
runs once every field passes, with the values as the handler gets them and the record of a record action
(`None` for a bulk or standalone one). Field rules work here too: a read-only field's value is dropped, so `price` arrives as `None`
for a user who may not change prices.

## Queued actions

A bulk action over many records shouldn't hold the request open. Mark it `.queued()` and it runs on the
queue worker:

```rust
Action::bulk("reprice", reprice)
    .label("Change prices")
    .queued()
    .authorize(User::is_editor)
    .field(NumberInput::named::<i64>("percent").label("Percent").required().min(-90))
```

The request validates the form and answers `202` with a run. The worker then runs one job per record, and
the frontend polls `GET /kabinet/runs/{run}` for progress. When the run ends, its user gets a notification.

| Step | What happens |
| --- | --- |
| request | the form is validated; the run and its jobs are stored together; `202 { "run": "…", "status": "queued" }` |
| worker | each job checks the user's rights again, changes its record and stores the outcome in one transaction |
| end | the run is `completed` (or `failed`), and the user is notified |

Start a worker from the app's own binary:

```sh
APP_ENV=local cargo run -p kabinet-demo -- queue:work --sleep=1
```

::: warning
Only bulk actions can be queued; `.queued()` on a record or standalone action panics at startup.
:::

::: tip
Each record is changed exactly once, even if a worker dies mid-run: the change and its outcome commit
together, and `lease::ShortLease` hands the job of a dead worker to another within seconds.
:::

## Effects

A record or standalone handler can return an `Effect` to tell the UI what to do next. Return `()` when the
refreshed record is all the UI needs:

```rust
async fn replicate(_: User, product: Product, values: Replicate) -> laravel::Result<Effect> {
    let copy = create!(Product { sku: values.sku, quantity: 0, ..product.replicate() }).await?;
    Ok(Effect::open::<ProductResource>(&copy))
}
```

| Return | The UI |
| --- | --- |
| `Effect::message("Restocked 3 products.")` | shows a message |
| `Effect::open::<ProductResource>(&copy)` | opens the record: its view page, or else its form |
| `Effect::open_page::<ClientResource>(&client, "finance")` | opens the record's [record page](./resources#record-pages) |
| `Effect::modal("Stock", "KeyValue", json!({ "items": … }))` | opens a dialog with a frontend component |
| `Effect::url("/previews/7")`, `Effect::url_in_new_tab("https://…")` | goes to an http(s) address or a same-site path, here or in a new tab |
| `Effect::event("prices.announced", json!({ "count": 3 }))` | sends an event to your custom components; the standard UI ignores it |
| `File::new("label.txt", bytes)` | stores the file for the user and starts a download |

A file is a common case, such as a label to print:

```rust
async fn label(_: User, product: Product, _: NoValues) -> laravel::Result<File> {
    Ok(File::new(format!("label-{}.txt", product.sku), format!("{}\n{}\n", product.sku, product.name)))
}
```

A record action answers with the record as it is now (`{ id, title, values, can, version, … }`), with the effect
under `effect` beside them. If the action
deleted the record, the answer is `{ "effect": { "type": "deleted" } }`. Bulk actions answer with counts,
not effects.
