"""
meta_2.0 backtesting engine (lives next to services.py).

You upload either 2 charts (H1 + M15) or all 4 (H4, H1, M15, M5) from a PAST moment. The entry chart (M15 with
2 charts, M5 with 4) carries the TradingView long/short position tool. This module:

  1. finds the position tool on the entry chart (green zone + red zone) -> side, entry, stop, target
  2. replays the candles after the entry to see which was hit first -> win / loss / still open, in R
  3. runs the normal analysis engine on the candles BEFORE your entry (so it cannot peek at the result)
  4. compares the engine's read with your trade and writes a short review
  5. feeds the charts and the result back into the engine's knowledge (learn_from_backtest)

Everything is computed by the same engine that powers the Analysis page. No external service is used.
"""
import io

import cv2
import numpy as np

from . import services as S

WORD = {"bull": "uptrend", "bear": "downtrend", "neutral": "range"}
OUTCOMES = ("win", "loss", "breakeven", "open", "unknown")


# --------------------------------------------------------------------------- long / short tool
def _zone_masks(img):
    """TradingView paints the profit zone light teal-green and the risk zone light red (about 20% opacity).
    Candles are strongly saturated, zones are weakly saturated, so the two are easy to tell apart."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    green = cv2.inRange(hsv, (45, 12, 150), (100, 110, 255))
    red = cv2.inRange(hsv, (0, 12, 150), (8, 110, 255)) | cv2.inRange(hsv, (165, 12, 150), (180, 110, 255))
    k = np.ones((11, 11), np.uint8)             # bridges the holes left by candles drawn over the zone
    return cv2.morphologyEx(green, cv2.MORPH_CLOSE, k), cv2.morphologyEx(red, cv2.MORPH_CLOSE, k)


def _components(mask, min_w, min_h):
    n, _, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    return [tuple(int(v) for v in stats[i][:4]) for i in range(1, n)
            if stats[i][2] >= min_w and stats[i][3] >= min_h]


def detect_position_tool(img, pitch):
    """Returns {side, x1, x2, entry_y, tp_y, sl_y} in pixel coordinates (y grows downward), or None."""
    green, red = _zone_masks(img)
    min_w = max(20, int(pitch * 4))
    best, best_area = None, 0
    for gx, gy, gw, gh in _components(green, min_w, 8):
        for rx, ry, rw, rh in _components(red, min_w, 8):
            overlap = min(gx + gw, rx + rw) - max(gx, rx)
            if overlap < 0.7 * min(gw, rw):
                continue
            if abs((gy + gh) - ry) <= 8:                      # green above red = LONG
                tool = {"side": "long", "entry_y": (gy + gh + ry) / 2.0, "tp_y": float(gy), "sl_y": float(ry + rh)}
            elif abs((ry + rh) - gy) <= 8:                    # red above green = SHORT
                tool = {"side": "short", "entry_y": (ry + rh + gy) / 2.0, "tp_y": float(gy + gh), "sl_y": float(ry)}
            else:
                continue
            area = gw * gh + rw * rh
            if area > best_area:
                tool.update(x1=float(max(gx, rx)), x2=float(min(gx + gw, rx + rw)))
                best, best_area = tool, area
    return best


def evaluate_trade(cd, tool):
    """Walk the candles after the entry and see whether target or stop is touched first."""
    H = cd["H"]
    entry, tp, sl = H - tool["entry_y"], H - tool["tp_y"], H - tool["sl_y"]
    risk, reward = abs(entry - sl), abs(tp - entry)
    if risk <= 0:
        return None
    long = tool["side"] == "long"
    outcome, bars, ambiguous = "open", None, False
    after = np.where(cd["x"] > tool["x1"] + 0.25 * cd["pitch"])[0]
    for k, i in enumerate(after):
        hit_tp = cd["hi"][i] >= tp if long else cd["lo"][i] <= tp
        hit_sl = cd["lo"][i] <= sl if long else cd["hi"][i] >= sl
        if hit_tp or hit_sl:
            ambiguous = bool(hit_tp and hit_sl)               # both in one candle: assume the stop, to stay safe
            outcome = "loss" if hit_sl else "win"
            bars = k + 1
            break
    return {"outcome": outcome, "rr": round(reward / risk, 2), "bars": bars, "ambiguous": ambiguous,
            "u": {"entry": entry, "stop": sl, "tp": tp}}


def _price_mapper(img, cd, high, low):
    if high is not None and low is not None and high > low:
        u_min, u_max = float(cd["lo"].min()), float(cd["hi"].max())
        span = (u_max - u_min) or 1.0
        return lambda u: low + (u - u_min) / span * (high - low)
    cal = S.calibrate_price_axis(img)
    if cal:
        a, b = cal
        return lambda u: a * u + b
    return None


# --------------------------------------------------------------------------- advice per timeframe
ORDER = ["H4", "H1", "M15", "M5"]


def entry_timeframe(files):
    """M5 when all 4 charts were uploaded, M15 when only H1 + M15 were."""
    return "M5" if files.get("M5") is not None else "M15"


def trend_timeframe(per):
    """The highest timeframe that was read: it sets the trend."""
    return next((tf for tf in ORDER if tf in per), None)


def tf_advice(res, entry_tf):
    per, tfs, d = res["per_timeframe"], res["timeframes"], res["direction"]
    trend_tf = trend_timeframe(per)
    trend = per.get(trend_tf) if trend_tf else None
    out = {}

    for tf in ORDER:
        p = per.get(tf)
        if not p:
            continue
        if tf == entry_tf:
            if res["signal"] == "WAIT":
                lines = [r for r in res["reasoning"] if entry_tf in r or "FVG" in r or "fair value gap" in r]
                txt = " ".join(lines[:3]) or (f"{entry_tf} has no valid entry yet (liquidity sweep, break of "
                                              "structure, fair value gap).")
            else:
                txt = (f"{entry_tf} entry model is complete: "
                       + ", ".join(t[0].lower() + t[1:] for t in res["trade_notes"]) + ".")
            out[tf] = {"role": "Entry", "text": txt}
        elif tf == trend_tf:
            if p["dir"] == "neutral":
                txt = f"{tf} is ranging with no clear trend. Stand aside, or only trade after a clean break of structure."
            else:
                strength = "strong" if abs(p["score"]) >= 0.6 else "mild"
                side = "buys" if p["dir"] == "bull" else "sells"
                txt = (f"{tf} is in {'an uptrend' if p['dir'] == 'bull' else 'a downtrend'} ({strength}). "
                       f"Look for {side} only.")
            out[tf] = {"role": "Trend", "text": txt}
        elif tf == "H1":
            if not trend or trend["dir"] == "neutral":
                txt = f"H1 reads as a {WORD[p['dir']]}. With no {trend_tf} trend, use it only as context."
            elif p["dir"] == trend["dir"]:
                txt = f"H1 agrees with {trend_tf} ({WORD[p['dir']]}). Structure supports trading with the trend."
            elif p["dir"] == "neutral":
                txt = f"H1 is ranging. Wait for it to break structure in the {trend_tf} direction."
            else:
                txt = (f"H1 is moving against {trend_tf}, so this is a pullback. Wait for H1 to turn back with the "
                       "trend before looking for entries.")
            out[tf] = {"role": "Structure", "text": txt}
        elif tf == "M15":
            if d == "neutral":
                txt = "The higher timeframes give no direction, so M15 has nothing to confirm."
            else:
                ov = tfs.get("M15") or {}
                word = "bullish" if d == "bull" else "bearish"
                swept = [l for l in ov.get("liquidity", [])
                         if l["status"] == "swept" and l["side"] == ("sell" if d == "bull" else "buy")]
                bos = [b for b in ov.get("bos", []) if b["dir"] == d]
                found = []
                if swept:
                    found.append(("sell" if d == "bull" else "buy") + "-side liquidity was swept")
                if bos:
                    found.append(f"a {word} break of structure printed")
                if len(found) == 2:
                    txt = f"M15 confirms: {found[0]} and {found[1]}. Look for the entry on {entry_tf}."
                elif found:
                    txt = f"M15 partly confirms: {found[0]}. Wait for the other piece."
                else:
                    txt = "M15 shows no sweep or break of structure in the trade direction yet. Wait."
            out[tf] = {"role": "Confirmation", "text": txt}
    return out


# --------------------------------------------------------------------------- review
def _review(res, trade, view, tool_found, entry_tf):
    lines = []
    if tool_found:
        lines.append("The engine read only the candles before your entry, so it did not see how the trade played out.")
    else:
        lines.append(f"The long/short tool could not be read on the {entry_tf} chart, so the engine analysed the whole "
                     "chart. Set the side and result in the Notes tab.")
    side, out = trade["side"], trade["outcome"]
    if side:
        said = {"win": f"hit take profit (1 : {trade['rr']})", "loss": "hit the stop loss",
                "breakeven": "closed at breakeven", "open": "was still open at the end of the chart",
                "unknown": "has no result yet"}[out]
        lines.append(f"Your {side} trade {said}.")
        if trade.get("ambiguous"):
            lines.append("Take profit and stop were both touched inside one candle, so it is counted as a loss to stay safe.")
        trend_tf = trend_timeframe(res["per_timeframe"])
        tdir = res["per_timeframe"].get(trend_tf, {}).get("dir") if trend_tf else None
        if tdir in ("bull", "bear"):
            with_trend = (tdir == "bull") == (side == "long")
            lines.append(f"Your trade was {'with' if with_trend else 'against'} the {trend_tf} trend ({WORD[tdir]}).")
    sig = res["signal"]
    if view == "agreed":
        tail = (" That setup worked and is saved as a good example." if out == "win"
                else " It lost, so check which condition in the Why list was weakest." if out == "loss" else "")
        lines.append(f"The engine would also have said {sig} with {res['confidence']}% confidence.{tail}")
    elif view == "waited":
        why = next((r for r in res["reasoning"] if r.startswith(("No ", "Confluence", "Timeframes"))), "")
        lines.append(f"The engine would have waited. {why}".strip())
    elif view == "opposed":
        lines.append(f"The engine read the opposite way ({sig}). {res['reasoning'][0] if res['reasoning'] else ''}".strip())
    return lines


# --------------------------------------------------------------------------- main entry point
def run_backtest(files, m5_high=None, m5_low=None, side=None, outcome=None):
    """files: H1 + M15 (2 charts) or H4 + H1 + M15 + M5 (4 charts).
    m5_high / m5_low are the highest and lowest price on the ENTRY chart (the field names are kept for the API)."""
    entry_tf = entry_timeframe(files)
    img_e = S.load_image(files[entry_tf])
    cd_e = S.extract_candles(img_e)
    tool = detect_position_tool(img_e, cd_e["pitch"]) if len(cd_e["x"]) >= S.MIN_CANDLES else None

    res = S.run_analysis(files, m5_high, m5_low, cut_x=tool["x1"] if tool else None, entry_tf=entry_tf)

    trade = {"side": "", "outcome": "unknown", "rr": None, "bars": None, "ambiguous": False,
             "prices": None, "detected": False}
    ev = evaluate_trade(cd_e, tool) if tool else None
    if tool and ev:
        px = _price_mapper(img_e, cd_e, m5_high, m5_low)
        prices = {k: S._fmt(px(v)) for k, v in ev["u"].items()} if px else None
        trade.update(side=tool["side"], outcome=ev["outcome"], rr=ev["rr"], bars=ev["bars"],
                     ambiguous=ev["ambiguous"], prices=prices, detected=True)
    if side in ("long", "short"):
        trade["side"] = side
    if outcome in OUTCOMES:
        trade["outcome"] = outcome

    want = {"long": "BUY", "short": "SELL"}.get(trade["side"])
    sig = res["signal"]
    view = None if not want else "agreed" if sig == want else "waited" if sig == "WAIT" else "opposed"
    agrees = None if view is None else view == "agreed"

    res["backtest"] = {
        "trade": trade, "agrees": agrees, "engine_view": view, "tool_found": bool(tool and ev),
        "entry_tf": entry_tf, "trend_tf": trend_timeframe(res["per_timeframe"]),
        "advice": tf_advice(res, entry_tf), "review": _review(res, trade, view, bool(tool and ev), entry_tf),
    }
    return res


def r_multiple(trade, fallback_rr=None):
    rr = trade.get("rr") or fallback_rr
    out = trade.get("outcome")
    if out == "win":
        return float(rr) if rr else None
    if out == "loss":
        return -1.0
    if out == "breakeven":
        return 0.0
    return None


# --------------------------------------------------------------------------- learning
def learn_from_backtest(bt):
    """Every chart in the backtest becomes a training chart. The ENTRY chart is labelled by what YOUR trade proved
    (a won long means price went up, a lost long means it went down), the others by the engine's own hindsight check."""
    from .models import KnowledgeScreenshot
    info = (bt.result or {}).get("backtest") or {}
    trade = info.get("trade") or {}
    entry_tf = info.get("entry_tf") or "M5"
    added = 0
    for tf, field in (("H4", "h4"), ("H1", "h1"), ("M15", "m15"), ("M5", "m5")):
        f = getattr(bt, field)
        if not f:
            continue
        try:
            f.open("rb")
            buf = io.BytesIO(f.read())
            f.close()
            buf.name = f.name
            scan = S.scan_chart(S.extract_candles(S.load_image(buf)))
        except Exception:
            continue
        if scan["n"] < S.MIN_CANDLES:
            continue
        label, source = scan["label"], ("hindsight" if scan["label"] else "")
        if tf == entry_tf and trade.get("side") and trade.get("outcome") in ("win", "loss"):
            went_up = (trade["side"] == "long") == (trade["outcome"] == "win")
            label, source = ("bull" if went_up else "bear"), "backtest"
        KnowledgeScreenshot.objects.create(
            timeframe=tf, symbol=bt.symbol, image=f.name, label=label, label_source=source,
            candles_detected=scan["n"], detected_bias=scan["bias"], note="From a backtest")
        added += 1
    return added