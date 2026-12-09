# Menu

The panel builds the menu on the server, for each signed-in user, and sends it in the bootstrap. The menu is
already filtered: it never has a link the user can't open, and it never has an empty group.

There are three ways to build it, and you can combine them:

- **From your resources and pages.** This is the default, with nothing to write.
- **By hand.** `Panel::menu()` replaces the whole menu.
- **From modules.** Each module adds its own links with `Panel::extend_menu()`.

## From resources and pages

Without a menu of your own, the panel lists your pages first, then your resources, in the order you registered
them. Each one goes into the group path in its `GROUP` constant. `SORT` changes the order within a group: lower
numbers come first, and entries with the same number keep their registration order.

```rust
impl Resource for OrderResource {
    const NAME: &'static str = "orders";
    const LABEL: &'static str = "Orders";
    const GROUP: &'static [&'static str] = &["Sales"];  // the groups it sits in, outermost first
    const ICON: Option<&'static str> = Some("shopping-cart");  // an icon's name in the frontend's registry
    const SORT: i32 = 10;  // its place among its siblings; 0 by default
    // …
}
```

A page has the same `GROUP`, `ICON` and `SORT`. A group has no sort of its own here: it takes the lowest sort
among its entries, unless the panel gives it one with `group`, by its label:

```rust
Panel::new()
    .resource::<ProductResource>()
    .group("Inventory", Some("warehouse"), -10)  // icon (or `None`) and sort of the group labelled "Inventory"
```

`group` styles every group with that key, at any depth, in the menu the panel makes or the one `menu()`
builds, before modules extend it. A label no group has is ignored rather than an error: which groups exist
depends on what is registered and on what the user may see.

A resource with `const MENU: bool = false;` stays out of the menu the panel makes. It is still registered: its
list, records and relation managers work, and `Menu::resource` can still link to it by hand. A custom resource
takes the same `MENU`.

## By hand

Call `menu()` when the menu shouldn't follow your resources. It runs on every bootstrap request, with the
signed-in user, and adds entries to the menu's root:

```rust
use kabinet::Menu;

Panel::new()
    // …resources and pages…
    .menu(|menu: &mut Menu<User>, _: &User| {
        menu.add([
            Menu::page::<DashboardPage>(),
            Menu::group("Catalog", [
                Menu::resource::<ProductResource>(),
                Menu::resource::<CategoryResource>(),
            ])
            .icon("package"),
            Menu::group("Reports", [Menu::page::<SalesPage>()]).can(|user: &User| user.is_manager),
        ]);
    })
```

A resource or page you leave out of the menu is still reachable at its URL, if the user may open it. To keep
users out, use its policy, not the menu.

## From modules

A large app has modules that each bring their own screens. Each module adds its links with `extend_menu()`.
Extensions run in the order you register them, after the menu is built, whichever way that was:

```rust
// the module's links
pub fn menu(menu: &mut Menu<User>, _: &User) {
    menu.within(&["shop"]).add([
        Menu::resource::<OrderResource>().sort(10),
        Menu::resource::<SubscriptionResource>().sort(20),
    ]);
}

Panel::new()
    // …
    .extend_menu(orders::menu)
    // the module that owns the group gives it a label and an icon
    .extend_menu(|menu: &mut Menu<User>, _: &User| {
        menu.within(&["shop"]).edit(|shop| shop.label("Shop").icon("store").sort(0));
    })
```

`within(&["shop"])` finds the group with the key `shop`, or creates it, so the order of the extensions doesn't
matter. A group's key is its label unless you give it one: `Menu::group("Магазин", […]).key("shop")`. Give a key
whenever the label is translated or two groups share a label. `within(&["stats", "shop"])` goes several levels
deep. A group made by `within` is labelled by its key until someone relabels it.

`add` and `within` change the menu in place; the other methods build an entry. To change an entry that is
already in the menu, such as a group `within` found, pass the builder methods to `edit`.

The second argument is the signed-in user, so an extension can add links only for some users.

## Entries

| Entry | Opens | Shown when |
| --- | --- | --- |
| `Menu::resource::<OrderResource>()` | the resource's list | `can_view_any` |
| `.filters(json!({ "status": "paid" }))` | the list with these filters set; the user may change them | `can_view_any` |
| `.record(id)` | one record: its view page, or its form when the resource has none | `can_view_any`; the record checks its own access when it opens |
| `.create()` | the create form | `can_view_any` and `can_create` |
| `Menu::page::<SalesPage>()` | the page | the page's `authorize` |
| `Menu::link("Bank", "/legacy/bank")` | an address outside the panel's screens: a path on your site, or an `https://` URL in a new tab | always |
| `Menu::group("Shop", [...])` | — | at least one of its entries is shown |

A resource link takes at most one of `filters`, `record` and `create`. Filter values have the same shape as the
list's `filter[…]` query: `json!({ "price": { "min": 5 } })`.

Every entry also takes these:

- `.label("…")`: replaces the resource's or page's `LABEL`.
- `.icon("…")`: an icon's name in the frontend's registry. Register the icon in the frontend, see
  [menu icons](/guide/frontend#menu-icons).
- `.sort(10)`: its place among its siblings. Lower comes first, and equal ones keep the order they were added
  in. Without one, a link sorts as its resource's or page's `SORT` (an address as 0), and a group as its
  lowest entry.
- `.can(|user: &User| user.is_manager)`: an extra rule on top of the entry's own access. The entry shows only
  when it returns `true`.

`Menu::link()` takes only a path (`/…`) or an `http(s)://` URL, and panics at once on anything else, such as
`javascript:`. The frontend drops such a link too, whichever backend sent it.

These are bugs in your code, so they panic too: `add` on a link, `key` on a link, a second place in one resource
link, or a place on a link that isn't a resource. A link to a resource or page that isn't registered on the panel
fails the bootstrap with a `500`, and the log names it.
