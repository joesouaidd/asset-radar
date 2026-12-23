import datetime as dt
import importlib.util
import json
import tempfile
import unittest
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/sync.py"
spec = importlib.util.spec_from_file_location("sync", SCRIPT)
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


def test_months():
    return [f"{year}-{month:02d}" for year in range(2020, 2027)
            for month in range(1, 13)]


class SyncTests(unittest.TestCase):
    def setUp(self):
        self.config = json.loads(sync.CONFIG.read_text())
        self.today = dt.date(2026, 12, 23)
        self.points = {month: 100.0 for month in test_months() if month <= "2026-11"}

    def test_completed_month(self):
        self.assertEqual(sync.completed_month(self.today), "2026-11")
        self.assertEqual(sync.completed_month(dt.date(2026, 1, 1)), "2025-12")

    def test_live_only_generation(self):
        with patch.object(sync, "yahoo_data", return_value=self.points) as mock:
            result = sync.generate(self.config, self.today)
        self.assertEqual(mock.call_count, len(self.config["assets"]) + 1)
        self.assertEqual(result["mode"], "live")
        self.assertEqual(len(result["assets"]), 12)
        self.assertTrue(all(asset["source"] == "yfinance" for asset in result["assets"]))
        self.assertNotIn("mode", self.config)

    def test_european_etfs_use_same_month_usd_rates(self):
        rates = {month: 1.10 for month in self.points}
        rates["2026-11"] = 1.25
        def prices(asset, last_month):
            return rates if asset["symbol"] == "EURUSD=X" else self.points

        with patch.object(sync, "yahoo_data", side_effect=prices) as mock:
            result = sync.generate(self.config, self.today)
        self.assertEqual(sum(call.args[0]["symbol"] == "EURUSD=X" for call in mock.call_args_list), 1)
        self.assertEqual(result["currency"], "USD")
        assets = {asset["symbol"]: asset for asset in result["assets"]}
        self.assertNotIn("EURUSD=X", assets)
        for symbol in ("EVAE.PA", "IEVL.MI", "LEEU.DE"):
            self.assertEqual(assets[symbol]["values"]["2026-10"], 110)
            self.assertEqual(assets[symbol]["values"]["2026-11"], 125)
            self.assertIn("EURUSD=X", assets[symbol]["basis"])
        self.assertEqual(assets["VNQ"]["values"], self.points)
        self.assertEqual(assets["VGK"]["values"], self.points)

    def test_missing_exchange_rate_stops_sync(self):
        rates = {month: 1.10 for month in self.points if month != "2026-10"}
        with patch.object(sync, "yahoo_data", side_effect=lambda asset, _: rates if asset["symbol"] == "EURUSD=X" else self.points):
            with self.assertRaisesRegex(ValueError, "Missing EURUSD=X rate for 2026-10"):
                sync.generate(self.config, self.today)

    def test_unconverted_currency_still_rejected(self):
        for source, currency in (("csv", "EUR"), ("yfinance", "GBP")):
            self.config["assets"][0].update(source=source, currency=currency)
            with self.assertRaisesRegex(ValueError, "configured currency"):
                sync.generate(self.config, self.today)

    def test_github_sync_without_custom_variables(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "data.json"
            with (patch.dict(sync.os.environ, {"GITHUB_REPOSITORY": "example/asset-radar"}, clear=True),
                  patch.object(sync.sys, "argv", ["sync.py"]), patch.object(sync, "OUTPUT", output),
                  patch.object(sync, "yahoo_data", return_value=self.points)):
                self.assertEqual(sync.main(), 0)
            data = json.loads(output.read_text())
            self.assertEqual(data["mode"], "live")
            self.assertEqual(data["repository"], "example/asset-radar")
            self.assertEqual(len(data["assets"]), 12)

    def test_monthly_points_exclude_open_month(self):
        rows = [(month+"-01", "100") for month in test_months()]+[("2026-11-28", "110")]
        points = sync.monthly_points(rows, "2026-11")
        self.assertEqual(points["2026-11"], 110)
        self.assertNotIn("2026-12", points)

    def test_failed_sync_does_not_replace_prior_data(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "data.json"
            output.write_text("test-only prior successful output")
            with patch.object(sync, "OUTPUT", output), patch.object(sync, "yahoo_data", side_effect=ValueError("provider unavailable")), patch.object(sync.sys, "argv", ["sync.py"]):
                self.assertEqual(sync.main(), 1)
            self.assertEqual(output.read_text(), "test-only prior successful output")

    def test_yahoo_adapter_mock(self):
        close = SimpleNamespace(items=lambda: [(dt.date.fromisoformat(month+"-01"), 120)
                                                for month in test_months()])
        history_frame = {"Close": SimpleNamespace(dropna=lambda: close)}
        calls = []
        def history(**kwargs):
            calls.append(kwargs)
            return history_frame
        with patch.dict(sync.sys.modules, {"yfinance": SimpleNamespace(
                Ticker=lambda symbol: SimpleNamespace(history=history))}):
            result = sync.yahoo_data({"symbol": "SPY"}, "2026-11")
        self.assertEqual(result["2026-11"], 120)
        self.assertNotIn("2026-12", result)
        self.assertEqual(calls[0]["interval"], "1mo")
        self.assertTrue(calls[0]["auto_adjust"])


if __name__ == "__main__":
    unittest.main()
