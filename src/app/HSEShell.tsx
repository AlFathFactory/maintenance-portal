import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useMatches } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthProvider';
import { getHSEPage, hsePages } from '../features/hse/navigation';
import { HSEIcon } from '../features/hse/HSEIcon';
import { HSEBreadcrumb, HSERecordLabel } from '../features/hse/HSEBreadcrumb';
import { LanguageSwitcher } from '../shared/ui/LanguageSwitcher';
import { useToast } from '../shared/ui/ToastProvider';

export function HSEShell() {
  const { t, i18n } = useTranslation();
  const { user, isAdmin, hseRole, error, signOut } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const unknown = useMatches().at(-1)?.params['*'] !== undefined;
  const path = location.pathname.toLowerCase().replace(/\/+$/, '');
  const currentPage = unknown ? undefined : getHSEPage(path);
  const parent = currentPage && path !== currentPage.to ? currentPage : undefined;
  const [recordLabel, setRecordLabel] = useState<string | null>(null);
  const title = parent
    ? recordLabel || t(parent.detailKey ?? 'app.loading')
    : t(currentPage?.labelKey ?? 'app.notFound');
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 900px)').matches);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    document.title = `${title} · ${t('hse.shortName')}`;
    return () => {
      document.title = i18n.t('app.title');
    };
  }, [title, t, i18n]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 900px)');
    const update = () => {
      setCompact(media.matches);
      if (!media.matches) setMenuOpen(false);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    firstLinkRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        requestAnimationFrame(() => menuButtonRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    if (previousPath.current === location.pathname) return;
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    previousPath.current = location.pathname;
    if (!document.activeElement?.closest('[role="dialog"]')) mainRef.current?.focus();
  }, [location.pathname, menuOpen]);

  function closeMenu() {
    if (!compact) return;
    setMenuOpen(false);
    requestAnimationFrame(() => menuButtonRef.current?.focus());
  }

  async function logout() {
    try {
      await signOut();
      toast.show(t('shell.loggedOut'));
    } catch (cause) {
      toast.show(cause instanceof Error ? cause.message : t('shell.logoutFailed'));
    }
  }

  return (
    <div className="hse-shell">
      {compact && menuOpen && (
        <button
          className="hse-backdrop"
          type="button"
          aria-label={t('hse.closeMenu')}
          onClick={closeMenu}
        />
      )}
      <aside
        id="hse-sidebar"
        className={`hse-sidebar${menuOpen ? ' hse-sidebar-open' : ''}`}
        aria-label={t('hse.navigation')}
        aria-hidden={compact && !menuOpen}
        inert={compact && !menuOpen}
      >
        <Link
          to="/hse"
          className="hse-brand"
          onClick={currentPage?.id === 'dashboard' ? closeMenu : undefined}
        >
          <span className="hse-brand-mark" aria-hidden="true">
            H
          </span>
          <span>
            <strong>{t('shell.factory')}</strong>
            <small>{t('hse.title')}</small>
          </span>
        </Link>
        <span className="hse-nav-caption">{t('hse.navigation')}</span>
        <nav className="hse-nav" aria-label={t('hse.navigation')}>
          {hsePages
            .filter((page) => !page.engineerOnly || hseRole === 'hse_engineer')
            .map((page, index) => (
              <Link
                key={page.id}
                ref={index === 0 ? firstLinkRef : undefined}
                to={page.to}
                aria-current={currentPage?.id === page.id ? 'page' : undefined}
                onClick={location.pathname === page.to ? closeMenu : undefined}
                className={`hse-nav-link${currentPage?.id === page.id ? ' active' : ''}`}
              >
                <span className="hse-nav-icon" aria-hidden="true">
                  <HSEIcon name={page.id} />
                </span>
                <span>{t(page.labelKey)}</span>
              </Link>
            ))}
        </nav>
        {isAdmin && (
          <div className="hse-department-switch">
            <span>{t('hse.chooseDepartment')}</span>
            <Link to="/dashboard" onClick={closeMenu}>
              {t('hse.maintenance')}
            </Link>
          </div>
        )}
      </aside>
      <div className="hse-workspace" aria-hidden={compact && menuOpen} inert={compact && menuOpen}>
        <header className="hse-topbar">
          <div className="hse-topbar-context">
            <button
              ref={menuButtonRef}
              className="hse-menu-toggle"
              type="button"
              aria-label={t(menuOpen ? 'hse.closeMenu' : 'hse.openMenu')}
              aria-expanded={menuOpen}
              aria-controls="hse-sidebar"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span aria-hidden="true">☰</span>
            </button>
            <div>
              <span className="hse-mobile-brand">{t('hse.title')}</span>
              <HSEBreadcrumb page={parent} home={currentPage?.id === 'dashboard'} current={title} />
            </div>
          </div>
          <div className="hse-topbar-actions">
            <LanguageSwitcher />
            <span className="hse-account" title={user?.email}>
              {user?.email}
              <small>{t(hseRole === 'hse_engineer' ? 'hse.engineer' : 'hse.supervisor')}</small>
            </span>
            <button
              className="text-button hse-logout"
              type="button"
              aria-label={t('shell.logout')}
              onClick={() => void logout()}
            >
              <svg
                className="hse-logout-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10 17l5-5-5-5M15 12H3M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6" />
              </svg>
              <span className="hse-logout-label">{t('shell.logout')}</span>
            </button>
          </div>
        </header>
        <main className="hse-main" tabIndex={-1} ref={mainRef}>
          {error && (
            <div className="error-banner" role="alert">
              {t('shell.authCheckFailed')}: {error}
            </div>
          )}
          <HSERecordLabel.Provider value={setRecordLabel}>
            <Outlet />
          </HSERecordLabel.Provider>
        </main>
      </div>
    </div>
  );
}
