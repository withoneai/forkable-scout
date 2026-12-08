import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api, type Me } from "./lib/api";
import { StoreProvider } from "./lib/store";
import { Shell } from "./components/Shell";
import { Spinner } from "./components/bits";
import { Landing } from "./landing/Landing";
import { Start } from "./screens/Start";
import { Setup } from "./screens/Setup";
import { Companies } from "./screens/Companies";
import { People } from "./screens/People";
import { Review } from "./screens/Review";
import { NewHunt } from "./screens/NewHunt";
import { Activity, Sources } from "./screens/Sources";
import { Agents } from "./screens/Agents";

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const loc = useLocation();
  useEffect(() => { api<Me>("/me").then(setMe).catch(() => setMe({ signedIn: false, user: null, connect: { configured: false }, claude: false })); }, [loc.pathname]);
  if (!me) return <div className="empty" style={{ height: "100vh" }}><Spinner size={18} /></div>;
  return (
    <Routes>
      {/* Hosted Scout runs on the person's own computer: no landing page, no setup, just Continue with One. */}
      <Route path="/" element={me.mode === "hosted" ? <Navigate to="/app" replace /> : <Landing />} />
      <Route path="/start" element={me.signedIn ? <Navigate to="/app" replace /> : <Start me={me} />} />
      <Route path="/setup/connect" element={me.mode === "hosted" ? <Navigate to="/start" replace /> : <Setup />} />
      <Route path="/app/*" element={me.signedIn ? <StoreProvider me={me}><AppRoutes /></StoreProvider> : <Navigate to="/start" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Navigate to="companies" replace />} />
        <Route path="companies" element={<Companies />} />
        <Route path="people" element={<People />} />
        <Route path="review" element={<Review />} />
        <Route path="hunts/new" element={<NewHunt />} />
        <Route path="sources" element={<Sources />} />
        <Route path="activity" element={<Activity />} />
        <Route path="agents" element={<Agents />} />
        <Route path="*" element={<Navigate to="companies" replace />} />
      </Route>
    </Routes>
  );
}
