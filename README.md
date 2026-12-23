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

1. Create a GitHub **public** repository for a noncommercial personal/educational project, using `main` as its default branch.
2. Upload all the files in this folder, **including** the hidden `.github` directory and `.gitignore`. Don't upload private data, credentials, or live `site/data.json` unless separately authorized (it is ignored by Git).
3. In repository Settings → Pages → Build and deployment choose **GitHub Actions**. The preconfigured `sync.yml` workflow builds the data and deploys only the `site/` directory.
4. After confirming market-data access and public redistribution rights, go to Settings → Secrets and variables → Actions → Variables and add the repository variable `MARKET_DATA_PUBLICATION_AUTHORIZED` with value `true`. This is a deployment safeguard, not an application mode.
5. Go to Actions → **Sync and publish asset radar** → Run workflow → main. Wait for the deployment to finish.
6. The site has a Sync data dialog. The recommended, credential-free flow opens the authenticated GitHub Actions page. There is also an advanced direct workflow trigger that accepts a temporary fine-grained token limited to this repository with **Actions: write**. Never embed this token in source code, a public URL, configuration or local storage; don't use the advanced form on a site you don't control. The token is cleared from the input immediately and is not stored. After a successful deployment, click Reload published data.

The workflow runs automatically on the third day of every month at 08:15 UTC (to allow monthly data to arrive), plus main-branch pushes and manual requests. The site remains served if a workflow stops. On successful live sync, it records a small metadata commit; it does not commit public market price files. GitHub may disable schedules after 60 days without repository activity, and workflow runs can be delayed. Do not rely on this as permanent uptime. If a data request fails, publication stops, leaving the previously deployed site intact. If branch protection blocks the metadata push, remove that optional step or use a permitted review workflow; do not weaken security to force the commit.

## Real historical market data

The application always uses actual market data acquired from its configured data sources. It will never simulate data on a failed request. A failed local synchronization preserves the existing output file; a failed deployment leaves the last successful website unchanged. The downloaded project intentionally includes no generated market data file.

For public use, the GitHub Actions workflow requires the repository variable `MARKET_DATA_PUBLICATION_AUTHORIZED=true`, which you must set only after obtaining the required automated-access and public-redistribution rights (including display and relevant derived data), and fulfilling attribution requirements. If rights are uncertain, keep the dashboard local or use a properly authorized data source.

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

For an authorized local run, install the dependency and run `python scripts/sync.py`. Serve the result locally using `python -m http.server 8000 --bind 127.0.0.1 --directory site`. No mode switch is needed. Do not upload the real output to public hosting without publication rights.

For an authorized public run, set the repository variable described above and run the existing GitHub Actions workflow. The runner installs yfinance automatically. No API key or token is required for retrieving Yahoo data through yfinance. GitHub workflow authorization remains separate. The library may be throttled or change without notice; a failed fetch leaves the last successful deployment unchanged. No rate-limit circumvention or undocumented workaround is attempted.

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

The Python tests cover closed-month filtering, live-only generation, publication authorization gating, month-end handling, failed-sync preservation, and mocked yfinance response parsing. JavaScript tests cover common-date alignment, equal-weight benchmark, relative spreads and past-only Z-scores.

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
