# Controle Financeiro — registro técnico para agentes

- Site (GitHub Pages): https://johnathangomesdev.github.io/controle-financeiro/
- Repo: https://github.com/johnathangomesdev/controle-financeiro (remote `origin`, branch `main`)
- HTML/CSS/JS puro, sem build. Dados no Firebase Firestore (coleção `movimentacoes`), gráficos com Chart.js. UI em português (PT-PT, moeda EUR). Veja o `README.md` para funcionalidades e modelo de dados.
- Arquivos principais: `js/app.js` (tudo da UI), `js/utils.js` (datas, dinheiro, categorias), `js/categorias.js` (ícones/cores), `css/style.css`.
- **Versão:** a cada publicação rode `node bump.mjs X.Y.Z` (atualiza `index.html`, `js/app.js`, `js/version.js`, `version.json` e os `?v=` que forçam o navegador a baixar de novo). O app avisa quando há versão nova.
- Git no PC do usuário não está no PATH: `$env:LOCALAPPDATA\Programs\PortableGit\cmd\git.exe`; node em `$env:LOCALAPPDATA\Programs\node-portable\PFiles64\nodejs\node.exe`.

## Planejamento e reserva (v2.17.0, 2026-12-09)

Tudo guardado em `localStorage` (só neste aparelho/navegador, não sincroniza pelo Firebase nem entra no backup JSON). Não mexe nas `firestore.rules`.

- **Regra 70-20-10** (`cf.regra` = `{pct:{ess,poup,des}, mapa:{categoria:grupo}}`): o Resumo (`orcamentosHtml`) divide a receita do mês financeiro (paga + prevista) em Essenciais 70%, Poupança 20%, Lazer e extras 10%. As porcentagens são editáveis em Ajustes (têm de somar 100). `grupoDe(cat, mapa)`: `mapa` sobrepõe o padrão (`ESSENCIAIS` → essenciais, categoria `Poupança` → poupança, o resto → lazer). A despesa é somada ao grupo da sua categoria.
- **Poupança** é a categoria nova `Poupança` (em `CATEGORIAS` e `CAT_INFO`); o anel do grupo enche até a meta (verde ao atingir). Transferências não contam (só despesas).
- **Limites por categoria** (`cf.orcamentos` = `{categoria: valor}`): opcionais, mensais por mês financeiro, mostrados como anéis extras.
- **Anéis** (`anelHtml`, SVG, sem Chart.js): cor do grupo; amarelo a partir de 80%, vermelho ao estourar (mostra "Estourou X €"), senão "Ainda pode gastar X €".
- **Reserva de segurança** (`cf.reserva`, número em €; `reservaHtml`, `mediaMensal`): valor guardado fora do orçamento, definido por `prompt()` no botão do cartão. Folga em meses = reserva ÷ média mensal das despesas pagas dos últimos 3 meses financeiros fechados (`ciclo < ciclo atual`), excluindo a categoria `Poupança`.
- Ideias pendentes: sincronizar planejamento/reserva pelo Firestore (precisa de coleção nova + regras); contar transferências para conta de poupança.
- (2026-12-09) Horas de trabalho (`ffmtHoras`): acima de 8 h mostra dias de 8 h (16 h → 2d, 20 h → 2d 4h).
