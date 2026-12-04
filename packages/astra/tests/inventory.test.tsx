import * as React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider } from '@myst-theme/providers';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AstraInventoryButton,
  AstraPublicationProvider,
  type AstraPublication,
} from '../src/publication/AstraPublicationProvider';
import { AstraInventoryLink } from '../src/outline';
import { makePublication, publicationEnvelope } from './helpers/publication';
import type { GenericNode } from 'myst-common';

function Host({
  publication,
  mdast,
  labelled,
}: {
  publication?: AstraPublication;
  mdast?: GenericNode;
  labelled?: boolean;
}) {
  return (
    <article>
      <ThemeProvider theme={null} setTheme={() => undefined}>
        <AstraPublicationProvider publication={publication} mdast={mdast}>
          <AstraInventoryButton>
            {labelled ? 'ASTRA Inventory' : undefined}
          </AstraInventoryButton>
          <input aria-label="Reading notes" defaultValue="Keep my place" />
        </AstraPublicationProvider>
      </ThemeProvider>
    </article>
  );
}

function navigate(url: string) {
  act(() => {
    window.history.pushState(null, '', url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('publication inventory', () => {
  it('has no entry or inventory when the page has no publication', () => {
    navigate('/#astra-inventory');
    render(<Host />);
    expect(screen.queryByRole('link', { name: 'Inventory' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the inventory and restores reading from the header icon', async () => {
    navigate('/reports/demo?lang=en#methods');
    render(<Host publication={makePublication()} />);
    const notes = screen.getByRole('textbox');
    fireEvent.change(notes, { target: { value: 'Still reading' } });
    const opener = screen.getByRole('link', { name: 'Inventory' });
    opener.focus();
    fireEvent.click(opener);
    const inventory = await screen.findByRole('dialog', { name: 'Demo' });
    expect(inventory.closest('article')).toBeNull();
    expect(
      within(inventory).getByRole('heading', { name: 'Outputs' }),
    ).toBeVisible();
    expect(
      within(inventory).queryByRole('navigation', {
        name: 'Project hierarchy',
      }),
    ).toBeNull();
    expect(
      within(inventory).queryByRole('button', { name: 'Calibration' }),
    ).toBeNull();
    expect(
      within(inventory).getByRole('img', { name: 'Shear correlation plot' }),
    ).toHaveAttribute('src', '/myst-assets/shear_plot.png');
    fireEvent.click(
      within(inventory).getByRole('button', { name: 'Close inventory' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      window.location.pathname + window.location.search + window.location.hash,
    ).toBe('/reports/demo?lang=en#methods');
    expect(screen.getByRole('textbox')).toBe(notes);
    expect(notes).toHaveValue('Still reading');
    expect(opener).toHaveFocus();
  });

  it('switches universe assets client-side using the same publication', async () => {
    navigate('/#astra-inventory');
    render(<Host publication={makePublication()} />);
    const inventory = screen.getByRole('dialog', { name: 'Demo' });
    fireEvent.change(
      within(inventory).getByRole('combobox', { name: 'Universe' }),
      { target: { value: 'universes.alternate' } },
    );
    expect(
      within(inventory).getByRole('img', { name: 'Shear correlation plot' }),
    ).toHaveAttribute('src', '/myst-assets/shear_plot-alternate.png');
  });

  it('titles an unlabelled analysis by its key', () => {
    navigate('/#astra-inventory');
    const publication = makePublication();
    const calibration = publication.document.analyses[1]!;
    calibration.label = '';
    render(
      <Host publication={{ ...publication, activeAnalysis: calibration }} />,
    );
    expect(screen.getByRole('dialog', { name: 'calibration' })).toBeVisible();
  });

  it('opens a direct section link and follows browser navigation', async () => {
    navigate('/#astra-inventory-decisions');
    render(<Host publication={makePublication()} />);
    expect(screen.getByRole('dialog', { name: 'Demo' })).toBeVisible();
    navigate('/#introduction');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    navigate('/#astra-inventory');
    expect(screen.getByRole('dialog', { name: 'Demo' })).toBeVisible();
  });

  it('opens the sub-analysis named by the page publication from the labelled link', async () => {
    navigate('/calibration#main');
    const publication = makePublication();
    render(
      <Host
        labelled
        mdast={
          {
            type: 'div',
            class: 'astra-publication-bundle',
            data: {
              astraPublication: {
                ...publicationEnvelope(publication, {
                  activeAnalysisKey: 'calibration',
                }),
              },
            },
          } as GenericNode
        }
      />,
    );
    fireEvent.click(screen.getByRole('link', { name: /ASTRA Inventory/ }));
    const inventory = await screen.findByRole('dialog', {
      name: 'Calibration',
    });
    expect(screen.queryByRole('dialog', { name: 'Demo' })).toBeNull();
    expect(
      within(inventory).queryByRole('button', { name: /Covariance source/ }),
    ).toBeNull();
    fireEvent.click(
      within(inventory).getByRole('button', { name: 'Close inventory' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.location.pathname + window.location.hash).toBe(
      '/calibration#main',
    );
  });

  it('keeps the inventory open when a record detail is dismissed', async () => {
    navigate('/#astra-inventory');
    render(<Host publication={makePublication()} />);
    const inventory = screen.getByRole('dialog', { name: 'Demo' });
    fireEvent.click(
      within(inventory).getByRole('button', { name: /Covariance source/ }),
    );
    const detail = await screen.findByRole('dialog', {
      name: 'Covariance source',
    });
    fireEvent(detail, new Event('cancel', { cancelable: true }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Covariance source' }),
      ).toBeNull(),
    );
    expect(inventory).toBeVisible();
    fireEvent(inventory, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows the active analysis and clears old details on a page change', async () => {
    navigate('/#astra-inventory');
    const publication = makePublication();
    const { rerender } = render(<Host publication={publication} />);
    fireEvent.click(screen.getByRole('button', { name: /Covariance source/ }));
    await screen.findByRole('dialog', { name: 'Covariance source' });
    rerender(
      <Host
        publication={{
          ...publication,
          activeAnalysis: publication.document.analyses[1]!,
        }}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Calibration' })).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Covariance source' }),
      ).toBeNull(),
    );
    expect(
      screen.queryByRole('button', { name: /Covariance source/ }),
    ).toBeNull();
  });

  it('lists the inventory in the document outline only for a publication', async () => {
    const Outline = ({ publication }: { publication?: AstraPublication }) => (
      <ThemeProvider theme={null} setTheme={() => undefined}>
        <AstraPublicationProvider publication={publication}>
          <nav aria-label="Document outline">
            <AstraInventoryLink />
          </nav>
        </AstraPublicationProvider>
      </ThemeProvider>
    );
    const { unmount } = render(<Outline />);
    expect(screen.getByRole('navigation')).toBeEmptyDOMElement();
    unmount();

    navigate('/reports/demo');
    render(<Outline publication={makePublication()} />);
    const outline = screen.getByRole('navigation');
    expect(within(outline).getByText('Analysis')).toBeVisible();
    const entry = within(outline).getByRole('link', { name: 'ASTRA Inventory' });
    expect(entry).toHaveAttribute('href', '#astra-inventory');
    // The brand's mark, as decoration beside the label.
    expect(entry.querySelector('svg.astra-mark')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(entry);
    expect(await screen.findByRole('dialog', { name: 'Demo' })).toBeVisible();
  });
});
