# meta_2.0

Screenshot-based forex chart reader. No external API. Upload H4, H1, M15 and M5 screenshots and it returns
BUY / SELL / WAIT with entry, stop loss and take profit, animated on your own M5 screenshot.
**Demo trading only.**

## Run (PowerShell)

```powershell
# Backend
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py makemigrations api
python manage.py migrate
python manage.py runserver

# Frontend (second terminal)
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and create an account on the login page.

## How it reads a chart

1. **Candles**: green and red candles are found by colour (TradingView default and most MT5 themes).
2. **Structure**: swings, BOS (close beyond a swing), FVG (3-candle gaps), liquidity (equal highs/lows, sweeps).
3. **Bias**: H4 (weight 3), H1 (2), M15 (1.5), M5 (1) vote on direction.
4. **Entry model on M5**: liquidity sweep, then BOS, then FVG; entry at the FVG midpoint,
   stop beyond the sweep, target at the next untouched liquidity pool (or 2R).
5. **Score**: HTF alignment 30 + sweep 20 + BOS 20 + FVG 20 + R:R 10. Below 60 the answer is WAIT.

## What "knowledge %" means

| Part | Max | Filled by |
|---|---|---|
| PDF notes | 25 | 10 PDFs |
| Screenshots | 50 | 25 per timeframe (H4, H1, M15, M5) |
| Teaching | 25 | 40 labelled screenshots plus analyses you mark win/loss |

It measures how much material the system has, **not accuracy**. What it actually changes:

- PDF notes: the best matching passage per concept is shown beside each analysis.
- Labelled screenshots: each timeframe's vote is weighted by how often its detected bias matched your label.
- Win/loss outcomes: nudge the confidence number and feed Reports.

## Tips for reliable reads

- Green/red candles, gaps between candles (zoom in a little), no drawings, no indicators on the price area.
- Enter the highest and lowest price visible on the M5 chart to get exact price levels.
- Use the same moment on all four screenshots.

## Layout

```
backend/api/   models.py serializers.py services.py views.py urls.py
backend/config settings.py urls.py
frontend/src/  App.jsx  services/api.js  components/  pages/  styles/main.css
```
