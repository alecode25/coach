// Il repo e' pubblico: ferma video, foto, registri e file pesanti, anche se aggiunti e poi tolti in un altro commit.
//   node strumenti/controlla_file.mjs origin/main..HEAD
// Lo usano il controllo delle PR e .githooks/pre-push, che lo esegue prima che i file lascino il computer.
import { execFileSync } from "node:child_process";

const MASSIMO = 5e6; // byte
const VIETATI = /\.(mov|mp4|m4v|avi|mkv|webm|3gp|mjpe?g|y4m|heic|heif|jpe?g|raw|dng|csv)$/i;
const RACCOLTA = /(^|\/)raccolta-[^/]*\.json$/i; // punti del corpo di persone vere (web/raccolta.js)
const IMMAGINI = /\.(png|gif|webp|avif|bmp|tiff?)$/i, ICONE = /^web\/icons\//;

const git = (args, input) => execFileSync("git", args, { encoding: "utf8", input, maxBuffer: 1e9 });
const oggetti = git(["-c", "core.quotepath=off", "rev-list", "--objects", ...process.argv.slice(2)]);
const problemi = [];
for (const riga of git(["cat-file", "--batch-check=%(objecttype) %(objectsize) %(rest)"], oggetti).split("\n")) {
  const [, tipo, peso, file] = riga.match(/^(\w+) (\d+) (.+)$/) ?? [];
  if (tipo !== "blob") continue;
  if (VIETATI.test(file) || RACCOLTA.test(file) || (IMMAGINI.test(file) && !ICONE.test(file))) problemi.push(`${file}: video, foto e registri restano sul computer`);
  else if (+peso > MASSIMO) problemi.push(`${file}: ${(peso / 1e6).toFixed(1)} MB, il massimo e' ${MASSIMO / 1e6}`);
}
if (problemi.length) {
  console.error(`Il repo e' pubblico, questi file non ci devono finire:\n  ${problemi.join("\n  ")}\nToglili dai commit, non basta cancellarli con uno nuovo.`);
  process.exit(1);
}
console.log("Nessun video, foto o file pesante.");
