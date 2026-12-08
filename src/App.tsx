import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  BookOpen,
  Users,
  MessageSquare,
  User as UserIcon,
  Settings
} from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { generateId } from './lib/mediaUtils';
import { DEFAULT_FRAME_CONFIG, DEFAULT_NICKNAME_STYLE } from './lib/stylesRegistry';
import type { AppNotification, FriendRequest, UserPrivate, UserPublic } from './types';
import { AuthScreen } from './components/AuthScreen';
import { SettingsModal } from './components/SettingsModal';
import { ProfilePreviewModal } from './components/UserIdentity';
import { FeedTab } from './components/FeedTab';
import { ReadingRoomTab } from './components/ReadingRoomTab';
import { FriendsTab } from './components/FriendsTab';
import { MessagesTab } from './components/MessagesTab';
import { ProfileTab } from './components/ProfileTab';

// ============================================================================
// Error Boundary (Required for Firestore/React resilience)
// ============================================================================
class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
          <div className="max-w-md space-y-3 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Algo inesperado aconteceu
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {this.state.message || 'Recarregue a página para continuar.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-rose-500 px-5 py-2.5 text-xs font-semibold text-white"
            >
              Recarregar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

type MainTab = 'feed' | 'room' | 'friends' | 'messages' | 'profile';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [pendingSignupUsername, setPendingSignupUsername] = useState('');

  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [usersMap, setUsersMap] = useState<Record<string, UserPublic>>({});
  const [friendUids, setFriendUids] = useState<string[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [onlineUids, setOnlineUids] = useState<string[]>([]);

  const [activeTab, setActiveTab] = useState<MainTab>('feed');
  const [viewedProfileUid, setViewedProfileUid] = useState<string | null>(null);
  const [previewUserUid, setPreviewUserUid] = useState<string | null>(null);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('lj_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const wsRef = useRef<WebSocket | null>(null);

  // Sync Tailwind dark class globally
  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('lj_theme', themeMode);
  }, [themeMode]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (!user) {
        setCurrentUser(null);
      }
    });
    return unsub;
  }, []);

  // Ensure Firestore profile exists once verified
  useEffect(() => {
    if (!authReady || !fbUser || !fbUser.emailVerified) return;

    let cancelled = false;
    const ensureProfile = async () => {
      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists() && !cancelled) {
          const baseName = (
            pendingSignupUsername ||
            fbUser.displayName?.replace(/[^a-zA-Z0-9_.]/g, '') ||
            fbUser.email?.split('@')[0]?.replace(/[^a-zA-Z0-9_.]/g, '') ||
            `leitor_${fbUser.uid.slice(0, 5)}`
          ).slice(0, 24);
          let candidate = baseName.length >= 3 ? baseName : `leitor_${fbUser.uid.slice(0, 5)}`;
          let lower = candidate.toLowerCase();

          const claimCheck = await getDoc(doc(db, 'usernames', lower));
          if (claimCheck.exists()) {
            candidate = `${candidate.slice(0, 18)}_${fbUser.uid.slice(0, 4)}`;
            lower = candidate.toLowerCase();
          }

          await setDoc(doc(db, 'usernames', lower), {
            uid: fbUser.uid,
            username: candidate,
            createdAt: serverTimestamp()
          });

          const initialProfile: UserPublic = {
            uid: fbUser.uid,
            username: candidate,
            usernameLower: lower,
            nickname: fbUser.displayName || candidate,
            bio: '',
            bioImageUrl: '',
            avatarUrl: fbUser.photoURL || '',
            avatarShape: 'circle',
            avatarZoom: 1,
            avatarPosX: 0,
            avatarPosY: 0,
            bannerUrl: '',
            bannerZoom: 1,
            bannerPosX: 0,
            bannerPosY: 0,
            frameConfig: DEFAULT_FRAME_CONFIG,
            nicknameStyle: DEFAULT_NICKNAME_STYLE,
            tags: [],
            themeConfig: {
              mode: 'solid',
              solidColor: '',
              gradientStart: '#fda4af',
              gradientEnd: '#93c5fd',
              gradientAngle: 135,
              imageUrl: ''
            },
            friendCount: 0,
            visibility: 'public'
          };

          await setDoc(userRef, {
            ...initialProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });

          await setDoc(doc(db, 'users', fbUser.uid, 'private', 'info'), {
            uid: fbUser.uid,
            email: fbUser.email || '',
            themeMode,
            updatedAt: serverTimestamp()
          });
        }

        // Load private theme preference
        const privSnap = await getDoc(doc(db, 'users', fbUser.uid, 'private', 'info'));
        if (privSnap.exists() && !cancelled) {
          const priv = privSnap.data() as UserPrivate;
          if (priv.themeMode === 'dark' || priv.themeMode === 'light') {
            setThemeMode(priv.themeMode);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
      }
    };

    ensureProfile();
    return () => {
      cancelled = true;
    };
  }, [authReady, fbUser, pendingSignupUsername]);

  // Subscribe to current user, public users directory, friends, requests, notifications
  useEffect(() => {
    if (!authReady || !fbUser || !fbUser.emailVerified) return;
    const uid = fbUser.uid;

    const unsubMe = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const me = snap.data() as UserPublic;
          setCurrentUser(me);
          setUsersMap((prev) => ({ ...prev, [me.uid]: me }));
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), where('visibility', '==', 'public'), limit(200)),
      (snap) => {
        const next: Record<string, UserPublic> = {};
        for (const d of snap.docs) {
          const u = d.data() as UserPublic;
          next[u.uid] = u;
        }
        setUsersMap(next);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubFriends = onSnapshot(
      query(collection(db, 'users', uid, 'friends'), limit(200)),
      (snap) => {
        setFriendUids(snap.docs.map((d) => d.data().friendUid as string));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/friends`)
    );

    const unsubReqTo = onSnapshot(
      query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(50)),
      (snap) => {
        const incoming = snap.docs.map((d) => d.data() as FriendRequest);
        setRequests((prev) => {
          const outgoing = prev.filter((r) => r.fromUid === uid);
          const map = new Map<string, FriendRequest>();
          for (const r of [...outgoing, ...incoming]) map.set(r.id, r);
          return Array.from(map.values());
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    const unsubReqFrom = onSnapshot(
      query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(50)),
      (snap) => {
        const outgoing = snap.docs.map((d) => d.data() as FriendRequest);
        setRequests((prev) => {
          const incoming = prev.filter((r) => r.toUid === uid);
          const map = new Map<string, FriendRequest>();
          for (const r of [...incoming, ...outgoing]) map.set(r.id, r);
          return Array.from(map.values());
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('toUid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(40)
      ),
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as AppNotification));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    return () => {
      unsubMe();
      unsubUsers();
      unsubFriends();
      unsubReqTo();
      unsubReqFrom();
      unsubNotifs();
    };
  }, [authReady, fbUser]);

  // Global WebSocket for Live Presence, Reading Room Sync & Typing
  useEffect(() => {
    if (!currentUser?.uid) return;
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'presence:auth', uid: currentUser.uid }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === 'presence:list' && Array.isArray(msg.onlineUids)) {
            setOnlineUids(msg.onlineUids);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [currentUser?.uid]);

  const handleToggleTheme = async (mode: 'light' | 'dark') => {
    setThemeMode(mode);
    if (fbUser) {
      setDoc(
        doc(db, 'users', fbUser.uid, 'private', 'info'),
        {
          uid: fbUser.uid,
          email: fbUser.email || '',
          themeMode: mode,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      ).catch(() => {});
    }
  };

  const handleSendFriendRequest = async (toUid: string) => {
    if (!currentUser || toUid === currentUser.uid) return;
    const reqId = generateId('freq');
    try {
      await setDoc(doc(db, 'friendRequests', reqId), {
        id: reqId,
        fromUid: currentUser.uid,
        toUid,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      const nid = generateId('notif');
      await setDoc(doc(db, 'notifications', nid), {
        id: nid,
        toUid,
        fromUid: currentUser.uid,
        type: 'friend_request',
        targetId: currentUser.uid,
        previewText: `${currentUser.nickname} quer ser seu amigo`,
        read: false,
        createdAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'friendRequests');
    }
  };

  const handleStartDirectChat = async (targetUid: string) => {
    if (!currentUser || targetUid === currentUser.uid) return;
    try {
      const q = query(
        collection(db, 'conversations'),
        where('participantIds', 'array-contains', currentUser.uid),
        limit(50)
      );
      const snap = await getDocs(q);
      const existing = snap.docs
        .map((d) => d.data())
        .find(
          (c) =>
            c.type === 'direct' &&
            Array.isArray(c.participantIds) &&
            c.participantIds.length === 2 &&
            c.participantIds.includes(targetUid)
        );
      if (existing) {
        setActiveConvId(existing.id);
        setActiveTab('messages');
        return;
      }

      const convId = generateId('dm');
      await setDoc(doc(db, 'conversations', convId), {
        id: convId,
        type: 'direct',
        participantIds: [currentUser.uid, targetUid],
        createdBy: currentUser.uid,
        bgConfig: { mode: 'solid', color: '', imageUrl: '' },
        lastMessageText: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setActiveConvId(convId);
      setActiveTab('messages');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'conversations');
    }
  };

  const pendingUnreadCount = useMemo(() => {
    const reqCount = requests.filter(
      (r) => currentUser && r.toUid === currentUser.uid && r.status === 'pending'
    ).length;
    const notifCount = notifications.filter((n) => !n.read).length;
    return reqCount + notifCount;
  }, [requests, notifications, currentUser]);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
      </div>
    );
  }

  if (!fbUser || !fbUser.emailVerified) {
    return (
      <AuthScreen
        unverifiedUser={fbUser && !fbUser.emailVerified ? fbUser : null}
        onRefreshVerification={async () => {
          if (!auth.currentUser) return;
          await auth.currentUser.reload();
          setFbUser({ ...auth.currentUser } as FirebaseUser);
        }}
        onCancelPendingSignup={() => setFbUser(null)}
        onPendingUsernameSet={setPendingSignupUsername}
      />
    );
  }

  if (!currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-rose-500 border-t-transparent" />
      </div>
    );
  }

  const profileToShow =
    (viewedProfileUid && usersMap[viewedProfileUid]) || currentUser;

  const previewUser = previewUserUid ? usersMap[previewUserUid] || null : null;
  const isPreviewPending = Boolean(
    previewUser &&
      requests.some(
        (r) =>
          r.fromUid === currentUser.uid &&
          r.toUid === previewUser.uid &&
          r.status === 'pending'
      )
  );

  const navItems: { id: MainTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'feed', label: 'Início', icon: <Home className="h-5 w-5" /> },
    { id: 'room', label: 'Leitura', icon: <BookOpen className="h-5 w-5" /> },
    {
      id: 'friends',
      label: 'Amigos',
      icon: <Users className="h-5 w-5" />,
      badge: pendingUnreadCount
    },
    { id: 'messages', label: 'Mensagens', icon: <MessageSquare className="h-5 w-5" /> },
    { id: 'profile', label: 'Perfil', icon: <UserIcon className="h-5 w-5" /> }
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Single Top-Right Gear Button Only (No SyncRead, No LerJuntos, No Email Circle!) */}
      <div className="fixed right-4 top-3 z-40">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          title="Configurações"
          aria-label="Configurações"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white/90 text-slate-700 shadow-sm backdrop-blur-md transition hover:rotate-45 hover:text-rose-500 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-200"
        >
          <Settings className="h-5 w-5" />
        </button>
      </div>

      <div className="mx-auto flex max-w-7xl">
        {/* Desktop Sidebar Navigation (Clean, no brand banner or logo) */}
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col justify-between border-r border-slate-200 px-3 py-6 dark:border-slate-800 md:flex">
          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'profile') setViewedProfileUid(null);
                    setActiveTab(item.id);
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition whitespace-nowrap ${
                    active
                      ? 'bg-rose-500 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                        active ? 'bg-white text-rose-600' : 'bg-rose-500 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Viewport */}
        <main className="min-w-0 flex-1 px-3 pb-20 pt-4 sm:px-6 md:pb-6">
          {activeTab === 'feed' && (
            <FeedTab
              currentUser={currentUser}
              usersMap={usersMap}
              friendUids={friendUids}
              onlineUids={onlineUids}
              onPreviewUser={(uid) => setPreviewUserUid(uid)}
            />
          )}

          {activeTab === 'room' && (
            <ReadingRoomTab
              currentUser={currentUser}
              usersMap={usersMap}
              wsRef={wsRef}
              onPreviewUser={(uid) => setPreviewUserUid(uid)}
            />
          )}

          {activeTab === 'friends' && (
            <FriendsTab
              currentUser={currentUser}
              usersMap={usersMap}
              friendUids={friendUids}
              onlineUids={onlineUids}
              requests={requests}
              notifications={notifications}
              onPreviewUser={(uid) => setPreviewUserUid(uid)}
              onStartDirectChat={handleStartDirectChat}
              onSendFriendRequest={handleSendFriendRequest}
            />
          )}

          {activeTab === 'messages' && (
            <MessagesTab
              currentUser={currentUser}
              usersMap={usersMap}
              friendUids={friendUids}
              onlineUids={onlineUids}
              wsRef={wsRef}
              initialConvId={activeConvId}
              onPreviewUser={(uid) => setPreviewUserUid(uid)}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileTab
              profileUser={profileToShow}
              currentUser={currentUser}
              usersMap={usersMap}
              isFriend={friendUids.includes(profileToShow.uid)}
              hasPendingRequest={Boolean(
                requests.some(
                  (r) =>
                    r.fromUid === currentUser.uid &&
                    r.toUid === profileToShow.uid &&
                    r.status === 'pending'
                )
              )}
              onlineUids={onlineUids}
              onBack={
                viewedProfileUid && viewedProfileUid !== currentUser.uid
                  ? () => setViewedProfileUid(null)
                  : undefined
              }
              onPreviewUser={(uid) => setPreviewUserUid(uid)}
              onSendFriendRequest={handleSendFriendRequest}
              onStartDirectChat={handleStartDirectChat}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb Zone, >= 44px touch targets) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'profile') setViewedProfileUid(null);
                setActiveTab(item.id);
              }}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                active ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute right-3 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Global Profile Preview Card Modal */}
      <ProfilePreviewModal
        user={previewUser}
        currentUid={currentUser.uid}
        isFriend={Boolean(previewUser && friendUids.includes(previewUser.uid))}
        hasPendingRequest={isPreviewPending}
        isOnline={Boolean(previewUser && onlineUids.includes(previewUser.uid))}
        onClose={() => setPreviewUserUid(null)}
        onViewProfile={(uid) => {
          setViewedProfileUid(uid);
          setActiveTab('profile');
        }}
        onSendFriendRequest={handleSendFriendRequest}
        onMessageUser={handleStartDirectChat}
      />

      {/* Single Settings Gear Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        user={currentUser}
        currentEmail={fbUser.email || ''}
        themeMode={themeMode}
        onToggleTheme={handleToggleTheme}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MainApp />
    </AppErrorBoundary>
  );
}
