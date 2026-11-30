import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Caixa, type Forma, type Relatorio } from '../lib/api';
import { FORMAS, hojeIso, hora, lerReais, quantidade, reais } from '../lib/formato';

/** Fechamento do caixa (conferência do dinheiro) e relatório do dia. Só a dona. */
export function Fechamento() {
  const [caixa, setCaixa] = useState<Caixa | null>(null);
  const [fechado, setFechado] = useState<Caixa | null>(null);
  const [rel, setRel] = useState<Relatorio | null>(null);
  const [dia, setDia] = useState(hojeIso());
  const [contado, setContado] = useState('');
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    api<Caixa | null>('/caixa').then(setCaixa).catch((e: Error) => setErro(e.message));
    api<Relatorio>(`/relatorio?dia=${dia}`).then(setRel).catch((e: Error) => setErro(e.message));
  }, [dia]);
  useEffect(carregar, [carregar]);

  const fechar = async (e: FormEvent) => {
    e.preventDefault();
    const v = lerReais(contado);
    if (v === null) return setErro('Valor contado inválido.');
    try {
      setFechado(await api<Caixa>('/caixa/fechar', { method: 'POST', body: { contado: v } }));
      setContado('');
      carregar();
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  return (
    <div className="fechamento">
      <header className="topo">
        <h1>Fechamento</h1>
      </header>
      {erro && <p className="erro" role="alert">{erro}</p>}

      {fechado && (
        <div className={`resultado etiqueta ${fechado.diferenca === 0 ? 'certo' : 'diferente'}`} role="status">
          <h2>Caixa fechado</h2>
          <p>
            Esperado {reais(fechado.esperado)} · contado {reais(fechado.contado ?? 0)}
          </p>
          <p className="resultado-dif">
            {fechado.diferenca === 0 ? 'Bateu certinho.' : fechado.diferenca! > 0 ? `Sobrou ${reais(fechado.diferenca!)}` : `Faltou ${reais(-fechado.diferenca!)}`}
          </p>
        </div>
      )}

      {caixa ? (
        <section className="etiqueta conferir">
          <h2>Caixa aberto desde {hora(caixa.aberto_em)}</h2>
          <dl className="numeros">
            <div><dt>Vendas</dt><dd>{caixa.vendas}</dd></div>
            <div><dt>Vendido</dt><dd>{reais(caixa.total_vendido)}</dd></div>
            <div><dt>Fundo de troco</dt><dd>{reais(caixa.fundo)}</dd></div>
            <div><dt>Dinheiro esperado na gaveta</dt><dd>{reais(caixa.esperado)}</dd></div>
          </dl>
          <p className="muted pequeno">{formas(caixa.por_forma)}</p>
          <form className="lancar" onSubmit={fechar}>
            <label className="campo">
              <span>Dinheiro contado na gaveta (R$)</span>
              <input inputMode="decimal" value={contado} onChange={(e) => setContado(e.target.value)} placeholder="0,00" />
            </label>
            <button className="botao" type="submit" disabled={!contado}>Fechar caixa</button>
          </form>
        </section>
      ) : (
        !fechado && <p className="muted">O caixa está fechado. Abra pela tela Caixa para começar o dia.</p>
      )}

      <section className="relatorio">
        <div className="topo">
          <h2>Relatório do dia</h2>
          <label className="campo campo-dia">
            <span className="oculto">Dia</span>
            <input type="date" value={dia} max={hojeIso()} onChange={(e) => setDia(e.target.value)} />
          </label>
        </div>
        {rel && (
          <>
            <dl className="numeros">
              <div><dt>Total vendido</dt><dd>{reais(rel.total)}</dd></div>
              <div><dt>Vendas</dt><dd>{rel.vendas}{rel.canceladas > 0 && <small> (+{rel.canceladas} canceladas)</small>}</dd></div>
              <div><dt>Ticket médio</dt><dd>{reais(rel.ticket_medio)}</dd></div>
            </dl>
            <p className="muted pequeno">{formas(rel.por_forma) || 'Sem vendas.'}</p>
            {rel.mais_vendidos.length > 0 && (
              <>
                <h3 className="secao">Mais vendidos</h3>
                <table className="tabela">
                  <tbody>
                    {rel.mais_vendidos.map((m) => (
                      <tr key={m.produto_id}>
                        <td>{m.nome}</td>
                        <td className="num">{quantidade(m.quantidade, m.unidade)}</td>
                        <td className="num">{reais(m.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {rel.estoque_baixo.length > 0 && (
              <>
                <h3 className="secao">Comprar logo</h3>
                <ul className="repor">
                  {rel.estoque_baixo.map((p) => (
                    <li key={p.id}>
                      <span>{p.nome}</span>
                      <span className="baixo">tem {quantidade(p.estoque, p.unidade)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

const formas = (pf: Partial<Record<Forma, number>>) =>
  (Object.entries(pf) as [Forma, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([f, v]) => `${FORMAS[f]} ${reais(v)}`)
    .join(' | ');
