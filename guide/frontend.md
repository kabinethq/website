# Frontend

## Introduction

`@kabinet/vue` is the panel's user interface, built on Vue 3.6 Vapor. The backend sends the schema and the data;
the frontend draws the menu, tables, forms and pages from them. The same frontend works with every backend.

Most apps only mount it and adjust the colors. When a built-in field or page is not enough, you register your
own Vue component.

## Mounting the panel

```sh
npm install @kabinet/vue vue@3.6.0-rc.18
npm install -D vite @vitejs/plugin-vue
```

```ts
import '@kabinet/vue/style.css'
import { createKabinet, MorphToSelect, RelationshipSelect, Select } from '@kabinet/vue'

createKabinet({ components: { Select, RelationshipSelect, MorphToSelect } }).mount('#app')
```

The panel calls the API under `/kabinet` on its own origin. If the backend mounts it elsewhere, say so with `base`
(the backend's setting and this one must match):

```ts
createKabinet({ base: '/admin/api' }).mount('#app')
```

The panel's own pages are paths from the host's root (`/resources/posts`). To put them under a path, such as
`/admin/resources/posts`, set `basePath: '/admin'`; the server must answer every page under it with your
`index.html`.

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

## Menu icons

The backend names a menu item's icon (`icon: "truck"`); the frontend draws it from its icon registry, so only the
icons you register end up in your bundle. Give it [Lucide](https://lucide.dev) icons from `@lucide/icons` (or any
data in the same shape: `{ name, node }`, the SVG's children as `[tag, attributes]`):

```ts
import { Package, Truck, Users } from '@lucide/icons'

createKabinet({ icons: [Package, Truck, Users] }).mount('#app')
```

An unknown name shows no icon, unless `iconLoader` finds it: it is asked once per name, when the icon is first
drawn, so icons can come in their own small files:

```ts
import { lucideDynamicIconImports } from '@lucide/icons/dynamic'

createKabinet({ iconLoader: async name => (await lucideDynamicIconImports[name]?.())?.default }).mount('#app')
```
 The backend builds the menu (its order, groups and who sees what); groups show collapsible: closed at first; the ones holding the page shown open and close again when it leaves them, and those you open stay open, remembered by the browser. A group may have an icon too. A plugin
brings its own icons in `icons`; `registerIcons()` and the `Icon` component are exported for your own pages.

## The prebuilt panel

The package also ships the panel built (`dist/`): every Lucide icon (each loaded when first drawn), the
Select components, both realtime clients, the Ukrainian language pack and the Ledger theme. A backend serves it
without a build of yours: `kabinet/laravel` does with its `path` or `domain` setting. Any server can, with a page
like this, the files from `dist/` (or `https://cdn.jsdelivr.net/npm/@kabinet/vue@0.2.1/dist/`):

```html
<link rel="stylesheet" href="/vendor/kabinet/kabinet.css">
<script type="application/json" id="kabinet">{"base": "/kabinet", "path": "/admin", "locale": "uk", "plugins": []}</script>
<script type="module" src="/vendor/kabinet/kabinet.js"></script>
<div id="app"></div>
```

`plugins` lists more runtime plugins' folders. Custom components and overrides need a build of your own.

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
(`label`, `required`, `readonly`, `error`, `helper_text`, and its own props such as `options`):

```vue
<script setup vapor lang="ts">
import { useId } from 'vue'

const model = defineModel<string | null>()
defineProps<{ label?: string; required?: boolean; readonly?: boolean; error?: string; helper_text?: string }>()
const helper = useId()
</script>

<template>
  <div class="panel-field" :data-state="error ? 'invalid' : undefined">
    <label data-part="label">{{ label }}</label>
    <input data-part="control" type="color" v-model="model" :disabled="readonly"
      :aria-describedby="helper_text ? helper : undefined" />
    <small v-if="helper_text" :id="helper" data-part="helper">{{ helper_text }}</small>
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
- The built-in `RichEditor` (Tiptap) holds the server's basic markup, tables included (one toolbar button inserts
  one; a caption, `thead` or `tfoot` is not kept). Of a field's wider `markup` it keeps what Tiptap can: `div` (a
  block of blocks: text right inside a `div` gets a paragraph), `span`, and the listed attributes (`class`,
  `style`…) on any element; a `raw` field gets the same as `div`, `span`, `class` and `style`. Other elements (`sup`,
  `figure`…) it drops, and a save then loses them: give such a field another editor, such as `@kabinet/tinymce`'s
  `kabinet/TinyMce`, which keeps any `markup`, or everything when `raw`. The view page shows the HTML as the server
  sends it, tables and attributes included, dropping only what can run.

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
| `Dialog` | A modal (`variant`: `modal`, `drawer`, `palette`) with `title` and an optional `description`. Open while mounted; emits `close`. Slots: default (with `close`), `header` (next to the title). Focus goes back where it was when it closes. |
| `ConfirmButton` | A destructive button that asks first: `label`, `question`; emits `confirm`. Opens above another dialog. |
| `Popover` | A button with a popup. Its attributes go to the button; slots: `trigger` (the button's content), default (the popup's). `content-class`, `side`, `align`. |
| `DropdownMenu`, `MenuItem` | A button with a list of choices. `MenuItem` emits `select`; `danger` marks a destructive one, `disabled` one that can't be chosen now. |
| `Tabs` | One tab per `labels` entry; the default slot renders a tab, given its `index`. A tab mounts on first open and stays mounted. |
| `Checkbox` | `v-model`: `true`, `false` or `'indeterminate'`. |
| `Switch` | `v-model`: `true` / `false`; `disabled`. |
| `Progress` | A bar of `value` out of `max`. |

Attributes such as `aria-label`, `id` or `data-*` go to the control itself (to the button for `Popover` and
`DropdownMenu`, to the box for `Dialog`). Each is styled by the panel's classes and `data-part`s, so a theme or an
override of the panel's CSS reaches it too.

### Talking to the backend

A custom component or page makes its requests through `api` from `@kabinet/api`, the same client the panel is
built on (`@kabinet/vue` brings it; add `@kabinet/api` to your own dependencies too to import it). Each request sends the protocol header and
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

A table whose schema says `keyed: false` (a report without record keys) lists `Protocol.Row`s: only `values` and
`display`, no `id`, `version` or `can`. The panel shows such rows without checkboxes, row actions or opening, and
tells them apart by their place on the page. A table with `paginated: false` gets every row in one response: the
panel sends no `page` or `per_page` and shows no pager, only the row count.

`@kabinet/api` has no Vue in it: an app without the panel (another framework, a script) uses the same client and
listens to it with `on('user' | 'outdated' | 'changed', …)`. In the panel, `user` and `revisions` from
`@kabinet/vue` are those events as reactive state.

## Styling

The panel's styles are in CSS `@layer`, so your own CSS wins without `!important` and without a rebuild.

- **Tokens:** colors, radius and spacing come from `--panel-*` custom properties (`--panel-accent`,
  `--panel-bg`, `--panel-surface`, `--panel-radius`, `--panel-gap`, …). Each color is
  `light-dark(light, dark)`: the device picks, unless `data-theme="light"` or `"dark"` on `<html>` fixes one.
  With the bootstrap's `headings: bar` (`data-headings="bar"` on `<html>`), a card's title is a strip in
  `--panel-heading-bg` / `--panel-heading-text` (the accent by default).
- **Light and dark:** the backend names the starting look and whether users may switch it (bootstrap `theme`); the
  switcher in the header cycles device → light → dark and keeps the choice in the browser.
- **Themes:** a whole other look, loaded at runtime and picked in the user's menu: see [Themes](#themes).
- **Parts and states:** elements carry `data-part` (`label`, `control`, `error`, …) and `data-state`
  (`invalid`, …), so selectors do not depend on markup.
- **Badges by value:** a badge carries its value (`data-value`), so an app colours its own choices:
  `[data-part='badge'][data-value='paid'] { background: … }`.
- **One resource or screen:** a page (and a form's dialog or drawer) carries `data-resource` and `data-view`
  (`index`, `view`, `edit`, `create`, `page`), a custom or record page its `data-page`; a table's card carries
  `data-resource` and, when the block is named, `data-block`:
  `.panel-page[data-resource='users'][data-view='edit'] { … }`, `[data-part='table'][data-block='logins'] { … }`.
- **Unsaved changes:** a changed field carries `data-changed` (a dot by its label and a `--panel-changed` border).
  Leaving a form with unsaved changes asks first: a link, closing its dialog, Back, closing the tab.

To change the accent color and round the corners less, set the tokens; to restyle one part, select it:

```css
:root { --panel-accent: #0f766e; --panel-radius: 4px; }
:root { --panel-surface: light-dark(#fffdf8, #1b1a17); } /* a token with its own dark value */
.panel-field [data-part='label'] { text-transform: uppercase; }
```

### Themes

A theme is a stylesheet over the panel's own, picked per user; only the shown theme's files are on the page.
[`@kabinet/theme-ledger`](https://github.com/kabinethq/theme-ledger) is one, installed at runtime, and the
example to start your own from: plain CSS over the tokens and `data-part`s below.

- **Offered by** a runtime plugin with only styles (see [Runtime plugins](#runtime-plugins)), or by the app:
  `createKabinet({ themes: [{ name: 'ledger', label: 'Ledger', styles: [{ href: '/ledger.css', integrity }] }] })`.
  A plugin object may carry `themes` too.
- **Chosen by** the backend (bootstrap `theme.name`; absent or unknown: the default, an unknown one with a console
  warning). With `theme.picker` the user's menu lists Default and the themes under **Theme**; their choice stays in
  the browser and wins over `name`. Without `picker` the backend's theme always shows. The look (light / dark) is
  separate: every theme has both.
- **Applied** by a `<link>` (with its `integrity`) put in `<head>` as the panel's code starts, before mounting: the
  browser keeps the last shown theme's files, so a reload doesn't flash the default. While a theme shows,
  `data-kabinet-theme="<name>"` is on `<html>`, for app CSS that tunes it.
- **Cascade:** a theme puts its rules in `@layer panel.theme`, after the panel's layers, and starts with
  `@layer panel.tokens, panel.base, panel.components, panel.theme;` so that order holds whichever file loads
  first. Panel < theme < the app's unlayered CSS: an app's `--panel-accent` still wins over a theme's.
- **Write against tokens first.** A property a theme sets wins over every state the panel styles for that element
  (invalid, changed, focus, disabled); setting the token the panel reads, on the part itself, keeps them:
  `.panel-select { --panel-border: … }` rather than `border-color`.

**The theming contract.** Within a major version of the panel (and its protocol), these names stay and keep their
meaning; a theme may rely on them. Anything else in the markup may change in a minor release.

- Tokens: `--panel-font`, `--panel-bg`, `--panel-surface`, `--panel-surface-raised`, `--panel-text`, `--panel-muted`,
  `--panel-border`, `--panel-accent`, `--panel-accent-fg` (the accent as text), `--panel-accent-text` (text on the
  accent), `--panel-danger`, `--panel-danger-solid`, `--panel-success`, `--panel-changed`, `--panel-hover`,
  `--panel-radius`, `--panel-gap`, `--panel-nav-width`, `--panel-shadow`, `--panel-shadow-lg`, `--panel-ring`,
  `--panel-ring-danger`. Colours are `light-dark(light, dark)`.
- Classes: `panel-layout`, `-header`, `-nav`, `-main`, `-page`, `-card`, `-table`, `-infolist`, `-metric`, `-progress`,
  `-form`, `-field`, `-fieldset`, `-toggle`, `-checkbox-list`, `-repeater`, `-range`, `-file`, `-button`, `-actions`,
  `-toolbar`, `-pager`, `-chips`, `-notice`, `-toast`, `-select`, `-combobox`, `-checkbox`, `-switch`, `-popup`,
  `-cell-popover`, `-filter-popover`, `-filters-menu`, `-dialog`, `-overlay`, `-tabs`, `-search`, `-notifications`,
  `-notification-list`, `-login`, `-outdated`.
- `data-part`: `account`, `add`, `avatar`, `badge`, `bar`, `bell`, `bulk`, `buttons`, `cell-edit`, `change`, `changes`,
  `check`, `chip`, `control`, `count`, `days`, `description`, `dismiss`, `divider`, `dropzone`, `empty`, `entry`,
  `error`, `file`, `filter-trigger`, `filters`, `filters-menu`, `filters-toggle`, `form`, `from`, `grid`, `group`, `group-label`,
  `header`, `helper`, `hint`, `history`, `icon`, `item`, `label`, `lines`, `link`, `list`, `loading`, `menu-label`, `name`,
  `nav-toggle`, `note`, `option`, `options`, `progress`, `remove`, `results`, `row`, `row-actions`, `rows`, `scroll`,
  `search-trigger`, `section`, `slices`, `sort`, `sort-icon`, `summary`, `tab`, `table`, `theme`, `themes`, `thumb`,
  `track`, `trashed-mark`, `trend`, `user`, `value`, `zone`.
- `data-state`: `active`, `checked`, `closed`, `indeterminate`, `invalid`, `loading`, `open`, `over`, `required`,
  `saved`, `selected`, `trashed`, `unread`, `warning`; Reka's `data-highlighted`, `data-disabled`, `data-placeholder`.
- Other attributes: `data-variant` (`ghost`, `danger`, `alert`, `modal`, `drawer`, `palette`), `data-kind` (the
  schema component, `NumberColumn`), `data-value` (a badge's value), `data-changed`, `data-status`, `data-direction`,
  `data-align`, `data-nav`, `data-resource` (a table's resource), `data-zone`, `data-theme` and `data-kabinet-theme` on `<html>`; ARIA state
  (`aria-selected`, `aria-sort`, `aria-invalid`, `aria-expanded`).

## Layout

- **Header:** the menu toggle and the name, a free zone for plugins (page tabs), then on the right the search, the
  theme switcher, notifications and the user's menu (the theme, when the backend lets users pick; sign out).
  The search opens as a palette over the page, also with Ctrl/⌘ K; ↑ ↓ move, Enter opens the record.
- **Tables:** a resource's own index keeps its list state in the URL (`?page&per_page&sort&search&filter[…]`),
  so a reload, a shared link and Back keep it; other tables on a page keep theirs in memory. A row's record actions
  are those the server lists in `can.actions`; a row opens by its buttons and its key's link (without an actions
  column, by a click or Enter on it), the way the table's `open` says, else its resource's (a modal or drawer keeps that mode in the URL, `&as=drawer`).
- **Cell edit:** a column with `edit` shows a pencil in its cells (on hover or focus; always on a touch screen) for
  a user who may update the record and change the field. It opens a popup with the field and the fields that depend
  on it, as the record is now: a new status shows its required reason, a new category clears its supplier. Enter
  saves (in a text area it's a new line; in an open list it picks); a problem stays on its field.
- **Title:** the screen names the browser tab: `Hans Weber · Customers · <your <title>>`. The backend sends data
  (the record's `title`, a resource's or page's `label`); the panel composes the words. A custom page names itself
  with `usePageTitle(() => 'March report')`, while it is mounted; the latest mounted wins.
- **Forms:** a failed save scrolls to the first invalid field and focuses it; a field's error goes once its value
  changes. Saving says so in a toast (`.panel-toast`), which goes by itself. Leaving a form with unsaved changes
  (a link, Back, closing its dialog) asks first, in the panel's own dialog.

## Languages

The panel's own text is English. A language is a plugin with `messages`, keyed by the English text:

```ts
import uk from '@kabinet/locale-uk'

createKabinet({ plugins: [uk] }).mount('#app')
```

- Which one shows: the bootstrap's `locale` (the backend's language), else `createKabinet({ locale })`, else the
  browser's. `uk-UA` uses `uk`; text missing from the pack shows in English. Dates and numbers follow it.
- To reword, add a plugin of your own after it: `{ messages: { uk: { Save: 'Записати' } } }`; a later one wins.
- A plural is an object of [plural categories](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules):
  `{ one: '{count} рядок', few: '{count} рядки', many: '{count} рядків', other: '{count} рядка' }`, picked by `count`.
- Your components use the same: `t('Hello, {name}', { name })`; `locale` is the reactive language.

## Plugins

A plugin adds to the panel itself, not to a schema: `createKabinet({ plugins: [tabs()] })`. It is an object with

- `install(app)`: runs once on the Vue app, as a Vue plugin's would;
- `layout.main`: a component for the main area instead of its one screen (page tabs show a screen per tab);
- `components`: components a schema may name, as `createKabinet({ components })` takes them (a field editor such as
  `@kabinet/tinymce`'s `kabinet/TinyMce`); the app's own `components` and `overrides` win over them;
- `icons`: icons it adds to the registry, as `createKabinet({ icons })` takes them;
- `themes`: [themes](#themes) it offers, as `createKabinet({ themes })` takes them;
- `zones`: components for named places of the shell. `header.start`: right after the name, taking the free width
  of the header (page tabs put their strip there). `table.cell`: in each cell of a resource's table, after its
  value; the component gets `schema`, `column` and `record` (a badge, a copy button, a preview).

A screen is a `Screen` over its own `Router`: the screen's URL, title, unsaved forms and named tables. The panel
has one; a plugin may keep several. Only one is in the address bar: `show(router)` puts it there, `shownRouter` is
the one there, and Back to an entry of another router shows that one.

- `new Router(url)`; `router.go(url)` (resolves to `false` when the user chose to stay on a form with unsaved
  changes), `router.title`, `router.changed()`, `router.dispose()`.
- `router.elsewhere = (url, options) => …`: where moves to another path go instead (a pinned tab opens a new one).
- `useRouter()`: the router of the screen a component is on; in the header, the one shown.
- `askToLeave()`: asks "leave without saving?" in the panel's dialog.

### Runtime plugins

A plugin can also be built apart from the panel and installed next to its files, with no rebuild of the panel:

```ts
createKabinet({ plugins: await loadPlugins('/plugins/plugins.json') }).mount('#app')
```

- `plugins.json` lists plugin folders, relative to it: `["tabs/"]`. `loadPlugins(['/plugins/tabs/'])` takes the
  list itself, relative to the page. Each folder has the plugin's build and its
  `plugin.json`: `{ name, vue, module: { file, integrity }, styles: [{ file, integrity }] }`.
- A language pack has only `messages`: `{ name, messages: { uk: { file, integrity } } }`, plain JSON.
- Without `module` it is a [theme](#themes): `{ name, label, styles: [{ file, integrity }], defaults? }`. `defaults` is
  the look it prefers where the backend says nothing: `{ "headings": "bar", "tables": { "density": "compact",
  "sticky": { "header": true }, "filters": { "menu": true } } }`; what the backend sends wins. No code, so no `vue`
  check; its styles are not loaded with the plugin but when the theme is shown, each checked against its
  `integrity`.
- The module's default export is the plugin. It imports `vue`, `@kabinet/vue` and `@kabinet/api` by name and gets
  the panel's own copies (an import map); its build leaves them external.
- `vue` is the Vue version it was built for: compiled Vapor templates use Vue's internals. On a prerelease (`3.6.0-rc.19`)
  only that exact version loads it; on a stable Vue any patch of the same minor does (`3.6.0` loads on `3.6.4`, not
  on `3.7.0`).
- A plugin that fails to load (a wrong version, a file that doesn't match its `integrity`) is left out with an error
  in the console; the panel works without it.
- Needs a browser that takes several import maps: Chrome 133+, Safari 18.4+.

## Protocol version

The panel sends `X-Kabinet-Protocol: 1.0` with every request. If the server answers `426` (another major
version), the panel replaces itself with a "Reload the page" screen.
