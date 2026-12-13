# Concepts

Short definitions of the building blocks. Each one is implemented on all three cores;
names and shapes may still change.

## Resources

A resource wraps a model and declares how it is listed, edited and viewed:

- **Form** — typed fields (text, number, select, relationship select, file, …). Validation runs on the server;
  a `422` maps each error to its field.
- **Table** — columns, sorting, search, filters, pagination and summaries. Only sorts and filters the
  resource declares are accepted; anything else is a `422`.
- **Infolist** — a read-only view of a record.
- **Actions** — see below.

Every record has a **version** (`_version`, a fingerprint of the whole row). A save or a record action with
a stale version is a `409`, so two people cannot overwrite each other.

A field can depend on others: shown only when a value matches (`visible_when`), with options that follow another
field, or with its state — read-only, required, a forced value — computed on the server from a rule that may read
the database (form sync). The same rule runs again on save.

File and image fields upload the file first; the form stays JSON and refers to the upload. The record keeps the
file name; the old file is removed only after the save commits.

Access is checked on the server for the resource, each record, each field and each action.
A field can be hidden or read-only per user; a hidden field disappears from the schema, rows and
records, and input for it is ignored. Records are always loaded through the resource's policy scope,
so other users' rows are simply not found.

## Pages

A **page** is a tree of blocks — section, grid, tabs, table, form, actions, metric — sent as schema
and rendered by the one frontend renderer. The server filters the tree by the user's permissions.
A resource's own list, create, edit and view screens are default page trees; you can replace or extend them.
Tables can be linked as master-detail, and relation managers are tables limited to a parent record.

A **custom page** is a pair: your own API under `/kabinet/pages/{page}/*` (behind the panel's auth and CSRF)
plus your own Vue page. It gets the same menu entry, permissions and typing as a resource.

## Actions

An action is a command: on one record, on a selection (bulk), or standalone. It may carry its own
form, and its result can tell the UI what to do next (show a message, open a record).

- Permission is checked before the record is even looked up.
- A bulk action authorizes **each record** individually; refused or failed records are reported,
  not fatal. The result is `{ total, succeeded, failed, failures }`.
- Each record change runs in a database transaction.

A bulk action can run on a selection or on **all records** matching the list's filters and search.
An action's result can carry **effects**: refresh the table, open a record, download a file, show a modal,
or send an event to your own components.

Export (CSV / XLSX) is a standalone action: the `kabinet/export` package on PHP, built in on Rust and Go. Import comes
from kabinet Pro on PHP; the Rust and Go cores still ship it built in.

## Runs

A **queued** action returns `202` with a run id immediately; the work goes to the framework's queue
and is done by a separate worker, one job per record. Poll `GET /kabinet/runs/{run}` for progress.
Each record is changed exactly once, even if a worker dies mid-run: the change and its result are
written in one transaction. A run can carry a file (for example, an export).

## Notifications

The server stores notifications per user (for example, "your run finished"). The frontend
polls `GET /kabinet/notifications` and, when the backend pushes them, also receives them on the user's own
channel. The backend sends through its framework's broadcasting and the bootstrap names the transport (`pusher`
for Reverb, Soketi or Pusher; `centrifugo`); the app registers a client package for each transport it supports.
Realtime is a backend capability, not a requirement: without it, or without a client for it, the frontend polls.

## Search

A resource's table search also looks in relationship columns (only among related records the user may see) and
matches an exact key. Global search (`GET /kabinet/search`) runs each menu resource's list search and returns the
top five of each.

## Plugins

The core fires one event, **record changed**, for every change the panel makes — create, update, delete, restore,
an action — with `before` and `after` as the protocol shows them. Listeners run in the same transaction, so a failed
save records nothing. Two hooks let a plugin add a route under a record (with the record's own access rules) and a
key to the resource schema.

The **audit plugin** is built only on these: it keeps the last N changes of each record and serves them at
`GET /kabinet/resources/{resource}/records/{id}/audit`, showing each reader only the fields they may see. The frontend
shows them as a History section in the record view. The same hooks fit webhooks, notifications or a search index.
