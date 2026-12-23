import type { Metadata } from "next";
import { Quote } from "lucide-react";
import { listQuotes } from "@/lib/quotes";
import { QuotesBoard } from "@/components/quotes/QuotesBoard";

export const metadata: Metadata = { title: "金词金句" };

export const dynamic = "force-dynamic";

export default async function QuotesPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const { new: focusNew } = await searchParams;
  const quotes = listQuotes();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <div className="mx-auto w-full max-w-4xl px-6 py-8 lg:px-10">
        <header className="mb-5">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold text-ink">
            <Quote size={22} strokeWidth={1.75} className="text-ink-tertiary" aria-hidden />
            金词金句
          </h1>
          <p className="mt-1 text-[13px] text-ink-subtle">
            把打动你的词与句收进这里 · 随手记，常常翻
          </p>
        </header>
        <QuotesBoard quotes={quotes} focusNew={focusNew === "1"} />
      </div>
    </div>
  );
}
