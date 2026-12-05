import { formatSeconds } from "../format.ts";

const WIDTH = 600;
const HEIGHT = 200;
const MARGIN = { left: 52, right: 12, top: 12, bottom: 24 };

export interface ChartSeries {
  name: string;
  points: { x: number; valueMs: number }[];
}

interface LineChartProps {
  title: string;
  series: ChartSeries[];
  formatX: (x: number) => string;
}

export function LineChart({ title, series, formatX }: LineChartProps) {
  const visible = series
    .map((s, styleIndex) => ({ ...s, styleIndex }))
    .filter((s) => s.points.length > 0);
  const points = visible.flatMap((s) => s.points);

  const heading = <h3>{title}</h3>;
  if (points.length === 0) {
    return (
      <figure>
        {heading}
        <p className="hint">No successful timings yet.</p>
      </figure>
    );
  }

  const [minX, maxX, maxY] = points.reduce(
    ([low, high, top], p) => [
      Math.min(low!, p.x),
      Math.max(high!, p.x),
      Math.max(top!, p.valueMs),
    ],
    [Infinity, -Infinity, 0],
  ) as [number, number, number];
  const ceiling = maxY * 1.1 || 1;
  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (value: number) =>
    MARGIN.left +
    (maxX === minX
      ? plotWidth / 2
      : ((value - minX) / (maxX - minX)) * plotWidth);
  const y = (value: number) => MARGIN.top + plotHeight * (1 - value / ceiling);

  return (
    <figure>
      {heading}
      {series.length > 1 && (
        <figcaption>
          {visible.map((s) => (
            <span key={s.name}>
              <svg width="28" height="8" className={`series-${s.styleIndex}`}>
                <line x1="0" y1="4" x2="28" y2="4" />
              </svg>
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
      <svg
        className="chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${title}, in seconds`}
      >
        {[0, 0.5, 1].map((fraction) => (
          <g key={fraction}>
            <line
              className="grid-line"
              x1={MARGIN.left}
              x2={WIDTH - MARGIN.right}
              y1={y(ceiling * fraction)}
              y2={y(ceiling * fraction)}
            />
            <text
              x={MARGIN.left - 6}
              y={y(ceiling * fraction) + 4}
              textAnchor="end"
            >
              {formatSeconds(ceiling * fraction)}
            </text>
          </g>
        ))}
        {visible.map((s) => (
          <g key={s.name} className={`series-${s.styleIndex}`}>
            <polyline
              points={s.points
                .map((p) => `${x(p.x)},${y(p.valueMs)}`)
                .join(" ")}
            />
            {s.points.map((p, index) => (
              <circle key={index} cx={x(p.x)} cy={y(p.valueMs)} r={2.5}>
                <title>{`${formatX(p.x)}: ${formatSeconds(p.valueMs)} s`}</title>
              </circle>
            ))}
          </g>
        ))}
        <text x={MARGIN.left} y={HEIGHT - 6}>
          {formatX(minX)}
        </text>
        {maxX !== minX && (
          <text x={WIDTH - MARGIN.right} y={HEIGHT - 6} textAnchor="end">
            {formatX(maxX)}
          </text>
        )}
      </svg>
    </figure>
  );
}
