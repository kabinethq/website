---
layout: home

hero:
  name: kabinet
  text: Build business applications in Rust, PHP or Go.
  tagline: Customize everything in Vue. — Experimental, pre-release; nothing is published yet.
  actions:
    - theme: brand
      text: Try the demo
      link: https://demo.kabinethq.com
    - theme: alt
      text: Read the guide
      link: /guide/

features:
  - title: Three backend cores in parity
    details: Laravel Rust, Laravel PHP (Laravel 9.52+, PHP 8.3+) and Laravel Go implement the same panel. One shared conformance suite keeps them in step.
  - title: A versioned JSON protocol
    details: The server sends schema and data, never HTML. The protocol is described in JSON Schema and every core is checked against it.
    link: /guide/protocol
    linkText: Protocol overview
  - title: Headless Vue Vapor frontend
    details: One frontend for all cores, built on Vue 3.6 Vapor. Restyle it with CSS tokens, @layer and data-part / data-state selectors — no rebuild needed.
  - title: Security on the server
    details: Every action, filter and export checks access itself. Policies apply to panels, resources, records, fields, actions and pages; schema and menu are filtered server-side.
  - title: Four levels of customization
    details: Declarative resources → custom components → custom pages → headless. All four in the same framework.
    link: /guide/concepts
    linkText: Concepts
---

::: warning Early and experimental
kabinet is in active prototyping. APIs, the protocol and package names may change without notice.
Nothing is published yet: the packages build from source. The [demo](https://demo.kabinethq.com) is the quickest way to look at it.
:::
