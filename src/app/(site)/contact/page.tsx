import { Check, Clock, Mail, Megaphone, PenLine, Rocket, Workflow } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ServerForm } from "@/components/shared/server-form";
import { PageHero } from "@/components/shared/page-hero";
import { Reveal } from "@/components/shared/reveal";
import { SocialIcon } from "@/components/shared/social-icons";
import { siteConfig, socialLinks } from "@/data/site";
import { submitContactMessage } from "@/lib/actions/public-forms";
import { CONTACT_TOPICS, FORM_LIMITS } from "@/lib/form-options";
import { createMetadata } from "@/lib/seo";

export const metadata: Metadata = createMetadata({
  title: "Contact WebAIAutomation | Support, Guest Posts & Partnerships",
  absoluteTitle: true,
  description: "Contact WebAIAutomation about AI tools, editorial contributions, sponsored articles, advertising, automation services or website corrections.",
  path: "/contact",
});

const RESPONSE_TIME = "We aim to reply within a few business days";

const topics = [
  "General questions about our website, articles or tools.",
  "Guest post pitches and editorial contribution ideas.",
  "Sponsored articles, advertising and brand partnerships.",
  "AI tool submissions and product updates.",
  "Automation services or business workflow enquiries.",
  "Corrections, privacy requests and website feedback.",
];

const routing = [
  { enquiry: "General question", subject: "General: [topic]", include: "Your question and any relevant page URL" },
  { enquiry: "Guest post pitch", subject: "Guest post pitch: [topic]", include: "Proposed headline, outline, author bio and previous work" },
  { enquiry: "Sponsored content", subject: "Advertise: [brand]", include: "Brand, campaign goal, preferred format and budget" },
  { enquiry: "Tool submission", subject: "Tool submission: [tool name]", include: "Tool website, category, pricing and short description" },
  { enquiry: "Automation services", subject: "Services: [project]", include: "What you want to automate, current tools and timeline" },
  { enquiry: "Correction", subject: "Correction: [page URL]", include: "What is inaccurate and a reliable source" },
  { enquiry: "Privacy request", subject: "Privacy request", include: "The type of request and the relevant account/contact details" },
];

const shortcuts = [
  { icon: Workflow, title: "Hire us for automation", text: "Request a quote for a project.", href: "/services#quote" },
  { icon: Rocket, title: "Submit an AI tool", text: "Suggest a product for the directory.", href: "/submit-tool" },
  { icon: PenLine, title: "Write for us", text: "Pitch a guide or article.", href: "/write-for-us" },
  { icon: Megaphone, title: "Advertise", text: "Partnership and sponsorship options.", href: "/advertise#sponsor-inquiry" },
];

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="We'd love to hear from you"
        description={`Have a question, a useful tool to recommend or an idea for working together? Contact the ${siteConfig.name} team at ${siteConfig.email}. Please include enough detail for us to understand your request.`}
        breadcrumbs={[{ name: "Contact Us", href: "/contact" }]}
      />
      <div className="container-site grid gap-10 py-14 lg:grid-cols-[1fr_22rem]">
        <Reveal className="rounded-[1.5rem] border border-border bg-surface p-6 shadow-soft sm:p-8">
          <h2 className="text-xl font-semibold text-foreground">Send a message</h2>
          <p className="mt-1 text-sm text-muted-foreground">Fields marked * are required.</p>
          <div className="mt-6">
            <ServerForm
              action={submitContactMessage}
              submitLabel="Send message"
              successTitle="Thanks — your message has been received"
              successNote={`We read every message. ${RESPONSE_TIME}.`}
              footer={
                <>
                  By contacting us you agree to our{" "}
                  <Link href="/privacy-policy" className="text-primary hover:underline">
                    privacy policy
                  </Link>
                  .
                </>
              }
              fields={[
                { name: "name", label: "Your name", required: true, autoComplete: "name", half: true, placeholder: "Jane Doe", maxLength: FORM_LIMITS.name },
                { name: "email", label: "Email", type: "email", required: true, autoComplete: "email", half: true, placeholder: "jane@company.com", maxLength: FORM_LIMITS.email },
                { name: "topic", label: "Topic", type: "select", required: true, options: CONTACT_TOPICS },
                { name: "message", label: "Message", type: "textarea", required: true, minLength: FORM_LIMITS.messageMin, maxLength: FORM_LIMITS.message, placeholder: "How can we help?" },
              ]}
            />
          </div>
        </Reveal>

        <aside className="space-y-5">
          <Reveal delay={0.05} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
            <h2 className="font-semibold text-foreground">Contact information</h2>
            <ul className="mt-4 space-y-4 text-sm">
              <li className="flex gap-3">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  <span className="block text-muted-foreground">Email</span>
                  <a href={`mailto:${siteConfig.email}`} className="font-medium text-foreground hover:text-primary">
                    {siteConfig.email}
                  </a>
                </span>
              </li>
              <li className="flex gap-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  <span className="block text-muted-foreground">Response time</span>
                  <span className="font-medium text-foreground">{RESPONSE_TIME}</span>
                </span>
              </li>
            </ul>
            <div className="mt-6 flex gap-2">
              {socialLinks.map((s) => (
                <a
                  key={s.platform}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.label}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border text-muted-foreground transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary"
                >
                  <SocialIcon platform={s.platform} />
                </a>
              ))}
            </div>
          </Reveal>
          {shortcuts.map((s, i) => (
            <Reveal key={s.href} delay={0.1 + i * 0.05}>
              <Link href={s.href} className="group flex gap-4 rounded-[var(--radius-card)] border border-border bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <s.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-medium text-foreground group-hover:text-primary">{s.title}</span>
                  <span className="text-sm text-muted-foreground">{s.text}</span>
                </span>
              </Link>
            </Reveal>
          ))}
        </aside>
      </div>

      <section className="container-site grid gap-10 pb-20 lg:grid-cols-[1fr_22rem]" aria-labelledby="routing-heading">
        <Reveal className="min-w-0 rounded-[1.5rem] border border-border bg-surface p-6 shadow-soft sm:p-8">
          <h2 id="routing-heading" className="text-xl font-semibold text-foreground">
            Help us route your message
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick the closest topic in the form above. If you email us instead, these subject lines help your message reach the right person.
          </p>
          <div className="content-table mt-6 overflow-x-auto rounded-2xl border border-border">
            <table>
              <caption className="sr-only">Suggested email subjects and what to include for each type of enquiry</caption>
              <thead>
                <tr>
                  <th scope="col">Enquiry</th>
                  <th scope="col">Suggested subject</th>
                  <th scope="col">Include</th>
                </tr>
              </thead>
              <tbody>
                {routing.map((row) => (
                  <tr key={row.enquiry}>
                    <th scope="row">{row.enquiry}</th>
                    <td>
                      <code className="whitespace-nowrap rounded-md bg-surface-muted px-1.5 py-0.5 text-[0.8125rem]">{row.subject}</code>
                    </td>
                    <td className="text-muted-foreground">{row.include}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>

        <div className="space-y-5">
          <Reveal delay={0.05} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
            <h2 className="font-semibold text-foreground">What can you contact us about?</h2>
            <ul className="mt-4 space-y-3 text-sm text-muted-foreground">
              {topics.map((topic) => (
                <li key={topic} className="flex gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{topic}</span>
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={0.1} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
            <h2 className="font-semibold text-foreground">Response times</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {RESPONSE_TIME}. More complex advertising or automation enquiries may need extra time for review and scoping.
            </p>
          </Reveal>
          <Reveal delay={0.15} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
            <h2 className="font-semibold text-foreground">A note about unsolicited messages</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              We may not respond to bulk promotional messages, link-exchange requests or pitches that don&apos;t match our publishing guidelines.
              Please review{" "}
              <Link href="/write-for-us" className="text-primary hover:underline">
                Write for Us
              </Link>{" "}
              or{" "}
              <Link href="/advertise" className="text-primary hover:underline">
                Advertise
              </Link>{" "}
              before sending a proposal.
            </p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
