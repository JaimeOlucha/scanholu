export type SignatureKind = 'firma' | 'sello';

export interface SignatureRecord {
  id: string;
  owner: string;
  kind: SignatureKind;
  label: string;
  dataUrl: string;
  ratio: number;
  createdAt: number;
  updatedAt: number;
  isDefault: boolean;
  sync?: 'local' | 'pending' | 'synced';
}

export interface StampSpec {
  name: string;
  sub: string;
  extra: string;
  shape: 'rect' | 'round';
  color: string;
}

export const SIG_COLORS = ['#151515', '#1D3A8F', '#2446C7'] as const;
export const STAMP_COLORS = ['#2A44B5', '#B3261E', '#151515'] as const;
export const TEXT_COLORS = ['#111111', '#1D3A8F', '#B3261E'] as const;

export const SIGNATURE_FONTS = [
  { id: 'Caveat', label: 'Natural' },
  { id: 'Homemade Apple', label: 'Manuscrita' },
  { id: 'Allura', label: 'Elegante' },
  { id: 'Mrs Saint Delafield', label: 'Clásica' },
  { id: 'La Belle Aurore', label: 'Rápida' },
] as const;
