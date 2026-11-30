"""Environnement Alembic : construit l'adresse de la base et lance les migrations.

Trois cas :
- DATABASE_URL définie : utilisée telle quelle (tests locaux, par exemple avec SQLite) ;
- sinon, sur Cloud Run : DB_HOST (socket « /cloudsql/<instance> »), DB_PASSWORD, et DB_USER / DB_NAME
  (par défaut « app », comme créés par Terraform) ;
- sinon, en local avec docker-compose : DB_HOST = nom d'hôte ou adresse (par exemple « localhost »).
"""

import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool
from sqlalchemy.engine import URL

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name, disable_existing_loggers=False)

# Pas de modèles SQLAlchemy : les migrations sont écrites à la main (op.create_table, etc.)
target_metadata = None


def database_url() -> str | URL:
    explicit = os.environ.get("DATABASE_URL")
    if explicit:
        return explicit

    host = os.environ.get("DB_HOST", "")
    if not host:
        raise RuntimeError("DB_HOST (ou DATABASE_URL) doit être défini pour lancer les migrations.")

    query = {"host": host} if host.startswith("/") else {}  # socket Unix Cloud SQL
    return URL.create(
        "postgresql+psycopg",
        username=os.environ.get("DB_USER", "app"),
        password=os.environ.get("DB_PASSWORD"),
        host=None if query else host,
        database=os.environ.get("DB_NAME", "app"),
        query=query,
    )


def run_migrations_offline() -> None:
    """Génère le SQL sans se connecter (alembic upgrade head --sql)."""
    context.configure(url=database_url(), literal_binds=True, dialect_opts={"paramstyle": "named"})
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_engine(database_url(), poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
