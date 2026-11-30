"""Entrada e saída da API. Dinheiro em centavos; quantidade em milésimos."""
from datetime import datetime, timezone
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator

from .regras import FORMAS


def _utc(v: datetime) -> datetime:
    # SQLite devolve datas sem fuso: elas foram gravadas em UTC.
    return v.replace(tzinfo=timezone.utc) if v.tzinfo is None else v


Momento = Annotated[datetime, AfterValidator(_utc)]


def _limpo(v: str | None) -> str | None:
    if v is None:
        return None
    v = " ".join(v.split())
    return v or None


class Login(BaseModel):
    email: EmailStr
    senha: str = Field(min_length=1, max_length=200)


class TokenOut(BaseModel):
    token: str
    nome: str
    loja: str
    papel: str


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    email: str
    papel: str


# ---------- Produtos ----------


class ProdutoIn(BaseModel):
    codigo: str | None = Field(default=None, max_length=40)
    nome: str = Field(min_length=2, max_length=120)
    categoria: str | None = Field(default=None, max_length=60)
    unidade: str = "un"
    preco: int = Field(ge=0, le=100_000_00)
    custo: int | None = Field(default=None, ge=0, le=100_000_00)
    estoque_minimo: int = Field(default=0, ge=0, le=10_000_000)
    ativo: bool = True

    _l1 = field_validator("codigo", "categoria")(lambda v: _limpo(v))

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("unidade")
    @classmethod
    def _unidade(cls, v: str) -> str:
        if v not in ("un", "m"):
            raise ValueError("Unidade deve ser 'un' (unidade) ou 'm' (metro).")
        return v


class ProdutoNovo(ProdutoIn):
    estoque_inicial: int = Field(default=0, ge=0, le=10_000_000)


class ProdutoOut(ProdutoIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    estoque: int
    baixo: bool = False


class MovimentoIn(BaseModel):
    tipo: str  # entrada | ajuste
    quantidade: int = Field(ge=-10_000_000, le=10_000_000)
    motivo: str | None = Field(default=None, max_length=200)

    @field_validator("tipo")
    @classmethod
    def _tipo(cls, v: str) -> str:
        if v not in ("entrada", "ajuste"):
            raise ValueError("Tipo deve ser 'entrada' ou 'ajuste'.")
        return v


class MovimentoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    tipo: str
    quantidade: int
    saldo: int
    venda_id: int | None
    motivo: str | None
    em: Momento


# ---------- Caixa ----------


class AbrirCaixa(BaseModel):
    fundo: int = Field(default=0, ge=0, le=100_000_00)


class FecharCaixa(BaseModel):
    contado: int = Field(ge=0, le=1_000_000_00)
    observacao: str | None = Field(default=None, max_length=500)


class CaixaOut(BaseModel):
    id: int
    aberto_em: Momento
    fundo: int
    fechado_em: Momento | None
    contado: int | None
    esperado: int  # fundo + dinheiro das vendas concluídas
    diferenca: int | None
    vendas: int
    total_vendido: int
    por_forma: dict[str, int]


# ---------- Vendas ----------


class ItemIn(BaseModel):
    produto_id: int
    quantidade: int = Field(gt=0, le=10_000_000)


class PagamentoIn(BaseModel):
    forma: str
    valor: int = Field(gt=0, le=1_000_000_00)

    @field_validator("forma")
    @classmethod
    def _forma(cls, v: str) -> str:
        if v not in FORMAS:
            raise ValueError("Forma deve ser dinheiro, pix, debito ou credito.")
        return v


class VendaIn(BaseModel):
    itens: list[ItemIn] = Field(min_length=1, max_length=200)
    desconto: int = Field(default=0, ge=0)
    pagamentos: list[PagamentoIn] = Field(min_length=1, max_length=6)
    cpf: str | None = None

    @field_validator("cpf")
    @classmethod
    def _cpf(cls, v: str | None) -> str | None:
        if not v:
            return None
        d = "".join(c for c in v if c.isdigit())
        if not cpf_valido(d):
            raise ValueError("CPF inválido.")
        return d


class Cancelamento(BaseModel):
    motivo: str = Field(min_length=3, max_length=200)


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    produto_id: int
    nome: str
    unidade: str
    quantidade: int
    preco: int
    total: int


class PagamentoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    forma: str
    valor: int


class VendaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    numero: int
    subtotal: int
    desconto: int
    total: int
    troco: int
    cpf: str | None
    status: str
    motivo_cancelamento: str | None
    em: Momento
    itens: list[ItemOut]
    pagamentos: list[PagamentoOut]


# ---------- Relatório ----------


class MaisVendido(BaseModel):
    produto_id: int
    nome: str
    unidade: str
    quantidade: int
    total: int


class Relatorio(BaseModel):
    dia: str
    vendas: int
    canceladas: int
    total: int
    ticket_medio: int
    por_forma: dict[str, int]
    mais_vendidos: list[MaisVendido]
    estoque_baixo: list[ProdutoOut]


def cpf_valido(d: str) -> bool:
    if len(d) != 11 or d == d[0] * 11:
        return False
    for n in (9, 10):
        s = sum(int(d[i]) * (n + 1 - i) for i in range(n))
        if (s * 10 % 11) % 10 != int(d[n]):
            return False
    return True
