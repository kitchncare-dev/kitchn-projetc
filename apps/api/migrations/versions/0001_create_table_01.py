"""crée la table table_01 (id_table, nom_table)

Première table du projet, pour valider la chaîne de migration de bout en bout.
Migration compatible avec la version précédente de l'API : elle n'ajoute qu'une table.

Revision ID: 0001
Revises:
Create Date: 2026-11-30
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "table_01",
        sa.Column("id_table", sa.Integer(), sa.Identity(always=False), primary_key=True),
        sa.Column("nom_table", sa.String(length=255), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("table_01")
