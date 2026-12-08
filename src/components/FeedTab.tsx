import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart,
  MessageCircle,
  CornerDownRight,
  Trash2,
  Image as ImageIcon,
  Video,
  Mic,
  Square,
  Sparkles,
  Palette,
  Send,
  X,
  SlidersHorizontal
} from 'lucide-react';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  updateDoc,
  getDocs,
  query,
  orderBy,
  limit,
  where,
  onSnapshot,
  serverTimestamp,
  increment
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { fileToCompactDataUrl, formatRelativeTime, generateId } from '../lib/mediaUtils';
import {
  FONT_CATALOG,
  TEXT_ANIMATIONS,
  ensureFontLoaded,
  getTextAnimationStyle
} from '../lib/stylesRegistry';
import type {
  MoodMessageConfig,
  Post,
  PostComment,
  PostSegment,
  UserPublic
} from '../types';
import { AnimatedNickname, AnimatedTagsRow, AvatarWithFrame } from './UserIdentity';
import { ColorSpectrumPicker } from './ColorSpectrumPicker';
import { SearchableStyleSelect } from './SearchableStyleSelect';

interface FeedTabProps {
  currentUser: UserPublic;
  usersMap: Record<string, UserPublic>;
  friendUids: string[];
  onlineUids: string[];
  onPreviewUser: (uid: string) => void;
}

export const FeedTab: React.FC<FeedTabProps> = ({
  currentUser,
  usersMap,
  friendUids,
  onlineUids,
  onPreviewUser
}) => {
  const [posts, setPosts] = useState<Post[]>([]);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [loadingPosts, setLoadingPosts] = useState(true);

  // Mood Outdoor Editor state
  const [moodModalOpen, setMoodModalOpen] = useState(false);
  const [moodDraft, setMoodDraft] = useState<MoodMessageConfig>(
    currentUser.moodMessage || {
      text: '',
      font: 'Bricolage Grotesque',
      color: '#ffffff',
      bgColor: '#0f172a',
      animationId: TEXT_ANIMATIONS[1]?.id || TEXT_ANIMATIONS[0].id,
      neon: true
    }
  );
  const [savingMood, setSavingMood] = useState(false);

  // Post Composer state (rich multi-segment text + media)
  const [segments, setSegments] = useState<PostSegment[]>([]);
  const [activeText, setActiveText] = useState('');
  const [activeFont, setActiveFont] = useState('Plus Jakarta Sans');
  const [activeColor, setActiveColor] = useState('#0f172a');
  const [activeSize, setActiveSize] = useState(15);
  const [showStylePopover, setShowStylePopover] = useState(false);

  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video' | 'audio'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [recordingAudio, setRecordingAudio] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [posting, setPosting] = useState(false);
  const [composerErr, setComposerErr] = useState<string | null>(null);

  // Comments & Likes modal state
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [commentText, setCommentText] = useState('');
  const [replyToComment, setReplyToComment] = useState<PostComment | null>(null);
  const [likesModalUsers, setLikesModalUsers] = useState<UserPublic[] | null>(null);

  useEffect(() => {
    if (currentUser.moodMessage) {
      setMoodDraft(currentUser.moodMessage);
    }
  }, [currentUser.moodMessage]);

  // Listen to chronological public posts
  useEffect(() => {
    const q = query(
      collection(db, 'posts'),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Post);
        setPosts(list);
        setLoadingPosts(false);
      },
      (error) => {
        setLoadingPosts(false);
        handleFirestoreError(error, OperationType.LIST, 'posts');
      }
    );
    return unsub;
  }, []);

  // Load current user's liked status for visible posts
  useEffect(() => {
    let active = true;
    const checkLikes = async () => {
      const next = new Set<string>();
      await Promise.all(
        posts.slice(0, 30).map(async (p) => {
          try {
            const snap = await getDocs(
              query(collection(db, 'posts', p.id, 'likes'), where('userId', '==', currentUser.uid), limit(1))
            );
            if (!snap.empty) next.add(p.id);
          } catch {
            // ignore
          }
        })
      );
      if (active) setLikedPostIds(next);
    };
    if (posts.length > 0) checkLikes();
    return () => {
      active = false;
    };
  }, [posts, currentUser.uid]);

  // Load comments when a post's thread is opened
  useEffect(() => {
    if (!openCommentsPostId) return;
    const q = query(
      collection(db, 'posts', openCommentsPostId, 'comments'),
      where('postId', '==', openCommentsPostId),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PostComment);
        setCommentsByPost((prev) => ({ ...prev, [openCommentsPostId]: list }));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `posts/${openCommentsPostId}/comments`)
    );
    return unsub;
  }, [openCommentsPostId]);

  // Outdoor mood entries: user's own mood + friends' moods
  const outdoorItems = useMemo(() => {
    const items: { user: UserPublic; mood: MoodMessageConfig }[] = [];
    if (currentUser.moodMessage?.text?.trim()) {
      items.push({ user: currentUser, mood: currentUser.moodMessage });
    }
    for (const fUid of friendUids) {
      const u = usersMap[fUid];
      if (u?.moodMessage?.text?.trim()) {
        items.push({ user: u, mood: u.moodMessage });
      }
    }
    return items;
  }, [currentUser, friendUids, usersMap]);

  const fontOptions = useMemo(
    () => FONT_CATALOG.map((f) => ({ id: f, label: f })),
    []
  );
  const animOptions = useMemo(
    () => TEXT_ANIMATIONS.map((a) => ({ id: a.id, label: a.label, category: a.category })),
    []
  );

  const handleSaveMood = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMood(true);
    try {
      const cleanMood: MoodMessageConfig = {
        ...moodDraft,
        text: moodDraft.text.trim(),
        updatedAt: new Date().toISOString()
      };
      await updateDoc(doc(db, 'users', currentUser.uid), {
        moodMessage: cleanMood,
        updatedAt: serverTimestamp()
      });
      setMoodModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
    } finally {
      setSavingMood(false);
    }
  };

  const commitActiveSegment = () => {
    if (!activeText) return;
    setSegments((prev) => [
      ...prev,
      { text: activeText, color: activeColor, font: activeFont, size: activeSize }
    ]);
    setActiveText('');
  };

  const handleMediaFile = async (e: React.ChangeEvent<HTMLInputElement>, type: 'image' | 'video') => {
    setComposerErr(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compact = await fileToCompactDataUrl(file, {
        maxWidth: 1200,
        maxHeight: 1200,
        maxBytes: type === 'image' ? 450000 : 650000
      });
      setMediaType(type);
      setMediaUrl(compact);
    } catch (err: any) {
      setComposerErr(err?.message || 'Erro ao carregar mídia.');
    }
  };

  const toggleAudioRecord = async () => {
    setComposerErr(null);
    if (recordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingAudio(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (blob.size > 600000) {
          setComposerErr('Áudio muito longo. Grave um clipe mais curto.');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          setMediaType('audio');
          setMediaUrl(String(reader.result || ''));
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecordingAudio(true);
    } catch {
      setComposerErr('Permissão de microfone negada ou indisponível.');
    }
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerErr(null);
    const finalSegments = [...segments];
    if (activeText.trim()) {
      finalSegments.push({
        text: activeText,
        color: activeColor,
        font: activeFont,
        size: activeSize
      });
    }
    const plainText = finalSegments.map((s) => s.text).join('');
    if (!plainText.trim() && mediaType === 'none') {
      setComposerErr('Escreva algo ou adicione uma mídia antes de publicar.');
      return;
    }

    setPosting(true);
    try {
      const postId = generateId('post');
      await setDoc(doc(db, 'posts', postId), {
        id: postId,
        authorId: currentUser.uid,
        visibility: 'public',
        text: plainText,
        segments: finalSegments.slice(0, 80),
        mediaType,
        mediaUrl: mediaUrl || '',
        likeCount: 0,
        commentCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setSegments([]);
      setActiveText('');
      setMediaType('none');
      setMediaUrl('');
      setShowStylePopover(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'posts');
    } finally {
      setPosting(false);
    }
  };

  const handleToggleLike = async (post: Post) => {
    const alreadyLiked = likedPostIds.has(post.id);
    const likeRef = doc(db, 'posts', post.id, 'likes', currentUser.uid);
    const postRef = doc(db, 'posts', post.id);
    // Optimistic UI
    setLikedPostIds((prev) => {
      const next = new Set(prev);
      if (alreadyLiked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });

    try {
      if (alreadyLiked) {
        await deleteDoc(likeRef);
        await updateDoc(postRef, { likeCount: increment(-1), updatedAt: serverTimestamp() });
      } else {
        await setDoc(likeRef, { userId: currentUser.uid, createdAt: serverTimestamp() });
        await updateDoc(postRef, { likeCount: increment(1), updatedAt: serverTimestamp() });
        if (post.authorId !== currentUser.uid) {
          const nid = generateId('notif');
          await setDoc(doc(db, 'notifications', nid), {
            id: nid,
            toUid: post.authorId,
            fromUid: currentUser.uid,
            type: 'like',
            targetId: post.id,
            previewText: (post.text || 'sua postagem').slice(0, 80),
            read: false,
            createdAt: serverTimestamp()
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/likes`);
    }
  };

  const handleDeletePost = async (postId: string) => {
    // Instant removal without browser confirm popup
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    try {
      await deleteDoc(doc(db, 'posts', postId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
    }
  };

  const handleOpenLikesModal = async (postId: string) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'posts', postId, 'likes'), where('userId', '!=', ''), limit(100))
      );
      const likers = snap.docs
        .map((d) => usersMap[d.data().userId as string])
        .filter(Boolean);
      setLikesModalUsers(likers);
    } catch {
      setLikesModalUsers([]);
    }
  };

  const handleSendComment = async (post: Post) => {
    const clean = commentText.trim();
    if (!clean) return;
    const cid = generateId('cmt');
    setCommentText('');
    const parentId = replyToComment?.id || null;
    setReplyToComment(null);

    try {
      await setDoc(doc(db, 'posts', post.id, 'comments', cid), {
        id: cid,
        postId: post.id,
        parentCommentId: parentId,
        authorId: currentUser.uid,
        text: clean,
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'posts', post.id), {
        commentCount: increment(1),
        updatedAt: serverTimestamp()
      });
      if (post.authorId !== currentUser.uid) {
        const nid = generateId('notif');
        await setDoc(doc(db, 'notifications', nid), {
          id: nid,
          toUid: post.authorId,
          fromUid: currentUser.uid,
          type: parentId ? 'reply' : 'comment',
          targetId: post.id,
          previewText: clean.slice(0, 80),
          read: false,
          createdAt: serverTimestamp()
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments`);
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    setCommentsByPost((prev) => ({
      ...prev,
      [postId]: (prev[postId] || []).filter((c) => c.id !== commentId)
    }));
    try {
      await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
      await updateDoc(doc(db, 'posts', postId), {
        commentCount: increment(-1),
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${postId}/comments/${commentId}`);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-20">
      {/* Greeting + Animated Outdoor Mood Billboard (Only on Feed) */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            Vem ler comigo ♡
          </h1>
          <button
            type="button"
            onClick={() => setMoodModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-600 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Meu Recado
          </button>
        </div>

        {/* Outdoor Billboard */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 px-4 py-3 text-white shadow-sm dark:border-slate-800">
          {outdoorItems.length > 0 ? (
            <div className="overflow-hidden">
              <div className="lj-outdoor-marquee flex items-center gap-10">
                {outdoorItems.map(({ user, mood }, idx) => (
                  <button
                    key={`${user.uid}_${idx}`}
                    type="button"
                    onClick={() => onPreviewUser(user.uid)}
                    className="inline-flex items-center gap-2.5 rounded-xl px-3 py-1 transition hover:opacity-90"
                    style={{ backgroundColor: mood.bgColor || 'rgba(255,255,255,0.08)' }}
                  >
                    <span className="text-[11px] font-medium text-white/75">
                      @{user.username}:
                    </span>
                    <span
                      className="lj-anim-item text-sm font-semibold"
                      style={getTextAnimationStyle(
                        mood.animationId,
                        mood.color,
                        mood.neon,
                        mood.font,
                        mood.color
                      )}
                    >
                      {mood.text}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setMoodModalOpen(true)}
              className="w-full text-center text-xs text-slate-300 hover:text-white"
            >
              Outdoor de Recados vazio · Clique para deixar seu recado animado com 300+ fontes e cores!
            </button>
          )}
        </div>
      </div>

      {/* Compact Twitter-style Composer */}
      <form
        onSubmit={handlePublishPost}
        className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex gap-3">
          <AvatarWithFrame
            user={currentUser}
            size="md"
            online={onlineUids.includes(currentUser.uid)}
            onClick={() => onPreviewUser(currentUser.uid)}
          />
          <div className="min-w-0 flex-1 space-y-2.5">
            {segments.length > 0 && (
              <div className="flex flex-wrap items-baseline gap-1 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/70">
                {segments.map((seg, idx) => {
                  ensureFontLoaded(seg.font);
                  return (
                    <span
                      key={idx}
                      style={{
                        color: seg.color,
                        fontFamily: `'${seg.font}', sans-serif`,
                        fontSize: `${seg.size}px`
                      }}
                    >
                      {seg.text}
                    </span>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSegments([])}
                  className="ml-auto text-[11px] text-slate-400 hover:text-rose-500"
                >
                  Limpar trechos
                </button>
              </div>
            )}

            <textarea
              value={activeText}
              onChange={(e) => setActiveText(e.target.value)}
              rows={2}
              placeholder="O que você está lendo ou sentindo agora?"
              style={{
                fontFamily: `'${activeFont}', sans-serif`,
                color:
                  activeColor === '#0f172a' ? undefined : activeColor,
                fontSize: `${activeSize}px`
              }}
              className="w-full resize-none bg-transparent text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
            />

            {mediaType !== 'none' && mediaUrl && (
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                {mediaType === 'image' && (
                  <img
                    src={mediaUrl}
                    alt="Prévia da postagem"
                    referrerPolicy="no-referrer"
                    className="max-h-72 w-full object-cover"
                  />
                )}
                {mediaType === 'video' && (
                  <video src={mediaUrl} controls className="max-h-72 w-full" />
                )}
                {mediaType === 'audio' && (
                  <audio src={mediaUrl} controls className="w-full p-2" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMediaType('none');
                    setMediaUrl('');
                  }}
                  className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {composerErr && (
              <p className="text-xs font-medium text-rose-500">{composerErr}</p>
            )}

            {/* Compact Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1">
                <label className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-slate-800" title="Imagem (JPG, PNG, GIF)">
                  <ImageIcon className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    className="hidden"
                    onChange={(e) => handleMediaFile(e, 'image')}
                  />
                </label>

                <label className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-slate-800" title="Vídeo MP4">
                  <Video className="h-4 w-4" />
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => handleMediaFile(e, 'video')}
                  />
                </label>

                <button
                  type="button"
                  onClick={toggleAudioRecord}
                  title={recordingAudio ? 'Parar gravação' : 'Gravar áudio'}
                  className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-medium transition ${
                    recordingAudio
                      ? 'bg-rose-500 text-white'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-rose-500 dark:hover:bg-slate-800'
                  }`}
                >
                  {recordingAudio ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-4 w-4" />}
                  {recordingAudio && <span>Gravando</span>}
                </button>

                <button
                  type="button"
                  onClick={() => setShowStylePopover((v) => !v)}
                  className={`flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition ${
                    showStylePopover
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Fonte & Cor</span>
                </button>

                {activeText.trim() && (
                  <button
                    type="button"
                    onClick={commitActiveSegment}
                    className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                    title="Fixa este trecho com a cor/fonte atual para colorir o próximo trecho diferente"
                  >
                    + Fixar Trecho
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={posting}
                className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-600 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                Publicar
              </button>
            </div>

            {showStylePopover && (
              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60 sm:grid-cols-2">
                <div className="space-y-3">
                  <SearchableStyleSelect
                    label="Fonte do Trecho"
                    value={activeFont}
                    options={fontOptions}
                    onChange={(f) => {
                      ensureFontLoaded(f);
                      setActiveFont(f);
                    }}
                    isFontSelector
                  />
                  <div>
                    <div className="mb-1 flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span>Tamanho do texto</span>
                      <span className="tabular-nums">{activeSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={32}
                      value={activeSize}
                      onChange={(e) => setActiveSize(Number(e.target.value))}
                      className="w-full accent-rose-500"
                    />
                  </div>
                </div>
                <ColorSpectrumPicker
                  label="Cor do Trecho 🌈"
                  value={activeColor}
                  onChange={setActiveColor}
                  compact
                />
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Chronological Feed */}
      <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {loadingPosts && (
          <div className="p-8 text-center text-sm text-slate-400">Carregando postagens...</div>
        )}

        {!loadingPosts && posts.length === 0 && (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Nenhuma postagem ainda. Seja o primeiro a compartilhar o que está lendo!
          </div>
        )}

        {posts.map((post) => {
          const author = usersMap[post.authorId];
          const isLiked = likedPostIds.has(post.id);
          const isMine = post.authorId === currentUser.uid;
          const comments = commentsByPost[post.id] || [];
          const rootComments = comments.filter((c) => !c.parentCommentId);

          return (
            <article key={post.id} className="p-4 transition hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
              <div className="flex gap-3">
                <AvatarWithFrame
                  user={author}
                  size="md"
                  online={onlineUids.includes(post.authorId)}
                  onClick={() => onPreviewUser(post.authorId)}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AnimatedNickname
                          user={author}
                          onClick={() => onPreviewUser(post.authorId)}
                          className="text-sm"
                        />
                        <span
                          onClick={() => onPreviewUser(post.authorId)}
                          className="cursor-pointer text-xs text-slate-500 hover:underline dark:text-slate-400"
                        >
                          @{author?.username || 'leitor'}
                        </span>
                        <span aria-hidden="true" className="text-xs text-slate-400">·</span>
                        <span className="tabular-nums text-xs text-slate-400">
                          {formatRelativeTime(post.createdAt)}
                        </span>
                      </div>
                      {author?.tags && author.tags.length > 0 && (
                        <div className="mt-1">
                          <AnimatedTagsRow user={author} max={4} />
                        </div>
                      )}
                    </div>

                    {isMine && (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        title="Apagar postagem"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {/* Post Content */}
                  <div className="mt-2 whitespace-pre-wrap break-words leading-relaxed">
                    {post.segments && post.segments.length > 0 ? (
                      post.segments.map((seg, i) => {
                        ensureFontLoaded(seg.font);
                        const defaultDark = seg.color.toLowerCase() === '#0f172a';
                        return (
                          <span
                            key={i}
                            className={defaultDark ? 'text-slate-800 dark:text-slate-100' : ''}
                            style={{
                              color: defaultDark ? undefined : seg.color,
                              fontFamily: `'${seg.font}', sans-serif`,
                              fontSize: `${seg.size || 15}px`
                            }}
                          >
                            {seg.text}
                          </span>
                        );
                      })
                    ) : (
                      <p className="text-[15px] text-slate-800 dark:text-slate-100">{post.text}</p>
                    )}
                  </div>

                  {/* Media */}
                  {post.mediaType === 'image' && post.mediaUrl && (
                    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
                      <img
                        src={post.mediaUrl}
                        alt="Mídia da postagem"
                        referrerPolicy="no-referrer"
                        className="max-h-96 w-full object-cover"
                      />
                    </div>
                  )}
                  {post.mediaType === 'video' && post.mediaUrl && (
                    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
                      <video src={post.mediaUrl} controls className="max-h-96 w-full" />
                    </div>
                  )}
                  {post.mediaType === 'audio' && post.mediaUrl && (
                    <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-800">
                      <audio src={post.mediaUrl} controls className="w-full" />
                    </div>
                  )}

                  {/* Actions Row */}
                  <div className="mt-3 flex items-center gap-5 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleLike(post)}
                        className={`flex h-8 items-center gap-1.5 rounded-lg px-2 transition ${
                          isLiked
                            ? 'text-rose-500'
                            : 'hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/30'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-500' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenLikesModal(post.id)}
                        className="tabular-nums hover:underline"
                        title="Ver quem curtiu"
                      >
                        {post.likeCount || 0}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setOpenCommentsPostId((cur) => (cur === post.id ? null : post.id))
                      }
                      className="flex h-8 items-center gap-1.5 rounded-lg px-2 transition hover:bg-sky-50 hover:text-sky-600 dark:hover:bg-sky-950/30"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span className="tabular-nums">{post.commentCount || 0}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOpenCommentsPostId(post.id)}
                      className="flex h-8 items-center gap-1 rounded-lg px-2 transition hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <CornerDownRight className="h-4 w-4" />
                      <span>Responder</span>
                    </button>
                  </div>

                  {/* Threaded Twitter-style Comments */}
                  {openCommentsPostId === post.id && (
                    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                      {rootComments.map((c) => {
                        const cAuthor = usersMap[c.authorId];
                        const replies = comments.filter((r) => r.parentCommentId === c.id);
                        return (
                          <div key={c.id} className="space-y-2">
                            <div className="flex gap-2.5">
                              <div className="flex flex-col items-center">
                                <AvatarWithFrame
                                  user={cAuthor}
                                  size="xs"
                                  onClick={() => onPreviewUser(c.authorId)}
                                />
                                {replies.length > 0 && (
                                  <div className="mt-1 w-0.5 flex-1 bg-slate-200 dark:bg-slate-700" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 text-xs">
                                    <AnimatedNickname
                                      user={cAuthor}
                                      onClick={() => onPreviewUser(c.authorId)}
                                    />
                                    <span className="text-slate-400">@{cAuthor?.username}</span>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setReplyToComment(c)}
                                      className="text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                                    >
                                      Responder
                                    </button>
                                    {c.authorId === currentUser.uid && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteComment(post.id, c.id)}
                                        className="p-1 text-slate-400 hover:text-rose-500"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="mt-1 text-xs text-slate-800 dark:text-slate-200">
                                  {c.text}
                                </p>
                              </div>
                            </div>

                            {replies.map((r) => {
                              const rAuthor = usersMap[r.authorId];
                              return (
                                <div key={r.id} className="ml-8 flex gap-2.5">
                                  <AvatarWithFrame
                                    user={rAuthor}
                                    size="xs"
                                    onClick={() => onPreviewUser(r.authorId)}
                                  />
                                  <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <div className="flex items-center gap-1.5">
                                        <AnimatedNickname
                                          user={rAuthor}
                                          onClick={() => onPreviewUser(r.authorId)}
                                        />
                                        <span className="text-slate-400">@{rAuthor?.username}</span>
                                      </div>
                                      {r.authorId === currentUser.uid && (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteComment(post.id, r.id)}
                                          className="p-1 text-slate-400 hover:text-rose-500"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                    <p className="mt-1 text-xs text-slate-800 dark:text-slate-200">
                                      {r.text}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}

                      {replyToComment && (
                        <div className="flex items-center justify-between rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
                          <span>
                            Respondendo a @{usersMap[replyToComment.authorId]?.username || 'leitor'}
                          </span>
                          <button type="button" onClick={() => setReplyToComment(null)}>
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSendComment(post);
                            }
                          }}
                          placeholder="Escreva um comentário..."
                          className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => handleSendComment(post)}
                          className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-rose-500"
                        >
                          Enviar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Mood Billboard Config Modal */}
      {moodModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setMoodModalOpen(false)}
        >
          <form
            onSubmit={handleSaveMood}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Recado do Outdoor
              </h2>
              <button
                type="button"
                onClick={() => setMoodModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Preview */}
            <div
              className="flex min-h-16 items-center justify-center overflow-hidden rounded-2xl p-4 text-center"
              style={{ backgroundColor: moodDraft.bgColor || '#0f172a' }}
            >
              <span
                className="lj-anim-item text-base font-semibold"
                style={getTextAnimationStyle(
                  moodDraft.animationId,
                  moodDraft.color,
                  moodDraft.neon,
                  moodDraft.font,
                  moodDraft.color
                )}
              >
                {moodDraft.text || 'Prévia do seu recado animado ♡'}
              </span>
            </div>

            <input
              type="text"
              maxLength={140}
              value={moodDraft.text}
              onChange={(e) => setMoodDraft((m) => ({ ...m, text: e.target.value }))}
              placeholder="Escreva seu recado curto para o outdoor..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <SearchableStyleSelect
                label="Fonte (300+ opções)"
                value={moodDraft.font}
                options={fontOptions}
                onChange={(f) => setMoodDraft((m) => ({ ...m, font: f }))}
                isFontSelector
              />
              <SearchableStyleSelect
                label="Animação (300+ opções)"
                value={moodDraft.animationId}
                options={animOptions}
                onChange={(a) => setMoodDraft((m) => ({ ...m, animationId: a }))}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <ColorSpectrumPicker
                label="Cor do Texto 🌈"
                value={moodDraft.color}
                onChange={(c) => setMoodDraft((m) => ({ ...m, color: c }))}
                compact
              />
              <ColorSpectrumPicker
                label="Cor do Fundo 🌈"
                value={moodDraft.bgColor}
                onChange={(c) => setMoodDraft((m) => ({ ...m, bgColor: c }))}
                compact
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={moodDraft.neon}
                onChange={(e) => setMoodDraft((m) => ({ ...m, neon: e.target.checked }))}
                className="h-4 w-4 accent-rose-500"
              />
              <Palette className="h-3.5 w-3.5 text-rose-500" />
              Ativar Brilho Neon
            </label>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMoodDraft((m) => ({ ...m, text: '' }))}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Limpar
              </button>
              <button
                type="submit"
                disabled={savingMood}
                className="flex-1 rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
              >
                Salvar no Outdoor
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Likes List Modal */}
      {likesModalUsers !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setLikesModalUsers(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Curtido por</h3>
              <button type="button" onClick={() => setLikesModalUsers(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            {likesModalUsers.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">Nenhuma curtida ainda.</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {likesModalUsers.map((u) => (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => {
                      setLikesModalUsers(null);
                      onPreviewUser(u.uid);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <AvatarWithFrame user={u} size="sm" />
                    <div className="min-w-0">
                      <AnimatedNickname user={u} className="text-xs" />
                      <p className="text-[11px] text-slate-400">@{u.username}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
