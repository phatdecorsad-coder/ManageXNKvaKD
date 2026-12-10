export type RoleSelection = string | readonly string[];

export function hasRole(selection: RoleSelection, ...roles: string[]): boolean {
 return typeof selection === 'string'
  ? roles.includes(selection)
  : selection.some(role => roles.includes(role));
}
