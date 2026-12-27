<script setup>
import { ref } from "vue";
import { Trans, useI18n } from "swift-i18n/vue-plugin";

const { t, plural, ordinal, currency, d, lang, changeLanguage } = useI18n();
const count = ref(1);
</script>

<template>
  <button
    v-for="code in ['en', 'uk']"
    :key="code"
    :disabled="code === lang"
    @click="changeLanguage(code)"
  >
    {{ code }}
  </button>

  <h1>{{ t("title") }}</h1>
  <p>{{ t("greeting", { name: "Alice" }) }} {{ d(new Date(), { dateStyle: "full" }) }}</p>
  <p>
    <input v-model.number="count" type="number" min="0" />
    {{ plural("items", count, { price: currency(count * 9.5, "EUR") }) }}
  </p>
  <p>{{ ordinal("visit", count) }}</p>
  <Trans keypath="terms">
    <template #link="{ content }">
      <a href="#terms"><component :is="content" /></a>
    </template>
  </Trans>
</template>
