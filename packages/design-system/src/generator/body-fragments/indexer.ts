import type {
  DesignMdBodyFragment,
  DesignMdBodyFragmentIndex,
} from './types';

/** Build an index for a collection of paragraph fragments to support repeated queries. */
export function createBodyFragmentIndex (fragments: DesignMdBodyFragment[]): DesignMdBodyFragmentIndex {
  return fragments.reduce<DesignMdBodyFragmentIndex>((index, fragment) => {
    add(index.bySection, fragment.section, fragment);
    fragment.surfaces?.forEach(surface => {
      add(index.bySurface, surface, fragment);
    });
    fragment.scenes?.forEach(scene => {
      add(index.byScene, scene, fragment);
    });
    fragment.aesthetics?.forEach(aesthetic => {
      add(index.byAesthetic, aesthetic, fragment);
    });
    fragment.tones?.forEach(tone => {
      add(index.byTone, tone, fragment);
    });

    return index;
  }, {
    bySection: new Map(),
    bySurface: new Map(),
    byScene: new Map(),
    byAesthetic: new Map(),
    byTone: new Map(),
  });
}

function add<K> (map: Map<K, DesignMdBodyFragment[]>, key: K, fragment: DesignMdBodyFragment): void {
  const existing = map.get(key);

  if (existing) {
    existing.push(fragment);

    return;
  }
  map.set(key, [fragment]);
}
