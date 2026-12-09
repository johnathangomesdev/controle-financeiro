/* ============ Formatação ============ */

const eur = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
export const money = (v) => eur.format(Number(v) || 0);

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const pad = (n) => String(n).padStart(2, "0");

/* ============ Datas (sempre strings YYYY-MM-DD, sem fuso horário) ============ */

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const monthLabel = (ym, short = false) => {
  const [y, m] = ym.split("-").map(Number);
  const nome = MESES[m - 1];
  return short ? `${nome.slice(0, 3)} ${String(y).slice(2)}` : `${nome} ${y}`;
};

export const shiftMonth = (ym, n) => {
  const [y, m] = ym.split("-").map(Number);
  const t = new Date(y, m - 1 + n, 1);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
};

export const addMonths = (iso, n) => {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(y, m - 1 + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(Math.min(d, last))}`;
};

/* Mês financeiro (ciclo): com início no dia 25, "2026-12" vai de 25/11 a 24/12.
   Assim o salário recebido no fim de novembro conta para dezembro. */
export const cycleOf = (iso, start) => {
  const ym = iso.slice(0, 7);
  return start > 1 && Number(iso.slice(8, 10)) >= start ? shiftMonth(ym, 1) : ym;
};

export const cycleRange = (ym, start) =>
  start > 1 ? `${pad(start)}/${shiftMonth(ym, -1).slice(5)} – ${pad(start - 1)}/${ym.slice(5)}` : "";

export const fmtDate = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

/* ============ Textos com acentos corrompidos (UTF-8 lido como Windows-1252) ============ */

const CP1252 = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f
};

export function fixMojibake(s) {
  if (!s || !/[ÃÂâ]/.test(s)) return s;
  try {
    const bytes = Uint8Array.from([...s].map((ch) => {
      const c = ch.codePointAt(0);
      if (c < 256) return c;
      if (CP1252[c] !== undefined) return CP1252[c];
      throw new Error("not mojibake");
    }));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return s;
  }
}

/* ============ Categorias ============ */

export const CATEGORIAS = [
  "Salário", "Benefícios", "Vale-Refeição", "Outras receitas",
  "Habitação", "Alimentação", "Refeições fora", "Utilidades", "Transporte", "Seguros", "Saúde",
  "Casa", "Eletrodomésticos", "Presentes", "Compras", "Compras parceladas", "Assinaturas & Jogos",
  "Brasil / Internacional", "Serviços & Documentos", "Impostos & Taxas", "Lazer", "Poupança", "Outros"
];

const REGRAS = [
  [/sal[aá]rio|transfer[eê]ncia wise/i, "Salário"],
  [/refei[cç][aã]o$|^refei|vale/i, "Vale-Refeição"],
  [/seguro sa[uú]de/i, "Saúde"],
  [/seguro|logo/i, "Seguros"],
  [/klarna/i, "Compras parceladas"],
  [/mercado|supermercado|pingo|mercadona|lidl|continente|auchan|eleclerc|alimenta/i, "Alimentação"],
  [/caf[eé]|almo[cç]o|sushi|restaurante|jantar/i, "Refeições fora"],
  [/renda|arrendamento/i, "Habitação"],
  [/gas[oó]leo|gasolina|combust|uber|lava carro|portagem/i, "Transporte"],
  [/energia|internet|meo|[aá]gua|eletric|luz/i, "Utilidades"],
  [/farm[aá]cia|urg[eê]ncia|sa[uú]de|m[eé]dico/i, "Saúde"],
  [/brinquedo|presente/i, "Presentes"],
  [/cecotec|air ?fryer|aquecedor/i, "Eletrodomésticos"],
  [/action|chines|worten|casa|ikea/i, "Casa"],
  [/aliexpress|temu|shein|shen|amazon/i, "Compras"],
  [/steam|gpt|google drive|foris|netflix|spotify/i, "Assinaturas & Jogos"],
  [/pix|brasil/i, "Brasil / Internacional"],
  [/advogado|aima|postagem|correios/i, "Serviços & Documentos"],
  [/parque|passeio|festa|cinema/i, "Lazer"],
  [/irs|imposto/i, "Impostos & Taxas"]
];

export function inferCategoria(descricao, tipo) {
  if (tipo === "receita") {
    if (/sal[aá]rio|transfer[eê]ncia wise/i.test(descricao)) return "Salário";
    if (/refei|vale/i.test(descricao)) return "Vale-Refeição";
    if (/seguran[cç]a social|subs[ií]dio|presta[cç][aã]o/i.test(descricao)) return "Benefícios";
    return "Outras receitas";
  }
  if (tipo === "transferencia") return "Transferência";
  if (/seguran[cç]a social/i.test(descricao)) return "Impostos & Taxas";
  for (const [re, cat] of REGRAS) if (re.test(descricao)) return cat;
  return "Outros";
}

/* ============ Modelo ============ */

const PREVISTO_RE = /\s*\(previsto\)\s*/i;

export function normalize(id, x) {
  const tipo = ["receita", "despesa", "transferencia"].includes(x.tipo) ? x.tipo : "despesa";
  const rawDesc = String(x.descricao ?? "Outros");
  let descricao = fixMojibake(rawDesc);
  let status = x.status;
  if (status !== "pago" && status !== "previsto") {
    status = PREVISTO_RE.test(descricao) ? "previsto" : "pago";
  }
  descricao = descricao.replace(PREVISTO_RE, " ").trim() || "Outros";
  return {
    id,
    data: /^\d{4}-\d{2}-\d{2}$/.test(x.data) ? x.data : todayISO(),
    tipo,
    descricao,
    valor: Math.abs(Number(x.valor) || 0),
    categoria: x.categoria ? fixMojibake(x.categoria) : inferCategoria(descricao, tipo),
    conta: x.conta || "",
    contaDestino: x.contaDestino || "",
    status,
    createdAt: Number(x.createdAt) || 0,
    parcela: Number(x.parcela) || 0,
    parcelas: Number(x.parcelas) || 0,
    grupo: x.grupo || "",
    valorTotal: Number(x.valorTotal) || 0,
    fixo: x.fixo === true,
    fixoIdx: Number(x.fixoIdx) || 0,
    fixoInicio: x.fixoInicio || "",
    fixoAte: x.fixoAte || "",
    fixoFim: x.fixoFim === true,
    precisaCorrecao: descricao !== rawDesc // texto corrompido ou "(previsto)" na descrição
  };
}

// Descrição para mostrar, com "(2/3)" nas compras parceladas.
export const titulo = (i) => (i.parcelas ? `${i.descricao} (${i.parcela}/${i.parcelas})` : i.descricao);

// Divide um total em n parcelas em cêntimos exatos (o resto vai para a 1.ª parcela).
export function splitParcelas(total, n) {
  const c = Math.round(total * 100);
  const base = Math.floor(c / n);
  return Array.from({ length: n }, (_, k) => (base + (k === 0 ? c - base * n : 0)) / 100);
}

export const sign =(i) => (i.tipo === "receita" ? i.valor : i.tipo === "despesa" ? -i.valor : 0);

export const sumBy = (items, tipo, status) =>
  items.filter((i) => i.tipo === tipo && (!status || i.status === status)).reduce((a, i) => a + i.valor, 0);

export function accountBalances(items, ate) {
  const saldos = new Map();
  const add = (c, v) => saldos.set(c || "Sem conta", (saldos.get(c || "Sem conta") || 0) + v);
  for (const i of items) {
    if (i.status !== "pago" || i.data > ate) continue;
    if (i.tipo === "receita") add(i.conta, i.valor);
    else if (i.tipo === "despesa") add(i.conta, -i.valor);
    else { add(i.conta, -i.valor); add(i.contaDestino, i.valor); }
  }
  return saldos;
}

export function findDuplicates(items) {
  const groups = new Map();
  for (const i of items) {
    const k = `${i.data}|${i.tipo}|${i.descricao.toLowerCase().replace(/\s+/g, " ")}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sus = g.filter((a) => g.some((b) => b !== a && Math.abs(a.valor - b.valor) <= 0.05));
    if (sus.length > 1) out.push(sus.sort((a, b) => a.createdAt - b.createdAt));
  }
  return out.sort((a, b) => b[0].data.localeCompare(a[0].data));
}

/* ============ Download ============ */

export function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function toCSV(items) {
  const head = ["data", "tipo", "descricao", "categoria", "conta", "conta_destino", "status", "valor"];
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = items.map((i) =>
    [i.data, i.tipo, titulo(i), i.categoria, i.conta, i.contaDestino, i.status, i.valor.toFixed(2).replace(".", ",")].map(q).join(";"));
  return "﻿" + [head.join(";"), ...rows].join("\r\n");
}
