<script setup lang="ts">
import { VPTeamMembers } from 'vitepress/theme'

const members = [
  {
    avatar: 'https://www.github.com/RondaYummy.png',
    name: "Andrii",
    title: 'Creator of Swift I18n',
    links: [
      { icon: 'github', link: 'https://github.com/RondaYummy' },
    ]
  },
]
</script>

# What is Swift I18n?

A small i18n library for Vue 3, React and plain JavaScript: type-safe keys and variables, plural rules and formats from the native `Intl` APIs, no runtime dependencies.

## When to choose it

It fits small and medium applications that load translations as JSON and care about bundle size: about 4.5 KB gzip together with the Vue or React plugin.

Choose [vue-i18n](https://vue-i18n.intlify.dev/) or [i18next](https://www.i18next.com/) if you need a large ecosystem of plugins, translation-service integrations or ready-made Nuxt and Next.js modules. The [benchmark](https://github.com/RondaYummy/swift-i18n/tree/main/benchmarks) compares size and speed, and you can repeat it.

## Try it online

- [Vue example](https://stackblitz.com/github/RondaYummy/swift-i18n/tree/main/examples/vue)
- [React example](https://stackblitz.com/github/RondaYummy/swift-i18n/tree/main/examples/react)

Go to [Installation](./installation)


## Meet the team

<VPTeamMembers size="small" :members="members" />
