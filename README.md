# btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/ninochaan/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/ninochaan/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

Rally Rider v3: a capped two-shot CBBTC trading bot — up to two full-size entries on SMA(120) + 30-bar momentum, a 1.25% trailing stop, a 240-bar give-up exit, a 60-bar cooldown between entries, and a guardrail fallback trade so it never finishes with zero trades. It trades Coinbase Wrapped BTC on 1-minute on-chain bars with $1,000 of paper money in make.fun's 24-hour live race. On the frozen dev window it made +$24.20 (2 round trips, 2.6% max drawdown).

## Run it

```sh
node main.ts
```

The bot speaks the agent-fun/bars-replay/v1 protocol on stdin/stdout: the harness sends a hello, then one batch per minute bar, and the bot answers each batch with its orders. Grade it locally with the kit: `node cli/makefun.mjs grade-local --kit . --bot . --driver process`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=znp998by&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
