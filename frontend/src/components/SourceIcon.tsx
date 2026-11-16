/**
 * Where a metric's number comes from, drawn in the bottom-right corner of its
 * tile on the board and of its frame on the settings page. The glyph is
 * decorative; the words are the wrapper's, for assistive technology and,
 * through `title`, as a tooltip.
 */
import { useTranslation } from 'react-i18next';
import { metricSource } from '../api/metricLabel';
import type { Derivation, MetricParent } from '../api/metrics';
import { CustomIcon, DerivedIcon, ProductIcon, ProjectIcon } from './icons';
import styles from './SourceIcon.module.css';

const GLYPHS = {
  project: ProjectIcon,
  product: ProductIcon,
  derivation: DerivedIcon,
  custom: CustomIcon,
} as const;

export function SourceIcon({
  metric,
}: {
  metric: MetricParent & { derivation: Derivation | null };
}) {
  const { t } = useTranslation();
  const source = metricSource(metric);
  const label =
    source === 'project'
      ? t('sourceIcon.project', { code: metric.project?.code })
      : source === 'product'
        ? t('sourceIcon.product', { name: metric.product?.name })
        : t(`sourceIcon.${source}`);
  const Glyph = GLYPHS[source];

  return (
    <span role="img" aria-label={label} title={label} className={styles.icon}>
      <Glyph />
    </span>
  );
}
