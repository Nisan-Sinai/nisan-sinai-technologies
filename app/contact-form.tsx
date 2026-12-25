"use client";

import { FormEvent, ReactNode, useState } from "react";
import { flushSync } from "react-dom";
import type { SiteContent } from "@/lib/content";
import { trackPublicConversion, type AnalyticsConfig } from "@/lib/analytics-runtime";
import { contact } from "@/lib/content";
import { parseContactLead, type LeadField } from "@/lib/lead-validation";

type FormStatus = "idle" | "submitting" | "success" | "error" | "invalid" | "too-many";

/** A label with its control, and the reason the control was refused. */
function Field({ name, error, children }: { name: LeadField; error?: string; children: ReactNode }) {
  return (
    <div className="form-field">
      {children}
      {error && (
        <p className="field-error" id={`${name}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export default function ContactForm({
  copy,
  arrow,
  privacyHref,
  analytics,
}: {
  copy: SiteContent["form"];
  arrow: string;
  privacyHref: string;
  analytics: AnalyticsConfig;
}) {
  const [status, setStatus] = useState<FormStatus>("idle");
  const [invalidFields, setInvalidFields] = useState<LeadField[]>([]);

  function showInvalid(form: HTMLFormElement, fields: LeadField[]) {
    // The reasons are on the page before the cursor moves, so a screen reader
    // reads them with the field and nothing shifts while the page scrolls.
    flushSync(() => {
      setInvalidFields(fields);
      setStatus("invalid");
    });
    const first = form.elements.namedItem(fields[0]);
    if (first instanceof HTMLElement) {
      // On its own, Safari scrolls the field to a place under the fixed header,
      // and on a phone it gives up a gliding scroll halfway.
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: "center", behavior: "instant" });
    }
  }

  function handleChange(event: FormEvent<HTMLFormElement>) {
    const { name } = event.target as HTMLInputElement;
    setInvalidFields((fields) => fields.filter((field) => field !== name));
    if (status !== "idle") setStatus("idle");
  }

  const errorFor = (name: LeadField) =>
    invalidFields.includes(name) ? copy.fieldErrors[name] : undefined;
  // Firefox and Safari report an empty required field as invalid from the start
  // unless aria-invalid says otherwise, so "false" is written out.
  const errorProps = (name: LeadField) => ({
    "aria-invalid": invalidFields.includes(name),
    "aria-describedby": invalidFields.includes(name) ? `${name}-error` : undefined,
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = Object.fromEntries(data.entries());

    const checked = parseContactLead(payload);
    if (!checked.success) {
      showInvalid(form, checked.fields);
      return;
    }

    setInvalidFields([]);
    setStatus("submitting");

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.status === 429) {
        setStatus("too-many");
        return;
      }

      if (!response.ok) {
        throw new Error("Lead submission failed");
      }

      form.reset();
      setStatus("success");
    } catch {
      setStatus("error");
      return;
    }
    trackPublicConversion(analytics);
  }

  // Without script the browser sends the form by itself. "post" keeps the
  // visitor's details out of the page address and the server's log.
  return (
    <form
      className="contact-form"
      method="post"
      onSubmit={handleSubmit}
      onChange={handleChange}
      noValidate
      aria-busy={status === "submitting"}
    >
      <noscript>
        <p className="form-message form-message-error">
          {copy.noScript}
          <a href={`tel:${contact.phoneHref}`}>{contact.phoneDisplay}</a>
          {copy.errorAfter}
        </p>
      </noscript>

      <div className="form-row">
        <Field name="name" error={errorFor("name")}>
          <label>
            <span>{copy.name}</span>
            <input name="name" {...errorProps("name")} autoComplete="name" required minLength={2} maxLength={80} placeholder={copy.namePlaceholder} />
          </label>
        </Field>
        <Field name="business_name" error={errorFor("business_name")}>
          <label>
            <span>{copy.business}</span>
            <input name="business_name" {...errorProps("business_name")} autoComplete="organization" maxLength={100} placeholder={copy.businessPlaceholder} />
          </label>
        </Field>
      </div>

      <div className="form-row">
        <Field name="phone" error={errorFor("phone")}>
          <label>
            <span>{copy.phone}</span>
            <input name="phone" {...errorProps("phone")} type="tel" inputMode="tel" autoComplete="tel" required minLength={7} maxLength={24} placeholder={copy.phonePlaceholder} />
          </label>
        </Field>
        <Field name="email" error={errorFor("email")}>
          <label>
            <span>{copy.email}</span>
            <input name="email" {...errorProps("email")} type="email" dir="ltr" autoComplete="email" maxLength={160} placeholder={copy.emailPlaceholder} />
          </label>
        </Field>
      </div>

      <Field name="service" error={errorFor("service")}>
        <label>
          <span>{copy.service}</span>
          <select name="service" {...errorProps("service")} defaultValue="">
            <option value="" disabled>
              {copy.servicePlaceholder}
            </option>
            {copy.serviceOptions.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </Field>

      <Field name="message" error={errorFor("message")}>
        <label>
          <span>{copy.message}</span>
          <textarea name="message" {...errorProps("message")} required minLength={10} maxLength={1500} rows={4} placeholder={copy.messagePlaceholder} />
        </label>
      </Field>

      <label className="honeypot" aria-hidden="true">
        {copy.honeypot}
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>

      <Field name="consent" error={errorFor("consent")}>
        <label className="consent-field">
          <input name="consent" {...errorProps("consent")} type="checkbox" required value="accepted" />
          <span>
            {copy.consentBefore}
            <a href={privacyHref}>{copy.consentLink}</a>
            {copy.consentAfter}
          </span>
        </label>
      </Field>

      <button className="button button-primary submit-button" type="submit" disabled={status === "submitting"}>
        {status === "submitting" ? copy.submitting : copy.submit}
        <span aria-hidden="true">{arrow}</span>
      </button>

      <div className={`form-message form-message-${status}`} role="status" aria-live="polite">
        {status === "success" && copy.success}
        {status === "invalid" && copy.invalid}
        {(status === "error" || status === "too-many") && (
          <>
            {status === "error" ? copy.errorBefore : copy.tooManyBefore}
            <a href={`tel:${contact.phoneHref}`}>{contact.phoneDisplay}</a>
            {copy.errorAfter}
          </>
        )}
      </div>
    </form>
  );
}
