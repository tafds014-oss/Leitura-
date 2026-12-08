import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Heart,
  MessageCircle,
  Trash2,
  Plus,
  Image as ImageIcon,
  Video,
  Mic,
  Square,
  X,
  Users,
  BookOpen,
  UserPlus,
  Check
} from 'lucide-react';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  increment
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { fileToCompactDataUrl, formatRelativeTime, generateId } from '../lib/mediaUtils';
import {
  DEFAULT_FRAME_CONFIG,
  DEFAULT_NICKNAME_STYLE,
  FONT_CATALOG,
  FRAME_CATALOG,
  TAG_ANIMATIONS,
  TEXT_ANIMATIONS,
  ensureFontLoaded
} from '../lib/stylesRegistry';
import type {
  PersonalTag,
  Post,
  PostComment,
  UserPublic,
  WikiMediaItem,
  WikiPage
} from '../types';
import { AnimatedNickname, AnimatedTagsRow, AvatarWithFrame } from './UserIdentity';
import { ColorSpectrumPicker } from './ColorSpectrumPicker';
import { SearchableStyleSelect } from './SearchableStyleSelect';

interface ProfileTabProps {
  profileUser: UserPublic;
  currentUser: UserPublic;
  usersMap: Record<string, UserPublic>;
  isFriend: boolean;
  hasPendingRequest: boolean;
  onlineUids: string[];
  onBack?: () => void;
  onPreviewUser: (uid: string) => void;
  onSendFriendRequest: (uid: string) => void;
  onStartDirectChat: (uid: string) => void;
}

export const ProfileTab: React.FC<ProfileTabProps> = ({
  profileUser,
  currentUser,
  usersMap,
  isFriend,
  hasPendingRequest,
  onlineUids,
  onBack,
  onPreviewUser,
  onSendFriendRequest,
  onStartDirectChat
}) => {
  const isMe = profileUser.uid === currentUser.uid;
  const [subTab, setSubTab] = useState<'posts' | 'wiki' | 'likes'>('posts');
  const [userPosts, setUserPosts] = useState<Post[]>([]);
  const [wikis, setWikis] = useState<WikiPage[]>([]);
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [profileFriendUids, setProfileFriendUids] = useState<string[]>([]);

  // Edit Profile Modal (Organized, compact, tabbed — NO gear icon)
  const [editOpen, setEditOpen] = useState(false);
  const [editSection, setEditSection] = useState<'info' | 'nick' | 'frame' | 'theme'>('info');
  const [draft, setDraft] = useState<UserPublic>(profileUser);
  const [newTagText, setNewTagText] = useState('');
  const [newTagFont, setNewTagFont] = useState('Plus Jakarta Sans');
  const [newTagTextColor, setNewTagTextColor] = useState('#ffffff');
  const [newTagBgColor, setNewTagBgColor] = useState('#f43f5e');
  const [newTagGlowColor, setNewTagGlowColor] = useState('#fb7185');
  const [newTagNeon, setNewTagNeon] = useState(true);
  const [newTagAnim, setNewTagAnim] = useState(TAG_ANIMATIONS[1]?.id || TAG_ANIMATIONS[0].id);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Wiki Editor Modal + Unsaved Draft Confirmation
  const [wikiEditorOpen, setWikiEditorOpen] = useState(false);
  const [editingWikiId, setEditingWikiId] = useState<string | null>(null);
  const [wikiTitle, setWikiTitle] = useState('');
  const [wikiCover, setWikiCover] = useState('');
  const [wikiContent, setWikiContent] = useState('');
  const [wikiMedia, setWikiMedia] = useState<WikiMediaItem[]>([]);
  const [wikiDirty, setWikiDirty] = useState(false);
  const [confirmLeaveWiki, setConfirmLeaveWiki] = useState(false);
  const [recordingWikiAudio, setRecordingWikiAudio] = useState(false);
  const wikiRecorderRef = useRefState<MediaRecorder | null>(null);

  // Active Wiki Reader Modal
  const [openWiki, setOpenWiki] = useState<WikiPage | null>(null);
  const [wikiComments, setWikiComments] = useState<PostComment[]>([]);
  const [wikiCommentText, setWikiCommentText] = useState('');

  useEffect(() => {
    setDraft(profileUser);
  }, [profileUser]);

  // Load user's posts chronologically (Posts BEFORE Wiki!)
  useEffect(() => {
    const q = query(
      collection(db, 'posts'),
      where('visibility', '==', 'public'),
      where('authorId', '==', profileUser.uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setUserPosts(snap.docs.map((d) => d.data() as Post)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts')
    );
    return unsub;
  }, [profileUser.uid]);

  // Load Wiki pages (Owner sees drafts + published; approved friends see published only)
  useEffect(() => {
    if (!isMe && !isFriend) {
      setWikis([]);
      return;
    }
    const q = isMe
      ? query(
          collection(db, 'users', profileUser.uid, 'wikis'),
          orderBy('updatedAt', 'desc'),
          limit(50)
        )
      : query(
          collection(db, 'users', profileUser.uid, 'wikis'),
          where('published', '==', true),
          orderBy('updatedAt', 'desc'),
          limit(50)
        );
    const unsub = onSnapshot(
      q,
      (snap) => setWikis(snap.docs.map((d) => d.data() as WikiPage)),
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${profileUser.uid}/wikis`)
    );
    return unsub;
  }, [profileUser.uid, isMe, isFriend]);

  // Load wiki comments when viewing a wiki page
  useEffect(() => {
    if (!openWiki) return;
    const q = query(
      collection(db, 'users', openWiki.authorId, 'wikis', openWiki.id, 'comments'),
      where('postId', '==', openWiki.id),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setWikiComments(snap.docs.map((d) => d.data() as PostComment)),
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `users/${openWiki.authorId}/wikis/${openWiki.id}/comments`
        )
    );
    return unsub;
  }, [openWiki?.id, openWiki?.authorId]);

  const loadFriendsList = async () => {
    setFriendsModalOpen(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'users', profileUser.uid, 'friends'), limit(100))
      );
      setProfileFriendUids(snap.docs.map((d) => d.data().friendUid as string));
    } catch {
      setProfileFriendUids([]);
    }
  };

  const fontOptions = useMemo(() => FONT_CATALOG.map((f) => ({ id: f, label: f })), []);
  const textAnimOptions = useMemo(
    () => TEXT_ANIMATIONS.map((a) => ({ id: a.id, label: a.label, category: a.category })),
    []
  );
  const tagAnimOptions = useMemo(
    () => TAG_ANIMATIONS.map((t) => ({ id: t.id, label: t.label, category: t.shape })),
    []
  );
  const frameOptions = useMemo(
    () => FRAME_CATALOG.map((f) => ({ id: f.id, label: f.label, category: f.category })),
    []
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setSavingProfile(true);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        nickname: draft.nickname.trim() || currentUser.username,
        bio: draft.bio || '',
        bioImageUrl: draft.bioImageUrl || '',
        avatarUrl: draft.avatarUrl || '',
        avatarShape: draft.frameConfig?.shape || 'circle',
        avatarZoom: draft.avatarZoom ?? 1,
        avatarPosX: draft.avatarPosX ?? 0,
        avatarPosY: draft.avatarPosY ?? 0,
        bannerUrl: draft.bannerUrl || '',
        bannerZoom: draft.bannerZoom ?? 1,
        bannerPosX: draft.bannerPosX ?? 0,
        bannerPosY: draft.bannerPosY ?? 0,
        frameConfig: draft.frameConfig || DEFAULT_FRAME_CONFIG,
        nicknameStyle: draft.nicknameStyle || DEFAULT_NICKNAME_STYLE,
        tags: (draft.tags || []).slice(0, 12),
        themeConfig: draft.themeConfig,
        updatedAt: serverTimestamp()
      });
      setEditOpen(false);
    } catch (err: any) {
      setEditError(err?.message || 'Erro ao salvar perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddTag = () => {
    const clean = newTagText.trim();
    if (!clean) return;
    if ((draft.tags || []).length >= 12) return;
    const tag: PersonalTag = {
      id: generateId('tag'),
      text: clean.slice(0, 36),
      font: newTagFont,
      textColor: newTagTextColor,
      bgColor: newTagBgColor,
      glowColor: newTagGlowColor,
      neon: newTagNeon,
      animationId: newTagAnim
    };
    setDraft((d) => ({ ...d, tags: [...(d.tags || []), tag] }));
    setNewTagText('');
  };

  const handleSaveWiki = async (publish: boolean) => {
    if (!wikiTitle.trim()) return;
    const wId = editingWikiId || generateId('wiki');
    const payload: WikiPage = {
      id: wId,
      authorId: currentUser.uid,
      title: wikiTitle.trim().slice(0, 160),
      coverUrl: wikiCover,
      content: wikiContent,
      mediaItems: wikiMedia.slice(0, 15),
      published: publish,
      likeCount: 0,
      commentCount: 0
    };
    try {
      if (editingWikiId) {
        await updateDoc(doc(db, 'users', currentUser.uid, 'wikis', wId), {
          title: payload.title,
          coverUrl: payload.coverUrl,
          content: payload.content,
          mediaItems: payload.mediaItems,
          published: publish,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(doc(db, 'users', currentUser.uid, 'wikis', wId), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
      setWikiDirty(false);
      setWikiEditorOpen(false);
      setEditingWikiId(null);
      setWikiTitle('');
      setWikiCover('');
      setWikiContent('');
      setWikiMedia([]);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}/wikis/${wId}`);
    }
  };

  const tryCloseWikiEditor = () => {
    if (wikiDirty) {
      setConfirmLeaveWiki(true);
    } else {
      setWikiEditorOpen(false);
    }
  };

  const handleLikeWiki = async (wiki: WikiPage) => {
    if (!isFriend && !isMe) return;
    const likeRef = doc(db, 'users', wiki.authorId, 'wikis', wiki.id, 'likes', currentUser.uid);
    const wikiRef = doc(db, 'users', wiki.authorId, 'wikis', wiki.id);
    try {
      await setDoc(likeRef, { userId: currentUser.uid, createdAt: serverTimestamp() });
      await updateDoc(wikiRef, { likeCount: increment(1), updatedAt: serverTimestamp() });
    } catch {
      // already liked or ignored
    }
  };

  const handleCommentWiki = async () => {
    if (!openWiki || !wikiCommentText.trim()) return;
    const cid = generateId('wcmt');
    const txt = wikiCommentText.trim();
    setWikiCommentText('');
    try {
      await setDoc(doc(db, 'users', openWiki.authorId, 'wikis', openWiki.id, 'comments', cid), {
        id: cid,
        postId: openWiki.id,
        authorId: currentUser.uid,
        text: txt,
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'users', openWiki.authorId, 'wikis', openWiki.id), {
        commentCount: increment(1),
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'wikis/comments');
    }
  };

  // Profile background theme CSS
  const themeStyle: React.CSSProperties = useMemo(() => {
    const t = profileUser.themeConfig;
    if (!t) return {};
    if (t.mode === 'solid' && t.solidColor) return { backgroundColor: t.solidColor };
    if (t.mode === 'gradient' && t.gradientStart && t.gradientEnd) {
      return {
        backgroundImage: `linear-gradient(${t.gradientAngle || 135}deg, ${t.gradientStart}, ${t.gradientEnd})`
      };
    }
    if (t.mode === 'image' && t.imageUrl) {
      return {
        backgroundImage: `url(${t.imageUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center'
      };
    }
    return {};
  }, [profileUser.themeConfig]);

  const likedPostsList = useMemo(
    () => userPosts.filter((p) => (p.likeCount || 0) > 0),
    [userPosts]
  );

  return (
    <div className="mx-auto max-w-2xl pb-20" style={themeStyle}>
      {/* Twitter-style Profile Header Card (NO LerJuntos / SyncRead banner, NO email initial circle!) */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        {onBack && (
          <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
            <button
              type="button"
              onClick={onBack}
              className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <AnimatedNickname user={profileUser} className="text-sm" />
              <p className="text-[11px] text-slate-400">
                <span className="tabular-nums">{userPosts.length}</span> postagens
              </p>
            </div>
          </div>
        )}

        {/* Banner 3:1 Twitter proportions */}
        <div className="relative aspect-[3/1] w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
          <img
            src={profileUser.bannerUrl || '/src/assets/images/default_reader_banner_1796753621817.jpg'}
            alt="Banner do perfil"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
            style={{
              transform: `scale(${profileUser.bannerZoom ?? 1}) translate(${
                profileUser.bannerPosX ?? 0
              }%, ${profileUser.bannerPosY ?? 0}%)`
            }}
          />
        </div>

        {/* Avatar + Action Button */}
        <div className="px-5 pb-5">
          <div className="-mt-12 mb-3 flex items-end justify-between gap-3">
            <AvatarWithFrame
              user={profileUser}
              size="xl"
              online={onlineUids.includes(profileUser.uid)}
              showOnlineDot
            />

            {isMe ? (
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="flex items-center gap-1.5 rounded-2xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Editar Perfil
              </button>
            ) : (
              <div className="flex items-center gap-2">
                {isFriend ? (
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(profileUser.uid)}
                    className="flex items-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Mensagem
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={hasPendingRequest}
                    onClick={() => onSendFriendRequest(profileUser.uid)}
                    className="flex items-center gap-1.5 rounded-2xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
                  >
                    {hasPendingRequest ? <Check className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                    {hasPendingRequest ? 'Solicitado' : 'Adicionar'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Highlighted Animated Nickname & @username */}
          <div>
            <div className="text-xl">
              <AnimatedNickname user={profileUser} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">@{profileUser.username}</p>
          </div>

          {/* Personal Animated Tags */}
          {profileUser.tags && profileUser.tags.length > 0 && (
            <div className="mt-3">
              <AnimatedTagsRow user={profileUser} />
            </div>
          )}

          {/* Bio */}
          {profileUser.bio && (
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {profileUser.bio}
            </p>
          )}
          {profileUser.bioImageUrl && (
            <img
              src={profileUser.bioImageUrl}
              alt="Imagem da bio"
              referrerPolicy="no-referrer"
              className="mt-2.5 max-h-52 rounded-2xl object-cover"
            />
          )}

          {/* Friends counter */}
          <div className="mt-3 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={loadFriendsList}
              className="flex items-center gap-1 font-semibold text-slate-800 hover:underline dark:text-slate-200"
            >
              <Users className="h-3.5 w-3.5 text-rose-500" />
              <span className="tabular-nums">{profileUser.friendCount || 0}</span> amigos
            </button>
            <span>
              {onlineUids.includes(profileUser.uid) ? '🟢 Online agora' : '⚫ Offline'}
            </span>
          </div>
        </div>

        {/* Twitter-style Tabs: Postagens FIRST, then Wiki & Leituras, then Curtidas */}
        <div className="grid grid-cols-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('posts')}
            className={`py-3 text-xs font-semibold transition ${
              subTab === 'posts'
                ? 'border-b-2 border-rose-500 text-rose-500'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            Postagens
          </button>
          <button
            type="button"
            onClick={() => setSubTab('wiki')}
            className={`py-3 text-xs font-semibold transition ${
              subTab === 'wiki'
                ? 'border-b-2 border-rose-500 text-rose-500'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            Wiki & Leituras
          </button>
          <button
            type="button"
            onClick={() => setSubTab('likes')}
            className={`py-3 text-xs font-semibold transition ${
              subTab === 'likes'
                ? 'border-b-2 border-rose-500 text-rose-500'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            Curtidas
          </button>
        </div>
      </div>

      {/* TAB CONTENT: 1. POSTAGENS (Before Wiki, Twitter-style) */}
      {subTab === 'posts' && (
        <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white/95 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/95">
          {userPosts.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-400">Nenhuma postagem ainda.</p>
          ) : (
            userPosts.map((post) => (
              <div key={post.id} className="p-4">
                <div className="flex gap-3">
                  <AvatarWithFrame user={profileUser} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs">
                        <AnimatedNickname user={profileUser} />
                        <span className="text-slate-400">@{profileUser.username}</span>
                        <span>·</span>
                        <span className="tabular-nums text-slate-400">
                          {formatRelativeTime(post.createdAt)}
                        </span>
                      </div>
                      {isMe && (
                        <button
                          type="button"
                          onClick={() => deleteDoc(doc(db, 'posts', post.id))}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-1.5 whitespace-pre-wrap text-sm">
                      {post.segments && post.segments.length > 0 ? (
                        post.segments.map((seg, i) => {
                          ensureFontLoaded(seg.font);
                          const defDark = seg.color.toLowerCase() === '#0f172a';
                          return (
                            <span
                              key={i}
                              className={defDark ? 'text-slate-800 dark:text-slate-100' : ''}
                              style={{
                                color: defDark ? undefined : seg.color,
                                fontFamily: `'${seg.font}', sans-serif`,
                                fontSize: `${seg.size || 15}px`
                              }}
                            >
                              {seg.text}
                            </span>
                          );
                        })
                      ) : (
                        <p className="text-slate-800 dark:text-slate-100">{post.text}</p>
                      )}
                    </div>
                    {post.mediaType === 'image' && post.mediaUrl && (
                      <img
                        src={post.mediaUrl}
                        alt="Post"
                        referrerPolicy="no-referrer"
                        className="mt-2.5 max-h-80 w-full rounded-2xl object-cover"
                      />
                    )}
                    {post.mediaType === 'video' && post.mediaUrl && (
                      <video src={post.mediaUrl} controls className="mt-2.5 max-h-80 w-full rounded-2xl" />
                    )}
                    {post.mediaType === 'audio' && post.mediaUrl && (
                      <audio src={post.mediaUrl} controls className="mt-2.5 w-full" />
                    )}
                    <div className="mt-2.5 flex items-center gap-4 text-xs text-slate-400">
                      <span className="flex items-center gap-1">
                        <Heart className="h-3.5 w-3.5" /> {post.likeCount || 0}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageCircle className="h-3.5 w-3.5" /> {post.commentCount || 0}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB CONTENT: 2. WIKI PESSOAL */}
      {subTab === 'wiki' && (
        <div className="mt-4 space-y-3 rounded-3xl border border-slate-200 bg-white/95 p-5 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <BookOpen className="h-4 w-4 text-rose-500" />
              Wiki Pessoal
            </h3>
            {isMe && (
              <button
                type="button"
                onClick={() => {
                  setEditingWikiId(null);
                  setWikiTitle('');
                  setWikiCover('');
                  setWikiContent('');
                  setWikiMedia([]);
                  setWikiDirty(false);
                  setWikiEditorOpen(true);
                }}
                className="flex items-center gap-1 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600"
              >
                <Plus className="h-3.5 w-3.5" />
                Nova Página
              </button>
            )}
          </div>

          {!isMe && !isFriend ? (
            <p className="py-6 text-center text-xs text-slate-400">
              A wiki pessoal fica visível apenas para amigos aprovados.
            </p>
          ) : wikis.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">Nenhuma página de wiki publicada ainda.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {wikis.map((w) => (
                <div
                  key={w.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                >
                  {w.coverUrl && (
                    <img
                      src={w.coverUrl}
                      alt={w.title}
                      referrerPolicy="no-referrer"
                      className="h-28 w-full object-cover"
                    />
                  )}
                  <div className="p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setOpenWiki(w)}
                        className="text-left text-sm font-bold text-slate-900 hover:underline dark:text-white"
                      >
                        {w.title}
                      </button>
                      {!w.published && (
                        <span className="text-[10px] font-semibold text-amber-500">Rascunho</span>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{w.content}</p>
                    <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleLikeWiki(w)}
                          className="flex items-center gap-1 hover:text-rose-500"
                        >
                          <Heart className="h-3.5 w-3.5" /> {w.likeCount || 0}
                        </button>
                        <button
                          type="button"
                          onClick={() => setOpenWiki(w)}
                          className="flex items-center gap-1 hover:text-sky-500"
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> {w.commentCount || 0}
                        </button>
                      </div>
                      {isMe && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingWikiId(w.id);
                              setWikiTitle(w.title);
                              setWikiCover(w.coverUrl || '');
                              setWikiContent(w.content);
                              setWikiMedia(w.mediaItems || []);
                              setWikiDirty(false);
                              setWikiEditorOpen(true);
                            }}
                            className="text-sky-500 hover:underline"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              deleteDoc(doc(db, 'users', currentUser.uid, 'wikis', w.id))
                            }
                            className="text-rose-500 hover:underline"
                          >
                            Apagar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB CONTENT: 3. CURTIDAS */}
      {subTab === 'likes' && (
        <div className="mt-4 space-y-2 rounded-3xl border border-slate-200 bg-white/95 p-5 dark:border-slate-800 dark:bg-slate-900/95">
          {likedPostsList.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Nenhuma curtida registrada ainda.
            </p>
          ) : (
            likedPostsList.map((p) => (
              <div key={p.id} className="rounded-2xl border border-slate-100 p-3 text-xs dark:border-slate-800">
                <p className="text-slate-800 dark:text-slate-100">{p.text || 'Postagem com mídia'}</p>
                <p className="mt-1 text-[11px] text-rose-500">❤️ {p.likeCount} curtida(s)</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* =========================================================
          COMPACT, ORGANIZED EDIT PROFILE MODAL (NO GEAR ICON!)
          ========================================================= */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setEditOpen(false)}
        >
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Editar Perfil</h2>
              <button type="button" onClick={() => setEditOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1 border-b border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-800/60">
              {(
                [
                  ['info', 'Fotos & Bio'],
                  ['nick', 'Nick & Tags'],
                  ['frame', 'Moldura (400+)'],
                  ['theme', 'Tema & Fundo']
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEditSection(id)}
                  className={`rounded-xl py-2 text-[11px] font-semibold transition ${
                    editSection === id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {editError && (
                <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-600 dark:bg-rose-950/50">
                  {editError}
                </div>
              )}

              {editSection === 'info' && (
                <div className="space-y-4">
                  {/* Live Twitter Banner & Avatar Preview */}
                  <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                    <div className="relative aspect-[3/1] overflow-hidden bg-slate-200 dark:bg-slate-800">
                      <img
                        src={
                          draft.bannerUrl ||
                          '/src/assets/images/default_reader_banner_1796753621817.jpg'
                        }
                        alt="Preview Banner"
                        className="h-full w-full object-cover"
                        style={{
                          transform: `scale(${draft.bannerZoom ?? 1}) translate(${
                            draft.bannerPosX ?? 0
                          }%, ${draft.bannerPosY ?? 0}%)`
                        }}
                      />
                    </div>
                    <div className="-mt-8 flex items-end justify-between px-4 pb-3">
                      <AvatarWithFrame user={draft} size="lg" />
                      <div className="flex gap-2">
                        <label className="cursor-pointer rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-900">
                          Foto
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/gif,image/webp"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const url = await fileToCompactDataUrl(f, {
                                  maxWidth: 600,
                                  maxBytes: 360000
                                });
                                setDraft((d) => ({ ...d, avatarUrl: url }));
                              } catch (err: any) {
                                setEditError(err?.message);
                              }
                            }}
                          />
                        </label>
                        <label className="cursor-pointer rounded-xl border border-slate-300 px-3 py-1.5 text-[11px] font-semibold dark:border-slate-600">
                          Banner
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/gif,image/webp"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const url = await fileToCompactDataUrl(f, {
                                  maxWidth: 1400,
                                  maxBytes: 450000
                                });
                                setDraft((d) => ({ ...d, bannerUrl: url }));
                              } catch (err: any) {
                                setEditError(err?.message);
                              }
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Zoom & Position sliders */}
                  <div className="grid grid-cols-2 gap-3 text-[11px]">
                    <div>
                      <label className="block text-slate-500">Zoom Foto ({draft.avatarZoom ?? 1}x)</label>
                      <input
                        type="range"
                        min={1}
                        max={2.5}
                        step={0.1}
                        value={draft.avatarZoom ?? 1}
                        onChange={(e) => setDraft((d) => ({ ...d, avatarZoom: Number(e.target.value) }))}
                        className="w-full accent-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500">Zoom Banner ({draft.bannerZoom ?? 1}x)</label>
                      <input
                        type="range"
                        min={1}
                        max={2.5}
                        step={0.1}
                        value={draft.bannerZoom ?? 1}
                        onChange={(e) => setDraft((d) => ({ ...d, bannerZoom: Number(e.target.value) }))}
                        className="w-full accent-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500">Posição Foto X/Y</label>
                      <div className="flex gap-1">
                        <input
                          type="range"
                          min={-40}
                          max={40}
                          value={draft.avatarPosX ?? 0}
                          onChange={(e) => setDraft((d) => ({ ...d, avatarPosX: Number(e.target.value) }))}
                          className="w-full accent-rose-500"
                        />
                        <input
                          type="range"
                          min={-40}
                          max={40}
                          value={draft.avatarPosY ?? 0}
                          onChange={(e) => setDraft((d) => ({ ...d, avatarPosY: Number(e.target.value) }))}
                          className="w-full accent-rose-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-slate-500">Posição Banner X/Y</label>
                      <div className="flex gap-1">
                        <input
                          type="range"
                          min={-40}
                          max={40}
                          value={draft.bannerPosX ?? 0}
                          onChange={(e) => setDraft((d) => ({ ...d, bannerPosX: Number(e.target.value) }))}
                          className="w-full accent-rose-500"
                        />
                        <input
                          type="range"
                          min={-40}
                          max={40}
                          value={draft.bannerPosY ?? 0}
                          onChange={(e) => setDraft((d) => ({ ...d, bannerPosY: Number(e.target.value) }))}
                          className="w-full accent-rose-500"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Bio
                    </label>
                    <textarea
                      rows={3}
                      value={draft.bio || ''}
                      onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))}
                      placeholder="Conte sobre seus mangás favoritos..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              )}

              {editSection === 'nick' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center dark:border-slate-800 dark:bg-slate-800/70">
                    <div className="text-xl">
                      <AnimatedNickname user={draft} />
                    </div>
                    <div className="mt-2 flex justify-center">
                      <AnimatedTagsRow user={draft} />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">Nickname em Destaque</label>
                    <input
                      type="text"
                      maxLength={64}
                      value={draft.nickname}
                      onChange={(e) => setDraft((d) => ({ ...d, nickname: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <SearchableStyleSelect
                      label="Fonte do Nickname (300+)"
                      value={draft.nicknameStyle?.font || 'Bricolage Grotesque'}
                      options={fontOptions}
                      onChange={(font) =>
                        setDraft((d) => ({
                          ...d,
                          nicknameStyle: { ...d.nicknameStyle, font }
                        }))
                      }
                      isFontSelector
                    />
                    <SearchableStyleSelect
                      label="Animação do Nickname (300+)"
                      value={draft.nicknameStyle?.animationId || TEXT_ANIMATIONS[0].id}
                      options={textAnimOptions}
                      onChange={(animationId) =>
                        setDraft((d) => ({
                          ...d,
                          nicknameStyle: { ...d.nicknameStyle, animationId }
                        }))
                      }
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <ColorSpectrumPicker
                      label="Cor do Nickname 🌈"
                      value={draft.nicknameStyle?.color || '#f43f5e'}
                      onChange={(color) =>
                        setDraft((d) => ({
                          ...d,
                          nicknameStyle: { ...d.nicknameStyle, color }
                        }))
                      }
                      compact
                    />
                    <ColorSpectrumPicker
                      label="Cor do Brilho / Neon 🌈"
                      value={draft.nicknameStyle?.glowColor || '#f43f5e'}
                      onChange={(glowColor) =>
                        setDraft((d) => ({
                          ...d,
                          nicknameStyle: { ...d.nicknameStyle, glowColor }
                        }))
                      }
                      compact
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.nicknameStyle?.neon)}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          nicknameStyle: { ...d.nicknameStyle, neon: e.target.checked }
                        }))
                      }
                      className="h-4 w-4 accent-rose-500"
                    />
                    Ativar brilho neon no nickname
                  </label>

                  {/* Personal Tags Creator */}
                  <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-800 dark:text-white">
                      Tags Pessoais ({(draft.tags || []).length}/12)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(draft.tags || []).map((t) => (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs dark:bg-slate-800"
                        >
                          {t.text}
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                tags: (d.tags || []).filter((x) => x.id !== t.id)
                              }))
                            }
                          >
                            <X className="h-3 w-3 text-rose-500" />
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={36}
                        value={newTagText}
                        onChange={(e) => setNewTagText(e.target.value)}
                        placeholder="Nova tag (ex: ♡ Romance, Seinen...)"
                        className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        onClick={handleAddTag}
                        className="rounded-xl bg-rose-500 px-3 py-2 text-xs font-semibold text-white"
                      >
                        + Tag
                      </button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <SearchableStyleSelect
                        label="Fonte da Tag (300+)"
                        value={newTagFont}
                        options={fontOptions}
                        onChange={setNewTagFont}
                        isFontSelector
                      />
                      <SearchableStyleSelect
                        label="Balão & Animação (300+)"
                        value={newTagAnim}
                        options={tagAnimOptions}
                        onChange={setNewTagAnim}
                      />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <ColorSpectrumPicker
                        label="Texto 🌈"
                        value={newTagTextColor}
                        onChange={setNewTagTextColor}
                        compact
                      />
                      <ColorSpectrumPicker
                        label="Fundo 🌈"
                        value={newTagBgColor}
                        onChange={setNewTagBgColor}
                        compact
                      />
                      <ColorSpectrumPicker
                        label="Brilho 🌈"
                        value={newTagGlowColor}
                        onChange={setNewTagGlowColor}
                        compact
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={newTagNeon}
                        onChange={(e) => setNewTagNeon(e.target.checked)}
                        className="h-4 w-4 accent-rose-500"
                      />
                      Brilho Neon na Tag
                    </label>
                  </div>
                </div>
              )}

              {editSection === 'frame' && (
                <div className="space-y-4">
                  <div className="flex justify-center py-2">
                    <AvatarWithFrame user={draft} size="xl" />
                  </div>

                  <SearchableStyleSelect
                    label="Moldura Animada (420+ estilos)"
                    value={draft.frameConfig?.styleId || 'none'}
                    options={frameOptions}
                    onChange={(styleId) =>
                      setDraft((d) => ({
                        ...d,
                        frameConfig: { ...d.frameConfig, styleId }
                      }))
                    }
                  />

                  <div className="flex gap-2">
                    {(['circle', 'rounded'] as const).map((shape) => (
                      <button
                        key={shape}
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            frameConfig: { ...d.frameConfig, shape }
                          }))
                        }
                        className={`flex-1 rounded-xl py-2 text-xs font-semibold ${
                          draft.frameConfig?.shape === shape
                            ? 'bg-rose-500 text-white'
                            : 'border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {shape === 'circle' ? 'Círculo' : 'Quadrado Arredondado'}
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <ColorSpectrumPicker
                      label="Cor Principal 🌈"
                      value={draft.frameConfig?.color || '#f43f5e'}
                      onChange={(color) =>
                        setDraft((d) => ({
                          ...d,
                          frameConfig: { ...d.frameConfig, color }
                        }))
                      }
                      compact
                    />
                    <ColorSpectrumPicker
                      label="Cor Secundária 🌈"
                      value={draft.frameConfig?.secondaryColor || '#38bdf8'}
                      onChange={(secondaryColor) =>
                        setDraft((d) => ({
                          ...d,
                          frameConfig: { ...d.frameConfig, secondaryColor }
                        }))
                      }
                      compact
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <label className="block text-slate-500">Largura ({draft.frameConfig?.width ?? 3}px)</label>
                      <input
                        type="range"
                        min={1}
                        max={8}
                        value={draft.frameConfig?.width ?? 3}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            frameConfig: { ...d.frameConfig, width: Number(e.target.value) }
                          }))
                        }
                        className="w-full accent-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500">Brilho ({draft.frameConfig?.glow ?? 10})</label>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        value={draft.frameConfig?.glow ?? 10}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            frameConfig: { ...d.frameConfig, glow: Number(e.target.value) }
                          }))
                        }
                        className="w-full accent-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500">Opacidade</label>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={draft.frameConfig?.opacity ?? 1}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            frameConfig: { ...d.frameConfig, opacity: Number(e.target.value) }
                          }))
                        }
                        className="w-full accent-rose-500"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.frameConfig?.neon)}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          frameConfig: { ...d.frameConfig, neon: e.target.checked }
                        }))
                      }
                      className="h-4 w-4 accent-rose-500"
                    />
                    Ativar Efeito Neon na Moldura
                  </label>
                </div>
              )}

              {editSection === 'theme' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
                    {(['solid', 'gradient', 'image'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            themeConfig: { ...d.themeConfig, mode: m }
                          }))
                        }
                        className={`rounded-xl py-2 text-xs font-semibold ${
                          draft.themeConfig?.mode === m
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                            : 'text-slate-500'
                        }`}
                      >
                        {m === 'solid' ? 'Cor Sólida' : m === 'gradient' ? 'Gradiente' : 'Imagem/GIF'}
                      </button>
                    ))}
                  </div>

                  {draft.themeConfig?.mode === 'solid' && (
                    <ColorSpectrumPicker
                      label="Cor de Fundo do Perfil 🌈"
                      value={draft.themeConfig.solidColor || '#f8fafc'}
                      onChange={(solidColor) =>
                        setDraft((d) => ({
                          ...d,
                          themeConfig: { ...d.themeConfig, solidColor }
                        }))
                      }
                    />
                  )}

                  {draft.themeConfig?.mode === 'gradient' && (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <ColorSpectrumPicker
                          label="Cor 1 do Gradiente 🌈"
                          value={draft.themeConfig.gradientStart || '#fda4af'}
                          onChange={(gradientStart) =>
                            setDraft((d) => ({
                              ...d,
                              themeConfig: { ...d.themeConfig, gradientStart }
                            }))
                          }
                          compact
                        />
                        <ColorSpectrumPicker
                          label="Cor 2 do Gradiente 🌈"
                          value={draft.themeConfig.gradientEnd || '#93c5fd'}
                          onChange={(gradientEnd) =>
                            setDraft((d) => ({
                              ...d,
                              themeConfig: { ...d.themeConfig, gradientEnd }
                            }))
                          }
                          compact
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-500">
                          Ângulo ({draft.themeConfig.gradientAngle ?? 135}°)
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={draft.themeConfig.gradientAngle ?? 135}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              themeConfig: {
                                ...d.themeConfig,
                                gradientAngle: Number(e.target.value)
                              }
                            }))
                          }
                          className="w-full accent-rose-500"
                        />
                      </div>
                    </div>
                  )}

                  {draft.themeConfig?.mode === 'image' && (
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
                      <ImageIcon className="h-6 w-6 text-rose-500" />
                      <span className="text-xs font-medium">
                        {draft.themeConfig.imageUrl ? 'Fundo carregado ✓ (trocar)' : 'Escolher Imagem ou GIF de fundo'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const imageUrl = await fileToCompactDataUrl(f, {
                            maxWidth: 1200,
                            maxBytes: 400000
                          });
                          setDraft((d) => ({
                            ...d,
                            themeConfig: { ...d.themeConfig, imageUrl }
                          }));
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2 border-t border-slate-200 p-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="flex-1 rounded-2xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="flex-1 rounded-2xl bg-rose-500 py-2.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
              >
                {savingProfile ? 'Salvando...' : 'Salvar Alterações'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Wiki Editor Modal */}
      {wikiEditorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={tryCloseWikiEditor}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingWikiId ? 'Editar Página de Wiki' : 'Nova Página de Wiki'}
              </h3>
              <button type="button" onClick={tryCloseWikiEditor}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 p-3 text-xs font-medium dark:border-slate-700">
              <ImageIcon className="h-4 w-4 text-rose-500" />
              <span>{wikiCover ? 'Capa adicionada ✓ (trocar)' : 'Adicionar Capa da Página'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setWikiCover(await fileToCompactDataUrl(f, { maxWidth: 1000, maxBytes: 300000 }));
                  setWikiDirty(true);
                }}
              />
            </label>

            <input
              type="text"
              value={wikiTitle}
              onChange={(e) => {
                setWikiTitle(e.target.value);
                setWikiDirty(true);
              }}
              placeholder="Título da página..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold outline-none dark:border-slate-700 dark:bg-slate-800"
            />

            <textarea
              rows={6}
              value={wikiContent}
              onChange={(e) => {
                setWikiContent(e.target.value);
                setWikiDirty(true);
              }}
              placeholder="Escreva suas anotações, resenhas, listas de leitura..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
            />

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium dark:border-slate-700">
                <ImageIcon className="h-3.5 w-3.5" /> Foto
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const u = await fileToCompactDataUrl(f, { maxWidth: 900, maxBytes: 250000 });
                    setWikiMedia((prev) => [...prev, { type: 'image', url: u }]);
                    setWikiDirty(true);
                  }}
                />
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium dark:border-slate-700">
                <Video className="h-3.5 w-3.5" /> Vídeo
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const u = await fileToCompactDataUrl(f, { maxBytes: 550000 });
                    setWikiMedia((prev) => [...prev, { type: 'video', url: u }]);
                    setWikiDirty(true);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={async () => {
                  if (recordingWikiAudio && wikiRecorderRef.current) {
                    wikiRecorderRef.current.stop();
                    setRecordingWikiAudio(false);
                    return;
                  }
                  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                  const mr = new MediaRecorder(stream);
                  const chunks: Blob[] = [];
                  mr.ondataavailable = (ev) => chunks.push(ev.data);
                  mr.onstop = () => {
                    stream.getTracks().forEach((t) => t.stop());
                    const r = new FileReader();
                    r.onload = () => {
                      setWikiMedia((prev) => [...prev, { type: 'audio', url: String(r.result || '') }]);
                      setWikiDirty(true);
                    };
                    r.readAsDataURL(new Blob(chunks, { type: 'audio/webm' }));
                  };
                  wikiRecorderRef.current = mr;
                  mr.start();
                  setRecordingWikiAudio(true);
                }}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                  recordingWikiAudio ? 'border-rose-500 bg-rose-500 text-white' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {recordingWikiAudio ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                Áudio
              </button>
            </div>

            {wikiMedia.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {wikiMedia.map((m, i) => (
                  <div key={i} className="relative rounded-xl border border-slate-200 p-1.5 dark:border-slate-700">
                    {m.type === 'image' && <img src={m.url} alt="" className="h-24 w-full rounded-lg object-cover" />}
                    {m.type === 'video' && <video src={m.url} controls className="h-24 w-full rounded-lg" />}
                    {m.type === 'audio' && <audio src={m.url} controls className="w-full" />}
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleSaveWiki(false)}
                className="flex-1 rounded-2xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
              >
                Salvar Rascunho
              </button>
              <button
                type="button"
                onClick={() => handleSaveWiki(true)}
                className="flex-1 rounded-2xl bg-rose-500 py-2.5 text-xs font-semibold text-white hover:bg-rose-600"
              >
                Publicar (Amigos)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Wiki Draft Confirmation */}
      {confirmLeaveWiki && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <h4 className="text-base font-bold text-slate-900 dark:text-white">
              Rascunho não salvo
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Você tem alterações não publicadas na sua wiki. Deseja salvar como rascunho ou sair mesmo assim?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmLeaveWiki(false);
                  setWikiEditorOpen(false);
                  setWikiDirty(false);
                }}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold dark:border-slate-700"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLeaveWiki(false);
                  handleSaveWiki(false);
                }}
                className="flex-1 rounded-xl bg-rose-500 py-2 text-xs font-semibold text-white"
              >
                Salvar Rascunho
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wiki Reader Modal */}
      {openWiki && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setOpenWiki(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{openWiki.title}</h3>
              <button type="button" onClick={() => setOpenWiki(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {openWiki.coverUrl && (
              <img src={openWiki.coverUrl} alt={openWiki.title} className="max-h-56 w-full rounded-2xl object-cover" />
            )}
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {openWiki.content}
            </p>
            {(openWiki.mediaItems || []).map((m, idx) => (
              <div key={idx}>
                {m.type === 'image' && <img src={m.url} alt="" className="max-h-72 w-full rounded-2xl object-cover" />}
                {m.type === 'video' && <video src={m.url} controls className="max-h-72 w-full rounded-2xl" />}
                {m.type === 'audio' && <audio src={m.url} controls className="w-full" />}
              </div>
            ))}

            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <p className="text-xs font-bold">Comentários</p>
              {wikiComments.map((c) => {
                const a = usersMap[c.authorId];
                return (
                  <div key={c.id} className="flex items-start gap-2 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-800">
                    <AvatarWithFrame user={a} size="xs" />
                    <div>
                      <AnimatedNickname user={a} className="text-xs" />
                      <p className="mt-0.5 text-slate-700 dark:text-slate-200">{c.text}</p>
                    </div>
                  </div>
                );
              })}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={wikiCommentText}
                  onChange={(e) => setWikiCommentText(e.target.value)}
                  placeholder="Comentar na wiki..."
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={handleCommentWiki}
                  className="rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  Enviar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Friends List Modal */}
      {friendsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setFriendsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Amigos de @{profileUser.username}
              </h3>
              <button type="button" onClick={() => setFriendsModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            {profileFriendUids.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">Nenhum amigo listado ainda.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {profileFriendUids.map((uid) => {
                  const u = usersMap[uid];
                  if (!u) return null;
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => {
                        setFriendsModalOpen(false);
                        onPreviewUser(uid);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <AvatarWithFrame user={u} size="sm" online={onlineUids.includes(uid)} showOnlineDot />
                      <div>
                        <AnimatedNickname user={u} className="text-xs" />
                        <p className="text-[11px] text-slate-400">@{u.username}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// Simple local mutable ref helper for MediaRecorder
function useRefState<T>(initial: T): { current: T } {
  const [box] = useState(() => ({ current: initial }));
  return box;
}
