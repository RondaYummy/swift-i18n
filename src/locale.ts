/** `Intl` and the `lang` attribute expect `zh-CN`, while files are often named `zh_CN`. */
export function toIntlLocale(lang: string): string {
  return lang.replace(/_/g, "-");
}

/** `zh_CN` and `zh-cn` are the same locale. */
export const normalizeLanguage = (lang: string) => toIntlLocale(lang).toLowerCase();

/**
 * Picks the supported language that fits the preferences best: the same locale,
 * then a more general one (`uk-UA` -> `uk`), then the same language in another
 * region (`pt` -> `pt-BR`). A locale that is not supported may have an alias (`ru` -> `uk`).
 */
export function matchLanguage(
  preferred: readonly string[],
  supported: string[],
  aliases: Record<string, string> = {}
): string | undefined {
  for (const wanted of preferred) {
    for (const parts = normalizeLanguage(wanted).split("-"); parts.length; parts.pop()) {
      const candidate = parts.join("-");
      const isCandidate = (lang: string) => normalizeLanguage(lang) === candidate;
      let match = supported.find(isCandidate);
      if (!match && parts.length === 1) {
        match = supported.find((lang) => normalizeLanguage(lang).startsWith(`${candidate}-`));
      }
      const alias = Object.keys(aliases).find(isCandidate);
      if (!match && alias) match = matchLanguage([aliases[alias]], supported);
      if (match) return match;
    }
  }
  return undefined;
}
