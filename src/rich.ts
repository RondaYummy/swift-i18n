export type RichNode = string | { tag: string; children: RichNode[] };

const TAG = /<(\/?)([a-z][\w-]*)\s*(\/?)>/gi;
// Stands in for "<" inside values, so that a value can never add a tag
const PLACEHOLDER = "\uE000";

export function protectValues(vars: Record<string, any>): Record<string, any> {
  return Object.fromEntries(
    Object.entries(vars).map(([key, value]) => {
      if (typeof value !== "string" && (typeof value !== "object" || value === null)) {
        return [key, value];
      }
      const text = String(value);
      return [key, text.includes("<") ? text.replace(/</g, PLACEHOLDER) : value];
    })
  );
}

/** Splits `Read <link>the terms</link>` into text and tags. Unpaired tags stay plain text. */
export function parseRich(message: string): RichNode[] {
  const root: RichNode[] = [];
  const stack: { tag: string; source: string; children: RichNode[] }[] = [];
  const add = (...nodes: RichNode[]) => {
    const target = stack.length ? stack[stack.length - 1].children : root;
    nodes.forEach((node) => {
      if (node !== "") target.push(node);
    });
  };
  const text = (value: string) => value.split(PLACEHOLDER).join("<");
  const unwrapLast = () => {
    const open = stack.pop()!;
    add(open.source, ...open.children);
  };

  let position = 0;
  for (const match of message.matchAll(TAG)) {
    const [source, closing, tag, selfClosing] = match;
    add(text(message.slice(position, match.index)));
    position = match.index! + source.length;

    if (selfClosing) {
      add({ tag, children: [] });
    } else if (!closing) {
      stack.push({ tag, source, children: [] });
    } else if (stack.some((open) => open.tag === tag)) {
      while (stack[stack.length - 1].tag !== tag) unwrapLast();
      const { children } = stack.pop()!;
      add({ tag, children });
    } else {
      add(source);
    }
  }
  add(text(message.slice(position)));
  while (stack.length) unwrapLast();
  return root;
}
