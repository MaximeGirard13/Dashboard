/* Cours du Bitcoin : Binance, avec repli sur CoinGecko. Résultat partagé par toutes les cartes. */
import { fetchJson } from '../lib/http.js';

let last = null;
let inflight = null;

async function fromBinance() {
  const [t, usd, klines] = await Promise.all([
    fetchJson('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCEUR', 7000),
    fetchJson('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', 7000),
    fetchJson('https://api.binance.com/api/v3/klines?symbol=BTCEUR&interval=4h&limit=42', 7000)
  ]);
  return {
    priceEur: Number(t.lastPrice), priceUsd: Number(usd.price), pct: Number(t.priceChangePercent),
    diffEur: Number(t.priceChange), lowEur: Number(t.lowPrice), highEur: Number(t.highPrice),
    closes: klines.map((k) => Number(k[4]))
  };
}

async function fromCoinGecko() {
  const cg = await fetchJson('https://api.coingecko.com/api/v3/coins/bitcoin?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=true', 9000);
  const md = cg.market_data;
  const usdToEur = md.current_price.eur / (md.current_price.usd || 1);
  const spark = md.sparkline_7d?.price || [];
  return {
    priceEur: Number(md.current_price.eur), priceUsd: Number(md.current_price.usd),
    pct: Number(md.price_change_percentage_24h || 0), diffEur: Number(md.price_change_24h_in_currency?.eur || 0),
    lowEur: Number(md.low_24h.eur), highEur: Number(md.high_24h.eur),
    closes: spark.filter((_, i) => i % 4 === 0).map((v) => v * usdToEur)
  };
}

/** @param {number} maxAgeMs réutilise la dernière valeur si elle est plus récente */
export async function getBitcoin(maxAgeMs = 55000) {
  if (last && Date.now() - last.at < maxAgeMs) return last;
  if (!inflight) {
    inflight = fromBinance().catch(fromCoinGecko)
      .then((data) => { last = { ...data, at: Date.now() }; return last; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}
