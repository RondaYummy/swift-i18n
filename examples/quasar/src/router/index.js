import { defineRouter } from "#q-app";
import { createMemoryHistory, createRouter, createWebHistory } from "vue-router";

export default defineRouter(() =>
  createRouter({
    history: (import.meta.env.QUASAR_SERVER ? createMemoryHistory : createWebHistory)(),
    routes: [{ path: "/", component: () => import("../pages/IndexPage.vue") }],
  })
);
