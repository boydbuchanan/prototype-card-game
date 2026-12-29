import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE, loadConfig } from "./config.js";
import { attachRooms } from "./rooms.js";

const BUILD = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "build");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2",
};

/** The built site, from where the app expects to find it. Unknown paths get the app, for its router. */
function serve(req, res) {
  const { pathname } = new URL(req.url, "http://localhost");
  if (!pathname.startsWith(BASE)) {
    res.writeHead(302, { location: BASE }).end();
    return;
  }
  const relative = decodeURIComponent(pathname.slice(BASE.length));
  let file = path.join(BUILD, relative);
  const inside = file === BUILD || file.startsWith(BUILD + path.sep);
  if (!inside || !existsSync(file) || !statSync(file).isFile()) file = path.join(BUILD, "index.html");
  if (!existsSync(file)) {
    res.writeHead(503, { "content-type": "text/plain" }).end("Nothing built yet: run npm run build.");
    return;
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const server = http.createServer(serve);
attachRooms(server, config);
server.listen(config.port, () => {
  console.log(`http://localhost:${config.port}${BASE}  (${config.relay ? "relayed" : "peer to peer"})`);
});
