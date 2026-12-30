import { SwiftI18n } from "swift-i18n";
import { options } from "virtual:swift-i18n";

const i18n = new SwiftI18n({ ...options, htmlDir: true });
const render = () => (document.getElementById("text").textContent = i18n.t("text"));
i18n.on("languageChanged", render);
await i18n.init();
document.querySelector("button").onclick = () => i18n.changeLanguage("ar");
