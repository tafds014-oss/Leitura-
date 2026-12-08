import React, { useMemo, useState } from 'react';
import { Search, UserPlus, Check, X, MessageCircle, Bell, Users } from 'lucide-react';
import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  increment
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatRelativeTime, generateId } from '../lib/mediaUtils';
import type { AppNotification, FriendRequest, UserPublic } from '../types';
import { AnimatedNickname, AvatarWithFrame } from './UserIdentity';

interface FriendsTabProps {
  currentUser: UserPublic;
  usersMap: Record<string, UserPublic>;
  friendUids: string[];
  onlineUids: string[];
  requests: FriendRequest[];
  notifications: AppNotification[];
  onPreviewUser: (uid: string) => void;
  onStartDirectChat: (uid: string) => void;
  onSendFriendRequest: (uid: string) => void;
}

export const FriendsTab: React.FC<FriendsTabProps> = ({
  currentUser,
  usersMap,
  friendUids,
  onlineUids,
  requests,
  notifications,
  onPreviewUser,
  onStartDirectChat,
  onSendFriendRequest
}) => {
  const [search, setSearch] = useState('');

  const incomingPending = useMemo(
    () => requests.filter((r) => r.toUid === currentUser.uid && r.status === 'pending'),
    [requests, currentUser.uid]
  );

  const outgoingPendingUids = useMemo(
    () =>
      new Set(
        requests
          .filter((r) => r.fromUid === currentUser.uid && r.status === 'pending')
          .map((r) => r.toUid)
      ),
    [requests, currentUser.uid]
  );

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^@/, '');
    if (!q) return [];
    return Object.values(usersMap)
      .filter(
        (u) =>
          u.uid !== currentUser.uid &&
          (u.usernameLower.includes(q) || u.nickname.toLowerCase().includes(q))
      )
      .slice(0, 20);
  }, [search, usersMap, currentUser.uid]);

  const friendsList = useMemo(
    () =>
      friendUids
        .map((uid) => usersMap[uid])
        .filter(Boolean)
        .sort((a, b) => {
          const aOn = onlineUids.includes(a.uid) ? 1 : 0;
          const bOn = onlineUids.includes(b.uid) ? 1 : 0;
          return bOn - aOn;
        }),
    [friendUids, usersMap, onlineUids]
  );

  const handleAccept = async (req: FriendRequest) => {
    try {
      await updateDoc(doc(db, 'friendRequests', req.id), {
        status: 'accepted',
        updatedAt: serverTimestamp()
      });
      await setDoc(doc(db, 'users', currentUser.uid, 'friends', req.fromUid), {
        friendUid: req.fromUid,
        createdAt: serverTimestamp()
      });
      await setDoc(doc(db, 'users', req.fromUid, 'friends', currentUser.uid), {
        friendUid: currentUser.uid,
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'users', currentUser.uid), {
        friendCount: increment(1),
        updatedAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'users', req.fromUid), {
        friendCount: increment(1),
        updatedAt: serverTimestamp()
      });
      const nid = generateId('notif');
      await setDoc(doc(db, 'notifications', nid), {
        id: nid,
        toUid: req.fromUid,
        fromUid: currentUser.uid,
        type: 'friend_accept',
        targetId: currentUser.uid,
        previewText: `${currentUser.nickname} aceitou sua solicitação de amizade!`,
        read: false,
        createdAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'friendRequests');
    }
  };

  const handleReject = async (req: FriendRequest) => {
    try {
      await updateDoc(doc(db, 'friendRequests', req.id), {
        status: 'rejected',
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${req.id}`);
    }
  };

  const handleMarkNotificationsRead = async () => {
    for (const n of notifications.filter((x) => !x.read)) {
      updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {});
    }
  };

  const handleDeleteNotification = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-20">
      {/* Search Users */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar usuário por @nome_de_usuario..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        {search.trim() && (
          <div className="mt-4 space-y-2">
            {searchResults.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Nenhum usuário encontrado com "{search}".
              </p>
            ) : (
              searchResults.map((u) => {
                const isFriend = friendUids.includes(u.uid);
                const isPending = outgoingPendingUids.has(u.uid);
                const isOnline = onlineUids.includes(u.uid);
                return (
                  <div
                    key={u.uid}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 p-3 dark:border-slate-800"
                  >
                    <div
                      onClick={() => onPreviewUser(u.uid)}
                      className="flex min-w-0 cursor-pointer items-center gap-3"
                    >
                      <AvatarWithFrame user={u} size="md" online={isOnline} showOnlineDot />
                      <div className="min-w-0">
                        <AnimatedNickname user={u} className="text-sm" />
                        <p className="truncate text-xs text-slate-500">@{u.username}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isFriend ? (
                        <button
                          type="button"
                          onClick={() => onStartDirectChat(u.uid)}
                          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Conversar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => onSendFriendRequest(u.uid)}
                          className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
                        >
                          {isPending ? <Check className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                          {isPending ? 'Solicitado' : 'Adicionar'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Incoming Friend Requests */}
      {incomingPending.length > 0 && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
            Solicitações de Amizade ({incomingPending.length})
          </h2>
          <div className="space-y-2.5">
            {incomingPending.map((req) => {
              const from = usersMap[req.fromUid];
              return (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 p-3 dark:border-slate-800"
                >
                  <div
                    onClick={() => onPreviewUser(req.fromUid)}
                    className="flex min-w-0 cursor-pointer items-center gap-3"
                  >
                    <AvatarWithFrame user={from} size="sm" />
                    <div className="min-w-0">
                      <AnimatedNickname user={from} className="text-sm" />
                      <p className="text-xs text-slate-400">@{from?.username || 'leitor'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAccept(req)}
                      className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Aceitar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(req)}
                      className="flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                    >
                      <X className="h-3.5 w-3.5" />
                      Recusar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Friends List with Online / Offline status */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Users className="h-4 w-4 text-rose-500" />
            Amigos (<span className="tabular-nums">{friendsList.length}</span>)
          </h2>
        </div>

        {friendsList.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">
            Você ainda não tem amigos adicionados. Use a busca acima para encontrar leitores!
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {friendsList.map((f) => {
              const online = onlineUids.includes(f.uid);
              return (
                <div
                  key={f.uid}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-slate-100 p-3 dark:border-slate-800"
                >
                  <div
                    onClick={() => onPreviewUser(f.uid)}
                    className="flex min-w-0 cursor-pointer items-center gap-3"
                  >
                    <AvatarWithFrame user={f} size="md" online={online} showOnlineDot />
                    <div className="min-w-0">
                      <AnimatedNickname user={f} className="truncate text-sm" />
                      <p className="truncate text-xs text-slate-400">
                        @{f.username} · {online ? '🟢 Online' : '⚫ Offline'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(f.uid)}
                    title="Enviar mensagem"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <MessageCircle className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Notifications */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Bell className="h-4 w-4 text-rose-500" />
            Notificações
          </h2>
          {notifications.some((n) => !n.read) && (
            <button
              type="button"
              onClick={handleMarkNotificationsRead}
              className="text-xs font-semibold text-rose-500 hover:underline"
            >
              Marcar tudo como lido
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">Nenhuma notificação recente.</p>
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => {
              const from = usersMap[n.fromUid];
              const labelMap: Record<AppNotification['type'], string> = {
                like: 'curtiu sua postagem',
                comment: 'comentou na sua postagem',
                reply: 'respondeu seu comentário',
                friend_request: 'enviou solicitação de amizade',
                friend_accept: 'aceitou sua solicitação de amizade',
                wiki_like: 'curtiu sua página de wiki',
                wiki_comment: 'comentou na sua wiki'
              };
              return (
                <div
                  key={n.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3 text-xs ${
                    n.read
                      ? 'border-slate-100 dark:border-slate-800'
                      : 'border-rose-200 bg-rose-50/50 dark:border-rose-900/40 dark:bg-rose-950/20'
                  }`}
                >
                  <div
                    onClick={() => onPreviewUser(n.fromUid)}
                    className="flex min-w-0 cursor-pointer items-center gap-2.5"
                  >
                    <AvatarWithFrame user={from} size="xs" />
                    <div className="min-w-0">
                      <p className="text-slate-800 dark:text-slate-200">
                        <AnimatedNickname user={from} className="text-xs" />{' '}
                        <span>{labelMap[n.type]}</span>
                      </p>
                      {n.previewText && (
                        <p className="truncate text-[11px] text-slate-400">{n.previewText}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="tabular-nums text-[11px] text-slate-400">
                      {formatRelativeTime(n.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteNotification(n.id)}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
