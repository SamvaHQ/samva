// Loaded with `node --import` so the unmodified agent calls the test's Samva stand-in.
const target = process.env.TEST_SAMVA_URL;
if (!target) throw new Error("Set TEST_SAMVA_URL");

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin !== "https://api.samva.dev") return realFetch(request);
  const body = request.body === null ? undefined : await request.arrayBuffer();
  return realFetch(new URL(url.pathname + url.search, target), {
    method: request.method,
    headers: request.headers,
    body,
  });
};
