import { createServer, request as requestClinic } from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { finished, pipeline } from "node:stream/promises";

const [address, slug] = process.argv.slice(2);
const port = 3042;
const clinicPort = 3040;
const isPrivate = /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/;
const interfaces = Object.values(networkInterfaces()).flat();
if (!isIPv4(address) || !isPrivate.test(address) || !interfaces.some((item) => item?.address === address && !item.internal)) {
  throw new Error("Pass an IPv4 address assigned to this PC on its private network.");
}
if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("Pass a valid clinic subdomain slug.");

const phoneHost = `${address}:${port}`;
const phoneOrigin = `http://${phoneHost}`;
const clinicHost = `${slug}.localhost:${clinicPort}`;
const clinicOrigin = `http://${clinicHost}`;
const publicPage = /^\/(?:contact|privacy|book|doctors(?:\/[a-z0-9-]+)?|departments\/[a-z0-9-]+)?$/;
const asset = /^\/(?:media|_next\/static)\/(?:[a-zA-Z0-9_./~-]|%5B|%5D|%40)+$/i;

function reply(response, status, error) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify({ error }));
}

const server = createServer(async (request, response) => {
  try {
    if (request.headers.host !== phoneHost || !request.url?.startsWith("/")) return reply(response, 404, "Page unavailable.");
    const url = new URL(request.url, phoneOrigin);
    if (url.origin !== phoneOrigin) return reply(response, 404, "Page unavailable.");

    const headers = { host: clinicHost };
    const nativeForm = request.method === "POST" && url.pathname === "/contact";
    let upstreamPath = url.pathname + url.search;
    let body;
    if (request.method === "POST" && (nativeForm || url.pathname === "/api/clinic")) {
      const origin = request.headers.origin ?? (nativeForm ? URL.parse(request.headers.referer ?? "")?.origin : undefined);
      if (origin !== phoneOrigin) return reply(response, 403, "Open the callback form on this address.");
      const format = nativeForm ? "application/x-www-form-urlencoded" : "application/json";
      if (!request.headers["content-type"]?.startsWith(format)) return reply(response, 415, "Expected a website inquiry.");
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 32000) return reply(response, 413, "The inquiry is too large.");
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
      if (nativeForm) {
        const form = new URLSearchParams(body.toString("utf8"));
        body = JSON.stringify({ action: "lead.capture", data: { ...Object.fromEntries(form), consent: form.get("consent") === "on" } });
        upstreamPath = "/api/clinic";
      } else {
        let data;
        try { data = JSON.parse(body); } catch { return reply(response, 400, "Invalid inquiry."); }
        if (data?.action !== "lead.capture") return reply(response, 404, "The Wi-Fi preview accepts callback requests.");
      }
      headers.origin = clinicOrigin;
      headers["content-type"] = "application/json";
    } else if (!["GET", "HEAD"].includes(request.method) ||
      (!publicPage.test(url.pathname) && !asset.test(url.pathname) && url.pathname !== "/favicon.ico")) {
      return reply(response, 404, "Page unavailable.");
    }

    const upstream = await new Promise((resolve, reject) => {
      const forward = requestClinic({ hostname: "127.0.0.1", port: clinicPort, path: upstreamPath,
        method: request.method, headers, signal: AbortSignal.timeout(30000) }, resolve);
      forward.on("error", reject);
      forward.end(body);
    });
    if (nativeForm) {
      upstream.resume();
      await finished(upstream);
      const inquiry = upstream.statusCode === 201 ? "received" : "failed";
      response.writeHead(303, { location: `/contact?inquiry=${inquiry}#callback`, "cache-control": "no-store" });
      response.end();
      return;
    }
    const contentType = upstream.headers["content-type"];
    if (contentType) response.setHeader("content-type", contentType);
    const location = upstream.headers.location;
    if (location) response.setHeader("location", location.replace(clinicOrigin, phoneOrigin));
    response.setHeader("cache-control", "no-store");
    response.writeHead(upstream.statusCode ?? 502);
    await pipeline(upstream, response);
  } catch {
    if (!response.headersSent) reply(response, 502, "ClinicOS is unavailable on the PC.");
    else response.destroy();
  }
});

server.listen(port, address, () => console.log(`ClinicOS Wi-Fi callback: ${phoneOrigin}/contact`));
