/** (shell) 路由段的加载骨架：侧栏/顶栏即时渲染，仅内容区占位 */
export default function ShellLoading() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas" aria-busy="true" aria-label="加载中">
      <div className="mx-auto w-full max-w-3xl animate-pulse px-4 py-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="size-[18px] rounded-btn bg-surface-3" />
          <div className="h-4 w-24 rounded-chip bg-surface-3" />
        </div>
        <div className="flex flex-col gap-2.5">
          <div className="h-[13px] w-full rounded-chip bg-surface-2" />
          <div className="h-[13px] w-[92%] rounded-chip bg-surface-2" />
          <div className="h-[13px] w-[78%] rounded-chip bg-surface-2" />
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <div className="h-9 w-full rounded-btn bg-surface-2" />
          <div className="h-9 w-full rounded-btn bg-surface-2" />
          <div className="h-9 w-[96%] rounded-btn bg-surface-2" />
        </div>
      </div>
    </div>
  );
}
