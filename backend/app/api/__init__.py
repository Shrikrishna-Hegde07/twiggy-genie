from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.commerce import router as commerce_router
from app.api.health import router as health_router
from app.api.support import router as support_router

__all__ = ["auth_router", "chat_router", "commerce_router", "health_router", "support_router"]
