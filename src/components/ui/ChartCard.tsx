import { useEffect, useRef } from "react";
import {
  Chart,
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler
);

interface ChartDataset {
  label: string;
  data: number[];
  color: string;
  fill?: boolean;
}

interface ChartCardProps {
  title: string;
  subtitle?: string;
  type: "bar" | "line";
  labels: string[];
  datasets: ChartDataset[];
  height?: number;
}

export function ChartCard({ title, subtitle, type, labels, datasets, height = 220 }: ChartCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) {
      chartRef.current.destroy();
    }

    chartRef.current = new Chart(canvas, {
      type,
      data: {
        labels,
        datasets: datasets.map((d) => ({
          label: d.label,
          data: d.data,
          backgroundColor: type === "bar" ? d.color : `${d.color}22`,
          borderColor: d.color,
          borderWidth: 2,
          borderRadius: type === "bar" ? 4 : 0,
          tension: 0.28,
          fill: d.fill ?? type === "line",
          pointRadius: type === "line" ? 3 : 0,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: datasets.length > 1,
            position: "bottom",
            labels: {
              boxWidth: 10,
              color: "#73777D",
              font: { family: "'DM Sans', sans-serif", size: 11 },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: "#73777D", font: { family: "'JetBrains Mono', monospace", size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: "#F5F5F3" },
            ticks: { color: "#73777D", font: { family: "'JetBrains Mono', monospace", size: 11 } },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
    };
  }, [type, JSON.stringify(labels), JSON.stringify(datasets)]);

  return (
    <div className="rounded-lg border border-[#E5E5E2] bg-white p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-[#343A40]">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-[#73777D]">{subtitle}</p>}
      </div>
      <div style={{ height }} className="relative w-full">
        <canvas ref={canvasRef} />
      </div>
    </div>
  );
}
