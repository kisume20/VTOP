import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { PostItem } from '@vtop/shared';
import { AppShell } from '../components/layout/AppShell';
import { EmptyState, IconButton, LoadingIndicator } from '../components/ui';
import { PostCard } from '../components/domain/PostCard';
import { CommentSection } from '../components/domain/CommentSection';
import { apiRequest } from '../lib/api';

export function PostDetailPage() {
  const { postId } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState<PostItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!postId) return;
    apiRequest<{ post: PostItem }>(`/posts/${postId}`)
      .then((res) => setPost(res.post))
      .catch(() => setPost(null))
      .finally(() => setLoading(false));
  }, [postId]);

  return (
    <AppShell>
      <div className="vtop-surface border-b vtop-border px-2 py-2 flex items-center gap-2">
        <IconButton label="Quay lại" onClick={() => navigate(-1)}>
          <ArrowLeft className="w-5 h-5" />
        </IconButton>
        <h1 className="text-[18px] font-bold">Chi tiết bài viết</h1>
      </div>

      {loading ? (
        <LoadingIndicator />
      ) : !post ? (
        <div className="p-4">
          <EmptyState title="Không tìm thấy bài viết" />
        </div>
      ) : (
        <div>
          <PostCard post={post} onUpdated={setPost} onDeleted={() => navigate('/')} />
          <div className="vtop-surface p-4">
            <h2 className="text-[16px] font-bold mb-3">Bình luận</h2>
            <CommentSection postId={post.id} />
          </div>
        </div>
      )}
    </AppShell>
  );
}
