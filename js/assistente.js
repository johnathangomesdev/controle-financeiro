// Assistente: interpreta frases em português ("gastei 10 com gasolina ontem no wise")
// sem IA nem servidor. Funções puras — o app passa contas, categorias e a data de hoje.

export const semAcentos = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const pad = (n) => String(n).padStart(2, "0");
const isoDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dataDe = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
const somaDias = (iso, n) => { const d = dataDe(iso); d.setDate(d.getDate() + n); return isoDe(d); };

// Palavras-chave → categoria (vêm antes das regras gerais do app).
const PALAVRAS = [
  [/gasolina|gasoleo|combustivel|abastec|uber|bolt|taxi|comboio|metro|autocarro|onibus|estacionamento|portagem|via verde|oficina|pneu|lavagem/, "Transporte"],
  [/cafe|almoco|jantar|lanche|restaurante|pizza|hamburg|burger|mcdonald|kfc|sushi|pastelaria|tasca|cerveja|bar\b|bebida|uber ?eats|glovo|bolt food/, "Refeições fora"],
  [/mercado|supermercado|mercadona|pingo|lidl|continente|aldi|auchan|minipreco|intermarche|padaria|pao\b|talho|fruta|compras de casa/, "Alimentação"],
  [/farmacia|medico|dentista|consulta|hospital|exame|remedio|medicamento|ginasio/, "Saúde"],
  [/renda|aluguel|arrendamento|condominio/, "Habitação"],
  [/luz|eletricidade|energia|edp|endesa|galp energia/, "Energia"],
  [/\bagua\b/, "Água"],
  [/internet|meo|nos\b|vodafone|telemovel|telefone/, "Internet"],
  [/cinema|teatro|concerto|show|parque|passeio|festa|viagem|hotel|airbnb|bilhete/, "Lazer"],
  [/netflix|spotify|disney|hbo|prime video|youtube|steam|playstation|xbox|chatgpt|gpt|icloud|google one|assinatura/, "Assinaturas & Jogos"],
  [/roupa|sapato|tenis|zara|primark|shein|temu|aliexpress|amazon|loja/, "Compras"],
  [/ikea|leroy|action|movel|casa\b|limpeza|detergente/, "Casa"],
  [/presente|prenda|aniversario|natal/, "Presentes"],
  [/seguro/, "Seguros"],
  [/imposto|irs|multa|taxa/, "Impostos & Taxas"],
  [/pix|brasil|envio|remessa/, "Brasil / Internacional"]
];
const PALAVRAS_RECEITA = [
  [/salario|ordenado|vencimento/, "Salário"],
  [/vale|refeicao|cartao refeicao/, "Vale-Refeição"],
  [/seguranca social|subsidio|abono|beneficio|reembolso irs/, "Benefícios"]
];

const RE_RECEITA = /\b(recebi|ganhei|entrou|entraram|entrada|receita|depositaram|caiu|pagaram-me|me pagaram|reembolso|salario|ordenado)\b/;
const RE_PREVISTO = /\b(vou pagar|tenho de pagar|tenho que pagar|a pagar|previsto|vai cair|vou receber|agendad)/;

// "23,40" "23.40" "1.234,56" "1,234.56" "1.500" → número
export function lerNumero(s) {
  s = s.replace(/\s/g, "");
  const ultPonto = s.lastIndexOf("."), ultVirg = s.lastIndexOf(",");
  if (ultPonto >= 0 && ultVirg >= 0) {
    const dec = ultPonto > ultVirg ? "." : ",";
    return parseFloat(s.replace(dec === "." ? /,/g : /\./g, "").replace(",", "."));
  }
  const sep = ultPonto >= 0 ? "." : ultVirg >= 0 ? "," : "";
  if (!sep) return parseFloat(s);
  const partes = s.split(sep);
  if (partes.length > 2 || partes[partes.length - 1].length === 3) return parseFloat(partes.join("")); // milhares
  return parseFloat(partes.join("."));
}

const RE_NUM = /(?:€\s*)?(\d+(?:[.,]\d+)*)\s*(?:€|eur\b|euros?\b)?/g;

// Data: hoje / ontem / anteontem / dia 28 / 28/11 / 28/11/2026 / segunda..domingo (a última).
const DIAS_SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
function extrairData(t, hoje) {
  let m;
  if (/\banteontem\b/.test(t)) return { data: somaDias(hoje, -2), re: /\banteontem\b/ };
  if (/\bontem\b/.test(t)) return { data: somaDias(hoje, -1), re: /\bontem\b/ };
  if (/\bamanha\b/.test(t)) return { data: somaDias(hoje, 1), re: /\bamanha\b/ };
  if ((m = t.match(/\b(?:dia\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const [y0] = hoje.split("-").map(Number);
    let y = m[3] ? Number(m[3].length === 2 ? "20" + m[3] : m[3]) : y0;
    const d = Number(m[1]), mo = Number(m[2]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      let iso = `${y}-${pad(mo)}-${pad(d)}`;
      if (!m[3] && iso > somaDias(hoje, 60)) iso = `${y - 1}-${pad(mo)}-${pad(d)}`;
      return { data: iso, re: new RegExp(m[0].replace(/\//g, "\\/")) };
    }
  }
  if ((m = t.match(/\bdia\s+(\d{1,2})\b/))) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) {
      const [y, mo, dd] = hoje.split("-").map(Number);
      // "dia 28" = este mês; se ainda não chegou e é longe, o mês passado
      let dt = new Date(y, mo - 1, d);
      if (d > dd + 3) dt = new Date(y, mo - 2, d);
      return { data: isoDe(dt), re: /\bdia\s+\d{1,2}\b/ };
    }
  }
  for (let k = 0; k < 7; k++) {
    const re = new RegExp(`\\b(na |no )?(ultima |ultimo |passad[oa] )?${DIAS_SEMANA[k]}(-feira)?( passad[oa])?\\b`);
    if (re.test(t)) {
      const hd = dataDe(hoje).getDay();
      let diff = (hd - k + 7) % 7 || 7;
      return { data: somaDias(hoje, -diff), re };
    }
  }
  return { data: hoje, re: /\bhoje\b/ };
}

// Conta mencionada ("no wise", "activo", "crypto", "cdc").
function extrairConta(t, contas) {
  const apelidos = (c) => {
    const n = semAcentos(c);
    const a = [n, n.replace(/\.com$/, ""), n.replace(/bank$/, "")];
    if (/crypto/.test(n)) a.push("cdc", "crypto");
    if (/activo/.test(n)) a.push("activo", "ativo");
    return [...new Set(a.filter((x) => x.length >= 3))];
  };
  for (const c of contas) {
    for (const ap of apelidos(c)) {
      const re = new RegExp(`\\b(?:no |na |pelo |pela |com o |com a |com |do |da |cartao |conta )*${ap.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
      if (re.test(t)) return { conta: c, re };
    }
  }
  return { conta: null, re: null };
}

function categoriaDe(desc, tipo, categorias, inferir) {
  const t = semAcentos(desc);
  // nome de categoria dito explicitamente ("lazer", "alimentação")
  const explicita = categorias.find((c) => c !== "Outros" && new RegExp(`\\b${semAcentos(c).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t));
  if (explicita) return explicita;
  for (const [re, cat] of tipo === "receita" ? PALAVRAS_RECEITA : PALAVRAS) if (re.test(t)) return cat;
  return inferir(desc, tipo);
}

const ENCHIMENTO = /\b(eu|gastei|gasto|paguei|pago|comprei|compra|foi|foram|deu|custou|recebi|ganhei|entrou|entraram|entrada|depositaram|caiu|me|pagaram|de|do|da|dos|das|com|no|na|nos|nas|em|um|uma|uns|umas|o|a|os|as|pra|para|pro|por|pelo|pela|euros?|eur|reais|hoje|ontem|anteontem|amanha|vou|tenho|que|pagar|receber|previsto|valor|ai|aí|ja|já|so|só|mais|e)\b/g;

const capitaliza = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Interpreta UM lançamento. Devolve null se não houver valor.
export function interpretarLancamento(frase, { contas = [], categorias = [], hoje, inferir, contaPadrao = "" }) {
  const original = frase.trim();
  let t = semAcentos(original);
  // "10 euros e 50" → 10,50
  t = t.replace(/(\d+)\s*euros?\s*e\s*(\d{1,2})\s*(?:centimos?|cent)?\b/, (_, a, b) => `${a},${b.padStart(2, "0")} euros`);
  const tipo = RE_RECEITA.test(t) ? "receita" : "despesa";
  const prev = RE_PREVISTO.test(t);

  const d = extrairData(t, hoje);
  let resto = t.replace(d.re, " ");
  const c = extrairConta(resto, contas);
  if (c.re) resto = resto.replace(c.re, " ");

  const nums = [...resto.matchAll(RE_NUM)];
  if (!nums.length) return null;
  const nm = nums[0];
  const valor = Math.round(lerNumero(nm[1]) * 100) / 100;
  if (!(valor > 0)) return null;
  resto = resto.replace(nm[0], " ");

  // Descrição: as palavras do original que sobram (mantém maiúsculas/acentos do utilizador).
  const sobra = new Set(resto.replace(ENCHIMENTO, " ").replace(/[^\p{L}\p{N}&/-]+/gu, " ").trim().split(/\s+/).filter(Boolean));
  const palavrasOrig = original.replace(/[€,.;:!?]/g, " ").split(/\s+/).filter((w) => sobra.has(semAcentos(w)));
  let descricao = capitaliza([...new Set(palavrasOrig)].join(" ").trim());

  const categoria = categoriaDe(descricao || t, tipo, categorias, inferir);
  if (!descricao) descricao = categoria;
  const data = d.data;
  return {
    tipo, valor, descricao, categoria,
    conta: c.conta ?? contaPadrao,
    contaDita: !!c.conta,
    data,
    status: prev || data > hoje ? "previsto" : "pago"
  };
}

// Uma mensagem pode ter vários lançamentos: "mercado 23,40 e café 2" / "uber 8, jantar 25".
export function interpretarMensagem(texto, ctx) {
  const norm = texto.replace(/(\d+)\s*euros?\s*e\s*(\d{1,2})\b/gi, "$1,$2 euros");
  const partes = norm.split(/\s*(?:;|\n|,\s+|\s\+\s|\s+e\s+(?=\D*\d))\s*/i).filter((p) => /\d/.test(p));
  const lista = (partes.length > 1 ? partes : [norm]).map((p) => interpretarLancamento(p, ctx)).filter(Boolean);
  // Data/conta/tipo ditos uma vez valem para os outros itens ("ontem: uber 8 e jantar 25 no wise")
  if (lista.length > 1) {
    const comData = lista.find((l) => l.data !== ctx.hoje);
    const comConta = lista.find((l) => l.contaDita);
    lista.forEach((l) => {
      if (comData && l.data === ctx.hoje) { l.data = comData.data; l.status = l.data > ctx.hoje ? "previsto" : l.status; }
      if (comConta && !l.contaDita) l.conta = comConta.conta;
    });
  }
  return lista;
}

// Perguntas: "quanto gastei este mês?", "quanto gastei em alimentação?", "saldo", "pendentes", "desfazer", "ajuda".
export function interpretarPergunta(texto, { categorias = [] }) {
  const t = semAcentos(texto.trim());
  if (/^(desfaz|desfazer|anula|anular|apaga(r)? (o )?ultimo|cancela(r)? (o )?ultimo)/.test(t)) return { intent: "desfazer" };
  if (/^(ajuda|help|o que (voce|tu) (sabe|faz)|como funciona|exemplos?)\b/.test(t)) return { intent: "ajuda" };
  const pergunta = /\?$/.test(t) || /^(quanto|qual|quais|quantos|mostra|mostre|ver|resumo|saldo|pendentes?|falta pagar|o que falta)/.test(t);
  if (!pergunta) return null;
  let periodo = "mes";
  if (/\bhoje\b/.test(t)) periodo = "hoje";
  else if (/\bontem\b/.test(t)) periodo = "ontem";
  else if (/\bsemana\b/.test(t)) periodo = "semana";
  else if (/mes passado|ultimo mes/.test(t)) periodo = "mesPassado";
  else if (/\bano\b/.test(t)) periodo = "ano";
  const categoria = categorias.find((c) => new RegExp(`\\b${semAcentos(c).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t))
    || (PALAVRAS.find(([re]) => re.test(t)) || [])[1] || null;
  if (/saldo|quanto (eu )?tenho/.test(t)) return { intent: "saldo" };
  if (/pendente|falta pagar|o que falta|a pagar|previsto/.test(t)) return { intent: "pendentes" };
  if (/recebi|ganhei|receita|entrou|entradas/.test(t)) return { intent: "receitas", periodo };
  if (/gast|despesa|paguei|sai(u|ram)|onde/.test(t) || categoria) return { intent: "gastos", periodo, categoria };
  if (/resumo|como (estou|esta|vai)/.test(t)) return { intent: "resumo" };
  return { intent: "naoSei" };
}
