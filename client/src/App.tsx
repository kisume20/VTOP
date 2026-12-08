import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { ChatDockProvider } from './context/ChatDockContext';
import { ConfirmProvider } from './context/ConfirmContext';
import { AuthModalProvider } from './context/AuthModalContext';
import { CallOverlay } from './components/domain/CallOverlay';
import { ChatDock } from './components/domain/ChatDock';
import { AuthModal } from './components/domain/AuthModal';
import { LoadingIndicator } from './components/ui';
import { HomePage } from './pages/HomePage';
import { AuthPage } from './pages/AuthPage';

// Route-level code splitting for fast mobile performance
const FriendsPage = lazy(() => import('./pages/FriendsPage').then((m) => ({ default: m.FriendsPage })));
const ReelsPage = lazy(() => import('./pages/ReelsPage').then((m) => ({ default: m.ReelsPage })));
const LivePage = lazy(() => import('./pages/LivePage').then((m) => ({ default: m.LivePage })));
const LiveRoomPage = lazy(() => import('./pages/LiveRoomPage').then((m) => ({ default: m.LiveRoomPage })));
const MessengerPage = lazy(() => import('./pages/MessengerPage').then((m) => ({ default: m.MessengerPage })));
const ChatPage = lazy(() => import('./pages/ChatPage').then((m) => ({ default: m.ChatPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const PostDetailPage = lazy(() => import('./pages/PostDetailPage').then((m) => ({ default: m.PostDetailPage })));
const SearchPage = lazy(() => import('./pages/SearchPage').then((m) => ({ default: m.SearchPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const WalletPage = lazy(() => import('./pages/WalletPage').then((m) => ({ default: m.WalletPage })));
const CreatorCenterPage = lazy(() => import('./pages/CreatorCenterPage').then((m) => ({ default: m.CreatorCenterPage })));
const CommunityPage = lazy(() => import('./pages/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const GamesPage = lazy(() => import('./pages/GamesPage').then((m) => ({ default: m.GamesPage })));
const RankingsPage = lazy(() => import('./pages/RankingsPage').then((m) => ({ default: m.RankingsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <SocketProvider>
            <ChatDockProvider>
              <ConfirmProvider>
                <AuthModalProvider>
                  <BrowserRouter>
                  <CallOverlay />
                  <ChatDock />
                  <AuthModal />
                <Suspense
                fallback={
                  <div className="vtop-shell justify-center">
                    <LoadingIndicator label="Đang tải VTOP..." />
                  </div>
                }
              >
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/friends" element={<FriendsPage />} />
                  <Route path="/reels" element={<ReelsPage />} />
                  <Route path="/live" element={<LivePage />} />
                  <Route path="/live/:roomId" element={<LiveRoomPage />} />
                  <Route path="/messages" element={<MessengerPage />} />
                  <Route path="/messages/:convId" element={<ChatPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/profile/:username" element={<ProfilePage />} />
                  <Route path="/post/:postId" element={<PostDetailPage />} />
                  <Route path="/search" element={<SearchPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/wallet" element={<WalletPage />} />
                  <Route path="/creator" element={<CreatorCenterPage />} />
                  <Route path="/community" element={<CommunityPage />} />
                  <Route path="/games" element={<GamesPage />} />
                  <Route path="/rankings" element={<RankingsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/admin" element={<AdminPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
                </BrowserRouter>
                </AuthModalProvider>
              </ConfirmProvider>
            </ChatDockProvider>
          </SocketProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
export default App;
