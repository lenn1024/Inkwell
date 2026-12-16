import type { LucideIcon } from "lucide-react";

/** 模块空态 / 里程碑占位 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="flex size-10 items-center justify-center rounded-card border border-hairline bg-surface-2">
        <Icon size={18} strokeWidth={1.5} className="text-ink-tertiary" />
      </div>
      <h2 className="text-[15px] font-medium text-ink-muted">{title}</h2>
      {description && (
        <p className="max-w-[420px] text-[13px] leading-6 text-ink-tertiary">{description}</p>
      )}
      {action}
    </div>
  );
}
