import { defineConfig } from 'vitepress'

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
      { text: 'Protocol', link: '/guide/protocol' },
      { text: 'Roadmap', link: '/guide/roadmap' },
      { text: 'Demo', link: 'https://demo.kabinethq.com' },
    ],
    sidebar: {
      '/guide/': [
        {
          text: 'Guide',
          items: [
            { text: 'Introduction', link: '/guide/' },
            { text: 'Concepts', link: '/guide/concepts' },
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
