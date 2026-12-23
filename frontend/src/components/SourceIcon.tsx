/**
 * Where a metric's number comes from, drawn in the bottom-right corner of its
 * tile on the board and of its frame on the settings page. The glyph is
 * decorative; the words are the wrapper's, for assistive technology and,
 * through `title`, as a tooltip.
 */
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { metricSource } from '../api/metricLabel';
import type { Derivation, MetricParent, NamedTeam } from '../api/metrics';
import { CustomIcon, DerivedIcon, InheritedIcon, ProductIcon, ProjectIcon } from './icons';
import styles from './SourceIcon.module.css';

const GLYPHS = {
  inherited: InheritedIcon,
  project: ProjectIcon,
  product: ProductIcon,
  derivation: DerivedIcon,
  custom: CustomIcon,
} as const;

type Sourced = MetricParent & {
  derivation: Derivation | null;
  inherited: boolean;
  team: NamedTeam;
};

/** The source in words; an inherited metric names its team, and its project or product. */
function sourceLabel(t: TFunction, metric: Sourced): string {
  const source = metricSource(metric);
  const { project, product, team } = metric;
  switch (source) {
    case 'inherited':
      return project
        ? t('sourceIcon.inheritedProject', { team: team.name, code: project.code })
        : product
          ? t('sourceIcon.inheritedProduct', { team: team.name, name: product.name })
          : t('sourceIcon.inherited', { team: team.name });
    case 'project':
      return t('sourceIcon.project', { code: project?.code });
    case 'product':
      return t('sourceIcon.product', { name: product?.name });
    default:
      return t(`sourceIcon.${source}`);
  }
}

export function SourceIcon({ metric }: { metric: Sourced }) {
  const { t } = useTranslation();
  const label = sourceLabel(t, metric);
  const Glyph = GLYPHS[metricSource(metric)];

  return (
    <span role="img" aria-label={label} title={label} className={styles.icon}>
      <Glyph />
    </span>
  );
}
