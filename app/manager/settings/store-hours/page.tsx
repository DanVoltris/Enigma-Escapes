import AddLocationForm from "@/components/manager/AddLocationForm";
import { requirePermission } from "@/lib/auth";
import StoreHoursEditor from "@/components/manager/StoreHoursEditor";
import { listAllLocations, locationHoursMap } from "@/lib/hours";
import LocationColors from "@/components/manager/LocationColors";
import { colorForLocation, getLocationColors } from "@/lib/location-colors";

export const dynamic = "force-dynamic";

export default async function StoreHoursPage() {
  await requirePermission("settings", "/manager/settings/store-hours");
  const [locations, hoursMap, saved] = await Promise.all([listAllLocations(), locationHoursMap(), getLocationColors()]);
  const colors = Object.fromEntries(locations.map((l) => [l, colorForLocation(l, saved, locations)]));

  return (
    <>
      <p className="mgr-page-sub">
        Opening hours per location. Experiences set to “Follow store hours” generate their start times from these.
      </p>

      <LocationColors locations={locations} initial={colors} />

      <AddLocationForm />

      {locations.length === 0 ? (
        <p className="mgr-empty">No locations yet — add your first above.</p>
      ) : (
        locations.map((loc) => (
          <StoreHoursEditor key={loc} location={loc} hours={hoursMap.get(loc)?.hours ?? {}} />
        ))
      )}
    </>
  );
}
