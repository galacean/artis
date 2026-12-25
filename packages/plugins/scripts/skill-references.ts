import {
  createUIAgentAction,
  uiAgentActionTypes,
  validateUIAgentResponse,
} from '../src/ui-design/server/action-registry.js';
import type { UIAgentActionType } from '../src/ui-design/server/action-registry.js';

const examples: Record<UIAgentActionType, Record<string, unknown>> = {
  resolve_request: { decision: 'ready', summary: 'A desktop page for a ceramics workshop.' },
  plan_page: {
    title: 'Ceramics workshop', summary: 'Introduce a class and show upcoming dates.',
    sections: [{ id: 'schedule', title: 'Upcoming classes', description: 'Show class dates and times.' }],
    imageNeeds: [],
  },
  define_design_system: {
    definition: {
      name: 'Clay', description: 'A catalog for a ceramics studio.',
      colors: { strategy: 'tonalSpot', primary: '#903B24' },
      typography: { tone: 'warm', expression: 'balanced', reading: 'interface' },
      cornerRadius: 'subtle', density: 'comfortable', productSurface: 'marketing',
      visualDirection: { tone: 'warm', material: 'Clay', imagery: 'Studio photos', keywords: ['handmade'], avoid: ['gloss'] },
      coreModules: ['Schedule'],
    },
  },
  define_image_prompt: { prompt: 'A ceramics class booking page with a clay-red heading and a two-column schedule.' },
  write_html_chunk: { content: '<main><h1>Upcoming classes</h1><p>Saturday at 10 am</p></main>', done: true },
  complete_html: {},
};

export function skillReferences (): Map<string, string> {
  const actions = uiAgentActionTypes.map(type => {
    const example = examples[type];

    validateUIAgentResponse(type, example);

    return { type, responseSchema: createUIAgentAction('example', type, 1).responseSchema, example };
  });

  return new Map([
    ['ui-design/references/actions.json', JSON.stringify({ actions }, null, 2) + '\n'],
  ]);
}
