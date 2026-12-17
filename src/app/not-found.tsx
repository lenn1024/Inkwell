import Link from "next/link";

/** 根级 404：未匹配任何路由（渲染于根布局，无侧栏） */
export default function RootNotFound() {
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-canvas px-4 text-center">
      <p className="font-mono text-[13px] text-ink-tertiary">404</p>
      <p className="text-[15px] font-medium text-ink">页面不存在</p>
      <Link
        href="/journal"
        className="mt-1 flex h-8 items-center rounded-btn border border-hairline bg-surface-2 px-3 text-[13px] text-ink-subtle transition-colors duration-150 hover:border-hairline-strong hover:text-ink"
      >
        回到首页
      </Link>
    </div>
  );
}
