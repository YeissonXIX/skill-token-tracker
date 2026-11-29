export function sessionHref(sessionKey: string): string {
  return `/sessions/${encodeURIComponent(sessionKey)}`;
}

export function taskHref(sessionKey: string, ordinal: number): string {
  return `${sessionHref(sessionKey)}/tasks/${ordinal}`;
}

/** Route params may arrive percent-encoded (e.g. `%3A` for a colon). */
export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function withQuery(path: string, params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}
