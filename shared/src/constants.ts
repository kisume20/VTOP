export const REACTION_TYPES = ['like', 'love', 'haha', 'wow', 'sad', 'angry'] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export const REACTION_META: Record<ReactionType, { label: string; emoji: string; color: string }> = {
  like: { label: 'Thích', emoji: '👍', color: '#1877F2' },
  love: { label: 'Yêu thích', emoji: '❤️', color: '#E41E3F' },
  haha: { label: 'Haha', emoji: '😆', color: '#F7B125' },
  wow: { label: 'Wow', emoji: '😮', color: '#F7B125' },
  sad: { label: 'Buồn', emoji: '😢', color: '#F7B125' },
  angry: { label: 'Phẫn nộ', emoji: '😡', color: '#E9710F' },
};

export const PRIVACY_LEVELS = ['public', 'friends', 'only_me'] as const;
export type PrivacyLevel = (typeof PRIVACY_LEVELS)[number];

export const USER_ROLES = ['user', 'creator', 'moderator', 'admin', 'super_admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PK_STATES = [
  'IDLE',
  'INVITING',
  'ACCEPTED',
  'PREPARING',
  'COUNTDOWN',
  'RUNNING',
  'FINISHING',
  'COMPLETED',
  'CANCELLED',
  'DISCONNECTED',
  'EXPIRED',
  'FAILED',
] as const;
export type PkState = (typeof PK_STATES)[number];

export const PK_MODES = ['1v1', '2v2', 'team', 'friend', 'matchmaking'] as const;
export type PkMode = (typeof PK_MODES)[number];

export const LIVE_CATEGORIES = [
  'Trò chuyện',
  'Âm nhạc',
  'Chơi game',
  'Tài năng',
  'Đời sống',
  'Ẩm thực',
  'Thể thao',
  'Học tập',
] as const;

export const POST_BG_PRESETS = [
  { id: 'none', label: 'Mặc định', bg: '', text: '' },
  { id: 'blue', label: 'Xanh dương', bg: '#1877F2', text: '#FFFFFF' },
  { id: 'crimson', label: 'Đỏ thẫm', bg: '#C62828', text: '#FFFFFF' },
  { id: 'emerald', label: 'Xanh lục', bg: '#1B5E20', text: '#FFFFFF' },
  { id: 'amber', label: 'Vàng ấm', bg: '#E65100', text: '#FFFFFF' },
  { id: 'charcoal', label: 'Đen nhám', bg: '#1C1E21', text: '#FFFFFF' },
  { id: 'teal', label: 'Xanh ngọc', bg: '#00695C', text: '#FFFFFF' },
] as const;
