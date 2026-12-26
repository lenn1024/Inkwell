import type { Metadata } from "next";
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
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
        <QuotesBoard quotes={quotes} focusNew={focusNew === "1"} />
      </div>
    </div>
  );
}
