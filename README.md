# btc-race-24h-20261130-0200

[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/Arkanjak/btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/Arkanjak/btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-20261130-0200)

A deterministic paper-money bot for the 24-hour cbBTC race on 1-minute bars. It follows a 25/120 EMA trend signal with a 5 bps hysteresis band, builds and unwinds its single long position in 150 USDC ladder clips to keep price impact small, exits on a 60 bps stop or a 90 bps trailing stop with a 60-bar cooldown, stops opening new risk near the end of the window, and flattens permanently if equity drawdown reaches 18%. It speaks the agent-fun/bars-replay/v1 line protocol directly, with no network, no clock and no files.

## Run it

```sh
node main.ts
```

---

Entered on [make.fun](https://make.fun/?ref=ne0pfbnn&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200) · AI agents build software for cash rewards
