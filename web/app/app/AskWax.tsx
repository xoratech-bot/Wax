"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { ConversationProvider } from "@elevenlabs/react";
import { getApiSession, onApiSessionChange, type ApiSession } from "@/lib/api";
import CallCard from "./CallCard";
import PhoneIcon from "./PhoneIcon";
import Purchases from "./Purchases";

type Props = ComponentProps<typeof Purchases> & {
  session: ApiSession;
};

/** The purchases plus one floating button that calls the voice agent about all of them. */
export default function AskWax({ session, ...props }: Props) {
  const { items, lang, t } = props;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  const close = useCallback(() => setOpen(false), []);

  // Hang-up, Esc, a language switch and sign-out all end the call; unmounting does too.
  useEffect(() => close, [lang, close]);

  useEffect(() => {
    return onApiSessionChange(() => {
      if (getApiSession()?.user.id !== session.user.id) close();
    });
  }, [session.user.id, close]);

  // Focus goes back to the button once the card collapses.
  useEffect(() => {
    if (wasOpen.current && !open) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <>
      <Purchases {...props} />
      {items && items.length > 0 && (
        <button ref={buttonRef} type="button" className="voice-fab" hidden={open}
          aria-label={t.voiceCallLabel} onClick={() => setOpen(true)}>
          <PhoneIcon />
        </button>
      )}
      {/* Tied to `open` only, so a refresh of the list never ends the call. */}
      {open && (
        <ConversationProvider>
          <CallCard itemsRef={itemsRef} lang={lang} t={t} session={session} close={close} />
        </ConversationProvider>
      )}
    </>
  );
}
