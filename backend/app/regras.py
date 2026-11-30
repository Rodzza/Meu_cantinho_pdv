"""Regras puras de dinheiro e quantidade (sem banco), fáceis de testar."""
from dataclasses import dataclass

from .models import MIL

FORMAS = ("dinheiro", "pix", "debito", "credito")


def total_item(preco_centavos: int, quantidade_mil: int) -> int:
    """Preço × quantidade, arredondado ao centavo (meio centavo arredonda para cima)."""
    return (preco_centavos * quantidade_mil + MIL // 2) // MIL


@dataclass
class Fechamento:
    pagamentos: list[tuple[str, int]]  # o que entra no caixa, por forma
    troco: int


class ErroPagamento(ValueError):
    pass


def fechar_pagamento(total: int, recebidos: list[tuple[str, int]]) -> Fechamento:
    """Confere o que o cliente entregou e calcula o troco.

    - Troco só sai do dinheiro: Pix e cartão nunca passam do que falta pagar.
    - O que fica registrado em cada forma é o que entrou de fato (dinheiro já sem o troco).
    """
    if not recebidos:
        raise ErroPagamento("Informe como o cliente pagou.")
    for forma, valor in recebidos:
        if forma not in FORMAS:
            raise ErroPagamento(f"Forma de pagamento inválida: {forma}.")
        if valor <= 0:
            raise ErroPagamento("Cada pagamento precisa ter valor maior que zero.")
    nao_dinheiro = sum(v for f, v in recebidos if f != "dinheiro")
    dinheiro = sum(v for f, v in recebidos if f == "dinheiro")
    if nao_dinheiro > total:
        raise ErroPagamento("Pix e cartão passam do total. Troco só sai em dinheiro.")
    if nao_dinheiro + dinheiro < total:
        falta = total - nao_dinheiro - dinheiro
        raise ErroPagamento(f"Falta receber R$ {falta / 100:.2f}".replace(".", ","))
    troco = nao_dinheiro + dinheiro - total
    agrupado: dict[str, int] = {}
    for forma, valor in recebidos:
        agrupado[forma] = agrupado.get(forma, 0) + valor
    if troco:
        agrupado["dinheiro"] -= troco
        if agrupado["dinheiro"] == 0:
            del agrupado["dinheiro"]
    return Fechamento(pagamentos=list(agrupado.items()), troco=troco)


def mostrar_quantidade(quantidade_mil: int, unidade: str) -> str:
    """1500 m → '1,5 m'; 3000 un → '3 un'."""
    inteiro, resto = divmod(abs(quantidade_mil), MIL)
    txt = str(inteiro) if not resto else f"{inteiro},{str(resto).zfill(3).rstrip('0')}"
    return f"{'-' if quantidade_mil < 0 else ''}{txt} {unidade}"
