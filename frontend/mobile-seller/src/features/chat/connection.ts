import { HubConnectionBuilder, HttpTransportType, LogLevel } from '@microsoft/signalr';
import { env } from '@/core/config/env';
import type { ChatMessage } from './types';

export interface ChatHubConnection {
  start(): Promise<void>;
  stop(): Promise<void>;
  invoke<T = unknown>(method: string, ...args: unknown[]): Promise<T>;
  on(name: string, listener: (message: ChatMessage) => void): void;
  off(name: string, listener: (message: ChatMessage) => void): void;
  onreconnecting(listener: () => void): void;
  onreconnected(listener: () => void): void;
  onclose(listener: () => void): void;
}

export function createChatConnection(token: () => string): ChatHubConnection {
  return (
    new HubConnectionBuilder()
      .withUrl(`${env.apiUrl}/hubs/chat`, {
        accessTokenFactory: token,
        // React Native has WebSocket; avoid SSE/browser-only transports and continuous long polling.
        transport: HttpTransportType.WebSockets,
      })
      .withAutomaticReconnect([0, 2000, 10000, 30000])
      // SignalR diagnostic URLs can contain access_token. Never log them.
      .configureLogging(LogLevel.None)
      .build()
  );
}
