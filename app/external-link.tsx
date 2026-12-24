/**
 * A link that leaves the site says so before it is followed. Sighted users
 * have the arrow; the hint carries the same information to a screen reader, so
 * nobody lands in a new tab without warning (WCAG 3.2.5).
 */
export default function ExternalLink({
  href,
  hint,
  className,
  ariaLabel,
  children,
}: {
  href: string;
  hint: string;
  className?: string;
  /**
   * Accessible name when the visible label alone is not descriptive enough.
   * Callers include the new-tab hint in it, because an aria-label replaces
   * the link's contents — including the visually hidden hint below — as the
   * accessible name.
   */
  ariaLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
    >
      {children}
      <span className="visually-hidden"> {hint}</span>
    </a>
  );
}
