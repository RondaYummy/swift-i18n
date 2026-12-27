/** `Intl` and the `lang` attribute expect `zh-CN`, while files are often named `zh_CN`. */
export function toIntlLocale(lang: string): string {
  return lang.replace(/_/g, "-");
}

const normalize = (lang: string) => toIntlLocale(lang).toLowerCase();

/**
 * Picks the supported language that fits the preferences best: the same locale,
 * then a more general one (`uk-UA` -> `uk`), then the same language in another
 * region (`pt` -> `pt-BR`).
 */
export function matchLanguage(preferred: string[], supported: string[]): string | undefined {
  for (const wanted of preferred) {
    const parts = normalize(wanted).split("-");
    for (let length = parts.length; length > 0; length--) {
      const candidate = parts.slice(0, length).join("-");
      const match = supported.find((lang) => normalize(lang) === candidate);
      if (match) return match;
    }
    const sameLanguage = supported.find((lang) => normalize(lang).startsWith(`${parts[0]}-`));
    if (sameLanguage) return sameLanguage;
  }
  return undefined;
}
