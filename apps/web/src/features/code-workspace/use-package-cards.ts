import { useCallback, useState } from 'react';
import { isPluginPackageFile } from '@galacean/artis-app-protocol';
import type { WorkResult, DocumentDescriptor } from '@galacean/artis-app-protocol';

export type Resource = NonNullable<WorkResult['pluginPackage']>;
export type PackageCard = { container: HTMLElement; document: DocumentDescriptor; resource: Resource };
export type MountPackage = (container: HTMLElement, document: DocumentDescriptor, resource: Resource) => () => void;

export function packageResource(document?: DocumentDescriptor | null): Resource | undefined {
  if (!document || !isPluginPackageFile(document.fileName ?? document.entry)) { return undefined; }
  const entry = document.files.find(file => file.path === document.entry);

  return entry && { hash: entry.sha256, size: entry.size };
}

/** Portals keep application controls inside the project provider, outside untrusted reader frames. */
export function usePackageCards() {
  const [cards, setCards] = useState<PackageCard[]>([]);
  const mount = useCallback<MountPackage>((container, document, resource) => {
    const card = { container, document, resource };

    setCards(current => [...current, card]);

    return () => setCards(current => current.filter(item => item !== card));
  }, []);

  return { mount, cards };
}
