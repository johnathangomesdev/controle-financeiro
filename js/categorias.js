// Ícone (contorno 24×24) e cor de cada categoria, usados na adição rápida.
// Categorias novas criadas pelo utilizador usam o ícone/cor de "Outros".

const I = {
  carrinho: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21.5 8H6"/>',
  talheres: '<path d="M6 3v6a3 3 0 0 0 6 0V3"/><path d="M9 3v18"/><path d="M18 21V3c-2.2 1.2-3.5 3.8-3.5 7.5 0 2 1.3 3.5 3.5 3.5"/>',
  carro: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>',
  casa: '<path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  raio: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  gota: '<path d="M12 2.7s-6 6.6-6 11.3a6 6 0 0 0 12 0c0-4.7-6-11.3-6-11.3z"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0"/><path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r=".9"/>',
  coracao: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/><path d="M3.5 12h4l1.5-3 3 6 1.5-3h7"/>',
  bilhete: '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 7v2M14 11v2M14 15v2"/>',
  saco: '<path d="M6 7h12l1 14H5z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
  sofa: '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z"/><path d="M5 18v2M19 18v2"/>',
  comando: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".9"/><circle cx="17.5" cy="13.8" r=".9"/>',
  presente: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9"/><path d="M12 8v13"/><path d="M12 8C10 8 7 7.5 7.5 5S11 5 12 8zM12 8c2 0 5-.5 4.5-3S13 5 12 8z"/>',
  escudo: '<path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  maquina: '<rect x="4" y="2" width="16" height="20" rx="2"/><circle cx="12" cy="13" r="5"/><path d="M8 5.5h.01M11 5.5h.01"/>',
  globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/>',
  documento: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  cartao: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  pontos: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
  pasta: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  guardaChuva: '<path d="M12 3a9 9 0 0 0-9 9h18a9 9 0 0 0-9-9z"/><path d="M12 12v7a2 2 0 0 0 4 0"/>',
  mais: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'
};

export const CAT_INFO = {
  // Despesas
  "Alimentação": { icon: I.carrinho, cor: "#34d399" },
  "Refeições fora": { icon: I.talheres, cor: "#fb923c" },
  "Transporte": { icon: I.carro, cor: "#60a5fa" },
  "Habitação": { icon: I.casa, cor: "#a78bfa" },
  "Utilidades": { icon: I.raio, cor: "#fbbf24" },
  "Energia": { icon: I.raio, cor: "#fbbf24" },
  "Água": { icon: I.gota, cor: "#22d3ee" },
  "Internet": { icon: I.wifi, cor: "#38bdf8" },
  "Saúde": { icon: I.coracao, cor: "#f87171" },
  "Lazer": { icon: I.bilhete, cor: "#f472b6" },
  "Compras": { icon: I.saco, cor: "#e879f9" },
  "Casa": { icon: I.sofa, cor: "#2dd4bf" },
  "Assinaturas & Jogos": { icon: I.comando, cor: "#818cf8" },
  "Presentes": { icon: I.presente, cor: "#fb7185" },
  "Seguros": { icon: I.escudo, cor: "#94a3b8" },
  "Eletrodomésticos": { icon: I.maquina, cor: "#a3e635" },
  "Brasil / Internacional": { icon: I.globo, cor: "#4ade80" },
  "Serviços & Documentos": { icon: I.documento, cor: "#cbd5e1" },
  "Impostos & Taxas": { icon: I.percent, cor: "#f59e0b" },
  "Compras parceladas": { icon: I.cartao, cor: "#93c5fd" },
  "Cartão": { icon: I.cartao, cor: "#93c5fd" },
  "Poupança": { icon: I.escudo, cor: "#34d399" },
  "Outros": { icon: I.pontos, cor: "#94a3b8" },
  // Receitas
  "Salário": { icon: I.pasta, cor: "#34d399" },
  "Vale-Refeição": { icon: I.talheres, cor: "#fbbf24" },
  "Benefícios": { icon: I.guardaChuva, cor: "#60a5fa" },
  "Outras receitas": { icon: I.mais, cor: "#2dd4bf" }
};

export const RECEITAS = ["Salário", "Vale-Refeição", "Benefícios", "Outras receitas"];

export const catInfo = (c) => CAT_INFO[c] || CAT_INFO["Outros"];

export const catIcon = (c) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${catInfo(c).icon}</svg>`;
