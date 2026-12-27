from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import (
    ContactViewSet,
    FollowUpReminderViewSet,
    LocationViewSet,
    OpportunityViewSet,
    SalesActivityViewSet,
    analytics_overview,
)

router = DefaultRouter()
router.register("locations", LocationViewSet, basename="location")
router.register("contacts", ContactViewSet, basename="contact")
router.register("opportunities", OpportunityViewSet, basename="opportunity")
router.register("activities", SalesActivityViewSet, basename="activity")
router.register("reminders", FollowUpReminderViewSet, basename="reminder")

urlpatterns = [
    path("", include(router.urls)),
    path("analytics/overview/", analytics_overview, name="analytics-overview"),
]