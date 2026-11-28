"use client";

import { MessageCircle, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonStyles } from "./controls";

/**
 * Loads the real widget (/widget.js) on this admin page so the owner can
 * chat with an assistant exactly as visitors will. Test chats are saved
 * like any other conversation.
 */
export function TestChat({ publicId }: { publicId: string }) {
  const [round, setRound] = useState(0);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!on) return;
    const script = document.createElement("script");
    script.src = "/widget.js";
    script.async = true;
    script.dataset.assistant = publicId;
    script.dataset.open = "true";
    document.body.appendChild(script);
    return () => {
      script.remove();
      document.querySelector(`[data-waa-chat="${publicId}"]`)?.remove();
    };
  }, [on, round, publicId]);

  const restart = () => {
    try {
      localStorage.removeItem(`waa-chat:${publicId}`);
      sessionStorage.removeItem(`waa-chat:${publicId}:open`);
    } catch {
      // Storage blocked: the widget simply starts without history.
    }
    setOn(true);
    setRound((r) => r + 1);
  };

  return (
    <div className="flex flex-wrap gap-2">
      {on ? (
        <button type="button" onClick={() => setOn(false)} className={buttonStyles.outline}>
          <X className="h-4 w-4" aria-hidden="true" /> Close test chat
        </button>
      ) : (
        <button type="button" onClick={() => setOn(true)} className={buttonStyles.primary}>
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open test chat
        </button>
      )}
      <button type="button" onClick={restart} className={buttonStyles.outline}>
        <RotateCcw className="h-4 w-4" aria-hidden="true" /> Start a new conversation
      </button>
    </div>
  );
}
