export default function Sparkline({ spark, color }) {
  if (!spark?.points || spark.points.length < 2) return null;
  const pts = spark.points;
  const w = 480, h = 90, pad = 6;
  const vals = pts.map((o) => o.v);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i) => pad + (i / (pts.length - 1)) * (w - pad * 2);
  const y = (v) => h - pad - ((v - min) / span) * (h - pad * 2);
  const path = pts.map((o, i) => `${i ? "L" : "M"} ${x(i).toFixed(1)} ${y(o.v).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];

  return (
    <div className="spark">
      <div className="spark-title">{spark.title}</div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" preserveAspectRatio="none">
        <path d={`${path} L ${x(pts.length - 1)} ${h} L ${x(0)} ${h} Z`} fill={color} opacity="0.08" />
        <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        <circle cx={x(pts.length - 1)} cy={y(last.v)} r="3.5" fill={color} />
      </svg>
      <div className="spark-axis">
        <span>{pts[0].p}</span>
        <span style={{ color }}>{last.p} · {last.v}</span>
      </div>
    </div>
  );
}
