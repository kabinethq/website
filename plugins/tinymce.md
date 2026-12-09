# @kabinet/tinymce

A rich text field on [TinyMCE](https://www.tiny.cloud/) for the [kabinet](https://kabinethq.com) panel, for HTML
the built-in editor can't hold: `sup`, `figure`, captions and the like, or any `class` and `style` to edit by hand.

## TinyMCE is not included

This package is MIT; TinyMCE 7 and later is licensed under GPLv2+ or commercially. So the package bundles none of
it: the field loads the editor's script from a URL when the first such field is shown.

- `src`: the script. By default TinyMCE 7.9.3 from jsDelivr
  (`https://cdn.jsdelivr.net/npm/tinymce@7.9.3/tinymce.min.js`); point it at your own copy to self-host.
- `license_key`: passed to TinyMCE as is. `gpl` if your app complies with the GPL, otherwise your commercial key.
  Which one is your choice and your responsibility.
- [HugeRTE](https://hugerte.org/), an MIT fork of TinyMCE 6, works the same: set `src` to its script
  (`https://cdn.jsdelivr.net/npm/hugerte@1/hugerte.min.js`) and leave `license_key` out.

## Requirements

- `@kabinet/vue` 0.2.4 or later 0.2, Vue `3.6.0-rc.18`

## Quick start

On the backend, render a RichEditor by this component, with the markup it should keep:

```php
RichEditor::make('text')
    ->allow(['div', 'span', 'sup'], ['class', 'style'])
    ->component('kabinet/TinyMce', ['license_key' => 'gpl'])
```

On the frontend, as a package built into the panel (it ships its Vue source, as `@kabinet/vue` does, so the
panel's own Vite build compiles it):

```sh
npm install @kabinet/tinymce
```

```ts
import { createKabinet } from '@kabinet/vue'
import { tinymce } from '@kabinet/tinymce'

createKabinet({ plugins: [tinymce()] }).mount('#app')
```

Or as a runtime plugin next to a built panel, with no rebuild: the package carries the build in
`dist/plugin/` (`index.js` and `plugin.json`). Copy that folder to the panel's plugins, say
`public/plugins/tinymce/`, and add `"tinymce/"` to its `plugins.json`:

```sh
cp -r node_modules/@kabinet/tinymce/dist/plugin public/plugins/tinymce
```

```ts
createKabinet({ plugins: await loadPlugins('/plugins/plugins.json') }).mount('#app')
```

From a checkout, `KABINET_PLUGIN_DIR=/path/to/panel/public/plugins/tinymce pnpm build` writes it there directly.

## What it does

- Edits the field's HTML with a toolbar like the built-in editor's (paragraph and headings, bold, italic, lists,
  quote, link, table) and a source view, where `class`, `style` and the allowed elements are written by hand.
- Keeps exactly what the server keeps: the basic markup (tables included), or the field's `markup` when it has a
  wider or narrower one (`allow()`, `disallow()` or the panel's default; its attributes on every element). The
  server sanitizes in any case.
- Label, helper text, errors, read-only, and a reset or server sync that replaces the content, as the built-in
  field. TinyMCE's dark skin when the panel is dark; switching the panel's theme reopens the editor in the new one,
  the content kept (its undo history is not).
- The panel's language: TinyMCE's translation for it from [tinymce-i18n](https://github.com/mklkj/tinymce-i18n)
  on jsDelivr (`langs7`), none for English.
- More of TinyMCE's own options go in `options` and win over the field's, such as a translation of your own:
  `['license_key' => 'gpl', 'options' => ['language' => 'uk', 'language_url' => '/tinymce/langs/uk.js']]`.
- One editor for every RichEditor: the backend's panel default (`kabinet.rich_text.component` in Laravel) instead of
  `->component(...)` on each field.
- Until the script has loaded, or if it can't, the field shows the HTML as text and edits it so.
- A `raw()` field (the server keeps any HTML) keeps any HTML here too: TinyMCE then allows every element and
  attribute.

## License

MIT. TinyMCE itself is not part of it; see above.
