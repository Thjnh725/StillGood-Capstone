import { apiRequest } from '@/core/api/httpClient';
import type { ChatApi, Conversation, MessagePage } from '../types';

export const chatApi: ChatApi = {
  conversations: (signal) => apiRequest<Conversation[]>({ url: '/api/chat/conversations', signal }),
  start: (maCuaHang, signal) =>
    apiRequest<Conversation>({
      url: '/api/chat/conversations',
      method: 'POST',
      data: { maCuaHang },
      signal,
    }),
  messages: (id, before, signal) =>
    apiRequest<MessagePage>({
      url: `/api/chat/conversations/${id}/messages`,
      params: { before },
      signal,
    }),
  read: (id, signal) =>
    apiRequest<void>({
      url: `/api/chat/conversations/${id}/read`,
      method: 'POST',
      signal,
    }),
};
