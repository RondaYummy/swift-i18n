import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { toIntlLocale } from "../locale.js";

export type Messages = Record<string, unknown>;

const PLURAL_KEY = /^(.+)_(zero|one|two|few|many|other)$/;

export function parseMessages(json: string, path: string): Messages {
  let value: unknown;
  try {
    value = JSON.parse(json.replace(/^\uFEFF/, ""));
  } catch (err) {
    throw new Error(`${path}: ${(err as Error).message}`, { cause: err });
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${path}: expected an object with messages`);
  }
  return value as Messages;
}

const readJson = (path: string) => parseMessages(readFileSync(path, "utf8"), path);

/** Reads `en.json` and the namespaces from `en/*.json`; `path` has no extension. */
export function readLocale(path: string): Messages {
  const messages = existsSync(`${path}.json`) ? readJson(`${path}.json`) : {};
  if (existsSync(path)) {
    for (const file of readdirSync(path).filter((name) => name.endsWith(".json"))) {
      messages[basename(file, ".json")] = readJson(join(path, file));
    }
  }
  return messages;
}

/** Languages of a folder: `en` for `en.json` as well as for `en/checkout.json`. */
export function findLanguages(dir: string): string[] {
  const langs = new Set<string>();
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".json")) langs.add(basename(name, ".json"));
    else if (statSync(join(dir, name)).isDirectory()) langs.add(name);
  }
  return [...langs].sort();
}

export function readLocales(dir: string): Map<string, Messages> {
  return new Map(findLanguages(dir).map((lang) => [lang, readLocale(join(dir, lang))]));
}

export function flatten(messages: object, prefix = "", result = new Map<string, unknown>()) {
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "object" && value !== null) flatten(value, `${prefix}${key}.`, result);
    else result.set(prefix + key, value);
  }
  return result;
}

/** `items_one` -> `items`, `place_ordinal_one` -> `place_ordinal`. */
export const pluralName = (key: string) => PLURAL_KEY.exec(key)?.[1];

/** `added@female` -> `added`, `place@female_ordinal` -> `place_ordinal`. */
export const withoutContext = (key: string) => key.replace(/@[^.@]*?(_ordinal)?$/, "$1");

/** A choice of ICU holds messages, whose text must not be taken for variables. */
const ICU_CHOICE = /\{[^{},]+,\s*(?:plural|select|selectordinal)\s*,/;
/** In ICU an apostrophe before a brace or "#" starts literal text, and "''" is an apostrophe. */
const ICU_LITERAL = /''|'[{}#|](?:''|[^'])*'?/g;
/** What follows "{" of an argument: `name}` or `name, type}` or `name, type,`. */
const ICU_ARGUMENT = /\s*([^{},]+?)\s*(?:\}|,\s*([^{},]*?)\s*([,}]))/y;

function icuVariables(message: string): Set<string> {
  const names = new Set<string>();
  const text = message.replace(ICU_LITERAL, "");
  // What every open brace holds: a message, the branches of a choice or a format style
  const open: ("message" | "branches" | "style")[] = [];
  for (let i = 0; i < text.length; i++) {
    const inside = open[open.length - 1];
    if (text[i] === "}") open.pop();
    if (text[i] !== "{") continue;
    if (inside === "branches") open.push("message");
    else if (inside === "style") open.push("style");
    else {
      ICU_ARGUMENT.lastIndex = i + 1;
      const found = ICU_ARGUMENT.exec(text);
      if (!found) continue;
      const [, name, type, end] = found;
      names.add(name);
      if (end === ",") {
        open.push(/^(plural|select|selectordinal)$/.test(type) ? "branches" : "style");
      }
      i = ICU_ARGUMENT.lastIndex - 1;
    }
  }
  return names;
}

function variables(message: unknown): Set<string> {
  const text = String(message);
  if (ICU_CHOICE.test(text)) return icuVariables(text);
  return new Set([...text.matchAll(/\{([^{},]+)[,}]/g)].map((match) => match[1].trim()));
}

/** Finds problems of `messages` compared with `base`. */
export function compareLocales(lang: string, messages: Messages, base: Messages): string[] {
  const problems: string[] = [];
  const expected = flatten(base);
  const actual = flatten(messages);

  // `items_one` and `items_other` make one plural message; each language has its own forms
  const plurals = new Set<string>();
  for (const key of expected.keys()) {
    const name = pluralName(key);
    if (name && !name.includes("@") && expected.has(`${name}_other`)) plurals.add(name);
  }
  const pluralOf = (key: string) => {
    const name = pluralName(key);
    return name && plurals.has(withoutContext(name)) ? name : undefined;
  };

  // A language may have variants that the base language does not need. If it has a
  // variant of a plural message, the variant needs all the forms too.
  const required = new Set(plurals);
  for (const key of actual.keys()) {
    const name = pluralOf(key);
    if (name) required.add(name);
  }
  const formsOf = (type: Intl.PluralRulesOptions["type"]) =>
    new Intl.PluralRules(toIntlLocale(lang), { type }).resolvedOptions().pluralCategories;
  const cardinal = formsOf("cardinal");
  const ordinal = formsOf("ordinal");
  for (const name of required) {
    if (actual.has(name)) continue; // the same text for every number
    for (const form of name.endsWith("_ordinal") ? ordinal : cardinal) {
      const key = `${name}_${form}`;
      if (!actual.has(key)) problems.push(`missing plural form: ${key}`);
    }
  }
  for (const key of expected.keys()) {
    // Variants are optional: without one the neutral message is used
    if (!pluralOf(key) && !actual.has(key) && withoutContext(key) === key) {
      problems.push(`missing: ${key}`);
    }
  }

  for (const [key, message] of actual) {
    const name = pluralOf(key);
    const neutral = withoutContext(name ?? key);
    if (!name && !expected.has(neutral) && !plurals.has(neutral)) {
      problems.push(`unused: ${key}`);
      continue;
    }
    if (message === "") {
      problems.push(`empty: ${key}`);
      continue;
    }
    const reference = expected.get(`${neutral}_other`) ?? expected.get(neutral);
    const known = variables(reference);
    const used = variables(message);
    const unknown = [...used].filter((item) => !known.has(item));
    // A plural form may leave variables out: "one item"
    const lost = name ? [] : [...known].filter((item) => !used.has(item));
    if (unknown.length) problems.push(`unknown variable {${unknown.join("}, {")}}: ${key}`);
    if (lost.length) problems.push(`missing variable {${lost.join("}, {")}}: ${key}`);
  }
  return problems;
}

/** A key may be `__proto__` or `constructor`: it must not lead to a prototype. */
const define = (target: Messages, key: string, value: unknown) =>
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });

/**
 * Messages of the base language that a language lacks. A plural message is taken as a
 * whole if any form is missing, because the forms of two languages cannot be mixed.
 */
export function findMissingMessages(lang: string, messages: Messages, base: Messages): Messages {
  const expected = flatten(base);
  const actual = flatten(messages);
  const has = (key: string) => typeof actual.get(key) === "string" && actual.get(key) !== "";

  const isComplete = (key: string) => {
    const neutral = withoutContext(key);
    const name = pluralName(neutral);
    if (!name || !expected.has(`${name}_other`)) return has(neutral);
    if (has(name)) return true; // the same text for every number
    const type = name.endsWith("_ordinal") ? "ordinal" : "cardinal";
    const rules = new Intl.PluralRules(toIntlLocale(lang), { type });
    return rules.resolvedOptions().pluralCategories.every((form) => has(`${name}_${form}`));
  };

  const result: Messages = {};
  for (const [key, message] of expected) {
    if (isComplete(key)) continue;
    const path = key.split(".");
    const last = path.pop()!;
    let target = result;
    for (const part of path) {
      if (!Object.hasOwn(target, part)) define(target, part, {});
      target = target[part] as Messages;
    }
    define(target, last, message);
  }
  return result;
}

/** Generates a declaration file with literal messages, so that variables are checked too. */
export function generateTypes(messages: Messages): string {
  const print = (value: unknown, indent: string): string => {
    if (Array.isArray(value)) {
      return `[${value.map((item) => print(item, indent)).join(", ")}]`;
    }
    if (typeof value !== "object" || value === null) return JSON.stringify(value);
    const lines = Object.entries(value).map(
      ([key, item]) => `${indent}  ${JSON.stringify(key)}: ${print(item, `${indent}  `)};\n`
    );
    return `{\n${lines.join("")}${indent}}`;
  };
  return `// Generated by swift-i18n. Do not edit.
import "swift-i18n";

declare module "swift-i18n" {
  interface Translations ${print(messages, "  ")}
}
`;
}
