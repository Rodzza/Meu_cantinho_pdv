import pytest

from app.regras import ErroPagamento, fechar_pagamento, mostrar_quantidade, total_item
from app.schemas import cpf_valido


def test_total_por_metro_arredonda_ao_centavo():
    assert total_item(150, 1500) == 225  # 1,5 m de fita a R$ 1,50
    assert total_item(250, 333) == 83  # 0,333 m × 2,50 = 0,8325 → 0,83
    assert total_item(600, 3000) == 1800


def test_troco_so_em_dinheiro():
    f = fechar_pagamento(1850, [("dinheiro", 2000)])
    assert f.troco == 150 and f.pagamentos == [("dinheiro", 1850)]


def test_pagamento_dividido():
    f = fechar_pagamento(5000, [("pix", 3000), ("dinheiro", 2500)])
    assert f.troco == 500 and dict(f.pagamentos) == {"pix": 3000, "dinheiro": 2000}


def test_pagamento_exato_sem_troco():
    f = fechar_pagamento(3000, [("pix", 2000), ("dinheiro", 1000)])
    assert f.troco == 0 and dict(f.pagamentos) == {"pix": 2000, "dinheiro": 1000}


def test_troco_que_zera_o_dinheiro_some_do_registro():
    # Cliente paga tudo no Pix e entrega R$ 5 por engano: devolve os R$ 5, não registra dinheiro.
    f = fechar_pagamento(3000, [("pix", 3000), ("dinheiro", 500)])
    assert f.troco == 500 and f.pagamentos == [("pix", 3000)]


def test_cartao_nao_pode_passar_do_total():
    with pytest.raises(ErroPagamento, match="Troco só sai em dinheiro"):
        fechar_pagamento(1000, [("credito", 1500)])


def test_falta_receber():
    with pytest.raises(ErroPagamento, match="Falta receber R\\$ 2,00"):
        fechar_pagamento(1000, [("dinheiro", 800)])


def test_mostrar_quantidade():
    assert mostrar_quantidade(1500, "m") == "1,5 m"
    assert mostrar_quantidade(3000, "un") == "3 un"
    assert mostrar_quantidade(250, "m") == "0,25 m"


def test_cpf():
    assert cpf_valido("52998224725")
    assert not cpf_valido("52998224724")
    assert not cpf_valido("11111111111")
