import { options } from "virtual:swift-i18n";
import { createRoot } from "react-dom/client";
import { createSwiftI18n } from "swift-i18n/react-plugin";
import App from "./App.jsx";

const I18nProvider = await createSwiftI18n(options);

createRoot(document.getElementById("app")).render(
  <I18nProvider>
    <App />
  </I18nProvider>
);
