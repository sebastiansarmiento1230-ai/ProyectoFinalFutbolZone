const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn, execFile } = require("child_process");

const ROOT_DIR = __dirname;
const DIST_DIR = path.resolve(ROOT_DIR, "frontend", "dist");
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

function openExternalUrl(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return;
    }

    if (process.platform === "win32") {
      execFile("cmd.exe", ["/c", "start", "", parsed.toString()], () => {});
    } else if (process.platform === "darwin") {
      execFile("open", [parsed.toString()], () => {});
    } else {
      execFile("xdg-open", [parsed.toString()], () => {});
    }
  } catch {
    // URL inválida
  }
}

console.log("=========================================================");
console.log("  ⚽ FUTBOLZONE — LANZADOR DE EXPOSICIÓN (SENA ADSO) ⚽");
console.log("=========================================================");

// 1. Iniciar Servidor Web Nativo
const server = http.createServer((req, res) => {
  const filePath = resolveSafePath(DIST_DIR, req.url || "/");

  if (!filePath) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Acceso denegado.");
    return;
  }

  const finalPath =
    !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()
      ? path.join(DIST_DIR, "index.html")
      : filePath;

  const ext = path.extname(finalPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  fs.readFile(finalPath, (err, content) => {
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
  console.log(`\n[1/2] Servidor local FutbolZone listo en http://localhost:${PORT}`);
  console.log("[2/2] Conectando túnel público HTTPS mundial con Cloudflare...");

  // 2. Iniciar Cloudflare Tunnel
  const cfProc = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["--yes", "cloudflared", "tunnel", "--url", `http://localhost:${PORT}`],
    { stdio: ["ignore", "pipe", "pipe"], shell: false }
  );

  let tunnelFound = false;

  function procesarSalida(data) {
    const line = data.toString();
    const match = line.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
    if (match && !tunnelFound) {
      tunnelFound = true;
      const url = match[0];

      const contenidoTxt = [
        "=========================================================",
        "  ⚽ ENLACE DIRECTO PARA TU EXPOSICIÓN - FUTBOLZONE ⚽",
        "=========================================================",
        "",
        "🌐 ENLACE PÚBLICO HTTPS (ÁBRELO DESDE CUALQUIER COMPUTADOR O CELULAR):",
        `   ${url}`,
        "",
        "🏠 ENLACE LOCAL (EN ESTE COMPUTADOR):",
        "   http://localhost:5173",
        "",
        "📡 ENLACE EN RED LOCAL WIFI:",
        "   http://192.168.0.19:5173",
        "",
        "🔑 CREDENCIALES DE ACCESO:",
        "   - Rol Administrador: admin@futbolzone.com  | Clave: admin123",
        "   - Rol Cliente:       cliente@futbolzone.com| Clave: cliente123",
        "",
        "📌 NOTA:",
        "   No cierres esta ventana de comando durante tu exposición.",
        "   El enlace funcionará perfectamente mientras la ventana esté abierta.",
        "========================================================="
      ].join("\r\n");

      const outputTxtPath = path.resolve(ROOT_DIR, "URL_EXPOSICION.txt");
      fs.writeFileSync(outputTxtPath, contenidoTxt, "utf8");

      console.log("\n" + "=".repeat(65));
      console.log("🎉 ¡ENLACE PÚBLICO LISTO PARA TU EXPOSICIÓN!");
      console.log(`🌐 ENLACE PÚBLICO HTTPS: ${url}`);
      console.log(`🏠 ENLACE LOCAL:        http://localhost:5173`);
      console.log("=".repeat(65));
      console.log("\n🔑 CREDENCIALES:");
      console.log("   Admin:   admin@futbolzone.com   | admin123");
      console.log("   Cliente: cliente@futbolzone.com | cliente123");
      console.log("\nGuardado en el archivo: URL_EXPOSICION.txt");
      console.log("Abriendo en tu navegador predeterminado...\n");

      openExternalUrl(url);
    }
  }

  cfProc.stdout.on("data", procesarSalida);
  cfProc.stderr.on("data", procesarSalida);

  process.on("SIGINT", () => {
    try {
      cfProc.kill();
    } catch {
      // Ignorar error al detener proceso
    }
    process.exit(0);
  });
});