#!/usr/bin/env node
// Run the unschmuckify checkers from unschmuckify.wasm with Node and nothing else (no npm packages):
//
//   node run.mjs check-doc FILE            node run.mjs check --strict FILE        node run.mjs check -
//
// The checker names are check, check-doc, check-page, check-code, check-design and check-generated (a skill's
// .wasm carries only its own); the arguments, output and exit status are those of the native binary. The module
// is unschmuckify.wasm.gz next to this file (gunzipped here), else unschmuckify.wasm, else the cargo target
// directory; UNSCHMUCKIFY_WASM overrides all three. It reads files, directories, standard input and the
// environment through the imports below.
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [
  process.env.UNSCHMUCKIFY_WASM,
  path.join(here, "unschmuckify.wasm.gz"),
  path.join(here, "unschmuckify.wasm"),
  path.join(here, "..", "..", "..", "target", "wasm32-unknown-unknown", "release-wasm", "unschmuckify.wasm"),
].filter(Boolean);
const wasmPath = candidates.find((p) => fs.existsSync(p));
if (!wasmPath) {
  process.stdout.write(`run.mjs: unschmuckify.wasm not found (looked in ${candidates.join(", ")})\n`);
  process.exit(2);
}

const enc = new TextEncoder();
const dec = new TextDecoder();
let ex;
const mem = () => new Uint8Array(ex.memory.buffer);
const str = (p, l) => dec.decode(mem().subarray(p, p + l));
function put(bytes) {
  const p = ex.us_alloc(bytes.length);
  mem().set(bytes, p);
  return (BigInt(p) << 32n) | BigInt(bytes.length);
}
function errCode(e) {
  return { ENOENT: -1n, ENOTDIR: -1n, EISDIR: -2n, EACCES: -3n, EPERM: -3n }[e.code] ?? -4n;
}
function isDir(full) {
  try { return fs.statSync(full).isDirectory(); } catch { return false; }
}

const env = {
  host_read(p, l) {
    try { return put(fs.readFileSync(str(p, l))); } catch (e) { return errCode(e); }
  },
  host_stat(p, l) {
    try { return fs.statSync(str(p, l)).isDirectory() ? 2 : 1; } catch { return 0; }
  },
  host_list(p, l) {
    const dir = str(p, l);
    let lines = [];
    try {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isSymbolicLink() && isDir(full)) continue; // os.walk lists it but does not enter it
        lines.push((e.isDirectory() ? "d\t" : "f\t") + e.name);
      }
    } catch { lines = []; }
    return put(enc.encode(lines.join("\n")));
  },
  host_cwd() { return put(enc.encode(process.cwd())); },
  host_stdin() {
    try { return put(fs.readFileSync(0)); } catch { return put(new Uint8Array(0)); }
  },
  host_env(p, l) {
    const v = process.env[str(p, l)];
    return v === undefined ? -1n : put(enc.encode(v));
  },
};

const raw = fs.readFileSync(wasmPath);
const bytes = wasmPath.endsWith(".gz") ? gunzipSync(raw) : raw;
const { instance } = await WebAssembly.instantiate(bytes, { env });
ex = instance.exports;
const [checker, ...args] = process.argv.slice(2);
const req = enc.encode(JSON.stringify({ checker: checker ?? "", args }));
const p = ex.us_alloc(req.length);
mem().set(req, p);
const r = ex.us_run(p, req.length);
const rp = Number(r >> 32n);
const rl = Number(r & 0xffffffffn);
const res = JSON.parse(str(rp, rl));
ex.us_free(rp, rl);
process.exitCode = res.exit;
// a reader that stops early (| head) closes the pipe; that is not an error of the check
process.stdout.on("error", (e) => { if (e.code !== "EPIPE") throw e; });
process.stdout.write(res.stdout);
