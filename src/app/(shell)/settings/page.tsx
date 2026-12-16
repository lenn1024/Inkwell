import type { Metadata } from "next";
import { getDataStats } from "@/lib/settings";
import { SettingsBoard } from "@/components/settings/SettingsBoard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "设置" };

export default function SettingsPage() {
  const stats = getDataStats();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto w-full max-w-3xl px-4 py-6">
        <SettingsBoard stats={stats} />
      </div>
    </div>
  );
}
