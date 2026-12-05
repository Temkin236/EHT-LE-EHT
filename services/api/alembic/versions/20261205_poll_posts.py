"""Add question and poll posts with one vote per member.

Revision ID: 20261205_poll_posts
Revises: 37bbeae182bb
"""

from alembic import op
import sqlalchemy as sa


revision = "20261205_poll_posts"
down_revision = "37bbeae182bb"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    post_cols = {col["name"] for col in inspector.get_columns("posts")}
    if "kind" not in post_cols:
        op.add_column("posts", sa.Column("kind", sa.String(length=16), server_default="discussion", nullable=False))
    if "poll_options" not in post_cols:
        op.add_column("posts", sa.Column("poll_options", sa.JSON(), nullable=True))

    if not inspector.has_table("poll_votes"):
        op.create_table(
            "poll_votes",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("post_id", sa.String(length=36), nullable=False),
            sa.Column("member_id", sa.String(length=36), nullable=False),
            sa.Column("option_index", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["post_id"], ["posts.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["member_id"], ["members.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )

    existing_indexes = {idx["name"] for idx in inspector.get_indexes("poll_votes")}
    if "ix_poll_vote_unique" not in existing_indexes:
        op.create_index("ix_poll_vote_unique", "poll_votes", ["post_id", "member_id"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_poll_vote_unique", table_name="poll_votes")
    op.drop_table("poll_votes")
    op.drop_column("posts", "poll_options")
    op.drop_column("posts", "kind")
