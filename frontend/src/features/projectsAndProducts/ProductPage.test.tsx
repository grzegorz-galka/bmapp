/**
 * A product's page: the scenario "The Jira link opens the board" of "A
 * project's or product's page", and the product scenarios of "The project's
 * or product's page offers a metric type" and "The project's or product's
 * page shows a linked metric's type" in specs/projects-and-products/spec.md.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { ProductPage } from './ProductPage';
import { renderWithLanguage } from '../../test/render';
import { en } from '../../i18n/en';
import { pl } from '../../i18n/pl';
import type { Language } from '../../i18n/languages';
import type { Metric } from '../../api/metrics';
import type { MetricType } from '../../api/metricTypes';
import type { Product } from '../../api/products';
import { jsonResponse, LEADER, MEMBER, TEAM, TEAM_ID } from '../board/boardFixture';

const JIRA = 'https://jira.example.com/secure/RapidBoard.jspa?rapidView=17';

const PRODUCT: Product = {
  id: 'prod-1',
  team_id: TEAM_ID,
  name: 'Customer portal',
  owner: { id: 'emp-jan', email: 'jan@example.com', display_name: 'Jan Kowalski' },
  jira_url: JIRA,
  active: true,
};

/** A type that says nothing of its colours, as every number type does. */
const NO_MEANINGS = { green_meaning: null, amber_meaning: null, red_meaning: null };

function metricType(overrides: Partial<MetricType>): MetricType {
  return {
    id: 'type-nps',
    name: 'NPS',
    unit: '',
    decimals: 0,
    value_domain: 'number',
    direction: 'higher_is_better',
    retired: false,
    threshold: null,
    linked_metrics: 0,
    ...NO_MEANINGS,
    ...overrides,
  };
}

const TYPES = [
  metricType({}),
  metricType({ id: 'type-legacy', name: 'Legacy uptime', unit: '%', retired: true }),
];

/** The product's metric "NPS", linked to the type of that name. */
const NPS: Metric = {
  id: 'metric-nps',
  team_id: TEAM_ID,
  team: { id: TEAM_ID, name: TEAM.name },
  inherited: false,
  metric_type: { id: 'type-nps', name: 'NPS', ...NO_MEANINGS },
  name: 'NPS',
  unit: '',
  decimals: 0,
  value_domain: 'number',
  direction: 'higher_is_better',
  group: null,
  position: 0,
  owner: null,
  retired: false,
  hidden: true,
  derivation: null,
  project: null,
  product: { id: 'prod-1', name: 'Customer portal', active: true },
  threshold: null,
};

const fetchMock = vi.fn();
let product: Product;
let metrics: Metric[];

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  product = PRODUCT;
  metrics = [];
  fetchMock.mockImplementation((url: string) => {
    if (url.endsWith('/metric-groups')) return Promise.resolve(jsonResponse([]));
    if (url.endsWith('/metric-types')) return Promise.resolve(jsonResponse(TYPES));
    if (url.endsWith('/trend')) {
      return Promise.resolve(jsonResponse({ metric: NPS, points: [], corrections: [] }));
    }
    if (url.endsWith('/metrics')) return Promise.resolve(jsonResponse(metrics));
    if (url.endsWith(`/products/${PRODUCT.id}`)) return Promise.resolve(jsonResponse(product));
    return Promise.resolve(jsonResponse(TEAM));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderProduct(language: Language = 'en', email = MEMBER) {
  await renderWithLanguage(
    <Routes>
      <Route path="/teams/:teamId/products/:productId" element={<ProductPage />} />
    </Routes>,
    language,
    { route: `/teams/${TEAM_ID}/products/${PRODUCT.id}`, auth: { email } },
  );
  await screen.findByRole('heading', { name: 'Customer portal', level: 1 });
}

describe("a product's page", () => {
  it('the Jira link opens the board', async () => {
    await renderProduct();

    const link = screen.getByRole('link', {
      name: (name) => name.startsWith(JIRA) && name.endsWith(en.projectsAndProducts.detail.newTab),
    });
    expect(link).toHaveAttribute('href', JIRA);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByText('Jan Kowalski')).toBeInTheDocument();
    expect(screen.getByText(en.projectsAndProducts.detail.noMetrics)).toBeInTheDocument();
  });

  it('says when a product has no Jira board, in Polish too', async () => {
    product = { ...PRODUCT, jira_url: null };
    await renderProduct('pl');

    expect(screen.getByText(pl.projectsAndProducts.detail.noJira)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /jira/i })).not.toBeInTheDocument();
    // The back link falls back to the team's projects and products.
    expect(screen.getByRole('link', { name: pl.back.projectsAndProducts })).toHaveAttribute(
      'href',
      `/teams/${TEAM_ID}/projects-and-products`,
    );
    expect(within(document.body).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('retired types are not offered on the product page', async () => {
    const user = userEvent.setup();
    await renderProduct('en', LEADER);

    await user.click(screen.getByRole('button', { name: en.projectsAndProducts.detail.addMetric }));
    const dialog = within(await screen.findByRole('dialog'));
    await dialog.findByRole('radio', { name: 'NPS' });
    expect(dialog.getByText('Source: Product Customer portal')).toBeInTheDocument();
    expect(dialog.getByRole('radio', { name: en.createMetric.noType })).toBeInTheDocument();
    expect(dialog.queryByRole('radio', { name: 'Legacy uptime' })).not.toBeInTheDocument();
    expect(dialog.getAllByRole('radio')).toHaveLength(2);
  });

  it('a linked metric on the product page', async () => {
    metrics = [NPS];
    await renderProduct('en', LEADER);

    const list = screen.getByRole('list', { name: en.projectsAndProducts.detail.metricsHeading });
    const row = await within(list).findByRole('listitem');
    expect(row).toHaveTextContent('Metric type: NPS');
    expect(within(row).getByRole('link', { name: en.nav.metricTypes })).toHaveAttribute(
      'href',
      '/metric-types',
    );
    expect(within(row).getByRole('button', { name: 'Threshold history: NPS' })).toBeVisible();
    expect(
      within(row).queryByRole('button', { name: 'Change threshold: NPS' }),
    ).not.toBeInTheDocument();
  });
});
