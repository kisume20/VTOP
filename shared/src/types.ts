import type { PkMode, PkState, PrivacyLevel, ReactionType, UserRole } from './constants.js';

export interface UserSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  verified: boolean;
  role: UserRole;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  creatorLevel?: number;
  userLevel?: number;
  crownLevel?: number;
  crownEnabled?: boolean;
  crownLastFreeAt?: string | null;
}

export interface UserProfile extends UserSummary {
  email?: string;
  phone?: string | null;
  coverUrl: string | null;
  bio: string | null;
  location: string | null;
  work: string | null;
  education: string | null;
  website: string | null;
  socialLinks: Record<string, string>;
  birthYear: number | null;
  showOnlineStatus: boolean;
  showLiveHistory: boolean;
  showSupporterRank: boolean;
  friendCount: number;
  followerCount: number;
  followingCount: number;
  mutualFriendCount?: number;
  friendshipStatus?: 'none' | 'friends' | 'outgoing_request' | 'incoming_request';
  isFollowing?: boolean;
  isBlocked?: boolean;
  isMuted?: boolean;
  isRestricted?: boolean;
  createdAt: string;
}

export interface PostMedia {
  id: string;
  type: 'image' | 'video' | 'gif';
  url: string;
  thumbnailUrl?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface PollOption {
  id: string;
  text: string;
  votesCount: number;
  votedByMe?: boolean;
}

export interface PostItem {
  id: string;
  author: UserSummary;
  content: string;
  privacy: PrivacyLevel;
  backgroundPreset: string;
  feeling: string | null;
  location: string | null;
  linkUrl: string | null;
  linkTitle: string | null;
  linkDescription: string | null;
  media: PostMedia[];
  poll: { question: string; expiresAt: string | null; options: PollOption[]; totalVotes: number } | null;
  hashtags: string[];
  mentions: UserSummary[];
  sharedPost: PostItem | null;
  groupId: string | null;
  pageId: string | null;
  isPinned: boolean;
  isDraft: boolean;
  scheduledAt: string | null;
  reactionCounts: Record<ReactionType, number>;
  totalReactions: number;
  myReaction: ReactionType | null;
  commentsCount: number;
  sharesCount: number;
  isSaved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommentItem {
  id: string;
  postId: string;
  parentId: string | null;
  author: UserSummary;
  content: string;
  mediaUrl: string | null;
  mediaType: 'image' | 'gif' | null;
  reactionsCount: number;
  myReaction: ReactionType | null;
  repliesCount: number;
  replies?: CommentItem[];
  isEdited?: boolean;
  editCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoryItem {
  id: string;
  author: UserSummary;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  caption: string | null;
  textOverlay: string | null;
  sticker: string | null;
  musicTitle: string | null;
  privacy: PrivacyLevel;
  viewsCount: number;
  viewedByMe: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface ConversationItem {
  id: string;
  type: 'direct' | 'group';
  name: string | null;
  avatarUrl: string | null;
  participants: UserSummary[];
  lastMessage: MessageItem | null;
  unreadCount: number;
  isPinned: boolean;
  isArchived: boolean;
  isMuted: boolean;
  isRequest: boolean;
  updatedAt: string;
}

export interface MessageItem {
  id: string;
  clientMessageId?: string | null;
  conversationId: string;
  sender: UserSummary;
  type: 'text' | 'image' | 'video' | 'file' | 'voice' | 'sticker' | 'gif' | 'system' | 'call';
  content: string;
  mediaUrl: string | null;
  mediaName: string | null;
  replyToId: string | null;
  replyPreview?: { id: string; senderName: string; content: string } | null;
  reactions: Array<{ userId: string; emoji: string }>;
  isEdited: boolean;
  isRecalled: boolean;
  isPinned: boolean;
  deliveredAt: string | null;
  readBy: string[];
  createdAt: string;
}

export interface ReelItem {
  id: string;
  author: UserSummary;
  videoUrl: string;
  thumbnailUrl: string | null;
  description: string;
  hashtags: string[];
  musicTitle: string | null;
  textOverlay: string | null;
  durationSec: number;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  isLiked: boolean;
  isSaved: boolean;
  isFollowingAuthor: boolean;
  isDraft: boolean;
  processingStatus: 'ready' | 'processing' | 'failed';
  createdAt: string;
}

export interface LiveRoomItem {
  id: string;
  host: UserSummary;
  title: string;
  category: string;
  thumbnailUrl: string | null;
  status: 'live' | 'ended';
  viewerCount: number;
  peakViewerCount: number;
  totalHearts: number;
  totalGiftCoins: number;
  followerOnlyChat: boolean;
  slowChatSeconds: number;
  pinnedCommentId: string | null;
  coHosts: UserSummary[];
  activePkId: string | null;
  startedAt: string;
  endedAt: string | null;
}

export interface PkBattleState {
  id: string;
  mode: PkMode;
  state: PkState;
  durationSec: number;
  serverTimeMs: number;
  startedAtMs: number | null;
  endsAtMs: number | null;
  teamA: {
    roomId: string;
    host: UserSummary;
    score: number;
    winStreak?: number;
    topSupporters: Array<{ user: UserSummary; score: number }>;
  };
  teamB: {
    roomId: string;
    host: UserSummary;
    score: number;
    winStreak?: number;
    topSupporters: Array<{ user: UserSummary; score: number }>;
  };
  winnerTeam: 'A' | 'B' | 'DRAW' | null;
}

export interface GiftItem {
  id: string;
  code: string;
  name: string;
  icon: string;
  thumbnailUrl: string | null;
  coinPrice: number;
  pkScore: number;
  category: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'seasonal';
  animationType: 'float' | 'burst' | 'banner' | 'fullscreen';
  animationDurationMs: number;
  isAvailable: boolean;
  displayPriority: number;
}

export interface CoinPackage {
  id: string;
  code: string;
  name: string;
  coins: number;
  bonusCoins: number;
  priceVnd: number;
  badge: string | null;
  isActive: boolean;
}

export interface WalletLedgerEntry {
  id: string;
  type: 'topup' | 'gift_sent' | 'gift_received' | 'refund' | 'admin_adjustment' | 'payout_hold' | 'payout_released';
  amountCoins: number;
  balanceAfter: number;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  referenceId: string | null;
  description: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  actor: UserSummary | null;
  title: string;
  body: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}
