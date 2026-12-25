// Apre l'app in Chrome con una webcam finta, da un server locale che si puo' spegnere per restare senza rete.
import http from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const WEB = fileURLToPath(new URL("../web/", import.meta.url)), CORPO = fileURLToPath(new URL("corpo.mjs", import.meta.url));
const TIPI = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json" };
// MediaPipe scrive nella console degli errori anche i messaggi normali
const NORMALI = /^(INFO|[IW]\d{4} )|GL Driver Message|GPU stall|swiftshader/i;

/** Video grigio di due fotogrammi: Chrome lo ripete all'infinito. */
function webcamGrigia(file) {
  const w = 640, h = 480, fotogramma = Buffer.concat([Buffer.from("FRAME\n"), Buffer.alloc((w * h * 3) / 2, 128)]);
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420jpeg\n`), fotogramma, fotogramma]));
}

/** Restituisce { pagina, url, errori, spegniRete, chiudi }. */
export async function apri() {
  const cartella = mkdtempSync(join(tmpdir(), "squat-")), webcam = join(cartella, "webcam.y4m");
  webcamGrigia(webcam);
  const server = http.createServer((q, r) => {
    const nome = decodeURIComponent(new URL(q.url, "http://x").pathname);
    try {
      const file = nome === "/corpo.mjs" ? CORPO : join(WEB, nome === "/" ? "index.html" : nome), dati = readFileSync(file);
      r.writeHead(200, { "content-type": TIPI[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache", "access-control-allow-origin": "*" });
      r.end(dati);
    } catch { r.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const browser = await puppeteer.launch({
    channel: "chrome",
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${webcam}`,
      "--mute-audio", "--enable-unsafe-swiftshader", ...(process.env.CI ? ["--no-sandbox"] : [])],
  });
  const pagina = await browser.newPage(), errori = [];
  pagina.on("pageerror", (e) => errori.push(e.message));
  pagina.on("console", (m) => { if (m.type() === "error" && !NORMALI.test(m.text())) errori.push(m.text()); });
  pagina.on("response", (r) => { if (r.status() >= 400) errori.push(`${r.status()} ${r.url()}`); });
  const spegniRete = () => { server.closeAllConnections(); return new Promise((ok) => server.close(ok)); };
  return {
    pagina, errori, spegniRete, url: `http://127.0.0.1:${server.address().port}/`,
    async chiudi() {
      await browser.close();
      if (server.listening) await spegniRete();
      rmSync(cartella, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

/** Vero quando i modelli girano: davanti a un muro grigio l'app deve dire che non vede nessuno. */
export async function allenatiDavantiAlMuro(pagina) {
  await pagina.click("#btnAvvia");
  await pagina.waitForFunction(() => {
    const a = document.querySelector("#avviso");
    return !a.hidden && a.textContent.includes("Non ti vedo bene");
  }, { timeout: 90000, polling: 200 });
  await pagina.click("#btnFine");
}
