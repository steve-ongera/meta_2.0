"""
meta_2.0 analysis engine.

Pipeline (no external API, no internet, OpenCV + NumPy; OCR and SVG rendering are optional extras):
  image / SVG -> candle extraction (green/red colour segmentation)
              -> swings, BOS, FVG, liquidity (sweeps / equal highs-lows)
              -> multi-timeframe bias (H4 > H1 > M15 > M5)
              -> M5 entry model: liquidity sweep -> BOS -> FVG retrace
                 (falls back to the FVG that started the move when no new FVG formed after the sweep)
              -> entry / stop loss / take profit + drawable overlay geometry
              -> real prices from the M5 price axis (OCR) or from the highs/lows you type

Knowledge sources: PDFs, plus any image or SVG. Text inside images is read with OCR (rapidocr / pytesseract),
text inside SVGs is read straight from the file. Training charts label themselves by holding back the last
25% of candles and checking what price did there. Backtests (see backtest.py) add their charts and results
to the same knowledge.

Internally all prices are "up" coordinates u = image_height - pixel_y, so higher = higher price.
Bearish setups are solved by mirroring (u -> -u) and reusing the bullish logic.
"""
import io
import re
import time

import cv2
import numpy as np

try:
    from defusedxml import ElementTree as _ET
except ImportError:  # falls back to the standard library parser
    import xml.etree.ElementTree as _ET

TIMEFRAMES = ["H4", "H1", "M15", "M5"]
TF_WEIGHT = {"H4": 3.0, "H1": 2.0, "M15": 1.5, "M5": 1.0}
SWING_K = 3
MIN_CANDLES = 15
HINDSIGHT_MIN = 40          # candles needed to hold back the last 25% as a self-check
SIGNAL_THRESHOLD = 60       # confluence score needed before we say BUY / SELL
LOOKBACK = 70               # how many recent candles an entry model may use
TARGETS = {"notes": 10, "shots_per_tf": 25, "labeled": 40}
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".svg")

CONCEPTS = {
    "Liquidity": ["liquidity", "equal high", "equal low", "sweep", "stop hunt", "buy-side", "sell-side"],
    "BOS": ["break of structure", "bos", "choch", "market structure", "swing high", "swing low"],
    "FVG": ["fair value gap", "fvg", "imbalance", "inefficiency"],
    "Entry": ["entry", "retrace", "mitigation", "order block", "stop loss", "take profit", "risk"],
}


# --------------------------------------------------------------------------- file formats
def _read_bytes(f):
    f.seek(0)
    data = f.read()
    f.seek(0)
    return data


def is_supported_image(f):
    return f.name.lower().endswith(IMAGE_EXTS)


def is_svg(f):
    return f.name.lower().endswith(".svg") or getattr(f, "content_type", "") == "image/svg+xml"


def _pil_decode(data):
    """Fallback for GIF / TIFF / odd WebP files that OpenCV cannot open."""
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(data)).convert("RGB")
        return cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)
    except Exception:
        return None


def rasterize_svg(data):
    try:
        import cairosvg
    except ImportError:
        raise ValueError("SVG charts need the cairosvg package (pip install cairosvg).")
    png = cairosvg.svg2png(bytestring=data, output_width=1600, background_color="white")
    return cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)


def svg_text(f):
    """Every text label inside an SVG (no rendering needed)."""
    try:
        root = _ET.fromstring(_read_bytes(f))
    except Exception:
        return ""
    lines = []
    for el in root.iter():
        tag = el.tag.rsplit("}", 1)[-1] if isinstance(el.tag, str) else ""
        if tag in ("text", "tspan", "title", "desc") and el.text and el.text.strip():
            lines.append(" ".join(el.text.split()))
    return "\n".join(dict.fromkeys(lines))


# --------------------------------------------------------------------------- OCR (optional)
_OCR = {"tried": False, "engine": None}


def _ocr_engine():
    if not _OCR["tried"]:
        _OCR["tried"] = True
        try:
            from rapidocr_onnxruntime import RapidOCR
            _OCR["engine"] = ("rapid", RapidOCR())
        except Exception:
            try:
                import pytesseract
                pytesseract.get_tesseract_version()
                _OCR["engine"] = ("tess", pytesseract)
            except Exception:
                pass
    return _OCR["engine"]


def ocr_available():
    return _ocr_engine() is not None


def ocr_text(img):
    eng = _ocr_engine()
    if not eng:
        return ""
    try:
        if eng[0] == "rapid":
            res, _ = eng[1](img)
            return "\n".join(r[1] for r in (res or []))
        return eng[1].image_to_string(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    except Exception:
        return ""


def calibrate_price_axis(img):
    """Read the price labels on the right-hand axis and fit price = a * u + b (u = image_height - pixel_y).
    Returns (a, b), or None when the axis cannot be read reliably (needs rapidocr)."""
    eng = _ocr_engine()
    if not eng or eng[0] != "rapid":
        return None
    H, W = img.shape[:2]
    try:
        res, _ = eng[1](img[:, int(W * 0.86):])
    except Exception:
        return None
    pts = []
    for item in (res or []):
        box, text = item[0], item[1]
        t = str(text).replace(",", "").replace(" ", "")
        if re.fullmatch(r"\d+(\.\d+)?", t):
            pts.append((H - sum(p[1] for p in box) / 4.0, float(t)))
    while len(pts) >= 4:
        u = np.array([p[0] for p in pts])
        v = np.array([p[1] for p in pts])
        if v.max() - v.min() <= 0:
            return None
        a, b = np.polyfit(u, v, 1)
        err = np.abs(a * u + b - v)
        if err.max() <= 0.01 * (v.max() - v.min()):
            return (float(a), float(b)) if a > 0 else None
        pts.pop(int(np.argmax(err)))            # drop the worst label (badge, crosshair, misread) and refit
    return None


_TF_PATTERNS = {
    "M5": r"\b(m5|5m|5 ?min\w*)\b", "M15": r"\b(m15|15m|15 ?min\w*)\b",
    "H1": r"\b(h1|1h|60m|1 ?hour)\b", "H4": r"\b(h4|4h|240m|4 ?hours?)\b",
}


def guess_timeframe(name, text=""):
    """Timeframe from the file name first, then from the text in the image. None if unclear."""
    for source in (re.sub(r"[_\-.]+", " ", name.lower()), (text or "")[:300].lower()):
        hits = [tf for tf, pat in _TF_PATTERNS.items() if re.search(pat, source)]
        if len(hits) == 1:
            return hits[0]
    return None


def text_bias(text):
    """Only used when a chart has no visible outcome: does the analyst text clearly say up or down?"""
    low = (text or "").lower()
    b = len(re.findall(r"\b(bullish|uptrend|higher highs?)\b", low))
    s = len(re.findall(r"\b(bearish|downtrend|lower lows?)\b", low))
    if b >= 2 and b >= 2 * s:
        return "bull"
    if s >= 2 and s >= 2 * b:
        return "bear"
    return ""


# --------------------------------------------------------------------------- vision
def load_image(f):
    if hasattr(f, "read"):
        data = _read_bytes(f)
        if is_svg(f):
            img = rasterize_svg(data)
        else:
            img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
            if img is None:
                img = _pil_decode(data)
    else:
        img = cv2.imread(str(f))
    if img is None:
        raise ValueError("Could not read the image file.")
    h, w = img.shape[:2]
    if w > 1600:
        s = 1600 / w
        img = cv2.resize(img, (1600, int(h * s)), interpolation=cv2.INTER_AREA)
    return img


def _merge_split_candles(raw):
    """A candle whose wick and body were read as two components becomes one candle."""
    if len(raw) < 3:
        return raw
    gaps = np.diff([r[0] for r in raw])
    real = gaps[gaps > 3]
    pitch = float(np.median(real)) if len(real) else 8.0
    merged = []
    for r in raw:
        if merged and abs(r[0] - merged[-1][0]) <= max(2.0, 0.35 * pitch):
            m = merged[-1]
            big = r if r[1] > m[1] else m          # the wider piece carries the body
            merged[-1] = (big[0], big[1], min(m[2], r[2]), max(m[3], r[3]), big[4], big[5], big[6])
        else:
            merged.append(r)
    return merged


def extract_candles(img):
    """Find green/red candles. Returns arrays in 'up' coordinates, left to right."""
    H, W = img.shape[:2]
    x0, x1 = int(W * 0.01), int(W * 0.93)       # ignore right price axis
    y0, y1 = int(H * 0.05), int(H * 0.92)       # ignore top toolbar / bottom time axis
    roi = img[y0:y1, x0:x1]
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    green = cv2.inRange(hsv, (35, 70, 60), (100, 255, 255))
    red = cv2.inRange(hsv, (0, 70, 80), (8, 255, 255)) | cv2.inRange(hsv, (165, 70, 80), (180, 255, 255))

    raw = []
    for mask, bull in ((green, True), (red, False)):
        n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
        for i in range(1, n):
            x, y, w, h, area = stats[i]
            if h < 3 or w > 40 or area < 4:
                continue
            comp = labels[y:y + h, x:x + w] == i
            rows = comp.sum(axis=1)
            body = np.where(rows >= max(2, 0.6 * rows.max()))[0] if w >= 2 else []
            if len(body):
                bt, bb = y + body[0], y + body[-1]
            else:
                bt = bb = y + h // 2
            raw.append((x0 + x + w / 2.0, w, y0 + y, y0 + y + h - 1, y0 + bt, y0 + bb, bull))

    if raw:
        mw = float(np.median([r[1] for r in raw]))
        raw = [r for r in raw if r[1] <= max(4.0, 3 * mw)]
    raw.sort(key=lambda r: r[0])
    raw = _merge_split_candles(raw)

    xs = np.array([r[0] for r in raw], dtype=float)
    hi = np.array([H - r[2] for r in raw], dtype=float)
    lo = np.array([H - r[3] for r in raw], dtype=float)
    top = np.array([H - r[4] for r in raw], dtype=float)
    bot = np.array([H - r[5] for r in raw], dtype=float)
    bull = np.array([r[6] for r in raw], dtype=bool)
    op = np.where(bull, bot, top)
    cl = np.where(bull, top, bot)
    pitch = float(np.median(np.diff(xs))) if len(xs) > 2 else 8.0
    return {"x": xs, "hi": hi, "lo": lo, "op": op, "cl": cl, "W": W, "H": H, "pitch": max(pitch, 2.0)}


def truncate_candles(cd, x_cut):
    """Keep only the candles that formed before x_cut (pixels). Leaves the data alone if too few would remain.
    Used by backtests so the engine reads the chart as it looked before the entry."""
    keep = cd["x"] < x_cut - 0.5 * cd["pitch"]
    if int(keep.sum()) < MIN_CANDLES:
        return cd
    out = dict(cd)
    for k in ("x", "hi", "lo", "op", "cl"):
        out[k] = cd[k][keep]
    out["u_full"] = (float(cd["lo"].min()), float(cd["hi"].max()))
    return out


# --------------------------------------------------------------------------- structure
def find_swings(hi, lo, k=SWING_K):
    sh, sl = [], []
    for i in range(k, len(hi) - k):
        if hi[i] > hi[i - k:i].max() and hi[i] >= hi[i + 1:i + k + 1].max():
            sh.append((i, float(hi[i])))
        if lo[i] < lo[i - k:i].min() and lo[i] <= lo[i + 1:i + k + 1].min():
            sl.append((i, float(lo[i])))
    return sh, sl


def find_bos(cl, sh, sl, k=SWING_K):
    events, used_h, used_l = [], set(), set()
    for j in range(len(cl)):
        broken = [(i, l) for i, l in sh if i + k <= j and i not in used_h and cl[j] > l]
        if broken:
            i, l = max(broken, key=lambda t: t[0])
            events.append({"dir": "bull", "i": i, "j": j, "level": l})
            used_h.update(b[0] for b in broken)
        broken = [(i, l) for i, l in sl if i + k <= j and i not in used_l and cl[j] < l]
        if broken:
            i, l = max(broken, key=lambda t: t[0])
            events.append({"dir": "bear", "i": i, "j": j, "level": l})
            used_l.update(b[0] for b in broken)
    return events


def find_fvg(hi, lo, atr):
    out, n, min_gap = [], len(hi), 0.12 * atr
    for i in range(2, n):
        if hi[i - 1] - lo[i - 1] < 0.6 * atr:       # middle candle must show displacement
            continue
        if lo[i] - hi[i - 2] >= min_gap:
            top, bot, d = float(lo[i]), float(hi[i - 2]), "bull"
            later = lo[i + 1:]
            end = n - 1
            if len(later) and later.min() <= bot:
                state, end = "filled", i + 1 + int(np.argmax(later <= bot))
            elif len(later) and later.min() < top:
                state = "tapped"
            else:
                state = "open"
        elif lo[i - 2] - hi[i] >= min_gap:
            top, bot, d = float(lo[i - 2]), float(hi[i]), "bear"
            later = hi[i + 1:]
            end = n - 1
            if len(later) and later.max() >= top:
                state, end = "filled", i + 1 + int(np.argmax(later >= top))
            elif len(later) and later.max() > bot:
                state = "tapped"
            else:
                state = "open"
        else:
            continue
        out.append({"dir": d, "i": i, "top": top, "bot": bot, "state": state, "end": end})
    return out


def find_liquidity(hi, lo, cl, sh, sl, atr, k=SWING_K):
    tol, n, out = 0.2 * atr, len(hi), []
    for side, swings in (("buy", sh), ("sell", sl)):
        for i, lvl in swings:
            eq = any(i2 != i and abs(i2 - i) <= 80 and abs(l2 - lvl) <= tol for i2, l2 in swings)
            status, sweep = "open", None
            for j in range(i + k + 1, n):
                if side == "buy" and hi[j] > lvl:
                    status, sweep = ("swept", j) if cl[j] < lvl else ("broken", None)
                    break
                if side == "sell" and lo[j] < lvl:
                    status, sweep = ("swept", j) if cl[j] > lvl else ("broken", None)
                    break
            out.append({"side": side, "i": i, "level": lvl, "eq": eq, "status": status, "sweep": sweep})
    return out


def analyze_arrays(hi, lo, op, cl):
    n = len(hi)
    atr = float(np.mean((hi - lo)[-60:])) or 1.0
    sh, sl = find_swings(hi, lo)
    return {
        "n": n, "atr": atr, "sh": sh, "sl": sl,
        "bos": find_bos(cl, sh, sl),
        "fvg": find_fvg(hi, lo, atr),
        "liq": find_liquidity(hi, lo, cl, sh, sl, atr),
    }


def tf_bias(s, cl):
    """-1 (bearish) .. +1 (bullish) from last BOS and recent drift."""
    v = 0.0
    if s["bos"]:
        last = max(s["bos"], key=lambda b: b["j"])
        v += 0.6 * (1 if last["dir"] == "bull" else -1)
    m = cl[-min(40, len(cl)):]
    if len(m) > 5:
        slope = np.polyfit(np.arange(len(m)), m, 1)[0] * len(m)
        v += 0.4 * float(np.tanh(slope / (s["atr"] * 6)))
    d = "bull" if v > 0.2 else "bear" if v < -0.2 else "neutral"
    return v, d


# --------------------------------------------------------------------------- entry model
def bull_setup(s, hi, lo, cl):
    """Sweep sell-side liquidity -> bullish BOS -> bullish FVG -> entry at FVG midpoint.

    If no FVG formed after the sweep (the usual case when the displacement came first and the sweep
    happened later in a pullback), fall back to the nearest unfilled FVG that started the move and wait
    for price to retrace into it."""
    n, atr = s["n"], s["atr"]
    last = float(cl[-1])
    sweeps = [l for l in s["liq"] if l["side"] == "sell" and l["status"] == "swept" and l["sweep"] >= n - LOOKBACK]
    sweep = max(sweeps, key=lambda l: l["sweep"]) if sweeps else None
    bos_c = [b for b in s["bos"] if b["dir"] == "bull" and b["j"] >= n - LOOKBACK
             and (sweep is None or b["j"] >= sweep["sweep"])]
    bos = max(bos_c, key=lambda b: b["j"]) if bos_c else None
    out = {"sweep": sweep, "bos": bos, "fvg": None, "fallback": False}
    if not bos:
        return out
    origin = sweep["sweep"] if sweep else bos["i"]
    fv = [f for f in s["fvg"] if f["dir"] == "bull" and f["state"] != "filled" and origin <= f["i"] <= bos["j"] + 3]
    fallback = False
    if not fv:
        fv = [f for f in s["fvg"] if f["dir"] == "bull" and f["state"] != "filled"
              and f["i"] < bos["j"] and f["bot"] <= last]
        fallback = True
    if not fv:
        return out
    if fallback:
        fvg = min(fv, key=lambda f: abs(last - (f["top"] + f["bot"]) / 2))   # nearest zone to price
    else:
        fvg = max(fv, key=lambda f: f["i"])
    entry = (fvg["top"] + fvg["bot"]) / 2
    if sweep and not fallback:
        stop = float(lo[sweep["sweep"]:fvg["i"] + 1].min()) - 0.1 * atr
    else:
        stop = float(lo[max(0, fvg["i"] - 2):fvg["i"] + 1].min()) - 0.1 * atr
    risk = entry - stop
    if risk <= 0:
        return out
    targets = sorted([l for l in s["liq"] if l["side"] == "buy" and l["status"] == "open" and l["level"] > entry],
                     key=lambda l: l["level"])
    tp_liq = next((l for l in targets if (l["level"] - entry) / risk >= 2), None)
    tp_2r = entry + 2 * risk
    ref = fvg["i"] if fallback else origin
    extreme = float(hi[ref:].max())
    if tp_liq:
        tp, src = tp_liq["level"], "liquidity"
    elif tp_2r <= last and extreme > tp_2r:
        tp, src = extreme, "extreme"        # 2R is already behind price, aim for the prior swing extreme
    else:
        tp, src = tp_2r, "2R"
    if last <= stop:
        state = "invalid"
    elif fvg["bot"] <= last <= fvg["top"]:
        state = "in_zone"
    elif last > fvg["top"]:
        state = "retrace"
    else:
        state = "through"
    out.update(fvg=fvg, entry=entry, stop=stop, tp=tp, tp_src=src, tp_liq=tp_liq,
               rr=(tp - entry) / risk, state=state, fallback=fallback)
    return out


def solve_direction(direction, hi, lo, op, cl, s_orig):
    """Returns setup in ORIGINAL coordinates (bear solved by mirroring)."""
    if direction == "bull":
        return bull_setup(s_orig, hi, lo, cl)
    s2 = analyze_arrays(-lo, -hi, -op, -cl)
    r = bull_setup(s2, -lo, -hi, -cl)
    for k in ("entry", "stop", "tp"):
        if r.get(k) is not None:
            r[k] = -r[k]
    return r


# --------------------------------------------------------------------------- overlay geometry
def build_overlay(cd, s, setup=None, direction=None):
    x, H, W, pitch = cd["x"], cd["H"], cd["W"], cd["pitch"]
    hi, lo = cd["hi"], cd["lo"]
    n = len(x)
    Y = lambda u: round(float(H - u), 1)
    used_fvg = setup["fvg"]["i"] if setup and setup.get("fvg") else None
    used_bos = (setup["bos"]["i"], setup["bos"]["j"]) if setup and setup.get("bos") else None
    used_sweep = (setup["sweep"]["i"], setup["sweep"]["sweep"]) if setup and setup.get("sweep") else None
    used_tp = setup["tp_liq"]["i"] if setup and setup.get("tp_liq") else None

    fvgs = [f for f in s["fvg"] if f["state"] != "filled" or f["i"] == used_fvg][-6:]
    if used_fvg is not None and not any(f["i"] == used_fvg for f in fvgs):
        fvgs.append(next(f for f in s["fvg"] if f["i"] == used_fvg))     # always draw the FVG the entry uses
    fvgs_out = []
    for f in fvgs:
        e = min(f["end"], n - 1)
        fvgs_out.append({
            "dir": f["dir"], "state": f["state"],
            "x1": round(float(x[f["i"] - 2] - pitch / 2), 1), "x2": round(float(x[e] + pitch / 2), 1),
            "y1": Y(f["top"]), "y2": Y(f["bot"]), "used": f["i"] == used_fvg and f["dir"] == (
                "bull" if direction == "bull" else "bear"),
        })
    bos_out = []
    for b in s["bos"][-6:]:
        bos_out.append({
            "dir": b["dir"], "x1": round(float(x[b["i"]]), 1), "x2": round(float(x[b["j"]]), 1), "y": Y(b["level"]),
            "used": (b["i"], b["j"]) == used_bos and b["dir"] == direction,
        })
    swept = [l for l in s["liq"] if l["status"] == "swept"][-4:]
    opened = [l for l in s["liq"] if l["status"] == "open"][-4:]
    liq_out = []
    for l in swept + opened:
        item = {
            "side": l["side"], "eq": l["eq"], "status": l["status"],
            "x1": round(float(x[l["i"]]), 1), "y": Y(l["level"]),
            "x2": round(float(x[l["sweep"]]) if l["sweep"] is not None else float(x[-1] + pitch * 3), 1),
            "used": (l["i"], l["sweep"]) == used_sweep or l["i"] == used_tp,
            "role": "target" if l["i"] == used_tp and l["status"] == "open" else "sweep",
        }
        if l["sweep"] is not None:
            j = l["sweep"]
            item["sx"] = round(float(x[j]), 1)
            item["sy"] = Y(hi[j] if l["side"] == "buy" else lo[j])
        liq_out.append(item)
    return {"width": W, "height": H, "candles": int(n), "fvg": fvgs_out, "bos": bos_out, "liquidity": liq_out,
            "trade": None}


# --------------------------------------------------------------------------- knowledge (DB-backed)
def knowledge_status():
    from .models import Analysis, Backtest, KnowledgeDocument, KnowledgeNote, KnowledgeScreenshot
    docs = KnowledgeDocument.objects.count()
    notes = KnowledgeNote.objects.count()
    per_tf = {tf: KnowledgeScreenshot.objects.filter(timeframe=tf).count() for tf in TIMEFRAMES}
    checked = KnowledgeScreenshot.objects.exclude(label="").count()
    closed = ["win", "loss", "breakeven"]
    # every closed analysis and every closed backtest is teaching material
    reviewed = (Analysis.objects.filter(outcome__in=closed).count()
                + Backtest.objects.filter(outcome__in=closed).count())

    notes_part = min((docs + notes) / TARGETS["notes"], 1) * 25
    shot_part = sum(min(n / TARGETS["shots_per_tf"], 1) for n in per_tf.values()) / 4 * 50
    teach_part = min((checked + reviewed) / TARGETS["labeled"], 1) * 25
    pct = round(notes_part + shot_part + teach_part, 1)

    tips = []
    if docs + notes < TARGETS["notes"]:
        tips.append(f"Add {TARGETS['notes'] - docs - notes} more note(s): PDFs, SVGs or annotated chart images.")
    for tf, n in per_tf.items():
        if n < TARGETS["shots_per_tf"]:
            tips.append(f"Add {TARGETS['shots_per_tf'] - n} more {tf} chart(s).")
    if checked + reviewed < TARGETS["labeled"]:
        tips.append("Upload charts with 40+ candles so the system can check itself, run backtests and mark analysis outcomes.")
    level = ("Empty" if pct < 5 else "Beginner" if pct < 30 else "Learning" if pct < 60
             else "Capable" if pct < 85 else "Well trained")
    return {
        "percent": pct, "level": level,
        "parts": {"notes": round(notes_part, 1), "screenshots": round(shot_part, 1), "teaching": round(teach_part, 1)},
        "counts": {"documents": docs, "image_notes": notes, "screenshots": per_tf,
                   "checked": checked, "reviewed": reviewed},
        "tips": tips[:5],
    }


def tf_reliability():
    """How often our detected bias matched the system's own check of the chart, per timeframe -> weight multiplier."""
    from .models import KnowledgeScreenshot
    out = {}
    for tf in TIMEFRAMES:
        qs = KnowledgeScreenshot.objects.filter(timeframe=tf, label__in=["bull", "bear"]).exclude(
            detected_bias__in=["", "neutral"])
        n = qs.count()
        rel = 0.5
        if n >= 5:
            hits = sum(1 for k in qs if k.detected_bias == k.label)
            rel = (hits + 1) / (n + 2)
        out[tf] = round(0.6 + 0.8 * rel, 3)
    return out


def history_stats():
    """Wins and losses of the engine's own calls: analyses you marked, plus backtests where the engine
    would have taken the same trade you did."""
    from .models import Analysis, Backtest
    wins = (Analysis.objects.filter(outcome="win").count()
            + Backtest.objects.filter(engine_agrees=True, outcome="win").count())
    losses = (Analysis.objects.filter(outcome="loss").count()
              + Backtest.objects.filter(engine_agrees=True, outcome="loss").count())
    return wins, losses


def _chunks(text):
    """Windows of up to 3 sentences/lines. Works for PDF paragraphs and OCR line output."""
    parts = [" ".join(p.split()) for p in re.split(r"\n\s*\n|(?<=[.!?])\s+|\n", text or "")]
    parts = [p for p in parts if len(p) > 2][:600]
    out = []
    for i in range(len(parts)):
        c = " ".join(parts[i:i + 3])
        if 60 <= len(c) <= 900:
            out.append(c)
    return out


def retrieve_notes():
    """Best matching passage per concept, from PDFs and from text read out of images / SVGs."""
    from .models import KnowledgeDocument, KnowledgeNote
    sources = [(d.title, "pdf", d.file, d.text) for d in KnowledgeDocument.objects.all()]
    sources += [(n.title, n.source, n.file, n.text) for n in KnowledgeNote.objects.all()]
    chunks = []
    for title, kind, file, text in sources:
        try:
            url = file.url
        except Exception:
            url = ""
        chunks += [(title, kind, url, c) for c in _chunks(text)]
    notes = []
    for concept, words in CONCEPTS.items():
        best, score = None, 0
        for item in chunks:
            low = item[3].lower()
            sc = sum(low.count(w) for w in words)
            if sc > score:
                best, score = item, sc
        if best:
            notes.append({"concept": concept, "doc": best[0], "kind": best[1], "url": best[2],
                          "text": best[3][:380]})
    return notes


def gather_context():
    w, l = history_stats()
    return {"reliability": tf_reliability(), "wins": w, "losses": l,
            "knowledge": knowledge_status()["percent"], "notes": retrieve_notes()}


def extract_pdf_text(f):
    from pypdf import PdfReader
    f.seek(0)
    reader = PdfReader(f)
    if reader.is_encrypted:
        reader.decrypt("")              # many downloaded PDFs use an empty password
    parts = []
    for p in reader.pages:
        try:
            parts.append(p.extract_text() or "")
        except Exception:
            parts.append("")            # one bad page should not fail the document
    f.seek(0)
    return "\n\n".join(parts), len(reader.pages)


def scan_chart(cd):
    """Bias from the first 75% of candles; the system's own label from what the last 25% did."""
    n = len(cd["x"])
    if n < MIN_CANDLES:
        return {"n": n, "bias": "neutral", "label": ""}
    hi, lo, op, cl = cd["hi"], cd["lo"], cd["op"], cd["cl"]
    if n >= HINDSIGHT_MIN:
        cut = int(n * 0.75)
        s = analyze_arrays(hi[:cut], lo[:cut], op[:cut], cl[:cut])
        bias = tf_bias(s, cl[:cut])[1]
        move = float(cl[-1] - cl[cut - 1])
        label = "bull" if move > s["atr"] else "bear" if move < -s["atr"] else "range"
    else:
        s = analyze_arrays(hi, lo, op, cl)
        bias, label = tf_bias(s, cl)[1], ""
    return {"n": n, "bias": bias, "label": label}


def read_training_image(f):
    """Any image/SVG -> {'text': notes found in it, 'scan': chart scan or None}."""
    text = svg_text(f) if is_svg(f) else ""
    try:
        img = load_image(f)
    except ValueError:
        if text:                        # SVG we cannot draw, but its text is still knowledge
            return {"text": text, "scan": None}
        raise
    if not text:
        text = ocr_text(img)
    return {"text": text.strip(), "scan": scan_chart(extract_candles(img))}


# --------------------------------------------------------------------------- main entry point
def _fmt(price):
    if price is None:
        return None
    d = 2 if abs(price) >= 1000 else 3 if abs(price) >= 20 else 5
    return round(float(price), d)


def run_analysis(files, m5_high=None, m5_low=None, context=None, cut_x=None, entry_tf="M5"):
    """files: dict of timeframe -> uploaded file. Charts that are missing are skipped (backtests may upload
    only H1 + M15).
    entry_tf: the timeframe the entry model runs on (M5 normally, M15 when only H1 + M15 were uploaded).
    m5_high / m5_low: highest and lowest price visible on the entry chart.
    cut_x: backtests pass the pixel x of the entry so only earlier candles of the entry chart are read."""
    t0 = time.perf_counter()
    ctx = context or gather_context()
    warnings, reasoning = [], []
    data, structs, overlays, imgs = {}, {}, {}, {}

    for tf in TIMEFRAMES:
        if files.get(tf) is None:
            continue                                   # backtests may upload only H1 + M15
        img = load_image(files[tf])
        imgs[tf] = img
        cd = extract_candles(img)
        if tf == entry_tf and cut_x:
            cd = truncate_candles(cd, cut_x)        # only look at candles before the entry
        data[tf] = cd
        if len(cd["x"]) < MIN_CANDLES:
            warnings.append(f"{tf}: only {len(cd['x'])} candles could be read. Use green/red candles with gaps "
                            f"between them and hide drawings.")
            overlays[tf] = {"width": cd["W"], "height": cd["H"], "candles": int(len(cd["x"])),
                            "fvg": [], "bos": [], "liquidity": [], "trade": None, "readable": False}
            continue
        structs[tf] = analyze_arrays(cd["hi"], cd["lo"], cd["op"], cd["cl"])

    # ---- multi-timeframe bias
    votes, per_tf, total_w = 0.0, {}, 0.0
    for tf, s in structs.items():
        v, d = tf_bias(s, data[tf]["cl"])
        w = TF_WEIGHT[tf] * ctx["reliability"].get(tf, 1.0)
        votes += v * w
        total_w += w
        per_tf[tf] = {"dir": d, "score": round(v, 2), "candles": s["n"], "bos": len(s["bos"]), "fvg": len(s["fvg"])}
    direction = "neutral"
    if total_w and abs(votes) >= 0.2 * total_w:
        direction = "bull" if votes > 0 else "bear"
    agree = 0.0
    if direction != "neutral" and total_w:
        agree = sum(TF_WEIGHT[tf] * ctx["reliability"].get(tf, 1.0) for tf in structs
                    if per_tf[tf]["dir"] == direction) / total_w

    signal, status, score, setup = "WAIT", "WAIT", 0.0, None
    if entry_tf not in structs:
        reasoning.append(f"The {entry_tf} screenshot could not be read, so no entry can be computed.")
    elif direction == "neutral":
        reasoning.append("Timeframes disagree (no clear higher-timeframe direction). Standing aside.")
    else:
        cd5, s5 = data[entry_tf], structs[entry_tf]
        setup = solve_direction(direction, cd5["hi"], cd5["lo"], cd5["op"], cd5["cl"], s5)
        word = "bullish" if direction == "bull" else "bearish"
        reasoning.append(f"Higher-timeframe bias is {word} ({round(agree * 100)}% of weighted timeframes agree).")
        sweep_name = "sell-side" if direction == "bull" else "buy-side"
        if setup.get("sweep"):
            reasoning.append(f"{entry_tf} swept {sweep_name} liquidity"
                             f"{' (equal ' + ('lows' if direction == 'bull' else 'highs') + ')' if setup['sweep']['eq'] else ''}.")
        else:
            reasoning.append(f"No recent {sweep_name} liquidity sweep on {entry_tf}.")
        if setup.get("bos"):
            reasoning.append(f"{entry_tf} printed a {word} break of structure after that.")
        else:
            reasoning.append(f"No {word} BOS on {entry_tf} yet.")
        if setup.get("fvg"):
            if setup.get("fallback"):
                reasoning.append(f"No new FVG formed after the sweep, so the {word} FVG that started the move "
                                 f"({setup['fvg']['state']}) is used. Price has to retrace into it; entry sits at its midpoint.")
            else:
                reasoning.append(f"A {word} fair value gap ({setup['fvg']['state']}) was left by the move; "
                                 f"entry sits at its midpoint.")
        elif setup.get("bos"):
            reasoning.append("No unfilled FVG remains from the displacement, so there is nothing to enter on.")

        if setup.get("fvg") and setup.get("entry") is not None:
            score += agree * 30
            score += 20 if setup["sweep"] else 0
            score += 20
            score += (20 if setup["fvg"]["state"] == "open" else 14) - (4 if setup.get("fallback") else 0)
            score += 10 if setup["rr"] >= 2 else 6 if setup["rr"] >= 1.5 else 0
            if setup["state"] == "invalid":
                reasoning.append("Price already closed beyond the stop level; this setup is invalid.")
                score = 0
        reasoning.append(f"Confluence score: {round(score)}/100 (minimum {SIGNAL_THRESHOLD}).")
        if score >= SIGNAL_THRESHOLD:
            signal = "BUY" if direction == "bull" else "SELL"
            status = {"in_zone": "ENTER NOW", "retrace": "PLACE LIMIT", "through": "PLACE LIMIT"}.get(
                setup["state"], "WAIT")
            if setup["state"] == "retrace":
                reasoning.append("Price is still away from the zone. Place a limit order and wait for the retrace.")
            elif setup["state"] == "in_zone":
                reasoning.append("Price is inside the entry zone right now.")
            elif setup["state"] == "through":
                reasoning.append("Price has pushed through the zone midpoint. Only take it if price comes back.")

    # ---- confidence = confluence, nudged by your own history and by knowledge level
    wins, losses = ctx["wins"], ctx["losses"]
    reviewed = wins + losses
    conf = score
    if reviewed:
        hist = (wins + 1) / (reviewed + 2) * 100
        wgt = min(reviewed / 20, 1) * 0.3
        conf = conf * (1 - wgt) + hist * wgt
    conf = conf * (0.8 + 0.2 * ctx["knowledge"] / 100)
    conf = round(min(conf, 99), 1)

    # ---- overlays for every readable timeframe
    for tf, s in structs.items():
        cd = data[tf]
        ov = build_overlay(cd, s, setup if tf == entry_tf else None, direction if tf == entry_tf else None)
        ov["readable"] = True
        overlays[tf] = ov

    # ---- trade block + price mapping (entry chart only)
    out = {"entry": None, "stop_loss": None, "take_profit": None, "rr": None}
    levels_pct, trade_notes = None, []
    if signal != "WAIT" and setup and setup.get("entry") is not None:
        cd5 = data[entry_tf]
        H, W = cd5["H"], cd5["W"]
        u_min, u_max = cd5.get("u_full") or (float(cd5["lo"].min()), float(cd5["hi"].max()))
        span = (u_max - u_min) or 1.0
        pct = lambda u: round((u - u_min) / span * 100, 1)
        levels_pct = {"entry": pct(setup["entry"]), "stop_loss": pct(setup["stop"]), "take_profit": pct(setup["tp"])}

        # price mapping: typed highs/lows first, otherwise read the price axis with OCR
        px = None
        if m5_high is not None and m5_low is not None and m5_high > m5_low:
            px = lambda u: m5_low + (u - u_min) / span * (m5_high - m5_low)
        else:
            cal = calibrate_price_axis(imgs[entry_tf])
            if cal:
                a, b = cal
                px = lambda u: a * u + b
                reasoning.append(f"Price levels were read from the price axis of your {entry_tf} chart.")
        prices = None
        if px:
            prices = {"entry": _fmt(px(setup["entry"])), "stop": _fmt(px(setup["stop"])), "tp": _fmt(px(setup["tp"]))}
            out["entry"], out["stop_loss"], out["take_profit"] = prices["entry"], prices["stop"], prices["tp"]
        else:
            warnings.append("Could not read prices from the chart. Enter the highest and lowest price visible on the "
                            f"{entry_tf} chart to get exact levels. Until then levels are shown as positions on the chart.")
        out["rr"] = round(float(setup["rr"]), 2)

        # plain-language reasons that are also drawn on the chart
        word = "Bullish" if direction == "bull" else "Bearish"
        agreeing = [tf for tf in per_tf if per_tf[tf]["dir"] == direction]
        trade_notes.append(f"{word} on {', '.join(agreeing)}")
        if setup.get("sweep"):
            trade_notes.append(("Sell" if direction == "bull" else "Buy") + "-side liquidity swept")
        if setup.get("bos"):
            trade_notes.append(f"{word} break of structure")
        trade_notes.append(f"Entry at the {word.lower()} FVG midpoint" +
                           (" (retrace)" if setup["state"] in ("retrace", "through") else ""))
        trade_notes.append("Stop beyond the zone origin")
        trade_notes.append({"liquidity": "Target: next liquidity pool",
                            "extreme": "Target: prior " + ("high" if direction == "bull" else "low"),
                            "2R": "Target: fixed 2R"}[setup["tp_src"]])

        x = cd5["x"]
        fi = setup["fvg"]["i"]
        overlays[entry_tf]["trade"] = {
            "direction": "buy" if direction == "bull" else "sell",
            "label": ("BUY" if direction == "bull" else "SELL") + (" NOW" if setup["state"] == "in_zone" else " LIMIT"),
            "x1": round(float(x[fi]), 1), "x2": round(float(min(x[-1] + cd5["pitch"] * 14, W * 0.97)), 1),
            "entry_y": round(float(H - setup["entry"]), 1),
            "stop_y": round(float(H - setup["stop"]), 1),
            "tp_y": round(float(H - setup["tp"]), 1),
            "tp_source": setup["tp_src"], "last_x": round(float(x[-1]), 1),
            "prices": prices, "notes": trade_notes,
        }
        if setup["tp_src"] == "2R":
            reasoning.append("No untouched liquidity pool offers 2R, so take profit is set at a fixed 2R.")
        elif setup["tp_src"] == "extreme":
            reasoning.append("2R would already be behind price, so take profit sits at the prior swing "
                             + ("high." if direction == "bull" else "low."))
        else:
            reasoning.append("Take profit sits at the next untouched liquidity pool.")

    if ctx["knowledge"] < 20:
        warnings.append("Knowledge level is low. Treat this as a rough read and verify it yourself.")
    warnings.append("Demo only. This is a rule-based read of a screenshot, not a guarantee.")

    return {
        "signal": signal, "status": status, "confidence": conf, "score": round(score, 1),
        "knowledge": ctx["knowledge"],
        "direction": direction, "alignment": round(agree * 100),
        "per_timeframe": per_tf,
        **out, "levels_pct": levels_pct, "trade_notes": trade_notes,
        "reasoning": reasoning, "warnings": warnings, "notes": ctx["notes"],
        "timeframes": overlays, "steps": ["Liquidity", "Break of structure", "Fair value gap", "Entry, stop and target"],
        "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
    }