import Brand from "./brand";
import { businessProfiles, founderProfile } from "@/lib/business";
import ExternalLink from "./external-link";
import { contact, getContent } from "@/lib/content";
import { localePath, type Locale } from "@/lib/i18n";

/**
 * Decorative brand marks for the social links. The accessible name comes
 * from the link's aria-label, so the icons stay hidden from assistive tech.
 */
function SocialIcon({ name }: { name: (typeof businessProfiles)[number]["name"] }) {
  const shared = {
    className: "social-icon",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    focusable: false,
  } as const;

  if (name === "Instagram") {
    return (
      <svg {...shared}>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (name === "Threads") {
    return (
      <svg {...shared}>
        <circle cx="12" cy="12" r="4" />
        <path d="M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.6 7.1" />
      </svg>
    );
  }

  return (
    <svg {...shared} fill="currentColor" stroke="none">
      <path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5V11H8.5v3H11v7h2.5Z" />
    </svg>
  );
}

/**
 * Shared by the home page and the policy pages: the accessibility statement
 * has to be reachable from every page, not only from the one that links to it.
 */
export default function SiteFooter({ locale }: { locale: Locale }) {
  const t = getContent(locale);

  return (
    <footer className="site-footer">
      <a
        className="brand footer-brand"
        href={localePath(locale, "/")}
        title={t.brand.topAria}
      >
        <Brand locale={locale} />
      </a>
      <p>{t.footer.tagline}</p>
      <nav aria-label={t.footer.navAria}>
        <a href={`mailto:${contact.email}`}>{t.footer.email}</a>
        <a href={`tel:${contact.phoneHref}`}>{t.footer.phone}</a>
        <ExternalLink href={contact.whatsappHref} hint={t.newTabHint}>
          {t.contact.whatsappLabel}
        </ExternalLink>
        <ExternalLink href={founderProfile} hint={t.newTabHint}>
          <span lang="en">LinkedIn</span>
        </ExternalLink>
        {businessProfiles.map((profile) => (
          <ExternalLink
            key={profile.name}
            className="footer-social-link"
            href={profile.url}
            hint={t.newTabHint}
            ariaLabel={`${t.footer.socialAria[profile.name.toLowerCase() as keyof typeof t.footer.socialAria]} ${t.newTabHint}`}
          >
            <SocialIcon name={profile.name} />
            <span lang="en">{profile.name}</span>
          </ExternalLink>
        ))}
        <a href={localePath(locale, "/privacy")}>{t.footer.privacy}</a>
        <a href={localePath(locale, "/accessibility")}>{t.footer.accessibility}</a>
        <a className="admin-entry-link" href="/admin">
          {t.footer.admin}
        </a>
      </nav>
      <small>{t.footer.rights}</small>
    </footer>
  );
}
