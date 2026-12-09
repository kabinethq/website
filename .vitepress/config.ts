import { defineConfig } from 'vitepress'
import { backendSidebar, backends } from './backends'

const backendSidebars = Object.fromEntries(backends.map(({ id, name }) => [
  `/backends/${id}/`,
  [...backendSidebar(id, name).map((group) => ({
    ...group,
    items: group.items.map(({ text, link }) => ({ text, link: `/backends/${id}/${link}` })),
  })),
  { text: 'All backends', link: '/backends/' }],
]))

export default defineConfig({
  title: 'kabinet',
  description: 'Build business applications in Rust, PHP or Go. Customize everything in Vue.',
  lang: 'en-US',
  cleanUrls: true,
  lastUpdated: false,
  sitemap: { hostname: 'https://kabinethq.com' },
  srcExclude: ['README.md'],
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/' },
      { text: 'Backends', link: '/backends/', activeMatch: '^/backends/' },
      { text: 'Frontend', link: '/guide/frontend' },
      { text: 'Plugins', link: '/plugins/' },
      { text: 'Protocol', link: '/guide/protocol' },
      { text: 'Roadmap', link: '/guide/roadmap' },
      { text: 'Demo', link: 'https://demo.kabinethq.com' },
    ],
    sidebar: {
      ...backendSidebars,
      '/plugins/': [
        {
          text: 'Plugins',
          items: [
            { text: 'Overview', link: '/plugins/' },
            { text: 'TinyMCE', link: '/plugins/tinymce' },
          ],
        },
      ],
      '/guide/': [
        {
          text: 'Guide',
          items: [
            { text: 'Introduction', link: '/guide/' },
            { text: 'Concepts', link: '/guide/concepts' },
            { text: 'Backends', link: '/backends/', activeMatch: '^/backends/' },
            { text: 'Frontend', link: '/guide/frontend' },
            { text: 'Plugins', link: '/plugins/' },
            { text: 'Protocol', link: '/guide/protocol' },
            { text: 'Roadmap', link: '/guide/roadmap' },
          ],
        },
      ],
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/kabinethq' }],
    footer: {
      message: 'Experimental. Not ready for production use.',
    },
    search: { provider: 'local' },
  },
})
