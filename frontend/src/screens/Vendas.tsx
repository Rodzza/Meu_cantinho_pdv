import { useCallback, useEffect, useState } from 'react';
import { api, type Venda } from '../lib/api';
import { FORMAS, hojeIso, hora, quantidade, reais } from '../lib/formato';

export function Vendas({ dona }: { dona: boolean }) {
  const [dia, setDia] = useState(hojeIso());
  const [lista, setLista] = useState<Venda[]>([]);
  const [aberta, setAberta] = useState<number | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    api<Venda[]>(`/vendas?dia=${dia}`).then(setLista).catch((e: Error) => setErro(e.message));
  }, [dia]);
  useEffect(carregar, [carregar]);

  const cancelar = async (v: Venda) => {
    const motivo = window.prompt(`Cancelar a venda nº ${v.numero}? Diga o motivo (o estoque volta):`);
    if (!motivo) return;
    try {
      await api(`/vendas/${v.id}/cancelar`, { method: 'POST', body: { motivo } });
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const ok = lista.filter((v) => v.status === 'concluida');

  return (
    <div className="vendas">
      <header className="topo">
        <div>
          <h1>Vendas</h1>
          <p className="muted">{ok.length} vendas, {reais(ok.reduce((s, v) => s + v.total, 0))}</p>
        </div>
        <label className="campo campo-dia">
          <span className="oculto">Dia</span>
          <input type="date" value={dia} max={hojeIso()} onChange={(e) => setDia(e.target.value)} />
        </label>
      </header>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {lista.length === 0 && <p className="muted">Nenhuma venda neste dia.</p>}
      <ul className="lista-vendas">
        {lista.map((v) => (
          <li key={v.id} className={v.status === 'cancelada' ? 'cancelada' : ''}>
            <button type="button" className="venda-resumo" aria-expanded={aberta === v.id} onClick={() => setAberta(aberta === v.id ? null : v.id)}>
              <span className="venda-num">nº {v.numero}</span>
              <span>{hora(v.em)}</span>
              <span className="venda-itens">{v.itens.map((i) => i.nome).join(', ')}</span>
              <strong>{v.status === 'cancelada' ? 'Cancelada' : reais(v.total)}</strong>
            </button>
            {aberta === v.id && (
              <div className="venda-detalhe">
                <table className="tabela">
                  <tbody>
                    {v.itens.map((i) => (
                      <tr key={i.produto_id}>
                        <td>{i.nome}</td>
                        <td className="num">{quantidade(i.quantidade, i.unidade)}</td>
                        <td className="num">{reais(i.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="muted pequeno">
                  {v.desconto > 0 && `Desconto ${reais(v.desconto)} | `}
                  {v.pagamentos.map((p) => `${FORMAS[p.forma]} ${reais(p.valor)}`).join(' | ')}
                  {v.troco > 0 && ` | Troco ${reais(v.troco)}`}
                  {v.cpf && ` | CPF ${v.cpf}`}
                </p>
                {v.status === 'cancelada' && <p className="erro">Cancelada: {v.motivo_cancelamento}</p>}
                {dona && v.status === 'concluida' && (
                  <button type="button" className="link perigo" onClick={() => void cancelar(v)}>Cancelar venda</button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
