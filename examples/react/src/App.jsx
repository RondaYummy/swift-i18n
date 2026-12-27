import { useState } from "react";
import { Trans, useI18n } from "swift-i18n/react-plugin";

export default function App() {
  const { t, plural, ordinal, currency, d, lang, changeLanguage } = useI18n();
  const [count, setCount] = useState(1);

  return (
    <>
      {["en", "uk"].map((code) => (
        <button key={code} disabled={code === lang} onClick={() => changeLanguage(code)}>
          {code}
        </button>
      ))}
      <h1>{t("title")}</h1>
      <p>
        {t("greeting", { name: "Alice" })} {d(new Date(), { dateStyle: "full" })}
      </p>
      <p>
        <input
          type="number"
          min="0"
          value={count}
          onChange={(event) => setCount(Number(event.target.value))}
        />{" "}
        {plural("items", count, { price: currency(count * 9.5, "EUR") })}
      </p>
      <p>{ordinal("visit", count)}</p>
      <Trans keypath="terms" components={{ link: <a href="#terms" /> }} />
    </>
  );
}
