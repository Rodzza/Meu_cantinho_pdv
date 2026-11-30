import { useEffect, useState, type FormEvent } from 'react';
import { api, lerSessao, quandoSessaoExpirar, salvarSessao, type Sessao } from './lib/api';
import { Caixa } from './screens/Caixa';
import { Fechamento } from './screens/Fechamento';
import { Produtos } from './screens/Produtos';
import { Vendas } from './screens/Vendas';

type Aba = 'caixa' | 'produtos' | 'vendas' | 'fechamento';
const ABAS: { id: Aba; rotulo: string; dona?: boolean }[] = [
  { id: 'caixa', rotulo: 'Caixa' },
  { id: 'produtos', rotulo: 'Produtos' },
  { id: 'vendas', rotulo: 'Vendas' },
  { id: 'fechamento', rotulo: 'Fechamento', dona: true },
];

export function App() {
  const [sessao, setSessao] = useState<Sessao | null>(lerSessao);
  const [aba, setAba] = useState<Aba>('caixa');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    quandoSessaoExpirar(() => {
      setSessao(null);
      setAviso('Sua sessão expirou. Entre de novo.');
    });
  }, []);

  if (!sessao) {
    return (
      <Login
        aviso={aviso}
        onEntrar={(s) => {
          salvarSessao(s);
          setSessao(s);
          setAviso('');
        }}
      />
    );
  }

  const dona = sessao.papel === 'dona';
  return (
    <div className="app">
      <header className="barra">
        <span className="marca">
          <Carretel /> {sessao.loja || 'Meu Cantinho'}
        </span>
        <nav className="abas" aria-label="Menu">
          {ABAS.filter((a) => dona || !a.dona).map((a) => (
            <button key={a.id} type="button" aria-current={aba === a.id ? 'page' : undefined} onClick={() => setAba(a.id)}>
              {a.rotulo}
            </button>
          ))}
        </nav>
        <span className="quem">
          {sessao.nome}
          <button
            type="button"
            className="link"
            onClick={() => {
              salvarSessao(null);
              setSessao(null);
            }}
          >
            Sair
          </button>
        </span>
      </header>
      <main className="conteudo">
        {aba === 'caixa' && <Caixa />}
        {aba === 'produtos' && <Produtos dona={dona} />}
        {aba === 'vendas' && <Vendas dona={dona} />}
        {aba === 'fechamento' && dona && <Fechamento />}
      </main>
    </div>
  );
}

function Login({ onEntrar, aviso }: { onEntrar: (s: Sessao) => void; aviso?: string }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      onEntrar(await api<Sessao>('/auth/login', { method: 'POST', body: { email, senha } }));
    } catch (err) {
      setErro((err as Error).message);
    }
    setEnviando(false);
  };
  return (
    <div className="login">
      <form className="etiqueta login-cartao" onSubmit={entrar} noValidate>
        <Carretel grande />
        <h1>Meu Cantinho</h1>
        <p className="muted">Caixa e estoque da loja</p>
        {aviso && <p className="aviso">{aviso}</p>}
        <label className="campo">
          <span>E-mail</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button type="submit" className="botao" disabled={enviando || !email || !senha}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}

function Carretel({ grande }: { grande?: boolean }) {
  const s = grande ? 56 : 26;
  return (
    <svg viewBox="0 0 32 32" width={s} height={s} aria-hidden="true" className="carretel">
      <rect x="6" y="3" width="20" height="4" rx="1.5" fill="#7A5230" />
      <rect x="6" y="25" width="20" height="4" rx="1.5" fill="#7A5230" />
      <rect x="9" y="7" width="14" height="18" fill="#B8344A" />
      <path d="M9 10h14M9 13h14M9 16h14M9 19h14M9 22h14" stroke="#8E2236" strokeWidth="1" />
      <path d="M23 18c4 1 5 5 3 9" fill="none" stroke="#B8344A" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
