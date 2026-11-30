"""Caixa (turno), vendas e relatório do dia."""
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import auditar, so_dona, usuario_atual
from ..models import Caixa, ItemVenda, Loja, Pagamento, Produto, Usuario, Venda
from ..regras import ErroPagamento, fechar_pagamento, mostrar_quantidade, total_item
from ..schemas import AbrirCaixa, CaixaOut, Cancelamento, FecharCaixa, MaisVendido, Relatorio, VendaIn, VendaOut
from .produtos import movimentar, out

router = APIRouter(tags=["vendas"])


# ---------- Caixa ----------


def caixa_aberto(db: Session, u: Usuario) -> Caixa | None:
    return db.scalar(select(Caixa).where(Caixa.loja_id == u.loja_id, Caixa.fechado_em.is_(None)))


def resumo_caixa(db: Session, c: Caixa) -> CaixaOut:
    vendas = list(db.scalars(select(Venda).where(Venda.caixa_id == c.id, Venda.status == "concluida")))
    por_forma: dict[str, int] = {}
    for v in vendas:
        for p in v.pagamentos:
            por_forma[p.forma] = por_forma.get(p.forma, 0) + p.valor
    esperado = c.fundo + por_forma.get("dinheiro", 0)
    return CaixaOut(
        id=c.id, aberto_em=c.aberto_em, fundo=c.fundo, fechado_em=c.fechado_em, contado=c.contado,
        esperado=c.esperado if c.esperado is not None else esperado,
        diferenca=None if c.contado is None else c.contado - (c.esperado if c.esperado is not None else esperado),
        vendas=len(vendas), total_vendido=sum(v.total for v in vendas), por_forma=por_forma,
    )


@router.get("/caixa", response_model=CaixaOut | None)
def caixa_atual(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    c = caixa_aberto(db, u)
    return resumo_caixa(db, c) if c else None


@router.post("/caixa/abrir", response_model=CaixaOut, status_code=201)
def abrir(dados: AbrirCaixa, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    if caixa_aberto(db, u):
        raise HTTPException(status.HTTP_409_CONFLICT, "O caixa já está aberto.")
    c = Caixa(loja_id=u.loja_id, aberto_por=u.id, fundo=dados.fundo)
    db.add(c)
    db.flush()
    auditar(db, u, "abrir", "caixa", c.id, request)
    db.commit()
    return resumo_caixa(db, c)


@router.post("/caixa/fechar", response_model=CaixaOut)
def fechar(dados: FecharCaixa, request: Request, u: Usuario = Depends(so_dona), db: Session = Depends(get_db)):
    c = caixa_aberto(db, u)
    if not c:
        raise HTTPException(status.HTTP_409_CONFLICT, "Não há caixa aberto.")
    r = resumo_caixa(db, c)
    c.esperado, c.contado, c.observacao = r.esperado, dados.contado, dados.observacao
    c.fechado_em, c.fechado_por = datetime.now(timezone.utc), u.id
    auditar(db, u, "fechar", "caixa", c.id, request)
    db.commit()
    return resumo_caixa(db, c)


# ---------- Vendas ----------


def venda_da_loja(db: Session, u: Usuario, venda_id: int) -> Venda:
    v = db.get(Venda, venda_id)
    if not v or v.loja_id != u.loja_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Venda não encontrada.")
    return v


@router.post("/vendas", response_model=VendaOut, status_code=201)
def vender(dados: VendaIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    c = caixa_aberto(db, u)
    if not c:
        raise HTTPException(status.HTTP_409_CONFLICT, "Abra o caixa antes de vender.")

    # Junta itens repetidos do mesmo produto e trava as linhas (evita duas vendas do último carretel).
    pedidos: dict[int, int] = {}
    for i in dados.itens:
        pedidos[i.produto_id] = pedidos.get(i.produto_id, 0) + i.quantidade
    produtos = {
        p.id: p
        for p in db.scalars(select(Produto).where(Produto.id.in_(pedidos), Produto.loja_id == u.loja_id).with_for_update())
    }
    itens: list[ItemVenda] = []
    for pid, qtd in pedidos.items():
        p = produtos.get(pid)
        if not p or not p.ativo:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Produto não encontrado ou fora de linha.")
        if p.unidade == "un" and qtd % 1000:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{p.nome} é vendido por unidade inteira.")
        if qtd > p.estoque:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Estoque insuficiente de {p.nome}: tem {mostrar_quantidade(p.estoque, p.unidade)}.",
            )
        itens.append(ItemVenda(produto_id=p.id, nome=p.nome, unidade=p.unidade, quantidade=qtd, preco=p.preco, total=total_item(p.preco, qtd)))

    subtotal = sum(i.total for i in itens)
    if dados.desconto > subtotal:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "O desconto não pode passar do valor da compra.")
    total = subtotal - dados.desconto
    try:
        fech = fechar_pagamento(total, [(p.forma, p.valor) for p in dados.pagamentos]) if total else None
    except ErroPagamento as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from None

    numero = (db.scalar(select(func.max(Venda.numero)).where(Venda.loja_id == u.loja_id)) or 0) + 1
    v = Venda(
        loja_id=u.loja_id, numero=numero, caixa_id=c.id, usuario_id=u.id, subtotal=subtotal, desconto=dados.desconto,
        total=total, troco=fech.troco if fech else 0, cpf=dados.cpf, itens=itens,
        pagamentos=[Pagamento(forma=f, valor=val) for f, val in (fech.pagamentos if fech else [])],
    )
    db.add(v)
    db.flush()
    for i in itens:
        movimentar(db, u, produtos[i.produto_id], "venda", -i.quantidade, venda_id=v.id)
    auditar(db, u, "vender", "venda", v.id, request)
    db.commit()
    db.refresh(v)
    return v


@router.get("/vendas", response_model=list[VendaOut])
def listar_vendas(
    dia: date | None = None,
    u: Usuario = Depends(usuario_atual),
    db: Session = Depends(get_db),
):
    ini, fim = _janela(db, u, dia)
    q = select(Venda).where(Venda.loja_id == u.loja_id, Venda.em >= ini, Venda.em < fim).order_by(Venda.numero.desc())
    return list(db.scalars(q))


@router.get("/vendas/{venda_id}", response_model=VendaOut)
def ver_venda(venda_id: int, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    return venda_da_loja(db, u, venda_id)


@router.post("/vendas/{venda_id}/cancelar", response_model=VendaOut)
def cancelar(venda_id: int, dados: Cancelamento, request: Request, u: Usuario = Depends(so_dona), db: Session = Depends(get_db)):
    """A venda fica no histórico como cancelada e o estoque volta. Nada se apaga."""
    v = venda_da_loja(db, u, venda_id)
    if v.status == "cancelada":
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta venda já foi cancelada.")
    c = db.get(Caixa, v.caixa_id)
    if c and c.fechado_em:
        raise HTTPException(status.HTTP_409_CONFLICT, "O caixa desta venda já foi fechado. Registre a devolução como ajuste de estoque.")
    for i in v.itens:
        p = db.get(Produto, i.produto_id)
        if p:
            movimentar(db, u, p, "cancelamento", i.quantidade, f"Cancelamento da venda nº {v.numero}", v.id)
    v.status, v.motivo_cancelamento = "cancelada", dados.motivo
    v.cancelada_em, v.cancelada_por = datetime.now(timezone.utc), u.id
    auditar(db, u, "cancelar", "venda", v.id, request)
    db.commit()
    db.refresh(v)
    return v


# ---------- Relatório ----------


def _janela(db: Session, u: Usuario, dia: date | None) -> tuple[datetime, datetime]:
    """Início e fim do dia no fuso da loja, em UTC."""
    loja = db.get(Loja, u.loja_id)
    fuso = ZoneInfo(loja.fuso if loja else "America/Belem")
    d = dia or datetime.now(fuso).date()
    ini = datetime.combine(d, time.min, fuso)
    return ini.astimezone(timezone.utc), (ini + timedelta(days=1)).astimezone(timezone.utc)


@router.get("/relatorio", response_model=Relatorio)
def relatorio(dia: date | None = Query(default=None), u: Usuario = Depends(so_dona), db: Session = Depends(get_db)):
    ini, fim = _janela(db, u, dia)
    vendas = list(db.scalars(select(Venda).where(Venda.loja_id == u.loja_id, Venda.em >= ini, Venda.em < fim)))
    ok = [v for v in vendas if v.status == "concluida"]
    por_forma: dict[str, int] = {}
    produtos: dict[int, MaisVendido] = {}
    for v in ok:
        for p in v.pagamentos:
            por_forma[p.forma] = por_forma.get(p.forma, 0) + p.valor
        for i in v.itens:
            m = produtos.setdefault(i.produto_id, MaisVendido(produto_id=i.produto_id, nome=i.nome, unidade=i.unidade, quantidade=0, total=0))
            m.quantidade += i.quantidade
            m.total += i.total
    total = sum(v.total for v in ok)
    baixos = db.scalars(
        select(Produto).where(Produto.loja_id == u.loja_id, Produto.ativo.is_(True), Produto.estoque_minimo > 0, Produto.estoque <= Produto.estoque_minimo).order_by(Produto.nome)
    )
    return Relatorio(
        dia=(dia or ini.astimezone(ZoneInfo(db.get(Loja, u.loja_id).fuso)).date()).isoformat(),
        vendas=len(ok), canceladas=len(vendas) - len(ok), total=total,
        ticket_medio=total // len(ok) if ok else 0, por_forma=por_forma,
        mais_vendidos=sorted(produtos.values(), key=lambda m: -m.total)[:10],
        estoque_baixo=[out(p) for p in baixos],
    )
