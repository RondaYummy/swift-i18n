import { defineConfig } from "vitepress";

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "Swift I18n",
  description: "Small type-safe i18n library for Vue 3, React and plain JavaScript",
  base: "/swift-i18n/",
  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    nav: [{ text: "Guide", link: "/guide/introduction" }],

    sidebar: [
      {
        text: "Introduction",
        items: [
          { text: "What is Swift I18n?", link: "/guide/introduction" },
          { text: "Installation", link: "/guide/installation" },
          { text: "Migration from 1.x", link: "/guide/migration" },
        ],
      },
      {
        text: "Getting started",
        items: [
          { text: "Vue", link: "/guide/vue/started" },
          { text: "React", link: "/guide/react/started" },
          { text: "Quasar", link: "/guide/quasar/started" },
        ],
      },
      {
        text: "Essentials",
        items: [
          { text: "Pluralization", link: "/guide/essentials/pluralization" },
          { text: "Context", link: "/guide/essentials/context" },
          { text: "Interpolation", link: "/guide/essentials/interpolation" },
          { text: "Fallbacking", link: "/guide/essentials/fallbacking" },
          { text: "Format helpers", link: "/guide/essentials/helpers" },
        ],
      },
      {
        text: "Advanced",
        items: [
          { text: "Linked messages", link: "/guide/advanced/linked" },
          { text: "Namespaces", link: "/guide/advanced/namespaces" },
          { text: "Components in messages", link: "/guide/advanced/trans" },
          { text: "Server-side rendering", link: "/guide/advanced/ssr" },
          { text: "Vite plugin", link: "/guide/advanced/vite" },
          { text: "CLI", link: "/guide/advanced/cli" },
          { text: "Custom Message Format", link: "/guide/advanced/format" },
          { text: "Escape parameter option", link: "/guide/advanced/escape" },
          { text: "Type-safe Translations", link: "/guide/advanced/safe" },
          { text: "Errors of an API", link: "/guide/advanced/errors" },
          { text: "Runtime warnings", link: "/guide/advanced/warnings" },
        ],
      },
    ],

    editLink: {
      pattern: "https://github.com/RondaYummy/swift-i18n/edit/main/docs/:path",
      text: "Edit this page on GitHub",
    },

    socialLinks: [{ icon: "github", link: "https://github.com/RondaYummy/swift-i18n" }],

    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © 2025-present Andrii Halevych",
    },

    search: {
      provider: "local",
    },
  },
});
