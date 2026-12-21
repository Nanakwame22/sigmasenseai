export type AccessAction = 'read' | 'write' | 'delete';
export type AccessDomain = 'metrics' | 'projects' | 'reports' | 'team' | 'settings';

export interface DomainPermissions {
  read: boolean;
  write: boolean;
  delete: boolean;
}

export type PermissionMatrix = Record<AccessDomain, DomainPermissions>;

export interface AccessProfile {
  permissions: PermissionMatrix;
  canViewMetrics: boolean;
  canManageMetrics: boolean;
  canViewProjects: boolean;
  canManageProjects: boolean;
  canViewReports: boolean;
  canManageReports: boolean;
  canViewTeam: boolean;
  canManageTeam: boolean;
  canManageSettings: boolean;
}

const denyAll = (): PermissionMatrix => ({
  metrics: { read: false, write: false, delete: false },
  projects: { read: false, write: false, delete: false },
  reports: { read: false, write: false, delete: false },
  team: { read: false, write: false, delete: false },
  settings: { read: false, write: false, delete: false },
});

const ROLE_ALIASES: Record<string, string> = {
  org_leader: 'admin',
  process_owner: 'manager',
  team_member: 'analyst',
};

const ROLE_DEFAULTS: Record<string, PermissionMatrix> = {
  owner: {
    metrics: { read: true, write: true, delete: true },
    projects: { read: true, write: true, delete: true },
    reports: { read: true, write: true, delete: true },
    team: { read: true, write: true, delete: true },
    settings: { read: true, write: true, delete: true },
  },
  admin: {
    metrics: { read: true, write: true, delete: true },
    projects: { read: true, write: true, delete: true },
    reports: { read: true, write: true, delete: true },
    team: { read: true, write: true, delete: false },
    settings: { read: true, write: true, delete: false },
  },
  manager: {
    metrics: { read: true, write: true, delete: false },
    projects: { read: true, write: true, delete: false },
    reports: { read: true, write: true, delete: false },
    team: { read: true, write: false, delete: false },
    settings: { read: true, write: false, delete: false },
  },
  analyst: {
    metrics: { read: true, write: true, delete: false },
    projects: { read: true, write: false, delete: false },
    reports: { read: true, write: true, delete: false },
    team: { read: true, write: false, delete: false },
    settings: { read: false, write: false, delete: false },
  },
  viewer: {
    metrics: { read: true, write: false, delete: false },
    projects: { read: true, write: false, delete: false },
    reports: { read: true, write: false, delete: false },
    team: { read: true, write: false, delete: false },
    settings: { read: false, write: false, delete: false },
  },
};

const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';

export function getDefaultPermissions(role: string | null | undefined): PermissionMatrix {
  if (!role) return denyAll();
  const normalizedRole = ROLE_ALIASES[role] || role;
  const defaults = ROLE_DEFAULTS[normalizedRole];
  return defaults ? structuredClone(defaults) : denyAll();
}

export function normalizePermissions(
  role: string | null | undefined,
  overrides: Partial<Record<AccessDomain, Partial<DomainPermissions>>> | null | undefined,
): PermissionMatrix {
  const permissions = getDefaultPermissions(role);

  if (!overrides) return permissions;

  (Object.keys(permissions) as AccessDomain[]).forEach((domain) => {
    const domainOverrides = overrides[domain];
    if (!domainOverrides) return;

    (Object.keys(permissions[domain]) as AccessAction[]).forEach((action) => {
      const value = domainOverrides[action];
      if (isBoolean(value)) permissions[domain][action] = value;
    });
  });

  return permissions;
}

export function buildAccessProfile(
  role: string | null | undefined,
  overrides: Partial<Record<AccessDomain, Partial<DomainPermissions>>> | null | undefined,
): AccessProfile {
  const permissions = normalizePermissions(role, overrides);

  return {
    permissions,
    canViewMetrics: permissions.metrics.read,
    canManageMetrics: permissions.metrics.write,
    canViewProjects: permissions.projects.read,
    canManageProjects: permissions.projects.write,
    canViewReports: permissions.reports.read,
    canManageReports: permissions.reports.write,
    canViewTeam: permissions.team.read,
    canManageTeam: permissions.team.write,
    canManageSettings: permissions.settings.write,
  };
}
