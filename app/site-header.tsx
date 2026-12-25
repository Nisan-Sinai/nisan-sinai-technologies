import Brand from "./brand";
import LanguageSwitch from "./language-switch";
import MobileMenu, { type MenuItem } from "./mobile-menu";
import NavLink from "./nav-link";
import { getPosts } from "@/lib/blog";
import { getContent } from "@/lib/content";
import { forwardArrow, localePath, type Locale } from "@/lib/i18n";

/**
 * The logo and the menu at the top of the home page, the blog and the service
 * pages. The home page gives no path, and its links stay inside the page. On the
 * other pages the same links lead to the sections of the home page.
 */
export default function SiteHeader({ locale, path }: { locale: Locale; path?: string }) {
  const t = getContent(locale);
  const home = path ? localePath(locale, "/") : "";
  const onBlogIndex = path === "/blog";
  const inBlog = path?.startsWith("/blog/");
  const inServices = path?.startsWith("/services/");

  // One list, rendered twice: the wide nav and the menu behind the button must
  // not be able to drift apart. The testimonials entry appears only once there
  // is a testimonials section for it to point at.
  const navItems: MenuItem[] = [
    { href: `${home}#services`, label: t.nav.services, current: inServices ? "true" : undefined },
    { href: `${home}#projects`, label: t.nav.projects },
    ...(t.testimonials.items.length > 0
      ? [{ href: `${home}#testimonials`, label: t.nav.testimonials }]
      : []),
    { href: `${home}#process`, label: t.nav.process },
    { href: `${home}#pricing`, label: t.nav.pricing },
    { href: `${home}#faq`, label: t.nav.faq },
    ...(getPosts(locale).length > 0
      ? [{
          href: !path ? "#blog" : onBlogIndex ? "#blog-content" : localePath(locale, "/blog"),
          label: t.nav.blog,
          current: onBlogIndex ? "page" as const : inBlog ? "true" as const : undefined,
        }]
      : []),
    { href: `${home}#about`, label: t.nav.about },
  ];

  return (
    <header className="site-header">
      <NavLink className="brand" href={home || "#top"} title={t.brand.homeAria}>
        <Brand locale={locale} />
      </NavLink>

      <nav className="desktop-nav" aria-label={t.nav.aria}>
        {navItems.map((item) => (
          <NavLink aria-current={item.current} href={item.href} key={item.href}>
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="header-actions">
        <LanguageSwitch locale={locale} path={path} />
        <NavLink className="header-cta" href={`${home}#contact`}>
          {t.nav.cta} <span aria-hidden="true">{forwardArrow(locale)}</span>
        </NavLink>
        <MobileMenu
          ariaLabel={t.nav.menuAria}
          items={navItems}
          label={t.nav.menu}
          navAria={t.nav.aria}
        />
      </div>
    </header>
  );
}
