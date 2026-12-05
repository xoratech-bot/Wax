"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useConversationControls, useConversationMode, useConversationStatus } from "@elevenlabs/react";
import type { ApiSession } from "@/lib/api";
import type { Item } from "@/lib/items";
import { formatCallTime, orbScale } from "@/lib/call";
import { protectionList, protectionStatus } from "@/lib/voice";
import type { Lang } from "../i18n-copy";
import Wordmark from "../Wordmark";
import type { DashCopy } from "./copy";
import Orb from "./Orb";
import PhoneIcon from "./PhoneIcon";

type Props = {
  itemsRef: RefObject<Item[] | null>;
  lang: Lang;
  t: DashCopy;
  session: ApiSession;
  close: () => void;
};

/** The floating call card: an orb that follows the call, the status, the timer and a hang-up button. */
export default function CallCard({ itemsRef, lang, t, session, close }: Props) {
  const orbRef = useRef<HTMLDivElement>(null);
  const levelRef = useRef(0);
  const { startSession, endSession, getInputVolume, getOutputVolume } = useConversationControls();
  const { status } = useConversationStatus();
  const { isSpeaking } = useConversationMode();
  const [result, setResult] = useState<"error" | "mic" | "ended" | null>(null);
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const connected = status === "connected" && !result;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    function finish(outcome: "error" | "mic" | "ended") {
      if (signal.aborted) return;
      controller.abort();
      setResult(outcome);
      endSession();
    }

    async function connect() {
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (e) {
          // Only a refusal says "blocked": no microphone, one in use or an insecure page is "unavailable".
          const refused = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
          return finish(refused ? "mic" : "error");
        }
        stream.getTracks().forEach(track => track.stop());
        if (signal.aborted) return;
        const response = await fetch("/api/voice/session", {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
          signal,
        });
        if (!response.ok) return finish("error");
        const { token } = await response.json();
        if (signal.aborted) return;
        if (typeof token !== "string" || !token) return finish("error");
        // Read at connect time, not as a dependency: the list refreshes every few seconds.
        const items = itemsRef.current ?? [];
        startSession({
          conversationToken: token,
          overrides: {
            agent: {
              language: lang,
              firstMessage: items.length === 1
                ? t.voiceFirstMessage(protectionStatus(items[0], lang).product)
                : t.voiceFirstMessageMany,
            },
          },
          clientTools: {
            get_protection_status: async () => {
              const latest = itemsRef.current;
              return JSON.stringify(!signal.aborted && latest ? protectionList(latest, lang) : { error: "not_available" });
            },
          },
          onConnect: () => { if (!signal.aborted) setConnectedAt(performance.now()); },
          onDisconnect: details => finish(details.reason === "error" ? "error" : "ended"),
          onError: () => finish("error"),
        });
      } catch {
        finish("error");
      }
    }

    // Let the permission hint paint before the browser asks for microphone access.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(connect);
    });
    return () => {
      cancelAnimationFrame(frame);
      controller.abort();
      endSession();
    };
  }, [session.access_token, itemsRef, lang, t, startSession, endSession]);

  useEffect(() => {
    if (result !== "ended") return;
    const timeout = setTimeout(close, 1500);
    return () => clearTimeout(timeout);
  }, [result, close]);

  useEffect(() => {
    if (connectedAt === null || result) return;
    const timer = setInterval(() => setSeconds(Math.floor((performance.now() - connectedAt) / 1000)), 250);
    return () => clearInterval(timer);
  }, [connectedAt, result]);

  useEffect(() => {
    if (!connected) return;
    const orb = orbRef.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function animate() {
      const volume = isSpeaking ? getOutputVolume() : getInputVolume();
      levelRef.current = Number.isNaN(volume) ? 0 : Math.max(0, Math.min(1, volume));
      orb.style.transform = `scale(${orbScale(volume, isSpeaking)})`;
      frame = requestAnimationFrame(animate);
    }
    function update() {
      cancelAnimationFrame(frame);
      orb.style.removeProperty("transform");
      levelRef.current = 0;
      if (!motion.matches) animate();
    }
    update();
    motion.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      orb.style.removeProperty("transform");
      levelRef.current = 0;
      motion.removeEventListener("change", update);
    };
  }, [connected, isSpeaking, getInputVolume, getOutputVolume]);

  const state = result === "mic" || result === "error" ? "error" : result === "ended" ? "ended"
    : !connected ? "connecting" : isSpeaking ? "speaking" : "listening";
  const statusText = result === "mic" ? t.voiceMicBlocked : result === "error" ? t.voiceUnavailable : result === "ended" ? t.voiceEnded
    : !connected ? t.voiceConnecting : isSpeaking ? t.voiceSpeaking : t.voiceListening;

  return (
    <section className="voice-card" data-state={state} aria-label={t.voiceCardLabel}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}>
      <Wordmark />
      <div className="voice-stage">
        {/* The volume scales this wrapper. The shader orb draws over the CSS layers, its fallback. */}
        <div className="voice-orb-scale" ref={orbRef} aria-hidden="true">
          <div className="voice-orb">
            <span className="voice-orb-layer" />
            <span className="voice-orb-layer voice-orb-layer-2" />
            <Orb level={levelRef} />
          </div>
        </div>
        <button autoFocus type="button" className="voice-hangup" onClick={close}
          aria-label={result ? t.voiceClose : t.voiceEnd}>
          <PhoneIcon hangUp />
        </button>
      </div>
      <p role="status">{statusText}</p>
      {!connected && !result && <p className="voice-hint">{t.voiceMicHint}</p>}
      {connectedAt !== null && <time className="voice-time">{formatCallTime(seconds)}</time>}
    </section>
  );
}
