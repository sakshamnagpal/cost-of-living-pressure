import { CATEGORY_DEFS } from "../api/abs.js";
import { isDefaultWeights, scoreColor } from "../lib/ui.js";

export default function WeightsPanel({ weights, setWeights, categories }) {
  const dirty = !isDefaultWeights(weights);

  return (
    <section className="weights-panel">
      <div className="weights-head">
        <div>
          <h3>Your spending mix</h3>
          <p>Weight each category by how much of your budget it really takes. The “My mix” score re-weights this region’s data to your life.</p>
        </div>
        <button
          type="button"
          className="ghost-btn"
          disabled={!dirty}
          onClick={() => setWeights({})}
        >
          Reset to equal
        </button>
      </div>
      <div className="weights-grid">
        {CATEGORY_DEFS.map((def) => {
          const w = weights[def.key] ?? 100;
          const col = categories ? scoreColor(categories[def.key]?.score ?? 50) : "var(--accent)";
          return (
            <label className="weight-row" key={def.key}>
              <span className="weight-label">{def.label}</span>
              <input
                type="range"
                min="0"
                max="200"
                step="5"
                value={w}
                style={{ accentColor: col }}
                onChange={(e) => setWeights({ ...weights, [def.key]: Number(e.target.value) })}
              />
              <span className="weight-val">{w}%</span>
            </label>
          );
        })}
      </div>
    </section>
  );
}
