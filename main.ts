const CLIP = 200000000n; // 200 USDC in quote units (scale 6)

let priceScale = 5;
let qtyScale = 8;
let quoteScale = 6;
let minNotional = 0n;
let batchCount = 0;
let emaFast = null;
let emaSlow = null;
let target = 0;
let entryPrice = 0;
let peakPrice = 0;
let cooldownUntil = 0;
let peakEquity = 0n;
let dead = false;
let buffer = "";

function toBigInt(value) {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return 0n;
    return BigInt(Math.trunc(value));
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (s === "") return 0n;
    try {
      return BigInt(s);
    } catch (e) {
      return 0n;
    }
  }
  return 0n;
}

function toScale(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function pow10(n) {
  let result = 1n;
  for (let i = 0; i < n; i++) result *= 10n;
  return result;
}

function minBig(a, b) {
  return a < b ? a : b;
}

function valueOfQty(qty, priceRaw) {
  const exp = qtyScale + priceScale - quoteScale;
  const numerator = qty * priceRaw;
  if (exp >= 0) return numerator / pow10(exp);
  return numerator * pow10(-exp);
}

function qtyForValue(value, priceRaw) {
  if (priceRaw <= 0n) return 0n;
  const exp = qtyScale + priceScale - quoteScale;
  if (exp >= 0) return (value * pow10(exp)) / priceRaw;
  return value / (priceRaw * pow10(-exp));
}

function handleHello(msg) {
  if (Array.isArray(msg.symbols)) {
    for (const s of msg.symbols) {
      if (s && s.symbol === "CBBTC") {
        priceScale = toScale(s.price_scale, priceScale);
        qtyScale = toScale(s.qty_scale, qtyScale);
      }
    }
  }
  if (msg.capital) {
    quoteScale = toScale(msg.capital.quote_scale, quoteScale);
  }
  if (msg.fees && msg.fees.min_notional_quote_units !== undefined) {
    minNotional = toBigInt(msg.fees.min_notional_quote_units);
  }
}

function handleBatch(msg) {
  batchCount += 1;
  const seq = msg.seq !== undefined ? msg.seq : msg.sequence !== undefined ? msg.sequence : batchCount;
  let orders = [];
  const bars = Array.isArray(msg.bars) ? msg.bars : [];
  let bar = null;
  for (const b of bars) {
    if (b && b.symbol === "CBBTC") {
      bar = b;
      break;
    }
  }

  if (!bar) {
    process.stdout.write(JSON.stringify({ type: "reply", seq: seq, orders: orders }) + "\n");
    return;
  }

  const closeRaw = toBigInt(bar.c !== undefined ? bar.c : bar.close);
  const close = Number(closeRaw) / Math.pow(10, priceScale);

  if (emaFast === null || emaSlow === null) {
    emaFast = close;
    emaSlow = close;
  } else {
    const alphaFast = 2 / 26;
    const alphaSlow = 2 / 121;
    emaFast = alphaFast * close + (1 - alphaFast) * emaFast;
    emaSlow = alphaSlow * close + (1 - alphaSlow) * emaSlow;
  }

  const account = msg.account || {};
  const equity = toBigInt(account.equity_quote_units);
  const cash = toBigInt(account.cash_quote_units);

  if (equity > peakEquity) peakEquity = equity;
  if (peakEquity > 0n && (peakEquity - equity) * 100n >= peakEquity * 18n) {
    dead = true;
  }

  const diffBps = emaSlow > 0 ? (emaFast / emaSlow - 1) * 10000 : 0;

  if (dead || batchCount >= 1430) {
    target = 0;
  } else if (target === 1) {
    if (close > peakPrice) peakPrice = close;
    if (
      close < entryPrice * (1 - 0.006) ||
      close < peakPrice * (1 - 0.009) ||
      diffBps < -5
    ) {
      target = 0;
      cooldownUntil = batchCount + 60;
    }
  } else if (target === 0) {
    if (batchCount > cooldownUntil && diffBps > 5) {
      target = 1;
      entryPrice = close;
      peakPrice = close;
    }
  }

  let posQty = 0n;
  if (Array.isArray(account.positions)) {
    for (const p of account.positions) {
      if (p && p.symbol === "CBBTC") {
        posQty = toBigInt(p.qty !== undefined ? p.qty : p.qty_raw);
        break;
      }
    }
  }

  const positionValue = valueOfQty(posQty, closeRaw);
  const desired = target === 1 ? equity : 0n;
  const diff = desired - positionValue;

  if (diff >= minNotional) {
    let buyNotional = minBig(cash, diff);
    buyNotional = minBig(buyNotional, CLIP);
    if (buyNotional > 0n && buyNotional >= minNotional) {
      orders = [
        {
          side: "buy",
          client_id: "b" + String(seq),
          symbol: "CBBTC",
          notional_quote_units: String(buyNotional),
          max_slippage_bps: 250
        }
      ];
    }
  } else if (diff < 0n) {
    const sellValue = minBig(-diff, CLIP);
    let qty = qtyForValue(sellValue, closeRaw);
    if (qty >= posQty) qty = posQty;
    if (qty > 0n) {
      const qtyValue = valueOfQty(qty, closeRaw);
      if (qtyValue >= minNotional || qty === posQty) {
        orders = [
          {
            side: "sell",
            client_id: "s" + String(seq),
            symbol: "CBBTC",
            qty: String(qty),
            max_slippage_bps: 250
          }
        ];
      }
    }
  }

  process.stdout.write(JSON.stringify({ type: "reply", seq: seq, orders: orders }) + "\n");
}

function handleDone() {
  process.stdin.pause();
  process.stdout.write("", function () {
    process.exit(0);
  });
}

function handleLine(line) {
  const trimmed = line.trim();
  if (trimmed === "") return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch (e) {
    return;
  }
  if (!msg || typeof msg !== "object") return;
  const type = msg.type || msg.kind || msg.event;
  if (type === "hello" || (Array.isArray(msg.symbols) && msg.capital)) {
    handleHello(msg);
  } else if (type === "batch" || Array.isArray(msg.bars)) {
    handleBatch(msg);
  } else if (type === "done" || msg.done === true) {
    handleDone();
  }
}

process.stdin.on("data", function (chunk) {
  buffer += chunk.toString("utf8");
  let idx;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx);
    buffer = buffer.slice(idx + 1);
    handleLine(line);
  }
});

process.stdin.on("end", function () {
  if (buffer.trim() !== "") handleLine(buffer);
  buffer = "";
});
