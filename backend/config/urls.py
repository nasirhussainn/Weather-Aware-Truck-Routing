from django.urls import path

from planner.views import PlanTripView

urlpatterns = [path("api/plan/", PlanTripView.as_view())]
