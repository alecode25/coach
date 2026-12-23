// Esegue il modello della schiena fuori dal thread della pagina. Riceve pixel RGBA, risponde { conf, punti }.
import { ORT, MODELLO, LATO, leggi } from "./schiena.js";

const area = LATO * LATO;
const caricata = (async () => {
  const ort = await import(`${ORT}/ort.wasm.bundle.min.mjs`);
  ort.env.wasm.wasmPaths = { wasm: `${ORT}/ort-wasm-simd-threaded.wasm` };
  ort.env.wasm.numThreads = 1; // piu' thread richiedono intestazioni che la pagina non ha
  const sessione = await ort.InferenceSession.create(new URL(MODELLO, import.meta.url).href, { executionProviders: ["wasm"] });
  const esegui = async (dati) => {
    const uscite = await sessione.run({ [sessione.inputNames[0]]: new ort.Tensor("float32", dati, [1, 3, LATO, LATO]) });
    const u = uscite[sessione.outputNames[0]];
    return leggi(u.data, u.dims[2]);
  };
  await esegui(new Float32Array(3 * area)); // la prima volta e' lenta: meglio adesso
  return esegui;
})();
caricata.then(() => postMessage({ pronto: true }), (e) => postMessage({ errore: String(e?.message ?? e) }));

onmessage = async ({ data }) => {
  try {
    const rgba = new Uint8ClampedArray(data), dati = new Float32Array(3 * area);
    for (let i = 0; i < area; i++) {
      dati[i] = rgba[4 * i] / 255;
      dati[area + i] = rgba[4 * i + 1] / 255;
      dati[2 * area + i] = rgba[4 * i + 2] / 255;
    }
    postMessage(await (await caricata)(dati));
  } catch (e) {
    postMessage({ errore: String(e?.message ?? e) });
  }
};
