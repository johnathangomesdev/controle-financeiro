// Atualiza o número de versão em todos os ficheiros (e força o navegador a descarregar os novos).
// Uso: node bump.mjs 2.5.0
import fs from "node:fs";

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v || "")) {
  console.error("Uso: node bump.mjs X.Y.Z");
  process.exit(1);
}

const edit = (file, fn) => fs.writeFileSync(file, fn(fs.readFileSync(file, "utf8")));
const q = (s) => s.replace(/\?v=\d+\.\d+\.\d+/g, `?v=${v}`);

edit("index.html", q);
edit("js/app.js", q);
edit("js/version.js", (s) => s.replace(/"\d+\.\d+\.\d+"/, `"${v}"`));
edit("version.json", () => `{ "version": "${v}" }\n`);
console.log("Versão", v);
