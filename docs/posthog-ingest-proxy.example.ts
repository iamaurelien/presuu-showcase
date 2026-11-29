// Example only — not the production Presuu worker.
// Simplified illustration of a first-party /ingest proxy for PostHog EU
// so the browser never talks directly to a third-party analytics host.
// Production adds tighter allowlisting, request body size limits, and URL sanitization.

const POSTHOG_EU_HOST = "https://eu.i.posthog.com";
const ALLOWED_PREFIXES = ["/e/", "/i/v0/e/", "/batch/", "/static/", "/array/"];
const ALLOWED_METHODS = new Set(["GET", "POST", "OPTIONS"]);
const STRIPPED_REQUEST_HEADERS = [
  "cookie",
  "authorization",
  "referer",
  "origin",
  "x-forwarded-for",
  "cf-connecting-ip",
];

export async function proxyPosthogIngest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/ingest/, "");

  if (!ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return new Response("Not found", { status: 404 });
  }
  if (!ALLOWED_METHODS.has(request.method)) {
    return new Response("Method not allowed", { status: 405 });
  }

  const upstream = new URL(path + url.search, POSTHOG_EU_HOST);
  upstream.searchParams.set("ip", "0");

  const headers = new Headers(request.headers);
  for (const name of STRIPPED_REQUEST_HEADERS) {
    headers.delete(name);
  }

  const upstreamResponse = await fetch(upstream, {
    method: request.method,
    headers,
    body: request.method === "POST" ? request.body : undefined,
  });

  const outHeaders = new Headers(upstreamResponse.headers);
  outHeaders.delete("set-cookie");
  if (request.method === "POST") {
    outHeaders.set("cache-control", "no-store");
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    headers: outHeaders,
  });
}
