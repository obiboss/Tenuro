"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  DUE_SOON_DAYS,
  RENT_DUE_WINDOW_OPTIONS,
  getRentDueWindowDays,
  type RentDueWindowDays,
} from "@/lib/rent-status-labels";
import type { OverviewPropertyOption } from "@/server/services/rent-control-overview.service";

type OverviewPropertyFilterProps = {
  properties: OverviewPropertyOption[];
  selectedPropertyId: string | null;
  dueWindowDays: RentDueWindowDays;
  filterLabel: string;
};

const pillClassName =
  "inline-flex min-h-11 max-w-[11rem] items-center gap-1 rounded-full border border-border-soft bg-white px-4 text-sm font-bold text-text-strong sm:max-w-none";
const dueWindowPillClassName =
  "inline-flex min-h-11 items-center gap-1 rounded-full border border-border-soft bg-white px-3 text-sm font-bold text-text-strong";

export function OverviewPropertyFilter({
  properties,
  selectedPropertyId,
  dueWindowDays,
  filterLabel,
}: OverviewPropertyFilterProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function handlePropertyChange(propertyId: string) {
    const params = new URLSearchParams(searchParams.toString());

    if (!propertyId) {
      params.delete("property");
    } else {
      params.set("property", propertyId);
    }

    const query = params.toString();

    router.replace(query ? `/overview?${query}` : "/overview");
  }

  function handleDueWindowChange(days: RentDueWindowDays) {
    const params = new URLSearchParams(searchParams.toString());

    if (days === DUE_SOON_DAYS) {
      params.delete("dueDays");
    } else {
      params.set("dueDays", String(days));
    }

    const query = params.toString();

    router.replace(query ? `/overview?${query}` : "/overview");
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {properties.length > 1 ? (
        <label className={cn(pillClassName, "relative cursor-pointer truncate")}>
          <span className="sr-only">Filter by property</span>
          <select
            value={selectedPropertyId ?? ""}
            onChange={(event) => handlePropertyChange(event.target.value)}
            className="max-w-full cursor-pointer appearance-none truncate bg-transparent pr-4 font-bold text-text-strong focus:outline-none"
            aria-label="Filter by property"
          >
            <option value="">All properties</option>
            {properties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.name}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            size={17}
            strokeWidth={2.6}
            className="pointer-events-none absolute right-2 shrink-0 text-text-muted"
          />
        </label>
      ) : (
        <span className={cn(pillClassName, "truncate")}>
          <span className="truncate">{filterLabel}</span>
        </span>
      )}

      <label className={cn(dueWindowPillClassName, "relative cursor-pointer")}>
        <span className="sr-only">Show upcoming rent due dates</span>
        <select
          value={dueWindowDays}
          onChange={(event) =>
            handleDueWindowChange(getRentDueWindowDays(event.target.value))
          }
          className="cursor-pointer appearance-none bg-transparent pr-4 font-bold text-text-strong focus:outline-none"
          aria-label="Show upcoming rent due dates"
        >
          {RENT_DUE_WINDOW_OPTIONS.map((days) => (
            <option key={days} value={days}>
              {days} days
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          size={17}
          strokeWidth={2.6}
          className="pointer-events-none absolute right-2 shrink-0 text-text-muted"
        />
      </label>
    </div>
  );
}
