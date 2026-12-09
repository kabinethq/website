# Menu

The panel builds the menu on the server, for each signed-in user, and sends it in the bootstrap. The menu is
already filtered: it never has a link the user can't open, and it never has an empty group.

There are three ways to build it, and you can combine them:

- **From your resources and pages.** This is the default, with nothing to write.
- **By hand.** `Panel.Menu` replaces the whole menu.
- **From modules.** Each module adds its own links with `Panel.ExtendMenu`.

## From resources and pages

Without a menu of your own, the panel lists your pages first, then your resources, in the order you registered
them. Each one goes into the group path in its `Group` field. `Sort` changes the order within a group: lower
numbers come first, and entries with the same number keep their registration order.

```go
&kabinet.Resource[models.Order, models.User]{
	Name:  "orders",
	Label: "Orders",
	Group: []string{"Sales"}, // the groups it sits in, outermost first
	Icon:  "shopping-cart",   // an icon's name in the frontend's registry
	Sort:  10,                // its place among its siblings; 0 by default
	// …
}
```

`kabinet.Page` has the same `Group`, `Icon` and `Sort`. A group has no sort of its own here. It takes the lowest
sort among its entries.

To give a group an icon or a place of its own, name it on the panel once:

```go
panel.Group("Comments", "message-square", 10)
```

Every group with that label gets the icon and the sort, wherever it is and however the menu was built, unless it
has an `Icon` or `Sort` of its own. A label no group has changes nothing: the group may come from a module
that is off.

`HideFromMenu: true` leaves a resource out of the menu, such as one shown only as a relation manager. It stays
registered: its pages and endpoints work, and a link you add yourself still shows.

## By hand

Call `Menu` when the menu shouldn't follow your resources. It runs on every bootstrap request, with the
signed-in user, and adds entries to the menu's root:

```go
Panel.Menu(func(menu *kabinet.Menu, user *models.User) {
	menu.Add(
		kabinet.MenuPage(Dashboard()),
		kabinet.MenuGroup("Catalog",
			kabinet.MenuResource(Products()),
			kabinet.MenuResource(Categories()),
		).Icon("package"),
		kabinet.MenuGroup("Reports", kabinet.MenuPage(Sales())).
			Can(func(user *models.User) bool { return user.IsManager }),
	)
})
```

`MenuResource` and `MenuPage` read the name, label, icon and sort of what you pass; the panel then uses the
resource or page registered under that name. A resource or page you leave out of the menu is still reachable at
its URL, if the user may open it. To keep users out, use its policy, not the menu.

## From modules

A large app has modules that each bring their own screens. Each module adds its links with `ExtendMenu`. The
panel calls these in the order they were added, after it builds the menu, whichever way that was:

```go
// the module's links
Panel.ExtendMenu(func(menu *kabinet.Menu, user *models.User) {
	menu.In("shop").Add(
		kabinet.MenuResource(Orders()).Sort(10),
		kabinet.MenuResource(Subscriptions()).Sort(20),
	)
})

// the module that owns the group gives it a label and an icon
Panel.ExtendMenu(func(menu *kabinet.Menu, user *models.User) {
	menu.In("shop").Label("Shop").Icon("store").Sort(0)
})
```

`In("shop")` finds the group with the key `shop`, or creates it, so the order of the extensions doesn't matter. A
group created by `In` is labelled by its key until someone calls `Label`. A group's key is its label unless you
give it one: `kabinet.MenuGroup("Магазин").Key("shop")`. Give a key whenever the label is translated or two groups
share a label. `In("stats", "shop")` goes several levels deep.

The demo adds a filtered list and the create form to Sales, and a link to the docs at the end:

```go
func moduleLinks(menu *kabinet.Menu, _ *models.User) {
	menu.In("Sales").Add(
		kabinet.MenuResource(Orders()).Label("Paid orders").Filters(map[string]any{"status": models.Paid}).Sort(10),
		kabinet.MenuResource(Orders()).Label("New order").Icon("plus").Create().Sort(11),
	)
	menu.Add(kabinet.MenuLink("Documentation", "https://kabinethq.com/guide/").Icon("book-open").Sort(100))
}
```

## Entries

| Entry | Opens | Shown when |
| --- | --- | --- |
| `kabinet.MenuResource(Orders())` | the resource's list | the user passes `CanViewAny` |
| `.Filters(map[string]any{"status": "paid"})` | the list with these filters set; the user may change them | the user passes `CanViewAny` |
| `.Record(id)` | one record: its view page, or its form when the resource has none | the user passes `CanViewAny`; the record checks its own access when it opens |
| `.Create()` | the create form | the user passes `CanViewAny` and `CanCreate` |
| `kabinet.MenuPage(Sales())` | the page | the page's `Authorize` |
| `kabinet.MenuLink("Bank", "/legacy/bank")` | an address outside the panel's screens: a path on your site, or an `https://` URL in a new tab | always |
| `kabinet.MenuGroup("Shop", ...)` | — | at least one of its entries is shown |

A resource link takes at most one of `Filters`, `Record` and `Create`. Filter values have the same shape as the
list's `filter[…]` query: `map[string]any{"price": map[string]any{"min": 5}}`. `Record` takes any key and sends it
as text.

Every entry also takes these:

- `.Label("…")`: replaces the resource's or page's `Label`.
- `.Icon("…")`: an icon's name in the frontend's registry. Register the icon in the frontend, see
  [menu icons](/guide/frontend#menu-icons).
- `.Sort(10)`: its place among its siblings. Lower comes first, and equal ones keep the order they were added in.
  Without one, a link sorts as its resource's or page's `Sort`, and a group as its lowest entry.
- `.Can(func(user *models.User) bool { … })`: an extra rule on top of the entry's own access. Only `true` shows
  the entry.

`MenuLink` takes only a path (`/…`) or an `http(s)://` URL, and panics at once on anything else, such as
`javascript:`. The frontend drops such a link too, whichever backend sent it.

A link to a resource or page that isn't registered on the panel panics when the menu is built.
