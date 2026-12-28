from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .providers import WEATHER_TTL
from .services import plan_trip


class TripSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=200)
    destination = serializers.CharField(max_length=200)
    departure = serializers.DateTimeField()
    load_lb = serializers.IntegerField(min_value=0, max_value=80_000)
    interval = serializers.ChoiceField(choices=[10, 25, 50])


class PlanTripView(APIView):
    def get(self, request):
        trip = TripSerializer(data=request.query_params)
        trip.is_valid(raise_exception=True)
        # Vercel's CDN reuses the result for anyone planning the same trip
        return Response(plan_trip(**trip.validated_data), headers={"Cache-Control": f"s-maxage={WEATHER_TTL}"})
