/** Dinheiro em centavos e quantidade em milésimos, como a API guarda. */
import type { Forma, Unidade } from './api';

export const reais = (centavos: number): string =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');

/** "1.234,56", "6", "R$ 0,5" → centavos; null se não for valor. */
export function lerReais(texto: string): number | null {
  const t = texto.replace(/[R$\s]/g, '');
  if (!t) return null;
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return null;
  return Math.round(Number(normal) * 100);
}

export const paraCampoReais = (centavos: number): string => (centavos / 100).toFixed(2).replace('.', ',');

/** "1,5" → 1500 (milésimos). Unidade aceita só inteiros; metro aceita até 3 casas. */
export function lerQuantidade(texto: string, unidade: Unidade): number | null {
  const t = texto.trim().replace(',', '.');
  const ok = unidade === 'un' ? /^\d+$/.test(t) : /^\d+(\.\d{1,3})?$/.test(t);
  if (!ok) return null;
  const mil = Math.round(Number(t) * 1000);
  return mil > 0 ? mil : null;
}

/** 1500, 'm' → "1,5 m"; 3000, 'un' → "3 un". */
export function quantidade(mil: number, unidade: Unidade): string {
  const n = (mil / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return `${n} ${unidade}`;
}

/** Igual ao servidor: preço × quantidade, arredondado ao centavo. */
export const totalItem = (preco: number, mil: number): number => Math.floor((preco * mil + 500) / 1000);

export const FORMAS: Record<Forma, string> = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito' };

export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function hojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Quanto falta e o troco, com a mesma regra do servidor (troco só do dinheiro). */
export function conta(total: number, pagos: { forma: Forma; valor: number }[]) {
  const outros = pagos.filter((p) => p.forma !== 'dinheiro').reduce((s, p) => s + p.valor, 0);
  const dinheiro = pagos.filter((p) => p.forma === 'dinheiro').reduce((s, p) => s + p.valor, 0);
  const pago = outros + dinheiro;
  return {
    pago,
    falta: Math.max(total - pago, 0),
    troco: Math.max(pago - total, 0),
    cartaoPassou: outros > total,
  };
}
