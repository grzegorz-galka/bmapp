"""FastAPI routers, one module per resource."""

from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.employees import router as employees_router
from app.api.health import router as health_router
from app.api.meetings import router as meetings_router
from app.api.metric_groups import router as metric_groups_router
from app.api.metric_types import router as metric_types_router
from app.api.metric_values import router as metric_values_router
from app.api.metrics import inherited_router as inherited_metrics_router
from app.api.metrics import router as metrics_router
from app.api.problems import router as problems_router
from app.api.products import router as products_router
from app.api.projects import inherited_router as inherited_parents_router
from app.api.projects import router as projects_router
from app.api.pulse import router as pulse_router
from app.api.tasks import router as tasks_router
from app.api.teams import router as teams_router

__all__ = [
    "auth_router",
    "dashboard_router",
    "employees_router",
    "health_router",
    "inherited_metrics_router",
    "inherited_parents_router",
    "meetings_router",
    "metric_groups_router",
    "metric_types_router",
    "metric_values_router",
    "metrics_router",
    "problems_router",
    "products_router",
    "projects_router",
    "pulse_router",
    "tasks_router",
    "teams_router",
]
