import os
import sys
import tempfile

import pytest

# Banco temporário e chave de teste ANTES de importar o app.
_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/teste.db"
os.environ["SECRET_KEY"] = "chave-de-teste-com-mais-de-32-caracteres!!"
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi.testclient import TestClient  # noqa: E402

from app.cli import criar_usuario  # noqa: E402
from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.security import limite_login  # noqa: E402

SENHA = "SenhaForte123"


@pytest.fixture(autouse=True)
def banco_limpo():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    limite_login._falhas.clear()
    yield


@pytest.fixture
def client():
    return TestClient(app)


def entrar(client, email="maria@meucantinho.com", loja="Meu Cantinho", papel="dona"):
    criar_usuario(loja, "Maria", email, SENHA, papel)
    r = client.post("/auth/login", json={"email": email, "senha": SENHA})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture
def auth(client):
    return entrar(client)


def produto(client, auth, nome="Linha grande", preco=600, unidade="un", estoque=10_000, codigo=None, minimo=0):
    r = client.post(
        "/produtos",
        headers=auth,
        json={"nome": nome, "preco": preco, "unidade": unidade, "estoque_inicial": estoque, "codigo": codigo, "estoque_minimo": minimo},
    )
    assert r.status_code == 201, r.text
    return r.json()


def abrir_caixa(client, auth, fundo=5000):
    r = client.post("/caixa/abrir", headers=auth, json={"fundo": fundo})
    assert r.status_code == 201, r.text
    return r.json()
