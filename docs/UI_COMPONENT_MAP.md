# VTOP — UI Component Map

## Layout & Navigation Shell
- `AppShell` (`client/src/components/layout/AppShell.tsx`) — Strict mobile-only centered container (`max-width: 600px`), safe-area padding, no desktop sidebar.
- `Header` (`client/src/components/ui/Header.tsx`) — Sticky top bar with VTOP logo, Search, Messenger (unread badge), Notifications (unread badge).
- `BottomNavigation` (`client/src/components/ui/BottomNavigation.tsx`) — 5 tabs: Trang chủ, Bạn bè, Reels, LIVE, Cá nhân.

## Core Design System (`client/src/components/ui/`)
- `Button`, `IconButton`
- `Avatar`, `AvatarGroup`
- `Input`, `TextArea`, `SearchBar`
- `Checkbox`, `Radio`, `Switch`
- `Tabs`
- `Dropdown`, `Popover`, `Tooltip`, `ContextMenu`
- `BottomSheet`, `Modal`, `Dialog`
- `Toast`
- `Skeleton`, `LoadingIndicator`, `EmptyState`, `ErrorState`

## Domain Components (`client/src/components/domain/`)
- `MediaViewer`, `VideoPlayer`, `ImageGallery`
- `UserCard`, `PostCard`, `PostComposer`, `CommentSection`
- `ChatBubble`, `CallOverlay`
- `StoryBar`, `StoryViewer`, `StoryCreator`
- `GiftPanel`, `GiftAnimationOverlay`, `GiftItem`
- `LiveCard`, `PKProgressBar`, `CoinDisplay`
- `ReportSheet`
