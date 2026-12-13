# Introduction

::: warning Experimental
kabinet is at 0.x, and every API on this site may change. Published so far: `kabinet/laravel` on Packagist and
`@kabinet/vue` on npm ([install](/backends/laravel-php/)). The Rust and Go cores are not published yet
and are a few protocol versions behind PHP.
:::

kabinet is a framework for admin panels and business applications — back-offices, CRMs, internal tools.
You describe **resources** (models with their forms, tables, filters and actions) on the server;
a ready-made frontend renders them. When the standard UI is not enough, you replace any part of it in Vue.

> Build business applications in Rust, PHP or Go. Customize everything in Vue.

## How it fits together

```
Your application        resources · pages · policies · plugins
      │
Backend core            Laravel Rust │ Laravel PHP │ Laravel Go
      │
JSON protocol           schema · data · commands  (versioned, JSON Schema)
      │
Headless frontend       Vue 3.6 Vapor · component registry · composables
      │
UI                      standard components · your own components and pages
```

- **Three cores.** The backend exists for [Laravel Rust](https://crates.io/crates/laravel-rust),
  Laravel PHP (Laravel 9.52+, PHP 8.3+) and Laravel Go. The same protocol conformance suite checks each one,
  so the frontend does not know — or care — which one it talks to.
- **API only.** The server never renders HTML. It returns JSON: schemas, records, results.
- **One frontend.** Vue 3.6 Vapor first; regular Vue components work through interop.
- **Server-authoritative.** The client may evaluate simple expressions (a restricted AST, not JavaScript)
  for instant feedback, but the server re-checks everything.

## Four levels

| Level | What you write | Frontend code |
| --- | --- | --- |
| 1. Declarative resources | CRUD, tables, forms, filters, actions | none |
| 2. Custom components | your own fields, columns, widgets, themes | Vue components |
| 3. Custom pages | your own API + your own Vue page, inside the panel | Vue page |
| 4. Headless | the API and composables, without the standard UI | anything |

## Styling

Styles are separate from JavaScript. Components expose stable markup — `data-part` and `data-state`
attributes — and take every color, spacing and radius from CSS custom properties. The standard styles
live in `@layer`, so your own CSS wins without `!important`. Changing tokens or overriding CSS
needs no rebuild; a custom build is optional.

## Next

- [Concepts](./concepts) — resources, pages, actions, runs, notifications.
- [Frontend](./frontend) — `@kabinet/vue`: mounting the panel, your own components, styling.
- [Protocol](./protocol) — the JSON contract between backend and frontend.
- [Backends](/backends/) — Laravel · Rust, PHP, Go; how each declares resources and pages.
- [Roadmap](./roadmap) — what is proven and what is open.
