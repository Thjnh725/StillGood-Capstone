export type ChatMessage = {
  maTinNhan: number;
  maCuocTroChuyen: number;
  nguoiGuiLoai: 'BUYER' | 'SELLER';
  nguoiGuiId: number;
  noiDung: string;
  thoiGian: string;
  daDoc?: boolean;
};

export type Conversation = {
  maCuocTroChuyen: number;
  maCuaHang: number;
  maNguoiMua: number;
  storeName: string | null;
  storeImage: string | null;
  buyerName: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  updatedAt: string;
  unreadCount: number;
};

export type MessagePage = {
  maCuocTroChuyen: number;
  maCuaHang: number;
  maNguoiMua: number;
  storeName: string | null;
  buyerName: string | null;
  hasMore: boolean;
  messages: ChatMessage[];
};

export type ChatSession = {
  accessToken: string;
  userId: number;
  role: string;
  expiresAt: string;
};

export interface ChatApi {
  conversations(signal?: AbortSignal): Promise<Conversation[]>;
  start(storeId: number, signal?: AbortSignal): Promise<Conversation>;
  messages(id: number, before?: number, signal?: AbortSignal): Promise<MessagePage>;
  read(id: number, signal?: AbortSignal): Promise<void>;
}

export type ConnectionStatus = 'signed-out' | 'connecting' | 'connected' | 'offline' | 'background';
export type Thread = {
  page?: MessagePage;
  messages: ChatMessage[];
  loading: boolean;
  loadingOlder: boolean;
  hasMore: boolean;
  error?: string;
  sending: boolean;
  sendError?: string;
};

export type ChatSnapshot = {
  status: ConnectionStatus;
  conversations: Conversation[];
  listLoading: boolean;
  listError?: string;
  activeId?: number;
  thread: Thread;
};
