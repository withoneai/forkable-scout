import { defineConnectApp } from "@withone/connect/config";

// Scout's Connect app as code. "Create my Connect app" on the setup screen
// runs `one connect create` on this file: you approve the app in the browser
// and the CLI writes its ids to .env.
//
// Scout asks for a named list of apps. Finding and checking leads is read only;
// Gmail, HubSpot and Attio may write, but only when you press Send or Push. Change this list (or set ask: "everything") and run the setup again:
// the engine picks whichever connected app can do each step.
export default defineConnectApp({
  name: "Scout",
  reason: "Scout finds companies that fit your rules, the people who own the problem and emails you can trust. It sends an email or pushes leads to your CRM only when you press the button.",
  homepageUrl: "http://localhost:5690",
  redirectUris: ["http://localhost:52390/api/one/callback", "https://scout-edge.scout-edge.workers.dev/callback"],
  branding: { panelColor: "#0B0C0A", buttonColor: "#447D5D" },
  ask: {
    exa: { access: "read-only" },
    firecrawl: { access: "read-only" },
    apollo: { access: "read-only" },
    hunter: { access: "read-only" },
    "zero-bounce": { access: "read-only" },
    // Writes, each only on your click: send an email you wrote (Send), and push leads (Push).
    gmail: { access: "read-write" },
    hubspot: { access: "read-write" },
    attio: { access: "read-write" },
  },
});
