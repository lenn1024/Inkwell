import type { Metadata } from "next";
import { getJournalDates } from "@/lib/indexer";
import { JournalCalendar } from "@/components/journal/JournalCalendar";

export const metadata: Metadata = { title: "日记" };

export default function JournalPage() {
  const journalDates = getJournalDates();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas px-6 py-8">
      <JournalCalendar journalDates={journalDates} />
    </div>
  );
}
