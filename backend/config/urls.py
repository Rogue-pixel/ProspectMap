from django.contrib import admin
from django.urls import include, path
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from django.http import JsonResponse

@api_view(["GET"])
@permission_classes([AllowAny])
def health_check(request):
    return Response({"status": "ok", "service": "ProspectMap API"})

def health_check(_request):
    return JsonResponse({"status": "ok", "service": "prospectmap-api"})

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", health_check),
    path("health/", health_check),
    path("api/v1/health/", health_check, name="health-check"),
    path("api/v1/auth/login/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("api/v1/auth/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("api/v1/", include("apps.leads.urls")),
]