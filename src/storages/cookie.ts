export function setCookie(name: string, value: string, days: number) {
  if (typeof document === "undefined") return;

  const expires = new Date();
  expires.setDate(expires.getDate() + days);

  let cookie = `${name}=${encodeURIComponent(value)}; expires=${expires.toUTCString()}; path=/; SameSite=Strict`;

  if (location.protocol === "https:") {
    cookie += "; Secure";
  }

  document.cookie = cookie;
}

/** Reads a value from a `Cookie` header or `document.cookie`. */
export function readCookie(cookies: string, name: string): string | null {
  const match = cookies.match(new RegExp("(?:^|; *)" + name + "=([^;]+)"));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null; // malformed value
  }
}

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  return readCookie(document.cookie, name);
}
