import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Send,
  Image as ImageIcon,
  Mic,
  Square,
  Smile,
  SlidersHorizontal,
  Trash2,
  CheckCheck,
  X,
  Users,
  ArrowLeft
} from 'lucide-react';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { fileToCompactDataUrl, formatRelativeTime, generateId } from '../lib/mediaUtils';
import { FONT_CATALOG, ensureFontLoaded } from '../lib/stylesRegistry';
import type { Conversation, ConversationMessage, UserPublic } from '../types';
import { AnimatedNickname, AvatarWithFrame } from './UserIdentity';
import { ColorSpectrumPicker } from './ColorSpectrumPicker';
import { SearchableStyleSelect } from './SearchableStyleSelect';

interface MessagesTabProps {
  currentUser: UserPublic;
  usersMap: Record<string, UserPublic>;
  friendUids: string[];
  onlineUids: string[];
  wsRef: React.MutableRefObject<WebSocket | null>;
  initialConvId?: string | null;
  onPreviewUser: (uid: string) => void;
}

const QUICK_EMOJIS = ['♡', '✨', '📖', '😂', '😭', '🔥', '😍', '🥺', '👏', '🌙', '☕', '🎧', '🌸', '⚡', '💯', '🫶'];

export const MessagesTab: React.FC<MessagesTabProps> = ({
  currentUser,
  usersMap,
  friendUids,
  onlineUids,
  wsRef,
  initialConvId,
  onPreviewUser
}) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConvId || null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, boolean>>({});

  // Create group modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupPhoto, setGroupPhoto] = useState('');
  const [groupMembers, setGroupMembers] = useState<string[]>([]);

  // Composer & Customization state
  const [text, setText] = useState('');
  const [msgFont, setMsgFont] = useState('Plus Jakarta Sans');
  const [textColor, setTextColor] = useState('#0f172a');
  const [bubbleColor, setBubbleColor] = useState('#f1f5f9');
  const [stylePopupOpen, setStylePopupOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const [recordingAudio, setRecordingAudio] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialConvId) setActiveConvId(initialConvId);
  }, [initialConvId]);

  // Listen to user's conversations
  useEffect(() => {
    const q = query(
      collection(db, 'conversations'),
      where('participantIds', 'array-contains', currentUser.uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Conversation);
        setConversations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );
    return unsub;
  }, [currentUser.uid]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  // Listen to messages in active conversation
  useEffect(() => {
    if (!activeConvId) return;
    const q = query(
      collection(db, 'conversations', activeConvId, 'messages'),
      where('convId', '==', activeConvId),
      orderBy('createdAt', 'asc'),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ConversationMessage);
        setMessages(list);
        // Mark incoming unread messages as read ("✓ Visto")
        for (const m of list) {
          if (m.senderId !== currentUser.uid && !(m.readBy || []).includes(currentUser.uid)) {
            updateDoc(doc(db, 'conversations', activeConvId, 'messages', m.id), {
              readBy: [...(m.readBy || []), currentUser.uid]
            }).catch(() => {});
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `conversations/${activeConvId}/messages`)
    );
    return unsub;
  }, [activeConvId, currentUser.uid]);

  // WebSocket live typing listener
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws) return;
    const onMessage = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'chat:typing' && msg.convId === activeConvId) {
          setTypingUsers((prev) => ({ ...prev, [msg.uid]: Boolean(msg.typing) }));
        }
      } catch {
        // ignore
      }
    };
    ws.addEventListener('message', onMessage);
    return () => ws.removeEventListener('message', onMessage);
  }, [wsRef, activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConvId]);

  const emitTyping = (isTyping: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !activeConv) return;
    ws.send(
      JSON.stringify({
        type: 'chat:typing',
        convId: activeConv.id,
        participantIds: activeConv.participantIds,
        typing: isTyping
      })
    );
  };

  const handleTextChange = (val: string) => {
    setText(val);
    emitTyping(true);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => emitTyping(false), 1800);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const convId = generateId('grp');
    const participants = Array.from(new Set([currentUser.uid, ...groupMembers])).slice(0, 30);
    try {
      await setDoc(doc(db, 'conversations', convId), {
        id: convId,
        type: 'group',
        name: groupName.trim().slice(0, 80),
        photoUrl: groupPhoto || '',
        participantIds: participants,
        createdBy: currentUser.uid,
        bgConfig: { mode: 'solid', color: '', imageUrl: '' },
        lastMessageText: 'Grupo criado',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setGroupModalOpen(false);
      setGroupName('');
      setGroupPhoto('');
      setGroupMembers([]);
      setActiveConvId(convId);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'conversations');
    }
  };

  const sendMessage = async (
    payload: { text?: string; mediaType: 'none' | 'image' | 'audio'; mediaUrl?: string }
  ) => {
    if (!activeConv) return;
    const mid = generateId('msg');
    emitTyping(false);
    try {
      await setDoc(doc(db, 'conversations', activeConv.id, 'messages', mid), {
        id: mid,
        convId: activeConv.id,
        senderId: currentUser.uid,
        text: payload.text || '',
        mediaType: payload.mediaType,
        mediaUrl: payload.mediaUrl || '',
        style: {
          font: msgFont,
          textColor,
          bubbleColor
        },
        readBy: [currentUser.uid],
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'conversations', activeConv.id), {
        lastMessageText:
          payload.mediaType === 'image'
            ? '📷 Imagem'
            : payload.mediaType === 'audio'
            ? '🎤 Áudio'
            : (payload.text || '').slice(0, 80),
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `conversations/${activeConv.id}/messages`);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const t = text.trim();
    setText('');
    await sendMessage({ text: t, mediaType: 'none' });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await fileToCompactDataUrl(file, { maxWidth: 1000, maxHeight: 1000, maxBytes: 420000 });
      await sendMessage({ mediaType: 'image', mediaUrl: url });
    } catch {
      // ignore oversized
    }
  };

  const toggleAudioRecord = async () => {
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
        if (blob.size > 550000) return;
        const reader = new FileReader();
        reader.onload = () => {
          sendMessage({ mediaType: 'audio', mediaUrl: String(reader.result || '') });
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecordingAudio(true);
    } catch {
      // ignore permission denial
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeConv) return;
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      await deleteDoc(doc(db, 'conversations', activeConv.id, 'messages', msgId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `conversations/${activeConv.id}/messages/${msgId}`);
    }
  };

  const handleClearConversation = async () => {
    if (!activeConv) return;
    const batch = writeBatch(db);
    for (const m of messages) {
      if (m.senderId === currentUser.uid || activeConv.createdBy === currentUser.uid) {
        batch.delete(doc(db, 'conversations', activeConv.id, 'messages', m.id));
      }
    }
    await batch.commit().catch(() => {});
    await updateDoc(doc(db, 'conversations', activeConv.id), {
      clearedAt: serverTimestamp(),
      lastMessageText: '',
      updatedAt: serverTimestamp()
    }).catch(() => {});
  };

  const handleUpdateConversationBg = async (bgConfig: { mode: 'solid' | 'image'; color: string; imageUrl: string }) => {
    if (!activeConv) return;
    await updateDoc(doc(db, 'conversations', activeConv.id), {
      bgConfig,
      updatedAt: serverTimestamp()
    }).catch(() => {});
  };

  const fontOptions = useMemo(() => FONT_CATALOG.map((f) => ({ id: f, label: f })), []);
  const someoneTyping = Object.entries(typingUsers).some(([uid, val]) => val && uid !== currentUser.uid);

  return (
    <div className="mx-auto grid h-[calc(100vh-6rem)] max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:grid-cols-3">
      {/* Left Conversation List */}
      <div
        className={`flex flex-col border-r border-slate-200 dark:border-slate-800 ${
          activeConv ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Conversas</h2>
          <button
            type="button"
            onClick={() => setGroupModalOpen(true)}
            className="flex items-center gap-1 rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600"
          >
            <Plus className="h-3.5 w-3.5" />
            Grupo
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {conversations.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-400">
              Inicie uma conversa pela aba Amigos ou crie um grupo acima.
            </p>
          ) : (
            conversations.map((conv) => {
              const otherUid =
                conv.type === 'direct'
                  ? conv.participantIds.find((id) => id !== currentUser.uid)
                  : undefined;
              const otherUser = otherUid ? usersMap[otherUid] : undefined;
              const isSelected = conv.id === activeConvId;

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveConvId(conv.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${
                    isSelected
                      ? 'bg-rose-50/70 dark:bg-rose-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {conv.type === 'direct' ? (
                    <AvatarWithFrame
                      user={otherUser}
                      size="md"
                      online={otherUid ? onlineUids.includes(otherUid) : false}
                      showOnlineDot
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      {conv.photoUrl ? (
                        <img
                          src={conv.photoUrl}
                          alt={conv.name || 'Grupo'}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Users className="h-5 w-5 text-slate-500" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      {conv.type === 'direct' ? (
                        <AnimatedNickname user={otherUser} className="truncate text-sm" />
                      ) : (
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {conv.name || 'Grupo'}
                        </span>
                      )}
                      <span className="tabular-nums text-[10px] text-slate-400">
                        {formatRelativeTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {conv.lastMessageText || 'Sem mensagens'}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Chat Panel */}
      <div
        className={`relative flex flex-col md:col-span-2 ${
          !activeConv ? 'hidden md:flex' : 'flex'
        }`}
      >
        {!activeConv ? (
          <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-slate-400">
            Selecione uma conversa ou grupo para começar a conversar.
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveConvId(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                {activeConv.type === 'direct' ? (
                  (() => {
                    const otherUid = activeConv.participantIds.find((id) => id !== currentUser.uid);
                    const other = otherUid ? usersMap[otherUid] : undefined;
                    return (
                      <div
                        onClick={() => otherUid && onPreviewUser(otherUid)}
                        className="flex cursor-pointer items-center gap-2.5"
                      >
                        <AvatarWithFrame
                          user={other}
                          size="sm"
                          online={otherUid ? onlineUids.includes(otherUid) : false}
                          showOnlineDot
                        />
                        <div>
                          <AnimatedNickname user={other} className="text-sm" />
                          <p className="text-[11px] text-slate-400">
                            {someoneTyping
                              ? 'digitando...'
                              : otherUid && onlineUids.includes(otherUid)
                              ? 'Online'
                              : 'Offline'}
                          </p>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {activeConv.name}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {someoneTyping ? 'alguém está digitando...' : `${activeConv.participantIds.length} membros`}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStylePopupOpen((v) => !v)}
                  className="flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Personalizar
                </button>
                <button
                  type="button"
                  onClick={handleClearConversation}
                  title="Apagar tudo"
                  className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-50 dark:border-slate-700 dark:hover:bg-rose-950/30"
                >
                  Limpar
                </button>
              </div>
            </div>

            {/* Messages Area with custom Solid / Image background */}
            <div
              className="flex-1 space-y-3 overflow-y-auto bg-cover bg-center p-4"
              style={{
                backgroundColor:
                  activeConv.bgConfig?.mode === 'solid' && activeConv.bgConfig.color
                    ? activeConv.bgConfig.color
                    : undefined,
                backgroundImage:
                  activeConv.bgConfig?.mode === 'image' && activeConv.bgConfig.imageUrl
                    ? `url(${activeConv.bgConfig.imageUrl})`
                    : undefined
              }}
            >
              {messages.map((m) => {
                const isMine = m.senderId === currentUser.uid;
                const sender = usersMap[m.senderId];
                const seenByOther = (m.readBy || []).some((id) => id !== currentUser.uid);
                if (m.style?.font) ensureFontLoaded(m.style.font);

                return (
                  <div
                    key={m.id}
                    className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isMine && (
                      <AvatarWithFrame
                        user={sender}
                        size="xs"
                        onClick={() => onPreviewUser(m.senderId)}
                      />
                    )}
                    <div
                      className="group relative max-w-[78%] rounded-2xl px-3.5 py-2 shadow-xs"
                      style={{
                        backgroundColor: m.style?.bubbleColor || (isMine ? '#f43f5e' : '#f1f5f9'),
                        color: m.style?.textColor || (isMine ? '#ffffff' : '#0f172a'),
                        fontFamily: m.style?.font ? `'${m.style.font}', sans-serif` : undefined
                      }}
                    >
                      {activeConv.type === 'group' && !isMine && (
                        <div className="mb-0.5 text-[10px]">
                          <AnimatedNickname user={sender} onClick={() => onPreviewUser(m.senderId)} />
                        </div>
                      )}

                      {m.text && <p className="whitespace-pre-wrap break-words text-sm">{m.text}</p>}
                      {m.mediaType === 'image' && m.mediaUrl && (
                        <img
                          src={m.mediaUrl}
                          alt="Anexo"
                          referrerPolicy="no-referrer"
                          className="mt-1 max-h-60 rounded-xl object-cover"
                        />
                      )}
                      {m.mediaType === 'audio' && m.mediaUrl && (
                        <audio src={m.mediaUrl} controls className="mt-1 max-w-full" />
                      )}

                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-70">
                        <span className="tabular-nums">{formatRelativeTime(m.createdAt)}</span>
                        {isMine && seenByOther && (
                          <span className="flex items-center gap-0.5 font-semibold">
                            <CheckCheck className="h-3 w-3" /> Visto
                          </span>
                        )}
                        {(isMine || activeConv.createdBy === currentUser.uid) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(m.id)}
                            className="ml-1 opacity-70 hover:opacity-100"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Compact Pop-up Customization Panel */}
            {stylePopupOpen && (
              <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/90">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-white">
                    Estilo das Mensagens & Fundo
                  </span>
                  <button type="button" onClick={() => setStylePopupOpen(false)}>
                    <X className="h-4 w-4 text-slate-400" />
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <SearchableStyleSelect
                    label="Fonte (300+)"
                    value={msgFont}
                    options={fontOptions}
                    onChange={setMsgFont}
                    isFontSelector
                  />
                  <ColorSpectrumPicker
                    label="Cor do Texto 🌈"
                    value={textColor}
                    onChange={setTextColor}
                    compact
                  />
                  <ColorSpectrumPicker
                    label="Cor do Balão 🌈"
                    value={bubbleColor}
                    onChange={setBubbleColor}
                    compact
                  />
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <ColorSpectrumPicker
                    label="Fundo Sólido da Conversa 🌈"
                    value={activeConv.bgConfig?.color || '#ffffff'}
                    onChange={(c) =>
                      handleUpdateConversationBg({ mode: 'solid', color: c, imageUrl: '' })
                    }
                    compact
                  />
                  <div className="flex items-end gap-2">
                    <label className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <ImageIcon className="h-3.5 w-3.5" />
                      Imagem de Fundo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const url = await fileToCompactDataUrl(f, { maxWidth: 1000, maxBytes: 380000 });
                          handleUpdateConversationBg({ mode: 'image', color: '', imageUrl: url });
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => handleUpdateConversationBg({ mode: 'solid', color: '', imageUrl: '' })}
                      className="h-10 rounded-xl border border-slate-200 px-3 text-xs text-slate-500 dark:border-slate-700"
                    >
                      Padrão
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Emoji Bar */}
            {emojiOpen && (
              <div className="flex flex-wrap gap-1.5 border-t border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                {QUICK_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setText((t) => t + em)}
                    className="rounded-lg px-2 py-1 text-base hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Input Bar */}
            <form
              onSubmit={handleSendText}
              className="flex items-center gap-1.5 border-t border-slate-200 p-3 dark:border-slate-800"
            >
              <button
                type="button"
                onClick={() => setEmojiOpen((v) => !v)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Smile className="h-5 w-5" />
              </button>
              <label className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <ImageIcon className="h-5 w-5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageUpload}
                />
              </label>
              <button
                type="button"
                onClick={toggleAudioRecord}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  recordingAudio
                    ? 'bg-rose-500 text-white'
                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {recordingAudio ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
              </button>
              <input
                type="text"
                value={text}
                onChange={(e) => handleTextChange(e.target.value)}
                placeholder="Escreva uma mensagem..."
                className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-rose-400 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-500 text-white hover:bg-rose-600"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* Create Group Modal */}
      {groupModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setGroupModalOpen(false)}
        >
          <form
            onSubmit={handleCreateGroup}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Criar Grupo</h3>
              <button type="button" onClick={() => setGroupModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Nome do grupo"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
            />
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium dark:border-slate-700">
              <ImageIcon className="h-4 w-4 text-rose-500" />
              <span>{groupPhoto ? 'Foto selecionada ✓' : 'Foto do grupo (opcional)'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setGroupPhoto(await fileToCompactDataUrl(f, { maxWidth: 400, maxBytes: 180000 }));
                }}
              />
            </label>
            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              <p className="text-xs font-medium text-slate-500">Adicionar amigos:</p>
              {friendUids.map((uid) => {
                const u = usersMap[uid];
                if (!u) return null;
                const checked = groupMembers.includes(uid);
                return (
                  <label
                    key={uid}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl p-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setGroupMembers((prev) =>
                          e.target.checked ? [...prev, uid] : prev.filter((x) => x !== uid)
                        )
                      }
                      className="h-4 w-4 accent-rose-500"
                    />
                    <AvatarWithFrame user={u} size="xs" />
                    <AnimatedNickname user={u} className="text-xs" />
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              className="w-full rounded-2xl bg-rose-500 py-3 text-sm font-semibold text-white hover:bg-rose-600"
            >
              Criar Grupo
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
