import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Ban,
  Camera,
  Coins,
  Compass,
  Edit3,
  MapPin,
  MessageCircle,
  Settings,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { PostItem, UserProfile } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, BottomSheet, Button, EmptyState, Input, LoadingIndicator, Tabs, TextArea } from '../components/ui';
import { PostCard } from '../components/domain/PostCard';
import { CrownBadge, CrownForgeModal } from '../components/domain/CrownBadge';
import { AvatarFrameModal, FRAME_STYLES } from '../components/domain/AvatarFrameModal';
import { apiRequest, uploadFiles } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { useChatDock } from '../context/ChatDockContext';
import { formatCoins } from '../lib/format';

export function ProfilePage() {
  const { username } = useParams();
  const navigate = useNavigate();
  const { user, refreshMe } = useAuth();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { openChatWithUser } = useChatDock();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [tab, setTab] = useState<'posts' | 'saved' | 'drafts'>('posts');
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [crownForgeOpen, setCrownForgeOpen] = useState(false);
  const [frameShopOpen, setFrameShopOpen] = useState(false);
  const [activeFrame, setActiveFrame] = useState<string>('none');

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [work, setWork] = useState('');

  const targetParam = username || user?.username;
  const isMe = !username || (user && (username === user.username || username === user.id));

  const load = async () => {
    if (!targetParam) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const pRes = await apiRequest<{ user: UserProfile }>(`/users/${targetParam}`, { skipDedup: true });
      setProfile(pRes.user);
      setDisplayName(pRes.user.displayName);
      setBio(pRes.user.bio || '');
      setLocation(pRes.user.location || '');
      setWork(pRes.user.work || '');

      const qs =
        tab === 'saved'
          ? 'saved=true'
          : tab === 'drafts'
            ? 'drafts=true'
            : `authorId=${pRes.user.id}`;
      const fRes = await apiRequest<{ posts: PostItem[] }>(`/feed?${qs}`, { skipDedup: true });
      setPosts(fRes.posts);
    } catch {
      setProfile(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [targetParam, tab]);

  if (!user && !username) {
    return (
      <AppShell>
        <div className="p-4">
          <EmptyState
            title="Trang cá nhân VTOP"
            description="Đăng nhập để quản lý hồ sơ, bài viết, ví VTOP Coin và trung tâm nhà sáng tạo."
            action={<Button onClick={() => navigate('/auth')}>Đăng nhập ngay</Button>}
          />
        </div>
        <CrownForgeModal
        open={crownForgeOpen}
        onClose={() => {
          setCrownForgeOpen(false);
          load();
        }}
      />
      <AvatarFrameModal
        open={frameShopOpen}
        onClose={() => setFrameShopOpen(false)}
        onEquipped={(frameId) => setActiveFrame(frameId)}
      />
    </AppShell>
    );
  }

  const handleUploadImage = async (field: 'avatarUrl' | 'coverUrl', e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    try {
      const files = await uploadFiles(e.target.files);
      if (files[0]) {
        await apiRequest('/users/me/profile', {
          method: 'PATCH',
          body: JSON.stringify({ [field]: files[0].url }),
        });
        await refreshMe();
        await load();
        showToast('Đã cập nhật ảnh thành công!', 'success');
      }
    } catch (err: any) {
      showToast(err.message || 'Cập nhật ảnh thất bại', 'error');
    }
  };

  const handleSaveProfile = async () => {
    const ok = await confirm({
      title: 'Lưu thay đổi hồ sơ?',
      description: 'Thông tin hiển thị trên trang cá nhân của bạn sẽ được cập nhật ngay lập tức.',
      confirmText: 'Lưu thay đổi',
      variant: 'primary',
    });
    if (!ok) return;
    try {
      await apiRequest('/users/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, bio, location, work }),
      });
      await refreshMe();
      await load();
      setEditOpen(false);
      showToast('Đã lưu thông tin cá nhân!', 'success');
    } catch (err: any) {
      showToast(err.message || 'Lưu thất bại', 'error');
    }
  };

  return (
    <AppShell>
      {loading ? (
        <LoadingIndicator />
      ) : !profile ? (
        <div className="p-4">
          <EmptyState title="Không tìm thấy người dùng" />
        </div>
      ) : (
        <>
          {/* Cover & Avatar */}
          <div className="vtop-elevated sm:mt-4 sm:rounded-2xl overflow-hidden pb-4">
            <div
              className="relative h-48 sm:h-56 overflow-hidden"
              style={{
                backgroundImage: profile.coverUrl
                  ? undefined
                  : 'linear-gradient(125deg, #0F172A 0%, #1E3A5F 50%, #176451 100%)',
              }}
            >
              {profile.coverUrl && <img src={profile.coverUrl} alt="Ảnh bìa" className="w-full h-full object-cover" />}
              {isMe && (
                <label className="absolute bottom-2.5 right-2.5 px-3 min-h-[38px] rounded-lg bg-black/65 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Camera className="w-4 h-4" /> Ảnh bìa
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadImage('coverUrl', e)} />
                </label>
              )}
            </div>

            <div className="px-4 -mt-12 relative">
              <div className="flex items-end justify-between">
                <div className="relative">
                  <Avatar
                    src={profile.avatarUrl}
                    name={profile.displayName}
                    size="xl"
                    verified={profile.verified}
                    className={`${FRAME_STYLES[activeFrame] || FRAME_STYLES.none} rounded-full`}
                  />
                  {isMe && (
                    <label className="absolute bottom-0 right-0 w-9 h-9 rounded-full vtop-surface-2 border vtop-border flex items-center justify-center cursor-pointer">
                      <Camera className="w-4 h-4" />
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadImage('avatarUrl', e)} />
                    </label>
                  )}
                </div>

                {isMe && (
                  <Button size="sm" variant="secondary" onClick={() => navigate('/settings')}>
                    <Settings className="w-4 h-4" /> Cài đặt
                  </Button>
                )}
              </div>

              <div className="mt-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-[22px] font-bold">{profile.displayName}</h1>
                  <CrownBadge
                    crownLevel={profile.crownLevel}
                    enabled={profile.crownEnabled}
                    userLevel={profile.userLevel || 1}
                    showLevel
                  />
                </div>
                <div className="text-[14px] vtop-muted">@{profile.username}</div>
                {profile.bio && <p className="text-[15px] mt-2">{profile.bio}</p>}
                {(profile.location || profile.work) && (
                  <div className="flex flex-wrap gap-3 mt-2 text-[14px] vtop-muted">
                    {profile.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-4 h-4" /> {profile.location}
                      </span>
                    )}
                    {profile.work && <span>💼 {profile.work}</span>}
                  </div>
                )}

                <div className="flex items-center gap-5 mt-3 text-[15px]">
                  <span>
                    <strong>{profile.friendCount}</strong> <span className="vtop-muted">bạn bè</span>
                  </span>
                  <span>
                    <strong>{profile.followerCount}</strong> <span className="vtop-muted">người theo dõi</span>
                  </span>
                  <span>
                    <strong>{profile.followingCount}</strong> <span className="vtop-muted">đang theo dõi</span>
                  </span>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap gap-2 mt-4">
                  {isMe ? (
                    <>
                      <Button className="flex-1" onClick={() => setEditOpen(true)}>
                        <Edit3 className="w-4 h-4" /> Chỉnh sửa trang cá nhân
                      </Button>
                      <Button variant="secondary" onClick={() => setCrownForgeOpen(true)}>
                        ♛ Vương Miện +{user?.crownLevel || 0}
                      </Button>
                      <Button variant="secondary" onClick={() => setFrameShopOpen(true)}>
                        ✨ Khung Avatar
                      </Button>
                      <Button variant="secondary" onClick={() => navigate('/wallet')}>
                        <Coins className="w-4 h-4 text-[#C88B2B]" /> {formatCoins(user?.coinBalance || 0)}
                      </Button>
                    </>
                  ) : (
                    <>
                      {profile.friendshipStatus === 'friends' ? (
                        <Button variant="secondary" className="flex-1" onClick={async () => { await apiRequest(`/users/${profile.id}/friend`, { method: 'DELETE' }); load(); }}>
                          <UserCheck className="w-4 h-4" /> Bạn bè
                        </Button>
                      ) : profile.friendshipStatus === 'incoming_request' ? (
                        <Button className="flex-1" onClick={async () => { await apiRequest(`/users/${profile.id}/friend-accept`, { method: 'POST' }); load(); }}>
                          Chấp nhận kết bạn
                        </Button>
                      ) : (
                        <Button className="flex-1" onClick={async () => { await apiRequest(`/users/${profile.id}/friend-request`, { method: 'POST' }); load(); }}>
                          <UserPlus className="w-4 h-4" /> {profile.friendshipStatus === 'outgoing_request' ? 'Đã gửi lời mời' : 'Thêm bạn bè'}
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        onClick={async () => {
                          await openChatWithUser(profile.id);
                        }}
                      >
                        <MessageCircle className="w-4 h-4" /> Nhắn tin
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label="Chặn người dùng"
                        onClick={async () => {
                          await apiRequest(`/users/${profile.id}/relation/block`, { method: 'POST' });
                          showToast('Đã chặn người dùng này');
                          navigate('/');
                        }}
                      >
                        <Ban className="w-4 h-4 text-[#F0445D]" />
                      </Button>
                    </>
                  )}
                </div>

                {/* Own Quick Menu Grid */}
                {isMe && (
                  <div className="grid grid-cols-2 gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => navigate('/creator')}
                      className="flex items-center gap-2.5 p-3 rounded-xl vtop-surface-2 font-semibold text-[14px] cursor-pointer"
                    >
                      <Sparkles className="w-5 h-5 text-[#176451]" /> Trung tâm sáng tạo
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/wallet')}
                      className="flex items-center gap-2.5 p-3 rounded-xl vtop-surface-2 font-semibold text-[14px] cursor-pointer"
                    >
                      <Coins className="w-5 h-5 text-[#C88B2B]" /> Ví VTOP Coin
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/community')}
                      className="flex items-center gap-2.5 p-3 rounded-xl vtop-surface-2 font-semibold text-[14px] cursor-pointer"
                    >
                      <Compass className="w-5 h-5 text-[#31A24C]" /> Nhóm, Page &amp; Sự kiện
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/rankings')}
                      className="flex items-center gap-2.5 p-3 rounded-xl vtop-surface-2 font-semibold text-[14px] cursor-pointer"
                    >
                      <Trophy className="w-5 h-5 text-[#E9710F]" /> Bảng xếp hạng
                    </button>
                    {['moderator', 'admin', 'super_admin'].includes(user?.role || '') && (
                      <button
                        type="button"
                        onClick={() => navigate('/admin')}
                        className="col-span-2 flex items-center justify-center gap-2 p-3 rounded-xl bg-[#176451]/12 text-[#176451] font-bold text-[15px] cursor-pointer"
                      >
                        <Shield className="w-5 h-5" /> Trang quản trị VTOP Admin
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Profile Tabs */}
          <Tabs
            tabs={
              isMe
                ? [
                    { id: 'posts', label: 'Bài viết' },
                    { id: 'saved', label: 'Đã lưu' },
                    { id: 'drafts', label: 'Bản nháp' },
                  ]
                : [{ id: 'posts', label: 'Bài viết' }]
            }
            activeId={tab}
            onChange={(id) => setTab(id as any)}
          />

          <div className="pt-2">
            {posts.length === 0 ? (
              <div className="p-4">
                <EmptyState title="Chưa có bài viết nào" />
              </div>
            ) : (
              posts.map((p) => (
                <PostCard
                  key={p.id}
                  post={p}
                  onUpdated={(u) => setPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                  onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
                />
              ))
            )}
          </div>

          <BottomSheet open={editOpen} onClose={() => setEditOpen(false)} title="Chỉnh sửa trang cá nhân">
            <div className="space-y-3">
              <Input label="Tên hiển thị" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              <TextArea label="Tiểu sử" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
              <Input label="Sống tại" value={location} onChange={(e) => setLocation(e.target.value)} />
              <Input label="Công việc" value={work} onChange={(e) => setWork(e.target.value)} />
              <Button fullWidth onClick={handleSaveProfile}>
                Lưu thay đổi
              </Button>
            </div>
          </BottomSheet>
        </>
      )}
      <CrownForgeModal
        open={crownForgeOpen}
        onClose={() => {
          setCrownForgeOpen(false);
          load();
        }}
      />
      <AvatarFrameModal
        open={frameShopOpen}
        onClose={() => setFrameShopOpen(false)}
        onEquipped={(frameId) => setActiveFrame(frameId)}
      />
    </AppShell>
  );
}
