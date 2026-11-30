# Meu Cantinho PDV: contexto do projeto

> Resumo para começar uma nova sessão. Situação em 30/11/2026.

## O que é

- **Meu Cantinho** é uma **loja de aviamentos**: linhas, agulhas, linha de crochê, fitas, botões, elásticos.
- Este projeto é o **sistema de caixa (PDV) e estoque** da loja. Funciona no navegador do computador e do celular.
- Repositório: **github.com/Rodzza/Meu_cantinho_pdv**.
- **Histórico:**
  - dez/2024: protótipo em Python de terminal no repositório `Rodzza/MeuCantinho` (`sitema_loja.py`), com catálogo fixo, carrinho, troco e CPF na nota. Tinha bugs (o pagamento nunca era chamado) e não guardava nada.
  - Existe também um fork sem código (`sistema-de-caixa-Meu-cantinho`) que serviu só de referência.
  - **30/11/2026:** este repositório (antes vazio) recebe o sistema de verdade, reescrito do zero.
- Pode virar SaaS para outras lojas pequenas. O banco já separa tudo por `loja_id`.

## Stack

O mesmo padrão do DentFlow, projeto irmão do Rodrigo:

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2, Postgres em produção e SQLite em desenvolvimento, Argon2 e JWT.
- **Frontend:** React 19, TypeScript e Vite, com CSS próprio. Pensado primeiro para o celular, mas confortável no balcão com teclado.
- **Qualidade:**
  - pytest e Vitest;
  - GitHub Actions em todo PR;
  - SonarQube antes do merge.
- **Fluxo:** branch → PR → checks → merge, com as linhas de atribuição nos commits e PRs.

## Regras de negócio (cobertas por testes)

1. **Dinheiro em centavos inteiros.** Nada de float com dinheiro.
2. **Vende por unidade ou por metro.** Fitas e elásticos saem em metro quebrado (ex.: 1,5 m), e um carretel sai por unidade. A quantidade é guardada em **milésimos** (`1,5 m` = `1500`). O valor da linha é preço × quantidade, arredondado para o centavo.
3. **Vender baixa o estoque, e cancelar devolve.** Toda mudança de estoque gera um **movimento** com motivo: entrada, venda, cancelamento ou ajuste. Assim dá para explicar qualquer número.
4. **Venda não se apaga.** Uma venda errada é **cancelada com motivo**, fica no histórico e devolve o estoque.
5. **Pagamento:** dinheiro, Pix, débito ou crédito. Uma venda pode ter **mais de uma forma** (parte em Pix, parte em dinheiro). O troco só sai do dinheiro, e o total pago nunca pode ser menor que o total da venda.
6. **Caixa do dia:** só se vende com o caixa aberto. A abertura registra o fundo de troco. No fechamento, a dona conta o dinheiro e o sistema mostra o esperado e a diferença.
7. **Estoque não fica negativo sem aviso.** A venda sem estoque é recusada com uma mensagem clara. Itens abaixo do mínimo aparecem no relatório.
8. Uma loja nunca vê dados de outra, e isso é testado.

## Funcionalidades: MVP (fase 1, em construção)

- [ ] Login (dona/caixa)
- [ ] Produtos: código, nome, categoria, unidade (un/m), preço, estoque e estoque mínimo; busca por nome ou código
- [ ] Entrada de estoque (compra do fornecedor) e ajuste com motivo
- [ ] **Tela de caixa:** busca rápida, carrinho, quantidade (inclusive em metro), desconto, pagamento em uma ou mais formas, troco
- [ ] Histórico de vendas e cancelamento com motivo
- [ ] Abertura e fechamento de caixa com conferência do dinheiro
- [ ] Relatório do dia: total por forma de pagamento, produtos mais vendidos e estoque baixo

## Próximas fases (ideias)

- Leitor de código de barras (o campo de busca já aceita digitar ou bipar o código)
- Cupom/recibo para imprimir ou mandar por WhatsApp
- Clientes e fiado (caderneta)
- Relatórios por período e margem de lucro, usando o custo do produto
- Catálogo online ou pedido pelo WhatsApp
- Nota fiscal (NFC-e): exige integração com um emissor e certificado; fica para quando a loja precisar

## Perguntas em aberto para a dona da loja

- Quantas pessoas usam o caixa? Precisa de perfis diferentes (dona e funcionária)?
- Hoje vende fiado? Emite nota fiscal?
- Quantos produtos, mais ou menos? Tem lista em planilha para importar?
- Usa leitor de código de barras ou maquininha específica?
