// src/primitives.tsx
import {
  useState
} from "react";

// src/cn.ts
function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}

// src/primitives.tsx
import { jsx, jsxs } from "react/jsx-runtime";
var toneClasses = {
  neutral: "border-zinc-200 bg-white text-zinc-700",
  sky: "border-sky-200 bg-sky-50 text-sky-800",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  rose: "border-rose-200 bg-rose-50 text-rose-800",
  violet: "border-violet-200 bg-violet-50 text-violet-800"
};
function Panel({
  title,
  description,
  actions,
  children,
  className
}) {
  return /* @__PURE__ */ jsxs(
    "section",
    {
      className: cn(
        "gap-0 rounded-lg border border-zinc-200 bg-white py-0 text-zinc-950 shadow-sm ring-0",
        className
      ),
      children: [
        (title || description || actions) && /* @__PURE__ */ jsxs("header", { className: "flex flex-col gap-3 border-b border-zinc-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between", children: [
          /* @__PURE__ */ jsxs("div", { children: [
            title && /* @__PURE__ */ jsx("h2", { className: "text-sm font-semibold text-zinc-950", children: title }),
            description && /* @__PURE__ */ jsx("p", { className: "mt-1 text-sm text-zinc-600", children: description })
          ] }),
          actions && /* @__PURE__ */ jsx("div", { className: "flex items-center gap-2", children: actions })
        ] }),
        /* @__PURE__ */ jsx("div", { className: "p-4", children })
      ]
    }
  );
}
function Badge({
  children,
  tone = "neutral",
  className
}) {
  return /* @__PURE__ */ jsx(
    "span",
    {
      className: cn(
        "inline-flex min-h-6 rounded-md border px-2 py-0.5 text-xs font-medium shadow-none",
        toneClasses[tone],
        className
      ),
      children
    }
  );
}
function StatCard({
  label,
  value,
  detail,
  tone = "neutral"
}) {
  return /* @__PURE__ */ jsxs("div", { className: cn("gap-1 rounded-lg border p-3 shadow-none", toneClasses[tone]), children: [
    /* @__PURE__ */ jsx("p", { className: "text-xs font-medium uppercase tracking-normal opacity-75", children: label }),
    /* @__PURE__ */ jsx("p", { className: "mt-1 text-xl font-semibold text-zinc-950", children: value }),
    detail && /* @__PURE__ */ jsx("p", { className: "mt-1 text-xs leading-normal opacity-75", children: detail })
  ] });
}
function EmptyState({ children = "No results" }) {
  return /* @__PURE__ */ jsx("div", { className: "min-h-24 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-sm text-zinc-500", children: /* @__PURE__ */ jsx("p", { className: "text-sm text-zinc-500", children }) });
}
function DataTable({
  rows,
  columns,
  getRowKey,
  empty = "No rows",
  onRowClick,
  rowClassName
}) {
  if (rows.length === 0) {
    return /* @__PURE__ */ jsx(EmptyState, { children: empty });
  }
  const handleRowKeyDown = (event, row, index) => {
    if (!onRowClick || event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    onRowClick(row, index);
  };
  return /* @__PURE__ */ jsxs("table", { className: "min-w-full text-left text-sm", children: [
    /* @__PURE__ */ jsx("thead", { className: "border-b border-zinc-200 text-xs uppercase text-zinc-500", children: /* @__PURE__ */ jsx("tr", { className: "border-zinc-200 hover:bg-transparent", children: columns.map((column) => /* @__PURE__ */ jsx(
      "th",
      {
        className: cn("px-3 py-2 font-medium text-zinc-500", column.headerClassName),
        children: column.header
      },
      column.key
    )) }) }),
    /* @__PURE__ */ jsx("tbody", { className: "divide-y divide-zinc-100", children: rows.map((row, index) => /* @__PURE__ */ jsx(
      "tr",
      {
        className: cn(
          "border-zinc-100 hover:bg-zinc-50",
          onRowClick && "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
          rowClassName?.(row, index)
        ),
        tabIndex: onRowClick ? 0 : void 0,
        role: onRowClick ? "button" : void 0,
        onClick: () => onRowClick?.(row, index),
        onKeyDown: (event) => handleRowKeyDown(event, row, index),
        children: columns.map((column) => /* @__PURE__ */ jsx("td", { className: cn("px-3 py-2", column.className), children: column.cell(row, index) }, column.key))
      },
      getRowKey(row, index)
    )) })
  ] });
}
function ScoreMeter({ value }) {
  const normalized = value == null ? 0 : value <= 1 ? value * 100 : Math.min(value, 100);
  return /* @__PURE__ */ jsxs("div", { className: "flex min-w-28 items-center gap-2", children: [
    /* @__PURE__ */ jsx("div", { className: "h-2 w-20 overflow-hidden rounded-full bg-zinc-200", children: /* @__PURE__ */ jsx("div", { className: "h-full rounded-full bg-emerald-500", style: { width: `${normalized}%` } }) }),
    /* @__PURE__ */ jsx("span", { className: "w-12 text-right text-xs tabular-nums text-zinc-600", children: value == null ? "n/a" : value <= 1 ? `${Math.round(value * 100)}%` : value.toFixed(1) })
  ] });
}
function UnstyledButton({ type = "button", ...props }) {
  return /* @__PURE__ */ jsx("button", { type, ...props });
}
function Button({ className, variant: _variant, ...props }) {
  return /* @__PURE__ */ jsx(
    UnstyledButton,
    {
      className: cn("inline-flex items-center justify-center", className),
      ...props
    }
  );
}
function CopyButton({
  value,
  copyLabel = "Copy",
  copiedLabel = "Copied",
  className,
  onClick,
  ...props
}) {
  const [label, setLabel] = useState(copyLabel);
  async function copyToClipboard(event) {
    onClick?.(event);
    if (event.defaultPrevented) {
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setLabel(copiedLabel);
      window.setTimeout(() => setLabel(copyLabel), 1200);
    } catch {
      setLabel("Copy failed");
      window.setTimeout(() => setLabel(copyLabel), 1600);
    }
  }
  return /* @__PURE__ */ jsx(Button, { className, onClick: (event) => void copyToClipboard(event), ...props, children: label });
}
function FieldGroup({ className, ...props }) {
  return /* @__PURE__ */ jsx("div", { className: cn("grid", className), ...props });
}
function Field({ className, ...props }) {
  return /* @__PURE__ */ jsx("div", { className: cn("grid gap-2", className), ...props });
}
function FieldContent({ className, ...props }) {
  return /* @__PURE__ */ jsx("div", { className: cn("grid gap-1", className), ...props });
}
function FieldLabel({ className, ...props }) {
  return /* @__PURE__ */ jsx("label", { className: cn("text-sm font-medium text-zinc-950", className), ...props });
}
function FieldDescription({ className, ...props }) {
  return /* @__PURE__ */ jsx("p", { className: cn("text-sm leading-6 text-zinc-600", className), ...props });
}
function Input({ className, ...props }) {
  return /* @__PURE__ */ jsx(
    "input",
    {
      className: cn(
        "min-h-10 rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200",
        className
      ),
      ...props
    }
  );
}
function Textarea({ className, ...props }) {
  return /* @__PURE__ */ jsx(
    "textarea",
    {
      className: cn(
        "w-full rounded-md border border-zinc-300 bg-white p-3 text-sm text-zinc-950 outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200",
        className
      ),
      ...props
    }
  );
}

export {
  Panel,
  Badge,
  StatCard,
  EmptyState,
  DataTable,
  ScoreMeter,
  UnstyledButton,
  Button,
  CopyButton,
  FieldGroup,
  Field,
  FieldContent,
  FieldLabel,
  FieldDescription,
  Input,
  Textarea
};
