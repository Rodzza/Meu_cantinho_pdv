import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, type Caixa as CaixaT, type Forma, type Produto, type Venda } from '../lib/api';
import { FORMAS, conta, lerQuantidade, lerReais, paraCampoReais, quantidade, reais, totalItem } from '../lib/formato';

interface Linha {
  produto: Produto;
  qtd: number; // milésimos
}

/** Tela de caixa: busca (digitando ou bipando o código), comanda, desconto e pagamento. */
export function Caixa() {
  const [caixa, setCaixa] = useState<CaixaT | null | undefined>(undefined);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    api<CaixaT | null>('/caixa').then(setCaixa).catch((e: Error) => setErro(e.message));
  }, []);
  useEffect(carregar, [carregar]);

  if (caixa === undefined) return <p className="muted">{erro || 'Carregando…'}</p>;
  if (caixa === null) return <AbrirCaixa onAberto={setCaixa} />;
  return <Balcao onVenda={carregar} />;
}

function AbrirCaixa({ onAberto }: { onAberto: (c: CaixaT) => void }) {
  const [fundo, setFundo] = useState('');
  const [erro, setErro] = useState('');
  const abrir = async (e: FormEvent) => {
    e.preventDefault();
    const v = fundo ? lerReais(fundo) : 0;
    if (v === null) return setErro('Valor inválido.');
    try {
      onAberto(await api<CaixaT>('/caixa/abrir', { method: 'POST', body: { fundo: v } }));
    } catch (err) {
      setErro((err as Error).message);
    }
  };
  return (
    <form className="abrir etiqueta" onSubmit={abrir}>
      <h1>Abrir o caixa</h1>
      <p className="muted">Conte o dinheiro que fica na gaveta para troco. Ele entra na conferência do fechamento.</p>
      <label className="campo">
        <span>Fundo de troco (R$)</span>
        <input inputMode="decimal" autoFocus placeholder="0,00" value={fundo} onChange={(e) => setFundo(e.target.value)} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button className="botao" type="submit">Abrir caixa</button>
    </form>
  );
}

function Balcao({ onVenda }: { onVenda: () => void }) {
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState<Produto[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [medindo, setMedindo] = useState<Produto | null>(null);
  const [desconto, setDesconto] = useState('');
  const [recebendo, setRecebendo] = useState(false);
  const [feita, setFeita] = useState<Venda | null>(null);
  const [erro, setErro] = useState('');
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api<Produto[]>(`/produtos?busca=${encodeURIComponent(busca.trim())}&limite=40`)
        .then(setAchados)
        .catch((e: Error) => setErro(e.message));
    }, busca ? 180 : 0);
    return () => clearTimeout(t);
  }, [busca]);

  const subtotal = useMemo(() => linhas.reduce((s, l) => s + totalItem(l.produto.preco, l.qtd), 0), [linhas]);
  const desc = lerReais(desconto) ?? 0;
  const total = Math.max(subtotal - desc, 0);

  const adicionar = (p: Produto, qtd?: number) => {
    setErro('');
    if (p.unidade === 'm' && qtd === undefined) return setMedindo(p);
    const q = qtd ?? 1000;
    setLinhas((ls) => {
      const i = ls.findIndex((l) => l.produto.id === p.id);
      if (i < 0) return [...ls, { produto: p, qtd: q }];
      return ls.map((l, k) => (k === i ? { ...l, qtd: l.qtd + q } : l));
    });
    setBusca('');
    campo.current?.focus();
  };

  const mudarQtd = (id: number, q: number) => setLinhas((ls) => ls.map((l) => (l.produto.id === id ? { ...l, qtd: q } : l)));
  const tirar = (id: number) => setLinhas((ls) => ls.filter((l) => l.produto.id !== id));

  const enter = (e: FormEvent) => {
    e.preventDefault();
    const exato = achados.find((p) => p.codigo && p.codigo === busca.trim());
    const alvo = exato ?? (achados.length === 1 ? achados[0] : undefined);
    if (alvo) adicionar(alvo);
  };

  const novaVenda = () => {
    setFeita(null);
    setLinhas([]);
    setDesconto('');
    setRecebendo(false);
    onVenda();
    setTimeout(() => campo.current?.focus(), 0);
  };

  if (feita) {
    return (
      <div className="pronto etiqueta" role="status">
        <p className="pronto-num">Venda nº {feita.numero}</p>
        <p className="pronto-total">{reais(feita.total)}</p>
        {feita.troco > 0 ? <p className="pronto-troco">Troco: {reais(feita.troco)}</p> : <p className="muted">Sem troco</p>}
        <p className="muted pequeno">{feita.pagamentos.map((p) => `${FORMAS[p.forma]} ${reais(p.valor)}`).join(' | ')}</p>
        <button className="botao" type="button" autoFocus onClick={novaVenda}>Nova venda</button>
      </div>
    );
  }

  return (
    <div className="balcao">
      <section className="prateleira" aria-label="Produtos">
        <form onSubmit={enter}>
          <input
            ref={campo}
            className="busca"
            autoFocus
            aria-label="Buscar produto ou bipar código"
            placeholder="Buscar produto ou bipar o código"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </form>
        <ul className="achados">
          {achados.map((p) => (
            <li key={p.id}>
              <button type="button" className="achado" disabled={p.estoque <= 0} onClick={() => adicionar(p)}>
                <span className="achado-nome">{p.nome}</span>
                <span className="achado-preco">
                  {reais(p.preco)}
                  {p.unidade === 'm' && <small>/m</small>}
                </span>
                <span className={`achado-estoque${p.baixo ? ' baixo' : ''}`}>
                  {p.estoque <= 0 ? 'Sem estoque' : `Tem ${quantidade(p.estoque, p.unidade)}`}
                </span>
              </button>
            </li>
          ))}
          {achados.length === 0 && <li className="muted">Nenhum produto com esse nome ou código.</li>}
        </ul>
      </section>

      <section className="comanda" aria-label="Comanda">
        <h2>Comanda</h2>
        {linhas.length === 0 ? (
          <p className="muted">Toque num produto ou bipe o código para começar.</p>
        ) : (
          <ul className="linhas">
            {linhas.map((l) => (
              <LinhaComanda key={l.produto.id} linha={l} onQtd={(q) => mudarQtd(l.produto.id, q)} onTirar={() => tirar(l.produto.id)} />
            ))}
          </ul>
        )}
        <div className="comanda-rodape">
          <label className="desconto">
            <span>Desconto</span>
            <input inputMode="decimal" placeholder="0,00" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
          </label>
          <div className="total">
            <span>Total</span>
            <strong>{reais(total)}</strong>
          </div>
          {desc > subtotal && <p className="erro">O desconto passa do valor da compra.</p>}
          {erro && <p className="erro" role="alert">{erro}</p>}
          <button className="botao grande" type="button" disabled={linhas.length === 0 || desc > subtotal} onClick={() => setRecebendo(true)}>
            Receber
          </button>
        </div>
      </section>

      {linhas.length > 0 && (
        <div className="barra-total" aria-hidden="true">
          <span>
            {linhas.length} {linhas.length === 1 ? 'item' : 'itens'} · <strong>{reais(total)}</strong>
          </span>
          <button type="button" className="botao" tabIndex={-1} disabled={desc > subtotal} onClick={() => setRecebendo(true)}>
            Receber
          </button>
        </div>
      )}

      {medindo && (
        <Medir
          produto={medindo}
          onFechar={() => setMedindo(null)}
          onOk={(q) => {
            adicionar(medindo, q);
            setMedindo(null);
          }}
        />
      )}
      {recebendo && (
        <Receber
          total={total}
          onFechar={() => setRecebendo(false)}
          onPago={async (pagamentos, cpf) => {
            const v = await api<Venda>('/vendas', {
              method: 'POST',
              body: { itens: linhas.map((l) => ({ produto_id: l.produto.id, quantidade: l.qtd })), desconto: desc, pagamentos, cpf: cpf || null },
            });
            setFeita(v);
          }}
        />
      )}
    </div>
  );
}

function LinhaComanda({ linha, onQtd, onTirar }: { linha: Linha; onQtd: (q: number) => void; onTirar: () => void }) {
  const { produto: p, qtd } = linha;
  const [texto, setTexto] = useState(String(qtd / 1000).replace('.', ','));
  useEffect(() => setTexto(String(qtd / 1000).replace('.', ',')), [qtd]);
  const passou = qtd > p.estoque;
  return (
    <li className={passou ? 'linha passou' : 'linha'}>
      <span className="linha-nome">
        {p.nome}
        <small className="muted">
          {reais(p.preco)}
          {p.unidade === 'm' ? '/m' : ' cada'}
        </small>
      </span>
      <span className="linha-qtd">
        {p.unidade === 'un' && (
          <button type="button" className="mais-menos" aria-label={`Menos ${p.nome}`} onClick={() => (qtd > 1000 ? onQtd(qtd - 1000) : onTirar())}>−</button>
        )}
        <input
          aria-label={`Quantidade de ${p.nome}`}
          inputMode="decimal"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => {
            const q = lerQuantidade(texto, p.unidade);
            if (q) onQtd(q);
            else setTexto(String(qtd / 1000).replace('.', ','));
          }}
        />
        {p.unidade === 'm' ? <small>m</small> : (
          <button type="button" className="mais-menos" aria-label={`Mais ${p.nome}`} onClick={() => onQtd(qtd + 1000)}>+</button>
        )}
      </span>
      <span className="linha-total">{reais(totalItem(p.preco, qtd))}</span>
      <button type="button" className="tirar" aria-label={`Tirar ${p.nome}`} onClick={onTirar}>×</button>
      {passou && <span className="linha-aviso">Só tem {quantidade(p.estoque, p.unidade)}</span>}
    </li>
  );
}

function Medir({ produto, onOk, onFechar }: { produto: Produto; onOk: (q: number) => void; onFechar: () => void }) {
  const [texto, setTexto] = useState('');
  const q = lerQuantidade(texto, 'm');
  return (
    <div className="fundo" onClick={onFechar}>
      <form
        className="painel"
        role="dialog"
        aria-label={`Quantos metros de ${produto.nome}`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (q) onOk(q);
        }}
      >
        <h2>{produto.nome}</h2>
        <p className="muted">{reais(produto.preco)} o metro · tem {quantidade(produto.estoque, 'm')}</p>
        <div className="atalhos">
          {['0,5', '1', '1,5', '2', '3', '5'].map((m) => (
            <button key={m} type="button" className="chip" onClick={() => setTexto(m)}>{m} m</button>
          ))}
        </div>
        <label className="campo">
          <span>Metros</span>
          <input inputMode="decimal" autoFocus placeholder="Ex.: 1,5" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <p className="medir-total">{q ? reais(totalItem(produto.preco, q)) : ' '}</p>
        <button className="botao" type="submit" disabled={!q}>Pôr na comanda</button>
      </form>
    </div>
  );
}

function Receber({ total, onPago, onFechar }: { total: number; onPago: (p: { forma: Forma; valor: number }[], cpf: string) => Promise<void>; onFechar: () => void }) {
  const [pagos, setPagos] = useState<{ forma: Forma; valor: number }[]>([]);
  const [forma, setForma] = useState<Forma>('dinheiro');
  const [valor, setValor] = useState(paraCampoReais(total));
  const [cpf, setCpf] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const c = conta(total, pagos);

  const lancar = () => {
    const v = lerReais(valor);
    if (!v) return setErro('Valor inválido.');
    setErro('');
    const novos = [...pagos, { forma, valor: v }];
    setPagos(novos);
    const resto = conta(total, novos).falta;
    setValor(resto ? paraCampoReais(resto) : '');
  };

  const confirmar = async () => {
    setEnviando(true);
    setErro('');
    try {
      await onPago(pagos, cpf);
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  };

  return (
    <div className="fundo" onClick={onFechar}>
      <section className="painel" role="dialog" aria-label="Receber pagamento" onClick={(e) => e.stopPropagation()}>
        <header className="painel-topo">
          <h2>Receber {reais(total)}</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={onFechar}>×</button>
        </header>
        {c.falta > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lancar();
            }}
          >
            <div className="atalhos" role="group" aria-label="Forma de pagamento">
              {(Object.keys(FORMAS) as Forma[]).map((f) => (
                <button key={f} type="button" className="chip" aria-pressed={forma === f} onClick={() => setForma(f)}>{FORMAS[f]}</button>
              ))}
            </div>
            <div className="lancar">
              <label className="campo">
                <span>{forma === 'dinheiro' ? 'Valor entregue pelo cliente' : 'Valor'}</span>
                <input inputMode="decimal" autoFocus value={valor} onChange={(e) => setValor(e.target.value)} />
              </label>
              <button className="botao secundario" type="submit">Lançar</button>
            </div>
          </form>
        )}
        {pagos.length > 0 && (
          <ul className="pagos">
            {pagos.map((p, i) => (
              <li key={i}>
                <span>{FORMAS[p.forma]}</span>
                <span>{reais(p.valor)}</span>
                <button type="button" className="tirar" aria-label="Tirar pagamento" onClick={() => setPagos(pagos.filter((_, k) => k !== i))}>×</button>
              </li>
            ))}
          </ul>
        )}
        <div className="saldo">
          {c.falta > 0 ? <p>Falta <strong>{reais(c.falta)}</strong></p> : <p className="troco">Troco <strong>{reais(c.troco)}</strong></p>}
        </div>
        {c.cartaoPassou && <p className="erro">Pix e cartão passam do total. Troco só sai em dinheiro.</p>}
        <label className="campo">
          <span>CPF na nota (opcional)</span>
          <input inputMode="numeric" value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00" />
        </label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="botao grande" type="button" disabled={c.falta > 0 || c.cartaoPassou || enviando} onClick={() => void confirmar()}>
          {enviando ? 'Registrando…' : 'Concluir venda'}
        </button>
      </section>
    </div>
  );
}
