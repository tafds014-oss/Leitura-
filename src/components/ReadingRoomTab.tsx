import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Crown,
  Link2,
  Plus,
  ZoomIn,
  ZoomOut,
  Sun,
  Moon,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Music,
  SlidersHorizontal,
  Trash2,
  Lock,
  ExternalLink,
  Upload,
  X,
  Users,
  Power,
  Send,
  SkipForward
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
  writeBatch
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { extractYouTubeId, fileToCompactDataUrl, generateId } from '../lib/mediaUtils';
import { FONT_CATALOG, ensureFontLoaded } from '../lib/stylesRegistry';
import type {
  ReadingRoom,
  RoomChapter,
  RoomChatMessage,
  RoomParticipant,
  UserPublic
} from '../types';
import { AnimatedNickname, AvatarWithFrame } from './UserIdentity';
import { ColorSpectrumPicker } from './ColorSpectrumPicker';
import { SearchableStyleSelect } from './SearchableStyleSelect';

interface ReadingRoomTabProps {
  currentUser: UserPublic;
  usersMap: Record<string, UserPublic>;
  wsRef: React.MutableRefObject<WebSocket | null>;
  onPreviewUser: (uid: string) => void;
}

export const ReadingRoomTab: React.FC<ReadingRoomTabProps> = ({
  currentUser,
  usersMap,
  wsRef,
  onPreviewUser
}) => {
  // Lobby state
  const [rooms, setRooms] = useState<ReadingRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<ReadingRoom | null>(null);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomCode, setNewRoomCode] = useState('');
  const [joinCodePrompt, setJoinCodePrompt] = useState<{ room: ReadingRoom; input: string } | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  // Inside-room state
  const [chapters, setChapters] = useState<RoomChapter[]>([]);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [liveParticipantUids, setLiveParticipantUids] = useState<string[]>([]);
  const [roomMessages, setRoomMessages] = useState<RoomChatMessage[]>([]);

  // Importer modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'url' | 'self_links' | 'self_html' | 'self_files'>('url');
  const [chapterUrl, setChapterUrl] = useState('');
  const [chapterTitle, setChapterTitle] = useState('');
  const [manualLinksText, setManualLinksText] = useState('');
  const [manualHtmlText, setManualHtmlText] = useState('');
  const [loadingChapter, setLoadingChapter] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [blockedSiteUrl, setBlockedSiteUrl] = useState<string | null>(null);

  // Reader Visual Controls (local + synced)
  const [zoom, setZoom] = useState(100);
  const [readerDark, setReaderDark] = useState(true);
  const [brightness, setBrightness] = useState(100);
  const [controlsPopupOpen, setControlsPopupOpen] = useState(false);
  const [leaderMenuOpen, setLeaderMenuOpen] = useState(false);
  const readerContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const isRemoteScrollingRef = useRef(false);
  const lastScrollEmitRef = useRef(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // YouTube Music state
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicMinimized, setMusicMinimized] = useState(false);
  const [ytInput, setYtInput] = useState('');
  const [ytVolume, setYtVolume] = useState(65);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Floating Chat Drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [chatFont, setChatFont] = useState('Plus Jakarta Sans');
  const [chatColor, setChatColor] = useState('#0f172a');
  const [chatStylePopup, setChatStylePopup] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const isLeader = activeRoom?.leaderId === currentUser.uid;
  const currentChapter = useMemo(
    () => chapters.find((c) => c.id === activeRoom?.currentChapterId) || chapters[0] || null,
    [chapters, activeRoom?.currentChapterId]
  );

  // Subscribe to open rooms in lobby
  useEffect(() => {
    const q = query(
      collection(db, 'rooms'),
      where('status', 'in', ['active', 'paused']),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRooms(snap.docs.map((d) => d.data() as ReadingRoom));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rooms')
    );
    return unsub;
  }, []);

  // Subscribe to activeRoom document, chapters, participants, and chat
  useEffect(() => {
    if (!activeRoom?.id) return;
    const rId = activeRoom.id;

    const unsubRoom = onSnapshot(
      doc(db, 'rooms', rId),
      (snap) => {
        if (!snap.exists()) {
          setActiveRoom(null);
          return;
        }
        const data = snap.data() as ReadingRoom;
        if (data.status === 'closed') {
          setActiveRoom(null);
          setLobbyError('A sala foi encerrada pelo líder.');
          return;
        }
        setActiveRoom(data);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `rooms/${rId}`)
    );

    const unsubChapters = onSnapshot(
      query(collection(db, 'rooms', rId, 'chapters'), where('roomId', '==', rId), orderBy('order', 'asc'), limit(500)),
      (snap) => {
        setChapters(snap.docs.map((d) => d.data() as RoomChapter));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${rId}/chapters`)
    );

    const unsubParts = onSnapshot(
      query(collection(db, 'rooms', rId, 'participants'), where('lastPage', '>=', 0), limit(100)),
      (snap) => {
        setParticipants(snap.docs.map((d) => d.data() as RoomParticipant));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${rId}/participants`)
    );

    const unsubMsgs = onSnapshot(
      query(collection(db, 'rooms', rId, 'messages'), where('roomId', '==', rId), orderBy('createdAt', 'asc'), limit(200)),
      (snap) => {
        setRoomMessages(snap.docs.map((d) => d.data() as RoomChatMessage));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${rId}/messages`)
    );

    return () => {
      unsubRoom();
      unsubChapters();
      unsubParts();
      unsubMsgs();
    };
  }, [activeRoom?.id]);

  // WebSocket Room Sync Listener & Join
  useEffect(() => {
    const ws = wsRef.current;
    if (!activeRoom?.id || !ws) return;

    const sendJoin = () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomId: activeRoom.id,
            leaderId: activeRoom.leaderId,
            currentPage: activeRoom.currentPage,
            currentChapterId: activeRoom.currentChapterId || null,
            status: activeRoom.status,
            autoScroll: activeRoom.autoScroll,
            autoScrollSpeed: activeRoom.autoScrollSpeed,
            youtubeVideoId: activeRoom.youtubeVideoId || '',
            youtubePlaying: activeRoom.youtubePlaying || false
          })
        );
      }
    };
    sendJoin();

    const onMessage = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'room:participants' && msg.roomId === activeRoom.id) {
          setLiveParticipantUids(msg.uids || []);
        }
        if (msg.type === 'room:closed' && msg.roomId === activeRoom.id) {
          setActiveRoom(null);
          setLobbyError('A sala foi encerrada pelo líder.');
        }
        if (msg.type === 'room:state' && msg.roomId === activeRoom.id && msg.state) {
          const st = msg.state;
          setActiveRoom((prev) =>
            prev
              ? {
                  ...prev,
                  leaderId: st.leaderId || prev.leaderId,
                  status: st.status || prev.status,
                  currentChapterId: st.currentChapterId ?? prev.currentChapterId,
                  currentPage: typeof st.currentPage === 'number' ? st.currentPage : prev.currentPage,
                  autoScroll: typeof st.autoScroll === 'boolean' ? st.autoScroll : prev.autoScroll,
                  autoScrollSpeed: st.autoScrollSpeed || prev.autoScrollSpeed,
                  youtubeVideoId: st.youtubeVideoId ?? prev.youtubeVideoId,
                  youtubePlaying: typeof st.youtubePlaying === 'boolean' ? st.youtubePlaying : prev.youtubePlaying
                }
              : prev
          );

          // Apply live scroll sync for non-leaders
          if (st.leaderId !== currentUser.uid && scrollAreaRef.current && typeof st.scrollRatio === 'number') {
            const el = scrollAreaRef.current;
            const maxScroll = el.scrollHeight - el.clientHeight;
            if (maxScroll > 0) {
              isRemoteScrollingRef.current = true;
              el.scrollTop = st.scrollRatio * maxScroll;
              setTimeout(() => {
                isRemoteScrollingRef.current = false;
              }, 80);
            }
          }
        }
      } catch {
        // ignore
      }
    };

    ws.addEventListener('message', onMessage);
    return () => {
      ws.removeEventListener('message', onMessage);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'room:leave', roomId: activeRoom.id }));
      }
    };
  }, [activeRoom?.id, wsRef, currentUser.uid]);

  // Auto-scroll loop (only runs when room is active + autoScroll enabled)
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'active' || !activeRoom.autoScroll || activeRoom.readerMode !== 'manhwa') {
      return;
    }
    const speedPx =
      activeRoom.autoScrollSpeed === 'slow' ? 1.1 : activeRoom.autoScrollSpeed === 'fast' ? 3.8 : 2.2;
    let rafId = 0;
    const step = () => {
      const el = scrollAreaRef.current;
      if (el) {
        el.scrollTop += speedPx;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [activeRoom?.status, activeRoom?.autoScroll, activeRoom?.autoScrollSpeed, activeRoom?.readerMode]);

  // YouTube PostMessage Play/Pause & Volume sync
  useEffect(() => {
    const iframe = ytIframeRef.current;
    if (!iframe || !iframe.contentWindow || !activeRoom?.youtubeVideoId) return;
    const cmd = activeRoom.youtubePlaying ? 'playVideo' : 'pauseVideo';
    iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: cmd, args: [] }), '*');
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: 'command', func: 'setVolume', args: [ytVolume] }),
      '*'
    );
  }, [activeRoom?.youtubePlaying, activeRoom?.youtubeVideoId, ytVolume]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomMessages.length, chatOpen]);

  const emitRoomSync = (patch: Record<string, unknown>) => {
    if (!activeRoom || !isLeader) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'room:sync', roomId: activeRoom.id, patch }));
    }
  };

  const persistRoomPatch = async (patch: Partial<ReadingRoom>) => {
    if (!activeRoom || !isLeader) return;
    emitRoomSync(patch);
    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        ...patch,
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoom.id}`);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setLobbyError(null);
    if (!newRoomName.trim()) return;
    const roomId = generateId('room');
    const room: ReadingRoom = {
      id: roomId,
      name: newRoomName.trim().slice(0, 80),
      hasPassword: Boolean(newRoomCode.trim()),
      accessCode: newRoomCode.trim(),
      leaderId: currentUser.uid,
      status: 'active',
      readerMode: 'manhwa',
      currentChapterId: null,
      currentPage: 0,
      autoScroll: false,
      autoScrollSpeed: 'medium',
      youtubeVideoId: '',
      youtubePlaying: false,
      youtubeQueue: []
    };
    try {
      await setDoc(doc(db, 'rooms', roomId), {
        ...room,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      await setDoc(doc(db, 'rooms', roomId, 'participants', currentUser.uid), {
        uid: currentUser.uid,
        lastChapterId: null,
        lastPage: 0,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setNewRoomName('');
      setNewRoomCode('');
      setActiveRoom(room);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'rooms');
    }
  };

  const enterRoom = async (room: ReadingRoom) => {
    setLobbyError(null);
    if (room.hasPassword && room.leaderId !== currentUser.uid) {
      setJoinCodePrompt({ room, input: '' });
      return;
    }
    await finalizeJoinRoom(room);
  };

  const finalizeJoinRoom = async (room: ReadingRoom) => {
    try {
      await setDoc(
        doc(db, 'rooms', room.id, 'participants', currentUser.uid),
        {
          uid: currentUser.uid,
          lastChapterId: room.currentChapterId || null,
          lastPage: room.currentPage || 0,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      setActiveRoom(room);
      setJoinCodePrompt(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `rooms/${room.id}/participants`);
    }
  };

  const saveChapterToRoom = async (title: string, sourceUrl: string, images: string[], blocked: boolean) => {
    if (!activeRoom) return;
    if (chapters.length >= 500) {
      setImportError('Limite máximo de 500 capítulos nesta sala atingido.');
      return;
    }
    const chapId = generateId('chap');
    const order = chapters.length + 1;
    const newChapter: RoomChapter = {
      id: chapId,
      roomId: activeRoom.id,
      order,
      title: (title || `Capítulo ${order}`).slice(0, 140),
      sourceUrl: sourceUrl.slice(0, 1000),
      images: images.slice(0, 250),
      blocked
    } as RoomChapter;

    await setDoc(doc(db, 'rooms', activeRoom.id, 'chapters', chapId), {
      ...newChapter,
      createdBy: currentUser.uid,
      createdAt: serverTimestamp()
    });

    if (isLeader) {
      await persistRoomPatch({
        currentChapterId: chapId,
        currentPage: 0
      });
    }
    setImportModalOpen(false);
    setBlockedSiteUrl(null);
    setChapterUrl('');
    setChapterTitle('');
    setManualLinksText('');
    setManualHtmlText('');
  };

  const handleLoadChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom) return;
    setImportError(null);
    setBlockedSiteUrl(null);
    setLoadingChapter(true);

    try {
      const payload =
        importMode === 'url'
          ? { url: chapterUrl.trim() }
          : importMode === 'self_links'
          ? { url: chapterUrl.trim(), manualLinks: manualLinksText }
          : { url: chapterUrl.trim(), rawHtml: manualHtmlText };

      const resp = await fetch('/api/extract-chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();

      if (data.blocked) {
        setBlockedSiteUrl(data.sourceUrl || chapterUrl.trim());
        setImportError(
          data.message ||
            'Este site não permite exibição direta. Use o botão abaixo para abrir no navegador.'
        );
        return;
      }
      if (!resp.ok || !Array.isArray(data.images) || data.images.length === 0) {
        setImportError(data.error || 'Não foi possível extrair imagens deste capítulo.');
        return;
      }

      await saveChapterToRoom(
        chapterTitle.trim() || data.title || `Capítulo ${chapters.length + 1}`,
        data.sourceUrl || chapterUrl.trim(),
        data.images,
        false
      );
    } catch {
      setImportError('Falha ao conectar com o extrator de capítulos.');
    } finally {
      setLoadingChapter(false);
    }
  };

  const handleUploadChapterImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setLoadingChapter(true);
    setImportError(null);
    try {
      const urls: string[] = [];
      for (const f of files.slice(0, 40)) {
        const u = await fileToCompactDataUrl(f, { maxWidth: 1100, maxHeight: 1600, maxBytes: 180000 });
        urls.push(u);
      }
      await saveChapterToRoom(
        chapterTitle.trim() || `Capítulo ${chapters.length + 1}`,
        'upload-local',
        urls,
        false
      );
    } catch (err: any) {
      setImportError(err?.message || 'Erro ao carregar imagens locais.');
    } finally {
      setLoadingChapter(false);
    }
  };

  const handleLeaderScroll = () => {
    if (!isLeader || isRemoteScrollingRef.current || !scrollAreaRef.current) return;
    const now = Date.now();
    if (now - lastScrollEmitRef.current < 45) return;
    lastScrollEmitRef.current = now;
    const el = scrollAreaRef.current;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 0) return;
    emitRoomSync({ scrollRatio: el.scrollTop / maxScroll });
  };

  const handlePageChange = async (delta: number) => {
    if (!activeRoom || !currentChapter || !isLeader) return;
    const total = currentChapter.images.length;
    const next = Math.max(0, Math.min(total - 1, (activeRoom.currentPage || 0) + delta));
    await persistRoomPatch({ currentPage: next });
    await setDoc(
      doc(db, 'rooms', activeRoom.id, 'participants', currentUser.uid),
      {
        uid: currentUser.uid,
        lastChapterId: currentChapter.id,
        lastPage: next,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  };

  const handleSelectChapter = async (chapId: string) => {
    if (!activeRoom) return;
    // Save user's own progress
    await setDoc(
      doc(db, 'rooms', activeRoom.id, 'participants', currentUser.uid),
      {
        uid: currentUser.uid,
        lastChapterId: chapId,
        lastPage: 0,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    if (isLeader) {
      await persistRoomPatch({ currentChapterId: chapId, currentPage: 0 });
    }
  };

  const handleToggleFullscreen = () => {
    if (!readerContainerRef.current) return;
    if (!document.fullscreenElement) {
      readerContainerRef.current.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const handleCloseRoom = async () => {
    if (!activeRoom || !isLeader) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'room:close', roomId: activeRoom.id }));
    }
    await updateDoc(doc(db, 'rooms', activeRoom.id), {
      status: 'closed',
      updatedAt: serverTimestamp()
    });
    setActiveRoom(null);
  };

  const handleSendRoomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !chatText.trim()) return;
    const mid = generateId('rmsg');
    const text = chatText.trim();
    setChatText('');
    try {
      await setDoc(doc(db, 'rooms', activeRoom.id, 'messages', mid), {
        id: mid,
        roomId: activeRoom.id,
        senderId: currentUser.uid,
        text,
        style: { font: chatFont, color: chatColor },
        createdAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${activeRoom.id}/messages`);
    }
  };

  const handleDeleteRoomMessage = async (msgId: string) => {
    if (!activeRoom) return;
    setRoomMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      await deleteDoc(doc(db, 'rooms', activeRoom.id, 'messages', msgId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `rooms/${activeRoom.id}/messages/${msgId}`);
    }
  };

  const handleClearRoomChat = async () => {
    if (!activeRoom || !isLeader) return;
    const batch = writeBatch(db);
    for (const m of roomMessages) {
      batch.delete(doc(db, 'rooms', activeRoom.id, 'messages', m.id));
    }
    setRoomMessages([]);
    await batch.commit();
  };

  const handleAddYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom) return;
    const id = extractYouTubeId(ytInput);
    if (!id) return;
    const nextQueue = [...(activeRoom.youtubeQueue || []), { id, title: `YouTube (${id})` }].slice(-20);
    await persistRoomPatch({
      youtubeVideoId: activeRoom.youtubeVideoId || id,
      youtubePlaying: true,
      youtubeQueue: nextQueue
    });
    setYtInput('');
    setMusicOpen(true);
    setMusicMinimized(false);
  };

  const handleNextTrack = async () => {
    if (!activeRoom || !isLeader || !activeRoom.youtubeQueue?.length) return;
    const queueList = activeRoom.youtubeQueue;
    const idx = queueList.findIndex((q) => q.id === activeRoom.youtubeVideoId);
    const nextItem = queueList[(idx + 1) % queueList.length];
    if (nextItem) {
      await persistRoomPatch({ youtubeVideoId: nextItem.id, youtubePlaying: true });
    }
  };

  const fontOptions = useMemo(() => FONT_CATALOG.map((f) => ({ id: f, label: f })), []);
  const myProgress = participants.find((p) => p.uid === currentUser.uid);

  // =========================================================================
  // LOBBY VIEW (Create / Join Open Rooms)
  // =========================================================================
  if (!activeRoom) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 pb-20">
        {lobbyError && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
            {lobbyError}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-5">
          <form
            onSubmit={handleCreateRoom}
            className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 md:col-span-2"
          >
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Criar Sala</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              A sala permanece aberta até você clicar em Encerrar Sala.
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Nome da Sala
              </label>
              <input
                type="text"
                required
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Ex: Clube do Mangá da Noite"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Senha ou Código de Acesso (opcional)
              </label>
              <input
                type="text"
                value={newRoomCode}
                onChange={(e) => setNewRoomCode(e.target.value)}
                placeholder="Deixe vazio para sala aberta"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-2xl bg-rose-500 py-3 text-sm font-semibold text-white transition hover:bg-rose-600"
            >
              Criar Sala
            </button>
          </form>

          <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 md:col-span-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Entrar na Sala</h2>
            {rooms.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                Nenhuma sala aberta no momento. Crie uma ao lado!
              </p>
            ) : (
              <div className="space-y-2.5">
                {rooms.map((r) => {
                  const leader = usersMap[r.leaderId];
                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3.5 transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {r.hasPassword && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {r.name}
                          </p>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                          <Crown className="h-3.5 w-3.5 text-amber-500" />
                          <AnimatedNickname user={leader} className="text-xs" />
                          <span>·</span>
                          <span>{r.status === 'paused' ? 'Pausada' : 'Ativa'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => enterRoom(r)}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 whitespace-nowrap shrink-0"
                      >
                        Entrar na Sala
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {joinCodePrompt && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            onClick={() => setJoinCodePrompt(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Código da Sala: {joinCodePrompt.room.name}
              </h3>
              <input
                type="password"
                value={joinCodePrompt.input}
                onChange={(e) =>
                  setJoinCodePrompt((j) => (j ? { ...j, input: e.target.value } : null))
                }
                placeholder="Digite a senha ou código"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setJoinCodePrompt(null)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (joinCodePrompt.input.trim() === (joinCodePrompt.room.accessCode || '')) {
                      finalizeJoinRoom(joinCodePrompt.room);
                    } else {
                      setLobbyError('Código de acesso incorreto.');
                      setJoinCodePrompt(null);
                    }
                  }}
                  className="flex-1 rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white"
                >
                  Entrar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // ACTIVE SYNCHRONIZED READING ROOM (75%-80%+ WIDE CANVAS)
  // =========================================================================
  const leaderUser = usersMap[activeRoom.leaderId];

  return (
    <div
      ref={readerContainerRef}
      className="relative flex h-[calc(100vh-5.5rem)] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"
    >
      {/* Clean, Uncluttered Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveRoom(null)}
            className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Sair
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
              {activeRoom.name}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Crown className="h-3 w-3 text-amber-500" />
              <span>Líder:</span>
              <AnimatedNickname
                user={leaderUser}
                onClick={() => onPreviewUser(activeRoom.leaderId)}
                className="text-[11px]"
              />
              <span>·</span>
              <span className="tabular-nums">{Math.max(1, liveParticipantUids.length)} na sala</span>
            </div>
          </div>
        </div>

        {/* Chapter Selector (up to 500 chapters) + Action Triggers */}
        <div className="flex flex-wrap items-center gap-1.5">
          {chapters.length > 0 && (
            <select
              value={currentChapter?.id || ''}
              onChange={(e) => handleSelectChapter(e.target.value)}
              className="max-w-44 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.order}. {ch.title}
                </option>
              ))}
            </select>
          )}

          {/* Big clear Play / Pause button for Leader */}
          {isLeader && (
            <button
              type="button"
              onClick={() =>
                persistRoomPatch({
                  status: activeRoom.status === 'paused' ? 'active' : 'paused',
                  autoScroll: activeRoom.status === 'paused' ? activeRoom.autoScroll : false
                })
              }
              className={`flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white transition ${
                activeRoom.status === 'paused'
                  ? 'bg-emerald-500 hover:bg-emerald-600'
                  : 'bg-amber-500 hover:bg-amber-600'
              }`}
            >
              {activeRoom.status === 'paused' ? (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Retomar
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pausar Sala
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-rose-500 px-3 text-xs font-semibold text-white transition hover:bg-rose-600"
          >
            <Plus className="h-3.5 w-3.5" />
            Capítulo
          </button>

          <button
            type="button"
            onClick={() => setControlsPopupOpen((v) => !v)}
            title="Controles de Leitura"
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leitura</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMusicOpen((v) => !v);
              setMusicMinimized(false);
            }}
            title="Música do YouTube"
            className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Music className="h-3.5 w-3.5" />
          </button>

          {isLeader && (
            <button
              type="button"
              onClick={() => setLeaderMenuOpen((v) => !v)}
              title="Opções do Líder"
              className="flex h-9 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
            >
              <Crown className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Pop-up: Reading Controls */}
      {controlsPopupOpen && (
        <div className="absolute right-3 top-14 z-30 w-72 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 dark:text-white">Controles de Leitura</span>
            <button type="button" onClick={() => setControlsPopupOpen(false)}>
              <X className="h-4 w-4 text-slate-400" />
            </button>
          </div>

          {isLeader && (
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => persistRoomPatch({ readerMode: 'manhwa' })}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                  activeRoom.readerMode === 'manhwa'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                Manhwa (↕)
              </button>
              <button
                type="button"
                onClick={() => persistRoomPatch({ readerMode: 'manga', autoScroll: false })}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                  activeRoom.readerMode === 'manga'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                Mangá (← →)
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-300">Zoom ({zoom}%)</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(50, z - 10))}
                className="rounded-lg border border-slate-200 p-1.5 dark:border-slate-700"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(200, z + 10))}
                className="rounded-lg border border-slate-200 p-1.5 dark:border-slate-700"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Brilho</span>
              <span className="tabular-nums">{brightness}%</span>
            </div>
            <input
              type="range"
              min={40}
              max={130}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              className="w-full accent-rose-500"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setReaderDark((d) => !d)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-medium dark:border-slate-700"
            >
              {readerDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {readerDark ? 'Fundo Claro' : 'Fundo Escuro'}
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-medium dark:border-slate-700"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              Tela Cheia
            </button>
          </div>

          {isLeader && activeRoom.readerMode === 'manhwa' && (
            <div className="space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Rolagem Automática
                </span>
                <button
                  type="button"
                  onClick={() => persistRoomPatch({ autoScroll: !activeRoom.autoScroll })}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold text-white ${
                    activeRoom.autoScroll ? 'bg-rose-500' : 'bg-slate-600'
                  }`}
                >
                  {activeRoom.autoScroll ? 'Ligada' : 'Desligada'}
                </button>
              </div>
              <div className="flex gap-1">
                {(['slow', 'medium', 'fast'] as const).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => persistRoomPatch({ autoScrollSpeed: sp })}
                    className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold ${
                      activeRoom.autoScrollSpeed === sp
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    ⚡ {sp === 'slow' ? 'Lenta' : sp === 'medium' ? 'Média' : 'Rápida'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pop-up: Leader Controls (Transfer / Close) */}
      {leaderMenuOpen && isLeader && (
        <div className="absolute right-3 top-14 z-30 w-72 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 dark:text-white">Controles do Líder</span>
            <button type="button" onClick={() => setLeaderMenuOpen(false)}>
              <X className="h-4 w-4 text-slate-400" />
            </button>
          </div>
          <div>
            <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-500">
              <Users className="h-3.5 w-3.5" />
              Passar Liderança
            </p>
            <div className="max-h-36 space-y-1 overflow-y-auto">
              {participants
                .filter((p) => p.uid !== currentUser.uid)
                .map((p) => {
                  const u = usersMap[p.uid];
                  return (
                    <button
                      key={p.uid}
                      type="button"
                      onClick={() => {
                        persistRoomPatch({ leaderId: p.uid });
                        setLeaderMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <AnimatedNickname user={u} />
                      <span className="text-[11px] text-rose-500">Tornar Líder</span>
                    </button>
                  );
                })}
              {participants.filter((p) => p.uid !== currentUser.uid).length === 0 && (
                <p className="text-[11px] text-slate-400">Nenhum outro participante na sala ainda.</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseRoom}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Power className="h-3.5 w-3.5" />
            Encerrar Sala para Todos
          </button>
        </div>
      )}

      {/* Main Reader Canvas (occupies full remaining height/width = 80%+ of screen) */}
      <div className="relative flex flex-1 overflow-hidden">
        <div
          ref={scrollAreaRef}
          onScroll={handleLeaderScroll}
          className={`flex-1 overflow-y-auto px-2 py-4 transition-colors ${
            readerDark ? 'bg-slate-950' : 'bg-slate-100'
          }`}
          style={{ filter: `brightness(${brightness}%)` }}
        >
          {activeRoom.status === 'paused' && (
            <div className="sticky top-2 z-20 mx-auto mb-3 max-w-sm rounded-full bg-amber-500 px-4 py-1.5 text-center text-xs font-semibold text-white shadow">
              Sala pausada pelo líder
            </div>
          )}

          {!currentChapter ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-sm font-medium text-slate-400">
                Nenhum capítulo carregado ainda. Cole o link de um capítulo para ler juntos!
              </p>
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="flex items-center gap-2 rounded-2xl bg-rose-500 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-600"
              >
                <Link2 className="h-4 w-4" />
                Carregar Capítulo
              </button>
              {myProgress?.lastChapterId && (
                <p className="text-xs text-slate-400">Você parou anteriormente na página {myProgress.lastPage + 1}</p>
              )}
            </div>
          ) : activeRoom.readerMode === 'manhwa' ? (
            <div className="mx-auto flex flex-col items-center" style={{ width: `${Math.min(100, zoom)}%`, maxWidth: '920px' }}>
              {currentChapter.images.map((src, idx) => (
                <img
                  key={`${currentChapter.id}_${idx}`}
                  src={src}
                  alt={`Página ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="block w-full select-none"
                />
              ))}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center">
              <div className="relative flex max-h-full items-center justify-center" style={{ width: `${Math.min(100, zoom)}%`, maxWidth: '920px' }}>
                {currentChapter.images[activeRoom.currentPage || 0] && (
                  <img
                    src={currentChapter.images[activeRoom.currentPage || 0]}
                    alt={`Página ${(activeRoom.currentPage || 0) + 1}`}
                    referrerPolicy="no-referrer"
                    className="max-h-[82vh] w-auto object-contain select-none"
                  />
                )}
              </div>
              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-black/70 px-4 py-2 text-xs text-white">
                <button
                  type="button"
                  disabled={!isLeader || (activeRoom.currentPage || 0) <= 0}
                  onClick={() => handlePageChange(-1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="tabular-nums font-medium">
                  Página {(activeRoom.currentPage || 0) + 1} / {currentChapter.images.length}
                </span>
                <button
                  type="button"
                  disabled={!isLeader || (activeRoom.currentPage || 0) >= currentChapter.images.length - 1}
                  onClick={() => handlePageChange(1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Side Room Chat Drawer (Desktop side panel, never covers reader; Mobile floating overlay) */}
        {chatOpen && (
          <aside className="absolute inset-y-0 right-0 z-30 flex w-80 max-w-full flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:static sm:shadow-none">
            <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-900 dark:text-white">Chat da Sala</span>
              <div className="flex items-center gap-1">
                {isLeader && roomMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearRoomChat}
                    className="rounded-lg px-2 py-1 text-[11px] font-medium text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    Apagar tudo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
              {roomMessages.map((m) => {
                const sender = usersMap[m.senderId];
                const canDel = m.senderId === currentUser.uid || isLeader;
                if (m.style?.font) ensureFontLoaded(m.style.font);
                return (
                  <div key={m.id} className="group flex items-start gap-2">
                    <AvatarWithFrame
                      user={sender}
                      size="xs"
                      onClick={() => onPreviewUser(m.senderId)}
                    />
                    <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-1.5 dark:bg-slate-800">
                      <div className="flex items-center justify-between gap-1">
                        <AnimatedNickname
                          user={sender}
                          onClick={() => onPreviewUser(m.senderId)}
                          className="text-[11px]"
                        />
                        {canDel && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRoomMessage(m.id)}
                            className="opacity-60 hover:text-rose-500 hover:opacity-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <p
                        className="mt-0.5 break-words text-xs"
                        style={{
                          fontFamily: m.style?.font ? `'${m.style.font}', sans-serif` : undefined,
                          color:
                            m.style?.color && m.style.color !== '#0f172a'
                              ? m.style.color
                              : undefined
                        }}
                      >
                        {m.text}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={chatBottomRef} />
            </div>

            {/* Clean Pop-up Font/Color Picker for Room Chat */}
            {chatStylePopup && (
              <div className="space-y-2.5 border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/80">
                <SearchableStyleSelect
                  label="Fonte do Chat"
                  value={chatFont}
                  options={fontOptions}
                  onChange={setChatFont}
                  isFontSelector
                />
                <ColorSpectrumPicker
                  label="Cor da Mensagem 🌈"
                  value={chatColor}
                  onChange={setChatColor}
                  compact
                />
              </div>
            )}

            <form
              onSubmit={handleSendRoomMessage}
              className="flex items-center gap-1.5 border-t border-slate-200 p-2.5 dark:border-slate-800"
            >
              <button
                type="button"
                onClick={() => setChatStylePopup((v) => !v)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                title="Fonte e Cor"
              >
                Aa
              </button>
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Conversar na sala..."
                style={{
                  fontFamily: `'${chatFont}', sans-serif`,
                  color: chatColor !== '#0f172a' ? chatColor : undefined
                }}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white hover:bg-rose-600"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </aside>
        )}
      </div>

      {/* Floating YouTube Mini-Player */}
      {(musicOpen || activeRoom.youtubeVideoId) && (
        <div className="absolute bottom-4 left-4 z-30 w-72 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between bg-slate-900 px-3 py-2 text-white">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <Music className="h-3.5 w-3.5 text-rose-400" />
              Música da Sala
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMusicMinimized((m) => !m)}
                className="rounded px-1.5 py-0.5 text-[11px] hover:bg-white/10"
              >
                {musicMinimized ? 'Abrir' : 'Minimizar'}
              </button>
              <button type="button" onClick={() => setMusicOpen(false)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {!musicMinimized && (
            <div className="space-y-2.5 p-3">
              {activeRoom.youtubeVideoId && (
                <div className="overflow-hidden rounded-xl bg-black">
                  <iframe
                    ref={ytIframeRef}
                    className="h-32 w-full"
                    src={`https://www.youtube.com/embed/${activeRoom.youtubeVideoId}?enablejsapi=1&autoplay=${
                      activeRoom.youtubePlaying ? 1 : 0
                    }`}
                    title="YouTube Music"
                    allow="autoplay; encrypted-media"
                  />
                </div>
              )}

              <div className="flex items-center gap-2">
                {isLeader && activeRoom.youtubeVideoId && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        persistRoomPatch({ youtubePlaying: !activeRoom.youtubePlaying })
                      }
                      className="flex h-8 items-center gap-1 rounded-lg bg-rose-500 px-2.5 text-xs font-semibold text-white"
                    >
                      {activeRoom.youtubePlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleNextTrack}
                      title="Próxima"
                      className="flex h-8 items-center rounded-lg border border-slate-200 px-2 text-xs dark:border-slate-700"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={ytVolume}
                  onChange={(e) => setYtVolume(Number(e.target.value))}
                  className="flex-1 accent-rose-500"
                  title="Volume"
                />
              </div>

              <form onSubmit={handleAddYouTube} className="flex gap-1.5">
                <input
                  type="text"
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                  placeholder="Cole link do YouTube..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-900"
                >
                  Reproduzir Música
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Floating Chat Toggle Button */}
      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          title="Abrir Chat da Sala"
          className="absolute bottom-4 right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-rose-500 text-white shadow-xl transition hover:scale-105 hover:bg-rose-600"
        >
          <MessageCircle className="h-5 w-5" />
          {roomMessages.length > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-900 px-1 text-[10px] font-bold text-white">
              {roomMessages.length}
            </span>
          )}
        </button>
      )}

      {/* Chapter Importer Modal (URL Auto-Extract + Self-Import) */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setImportModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Carregar Capítulo ({chapters.length}/500)
              </h3>
              <button type="button" onClick={() => setImportModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 sm:grid-cols-4 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setImportMode('url');
                  setImportError(null);
                  setBlockedSiteUrl(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold ${
                  importMode === 'url' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : 'text-slate-500'
                }`}
              >
                Link do Site
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportMode('self_links');
                  setImportError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold ${
                  importMode === 'self_links' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : 'text-slate-500'
                }`}
              >
                Colar Imagens
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportMode('self_html');
                  setImportError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold ${
                  importMode === 'self_html' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : 'text-slate-500'
                }`}
              >
                Colar HTML
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportMode('self_files');
                  setImportError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold ${
                  importMode === 'self_files' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : 'text-slate-500'
                }`}
              >
                Enviar Fotos
              </button>
            </div>

            <input
              type="text"
              value={chapterTitle}
              onChange={(e) => setChapterTitle(e.target.value)}
              placeholder="Título do capítulo (opcional, ex: Cap. 1)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
            />

            {importMode === 'self_files' ? (
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center transition hover:border-rose-400 dark:border-slate-700">
                <Upload className="h-6 w-6 text-rose-500" />
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Selecionar imagens do capítulo
                </span>
                <span className="text-xs text-slate-400">JPG, PNG ou WebP (até 40 páginas por envio)</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadChapterImages}
                />
              </label>
            ) : (
              <form onSubmit={handleLoadChapter} className="space-y-3">
                <input
                  type="url"
                  required={importMode === 'url'}
                  value={chapterUrl}
                  onChange={(e) => setChapterUrl(e.target.value)}
                  placeholder="https://mangadash.net/capitulo/... ou mangalivre.to/..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
                />

                {importMode === 'self_links' && (
                  <textarea
                    rows={5}
                    required
                    value={manualLinksText}
                    onChange={(e) => setManualLinksText(e.target.value)}
                    placeholder="Importar por si mesmo: cole os links diretos das imagens da página do mangá (um por linha)..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
                  />
                )}

                {importMode === 'self_html' && (
                  <textarea
                    rows={5}
                    required
                    value={manualHtmlText}
                    onChange={(e) => setManualHtmlText(e.target.value)}
                    placeholder="Importar por si mesmo: abra o capítulo no seu navegador, pressione Ctrl+U (Ver código-fonte), copie tudo e cole aqui..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
                  />
                )}

                <button
                  type="submit"
                  disabled={loadingChapter}
                  className="w-full rounded-2xl bg-rose-500 py-3 text-sm font-semibold text-white transition hover:bg-rose-600 disabled:opacity-60"
                >
                  {loadingChapter ? 'Extraindo imagens...' : 'Carregar Capítulo'}
                </button>
              </form>
            )}

            {importError && (
              <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-200">
                <p className="font-semibold">
                  {blockedSiteUrl ? `🔒 ${importError}` : importError}
                </p>
                {blockedSiteUrl && (
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={blockedSiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Abrir Externamente
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setImportMode('self_html');
                        setImportError(null);
                      }}
                      className="rounded-xl border border-amber-400 px-3.5 py-2 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40"
                    >
                      Importar por Si Mesmo (Colar HTML)
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
