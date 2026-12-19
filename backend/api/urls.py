# api/urls.py  (the app's urls file, included by the project as path("api/", include("api.urls")))
from django.urls import path

from .views import (
    AnalysisDetailView, AnalysisListView, AnalysisRunView,
    BacktestDetailView, BacktestListView, BacktestRunView, BacktestStatsView,
    DashboardView, DocumentDeleteView, DocumentListCreateView, ImageUploadView,
    KnowledgeStatusView, LoginView, MeView, NoteDeleteView, NoteListView,
    RegisterView, ReportsView, ScreenshotDetailView, ScreenshotListView,
)

urlpatterns = [
    # auth
    path("auth/register/", RegisterView.as_view()),
    path("auth/login/", LoginView.as_view()),
    path("auth/me/", MeView.as_view()),

    # dashboard + reports
    path("dashboard/", DashboardView.as_view()),
    path("reports/", ReportsView.as_view()),

    # knowledge
    path("knowledge/status/", KnowledgeStatusView.as_view()),
    path("knowledge/documents/", DocumentListCreateView.as_view()),
    path("knowledge/documents/<int:pk>/", DocumentDeleteView.as_view()),
    path("knowledge/images/", ImageUploadView.as_view()),
    path("knowledge/notes/", NoteListView.as_view()),
    path("knowledge/notes/<int:pk>/", NoteDeleteView.as_view()),
    path("knowledge/screenshots/", ScreenshotListView.as_view()),
    path("knowledge/screenshots/<int:pk>/", ScreenshotDetailView.as_view()),

    # analysis
    path("analysis/", AnalysisListView.as_view()),
    path("analysis/run/", AnalysisRunView.as_view()),
    path("analysis/<int:pk>/", AnalysisDetailView.as_view()),

    # backtesting
    path("backtests/", BacktestListView.as_view()),
    path("backtests/run/", BacktestRunView.as_view()),
    path("backtests/stats/", BacktestStatsView.as_view()),
    path("backtests/<int:pk>/", BacktestDetailView.as_view()),
]