import { receiptGeneratorLocations } from "@/lib/receipt-generator-locations";
const publicPages = new Set([
  "/receipt-generator",
  ...receiptGeneratorLocations.map(
    (location) => `/receipt-generator/${location.slug}`,
  ),
]);
export function safeAnalyticsPath(path: string) {
  return publicPages.has(path) ? path : null;
}
export function safeAcquisition(referrer: string, search: string) {
  let pageReferrer = "";
  try {
    const url = new URL(referrer);
    if (
      url.protocol === "https:" &&
      /^(www\.|m\.|l\.|lm\.|web\.)?(google\.(com|com\.ng|co\.uk)|facebook\.com)$/.test(
        url.hostname,
      )
    )
      pageReferrer = url.origin + "/";
  } catch {
    /* Direct visits have no referrer. */
  }
  const query = new URLSearchParams(search);
  const source = query.get("utm_source");
  const medium = query.get("utm_medium");
  const campaign = query.get("utm_campaign");
  const content = query.get("utm_content");
  const campaignAllowed =
    campaign === "receipt_launch" || campaign === "receipt_evergreen";
  return {
    pageReferrer,
    campaignSource:
      campaignAllowed &&
      (source === "facebook" ||
        source === "google" ||
        source === "bopa_newsletter")
        ? source
        : undefined,
    campaignMedium:
      campaignAllowed &&
      (medium === "social" || medium === "cpc" || medium === "email")
        ? medium
        : undefined,
    campaignName: campaignAllowed ? campaign : undefined,
    campaignContent:
      campaignAllowed &&
      (content === "sample_preview" || content === "receipt_demo")
        ? content
        : undefined,
  };
}
