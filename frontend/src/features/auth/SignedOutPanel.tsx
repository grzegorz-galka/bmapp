/**
 * What takes a page's place while nobody is signed in.
 *
 * The routes are not rendered at all then, so nothing on them asks the API for
 * anything it would refuse; the page would otherwise sit on its loading text.
 * The address is left alone, so signing in shows the page the person was on.
 */
import { useTranslation } from 'react-i18next';
import { useAuth } from './AuthProvider';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';

export function SignedOutPanel() {
  const { t } = useTranslation();
  const { status, configured, signIn } = useAuth();

  return (
    <main className={teamStyles.page}>
      <h1 className={teamStyles.heading}>{t('auth.signedOutTitle')}</h1>
      <p>{t(status === 'ended' ? 'auth.sessionEnded' : 'auth.signedOutBody')}</p>
      {configured ? (
        <button type="button" className={controls.default} onClick={() => void signIn()}>
          {t('auth.signIn')}
        </button>
      ) : (
        // No broker address in this deployment: signing in cannot work, so the
        // panel says so instead of offering a request that is known to fail.
        <p role="status">{t('auth.notConfigured')}</p>
      )}
    </main>
  );
}
