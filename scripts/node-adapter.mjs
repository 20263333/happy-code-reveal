#!/usr/bin/env node
// Node.js adapter for the Cloudflare-module Nitro build produced by
// `bun run build:vps`. Serves the app on a VPS behind Nginx/PM2.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

// Auto-load environment files on start so changes in .env take immediate effect
function loadEnvFile(filePath, allowOverwrite = false) {
  try {
    if (!fs.existsSync(filePath)) return;
    const content = fs.readFileSync(filePath, "utf-8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;
      let key = trimmed.slice(0, eqIdx).trim();
      if (key.startsWith("export ")) key = key.slice(7).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (allowOverwrite || process.env[key] === undefined || process.env[key] === "") {
        process.env[key] = val;
      }
    }
    console.log(`[node-adapter] loaded environment from ${filePath}`);
  } catch (err) {
    console.warn(`[node-adapter] could not load ${filePath}:`, err?.message);
  }
}
// 1. Primary config from /root/binosoz.env
loadEnvFile("/root/binosoz.env", true);
// 2. Local additions (GEMINI_API_KEY, AI_PROVIDER etc.) without overwriting primary keys
loadEnvFile(path.resolve(root, ".env"), false);

// Nitro writes either dist/ or .output/ depending on version/preset.
// A deploy runs each version from its own release folder, so building the next
// version never removes the files of the one that is serving customers.
function releaseCandidate(dir) {
  if (!dir) return [];
  const base = path.resolve(dir);
  const client = fs.existsSync(path.join(base, "client")) ? path.join(base, "client") : path.join(base, "public");
  return [{ dist: base, client, server: path.join(base, "server/index.mjs") }];
}
function recordedRelease() {
  try {
    return fs.readFileSync(path.resolve(root, ".live-release.local"), "utf-8").trim();
  } catch {
    return "";
  }
}
const candidates = [
  ...releaseCandidate(process.env.BINOSOZ_RELEASE_DIR),
  ...releaseCandidate(recordedRelease()),
  { dist: path.resolve(root, "dist"), client: path.resolve(root, "dist/client"), server: path.resolve(root, "dist/server/index.mjs") },
  { dist: path.resolve(root, ".output"), client: path.resolve(root, ".output/public"), server: path.resolve(root, ".output/server/index.mjs") },
];
const build = candidates.find((c) => fs.existsSync(c.server));
if (!build) {
  console.error("[node-adapter] build output not found — run `bun run build:vps` first");
  process.exit(1);
}
const distDir = build.dist;
const clientDir = build.client;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

// Node.js < 22 has no global WebSocket; @supabase/supabase-js refuses to start
// its realtime client without one. Polyfill it from `ws` before loading the app.
if (typeof globalThis.WebSocket === "undefined") {
  try {
    const { default: WS } = await import("ws");
    globalThis.WebSocket = WS;
    console.log("[node-adapter] WebSocket polyfill from `ws` installed (Node " + process.versions.node + ")");
  } catch {
    console.warn("[node-adapter] `ws` package missing — realtime features may fail on Node < 22");
  }
}

const worker = await import(build.server).then((m) => m.default);

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || "application/octet-stream";
}

const ASSETS = {
  async fetch(request) {
    const url = new URL(request.url);
    let rel;
    try {
      rel = decodeURIComponent(url.pathname);
    } catch {
      return new Response("Bad request", { status: 400 });
    }
    if (rel.includes("\0")) return new Response("Bad request", { status: 400 });
    if (rel.endsWith("/")) rel += "index.html";
    // Only files inside the public client folder are ever served: the requested path is
    // normalised first and anything that resolves outside the folder is refused.
    const root = path.resolve(clientDir);
    rel = path.posix.normalize("/" + rel.replace(/\\/g, "/"));
    let filePath = path.resolve(root, "." + rel);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      return new Response("Not found", { status: 404 });
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(clientDir, "index.html");
    }
    if (!fs.existsSync(filePath)) {
      return new Response("Not found", { status: 404 });
    }

    const data = await fs.promises.readFile(filePath);
    return new Response(data, {
      status: 200,
      headers: {
        "content-type": contentTypeFor(filePath),
        "cache-control":
          rel === "/sw.js" || rel === "/manifest.webmanifest" || rel.endsWith("index.html") || !rel.includes(".")
            ? "no-cache, no-store, must-revalidate"
            : rel.startsWith("/_assets/") || rel.startsWith("/assets/")
            ? "public, max-age=31536000, immutable"
            : /\.(png|jpe?g|webp|svg|ico|gif|avif|woff2?|ttf|otf|glb|gltf)$/i.test(rel)
            ? "public, max-age=2592000, stale-while-revalidate=86400"
            : "public, max-age=86400",
      },
    });
  },
};

function collectBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function nodeRequestToWebRequest(req) {
  const url = `http://${req.headers.host}${req.url}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      value.forEach((v) => headers.append(key, v));
    } else {
      headers.set(key, String(value));
    }
  }

  const init = { method: req.method, headers };
  if (req.method !== "GET" && req.method !== "HEAD") {
    const body = await collectBody(req);
    init.body = body.length > 0 ? body : undefined;
  }
  return new Request(url, init);
}

let closing = false;
const server = http.createServer(async (req, res) => {
  try {
    const request = await nodeRequestToWebRequest(req);
    const response = await worker.fetch(request, { ASSETS }, {
      waitUntil: () => {},
      passThroughOnException: () => {},
    });

    res.statusCode = response.status;
    if (closing) res.setHeader("connection", "close");
    response.headers.forEach((value, key) => {
      if (key === "set-cookie") {
        res.setHeader(key, value.split(", "));
      } else {
        res.setHeader(key, value);
      }
    });

    const body = await response.arrayBuffer();
    res.end(Buffer.from(body));
  } catch (err) {
    console.error("[node-adapter] error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("content-type", "text/plain; charset=utf-8");
    }
    res.end("Internal Server Error");
  }
});

// BINOSOZ_PORT is set only by the deploy switch and wins over the env file's PORT.
const port = Number(process.env.BINOSOZ_PORT || process.env.PORT || process.env.APP_PORT || 3000);
server.listen(port, "127.0.0.1", () => {
  console.log(`Binosoz.tj server listening on http://127.0.0.1:${port}`);
});

// On a deploy the old process stops taking new requests, finishes the ones in
// progress and only then exits, so nobody's save is cut off mid-way.
function shutdown() {
  if (closing) return;
  closing = true;
  console.log("[node-adapter] finishing open requests before exit");
  server.close(() => process.exit(0));
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(0), 25_000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// Keep the Sales Partner card synchronized even when nobody has the dashboard
// open. The protected local endpoint computes a fresh server-side snapshot and
// sends it to the second application. Never overlap slow network requests.
// The short-lived deploy helper process must not send a second copy of each update.
const partnerSyncSecret = process.env.BINOSOZ_ROLE === "swap" ? "" : process.env.SALES_PARTNER_WEBHOOK_SECRET;
let partnerSyncBusy = false;
let lastPartnerSyncError = "";

async function synchronizeSalesPartner() {
  if (!partnerSyncSecret || partnerSyncBusy) return;
  partnerSyncBusy = true;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/public/hooks/partner-sync`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-cron-secret": partnerSyncSecret,
      },
      body: "{}",
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${response.status} ${body.slice(0, 300)}`);
    const result = JSON.parse(body);
    const failed = Array.isArray(result.results)
      ? result.results.filter((item) => !item.ok)
      : [];
    if (failed.length) throw new Error(failed.map((item) => item.error || item.company).join("; "));
    if (lastPartnerSyncError) console.log("[partner-sync] connection restored");
    lastPartnerSyncError = "";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== lastPartnerSyncError) console.error("[partner-sync] failed:", message);
    lastPartnerSyncError = message;
  } finally {
    partnerSyncBusy = false;
  }
}

if (partnerSyncSecret) {
  const firstPartnerSync = setTimeout(() => void synchronizeSalesPartner(), 1_000);
  firstPartnerSync.unref();
  const partnerSyncTimer = setInterval(() => void synchronizeSalesPartner(), 3_000);
  partnerSyncTimer.unref();
  console.log("[partner-sync] server synchronization enabled (every 3 seconds)");
} else {
  console.warn("[partner-sync] SALES_PARTNER_WEBHOOK_SECRET is missing; server synchronization is disabled");
}
