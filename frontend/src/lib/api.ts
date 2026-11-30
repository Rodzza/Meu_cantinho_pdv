/** Cliente da API. O token fica no aparelho e expira no servidor (12 h). */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
const KEY = 'cantinho.sessao';

export interface Sessao {
  token: string;
  nome: string;
  loja: string;
  papel: 'dona' | 'caixa';
}

export const lerSessao = (): Sessao | null => {
  try {
    const s = localStorage.getItem(KEY);
    return s ? (JSON.parse(s) as Sessao) : null;
  } catch {
    return null;
  }
};
export const salvarSessao = (s: Sessao | null) => {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* sem armazenamento: sessão só na memória */
  }
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let aoExpirar: () => void = () => {};
export const quandoSessaoExpirar = (f: () => void) => {
  aoExpirar = f;
};

function mensagem(corpo: unknown, status: number): string {
  const d = (corpo as { detail?: unknown })?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0]?.msg) return String(d[0].msg).replace(/^Value error, /, '');
  if (status >= 500) return 'O servidor não respondeu. Tente de novo em instantes.';
  return 'Não deu certo. Confira os dados e tente de novo.';
}

export async function api<T>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> {
  const sessao = lerSessao();
  let r: Response;
  try {
    r = await fetch(`${BASE}${caminho}`, {
      method: opcoes.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(sessao ? { Authorization: `Bearer ${sessao.token}` } : {}) },
      body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body),
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor. Confira a internet.');
  }
  const corpo = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.status === 401 && sessao) {
    salvarSessao(null);
    aoExpirar();
  }
  if (!r.ok) throw new ApiError(r.status, mensagem(corpo, r.status));
  return corpo as T;
}

// Valores em centavos; quantidades em milésimos (1,5 m = 1500; 3 un = 3000).
export type Unidade = 'un' | 'm';
export type Forma = 'dinheiro' | 'pix' | 'debito' | 'credito';

export interface Produto {
  id: number;
  codigo: string | null;
  nome: string;
  categoria: string | null;
  unidade: Unidade;
  preco: number;
  custo: number | null;
  estoque: number;
  estoque_minimo: number;
  ativo: boolean;
  baixo: boolean;
}

export interface Movimento {
  id: number;
  tipo: 'entrada' | 'venda' | 'cancelamento' | 'ajuste';
  quantidade: number;
  saldo: number;
  venda_id: number | null;
  motivo: string | null;
  em: string;
}

export interface ItemVenda {
  produto_id: number;
  nome: string;
  unidade: Unidade;
  quantidade: number;
  preco: number;
  total: number;
}

export interface Venda {
  id: number;
  numero: number;
  subtotal: number;
  desconto: number;
  total: number;
  troco: number;
  cpf: string | null;
  status: 'concluida' | 'cancelada';
  motivo_cancelamento: string | null;
  em: string;
  itens: ItemVenda[];
  pagamentos: { forma: Forma; valor: number }[];
}

export interface Caixa {
  id: number;
  aberto_em: string;
  fundo: number;
  fechado_em: string | null;
  contado: number | null;
  esperado: number;
  diferenca: number | null;
  vendas: number;
  total_vendido: number;
  por_forma: Partial<Record<Forma, number>>;
}

export interface Relatorio {
  dia: string;
  vendas: number;
  canceladas: number;
  total: number;
  ticket_medio: number;
  por_forma: Partial<Record<Forma, number>>;
  mais_vendidos: { produto_id: number; nome: string; unidade: Unidade; quantidade: number; total: number }[];
  estoque_baixo: Produto[];
}
