import * as React from 'react';
import { AstraMark } from '@astra-spec/ui/primitives';
import {
  AstraInventoryButton,
  useAstraPublication,
} from './publication/AstraPublicationProvider';

/**
 * The inventory's entry in a MyST document outline: a theme renders it inside
 * `DocumentOutline`, after anything of its own. It reuses the markup and
 * utility classes of MyST's supporting-documents list, so it needs no styles,
 * and renders nothing on a page without a publication.
 */
export function AstraInventoryLink() {
  const publication = useAstraPublication();
  if (!publication) return null;
  return (
    <>
      <div className="my-4 text-sm leading-6 uppercase text-myst-text">
        Analysis
      </div>
      <ul className="flex flex-col gap-2 pl-0 text-sm leading-6 list-none text-myst-text-secondary">
        <li>
          <AstraInventoryButton className="no-underline flex self-center hover:text-myst-link">
            <AstraMark width="1.25rem" height="1.25rem" className="inline mr-2 shrink-0" />
            <span>ASTRA Inventory</span>
          </AstraInventoryButton>
        </li>
      </ul>
    </>
  );
}
