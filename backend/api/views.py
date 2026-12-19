from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.db.models import Avg, Count
from rest_framework import generics
from rest_framework.authtoken.models import Token
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from . import backtest as bt_engine
from django.db.models import Sum
from . import services
from .models import Analysis, Backtest, KnowledgeDocument, KnowledgeNote, KnowledgeScreenshot, TIMEFRAMES
from .serializers import (AnalysisListSerializer, AnalysisSerializer, BacktestListSerializer, DocumentSerializer, NoteSerializer,
                          ScreenshotSerializer, UserSerializer, BacktestSerializer)

TF_KEYS = [t[0] for t in TIMEFRAMES]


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
            except Exception as exc:
                errors.append(f"{f.name}: this PDF could not be read ({type(exc).__name__}: {exc}).")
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
    serializer_class = DocumentSerializer


class ImageUploadView(APIView):
    """One door for charts, SVGs and annotated images. The system decides what each file is."""
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        files = request.FILES.getlist("images")
        if not files:
            return Response({"detail": "Choose at least one image."}, status=400)
        tf_choice = request.data.get("timeframe", "auto")
        symbol = (request.data.get("symbol") or "")[:20].upper()
        charts, notes, errors = [], [], []

        for f in files:
            if not services.is_supported_image(f):
                errors.append(f"{f.name}: use PNG, JPG, WebP, GIF, BMP, TIFF or SVG.")
                continue
            try:
                info = services.read_training_image(f)
            except Exception as exc:
                errors.append(f"{f.name}: this image could not be read ({exc}).")
                continue
            text, scan = info["text"], info["scan"]
            title = f.name.rsplit(".", 1)[0]
            is_chart = bool(scan and scan["n"] >= services.MIN_CANDLES)

            shot = None
            if is_chart:
                tf = tf_choice if tf_choice in TF_KEYS else services.guess_timeframe(f.name, text)
                if not tf:
                    errors.append(f"{f.name}: looks like a chart but the timeframe is unclear. "
                                  "Pick H4, H1, M15 or M5 and upload it again.")
                else:
                    label = scan["label"]
                    source = "hindsight" if label else ""
                    if not label:
                        label = services.text_bias(text)
                        source = "text" if label else ""
                    shot = KnowledgeScreenshot.objects.create(
                        timeframe=tf, symbol=symbol, image=f, label=label, label_source=source,
                        candles_detected=scan["n"], detected_bias=scan["bias"])
                    charts.append(ScreenshotSerializer(shot).data)

            if len(text) >= 40:
                kind = "svg" if services.is_svg(f) else "image"
                note = KnowledgeNote.objects.create(
                    title=title, file=shot.image.name if shot else f, source=kind, text=text)
                notes.append(NoteSerializer(note).data)

            if not is_chart and len(text) < 40:
                hint = "" if services.ocr_available() else " (install rapidocr-onnxruntime so text in images can be read)"
                errors.append(f"{f.name}: no chart candles and no readable text found{hint}.")

        return Response({"charts": charts, "notes": notes, "errors": errors, "status": services.knowledge_status()},
                        status=201 if (charts or notes) else 400)


class ScreenshotListView(generics.ListAPIView):
    serializer_class = ScreenshotSerializer

    def get_queryset(self):
        qs = KnowledgeScreenshot.objects.all()
        tf = self.request.query_params.get("timeframe")
        return (qs.filter(timeframe=tf) if tf in TF_KEYS else qs)[:200]


class ScreenshotDetailView(generics.RetrieveDestroyAPIView):
    queryset = KnowledgeScreenshot.objects.all()
    serializer_class = ScreenshotSerializer


class NoteListView(generics.ListAPIView):
    queryset = KnowledgeNote.objects.all()
    serializer_class = NoteSerializer


class NoteDeleteView(generics.DestroyAPIView):
    queryset = KnowledgeNote.objects.all()
    serializer_class = NoteSerializer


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
            return Response({"detail": "Please upload all 4 charts (H4, H1, M15 and M5). "
                                       f"Missing: {', '.join(missing)}.", "missing": missing}, status=400)
        bad = [tf for tf, f in files.items() if not services.is_supported_image(f)]
        if bad:
            return Response({"detail": f"Use PNG, JPG, WebP, GIF, BMP, TIFF or SVG for: {', '.join(bad)}."},
                            status=400)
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



class BacktestRunView(APIView):
    """2 charts (H1 + M15) or all 4. The engine does the rest."""
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        files = {tf: request.FILES.get(tf) for tf in TF_KEYS}
        missing = [tf for tf in ("H1", "M15") if not files[tf]]
        if missing:
            return Response({"detail": f"Upload at least the H1 and M15 charts. Missing: {', '.join(missing)}."},
                            status=400)
        if bool(files["H4"]) != bool(files["M5"]):
            return Response({"detail": "Upload either 2 charts (H1 and M15) or all 4 (H4, H1, M15 and M5)."},
                            status=400)
        files = {tf: f for tf, f in files.items() if f}
        bad = [tf for tf, f in files.items() if not services.is_supported_image(f)]
        if bad:
            return Response({"detail": f"Use PNG, JPG, WebP, GIF, BMP, TIFF or SVG for: {', '.join(bad)}."}, status=400)

        side = request.data.get("side")
        outcome = request.data.get("outcome")
        try:
            result = bt_engine.run_backtest(
                files, _num(request.data.get("m5_high")), _num(request.data.get("m5_low")),
                side if side in ("long", "short") else None,
                outcome if outcome in bt_engine.OUTCOMES else None)
        except Exception as exc:
            return Response({"detail": f"Backtest failed: {exc}"}, status=422)

        info = result["backtest"]
        trade = info["trade"]
        bt = Backtest.objects.create(
            user=request.user, symbol=(request.data.get("symbol") or "")[:20].upper(),
            h4=files.get("H4"), h1=files["H1"], m15=files["M15"], m5=files.get("M5"),
            result=result, side=trade["side"], outcome=trade["outcome"],
            r_multiple=bt_engine.r_multiple(trade, result.get("rr")),
            engine_signal=result["signal"], engine_agrees=info["agrees"], confidence=result["confidence"],
            notes=(request.data.get("notes") or "")[:2000], lesson="\n".join(info["review"]),
            elapsed_ms=result["elapsed_ms"])
        try:
            bt_engine.learn_from_backtest(bt)
        except Exception:
            pass                                   # learning must never break saving the backtest
        return Response(BacktestSerializer(bt).data, status=201)


class BacktestListView(generics.ListAPIView):
    serializer_class = BacktestListSerializer

    def get_queryset(self):
        return Backtest.objects.filter(user=self.request.user)[:200]


class BacktestDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = BacktestSerializer

    def get_queryset(self):
        return Backtest.objects.filter(user=self.request.user)

    def perform_update(self, serializer):
        bt = serializer.save()
        trade = ((bt.result or {}).get("backtest") or {}).get("trade") or {}
        bt.r_multiple = bt_engine.r_multiple({"rr": trade.get("rr"), "outcome": bt.outcome}, (bt.result or {}).get("rr"))
        bt.save(update_fields=["r_multiple"])


class BacktestStatsView(APIView):
    def get(self, request):
        mine = Backtest.objects.filter(user=request.user)
        closed = mine.filter(outcome__in=["win", "loss", "breakeven"])
        wins, losses = closed.filter(outcome="win").count(), closed.filter(outcome="loss").count()
        agreed = closed.filter(engine_agrees=True)
        a_wins, a_losses = agreed.filter(outcome="win").count(), agreed.filter(outcome="loss").count()
        net_r = closed.aggregate(s=Sum("r_multiple"))["s"] or 0
        return Response({
            "total": mine.count(), "closed": closed.count(), "wins": wins, "losses": losses,
            "breakeven": closed.filter(outcome="breakeven").count(),
            "win_rate": round(wins / (wins + losses) * 100, 1) if (wins + losses) else None,
            "net_r": round(net_r, 2),
            "avg_r": round(net_r / closed.count(), 2) if closed.count() else None,
            "engine_agree_rate": round(agreed.count() / closed.count() * 100, 1) if closed.count() else None,
            "engine_win_rate": round(a_wins / (a_wins + a_losses) * 100, 1) if (a_wins + a_losses) else None,
        })