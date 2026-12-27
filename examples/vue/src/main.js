import { options } from "virtual:swift-i18n";
import { createApp } from "vue";
import { createSwiftI18n } from "swift-i18n/vue-plugin";
import App from "./App.vue";

const i18n = await createSwiftI18n(options);

createApp(App).use(i18n).mount("#app");
