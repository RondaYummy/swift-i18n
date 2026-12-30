/** `Intl` and the `lang` attribute expect `zh-CN`, while files are often named `zh_CN`. */
export function toIntlLocale(lang: string): string {
  return lang.replace(/_/g, "-");
}

/** `zh_CN` and `zh-cn` are the same locale. */
export const normalizeLanguage = (lang: string) => toIntlLocale(lang).toLowerCase();

/** Language, script and region: `zh-HK` is written in `Hant`, and `iw` is the old name of `he`. */
function parseLocale(lang: string) {
  try {
    const locale = new Intl.Locale(toIntlLocale(lang));
    const { language, script } = locale.maximize();
    // Some devices still send "no" for Norwegian
    return { language: language === "no" ? "nb" : language, script, region: locale.region };
  } catch {
    return { language: normalizeLanguage(lang) }; // not a locale, only its name can match
  }
}

/** The same language: first in the same script, then in the same region, then without a region. */
function findClosest(wanted: string, supported: string[]): string | undefined {
  const want = parseLocale(wanted);
  let best: string | undefined;
  let bestScore = -1;
  for (const lang of supported) {
    const has = parseLocale(lang);
    if (has.language !== want.language) continue;
    const score =
      (has.script === want.script ? 4 : 0) +
      (want.region && has.region === want.region ? 2 : 0) +
      (normalizeLanguage(lang) === has.language ? 1 : 0);
    if (score > bestScore) {
      best = lang;
      bestScore = score;
    }
  }
  return best;
}

/** The direction of the text: `rtl` for Arabic, Hebrew, Persian and others. */
export function getDirection(lang: string): "ltr" | "rtl" {
  const { script = "" } = parseLocale(lang);
  return /^(Adlm|Arab|Hebr|Nkoo|Rohg|Syrc|Thaa)$/.test(script) ? "rtl" : "ltr";
}

/**
 * Picks the supported language that fits the preferences best: the same locale,
 * then a more general one (`uk-UA` -> `uk`), then the same language in another
 * region (`pt` -> `pt-BR`), preferably in the same script (`zh-HK` -> `zh-TW`, not `zh-CN`).
 * A locale that is not supported may have an alias (`ru` -> `uk`).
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
      let match = parts.length === 1 ? findClosest(wanted, supported) : supported.find(isCandidate);
      const alias = Object.keys(aliases).find(isCandidate);
      if (!match && alias) match = matchLanguage([aliases[alias]], supported);
      if (match) return match;
    }
  }
  return undefined;
}
