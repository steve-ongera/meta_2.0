from django.conf import settings
from django.db import models

TIMEFRAMES = [("H4", "H4"), ("H1", "H1"), ("M15", "M15"), ("M5", "M5")]
LABELS = [("bull", "Went up"), ("bear", "Went down"), ("range", "Ranged")]
OUTCOMES = [
    ("pending", "Pending"),
    ("win", "Win"),
    ("loss", "Loss"),
    ("breakeven", "Breakeven"),
    ("skipped", "Skipped"),
]


class KnowledgeDocument(models.Model):
    """A small PDF note (FVG, BOS, liquidity, entry rules...). Text is extracted once."""
    title = models.CharField(max_length=200)
    file = models.FileField(upload_to="knowledge/pdfs/")
    text = models.TextField(blank=True)
    pages = models.PositiveIntegerField(default=0)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created"]

    def __str__(self):
        return self.title


class KnowledgeScreenshot(models.Model):
    """A training screenshot. `label` = what price did next (your teaching signal)."""
    timeframe = models.CharField(max_length=4, choices=TIMEFRAMES)
    symbol = models.CharField(max_length=20, blank=True)
    image = models.ImageField(upload_to="knowledge/shots/")
    label = models.CharField(max_length=6, choices=LABELS, blank=True)
    note = models.CharField(max_length=300, blank=True)
    candles_detected = models.PositiveIntegerField(default=0)
    detected_bias = models.CharField(max_length=7, blank=True)  # bull / bear / neutral
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created"]


class Analysis(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="analyses")
    symbol = models.CharField(max_length=20, blank=True)
    h4 = models.ImageField(upload_to="analyses/")
    h1 = models.ImageField(upload_to="analyses/")
    m15 = models.ImageField(upload_to="analyses/")
    m5 = models.ImageField(upload_to="analyses/")
    result = models.JSONField(default=dict)
    signal = models.CharField(max_length=5, default="WAIT")  # BUY / SELL / WAIT
    confidence = models.FloatField(default=0)
    entry = models.FloatField(null=True, blank=True)
    stop_loss = models.FloatField(null=True, blank=True)
    take_profit = models.FloatField(null=True, blank=True)
    rr = models.FloatField(null=True, blank=True)
    outcome = models.CharField(max_length=10, choices=OUTCOMES, default="pending")
    notes = models.CharField(max_length=400, blank=True)
    elapsed_ms = models.FloatField(default=0)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created"]
