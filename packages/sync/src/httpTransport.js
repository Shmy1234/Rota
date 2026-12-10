export class HttpError extends Error {
  constructor(status, code) {
    super(`request failed with ${status}${code ? ` (${code})` : ""}`);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

async function call(fetchFn, url, init) {
  const response = await fetchFn(url, init);
  const text = await response.text();
  const body = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new HttpError(response.status, body?.error);
  return body;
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
