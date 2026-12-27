"""Cart, confirmation, order, and conversation repositories with user isolation."""

from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from app.database import is_postgres, utc_now
from app.models import Cart, CartItem, Conversation, Message, Order, OrderConfirmation, OrderItem


class CartRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_or_create_cart(self, user_id: str, for_update: bool = False) -> Cart:
        stmt = (
            select(Cart)
            .options(joinedload(Cart.items).joinedload(CartItem.dish), joinedload(Cart.restaurant))
            .where(Cart.user_id == user_id)
        )
        if for_update and is_postgres(self.db):
            stmt = stmt.with_for_update(of=Cart)
        cart = self.db.scalar(stmt)
        if cart is None:
            cart = Cart(user_id=user_id, version=1)
            self.db.add(cart)
            self.db.flush()
            cart = self.db.scalar(stmt)
            assert cart is not None
        return cart

    def invalidate_confirmations(self, cart_id: str) -> None:
        """Invalidate all unused confirmations for a cart after any mutation."""
        now = utc_now()
        self.db.execute(
            update(OrderConfirmation)
            .where(
                OrderConfirmation.cart_id == cart_id,
                OrderConfirmation.is_used.is_(False),
                OrderConfirmation.invalidated_at.is_(None),
            )
            .values(invalidated_at=now)
            .execution_options(synchronize_session=False)
        )

    def get_confirmation(self, confirmation_id: str, for_update: bool = False) -> OrderConfirmation | None:
        stmt = select(OrderConfirmation).where(OrderConfirmation.id == confirmation_id)
        if for_update and is_postgres(self.db):
            stmt = stmt.with_for_update()
        return self.db.scalar(stmt)


class OrderRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_owned_order(self, user_id: str, order_id: str, for_update: bool = False) -> Order | None:
        stmt = (
            select(Order)
            .options(
                joinedload(Order.items),
                joinedload(Order.events),
                joinedload(Order.restaurant),
            )
            .where(Order.id == order_id, Order.user_id == user_id)
        )
        if for_update and is_postgres(self.db):
            stmt = stmt.with_for_update(of=Order)
        return self.db.scalar(stmt)

    def list_owned_orders(self, user_id: str, limit: int = 30) -> list[Order]:
        stmt = (
            select(Order)
            .options(
                joinedload(Order.items),
                joinedload(Order.events),
                joinedload(Order.restaurant),
            )
            .where(Order.user_id == user_id)
            .order_by(Order.created_at.desc())
            .limit(limit)
        )
        return list(self.db.scalars(stmt).unique().all())

    def get_by_id_raw(self, order_id: str) -> Order | None:
        return self.db.scalar(
            select(Order)
            .options(joinedload(Order.items), joinedload(Order.events), joinedload(Order.restaurant))
            .where(Order.id == order_id)
        )

    def list_active_orders(self, limit: int = 200) -> list[Order]:
        return list(
            self.db.scalars(
                select(Order)
                .where(Order.status.in_(("PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY")))
                .order_by(Order.status_updated_at.asc())
                .limit(limit)
            ).all()
        )


class ConversationRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_owned(self, user_id: str, conversation_id: str) -> Conversation | None:
        return self.db.scalar(
            select(Conversation)
            .options(joinedload(Conversation.messages))
            .where(Conversation.id == conversation_id, Conversation.user_id == user_id)
        )

    def list_owned(self, user_id: str, limit: int = 50) -> list[Conversation]:
        return list(
            self.db.scalars(
                select(Conversation)
                .where(Conversation.user_id == user_id)
                .order_by(Conversation.updated_at.desc())
                .limit(limit)
            ).all()
        )

    def count_messages(self, conversation_id: str) -> int:
        from sqlalchemy import func

        return self.db.scalar(
            select(func.count(Message.id)).where(Message.conversation_id == conversation_id)
        ) or 0
