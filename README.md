# 💶 Controle Financeiro

App web de finanças pessoais (EUR) em HTML/CSS/JS puro, com dados no **Firebase Firestore** e gráficos com **Chart.js**. Não precisa de build: é só abrir `index.html` ou publicar a pasta.

**App online:** https://johnathangomesdev.github.io/controle-financeiro/

## Funcionalidades

- **Mês financeiro:** o mês começa no dia do salário (padrão: dia 25, ajustável em Ajustes). Assim o salário recebido no fim de novembro paga o mês de dezembro (25/11 – 24/12).
- **Resumo do mês:** receitas, despesas, resultado e saldo acumulado, mostrando à parte o que ainda está previsto.
- **Pendentes:** contas a pagar e receitas a receber, com destaque para as atrasadas e botão ✓ para marcar como pago.
- **Despesas por categoria:** gráfico de rosca com valor e percentagem.
- **Últimos 12 meses:** barras de receitas × despesas e linha do saldo acumulado.
- **Saldos por conta:** Wise, ActivoBank, Crypto.com…, com suporte a **transferências** entre contas.
- **Movimentações:**
  - filtros por período, texto, tipo, categoria, conta e estado;
  - ordenação por coluna e totais da lista filtrada;
  - exportação para CSV (Excel).
- **Formulário:**
  - despesa, receita ou transferência;
  - categoria automática, conta e estado (pago/previsto);
  - **compra à vista ou parcelada:** cada parcela entra no seu mês, marcada como "2/3". Pode indicar o total ou o valor de cada parcela, e os cêntimos são divididos sem erro. Ao apagar uma parcela, o app oferece apagar também as seguintes;
  - **fixo mensal** para contas e rendimentos que se repetem todo mês (renda, salário, seguros…):
    - fica sempre lançado até 12 meses à frente, como previsto, e o app cria sozinho os meses seguintes;
    - pode ter um mês de fim (opcional);
    - ao editar, a alteração pode valer também para os meses seguintes ainda não pagos;
    - ao apagar, pode terminar o fixo a partir desse mês;
  - preenche categoria e conta a partir de uma descrição já usada.
- **Projeção:** próximos 6 meses, custo médio mensal por categoria (últimos 3 meses) e lista dos previstos.
- **Ajustes:**
  - lista de contas;
  - backup em JSON/CSV;
  - correção de acentos corrompidos;
  - deteção de **lançamentos duplicados**.
- Funciona em telemóvel (navegação inferior) e no computador. Atalhos: `N` cria uma movimentação, `←` `→` mudam o mês.

## Modelo de dados (`movimentacoes`)

| campo          | tipo   | notas                                          |
|----------------|--------|------------------------------------------------|
| `data`         | string | `YYYY-MM-DD`                                   |
| `tipo`         | string | `receita` · `despesa` · `transferencia`        |
| `descricao`    | string |                                                |
| `valor`        | number | sempre positivo                                |
| `categoria`    | string | opcional; inferida da descrição se faltar      |
| `conta`        | string | opcional (conta de origem numa transferência)  |
| `contaDestino` | string | só em transferências                           |
| `status`       | string | `pago` · `previsto` (padrão: `pago`)           |
| `createdAt`    | number | timestamp em ms                                |
| `parcela`      | number | n.º da parcela (1, 2, 3…), só em parceladas    |
| `parcelas`     | number | total de parcelas                              |
| `grupo`        | string | id comum a todas as parcelas da mesma compra   |
| `valorTotal`   | number | valor total da compra parcelada                |
| `fixo`         | bool   | lançamento fixo mensal                         |
| `fixoIdx`      | number | n.º do mês dentro do fixo (0, 1, 2…)           |
| `fixoInicio`   | string | data do 1.º mês (`YYYY-MM-DD`)                 |
| `fixoAte`      | string | último mês (`YYYY-MM`), vazio = sem fim        |
| `fixoFim`      | bool   | marca o último mês de um fixo terminado        |

Os registos da versão antiga (só com `data`, `tipo`, `descricao` e `valor`) continuam a funcionar.

## Correções em relação à versão antiga

- **Editar um lançamento recorrente** gravava o mesmo documento 12 vezes. Agora a edição altera só esse lançamento.
- **Datas:** eram lidas com `new Date("YYYY-MM-DD")`, em UTC, o que podia pôr um lançamento no dia ou mês errado. Agora são tratadas como texto, sem fuso horário.
- **Gráfico de barras:** usava `Object.keys` de um array como rótulos (0, 1, 2…). Os rótulos agora são os meses.
- **Segurança da página:** as descrições eram inseridas com `innerHTML` sem *escape*, o que permitia injetar HTML. Agora são escapadas.
- **Cancelar/apagar:** apagar não pedia confirmação. Agora pede.

## 🔒 Segurança

O app exige **login com Google**. Mas quem protege os dados de verdade são as **regras do Firestore**, porque a config do Firebase é pública. Para configurar no [Firebase Console](https://console.firebase.google.com/project/controlefinanceiro-e7216):

1. **Ativar o login com Google:** em *Authentication → Sign-in method*, ative **Google**.
2. **Autorizar o domínio do app:** em *Authentication → Settings → Authorized domains*, adicione `johnathangomesdev.github.io`.
3. **Fechar o banco:** em *Firestore Database → Rules*, cole as regras de [`firestore.rules`](firestore.rules), troque `SEU_EMAIL@gmail.com` pelo seu email Google e clique em **Publicar**.

Depois do passo 3, só a conta indicada consegue ler ou alterar os dados. Qualquer outra pessoa, mesmo com o link ou com a config do Firebase, recebe "permission denied".

## Correr localmente

```bash
npx serve .      # ou qualquer servidor estático
```
