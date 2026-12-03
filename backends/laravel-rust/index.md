# Laravel · Rust

::: warning Not published yet
The crate `kabinet` is not released. The code on these pages comes from the prototype and may change.
:::

| | |
| --- | --- |
| Framework | [Laravel Rust](https://crates.io/crates/laravel-rust) (beta 0.1.x) |
| ORM | the Laravel Rust ORM |
| Requires | Rust stable, PostgreSQL |
| Protocol | version 1, passes the conformance suite |

This backend implements the [protocol](/guide/protocol) like every other: the same frontend works with it
unchanged. What differs is how you declare resources, pages and policies — the pages in this section.

- [Pages and layout](./pages)
