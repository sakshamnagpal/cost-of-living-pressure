import { useCallback, useRef, useState } from "react";
import { fetchAnalysis } from "./api/abs.js";
import LoadingView from "./components/LoadingView.jsx";
import Results from "./components/Results.jsx";
import CompareView from "./components/CompareView.jsx";
import HistoryStrip from "./components/HistoryStrip.jsx";

const EXAMPLES = [
  { pc: "2026", label: "2026 Bondi NSW" },
  { pc: "3550", label: "3550 Bendigo VIC" },
  { pc: "4870", label: "4870 Cairns QLD" },
  { pc: "6230", label: "6230 Bunbury WA" },
  { pc: "0870", label: "0870 Alice Springs NT" },
];

const LS = {
  history: "colpt_history_v5",
  weights: "colpt_weights",
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [view, setView] = useState("dashboard"); // dashboard | compare
  const [postcode, setPostcode] = useState("");

  const [phase, setPhase] = useState("idle"); // idle | loading | done | error
  const [active, setActive] = useState(null); // { id, ts, data }
  const [error, setError] = useState("");
  const [steps, setSteps] = useState([]);
  const [loadingPc, setLoadingPc] = useState("");

  const [history, setHistory] = useState(() => loadJson(LS.history, []));
  const [weights, setWeightsRaw] = useState(() => loadJson(LS.weights, {}));

  const abortRef = useRef(null);

  const setWeights = useCallback((w) => {
    setWeightsRaw(w);
    localStorage.setItem(LS.weights, JSON.stringify(w));
  }, []);

  const saveHistory = useCallback((next) => {
    setHistory(next);
    localStorage.setItem(LS.history, JSON.stringify(next));
  }, []);

  const validPostcode = /^\d{4}$/.test(postcode);
  const canRun = validPostcode && phase !== "loading";

  const analyse = useCallback(async (pc) => {
    const target = pc || postcode;
    if (!/^\d{4}$/.test(target)) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setView("dashboard");
    setPhase("loading");
    setLoadingPc(target);
    setActive(null);
    setError("");
    setSteps([]);

    try {
      const data = await fetchAnalysis(
        target,
        (ev) => {
          if (ev.type === "step") {
            setSteps((s) => (s.some((x) => x.id === ev.id) ? s : [...s, { id: ev.id, label: ev.label, done: false }]));
          } else if (ev.type === "step-done") {
            setSteps((s) => s.map((x) => (x.id === ev.id ? { ...x, done: true } : x)));
          }
        },
        controller.signal,
      );
      const entry = { id: crypto.randomUUID(), ts: Date.now(), data };
      setActive(entry);
      setPhase("done");
      saveHistory([entry, ...history.filter((h) => h.data.postcode !== data.postcode)].slice(0, 24));
    } catch (e) {
      if (e.name === "AbortError") return;
      setError(e.message || String(e));
      setPhase("error");
    }
  }, [postcode, history, saveHistory]);

  const cancel = () => {
    abortRef.current?.abort();
    setPhase(active ? "done" : "idle");
  };

  const runExample = (pc) => {
    setPostcode(pc);
    const cached = history.find((h) => h.data.postcode === pc);
    if (cached) {
      setActive(cached);
      setPhase("done");
      setView("dashboard");
    } else {
      analyse(pc);
    }
  };

  const selectHistory = (h) => {
    setActive(h);
    setPostcode(h.data.postcode);
    setPhase("done");
    setView("dashboard");
  };

  const deleteHistory = (id) => {
    const next = history.filter((h) => h.id !== id);
    saveHistory(next);
    if (active?.id === id) {
      setActive(null);
      setPhase("idle");
    }
  };

  return (
    <div className="shell">
      <header>
        <div className="brand">
          <div className="brand-mark">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#e8b33d"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 21a9 9 0 1 1 9-9" />
              <path d="M12 12l4.5-4.5" />
              <circle cx="12" cy="12" r="1.4" fill="#e8b33d" />
            </svg>
          </div>
          <div>
            <h1>Cost of Living <span>Pressure Tracker</span></h1>
            <p>Australia · live regional index</p>
          </div>
        </div>
        <nav className="tabs" aria-label="Views">
          <button type="button" className={view === "dashboard" ? "on" : ""} onClick={() => setView("dashboard")}>
            Dashboard
          </button>
          <button type="button" className={view === "compare" ? "on" : ""} onClick={() => setView("compare")}>
            Compare{history.length > 1 ? ` · ${history.length}` : ""}
          </button>
        </nav>
        <div className="live-pill"><span className="live-dot" /> Live ABS open data · no key</div>
      </header>

      {view === "dashboard" && (
        <>
          <div className="controls">
            <div className="field">
              <label htmlFor="pc-input">Australian postcode</label>
              <input
                id="pc-input"
                className="postcode-input"
                inputMode="numeric"
                maxLength={4}
                placeholder="0000"
                value={postcode}
                onChange={(e) => setPostcode(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && canRun && analyse()}
              />
            </div>
            <div className="field controls-note">
              <label>Data sources</label>
              <p>
                Live from the <strong>ABS Data API</strong> — quarterly Consumer Price Index and the
                monthly Household Spending Indicator for your state. Fetched directly from your
                browser; no API key, no account, nothing stored remotely.
              </p>
            </div>
            <button type="button" className="analyze-btn" disabled={!canRun} onClick={() => analyse()}>
              {phase === "loading" ? "Reading…" : "Read the pressure"}
            </button>
          </div>

          <div className="chips">
            <span>Try</span>
            {EXAMPLES.map((ex) => (
              <button type="button" key={ex.pc} className="chip" onClick={() => runExample(ex.pc)}>{ex.label}</button>
            ))}
          </div>

          <HistoryStrip history={history} activeId={active?.id} onSelect={selectHistory} onDelete={deleteHistory} />

          {phase === "idle" && (
            <div className="empty">
              <div className="ghost-score">00</div>
              <h2>Enter a postcode to take a reading</h2>
              <p>
                The tracker pulls the latest ABS price and household-spending series for your
                state and capital city, then distils them into a single pressure score across
                eight household spending categories. All data is official, current and free.
              </p>
            </div>
          )}

          {phase === "loading" && (
            <LoadingView postcode={loadingPc} steps={steps} onCancel={cancel} />
          )}

          {phase === "error" && (
            <div className="error-box">
              <h3>Reading failed</h3>
              <p>{error}</p>
            </div>
          )}

          {phase === "done" && active && (
            <Results
              data={active.data}
              ts={active.ts}
              weights={weights}
              setWeights={setWeights}
              onRerun={() => analyse(active.data.postcode)}
              busy={false}
            />
          )}
        </>
      )}

      {view === "compare" && <CompareView history={history} />}
    </div>
  );
}
