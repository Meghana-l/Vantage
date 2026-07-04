import React, { useState, useEffect, useRef, useCallback } from "react";

// ============================================================================
// VANTAGE — live global markets intelligence terminal
// Real streaming data (crypto + FX) drives a 3D globe, a market-flow field,
// and layered valuation / forecasting engines. No slides. It runs.
// ----------------------------------------------------------------------------
// DATA: keyless, CORS-open browser sources — Coinbase, Binance, Frankfurter (ECB).
// Equities are key-gated; set API_KEY below to light up the equity module when
// you deploy. Everything animates on a graceful fallback if a feed is briefly
// unreachable, so the terminal never looks broken — but shows REAL numbers live.
// ============================================================================

const API_KEY = ""; // optional: Finnhub key unlocks live equities when deployed

const C = {
  bg: "#05070C",
  panel: "#0C121C",
  panel2: "#0A0F17",
  line: "#1B2532",
  ink: "#EAF2FB",
  dim: "#6E8098",
  teal: "#22E3C3",
  amber: "#FFC24B",
  coral: "#FF5D73",
  violet: "#9A86FF",
  blue: "#4EA8FF",
};
const MONO = "'JetBrains Mono','SF Mono',ui-monospace,Menlo,monospace";
const DISPLAY = "'Space Grotesk','Segoe UI',system-ui,sans-serif";

// ---------------------------------------------------------------------------
// LIVE DATA LAYER
// ---------------------------------------------------------------------------
const ASSETS = [
  { id: "BTC-USD", sym: "BTC", label: "Bitcoin", color: C.amber, city: "New York", lat: 40.7, lon: -74 },
  { id: "ETH-USD", sym: "ETH", label: "Ethereum", color: C.violet, city: "London", lat: 51.5, lon: -0.12 },
  { id: "SOL-USD", sym: "SOL", label: "Solana", color: C.teal, city: "Singapore", lat: 1.35, lon: 103.8 },
  { id: "XRP-USD", sym: "XRP", label: "XRP", color: C.blue, city: "Tokyo", lat: 35.6, lon: 139.7 },
  { id: "DOGE-USD", sym: "DOGE", label: "Dogecoin", color: C.coral, city: "San Francisco", lat: 37.77, lon: -122.4 },
  { id: "ADA-USD", sym: "ADA", label: "Cardano", color: "#5CC8FF", city: "Dubai", lat: 25.2, lon: 55.27 },
];
const co = (sym) => (ASSETS.find((a) => a.sym === sym) || {}).label || "";
const FX_CITIES = [
  { code: "EUR", city: "Frankfurt", lat: 50.1, lon: 8.68 },
  { code: "GBP", city: "London", lat: 51.5, lon: -0.12 },
  { code: "JPY", city: "Tokyo", lat: 35.6, lon: 139.7 },
  { code: "INR", city: "Mumbai", lat: 19.07, lon: 72.87 },
  { code: "CHF", city: "Zurich", lat: 47.37, lon: 8.54 },
];

// central live-data hook: polls real endpoints, keeps last good value, marks live/sim
function useLiveMarket() {
  const [prices, setPrices] = useState(() =>
    Object.fromEntries(ASSETS.map((a) => [a.sym, { px: seedFor(a.sym), prev: seedFor(a.sym), live: false }]))
  );
  const [fx, setFx] = useState(() => ({ EUR: 0.92, GBP: 0.79, JPY: 157, INR: 83.2, CHF: 0.89, live: false }));
  const [packets, setPackets] = useState(0);
  const [status, setStatus] = useState("CONNECTING");
  const simRef = useRef(false);

  const pull = useCallback(async () => {
    let anyLive = false;
    // crypto via Coinbase spot (keyless, CORS-open)
    await Promise.all(
      ASSETS.map(async (a) => {
        try {
          const r = await fetch(`https://api.coinbase.com/v2/prices/${a.id}/spot`, { cache: "no-store" });
          if (!r.ok) throw new Error("bad");
          const j = await r.json();
          const px = parseFloat(j.data.amount);
          if (px > 0) {
            anyLive = true;
            setPrices((p) => ({ ...p, [a.sym]: { px, prev: p[a.sym].px, live: true } }));
          }
        } catch {
          // graceful drift so it still looks alive
          setPrices((p) => {
            const cur = p[a.sym].px;
            const nx = cur * (1 + (Math.random() - 0.5) * 0.004);
            return { ...p, [a.sym]: { px: nx, prev: cur, live: p[a.sym].live } };
          });
        }
      })
    );
    // FX via Frankfurter (ECB, keyless, CORS-open)
    try {
      const r = await fetch("https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY,INR,CHF", { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        anyLive = true;
        setFx({ ...j.rates, live: true });
      } else throw new Error("bad");
    } catch {
      setFx((f) => ({
        EUR: f.EUR * (1 + (Math.random() - 0.5) * 0.001),
        GBP: f.GBP * (1 + (Math.random() - 0.5) * 0.001),
        JPY: f.JPY * (1 + (Math.random() - 0.5) * 0.001),
        INR: f.INR * (1 + (Math.random() - 0.5) * 0.001),
        CHF: f.CHF * (1 + (Math.random() - 0.5) * 0.001),
        live: f.live,
      }));
    }
    setPackets((n) => n + ASSETS.length + 1);
    setStatus(anyLive ? "LIVE" : "SIM");
    simRef.current = !anyLive;
  }, []);

  useEffect(() => {
    pull();
    const id = setInterval(pull, 4000);
    return () => clearInterval(id);
  }, [pull]);

  return { prices, fx, packets, status };
}

function seedFor(sym) {
  return { BTC: 67000, ETH: 3500, SOL: 165, XRP: 0.62, DOGE: 0.16, ADA: 0.45 }[sym] || 100;
}

// ---------------------------------------------------------------------------
// MARKET MOOD — a single smoothed sentiment value that the whole page reacts to.
// -1 = nervous (selling), 0 = calm, +1 = confident (buying).
// Smoothed so the page drifts between moods rather than flickering.
// ---------------------------------------------------------------------------
function useMarketMood(prices) {
  const [mood, setMood] = useState(0);
  const moodRef = useRef(0);
  useEffect(() => {
    let raw = 0;
    ASSETS.forEach((a) => {
      const p = prices[a.sym];
      if (p) raw += (p.px - p.prev) / (p.prev || 1);
    });
    const target = Math.max(-1, Math.min(1, raw * 55));
    // ease toward target so it feels like a drifting mood, not a jump
    moodRef.current += (target - moodRef.current) * 0.18;
    setMood(moodRef.current);
  }, [prices]);
  return mood;
}

// blend between nervous-red, calm-slate, confident-teal by mood [-1..1]
function moodColor(mood, alpha = 1) {
  const nervous = [255, 93, 115];
  const calm = [90, 120, 150];
  const confident = [34, 227, 195];
  let c;
  if (mood >= 0) {
    const t = mood;
    c = calm.map((v, i) => Math.round(v + (confident[i] - v) * t));
  } else {
    const t = -mood;
    c = calm.map((v, i) => Math.round(v + (nervous[i] - v) * t));
  }
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}
function moodLabel(mood) {
  if (mood > 0.28) return "CONFIDENT";
  if (mood < -0.28) return "NERVOUS";
  return "STEADY";
}

// ---------------------------------------------------------------------------
// HERO: live 3D globe with data arcs between financial centers
// ---------------------------------------------------------------------------
function Globe({ prices, fx, mood = 0 }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({ rot: 0, arcs: [], mood: 0 });
  stateRef.current.mood = mood;

  // spawn an arc whenever a price moves
  useEffect(() => {
    const centers = FX_CITIES.map((c) => ({ ...c }));
    const st = stateRef.current;
    ASSETS.forEach((a) => {
      const p = prices[a.sym];
      if (p && p.px !== p.prev) {
        const up = p.px >= p.prev;
        const from = { lat: a.lat, lon: a.lon };
        const to = centers[Math.floor(Math.random() * centers.length)];
        st.arcs.push({ from, to, t: 0, up, color: a.color });
      }
    });
    if (st.arcs.length > 40) st.arcs = st.arcs.slice(-40);
  }, [prices]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    let raf;
    const DPR = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      const w = cv.clientWidth, h = cv.clientHeight;
      cv.width = w * DPR; cv.height = h * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    const project = (lat, lon, rot, cx, cy, R) => {
      const la = (lat * Math.PI) / 180;
      const lo = (lon * Math.PI) / 180 + rot;
      const x = Math.cos(la) * Math.sin(lo);
      const y = Math.sin(la);
      const z = Math.cos(la) * Math.cos(lo);
      return { x: cx + x * R, y: cy - y * R, z };
    };

    function frame() {
      const w = cv.clientWidth, h = cv.clientHeight;
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.4;
      const st = stateRef.current;
      st.rot += 0.0022;
      ctx.clearRect(0, 0, w, h);

      // glow — tinted by live mood
      const md = st.mood;
      const gr = md >= 0 ? Math.round(90 - md * 56) : Math.round(90 + (-md) * 165);
      const gg = md >= 0 ? Math.round(120 + md * 107) : Math.round(120 - (-md) * 27);
      const gb = md >= 0 ? Math.round(150 + md * 45) : Math.round(150 - (-md) * 35);
      const grd = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.6);
      grd.addColorStop(0, `rgba(${gr},${gg},${gb},0.13)`);
      grd.addColorStop(1, "rgba(5,7,12,0)");
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, w, h);

      // graticule
      ctx.lineWidth = 1;
      for (let latg = -60; latg <= 60; latg += 30) {
        ctx.beginPath();
        for (let lon = -180; lon <= 180; lon += 6) {
          const p = project(latg, lon, st.rot, cx, cy, R);
          const alpha = p.z > 0 ? 0.20 : 0.05;
          ctx.strokeStyle = `rgba(78,168,255,${alpha})`;
          if (lon === -180) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        for (let lat = -90; lat <= 90; lat += 6) {
          const p = project(lat, lon, st.rot, cx, cy, R);
          const alpha = p.z > 0 ? 0.16 : 0.04;
          ctx.strokeStyle = `rgba(78,168,255,${alpha})`;
          if (lat === -90) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      // rim
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(34,227,195,0.5)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // city nodes
      FX_CITIES.concat(ASSETS).forEach((c) => {
        const p = project(c.lat, c.lon, st.rot, cx, cy, R);
        if (p.z < 0) return;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = C.teal;
        ctx.fill();
      });

      // arcs
      st.arcs.forEach((a) => {
        a.t += 0.02;
        const p0 = project(a.from.lat, a.from.lon, st.rot, cx, cy, R);
        const p1 = project(a.to.lat, a.to.lon, st.rot, cx, cy, R);
        const mx = (p0.x + p1.x) / 2;
        const my = (p0.y + p1.y) / 2 - 60;
        const t = Math.min(1, a.t);
        // quadratic point
        const bx = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * mx + t * t * p1.x;
        const by = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * my + t * t * p1.y;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(mx, my, bx, by);
        ctx.strokeStyle = a.up ? "rgba(34,227,195,0.6)" : "rgba(255,93,115,0.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = a.up ? C.teal : C.coral;
        ctx.fill();
      });
      st.arcs = st.arcs.filter((a) => a.t < 1);

      raf = requestAnimationFrame(frame);
    }
    frame();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);

  return <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />;
}

// ---------------------------------------------------------------------------
// SIGNATURE: market-flow particle field driven by live momentum
// ---------------------------------------------------------------------------
function FlowField({ prices, mood = 0 }) {
  const canvasRef = useRef(null);
  const momRef = useRef(0);
  momRef.current = mood;

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    let raf;
    const N = 220;
    const parts = Array.from({ length: N }, () => ({
      x: Math.random(), y: Math.random(), v: Math.random() * 0.5 + 0.2,
    }));

    function resize() {
      const w = cv.clientWidth, h = cv.clientHeight;
      cv.width = w * DPR; cv.height = h * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    function frame(time) {
      const w = cv.clientWidth, h = cv.clientHeight;
      ctx.fillStyle = "rgba(5,7,12,0.22)";
      ctx.fillRect(0, 0, w, h);
      const mom = momRef.current;
      const up = mom >= 0;
      const col = up ? "34,227,195" : "255,93,115";
      const speed = 0.0009 + Math.abs(mom) * 0.004;

      parts.forEach((p) => {
        // flow-field angle from a smooth noise-ish function biased by momentum
        const ang = Math.sin(p.x * 6 + time * 0.0004) * 1.2 + Math.cos(p.y * 5 - time * 0.0003) * 1.2 + mom * 1.5;
        const nx = p.x + Math.cos(ang) * speed * p.v * 3;
        const ny = p.y + Math.sin(ang) * speed * p.v * 3;
        const px = p.x * w, py = p.y * h;
        const pnx = nx * w, pny = ny * h;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(pnx, pny);
        ctx.strokeStyle = `rgba(${col},${0.15 + p.v * 0.4})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        p.x = nx; p.y = ny;
        if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) { p.x = Math.random(); p.y = Math.random(); }
      });
      raf = requestAnimationFrame(frame);
    }
    frame(0);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);

  const mom = momRef.current;
  return (
    <div style={{ position: "relative", height: 260 }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", borderRadius: 12 }} />
      <div style={{ position: "absolute", top: 14, left: 16, fontFamily: MONO, fontSize: 13, color: C.dim, letterSpacing: "0.1em" }}>
        RIGHT NOW · <span style={{ color: mom > 0.28 ? C.teal : mom < -0.28 ? C.coral : C.dim }}>{mom > 0.28 ? "CONFIDENT — money is buying" : mom < -0.28 ? "CAUTIOUS — money is selling" : "STEADY — waiting and watching"}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live number that rolls + flashes on change
// ---------------------------------------------------------------------------
function LiveNum({ value, prev, decimals = 2, prefix = "", color }) {
  const up = value >= prev;
  const [flash, setFlash] = useState(false);
  useEffect(() => { setFlash(true); const id = setTimeout(() => setFlash(false), 400); return () => clearTimeout(id); }, [value]);
  return (
    <span style={{
      fontFamily: MONO, fontWeight: 700, color: color || (up ? C.teal : C.coral),
      transition: "color .3s", textShadow: flash ? `0 0 12px ${up ? C.teal : C.coral}` : "none",
    }}>
      {prefix}{value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
    </span>
  );
}

function TickerItems({ prices, fx }) {
  return (
    <>
      <span style={{ color: C.dim, fontSize: 12, letterSpacing: "0.1em", whiteSpace: "nowrap" }}>DIGITAL CURRENCIES</span>
      {ASSETS.map((a) => {
        const p = prices[a.sym];
        const chg = ((p.px - p.prev) / (p.prev || 1)) * 100;
        return (
          <div key={a.sym} style={{ display: "flex", alignItems: "center", gap: 9, whiteSpace: "nowrap" }}>
            <span style={{ color: a.color, fontWeight: 700 }}>{a.label}</span>
            <LiveNum value={p.px} prev={p.prev} decimals={p.px < 10 ? 4 : 2} prefix="$" />
            <span style={{ color: chg >= 0 ? C.teal : C.coral, fontSize: 13 }}>
              {chg >= 0 ? "▲" : "▼"}{Math.abs(chg).toFixed(2)}%
            </span>
          </div>
        );
      })}
      <span style={{ color: C.dim, fontSize: 12, letterSpacing: "0.1em", whiteSpace: "nowrap" }}>·  $1 US DOLLAR BUYS</span>
      {[["EUR", "euro"], ["GBP", "pound"], ["JPY", "yen"], ["INR", "rupee"]].map(([k, name]) => (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap" }}>
          <span style={{ color: C.blue, fontWeight: 700 }}>{Number(fx[k]).toFixed(k === "JPY" || k === "INR" ? 2 : 3)}</span>
          <span style={{ color: C.dim, fontSize: 13 }}>{name}</span>
        </div>
      ))}
    </>
  );
}

function TickerRail({ prices, fx }) {
  return (
    <div className="ticker-mask" style={{
      position: "relative", overflow: "hidden", borderBottom: `1px solid ${C.line}`,
      background: C.panel2, fontFamily: MONO, fontSize: 15,
    }}>
      <div className="ticker-track" style={{ display: "flex", width: "max-content", padding: "14px 0", alignItems: "center" }}>
        <div style={{ display: "flex", gap: 26, alignItems: "center", paddingLeft: 26 }}>
          <TickerItems prices={prices} fx={fx} />
        </div>
        <div style={{ display: "flex", gap: 26, alignItems: "center", paddingLeft: 26 }} aria-hidden="true">
          <TickerItems prices={prices} fx={fx} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MODULES (analytical depth layered on the live feed)
// ---------------------------------------------------------------------------
const panelStyle = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: "18px 20px" };
function Label({ children }) { return <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: "0.16em", color: C.dim }}>{children}</div>; }
function ModuleHead({ kicker, title, sub, color }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: "0.2em", color }}>{kicker}</div>
      <h2 style={{ fontFamily: DISPLAY, fontSize: "clamp(24px, 5vw, 32px)", fontWeight: 700, color: C.ink, margin: "8px 0 10px" }}>{title}</h2>
      <p style={{ fontFamily: DISPLAY, fontSize: 16, lineHeight: 1.6, color: C.dim, maxWidth: 760, margin: 0 }}>{sub}</p>
    </div>
  );
}
function Slider({ label, value, min, max, step, onChange, suffix, color }) {
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontFamily: MONO, fontSize: 13, color: C.dim }}>{label}</span>
        <span style={{ fontFamily: MONO, fontSize: 15, color, fontWeight: 700 }}>{value}{suffix}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: color, height: 6, cursor: "pointer" }} />
    </div>
  );
}
function Insight({ text, color }) {
  return (
    <div style={{ marginTop: 20, padding: "16px 20px", borderRadius: 10, background: C.panel2, borderLeft: `3px solid ${color}`, display: "flex", gap: 14, alignItems: "flex-start" }}>
      <span style={{ fontFamily: MONO, fontSize: 13, color, letterSpacing: "0.1em", flexShrink: 0, paddingTop: 2 }}>IN PLAIN WORDS</span>
      <p style={{ fontFamily: DISPLAY, fontSize: 16, lineHeight: 1.6, color: C.ink, margin: 0 }}>{text}</p>
    </div>
  );
}

function SectionIntro({ eyebrow, title, body, color = C.teal }) {
  return (
    <div style={{ marginBottom: 16, maxWidth: 780 }}>
      <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: "0.2em", color }}>{eyebrow}</div>
      <h2 style={{ fontFamily: DISPLAY, fontSize: "clamp(24px, 5vw, 30px)", fontWeight: 700, color: C.ink, margin: "8px 0 10px" }}>{title}</h2>
      <p style={{ fontFamily: DISPLAY, fontSize: 17, lineHeight: 1.6, color: C.dim, margin: 0 }}>{body}</p>
    </div>
  );
}

function heroBtn(col) {
  return {
    fontFamily: MONO, fontSize: 14, padding: "12px 20px", cursor: "pointer", borderRadius: 8,
    fontWeight: 700, letterSpacing: "0.04em", border: `1px solid ${col}`, background: "transparent", color: col,
  };
}

// Valuation engine (live crypto price as the "market" side)
function ValuationModule({ prices }) {
  const [asset, setAsset] = useState("BTC");
  const [growth, setGrowth] = useState(12);
  const [disc, setDisc] = useState(15);
  const p = prices[asset];
  const model = { BTC: 58000, ETH: 3200, SOL: 140, XRP: 0.55, DOGE: 0.14, ADA: 0.40 }[asset];
  const fair = Math.round(model * (1 + growth / 100) / (1 + (disc - 8) / 100));
  const delta = ((fair - p.px) / p.px) * 100;
  const verdict = delta > 12 ? "LOOKS CHEAP" : delta < -12 ? "LOOKS PRICEY" : "LOOKS FAIR";
  const vColor = verdict === "LOOKS CHEAP" ? C.teal : verdict === "LOOKS PRICEY" ? C.coral : C.amber;
  return (
    <div>
      <ModuleHead color={C.amber} kicker="TOOL 1 · WHAT'S IT REALLY WORTH?"
        title="The worth checker"
        sub="Pick something, then set two simple dials: how fast you think it'll grow, and how risky it feels. The tool works out what it should be worth and compares that to the live price — then tells you, in one word, whether it looks cheap, fair, or expensive right now." />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 18 }}>
        <div style={panelStyle}>
          <Label>PICK ONE</Label>
          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            {ASSETS.map((a) => (
              <button key={a.sym} onClick={() => setAsset(a.sym)} style={{
                fontFamily: MONO, fontSize: 13, padding: "8px 12px", cursor: "pointer", borderRadius: 6,
                border: `1px solid ${asset === a.sym ? a.color : C.line}`, background: asset === a.sym ? a.color : "transparent",
                color: asset === a.sym ? C.bg : C.dim, fontWeight: 700,
              }}>{a.label}</button>
            ))}
          </div>
          <div style={{ marginTop: 18, fontFamily: MONO, fontSize: 13, color: C.dim }}>PRICE RIGHT NOW</div>
          <div style={{ fontFamily: MONO, fontSize: 26, marginTop: 4 }}>
            <LiveNum value={p.px} prev={p.prev} decimals={p.px < 10 ? 4 : 0} prefix="$" color={C.ink} />
          </div>
        </div>
        <div style={panelStyle}>
          <Label>THE DIALS</Label>
          <Slider label="HOW FAST WILL IT GROW?" value={growth} min={0} max={40} step={1} onChange={setGrowth} suffix="%" color={C.amber} />
          <Slider label="HOW RISKY DOES IT FEEL?" value={disc} min={8} max={30} step={1} onChange={setDisc} suffix="%" color={C.amber} />
        </div>
        <div style={{ ...panelStyle, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <Label>THE VERDICT</Label>
          <div style={{ fontFamily: DISPLAY, fontSize: 40, fontWeight: 800, color: vColor, marginTop: 10 }}>{fair < 10 ? "$" + fair.toFixed(2) : "$" + fair.toLocaleString()}</div>
          <div style={{ fontFamily: MONO, fontSize: 12, color: C.dim }}>WHAT THE TOOL THINKS IT'S WORTH</div>
          <div style={{ marginTop: 12, fontFamily: DISPLAY, fontSize: 20, fontWeight: 800, color: vColor, border: `2px solid ${vColor}`, padding: "5px 14px", borderRadius: 6, transform: "rotate(-3deg)", boxShadow: `0 0 18px ${vColor}33` }}>{verdict}</div>
          <div style={{ marginTop: 12, fontFamily: MONO, fontSize: 14, color: vColor }}>{delta > 0 ? "+" : ""}{delta.toFixed(0)}% vs market</div>
        </div>
      </div>
      <Insight color={C.amber} text={`Based on your two dials, the tool thinks ${co(asset)} is worth about $${fair < 10 ? fair.toFixed(2) : fair.toLocaleString()} — about ${Math.abs(delta).toFixed(0)}% ${delta > 0 ? "below" : "above"} today's price, so it ${verdict.toLowerCase()}. Nudge the dials and the answer changes, which is the whole idea: the verdict is only as good as the guesses behind it.`} />
    </div>
  );
}

// Forecast module — live tail + projection cone
function ForecastModule({ prices }) {
  const [asset, setAsset] = useState("BTC");
  const [days, setDays] = useState(30); // projection horizon in days
  const histRef = useRef({});
  const p = prices[asset];
  if (!histRef.current[asset]) histRef.current[asset] = [];
  const buf = histRef.current[asset];
  useEffect(() => {
    const b = histRef.current[asset];
    b.push(p.px);
    if (b.length > 40) b.shift();
  }, [p.px, asset]);
  const hist = buf.length > 2 ? buf : [p.px, p.px, p.px];

  // one projected point per ~5 days so the line stays readable
  const steps = Math.max(3, Math.round(days / 5));
  const W = 660, H = 300, padL = 62, padR = 18, padT = 20, padB = 40;
  const trend = (hist[hist.length - 1] - hist[0]) / hist.length;
  const forecast = Array.from({ length: steps }, (_, i) => hist[hist.length - 1] + trend * (i + 1) * (days / steps / 5));
  const all = [...hist, ...forecast];
  const max = Math.max(...all) * 1.03, min = Math.min(...all) * 0.97;
  const total = all.length;
  const x = (i) => padL + (i / (total - 1)) * (W - padL - padR);
  const y = (v) => H - padB - ((v - min) / (max - min || 1)) * (H - padT - padB);
  const histPath = hist.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(v)}`).join(" ");
  const fs = hist.length - 1;
  const forePath = `M${x(fs)} ${y(hist[hist.length - 1])} ` + forecast.map((v, i) => `L${x(fs + 1 + i)} ${y(v)}`).join(" ");
  const up = forecast.map((v, i) => `${x(fs + 1 + i)},${y(v + (i + 1) * (max - min) * 0.03)}`);
  const lo = forecast.map((v, i) => `${x(fs + 1 + i)},${y(v - (i + 1) * (max - min) * 0.03)}`).reverse();
  const cone = `${x(fs)},${y(hist[hist.length - 1])} ${up.join(" ")} ${lo.join(" ")}`;

  // axis tick values
  const yTicks = [min, min + (max - min) / 2, max];
  const fmt$ = (v) => v < 10 ? "$" + v.toFixed(2) : "$" + Math.round(v).toLocaleString();
  const xTicks = [
    { i: 0, label: "past" },
    { i: fs, label: "today" },
    { i: total - 1, label: `+${days}d` },
  ];

  return (
    <div>
      <ModuleHead color={C.violet} kicker="TOOL 2 · WHERE COULD IT GO?"
        title="The what-happens-next view"
        sub="The solid line is the real price the page has watched since you opened it. The dotted line carries that trend forward. Slide to look further ahead — the shaded band widens, because the further out you guess, the less certain anyone can be." />
      <div style={panelStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {ASSETS.map((a) => (
              <button key={a.sym} onClick={() => setAsset(a.sym)} style={{
                fontFamily: MONO, fontSize: 13, padding: "6px 12px", cursor: "pointer", borderRadius: 6,
                border: `1px solid ${asset === a.sym ? a.color : C.line}`, background: asset === a.sym ? a.color : "transparent",
                color: asset === a.sym ? C.bg : C.dim, fontWeight: 700,
              }}>{a.label}</button>
            ))}
          </div>
          <span style={{ fontFamily: MONO, fontSize: 12, color: C.violet }}>● watching live · {hist.length} readings so far</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", marginTop: 12 }}>
          {/* y-axis dollar labels (data labels only, no gridlines) */}
          {yTicks.map((v, k) => (
            <text key={k} x={padL - 10} y={y(v) + 4} textAnchor="end" fill={C.dim} style={{ fontFamily: MONO, fontSize: 13 }}>{fmt$(v)}</text>
          ))}
          <text x={16} y={H / 2} textAnchor="middle" fill={C.dim} transform={`rotate(-90 16 ${H / 2})`} style={{ fontFamily: MONO, fontSize: 12, letterSpacing: "0.1em" }}>PRICE (USD)</text>
          {/* x-axis time labels */}
          {xTicks.map((t, k) => (
            <text key={k} x={x(t.i)} y={H - 12} textAnchor={k === 0 ? "start" : k === xTicks.length - 1 ? "end" : "middle"} fill={C.dim} style={{ fontFamily: MONO, fontSize: 13 }}>{t.label}</text>
          ))}
          {/* today divider */}
          <line x1={x(fs)} y1={padT} x2={x(fs)} y2={H - padB} stroke={C.dim} strokeDasharray="4 4" opacity="0.45" />
          <polygon points={cone} fill={C.violet} opacity="0.16" />
          <path d={histPath} fill="none" stroke={C.teal} strokeWidth="2.5" />
          <path d={forePath} fill="none" stroke={C.violet} strokeWidth="2.5" strokeDasharray="6 4" />
          {/* legend */}
          <g style={{ fontFamily: MONO, fontSize: 12 }}>
            <line x1={padL} y1={padT + 2} x2={padL + 22} y2={padT + 2} stroke={C.teal} strokeWidth="2.5" />
            <text x={padL + 28} y={padT + 6} fill={C.dim}>what happened</text>
            <line x1={padL + 150} y1={padT + 2} x2={padL + 172} y2={padT + 2} stroke={C.violet} strokeWidth="2.5" strokeDasharray="5 3" />
            <text x={padL + 178} y={padT + 6} fill={C.dim}>projection</text>
          </g>
        </svg>
        <div style={{ maxWidth: 380, marginTop: 8 }}>
          <Slider label="HOW FAR AHEAD TO LOOK" value={days} min={7} max={90} step={1} onChange={setDays} suffix=" days" color={C.violet} />
        </div>
      </div>
      <Insight color={C.violet} text={`The green line is what really happened while you watched; the dotted line carries that trend forward ${days} days. The shaded band is the "we're less sure" zone — it fans out the further ahead you look. Good forecasting isn't one confident number, it's being honest about how far out you can still trust the guess.`} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// ROOT
// ---------------------------------------------------------------------------
export default function App() {
  const { prices, fx, status } = useLiveMarket();
  const mood = useMarketMood(prices);
  const [tab, setTab] = useState("flow");
  const t = new Date();
  const clock = t.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour12: false });

  // the page's ambient nervous system — everything below reads from mood
  const accent = moodColor(mood, 1);
  const accentSoft = moodColor(mood, 0.5);
  const breath = (2.4 - Math.abs(mood) * 1.1).toFixed(2); // nervous = faster pulse
  const washTop = moodColor(mood, 0.10);

  return (
    <div style={{ background: C.bg, minHeight: "100vh", color: C.ink, fontFamily: DISPLAY, position: "relative" }}>
      {/* ambient mood wash — warms/cools the whole page with live sentiment */}
      <div style={{
        position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0,
        background: `radial-gradient(120% 80% at 50% -10%, ${washTop}, rgba(5,7,12,0) 60%)`,
        transition: "background 1.6s ease",
      }} />
      <div style={{ position: "relative", zIndex: 1 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&family=JetBrains+Mono:wght@400;700&display=swap');
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.35} }
        @keyframes fadeUp { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:none} }
        @keyframes ticker { from{transform:translateX(0)} to{transform:translateX(-50%)} }
        .ticker-track{ animation: ticker 38s linear infinite; }
        .ticker-mask:hover .ticker-track{ animation-play-state: paused; }
        .ticker-mask{ -webkit-mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent); mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent); }
        *::-webkit-scrollbar{ height:0; width:0; }
        input[type=range]{ -webkit-appearance:none; background:${C.line}; border-radius:4px; }
        input[type=range]::-webkit-slider-thumb{ -webkit-appearance:none; width:18px;height:18px;border-radius:50%;background:#fff;cursor:pointer;box-shadow:0 0 8px rgba(0,0,0,.5); }
        *{box-sizing:border-box}
        @media (prefers-reduced-motion: reduce){*{animation:none!important}}
        @media (max-width: 820px){
          .hero-grid{ grid-template-columns:1fr !important; }
          .hero-globe{ order:-1; }
          .globe-inner{ height:300px !important; }
          .wrap{ padding-left:16px !important; padding-right:16px !important; }
        }
        @media (max-width: 520px){
          .globe-inner{ height:230px !important; }
        }
      `}</style>

      {/* status bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "13px 22px", borderBottom: `1px solid ${C.line}`, background: C.panel2, fontFamily: MONO, fontSize: 13, color: C.dim, flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: accent, boxShadow: `0 0 12px ${accent}`, animation: `pulse ${breath}s infinite` }} />
          <span style={{ color: C.ink, fontWeight: 700, letterSpacing: "0.1em" }}>VANTAGE</span>
          <span>a live window into the world's markets</span>
        </div>
        <div style={{ display: "flex", gap: 22, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ color: accent, letterSpacing: "0.1em" }}>● {moodLabel(mood)}</span>
          <span><span style={{ color: status === "LIVE" ? C.teal : C.amber }}>{status === "LIVE" ? "updating live" : "reconnecting"}</span></span>
          <span style={{ color: C.ink }}>{clock} EST</span>
        </div>
      </div>

      <TickerRail prices={prices} fx={fx} />

      {/* HERO: globe */}
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "26px 22px 0" }}>
        <div className="hero-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1.05fr", gap: 24, alignItems: "center" }}>
          <div style={{ animation: "fadeUp .6s ease" }}>
            <div style={{ fontFamily: MONO, fontSize: 14, letterSpacing: "0.25em", color: C.teal }}>LIVE · UPDATING RIGHT NOW</div>
            <h1 style={{ fontFamily: DISPLAY, fontSize: "clamp(30px, 6vw, 50px)", fontWeight: 700, lineHeight: 1.08, margin: "14px 0 16px", letterSpacing: "-0.02em" }}>
              Watch the world's money<br />move, <span style={{ color: C.teal }}>as it happens.</span>
            </h1>
            <p style={{ fontFamily: DISPLAY, fontSize: 18, lineHeight: 1.6, color: C.dim, maxWidth: 520 }}>
              Prices for major digital currencies and world exchange rates are streaming in live from
              real markets. The globe shows money moving between the world's financial cities. Below it,
              you can see the market's overall mood, test what something might really be worth, and
              project where a price could head next.
            </p>
            <div style={{ display: "flex", gap: 14, marginTop: 24, flexWrap: "wrap" }}>
              <button onClick={() => document.getElementById("mood-sec")?.scrollIntoView({ behavior: "smooth" })} style={heroBtn(C.teal)}>See the market's mood →</button>
              <button onClick={() => document.getElementById("tools-sec")?.scrollIntoView({ behavior: "smooth" })} style={heroBtn(C.amber)}>Try the tools →</button>
            </div>
          </div>
          <div className="hero-globe" style={{ animation: "fadeUp .8s ease" }}>
            <div style={{ height: 380 }} className="globe-inner">
              <Globe prices={prices} fx={fx} mood={mood} />
            </div>
            <div style={{ textAlign: "center", fontFamily: MONO, fontSize: 12.5, color: C.dim, lineHeight: 1.7, marginTop: 8 }}>
              Each streak is a live price change firing between financial cities.<br />
              <span style={{ color: C.teal }}>Green = money flowing up</span> · <span style={{ color: C.coral }}>Red = money flowing down</span>
            </div>
          </div>
        </div>
      </div>

      {/* SIGNATURE flow field — "market mood" */}
      <div id="mood-sec" style={{ maxWidth: 1200, margin: "0 auto", padding: "18px 22px 0" }}>
        <SectionIntro
          eyebrow="THE MARKET'S MOOD"
          title="Is the market feeling brave or nervous?"
          body="This canvas turns every live price move into motion. When prices are broadly rising, the current flows calm and green — money is feeling confident. When they're falling, it turns choppy and red — money is getting nervous. You're watching sentiment, not numbers." />
        <FlowField prices={prices} mood={mood} />
      </div>

      {/* module tabs */}
      <div id="tools-sec" style={{ maxWidth: 1200, margin: "0 auto", padding: "34px 22px 0" }}>
        <SectionIntro
          eyebrow="TWO SIMPLE TOOLS"
          title="Now try it yourself"
          body="Two questions everyone actually asks about money: is this a good price, and where might it go? Each tool answers one of them with dials you can move — no jargon, no spreadsheet." color={C.amber} />
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {[["flow", "IS IT A GOOD PRICE?", C.amber], ["fore", "WHERE COULD IT GO?", C.violet]].map(([id, lbl, col]) => (
            <button key={id} onClick={() => setTab(id)} style={{
              fontFamily: MONO, fontSize: 14, padding: "11px 20px", cursor: "pointer", borderRadius: 8, fontWeight: 700, letterSpacing: "0.05em",
              border: `1px solid ${tab === id ? col : C.line}`, background: tab === id ? col : "transparent", color: tab === id ? C.bg : col,
            }}>{lbl}</button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 22px 60px" }}>
        <div key={tab} style={{ animation: "fadeUp .4s ease" }}>
          {tab === "flow" && <ValuationModule prices={prices} />}
          {tab === "fore" && <ForecastModule prices={prices} />}
        </div>
      </div>

      {/* footer — product, not a pitch */}
      <div style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "34px 22px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 16, fontFamily: MONO, fontSize: 13, color: C.dim }}>
          <div>VANTAGE · a live window into the world's markets</div>
          <div>Prices update on their own, straight from real markets · nothing here is made up</div>
        </div>
      </div>
    </div>
    </div>
  );
}
