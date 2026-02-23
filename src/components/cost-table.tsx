"use client";

import { useState } from "react";

type FormatType = "currency" | "percent" | "number";

interface CostTableColumn {
  key: string;
  label: string;
  format?: FormatType;
}

interface CostTableProps {
  title: string;
  data: Record<string, unknown>[];
  columns: CostTableColumn[];
}

function formatValue(value: unknown, format?: FormatType): string {
  if (value == null) return "";
  if (!format) return String(value);
  const num = Number(value);
  if (isNaN(num)) return String(value);
  switch (format) {
    case "currency":
      return `$${num.toFixed(2)}`;
    case "percent":
      return `${num.toFixed(0)}%`;
    case "number":
      return num.toLocaleString();
    default:
      return String(value);
  }
}

export function CostTable({ title, data, columns }: CostTableProps) {
  const [sortKey, setSortKey] = useState(columns[0]?.key ?? "");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const sorted = [...data].sort((a, b) => {
    const aVal = a[sortKey];
    const bVal = b[sortKey];
    const cmp =
      typeof aVal === "number" && typeof bVal === "number"
        ? aVal - bVal
        : String(aVal).localeCompare(String(bVal));
    return sortDir === "asc" ? cmp : -cmp;
  });

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  return (
    <div
      className="rounded-lg bg-white p-5"
      style={{ border: "1px solid rgba(15,29,47,0.08)" }}
    >
      <h3 className="mb-3 text-sm font-medium" style={{ color: "#94A3B8" }}>
        {title}
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr style={{ borderBottom: "1px solid rgba(15,29,47,0.06)" }}>
              {columns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => handleSort(col.key)}
                  className="cursor-pointer px-3 py-2 font-medium"
                  style={{ color: "#94A3B8" }}
                >
                  {col.label}
                  {sortKey === col.key && (sortDir === "asc" ? " ↑" : " ↓")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row, i) => (
              <tr
                key={i}
                style={{ borderBottom: "1px solid rgba(15,29,47,0.04)" }}
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-3 py-2" style={{ color: "#0F1D2F" }}>
                    {formatValue(row[col.key], col.format)}
                  </td>
                ))}
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-4 text-center"
                  style={{ color: "#94A3B8" }}
                >
                  No data
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
