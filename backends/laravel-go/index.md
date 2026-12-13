# Laravel · Go

::: warning Not published yet
The Go module is not released. The code on these pages comes from the package and its demo app and may change.
:::

| | |
| --- | --- |
| Framework | Laravel Go (`go.laravel.com`, beta) |
| ORM | the Laravel Go ORM |
| Requires | Go 1.27, `go.laravel.com` v0.1.0 |
| Protocol | version 1.0, passes the conformance suite |

## Introduction

The Go backend serves your models to the kabinet frontend over the [protocol](/guide/protocol). You
declare resources, pages and policies in Go; the frontend is the same for every backend. It is one Go
module with two packages:

| Import path | What it is |
| --- | --- |
| `kabinethq.com/kabinet` | the core: resources, forms, tables, actions, metrics, pages |
| `kabinethq.com/kabinet/audit` | a plugin that keeps the history of records |

## Installation

Nothing is published yet, so your app uses the module from a local checkout. List both in a `go.work`:

```txt
// go.work
go 1.27.4

use (
	./demo
	./kabinet
)
```

Then require the module in your app's `go.mod` and point it at the checkout:

```txt
// demo/go.mod
require kabinethq.com/kabinet v0.0.0

replace kabinethq.com/kabinet => ../kabinet
```

::: tip
The `replace` is needed even with `go.work`: Go 1.27.4 otherwise looks for `v0.0.0` on the network.
:::

## Setup

First build the panel from your resources and pages. `kabinet.New` checks each resource against its model
when the app starts, so a typo stops the app instead of failing a request:

```go
var Panel = kabinet.New(Products(), Suppliers(), Categories()).
	Allow(func(user *models.User) bool { return user.IsStaff }).
	WithPages(Dashboard(), Overview())
```

`Allow` says who may sign in at all: your users table may hold customers as well as staff. It is required:
without it `Routes` panics when the app starts, so a forgotten rule can't open the panel to every user. See
[Security](./security).

The menu lists your pages, then your resources, in the order you registered them, each in its `Group`; `Sort`
reorders them. To build it yourself, or let modules add links to it, see [Menu](./menu).

Register the panel as a package (it brings its queued jobs), its broadcast channels and its tables. The
panel checks CSRF itself after sign-in, so remove CSRF from the web group:

```go
func Options() laravel.Options {
	return laravel.Options{
		Packages: []laravel.Package{Panel},
		Routes:   laravel.Routes{Web: Web, Channels: kabinet.Channels},
		Middleware: func(m *laravel.Middleware, cfg *config.Config) {
			m.Remove(middleware.ValidateCSRFToken{})
			m.Web.Append(auth.Session[models.User]{})
		},
		Migrations: []db.Migration{
			{Name: "0001_create_runs_table", Run: kabinet.CreateRunsTable},
			{Name: "0002_create_notifications_table", Run: kabinet.CreateNotificationsTable},
			{Name: "0003_create_uploads_table", Run: kabinet.CreateUploadsTable},
			{Name: "0004_create_jobs_table", Run: queue.CreateTables},
			// …your own tables
		},
	}
}
```

Serve the routes with `kabinet.Routes`: sign-in (`/csrf-cookie`, `/login`), then `/me`, `/logout` and the panel
for signed-in users. Your user type tells the client who is signed in:

```go
var Web = kabinet.Routes[models.User](Panel) // laravel.Routes{Web: Web}

func (u *User) Account() kabinet.Account {
	return kabinet.Account{ID: strconv.FormatInt(u.ID, 10), Name: u.Name, Email: u.Email}
}
```

The routes sit under `Panel.Prefix()`: `/kabinet` unless you pick another path with
`kabinet.New(…).WithPrefix("/admin/api")` (tell the frontend the same one: `createKabinet({ base })`). URLs in
responses (options, run files, downloads) follow the prefix. `kabinet.CheckProtocol` goes first, so a client
whose `X-Kabinet-Protocol` names another major version gets `426` before anything else runs. Sign-in is throttled
and checks `Allow`; record versions are keyed with your `APP_KEY`, which the app must have (see [Security](./security)).

`WithTheme(kabinet.Dark, true)` sets the look the panel starts in (`kabinet.System`, the device's, unless set) and
whether users may switch it. `WithThemeName("slate", true)` sets the visual theme it starts in, a frontend theme
plugin's name (the panel's default unless set), and whether users may pick among the themes the frontend has;
their choice stays on their device. Without the picker, that name is the only theme.

`WithButtons(kabinet.ButtonIcon)` shows the panel's buttons as icons alone (the label becomes the
tooltip); `kabinet.ButtonLabel` shows text only, and without it they show both. An action may say its own with
`Button` (see [Actions](./actions)). A button without an icon shows its label. The bootstrap carries it as
`buttons`, only when set.

`WithFiltersDropdown(true)` puts every table's filters behind a Filters button instead of above the list, unless a
table says its own (`Table.FiltersDropdown`, see [Resources](./resources#table)).

`WithActionsColumn()` shows View, Edit and Delete buttons on each row, next to its actions, so a click on the
row opens nothing; `WithActionsColumn(kabinet.RowEdit, kabinet.RowDelete)` only those. A table may say its own
(`Table.ActionsColumn`, `Table.NoActionsColumn`). `WithActionsMenu(true)` puts those buttons in the row's ⋯ menu,
above its actions, instead of icons; a table with its own column says its own (`Table.ActionsMenu`).

`WithTimezone("Europe/Kyiv")` shows and takes every moment in that IANA zone, for every user; without it, each user
sees moments in their own zone. A field, column, entry or filter may name its own (see
[Resources](./resources#dates)). The bootstrap carries it as `timezone`, only when set; a name that isn't an IANA
zone panics at startup.

`WithTranslator(kabinet.Catalog("uk"))` writes the panel's validation messages and errors (a 422's
"(and 2 more errors)", status texts such as "Not Found", a failed sign-in) in another language, and the bootstrap
tells the client its `locale` (`en` unless set). The core's text is English and is its own key: `Catalog` reads
the core's own translations (`uk` so far; text it has no translation of stays English), and any type with
`Locale() string` and `Translate(text string, params map[string]string) string` can stand in, such as one over
your app's translations. `params` fill `:name` placeholders, as in `The :attribute field is required.` Your own
labels and messages you write in the language you want. Without a translator the panel's English is the
framework's own, unchanged.

What the package gives you and what your app provides:

| Piece | Where |
| --- | --- |
| resource, page, metric, run, notification and file routes | `Panel.Routes` |
| sign-in routes | `kabinet.Routes` |
| the `User` model, the session guard, who may sign in (`Allow`) | your app |
| the prebuilt panel's pages (`WithFrontend`), `kabinet:install` and `kabinet:plugin` | the panel, as a package |
| pruning unused uploads and finished runs daily (`kabinet:prune-uploads`) | the panel schedules it; run the framework's scheduler (`schedule:run` from cron) |
| `kabinet_runs`, `kabinet_run_outcomes`, `kabinet_notifications` and `kabinet_uploads` tables | `kabinet.Create*Table` in your migrations |
| the jobs table and the worker | the framework: `queue.CreateTables`, `queue:work` |
| realtime notifications | the framework's broadcasting connection (`BROADCAST_CONNECTION`) |

Queued actions need a worker running `queue:work`. If you want a job held by a crashed worker to come back
quickly, swap in the panel's database queue:

```go
Register: func(app *laravel.Registrar) error {
	jobs := app.Config().Queue.Connections["database"]
	app.QueueConnection("database", queue.Connection{
		Driver: kabinet.ReclaimingDatabaseQueue(jobs.Table, 5*time.Second),
		Queue:  jobs.Queue,
	})
	return nil
},
```

### Frontend

The package serves a prebuilt panel (`@kabinet/vue`'s `dist`, with the Ukrainian language pack and the Ledger
theme) on a path or a host of its own:

```go
var Panel = kabinet.New(…).WithFrontend(kabinet.Frontend{
	Path: "/admin", // https://example.com/admin
	// or Domain: "admin.example.com"; both together work too
})
```

Every page there is a small HTML page that loads the panel and tells it the API prefix and its own path, so
changing either needs no rebuild of the frontend. With a `Domain`, the API is served on that host too. Without
`WithFrontend` nothing is served: your own build ([frontend](/guide/frontend)), with your components and themes.
With neither `Path` nor `Domain` the panel would take the whole site, so `WithFrontend` panics.

The panel's files come from `public/vendor/kabinet`, which `kabinet:install` downloads; until then, and always
with `CDN: true`, from cdn.jsdelivr.net. The framework serves the public directory, before the panel's pages.
`Version` picks the `@kabinet/vue` release: exact (`"0.2.1"`) or a range (`"^0.2.1"`). By default it is the range
this module speaks with (`kabinet.FrontendVersion`). The CDN serves a range's newest release; `kabinet:install`
downloads it, and running it again after a new release fetches that one, and updates the installed plugins (below):

```sh
go run . kabinet:install --frontend
```

The Go core has no config or provider to write, so `kabinet:install` only does those two: `--frontend` only
downloads the panel and `--plugins` only updates the plugins, as in the PHP core, for example in a deploy step.

`Plugins` adds runtime plugins (`[]string{"/plugins/tabs/"}`: folders with a `plugin.json`); they need no rebuild
either.

`kabinet:plugin` installs a runtime plugin from npm, no Node needed:

```sh
go run . kabinet:plugin install @kabinet/tinymce        # the newest release; @kabinet/tinymce@^0.1 for a range
go run . kabinet:plugin update                          # each to the newest release in its range
go run . kabinet:plugin list
go run . kabinet:plugin remove @kabinet/tinymce
```

It puts the plugin in `public/vendor/kabinet-plugins`, checked against the registry's hash, and the panel loads it
without being listed in `Plugins`. A plugin with a backend part names its Go module in its `package.json`
(`"kabinet": {"go": "example.com/plugin@v0.1.0"}`), and `install` runs `go get` for it unless the app's build has
that module already, even as a dependency of another one. Import and register it, then rebuild the app: Go code
takes effect only in a new build. `update` keeps each plugin in the range it was installed with (`^` its release
when none was given), so a new minor of a 0.x plugin waits for an `install` that names it. `remove` leaves the
backend part to you. `WithRegistry(url, token)` is asked
first, then npmjs.org: a private registry needs to hold only the packages that are not public, and the token is
never sent to npmjs.org.

### Realtime notifications

kabinet picks no transport: it sends each notification through Laravel Go's broadcasting, on the private
channel `kabinet.users.{id}`, and the bootstrap tells the browser how to connect. Which client connects is
the frontend's choice (`@kabinet/realtime-pusher`, …); with no client for the transport it polls.

| `BROADCAST_CONNECTION` driver | `bootstrap.notifications.realtime` |
| --- | --- |
| `reverb` (Reverb, Soketi, Pusher: any Pusher-protocol server) | `transport: "pusher"`, auth at `/broadcasting/auth` |
| `log`, `discard` | `null`: the frontend polls |

Laravel Go has no Centrifugo driver, so the Go core has no `centrifugo` transport. The channel's
authorization is `kabinet.Channels`, served by the framework at `POST /broadcasting/auth`.

## Running the demo

The demo is a small shop: products, categories and suppliers. Start the repo's database with
`docker compose up -d --wait`, then from `go/demo`:

```sh
go run . migrate:fresh --seed
go run .                         # HTTP on 8340
go run . reverb:start            # Reverb on 8380
go run . queue:work --sleep=1
go test ./...
```

The frontend for it is `js/demo` on port 5302. The Rust demo runs on 8300 and the PHP one on 8310.
