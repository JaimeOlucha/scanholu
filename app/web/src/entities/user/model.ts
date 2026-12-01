export interface UserProfile {
  name: string;
  dni: string;
  city: string;
  company: string;
}

export interface UserSettings extends UserProfile {
  theme: 'system' | 'light' | 'dark';
  dateFmt: 'short' | 'long';
  pinHash?: string | null;
  pinSalt?: string | null;
  bioId?: string | null;
}

export interface AccountInfo {
  id: string;
  username: string;
  profile: Partial<UserProfile>;
  mode: 'local' | 'api';
}

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  name: '',
  dni: '',
  city: '',
  company: '',
  dateFmt: 'short',
  pinHash: null,
  pinSalt: null,
  bioId: null,
};

export function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  return parts.map((w) => w[0]).join('').toUpperCase() || '?';
}
