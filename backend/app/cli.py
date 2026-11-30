"""Comandos de linha de comando.

    python -m app.cli criar-usuario --loja "Meu Cantinho" --nome "Maria" --email maria@exemplo.com [--papel caixa]
    python -m app.cli exemplo --email maria@exemplo.com   # produtos de aviamentos para testar
"""
import argparse
import getpass
import sys

from sqlalchemy import select

from .db import Base, SessionLocal, engine
from .models import Loja, Movimento, Produto, Usuario
from .security import hash_senha, problema_na_senha

EXEMPLO = [
    # código, nome, categoria, unidade, preço (centavos), estoque (milésimos), mínimo
    ("7891000000017", "Linha de costura grande", "Linhas", "un", 600, 40_000, 10_000),
    ("7891000000024", "Linha de costura pequena", "Linhas", "un", 200, 60_000, 15_000),
    ("7891000000031", "Linha de crochê Anne 500 m", "Linhas", "un", 1500, 25_000, 5_000),
    ("7891000000048", "Agulha de mão pequena", "Agulhas", "un", 50, 200_000, 30_000),
    ("7891000000055", "Agulha de mão grande", "Agulhas", "un", 100, 150_000, 30_000),
    ("7891000000062", "Agulha de crochê 3 mm", "Agulhas", "un", 1200, 8_000, 3_000),
    ("FITA-CET-10", "Fita de cetim 10 mm", "Fitas", "m", 150, 80_000, 20_000),
    ("ELAST-15", "Elástico chato 15 mm", "Elásticos", "m", 250, 4_000, 10_000),
    ("ZIPER-20", "Zíper invisível 20 cm", "Zíperes", "un", 350, 30_000, 10_000),
    ("BOT-PER-12", "Botão de pérola 12 mm", "Botões", "un", 30, 500_000, 100_000),
]


def criar_usuario(loja_nome: str, nome: str, email: str, senha: str, papel: str = "dona") -> Usuario:
    if erro := problema_na_senha(senha):
        raise ValueError(erro)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        loja = db.scalar(select(Loja).where(Loja.nome == loja_nome)) or Loja(nome=loja_nome)
        db.add(loja)
        db.flush()
        u = Usuario(loja_id=loja.id, nome=nome, email=email.lower(), senha_hash=hash_senha(senha), papel=papel)
        db.add(u)
        db.commit()
        db.refresh(u)
        return u


def carregar_exemplo(email: str) -> int:
    with SessionLocal() as db:
        u = db.scalar(select(Usuario).where(Usuario.email == email.lower()))
        if not u:
            raise ValueError("Usuário não encontrado.")
        n = 0
        for codigo, nome, cat, un, preco, estoque, minimo in EXEMPLO:
            if db.scalar(select(Produto).where(Produto.loja_id == u.loja_id, Produto.codigo == codigo)):
                continue
            p = Produto(loja_id=u.loja_id, codigo=codigo, nome=nome, categoria=cat, unidade=un, preco=preco, estoque=estoque, estoque_minimo=minimo)
            db.add(p)
            db.flush()
            db.add(Movimento(loja_id=u.loja_id, produto_id=p.id, usuario_id=u.id, tipo="entrada", quantidade=estoque, saldo=estoque, motivo="Estoque inicial"))
            n += 1
        db.commit()
        return n


def main() -> None:
    ap = argparse.ArgumentParser(prog="python -m app.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("criar-usuario")
    c.add_argument("--loja", required=True)
    c.add_argument("--nome", required=True)
    c.add_argument("--email", required=True)
    c.add_argument("--papel", choices=["dona", "caixa"], default="dona")
    e = sub.add_parser("exemplo")
    e.add_argument("--email", required=True)
    args = ap.parse_args()
    try:
        if args.cmd == "criar-usuario":
            senha = getpass.getpass("Senha (10+ caracteres, letras e números): ")
            u = criar_usuario(args.loja, args.nome, args.email, senha, args.papel)
            print(f"Usuário {u.email} criado.")
        else:
            print(f"{carregar_exemplo(args.email)} produtos de exemplo criados.")
    except ValueError as err:
        sys.exit(str(err))


if __name__ == "__main__":
    main()
