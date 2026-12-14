from django.urls import path

from .views import my_performance_view, performance_view, report_export, report_options_view, report_view

urlpatterns = [
    path("options", report_options_view, name="report-options"),
    path("performance", performance_view, name="monthly-performance"),
    path("my-performance", my_performance_view, name="my-monthly-performance"),
    path("<str:report_type>", report_view, name="report-view"),
    path("<str:report_type>/export", report_export, name="report-export"),
]
