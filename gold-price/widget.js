// Gold price, as a number alone in seven-segment digits. Live spot in USD from gold-api.com; exchange rates and the backup price from the open currency-api dataset.
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const CODES = ["USD", "EUR", "GBP", "INR", "AED", "AUD", "BDT", "CAD", "CHF", "CNY", "JPY", "PKR", "SAR", "SGD", "TRY", "ZAR"];
const OUNCE = 31.1034768;   // grams in a troy ounce
const WEIGHTS = { "Ounce": ["oz", OUNCE], "Gram": ["g", 1], "10 grams": ["10 g", 10], "Kilogram": ["kg", 1000] };
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const P = (light, dark) => ({ light, dark });
const INK = "#FFFFFF", GRAY = "#FFFFFFB3", GOLD = P("#F2C14E", "#E8B440"), GROUND = P("#0F3A2E", "#0A2A21");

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

// The price in the chosen currency and weight. null before the first load
const view = ctx => {
  const s = ctx.state, set = settingsOf(ctx), code = CODES.includes(set.currency) ? set.currency : "GBP", [unit, grams] = WEIGHTS[set.option] ?? WEIGHTS.Gram;
  const at = CODES.indexOf(code) + 1, last = s.days[s.days.length - 1];
  if (!last || !last[at]) return null;
  const v = (s.live > 0 ? s.live * (last[at] / last[1]) : last[at]) * grams / OUNCE;
  const old = ctx.now - s.at > 45 * 60000;
  return { v, digits: v < 1000 ? v.toFixed(2) : String(Math.round(v)), name: "Gold, " + code + "/" + unit, short: code + "/" + unit,
    asOf: old ? "as of " + new Intl.DateTimeFormat(ctx.locale, { weekday: "short", hour: "numeric", timeZone: ctx.timeZone }).format(new Date(s.at)) : null,
    money: new Intl.NumberFormat(ctx.locale, { style: "currency", currency: code, currencyDisplay: "narrowSymbol", minimumFractionDigits: v < 1000 ? 2 : 0, maximumFractionDigits: v < 1000 ? 2 : 0 }).format(v) };
};

// Seven-segment digits: a top, b and c right, d bottom, e and f left, g middle
const ON = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg", "-": "g" };
const segments = (which, w, h) => { const k = w * 0.19, g = k * 0.09, m = h / 2, H = k / 2, out = [];   // k: the thickness, g: the gap between 2 segments
  const add = pts => { pts.forEach(([x, y], i) => out.push([i ? "L" : "M", x / w, y / h])); out.push(["Z"]); };
  const flat = y => add([[H + g, y], [k + g, y - H], [w - k - g, y - H], [w - H - g, y], [w - k - g, y + H], [k + g, y + H]]);
  const tall = (x, y1, y2) => add([[x, y1 + g], [x + H, y1 + H + g], [x + H, y2 - H - g], [x, y2 - g], [x - H, y2 - H - g], [x - H, y1 + H + g]]);
  const draw = { a: () => flat(H), g: () => flat(m), d: () => flat(h - H), f: () => tall(H, H, m), b: () => tall(w - H, H, m), e: () => tall(H, m, h - H), c: () => tall(w - H, m, h - H) };
  for (const c of which) draw[c]();
  return out; };
// The number, as large as w x h lets it be
const display = (text, w, h, color, label) => {
  const n = text.replace(".", "").length, dots = text.length - n, units = n + (n - 1) * 0.22 + dots * 0.3;
  const dw = Math.min(w / units, h / 1.75), dh = Math.min(h, dw * 2.4), gap = dw * 0.22, k = dw * 0.19, kids = [];
  [...text].forEach((c, i) => {
    if (c === ".") { const l = (0.3 * dw - k) / 2 / (0.3 * dw), y = 1 - k / dh; kids.push(Path({ d: [["M", l, y], ["L", 1 - l, y], ["L", 1 - l, 1], ["L", l, 1], ["Z"]], width: dw * 0.3, height: dh, fill: color, accentable: true })); }
    else kids.push(Path({ d: segments(ON[c], dw, dh), width: dw, height: dh, fill: color, accentable: true }));
    if (i < text.length - 1 && c !== "." ) kids.push(Rectangle({ fill: "clear", width: text[i + 1] === "." ? gap / 2 : gap, height: 1 }));
    else if (c === ".") kids.push(Rectangle({ fill: "clear", width: gap / 2, height: 1 }));
  });
  return HStack({ align: "bottom", spacing: 0, height: dh, label }, kids); };

widget = {
  layout: 2,
  settings: {
    currency: { title: "Currency", type: "list", choices: CODES, default: "GBP" },
    option: { title: "Weight", type: "list", choices: Object.keys(WEIGHTS), default: "Gram" },
  },
  initialState: { days: [], live: 0, at: 0 },
  refreshMinutes: 15,
  async load(ctx) {
    const spot = getJson("https://api.gold-api.com/price/XAU", "live price").then(j => (j.price > 0 ? +j.price : 0)).catch(() => 0);
    const newest = await daily("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.json", "latest day")
      .catch(() => daily("https://latest.currency-api.pages.dev/v1/currencies/xau.json", "latest day backup"));
    ctx.state.live = await spot;
    ctx.state.days = [newest];
    ctx.state.at = ctx.now;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  // The number is the refresh button too
  render(ctx) {
    const cw = ctx.width - 40, ch = ctx.height - 40, v = view(ctx), small = ctx.family === "small", font = small || ctx.family === "medium" ? 13 : 17;
    return VStack({ containerBackground: { linear: [GROUND, GROUND] }, tint: GOLD, color: INK, padding: 4, spacing: small ? 12 : 16, ...FULL },
      Button({ action: "refresh", maxWidth: "infinity" }, display(v ? v.digits : "--.--", cw, ch - 40, GOLD, v ? "Gold price " + v.money + ", refresh" : "No gold price yet, refresh")),
      Text(v ? v.asOf ?? v.name : "Gold price", { font, color: GRAY, lineLimit: 1, minScale: 0.8 }));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const v = view(ctx); return VStack({ spacing: 4 }, display(v ? v.digits : "--", 46, 20, "white", v ? "Gold price " + v.money : "No gold price yet"), Text(v ? v.short : "Gold", { font: 13, lineLimit: 1, minScale: 0.6, width: 44 })); },
    rectangular: ctx => { const v = view(ctx); return VStack({ align: "leading", spacing: 4, maxWidth: "infinity", frameAlign: "leading" },
      display(v ? v.digits : "--.--", 140, 34, "white", v ? "Gold price " + v.money : "No gold price yet"), Text(v ? v.asOf ?? v.name : "Gold price", { font: 13, color: "secondary", lineLimit: 1 })); },
    inline: ctx => { const v = view(ctx); return Text(v ? "Gold " + v.money + "/" + v.short.split("/")[1] : "Gold price", { lineLimit: 1 }); },
  },
};
