import React from 'react';
import { User, UserPlus, Check, MessageCircle, ExternalLink, X } from 'lucide-react';
import type { UserPublic } from '../types';
import {
  getFrameRingStyle,
  getTagBalloonStyle,
  getTextAnimationStyle
} from '../lib/stylesRegistry';

interface AvatarWithFrameProps {
  user?: Partial<UserPublic> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  onClick?: () => void;
  online?: boolean;
  showOnlineDot?: boolean;
}

const SIZE_MAP = {
  xs: 'h-7 w-7',
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-16 w-16',
  xl: 'h-24 w-24'
};

export const AvatarWithFrame: React.FC<AvatarWithFrameProps> = ({
  user,
  size = 'md',
  onClick,
  online,
  showOnlineDot = false
}) => {
  const frame = user?.frameConfig;
  const shape = frame?.shape || user?.avatarShape || 'circle';
  const radiusClass = shape === 'rounded' ? 'rounded-2xl' : 'rounded-full';
  const frameStyle = getFrameRingStyle(frame);
  const hasFrame = frame && frame.styleId !== 'none';

  const zoom = user?.avatarZoom ?? 1;
  const posX = user?.avatarPosX ?? 0;
  const posY = user?.avatarPosY ?? 0;

  return (
    <div
      onClick={onClick}
      className={`relative inline-flex shrink-0 items-center justify-center ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      <div
        className={`lj-frame-ring flex items-center justify-center transition-transform ${
          hasFrame ? '' : ''
        } ${radiusClass}`}
        style={hasFrame ? frameStyle : undefined}
      >
        <div
          className={`${SIZE_MAP[size]} ${radiusClass} relative overflow-hidden bg-slate-200 dark:bg-slate-800 flex items-center justify-center`}
        >
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.nickname || user.username || 'Avatar'}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
              style={{
                transform: `scale(${zoom}) translate(${posX}%, ${posY}%)`
              }}
            />
          ) : (
            <User className="h-1/2 w-1/2 text-slate-400 dark:text-slate-500" />
          )}
        </div>
      </div>

      {showOnlineDot && (
        <span
          title={online ? 'Online' : 'Offline'}
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900 ${
            online ? 'bg-emerald-500' : 'bg-slate-400'
          }`}
        />
      )}
    </div>
  );
};

interface AnimatedNicknameProps {
  user?: Partial<UserPublic> | null;
  className?: string;
  onClick?: () => void;
  fallback?: string;
}

export const AnimatedNickname: React.FC<AnimatedNicknameProps> = ({
  user,
  className = '',
  onClick,
  fallback = 'Leitor'
}) => {
  const ns = user?.nicknameStyle;
  const text = user?.nickname || user?.username || fallback;
  const isDefaultDarkText = !ns?.color || ns.color.toLowerCase() === '#0f172a';
  const style = getTextAnimationStyle(
    ns?.animationId,
    isDefaultDarkText ? '' : ns?.color || '',
    Boolean(ns?.neon),
    ns?.font,
    ns?.glowColor
  );

  return (
    <span
      onClick={onClick}
      style={style}
      className={`lj-anim-item font-semibold ${
        isDefaultDarkText ? 'text-slate-900 dark:text-slate-100' : ''
      } ${onClick ? 'cursor-pointer hover:underline' : ''} ${className}`}
    >
      {text}
    </span>
  );
};

export const AnimatedTagsRow: React.FC<{ user?: Partial<UserPublic> | null; max?: number }> = ({
  user,
  max = 12
}) => {
  const tags = (user?.tags || []).slice(0, max);
  if (tags.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag.id}
          style={getTagBalloonStyle(tag)}
          className="lj-anim-item inline-flex items-center px-2.5 py-0.5 text-xs font-medium leading-tight whitespace-nowrap"
        >
          {tag.text}
        </span>
      ))}
    </div>
  );
};

interface ProfilePreviewModalProps {
  user: UserPublic | null;
  currentUid: string;
  isFriend: boolean;
  hasPendingRequest: boolean;
  isOnline: boolean;
  onClose: () => void;
  onViewProfile: (uid: string) => void;
  onSendFriendRequest: (uid: string) => void;
  onMessageUser: (uid: string) => void;
}

export const ProfilePreviewModal: React.FC<ProfilePreviewModalProps> = ({
  user,
  currentUid,
  isFriend,
  hasPendingRequest,
  isOnline,
  onClose,
  onViewProfile,
  onSendFriendRequest,
  onMessageUser
}) => {
  if (!user) return null;
  const isMe = user.uid === currentUid;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-28 w-full overflow-hidden bg-slate-200 dark:bg-slate-800">
          <img
            src={user.bannerUrl || '/src/assets/images/default_reader_banner_1796753621817.jpg'}
            alt="Capa do perfil"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
            style={{
              transform: `scale(${user.bannerZoom ?? 1}) translate(${user.bannerPosX ?? 0}%, ${
                user.bannerPosY ?? 0
              }%)`
            }}
          />
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-xs hover:bg-black/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pb-5">
          <div className="-mt-10 mb-3 flex items-end justify-between">
            <AvatarWithFrame user={user} size="lg" online={isOnline} showOnlineDot />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isOnline ? '🟢 Online' : '⚫ Offline'} · <span className="tabular-nums">{user.friendCount || 0}</span> amigos
            </span>
          </div>

          <div className="space-y-1">
            <div className="text-lg">
              <AnimatedNickname user={user} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">@{user.username}</p>
          </div>

          {user.tags && user.tags.length > 0 && (
            <div className="mt-2.5">
              <AnimatedTagsRow user={user} />
            </div>
          )}

          {user.bio && (
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {user.bio}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onViewProfile(user.uid);
                onClose();
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Ver Perfil Completo
            </button>

            {!isMe && (
              <>
                {isFriend ? (
                  <button
                    type="button"
                    onClick={() => {
                      onMessageUser(user.uid);
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Mensagem
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={hasPendingRequest}
                    onClick={() => onSendFriendRequest(user.uid)}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-rose-600 disabled:opacity-60 whitespace-nowrap"
                  >
                    {hasPendingRequest ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Solicitado
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        Adicionar Amigo
                      </>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
