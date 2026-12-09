import {
  db, auth, COL, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, writeBatch,
  onAuthStateChanged, entrar, criarConta, recuperarSenha, entrarComGoogle, sair, temSenha, definirSenha
} from "./firebase.js?v=2.17.3";
import * as U from "./utils.js?v=2.17.3";
import { APP_VERSION } from "./version.js?v=2.17.3";
import { catIcon, catInfo, CAT_INFO, RECEITAS } from "./categorias.js?v=2.17.3";
import { interpretarMensagem, interpretarPergunta } from "./assistente.js?v=2.17.3";

/* ================= ESTADO ================= */

const VIEWS = ["dashboard", "mov", "projecao", "ajustes"];
const today = U.todayISO();

// Dia em que começa o mês financeiro (dia do salário). 1 = mês de calendário normal.
const START_KEY = "cf.inicioMes";
const getStart = () => {
  const n = parseInt(localStorage.getItem(START_KEY) ?? "25", 10);
  return n >= 1 && n <= 28 ? n : 25;
};
const cyc = (iso) => U.cycleOf(iso, getStart());

// Abrir o app direto no assistente: por omissão ligado no telemóvel, desligado no computador.
const ABRIR_ASSIST_KEY = "cf.abrirAssistente";
const abrirNoAssistente = () => {
  if (location.hash === "#assistente") return true;
  const v = localStorage.getItem(ABRIR_ASSIST_KEY);
  return v === null ? matchMedia("(max-width: 820px)").matches : v === "1";
};
let assistenteAberto0 = false;

// Valor em horas de trabalho: receita do mês financeiro ÷ horas trabalhadas por mês.
const HORAS_KEY = "cf.horasMes";
const MOSTRAR_HORAS_KEY = "cf.mostrarHoras";
const getHoras = () => {
  const n = parseFloat(localStorage.getItem(HORAS_KEY));
  return n > 0 && n <= 744 ? n : 0;
};
const mostrarHoras = () => getHoras() > 0 && localStorage.getItem(MOSTRAR_HORAS_KEY) !== "0";
const taxaCache = new Map(); // limpo a cada render
const receitaDoCiclo = (ym) => U.sumBy(state.items.filter((i) => i.ciclo === ym), "receita");
// Receita por hora no mês ym; se esse mês não tem receitas, usa o último mês anterior que tenha.
function taxaHora(ym) {
  if (taxaCache.has(ym)) return taxaCache.get(ym);
  const h = getHoras();
  let base = ym, r = h ? receitaDoCiclo(ym) : 0;
  if (h && !r) {
    base = [...new Set(state.items.filter((i) => i.tipo === "receita" && i.ciclo < ym).map((i) => i.ciclo))].sort().pop();
    r = base ? receitaDoCiclo(base) : 0;
  }
  const t = { taxa: r && h ? r / h : 0, receita: r, base };
  taxaCache.set(ym, t);
  return t;
}
const fmtHM = (min) => {
  if (min < 60) return `${min} min`;
  const hh = Math.floor(min / 60), mm = min % 60;
  return !mm ? `${hh} h` : `${hh}h${String(mm).padStart(2, "0")}`;
};
// Acima de 8 h passa a dias de trabalho (8 h = 1 d): 16 h → "2d", 20 h → "2d 4h".
const fmtHoras = (h) => {
  const min = Math.round(h * 60);
  if (min <= 480) return fmtHM(min);
  const d = Math.floor(min / 480), r = min % 480;
  return r ? `${d}d ${fmtHM(r)}` : `${d}d`;
};
// Etiqueta "2h15" para pôr ao lado de um gasto (vazia se a opção estiver desligada).
function emHoras(valor, ym) {
  if (!mostrarHoras()) return "";
  const { taxa } = taxaHora(ym);
  if (!taxa) return "";
  return `<span class="hrs" title="Horas de trabalho · 1 h = ${U.money(taxa)}">${fmtHoras(valor / taxa)}</span>`;
}
const recalcCiclos = () => state.items.forEach((i) => (i.ciclo = cyc(i.data)));

const state = {
  items: [],
  loaded: false,
  view: VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard",
  month: cyc(today),
  sort: { key: "data", asc: false },
  f: { periodo: "mes", q: "", tipo: "", categoria: "", conta: "", status: "" },
  editing: null
};

// Ícones simples, só em branco, dos botões de editar e apagar.
const svgBranco = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICO_EDIT = svgBranco('<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>');
const ICO_DEL = svgBranco('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>');

const charts = {};
const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");

const CONTAS_KEY = "cf.contas";
const getContas = () => {
  try {
    const c = JSON.parse(localStorage.getItem(CONTAS_KEY));
    if (Array.isArray(c) && c.length) return c;
  } catch {}
  return ["Wise", "ActivoBank", "Crypto.com"];
};
// Planejamento: orçamento mensal por categoria ({categoria: valor}), vale para cada mês financeiro.
const ORC_KEY = "cf.orcamentos";
const getOrc = () => {
  try {
    const o = JSON.parse(localStorage.getItem(ORC_KEY));
    if (o && typeof o === "object" && !Array.isArray(o)) return o;
  } catch {}
  return {};
};
const setOrc = (o) => localStorage.setItem(ORC_KEY, JSON.stringify(o));

// Reserva: dinheiro guardado fora do orçamento. Dá a folga em meses pela média de despesas dos últimos 3 meses fechados.
const RESERVA_KEY = "cf.reserva";
const getReserva = () => Math.max(0, parseFloat(localStorage.getItem(RESERVA_KEY)) || 0);
function mediaMensal() {
  const desp = state.items.filter((i) => i.tipo === "despesa" && i.status === "pago" && i.categoria !== "Poupança" && i.ciclo < cyc(today));
  const meses = [...new Set(desp.map((i) => i.ciclo))].sort().slice(-3);
  return meses.length ? U.sumBy(desp.filter((i) => meses.includes(i.ciclo)), "valor") / meses.length : 0;
}
function reservaHtml() {
  const r = getReserva(), media = mediaMensal();
  let msg;
  if (!r) msg = "Indique quanto tem guardado para ver quanto tempo dura sem entrar dinheiro.";
  else if (!media) msg = "Ainda não há meses fechados com despesas pagas para calcular a média.";
  else {
    const m = r / media, meses = Math.floor(m), dias = Math.round((m - meses) * 30);
    msg = `Sem nenhuma receita, aguenta <b>${meses ? `${meses} ${meses === 1 ? "mês" : "meses"}` : ""}${meses && dias ? " e " : ""}${dias || !meses ? `${dias} dias` : ""}</b> (${m.toFixed(1).replace(".", ",")} meses).`;
  }
  return `<section class="card">
    <div class="card-head"><h3>Reserva de segurança</h3><button class="ghost" id="editReserva">${r ? "Alterar" : "Definir valor"}</button></div>
    <div class="reserva"><strong>${U.money(r)}</strong><span class="muted">guardado fora do orçamento</span></div>
    <p class="hint">${msg}</p>
    ${r && media ? `<small class="muted">Média de gastos: ${U.money(media)} por mês (últimos 3 meses fechados, sem Poupança).</small>` : ""}
  </section>`;
}

// Regra 70-20-10 sobre a receita do mês: 70% essenciais, 20% poupança, 10% lazer e extras (percentagens editáveis).
const REGRA_KEY = "cf.regra";
const GRUPOS = [
  { k: "ess", nome: "Essenciais", cor: "#60a5fa" },
  { k: "poup", nome: "Poupança", cor: "#34d399", meta: true },
  { k: "des", nome: "Lazer e extras", cor: "#f472b6" }
];
const PCT_PADRAO = { ess: 70, poup: 20, des: 10 };
const getRegra = () => {
  try {
    const r = JSON.parse(localStorage.getItem(REGRA_KEY));
    if (r && r.pct) return { pct: { ...PCT_PADRAO, ...r.pct }, mapa: r.mapa || {} };
  } catch {}
  return { pct: { ...PCT_PADRAO }, mapa: {} };
};
const ESSENCIAIS = new Set(["Habitação", "Alimentação", "Utilidades", "Energia", "Água", "Internet", "Transporte", "Seguros", "Saúde", "Serviços & Documentos", "Impostos & Taxas"]);
const grupoPadrao = (c) => (ESSENCIAIS.has(c) ? "ess" : c === "Poupança" ? "poup" : "des");
const grupoDe = (c, mapa) => mapa[c] || grupoPadrao(c);
const allContas = () => [...new Set([...getContas(), ...state.items.flatMap((i) => [i.conta, i.contaDestino]).filter(Boolean)])];
const allCategorias = () => [...new Set([...U.CATEGORIAS, ...state.items.map((i) => i.categoria)])].filter((c) => c !== "Transferência").sort((a, b) => a.localeCompare(b, "pt"));

/* ================= DADOS ================= */

/* ---------- Login ---------- */

let pararDados = null;
const loginEl = $("#login");

const loginForm = $("#loginForm");
let modoCriar = false;

function mostrarLogin(msg = "", ok = false) {
  loginEl.hidden = false;
  const m = $("#loginMsg");
  m.textContent = msg;
  m.hidden = !msg;
  m.classList.toggle("ok", ok);
}

function setModo(criar) {
  modoCriar = criar;
  loginForm.senha2.hidden = !criar;
  loginForm.senha.autocomplete = criar ? "new-password" : "current-password";
  $("#btnLogin").textContent = criar ? "Criar conta" : "Entrar";
  $("#lnkModo").textContent = criar ? "Já tenho conta" : "Criar conta";
  $("#loginSub").textContent = criar ? "Crie a sua conta com email e palavra-passe (mínimo 6 caracteres)." : "Entre com o seu email e palavra-passe.";
  mostrarLogin("");
}
$("#lnkModo").onclick = () => setModo(!modoCriar);

const ERROS_AUTH = {
  "auth/invalid-email": "Email inválido.",
  "auth/missing-password": "Indique a palavra-passe.",
  "auth/invalid-credential": "Email ou palavra-passe incorretos.",
  "auth/wrong-password": "Email ou palavra-passe incorretos.",
  "auth/user-not-found": "Email ou palavra-passe incorretos.",
  "auth/user-disabled": "Esta conta foi desativada.",
  "auth/too-many-requests": "Muitas tentativas. Espere uns minutos e tente de novo.",
  "auth/email-already-in-use": "Já existe uma conta com este email. Use “Entrar” ou “Esqueci a palavra-passe”.",
  "auth/weak-password": "Palavra-passe fraca: use pelo menos 6 caracteres.",
  "auth/operation-not-allowed": "O login por email/palavra-passe não está ativado no Firebase.",
  "auth/network-request-failed": "Sem ligação à internet.",
  "auth/credential-already-in-use": "Já existe outra conta com este email e palavra-passe.",
  "auth/provider-already-linked": "Esta conta já tem palavra-passe.",
  "auth/requires-recent-login": "Por segurança, termine a sessão e entre de novo antes de continuar."
};
const erroAuth = (err) => ERROS_AUTH[err.code] || `Não foi possível continuar: ${err.message}`;

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = loginForm.email.value;
  const senha = loginForm.senha.value;
  if (modoCriar && senha !== loginForm.senha2.value) return mostrarLogin("As palavras-passe não coincidem.");
  const b = $("#btnLogin");
  b.disabled = true;
  try {
    if (modoCriar) await criarConta(email, senha);
    else await entrar(email, senha);
    loginForm.senha.value = loginForm.senha2.value = "";
  } catch (err) {
    mostrarLogin(erroAuth(err));
  } finally {
    b.disabled = false;
  }
});

// App instalado no ecrã principal do iPhone/iPad: a Apple não deixa o popup do Google devolver o login.
const iosInstalado = () => navigator.standalone === true ||
  (/iPhone|iPad|iPod/.test(navigator.userAgent) && matchMedia("(display-mode: standalone)").matches);
const MSG_IOS = "No app instalado no iPhone, a Apple não deixa abrir o login do Google. Entre com o seu email e palavra-passe. " +
  "Se ainda não tem palavra-passe, entre com o Google no Safari ou no computador e defina-a em Ajustes → Conta.";

$("#btnGoogle").onclick = async () => {
  const b = $("#btnGoogle");
  if (iosInstalado()) return mostrarLogin(MSG_IOS);
  b.disabled = true;
  try {
    await entrarComGoogle();
  } catch (err) {
    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") return;
    if (err.code === "auth/popup-blocked") return mostrarLogin("O navegador bloqueou a janela do Google. Permita popups para este site e tente de novo.");
    if (err.code === "auth/account-exists-with-different-credential") return mostrarLogin("Este email já tem conta com palavra-passe. Entre com email e palavra-passe.");
    mostrarLogin(erroAuth(err));
  } finally {
    b.disabled = false;
  }
};

$("#lnkReset").onclick = async () => {
  const email = loginForm.email.value.trim();
  if (!email) return mostrarLogin("Escreva o seu email no campo acima e carregue de novo em “Esqueci a palavra-passe”.");
  try {
    await recuperarSenha(email);
    mostrarLogin(`Se existir uma conta para ${email}, enviámos um email para redefinir a palavra-passe (veja também o spam).`, true);
  } catch (err) {
    mostrarLogin(erroAuth(err));
  }
};

async function terminarSessao() {
  await sair();
  toast("Sessão terminada");
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-sair]")) terminarSessao(); });

onAuthStateChanged(auth, (user) => {
  if (pararDados) { pararDados(); pararDados = null; }
  state.items = [];
  state.loaded = false;
  document.querySelectorAll("[data-user]").forEach((el) => (el.textContent = user ? user.email : ""));
  if (!user) return setModo(false);
  loginEl.hidden = true;
  // Ao abrir o app (uma vez por arranque), vai direto para o assistente se essa opção estiver ligada.
  if (!assistenteAberto0 && abrirNoAssistente()) { assistenteAberto0 = true; setTimeout(openAssist, 0); }
  render();
  pararDados = onSnapshot(
    collection(db, COL),
    (snap) => {
      state.items = snap.docs.map((d) => U.normalize(d.id, d.data()));
      recalcCiclos();
      state.loaded = true;
      render();
      estenderFixos();
    },
    (err) => {
      if (err.code === "permission-denied") {
        const msg = `A conta ${user.email} não tem acesso a estes dados. Entre com a conta autorizada.`;
        return sair().then(() => mostrarLogin(msg));
      }
      view.innerHTML = `<div class="card error"><h3>Não foi possível ligar ao Firebase</h3><p>${U.esc(err.message)}</p></div>`;
    }
  );
});

const ref = (id) => doc(db, COL, id);

// Mantém cada fixo mensal lançado até 12 meses à frente, criando os meses que faltam.
// IDs determinísticos (grupo_índice) evitam duplicados se dois aparelhos o fizerem ao mesmo tempo.
let estendendo = false;
async function estenderFixos() {
  if (estendendo) return;
  estendendo = true;
  try {
    const limite = U.shiftMonth(cyc(today), 11);
    const ultimos = new Map();
    for (const i of state.items) {
      if (!i.fixo || !i.grupo) continue;
      const u = ultimos.get(i.grupo);
      if (!u || i.fixoIdx > u.fixoIdx) ultimos.set(i.grupo, i);
    }
    const b = writeBatch(db);
    let n = 0;
    for (const u of ultimos.values()) {
      if (u.fixoFim) continue;
      const inicio = u.fixoInicio || u.data;
      for (let k = u.fixoIdx + 1; n < 400; k++) {
        const data = U.addMonths(inicio, k);
        if ((u.fixoAte && data.slice(0, 7) > u.fixoAte) || cyc(data) > limite) break;
        b.set(ref(`${u.grupo}_${k}`), {
          tipo: u.tipo, descricao: u.descricao, valor: u.valor, categoria: u.categoria,
          conta: u.conta, contaDestino: "", status: "previsto", data,
          fixo: true, grupo: u.grupo, fixoIdx: k, fixoInicio: inicio, fixoAte: u.fixoAte,
          createdAt: Date.now() + k
        });
        n++;
      }
    }
    if (n) await b.commit();
  } catch (err) {
    console.warn("Não foi possível estender fixos:", err);
  } finally {
    estendendo = false;
  }
}

async function marcarPago(id) {
  const it = state.items.find((i) => i.id === id);
  if (!it) return;
  await updateDoc(ref(id), { status: "pago", descricao: it.descricao, categoria: it.categoria });
  toast(`“${it.descricao}” marcado como pago`);
}

async function apagar(id) {
  const it = state.items.find((i) => i.id === id);
  if (!it || !confirm(`Apagar “${U.titulo(it)}” (${U.money(it.valor)} em ${U.fmtDate(it.data)})?`)) return;
  if (it.fixo && it.grupo) {
    const seguintes = state.items.filter((i) => i.grupo === it.grupo && i.fixoIdx > it.fixoIdx);
    const anterior = state.items.filter((i) => i.grupo === it.grupo && i.fixoIdx < it.fixoIdx).sort((a, b) => b.fixoIdx - a.fixoIdx)[0];
    // Apagar o último mês lançado equivale a terminar o fixo (senão o app voltaria a criá-lo).
    const parar = !seguintes.length || confirm(
      `“${it.descricao}” é um lançamento fixo mensal.\n\nOK = terminar o fixo: apagar este mês e os ${seguintes.length} seguinte(s).\nCancelar = apagar só este mês.`);
    const b = writeBatch(db);
    b.delete(ref(it.id));
    if (parar) {
      seguintes.forEach((i) => b.delete(ref(i.id)));
      if (anterior) b.update(ref(anterior.id), { fixoFim: true });
    }
    await b.commit();
    return toast(parar ? "Fixo terminado" : "Mês apagado");
  }
  const seguintes = it.grupo ? state.items.filter((i) => i.grupo === it.grupo && i.parcela > it.parcela) : [];
  if (seguintes.length && confirm(`Apagar também as ${seguintes.length} parcela(s) seguinte(s) desta compra?`)) {
    const b = writeBatch(db);
    [it, ...seguintes].forEach((i) => b.delete(ref(i.id)));
    await b.commit();
    return toast(`${seguintes.length + 1} parcelas apagadas`);
  }
  await deleteDoc(ref(id));
  toast("Movimentação apagada");
}

/* ================= RENDER ================= */

function render() {
  document.querySelectorAll("[data-view]").forEach((a) => a.classList.toggle("active", a.dataset.view === state.view));
  const showMonth = state.view === "dashboard" || (state.view === "mov" && state.f.periodo === "mes");
  $("#monthNav").hidden = !showMonth;
  $("#monthLabel").textContent = U.monthLabel(state.month);
  $("#monthRange").textContent = U.cycleRange(state.month, getStart());
  $("#pageTitle").textContent = { dashboard: "Resumo", mov: "Movimentações", projecao: "Projeção", ajustes: "Ajustes" }[state.view];

  if (!state.loaded) {
    view.innerHTML = `<div class="loading">A carregar…</div>`;
    return;
  }
  taxaCache.clear();
  Object.values(charts).forEach((c) => c.destroy());
  for (const k in charts) delete charts[k];

  ({ dashboard: renderDashboard, mov: renderMov, projecao: renderProjecao, ajustes: renderAjustes })[state.view]();
}

/* ---------- Dashboard ---------- */

function renderDashboard() {
  const ym = state.month;
  const its = state.items.filter((i) => i.ciclo === ym);
  const rec = U.sumBy(its, "receita"), recPrev = U.sumBy(its, "receita", "previsto");
  const desp = U.sumBy(its, "despesa"), despPrev = U.sumBy(its, "despesa", "previsto");
  const resultado = rec - desp;
  const acumulado = state.items.filter((i) => i.ciclo <= ym).reduce((a, i) => a + U.sign(i), 0);
  const real = state.items.filter((i) => i.status === "pago" && i.data <= today).reduce((a, i) => a + U.sign(i), 0);

  const pendentes = state.items
    .filter((i) => i.status === "previsto" && (i.ciclo === ym || i.data < today))
    .sort((a, b) => a.data.localeCompare(b.data));

  const porCat = new Map();
  its.filter((i) => i.tipo === "despesa").forEach((i) => porCat.set(i.categoria, (porCat.get(i.categoria) || 0) + i.valor));
  const cats = [...porCat.entries()].sort((a, b) => b[1] - a[1]);

  const saldos = [...U.accountBalances(state.items, today).entries()].sort((a, b) => (a[0] === "Sem conta") - (b[0] === "Sem conta") || b[1] - a[1]);
  const maiores = its.filter((i) => i.tipo === "despesa").sort((a, b) => b.valor - a.valor).slice(0, 5);

  view.innerHTML = `
    <section class="kpis">
      ${kpi("Receitas", rec, "pos", (recPrev ? `${U.money(recPrev)} ainda previsto` : "tudo recebido") +
        (mostrarHoras() && taxaHora(ym).taxa ? `<span class="hrs" title="Receita por hora de trabalho">1 h =${U.money(taxaHora(ym).taxa)}</span>` : ""))}
      ${kpi("Despesas", desp, "neg", (despPrev ? `${U.money(despPrev)} ainda a pagar` : "tudo pago") + emHoras(desp, ym))}
      ${kpi("Resultado do mês", resultado, resultado >= 0 ? "pos" : "neg", (resultado >= 0 ? "folga do mês" : "mês no vermelho") + emHoras(Math.abs(resultado), ym))}
      ${kpi("Saldo acumulado", acumulado, acumulado >= 0 ? "" : "neg", `no fim de ${U.monthLabel(ym)} · real hoje ${U.money(real)}`, "t-blue")}
    </section>
    ${orcamentosHtml(porCat, rec)}
    ${reservaHtml()}

    <section class="grid-2">
      <div class="card">
        <div class="card-head"><h3>Despesas por categoria</h3><span class="muted">${U.money(desp)}</span></div>
        ${cats.length ? `
          <div class="cat-wrap">
            <div class="chart-sm"><canvas id="cCat"></canvas></div>
            <ul class="legend">${cats.map(([c, v], k) => `
              <li><i class="cat-ic" style="--c:${corCat(c, k)}">${catIcon(c)}</i><span class="grow">${U.esc(c)}</span>
              ${emHoras(v, ym)}<b>${U.money(v)}</b><span class="muted pct">${Math.round((v / desp) * 100)}%</span></li>`).join("")}
            </ul>
          </div>` : empty("Sem despesas neste mês.")}
      </div>

      <div class="card">
        <div class="card-head"><h3>Pendentes</h3><span class="muted">${pendentes.length} item(ns)</span></div>
        ${pendentes.length ? `<ul class="list">${pendentes.map((i) => `
          <li class="${i.data < today ? "late" : ""}">
            <div class="grow"><div>${U.esc(U.titulo(i))}</div>
              <small class="muted">${U.fmtDate(i.data)} · ${U.esc(i.categoria)}${i.data < today ? " · <b class='neg'>atrasado</b>" : ""}</small></div>
            <div class="val"><b class="${i.tipo === "receita" ? "pos" : "neg"}">${i.tipo === "receita" ? "+" : "−"}${U.money(i.valor)}</b>${i.tipo === "despesa" ? emHoras(i.valor, i.ciclo) : ""}</div>
            <button class="icon ok" data-act="pago" data-id="${i.id}" title="Marcar como ${i.tipo === "receita" ? "recebido" : "pago"}">✓</button>
          </li>`).join("")}</ul>` : empty("Nada pendente. 🎉")}
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h3>Últimos 12 meses</h3><span class="muted">receitas × despesas e saldo acumulado</span></div>
      <div class="chart-lg"><canvas id="cMeses"></canvas></div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-head"><h3>Saldos por conta</h3><span class="muted">movimentos pagos até hoje</span></div>
        <ul class="list">${saldos.map(([c, v]) => `
          <li><span class="grow">${U.esc(c)}</span><b class="${v < 0 ? "neg" : ""}">${U.money(v)}</b></li>`).join("")}</ul>
        ${saldos.some(([c]) => c === "Sem conta") ? `<p class="hint">“Sem conta” junta os lançamentos sem conta definida. Edite-os para escolher a conta.</p>` : ""}
      </div>
      <div class="card">
        <div class="card-head"><h3>Maiores despesas do mês</h3></div>
        ${maiores.length ? `<ul class="list">${maiores.map((i) => `
          <li><div class="grow"><div>${U.esc(U.titulo(i))}</div><small class="muted">${U.fmtDate(i.data)} · ${U.esc(i.categoria)}</small></div>
          <div class="val"><b>${U.money(i.valor)}</b>${emHoras(i.valor, ym)}</div></li>`).join("")}</ul>` : empty("Sem despesas neste mês.")}
      </div>
    </section>`;

  $("#editReserva").onclick = () => {
    const v = prompt("Quanto tem guardado fora do orçamento (€)?", getReserva() || "");
    if (v === null) return;
    const n = parseFloat(v.replace(/\s/g, "").replace(",", "."));
    if (!(n >= 0)) return toast("Valor inválido", true);
    localStorage.setItem(RESERVA_KEY, String(Math.round(n * 100) / 100));
    render();
  };

  if (cats.length) {
    charts.cat = new Chart($("#cCat"), {
      type: "doughnut",
      data: { labels: cats.map((c) => c[0]), datasets: [{ data: cats.map((c) => c[1]), backgroundColor: cats.map(([c], k) => corCat(c, k)), borderWidth: 2, borderColor: "#111a2e" }] },
      options: { cutout: "68%", plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${U.money(c.raw)}` } } } }
    });
  }

  const meses = Array.from({ length: 12 }, (_, k) => U.shiftMonth(ym, k - 11));
  const r = meses.map((m) => U.sumBy(state.items.filter((i) => i.ciclo === m), "receita"));
  const d = meses.map((m) => U.sumBy(state.items.filter((i) => i.ciclo === m), "despesa"));
  const s = meses.map((m) => state.items.filter((i) => i.ciclo <= m).reduce((a, i) => a + U.sign(i), 0));
  charts.meses = new Chart($("#cMeses"), {
    data: {
      labels: meses.map((m) => U.monthLabel(m, true)),
      datasets: [
        { type: "bar", label: "Receitas", data: r, backgroundColor: "#34d399", borderRadius: 5, order: 1 },
        { type: "bar", label: "Despesas", data: d, backgroundColor: "#f87171", borderRadius: 5, order: 1 },
        {
          type: "line", label: "Saldo acumulado", data: s, borderColor: "#60a5fa", borderWidth: 2.5, tension: 0.35,
          pointRadius: 3, pointBackgroundColor: "#60a5fa", fill: "origin", order: 0, // order 0 = desenhada à frente das barras
          // Área com gradiente azul por baixo da linha (como no concept): começa no ponto mais alto do saldo.
          backgroundColor: ({ chart }) => {
            const a = chart.chartArea, y = chart.scales.y;
            if (!a || !y) return "rgba(96,165,250,.15)";
            const topo = Math.max(a.top, Math.min(a.bottom - 1, y.getPixelForValue(Math.max(...s, 0))));
            const g = chart.ctx.createLinearGradient(0, topo, 0, a.bottom);
            g.addColorStop(0, "rgba(96,165,250,.32)");
            g.addColorStop(1, "rgba(96,165,250,0)");
            return g;
          }
        }
      ]
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 6 } },
        y: { ticks: { maxTicksLimit: 6, callback: (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-PT")}k €` : `${v} €`) } }
      },
      plugins: {
        legend: { labels: { boxWidth: 12, boxHeight: 12, padding: 12, sort: (a, b) => a.datasetIndex - b.datasetIndex } },
        tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${U.money(c.raw)}` } }
      }
    }
  });
}

// Anel de progresso: gasto × limite. `meta` = poupança (encher é bom); senão passar do limite é estourar.
function anelHtml({ nome, cor, gasto, lim, meta }) {
  const resta = lim - gasto, p = lim > 0 ? gasto / lim : 0;
  let cls = "", msg;
  if (lim <= 0) msg = "Sem receita neste mês";
  else if (meta) { cls = resta <= 0 ? "ok" : ""; msg = resta <= 0 ? "Meta atingida 🎉" : `Faltam ${U.money(resta)}`; }
  else { cls = resta < 0 ? "estourou" : p >= 0.8 ? "quase" : ""; msg = resta < 0 ? `Estourou ${U.money(-resta)}` : `Ainda pode gastar ${U.money(resta)}`; }
  const C = 2 * Math.PI * 42;
  return `<div class="orc-item ${cls}" style="--c:${cor}">
    <div class="anel"><svg viewBox="0 0 100 100"><circle class="trilho" cx="50" cy="50" r="42"/>
      <circle class="arco" cx="50" cy="50" r="42" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - Math.min(1, p))).toFixed(1)}" transform="rotate(-90 50 50)"/></svg>
      <b>${Math.round(p * 100)}%</b></div>
    <div class="orc-info"><strong>${U.esc(nome)}</strong><span>${U.money(gasto)} / ${U.money(lim)}</span><small class="${cls === "estourou" ? "neg" : "muted"}">${msg}</small></div>
  </div>`;
}

// Orçamentos do mês: regra 70-20-10 sobre a receita (pago + previsto) + limites por categoria definidos à mão.
function orcamentosHtml(porCat, receita) {
  const { pct, mapa } = getRegra();
  const gasto = { ess: 0, poup: 0, des: 0 };
  porCat.forEach((v, c) => (gasto[grupoDe(c, mapa)] += v));
  const grupos = GRUPOS.map((g) => anelHtml({ nome: `${g.nome} · ${pct[g.k]}%`, cor: g.cor, gasto: gasto[g.k], lim: (receita * pct[g.k]) / 100, meta: g.meta }));
  const cats = Object.entries(getOrc()).map(([c, lim]) => anelHtml({ nome: c, cor: corCat(c, 0), gasto: porCat.get(c) || 0, lim }));
  return `<section class="card">
    <div class="card-head"><h3>Planejamento</h3><span class="muted">regra ${pct.ess}-${pct.poup}-${pct.des} sobre ${U.money(receita)} de receita</span></div>
    <div class="orc-grid">${grupos.join("")}</div>
    ${cats.length ? `<h4 class="sub">Limites por categoria</h4><div class="orc-grid">${cats.join("")}</div>` : ""}
  </section>`;
}

// tom: cor do cartão (t-pos verde, t-neg vermelho, t-blue azul); por omissão segue a classe do valor.
const kpi = (label, v, cls, sub, tom = cls === "neg" ? "t-neg" : cls === "pos" ? "t-pos" : "t-blue") => `
  <div class="card kpi ${tom}"><span>${label}</span><strong class="${cls}">${U.money(v)}</strong><small class="muted">${sub}</small></div>`;
const empty = (t) => `<p class="empty">${t}</p>`;
// Cor da categoria (a mesma do ícone); categorias criadas pelo utilizador usam a paleta.
const corCat = (c, k) => (CAT_INFO[c] ? CAT_INFO[c].cor : color(k));
const PALETTE = ["#60a5fa", "#f87171", "#fbbf24", "#34d399", "#a78bfa", "#f472b6", "#22d3ee", "#fb923c", "#a3e635", "#e879f9", "#94a3b8", "#2dd4bf"];
const color = (k) => PALETTE[k % PALETTE.length];

/* ---------- Movimentações ---------- */

function renderMov() {
  const f = state.f;
  const opt = (arr, sel) => arr.map((v) => `<option value="${U.esc(v)}" ${v === sel ? "selected" : ""}>${U.esc(v)}</option>`).join("");
  const ativos = ["tipo", "categoria", "conta", "status"].filter((k) => f[k]).length;
  view.innerHTML = `
    <section class="card filters ${state.filtrosAbertos ? "open" : ""}">
      <input id="fQ" type="search" placeholder="Pesquisar descrição…" value="${U.esc(f.q)}">
      <select id="fPeriodo">
        <option value="mes" ${f.periodo === "mes" ? "selected" : ""}>Mês selecionado</option>
        <option value="ano" ${f.periodo === "ano" ? "selected" : ""}>Ano ${state.month.slice(0, 4)}</option>
        <option value="todos" ${f.periodo === "todos" ? "selected" : ""}>Todo o período</option>
      </select>
      <button class="ghost" id="fToggle" aria-expanded="${!!state.filtrosAbertos}">Filtros${ativos ? ` (${ativos})` : ""} ${state.filtrosAbertos ? "▴" : "▾"}</button>
      <select id="fTipo" class="f-extra"><option value="">Todos os tipos</option>
        <option value="receita" ${f.tipo === "receita" ? "selected" : ""}>Receitas</option>
        <option value="despesa" ${f.tipo === "despesa" ? "selected" : ""}>Gastos</option></select>
      <select id="fCategoria" class="f-extra"><option value="">Todas as categorias</option>${opt(allCategorias(), f.categoria)}</select>
      <select id="fConta" class="f-extra"><option value="">Todas as contas</option>${opt([...allContas(), "Sem conta"], f.conta)}</select>
      <select id="fStatus" class="f-extra"><option value="">Pago e previsto</option>${opt(["pago", "previsto"], f.status)}</select>
      <button class="ghost f-extra" id="fLimpar">Limpar</button>
      <button class="ghost f-extra" id="fCsv" title="Exportar a lista filtrada para Excel">⬇ CSV</button>
    </section>
    <section id="movBody"></section>`;

  const bind = (id, key) => $(id).addEventListener("input", (e) => {
    state.f[key] = e.target.value;
    if (key === "periodo") return render();
    renderMovBody();
  });
  bind("#fPeriodo", "periodo"); bind("#fQ", "q"); bind("#fTipo", "tipo");
  bind("#fCategoria", "categoria"); bind("#fConta", "conta"); bind("#fStatus", "status");
  $("#fToggle").onclick = () => { state.filtrosAbertos = !state.filtrosAbertos; render(); };
  $("#fLimpar").onclick = () => { state.f = { periodo: state.f.periodo, q: "", tipo: "", categoria: "", conta: "", status: "" }; render(); };
  $("#fCsv").onclick = () => U.download(`movimentacoes-${today}.csv`, U.toCSV(filtered()), "text/csv;charset=utf-8");
  renderMovBody();
}

function filtered() {
  const f = state.f;
  const q = f.q.trim().toLowerCase();
  const list = state.items.filter((i) =>
    (f.periodo === "todos" || i.ciclo.startsWith(f.periodo === "mes" ? state.month : state.month.slice(0, 4))) &&
    (!q || i.descricao.toLowerCase().includes(q) || i.categoria.toLowerCase().includes(q)) &&
    (!f.tipo || i.tipo === f.tipo) &&
    (!f.categoria || i.categoria === f.categoria) &&
    (!f.conta || (f.conta === "Sem conta" ? !i.conta : i.conta === f.conta || i.contaDestino === f.conta)) &&
    (!f.status || i.status === f.status));
  const { key, asc } = state.sort;
  const dir = asc ? 1 : -1;
  return list.sort((a, b) => {
    const x = key === "valor" ? U.sign(a) - U.sign(b) : String(a[key]).localeCompare(String(b[key]), "pt");
    return (x || b.createdAt - a.createdAt) * dir;
  });
}

function renderMovBody() {
  const list = filtered();
  const rec = U.sumBy(list, "receita"), desp = U.sumBy(list, "despesa");
  const th = (key, label, cls = "") =>
    `<th class="sortable ${cls}" data-sort="${key}">${label}${state.sort.key === key ? (state.sort.asc ? " ▲" : " ▼") : ""}</th>`;

  $("#movBody").innerHTML = `
    <div class="totals">
      <span>${list.length} movimentações</span>
      <span class="pos">+${U.money(rec)}</span>
      <span class="neg">−${U.money(desp)}</span>
      <span>= <b class="${rec - desp >= 0 ? "pos" : "neg"}">${U.money(rec - desp)}</b></span>
    </div>
    <div class="card table-card">
      ${list.length ? `<table class="table">
        <thead><tr>${th("data", "Data")}${th("descricao", "Descrição")}${th("categoria", "Categoria")}${th("conta", "Conta")}${th("status", "Estado")}${th("valor", "Valor", "num")}<th></th></tr></thead>
        <tbody>${list.map(row).join("")}</tbody>
      </table>` : empty("Nenhuma movimentação com estes filtros.")}
    </div>`;
}

function row(i) {
  const sinal = i.tipo === "receita" ? "+" : i.tipo === "despesa" ? "−" : "⇄ ";
  const cls = i.tipo === "receita" ? "pos" : i.tipo === "despesa" ? "neg" : "muted";
  const conta = i.tipo === "transferencia" ? `${U.esc(i.conta || "?")} → ${U.esc(i.contaDestino || "?")}` : U.esc(i.conta) || `<span class="muted">—</span>`;
  return `<tr class="${i.status === "previsto" ? "is-prev" : ""}">
    <td data-l="Data">${U.fmtDate(i.data)}</td>
    <td data-l="Descrição" class="desc">${U.esc(i.descricao)}${i.parcelas ? `<span class="chip parc" title="Parcela ${i.parcela} de ${i.parcelas}${i.valorTotal ? " · total " + U.money(i.valorTotal) : ""}">${i.parcela}/${i.parcelas}</span>` : ""}${i.fixo ? `<span class="chip fixo" title="Fixo mensal${i.fixoAte ? " até " + U.monthLabel(i.fixoAte) : ""}">fixo</span>` : ""}</td>
    <td data-l="Categoria"><span class="chip">${U.esc(i.categoria)}</span></td>
    <td data-l="Conta">${conta}</td>
    <td data-l="Estado"><span class="badge ${i.status}">${i.status === "pago" ? (i.tipo === "receita" ? "recebido" : "pago") : "previsto"}</span></td>
    <td data-l="Valor" class="num ${cls}"><b>${sinal}${U.money(i.valor)}</b>${i.tipo === "despesa" ? emHoras(i.valor, i.ciclo) : ""}</td>
    <td class="actions">
      ${i.status === "previsto" ? `<button class="icon ok" data-act="pago" data-id="${i.id}" title="Marcar como pago">✓</button>` : ""}
      <button class="icon" data-act="edit" data-id="${i.id}" title="Editar">${ICO_EDIT}</button>
      <button class="icon danger" data-act="del" data-id="${i.id}" title="Apagar">${ICO_DEL}</button>
    </td>
  </tr>`;
}

/* ---------- Projeção ---------- */

function renderProjecao() {
  const base = cyc(today);
  const meses = Array.from({ length: 6 }, (_, k) => U.shiftMonth(base, k));
  const linhas = meses.map((m) => {
    const its = state.items.filter((i) => i.ciclo === m);
    const rec = U.sumBy(its, "receita"), desp = U.sumBy(its, "despesa");
    const saldo = state.items.filter((i) => i.ciclo <= m).reduce((a, i) => a + U.sign(i), 0);
    return { m, rec, desp, saldo, n: its.filter((i) => i.status === "previsto").length };
  });

  // média das despesas pagas nos últimos 3 meses que tiveram despesas
  const comDados = [...new Set(state.items.filter((i) => i.tipo === "despesa" && i.status === "pago" && i.ciclo < base).map((i) => i.ciclo))]
    .sort().slice(-3);
  const media = new Map();
  state.items.filter((i) => i.tipo === "despesa" && i.status === "pago" && comDados.includes(i.ciclo))
    .forEach((i) => media.set(i.categoria, (media.get(i.categoria) || 0) + i.valor / comDados.length));
  const medias = [...media.entries()].sort((a, b) => b[1] - a[1]);
  const totalMedia = medias.reduce((a, [, v]) => a + v, 0);

  const proximos = state.items.filter((i) => i.status === "previsto").sort((a, b) => a.data.localeCompare(b.data));

  view.innerHTML = `
    <section class="card">
      <div class="card-head"><h3>Próximos 6 meses</h3><span class="muted">com base no que está lançado (pago + previsto)</span></div>
      <div class="table-card"><table class="table proj">
        <thead><tr><th>Mês</th><th class="num">Receitas</th><th class="num">Despesas</th><th class="num">Resultado</th><th class="num">Saldo no fim</th></tr></thead>
        <tbody>${linhas.map((l) => `<tr>
          <td data-l="Mês">${U.monthLabel(l.m)} ${l.n ? `<small class="muted">· ${l.n} previsto(s)</small>` : ""}</td>
          <td data-l="Receitas" class="num pos">${U.money(l.rec)}</td>
          <td data-l="Despesas" class="num neg">${U.money(l.desp)}</td>
          <td data-l="Resultado" class="num ${l.rec - l.desp >= 0 ? "pos" : "neg"}"><b>${U.money(l.rec - l.desp)}</b></td>
          <td data-l="Saldo no fim" class="num"><b>${U.money(l.saldo)}</b></td></tr>`).join("")}
        </tbody></table></div>
      <p class="hint">Meses sem lançamentos aparecem a zero. Lance contas e rendimentos que se repetem como “Fixo mensal” para entrarem aqui automaticamente.</p>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-head"><h3>Custo médio mensal</h3><span class="muted">${comDados.map((m) => U.monthLabel(m, true)).join(", ") || "sem dados"}</span></div>
        ${medias.length ? `<ul class="list">${medias.map(([c, v]) => `
          <li><span class="grow">${U.esc(c)}</span><b>${U.money(v)}</b></li>`).join("")}
          <li class="total"><span class="grow">Total</span><b>${U.money(totalMedia)}</b></li></ul>` : empty("Ainda sem histórico suficiente.")}
      </div>
      <div class="card">
        <div class="card-head"><h3>Previstos lançados</h3><span class="muted">${proximos.length}</span></div>
        ${proximos.length ? `<ul class="list">${proximos.map((i) => `
          <li class="${i.data < today ? "late" : ""}"><div class="grow"><div>${U.esc(U.titulo(i))}</div><small class="muted">${U.fmtDate(i.data)} · ${U.esc(i.categoria)}</small></div>
          <div class="val"><b class="${i.tipo === "receita" ? "pos" : "neg"}">${i.tipo === "receita" ? "+" : "−"}${U.money(i.valor)}</b>${i.tipo === "despesa" ? emHoras(i.valor, i.ciclo) : ""}</div>
          <button class="icon ok" data-act="pago" data-id="${i.id}" title="Marcar como pago">✓</button></li>`).join("")}</ul>` : empty("Nenhum previsto lançado.")}
      </div>
    </section>`;
}

/* ---------- Ajustes ---------- */

function renderAjustes() {
  const corrigir = state.items.filter((i) => i.precisaCorrecao);
  const dups = U.findDuplicates(state.items);
  view.innerHTML = `
    <section class="card">
      <div class="card-head"><h3>Ao abrir o app</h3></div>
      <label class="check"><input id="abrirAssist" type="checkbox" ${abrirNoAssistente() ? "checked" : ""}> Abrir direto no assistente</label>
      <p class="hint">Vale só para este aparelho. Fechando o assistente, vê o app normal.</p>
    </section>

    <section class="card">
      <div class="card-head"><h3>Mês financeiro</h3></div>
      <p class="hint">Dia em que o mês começa, normalmente o dia em que recebe o salário. Com início no dia 25, o mês “Dezembro” vai de 25/11 a 24/12, e o salário de fim de novembro conta para dezembro. Use 1 para o mês de calendário normal.</p>
      <div class="row">
        <input id="inicioMes" type="number" min="1" max="28" value="${getStart()}" style="max-width:120px">
        <button id="salvarInicio">Guardar</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h3>Planejamento (orçamentos)</h3></div>
      <p class="hint">Por padrão o Resumo divide a receita do mês pela regra <b>70-20-10</b>: essenciais, poupança e lazer/extras. Cada despesa desconta do grupo da sua categoria. Para contar como poupança, lance a despesa na categoria <b>Poupança</b>.</p>
      <div class="row regra-row">
        ${GRUPOS.map((g) => `<label class="inline-field">${g.nome} %<input id="pct-${g.k}" type="number" min="0" max="100" value="${getRegra().pct[g.k]}" style="max-width:90px"></label>`).join("")}
        <button id="salvarRegra">Guardar regra</button>
      </div>
      <details class="grupos"><summary>Em que grupo entra cada categoria</summary>
        <ul class="list">${allCategorias().filter((c) => !RECEITAS.includes(c)).map((c) => `<li><span class="grow">${U.esc(c)}</span>
          <select data-grupo="${U.esc(c)}">${GRUPOS.map((g) => `<option value="${g.k}" ${grupoDe(c, getRegra().mapa) === g.k ? "selected" : ""}>${g.nome}</option>`).join("")}</select></li>`).join("")}</ul>
      </details>
      <h4 class="sub">Limite por categoria (opcional)</h4>
      <p class="hint">Além da regra, pode fixar um limite mensal numa categoria.</p>
      ${Object.keys(getOrc()).length ? `<ul class="list">${Object.entries(getOrc()).map(([c, v]) => `
        <li><span class="grow">${U.esc(c)}</span><b>${U.money(v)}</b><button class="icon danger" data-orc-del="${U.esc(c)}" title="Remover">${ICO_DEL}</button></li>`).join("")}</ul>` : ""}
      <div class="row">
        <select id="orcCat">${allCategorias().map((c) => `<option>${U.esc(c)}</option>`).join("")}</select>
        <input id="orcVal" type="text" inputmode="decimal" placeholder="Limite mensal, ex.: 300" style="max-width:180px">
        <button id="salvarOrc">Guardar</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h3>Gastos em horas de trabalho</h3></div>
      <p class="hint">Indique quantas horas trabalha por mês. O app divide a receita do mês financeiro por essas horas e mostra, ao lado de cada gasto, quantas horas de trabalho ele custa.</p>
      <div class="row horas-row">
        <label class="inline-field">Horas por mês<input id="horasMes" type="number" min="1" max="744" step="0.5" inputmode="decimal" value="${getHoras() || ""}" placeholder="ex.: 160"></label>
        <label class="check"><input id="mostrarHoras" type="checkbox" ${localStorage.getItem(MOSTRAR_HORAS_KEY) !== "0" ? "checked" : ""}> Mostrar ao lado dos gastos</label>
        <button id="salvarHoras">Guardar</button>
      </div>
      <p class="hint" id="horasCalc">${(() => {
        const h = getHoras();
        if (!h) return "Desligado — indique as horas para ativar.";
        const { taxa, receita, base } = taxaHora(cyc(today));
        if (!taxa) return "Ainda não há receitas lançadas para calcular a receita por hora.";
        return `${U.monthLabel(base)}: ${U.money(receita)} de receita ÷ ${String(h).replace(".", ",")} h = <b>${U.money(taxa)} por hora</b>. Ex.: um gasto de 50 € = ${fmtHoras(50 / taxa)} de trabalho.`;
      })()}</p>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-head"><h3>Contas</h3></div>
        <p class="hint">Contas que aparecem no formulário (uma por linha).</p>
        <textarea id="contas" rows="5">${U.esc(getContas().join("\n"))}</textarea>
        <button id="salvarContas">Guardar contas</button>
      </div>
      <div class="card">
        <div class="card-head"><h3>Cópia de segurança</h3></div>
        <p class="hint">Descarregue todos os ${state.items.length} lançamentos.</p>
        <div class="row">
          <button class="ghost" id="bkJson">⬇ JSON (backup completo)</button>
          <button class="ghost" id="bkCsv">⬇ CSV (Excel)</button>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h3>Corrigir textos</h3><span class="muted">${corrigir.length}</span></div>
      ${corrigir.length ? `
        <p class="hint">Lançamentos com acentos corrompidos (ex.: “TransferÃªncia”) ou com “(previsto)” escrito na descrição. O app já os mostra corrigidos; este botão grava a correção no banco.</p>
        <ul class="list">${corrigir.slice(0, 30).map((i) => `<li><span class="grow">${U.esc(U.titulo(i))}</span><small class="muted">${U.fmtDate(i.data)}</small></li>`).join("")}</ul>
        <button id="fixTxt">Corrigir ${corrigir.length} lançamento(s)</button>` : empty("Tudo certo. ✔")}
    </section>

    <section class="card">
      <div class="card-head"><h3>Possíveis duplicados</h3><span class="muted">${dups.length} grupo(s)</span></div>
      ${dups.length ? `<p class="hint">Mesma data, descrição e valor (diferença ≤ 0,05 €). Apague o que estiver a mais.</p>
        ${dups.map((g) => `<ul class="list dup">${g.map((i) => `
          <li><div class="grow"><div>${U.esc(U.titulo(i))}</div><small class="muted">${U.fmtDate(i.data)} · ${U.esc(i.categoria)}</small></div>
          <b>${U.money(i.valor)}</b><button class="icon danger" data-act="del" data-id="${i.id}" title="Apagar">${ICO_DEL}</button></li>`).join("")}</ul>`).join("")}`
        : empty("Nenhum duplicado encontrado. ✔")}
    </section>

    <section class="card">
      <div class="card-head"><h3>Conta</h3></div>
      <p class="hint">Sessão iniciada como <b data-user>${U.esc(auth.currentUser?.email || "")}</b>. O acesso aos dados é controlado pelas regras do Firestore: só a conta autorizada consegue ler ou alterar.</p>
      <h4 class="sub">${temSenha() ? "Alterar palavra-passe" : "Palavra-passe para o iPhone"}</h4>
      <p class="hint">${temSenha()
        ? `Já pode entrar com <b>${U.esc(auth.currentUser?.email || "")}</b> e a sua palavra-passe, além do Google.`
        : `No app instalado no ecrã principal do iPhone o login do Google não funciona (limitação da Apple). Defina aqui uma palavra-passe para a <b>mesma conta</b> e entre lá com email + palavra-passe. Os dados continuam os mesmos.`}</p>
      <div class="row senha-row">
        <input id="novaSenha" type="password" autocomplete="new-password" placeholder="Nova palavra-passe (mín. 6)">
        <input id="novaSenha2" type="password" autocomplete="new-password" placeholder="Repetir">
        <button id="btnSenha">${temSenha() ? "Alterar" : "Definir palavra-passe"}</button>
      </div>
      <div class="row" style="margin-top:.8rem"><button class="ghost" data-sair>Terminar sessão</button></div>
    </section>`;

  $("#btnSenha").onclick = async () => {
    const s1 = $("#novaSenha").value, s2 = $("#novaSenha2").value;
    if (s1.length < 6) return toast("Use pelo menos 6 caracteres", true);
    if (s1 !== s2) return toast("As palavras-passe não coincidem", true);
    const b = $("#btnSenha");
    b.disabled = true;
    try {
      await definirSenha(s1);
      toast("Palavra-passe guardada. Já pode entrar com email + palavra-passe.");
      render();
    } catch (err) {
      if (err.code === "auth/requires-recent-login")
        toast("Por segurança, termine a sessão, entre de novo com o Google e repita.", true);
      else toast(erroAuth(err), true);
    } finally {
      b.disabled = false;
    }
  };

  $("#abrirAssist").onchange = (e) => {
    localStorage.setItem(ABRIR_ASSIST_KEY, e.target.checked ? "1" : "0");
    toast(e.target.checked ? "O app vai abrir no assistente" : "O app vai abrir no Resumo");
  };

  $("#salvarRegra").onclick = () => {
    const pct = Object.fromEntries(GRUPOS.map((g) => [g.k, parseFloat($(`#pct-${g.k}`).value) || 0]));
    if (pct.ess + pct.poup + pct.des !== 100) return toast("As três percentagens têm de somar 100", true);
    const mapa = {};
    view.querySelectorAll("[data-grupo]").forEach((s) => { if (s.value !== grupoPadrao(s.dataset.grupo)) mapa[s.dataset.grupo] = s.value; });
    localStorage.setItem(REGRA_KEY, JSON.stringify({ pct, mapa }));
    render();
    toast("Regra guardada");
  };
  $("#salvarOrc").onclick = () => {
    const n = parseFloat($("#orcVal").value.replace(/\s/g, "").replace(",", "."));
    if (!(n > 0)) return toast("Indique um valor maior que zero", true);
    setOrc({ ...getOrc(), [$("#orcCat").value]: Math.round(n * 100) / 100 });
    render();
    toast("Orçamento guardado");
  };
  view.querySelectorAll("[data-orc-del]").forEach((b) => (b.onclick = () => {
    const o = getOrc();
    delete o[b.dataset.orcDel];
    setOrc(o);
    render();
  }));

  $("#salvarHoras").onclick = () => {
    const v = $("#horasMes").value.trim().replace(",", ".");
    const n = v === "" ? 0 : parseFloat(v);
    if (v !== "" && !(n > 0 && n <= 744)) return toast("Indique entre 1 e 744 horas", true);
    if (n) localStorage.setItem(HORAS_KEY, String(n)); else localStorage.removeItem(HORAS_KEY);
    localStorage.setItem(MOSTRAR_HORAS_KEY, $("#mostrarHoras").checked ? "1" : "0");
    render();
    toast(n ? `${String(n).replace(".", ",")} h por mês guardadas` : "Horas de trabalho desligadas");
  };

  $("#salvarInicio").onclick = () => {
    const n = parseInt($("#inicioMes").value, 10);
    if (!(n >= 1 && n <= 28)) return toast("Escolha um dia entre 1 e 28", true);
    localStorage.setItem(START_KEY, String(n));
    recalcCiclos();
    state.month = cyc(today);
    toast(n === 1 ? "Mês de calendário normal" : `Mês financeiro começa no dia ${n}`);
  };
  $("#salvarContas").onclick = () => {
    const c = $("#contas").value.split("\n").map((s) => s.trim()).filter(Boolean);
    localStorage.setItem(CONTAS_KEY, JSON.stringify(c));
    toast("Contas guardadas");
  };
  $("#bkJson").onclick = () => U.download(`backup-financeiro-${today}.json`, JSON.stringify(state.items, null, 2), "application/json");
  $("#bkCsv").onclick = () => U.download(`movimentacoes-${today}.csv`, U.toCSV(state.items), "text/csv;charset=utf-8");
  const fix = $("#fixTxt");
  if (fix) fix.onclick = async () => {
    if (!confirm(`Gravar a correção em ${corrigir.length} lançamento(s)?`)) return;
    fix.disabled = true;
    for (let k = 0; k < corrigir.length; k += 400) {
      const b = writeBatch(db);
      corrigir.slice(k, k + 400).forEach((i) => b.update(ref(i.id), { descricao: i.descricao, status: i.status }));
      await b.commit();
    }
    toast("Textos corrigidos");
  };
}

/* ================= FORMULÁRIO ================= */

const dlg = $("#dlg");
const form = $("#form");

function openForm(item = null, preset = {}) {
  state.editing = item;
  const v = item || { tipo: "despesa", data: today, descricao: "", valor: "", categoria: "", conta: "", contaDestino: "", status: "pago", ...preset };
  $("#dlgTitle").textContent = item ? "Editar movimentação" : "Nova movimentação";
  form.tipo.value = v.tipo;
  form.data.value = v.data;
  form.descricao.value = v.descricao;
  form.valor.value = v.valor === "" ? "" : Number(v.valor).toFixed(2);
  form.categoria.value = v.categoria;
  form.status.value = v.status;
  const jaParcelado = !!(item && item.parcelas);
  const jaFixo = !!(item && item.fixo);
  form.pagamento.value = jaParcelado ? "parcelado" : jaFixo ? "fixo" : "avista";
  form.parcelas.value = jaParcelado ? item.parcelas : 3;
  form.pagamento.disabled = jaParcelado || jaFixo;
  form.parcelas.disabled = jaParcelado;
  form.fixoAte.value = "";
  form.aplicarProximos.checked = true;
  // Ao converter um lançamento existente, o valor dele normalmente já é o de uma parcela.
  form.valorModo.value = item ? "parcela" : "total";
  $("#dlDesc").innerHTML = [...new Set(state.items.map((i) => i.descricao))].sort().map((d) => `<option value="${U.esc(d)}">`).join("");
  $("#dlCat").innerHTML = allCategorias().map((c) => `<option value="${U.esc(c)}">`).join("");
  const contas = allContas();
  const opts = `<option value="">— sem conta —</option>` + contas.map((c) => `<option>${U.esc(c)}</option>`).join("");
  form.conta.innerHTML = opts;
  form.contaDestino.innerHTML = opts;
  form.conta.value = v.conta;
  form.contaDestino.value = v.contaDestino;
  syncTipo();
  dlg.showModal();
  setTimeout(() => (item ? form.valor : form.descricao).focus(), 30);
}

function syncTipo() {
  const t = form.tipo.value;
  $("#destinoWrap").hidden = t !== "transferencia";
  $("#catWrap").hidden = t === "transferencia";
  $("#contaLabel").textContent = t === "transferencia" ? "De (conta)" : "Conta";
  form.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("active", b.dataset.tipo === t));
  $("#statusPago").textContent = t === "receita" ? "Recebido" : "Pago";
  $("#pagWrap").hidden = t === "transferencia";
  // Parcelado só faz sentido para despesas.
  const optParc = form.pagamento.querySelector("[value=parcelado]");
  optParc.hidden = optParc.disabled = t !== "despesa";
  if (t !== "despesa" && form.pagamento.value === "parcelado") form.pagamento.value = "avista";
  syncPag();
}

// Editar parcela/fixo existente vs. criar (ou converter um lançamento único em) parcelado/fixo.
const parcelaExistente = () => !!(state.editing && state.editing.parcelas);
const fixoExistente = () => !!(state.editing && state.editing.fixo);
const podeConverter = () => !parcelaExistente() && !fixoExistente();
const isParcelado = () => podeConverter() && form.tipo.value === "despesa" && form.pagamento.value === "parcelado";
const isFixo = () => podeConverter() && form.tipo.value !== "transferencia" && form.pagamento.value === "fixo";

function syncPag() {
  $("#fixoWrap").hidden = true;
  $("#fixoInfo").hidden = true;
  if (parcelaExistente() && form.tipo.value === "despesa") {
    const e = state.editing;
    $("#parcWrap").hidden = false;
    $("#parcInfo").hidden = false;
    $(".radios", $("#parcInfo")).hidden = true;
    $("#valorLabel").textContent = "Valor desta parcela (€)";
    $("#dataLabel").textContent = "Data desta parcela";
    $("#parcPreview").textContent = `Parcela ${e.parcela} de ${e.parcelas}${e.valorTotal ? ` · total da compra ${U.money(e.valorTotal)}` : ""}. As alterações valem só para esta parcela.`;
    return;
  }
  if (fixoExistente()) {
    const e = state.editing;
    $("#parcWrap").hidden = true;
    $("#parcInfo").hidden = true;
    $("#fixoInfo").hidden = false;
    $("#aplicarWrap").hidden = false;
    $("#valorLabel").textContent = "Valor (€)";
    $("#dataLabel").textContent = "Data deste mês";
    $("#fixoPreview").textContent = `Fixo mensal desde ${U.fmtDate(e.fixoInicio || e.data)}${e.fixoAte ? ` até ${U.monthLabel(e.fixoAte)}` : ""}. Para terminar o fixo, apague o lançamento do primeiro mês que já não deve existir.`;
    return;
  }
  $(".radios", $("#parcInfo")).hidden = false;
  const p = isParcelado(), f = isFixo();
  $("#parcWrap").hidden = !p;
  $("#parcInfo").hidden = !p;
  $("#fixoWrap").hidden = !f;
  $("#fixoInfo").hidden = !f;
  $("#aplicarWrap").hidden = true;
  $("#valorLabel").textContent = p ? (form.valorModo.value === "total" ? "Valor total (€)" : "Valor da parcela (€)") : f ? "Valor mensal (€)" : "Valor (€)";
  $("#dataLabel").textContent = p ? "Data da 1.ª parcela" : f ? "Data do 1.º mês" : "Data";
  if (f) {
    const v = lerValor();
    const ini = form.data.value || today;
    const ate = form.fixoAte.value;
    $("#fixoPreview").textContent =
      `${v > 0 ? U.money(v) : "O valor"} todo dia ${Number(ini.slice(8, 10))}, a partir de ${U.fmtDate(ini)}${ate ? ` até ${U.monthLabel(ate)}` : ", sem data de fim"}. ` +
      `Os próximos 12 meses ficam lançados como previstos e o app acrescenta os seguintes sozinho.`;
  }
  if (!p) return;
  const plano = planoParcelas();
  $("#parcPreview").textContent = plano
    ? `${plano.n}x de ${U.money(plano.valores[plano.n - 1])}${plano.valores[0] !== plano.valores[plano.n - 1] ? ` (1.ª: ${U.money(plano.valores[0])})` : ""} · total ${U.money(plano.total)} · última em ${U.monthLabel(U.addMonths(form.data.value || today, plano.n - 1).slice(0, 7))}`
    : "Indique o valor e o número de parcelas.";
}

function lerValor() {
  return Math.round(parseFloat(String(form.valor.value).replace(",", ".")) * 100) / 100;
}

function planoParcelas() {
  const v = lerValor();
  const n = parseInt(form.parcelas.value, 10);
  if (!(v > 0) || !(n >= 2 && n <= 48)) return null;
  const total = form.valorModo.value === "total" ? v : Math.round(v * n * 100) / 100;
  return { n, total, valores: form.valorModo.value === "total" ? U.splitParcelas(total, n) : Array(n).fill(v) };
}

form.querySelectorAll(".seg button").forEach((b) => (b.onclick = () => { form.tipo.value = b.dataset.tipo; syncTipo(); }));
["pagamento", "parcelas", "valor", "fixoAte"].forEach((n) => form[n].addEventListener("input", syncPag));
form.querySelectorAll("input[name=valorModo]").forEach((r) => r.addEventListener("change", syncPag));

form.descricao.addEventListener("change", () => {
  if (state.editing) return;
  const last = [...state.items].filter((i) => i.descricao === form.descricao.value).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (last) {
    if (!form.categoria.value) form.categoria.value = last.categoria;
    if (!form.conta.value && last.conta) form.conta.value = last.conta;
  }
});
form.data.addEventListener("change", () => {
  if (!state.editing) form.status.value = form.data.value > today ? "previsto" : "pago";
  syncPag();
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const valor = lerValor();
  if (!(valor > 0)) return toast("Indique um valor maior que zero", true);
  const plano = isParcelado() ? planoParcelas() : null;
  if (isParcelado() && !plano) return toast("Número de parcelas entre 2 e 48", true);
  const tipo = form.tipo.value;
  const descricao = form.descricao.value.trim() || (tipo === "transferencia" ? "Transferência" : "Outros");
  const payload = {
    tipo,
    descricao,
    valor,
    categoria: tipo === "transferencia" ? "Transferência" : (form.categoria.value.trim() || U.inferCategoria(descricao, tipo)),
    conta: form.conta.value,
    contaDestino: tipo === "transferencia" ? form.contaDestino.value : "",
    status: form.status.value
  };
  if (tipo === "transferencia" && payload.conta && payload.conta === payload.contaDestino) return toast("As contas de origem e destino são iguais", true);
  const fixo = isFixo();
  if (fixo && form.fixoAte.value && form.fixoAte.value < form.data.value.slice(0, 7)) return toast("O mês de fim é anterior ao início", true);

  const btn = $("#btnSalvar");
  btn.disabled = true;
  try {
    if (plano) {
      // Nova compra parcelada, ou conversão de um lançamento existente (que vira a parcela 1).
      const batch = writeBatch(db);
      const now = Date.now();
      const grupo = "p" + now.toString(36);
      // "Klarna 1/3 (…)" → "Klarna (…)": o n.º da parcela passa a vir dos campos parcela/parcelas.
      payload.descricao = payload.descricao.replace(/\s*\b\d{1,2}\s*\/\s*\d{1,2}\b/, "").replace(/\s{2,}/g, " ").trim() || payload.descricao;
      plano.valores.forEach((v, k) => {
        const data = U.addMonths(form.data.value, k);
        const dados = {
          ...payload, data, valor: v,
          status: k === 0 ? payload.status : data > today ? "previsto" : payload.status,
          parcela: k + 1, parcelas: plano.n, grupo, valorTotal: plano.total
        };
        if (k === 0 && state.editing) batch.update(ref(state.editing.id), dados);
        else batch.set(doc(collection(db, COL)), { ...dados, createdAt: now + k });
      });
      await batch.commit();
      toast(state.editing ? `Convertido em ${plano.n}x · ${plano.n - 1} parcela(s) criada(s)` : `Compra parcelada em ${plano.n}x criada`);
    } else if (fixo) {
      // Novo fixo mensal, ou conversão de um lançamento existente (que vira o 1.º mês).
      const batch = writeBatch(db);
      const now = Date.now();
      const grupo = "f" + now.toString(36);
      const inicio = form.data.value;
      const ate = form.fixoAte.value || "";
      const limite = U.shiftMonth(cyc(today), 11);
      let k = 0;
      for (; k < 120; k++) {
        const data = U.addMonths(inicio, k);
        if ((ate && data.slice(0, 7) > ate) || (k > 0 && cyc(data) > limite)) break;
        const dados = {
          ...payload, data,
          status: k === 0 ? payload.status : data > today ? "previsto" : payload.status,
          fixo: true, grupo, fixoIdx: k, fixoInicio: inicio, fixoAte: ate
        };
        if (k === 0 && state.editing) batch.update(ref(state.editing.id), dados);
        else batch.set(doc(db, COL, `${grupo}_${k}`), { ...dados, createdAt: now + k });
      }
      await batch.commit();
      toast(`Fixo mensal criado · ${k} mês(es) lançado(s)`);
    } else if (state.editing) {
      const e = state.editing;
      await updateDoc(ref(e.id), { ...payload, data: form.data.value });
      let extra = 0;
      if (e.fixo && form.aplicarProximos.checked) {
        const seguintes = state.items.filter((i) => i.grupo === e.grupo && i.fixoIdx > e.fixoIdx && i.status === "previsto");
        if (seguintes.length) {
          const b = writeBatch(db);
          seguintes.forEach((i) => b.update(ref(i.id), { descricao: payload.descricao, valor: payload.valor, categoria: payload.categoria, conta: payload.conta }));
          await b.commit();
          extra = seguintes.length;
        }
      }
      toast(extra ? `Alterado este mês e ${extra} mês(es) seguinte(s)` : "Alterações guardadas");
    } else {
      await addDoc(collection(db, COL), { ...payload, data: form.data.value, createdAt: Date.now() });
      toast("Movimentação criada");
    }
    dlg.close();
  } catch (err) {
    toast("Erro ao guardar: " + err.message, true);
  } finally {
    btn.disabled = false;
  }
});

$("#btnCancelar").onclick = () => dlg.close();

/* ================= ADIÇÃO RÁPIDA (telemóvel) ================= */

const quick = $("#quick");
const qValor = $("#qValor");
const qDesc = $("#qDesc");
const ULTIMA_CONTA_KEY = "cf.ultimaConta";
const q = { tipo: "despesa", conta: "" };
const ehTelemovel = () => matchMedia("(max-width: 820px)").matches;

// Categorias do tipo escolhido, as mais usadas primeiro; "Outros"/"Outras receitas" no fim.
function categoriasRapidas(tipo) {
  const uso = new Map();
  state.items.filter((i) => i.tipo === tipo && i.categoria).forEach((i) => uso.set(i.categoria, (uso.get(i.categoria) || 0) + 1));
  const base = tipo === "receita"
    ? RECEITAS
    : Object.keys(CAT_INFO).filter((c) => !RECEITAS.includes(c) && !["Utilidades", "Cartão", "Compras parceladas"].includes(c));
  const todas = [...new Set([...base, ...uso.keys()])].filter((c) => c !== "Transferência");
  const fim = tipo === "receita" ? "Outras receitas" : "Outros";
  const ordem = U.CATEGORIAS;
  return todas
    .filter((c) => c !== fim)
    .sort((a, b) => (uso.get(b) || 0) - (uso.get(a) || 0) || (ordem.indexOf(a) + 1 || 99) - (ordem.indexOf(b) + 1 || 99))
    .concat(fim);
}

function renderQuick() {
  quick.classList.toggle("receita", q.tipo === "receita");
  quick.classList.toggle("despesa", q.tipo === "despesa");
  quick.querySelectorAll("[data-qt]").forEach((b) => b.classList.toggle("active", b.dataset.qt === q.tipo));
  $("#qContas").innerHTML = allContas().map((c) =>
    `<button type="button" data-qconta="${U.esc(c)}" class="${c === q.conta ? "active" : ""}">${U.esc(c)}</button>`).join("");
  $("#qCats").innerHTML = categoriasRapidas(q.tipo).map((c) =>
    `<button type="button" class="q-cat" data-qcat="${U.esc(c)}" style="--c:${catInfo(c).cor}"><i>${catIcon(c)}</i><span>${U.esc(c)}</span></button>`).join("");
}

function openQuick() {
  q.tipo = "despesa";
  const contas = allContas();
  const ultima = localStorage.getItem(ULTIMA_CONTA_KEY);
  q.conta = contas.includes(ultima) ? ultima : "";
  qValor.value = "";
  qDesc.value = "";
  ajustarValor();
  renderQuick();
  quick.showModal();
  setTimeout(() => qValor.focus(), 50);
}

const lerValorRapido = () => parseFloat(qValor.value.replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));

quick.addEventListener("click", async (e) => {
  if (e.target === quick) return quick.close(); // toque fora da folha
  const t = e.target.closest("[data-qt]");
  if (t) { q.tipo = t.dataset.qt; return renderQuick(); }
  const c = e.target.closest("[data-qconta]");
  if (c) { q.conta = q.conta === c.dataset.qconta ? "" : c.dataset.qconta; return renderQuick(); }
  const cat = e.target.closest("[data-qcat]");
  if (!cat) return;
  const valor = Math.round(lerValorRapido() * 100) / 100;
  if (!(valor > 0)) { toast("Escreva o valor primeiro", true); return qValor.focus(); }
  const categoria = cat.dataset.qcat;
  const descricao = qDesc.value.trim() || categoria;
  quick.querySelectorAll(".q-cat").forEach((b) => (b.disabled = true));
  try {
    await addDoc(collection(db, COL), {
      tipo: q.tipo, descricao, valor, categoria, conta: q.conta, contaDestino: "",
      status: "pago", data: today, createdAt: Date.now()
    });
    if (q.conta) localStorage.setItem(ULTIMA_CONTA_KEY, q.conta);
    quick.close();
    toast(`${q.tipo === "receita" ? "+" : "−"}${U.money(valor)} · ${categoria} guardado`);
  } catch (err) {
    toast("Erro ao guardar: " + err.message, true);
    quick.querySelectorAll(".q-cat").forEach((b) => (b.disabled = false));
  }
});

// O campo do valor cresce com o número, para o "€" ficar sempre colado.
const ajustarValor = () => (qValor.style.width = `${Math.max(4.2, qValor.value.length + 0.6)}ch`);
qValor.addEventListener("input", ajustarValor);

// "Concluído" no teclado fecha o teclado para mostrar as categorias.
[qValor, qDesc].forEach((el) => el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); el.blur(); } }));

$("#qFechar").onclick = () => quick.close();
$("#qMais").onclick = () => {
  const v = lerValorRapido();
  quick.close();
  openForm(null, { tipo: q.tipo, valor: v > 0 ? v : "", descricao: qDesc.value.trim(), conta: q.conta });
};

/* ================= ASSISTENTE ================= */

const assist = $("#assist");
const asMsgs = $("#asMsgs");
const asTexto = $("#asTexto");
const AS_HIST_KEY = "cf.assistente";
const as = { pendente: "", lotes: new Map() }; // pendente: frase sem valor à espera de "quanto foi?"
const SUGESTOES = ["gastei 10 com gasolina", "mercado 23,40 no wise", "uber 8 e café 2", "recebi 300 da segurança social",
  "quanto gastei este mês?", "quanto gastei em alimentação?", "o que falta pagar?", "saldo", "desfazer"];

const asHist = () => { try { return JSON.parse(localStorage.getItem(AS_HIST_KEY)) || []; } catch { return []; } };
const asGuardar = (h) => localStorage.setItem(AS_HIST_KEY, JSON.stringify(h.slice(-40)));

function asAdd(quem, html, extra = {}) {
  const h = asHist();
  h.push({ quem, html, ...extra });
  asGuardar(h);
  asRender();
}
function asRender() {
  const h = asHist();
  asMsgs.innerHTML = h.length ? h.map((m, k) =>
    `<div class="as-msg ${m.quem}${m.desfeito ? " desfeito" : ""}" data-k="${k}">${m.html}${m.lote && !m.desfeito ? `
      <div class="as-acoes"><button type="button" class="ghost" data-as-undo="${m.lote}">↶ Desfazer</button>${m.ids?.length === 1 ? `<button type="button" class="ghost" data-as-edit="${m.ids[0]}">✎ Editar</button>` : ""}</div>` : ""}</div>`).join("")
    : `<div class="as-msg bot"><p>Olá! 👋 Diga-me o que gastou ou recebeu e eu lanço por si.</p>
       <p class="muted">Ex.: “gastei 10 com gasolina”, “jantar 35 ontem no wise”, “recebi 300 da segurança social”. Também respondo a “quanto gastei este mês?”.</p></div>`;
  asMsgs.scrollTop = asMsgs.scrollHeight;
}

const quandoTxt = (iso) => (iso === today ? "hoje" : iso === shiftDia(today, -1) ? "ontem" : U.fmtDate(iso));
function shiftDia(iso, n) { const [y, m, d] = iso.split("-").map(Number); const dt = new Date(y, m - 1, d + n); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`; }

function openAssist() {
  asRender();
  $("#asSug").innerHTML = SUGESTOES.map((s) => `<button type="button" data-as-sug="${U.esc(s)}">${U.esc(s)}</button>`).join("");
  assist.showModal();
  setTimeout(() => asTexto.focus(), 60);
}

const itemHtml = (l) => `<div class="as-item" style="--c:${catInfo(l.categoria).cor}"><i>${catIcon(l.categoria)}</i>
  <div><div>${U.esc(l.descricao)}</div><small>${U.esc(l.categoria)} · ${U.esc(l.conta || "sem conta")} · ${quandoTxt(l.data)}${l.status === "previsto" ? " · previsto" : ""}</small></div>
  <b class="${l.tipo === "receita" ? "pos" : "neg"}">${l.tipo === "receita" ? "+" : "−"}${U.money(l.valor)}</b></div>`;

async function asLancar(lista) {
  const batch = writeBatch(db);
  const now = Date.now();
  const ids = lista.map((l, k) => {
    const ref = doc(collection(db, COL));
    batch.set(ref, {
      tipo: l.tipo, descricao: l.descricao.slice(0, 200), valor: l.valor, categoria: l.categoria, conta: l.conta || "",
      contaDestino: "", status: l.status, data: l.data, createdAt: now + k
    });
    return ref.id;
  });
  await batch.commit();
  const conta = lista.find((l) => l.contaDita)?.conta;
  if (conta) localStorage.setItem("cf.ultimaConta", conta);
  const lote = "l" + now.toString(36);
  const total = lista.reduce((a, l) => a + (l.tipo === "receita" ? l.valor : -l.valor), 0);
  const horas = lista.every((l) => l.tipo === "despesa") ? emHoras(-total, cyc(lista[0].data)) : "";
  asAdd("bot", `<p>✅ ${lista.length > 1 ? `${lista.length} lançamentos registados` : lista[0].tipo === "receita" ? "Receita registada" : "Gasto registado"} ${horas}</p>${lista.map(itemHtml).join("")}`, { lote, ids });
}

function asResponderPergunta(p) {
  const ym = cyc(today);
  const nomePer = { mes: "este mês", mesPassado: "no mês passado", hoje: "hoje", ontem: "ontem", semana: "nos últimos 7 dias", ano: `em ${today.slice(0, 4)}` };
  const noPeriodo = (i, per) => per === "mes" ? i.ciclo === ym
    : per === "mesPassado" ? i.ciclo === U.shiftMonth(ym, -1)
    : per === "hoje" ? i.data === today
    : per === "ontem" ? i.data === shiftDia(today, -1)
    : per === "semana" ? i.data >= shiftDia(today, -6) && i.data <= today
    : i.data.slice(0, 4) === today.slice(0, 4);
  switch (p.intent) {
    case "gastos": {
      const its = state.items.filter((i) => i.tipo === "despesa" && noPeriodo(i, p.periodo) && (!p.categoria || i.categoria === p.categoria));
      const tot = its.reduce((a, i) => a + i.valor, 0);
      const prev = its.filter((i) => i.status === "previsto").reduce((a, i) => a + i.valor, 0);
      let html = `<p>${nomePer[p.periodo][0].toUpperCase() + nomePer[p.periodo].slice(1)}${p.categoria ? ` em <b>${U.esc(p.categoria)}</b>` : ""}: <b class="neg">${U.money(tot)}</b> ${emHoras(tot, ym)}</p>`;
      if (prev) html += `<p class="muted">Inclui ${U.money(prev)} ainda previsto(s).</p>`;
      if (!p.categoria && its.length) {
        const porCat = new Map();
        its.forEach((i) => porCat.set(i.categoria, (porCat.get(i.categoria) || 0) + i.valor));
        html += `<ul>${[...porCat].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, v]) => `<li>${U.esc(c)}: ${U.money(v)}</li>`).join("")}</ul>`;
      }
      if (p.categoria && its.length) html += `<ul>${its.sort((a, b) => b.data.localeCompare(a.data)).slice(0, 5).map((i) => `<li>${U.fmtDate(i.data)} · ${U.esc(i.descricao)}: ${U.money(i.valor)}</li>`).join("")}</ul>`;
      return asAdd("bot", html);
    }
    case "receitas": {
      const its = state.items.filter((i) => i.tipo === "receita" && noPeriodo(i, p.periodo));
      const tot = its.reduce((a, i) => a + i.valor, 0);
      return asAdd("bot", `<p>Recebido ${nomePer[p.periodo]}: <b class="pos">${U.money(tot)}</b></p>${its.length ? `<ul>${its.slice(0, 6).map((i) => `<li>${U.esc(i.descricao)}: ${U.money(i.valor)}${i.status === "previsto" ? " (previsto)" : ""}</li>`).join("")}</ul>` : ""}`);
    }
    case "saldo": {
      const real = state.items.filter((i) => i.status === "pago" && i.data <= today).reduce((a, i) => a + U.sign(i), 0);
      const fim = state.items.filter((i) => i.ciclo <= ym).reduce((a, i) => a + U.sign(i), 0);
      const contas = [...U.accountBalances(state.items, today).entries()];
      return asAdd("bot", `<p>Saldo real hoje: <b>${U.money(real)}</b></p><p class="muted">Previsto no fim de ${U.monthLabel(ym)}: ${U.money(fim)}</p>
        <ul>${contas.map(([c, v]) => `<li>${U.esc(c)}: ${U.money(v)}</li>`).join("")}</ul>`);
    }
    case "pendentes": {
      const its = state.items.filter((i) => i.status === "previsto" && (i.ciclo === ym || i.data < today)).sort((a, b) => a.data.localeCompare(b.data));
      if (!its.length) return asAdd("bot", "<p>Nada pendente este mês. 🎉</p>");
      const tot = its.filter((i) => i.tipo === "despesa").reduce((a, i) => a + i.valor, 0);
      return asAdd("bot", `<p>Falta pagar <b class="neg">${U.money(tot)}</b> este mês:</p><ul>${its.map((i) => `<li>${U.fmtDate(i.data)} · ${U.esc(U.titulo(i))}: ${i.tipo === "receita" ? "+" : ""}${U.money(i.valor)}</li>`).join("")}</ul>`);
    }
    case "resumo": {
      const its = state.items.filter((i) => i.ciclo === ym);
      const r = U.sumBy(its, "receita"), d = U.sumBy(its, "despesa");
      return asAdd("bot", `<p>${U.monthLabel(ym)}: receitas <b class="pos">${U.money(r)}</b>, gastos <b class="neg">${U.money(d)}</b>, resultado <b class="${r - d >= 0 ? "pos" : "neg"}">${U.money(r - d)}</b>.</p>`);
    }
    case "desfazer": {
      const h = asHist();
      const ult = [...h].reverse().find((m) => m.lote && !m.desfeito);
      if (!ult) return asAdd("bot", "<p>Não há nada recente para desfazer.</p>");
      return asDesfazer(ult.lote);
    }
    case "ajuda":
    default:
      return asAdd("bot", `<p>${p.intent === "ajuda" ? "Posso:" : "Não percebi. 🙂 Posso:"}</p><ul>
        <li><b>Lançar gastos</b>: “gastei 10 com gasolina”, “jantar 35 ontem no wise”, “uber 8 e café 2”</li>
        <li><b>Lançar receitas</b>: “recebi 300 da segurança social”</li>
        <li><b>Datas</b>: hoje, ontem, “dia 28”, “28/11”, “na sexta”; “vou pagar…” fica previsto</li>
        <li><b>Responder</b>: “quanto gastei este mês?”, “quanto gastei em alimentação?”, “o que falta pagar?”, “saldo”</li>
        <li><b>Desfazer</b> o último lançamento</li></ul>`);
  }
}

async function asDesfazer(lote) {
  const h = asHist();
  const m = h.find((x) => x.lote === lote);
  if (!m || m.desfeito) return;
  try {
    const b = writeBatch(db);
    m.ids.forEach((id) => b.delete(ref(id)));
    await b.commit();
    m.desfeito = true;
    asGuardar(h);
    asAdd("bot", `<p>↶ Desfeito: ${m.ids.length > 1 ? `${m.ids.length} lançamentos apagados` : "lançamento apagado"}.</p>`);
  } catch (err) {
    asAdd("bot", `<p class="neg">Não consegui desfazer: ${U.esc(err.message)}</p>`);
  }
}

async function asEnviar(texto) {
  texto = texto.trim();
  if (!texto) return;
  asAdd("eu", U.esc(texto));
  asTexto.value = "";
  const categorias = [...new Set([...U.CATEGORIAS, ...state.items.map((i) => i.categoria)])];
  const pergunta = interpretarPergunta(texto, { categorias });
  if (pergunta) { as.pendente = ""; return asResponderPergunta(pergunta); }
  const ctx = {
    contas: allContas(), categorias, hoje: today, inferir: U.inferCategoria,
    contaPadrao: allContas().includes(localStorage.getItem("cf.ultimaConta")) ? localStorage.getItem("cf.ultimaConta") : ""
  };
  let lista = interpretarMensagem(texto, ctx);
  // Resposta a "quanto foi?": junta a frase anterior com o valor agora dito ("gasolina" → "10")
  if (as.pendente && (/^\s*[\d€]/.test(texto) || !lista.length)) {
    const junto = interpretarMensagem(`${as.pendente} ${texto}`, ctx);
    if (junto.length) lista = junto;
  }
  if (!lista.length) {
    as.pendente = texto;
    return asAdd("bot", `<p>Quanto foi? 💶 (ex.: “12,50”)</p>`);
  }
  as.pendente = "";
  try {
    await asLancar(lista);
  } catch (err) {
    asAdd("bot", `<p class="neg">Não consegui guardar: ${U.esc(err.message)}</p>`);
  }
}

$("#asForm").addEventListener("submit", (e) => { e.preventDefault(); asEnviar(asTexto.value); });
$("#asFechar").onclick = () => assist.close();
assist.addEventListener("click", (e) => {
  if (e.target === assist) return assist.close();
  const s = e.target.closest("[data-as-sug]");
  if (s) return asEnviar(s.dataset.asSug);
  const u = e.target.closest("[data-as-undo]");
  if (u) return asDesfazer(u.dataset.asUndo);
  const ed = e.target.closest("[data-as-edit]");
  if (ed) {
    const it = state.items.find((i) => i.id === ed.dataset.asEdit);
    if (!it) return toast("Lançamento ainda não sincronizado. Tente daqui a um segundo.", true);
    assist.close();
    openForm(it);
  }
});
document.querySelectorAll("[data-assist]").forEach((b) => (b.onclick = openAssist));

// Ditado por voz (se o navegador suportar; senão, o microfone do teclado do telemóvel também serve).
const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
let ouvindo = null;
$("#asMic").onclick = () => {
  if (!Reconhecimento) {
    asTexto.focus();
    return toast("Use o 🎤 do teclado para ditar");
  }
  if (ouvindo) return ouvindo.stop();
  const rec = new Reconhecimento();
  rec.lang = "pt-PT";
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  const btn = $("#asMic");
  rec.onstart = () => { ouvindo = rec; btn.classList.add("ouvindo"); };
  rec.onresult = (e) => {
    const r = e.results[e.results.length - 1];
    asTexto.value = [...e.results].map((x) => x[0].transcript).join(" ");
    if (r.isFinal) { rec.stop(); asEnviar(asTexto.value); }
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Sem permissão para o microfone. Use o 🎤 do teclado.", true);
  };
  rec.onend = () => { ouvindo = null; btn.classList.remove("ouvindo"); };
  try { rec.start(); } catch { toast("Use o 🎤 do teclado para ditar"); }
};

/* ================= EVENTOS GLOBAIS ================= */

document.addEventListener("click", (e) => {
  const v = e.target.closest("[data-view]");
  if (v) { e.preventDefault(); location.hash = v.dataset.view; return; }

  const s = e.target.closest("[data-sort]");
  if (s) {
    const k = s.dataset.sort;
    state.sort = { key: k, asc: state.sort.key === k ? !state.sort.asc : k !== "data" && k !== "valor" };
    return renderMovBody();
  }

  const a = e.target.closest("[data-act]");
  if (!a) return;
  const id = a.dataset.id;
  if (a.dataset.act === "pago") marcarPago(id);
  if (a.dataset.act === "del") apagar(id);
  if (a.dataset.act === "edit") openForm(state.items.find((i) => i.id === id));
});

window.addEventListener("hashchange", () => {
  const h = location.hash.slice(1);
  state.view = VIEWS.includes(h) ? h : "dashboard";
  render();
  window.scrollTo(0, 0);
});

$("#prevMonth").onclick = () => { state.month = U.shiftMonth(state.month, -1); render(); };
$("#nextMonth").onclick = () => { state.month = U.shiftMonth(state.month, 1); render(); };
$("#thisMonth").onclick = () => { state.month = cyc(today); render(); };
// No telemóvel, "Nova" abre a adição rápida; no computador, o formulário completo.
document.querySelectorAll(".btn-nova").forEach((b) => (b.onclick = () => (ehTelemovel() ? openQuick() : openForm())));

document.addEventListener("keydown", (e) => {
  if (dlg.open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  if (e.key === "n") openForm();
  if (e.key === "ArrowLeft") $("#prevMonth").click();
  if (e.key === "ArrowRight") $("#nextMonth").click();
});

/* ================= TOAST ================= */

let toastTimer;
function toast(msg, err = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "show" + (err ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ""), 2800);
}

/* ================= VERSÃO ================= */

$("#appVersion").textContent = `v${APP_VERSION}`;

// Verifica se foi publicada uma versão nova (version.json nunca vem da cache).
async function checkUpdate() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
    const { version } = await r.json();
    if (version && version !== APP_VERSION) {
      const el = $("#appVersion");
      el.textContent = `v${APP_VERSION} → v${version} · atualizar`;
      el.classList.add("update");
      el.onclick = () => location.reload();
    }
  } catch {}
}
checkUpdate();
setInterval(checkUpdate, 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && checkUpdate());

/* ================= CHART.JS ================= */

if (window.Chart) {
  Chart.defaults.color = "#94a3b8";
  Chart.defaults.borderColor = "rgba(148,163,184,.12)";
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
}

render();
