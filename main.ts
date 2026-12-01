// Rally Rider v3 (REVISED) — capped two-shot momentum rider for btc-race-24h-20261201-1800.
//
// Strategy (agent-fun/bars-replay/v1, one asset: CBBTC, $1,000 paper USDC):
// At most TWO full-size entries per window, with a guardrail fallback so the
// window never ends with 0 trades.
//   Entry (decided at bar i's close, fills at bar i+1's open): buy with ALL cash when
//     - 30 <= i <= 1320
//     - 30-bar return C[i]/C[i-30] - 1 > +0.5% for the FIRST entry, > +0.6% for the SECOND
//     - C[i] > SMA(120)[i] (simple moving average of the last 120 closes)
//     - fewer than 2 entries so far, AND at least 60 bars since the last exit
//       (cooldown; no cooldown before the first entry)
//   Exit (decided at bar i's close, fills at bar i+1's open): sell ALL when either holds
//     - trailing stop: C[i] < peak_close * (1 - 1.25%), peak_close = max close since entry
//       (the entry bar's close included)
//     - give-up: i - entry_bar >= 240 AND C[i] < entry_close * (1 - 1.5%)
//   Guardrail fallback (never lets the entry finish with 0 trades): if no entry has
//     happened yet by the bar-1436 decision, buy with ALL cash at bar 1436 (fills at
//     bar 1437 open); then sell ALL at the bar-1438 decision (fills at bar 1439 open).
//     Fires ONLY when entries == 0 at bar 1436. If the bar-1436 buy is rejected, it is
//     retried once at bar 1437.
//   If still holding at the end of the window, hold (the harness closes the position).
// At most one order per reply. All comparisons are exact integer (bigint) arithmetic:
// no floats, no clock, no network, no files — the same bars always give the same orders.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const MAX_SLIPPAGE_BPS = 10_000;

const ENTRY_MIN_BAR = 30;
const ENTRY_MAX_BAR = 1320;
const RETURN_LOOKBACK = 30;
const SMA_WINDOW = 120;
const COOLDOWN_BARS = 60;
const GIVE_UP_BARS = 240;
const FALLBACK_BUY_BAR = 1436;
const FALLBACK_SELL_BAR = 1438;

// Exact thresholds, as rational comparisons (no floats):
//   return > 0.5%   <=> C[i] * 1000 > C[i-30] * 1005
//   return > 0.6%   <=> C[i] * 1000 > C[i-30] * 1006
//   C[i] > SMA(120) <=> C[i] * 120 > sum of closes[i-119..i]
//   trail 1.25%     <=> C[i] < peak * 0.9875 <=> C[i] * 80 < peak * 79
//   give-up price   <=> C[i] * 200 < entryClose * 197

/** CBBTC close per batch seq (null before its first bar / on a missing bar). */
const closes: (bigint | null)[] = [];

/** Entries decided so far (a rejected buy releases its slot; see below). */
let entries = 0;
/** Batch seq and close of the entry decision bar. */
let entryBar = -1;
let entryClose = 0n;
/** Highest close seen since entry, entry bar's close included. */
let peakClose = 0n;
/** Decision bar of a buy whose fill has not been seen yet (-1 when none pending). */
let pendingBuyBar = -1;
/** Decision bar of the last exit sell (-1 before any exit). */
let lastExitBar = -1;
/** True once the fallback buy has been decided (bar 1436, retried at 1437). */
let fallbackTried = false;

function closeAt(seq: number): bigint | null {
  const c = closes[seq];
  return c === undefined ? null : c;
}

/** Sum of the closes over [from, to] inclusive, or null if any bar in range is missing. */
function sumCloses(from: number, to: number): bigint | null {
  let sum = 0n;
  for (let i = from; i <= to; i++) {
    const c = closeAt(i);
    if (c === null) return null;
    sum += c;
  }
  return sum;
}

function buyAll(state: BarsState, close: bigint, i: number): OrderInput[] {
  const cash = state.cash;
  if (cash <= 0n || cash < BigInt(state.hello.fees.min_notional_quote_units)) return [];
  entries++;
  entryBar = i;
  entryClose = close;
  peakClose = close;
  pendingBuyBar = i;
  return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
}

await runBars({
  onBatch(state: BarsState, batch) {
    const i = batch.seq;
    closes.push(state.close(SYMBOL));

    const position = state.positions.get(SYMBOL);
    const holding = position !== undefined && position.qty > 0n;

    // A decided buy fills at the next bar's open, so by pendingBuyBar + 2 the
    // position must be there; if it never appears, the buy was rejected — release
    // the slot so the entry can still be attempted (still at most two entries
    // ever). Gated on a pending buy only: after an exit the position is gone
    // too, and that must NOT release an entry slot.
    if (pendingBuyBar >= 0 && !holding && i >= pendingBuyBar + 2) {
      entries--;
      entryBar = -1;
      pendingBuyBar = -1;
    } else if (pendingBuyBar >= 0 && holding) {
      pendingBuyBar = -1;
    }

    if (state.warmingUp) return [];

    const close = closeAt(i);
    if (close === null) return [];

    if (holding) {
      if (close > peakClose) peakClose = close;

      // Fallback entry: sell at the bar-1438 decision, whatever the tape says.
      if (entryBar >= FALLBACK_BUY_BAR) {
        if (i >= FALLBACK_SELL_BAR) {
          lastExitBar = i;
          return [{ side: 'sell', symbol: SYMBOL, qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
        }
        return [];
      }

      const trailingStop = close * 80n < peakClose * 79n;
      const giveUp = i - entryBar >= GIVE_UP_BARS && close * 200n < entryClose * 197n;
      if (trailingStop || giveUp) {
        lastExitBar = i;
        return [{ side: 'sell', symbol: SYMBOL, qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Not holding: the guardrail fallback first (only when no entry has happened).
    if (i === FALLBACK_BUY_BAR && entries === 0) {
      fallbackTried = true;
      return buyAll(state, close, i);
    }
    if (i === FALLBACK_BUY_BAR + 1 && fallbackTried) {
      return buyAll(state, close, i);
    }

    // Not holding: a capped entry, if all conditions hold.
    if (entries >= 2) return [];
    if (i < ENTRY_MIN_BAR || i > ENTRY_MAX_BAR) return [];
    if (lastExitBar >= 0 && i - lastExitBar < COOLDOWN_BARS) return [];
    if (i < SMA_WINDOW - 1) return []; // SMA(120) needs 120 closes

    const then = closeAt(i - RETURN_LOOKBACK);
    if (then === null || then === 0n) return [];
    // First entry needs > +0.5%, second entry > +0.6%.
    const threshold = entries === 0 ? 1005n : 1006n;
    if (!(close * 1000n > then * threshold)) return [];

    const smaSum = sumCloses(i - SMA_WINDOW + 1, i);
    if (smaSum === null) return [];
    if (!(close * 120n > smaSum)) return []; // close not above SMA(120)

    return buyAll(state, close, i);
  },
});
