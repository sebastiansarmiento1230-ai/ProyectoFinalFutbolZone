const http = require("http");
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");

const DIST_DIR = path.resolve(__dirname, "frontend", "dist");
const PORT = 5173;

const MIME_TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

function resolveSafePath(baseDir, requestedPath) {
  let cleanPath = requestedPath.split("?")[0];
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {
    return null;
  }

  if (cleanPath === "/") {
    cleanPath = "/index.html";
  }

  const normalizedRel = cleanPath.replace(/^[/\\]+/, "");
  const candidatePath = path.resolve(baseDir, normalizedRel);
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;

  if (candidatePath !== baseDir && !candidatePath.startsWith(baseWithSep)) {
    return null;
  }

  return candidatePath;
}

const server = http.createServer((req, res) => {
  let filePath = resolveSafePath(DIST_DIR, req.url || "/");

  if (!filePath) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Acceso denegado.");
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("Error al cargar archivo.");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("=========================================================");
  console.log("  ⚽ SERVIDOR FUTBOLZONE ACTIVO (SISTEMA DE EXPOSICIÓN) ⚽");
  console.log("=========================================================");
  console.log(`\n🚀 Servidor web listo en: http://localhost:${PORT}`);
  console.log("Abriendo navegador predeterminado automáticamente...\n");

  const openCmd = process.platform === "win32" ? `start "" "http://localhost:${PORT}"` : `open "http://localhost:${PORT}"`;
  exec(openCmd);
});