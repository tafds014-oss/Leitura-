export interface FrameConfig {
  styleId: string; // 'none' or one of 420+ frame IDs
  shape: 'circle' | 'rounded';
  color: string;
  secondaryColor?: string;
  width: number; // 1 - 10
  glow: number; // 0 - 30
  opacity: number; // 0.2 - 1
  neon: boolean;
}

export interface NicknameStyle {
  font: string;
  color: string;
  animationId: string;
  neon: boolean;
  glowColor?: string;
}

export interface PersonalTag {
  id: string;
  text: string;
  font: string;
  textColor: string;
  bgColor: string;
  glowColor: string;
  neon: boolean;
  animationId: string;
}

export interface ProfileThemeConfig {
  mode: 'solid' | 'gradient' | 'image';
  solidColor: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number;
  imageUrl: string;
}

export interface MoodMessageConfig {
  text: string;
  font: string;
  color: string;
  bgColor: string;
  animationId: string;
  neon: boolean;
  updatedAt?: string;
}

export interface UserPublic {
  uid: string;
  username: string;
  usernameLower: string;
  nickname: string;
  bio: string;
  bioImageUrl?: string;
  avatarUrl: string;
  avatarShape: 'circle' | 'rounded';
  avatarZoom: number;
  avatarPosX: number;
  avatarPosY: number;
  bannerUrl: string;
  bannerZoom: number;
  bannerPosX: number;
  bannerPosY: number;
  frameConfig: FrameConfig;
  nicknameStyle: NicknameStyle;
  tags: PersonalTag[];
  themeConfig: ProfileThemeConfig;
  moodMessage?: MoodMessageConfig;
  friendCount: number;
  visibility: 'public';
  lastUsernameChangeAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface UserPrivate {
  uid: string;
  email?: string;
  themeMode: 'light' | 'dark';
  updatedAt?: any;
}

export interface PostSegment {
  text: string;
  color: string;
  font: string;
  size: number;
}

export interface Post {
  id: string;
  authorId: string;
  visibility: 'public';
  text?: string;
  segments?: PostSegment[];
  mediaType: 'none' | 'image' | 'video' | 'audio';
  mediaUrl?: string;
  likeCount: number;
  commentCount: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface PostComment {
  id: string;
  postId: string;
  parentCommentId?: string | null;
  authorId: string;
  text: string;
  createdAt?: any;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt?: any;
  updatedAt?: any;
}

export interface AppNotification {
  id: string;
  toUid: string;
  fromUid: string;
  type: 'like' | 'comment' | 'reply' | 'friend_request' | 'friend_accept' | 'wiki_like' | 'wiki_comment';
  targetId?: string;
  previewText?: string;
  read: boolean;
  createdAt?: any;
}

export interface WikiMediaItem {
  type: 'image' | 'video' | 'audio';
  url: string;
}

export interface WikiPage {
  id: string;
  authorId: string;
  title: string;
  coverUrl?: string;
  content: string;
  mediaItems?: WikiMediaItem[];
  published: boolean;
  likeCount: number;
  commentCount: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface MessageStyle {
  font: string;
  textColor: string;
  bubbleColor: string;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  name?: string;
  photoUrl?: string;
  participantIds: string[];
  createdBy: string;
  bgConfig?: {
    mode: 'solid' | 'image';
    color: string;
    imageUrl: string;
  };
  lastMessageText?: string;
  lastMessageAt?: any;
  clearedAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface ConversationMessage {
  id: string;
  convId: string;
  senderId: string;
  text?: string;
  mediaType: 'none' | 'image' | 'audio';
  mediaUrl?: string;
  style?: MessageStyle;
  readBy?: string[];
  createdAt?: any;
}

export interface ReadingRoom {
  id: string;
  name: string;
  hasPassword: boolean;
  accessCode?: string;
  leaderId: string;
  status: 'active' | 'paused' | 'closed';
  readerMode: 'manga' | 'manhwa';
  currentChapterId?: string | null;
  currentPage: number;
  autoScroll: boolean;
  autoScrollSpeed: 'slow' | 'medium' | 'fast';
  youtubeVideoId?: string;
  youtubePlaying?: boolean;
  youtubeQueue?: { id: string; title: string }[];
  createdAt?: any;
  updatedAt?: any;
}

export interface RoomChapter {
  id: string;
  roomId: string;
  order: number;
  title: string;
  sourceUrl: string;
  images: string[];
  blocked: boolean;
  createdBy: string;
  createdAt?: any;
}

export interface RoomParticipant {
  uid: string;
  lastChapterId?: string | null;
  lastPage: number;
  joinedAt?: any;
  updatedAt?: any;
}

export interface RoomChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  text: string;
  style?: {
    font: string;
    color: string;
  };
  createdAt?: any;
}
