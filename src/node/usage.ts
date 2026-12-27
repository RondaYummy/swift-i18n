import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";
import { parse, type ParserPlugin } from "@babel/parser";
import { flatten, pluralName, withoutContext, type Messages } from "./locales.js";

type Kind = "message" | "plural" | "ordinal";

/** A key in the code. `errors.*` stands for a key with a part known only at runtime. */
export interface KeyUsage {
  kind: Kind;
  key: string;
  file: string;
  line: number;
  /** The code only asks whether the key exists, so it may be missing. */
  optional?: boolean;
}

export interface DynamicUsage {
  file: string;
  line: number;
  code: string;
}

export interface CodeUsage {
  keys: KeyUsage[];
  dynamic: DynamicUsage[];
  /** All other strings; keys are often listed in arrays and passed to `t()` later. */
  strings: Set<string>;
}

interface Scope {
  file: string;
  usage: CodeUsage;
  functions: Map<string, string>;
  constants: Map<string, unknown>;
}

type Node = { type: string; loc: { start: { line: number } } } & Record<string, any>;

const FUNCTIONS: Record<string, Kind> = {
  t: "message",
  $t: "message",
  exists: "message",
  $exists: "message",
  plural: "plural",
  $plural: "plural",
  ordinal: "ordinal",
  $ordinal: "ordinal",
};
const EXTENSIONS = new Set([".js", ".jsx", ".mjs", ".ts", ".tsx", ".mts", ".vue"]);

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && typeof (value as Node).type === "string";
}

function walk(node: Node, visit: (node: Node) => void) {
  visit(node);
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child) && child !== node && !child.type.startsWith("Comment")) walk(child, visit);
    }
  }
}

function parseCode(code: string, extension: string): Node {
  const plugins: ParserPlugin[] = ["decorators-legacy"];
  if (extension.includes("ts")) plugins.push("typescript");
  // `<T>value` in .ts files conflicts with JSX
  if (extension !== ".ts" && extension !== ".mts") plugins.push("jsx");
  return parse(code, { sourceType: "unambiguous", errorRecovery: true, plugins })
    .program as unknown as Node;
}

/** Possible values of an expression, with `*` for unknown parts. */
function evaluate(node: Node | null | undefined, scope: Scope, depth = 0): string[] {
  if (!node || depth > 5) return ["*"];
  const next = (child: Node) => evaluate(child, scope, depth + 1);
  switch (node.type) {
    case "StringLiteral":
      return [node.value];
    case "TemplateLiteral":
      return [
        node.quasis
          .map((quasi: any) => quasi.value.cooked)
          .reduce((text: string, part: string, index: number) => {
            const values = next(node.expressions[index - 1]);
            return text + (values.length === 1 ? values[0] : "*") + part;
          }),
      ];
    case "BinaryExpression": {
      if (node.operator !== "+") return ["*"];
      const right = next(node.right);
      return next(node.left).flatMap((start) => right.map((end) => start + end));
    }
    case "ConditionalExpression":
      return [...next(node.consequent), ...next(node.alternate)];
    case "LogicalExpression":
      return [...(node.operator === "&&" ? [] : next(node.left)), ...next(node.right)];
    case "Identifier":
      return next(scope.constants.get(node.name) as Node);
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
    case "TSTypeAssertion":
    case "ParenthesizedExpression":
      return next(node.expression);
    default:
      return ["*"];
  }
}

function addKey(kind: Kind, node: Node | undefined, line: number, scope: Scope, optional = false) {
  for (const value of new Set(evaluate(node, scope))) {
    const key = value.replace(/\*+/g, "*");
    // "*" alone, or "*.*", says nothing about the key
    if (/[^*.]/.test(key)) scope.usage.keys.push({ kind, key, file: scope.file, line, optional });
    else scope.usage.dynamic.push({ file: scope.file, line, code: "" });
  }
}

const staticName = (node: Node): string | undefined =>
  node.type === "Identifier" || node.type === "JSXIdentifier"
    ? node.name
    : node.type === "StringLiteral"
      ? node.value
      : undefined;

/** Remembers constants and renamed functions: `const { t: translate } = useI18n()`. */
function collectDeclarations(program: Node, scope: Scope) {
  walk(program, (node) => {
    if (node.type !== "VariableDeclaration") return;
    for (const { id, init } of node.declarations as { id: Node; init: Node | null }[]) {
      if (node.kind === "const" && id.type === "Identifier" && init) {
        scope.constants.set(id.name, init);
      }
      if (id.type !== "ObjectPattern" || init?.type !== "CallExpression") continue;
      if (staticName(init.callee) !== "useI18n") continue;
      for (const property of id.properties as Node[]) {
        if (property.type !== "ObjectProperty") continue;
        const name = staticName(property.key);
        const alias = staticName(property.value);
        if (name && alias && name in FUNCTIONS) scope.functions.set(alias, name);
      }
    }
  });
}

function collectKeys(program: Node, scope: Scope, line = 0) {
  walk(program, (node) => {
    if (node.type === "StringLiteral") scope.usage.strings.add(node.value);

    if (node.type === "CallExpression" || node.type === "OptionalCallExpression") {
      const { callee } = node;
      const name = /^(Optional)?MemberExpression$/.test(callee.type)
        ? !callee.computed && staticName(callee.property)
        : (scope.functions.get(staticName(callee) ?? "") ?? staticName(callee));
      // The code of an error is known only at runtime, so all messages for errors are used
      if (name === "tError" || name === "$tError") {
        const position = { file: scope.file, line: line + node.loc.start.line };
        scope.usage.keys.push({ kind: "message", key: "errors.*", optional: true, ...position });
      }
      if (name && Object.hasOwn(FUNCTIONS, name) && node.arguments.length) {
        const at = line + node.loc.start.line;
        addKey(FUNCTIONS[name], node.arguments[0], at, scope, name.endsWith("exists"));
      }
    }

    if (node.type === "JSXOpeningElement" && staticName(node.name) === "Trans") {
      const attributes = new Map<string, Node | null>(
        node.attributes
          .filter((item: Node) => item.type === "JSXAttribute")
          .map((item: Node) => [staticName(item.name), item.value])
      );
      if (!attributes.has("keypath")) return;
      const value = attributes.get("keypath");
      addKey(
        transKind((name) => attributes.has(name)),
        value?.type === "JSXExpressionContainer" ? value.expression : (value ?? undefined),
        line + node.loc.start.line,
        scope
      );
    }
  });
}

const transKind = (has: (name: string) => boolean): Kind =>
  has("ordinal") ? "ordinal" : has("count") ? "plural" : "message";

/** Vue templates contain expressions as well as statements: `count++; save()`. */
function parseExpression(code: string): Node | undefined {
  for (const source of [`(${code})`, code]) {
    try {
      const program = parse(source, { plugins: ["typescript"] }).program as unknown as Node;
      return program;
    } catch {
      // not an expression, or not JavaScript at all: "item in items"
    }
  }
  return undefined;
}

function collectTemplate(root: any, scope: Scope) {
  const collect = (code: string | undefined, line: number) => {
    const program = code && parseExpression(code);
    if (program) collectKeys(program, scope, line - 1);
  };
  const visit = (node: any) => {
    if (node.type === 5) collect(node.content.content, node.loc.start.line); // {{ expression }}
    const props: any[] = node.props ?? [];
    for (const prop of props) {
      if (prop.type === 6 && prop.value) scope.usage.strings.add(prop.value.content);
      if (prop.type !== 7 || !prop.exp || prop.name === "slot") continue;
      const code: string = prop.exp.content;
      const list = prop.name === "for" ? /\s(?:in|of)\s+([\s\S]+)$/.exec(code)?.[1] : code;
      collect(list, prop.loc.start.line);
    }
    if (node.tag === "Trans" || node.tag === "trans") {
      const find = (name: string) =>
        props.find((prop) => prop.name === name || (prop.type === 7 && prop.arg?.content === name));
      const keypath = find("keypath");
      if (keypath) {
        const statement =
          keypath.type === 7 && keypath.exp && parseExpression(keypath.exp.content)?.body[0];
        const value: any =
          keypath.type === 6
            ? { type: "StringLiteral", value: keypath.value?.content ?? "" }
            : statement?.expression;
        addKey(
          transKind((name) => !!find(name)),
          value,
          keypath.loc.start.line,
          scope
        );
      }
    }
    (node.children ?? []).forEach(visit);
  };
  visit(root);
}

/** Collects the keys that a source file uses. `loadVueCompiler` is called only for `.vue` files. */
export function findKeys(
  file: string,
  source: string,
  usage: CodeUsage,
  loadVueCompiler: () => any
): void {
  const extension = extname(file);
  const functions = new Map(Object.keys(FUNCTIONS).map((name) => [name, name]));
  const scope: Scope = { file, usage, functions, constants: new Map() };
  const firstDynamic = usage.dynamic.length;

  if (extension === ".vue") {
    const { descriptor, errors } = loadVueCompiler().parse(source, { filename: file });
    if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
    const scripts = [descriptor.script, descriptor.scriptSetup]
      .filter((block) => block && !block.src)
      .map((block) => ({
        program: parseCode(block.content, `.${block.lang ?? "js"}`),
        line: block.loc.start.line - 1,
      }));
    scripts.forEach(({ program }) => collectDeclarations(program, scope));
    scripts.forEach(({ program, line }) => collectKeys(program, scope, line));
    if (descriptor.template?.ast) collectTemplate(descriptor.template.ast, scope);
  } else {
    const program = parseCode(source, extension);
    collectDeclarations(program, scope);
    collectKeys(program, scope);
  }

  const lines = source.split(/\r?\n/);
  for (const item of usage.dynamic.slice(firstDynamic)) item.code = lines[item.line - 1].trim();
}

function findFiles(path: string): string[] {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { withFileTypes: true })
    .flatMap((entry) => {
      const child = join(path, entry.name);
      if (entry.isDirectory()) {
        return entry.name.startsWith(".") || /^(node_modules|dist)$/.test(entry.name)
          ? []
          : findFiles(child);
      }
      const isTestOrTypes = /\.(test|spec|d)\.\w+$/.test(entry.name);
      return EXTENSIONS.has(extname(entry.name)) && !isTestOrTypes ? [child] : [];
    })
    .sort();
}

export function scanFiles(paths: string[]): CodeUsage {
  const usage: CodeUsage = { keys: [], dynamic: [], strings: new Set() };
  let compiler: unknown;
  for (const file of paths.flatMap(findFiles)) {
    findKeys(file.replace(/\\/g, "/"), readFileSync(file, "utf8"), usage, () => {
      try {
        // The project's own version of Vue
        compiler ??= createRequire(resolve(file))("vue/compiler-sfc");
      } catch (err) {
        throw new Error(`${file}: "vue" must be installed to read .vue files`, { cause: err });
      }
      return compiler;
    });
  }
  return usage;
}

const toPattern = (glob: string) =>
  new RegExp(
    `^${glob
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".+")}$`
  );

export interface UsageReport {
  missing: KeyUsage[];
  unused: string[];
}

/** Compares the keys in the code with the messages of the base language. */
export function compareUsage(usage: CodeUsage, base: Messages, keep: string[] = []): UsageReport {
  const messages = flatten(base);
  const keys = [...messages.keys()];
  const used = new Set<string>(keys.filter((key) => usage.strings.has(key)));

  /** The name that `t()`, `plural()` or `ordinal()` needs to select this message. */
  const nameFor = (kind: Kind, key: string): string | undefined => {
    if (kind === "message") return withoutContext(key);
    const name = withoutContext(pluralName(key) ?? key);
    if (kind === "plural") return name;
    return name.endsWith("_ordinal") ? name.slice(0, -"_ordinal".length) : undefined;
  };

  const missing = usage.keys.filter(({ kind, key, optional }) => {
    const pattern = toPattern(key);
    const matches = keys.filter((item) => {
      const name = nameFor(kind, item);
      return name !== undefined && pattern.test(name);
    });
    matches.forEach((item) => used.add(item));
    return !matches.length && !optional;
  });

  const kept = keep.map(toPattern);
  keys.filter((key) => kept.some((pattern) => pattern.test(key))).forEach((key) => used.add(key));

  // Messages that used messages link to are used too; the set grows during the loop
  for (const key of used) {
    for (const [, link] of String(messages.get(key)).matchAll(/@:(\w+(?:\.\w+)*)/g)) {
      if (messages.has(link)) used.add(link);
    }
  }
  return { missing, unused: keys.filter((key) => !used.has(key)) };
}
