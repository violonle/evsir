// Shared admin building blocks: pixel-perfect Shadcn Admin UI primitives.
// Fully aligned with satnaing/shadcn-admin design tokens & styles.
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Loader2, X } from "lucide-react";
import { cn } from "../../lib/utils";
import { ago, bj } from "./format";

/**
 * Standard Shadcn Admin page container & header.
 */
export function AdminPage({
  title,
  subtitle,
  actions,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>
          {subtitle && (
            <p className="text-sm text-muted-foreground leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>
      <div>{children}</div>
    </div>
  );
}

/**
 * Standard Shadcn Card with subtle border and crisp shadows.
 */
export function Card({
  title,
  right,
  children,
  className = "",
  pad = true,
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card text-card-foreground shadow-xs",
        className
      )}
    >
      {(title || right) && (
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h3 className="font-semibold text-base leading-none tracking-tight text-foreground">
            {title}
          </h3>
          {right && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {right}
            </div>
          )}
        </div>
      )}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </div>
  );
}

/**
 * KPI Metric Card aligned with Shadcn Admin Dashboard Stat Cards.
 */
export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "ok" | "warn" | "bad";
}) {
  const color =
    tone === "bad"
      ? "text-destructive"
      : tone === "warn"
      ? "text-amber-600 dark:text-amber-400"
      : tone === "ok"
      ? "text-emerald-600 dark:text-emerald-400"
      : "text-foreground";

  return (
    <div className="rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xs">
      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-2 font-mono text-2xl font-bold tracking-tight", color)}>
        {value}
      </div>
      {hint && (
        <div className="mt-1 text-xs text-muted-foreground leading-relaxed">
          {hint}
        </div>
      )}
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad" | "muted" | "accent" | "info";

const BADGE_STYLES: Record<Tone, string> = {
  ok: "border-transparent bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20",
  warn: "border-transparent bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20",
  bad: "border-transparent bg-destructive/10 text-destructive border border-destructive/20",
  muted: "border-transparent bg-secondary text-secondary-foreground",
  accent: "border-transparent bg-primary/10 text-primary border border-primary/20",
  info: "border-transparent bg-muted text-muted-foreground border border-border",
};

/**
 * Shadcn-aligned pill badge.
 */
export function Badge({
  tone = "muted",
  children,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium tracking-tight transition-colors",
        BADGE_STYLES[tone]
      )}
    >
      {children}
    </span>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  const c =
    tone === "ok"
      ? "bg-emerald-500"
      : tone === "warn"
      ? "bg-amber-500"
      : tone === "bad"
      ? "bg-destructive"
      : tone === "accent"
      ? "bg-primary"
      : "bg-muted-foreground";

  return (
    <span className="relative inline-flex size-2">
      {tone === "bad" && (
        <span
          className={cn(
            "absolute inline-flex size-full animate-ping rounded-full opacity-60",
            c
          )}
        />
      )}
      <span className={cn("relative inline-flex size-2 rounded-full", c)} />
    </span>
  );
}

export function healthTone(h: string | null | undefined): Tone {
  return h === "ok" ? "ok" : h === "degraded" ? "warn" : h === "failing" ? "bad" : "muted";
}

export function Time({ at, title }: { at: string | null | undefined; title?: string }) {
  if (!at) return <span className="text-muted-foreground/60">—</span>;
  return (
    <time
      dateTime={String(at)}
      title={title ?? bj(at, true)}
      className="font-mono text-xs whitespace-nowrap text-muted-foreground"
      suppressHydrationWarning
    >
      {ago(at)}
    </time>
  );
}

export interface Column<T> {
  key: string;
  label: ReactNode;
  render: (row: T) => ReactNode;
  className?: string;
  align?: "right";
}

/**
 * Pixel-perfect Shadcn Table with subtle row hovers and clean borders.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  empty = "暂无数据",
  onRowClick,
  dense,
  minWidth = "0",
  tableClassName = "",
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (r: T) => string | number;
  empty?: ReactNode;
  onRowClick?: (r: T) => void;
  dense?: boolean;
  minWidth?: string;
  tableClassName?: string;
}) {
  if (!rows.length) return <Empty>{empty}</Empty>;

  return (
    <div className="w-full overflow-hidden rounded-lg border border-border bg-card">
      <div className="overflow-x-auto">
        <table
          className={cn("w-full caption-bottom text-sm", tableClassName)}
          style={minWidth && minWidth !== "0" ? { minWidth } : undefined}
        >
          <thead>
            <tr className="border-b border-border bg-muted/40 transition-colors">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={cn(
                    "h-10 px-4 text-left align-middle text-xs font-semibold uppercase tracking-wider text-muted-foreground",
                    c.align === "right" ? "text-right" : "",
                    c.className ?? ""
                  )}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&_tr:last-child]:border-0">
            {rows.map((r) => (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={cn(
                  "border-b border-border transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted",
                  onRowClick ? "cursor-pointer" : ""
                )}
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "px-4 align-middle text-foreground",
                      dense ? "py-2 text-xs" : "py-3 text-sm",
                      c.align === "right" ? "font-mono text-right" : "",
                      c.className ?? ""
                    )}
                  >
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[140px] items-center justify-center p-8 text-center text-sm text-muted-foreground border border-dashed border-border rounded-lg bg-card/50">
      {children}
    </div>
  );
}

export type ButtonTone = "primary" | "secondary" | "danger" | "ghost" | "outline";

const BTN_VARIANTS: Record<ButtonTone, string> = {
  primary: "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
  secondary: "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
  danger: "bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90",
  ghost: "hover:bg-accent hover:text-accent-foreground",
  outline: "border border-input bg-background shadow-xs hover:bg-accent hover:text-accent-foreground",
};

/**
 * Shadcn-aligned button component.
 */
export function Button({
  tone = "secondary",
  size = "md",
  busy,
  children,
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: ButtonTone;
  size?: "sm" | "md";
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
        size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm",
        BTN_VARIANTS[tone],
        className
      )}
    >
      {busy && <Loader2 className="size-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function ButtonLink({
  to,
  children,
  tone = "secondary",
  size = "md",
}: {
  to: string;
  children: ReactNode;
  tone?: ButtonTone;
  size?: "sm" | "md";
}) {
  return (
    <Link
      to={to}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-pointer",
        size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm",
        BTN_VARIANTS[tone]
      )}
    >
      {children}
    </Link>
  );
}

const INPUT_BASE =
  "flex w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm ring-offset-background shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 transition-colors";

export function Field({
  label,
  hint,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="block space-y-1.5">
      <span className="block text-xs font-semibold text-foreground uppercase tracking-wider">
        {label}
      </span>
      <span className="block [&>*]:w-full" id={id}>
        {children}
      </span>
      {hint && (
        <span className="block text-xs text-muted-foreground leading-normal">
          {hint}
        </span>
      )}
    </label>
  );
}

export function Input(props: React.ComponentProps<"input">) {
  return <input {...props} className={cn(INPUT_BASE, "h-9", props.className)} />;
}

export function Textarea(props: React.ComponentProps<"textarea">) {
  return (
    <textarea
      {...props}
      className={cn(
        INPUT_BASE,
        "min-h-[88px] resize-y leading-relaxed py-2",
        props.className
      )}
    />
  );
}

export function Select({ children, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      {...props}
      className={cn(
        INPUT_BASE,
        "h-9 appearance-none bg-[length:12px] bg-[right_12px_center] bg-no-repeat pr-8 cursor-pointer",
        props.className
      )}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'><path d='M3 4.5l3 3 3-3' fill='none' stroke='%2371717a' stroke-width='1.5'/></svg>\")",
      }}
    >
      {children}
    </select>
  );
}

/**
 * Link-based filter chips bound to one query parameter, styled as Shadcn Tabs.
 */
export function FilterChips({
  param,
  options,
}: {
  param: string;
  options: Array<{ value: string; label: ReactNode; count?: number }>;
}) {
  const [sp] = useSearchParams();
  const current = sp.get(param) ?? "";

  return (
    <div className="inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground">
      {options.map((o) => {
        const next = new URLSearchParams(sp);
        if (o.value) next.set(param, o.value);
        else next.delete(param);
        next.delete("page");
        const active = current === o.value;

        return (
          <Link
            key={o.value || "all"}
            to={`?${next}`}
            preventScrollReset
            className={cn(
              "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              active
                ? "bg-background text-foreground shadow-2xs font-semibold"
                : "hover:bg-background/50 hover:text-foreground"
            )}
          >
            <span>{o.label}</span>
            {o.count !== undefined && (
              <span
                className={cn(
                  "font-mono text-[11px]",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                {o.count}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

export function Pager({ page, hasMore }: { page: number; hasMore: boolean }) {
  const [sp] = useSearchParams();
  const to = (p: number) => {
    const next = new URLSearchParams(sp);
    if (p > 1) next.set("page", String(p));
    else next.delete("page");
    return `?${next}`;
  };

  if (page <= 1 && !hasMore) return null;

  return (
    <div className="mt-5 flex items-center justify-center gap-2 text-sm">
      {page > 1 && (
        <ButtonLink to={to(page - 1)} size="sm" tone="outline">
          上一页
        </ButtonLink>
      )}
      <span className="px-3 font-mono text-xs text-muted-foreground">
        第 {page} 页
      </span>
      {hasMore && (
        <ButtonLink to={to(page + 1)} size="sm" tone="outline">
          下一页
        </ButtonLink>
      )}
    </div>
  );
}

export function Json({
  value,
  collapsed = true,
  label = "原始数据",
}: {
  value: unknown;
  collapsed?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(!collapsed);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group rounded-md border border-border bg-muted/40"
    >
      <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
        {label}
      </summary>
      {open && (
        <pre className="max-h-[420px] overflow-auto p-3 font-mono text-xs leading-relaxed text-foreground border-t border-border bg-card">
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </details>
  );
}

/**
 * Pixel-perfect Shadcn Dialog with backdrop blur and sleek exit/enter animations.
 */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel = "确认",
  danger,
  requireReason = true,
  children,
  onClose,
  onSubmit,
  busy,
}: {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  children?: ReactNode;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<boolean | void> | boolean | void;
  busy?: boolean;
}) {
  const [reason, setReason] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setReason("");
    const t = setTimeout(() => ref.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            className="fixed inset-0 bg-background/80 backdrop-blur-xs transition-opacity"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.form
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="relative w-full max-w-lg rounded-xl border border-border bg-background p-6 shadow-xl sm:rounded-xl"
            onSubmit={async (e) => {
              e.preventDefault();
              if (requireReason && !reason.trim()) return;
              const closed = await onSubmit(reason.trim());
              if (closed !== false) onClose();
            }}
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
            >
              <X className="size-4" />
            </button>

            <div className="space-y-1.5 text-left pr-6">
              <h2 className="text-lg font-semibold leading-none tracking-tight text-foreground">
                {title}
              </h2>
              {description && (
                <div className="text-sm text-muted-foreground leading-relaxed">
                  {description}
                </div>
              )}
            </div>

            {children && <div className="mt-4">{children}</div>}

            <div className="mt-4">
              <Field label={requireReason ? "改动原因（写入审计记录）" : "备注信息（可选）"}>
                <Textarea
                  ref={ref}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={requireReason ? "请说明做此改动的业务原因..." : ""}
                  rows={2}
                />
              </Field>
            </div>

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end sm:gap-2">
              <Button tone="ghost" onClick={onClose} type="button">
                取消
              </Button>
              <Button
                type="submit"
                tone={danger ? "danger" : "primary"}
                busy={busy}
                disabled={requireReason && !reason.trim()}
              >
                {confirmLabel}
              </Button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}

export function KV({ items }: { items: Array<[ReactNode, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="font-medium text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words text-foreground">
            {v ?? <span className="text-muted-foreground/60">—</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
