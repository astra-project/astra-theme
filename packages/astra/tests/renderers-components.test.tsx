import * as React from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import { indexResolvedAnalysis } from '@astra-spec/sdk/reports';
import type { GenericNode } from 'myst-common';
import { MyST } from 'myst-to-react';
import { describe, expect, it } from 'vitest';

import { AstraDataSources } from '../src/renderers/AstraDataSources';
import { AstraDecision } from '../src/renderers/AstraDecision';
import { AstraFinding } from '../src/renderers/AstraFinding';
import { AstraInlineRef } from '../src/renderers/AstraInlineRef';
import { AstraOutput } from '../src/renderers/AstraOutput';
import { AstraPriorInsight } from '../src/renderers/AstraPriorInsight';
import { AstraSubanalysis } from '../src/renderers/AstraSubanalysis';
import { AstraValue } from '../src/renderers/AstraValue';
import { makePublication, TEST_DOI } from './helpers/publication';
import { renderWithProviders } from './helpers/renderWithProviders';

function findingNode(children: GenericNode[]): GenericNode {
  return {
    type: 'div',
    class: 'astra-finding',
    identifier: 'finding-s8_consistent',
    data: {
      astra: {
        kind: 'finding',
        id: 's8_consistent',
        ref: 'findings.s8_consistent',
      },
    },
    children,
  };
}

/** The decisions of a Provenance dropdown: the lines of their paragraph. */
function decisionLines(
  provenance: Element | null,
): { text: string; trigger: Element | null }[] {
  const paragraph = provenance
    ?.querySelector('.astra-ref--decision')
    ?.closest('p');
  if (!paragraph) return [];
  const lines = [{ text: '', trigger: null as Element | null }];
  for (const child of paragraph.childNodes) {
    if (child.nodeName === 'BR') {
      lines.push({ text: '', trigger: null });
      continue;
    }
    const line = lines[lines.length - 1]!;
    line.text += child.textContent ?? '';
    if (child instanceof Element) {
      line.trigger ??= child.matches('.astra-ref-trigger')
        ? child
        : child.querySelector('.astra-ref-trigger');
    }
  }
  return lines;
}

function neutralHeading(value: string): GenericNode {
  return { type: 'heading', depth: 3, children: [{ type: 'text', value }] };
}

function neutralParagraph(value: string): GenericNode {
  return { type: 'paragraph', children: [{ type: 'text', value }] };
}

function neutralScope(scope: string): GenericNode {
  return {
    type: 'paragraph',
    children: [
      { type: 'emphasis', children: [{ type: 'text', value: `Scope: ${scope}` }] },
    ],
  };
}

describe('canonical SDK-backed ASTRA renderers', () => {
  it('sets a placed decision as the decision card, one view at a time, and falls back without canonical metadata', () => {
    const node: GenericNode = {
      type: 'div',
      class: 'astra-decision',
      identifier: 'decision-cov_source',
      data: {
        astra: {
          kind: 'decision',
          id: 'cov_source',
          ref: 'decisions.cov_source',
        },
      },
      children: [
        { type: 'text', key: 'neutral-decision', value: 'neutral decision' },
      ],
    };
    const { container, unmount } = renderWithProviders(
      <AstraDecision node={node} />,
      makePublication(),
    );
    // The island keeps the node's anchor and MySTRA class; astra-ui draws the card.
    const placed = container.querySelector('#decision-cov_source')!;
    expect(placed).toHaveClass(
      'astra-decision',
      'astra-placed',
      'astra-ui',
      'astra-isolate',
      'not-prose',
      'exclude-from-outline',
    );
    const card = placed.querySelector<HTMLElement>(
      ':scope > [data-slot="decision-card"]',
    )!;
    expect(card).toHaveAttribute('data-kind', 'decision');
    expect(card).toHaveAttribute('data-framed');
    expect(card.className).toBe('astra-record-preview');
    expect(
      within(card).getByRole('heading', { name: 'Covariance source' }),
    ).toBeVisible();
    // It opens on the rationale, and closes on what was selected.
    expect(
      screen.getByText('Analytic covariance is fastest and validated here.'),
    ).toBeVisible();
    expect(screen.queryByText('Jackknife')).toBeNull();
    expect(
      within(card).getByText(/^Selected: Analytic · \d+ options$/),
    ).toBeVisible();
    // The options take the rationale's place, the selected one marked.
    fireEvent.click(within(card).getByRole('button', { name: 'Options' }));
    expect(
      screen.queryByText('Analytic covariance is fastest and validated here.'),
    ).toBeNull();
    expect(screen.getByText('Analytic').closest('li')).toHaveAttribute(
      'data-selected',
    );
    expect(screen.getByText('Jackknife').closest('li')).toHaveAttribute(
      'data-unselected',
    );
    // Then every insight behind it, each opening its own preview.
    fireEvent.click(within(card).getByRole('button', { name: 'Evidence' }));
    expect(
      screen.getByRole('button', {
        name: 'Open prior insight details: KiDS S8 low',
      }),
    ).toHaveAttribute('aria-haspopup', 'dialog');

    unmount();
    renderWithProviders(
      <AstraDecision node={{ ...node, data: undefined }} />,
      makePublication(),
    );
    expect(screen.getByText('neutral decision')).toBeVisible();
  });

  it('honors a request universe independently of the page and keeps alternatives available', () => {
    const node = {
      type: 'div',
      class: 'astra-decision',
      data: {
        astra: {
          kind: 'decision',
          ref: 'decisions.cov_source',
          universe: 'universes.alternate',
        },
      },
    } as GenericNode;
    renderWithProviders(<AstraDecision node={node} />, makePublication());
    expect(screen.getByText(/^Selected: Jackknife · /)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByText('Jackknife').closest('li')).toHaveAttribute(
      'data-selected',
    );
    const analytic = screen.getByText('Analytic').closest('li');
    expect(analytic).toHaveAttribute('data-unselected');
    expect(analytic).not.toHaveAttribute('data-excluded');
  });

  it('prints why the author excluded an option, and marks no other', () => {
    const publication = makePublication();
    publication.document.analyses[0]!.decisions[0]!.options[1]!.excluded =
      'Too noisy with six bins.';
    publication.index = indexResolvedAnalysis(publication.document);
    const node = {
      type: 'div',
      class: 'astra-decision',
      data: { astra: { kind: 'decision', ref: 'decisions.cov_source' } },
    } as GenericNode;
    renderWithProviders(<AstraDecision node={node} />, publication);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const jackknife = screen.getByText('Jackknife').closest('li')!;
    expect(jackknife).toHaveAttribute('data-excluded');
    expect(jackknife).toHaveTextContent('Excluded.');
    expect(within(jackknife).getByText('Too noisy with six bins.')).toBeVisible();
    expect(screen.getByText('Analytic').closest('li')).not.toHaveAttribute(
      'data-excluded',
    );
  });

  it('keeps a per-reference universe through its preview and detail dialog', async () => {
    const node = {
      type: 'span',
      class: 'astra-ref astra-ref--output',
      data: {
        astra: {
          kind: 'output',
          ref: 'outputs.shear_plot',
          universe: 'universes.alternate',
        },
      },
      children: [
        { type: 'text', key: 'alternate-plot-label', value: 'alternate plot' },
      ],
    } as GenericNode;
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      makePublication(),
    );
    const trigger = container.querySelector('.astra-ref-trigger')!;
    fireEvent.focus(trigger);
    const preview = await screen.findByRole('dialog', {
      name: /Shear correlation plot output preview/i,
    });
    expect(preview.querySelector('img')).toHaveAttribute(
      'src',
      '/myst-assets/shear_plot-alternate.png',
    );
    fireEvent.click(trigger);
    const detail = await screen.findByRole('dialog', {
      name: 'Shear correlation plot',
    });
    expect(detail.querySelector('img')).toHaveAttribute(
      'src',
      '/myst-assets/shear_plot-alternate.png',
    );
  });

  it('keeps a pinned citation universe through nested output hover and details', async () => {
    const publication = makePublication();
    const finding = publication.document.analyses[0]!.findings[0]!;
    finding.evidence[0] = {
      ...finding.evidence[0]!,
      artifact: 'shear_plot#alternate',
      cites: ['shear_plot#alternate'],
      bindings: [
        {
          universe: 'universes.alternate',
          output: 'outputs.shear_plot',
          target_universe: 'universes.alternate',
          result: 'shear_plot#alternate',
        },
      ],
    };
    const node = {
      type: 'span',
      class: 'astra-ref astra-ref--finding',
      data: {
        astra: { kind: 'finding', ref: 'findings.s8_consistent' },
      },
      children: [
        { type: 'text', key: 'pinned-finding-label', value: 'the finding' },
      ],
    } as GenericNode;
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      publication,
    );
    fireEvent.focus(container.querySelector('.astra-ref-trigger')!);
    const findingPreview = await screen.findByRole('dialog', {
      name: /S8 consistent with Planck finding preview/i,
    });
    expect(findingPreview.querySelector('img')).toHaveAttribute(
      'src',
      '/myst-assets/shear_plot-alternate.png',
    );
    const outputTrigger = within(findingPreview).getByRole('button', {
      name: /Open output details: Shear correlation plot/i,
    });
    fireEvent.focus(outputTrigger);
    const outputPreview = await screen.findByRole('dialog', {
      name: /Shear correlation plot output preview/i,
    });
    expect(outputPreview.querySelector('img')).toHaveAttribute(
      'src',
      '/myst-assets/shear_plot-alternate.png',
    );
    fireEvent.click(outputTrigger);
    const detail = await screen.findByRole('dialog', {
      name: 'Shear correlation plot',
    });
    expect(detail.querySelector('img')).toHaveAttribute(
      'src',
      '/myst-assets/shear_plot-alternate.png',
    );
  });

  it('sets a placed finding as its preview card, over SDK prose', () => {
    const node: GenericNode = {
      type: 'div',
      class: 'astra-finding',
      identifier: 'finding-s8_consistent',
      data: {
        astra: {
          kind: 'finding',
          id: 's8_consistent',
          ref: 'findings.s8_consistent',
        },
      },
      children: [
        {
          type: 'heading',
          children: [{ type: 'text', value: 'S8 consistent with Planck' }],
        },
        {
          type: 'paragraph',
          children: [
            {
              type: 'text',
              value: 'Consistency holds across both binning choices.',
            },
          ],
        },
        {
          type: 'paragraph',
          children: [
            {
              type: 'emphasis',
              children: [
                { type: 'text', value: 'Scope: All tomographic bins.' },
              ],
            },
          ],
        },
      ],
    };
    const { container } = renderWithProviders(
      <AstraFinding node={node} />,
      makePublication(),
    );
    const placed = container.querySelector('#finding-s8_consistent')!;
    expect(placed).toHaveClass('astra-finding', 'astra-placed');
    const card = placed.querySelector('[data-slot="record-preview"]');
    expect(card).toHaveAttribute('data-kind', 'finding');
    expect(card).toHaveAttribute('data-framed');
    expect(
      screen.getByText(/consistent with the Planck 2018 value/),
    ).toBeVisible();
    expect(screen.getByText('All tomographic bins.')).toBeVisible();
    // The author places the figures of the page: the card names its evidence,
    // which previews and opens like any other reference.
    expect(placed.querySelector('img')).toBeNull();
    expect(
      screen.getByRole('button', {
        name: 'Open output details: Shear correlation plot',
      }),
    ).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('honours finding show/hide choices preserved by the neutral subtree', () => {
    const node: GenericNode = {
      type: 'div',
      class: 'astra-finding',
      identifier: 'finding-s8_consistent',
      data: {
        astra: {
          kind: 'finding',
          id: 's8_consistent',
          ref: 'findings.s8_consistent',
        },
      },
      children: [
        {
          type: 'heading',
          children: [
            {
              type: 'text',
              value:
                'The recovered S8 is consistent with the Planck 2018 value.',
            },
          ],
        },
      ],
    };

    renderWithProviders(<AstraFinding node={node} />, makePublication());
    expect(
      screen.getByText(/consistent with the Planck 2018 value/),
    ).toBeVisible();
    expect(screen.queryByText('All tomographic bins.')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Consistency holds across both binning choices.'),
    ).not.toBeInTheDocument();
  });

  it('shows the finding description the neutral subtree includes', () => {
    const publication = makePublication();
    const finding = publication.document.analyses[0]!.findings[0]!;
    finding.description = 'Consistency holds across both binning choices.';
    const { container } = renderWithProviders(
      <AstraFinding
        node={findingNode([
          neutralHeading(finding.claim),
          neutralParagraph(finding.description),
          neutralScope(finding.scope!),
        ])}
      />,
      publication,
    );
    expect(container.querySelector('.astra-finding')).toBeTruthy();
    expect(
      screen.getByText('Consistency holds across both binning choices.'),
    ).toBeVisible();
  });

  it('omits a finding description the neutral subtree hides', () => {
    const publication = makePublication();
    const finding = publication.document.analyses[0]!.findings[0]!;
    finding.description = 'Consistency holds across both binning choices.';
    const { container } = renderWithProviders(
      <AstraFinding
        node={findingNode([
          neutralHeading(finding.claim),
          neutralScope(finding.scope!),
        ])}
      />,
      publication,
    );
    expect(container.querySelector('.astra-finding')).toBeTruthy();
    expect(screen.getByText('All tomographic bins.')).toBeVisible();
    expect(
      screen.queryByText('Consistency holds across both binning choices.'),
    ).not.toBeInTheDocument();
  });

  it('uses the exact neutral finding when description visibility is ambiguous', () => {
    const publication = makePublication();
    const finding = publication.document.analyses[0]!.findings[0]!;
    finding.description = finding.claim;
    const { container } = renderWithProviders(
      <AstraFinding node={findingNode([neutralHeading(finding.claim)])} />,
      publication,
    );
    expect(container.querySelector('.astra-finding')).toBeNull();
    expect(container.querySelector('[data-slot="record-preview"]')).toBeNull();
    expect(screen.getByRole('heading')).toHaveTextContent(finding.claim);
  });

  it('preserves the neutral finding description when Markdown changes its text', () => {
    const publication = makePublication();
    const finding = publication.document.analyses[0]!.findings[0]!;
    finding.description =
      '[A &amp; B][guide]\n\n[guide]: https://example.test/guide';
    const { container } = renderWithProviders(
      <AstraFinding
        node={findingNode([
          neutralHeading(finding.claim),
          {
            type: 'paragraph',
            key: 'markdown-finding-description',
            children: [
              {
                type: 'link',
                key: 'markdown-finding-description-link',
                url: 'https://example.test/guide',
                children: [
                  {
                    type: 'text',
                    key: 'markdown-finding-description-link-text',
                    value: 'A & B',
                  },
                ],
              },
            ],
          },
        ])}
      />,
      publication,
    );
    expect(container.querySelector('.astra-finding')).toBeNull();
    expect(screen.getByRole('link', { name: 'A & B' })).toHaveAttribute(
      'href',
      'https://example.test/guide',
    );
  });

  it('drops the viewed universe clause from a finding scope', () => {
    const publication = makePublication();
    const finding = publication.document.analyses[0]!.findings[0]!;
    finding.scope = 'All tomographic bins, default universe.';
    renderWithProviders(
      <AstraFinding
        node={findingNode([
          neutralHeading(finding.claim),
          neutralScope(finding.scope),
        ])}
      />,
      publication,
    );
    expect(
      document.querySelector('.astra-finding .astra-record-preview__scope'),
    ).toHaveTextContent(/^All tomographic bins\.$/);
  });

  it('keeps a prior-insight quote paired with its own DOI evidence', () => {
    const publication = makePublication({ doi: TEST_DOI });
    const insight = publication.document.analyses[0]!.prior_insights[0]!;
    insight.evidence = [
      {
        quote: { exact: 'A quote from a different source.' },
      },
      {
        doi: TEST_DOI,
        quote: { exact: 'The quote from the cited paper.' },
      },
    ];
    const node: GenericNode = {
      type: 'admonition',
      class: 'astra-prior-insight',
      identifier: 'prior_insight-kids_s8_low',
      data: {
        astra: {
          kind: 'prior_insight',
          id: 'kids_s8_low',
          ref: 'prior_insights.kids_s8_low',
        },
      },
    };

    renderWithProviders(<AstraPriorInsight node={node} />, publication);
    expect(screen.getByText('The quote from the cited paper.')).toBeVisible();
    expect(
      screen.queryByText('A quote from a different source.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: TEST_DOI })).toHaveAttribute(
      'href',
      `https://doi.org/${TEST_DOI}`,
    );
  });

  it('uses RecordPreview/PreviewPopover for canonical inline records', async () => {
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--decision',
      data: {
        astra: {
          kind: 'decision',
          id: 'cov_source',
          ref: 'decisions.cov_source',
        },
      },
      children: [
        { type: 'text', key: 'covariance-choice', value: 'covariance choice' },
      ],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      makePublication(),
    );
    const trigger = container.querySelector('.astra-ref-trigger');
    expect(trigger).toBeTruthy();
    fireEvent.focus(trigger!);
    const preview = await screen.findByRole('dialog', {
      name: /Covariance source decision preview/i,
    });
    expect(preview).toHaveAttribute('data-slot', 'preview-popover');
    expect(preview.querySelector('[data-slot="record-preview"]')).toBeTruthy();
    expect(
      preview.querySelector('.astra-record-preview__relation-trigger'),
    ).toBeTruthy();
    expect(preview.querySelector('.astra-ref-trigger')).toBeNull();
    const portal = preview.closest('[data-slot="preview-popover-portal"]');
    // The portal inherits the page's tokens and scheme from the root.
    expect(portal).toHaveClass('astra-ui', 'astra-isolate');
    expect(portal).toHaveAttribute('data-entry-kind', 'record');
    expect(portal).not.toHaveAttribute('data-astra-color-scheme');
  });

  it('previews and opens the decision of an option reference', async () => {
    const option = (ref: string | undefined): GenericNode => ({
      type: 'span',
      class: 'astra-ref astra-ref--option',
      data: { astra: { kind: 'option', id: 'jackknife', ref } },
      children: [
        { type: 'text', key: 'option-text', value: 'a jackknife estimate' },
      ],
    });
    const { container, unmount } = renderWithProviders(
      <AstraInlineRef node={option('decisions.cov_source')} />,
      makePublication(),
    );
    expect(container).toHaveTextContent('a jackknife estimate');
    // The token keeps the colour of an option.
    expect(container.querySelector('.astra-ref--option')).toBeTruthy();
    const trigger = container.querySelector('.astra-ref-trigger');
    expect(trigger).toHaveAttribute('role', 'button');

    fireEvent.focus(trigger!);
    const preview = await screen.findByRole('dialog', {
      name: /Covariance source decision preview/i,
    });
    expect(preview.querySelector('[data-slot="record-preview"]')).toBeTruthy();

    fireEvent.keyDown(trigger!, { key: 'Enter' });
    expect(
      await screen.findByRole('dialog', { name: 'Covariance source' }),
    ).toBeVisible();
    unmount();

    // An option whose decision the publication does not hold stays a token.
    for (const ref of ['decisions.unknown', 'outputs.shear_plot', undefined]) {
      const orphan = renderWithProviders(
        <AstraInlineRef node={option(ref)} />,
        makePublication(),
      );
      expect(orphan.container).toHaveTextContent('a jackknife estimate');
      expect(orphan.container.querySelector('.astra-ref-trigger')).toBeNull();
      orphan.unmount();
    }
  });

  it('retains the released prior-insight preview label', async () => {
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--prior_insight',
      data: {
        astra: {
          kind: 'prior_insight',
          id: 'kids_s8_low',
          ref: 'prior_insights.kids_s8_low',
        },
      },
      children: [{ type: 'text', key: 'kids-result', value: 'KiDS result' }],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      makePublication(),
    );
    fireEvent.focus(container.querySelector('.astra-ref-trigger')!);
    const preview = await screen.findByRole('dialog', {
      name: /KiDS S8 low prior insight preview/i,
    });
    expect(
      preview.querySelector('.astra-record-preview__kind'),
    ).toHaveTextContent('Prior insight');
  });

  it('keeps the repository input path visible in its preview', async () => {
    const publication = makePublication();
    const input = publication.document.analyses[0]!.inputs[0]!;
    input.path = 'data/reconstruction.csv';
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--input',
      data: {
        astra: {
          kind: 'input',
          id: 'shear_catalog',
          ref: input.ref,
        },
      },
      children: [{ type: 'text', key: 'input-alias', value: 'catalog alias' }],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      publication,
    );
    fireEvent.focus(container.querySelector('.astra-ref-trigger')!);
    const preview = await screen.findByRole('dialog', {
      name: /Shear catalog input preview/i,
    });
    expect(preview).toHaveTextContent('data/reconstruction.csv');
    expect(preview).not.toHaveTextContent(
      'reconstruction.outputs.post_recon_catalog_lrg_full',
    );
  });

  it('retains the released decision overflow copy', async () => {
    const publication = makePublication();
    const analysis = publication.document.analyses[0]!;
    const source = analysis.prior_insights[0]!;
    const paths = [source.ref];
    for (let number = 2; number <= 4; number += 1) {
      const ref = `prior_insights.support_${number}`;
      analysis.prior_insights.push({
        ...source,
        ref: ref,
        label: `Supporting insight ${number}`,
      });
      paths.push(ref);
    }
    analysis.decisions[0]!.options[0]!.insights = paths;
    publication.index = indexResolvedAnalysis(publication.document);

    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--decision',
      data: {
        astra: {
          kind: 'decision',
          id: 'cov_source',
          ref: 'decisions.cov_source',
        },
      },
      children: [
        { type: 'text', key: 'overflow-decision', value: 'covariance choice' },
      ],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      publication,
    );
    fireEvent.focus(container.querySelector('.astra-ref-trigger')!);
    expect(
      await screen.findByText('+ 1 more in the decision panel'),
    ).toBeVisible();
  });

  it('opens one scoped detail dialog and preserves it through drill-down/back', async () => {
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--decision',
      data: {
        astra: {
          kind: 'decision',
          id: 'cov_source',
          ref: 'decisions.cov_source',
        },
      },
      children: [
        {
          type: 'text',
          key: 'covariance-detail-text',
          value: 'covariance choice',
        },
      ],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      makePublication({ doi: TEST_DOI }),
    );
    const trigger = container.querySelector<HTMLElement>('.astra-ref-trigger');
    expect(trigger).toHaveAttribute('role', 'button');
    expect(trigger?.firstElementChild).toHaveClass(
      'astra-ref',
      'astra-ref--decision',
    );

    fireEvent.click(trigger!);
    const decisionDialog = await screen.findByRole('dialog', {
      name: 'Covariance source',
    });
    const dialogScope = decisionDialog.parentElement;
    expect(dialogScope).toHaveClass('astra-ui', 'astra-isolate');
    expect(dialogScope?.closest('article')).toBeNull();
    expect(dialogScope).toHaveStyle({ display: 'contents' });
    expect(dialogScope).not.toHaveAttribute('data-astra-color-scheme');
    expect(decisionDialog.closest('.astra-ui')).toBe(dialogScope);
    expect(
      document.querySelectorAll('dialog[data-slot="dialog"]'),
    ).toHaveLength(1);

    fireEvent.click(
      within(decisionDialog).getByRole('button', {
        name: 'Open insight details: KiDS S8 low',
      }),
    );
    const insightDialog = await screen.findByRole('dialog', {
      name: 'KiDS S8 low',
    });
    expect(insightDialog).toBe(decisionDialog);
    expect(
      document.querySelectorAll('dialog[data-slot="dialog"]'),
    ).toHaveLength(1);
    expect(
      insightDialog.querySelector('.astra-dialog__crumb'),
    ).toHaveTextContent('Covariance source');

    fireEvent.click(
      // The insight's source control names the action, not the DOI; it opens the paper dialog.
      within(insightDialog).getByRole('button', {
        name: /Locate passage in paper|Open source paper/,
      }),
    );
    const paperDialog = await screen.findByRole('dialog', { name: TEST_DOI });
    expect(paperDialog).toBe(decisionDialog);
    expect(paperDialog.querySelector('.astra-dialog__crumb')).toHaveTextContent(
      'KiDS S8 low',
    );

    fireEvent.click(
      within(paperDialog).getByRole('button', {
        name: 'Back to previous record',
      }),
    );
    expect(await screen.findByRole('dialog', { name: 'KiDS S8 low' })).toBe(
      decisionDialog,
    );

    fireEvent.click(
      within(insightDialog).getByRole('button', {
        name: 'Back to previous record',
      }),
    );
    expect(
      await screen.findByRole('dialog', { name: 'Covariance source' }),
    ).toBe(decisionDialog);

    fireEvent.click(
      within(decisionDialog).getByRole('button', {
        name: 'Close decision details',
      }),
    );
    expect(
      screen.queryByRole('dialog', { name: 'Covariance source' }),
    ).not.toBeInTheDocument();
  });

  it('opens record details from the keyboard with Enter', async () => {
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--decision',
      data: {
        astra: {
          kind: 'decision',
          id: 'cov_source',
          ref: 'decisions.cov_source',
        },
      },
      children: [
        {
          type: 'text',
          key: 'keyboard-detail-text',
          value: 'covariance choice',
        },
      ],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      makePublication(),
    );

    fireEvent.keyDown(container.querySelector('.astra-ref-trigger')!, {
      key: 'Enter',
    });
    expect(
      await screen.findByRole('dialog', { name: 'Covariance source' }),
    ).toBeVisible();
  });

  it('keeps an analysis link as the direct popover trigger', async () => {
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--analysis',
      data: {
        astra: {
          kind: 'analysis',
          id: 'calibration',
          analysisKey: 'calibration',
          href: '/calibration',
        },
      },
      children: [
        {
          type: 'text',
          key: 'calibration-analysis',
          value: 'calibration analysis',
        },
      ],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      makePublication(),
    );
    const anchor = container.querySelector('a.astra-ref-anchor');
    expect(anchor).toHaveAttribute('href', '/calibration');
    expect(anchor).not.toHaveAttribute('role', 'button');
    expect(anchor?.parentElement?.classList.contains('astra-ref-trigger')).toBe(
      false,
    );
    expect(anchor).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.focus(anchor!);
    const preview = await screen.findByRole('dialog', {
      name: /Calibration analysis preview/i,
    });
    expect(
      preview.querySelector('.astra-record-preview__kind'),
    ).toHaveTextContent('Sub-analysis');
    expect(preview).toHaveTextContent('0 decisions · 0 outputs');
    expect(preview).not.toHaveTextContent('Shear calibration sub-analysis.');
  });

  it('previews a value while keeping MySTRA formatted children authoritative', async () => {
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--value astra-ref--metric',
      data: {
        astra: {
          kind: 'value',
          id: 'sigma8_metric',
          ref: 'outputs.sigma8_metric',
          type: 'metric',
          product: 'sigma8 metric',
          unit: 'dimensionless',
        },
      },
      children: [{ type: 'text', key: 'metric-value', value: '0.811 ± 0.012' }],
    };
    const { container } = renderWithProviders(
      <AstraValue node={node} />,
      makePublication(),
    );
    expect(container).toHaveTextContent('0.811 ± 0.012');
    const trigger = container.querySelector<HTMLElement>('.astra-ref-trigger');
    expect(trigger).toHaveAttribute('role', 'button');
    fireEvent.focus(trigger!);
    const preview = await screen.findByRole('dialog', {
      name: /sigma8 metric output preview/i,
    });
    expect(preview).toHaveTextContent('dimensionless');
    expect(preview).toHaveTextContent('The recovered sigma8.');
    expect(
      preview.closest('[data-slot="preview-popover-portal"]'),
    ).toHaveAttribute('data-entry-kind', 'value');
    expect(
      preview.closest('[data-slot="preview-popover-portal"]'),
    ).toHaveAttribute('data-value-product', '');

    fireEvent.keyDown(trigger!, { key: ' ' });
    expect(
      await screen.findByRole('dialog', { name: 'sigma8 metric' }),
    ).toBeVisible();
  });

  it('leaves a value inside a link to the link', () => {
    const value: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--value astra-ref--metric',
      data: {
        astra: {
          kind: 'value',
          id: 'sigma8_metric',
          ref: 'outputs.sigma8_metric',
          type: 'metric',
        },
      },
      children: [{ type: 'text', key: 'linked-value', value: '0.811' }],
    };
    const paragraph: GenericNode = {
      type: 'paragraph',
      key: 'linked-paragraph',
      children: [
        {
          type: 'link',
          key: 'linked',
          url: 'https://example.org/sigma8',
          children: [
            { type: 'text', key: 'before', value: 'a sigma8 of ' },
            value,
          ],
        },
        { type: 'text', key: 'between', value: ' and, read alone, ' },
        { ...value, key: 'alone' },
      ],
    };
    const { container } = renderWithProviders(
      <MyST ast={paragraph} />,
      makePublication(),
    );

    const link = container.querySelector('a')!;
    expect(link).toHaveAttribute('href', 'https://example.org/sigma8');
    expect(link).toHaveTextContent('a sigma8 of 0.811');
    // One control: the link. The value in it opens nothing of its own.
    expect(
      link.querySelector('.astra-ref, [role="button"], [tabindex]'),
    ).toBeNull();
    fireEvent.click(link);
    expect(screen.queryByRole('dialog')).toBeNull();

    // The same value outside the link is the reference it always was.
    const triggers = container.querySelectorAll('.astra-ref-trigger');
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toHaveAttribute('role', 'button');
    expect(triggers[0]).toHaveTextContent('0.811');
  });

  it('marks a value product only when the preview actually renders one', async () => {
    const publication = makePublication();
    publication.document.analyses[0]!.outputs[0]!.label = undefined;
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--value astra-ref--metric',
      data: {
        astra: {
          kind: 'value',
          id: 'sigma8_metric',
          ref: 'outputs.sigma8_metric',
          filter: 'tracer=elg1, recon=Pre',
          selection: 'alpha1_std',
        },
      },
      children: [
        { type: 'text', key: 'value-without-product', value: '0.0696' },
      ],
    };
    const { container } = renderWithProviders(
      <AstraValue node={node} />,
      publication,
    );
    fireEvent.focus(container.querySelector('.astra-ref-trigger')!);
    const preview = await screen.findByRole('dialog', {
      name: /sigma8_metric output preview/i,
    });
    expect(
      preview.closest('[data-slot="preview-popover-portal"]'),
    ).not.toHaveAttribute('data-value-product');
    expect(
      preview.querySelector('.astra-record-preview__selection span'),
    ).toHaveTextContent('tracer=elg1, recon=Pre');
  });

  it('renders only the transport-verified artifact URL in output previews', async () => {
    const node: GenericNode = {
      type: 'span',
      class: 'astra-ref astra-ref--output',
      data: {
        astra: {
          kind: 'output',
          id: 'shear_plot',
          ref: 'outputs.shear_plot',
        },
      },
      children: [{ type: 'text', key: 'shear-plot', value: 'shear plot' }],
    };
    const { container } = renderWithProviders(
      <AstraInlineRef node={node} />,
      makePublication(),
    );
    fireEvent.focus(container.querySelector('.astra-ref-trigger')!);
    const preview = await screen.findByRole('dialog', {
      name: /Shear correlation plot output preview/i,
    });
    const image = preview.querySelector('[data-slot="artifact-preview"] img');
    expect(image).toHaveAttribute('src', '/myst-assets/shear_plot.png');
    expect(image?.closest('[data-slot="artifact-preview"]')).toHaveAttribute(
      'data-compact',
    );

    fireEvent.click(container.querySelector('.astra-ref-trigger')!);
    const detail = await screen.findByRole('dialog', {
      name: 'Shear correlation plot',
    });
    expect(
      detail.querySelector('[data-slot="artifact-preview"] img'),
    ).toHaveAttribute('src', '/myst-assets/shear_plot.png');
  });

  it('recovers metric display parts and terminal source provenance', () => {
    const node: GenericNode = {
      type: 'div',
      class: 'astra-output astra-output--metric',
      identifier: 'output-sigma8_metric',
      data: {
        astra: {
          kind: 'output',
          id: 'sigma8_metric',
          ref: 'outputs.sigma8_metric',
        },
      },
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'strong',
              children: [{ type: 'text', value: 'sigma8 metric: ' }],
            },
            { type: 'text', value: '0.811' },
            { type: 'text', value: ' ± 0.012' },
            { type: 'text', value: ' dimensionless' },
          ],
        },
      ],
    };
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      makePublication(),
    );
    // astra-ui's metric, in an island of its own inside the stock block.
    const metric = container.querySelector(
      '.astra-output > .astra-ui [data-slot="artifact-preview"]',
    )!;
    expect(metric).toHaveAttribute('data-type', 'metric');
    expect(
      metric.querySelector('.astra-artifact__metric-label'),
    ).toHaveTextContent(/^sigma8 metric$/);
    expect(
      metric.querySelector('.astra-artifact__metric-value'),
    ).toHaveTextContent(/^0\.811$/);
    expect(
      metric.querySelector('.astra-artifact__metric-uncertainty'),
    ).toHaveTextContent('± 0.012');
    expect(
      metric.querySelector('.astra-artifact__metric-unit'),
    ).toHaveTextContent(/^dimensionless$/);
    expect(
      container.querySelector('.astra-output__provenance'),
    ).toHaveTextContent('shear_catalog');
  });

  it('keeps decision provenance without exposing direct inputs as source data', () => {
    const node: GenericNode = {
      type: 'div',
      class: 'astra-output astra-output--figure',
      identifier: 'output-shear_plot',
      data: {
        astra: {
          kind: 'output',
          id: 'shear_plot',
          ref: 'outputs.shear_plot',
        },
      },
    };
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      makePublication(),
    );
    const provenance = container.querySelector('.astra-output__provenance');
    expect(provenance).toHaveTextContent('Decisions (1)');
    expect(provenance).toHaveTextContent('Covariance source');
    expect(provenance).not.toHaveTextContent('Source data');
  });

  it('does not present an intermediate output as source data', () => {
    const publication = makePublication();
    publication.document.results[0]!.inputs = [
      { entry: 'shear_plot', result: 'shear_plot#default' },
    ];
    const node: GenericNode = {
      type: 'div',
      class: 'astra-output astra-output--metric',
      identifier: 'output-sigma8_metric',
      data: {
        astra: {
          kind: 'output',
          id: 'sigma8_metric',
          ref: 'outputs.sigma8_metric',
        },
      },
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'strong', children: [{ type: 'text', value: 'sigma8: ' }] },
            { type: 'text', value: '0.811' },
          ],
        },
      ],
    };
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      publication,
    );
    const provenance = container.querySelector('.astra-output__provenance');
    expect(provenance).toHaveTextContent('Covariance source');
    expect(provenance).not.toHaveTextContent('Source data');
    expect(provenance).not.toHaveTextContent('shear_plot');
  });

  it('keeps depth-first result provenance order and terminates cyclic branches', () => {
    const publication = makePublication();
    const analysis = publication.document.analyses[0]!;
    analysis.inputs.push({
      ref: 'inputs.second_catalog',
      path: 'data/second.csv',
      label: 'Second catalog',
      tags: [],
    });
    analysis.decisions.push(
      {
        ref: 'decisions.nested_method',
        label: 'Nested method',
        tags: [],
        options: [],
      },
      {
        ref: 'decisions.branch_method',
        label: 'Branch method',
        tags: [],
        options: [],
      },
    );
    analysis.outputs.push(
      {
        ref: 'outputs.nested_stage',
        label: 'Nested stage',
        type: 'data',
        format: 'json',
        tags: [],
        decisions: ['decisions.nested_method'],
      },
      {
        ref: 'outputs.second_branch',
        label: 'Second branch',
        type: 'data',
        format: 'json',
        tags: [],
        decisions: ['decisions.branch_method'],
      },
    );
    publication.document.results[0]!.inputs = [
      { entry: 'shear_plot', result: 'shear_plot#default' },
      { entry: 'second_branch', result: 'second_branch#default' },
    ];
    publication.document.results[1]!.inputs = [
      { entry: 'nested_stage', result: 'nested_stage#default' },
    ];
    publication.document.results.push(
      {
        id: 'nested_stage#default',
        output: 'outputs.nested_stage',
        universe: 'universes.default',
        places: [],
        inputs: [
          { entry: 'shear_catalog', input: 'inputs.shear_catalog' },
          { entry: 'loop', result: 'sigma8_metric#default' },
        ],
      },
      {
        id: 'second_branch#default',
        output: 'outputs.second_branch',
        universe: 'universes.default',
        places: [],
        inputs: [{ entry: 'second_catalog', input: 'inputs.second_catalog' }],
      },
    );
    publication.index = indexResolvedAnalysis(publication.document);
    const node = {
      type: 'div',
      class: 'astra-output astra-output--metric',
      data: {
        astra: { kind: 'output', ref: 'outputs.sigma8_metric' },
      },
      children: [],
    } as GenericNode;
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      publication,
    );
    const provenance = container.querySelector('.astra-output__provenance')!;
    // A paragraph of lines: the tokens' glyphs mark them, so it is not a list.
    expect(provenance.querySelector('ul, ol, li')).toBeNull();
    expect(
      decisionLines(provenance).map(
        (line) => line.trigger?.querySelector('.astra-ref--decision')?.textContent,
      ),
    ).toEqual(['◇Covariance source', '◇Nested method', '◇Branch method']);
    expect(
      [...provenance.querySelectorAll('.astra-ref--input')].map(
        (item) => item.textContent,
      ),
    ).toEqual(['▤shear_catalog', '▤second_catalog']);
  });

  it('uses a pinned result universe when showing upstream decision selections', () => {
    const publication = makePublication();
    publication.document.results[0]!.inputs = [
      { entry: 'shear_plot#alternate', result: 'shear_plot#alternate' },
    ];
    const node = {
      type: 'div',
      class: 'astra-output astra-output--metric',
      data: {
        astra: { kind: 'output', ref: 'outputs.sigma8_metric' },
      },
      children: [],
    } as GenericNode;
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      publication,
    );
    expect(
      decisionLines(
        container.querySelector('.astra-output__provenance'),
      ).map((line) => line.text),
    ).toEqual(['◇Covariance source: Jackknife']);
  });

  it('shows switch-only provenance decisions in the selected universe', () => {
    const publication = makePublication();
    const analysis = publication.document.analyses[0]!;
    analysis.outputs[0]!.inputs = [
      { entry: 'chosen', target: 'switches.chosen' },
    ];
    analysis.switches = [{
      ref: 'switches.chosen',
      decision: 'decisions.cov_source',
      cases: {
        analytic: { entry: 'analytic_data', target: 'outputs.analytic_data' },
        jackknife: { entry: 'jackknife_data', target: 'outputs.jackknife_data' },
      },
    }];
    for (const method of ['analytic', 'jackknife']) {
      analysis.outputs.push({
        ref: `outputs.${method}_data`,
        type: 'data', format: 'json', tags: [], decisions: [], inputs: [],
      });
      publication.document.results.push({
        id: `${method}_data`, output: `outputs.${method}_data`,
        places: [], inputs: [],
      });
    }
    publication.document.results.find((result) => result.id === 'sigma8_metric#default')!.inputs = [
      { entry: 'chosen', result: 'analytic_data' },
    ];
    publication.document.results.find((result) => result.id === 'sigma8_metric#alternate')!.inputs = [
      { entry: 'chosen', result: 'jackknife_data' },
    ];
    publication.index = indexResolvedAnalysis(publication.document);
    const node = {
      type: 'div', class: 'astra-output astra-output--metric',
      data: { astra: { kind: 'output', ref: 'outputs.sigma8_metric' } },
      children: [],
    } as GenericNode;
    for (const [universe, option] of [['default', 'Analytic'], ['alternate', 'Jackknife']]) {
      const { container, unmount } = renderWithProviders(
        <AstraOutput node={node} />,
        { ...publication, universe: `universes.${universe}` },
      );
      const provenance = container.querySelector('.astra-output__provenance');
      expect(provenance).toHaveTextContent('Decisions (1)');
      expect(provenance).toHaveTextContent('Covariance source');
      expect(decisionLines(provenance).map((line) => line.text)).toEqual([
        `◇Covariance source: ${option}`,
      ]);
      unmount();
    }
  });

  it.each(['Analytic', 'Jackknife'])(
    'keeps both pinned provenance options and the %s preview context',
    async (option) => {
      const publication = makePublication();
      publication.document.results[0]!.inputs = [
        { entry: 'shear_plot#default', result: 'shear_plot#default' },
        { entry: 'shear_plot#alternate', result: 'shear_plot#alternate' },
      ];
      const node = {
        type: 'div', class: 'astra-output astra-output--metric',
        data: { astra: { kind: 'output', ref: 'outputs.sigma8_metric' } },
        children: [],
      } as GenericNode;
      const { container } = renderWithProviders(<AstraOutput node={node} />, publication);
      const provenance = container.querySelector('.astra-output__provenance')!;
      expect(provenance).toHaveTextContent('Decisions (2)');
      const rows = decisionLines(provenance);
      expect(rows.map((row) => row.text)).toEqual([
        '◇Covariance source: Analytic', '◇Covariance source: Jackknife',
      ]);
      fireEvent.click(provenance.querySelector('summary')!);
      const trigger = rows.find((row) => row.text.endsWith(`: ${option}`))!.trigger!;
      fireEvent.focus(trigger);
      const preview = await screen.findByRole('dialog', { name: /Covariance source decision preview/i });
      expect(preview.querySelector('li[data-selected] strong')).toHaveTextContent(option);
      fireEvent.click(trigger);
      const detail = await screen.findByRole('dialog', { name: 'Covariance source' });
      expect(detail.querySelector('.astra-decision-options li[data-selected] strong')).toHaveTextContent(option);
    },
  );

  it('opens an inherited provenance decision in place, not at a guessed route', async () => {
    const publication = makePublication();
    const analysis = publication.document.analyses[0]!;
    const calibration = publication.document.analyses[1]!;
    calibration.decisions.push({
      ref: 'calibration.decisions.photo_z',
      tags: [],
      label: 'Photo-z calibration',
      options: [],
    });
    analysis.outputs[0]!.decisions = ['calibration.decisions.photo_z'];
    publication.index = indexResolvedAnalysis(publication.document);
    const node: GenericNode = {
      type: 'div',
      class: 'astra-output astra-output--metric',
      identifier: 'output-sigma8_metric',
      data: {
        astra: {
          kind: 'output',
          id: 'sigma8_metric',
          ref: 'outputs.sigma8_metric',
        },
      },
      children: [],
    };
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      publication,
    );
    const provenance = container.querySelector('.astra-output__provenance')!;
    fireEvent.click(provenance.querySelector('summary')!);
    expect(provenance).toHaveTextContent('via calibration');
    const reference = within(provenance as HTMLElement).getByText(
      'Photo-z calibration',
    );
    expect(reference.closest('a')).toBeNull();
    const trigger = reference.closest('.astra-ref-trigger')!;
    expect(trigger).toBeTruthy();
    fireEvent.click(trigger);
    expect(
      await screen.findByRole('dialog', { name: 'Photo-z calibration' }),
    ).toBeVisible();
  });

  it('lists authored decisions for an output without a result in its universe', () => {
    const publication = makePublication();
    publication.document.results = publication.document.results.filter(
      (result) => result.output !== 'outputs.shear_plot',
    );
    publication.index = indexResolvedAnalysis(publication.document);
    const node = {
      type: 'div',
      class: 'astra-output astra-output--figure',
      data: { astra: { kind: 'output', ref: 'outputs.shear_plot' } },
    } as GenericNode;
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      publication,
    );
    const provenance = container.querySelector('.astra-output__provenance');
    expect(provenance).toHaveTextContent('Decisions (1)');
    expect(provenance).toHaveTextContent('Covariance source');
    expect(decisionLines(provenance).map((line) => line.text)).toEqual([
      '◇Covariance source: Analytic',
    ]);
  });

  it('names source inputs that share a local id by their full refs', () => {
    const publication = makePublication();
    publication.document.analyses[1]!.inputs.push({
      ref: 'calibration.inputs.shear_catalog',
      path: 'calibration/shear.csv',
      tags: [],
    });
    publication.document.results[0]!.inputs.push({
      entry: 'calibration_catalog',
      input: 'calibration.inputs.shear_catalog',
    });
    publication.index = indexResolvedAnalysis(publication.document);
    const node = {
      type: 'div',
      class: 'astra-output astra-output--metric',
      data: { astra: { kind: 'output', ref: 'outputs.sigma8_metric' } },
      children: [],
    } as GenericNode;
    const { container } = renderWithProviders(
      <AstraOutput node={node} />,
      publication,
    );
    expect(
      [
        ...container.querySelectorAll(
          '.astra-output__provenance .astra-ref--input',
        ),
      ].map((item) => item.textContent),
    ).toEqual(['▤inputs.shear_catalog', '▤calibration.inputs.shear_catalog']);
  });

  it('preserves MySTRA data/report outputs as stock collapsed details', () => {
    const node: GenericNode = {
      type: 'details',
      class: 'myst-dropdown astra-output astra-output--data',
      open: false,
      identifier: 'output-catalog_summary',
      data: {
        astra: {
          kind: 'output',
          id: 'catalog_summary',
          ref: 'outputs.catalog_summary',
        },
      },
      children: [
        {
          type: 'summary',
          key: 'catalog-summary-title',
          children: [
            {
              type: 'text',
              key: 'catalog-summary-title-text',
              value: 'Catalog summary',
            },
          ],
        },
        {
          type: 'paragraph',
          key: 'catalog-summary-body',
          children: [
            {
              type: 'text',
              key: 'catalog-summary-body-text',
              value: 'Neutral tabular content',
            },
          ],
        },
      ],
    } as GenericNode;

    const { container } = renderWithProviders(
      <MyST ast={node} />,
      makePublication(),
    );
    const details = container.querySelector<HTMLDetailsElement>(
      'details.astra-output',
    );
    expect(details).toBeTruthy();
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')).toHaveTextContent(
      'Catalog summary',
    );
    expect(details).toHaveTextContent('Neutral tabular content');
    expect(details?.querySelector('.astra-output__provenance')).toBeNull();
  });

  it('keeps a registry as the stock table, each id as the reference of its record', async () => {
    const cell = (...children: GenericNode[]): GenericNode => ({
      type: 'tableCell',
      children,
    });
    const text = (value: string): GenericNode => ({ type: 'text', value });
    const registry: GenericNode = {
      type: 'table',
      class: 'astra-inputs',
      children: [
        {
          type: 'tableRow',
          children: [cell(text('Input')), cell(text('Description'))],
        },
        {
          type: 'tableRow',
          data: {
            astra: {
              kind: 'input',
              id: 'shear_catalog',
              ref: 'inputs.shear_catalog',
            },
          },
          children: [
            cell({ type: 'strong', children: [text('shear_catalog')] }),
            cell(text('Shear measurements.')),
          ],
        },
        // A row MySTRA could not join to a record stays as it was written.
        {
          type: 'tableRow',
          children: [
            cell({ type: 'strong', children: [text('unknown_catalog')] }),
            cell(text('Not in the analysis.')),
          ],
        },
      ],
    };
    const { container } = renderWithProviders(
      <AstraDataSources node={registry} />,
      makePublication(),
    );
    // Stock MyST renders the table; the dispatch class is not re-entered.
    const table = container.querySelector('table')!;
    expect(table).not.toHaveClass('astra-inputs');
    expect(table.querySelectorAll('tr')).toHaveLength(3);

    const reference = within(table).getByText('shear_catalog');
    expect(reference).toHaveClass(
      'astra-inline-reference',
      'astra-ref--input',
      'whitespace-nowrap',
    );
    expect(reference.closest('strong')).toBeNull();
    expect(reference.closest('tr')).toHaveTextContent('Shear measurements.');
    expect(within(table).getByText('unknown_catalog').tagName).toBe('STRONG');

    fireEvent.focus(reference.closest('.astra-ref-trigger')!);
    expect(
      await screen.findByRole('dialog', { name: /input preview/i }),
    ).toBeVisible();
  });

  it('sets a sub-analysis card from its analysisKey, linked to its page', () => {
    const card: GenericNode = {
      type: 'card',
      class: 'astra-subanalysis',
      identifier: 'analysis-calibration',
      data: {
        astra: {
          kind: 'analysis',
          id: 'calibration',
          analysisKey: 'calibration',
          href: '/calibration',
        },
      },
    };
    const { container } = renderWithProviders(
      <AstraSubanalysis node={card} />,
      makePublication(),
    );
    const placed = container.querySelector('#analysis-calibration')!;
    expect(placed).toHaveClass('astra-subanalysis', 'astra-placed');
    expect(
      placed.querySelector('[data-slot="record-preview"]'),
    ).toHaveAttribute('data-kind', 'analysis');
    expect(screen.getByRole('link', { name: 'Calibration' })).toHaveAttribute(
      'href',
      '/calibration',
    );
  });

  it('names an unlabelled sub-analysis card by its key', () => {
    const publication = makePublication();
    publication.document.analyses[1]!.label = '';
    const { container } = renderWithProviders(
      <AstraSubanalysis
        node={
          {
            type: 'card',
            class: 'astra-subanalysis',
            data: { astra: { kind: 'analysis', analysisKey: 'calibration' } },
          } as GenericNode
        }
      />,
      publication,
    );
    expect(
      within(container.querySelector<HTMLElement>('.astra-subanalysis')!).getByRole(
        'heading',
      ),
    ).toHaveTextContent(/^calibration$/);
  });

  it('delegates a failed subanalysis lookup to the full stock card node', () => {
    const node: GenericNode = {
      type: 'card',
      class: 'astra-subanalysis author-card',
      identifier: 'analysis-missing',
      title: 'Neutral calibration',
      children: [],
    } as GenericNode;
    const { container } = renderWithProviders(
      <AstraSubanalysis node={node} />,
      makePublication(),
    );
    expect(screen.getByText('Neutral calibration')).toBeVisible();
    expect(container.querySelector('.myst-card')).not.toHaveClass(
      'astra-subanalysis',
    );
  });

  it('falls back once, strips dispatch tokens, and preserves near-match author classes', () => {
    const node: GenericNode = {
      type: 'div',
      class: [
        'author-carrier',
        'not-astra-output',
        'astra-output',
        'astra-output--figure',
        'astra-output-ish',
      ],
      children: [
        {
          type: 'paragraph',
          key: 'fallback-paragraph',
          children: [
            {
              type: 'text',
              key: 'fallback-text',
              value: 'Neutral output remains readable',
            },
          ],
        },
      ],
    };

    const { container } = renderWithProviders(
      <MyST ast={node} />,
      makePublication(),
    );
    const fallback = container.querySelector('div.author-carrier');

    expect(screen.getByText('Neutral output remains readable')).toBeVisible();
    expect(fallback).toBeTruthy();
    expect(fallback).not.toHaveClass('astra-output');
    expect(fallback).not.toHaveClass('astra-output--figure');
    expect(fallback).toHaveClass('not-astra-output');
    expect(fallback).toHaveClass('astra-output-ish');
    expect(container.querySelectorAll('div.author-carrier')).toHaveLength(1);
  });
});
