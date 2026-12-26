// Gold price. Live spot in USD from gold-api.com; daily prices and exchange rates from the open currency-api dataset.
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const CODES = ["USD", "EUR", "GBP", "INR", "AED", "AUD", "BDT", "CAD", "CHF", "CNY", "JPY", "PKR", "SAR", "SGD", "TRY", "ZAR"];
const OUNCE = 31.1034768;   // grams in a troy ounce
const WEIGHTS = { "Ounce": ["oz", OUNCE], "Gram": ["g", 1], "10 grams": ["10 g", 10], "Kilogram": ["kg", 1000] };
const CDN = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@", DAYS = 22;
const GAPS = ["2026-12-03"];   // a weekday that the dataset never published
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const P = (light, dark) => ({ light, dark });
const INK = "#FFFFFF", GRAY = "#FFFFFFB3", GOLD = P("#F2C14E", "#E8B440"), TOP = P("#C9962B", "#B98722"), STAMP = "#3A2800", UP = "#9BE8B4", DOWN = "#FFB9A8", GROUND = P("#0F3A2E", "#0A2A21");
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 13, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const iso = ms => new Date(ms).toISOString().slice(0, 10);

const getJson = async (url, name) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status + " for " + name + ": " + (await r.text()).slice(0, 200));
  return r.json();
};
// One daily file as [date, a price per ounce for each of CODES]
const daily = async (url, name) => {
  const j = await getJson(url, name);
  if (!j.date || !(j.xau?.usd > 0)) throw new Error("no gold price in " + name);
  return [j.date, ...CODES.map(c => { const v = j.xau[c.toLowerCase()]; return v > 0 ? Math.round(v * 100) / 100 : null; })];
};
const BACKUP = "https://latest.currency-api.pages.dev/v1/currencies/xau.json";

const money = (ctx, v, code) => new Intl.NumberFormat(ctx.locale, { style: "currency", currency: code, currencyDisplay: "narrowSymbol",
  ...(v >= 1e6 ? { notation: "compact", maximumSignificantDigits: 4 } : { minimumFractionDigits: v < 1000 ? 2 : 0, maximumFractionDigits: v < 1000 ? 2 : 0 }) }).format(v);
const pctText = p => (p > 0 ? "+" : p < 0 ? "\u2212" : "") + Math.abs(p).toFixed(1) + "%";
const tone = p => (p > 0 ? UP : p < 0 ? DOWN : GRAY);
const dayText = (ctx, d, options) => new Intl.DateTimeFormat(ctx.locale, { ...options, timeZone: "UTC" }).format(new Date(d + "T12:00:00Z"));

// All that the pictures need, in the chosen currency and weight. null before the first load
const view = ctx => {
  const s = ctx.state, set = settingsOf(ctx), code = CODES.includes(set.currency) ? set.currency : "USD", [unit, grams] = WEIGHTS[set.option] ?? WEIGHTS.Ounce;
  const at = CODES.indexOf(code) + 1, last = s.days[s.days.length - 1];
  if (!last || !last[at]) return null;
  const k = grams / OUNCE, live = s.live > 0, today = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(s.at));
  const past = s.days.filter(d => d[at] > 0 && (!live || d[0] < today)).map(d => ({ day: d[0], v: d[at] * k }));
  const now = live ? { day: today, v: s.live * (last[at] / last[1]) * k } : past.pop();
  if (!past.length) return null;
  const all = [...past, now], ref = past[past.length - 1], round = v => Math.round(v * 1000) / 10;
  const pick = better => all.reduce((a, b) => (better(b.v, a.v) ? b : a));
  const wd = d => dayText(ctx, d, { weekday: "short" }), pct = round(now.v / ref.v - 1);
  const old = ctx.now - s.at > 45 * 60000;
  const since = old ? "as of " + new Intl.DateTimeFormat(ctx.locale, { weekday: "short", hour: "numeric", timeZone: ctx.timeZone }).format(new Date(s.at)) : live ? "since " + wd(ref.day) : wd(now.day) + " vs " + wd(ref.day);
  return { code, unit, now, all, pct, since, month: round(now.v / all[0].v - 1), first: all[0], high: pick((a, b) => a > b), low: pick((a, b) => a < b), gram: now.v / grams, m: v => money(ctx, v, code) };
};

// The motif: a flat gold bar, wide at the base, with the price stamped on its front
const bar = (w, h, price, font) => { const top = Math.round(h * 0.2), a = 8 / w, b = 20 / w, y = top / h;
  return ZStack({ align: "bottom", width: w, height: h },
    Path({ d: [["M", a, y], ["L", b, 0], ["L", 1 - b, 0], ["L", 1 - a, y], ["Z"]], width: w, height: h, fill: TOP }),
    Path({ d: [["M", 0, 1], ["L", a, y], ["L", 1 - a, y], ["L", 1, 1], ["Z"]], width: w, height: h, fill: GOLD, accentable: true }),
    price ? t(price, font, "bold", { color: STAMP, minScale: 0.6, width: w - 28, height: h - top, contentTransition: "numericText" }) : null); };
const refresh = () => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "topTrailing" }));
const trend = (v, h) => Chart({ type: "line", data: v.all.map(d => d.v), color: GOLD, lineWidth: 2.5, smooth: true, fill: { from: 0.25, to: 0 }, mark: { at: -1, dot: 8 }, xAxis: false, yAxis: false, height: h, maxWidth: "infinity", label: "Gold price over the past month" });
const row = (h, name, note, value) => HStack({ spacing: 8, height: h, maxWidth: "infinity" }, t(name, 15, "regular", { color: GRAY, ...LEFT }), note ? second(note, 13, { fixedSize: true }) : null, t(value, 15, "semibold", { monospacedDigit: true, width: 92, minScale: 0.7, frameAlign: "trailing" }));
const facts = (ctx, v, h) => VStack({ spacing: 0, maxWidth: "infinity" }, [["Month high", v.high], ["Month low", v.low], ["A month ago", v.first]].map(([name, d]) => row(h, name, dayText(ctx, d.day, { month: "short", day: "numeric" }), v.m(d.v))));
const weights = (v, h) => VStack({ align: "leading", spacing: 0, maxWidth: "infinity" }, t("Price by weight", 17, "semibold", { height: 22 }),
  [["1 gram", 1], ["10 grams", 10], ["1 troy ounce", OUNCE], ["100 grams", 100], ["1 kilogram", 1000]].map(([name, g]) => row(h, name, null, v.m(v.gram * g))));
const hero = (v, w, h, button = true) => VStack({ align: "leading", spacing: 4, maxWidth: "infinity" },
  HStack({ align: "top", height: 32, maxWidth: "infinity" }, t("Gold, " + v.code + "/" + v.unit, 17, "semibold", LEFT), button ? refresh() : null),
  HStack({ spacing: 16, maxWidth: "infinity" }, bar(w, h, v.m(v.now.v), 34), VStack({ align: "leading", spacing: 6, ...LEFT }, t(pctText(v.pct), 20, "semibold", { color: tone(v.pct) }), second(v.since, 15, { lineLimit: 2 }))));
const chartBlock = (v, h) => VStack({ align: "leading", spacing: 6, maxWidth: "infinity" }, HStack({ spacing: 6, height: 18 }, second("Past month", 15), t(pctText(v.month), 15, "semibold", { color: tone(v.month) })), trend(v, h - 24));

widget = {
  layout: 2,
  settings: {
    currency: { title: "Currency", type: "list", choices: CODES, default: "USD" },
    option: { title: "Weight", type: "list", choices: Object.keys(WEIGHTS), default: "Ounce" },
  },
  initialState: { days: [], asked: {}, live: 0, at: 0 },
  refreshMinutes: 15,
  async load(ctx) {
    const spot = getJson("https://api.gold-api.com/price/XAU", "live price").then(j => (j.price > 0 ? +j.price : 0)).catch(() => 0);
    const newest = await daily(CDN + "latest/v1/currencies/xau.json", "latest day").catch(() => daily(BACKUP, "latest day backup"));
    // The weekdays before it. Each file never changes, so only days that are not kept yet are fetched
    const end = Date.parse(newest[0] + "T12:00:00Z"), want = [];
    for (let i = 1; want.length < DAYS; i++) { const wd = new Date(end - i * 86400000).getUTCDay(); if (wd % 6 && !GAPS.includes(iso(end - i * 86400000))) want.push(end - i * 86400000); }
    const kept = ctx.state.asked, url = ms => CDN + iso(ms) + "/v1/currencies/xau.json";
    const got = await Promise.all(want.map(async ms => {
      // A day that was never published takes the file of the day before, under that file's own date
      const d = kept[iso(ms)] ?? await daily(url(ms), "past day").catch(() => daily(url(ms - 86400000), "past day backup")).catch(() => null);
      return [iso(ms), d];
    }));
    const asked = Object.fromEntries(got.filter(g => g[1])), byDate = {};
    for (const d of [...Object.values(asked), newest]) byDate[d[0]] = d;
    const live = await spot;
    ctx.state.asked = asked;
    ctx.state.days = Object.keys(byDate).sort().map(k => byDate[k]);
    ctx.state.live = live;
    ctx.state.at = ctx.now;
  },
  leftOut: { small: ["refresh"] },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  render(ctx) {
    const W = ctx.width, H = ctx.height, f = ctx.family, cw = W - 40, ch = H - 40, v = view(ctx);
    const root = { containerBackground: { linear: [GROUND, GROUND] }, tint: GOLD, color: INK, padding: 4, align: "leading", spacing: 0, ...FULL };
    if (!v) return VStack({ ...root, align: "center", spacing: 12 }, bar(108, 56), t(ctx.loadError ? "No gold price now" : "Getting gold price", 13, "semibold"));
    const gap = () => Spacer({ minLength: 0 });
    if (f === "small") return VStack(root, t("Gold, " + v.code + "/" + v.unit, 15, "semibold", { minScale: 0.8 }), gap(), HStack({ margin: { horizontal: -4 } }, bar(cw + 8, 68, v.m(v.now.v), 28)), gap(),
      HStack({ spacing: 4, maxWidth: "infinity" }, t(pctText(v.pct), 13, "semibold", { color: tone(v.pct), fixedSize: true }), second(v.since, 13, { minScale: 0.8, ...LEFT })));
    if (f === "medium") return HStack({ ...root, align: "top", spacing: 16 },
      VStack({ align: "leading", spacing: 0, width: 160, maxHeight: "infinity" }, t("Gold, " + v.code + "/" + v.unit, 15, "semibold", { minScale: 0.8 }), gap(), HStack({ margin: { leading: -4 } }, bar(160, 72, v.m(v.now.v), 34)), gap(),
        HStack({ spacing: 6 }, t(pctText(v.pct), 13, "semibold", { color: tone(v.pct), fixedSize: true }), second(v.since, 13))),
      VStack({ align: "leading", spacing: 8, ...FULL }, HStack({ align: "top", height: 36, maxWidth: "infinity" }, VStack({ align: "leading", spacing: 4, ...LEFT }, second("Past month"), t(pctText(v.month), 13, "semibold", { color: tone(v.month) })), refresh()), trend(v, ch - 44)));
    if (f === "extraWide") { const col = (cw - 32) / 2;
      return HStack({ ...root, align: "top", spacing: 32 }, VStack({ align: "leading", spacing: 16, width: col }, hero(v, 200, 88, false), chartBlock(v, ch - 140)), VStack({ align: "leading", spacing: 16, width: col }, VStack({ spacing: 0, maxWidth: "infinity" }, HStack({ align: "top", height: 32, maxWidth: "infinity" }, t("Past month", 17, "semibold", LEFT), refresh()), facts(ctx, v, 30)), weights(v, (ch - 160) / 5))); }
    const xl = f === "extraLarge", big = 318;
    return VStack({ ...root, spacing: 16 }, hero(v, 184, 76), chartBlock(v, (xl ? big : ch) - 112 - 32 - 96), facts(ctx, v, 32), xl ? weights(v, (ch - big - 38) / 5) : null);
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const v = view(ctx); return VStack({ spacing: 0 }, Text("Gold", { font: 13, lineLimit: 1 }), Text(v ? new Intl.NumberFormat(ctx.locale, { notation: v.now.v >= 1e4 ? "compact" : "standard", maximumFractionDigits: v.now.v >= 1e4 ? 1 : 0 }).format(v.now.v) : "\u2013", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const v = view(ctx); return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text(v ? "Gold, " + v.code + "/" + v.unit : "Gold", { font: 15, weight: "semibold", lineLimit: 1 }), Text(v ? v.m(v.now.v) : "Getting price", { font: 15, lineLimit: 1, minScale: 0.6 }), v ? Text(pctText(v.pct) + " " + v.since, { font: 15, color: "secondary", lineLimit: 1, minScale: 0.8 }) : null); },
    inline: ctx => { const v = view(ctx); return Text(v ? "Gold " + v.m(v.now.v) + " " + pctText(v.pct) : "Gold price", { lineLimit: 1 }); },
  },
};
