# Nifty Astro Forecast

A weekly NIFTY 50 research forecast built in one Jupyter notebook. From a completed regular session, it estimates the closing level of the final 15-minute spot-index candle on each of the next one to five trading days. The dashboard shows issued forecasts, comparison windows, benchmark errors and uncertainty.

[Open the forecast observatory](https://ptprashanttripathi.github.io/nifty_astro_forecast/) · [Open the notebook](NIFTY50_Session_Forecast.ipynb) · [View workflow runs](https://github.com/PtPrashantTripathi/nifty_astro_forecast/actions/workflows/weekly.yml)

## Does adding older history help?

The common holdout is January 2024 through December 2025. The same ridge specification, feature definitions, target dates, originating prices and 31 December 2023 training cutoff are used on both sides. Parameters remain frozen on the holdout. Prices already known at each forecast origin are available as features. This historical period was examined in earlier research. New published forecasts provide a prospective check.

| Training comparison | Lead | Paired origins | Shorter MAE | Longer MAE | Gain in points | Paired 95% interval |
|---|---:|---:|---:|---:|---:|---:|
| 2012–23 vs 2009–23 (12 vs 15 calendar years) | Day 1 | 493 | 136.505 | 136.400 | +0.105 | −0.134 to +0.334 |
| Same windows | Day 5 | 358 | 297.427 | 297.319 | +0.108 | −1.630 to +1.800 |
| Original 2015–23 plus **only** 2012–14 | Day 1 | 493 | 136.517 | 136.510 | +0.008 | −0.036 to +0.052 |
| Same extension | Day 5 | 358 | 297.460 | 297.433 | +0.026 | −0.573 to +0.590 |

**The measured improvement is small and uncertain at both leads.** Positive gain means the longer history reduced mean absolute error. The interval uses paired differences, 4,000 circular moving-block bootstrap draws and 10 successive eligible forecast origins per block. Day 5 has fewer examples because the historical test only scores targets within seven calendar days. For live training to adopt the 2012 extension at a lead, the lower bound must exceed zero in both comparisons. The current live fits retain the original history.

## Does news sentiment help?

The same holdout tests a daily news-sentiment score from [AI4Invest-Indian-FinBERT](https://huggingface.co/sapt3009/AI4Invest-Indian-FinBERT) (revision `5dc4fdc`). The 2015–2020 scores come from 41,093 Times of India `business.india-business` headlines. From 2021 the market-wide "global news" score of the mveen3 Nifty50 news dataset is used. Each source is z-scored against its own previous 365 days, and the five- and twenty-day averages are added to the frozen fits. The headlines carry dates without times, so a forecast uses only news dated before its origin. Early-2015 warm-up rows and days without news count as neutral.

| Model | Lead | Paired origins | MAE without news | MAE with news | Gain in points | Paired 95% interval |
|---|---|---:|---:|---:|---:|---:|
| Price + calendar | Day 1 | 493 | 136.632 | 136.592 | +0.040 | −0.011 to +0.095 |
| Selected astro | Day 1 | 493 | 136.517 | 136.471 | +0.046 | −0.005 to +0.102 |
| Price + calendar | Day 5 | 358 | 301.046 | 300.767 | +0.278 | −0.704 to +1.329 |
| Selected astro | Day 5 | 358 | 301.247 | 301.151 | +0.096 | −0.822 to +1.084 |

**News sentiment did not meet the adoption rule.** Every interval includes zero. The live forecast does not use it. The daily scores are in `data/news_sentiment_daily.csv`, which ends on 1 April 2026. The file holds aggregate scores only, without headline text.

## Price inputs and timestamps

- The standard observation is the last price of the 15-minute candle starting **15:15 IST** and ending at **15:30 IST**. The official daily index close can differ. Futures, ETFs and constituent prices are different instruments.
- The original session file begins on 9 January 2015. New complete sessions are fetched from Upstox. Missing or partial new sessions stop publication. The checked-in NSE schedule includes published 2026 sessions. Beyond published coverage the notebook verifies the holiday year and session timings. If a new year's official holidays are unavailable, update the published calendar or retry after publication.
- The early source is the NIFTY file in version 8 of Nishanth Salian's minute dataset. The notebook verifies each yearly member's SHA-256 checksum, normalizes end-stamped minutes to bar starts and requires 15 distinct observations for each 15-minute candle. Short special sessions are excluded. In 2012, 2013 and 2014, respectively, **243, 247 and 242** regular-session closing candles qualified. The 2015 vendor overlap has 240 matched closes and a 1.60-point median absolute difference. Historical coverage reflects the provider's available sessions.
- The local resampled OHLC file is `data/nifty_early_15m.csv`. It includes 2009–14 and the January 2015 bridge before the original tape starts. The extension-only test excludes the bridge. Its early closes and the underlying bars remain separate from the original observations.

## Run in VS Code

Use Python 3.12 and the Python and Jupyter extensions. From the repository directory:

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m ipykernel install --user --name nifty-astro --display-name "Python (NIFTY Forecast)"
```

Open the notebook, select the kernel, set **FORECAST_DAYS** to an integer from 1 to 5, and choose **Run All**. The first research run downloads the pinned early source and writes the resampled file locally. The installed Skyfield data package supplies the DE421 ephemeris when a local copy is absent. The plain input history on the maintainer's machine is ready to use.

The repository includes the maintainer’s published historical CSV snapshot. To use your own licensed prices, supply `data/nifty_closes.csv` with the columns `date,close`, one regular NSE session per row, ISO dates and the final candle definition above. Preserve known missing regular sessions as blank closes. Reproducing the published estimates requires the same observations. The public dashboard and dated JSON reports can be read without any private inputs or credentials.

## Model and evaluation

Features include recent returns and volatility, weekday and precomputable lunar phase, sidereal Moon and lunar-node angles calculated with Skyfield and JPL DE421. Features at a target date use its known calendar and sky. Training labels must already have matured at the simulated issue time. The notebook compares ridge and robust fits on time-ordered folds before 2024, and includes last-close, historical log-return drift and a price/calendar ablation on matched dates. It separately replays forecasts from 20 March 2026 onward. These experiments measure predictive association. They do not establish a causal effect of astronomy on markets.

## Live results and public price history

Every Saturday the publisher rechecks all issued target dates against completed NIFTY 50 **15:15–15:30 IST candle closes**. The session must have ended at 15:30 IST and have an observed price. Missing sessions remain pending. The original forecast files stay immutable. The separately published [live scorecard](docs/live-results.json) contains settlement status, issue-level astro MAE, and paired Day 1 and Day 5 scores.

At issue time the notebook freezes the origin close and the price-only drift for each target in the public [benchmark snapshots](docs/live-baselines.json). Drift applies the mean matured log return for that lead to the origin close. Both benchmarks and the forecast must be captured before the first target opens at 09:15 IST. An existing prospective issue can acquire its benchmark snapshot while the first target is still in the future. Missing older snapshots, late issues and retrospective replays cannot contribute to the live comparison. Weekly and manual rolling issues with the same origin, lead and target count once. A holiday-shortened issue contributes only the horizons actually issued.

Each verdict compares unrounded mean absolute errors on the same paired observations. Equal means are ties. With no settled pairs the dashboard says **Pending**. A descriptive win on a small sample has limited predictive significance.

Both forecast charts show the astro estimate, the last close at issue time, the price-only drift for each horizon, and the settled Upstox close. The Day 1 and Day 5 cards list each estimate and its absolute error in index points. The smallest error wins, with every tied method named. The weekly table also compares all three estimates for each target. Unobserved closes stay pending. A shortened issue identifies any unissued Day 5.

The weekly review prioritizes the most recent scheduled week that has started by the data cutoff, then a settled rolling issue or a labeled replay. Replay benchmarks can be reproduced by the notebook using prices available through that replay’s historical origin. These chart-only snapshots carry `kind: replay` and are excluded from live scoring. A live issue with missing historical benchmarks displays the available estimates and leaves the three-way result unresolved.

[Explore public NIFTY 50 price history](https://ptprashanttripathi.github.io/nifty_astro_forecast/#history). Select a preset or two dates and use the chart to inspect individual sessions. History begins on 1 January 2009. The early segment through 8 January 2015 is a daily-close adaptation of the credited CC BY-NC-SA minute dataset. The maintainer supplied the original historical candles from 9 January 2015 through 20 March 2026. Subsequent candles are from Upstox. Each observation uses the final 15-minute spot-index candle, which can differ from the official daily settlement.

The maintainer confirms explicit Upstox permission to display its quotes on this website. Each deployment publishes the completed session closes in JSON and as a [downloadable CSV](https://ptprashanttripathi.github.io/nifty_astro_forecast/history.csv). The forecast overlay uses settled targets from `actuals.json`. The weekly Action reads and updates the [session close CSV](data/nifty_closes.csv) directly. Prices, forecasts and time-stamped benchmark snapshots are public. Independent deployments need their own applicable data permissions. [Upstox API usage policy](https://upstox.com/developer/api-documentation/api-usage-policy/)

## Saturday publication

The GitHub Action runs **Saturdays at 03:47 UTC / 09:17 IST** on the default branch. GitHub may queue scheduled jobs. It verifies the latest completed regular session, retrains, and issues a close for each scheduled trading day of the following Monday–Friday week. A Friday holiday can make the issue origin Thursday. The dashboard distinguishes these issues from manual rolling forecasts. A manual `next-week` replay uses the most recent Saturday cutoff and may be retrospective.

1. The Action reads `data/nifty_closes.csv` and `data/early_sessions.csv` from the checkout and refreshes completed sessions.
2. It executes the same notebook as a local run, validates the output, freezes eligible benchmark paths and settles previously issued predictions. A missing feed or unavailable calendar stops publication before a commit.
3. It commits the updated CSVs, any new dated forecast, the issue index, `docs/live-baselines.json` and the live scorecard. A repeat run checks for conflicting forecasts. A successful run deploys the dashboard, including the CSV download, to GitHub Pages.

For an independent installation, install the notebook dependencies and run `python scripts/publish.py` from the repository directory. Enable GitHub Actions as the Pages source in repository settings. To build the website locally, run `python scripts/pages.py /tmp/nifty-pages` with a new output directory, then serve it with `python -m http.server --directory /tmp/nifty-pages`.

## Credits and licenses

| Component | Attribution and terms |
|---|---|
| Original notebook, research code, workflow and dashboard | Copyright © 2026 PtPrashantTripathi. [GNU GPL version 3 only](LICENSE), SPDX `GPL-3.0-only`. |
| Historical minute source | Compiled by **Nishanth Salian** from **Trading Tuitions**. Version 8 is marked [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). This project filters, resamples and extracts terminal candles. The terms apply to the source and adaptations. [Dataset and attribution](https://www.kaggle.com/datasets/nishanthsalian/indian-stock-index-1minute-data-2008-2020/versions/8) · [Original collection](https://tradingtuitions.com/intraday-1-minute-data-free-download/). |
| NIFTY 50, observations and calendars | Index and market-data rights remain with their respective owners. [NSE Indices](https://www.niftyindices.com/indices/equity/broad-based-indices/NIFTY-50) · [NSE data policy](https://www.nseindia.com/static/market-data/nse-data-policy) · [Upstox candle API](https://upstox.com/developer/api-documentation/v3/get-historical-candle-data/) · [Market timings](https://upstox.com/developer/api-documentation/get-market-timings/). |
| Astronomical positions | [Skyfield](https://rhodesmill.org/skyfield/) by Brandon Rhodes and contributors, [JPL planetary ephemerides](https://ssd.jpl.nasa.gov/planets/eph_export.html) and ESA Hipparcos coordinates for Spica. |
| News sentiment research | Headlines from Rohit Kulkarni's [Times of India News Headlines](https://doi.org/10.7910/DVN/DPQMQH), version 3, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Daily scores from the [Six Year Indian Stock Market Dataset](https://huggingface.co/datasets/mveen3/Six_Year_Indian_Stock_Market_Dataset-News_and_Ticker) by mveen3, MIT. Sentiment model [AI4Invest-Indian-FinBERT](https://huggingface.co/sapt3009/AI4Invest-Indian-FinBERT) by sapt3009; its model card states no license. Only derived daily aggregates are published. |
| Typography | DM Sans by the DM Sans project authors, distributed with its [SIL Open Font License](docs/fonts/OFL.txt). |

This is independent, noncommercial research. NIFTY 50 and the data providers do not sponsor or endorse it. The GPL grant covers original software. Third-party inputs, fonts, marks and provider rights retain their separate terms. The public repository includes price data, frozen benchmarks, generated forecasts and aggregate research metrics. The deployed site also displays historical closing quotes, with the source periods and applicable credits above.
