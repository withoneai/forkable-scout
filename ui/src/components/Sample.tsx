// The sample hunt (server/src/demo.ts): a slim bar that says it is a dated hunt on real companies, one quiet
// line on the screens whose empty parts are empty because it is the sample (SampleNote), and the prompt that
// shows when an action would run on your own apps (Find more, Find people, Send, Push).

import { useEffect, useState, type ReactNode } from "react";
import { IconFlask } from "@tabler/icons-react";
import { api, SAMPLE_SIGNIN_EVENT, type Me } from "../lib/api";
import { Modal } from "./Dialogs";
import { OneMark } from "../screens/Setup";

/** Leaves the sample, then signs in (or, with no Connect app yet, goes to the start screen). */
export async function continueWithOne(me: Me | null) {
  await api("/sample/leave", { method: "POST" }).catch(() => {});
  location.href = me?.connect.configured ? "/api/one/authorize" : "/start";
}

export function SampleBar({ me }: { me: Me | null }) {
  const [going, setGoing] = useState(false);
  return (
    <div className="sample-bar" role="note">
      <IconFlask size={15} style={{ color: "var(--amber)", flexShrink: 0 }} />
      <span className="ellipsis"><b>Sample hunt</b><span className="faint"> · real companies, researched {me?.sample?.researched ?? "earlier"}, read only.</span></span>
      <span className="spacer" />
      <button className="btn ink" disabled={going} onClick={() => { setGoing(true); void continueWithOne(me); }}><OneMark size={12} />Continue with One</button>
    </div>
  );
}

/**
 * One quiet line, once per screen, that says a part of the screen is empty because this is the sample,
 * so the cells themselves can stay a plain dash. `then` finishes the sentence after "Continue with One".
 */
export function SampleNote({ me, children, then, inline = false }: { me: Me | null; children: ReactNode; then: string; inline?: boolean }) {
  const [going, setGoing] = useState(false);
  if (!me?.sample?.active) return null;
  return (
    <div className={inline ? "sample-note inline" : "sample-note"} role="note">
      <IconFlask size={14} style={{ color: "var(--amber)", flexShrink: 0, marginTop: 2 }} />
      <span>{children} <button className="link-btn" disabled={going} onClick={() => { setGoing(true); void continueWithOne(me); }}>Continue with One</button> {then}</span>
    </div>
  );
}

/** Opens whenever the sample refuses an action (the server says `sample: true`). */
export function SampleSignIn({ me }: { me: Me | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    addEventListener(SAMPLE_SIGNIN_EVENT, show);
    return () => removeEventListener(SAMPLE_SIGNIN_EVENT, show);
  }, []);
  if (!open) return null;
  return (
    <Modal title="This is the sample hunt" icon={<IconFlask size={16} style={{ color: "var(--amber)" }} />} onClose={() => setOpen(false)} width={460}
      foot={<><span className="spacer" /><button className="btn md" onClick={() => setOpen(false)}>Keep looking</button>
        <button className="btn md ink" onClick={() => void continueWithOne(me)}><OneMark size={13} />Continue with One</button></>}>
      <div className="sample-prompt" style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 10, lineHeight: 1.55 }}>
        <span>It is a finished hunt on real companies, kept read only, so nothing here can run.</span>
        <span className="muted">Finding companies, finding people, sending and pushing to your CRM run on your own apps through One. Continue with One to run your own hunt.</span>
      </div>
    </Modal>
  );
}
