from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.db.models import Avg, Count
from rest_framework import generics, status
from rest_framework.authtoken.models import Token
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .models import Analysis, KnowledgeDocument, KnowledgeScreenshot, TIMEFRAMES
from .serializers import (AnalysisListSerializer, AnalysisSerializer, DocumentSerializer, ScreenshotSerializer,
                          UserSerializer)

TF_KEYS = [t[0] for t in TIMEFRAMES]
IMAGE_TYPES = ("image/png", "image/jpeg", "image/webp")


def _token_response(user):
    token, _ = Token.objects.get_or_create(user=user)
    return {"token": token.key, "user": UserSerializer(user).data}


# ------------------------------------------------------------------ auth
class RegisterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        username = (request.data.get("username") or "").strip()
        password = request.data.get("password") or ""
        if len(username) < 3 or len(password) < 6:
            return Response({"detail": "Username needs 3+ characters and password 6+ characters."}, status=400)
        if User.objects.filter(username__iexact=username).exists():
            return Response({"detail": "That username is taken."}, status=400)
        user = User.objects.create_user(username=username, password=password, email=request.data.get("email", ""))
        return Response(_token_response(user), status=201)


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        user = authenticate(username=request.data.get("username"), password=request.data.get("password"))
        if not user:
            return Response({"detail": "Wrong username or password."}, status=400)
        return Response(_token_response(user))


class MeView(APIView):
    def get(self, request):
        return Response(UserSerializer(request.user).data)


# ------------------------------------------------------------------ knowledge
class KnowledgeStatusView(APIView):
    def get(self, request):
        return Response(services.knowledge_status())


class DocumentListCreateView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        return Response(DocumentSerializer(KnowledgeDocument.objects.all(), many=True).data)

    def post(self, request):
        files = request.FILES.getlist("files") or request.FILES.getlist("file")
        if not files:
            return Response({"detail": "Choose at least one PDF."}, status=400)
        created, errors = [], []
        for f in files:
            if not f.name.lower().endswith(".pdf"):
                errors.append(f"{f.name}: only PDF files are accepted.")
                continue
            try:
                text, pages = services.extract_pdf_text(f)
            except Exception:
                errors.append(f"{f.name}: this PDF could not be read.")
                continue
            if not text.strip():
                errors.append(f"{f.name}: no selectable text found (scanned PDF?). Saved, but it adds no searchable notes.")
            title = (request.data.get("title") if len(files) == 1 else "") or f.name.rsplit(".", 1)[0]
            doc = KnowledgeDocument.objects.create(title=title, file=f, text=text, pages=pages)
            created.append(DocumentSerializer(doc).data)
        return Response({"created": created, "errors": errors, "status": services.knowledge_status()},
                        status=201 if created else 400)


class DocumentDeleteView(generics.DestroyAPIView):
    queryset = KnowledgeDocument.objects.all()


class ScreenshotListCreateView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        qs = KnowledgeScreenshot.objects.all()
        tf = request.query_params.get("timeframe")
        if tf in TF_KEYS:
            qs = qs.filter(timeframe=tf)
        return Response(ScreenshotSerializer(qs[:200], many=True).data)

    def post(self, request):
        tf = request.data.get("timeframe")
        if tf not in TF_KEYS:
            return Response({"detail": "Pick a timeframe: H4, H1, M15 or M5."}, status=400)
        files = request.FILES.getlist("images")
        if not files:
            return Response({"detail": "Choose at least one screenshot."}, status=400)
        label = request.data.get("label", "")
        label = label if label in ("bull", "bear", "range") else ""
        created, errors = [], []
        for f in files:
            if f.content_type not in IMAGE_TYPES:
                errors.append(f"{f.name}: use PNG, JPG or WebP.")
                continue
            try:
                n, bias = services.quick_scan(f)
            except Exception:
                errors.append(f"{f.name}: this image could not be read.")
                continue
            if n < services.MIN_CANDLES:
                errors.append(f"{f.name}: only {n} candles read, so it was still saved but adds little knowledge.")
            shot = KnowledgeScreenshot.objects.create(
                timeframe=tf, symbol=request.data.get("symbol", "")[:20], image=f, label=label,
                note=request.data.get("note", "")[:300], candles_detected=n, detected_bias=bias)
            created.append(ScreenshotSerializer(shot).data)
        return Response({"created": created, "errors": errors, "status": services.knowledge_status()},
                        status=201 if created else 400)


class ScreenshotDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = KnowledgeScreenshot.objects.all()
    serializer_class = ScreenshotSerializer


# ------------------------------------------------------------------ analysis
def _num(v):
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


class AnalysisRunView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        files = {tf: request.FILES.get(tf) for tf in TF_KEYS}
        missing = [tf for tf, f in files.items() if not f]
        if missing:
            return Response({"detail": "Please upload all 4 screenshots (H4, H1, M15 and M5). "
                                       f"Missing: {', '.join(missing)}.", "missing": missing}, status=400)
        bad = [tf for tf, f in files.items() if f.content_type not in IMAGE_TYPES]
        if bad:
            return Response({"detail": f"Use PNG, JPG or WebP for: {', '.join(bad)}."}, status=400)
        try:
            result = services.run_analysis(files, _num(request.data.get("m5_high")), _num(request.data.get("m5_low")))
        except Exception as exc:
            return Response({"detail": f"Analysis failed: {exc}"}, status=422)
        a = Analysis.objects.create(
            user=request.user, symbol=(request.data.get("symbol") or "")[:20].upper(),
            h4=files["H4"], h1=files["H1"], m15=files["M15"], m5=files["M5"], result=result,
            signal=result["signal"], confidence=result["confidence"], entry=result["entry"],
            stop_loss=result["stop_loss"], take_profit=result["take_profit"], rr=result["rr"],
            elapsed_ms=result["elapsed_ms"])
        return Response(AnalysisSerializer(a).data, status=201)


class AnalysisListView(generics.ListAPIView):
    serializer_class = AnalysisListSerializer

    def get_queryset(self):
        return Analysis.objects.filter(user=self.request.user)[:100]


class AnalysisDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = AnalysisSerializer

    def get_queryset(self):
        return Analysis.objects.filter(user=self.request.user)


# ------------------------------------------------------------------ dashboard + reports
class DashboardView(APIView):
    def get(self, request):
        mine = Analysis.objects.filter(user=request.user)
        return Response({
            "knowledge": services.knowledge_status(),
            "totals": {
                "analyses": mine.count(),
                "signals": mine.exclude(signal="WAIT").count(),
                "pending": mine.filter(outcome="pending").exclude(signal="WAIT").count(),
            },
            "recent": AnalysisListSerializer(mine[:5], many=True).data,
        })


class ReportsView(APIView):
    def get(self, request):
        mine = Analysis.objects.filter(user=request.user)
        closed = mine.filter(outcome__in=["win", "loss", "breakeven"])
        wins, losses = closed.filter(outcome="win").count(), closed.filter(outcome="loss").count()
        decided = wins + losses

        curve, total = [], 0.0
        for a in closed.order_by("created"):
            total += (a.rr or 0) if a.outcome == "win" else -1 if a.outcome == "loss" else 0
            curve.append({"id": a.id, "r": round(total, 2), "at": a.created})
        gross_win = sum((a.rr or 0) for a in closed.filter(outcome="win"))

        by_symbol = list(closed.exclude(symbol="").values("symbol").annotate(n=Count("id")))
        for row in by_symbol:
            q = closed.filter(symbol=row["symbol"])
            w, l = q.filter(outcome="win").count(), q.filter(outcome="loss").count()
            row["win_rate"] = round(w / (w + l) * 100, 1) if (w + l) else None

        return Response({
            "analyses": mine.count(),
            "signals": mine.exclude(signal="WAIT").count(),
            "waits": mine.filter(signal="WAIT").count(),
            "closed": closed.count(), "wins": wins, "losses": losses,
            "breakeven": closed.filter(outcome="breakeven").count(),
            "win_rate": round(wins / decided * 100, 1) if decided else None,
            "profit_factor": round(gross_win / losses, 2) if losses else None,
            "net_r": round(total, 2),
            "avg_confidence": round(mine.aggregate(a=Avg("confidence"))["a"] or 0, 1),
            "avg_ms": round(mine.aggregate(a=Avg("elapsed_ms"))["a"] or 0, 1),
            "by_symbol": by_symbol, "curve": curve,
            "by_signal": {"BUY": mine.filter(signal="BUY").count(), "SELL": mine.filter(signal="SELL").count()},
        })
