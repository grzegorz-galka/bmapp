import { useEffect, useRef, useState } from 'react';
import { NavLink, matchPath, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from './LanguageToggle';
import { ThemeToggle } from './ThemeToggle';
import { AccountControl } from './AccountControl';
import styles from './AppHeader.module.css';

/** The pages grouped under Configuration, in the order the group lists them. */
const CONFIGURATION = [
  { to: '/teams', label: 'nav.teams' },
  { to: '/team-metrics', label: 'nav.teamMetrics' },
  { to: '/metric-types', label: 'nav.metricTypes' },
] as const;

/**
 * The shell every page renders inside.
 *
 * The navigation names what a person does - their teams, their meetings,
 * their pulse check - and groups the pages that set things up under
 * Configuration. That group is a disclosure rather than an ARIA menu: these
 * are links between pages, and a disclosure keeps ordinary Tab navigation.
 * Its panel is a native `popover="auto"`, so the browser closes it on an
 * outside click and on Escape, keeps one header menu open at a time, and draws
 * it in the top layer above the page.
 *
 * The identity is the account control's own: it reads who is signed in from
 * `/auth/me`, the same query that decides who is an administrator.
 */
export function AppHeader() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // Only the panel's own toggle event sets this: the browser opens and closes
  // the popover (outside click, Escape, another menu opening), and the state
  // follows it for `aria-expanded` and for rendering the links only while open.
  const [configOpen, setConfigOpen] = useState(false);
  const panel = useRef<HTMLUListElement>(null);

  // Exactly these addresses: a team's own pages under /teams/:id belong to
  // that team, not to the register of teams.
  const inConfiguration = CONFIGURATION.some(({ to }) => matchPath(to, pathname));

  // A change of page by any means - a link elsewhere, the browser's back -
  // folds the group away.
  useEffect(() => {
    panel.current?.hidePopover();
  }, [pathname]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [styles.navItem, isActive ? styles.navItemActive : ''].filter(Boolean).join(' ');

  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <span className={styles.brandMark} aria-hidden="true" />
        <span className={styles.brandText}>
          <span className={styles.brandName}>{t('app.title')}</span>
          <span className={styles.brandSub}>{t('nav.brandSub')}</span>
        </span>
      </div>

      <nav className={styles.nav} aria-label={t('nav.label')}>
        <NavLink to="/" className={linkClass} end>
          {t('nav.dashboard')}
        </NavLink>
        <NavLink to="/my-teams" className={linkClass}>
          {t('nav.myTeams')}
        </NavLink>
        <NavLink to="/my-meetings" className={linkClass}>
          {t('nav.myMeetings')}
        </NavLink>
        <NavLink to="/my-pulse" className={linkClass}>
          {t('nav.myPulse')}
        </NavLink>
        <button
          type="button"
          className={[
            styles.navItem,
            styles.groupButton,
            inConfiguration ? styles.navItemActive : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-expanded={configOpen}
          aria-controls="nav-configuration"
          aria-current={inConfiguration ? 'page' : undefined}
          popoverTarget="nav-configuration"
        >
          {t('nav.configuration')}
          <span className={styles.caret} aria-hidden="true" />
        </button>
        <ul
          ref={panel}
          id="nav-configuration"
          popover="auto"
          className={styles.groupList}
          onToggle={(event) => setConfigOpen(event.newState === 'open')}
        >
          {configOpen &&
            CONFIGURATION.map(({ to, label }) => (
              <li key={to}>
                {/* Choosing the page already shown changes no address. */}
                <NavLink
                  to={to}
                  end
                  className={linkClass}
                  onClick={() => panel.current?.hidePopover()}
                >
                  {t(label)}
                </NavLink>
              </li>
            ))}
        </ul>
      </nav>

      <div className={styles.controls}>
        <LanguageToggle />
        <ThemeToggle />
        <AccountControl />
      </div>
    </header>
  );
}
