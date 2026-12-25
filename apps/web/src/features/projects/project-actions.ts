
export const PROJECT_ACTIONS = [
  { id: 'rename', labelKey: 'projects:projectActions.rename', icon: 'edit' },
  { id: 'delete', labelKey: 'projects:projectActions.deleteItem', icon: 'trash' },
] as const;

export type ProjectAction = typeof PROJECT_ACTIONS[number]['id']
