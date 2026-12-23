"""Generate monthly dashboard data using yfinance or an authorized CSV source."""
import argparse
import csv
import datetime as dt
import io
import json
import math
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config.json"
OUTPUT = ROOT / "site/data.json"


def completed_month(today):
    return (today.replace(day=1) - dt.timedelta(days=1)).strftime("%Y-%m")


def fetch(url):
    if urllib.parse.urlparse(url).scheme != "https":
        raise ValueError("Remote data endpoints must use HTTPS")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "AssetRadar/1.0"}), timeout=40) as response:
        return response.read(10_000_001).decode("utf-8-sig")


def monthly_points(rows, last_month):
    by_month = {}
    for date, value in rows:
        day = dt.date.fromisoformat(date if len(date) == 10 else date + "-01")
        month = day.strftime("%Y-%m")
        price = float(value)
        if not math.isfinite(price) or price <= 0:
            raise ValueError("Values must be finite and positive")
        if month <= last_month and (month not in by_month or day >= by_month[month][0]):
            by_month[month] = (day, price)
    if len(by_month) < 25:
        raise ValueError("At least 25 complete monthly observations required")
    return {month: round(value, 8) for month, (_, value) in sorted(by_month.items())}


def yahoo_data(asset, last_month):
    # Yahoo Finance is unofficial via yfinance. Obtain permission for the intended
    # automated use; stop on provider errors or throttling.
    try:
        import yfinance as yf
    except ImportError:
        raise ValueError("Install the yfinance dependency: python -m pip install -r requirements.txt") from None
    try:
        history = yf.Ticker(asset["symbol"]).history(period="max", interval="1mo",
                                                    auto_adjust=True, actions=False, timeout=30)
        rows = [(date.strftime("%Y-%m-%d"), value) for date, value in history["Close"].dropna().items()]
    except Exception:
        raise ValueError("Yahoo Finance data request failed; check permitted access, ticker and service availability") from None
    return monthly_points(rows, last_month)


def csv_data(asset, last_month):
    if asset.get("url"):
        try:
            contents = fetch(asset["url"])
        except Exception:
            raise ValueError("Authorized CSV endpoint could not be fetched") from None
    else:
        contents = (ROOT / asset["file"]).read_text(encoding="utf-8-sig")
    reader = csv.DictReader(io.StringIO(contents))
    if not {"date", "value"}.issubset(reader.fieldnames or []):
        raise ValueError("CSV needs date,value headers")
    return monthly_points(((row["date"], row["value"]) for row in reader), last_month)


def generate(config, today, public=False):
    if public and os.environ.get("MARKET_DATA_PUBLICATION_AUTHORIZED", "").lower() != "true":
        raise ValueError("Public publication blocked: verify data access and redistribution rights, then set the GitHub repository variable MARKET_DATA_PUBLICATION_AUTHORIZED")
    last_month = completed_month(today)
    assets = []
    ids = set()
    eur_usd = None
    for asset in config["assets"]:
        if asset["id"] in ids:
            raise ValueError("Duplicate asset id")
        ids.add(asset["id"])
        currency = asset.get("currency", config["currency"])
        convert_eur = asset["source"] == "yfinance" and currency == "EUR" and config["currency"] == "USD"
        if currency != config["currency"] and not convert_eur:
            raise ValueError("Convert every instrument into the configured currency before comparing")
        metadata = {key: asset[key] for key in ("id", "name", "symbol", "color", "basis", "source") if key in asset}
        try:
            if asset["source"] == "yfinance":
                if config["currency"] != "USD":
                    raise ValueError("yfinance output requires USD; use converted CSV for other currencies")
                points = yahoo_data(asset, last_month)
                if convert_eur:
                    if eur_usd is None:
                        eur_usd = yahoo_data({"symbol": "EURUSD=X"}, last_month)
                    missing = points.keys() - eur_usd.keys()
                    if missing:
                        raise ValueError(f"Missing EURUSD=X rate for {min(missing)}")
                    points = monthly_points(((month, price * eur_usd[month]) for month, price in points.items()), last_month)
                    metadata["basis"] = metadata.get("basis", "adjusted ETF close") + " converted from EUR to USD at monthly EURUSD=X close"
            elif asset["source"] == "csv":
                points = csv_data(asset, last_month)
            else:
                raise ValueError("Unsupported data source")
        except Exception as error:
            # Avoid leaking URLs containing credentials into Actions logs.
            if isinstance(error, ValueError):
                raise ValueError(f"{asset['id']}: {error}") from None
            raise ValueError(f"{asset['id']}: data ingest failed") from None
        assets.append({**metadata, "values": points})
    if len(assets) < 2:
        raise ValueError("At least two assets are required")
    return {"schema": 1, "mode": "live", "currency": config["currency"], "lastCompleteMonth": last_month,
            "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "repository": os.environ.get("GITHUB_REPOSITORY", ""), "assets": assets}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--public", action="store_true", help="Enforce public data rights before publishing")
    args = parser.parse_args()
    try:
        data = generate(json.loads(CONFIG.read_text()), dt.datetime.now(dt.timezone.utc).date(), args.public)
        temporary = OUTPUT.with_suffix(".tmp")
        temporary.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")
        temporary.replace(OUTPUT)
        print(f"Generated real historical data for {len(data['assets'])} assets; latest completed month: {data['lastCompleteMonth']}.")
    except Exception as error:
        print(f"Synchronization failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
