// The docs live next to the code they describe, in the kabinet repository; the site copies them in before
// `dev` and `build`. KABINET_DIR is that repository's checkout (locally the folder above this one).
// Until that repository is on GitHub, the copies are committed here and CI (no checkout next to it) builds them.
import { cpSync, existsSync, rmSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

const repo = resolve(process.env.KABINET_DIR ?? '..')
const site = resolve(import.meta.dirname, '..')

if (!process.env.KABINET_DIR && !existsSync(join(repo, 'protocol'))) {
  console.log('no kabinet checkout next to the site: building the committed copies')
  process.exit(0)
}

/** Source in the repository → target on the site. A folder target is replaced as a whole. */
const sources = [
  ['protocol/docs/index.md', 'guide/protocol.md'],
  ['js/vue/docs/index.md', 'guide/frontend.md'],
  ['rust/kabinet/docs', 'backends/laravel-rust'],
  ['php/laravel/docs', 'backends/laravel-php'],
  ['php/symfony/docs', 'backends/symfony-doctrine'],
  ['go/kabinet/docs', 'backends/laravel-go'],
  ['protocol', 'public/protocol/1', (path) => basename(path) !== 'docs'],
]

for (const [from, to, filter] of sources) {
  const source = join(repo, from)
  if (!existsSync(source)) throw new Error(`Missing ${source}: set KABINET_DIR to the kabinet repository`)
  rmSync(join(site, to), { recursive: true, force: true })
  cpSync(source, join(site, to), { recursive: true, filter })
}
console.log(`docs copied from ${repo}`)
