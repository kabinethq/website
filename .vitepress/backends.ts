/** Each backend has a section with the same core pages, so the switcher keeps the page. */
export const backends = [
  { id: 'laravel-rust', name: 'Laravel · Rust' },
  { id: 'laravel-php', name: 'Laravel · PHP' },
  { id: 'laravel-go', name: 'Laravel · Go' },
]

type Page = { text: string; link: string }
type Group = { text: string; items: Page[] }

export const backendPages: Page[] = [
  { text: 'Installation', link: '' },
  { text: 'Resources', link: 'resources' },
  { text: 'Actions', link: 'actions' },
  { text: 'Pages and layout', link: 'pages' },
  { text: 'Plugins and audit', link: 'plugins' },
]

/** A backend whose docs go further than the core pages, grouped; the others list `backendPages`. */
const grouped: Record<string, Group[]> = {
  'laravel-php': [
    { text: 'Getting started', items: [{ text: 'Installation', link: '' }] },
    {
      text: 'Resources',
      items: [
        { text: 'Resources', link: 'resources' },
        { text: 'Fields', link: 'fields' },
        { text: 'Tables', link: 'tables' },
        { text: 'Infolist', link: 'infolist' },
        { text: 'Files', link: 'files' },
        { text: 'Data sources', link: 'sources' },
      ],
    },
    { text: 'Actions', items: [{ text: 'Actions', link: 'actions' }] },
    { text: 'Pages', items: [{ text: 'Pages and layout', link: 'pages' }, { text: 'Menu', link: 'menu' }] },
    {
      text: 'Digging deeper',
      items: [
        { text: 'Notifications', link: 'notifications' },
        { text: 'Authentication and security', link: 'security' },
        { text: 'Roles and permissions', link: 'rbac' },
        { text: 'Plugins and audit', link: 'plugins' },
      ],
    },
  ],
}

/** Pages a backend has beyond the core ones, listed after them. */
const extra: Record<string, Page[]> = {
  'laravel-rust': [{ text: 'Menu', link: 'menu' }, { text: 'Data sources', link: 'sources' }],
  'laravel-go': [{ text: 'Menu', link: 'menu' }, { text: 'Security', link: 'security' }, { text: 'Data sources', link: 'sources' }],
}

export function backendSidebar(id: string, name: string): Group[] {
  return grouped[id] ?? [{ text: name, items: [...backendPages, ...(extra[id] ?? [])] }]
}

/** Whether `id` has the page `link`: the switcher goes to the backend's start page when it doesn't. */
export function hasPage(id: string, link: string): boolean {
  return backendSidebar(id, '').some((group) => group.items.some((page) => page.link === link))
}
