/** Org settings tab ids (plain module: used by the server page and the client tabs). */
export const ORG_SETTINGS_TABS = [
  { id: 'general', label: 'General' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'screenshots', label: 'Screenshots' },
  { id: 'categories', label: 'Categories' },
  { id: 'holidays', label: 'Holidays' },
  { id: 'agent', label: 'Agent' },
] as const;
export type OrgSettingsTab = (typeof ORG_SETTINGS_TABS)[number]['id'];

export function isOrgSettingsTab(v: unknown): v is OrgSettingsTab {
  return ORG_SETTINGS_TABS.some((t) => t.id === v);
}
