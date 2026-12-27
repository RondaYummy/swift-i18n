<script setup>
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { useCalendar, useI18n } from "swift-i18n/vue-plugin";

const { t, d, currency, compare, tError, lang, changeLanguage } = useI18n();
const { relative, weekdays } = useCalendar();
const router = useRouter();

// The page is rendered on the server and in the browser, so the moment must be the same
const now = "2026-12-27T10:00:00Z";
const visits = [
  { name: "Їжак", at: "2026-12-27T22:30:00Z", price: 50000 },
  { name: "Ігор", at: "2026-12-27T08:00:00Z", price: 125050 },
  { name: "Яна", at: "2026-12-25T08:00:00Z", price: 9900 },
];
const sorted = computed(() => [...visits].sort((a, b) => compare(a.name, b.name)));
const error = ref();

async function selectLanguage(code) {
  await changeLanguage(code); // remembers the choice
  await router.push(`/${code}`);
}

function book() {
  // An error of the API: { error: { code, details } }
  error.value = { response: { status: 409, data: { error: { code: "SLOT_TAKEN" } } } };
}
</script>

<template>
  <main class="q-pa-md">
    <q-btn
      v-for="code in ['en', 'uk']"
      :key="code"
      :label="code"
      :disable="code === lang"
      @click="selectLanguage(code)"
    />
    <h1 class="text-h4">{{ t("title") }}</h1>
    <p class="week">
      {{
        weekdays("short")
          .map(({ name }) => name)
          .join(" ")
      }}
    </p>
    <ul>
      <li v-for="visit in sorted" :key="visit.name">
        {{ visit.name }}: {{ relative(visit.at, { now, unit: "day" }) }},
        {{ d(visit.at, "datetime") }},
        {{ currency(visit.price, { minor: true }) }}
      </li>
    </ul>
    <q-btn color="primary" :label="t('book')" @click="book" />
    <p v-if="error" role="alert">{{ tError(error) }}</p>
    <!-- "No data available" is a text of Quasar -->
    <q-table :rows="[]" :title="t('history')" />
  </main>
</template>
