# Meu Cantinho PDV

Caixa e estoque da **Meu Cantinho**, loja de aviamentos. Roda no navegador do computador do balcão e do celular.

Contexto completo do projeto (regras, decisões, próximos passos): [docs/CONTEXTO.md](docs/CONTEXTO.md).

## O que já funciona

| Área | O que faz |
|---|---|
| Caixa | Busca por nome ou código (aceita leitor de código de barras); comanda com quantidade por **unidade ou metro** (1,5 m de fita); desconto; pagamento em **uma ou mais formas** (dinheiro, Pix, débito, crédito) com troco só do dinheiro; CPF na nota opcional |
| Produtos | Cadastro com código, categoria, unidade, preço, custo e estoque mínimo; entrada de mercadoria e ajuste com motivo; histórico de cada movimento de estoque |
| Vendas | Histórico por dia; cancelamento com motivo que **devolve o estoque** (venda nunca se apaga) |
| Fechamento | Abertura com fundo de troco; fechamento com conferência do dinheiro contado × esperado; relatório do dia (total por forma, ticket médio, mais vendidos, o que comprar) |
| Acesso | Perfis **dona** (tudo) e **caixa** (só vende); senha Argon2, bloqueio após 5 tentativas |

Regras de dinheiro: valores em centavos inteiros e quantidades em milésimos (`1,5 m` = `1500`), para nunca errar arredondamento.

## Rodando localmente

```bash
# backend
cd backend
pip install -r requirements-dev.txt
cp .env.example .env              # preencha SECRET_KEY
python -m app.cli criar-usuario --loja "Meu Cantinho" --nome "Maria" --email maria@exemplo.com
python -m app.cli exemplo --email maria@exemplo.com   # 10 aviamentos de exemplo (opcional)
uvicorn app.main:app --reload --port 8000
python -m pytest                  # testes

# frontend (outro terminal)
cd frontend
npm install
npm run dev                       # http://localhost:5173 (as chamadas /api vão para o backend)
npm test
```

## Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2, Postgres (SQLite em desenvolvimento)
- **Frontend:** React 19 + TypeScript + Vite, CSS próprio, fontes Young Serif e Figtree
- **Qualidade:** pytest e Vitest + React Testing Library; GitHub Actions e SonarQube em todo PR

## Estrutura

```
backend/app/
  models.py     Loja, Usuario, Produto, Movimento, Caixa, Venda, ItemVenda, Pagamento, Auditoria
  regras.py     dinheiro, troco e quantidade (funções puras, com testes)
  routers/      auth, produtos, vendas (caixa, vendas e relatório)
  cli.py        cria usuário e carrega produtos de exemplo
frontend/src/
  screens/      Caixa, Produtos, Vendas, Fechamento
  lib/          cliente da API e formatação (com testes)
docs/CONTEXTO.md  contexto para retomar o projeto
```
