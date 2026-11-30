import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Movimento, type Produto, type Unidade } from '../lib/api';
import { hora, lerQuantidade, lerReais, paraCampoReais, quantidade, reais } from '../lib/formato';

const TIPO: Record<Movimento['tipo'], string> = { entrada: 'Entrada', venda: 'Venda', cancelamento: 'Cancelamento', ajuste: 'Ajuste' };

export function Produtos({ dona }: { dona: boolean }) {
  const [busca, setBusca] = useState('');
  const [lista, setLista] = useState<Produto[]>([]);
  const [editando, setEditando] = useState<Produto | 'novo' | null>(null);
  const [estoque, setEstoque] = useState<Produto | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    api<Produto[]>(`/produtos?busca=${encodeURIComponent(busca.trim())}&inativos=${dona}`).then(setLista).catch((e: Error) => setErro(e.message));
  }, [busca, dona]);
  useEffect(() => {
    const t = setTimeout(carregar, 180);
    return () => clearTimeout(t);
  }, [carregar]);

  const baixos = lista.filter((p) => p.baixo).length;

  return (
    <div className="produtos">
      <header className="topo">
        <div>
          <h1>Produtos</h1>
          <p className="muted">{lista.length} produtos{baixos > 0 && <span className="alerta">, {baixos} com estoque baixo</span>}</p>
        </div>
        {dona && <button className="botao" type="button" onClick={() => setEditando('novo')}>Novo produto</button>}
      </header>
      <input className="busca" aria-label="Buscar produto" placeholder="Buscar por nome, código ou categoria" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {erro && <p className="erro" role="alert">{erro}</p>}
      <table className="tabela">
        <thead>
          <tr>
            <th>Produto</th>
            <th className="num">Preço</th>
            <th className="num">Estoque</th>
            {dona && <th aria-label="Ações" />}
          </tr>
        </thead>
        <tbody>
          {lista.map((p) => (
            <tr key={p.id} className={p.ativo ? '' : 'inativo'}>
              <td>
                <strong>{p.nome}</strong>
                <small className="muted">{[p.categoria, p.codigo].filter(Boolean).join(' · ') || ' '}</small>
              </td>
              <td className="num">{reais(p.preco)}{p.unidade === 'm' && '/m'}</td>
              <td className={`num${p.baixo ? ' baixo' : ''}`}>
                {quantidade(p.estoque, p.unidade)}
                {p.baixo && <small>abaixo do mínimo</small>}
              </td>
              {dona && (
                <td className="acoes">
                  <button type="button" className="link" onClick={() => setEstoque(p)}>Estoque</button>
                  <button type="button" className="link" onClick={() => setEditando(p)}>Editar</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {editando && (
        <FormProduto
          produto={editando === 'novo' ? null : editando}
          onFechar={() => setEditando(null)}
          onSalvo={() => {
            setEditando(null);
            carregar();
          }}
        />
      )}
      {estoque && (
        <Estoque
          produto={estoque}
          onFechar={() => setEstoque(null)}
          onMudou={(p) => {
            setEstoque(p);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function FormProduto({ produto, onFechar, onSalvo }: { produto: Produto | null; onFechar: () => void; onSalvo: () => void }) {
  const [nome, setNome] = useState(produto?.nome ?? '');
  const [codigo, setCodigo] = useState(produto?.codigo ?? '');
  const [categoria, setCategoria] = useState(produto?.categoria ?? '');
  const [unidade, setUnidade] = useState<Unidade>(produto?.unidade ?? 'un');
  const [preco, setPreco] = useState(produto ? paraCampoReais(produto.preco) : '');
  const [custo, setCusto] = useState(produto?.custo != null ? paraCampoReais(produto.custo) : '');
  const [minimo, setMinimo] = useState(produto ? String(produto.estoque_minimo / 1000).replace('.', ',') : '');
  const [inicial, setInicial] = useState('');
  const [ativo, setAtivo] = useState(produto?.ativo ?? true);
  const [erro, setErro] = useState('');

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const p = lerReais(preco);
    if (p === null) return setErro('Preço inválido.');
    const c = custo ? lerReais(custo) : null;
    if (custo && c === null) return setErro('Custo inválido.');
    const m = minimo ? lerQuantidade(minimo, unidade) : 0;
    if (minimo && minimo !== '0' && m === null) return setErro('Estoque mínimo inválido.');
    const ini = inicial ? lerQuantidade(inicial, unidade) : 0;
    if (inicial && ini === null) return setErro('Estoque inicial inválido.');
    const body = { nome, codigo: codigo || null, categoria: categoria || null, unidade, preco: p, custo: c, estoque_minimo: m ?? 0, ativo, ...(produto ? {} : { estoque_inicial: ini ?? 0 }) };
    try {
      await api(produto ? `/produtos/${produto.id}` : '/produtos', { method: produto ? 'PUT' : 'POST', body });
      onSalvo();
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  return (
    <div className="fundo" onClick={onFechar}>
      <form className="painel" role="dialog" aria-label={produto ? 'Editar produto' : 'Novo produto'} onSubmit={salvar} onClick={(e) => e.stopPropagation()}>
        <header className="painel-topo">
          <h2>{produto ? 'Editar produto' : 'Novo produto'}</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={onFechar}>×</button>
        </header>
        <label className="campo">
          <span>Nome</span>
          <input required minLength={2} maxLength={120} autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Fita de cetim 10 mm" />
        </label>
        <div className="duas">
          <label className="campo">
            <span>Código (opcional)</span>
            <input value={codigo} maxLength={40} onChange={(e) => setCodigo(e.target.value)} placeholder="Bipe ou digite" />
          </label>
          <label className="campo">
            <span>Categoria</span>
            <input value={categoria} maxLength={60} onChange={(e) => setCategoria(e.target.value)} placeholder="Linhas, Fitas…" />
          </label>
        </div>
        <div className="campo">
          <span>Vende por</span>
          <div className="atalhos" role="group" aria-label="Vende por">
            <button type="button" className="chip" aria-pressed={unidade === 'un'} disabled={!!produto} onClick={() => setUnidade('un')}>Unidade</button>
            <button type="button" className="chip" aria-pressed={unidade === 'm'} disabled={!!produto} onClick={() => setUnidade('m')}>Metro</button>
          </div>
        </div>
        <div className="duas">
          <label className="campo">
            <span>Preço {unidade === 'm' ? 'do metro' : 'da unidade'} (R$)</span>
            <input required inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="0,00" />
          </label>
          <label className="campo">
            <span>Custo (opcional)</span>
            <input inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} placeholder="0,00" />
          </label>
        </div>
        <div className="duas">
          <label className="campo">
            <span>Avisar quando tiver menos de ({unidade})</span>
            <input inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} placeholder="0" />
          </label>
          {!produto && (
            <label className="campo">
              <span>Estoque inicial ({unidade})</span>
              <input inputMode="decimal" value={inicial} onChange={(e) => setInicial(e.target.value)} placeholder="0" />
            </label>
          )}
        </div>
        {produto && (
          <label className="marcar">
            <input type="checkbox" checked={!ativo} onChange={(e) => setAtivo(!e.target.checked)} /> Fora de linha (some do caixa)
          </label>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="botao" type="submit">Salvar produto</button>
      </form>
    </div>
  );
}

function Estoque({ produto, onFechar, onMudou }: { produto: Produto; onFechar: () => void; onMudou: (p: Produto) => void }) {
  const [tipo, setTipo] = useState<'entrada' | 'ajuste'>('entrada');
  const [qtd, setQtd] = useState('');
  const [sinal, setSinal] = useState<1 | -1>(-1);
  const [motivo, setMotivo] = useState('');
  const [hist, setHist] = useState<Movimento[]>([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    api<Movimento[]>(`/produtos/${produto.id}/movimentos`).then(setHist).catch(() => setHist([]));
  }, [produto]);

  const lancar = async (e: FormEvent) => {
    e.preventDefault();
    const q = lerQuantidade(qtd, produto.unidade);
    if (!q) return setErro('Quantidade inválida.');
    try {
      const p = await api<Produto>(`/produtos/${produto.id}/movimentos`, {
        method: 'POST',
        body: { tipo, quantidade: tipo === 'entrada' ? q : q * sinal, motivo: motivo || null },
      });
      setQtd('');
      setMotivo('');
      setErro('');
      onMudou(p);
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  return (
    <div className="fundo" onClick={onFechar}>
      <section className="painel" role="dialog" aria-label={`Estoque de ${produto.nome}`} onClick={(e) => e.stopPropagation()}>
        <header className="painel-topo">
          <div>
            <h2>{produto.nome}</h2>
            <p className="muted">Tem {quantidade(produto.estoque, produto.unidade)}</p>
          </div>
          <button type="button" className="fechar" aria-label="Fechar" onClick={onFechar}>×</button>
        </header>
        <form onSubmit={lancar}>
          <div className="atalhos" role="group" aria-label="Tipo">
            <button type="button" className="chip" aria-pressed={tipo === 'entrada'} onClick={() => setTipo('entrada')}>Chegou mercadoria</button>
            <button type="button" className="chip" aria-pressed={tipo === 'ajuste'} onClick={() => setTipo('ajuste')}>Ajuste</button>
          </div>
          {tipo === 'ajuste' && (
            <div className="atalhos" role="group" aria-label="Sentido do ajuste">
              <button type="button" className="chip" aria-pressed={sinal === -1} onClick={() => setSinal(-1)}>Tirar</button>
              <button type="button" className="chip" aria-pressed={sinal === 1} onClick={() => setSinal(1)}>Somar</button>
            </div>
          )}
          <div className="duas">
            <label className="campo">
              <span>Quantidade ({produto.unidade})</span>
              <input inputMode="decimal" autoFocus value={qtd} onChange={(e) => setQtd(e.target.value)} />
            </label>
            <label className="campo">
              <span>{tipo === 'ajuste' ? 'Motivo' : 'Observação'}</span>
              <input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder={tipo === 'ajuste' ? 'Perda, contagem…' : 'Fornecedor, nota…'} />
            </label>
          </div>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <button className="botao" type="submit">Lançar</button>
        </form>
        <h3 className="secao">Histórico</h3>
        <ul className="historico">
          {hist.map((m) => (
            <li key={m.id}>
              <span>{new Date(m.em).toLocaleDateString('pt-BR')} {hora(m.em)}</span>
              <span>{TIPO[m.tipo]}{m.motivo ? `: ${m.motivo}` : ''}</span>
              <span className={m.quantidade < 0 ? 'menos' : 'mais'}>{m.quantidade > 0 ? '+' : ''}{quantidade(m.quantidade, produto.unidade)}</span>
              <span className="muted">= {quantidade(m.saldo, produto.unidade)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
