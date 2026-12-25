'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import {
  chooseConsent, privacySignal, readConsent, stopAnalytics, subscribeConsent,
  trackPublicPage, type AnalyticsConfig, type Consent,
} from '@/lib/analytics-runtime';

const serverConsent = (): Consent => 'loading';

/**
 * The strip covers the end of the window. While it is open, the browser stops
 * whatever it brings into view above the strip, and the end of the page can be
 * scrolled above it as well.
 */
function makeRoom(strip: HTMLElement) {
  const root = document.documentElement;
  const observer = new ResizeObserver(() => {
    const room = strip.offsetHeight + parseFloat(getComputedStyle(strip).bottom);
    root.style.setProperty('--consent-room', `${Math.ceil(room)}px`);
  });
  observer.observe(strip);

  // Safari leaves a link that is already on the screen in its place, even under the strip.
  const onFocus = ({ target }: FocusEvent) => {
    if (!(target instanceof Element) || strip.contains(target)) return;
    const box = target.getBoundingClientRect();
    const cover = strip.getBoundingClientRect();
    const hidden = box.top >= cover.top && box.bottom <= cover.bottom
      && box.left >= cover.left && box.right <= cover.right;
    if (hidden) target.scrollIntoView({ block: 'nearest' });
  };
  document.addEventListener('focusin', onFocus);

  return () => {
    observer.disconnect();
    document.removeEventListener('focusin', onFocus);
    root.style.removeProperty('--consent-room');
  };
}

export function AnalyticsConsent({ config, locale }: { config: AnalyticsConfig; locale: 'he' | 'en' }) {
  const pathname = usePathname();
  const consent = useSyncExternalStore(subscribeConsent, readConsent, serverConsent);
  const [editing, setEditing] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const publicPage = pathname !== null && config.paths.includes(pathname);
  const he = locale === 'he';

  useEffect(() => {
    if (pathname) trackPublicPage(config, pathname);
    return stopAnalytics;
  }, [config, pathname, consent]);

  if (!publicPage || consent === 'loading') return null;
  const select = (choice: 'granted' | 'denied') => {
    const saved = chooseConsent(choice);
    setStorageError(!saved);
    if (saved) setEditing(false);
  };
  const open = consent === 'unset' || editing;

  return (
    <aside className="analytics-privacy" aria-label={he ? 'העדפות עוגיות' : 'Cookie preferences'}>
      {open ? (
        <section ref={makeRoom} className="analytics-consent" aria-labelledby="analytics-consent-title">
          <h2 id="analytics-consent-title">{he ? 'העדפות עוגיות 🍪' : 'Cookie preferences 🍪'}</h2>
          <p>{he
            ? 'רק בהסכמתך נמדוד את השימוש באתר בעוגיות של Google Analytics. אפשר לסרב ולגלוש כרגיל.'
            : 'We use Google Analytics cookies to measure website usage only if you agree. You can decline and browse as usual.'}{' '}
            <a href={he ? '/privacy' : '/en/privacy'}>{he ? 'מדיניות פרטיות' : 'Privacy policy'}</a></p>
          <div className="analytics-consent-actions">
            <button type="button" onClick={() => select('denied')}>{he ? 'ללא עוגיות מדידה' : 'Decline analytics cookies'}</button>
            <button type="button" onClick={() => select('granted')}>{he ? 'אישור עוגיות מדידה' : 'Accept analytics cookies'}</button>
            {editing ? <button type="button" onClick={() => setEditing(false)}>{he ? 'סגירה' : 'Close'}</button> : null}
          </div>
          {consent === 'granted' && privacySignal() ? <p>{he ? 'המדידה חסומה לפי הגדרות הפרטיות בדפדפן שלך.' : 'Your browser privacy settings block analytics.'}</p> : null}
          {storageError ? <p role="alert">{he ? 'לא ניתן לשמור את הבחירה. המדידה נשארת כבויה.' : 'Your choice could not be saved. Analytics stays off.'}</p> : null}
        </section>
      ) : null}
      <button type="button" className="analytics-settings" onClick={() => setEditing(true)}>{he ? 'הגדרות פרטיות' : 'Privacy settings'}</button>
    </aside>
  );
}
