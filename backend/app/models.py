"""Modelo de dados do PDV.

- Toda tabela de negócio tem loja_id: hoje é uma loja; amanhã, SaaS.
- Dinheiro em centavos (int). Quantidade em milésimos da unidade (int): 1,5 m = 1500; 3 un = 3000.
- Venda e movimento de estoque não se apagam: venda errada é cancelada, com motivo.
"""
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

MIL = 1000  # quantidade é guardada em milésimos


def agora() -> datetime:
    return datetime.now(timezone.utc)


class Loja(Base):
    __tablename__ = "loja"
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(120))
    fuso: Mapped[str] = mapped_column(String(40), default="America/Belem")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class Usuario(Base):
    __tablename__ = "usuario"
    id: Mapped[int] = mapped_column(primary_key=True)
    loja_id: Mapped[int] = mapped_column(ForeignKey("loja.id"), index=True)
    nome: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    senha_hash: Mapped[str] = mapped_column(String(255))
    papel: Mapped[str] = mapped_column(String(10), default="dona")  # dona | caixa
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class Produto(Base):
    __tablename__ = "produto"
    id: Mapped[int] = mapped_column(primary_key=True)
    loja_id: Mapped[int] = mapped_column(ForeignKey("loja.id"), index=True)
    codigo: Mapped[str | None] = mapped_column(String(40))  # código próprio ou de barras
    nome: Mapped[str] = mapped_column(String(120))
    categoria: Mapped[str | None] = mapped_column(String(60))
    unidade: Mapped[str] = mapped_column(String(2), default="un")  # un | m
    preco: Mapped[int] = mapped_column(Integer)  # centavos por unidade (ou por metro)
    custo: Mapped[int | None] = mapped_column(Integer)
    estoque: Mapped[int] = mapped_column(Integer, default=0)  # milésimos
    estoque_minimo: Mapped[int] = mapped_column(Integer, default=0)  # milésimos
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)

    __table_args__ = (Index("ix_produto_loja_codigo", "loja_id", "codigo", unique=True),)


class Movimento(Base):
    """Toda mudança de estoque, com o porquê: entrada, venda, cancelamento ou ajuste."""

    __tablename__ = "movimento"
    id: Mapped[int] = mapped_column(primary_key=True)
    loja_id: Mapped[int] = mapped_column(ForeignKey("loja.id"), index=True)
    produto_id: Mapped[int] = mapped_column(ForeignKey("produto.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    tipo: Mapped[str] = mapped_column(String(14))  # entrada | venda | cancelamento | ajuste
    quantidade: Mapped[int] = mapped_column(Integer)  # milésimos, com sinal
    saldo: Mapped[int] = mapped_column(Integer)  # estoque depois do movimento
    venda_id: Mapped[int | None] = mapped_column(ForeignKey("venda.id"))
    motivo: Mapped[str | None] = mapped_column(String(200))
    em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)


class Caixa(Base):
    """Um turno de caixa: abre com o fundo de troco, fecha com o dinheiro contado."""

    __tablename__ = "caixa"
    id: Mapped[int] = mapped_column(primary_key=True)
    loja_id: Mapped[int] = mapped_column(ForeignKey("loja.id"), index=True)
    aberto_por: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    aberto_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    fundo: Mapped[int] = mapped_column(Integer, default=0)
    fechado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    fechado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    contado: Mapped[int | None] = mapped_column(Integer)  # dinheiro contado no fechamento
    esperado: Mapped[int | None] = mapped_column(Integer)
    observacao: Mapped[str | None] = mapped_column(Text)


class Venda(Base):
    __tablename__ = "venda"
    id: Mapped[int] = mapped_column(primary_key=True)
    loja_id: Mapped[int] = mapped_column(ForeignKey("loja.id"), index=True)
    numero: Mapped[int] = mapped_column(Integer)  # sequencial por loja
    caixa_id: Mapped[int] = mapped_column(ForeignKey("caixa.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    subtotal: Mapped[int] = mapped_column(Integer)
    desconto: Mapped[int] = mapped_column(Integer, default=0)
    total: Mapped[int] = mapped_column(Integer)
    troco: Mapped[int] = mapped_column(Integer, default=0)
    cpf: Mapped[str | None] = mapped_column(String(11))
    status: Mapped[str] = mapped_column(String(10), default="concluida")  # concluida | cancelada
    cancelada_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelada_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    motivo_cancelamento: Mapped[str | None] = mapped_column(String(200))
    em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)

    itens: Mapped[list["ItemVenda"]] = relationship(cascade="all, delete-orphan", order_by="ItemVenda.id")
    pagamentos: Mapped[list["Pagamento"]] = relationship(cascade="all, delete-orphan", order_by="Pagamento.id")

    __table_args__ = (Index("ix_venda_loja_numero", "loja_id", "numero", unique=True),)


class ItemVenda(Base):
    __tablename__ = "item_venda"
    id: Mapped[int] = mapped_column(primary_key=True)
    venda_id: Mapped[int] = mapped_column(ForeignKey("venda.id"), index=True)
    produto_id: Mapped[int] = mapped_column(ForeignKey("produto.id"))
    nome: Mapped[str] = mapped_column(String(120))  # como estava na hora da venda
    unidade: Mapped[str] = mapped_column(String(2))
    quantidade: Mapped[int] = mapped_column(Integer)  # milésimos
    preco: Mapped[int] = mapped_column(Integer)  # centavos por unidade, na hora da venda
    total: Mapped[int] = mapped_column(Integer)


class Pagamento(Base):
    __tablename__ = "pagamento"
    id: Mapped[int] = mapped_column(primary_key=True)
    venda_id: Mapped[int] = mapped_column(ForeignKey("venda.id"), index=True)
    forma: Mapped[str] = mapped_column(String(10))  # dinheiro | pix | debito | credito
    valor: Mapped[int] = mapped_column(Integer)  # o que entrou de fato (dinheiro já sem o troco)


class Auditoria(Base):
    __tablename__ = "auditoria"
    id: Mapped[int] = mapped_column(primary_key=True)
    loja_id: Mapped[int] = mapped_column(ForeignKey("loja.id"), index=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    acao: Mapped[str] = mapped_column(String(40))
    entidade: Mapped[str] = mapped_column(String(40))
    entidade_id: Mapped[int | None] = mapped_column(Integer)
    ip: Mapped[str | None] = mapped_column(String(45))
    em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)
