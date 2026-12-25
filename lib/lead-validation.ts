export const allowedServices = [
  "website",
  "crm",
  "erp",
  "automation",
  "custom",
  "other",
] as const;

type Service = (typeof allowedServices)[number];

export type ContactLead = {
  name: string;
  business_name: string | null;
  phone: string;
  email: string | null;
  service: Service | null;
  message: string;
  source: "nisan-sinai-tech-site";
};

export type LeadField =
  | "name"
  | "business_name"
  | "phone"
  | "email"
  | "service"
  | "message"
  | "consent";

type ValidationResult =
  | { success: true; lead: ContactLead }
  | { success: false; fields: LeadField[] };

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[0-9+(). -]{7,24}$/;
// A number copied from iPhone contacts or WhatsApp comes wrapped in invisible
// direction marks, and one copied from a document may have a long dash.
const invisibleMarks = /[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;
const dashes = /[\u05be\u2010-\u2015\u2212/]/g;
const allowedServiceSet = new Set<string>(allowedServices);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, unknown>;
}

function textField(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

function phoneField(record: Record<string, unknown>) {
  return textField(record, "phone")
    .replace(invisibleMarks, "")
    .replace(dashes, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function hasFilledHoneypot(input: unknown) {
  const record = asRecord(input);
  return record ? textField(record, "website").length > 0 : false;
}

/** The form and the API share these rules, so the browser never passes what the server refuses. */
export function parseContactLead(input: unknown): ValidationResult {
  const record = asRecord(input) ?? {};

  const name = textField(record, "name");
  const businessName = textField(record, "business_name");
  const phone = phoneField(record);
  const email = textField(record, "email").toLowerCase();
  const service = textField(record, "service");
  const message = textField(record, "message");
  const consent = textField(record, "consent");

  const valid: Record<LeadField, boolean> = {
    name: name.length >= 2 && name.length <= 80,
    business_name: businessName.length <= 100,
    phone: phonePattern.test(phone) && phone.replace(/\D/g, "").length >= 7,
    email: email.length === 0 || (email.length <= 160 && emailPattern.test(email)),
    service: service.length === 0 || allowedServiceSet.has(service),
    message: message.length >= 10 && message.length <= 1500,
    consent: consent === "accepted",
  };

  const fields = (Object.keys(valid) as LeadField[]).filter((field) => !valid[field]);
  if (fields.length > 0) {
    return { success: false, fields };
  }

  return {
    success: true,
    lead: {
      name,
      business_name: businessName || null,
      phone,
      email: email || null,
      service: (service || null) as Service | null,
      message,
      source: "nisan-sinai-tech-site",
    },
  };
}
