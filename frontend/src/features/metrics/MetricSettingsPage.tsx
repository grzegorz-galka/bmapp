import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import type { MetricGroup } from '../../api/metrics';
import type { Member } from '../../api/teams';
import { isNotFound } from '../../i18n/apiErrors';
import { useAuth } from '../auth/AuthProvider';
import { useIsAdmin } from '../auth/useCurrentUser';
import { teamAuthority } from '../teams/teamAuthority';
import { useTeam } from '../teams/useTeams';
import { ArrangedMetrics, GroupNameDialog } from './ArrangedMetrics';
import { CreateMetricDialog } from './CreateMetricDialog';
import { FolderIcon, PlusIcon } from '../../components/icons';
import { BackLink } from '../../components/BackLink';
import { useMetricGroups, useMetrics } from './useMetrics';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';
import styles from './metrics.module.css';

export function MetricSettingsPage() {
  const { teamId = '' } = useParams();
  const { t } = useTranslation();
  const isAdmin = useIsAdmin();
  const { email: signedInEmail } = useAuth();
  const team = useTeam(teamId);
  const metrics = useMetrics(teamId);
  const groups = useMetricGroups(teamId);

  const back = (
    <BackLink
      className={teamStyles.back}
      fallback={{ to: `/teams/${encodeURIComponent(teamId)}`, label: t('metrics.back') }}
    />
  );

  if (team.isPending || metrics.isPending || groups.isPending) {
    return (
      <main className={teamStyles.page}>
        {back}
        <p>{t('metrics.loading')}</p>
      </main>
    );
  }

  if (team.isError || metrics.isError || groups.isError) {
    return (
      <main className={teamStyles.page}>
        {back}
        {isNotFound(team.error) || isNotFound(metrics.error) ? (
          <h1 className={teamStyles.heading}>{t('metrics.notFound')}</h1>
        ) : (
          <p role="alert">{t('metrics.loadFailed')}</p>
        )}
      </main>
    );
  }

  // As the API decides it: what is measured is the leader's, a deputy's or
  // an administrator's. Everyone else reads the same page without the controls.
  const mayConfigure = teamAuthority(team.data, signedInEmail, isAdmin).configure;

  return (
    <main className={teamStyles.page}>
      {back}
      <h1 className={teamStyles.heading}>{t('metrics.heading', { name: team.data.name })}</h1>
      {mayConfigure && (
        <AddMetric teamId={teamId} members={team.data.members} groups={groups.data} />
      )}

      {metrics.data.length === 0 && <p>{t('metrics.empty')}</p>}
      <ArrangedMetrics
        teamId={teamId}
        metrics={metrics.data}
        groups={groups.data}
        members={team.data.members}
        mayConfigure={mayConfigure}
      />
    </main>
  );
}

type Adding = 'none' | 'create' | 'group';

/**
 * Creating a metric, the one way onto the board, and beside it a new group to
 * arrange the metrics in. Each opens its form in a dialog, so the page itself
 * stays the board's arrangement of what is measured.
 */
function AddMetric({
  teamId,
  members,
  groups,
}: {
  teamId: string;
  members: Member[];
  groups: MetricGroup[];
}) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState<Adding>('none');
  const close = () => setAdding('none');
  const opener = (what: Adding, caption: string, icon: ReactNode) => (
    <button
      type="button"
      className={what === 'create' ? controls.default : controls.button}
      aria-haspopup="dialog"
      onClick={() => setAdding(what)}
    >
      {icon}
      {caption}
    </button>
  );

  return (
    <>
      <div className={styles.addRow}>
        {opener('create', t('metrics.create'), <PlusIcon />)}
        {opener('group', t('metrics.addGroup'), <FolderIcon />)}
      </div>
      {adding === 'create' && (
        <CreateMetricDialog teamId={teamId} members={members} groups={groups} onClose={close} />
      )}
      {adding === 'group' && <GroupNameDialog teamId={teamId} onClose={close} />}
    </>
  );
}
