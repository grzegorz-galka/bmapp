import { useTranslation } from 'react-i18next';
import { COLOURS, meaningOf, type ColourMeanings } from '../../api/metrics';
import teamStyles from '../teams/teams.module.css';
import styles from './metrics.module.css';

/** What a RAG type says its colours mean, as written; nothing for a colour it does not describe. */
export function MeaningsList({ type }: { type: ColourMeanings }) {
  const { t } = useTranslation();
  const described = COLOURS.filter((colour) => meaningOf(type, colour));
  if (described.length === 0) return null;
  return (
    <ul className={styles.meanings} aria-label={t('rag.meaningsLegend')}>
      {described.map((colour) => (
        <li key={colour}>
          {t('rag.meaning', { status: t(`status.${colour}`), meaning: meaningOf(type, colour) })}
        </li>
      ))}
    </ul>
  );
}

/** The three optional texts of a RAG type, each with the error reported against it. */
export function MeaningsFields({
  idPrefix,
  value,
  onChange,
  fieldError,
}: {
  idPrefix: string;
  value: ColourMeanings;
  onChange: (meanings: ColourMeanings) => void;
  fieldError: (field: string) => string | undefined;
}) {
  const { t } = useTranslation();
  const hint = `${idPrefix}-meanings-hint`;
  return (
    <fieldset className={styles.meaningsFields} aria-describedby={hint}>
      <legend className={teamStyles.label}>{t('rag.meaningsLegend')}</legend>
      <p id={hint} className={styles.hint}>
        {t('rag.meaningsHint')}
      </p>
      {COLOURS.map((colour) => {
        const field = `${colour}_meaning` as const;
        const id = `${idPrefix}-${field}`;
        const message = fieldError(field);
        return (
          <div key={colour} className={styles.meaningField}>
            <label className={teamStyles.label} htmlFor={id}>
              {t(`rag.${field}`)}
            </label>
            <textarea
              id={id}
              rows={2}
              className={`${teamStyles.input} ${styles.meaningInput}`}
              value={value[field] ?? ''}
              onChange={(event) => onChange({ ...value, [field]: event.target.value || null })}
              aria-invalid={message !== undefined}
              aria-describedby={message ? `${id}-error` : undefined}
            />
            {message && (
              <p id={`${id}-error`} role="alert" className={teamStyles.error}>
                {message}
              </p>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
