export function parseAdminFreeToolsFilters(params: {
  start?: string;
  end?: string;
  view?: string;
}) {
  const isDate = (value?: string) =>
    Boolean(
      value &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    );
  const validRange =
    isDate(params.start) &&
    isDate(params.end) &&
    params.start! <= params.end! &&
    Date.parse(params.end!) - Date.parse(params.start!) <= 365 * 86400000 &&
    Date.parse(`${params.start}T00:00:00+01:00`) < Date.now();
  return {
    start: validRange ? params.start : undefined,
    end: validRange ? params.end : undefined,
    view:
      params.view === "recent" || params.view === "exhausted"
        ? params.view
        : "top",
  };
}
