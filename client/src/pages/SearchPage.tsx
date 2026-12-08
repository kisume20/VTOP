import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { History, Trash2 } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Avatar, EmptyState, LoadingIndicator, SearchBar } from '../components/ui';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function SearchPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const [query, setQuery] = useState(params.get('q') || '');
  const [results, setResults] = useState<any>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      apiRequest<{ history: string[] }>('/search/history')
        .then((r) => setHistory(r.history))
        .catch(() => {});
    }
  }, [user?.id]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => {
      setLoading(true);
      setParams({ q }, { replace: true });
      apiRequest(`/search?q=${encodeURIComponent(q)}`, { skipDedup: true })
        .then(setResults)
        .finally(() => setLoading(false));
    }, 280);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <AppShell>
      <div className="vtop-surface border-b vtop-border p-3">
        <SearchBar value={query} onChange={setQuery} placeholder="Tìm người dùng, bài viết, LIVE, nhóm (hỗ trợ không dấu)..." />
      </div>

      <div className="p-3 space-y-3">
        {!query.trim() && history.length > 0 && (
          <div className="vtop-surface rounded-2xl border vtop-border p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-bold flex items-center gap-1.5">
                <History className="w-4 h-4" /> Tìm kiếm gần đây
              </span>
              <button
                type="button"
                onClick={async () => {
                  await apiRequest('/search/history', { method: 'DELETE' });
                  setHistory([]);
                }}
                className="text-[13px] text-[#F0445D] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {history.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setQuery(h)}
                  className="px-3 py-1.5 rounded-full vtop-surface-2 text-[14px] cursor-pointer"
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading && <LoadingIndicator />}

        {results && !loading && (
          <>
            {results.users.length > 0 && (
              <div className="vtop-surface rounded-2xl border vtop-border p-3.5 space-y-2">
                <h2 className="text-[16px] font-bold">Mọi người</h2>
                {results.users.map((u: any) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => navigate(`/profile/${u.username}`)}
                    className="w-full flex items-center gap-3 py-1.5 text-left cursor-pointer"
                  >
                    <Avatar src={u.avatarUrl} name={u.displayName} size="sm" verified={u.verified} />
                    <div>
                      <div className="text-[15px] font-bold">{u.displayName}</div>
                      <div className="text-[13px] vtop-muted">@{u.username}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {results.posts.length > 0 && (
              <div className="vtop-surface rounded-2xl border vtop-border p-3.5 space-y-2.5">
                <h2 className="text-[16px] font-bold">Bài viết</h2>
                {results.posts.map((p: any) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate(`/post/${p.id}`)}
                    className="w-full text-left p-2.5 rounded-xl vtop-surface-2 cursor-pointer"
                  >
                    <div className="text-[14px] font-bold">{p.author.displayName}</div>
                    <div className="text-[15px] line-clamp-2 mt-0.5">{p.content}</div>
                  </button>
                ))}
              </div>
            )}

            {results.groups.length > 0 && (
              <div className="vtop-surface rounded-2xl border vtop-border p-3.5 space-y-2">
                <h2 className="text-[16px] font-bold">Nhóm &amp; Cộng đồng</h2>
                {results.groups.map((g: any) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => navigate('/community')}
                    className="w-full text-left p-2 rounded-xl vtop-surface-2 cursor-pointer"
                  >
                    <div className="text-[15px] font-bold">{g.name}</div>
                    <div className="text-[13px] vtop-muted line-clamp-1">{g.description}</div>
                  </button>
                ))}
              </div>
            )}

            {results.users.length === 0 && results.posts.length === 0 && results.groups.length === 0 && (
              <EmptyState title="Không tìm thấy kết quả phù hợp" description="Thử nhập từ khóa khác (VTOP hỗ trợ tiếng Việt có dấu và không dấu)." />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
