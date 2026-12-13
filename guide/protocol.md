# Protocol

## Introduction

The backend and the frontend share nothing but a versioned JSON protocol over HTTP. Any backend that speaks it
can drive the panel: that is how the Rust, PHP and Go backends stay in step.

You only need this page if you write your own frontend, a custom page's API, or a new backend. Apps built from
resources and pages never touch the protocol directly.

## Key rules

- **The server sends schema and data, never HTML.** The frontend renders from a closed set of
  pre-built components, plus the app's own components for form fields, columns and entries,
  named `vendor/Component` (`CustomField`, `CustomColumn`, `CustomEntry`). The frontend renders only the components it has registered.
- **Schema, data, state and commands are separate.**

  | Part | Contains | Lives |
  | --- | --- | --- |
  | Schema | components, layout, rules | server, cacheable per permissions |
  | Data | records, options, metrics | server, paginated |
  | State | field values, filters, open dialogs, selection | client only |
  | Commands | actions, create / update / delete, validate | separate requests |

- **Record keys are opaque strings.** An integer id, a UUID or a ULID is always sent as a JSON string,
  and so are foreign keys and `ids` lists. The backend decides what a key looks like; a key it cannot read
  is a `404`.
- **Dates are ISO 8601.** A moment is in UTC with `Z` (`2026-12-03T10:15:30Z`, fractional seconds optional);
  a day is `YYYY-MM-DD`. Days are never shifted. Moments are shown and entered in a time zone: the field's
  `props.timezone`, else the panel's `timezone` from the bootstrap, else the user's own. The zone never changes
  the wire value, which stays in UTC. A date range filter (`DateRangeFilter`) takes `filter[key][from]`
  (inclusive) and `filter[key][before]` (exclusive): days, or with `time` moments, which the frontend works out
  from the days the user picks, in that same zone.
- **Language:** the bootstrap's `locale` (BCP 47) names the language the backend writes labels and messages in;
  the frontend shows its own text in it. Text keeps no translation keys on the wire: the backend sends it
  translated.
- **Validation errors:** `422 { message, errors }`, exactly one message per field. A Repeater's row
  error is keyed `key.index.field` (`contacts.0.name`).
- **Values are scalars, except a Repeater's or a Builder's:** a list of rows (`Rows`), each a flat object of its
  fields' values, `[]` when empty, never `null`. A Builder's row also has `type`, the name of its block.
  A MorphToSelect's value is `{ type, key }` (`Morphed`): a resource's name and a record's key, or `null`; each
  type's options come from its own `optionsUrl` (the field's, with `?type=`).
- **A record is an envelope.** `{ id, title?, values, display?, can, version, trashed? }`: the field values apart
  from what the server says about the record, so a field may be called anything. `title` is the record's title, as
  global search shows it. A create sends `{ values }`, an update `{ values, version }`, a record action
  `{ values, version }`.
- **`can` is per record.** `update` and `delete`; a deleted record also `restore` and `force_delete`. When the
  resource has record actions, `can.actions` lists those this user may run on this record now (`["ship"]` only for
  a paid order); the client hides the rest, and running one not listed is `403`.
- **The server may format a value itself.** A list row and the view page carry `display` (`{ quantity: "Out of
  stock" }`): text shown instead of the value, by column or entry key. The value stays, for sorting, summaries and
  custom components. A computed column or entry (no column of its own) is a value like any other, only in rows and
  the view page; it sorts and filters only by the app's own query.
- **A cell can edit a form field.** A column's `edit` names a field of the resource's form (`edit: "category_id"`
  on the category column). The client edits it with the fields that read it (`depends_on`, `visible_when`,
  `sync_on`), from the record as it is now, and saves them as an ordinary update; nothing new on the server.
- **The server sends words, not headings.** A page and a resource have a menu `label`; an optional `title` is their
  screen's heading and browser tab when it differs (`label: "Sales"`, `title: "Sales overview"`). A record screen is
  named by the record's `title`; the client adds its own words ("Edit", "New").
- **The server builds the menu.** The bootstrap's `menu` is a tree in its final order, already filtered for the
  user: links (`resource`, which may add `filters`, `record` or `create`; `page`; or `url`, a path or an
  `http(s)` URL only) and groups (`items`, never empty). The client draws it as it is. `resources` and `pages`
  list what the user may open. An `icon` is a name in the frontend's icon registry; an unknown name shows no icon.
- **A table may open records its own way.** A table block's `open.form` (`page`, `modal`, `drawer`) beats the
  resource's for the records it opens, their form and its "+ New": a list opening pages, a relation manager drawers.
- **A relation manager lists a record's relation.** A table block's `relation` names a relation of the page's
  record. Its requests carry `via[resource]`, `via[record]` and `via[relation]` (the page's resource, its record's
  key, the relation): the list, an action over `all` and a standalone action's `query`, and a create. The server
  lists only the record's related records among those the user may see, and a create through it joins them:
  `has_many` sets the foreign key (a morph's type and key too), `many_to_many` attaches the new record. A
  `many_to_many` relation is linked and unlinked at `…/records/{id}/relations/{relation}/attach` and `/detach`
  (`{ ids }`), with candidates at `/options`; both need `update` on the record.
- **A form field may carry a hint.** `props.helper_text` (since 1.4), shown under the field.
- **A Password holds any secret.** Since 1.5 its `props.minLength` says the shortest it takes when not 8 (0 for
  any), and `props.multiline` edits it in a textarea, line breaks kept (a PEM key).
- **A field may take the whole width.** Since 1.6 a form field's `props.full_width` widens it past the column the
  others share, such as a rich text editor; a client that doesn't know it shows it as wide as the rest.
- **Buttons may show icons.** Since 1.6 an action may name an `icon` and say how its button shows (`display.show`: `icon`,
  `label` or `both`); the bootstrap's `buttons` is the default for the panel's own buttons and the actions that don't
  say. Absent: `both`. A button without an icon shows its label; an icon-only one keeps its label for screen readers.
- **A filter may start set.** Since 1.6 a filter's `props.default` is the value it starts with, as the client sends it;
  with `props.required` it can't be cleared, and the server takes `default` when the list query has no value for it
  (a report's year).
- **Summaries may be named.** Since 1.6 a `NumberColumn`'s `props.summary_labels` names its summaries in the
  footer instead of the client's own name, by summary: a text, or `false` for the number alone.
- **Filters may sit in a dropdown.** Since 1.6 a table's `ui.filters.menu` puts the toolbar's filters behind a
  Filters button next to the search. A table's `ui.search` is false when it shows no search box, though a picker
  may still search its list.
- **An action may send the user to a URL.** Since 1.7 its effect may be `url`: an `http(s)` or same-site address
  (`/…`), in a new tab with `new_tab`; a client that doesn't know it says the action's done.
- **Rows may open by buttons only.** Since 1.7 a table's `ui.actions.column` lists which of View, Edit and Delete each
  row shows as icons (as its `can` allows too), with its actions in one menu; a click on the row no longer opens it.
  With `ui.actions.menu` those go in the menu too, first.
- **A record action says where it shows.** Since 1.7 its `display.on` lists `table`, `view` and `edit` (the form of an
  existing record); absent, `table` and `view`.
- **A filter may be free text.** Since 1.8 a `TextFilter` sends `filter[key]=text`; the server matches it its own way
  (by default the column equal to it), and a blank one is unset.
- **The view page may open its own way.** Since 1.9 a resource's `open.view` (and a table block's) opens its view
  page apart from its form: a page whose "Edit" opens a drawer over it, say. Absent, it opens as `open.form`.
- **A record may have pages of its own.** Since 1.10 a resource's `pages.record` lists them with their trees, and `GET …/records/{id}/view?page={name}` reads the record for one (403 when the user may not open it).
  Only an `open` effect with `page` leads there.
- **A value may be a link.** Since 1.10 a row or a view record may carry `urls`: a column's or entry's link by its key.
- **A table block may pick its columns.** Since 1.11 a table block's `columns` names the columns it shows, in order; a
  relation manager without it leaves out the columns that only name the page record. A Repeater's `inline` puts a
  row's fields on one line.
- **A custom page may have actions.** Since 1.12 a page's schema may list `actions`, all `standalone`: they run by
  `POST /kabinet/pages/{page}/actions/{name}` with `{ values? }`, and answer `{ effect? }` as a resource's standalone
  action does. Never queued. The bootstrap may carry a `brand`: the header's `name` and `logo`.
- **Plugins may be configured by the server.** Since 1.13 the bootstrap's `plugins` holds frontend plugins' options by
  package name; each plugin says what its own mean.
- **1.14 regroups what earlier minors added** (1.x is pre-stable): a resource's `form_mode` and `view_mode` are
  `open: { form, view? }` (a table block's too); `record_pages` are `pages.record`, each with its `layout`; a
  table's `searchable`, `filters_dropdown`, `actions_column`, `actions_menu` and `per_page_options` are
  `ui: { search, filters: { menu, label, count, chips }, actions?: { column, menu }, per_page_options?, density, sticky: { header, column } }`; an action's `button`, `group`
  and `show_on` are `display: { show?, group?, on? }`; a list's `meta.total` is `meta.filtered`, and `meta.total`
  now counts every record while filters or a search narrow the list, when the backend counts it; the realtime
  config's `authEndpoint` is `auth_endpoint`. A field's `readonly` (since 1.2 `editable: false`) and a menu item's
  `group` are gone. New in 1.14: the bootstrap's `headings: bar` (cards' titles as a strip, their actions at its
  right), a table block's `heading` (its own title, or `false` for none) and an action's `display.menu` (its button
  in the `⋯` menu), a table block's `per_page`, a column's `toggleable` (`shown` or `hidden`: the user may hide it) and `copyable`, and an entry's `copyable`.
- **The look is the theme's unless the backend says.** Since 1.15 a table's `ui` holds only what the backend set:
  `density`, `sticky`, `filters` and each of its flags may be absent, and then the theme's default applies, else the
  frontend's (`normal`, not sticky, filters in the bar, the Filters button with its label and count, chips on). The
  bootstrap's `headings` may say `plain` too; absent, the theme's default, else `plain`.
- **A value may open a record.** Since 1.16 a row or a view record may carry `links`: by a column's or entry's key, the
  `{ resource, record, opens }` its value opens, only for a record the user may view. A table's `opens` says where its
  own rows go: `view` (when absent), `edit` or one of `pages.record`.
- **Rich text is cleaned by the server.** A RichEditor's HTML keeps only its markup, on save and when sent; see
  [Rich text](#rich-text).
- **Flags are written only as `true`.** An optional flag that is off is simply absent. A table's `ui` is the
  exception: a flag there may be `false`, to override the theme's default.
- **Sessions, not tokens.** The panel is a same-site SPA: framework session plus CSRF
  (`XSRF-TOKEN` cookie → `X-XSRF-TOKEN` header).

## Rich text

A RichEditor's value is HTML, and the server keeps only some of it, on save and when sent (an HtmlEntry over the
same column too). What it keeps is one of:

- **BASIC**, the default: `p br strong em u s code pre blockquote h2 h3 ul ol li hr`, `a` with `href`, and tables:
  `table caption colgroup col thead tbody tfoot tr th td`, with `colspan rowspan` on `th td` and `span` on
  `col colgroup`.
- **BASIC plus** the elements and attributes a field allows (the attributes on every kept element).
- **WIDE minus** the elements and attributes a field disallows. WIDE, the "safe HTML" base: elements `a abbr address
  article aside b bdi bdo blockquote br caption center cite code col colgroup dd del details dfn div dl dt em
  figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li mark ol p pre q rp rt ruby s samp section
  small span strong sub summary sup table tbody td tfoot th thead time tr u ul var wbr`; attributes on any element
  `class style id title lang dir align valign width height colspan rowspan span href target rel src alt cite datetime
  start reversed type color face size border cellpadding cellspacing scope headers abbr open`.
- **Raw:** no cleaning, the HTML as given. Only for trusted authors: the panel still drops what can run when it shows
  the HTML, but anything else reading the column gets it as stored.

Whatever the set, these are always refused: the elements `script style iframe object embed form input textarea button
link meta base`, any `on…` attribute, `srcdoc`, `formaction` and `xlink:href`. URL attributes (`href`, `src`,
`cite`) keep only `http`, `https`, `mailto` and relative URLs; anything else (`javascript:`, `data:`…) is dropped.

On the wire (since 1.4) a RichEditor and an HtmlEntry carry `props.markup = { elements, attributes }`, the whole set
the server keeps, sorted and lowercase, only when it differs from BASIC; or `props.raw: true`. Never both. The
built-in editor holds BASIC, and of a wider `markup` what it can (`div`, `span`, the listed attributes); an editor
plugin (`@kabinet/tinymce`) holds any.

## JSON Schema

The protocol is described in JSON Schema 2020-12, one file per area. Conformance tests validate every
response of every core against these files.

| Schema | Describes |
| --- | --- |
| [common](/protocol/1/common.schema.json) | `Key`, `Moment`, `Day`, options, errors |
| [auth](/protocol/1/auth.schema.json) | current user, channel auth |
| [bootstrap](/protocol/1/bootstrap.schema.json) | panel bootstrap, menu, notification config |
| [fields](/protocol/1/fields.schema.json) | form fields, columns, filters, entries |
| [resource](/protocol/1/resource.schema.json) | resource schema, table, actions |
| [page](/protocol/1/page.schema.json) | page schema, layout, blocks |
| [records](/protocol/1/records.schema.json) | records, abilities, list pages, summaries |
| [actions](/protocol/1/actions.schema.json) | action results, effects, runs |
| [metrics](/protocol/1/metrics.schema.json) | value, progress, partition, trend |
| [notifications](/protocol/1/notifications.schema.json) | notifications |

Each file's `$id` is its URL on this site: `https://kabinethq.com/protocol/1/<name>.schema.json`.

## Paths

Every route is under a prefix the app chooses; the default, used throughout these docs and the schemas, is
`/kabinet` (`GET /kabinet/bootstrap`, `GET /kabinet/resources/{resource}/records`, …). The bootstrap doesn't
carry the prefix: the frontend needs it to ask for the bootstrap, so it is configured on both sides
(`createKabinet({ base })` in the frontend).

## Realtime

`bootstrap.notifications.realtime` says how new notifications are pushed, by `transport`; `null` means the backend
has no transport the protocol knows, and the client polls `GET /kabinet/notifications` every `poll` seconds. The
client polls in any case: a push only makes the list fresh sooner.

```jsonc
// Pusher protocol (Reverb, Soketi, Pusher)
{ "transport": "pusher", "key": "app-key", "host": "ws.example.com", "port": 443, "scheme": "https",
  "auth_endpoint": "/broadcasting/auth", "channel": "private-kabinet.users.42", "event": "notification.created" }

// Centrifugo
{ "transport": "centrifugo", "url": "wss://ws.example.com/connection/websocket", "auth_endpoint": "/broadcasting/auth",
  "channel": "kabinet.users#42", "event": "notification.created" }
```

- Channels are `kabinet.<what>.<id>`; a transport adds only what it requires: Pusher `private-` in front,
  Centrifugo `#` before the id (a user-limited channel: Centrifugo itself admits only that user).
- `auth_endpoint` (same origin, session and CSRF) answers as the transport expects: for Pusher, the private
  channel's signature `{ auth }` for `socket_id` and `channel_name`; for Centrifugo, a connection token `{ token }`
  (a JWT whose `sub` is the user's key).
- An event carries one notification. Pusher sends it as the event's data; Centrifugo has no event names, so the
  publication is the notification with the name in `event`.

## Versions

The protocol has a `major.minor` version. `/protocol/1/` holds the latest minor of major 1.

**1.x is the pre-stable line:** while it lasts, a minor version may rename, move or drop fields, not only add
them. Keep the backend and the frontend on the same minor and read the release notes before updating. Protocol 2.0
will be the first stable version; from then on a minor only adds, so a server serves every minor of its major.

- The client sends `X-Kabinet-Protocol: <major>.<minor>` with every request. `GET /kabinet/bootstrap` answers with
  `protocol: "1.0"`, so a newer client learns what the server lacks.
- No header (or an empty one) — nothing is checked: curl, scripts and file links work as is.
- Same major, any minor — a normal answer.
- Another major, or not a version (`1`, `1.0.0`, `v1.0`) — `426 { message, protocol }`, before sign-in, CSRF and
  any write. The frontend shows "The panel was updated. Reload the page."
- When a later minor adds a component, the server will turn it into what an older client knows; schema
  responses already carry `Vary: X-Kabinet-Protocol` for that.

## Conformance

The suite of HTTP tests in `conformance/` is the executable spec: 165 tests, run against a fresh seed with the
backend, its realtime server (if any) and one worker. Every response is validated against the JSON Schema. A
backend declares a protocol version by passing that version's suite.
