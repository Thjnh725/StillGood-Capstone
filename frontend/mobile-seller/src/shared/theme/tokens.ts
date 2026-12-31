// StillGood Design Tokens: Bách Hóa Xanh Green + Deal Yellow + Price Red.
// Hoàn toàn đồng bộ với frontend/web/styles/base.css & market.css.
export const colors = {
  // Brand
  primary: '#087F45',
  primaryHover: '#066B3A',
  primaryDark: '#066B3A',
  primaryDeep: '#044F2A',
  primarySoft: '#E6F7ED',
  primaryTint: '#F0FAF2',
  secondary: '#17A65B',

  // Accent & Deals (mydealz signature)
  accent: '#FFDA27',
  accentHover: '#F0CC14',
  accentSoft: '#FFF4C2',
  accentYellow: '#FFDA27',
  deal: '#FFDA27',
  dealDark: '#F0CC14',

  // Pricing & Discounts
  price: '#E53935',
  priceSoft: '#FEE2E2',
  discountRed: '#E53935',

  // Surfaces & text
  bg: '#F0FAF2',
  surface: '#FFFFFF',
  surface2: '#F7FAF8',
  text: '#1F2937',
  textMuted: '#4B5563',
  textLight: '#8A948E',
  border: '#E5E7EB',
  borderStrong: '#D1D5DB',

  // Feedback & Semantics
  danger: '#E53935',
  dangerSoft: '#FEE2E2',
  warning: '#D97706',
  warningSoft: '#FFF4C2',
  info: '#0284C7',
  infoSoft: '#E0F2FE',
  success: '#087F45',
  successSoft: '#E6F7ED',
  focus: '#17A65B',
} as const;

export const radius = {
  xs: 4,
  sm: 6,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

// Be Vietnam Pro typography
export const fonts = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semiBold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
  black: 'BeVietnamPro_800ExtraBold',
} as const;

// Expiry tone colors matching web CSS (.expiry--*)
export const toneColors = {
  unknown: { fg: '#4B5650', bg: '#EEF0EE', border: '#D5D9D6' },
  expired: { fg: '#FFFFFF', bg: '#D92D20', border: '#B42318' },
  urgent: { fg: '#FFFFFF', bg: '#D92D20', border: '#B42318' },
  soon: { fg: '#8A3F00', bg: '#FFF1DF', border: '#FED7AA' },
  approaching: { fg: '#6B5200', bg: '#FFF8CF', border: '#FEF08A' },
  normal: { fg: '#17603A', bg: '#E3F5E8', border: '#BBF7D0' },
} as const;
