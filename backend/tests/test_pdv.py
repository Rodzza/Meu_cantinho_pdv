from conftest import abrir_caixa, entrar, produto


def test_login_errado_e_bloqueio(client, auth):
    for _ in range(5):
        assert client.post("/auth/login", json={"email": "maria@meucantinho.com", "senha": "errada"}).status_code == 401
    assert client.post("/auth/login", json={"email": "maria@meucantinho.com", "senha": "errada"}).status_code == 429
    assert client.get("/produtos").status_code == 401


def test_produto_codigo_unico_e_busca(client, auth):
    produto(client, auth, "Linha grande", codigo="789")
    produto(client, auth, "Fita de cetim", unidade="m", codigo="FITA")
    assert client.post("/produtos", headers=auth, json={"nome": "Outra", "preco": 1, "codigo": "789"}).status_code == 409
    assert [p["nome"] for p in client.get("/produtos?busca=fita", headers=auth).json()] == ["Fita de cetim"]
    assert client.get("/produtos?busca=789", headers=auth).json()[0]["codigo"] == "789"  # leitor de código de barras


def test_entrada_e_ajuste_de_estoque(client, auth):
    p = produto(client, auth, estoque=5000)
    r = client.post(f"/produtos/{p['id']}/movimentos", headers=auth, json={"tipo": "entrada", "quantidade": 10_000, "motivo": "Compra fornecedor"})
    assert r.json()["estoque"] == 15_000
    assert client.post(f"/produtos/{p['id']}/movimentos", headers=auth, json={"tipo": "ajuste", "quantidade": -1000}).status_code == 422  # sem motivo
    assert client.post(f"/produtos/{p['id']}/movimentos", headers=auth, json={"tipo": "ajuste", "quantidade": -99_000, "motivo": "x"}).status_code == 409
    client.post(f"/produtos/{p['id']}/movimentos", headers=auth, json={"tipo": "ajuste", "quantidade": -2000, "motivo": "Perda"})
    hist = client.get(f"/produtos/{p['id']}/movimentos", headers=auth).json()
    assert [(m["tipo"], m["saldo"]) for m in hist] == [("ajuste", 13_000), ("entrada", 15_000), ("entrada", 5000)]


def test_nao_vende_sem_caixa_aberto(client, auth):
    p = produto(client, auth)
    r = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 1000}], "pagamentos": [{"forma": "pix", "valor": 600}]})
    assert r.status_code == 409 and "Abra o caixa" in r.json()["detail"]


def test_venda_completa_baixa_estoque_e_troco(client, auth):
    abrir_caixa(client, auth)
    linha = produto(client, auth, "Linha grande", preco=600, estoque=10_000)
    fita = produto(client, auth, "Fita de cetim", preco=150, unidade="m", estoque=20_000)
    r = client.post("/vendas", headers=auth, json={
        "itens": [{"produto_id": linha["id"], "quantidade": 2000}, {"produto_id": fita["id"], "quantidade": 1500}],
        "desconto": 25,
        "pagamentos": [{"forma": "dinheiro", "valor": 2000}],
        "cpf": "529.982.247-25",
    })
    assert r.status_code == 201, r.text
    v = r.json()
    assert (v["numero"], v["subtotal"], v["total"], v["troco"], v["cpf"]) == (1, 1425, 1400, 600, "52998224725")
    assert v["pagamentos"] == [{"forma": "dinheiro", "valor": 1400}]
    assert client.get(f"/produtos/{linha['id']}", headers=auth).json()["estoque"] == 8000
    assert client.get(f"/produtos/{fita['id']}", headers=auth).json()["estoque"] == 18_500


def test_recusa_estoque_insuficiente_e_fracao_de_unidade(client, auth):
    abrir_caixa(client, auth)
    p = produto(client, auth, estoque=1000)
    r = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 2000}], "pagamentos": [{"forma": "pix", "valor": 1200}]})
    assert r.status_code == 409 and "tem 1 un" in r.json()["detail"]
    r = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 500}], "pagamentos": [{"forma": "pix", "valor": 300}]})
    assert r.status_code == 422 and "unidade inteira" in r.json()["detail"]
    # itens repetidos do mesmo produto somam antes de conferir o estoque
    r = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 1000}] * 2, "pagamentos": [{"forma": "pix", "valor": 1200}]})
    assert r.status_code == 409


def test_pagamento_invalido_nao_baixa_estoque(client, auth):
    abrir_caixa(client, auth)
    p = produto(client, auth, estoque=5000)
    r = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 1000}], "pagamentos": [{"forma": "credito", "valor": 900}]})
    assert r.status_code == 422
    assert client.get(f"/produtos/{p['id']}", headers=auth).json()["estoque"] == 5000


def test_cancelar_devolve_estoque_e_fica_no_historico(client, auth):
    abrir_caixa(client, auth)
    p = produto(client, auth, estoque=5000)
    v = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 2000}], "pagamentos": [{"forma": "pix", "valor": 1200}]}).json()
    assert client.post(f"/vendas/{v['id']}/cancelar", headers=auth, json={"motivo": ""}).status_code == 422
    r = client.post(f"/vendas/{v['id']}/cancelar", headers=auth, json={"motivo": "Cliente desistiu"})
    assert r.json()["status"] == "cancelada"
    assert client.post(f"/vendas/{v['id']}/cancelar", headers=auth, json={"motivo": "de novo"}).status_code == 409
    assert client.get(f"/produtos/{p['id']}", headers=auth).json()["estoque"] == 5000
    assert len(client.get("/vendas", headers=auth).json()) == 1


def test_fechamento_confere_dinheiro(client, auth):
    abrir_caixa(client, auth, fundo=5000)
    p = produto(client, auth, preco=1000, estoque=10_000)
    client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 1000}], "pagamentos": [{"forma": "dinheiro", "valor": 2000}]})
    client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 2000}], "pagamentos": [{"forma": "pix", "valor": 2000}]})
    atual = client.get("/caixa", headers=auth).json()
    assert (atual["esperado"], atual["total_vendido"], atual["por_forma"]) == (6000, 3000, {"dinheiro": 1000, "pix": 2000})
    f = client.post("/caixa/fechar", headers=auth, json={"contado": 5900}).json()
    assert (f["esperado"], f["diferenca"]) == (6000, -100)
    assert client.get("/caixa", headers=auth).json() is None
    # venda de caixa fechado não se cancela mais
    v = client.get("/vendas", headers=auth).json()[0]
    assert client.post(f"/vendas/{v['id']}/cancelar", headers=auth, json={"motivo": "tarde"}).status_code == 409


def test_relatorio_do_dia(client, auth):
    abrir_caixa(client, auth)
    linha = produto(client, auth, "Linha", preco=600, estoque=10_000)
    fita = produto(client, auth, "Fita", preco=150, unidade="m", estoque=3000, minimo=2000)
    client.post("/vendas", headers=auth, json={"itens": [{"produto_id": linha["id"], "quantidade": 1000}], "pagamentos": [{"forma": "pix", "valor": 600}]})
    client.post("/vendas", headers=auth, json={"itens": [{"produto_id": fita["id"], "quantidade": 1500}], "pagamentos": [{"forma": "dinheiro", "valor": 500}]})
    v = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": linha["id"], "quantidade": 1000}], "pagamentos": [{"forma": "debito", "valor": 600}]}).json()
    client.post(f"/vendas/{v['id']}/cancelar", headers=auth, json={"motivo": "erro"})
    r = client.get("/relatorio", headers=auth).json()
    assert (r["vendas"], r["canceladas"], r["total"], r["ticket_medio"]) == (2, 1, 825, 412)
    assert r["por_forma"] == {"pix": 600, "dinheiro": 225}
    assert [m["nome"] for m in r["mais_vendidos"]] == ["Linha", "Fita"]
    assert [p["nome"] for p in r["estoque_baixo"]] == ["Fita"]


def test_caixa_so_vende(client, auth):
    caixa = entrar(client, "ana@meucantinho.com", papel="caixa")
    abrir_caixa(client, caixa)
    p = produto(client, auth, estoque=5000)
    assert client.post("/produtos", headers=caixa, json={"nome": "X", "preco": 1}).status_code == 403
    v = client.post("/vendas", headers=caixa, json={"itens": [{"produto_id": p["id"], "quantidade": 1000}], "pagamentos": [{"forma": "pix", "valor": 600}]})
    assert v.status_code == 201
    assert client.post(f"/vendas/{v.json()['id']}/cancelar", headers=caixa, json={"motivo": "teste"}).status_code == 403
    assert client.post("/caixa/fechar", headers=caixa, json={"contado": 0}).status_code == 403
    assert client.get("/relatorio", headers=caixa).status_code == 403


def test_outra_loja_nao_ve_nada(client, auth):
    abrir_caixa(client, auth)
    p = produto(client, auth)
    v = client.post("/vendas", headers=auth, json={"itens": [{"produto_id": p["id"], "quantidade": 1000}], "pagamentos": [{"forma": "pix", "valor": 600}]}).json()
    outra = entrar(client, "jo@outra.com", "Outra Loja")
    assert client.get("/produtos", headers=outra).json() == []
    assert client.get(f"/produtos/{p['id']}", headers=outra).status_code == 404
    assert client.get(f"/vendas/{v['id']}", headers=outra).status_code == 404
    assert client.get("/caixa", headers=outra).json() is None
    abrir_caixa(client, outra)
    r = client.post("/vendas", headers=outra, json={"itens": [{"produto_id": p["id"], "quantidade": 1000}], "pagamentos": [{"forma": "pix", "valor": 600}]})
    assert r.status_code == 404
