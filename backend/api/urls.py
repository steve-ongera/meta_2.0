from django.urls import path

from . import views

urlpatterns = [
    path("auth/register/", views.RegisterView.as_view()),
    path("auth/login/", views.LoginView.as_view()),
    path("auth/me/", views.MeView.as_view()),

    path("dashboard/", views.DashboardView.as_view()),
    path("reports/", views.ReportsView.as_view()),

    path("knowledge/status/", views.KnowledgeStatusView.as_view()),
    path("knowledge/documents/", views.DocumentListCreateView.as_view()),
    path("knowledge/documents/<int:pk>/", views.DocumentDeleteView.as_view()),
    path("knowledge/images/", views.ImageUploadView.as_view()),
    path("knowledge/notes/", views.NoteListView.as_view()),
    path("knowledge/notes/<int:pk>/", views.NoteDeleteView.as_view()),
    path("knowledge/screenshots/", views.ScreenshotListView.as_view()),
    path("knowledge/screenshots/<int:pk>/", views.ScreenshotDetailView.as_view()),

    path("analysis/run/", views.AnalysisRunView.as_view()),
    path("analysis/", views.AnalysisListView.as_view()),
    path("analysis/<int:pk>/", views.AnalysisDetailView.as_view()),
]