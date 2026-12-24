import { contact } from "./content";
import { resolveSiteUrl } from "./site-url";

/**
 * Tells the site owner by email that a lead is waiting. The message carries no
 * customer details, only a link to the admin page, so nothing personal reaches
 * the email provider. Without RESEND_API_KEY no email is sent.
 *
 * The lead is already stored when this runs, so a failure is logged and never
 * shown to the visitor.
 */
export async function notifyNewLead(): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        // Resend's shared sender delivers only to the address that owns the account.
        from: "ניסן סיני טכנולוגיות <onboarding@resend.dev>",
        to: [process.env.LEAD_NOTIFICATION_EMAIL?.trim() || contact.email],
        subject: "פנייה חדשה מהאתר",
        text: `התקבלה פנייה חדשה מהאתר.\nהפרטים באזור הניהול: ${new URL("/admin", resolveSiteUrl())}`,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    if (!response.ok) {
      console.error("Lead notification failed", response.status);
    }
  } catch {
    console.error("Lead notification failed", "unreachable");
  }
}
