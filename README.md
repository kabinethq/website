# kabinet site

Landing page and docs for [kabinethq.com](https://kabinethq.com), built with [VitePress](https://vitepress.dev).

## Develop

```sh
pnpm install
pnpm dev       # http://localhost:5173
pnpm build     # output in .vitepress/dist
pnpm preview   # serve the build
```

Pages are Markdown: `index.md` (landing) and `guide/`. The docs next to the code (`protocol/`, `js/vue/docs/`,
`*/docs/` of each core) and the protocol's JSON Schemas (`public/protocol/1/`, their `$id` points here) are copied
in by `scripts/docs.mjs` from the kabinet checkout (`KABINET_DIR`, locally the folder above). Until that repository
is on GitHub the copies are committed: run `pnpm docs` and commit them when the docs change; CI builds what is
committed.

## Deploy (GitHub Pages)

Every push to `main` builds and deploys via `.github/workflows/deploy.yml`.

One-time setup:

1. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Same page, **Custom domain**: `kabinethq.com` (also shipped as `public/CNAME`), then **Enforce HTTPS**
   once the certificate is issued.
3. Recommended: verify the domain for the `kabinethq` org (**Org settings → Pages → Add a domain**),
   so no other account can claim it.

DNS for the apex `kabinethq.com` (at Cloudflare, records **DNS only**, not proxied, until HTTPS is issued):

| Type | Name | Value |
| --- | --- | --- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| AAAA | `@` | `2606:50c0:8000::153` |
| AAAA | `@` | `2606:50c0:8001::153` |
| AAAA | `@` | `2606:50c0:8002::153` |
| AAAA | `@` | `2606:50c0:8003::153` |
| CNAME | `www` | `kabinethq.github.io` |

Leave the existing `demo` record alone — `demo.kabinethq.com` is hosted separately.
