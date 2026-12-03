# Backends

The frontend talks to any backend that speaks the [protocol](/guide/protocol). A backend is a framework
plus an ORM; each has its own section with the same pages, so you can switch between them.

| Backend | Status |
| --- | --- |
| [Laravel · Rust](./laravel-rust/) | prototype, protocol 1 |
| [Laravel · PHP](./laravel-php/) | prototype, protocol 1 |
| [Laravel · Go](./laravel-go/) | prototype, protocol 1 |
| NestJS · TypeORM | planned |

Every backend proves it is in parity by passing the shared conformance suite of the protocol version it
declares.
