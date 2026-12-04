# Frontend

## Introduction

`@kabinet/vue` is the panel's user interface, built on Vue 3.6 Vapor. The backend sends the schema and the data;
the frontend draws the menu, tables, forms and pages from them. The same frontend works with every backend.

Most apps only mount it and adjust the colors. When a built-in field or page is not enough, you register your
own Vue component.

::: warning Not published yet
The package lives in `js/vue` and is used through a pnpm workspace (`"@kabinet/vue": "workspace:*"`).
:::

## Mounting the panel

```ts
import '@kabinet/vue/style.css'
import { createKabinet, RelationshipSelect, Select } from '@kabinet/vue'

createKabinet({ components: { Select, RelationshipSelect } }).mount('#app')
```

The panel calls the API under `/kabinet` on its own origin. If the backend mounts it elsewhere, say so with `base`
(the backend's setting and this one must match):

```ts
createKabinet({ base: '/admin/api' }).mount('#app')
```

Every request goes under `base`: the API, file uploads and downloads. In development, let Vite proxy those requests
to the backend:

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const backend = process.env.KABINET_BACKEND ?? 'http://127.0.0.1:8300'

export default defineConfig({
  plugins: [vue()],
  resolve: { dedupe: ['vue'] },
  server: { proxy: { '/kabinet': backend, '/broadcasting': backend } },
})
```

- The package ships its `.vue` and `.ts` sources, and your Vite compiles them. Vapor output must match the
  exact Vue version that runs it, and Vue 3.6 is still a release candidate.
- `resolve.dedupe: ['vue']` keeps one copy of Vue for your app, the panel and Reka UI.
- `/broadcasting` is needed only when the backend's realtime auth endpoint lives there (Laravel's default).

## Realtime notifications

The panel polls the user's notifications. When the backend also pushes them, its bootstrap names the transport
(`pusher` or `centrifugo`) and how to connect. The panel itself has no transport: register the clients your app
supports, each a small package of its own.

```ts
import { createKabinet } from '@kabinet/vue'
import { pusher } from '@kabinet/realtime-pusher'          // Reverb, Soketi, Pusher (pusher-js)
import { centrifugo } from '@kabinet/realtime-centrifugo'  // Centrifugo (centrifuge-js)

createKabinet({ realtime: [pusher(), centrifugo()] }).mount('#app')
```

- No client registered for the backend's transport, or a backend without realtime — the panel only polls
  (and warns in the console during development).
- Polling runs only while the subscription is down: it stops once the client is subscribed (the list refreshes
  then) and resumes when the connection drops.
- Each client authorizes at the endpoint the bootstrap names, with the session cookie, the CSRF token and the
  protocol header.

A client of your own (say, to replace one of these) is an object with the transport's name and a `connect` function:

```ts
import type { RealtimeTransport } from '@kabinet/api'

const mine: RealtimeTransport = {
  name: 'pusher',
  // config: the bootstrap's `realtime` plus `headers` for the auth endpoint
  connect(config, onEvent, onLive) {
    // onEvent(): each `config.event` on `config.channel`
    // onLive(true) once subscribed, onLive(false) when the connection drops — the panel polls meanwhile
    const socket = openMySocket(config, onEvent, onLive)
    return () => socket.close()  // called when the panel unmounts
  },
}
```

## Your own components

The backend names a component for each field, and the frontend renders only components it has registered.
To add your own, or to replace a built-in one, pass them to `createKabinet`:

```ts
createKabinet({
  components: { Select, RelationshipSelect, ColorPicker },  // names a schema may use
  overrides: { TextInput: MyTextInput },                    // replaces a built-in
  loginNote: 'Use your company account.',                   // text under the sign-in form (optional)
}).mount('#app')
```

A form field is a regular Vue component. It gets its value through `v-model` and the field's props from the schema
(`label`, `required`, `readonly`, `error`, and its own props such as `options`):

```vue
<script setup vapor lang="ts">
const model = defineModel<string | null>()
defineProps<{ label?: string; required?: boolean; readonly?: boolean; error?: string }>()
</script>

<template>
  <div class="panel-field" :data-state="error ? 'invalid' : undefined">
    <label data-part="label">{{ label }}</label>
    <input data-part="control" type="color" v-model="model" :disabled="readonly" />
    <small v-if="error" data-part="error">{{ error }}</small>
  </div>
</template>
```

- `useComponent(name)` resolves another registered component by name, for a component that renders others.
- `FieldKeyKey` (inject it) gives the key of the schema field a component renders.
- `FormErrorsKey` (inject it) gives the form's errors by key, for a component with parts of its own: a Repeater's
  row errors are keyed `contacts.0.name`.
- A backend may render a field by your own component, named `vendor/Component` (such as `acme/Stepper`), with props
  of its own next to the field's. Register it under that name: `components: { 'acme/Stepper': Stepper }`.
- A table column or a view entry may name your component the same way (`acme/Money`). It gets `value`, the whole
  `record` (its other values under `record.values`, the server's text under `record.display`) and the schema's
  props, and only shows the value: `<span v-text="format(value)" />`.
- A component the bundle does not have shows its value read-only; in development the console names it.

### Building blocks

The panel's own dialogs, popups, menus and controls are exported, so a custom component or page looks and behaves
like the rest of the panel: the same styles, themes and keyboard handling (Reka UI underneath).

```vue
<script setup vapor lang="ts">
import { ref } from 'vue'
import { Dialog, DropdownMenu, MenuItem, Switch, Tabs } from '@kabinet/vue'

const editing = ref(false)
const notify = ref(true)
</script>

<template>
  <DropdownMenu class="panel-button" data-variant="ghost">
    <template #trigger>More ▾</template>
    <MenuItem @select="editing = true">Edit settings</MenuItem>
    <MenuItem danger @select="reset">Reset</MenuItem>
  </DropdownMenu>

  <!-- Open while mounted: closing it (Escape, the overlay, `close`) emits `close`. -->
  <Dialog v-if="editing" title="Settings" @close="editing = false" v-slot="{ close }">
    <label><Switch v-model="notify" /> Email me</label>
    <p class="panel-actions"><button class="panel-button" @click="close">Done</button></p>
  </Dialog>

  <Tabs :labels="['Summary', 'Details']" v-slot="{ index }">
    <Summary v-if="index === 0" />
    <Details v-else />
  </Tabs>
</template>
```

| Component | What it is |
| --- | --- |
| `Dialog` | A modal (`variant`: `modal`, `drawer`) with `title` and an optional `description`. Open while mounted; emits `close`. Slots: default (with `close`), `header` (next to the title). Focus goes back where it was when it closes. |
| `ConfirmButton` | A destructive button that asks first: `label`, `question`; emits `confirm`. Opens above another dialog. |
| `Popover` | A button with a popup. Its attributes go to the button; slots: `trigger` (the button's content), default (the popup's). `content-class`, `side`, `align`. |
| `DropdownMenu`, `MenuItem` | A button with a list of choices. `MenuItem` emits `select`; `danger` marks a destructive one. |
| `Tabs` | One tab per `labels` entry; the default slot renders a tab, given its `index`. A tab mounts on first open and stays mounted. |
| `Checkbox` | `v-model`: `true`, `false` or `'indeterminate'`. |
| `Switch` | `v-model`: `true` / `false`; `disabled`. |
| `Progress` | A bar of `value` out of `max`. |

Attributes such as `aria-label`, `id` or `data-*` go to the control itself (to the button for `Popover` and
`DropdownMenu`, to the box for `Dialog`). Each is styled by the panel's classes and `data-part`s, so a theme or an
override of the panel's CSS reaches it too.

### Talking to the backend

A custom component or page makes its requests through `api` from `@kabinet/api`, the same client the panel is
built on (add `"@kabinet/api": "workspace:*"` next to `@kabinet/vue`). Each request sends the protocol header and
the CSRF token. A 401 signs the user out, and a 426 shows the reload screen:

```ts
import { api, Stale, type Protocol } from '@kabinet/api'

const page = await api.records('posts', new URLSearchParams({ sort: '-created_at' }))
const authors = await api.options('/kabinet/resources/posts/fields/author_id/options', { search: 'ann' })

// A custom page's own API, under the panel's base: GET /kabinet/pages/reports/totals
const totals = await api.request<{ sum: number }>('GET', '/pages/reports/totals')

try {
  await api.update('posts', post.id, { title }, post.version)
} catch (error) {
  if (error instanceof Stale) { /* someone else changed the post meanwhile */ }
  else if ((error as Protocol.Invalid).errors) { /* 422: one message per field */ }
}
```

`Protocol` holds the protocol's types (`Protocol.Record`, `Protocol.ResourceSchema`, `Protocol.FormField`…),
generated from its JSON Schema, so they match what every backend sends.

`@kabinet/api` has no Vue in it: an app without the panel (another framework, a script) uses the same client and
listens to it with `on('user' | 'outdated' | 'changed', …)`. In the panel, `user` and `revisions` from
`@kabinet/vue` are those events as reactive state.

## Styling

The panel's styles are in CSS `@layer`, so your own CSS wins without `!important` and without a rebuild.

- **Tokens:** colors, radius and spacing come from `--panel-*` custom properties (`--panel-accent`,
  `--panel-bg`, `--panel-surface`, `--panel-radius`, `--panel-gap`, …). Each color is
  `light-dark(light, dark)`: the device picks, unless `data-theme="light"` or `"dark"` on `<html>` fixes one.
- **Light and dark:** the backend names the starting look and whether users may switch it (bootstrap `theme`); the
  switcher in the header cycles device → light → dark and keeps the choice in the browser.
- **Parts and states:** elements carry `data-part` (`label`, `control`, `error`, …) and `data-state`
  (`invalid`, …), so selectors do not depend on markup.
- **Unsaved changes:** a changed field carries `data-changed` (a dot by its label and a `--panel-changed` border).
  Leaving a form with unsaved changes asks first: a link, closing its dialog, Back, closing the tab.

To change the accent color and round the corners less, set the tokens; to restyle one part, select it:

```css
:root { --panel-accent: #0f766e; --panel-radius: 4px; }
:root { --panel-surface: light-dark(#fffdf8, #1b1a17); } /* a token with its own dark value */
.panel-field [data-part='label'] { text-transform: uppercase; }
```

## Protocol version

The panel sends `X-Kabinet-Protocol: 1.0` with every request. If the server answers `426` (another major
version), the panel replaces itself with a "Reload the page" screen.
