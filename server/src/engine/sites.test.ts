// A search result's own website: node --import tsx --test src/engine/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDirectory, siteFor } from "./sites.js";

describe("siteFor", () => {
  it("keeps a company's own site", () => {
    assert.deepEqual(siteFor("https://www.johnscoffee.com/about"), { domain: "johnscoffee.com", url: "https://johnscoffee.com", linkedin: null });
  });

  it("never takes a LinkedIn company page as the website", () => {
    assert.equal(siteFor("https://www.linkedin.com/company/johns-coffee-roastery/"), null, "skipped before any read when no site is known");
    assert.deepEqual(siteFor("https://uk.linkedin.com/company/johns-coffee-roastery", [undefined, "https://johnscoffee.com"]), {
      domain: "johnscoffee.com", url: "https://johnscoffee.com", linkedin: "https://www.linkedin.com/company/johns-coffee-roastery",
    });
  });

  it("skips directories and social pages, and alternates that are directories too", () => {
    for (const u of ["https://www.crunchbase.com/organization/acme", "https://www.yelp.com/biz/johns-coffee", "https://x.com/acme", "https://twitter.com/acme", "https://www.facebook.com/acme", "https://instagram.com/acme"])
      assert.equal(siteFor(u), null, u);
    assert.equal(siteFor("https://www.linkedin.com/company/acme", ["https://www.facebook.com/acme", "not a url at all"]), null);
  });

  it("does not mistake look-alike domains for directories", () => {
    assert.equal(isDirectory("box.com"), false);
    assert.equal(isDirectory("linkedin.com.example.org"), false);
    assert.equal(isDirectory("uk.linkedin.com"), true);
    assert.equal(siteFor("https://box.com")?.domain, "box.com");
  });
});
