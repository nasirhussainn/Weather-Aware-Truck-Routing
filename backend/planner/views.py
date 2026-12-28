from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .services import plan_trip


class TripSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=200)
    destination = serializers.CharField(max_length=200)
    departure = serializers.DateTimeField()
    load_lb = serializers.IntegerField(min_value=0, max_value=80_000)
    interval = serializers.ChoiceField(choices=[10, 25, 50])


class PlanTripView(APIView):
    def post(self, request):
        trip = TripSerializer(data=request.data)
        trip.is_valid(raise_exception=True)
        return Response(plan_trip(**trip.validated_data))
