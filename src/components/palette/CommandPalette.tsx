"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { Search } from "lucide-react";
import { ALL_NAV_ITEMS } from "@/components/shell/nav";
import { Kbd } from "@/components/ui/Kbd";

export interface PaletteAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  kbd?: string[];
  run: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: PaletteAction[];
}) {
  const router = useRouter();

  function navigate(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-[rgba(2,3,5,0.55)]" />
        <Dialog.Content
          aria-label="命令面板"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const input = document.querySelector<HTMLInputElement>("[cmdk-input]");
            input?.focus();
          }}
          className="fixed top-[18vh] left-1/2 z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 animate-panel-in rounded-card border border-hairline bg-surface-3 outline-none"
          style={{
            boxShadow: "var(--tl-shadow-overlay), inset 0 1px 0 var(--tl-overlay-highlight)",
          }}
        >
          <Command label="命令面板" className="flex flex-col">
            <div className="flex items-center gap-2.5 border-b border-hairline px-4">
              <Search size={15} strokeWidth={1.5} className="shrink-0 text-ink-tertiary" />
              <Command.Input
                autoFocus
                placeholder="搜索页面、任务与命令…"
                className="h-12 w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-tertiary"
              />
              <Kbd>Esc</Kbd>
            </div>

            <Command.List className="max-h-[min(384px,50vh)] overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="py-8 text-center text-[13px] text-ink-tertiary">
                没有匹配的结果
              </Command.Empty>

              <Command.Group heading="操作">
                {actions.map((action) => (
                  <PaletteRow
                    key={action.id}
                    label={action.label}
                    icon={action.icon}
                    kbd={action.kbd}
                    onSelect={() => {
                      onOpenChange(false);
                      action.run();
                    }}
                  />
                ))}
              </Command.Group>

              <Command.Group heading="页面">
                {ALL_NAV_ITEMS.map((item) => (
                  <PaletteRow
                    key={item.id}
                    label={item.label}
                    icon={<item.icon size={16} strokeWidth={1.5} />}
                    onSelect={() => navigate(item.href)}
                  />
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PaletteRow({
  label,
  icon,
  kbd,
  onSelect,
}: {
  label: string;
  icon: React.ReactNode;
  kbd?: string[];
  onSelect: () => void;
}) {
  return (
    <Command.Item
      value={label}
      onSelect={onSelect}
      className="flex h-10 items-center gap-2.5 rounded-btn px-2 text-[13px] text-ink-muted outline-none transition-colors duration-100 data-[selected=true]:bg-surface-4 data-[selected=true]:text-ink"
    >
      <span className="shrink-0 text-ink-tertiary [&>svg]:size-4">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {kbd && (
        <span className="flex items-center gap-0.5">
          {kbd.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
        </span>
      )}
    </Command.Item>
  );
}
