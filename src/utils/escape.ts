const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
  "/": "&#x2F;",
  "=": "&#x3D;",
};

export function escapeHtml(rawText: string): string {
  return rawText.replace(/[&<>"'/=]/g, (char) => HTML_ENTITIES[char]);
}

function escapeValue(value: any): any {
  if (typeof value === "string") return escapeHtml(value);
  // Arrays are joined into the message as text, so their items need escaping too
  if (Array.isArray(value)) return value.map(escapeValue);
  // Other objects (Date etc.) stay as they are unless their text contains markup
  if (value !== null && typeof value === "object") {
    const text = String(value);
    const escaped = escapeHtml(text);
    return escaped === text ? value : escaped;
  }
  return value;
}

export function escapeParams(vars: Record<string, any>): Record<string, any> {
  const escaped: Record<string, any> = {};
  Object.entries(vars).forEach(([key, value]) => {
    escaped[key] = escapeValue(value);
  });
  return escaped;
}

const TAG = /<([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)(>|$)/gi;
const ATTRIBUTE = /\s*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const URL_ATTRIBUTES = new Set([
  "href",
  "xlink:href",
  "src",
  "action",
  "formaction",
  "data",
  "poster",
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  colon: ":",
  tab: "\t",
  newline: "\n",
  lpar: "(",
};

function fromCodePoint(code: number): string {
  return code <= 0x10ffff ? String.fromCodePoint(code) : "";
}

/** Decodes the value the way a browser would, dropping the whitespace it ignores in URLs. */
function normalizeValue(value: string): string {
  return (
    value
      .replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|colon|tab|newline|lpar));?/gi, (_, hex, dec, name) =>
        hex
          ? fromCodePoint(parseInt(hex, 16))
          : dec
            ? fromCodePoint(parseInt(dec, 10))
            : NAMED_ENTITIES[name.toLowerCase()]
      )
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0020]/g, "")
      .toLowerCase()
  );
}

function isDangerousAttribute(name: string, value: string): boolean {
  const attr = name.toLowerCase();
  if (attr.startsWith("on") || attr === "srcdoc") return true;
  if (URL_ATTRIBUTES.has(attr)) {
    return /^(?:javascript:|vbscript:|data:(?!image\/(?:png|jpe?g|gif|webp|avif)[;,]))/.test(
      normalizeValue(value)
    );
  }
  if (attr === "style") {
    return /javascript:|vbscript:|expression\(/.test(normalizeValue(value));
  }
  return false;
}

/**
 * Removes event handlers and script URLs from the tags of a translated message.
 * Message templates are trusted to be well-formed HTML; interpolated values must
 * already be escaped with `escapeHtml`, so they cannot add tags or attributes.
 */
export function sanitizeHtml(html: string): string {
  return html.replace(TAG, (_, tag: string, attributes: string, end: string) => {
    const safe = attributes.replace(
      ATTRIBUTE,
      (match, name: string, double?: string, single?: string, bare?: string) =>
        isDangerousAttribute(name, double ?? single ?? bare ?? "") ? "" : match
    );
    return `<${tag}${safe}${end}`;
  });
}
