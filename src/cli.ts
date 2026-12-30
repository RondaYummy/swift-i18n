import { existsSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  compareLocales,
  generateTypes,
  readLocale,
  readLocales,
  type Messages,
} from "./node/locales.js";
import { compareUsage, scanFiles, type CodeUsage } from "./node/usage.js";

const HELP = `Usage:
  swift-i18n check <locales-dir> [--base en]    Compare all languages with the base one
  swift-i18n types <locale> [--out file.d.ts]   Generate types for keys and variables
  swift-i18n usage <source...> --locales <dir>  Find missing and unused keys in the code
      [--base en] [--keep "errors.*"]           Keys to treat as used; can be repeated
      [--strict]                                Fail on unused keys too
      [--no-cache]                              Parse all files again

Locales are either files (locales/en.json) or folders with one file per
namespace (locales/en/checkout.json). Both can be combined.`;

/** Runs a command and returns the exit code. */
export function run(argv: string[]): number {
  try {
    // No `default` of an option: Node.js has it only since 18.11
    const { positionals, values } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        base: { type: "string" },
        out: { type: "string", short: "o" },
        locales: { type: "string" },
        keep: { type: "string", multiple: true },
        strict: { type: "boolean" },
        "no-cache": { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
    const [command, ...paths] = positionals;

    if (values.help) {
      console.log(HELP);
      return 0;
    }
    const baseLang = values.base ?? "en";
    if (command === "check" && paths[0]) return check(paths[0], baseLang);
    if (command === "types" && paths[0]) return types(paths[0], values.out);
    if (command === "usage" && paths[0] && values.locales) {
      const base = getBase(readLocales(values.locales), baseLang, values.locales);
      return usage(scanFiles(paths, !values["no-cache"]), base, values.keep, values.strict);
    }
    console.error(HELP);
    return 2;
  } catch (err) {
    console.error((err as Error).message);
    return 2;
  }
}

function getBase(locales: Map<string, Messages>, lang: string, dir: string): Messages {
  const base = locales.get(lang);
  if (!base) throw new Error(`No messages for the base language "${lang}" in ${dir}`);
  return base;
}

function check(dir: string, baseLang: string): number {
  const locales = readLocales(dir);
  const base = getBase(locales, baseLang, dir);

  let count = 0;
  for (const [lang, messages] of locales) {
    const problems = compareLocales(lang, messages, base);
    count += problems.length;
    console.log(problems.length ? `✗ ${lang}` : `✓ ${lang}`);
    problems.forEach((problem) => console.log(`    ${problem}`));
  }
  if (count) console.log(`\nProblems found: ${count}`);
  return count ? 1 : 0;
}

function types(path: string, out?: string): number {
  const locale = path.replace(/\.json$/, "");
  if (!existsSync(locale) && !existsSync(`${locale}.json`)) {
    throw new Error(`Not found: ${path}`);
  }
  const content = generateTypes(readLocale(locale));
  if (out) writeFileSync(out, content);
  else console.log(content);
  return 0;
}

function usage(found: CodeUsage, base: Messages, keep?: string[], strict?: boolean): number {
  const { missing, unused } = compareUsage(found, base, keep);
  const print = (title: string, lines: string[]) => {
    if (lines.length) console.log(`${title}\n${lines.map((line) => `    ${line}\n`).join("")}`);
  };

  print(
    "✗ Not in translations:",
    missing.map(({ file, line, key }) => `${file}:${line}  ${key}`)
  );
  print("! Not used in code:", unused);
  print(
    "? Cannot check, the key is known only at runtime:",
    found.dynamic.map(({ file, line, code }) => `${file}:${line}  ${code}`)
  );
  if (!missing.length && !unused.length) console.log("✓ all keys are used and translated");
  return missing.length || (strict && unused.length) ? 1 : 0;
}
