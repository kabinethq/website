# Authentication and security

## Introduction

The panel is an API: every request is checked on the server, whatever the frontend shows or hides. This page
covers who may sign in, how a session works, what every request checks, and the limits that keep one user from
tying up the server.

## Who may sign in

`kabinet.Routes` signs users in with the app's session guard (`auth.Session[models.User]`). Your users table may
hold customers as well as staff, so the panel needs a rule for who is staff. Give it one with `Allow`:

```go
var Panel = kabinet.New(Products(), Suppliers()).
	Allow(func(user *models.User) bool { return user.IsStaff })
```

The rule is checked at sign-in and on every request after it:

- At sign-in, a user it refuses gets the same answer as a wrong password (422), so the form doesn't tell who is
  staff.
- A signed-in user it stops allowing (you changed their role) gets a 403 on every route but sign-in.

::: warning
Without `Allow` the app doesn't start: `Routes` panics and names the missing rule. A forgotten rule must not
open the panel to every user in the table.
:::

## Sessions and CSRF

The frontend is served from the same site as the API, so the panel uses the framework's session cookie and CSRF
protection. There are no API tokens.

| Endpoint | What it does |
| --- | --- |
| `GET /kabinet/csrf-cookie` | sets the `XSRF-TOKEN` cookie before the first write |
| `POST /kabinet/login` | `{ email, password }`; starts a new session (a new session id) |
| `GET /kabinet/me` | the signed-in user |
| `POST /kabinet/logout` | ends the session on the server too |

Every write needs the CSRF token (the `X-XSRF-TOKEN` header). The panel checks it after sign-in, so a guest's
request is a 401, not a 419: take CSRF out of the web group, as [Setup](./#setup) shows.

### Login throttling

Only failed attempts count:

- 5 a minute for one email from one address. The email is compared lowercased and in ASCII, so `ánn@` and
  `ann@` share a counter, as an accent-insensitive database collation would find the same user for both.
- 30 a minute from one address across all emails, against password spraying.

Past either limit the answer is a 429 with `Retry-After`. A successful sign-in clears only the email's counter.

## What every request checks

| Check | Where |
| --- | --- |
| Signed in, and allowed by `Allow` | every route but sign-in |
| The resource's `CanViewAny` | every request to a resource, its page blocks and its menu entry |
| The resource's `Scope` | every list, lookup, total, option list and bulk command: records outside it are a 404 |
| The record's ability (`CanUpdate`, `CanDelete`, …) | every request about one record, in bulk too |
| Field visibility and read-only | what a user reads and writes, actions and sync included |
| An action's `Authorize` | before it runs, and again in the queue worker, with the run's user, `Allow` and `CanViewAny` |

::: tip
The panel wraps your `Scope` (and a relationship's) in its own group. An `OrWhere` in it can't swallow the
filters and keys the panel adds after it.
:::

Some things are open unless you say otherwise. A page is open to every panel user until you give it
`Authorize`. An action or a metric is open to everyone who may open its resource until you give it `Authorize`.
Do it for anything that changes data outside one record.

## Limits

| What | Limit |
| --- | --- |
| Rows per page (`per_page`) | 100 |
| Page number | 1,000,000; past it the first page |
| A bulk command's `ids` | 1,000 (422 past it) |
| A bulk command over all matching records, run in the request | 1,000 records (422 past it); queue the action for more |
| A file or image field, the import's file | 10 MB (`kabinet.MaxFileSize`) unless the field sets `MaxSize` |
| Uploads | 30 a minute per user |

Uploads no save took, and finished runs with their files, are deleted after a day by `kabinet:prune-uploads`,
which the panel schedules daily. Run
the framework's scheduler (`schedule:run` every minute from cron) so it runs, or run the command yourself.

## Record versions

Every record the panel sends carries a `version`, and a write with a stale one is a 409. The version covers
every column of the row, those the user may not see too, so it is a keyed hash (HMAC-SHA256 with your
`APP_KEY`): a user can't test guesses of a hidden column against it. Rotating `APP_KEY` changes every version, so
forms open at that moment get one 409. Without an `APP_KEY` the first record read panics.

## Realtime

A user joins only their own notification channel (`kabinet.Channels`), authorized by the session on each
subscription. Laravel Go has no Centrifugo driver, so there are no long-lived connection tokens to expire.

## Things to know

- `Unique()` on a field checks the whole table, not the user's `Scope`. In a multi-tenant app it tells a user
  whether a value exists in another tenant.
- Fixed `filters` on a page's table narrow the list for convenience. What a user may see is the `Scope`.
- A plugin's record route (`RecordRoute`) gets a record the user may see: the panel finds it through the
  resource's `Scope` first.
- Routes you add under the prefix get nothing from the panel: put them behind the session, `auth.Authenticate`
  and the CSRF check, and check `Allow`'s rule yourself.
