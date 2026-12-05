"use client";

import { ExternalLink, Send } from "lucide-react";
import { useState } from "react";
import { sendMessageReplyAction } from "@/lib/actions/inbox";
import type { ActionState } from "@/lib/actions/types";
import { FORM_LIMITS } from "@/lib/form-options";
import { cn } from "@/lib/utils";
import { fieldClass } from "./admin-ui";
import { ActionFeedback, SubmitButton, buttonStyles, useAdminAction } from "./controls";

/**
 * Reply composer on a contact-form message. The email is sent by the server
 * from the site's own address, whoever on the team writes it. Each draft gets
 * a random key, so a double click or a retry after a network error never sends
 * the same reply twice.
 */
export function MessageReplyForm({
  messageId,
  to,
  fromAddress,
  initialText,
  mailtoHref,
}: {
  messageId: string;
  to: string;
  fromAddress: string;
  initialText: string;
  mailtoHref: string;
}) {
  const { state, submitWith, pending, errors } = useAdminAction(sendMessageReplyAction.bind(null, messageId));
  const [draft, setDraft] = useState(initialText);
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [handled, setHandled] = useState<ActionState>(state);

  // After a reply is sent: start a fresh draft with a new key.
  if (state !== handled) {
    setHandled(state);
    if (state.ok) {
      setDraft(initialText);
      setRequestKey(null);
    }
  }

  const onSubmit = submitWith((formData) => {
    const key = requestKey ?? crypto.randomUUID();
    if (!requestKey) setRequestKey(key);
    formData.set("requestKey", key);
  });

  return (
    <form onSubmit={onSubmit} className="space-y-3 p-5">
      <dl className="grid gap-1 text-sm sm:grid-cols-[4rem_1fr]">
        <dt className="text-muted-foreground">To</dt>
        <dd className="break-all font-medium text-foreground">{to}</dd>
        <dt className="text-muted-foreground">From</dt>
        <dd className="break-all font-medium text-foreground">{fromAddress}</dd>
      </dl>
      <label htmlFor="reply-body" className="sr-only">
        Your reply
      </label>
      <textarea
        id="reply-body"
        name="body"
        rows={10}
        value={draft}
        maxLength={FORM_LIMITS.reply}
        onChange={(e) => {
          setDraft(e.target.value);
          setRequestKey(null);
        }}
        aria-invalid={errors.body ? true : undefined}
        className={cn(fieldClass, "py-3 leading-relaxed")}
      />
      <p className="text-xs text-muted-foreground">
        Their original message is quoted under your reply. When they answer, it arrives in the {fromAddress} inbox.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pending={pending}>
          {!pending && <Send className="h-4 w-4" aria-hidden="true" />} Send reply
        </SubmitButton>
        <a href={mailtoHref} className={buttonStyles.outline} title="Opens the email app on this computer. It sends from whichever account is signed in there.">
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open in my email app
        </a>
      </div>
      <ActionFeedback state={state} />
    </form>
  );
}
