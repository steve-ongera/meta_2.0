from django.contrib.auth.models import User
from rest_framework import serializers

from .models import Analysis, KnowledgeDocument, KnowledgeNote, KnowledgeScreenshot, Backtest


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email"]


class DocumentSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    chars = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgeDocument
        fields = ["id", "title", "pages", "chars", "url", "created"]

    def get_url(self, obj):
        return obj.file.url

    def get_chars(self, obj):
        return len(obj.text or "")


class NoteSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    chars = serializers.SerializerMethodField()
    preview = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgeNote
        fields = ["id", "title", "source", "chars", "preview", "url", "created"]

    def get_url(self, obj):
        return obj.file.url

    def get_chars(self, obj):
        return len(obj.text or "")

    def get_preview(self, obj):
        return " ".join((obj.text or "").split())[:160]


class ScreenshotSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgeScreenshot
        fields = ["id", "timeframe", "symbol", "label", "label_source", "note",
                  "candles_detected", "detected_bias", "url", "created"]
        read_only_fields = fields

    def get_url(self, obj):
        return obj.image.url


class AnalysisSerializer(serializers.ModelSerializer):
    images = serializers.SerializerMethodField()

    class Meta:
        model = Analysis
        fields = ["id", "symbol", "signal", "confidence", "entry", "stop_loss", "take_profit", "rr", "outcome",
                  "notes", "elapsed_ms", "created", "images", "result"]
        read_only_fields = ["symbol", "signal", "confidence", "entry", "stop_loss", "take_profit", "rr",
                            "elapsed_ms", "created", "images", "result"]

    def get_images(self, obj):
        return {"H4": obj.h4.url, "H1": obj.h1.url, "M15": obj.m15.url, "M5": obj.m5.url}


class AnalysisListSerializer(AnalysisSerializer):
    """Lighter payload for lists (no heavy overlay geometry)."""
    class Meta(AnalysisSerializer.Meta):
        fields = [f for f in AnalysisSerializer.Meta.fields if f not in ("result", "images")]



class BacktestSerializer(serializers.ModelSerializer):
    images = serializers.SerializerMethodField()

    class Meta:
        model = Backtest
        fields = ["id", "symbol", "side", "outcome", "r_multiple", "engine_signal", "engine_agrees", "confidence",
                  "notes", "lesson", "elapsed_ms", "created", "images", "result"]
        read_only_fields = ["id", "symbol", "r_multiple", "engine_signal", "engine_agrees", "confidence",
                            "elapsed_ms", "created", "images", "result"]

    def get_images(self, obj):
        pairs = (("H4", obj.h4), ("H1", obj.h1), ("M15", obj.m15), ("M5", obj.m5))
        return {tf: f.url for tf, f in pairs if f}


class BacktestListSerializer(BacktestSerializer):
    """Lighter payload for the history list."""
    class Meta(BacktestSerializer.Meta):
        fields = [f for f in BacktestSerializer.Meta.fields if f not in ("result", "images")]
