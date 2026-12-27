const isObject = (value: unknown): value is Record<string, any> =>
  typeof value === "object" && value !== null;

export interface ErrorInfo {
  /** Possible codes, the most specific first: the code from the server, then the HTTP status. */
  codes: string[];
  /** Values for the message. */
  details?: Record<string, any>;
}

/**
 * Finds the code in an error of Axios, `fetch` wrappers and plain objects:
 * `{ code }`, `{ error: { code } }`, also inside `data` and `response.data`.
 */
export function getErrorInfo(error: unknown): ErrorInfo {
  if (typeof error === "string" || typeof error === "number") return { codes: [String(error)] };
  if (!isObject(error)) return { codes: [] };

  const codes: unknown[] = [];
  let details: Record<string, any> | undefined;
  for (const body of [error.response?.data, error.data, error]) {
    for (const item of [body?.error, body]) {
      if (!isObject(item) || item.code === undefined) continue;
      // The code of Axios itself (ERR_BAD_REQUEST) says less than the status
      if (item === error) codes.push(error.response?.status, error.status, error.statusCode);
      codes.push(item.code);
      if (!details && isObject(item.details) && !Array.isArray(item.details))
        details = item.details;
    }
  }
  codes.push(error.response?.status, error.status, error.statusCode);

  const known = codes.filter((code) => typeof code === "string" || typeof code === "number");
  return { codes: [...new Set(known.map(String))].filter(Boolean), details };
}
