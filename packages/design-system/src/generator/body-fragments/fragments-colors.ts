import type { DesignMdBodyFragment } from './types';

export const COLOR_BODY_FRAGMENTS: DesignMdBodyFragment[] = [
  {
    id: 'colors.primary-container-hierarchy',
    section: 'colors',
    bodyPresets: ['full'],
    requiredTokens: ['colors.primary'],
    weight: 4,
    render: () => 'Primary hierarchy: `primary` should carry the main action, selected navigation state, and strongest semantic emphasis. If `primary-container` exists, use it for hover, selected rows, or quiet emphasis where a full primary fill would overpower dense content.',
  },
  {
    id: 'colors.surface-system',
    section: 'colors',
    bodyPresets: ['full'],
    requiredTokens: ['colors.surface'],
    weight: 4,
    render: () => 'Surface system: `surface`, `surface-container-*`, and muted surface tokens should separate page background, cards, filter panels, dialogs, and table rows without inventing new gray values.',
  },
  {
    id: 'colors.semantic-status-consumption',
    section: 'colors',
    bodyPresets: ['full'],
    requiredTokens: ['colors.success'],
    weight: 5,
    render: () => 'Semantic status colors should appear through component tokens such as badges, alerts, chips, and row states so official lint does not report orphan colors.',
  },
  {
    id: 'colors.data-dense-contrast',
    section: 'colors',
    aesthetics: ['data-dense', 'high-contrast'],
    bodyPresets: ['full'],
    weight: 5,
    render: () => 'Dense data views should use contrast in layers: page surfaces first, row and panel separation second, and critical state color only for the decisions that need attention.',
  },
];
