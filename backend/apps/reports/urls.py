from django.urls import path

from .views import report_export, report_options_view, report_view

urlpatterns = [
    path("options", report_options_view, name="report-options"),
    path("<str:report_type>", report_view, name="report-view"),
    path("<str:report_type>/export", report_export, name="report-export"),
]
