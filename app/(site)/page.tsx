import BrowsePage, { type ExperienceSummary } from "@/components/BrowsePage";
import { shownSlotsForDate } from "@/lib/availability";
import { listExperiences } from "@/lib/experiences";
import { addDaysISO, isValidISODate, todayISO } from "@/lib/format";
import { getSiteSettings } from "@/lib/site-settings";
import type { Slot } from "@/lib/types";

export const dynamic = "force-dynamic";

// Loads the day's sessions and the room list here, so the browse page arrives
// with them instead of fetching both after its JavaScript has loaded — which on
// a quiet venue meant a visible wait with "Loading availability…" on screen.
// The date is the one a deep link asks for (?date=), when it's bookable.
export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: asked } = await searchParams;
  const today = todayISO();
  const site = await getSiteSettings();
  const { windowDays } = site;
  const date =
    asked && isValidISODate(asked) && asked >= today && asked <= addDaysISO(today, windowDays) ? asked : today;

  // Either lookup failing leaves the browser to fetch it, as it always did.
  const [slots, experiences] = await Promise.all([
    shownSlotsForDate(date).catch((err): Slot[] | null => {
      console.error("server availability lookup failed:", err);
      return null;
    }),
    listExperiences({ activeOnly: true })
      .then((list): ExperienceSummary[] =>
        list.map((e) => ({
          id: e.id,
          name: e.name,
          location: e.location,
          tagline: e.tagline,
          priceCents: e.priceCents,
          badgeBg: e.badgeBg,
          badgeFg: e.badgeFg,
          icon: e.icon ?? null,
          availableFrom: e.availableFrom,
          availableTo: e.availableTo,
        }))
      )
      .catch((): ExperienceSummary[] | null => null),
  ]);

  return (
    <>
      {/* The venue's welcome, shown here rather than in the layout: above the
          checkout and the parties page it was repetition, not a welcome. */}
      {(site.introHeading || site.introText) && (
        <div className="site-intro">
          {site.introHeading && <h2>{site.introHeading}</h2>}
          {site.introText && <p>{site.introText}</p>}
        </div>
      )}
      <BrowsePage initialDate={date} initialSlots={slots} initialExperiences={experiences} />
    </>
  );
}
