import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import type { Meeting } from '../../api/meetings';
import { metricLabel } from '../../api/metricLabel';
import type { BoardMetric, MeetingBoard, MetricDefinition } from '../../api/metrics';
import { describeFailure, isNotFound } from '../../i18n/apiErrors';
import { useFormat } from '../../i18n/format';
import { BackLink } from '../../components/BackLink';
import { CalendarIcon, SettingsIcon } from '../../components/icons';
import { SourceIcon } from '../../components/SourceIcon';
import { useHere } from '../../components/origin';
import { useAuth } from '../auth/AuthProvider';
import { useIsAdmin } from '../auth/useCurrentUser';
import { useMeetings } from '../meetings/useMeetings';
import { describeValue } from '../metrics/display';
import { useMetrics } from '../metrics/useMetrics';
import { teamAuthority } from '../teams/teamAuthority';
import { useTeam } from '../teams/useTeams';
import { groupMetrics } from './groupMetrics';
import { MetricDetail } from './MetricDetail';
import { organizationToday } from './organizationDate';
import { ReadinessPanel, showsReadiness } from './ReadinessPanel';
import { RecordingView, type RecordingMode } from './RecordingView';
import { Sparkline } from './Sparkline';
import {
  ChangeIndicator,
  FallbackMark,
  RagChangeIndicator,
  ReadAtLine,
  TileBadge,
} from './TileMarks';
import { useBoard } from './useBoard';
import { PulseView } from './pulse/PulseView';
import { usePulse } from './pulse/usePulse';
import { ArchivedView } from './items/ArchivedView';
import { ItemLists } from './items/ItemLists';
import controls from '../../styles/controls.module.css';
import teamStyles from '../teams/teams.module.css';
import meetingStyles from '../meetings/meetings.module.css';
import styles from './board.module.css';

/**
 * The meeting a board opens on: the first dated today or later - the one
 * being prepared or held - or else the latest.
 */
export function defaultMeeting(meetings: Meeting[], today: string): Meeting | undefined {
  return meetings.find((meeting) => meeting.date >= today) ?? meetings.at(-1);
}

type BoardView = 'metrics' | 'pulse' | 'archived';

function viewOf(param: string | null): BoardView {
  return param === 'pulse' || param === 'archived' ? param : 'metrics';
}

/**
 * A team's board: one meeting's metrics as tiles beside the team's problems
 * and tasks, and the way between its meetings, its pulse check and its archive.
 */
export function BoardPage() {
  const { teamId = '' } = useParams();
  const { t } = useTranslation();
  const format = useFormat();
  const isAdmin = useIsAdmin();
  const { email: signedInEmail } = useAuth();
  const team = useTeam(teamId);
  const meetings = useMeetings(teamId);
  const [search, setSearchParams] = useSearchParams();
  // The board's own views are history entries; each carries the state the
  // board was opened with on, so switching views keeps its back link (D3).
  const location = useLocation();
  const setSearch = (next: Parameters<typeof setSearchParams>[0]) =>
    setSearchParams(next, { state: location.state });
  const here = useHere('board');
  const [today] = useState(() => organizationToday());
  const [detail, setDetail] = useState<MetricDefinition | null>(null);
  const closeDetail = useCallback(() => setDetail(null), []);
  // About the screen right now: kept while the board stays open, across its
  // views and meetings, and never in the address or in storage (D6).
  const [hideNames, setHideNames] = useState(false);
  // The meetings whose pulse copy offer was declined: board state for the same
  // reason, so leaving the pulse view or the meeting does not bring it back.
  const [declined, setDeclined] = useState<ReadonlySet<string>>(() => new Set());
  const decline = useCallback(
    (meetingId: string) => setDeclined((before) => new Set(before).add(meetingId)),
    [],
  );

  const all = meetings.data?.meetings ?? [];
  const shown =
    all.find((meeting) => meeting.id === search.get('meeting')) ?? defaultMeeting(all, today);
  const view = viewOf(search.get('view'));
  // The open toggle lives in the address, so a reload or a shared link keeps it.
  // A mode the view does not have is ignored; whether it can be used is
  // decided where the view is drawn.
  const mode = search.get('mode');
  // An address naming a list wants that list in view, and the lists are not
  // drawn while the values are listed: the list wins and the mode is dropped,
  // replacing the entry so going back does not return to the conflict (D5).
  // An item's own fragment (`#task-<id>`) names its entry, which is in a list.
  const namesList = /^#(problems|tasks|problem-.+|task-.+)$/.test(location.hash);
  const navigate = useNavigate();
  useEffect(() => {
    if (!namesList || mode !== 'record') return;
    const next = new URLSearchParams(search);
    next.delete('mode');
    void navigate(
      { search: next.toString(), hash: location.hash },
      { replace: true, state: location.state },
    );
  }, [namesList, mode, search, navigate, location.hash, location.state]);
  const board = useBoard(teamId, shown?.id);
  // Whether the metrics view lists the values (recorded, corrected or read)
  // rather than showing tiles. Not with a list named, which the effect above
  // is about to settle, nor for a board with no metrics to list.
  const listing = mode === 'record' && !namesList && board.data?.metrics.length !== 0;
  // What an item may be linked to; independent of the meeting shown.
  const boardMetrics = useMetrics(teamId);
  // Fetched whichever view is open: the switch shows how many have answered.
  const pulse = usePulse(teamId, shown?.id);
  const teamPath = `/teams/${encodeURIComponent(teamId)}`;

  const back = (
    <BackLink className={teamStyles.back} fallback={{ to: '/teams', label: t('board.back') }} />
  );

  if (team.isPending || meetings.isPending) {
    return (
      <main className={styles.page}>
        {back}
        <p>{t('board.loading')}</p>
      </main>
    );
  }

  if (team.isError || meetings.isError) {
    return (
      <main className={styles.page}>
        {back}
        {isNotFound(team.error) || isNotFound(meetings.error) ? (
          <h1 className={teamStyles.heading}>{t('board.notFound')}</h1>
        ) : (
          <p role="alert">{t('board.loadFailed')}</p>
        )}
      </main>
    );
  }

  // As the API decides it. The server refuses regardless; offering only what
  // the viewer may use is a courtesy.
  const viewer = team.data.members.find((member) => member.email === signedInEmail);
  const mayConfigure = teamAuthority(team.data, signedInEmail, isAdmin).configure;
  const mayRecord = isAdmin || viewer !== undefined;
  // Membership alone: an administrator does not answer on a team's behalf.
  const mayAnswer = viewer !== undefined;
  // Problems and tasks are meeting data: anyone on the team, or an administrator.
  const mayKeepItems = mayRecord;
  // What an item may be linked to: the metrics on the board, retired ones aside.
  // Read from the board's own list, so a team that has opened no meeting can link one too.
  const linkable = (boardMetrics.data ?? [])
    .filter((metric) => !metric.retired)
    .map((metric) => ({ id: metric.id, name: metricLabel(metric) }));

  const lists = (
    <ItemLists
      teamId={teamId}
      meetingId={shown?.id}
      members={team.data.members}
      metrics={linkable}
      mayChange={mayKeepItems}
      hideNames={hideNames}
      signedInEmail={signedInEmail}
    />
  );

  const hideSwitch = (
    <label className={styles.check}>
      <input
        type="checkbox"
        checked={hideNames}
        onChange={(event) => setHideNames(event.target.checked)}
      />
      {t('pulse.hideNames')}
    </label>
  );

  /**
   * The address keeps both the meeting and the view, so a reload lands on the
   * same one. The recording view stays open from meeting to meeting, as it
   * always has; any other mode belongs to the view and meeting it was set on.
   */
  function show(meeting: Meeting, nextView: BoardView = view) {
    const next: Record<string, string> = { meeting: meeting.id };
    if (nextView !== 'metrics') next.view = nextView;
    if (nextView === 'metrics' && view === 'metrics' && mode === 'record') next.mode = mode;
    setSearch(next);
  }

  /** Opens or leaves a view's mode, keeping the meeting shown in the address. */
  function setMode(meeting: Meeting, nextMode: 'record' | 'answer' | null) {
    setSearch((current) => {
      const next = new URLSearchParams(current);
      next.set('meeting', meeting.id);
      if (nextMode) next.set('mode', nextMode);
      else next.delete('mode');
      return next;
    });
  }

  function go(meeting: Meeting) {
    show(meeting);
  }

  const index = shown ? all.indexOf(shown) : -1;

  return (
    <main className={styles.page}>
      {back}
      <header className={styles.header}>
        <h1 className={teamStyles.heading}>{t('board.heading', { name: team.data.name })}</h1>
        <nav className={teamStyles.actions} aria-label={t('nav.label')}>
          <Link className={controls.link} to={`${teamPath}/meetings`} state={here}>
            <CalendarIcon />
            {t('board.meetingsLink')}
          </Link>
          <Link className={controls.link} to={`${teamPath}/metrics`} state={here}>
            <SettingsIcon />
            {t('board.settingsLink')}
          </Link>
        </nav>
      </header>

      {!shown ? (
        <>
          {/* No meeting, so no pulse check; items closed meanwhile still have an archive. */}
          <div className={styles.boardBar}>{hideSwitch}</div>
          <div
            role="group"
            aria-label={t('pulse.viewSwitchLabel')}
            className={`${controls.segmented} ${styles.viewSwitch}`}
          >
            <button type="button" aria-pressed={view !== 'archived'} onClick={() => setSearch({})}>
              {t('pulse.metricsView')}
            </button>
            <button
              type="button"
              aria-pressed={view === 'archived'}
              onClick={() => setSearch({ view: 'archived' })}
            >
              {t('archive.view')}
            </button>
          </div>
          {view === 'archived' ? (
            <ArchivedView teamId={teamId} hideNames={hideNames} />
          ) : (
            <div className={styles.layout}>
              <p className={styles.layoutMain}>
                {t('board.noMeetings')}{' '}
                <Link to={`${teamPath}/meetings`} state={here}>
                  {t('board.openMeetingLink')}
                </Link>
              </p>
              {lists}
            </div>
          )}
        </>
      ) : (
        <>
          <div className={styles.boardBar}>
            <div role="group" aria-label={t('board.navigatorLabel')} className={styles.navigator}>
              <button
                type="button"
                className={controls.button}
                disabled={index <= 0}
                onClick={() => all[index - 1] && go(all[index - 1]!)}
              >
                ← {t('board.previousMeeting')}
              </button>
              <label className="visually-hidden" htmlFor="board-meeting">
                {t('board.meetingSelectLabel')}
              </label>
              <select
                id="board-meeting"
                className={`${meetingStyles.select} ${styles.meetingSelect}`}
                value={shown.id}
                onChange={(event) => {
                  const next = all.find((meeting) => meeting.id === event.target.value);
                  if (next) go(next);
                }}
              >
                {all.map((meeting) => (
                  <option key={meeting.id} value={meeting.id}>
                    {t('board.meetingOn', { date: format.meetingDate(meeting.date) })}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={controls.button}
                disabled={index >= all.length - 1}
                onClick={() => all[index + 1] && go(all[index + 1]!)}
              >
                {t('board.nextMeeting')} →
              </button>
            </div>
            {hideSwitch}
          </div>

          <div
            role="group"
            aria-label={t('pulse.viewSwitchLabel')}
            className={`${controls.segmented} ${styles.viewSwitch}`}
          >
            <button
              type="button"
              aria-pressed={view === 'metrics'}
              onClick={() => show(shown, 'metrics')}
            >
              {board.data
                ? t('pulse.metricsCount', {
                    recorded: board.data.completeness.recorded,
                    total: board.data.completeness.total,
                  })
                : t('pulse.metricsView')}
            </button>
            <button
              type="button"
              aria-pressed={view === 'pulse'}
              onClick={() => show(shown, 'pulse')}
            >
              {pulse.data
                ? t('pulse.switchCount', {
                    answered: pulse.data.answered,
                    members: pulse.data.members,
                  })
                : t('pulse.view')}
            </button>
            <button
              type="button"
              aria-pressed={view === 'archived'}
              onClick={() => show(shown, 'archived')}
            >
              {t('archive.view')}
            </button>
          </div>

          {view === 'pulse' ? (
            <PulseView
              key={shown.id}
              teamId={teamId}
              meeting={shown}
              mayAnswer={mayAnswer}
              answering={mode === 'answer'}
              onAnswering={(answering) => setMode(shown, answering ? 'answer' : null)}
              hideNames={hideNames}
              declined={declined}
              onDecline={decline}
            />
          ) : view === 'archived' ? (
            <ArchivedView teamId={teamId} hideNames={hideNames} />
          ) : (
            // While the values are listed they take the board's full width:
            // the lists stand beside the tiles only (D5).
            <div className={listing ? undefined : styles.layout}>
              <div className={styles.layoutMain}>
                {board.isPending ? (
                  <p>{t('board.loading')}</p>
                ) : board.isError ? (
                  <p role="alert">{describeFailure(t, board.error)}</p>
                ) : (
                  <>
                    {showsReadiness(board.data, today) && (
                      // Keyed so another meeting starts collapsed, as a view switch does.
                      <ReadinessPanel
                        key={board.data.meeting.id}
                        board={board.data}
                        pulse={pulse.data}
                        hideNames={hideNames}
                      />
                    )}
                    <BoardBody
                      teamId={teamId}
                      board={board.data}
                      mayConfigure={mayConfigure}
                      mayRecord={mayRecord}
                      isAdmin={isAdmin}
                      listing={listing}
                      onListing={(next) => setMode(shown, next ? 'record' : null)}
                      onDetail={setDetail}
                      hideNames={hideNames}
                    />
                  </>
                )}
              </div>
              {!listing && lists}
            </div>
          )}
        </>
      )}
      {detail && (
        <MetricDetail
          teamId={teamId}
          metric={detail}
          onClose={closeDetail}
          hideNames={hideNames}
          // The sources section explains the value of the meeting the board shows.
          meeting={board.data?.meeting}
          recorded={
            board.data?.metrics.find((entry) => entry.metric.id === detail.id)?.value ?? null
          }
        />
      )}
    </main>
  );
}

function BoardBody({
  teamId,
  board,
  mayConfigure,
  mayRecord,
  isAdmin,
  listing,
  onListing,
  onDetail,
  hideNames,
}: {
  teamId: string;
  board: MeetingBoard;
  mayConfigure: boolean;
  mayRecord: boolean;
  isAdmin: boolean;
  listing: boolean;
  onListing: (listing: boolean) => void;
  onDetail: (metric: MetricDefinition) => void;
  hideNames: boolean;
}) {
  const { t } = useTranslation();
  const here = useHere('board');

  if (board.metrics.length === 0) {
    return (
      <p>
        {t('board.noMetrics')}{' '}
        {mayConfigure && (
          <Link to={`/teams/${encodeURIComponent(teamId)}/metrics`} state={here}>
            {t('board.configureLink')}
          </Link>
        )}
      </p>
    );
  }

  // Recording is offered only to those who may record here: anyone on the
  // team inside the editing window, an administrator - as a correction -
  // outside it. Everyone else may still list the values.
  const mode: RecordingMode =
    board.editable && mayRecord ? 'edit' : !board.editable && isAdmin ? 'correct' : 'readOnly';
  const caption = {
    edit: 'board.record',
    correct: 'board.correct',
    readOnly: 'board.list',
  } as const;

  return (
    <>
      <p className={styles.toolbar}>
        {!board.editable && <span className={styles.muted}>{t('board.frozen')}</span>}
        <button
          type="button"
          className={controls.button}
          aria-pressed={listing}
          onClick={() => onListing(!listing)}
        >
          {listing ? t('board.showTiles') : t(caption[mode])}
        </button>
      </p>
      {listing ? (
        <RecordingView
          key={board.meeting.id}
          teamId={teamId}
          board={board}
          mode={mode}
          hideNames={hideNames}
        />
      ) : (
        <Tiles board={board} onDetail={onDetail} />
      )}
    </>
  );
}

/**
 * The metrics under the board's groups, in the board's order, the ungrouped
 * ones last. A metric hidden on the board is recorded and counted but has no
 * tile, so a group of hidden metrics only is left out like an empty one.
 */
function Tiles({
  board,
  onDetail,
}: {
  board: MeetingBoard;
  onDetail: (metric: MetricDefinition) => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      {groupMetrics(board, { hidden: false }).map(({ key, group, entries }) => {
        const label = group?.name ?? t('board.noGroup');
        return (
          <section key={key} className={styles.group} aria-label={label}>
            <h2 className={meetingStyles.subheading}>{label}</h2>
            <ul className={styles.tiles}>
              {entries.map((entry) => (
                <Tile key={entry.metric.id} entry={entry} onDetail={onDetail} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function Tile({
  entry,
  onDetail,
}: {
  entry: BoardMetric;
  onDetail: (metric: MetricDefinition) => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { metric } = entry;
  const rag = metric.value_domain === 'rag';
  const label = metricLabel(metric);
  // An inherited metric the owning team has recorded nothing for this week:
  // no number and no colour, rather than one of an earlier week.
  const noData = metric.inherited && entry.value === null && entry.rag === null;
  const shown: BoardMetric = noData ? { ...entry, status: 'no_data' } : entry;
  const readAt = metric.inherited && !noData ? entry.read_at : null;

  return (
    <li className={styles.tile} data-status={shown.status}>
      <div className={styles.tileHead}>
        <div className={styles.tileTitle}>
          <h3 className={styles.tileName}>{label}</h3>
        </div>
        <TileBadge entry={shown} />
      </div>
      <p className={styles.tileValue}>
        {noData ? t('inherited.noData') : describeValue(t, format, metric, entry)}
      </p>
      {readAt && <ReadAtLine team={metric.team.name} date={readAt.date} />}
      <p className={styles.indicators}>
        {rag ? (
          <>
            <RagChangeIndicator
              current={entry.rag}
              earlier={entry.previous_rag}
              improvement={entry.improvement}
              since="previous"
            />
            <RagChangeIndicator
              current={entry.rag}
              earlier={entry.previous_4_rag}
              improvement={entry.improvement_4}
              since="four"
            />
          </>
        ) : (
          <>
            <ChangeIndicator
              change={entry.change}
              improvement={entry.improvement}
              since="previous"
              metric={metric}
            />
            <ChangeIndicator
              change={entry.change_4}
              improvement={entry.improvement_4}
              since="four"
              metric={metric}
            />
          </>
        )}
      </p>
      {entry.comment && <p className={styles.tileComment}>{entry.comment}</p>}
      <FallbackMark fallback={entry.fallback} />
      <Sparkline name={label} points={entry.sparkline} />
      <button
        type="button"
        className={controls.button}
        aria-label={t('board.detailsLabel', { name: label })}
        onClick={() => onDetail(metric)}
      >
        {t('board.details')}
      </button>
      <SourceIcon metric={metric} />
    </li>
  );
}
