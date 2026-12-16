import { cn } from "@/lib/utils";

/** 键位提示 chip（基础样式在 globals.css .kbd） */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return <kbd className={cn("kbd", className)}>{children}</kbd>;
}
