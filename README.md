# Asset Radar — Phase 1

A static, monthly cross-asset **relative-performance research** dashboard. No server, npm install, paid AI, or database is required. The application only accepts real historical data. There is no demo mode or fictional fallback. On first launch, the dashboard requires a successful data synchronization.

## Start locally

Requires Python 3.10+ and a modern browser. Node 20+ is only needed for model tests. CSV ingestion uses the standard library; the default Yahoo adapter requires yfinance. Obtain authorization for automated data access before running the sync.

```bash
python -m pip install -r requirements.txt
python scripts/sync.py
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open http://127.0.0.1:8000. Select any assets, change the period, toggle the benchmark, switch between normalized returns and relative Z-scores, and export the visible data. Selections are saved in local browser storage.

## Deploy using GitHub Pages

The workflow runs `python scripts/sync.py` with the same live-only behavior as a local run. No custom repository variable or mode flag is required. Before pushing to `main`, confirm that your data source permits automated retrieval and public redistribution, including derived results and any required attribution. The deployed site makes `data.json` publicly accessible.

1. Use a public GitHub repository with `main` as its default branch.
2. In **Settings > Pages > Build and deployment**, set **Source** to **GitHub Actions**.
3. Push the project contents to the repository root, including `.github/workflows/sync.yml` and `.gitignore`. Keep credentials, private data and the generated `site/data.json` out of Git.
4. Open **Actions > Sync and publish asset radar**. Wait for both **build** and **deploy** to succeed, then open the site link in the deployment summary.

### Refresh the dashboard

- **Automatic** runs are scheduled for the third day of each month at 08:15 UTC. Pushes to `main` also trigger a run unless only `last-sync.json` changed. GitHub may delay scheduled runs or disable them after 60 days of repository inactivity.
- **Manual** runs start from **Actions > Sync and publish asset radar > Run workflow**. Choose `main` and click **Run workflow**. On the deployed dashboard, **Sync data > Open GitHub Actions** takes you to the same workflow.
- **Reload published data** reads the latest deployed file. Wait for deployment to finish before reloading. The dashboard shows the update time and the latest completed calendar month.
- **Advanced** users can trigger the workflow from the dashboard with a temporary fine-grained GitHub token limited to this repository with **Actions: write** permission. The page clears the input and sends the token to GitHub's API. Only enter a token on a site you control.

The build installs yfinance, runs the Python and JavaScript tests, and generates `site/data.json`. It then commits sync metadata to `last-sync.json` on `main` before deploying the `site/` directory. If branch protection blocks the metadata push, the build stops before deployment. A failed sync leaves the last successful site in place.

## Real historical market data

The application always uses actual market data acquired from its configured data sources. It will never simulate data on a failed request. A failed local synchronization preserves the existing output file; a failed deployment leaves the last successful website unchanged. The downloaded project intentionally includes no generated market data file.

### Option A — yfinance (Yahoo Finance historical monthly adjusted prices)

The dashboard compares 12 ETF proxies in USD. VT, SPY, VGK, VWO, GLD, IEF, LQD, VNQ and DBC trade in USD. The three European listings below trade in EUR.

| Exposure | Fund | Yahoo symbol |
| --- | --- | --- |
| European value | BNP Paribas Easy Value Europe UCITS ETF | EVAE.PA |
| European value | iShares Edge MSCI Europe Value Factor UCITS ETF | IEVL.MI |
| European listed real estate | Amundi FTSE EPRA Europe Real Estate UCITS ETF | LEEU.DE |

The adapter uses `Ticker.history(period="max", interval="1mo", auto_adjust=True)` and excludes the incomplete month. For each yfinance entry with `"currency": "EUR"`, the sync multiplies each adjusted close by the same month's EUR/USD close (`EURUSD=X`). A missing exchange rate stops the sync and preserves the previous data. The exchange rate is used only for conversion.

Select VNQ and LEEU.DE to compare US and European listed real estate. Each selected ETF gets its own weight in the benchmark, so selecting both value funds gives European value two weights. Use **Select all** to include new funds if your browser has a saved selection.

**No API key is required by the yfinance library.** However, it is unofficial and its open-source license does not license Yahoo's market data. The yfinance project says the Yahoo Finance API is for personal use; Yahoo's terms also restrict automated collection without express prior permission. Obtain the necessary access permission before enabling automated requests. For public deployment, also obtain explicit permission to republish the data and derived results; personal access alone does not qualify.

The runner installs yfinance automatically. Provider errors or throttling can interrupt a sync. The dashboard has no simulated fallback.

### Option B — your own permitted monthly CSV

For a config entry, change its source to `csv`, provide a local `file` (relative to project), or an authorized HTTPS `url`, and update `basis` to describe the actual series. Make sure local data exists on the runner if you deploy.

```json
{
  "id": "gold",
  "name": "Gold",
  "symbol": "GOLD",
  "color": "#f7bd4c",
  "source": "csv",
  "file": "private-data/gold.csv",
  "basis": "Authorized USD total-return proxy"
}
```

CSV schema (fictional sample):
```csv
date,value
2024-01-31,100
2024-02-29,103
2024-03-31,101
```
At least 25 observations are required and much longer history is recommended (the Z-score needs its trailing window plus at least 24 earlier spreads). For public deployment the input and output must be authorized for that public use, even if derived. CSV data must already use the dashboard currency (USD by default). Bond yields alone are NOT bond performance and should not be used as if they were total-return index levels.

## Statistical methodology

- Exclude the current incomplete calendar month, taking the last dated observation in each previous month.
- Restrict analysis to the latest consecutive common monthly date range of your selection. Do not impute missing returns.
- Growth chart rebases each selected asset to 100 at the beginning of the chosen display period.
- The optional peer benchmark has equal weights, rebalanced monthly. The relative signal for each asset uses the other selected assets (excluding itself).
- Relative spread = log(asset level now / asset level N months ago) − log(peer benchmark now / peer benchmark N months ago). N = 12, 36, or 60 months.
- Historical Z-score = (current spread − mean of preceding spreads) / sample standard deviation of preceding spreads. Up to 120 previous spreads are considered, requiring at least 24. Current/future values are excluded from the reference distribution. Signal windows overlap; Z-scores are descriptive, not calibrated statistical probabilities.
- |Z| ≥ 2 = very stretched/depressed relative performance; |Z| ≥ 1 = above/below trend; otherwise near average. 3-month change in the absolute score indicates convergence/divergence. A single selected asset has no relative signal.
- Different asset classes have different long-run trends; standardizing historical relative returns partially addresses this, but does not estimate intrinsic value or prove eventual mean reversion. Benchmark choice and asset proxies materially affect the results; no actual backtest of predictive power has been performed.

## Tests

```bash
python -m unittest discover -s tests
node --test tests/model.test.cjs
node --check site/app.js
```

Python tests cover completed months, live-only generation without custom repository variables, EUR-to-USD conversion, missing exchange rates, unsupported currencies, failed-sync preservation and mocked yfinance responses. JavaScript tests cover common-date alignment, the equal-weight benchmark, relative spreads and past-only Z-scores.

## Policy and documentation references (reviewed 23 December 2026)

- GitHub Pages usage limits: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- GitHub custom workflow deployment: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
- GitHub scheduled and manual workflow events: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
- Manual workflow runs: https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow
- API workflow dispatch permissions: https://docs.github.com/en/rest/actions/workflows
- GitHub Actions secrets: https://docs.github.com/en/actions/concepts/security/secrets
- yfinance official repository and disclaimer: https://github.com/ranaroussi/yfinance
- yfinance documentation: https://ranaroussi.github.io/yfinance/
- Yahoo terms (France): https://legal.yahoo.com/ie/fr/yahoo/terms/otos/index.html
- FRED data terms and third-party rights: https://fred.stlouisfed.org/legal/terms/
- Example of a restricted index: https://fred.stlouisfed.org/series/SP500

GitHub Pages is for permitted static projects and not a free host for commercial SaaS or online businesses. The published site is limited to 1 GB, with a soft monthly bandwidth limit of 100 GB. The starter has no user tracking, external JS dependencies, or third-party assets. Recheck these policies and your data license if you plan to commercialize or redistribute the project.
