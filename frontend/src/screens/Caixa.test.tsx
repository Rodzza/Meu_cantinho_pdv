import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Caixa } from './Caixa';

const produtos = [
  { id: 1, codigo: '789', nome: 'Linha grande', categoria: 'Linhas', unidade: 'un', preco: 600, custo: null, estoque: 10000, estoque_minimo: 0, ativo: true, baixo: false },
  { id: 2, codigo: 'FITA', nome: 'Fita de cetim', categoria: 'Fitas', unidade: 'm', preco: 150, custo: null, estoque: 20000, estoque_minimo: 0, ativo: true, baixo: false },
];
const caixa = { id: 1, aberto_em: '2026-11-30T12:00:00Z', fundo: 5000, fechado_em: null, contado: null, esperado: 5000, diferenca: null, vendas: 0, total_vendido: 0, por_forma: {} };

let enviado: unknown = null;

beforeEach(() => {
  enviado = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
      if (url.endsWith('/caixa')) return json(caixa);
      if (url.includes('/produtos')) return json(produtos);
      if (url.endsWith('/vendas') && init?.method === 'POST') {
        enviado = JSON.parse(String(init.body));
        return json({ id: 9, numero: 7, subtotal: 1425, desconto: 0, total: 1425, troco: 575, cpf: null, status: 'concluida', motivo_cancelamento: null, em: '2026-11-30T12:05:00Z', itens: [], pagamentos: [{ forma: 'dinheiro', valor: 1425 }] }, 201);
      }
      return json({ detail: 'não esperado' }, 404);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('Caixa', () => {
  it('vende por unidade e por metro, recebe em dinheiro e mostra o troco', async () => {
    const u = userEvent.setup();
    render(<Caixa />);
    await u.click(await screen.findByRole('button', { name: /Linha grande/ }));
    await u.click(screen.getByRole('button', { name: 'Mais Linha grande' }));

    await u.click(screen.getByRole('button', { name: /Fita de cetim/ }));
    const metros = screen.getByRole('dialog', { name: /metros de Fita de cetim/ });
    await u.type(screen.getByLabelText('Metros'), '1,5');
    expect(metros).toHaveTextContent('R$ 2,25');
    await u.click(screen.getByRole('button', { name: 'Pôr na comanda' }));

    expect(within(screen.getByRole('region', { name: 'Comanda' })).getByText('R$ 14,25')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Receber' }));
    const valor = screen.getByLabelText('Valor entregue pelo cliente');
    await u.clear(valor);
    await u.type(valor, '20');
    await u.click(screen.getByRole('button', { name: 'Lançar' }));
    expect(screen.getByText('R$ 5,75')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Concluir venda' }));

    await waitFor(() => expect(screen.getByText('Venda nº 7')).toBeInTheDocument());
    expect(screen.getByText('Troco: R$ 5,75')).toBeInTheDocument();
    expect(enviado).toEqual({
      itens: [{ produto_id: 1, quantidade: 2000 }, { produto_id: 2, quantidade: 1500 }],
      desconto: 0,
      pagamentos: [{ forma: 'dinheiro', valor: 2000 }],
      cpf: null,
    });
  });

  it('não deixa concluir com falta de pagamento', async () => {
    const u = userEvent.setup();
    render(<Caixa />);
    await u.click(await screen.findByRole('button', { name: /Linha grande/ }));
    await u.click(screen.getByRole('button', { name: 'Receber' }));
    const valor = screen.getByLabelText('Valor entregue pelo cliente');
    await u.clear(valor);
    await u.type(valor, '4');
    await u.click(screen.getByRole('button', { name: 'Lançar' }));
    expect(screen.getByText(/Falta/)).toHaveTextContent('R$ 2,00');
    expect(screen.getByRole('button', { name: 'Concluir venda' })).toBeDisabled();
  });
});
