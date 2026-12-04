# Plugins and audit

## Introduction

A plugin adds to the panel through three public hooks: hear every record change, serve a route under a
record, and add a key to a resource's schema. Use them when something should happen for every resource
the same way, such as history, webhooks or search indexing. The bundled audit plugin uses only these hooks,
so it is also the reference for writing your own.

## The record-changed event

`OnChange` adds a listener that hears every change the panel makes to a record: create, update (an
import's too), delete, restore, and each record an action touched. Here deleted products are copied to a
table:

```go
Panel.OnChange(func(ctx context.Context, change kabinet.Change) error {
	if change.Resource != "products" || change.Type != kabinet.Deleted {
		return nil
	}
	return db.Table("deleted_products").Insert(ctx, db.Values{
		"product_key": change.Key,
		"user_id":     change.UserID,
	})
})
```

The listener runs inside the change's transaction: what it writes commits or rolls back with the change,
and an error fails the change.

| `Change` field | Meaning |
| --- | --- |
| `Resource`, `Key` | the resource name and the record key, as a string |
| `Type` | `kabinet.Created`, `Updated`, `Deleted`, `Restored` or `ActionRan` |
| `Action` | the action that made the change, if any |
| `UserID`, `User` | who made it (for a queued action, who started the run); `User` is your `*U` |
| `Before`, `After` | the record's form fields as the protocol shows them; nil: no record |

`Before` and `After` hold every form field, whoever reads them later: keys and dates as strings, files by
their name. An update or action that changed no field is not reported.

::: warning
Don't send mail or call webhooks straight from a listener: the transaction may still roll back. Defer
that work with `db.AfterCommit`.
:::

## Hooks

`RecordRoute` adds `GET /kabinet/resources/{resource}/records/{id}/{name}`. The panel answers for a record
the user may not see, as it does for showing the record; your handler gets the rest:

```go
Panel.RecordRoute("summary", func(r *web.Request, record kabinet.Shown) *web.Response {
	return web.JSON(kabinet.Object{
		{Key: "resource", Value: record.Resource},
		{Key: "key", Value: record.Key},
		{Key: "fields", Value: record.Fields}, // the form fields this user sees
	})
})
```

`ExtendSchema` adds keys to a resource's schema, after the panel's own, so the frontend knows the plugin
is there:

```go
Panel.ExtendSchema(func(ctx context.Context, resource string) kabinet.Object {
	if resource != "products" {
		return nil
	}
	return kabinet.Object{{Key: "summary", Value: true}}
})
```

## Audit plugin

The audit plugin keeps the history of records. Enable it per resource, with how many events each record
keeps (the oldest go first), and say how a user is named:

```go
import "kabinethq.com/kabinet/audit"

var Panel = kabinet.New(Products(), Suppliers(), Categories())

func init() {
	audit.Log[models.User]{
		Keep:     map[string]int{"products": 20},
		UserName: func(user *models.User) string { return user.Name },
	}.Install(Panel)
}
```

Add its table to your migrations:

```go
{Name: "0005_create_audit_events_table", Run: audit.CreateTable},
```

Each event (table `kabinet_audit_events`) stores the change type, the action, the user's id and name, the time, and the fields that
changed, from → to. A created record records its filled fields; a delete or restore records none.

The history is served at `GET /kabinet/resources/{resource}/records/{id}/audit`, newest first. A reader
sees only the changes of fields they may see; an update left with none is skipped. The resource's schema
gets `"audit": true`, so the frontend shows a History tab.

```json
{
  "data": [
    {
      "id": "12",
      "type": "action",
      "action": "restock",
      "user": { "id": "1", "name": "Ada" },
      "at": "2026-12-03T10:15:30Z",
      "changes": { "quantity": { "from": 4, "to": 14 } }
    }
  ]
}
```

::: tip
Install the plugin before the app serves requests: hooks added later are not picked up by routes already
mounted.
:::
