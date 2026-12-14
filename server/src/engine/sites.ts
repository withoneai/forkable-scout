// A found company's own website.
//
// Search apps sometimes answer with a page about a company on another site: its LinkedIn page,
// its Crunchbase or Yelp listing. That site is never the company's website, and reading it would
// spend Firecrawl calls on the wrong pages. A LinkedIn company page is kept as the company's
// LinkedIn; the website comes from the result's own fields when they name one, else the result
// is skipped before any read.

export const domainOf = (url: string): string | null => {
  try { return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return null; }
};

/** Social networks and directories: pages about companies, never a company's own site. */
const DIRECTORY = /(^|\.)(linkedin\.com|lnkd\.in|facebook\.com|fb\.com|instagram\.com|twitter\.com|x\.com|threads\.net|tiktok\.com|youtube\.com|pinterest\.com|reddit\.com|crunchbase\.com|yelp\.com|angel\.co|wellfound\.com|glassdoor\.com|indeed\.com|zoominfo\.com|pitchbook\.com|tracxn\.com|cbinsights\.com|owler\.com|dnb\.com|g2\.com|capterra\.com|producthunt\.com|trustpilot\.com|bbb\.org|yellowpages\.com|tripadvisor\.com|clutch\.co|wikipedia\.org|linktr\.ee)$/i;
export const isDirectory = (domain: string) => DIRECTORY.test(domain);

/** The company's own LinkedIn page, from the links on its site (free: no extra call). */
export function linkedinFrom(links: string[]): string | null {
  for (const l of links) {
    const m = l.match(/^https?:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/(company|school|showcase)\/([^/?#]+)/i);
    if (m) return `https://www.linkedin.com/${m[3]!.toLowerCase()}/${decodeURIComponent(m[4]!)}`;
  }
  return null;
}

/**
 * The website to store for a search result, or null to skip it. `alternates` are other fields the
 * result carries that may name the site (a website or domain field); the first that is a real
 * site wins. A LinkedIn company url comes back as `linkedin` either way.
 */
export function siteFor(url: string, alternates: unknown[] = []): { domain: string; url: string; linkedin: string | null } | null {
  const domain = domainOf(url);
  if (!domain) return null;
  if (!isDirectory(domain)) return { domain, url: `https://${domain}`, linkedin: null };
  const linkedin = linkedinFrom([url.startsWith("http") ? url : `https://${url}`]);
  for (const a of alternates) {
    if (typeof a !== "string" || !a.trim() || /\s/.test(a.trim())) continue;
    const d = domainOf(a.trim());
    if (d && d.includes(".") && !isDirectory(d)) return { domain: d, url: `https://${d}`, linkedin };
  }
  return null;
}
