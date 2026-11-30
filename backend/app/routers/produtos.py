"""Produtos e estoque. Toda mudança de estoque vira um Movimento (com o porquê)."""
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import auditar, so_dona, usuario_atual
from ..models import Movimento, Produto, Usuario
from ..schemas import MovimentoIn, MovimentoOut, ProdutoIn, ProdutoNovo, ProdutoOut

router = APIRouter(prefix="/produtos", tags=["produtos"])


def produto_da_loja(db: Session, u: Usuario, produto_id: int) -> Produto:
    p = db.get(Produto, produto_id)
    if not p or p.loja_id != u.loja_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Produto não encontrado.")
    return p


def out(p: Produto) -> ProdutoOut:
    o = ProdutoOut.model_validate(p)
    o.baixo = p.ativo and p.estoque_minimo > 0 and p.estoque <= p.estoque_minimo
    return o


def movimentar(db: Session, u: Usuario, p: Produto, tipo: str, quantidade: int, motivo: str | None = None, venda_id: int | None = None) -> None:
    p.estoque += quantidade
    db.add(Movimento(loja_id=u.loja_id, produto_id=p.id, usuario_id=u.id, tipo=tipo, quantidade=quantidade, saldo=p.estoque, motivo=motivo, venda_id=venda_id))


def _salvar(db: Session) -> None:
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Já existe um produto com esse código.") from None


@router.get("", response_model=list[ProdutoOut])
def listar(
    busca: str = Query(default="", max_length=60),
    inativos: bool = False,
    limite: int = Query(default=200, le=500),
    u: Usuario = Depends(usuario_atual),
    db: Session = Depends(get_db),
):
    q = select(Produto).where(Produto.loja_id == u.loja_id)
    if not inativos:
        q = q.where(Produto.ativo.is_(True))
    termo = busca.strip()
    if termo:
        q = q.where(or_(Produto.nome.ilike(f"%{termo}%"), Produto.codigo == termo, Produto.categoria.ilike(f"%{termo}%")))
    # Código exato primeiro (leitor de código de barras), depois por nome.
    itens = list(db.scalars(q.order_by(Produto.nome).limit(limite)))
    itens.sort(key=lambda p: (p.codigo != termo, p.nome.lower()))
    return [out(p) for p in itens]


@router.post("", response_model=ProdutoOut, status_code=201)
def criar(dados: ProdutoNovo, request: Request, u: Usuario = Depends(so_dona), db: Session = Depends(get_db)):
    campos = dados.model_dump(exclude={"estoque_inicial"})
    p = Produto(loja_id=u.loja_id, estoque=0, **campos)
    db.add(p)
    _salvar(db)
    if dados.estoque_inicial:
        movimentar(db, u, p, "entrada", dados.estoque_inicial, "Estoque inicial")
    auditar(db, u, "criar", "produto", p.id, request)
    db.commit()
    db.refresh(p)
    return out(p)


@router.get("/{produto_id}", response_model=ProdutoOut)
def ver(produto_id: int, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    return out(produto_da_loja(db, u, produto_id))


@router.put("/{produto_id}", response_model=ProdutoOut)
def editar(produto_id: int, dados: ProdutoIn, request: Request, u: Usuario = Depends(so_dona), db: Session = Depends(get_db)):
    """Edita cadastro e preço. O estoque não muda aqui: use entrada ou ajuste."""
    p = produto_da_loja(db, u, produto_id)
    for k, v in dados.model_dump().items():
        setattr(p, k, v)
    _salvar(db)
    auditar(db, u, "editar", "produto", p.id, request)
    db.commit()
    db.refresh(p)
    return out(p)


@router.post("/{produto_id}/movimentos", response_model=ProdutoOut)
def novo_movimento(produto_id: int, dados: MovimentoIn, request: Request, u: Usuario = Depends(so_dona), db: Session = Depends(get_db)):
    p = produto_da_loja(db, u, produto_id)
    if dados.quantidade == 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Informe uma quantidade diferente de zero.")
    if dados.tipo == "entrada" and dados.quantidade < 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Entrada é sempre positiva. Para tirar do estoque, use ajuste.")
    if dados.tipo == "ajuste" and not dados.motivo:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Diga o motivo do ajuste (ex.: perda, contagem).")
    if p.estoque + dados.quantidade < 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "O ajuste deixaria o estoque negativo.")
    movimentar(db, u, p, dados.tipo, dados.quantidade, dados.motivo)
    auditar(db, u, dados.tipo, "produto", p.id, request)
    db.commit()
    db.refresh(p)
    return out(p)


@router.get("/{produto_id}/movimentos", response_model=list[MovimentoOut])
def historico(produto_id: int, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    p = produto_da_loja(db, u, produto_id)
    return list(db.scalars(select(Movimento).where(Movimento.produto_id == p.id).order_by(Movimento.em.desc(), Movimento.id.desc()).limit(200)))
