export class HttpError extends Error {
  constructor(status, code) {
    super(`request failed with ${status}${code ? ` (${code})` : ""}`);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

function tryParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function call(fetchFn, url, init) {
  const response = await fetchFn(url, init);
  const text = await response.text();
  if (!response.ok) {
    const body = text ? tryParseJson(text) : undefined;
    throw new HttpError(response.status, body?.error);
  }
  return text ? JSON.parse(text) : undefined;
}

export function httpTransport({ baseUrl, token, fetch: fetchFn }) {
  const headers = { authorization: `Bearer ${token}` };
  const url = (path) => new URL(path, baseUrl).toString();
  return Object.freeze({
    push: async (clientId, ops) => {
      const init = {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ clientId, ops }),
      };
      return (await call(fetchFn, url("/v1/ops"), init)).results;
    },
    pull: (afterSeq, limit) =>
      call(fetchFn, url(`/v1/ops?after=${afterSeq}&limit=${limit}`), { headers }),
  });
}
