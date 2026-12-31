import type { ChatHubConnection } from './connection';
import type { ChatApi, ChatMessage, ChatSession, ChatSnapshot, Thread } from './types';

const emptyThread = (): Thread => ({
  messages: [],
  loading: false,
  loadingOlder: false,
  hasMore: false,
  sending: false,
});
const emptyState = (): ChatSnapshot => ({
  status: 'signed-out',
  conversations: [],
  listLoading: false,
  thread: emptyThread(),
});
export function mergeMessages(...pages: ChatMessage[][]): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const page of pages) for (const m of page) byId.set(m.maTinNhan, m);
  return [...byId.values()].sort((a, b) => a.maTinNhan - b.maTinNhan);
}
export function validateMessage(content: string): string | undefined {
  if (!content.trim()) return 'Vui lòng nhập tin nhắn.';
  if (content.trim().length > 2000) return 'Tin nhắn tối đa 2000 ký tự.';
}
function statusCode(error: unknown): number | undefined {
  return error && typeof error === 'object' && 'status' in error ? Number(error.status) : undefined;
}
export function chatError(error: unknown): string {
  switch (statusCode(error)) {
    case 401:
      return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    case 403:
      return 'Bạn không có quyền truy cập hội thoại này.';
    case 404:
      return 'Hội thoại hoặc cửa hàng không còn khả dụng.';
    default:
      return 'Không thể tải tin nhắn. Kiểm tra kết nối và thử lại.';
  }
}

/** Owns one account's in-memory chat. No tokens/content are persisted or logged. */
export class ChatClient {
  private state = emptyState();
  private listeners = new Set<() => void>();
  private session: ChatSession | null = null;
  private hub?: ChatHubConnection;
  private generation = 0;
  private focusGeneration = 0;
  private foreground = true;
  private abort = new AbortController();
  private focusAbort = new AbortController();
  private expiry?: ReturnType<typeof setTimeout>;
  private activityTimer?: ReturnType<typeof setTimeout>;
  private listRequest = 0;
  private syncing = false;
  private syncAgain = false;
  private reading = false;
  private readAgain = false;
  private hubListener?: (m: ChatMessage) => void;
  constructor(
    private api: ChatApi,
    private makeHub: (token: () => string) => ChatHubConnection,
    private unauthorized: () => void,
  ) {}

  snapshot = (): ChatSnapshot => this.state;
  matchesSession = (session: ChatSession | null) =>
    this.session?.accessToken === session?.accessToken &&
    this.session?.userId === session?.userId &&
    this.session?.role === session?.role;
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private patch(change: Partial<ChatSnapshot>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((fn) => fn());
  }
  private thread(change: Partial<Thread>) {
    this.patch({ thread: { ...this.state.thread, ...change } });
  }
  private valid(g: number) {
    return g === this.generation && !!this.session;
  }
  private active(g: number, f: number, id: number) {
    return (
      this.valid(g) && f === this.focusGeneration && this.foreground && this.state.activeId === id
    );
  }
  private authError(e: unknown, g: number) {
    if (this.valid(g) && statusCode(e) === 401) this.expire();
  }
  private expire() {
    this.setSession(null);
    this.unauthorized();
  }

  setSession(session: ChatSession | null) {
    if (
      session?.accessToken === this.session?.accessToken &&
      session?.userId === this.session?.userId &&
      session?.role === this.session?.role
    )
      return;
    this.generation++;
    this.focusGeneration++;
    this.abort.abort();
    this.abort = new AbortController();
    this.focusAbort.abort();
    this.focusAbort = new AbortController();
    clearTimeout(this.expiry);
    clearTimeout(this.activityTimer);
    this.activityTimer = undefined;
    this.disconnect();
    this.session = session;
    this.syncing = false;
    this.reading = false;
    this.syncAgain = false;
    this.readAgain = false;
    this.state = emptyState();
    this.patch({});
    if (!session || !['Buyer', 'Seller'].includes(session.role)) return;
    const remaining = Date.parse(session.expiresAt) - Date.now() - 30000;
    if (!Number.isFinite(remaining) || remaining <= 0) {
      this.expire();
      return;
    }
    this.expiry = setTimeout(() => this.expire(), Math.min(remaining, 2147483647));
    if (this.foreground) void this.connect();
  }
  private disconnect() {
    const hub = this.hub;
    this.hub = undefined;
    if (hub) {
      if (this.hubListener) {
        hub.off('ReceiveMessage', this.hubListener);
        hub.off('ConversationUpdated', this.hubListener);
      }
      void hub.stop().catch(() => undefined);
    }
  }
  dispose() {
    this.setSession(null);
  }
  setForeground(active: boolean) {
    if (this.foreground === active) return;
    this.foreground = active;
    this.focusGeneration++;
    this.focusAbort.abort();
    this.focusAbort = new AbortController();
    this.syncing = false;
    this.reading = false;
    this.syncAgain = false;
    this.readAgain = false;
    this.thread({
      sending: false,
      loadingOlder: false,
      ...(this.state.thread.sending
        ? {
            sendError:
              'Chưa xác nhận kết quả gửi. Hãy tải lại lịch sử và kiểm tra trước khi tự gửi lại.',
          }
        : {}),
    });
    if (!active) {
      this.disconnect();
      clearTimeout(this.activityTimer);
      this.activityTimer = undefined;
      this.patch({ status: this.session ? 'background' : 'signed-out' });
    } else if (this.session) {
      if (Date.parse(this.session.expiresAt) - 30000 <= Date.now()) this.expire();
      else void this.connect();
    }
  }
  retry = async () => {
    if (this.session && this.foreground) {
      if (!this.hub) await this.connect();
      else {
        await this.refreshList();
        await this.sync();
      }
    }
  };
  private async connect() {
    if (!this.session || !this.foreground || this.hub) return;
    const g = this.generation;
    const hub = this.makeHub(() => (this.valid(g) ? this.session!.accessToken : ''));
    this.hub = hub;
    const live = () => this.valid(g) && this.hub === hub && this.foreground;
    this.hubListener = (m) => {
      if (!live()) return;
      if (this.state.activeId === m.maCuocTroChuyen) {
        this.thread({ messages: mergeMessages(this.state.thread.messages, [m]) });
        void this.markRead();
      }
      // Event-driven, coalesced list refresh. No periodic polling.
      if (!this.activityTimer)
        this.activityTimer = setTimeout(() => {
          this.activityTimer = undefined;
          if (live()) void this.refreshList();
        }, 150);
    };
    hub.on('ReceiveMessage', this.hubListener);
    hub.on('ConversationUpdated', this.hubListener);
    hub.onreconnecting(() => {
      if (live()) this.patch({ status: 'connecting' });
    });
    hub.onreconnected(() => {
      if (live()) {
        this.patch({ status: 'connected' });
        void this.resynchronize(hub, g);
      }
    });
    hub.onclose(() => {
      if (live()) {
        this.disconnect();
        this.patch({ status: 'offline' });
      }
    });
    this.patch({ status: 'connecting' });
    void this.refreshList();
    try {
      await hub.start();
      if (!live()) {
        await hub.stop();
        return;
      }
      this.patch({ status: 'connected' });
      await this.resynchronize(hub, g);
    } catch {
      if (live()) {
        this.disconnect();
        this.patch({ status: 'offline' });
      }
    }
  }
  private async resynchronize(hub: ChatHubConnection, g: number) {
    await this.refreshList();
    const id = this.state.activeId,
      f = this.focusGeneration;
    if (id && this.active(g, f, id) && hub === this.hub) await this.joinAndSync(id, g, f, hub);
  }
  refreshList = async () => {
    if (!this.session || !this.foreground) return;
    const g = this.generation,
      request = ++this.listRequest;
    this.patch({ listLoading: true, listError: undefined });
    try {
      const conversations = await this.api.conversations(this.abort.signal);
      if (this.valid(g) && request === this.listRequest)
        this.patch({ conversations, listLoading: false });
    } catch (e) {
      if (this.valid(g) && request === this.listRequest)
        this.patch({ listError: chatError(e), listLoading: false });
      this.authError(e, g);
    }
  };
  async start(storeId: number) {
    if (!this.session || this.session.role !== 'Buyer')
      throw new Error('Vui lòng đăng nhập tài khoản người mua.');
    const g = this.generation;
    try {
      const row = await this.api.start(storeId, this.abort.signal);
      if (!this.valid(g)) throw new Error('Phiên đăng nhập đã thay đổi.');
      this.patch({
        conversations: [
          row,
          ...this.state.conversations.filter((c) => c.maCuocTroChuyen !== row.maCuocTroChuyen),
        ],
      });
      return row;
    } catch (e) {
      this.authError(e, g);
      throw e;
    }
  }
  open(id: number, token?: string) {
    this.close();
    if (
      !this.session ||
      (token && token !== this.session.accessToken) ||
      !Number.isInteger(id) ||
      id <= 0
    )
      return;
    this.patch({ activeId: id, thread: { ...emptyThread(), loading: true } });
    const g = this.generation,
      f = this.focusGeneration;
    if (!this.foreground) return;
    if (this.hub && this.state.status === 'connected') void this.joinAndSync(id, g, f, this.hub);
    else void this.sync(); // History still works while the realtime connection is offline.
  }
  close() {
    const id = this.state.activeId;
    this.focusGeneration++;
    this.focusAbort.abort();
    this.focusAbort = new AbortController();
    this.syncing = false;
    this.reading = false;
    this.syncAgain = false;
    this.readAgain = false;
    this.patch({ activeId: undefined, thread: emptyThread() });
    if (id && this.hub && this.state.status === 'connected')
      void this.hub.invoke('LeaveConversation', id).catch(() => undefined);
  }
  private async joinAndSync(id: number, g: number, f: number, hub: ChatHubConnection) {
    try {
      await hub.invoke('JoinConversation', id);
      if (!this.active(g, f, id) || hub !== this.hub) {
        // A newer focus on the same thread may already have joined this group.
        if (this.state.activeId !== id || hub !== this.hub || !this.foreground)
          await hub.invoke('LeaveConversation', id).catch(() => undefined);
        return;
      }
      await this.sync();
    } catch (e) {
      if (this.active(g, f, id)) this.thread({ loading: false, messages: [], error: chatError(e) });
    }
  }
  sync = async () => {
    const id = this.state.activeId;
    if (!id || !this.session || !this.foreground) return;
    if (this.syncing) {
      this.syncAgain = true;
      return;
    }
    this.syncing = true;
    const g = this.generation,
      f = this.focusGeneration,
      signal = this.focusAbort.signal;
    const newestKnown = this.state.thread.messages.at(-1)?.maTinNhan;
    try {
      const first = await this.api.messages(id, undefined, signal);
      if (!this.active(g, f, id)) return;
      let collected = first.messages,
        page = first;
      // Reconnect may miss more than 30 messages. Walk backward to the previous high-water mark.
      while (
        newestKnown &&
        page.hasMore &&
        page.messages.length &&
        page.messages[0]!.maTinNhan > newestKnown
      ) {
        page = await this.api.messages(id, page.messages[0]!.maTinNhan, signal);
        if (!this.active(g, f, id)) return;
        collected = mergeMessages(page.messages, collected);
      }
      const existingOldest = this.state.thread.messages[0]?.maTinNhan;
      const fetchedOldest = page.messages[0]?.maTinNhan;
      this.thread({
        page: first,
        messages: mergeMessages(this.state.thread.messages, collected),
        hasMore:
          existingOldest && fetchedOldest && existingOldest < fetchedOldest
            ? this.state.thread.hasMore
            : page.hasMore,
        loading: false,
        error: undefined,
      });
      await this.markRead(); // Also covers messages arriving during the history request.
    } catch (e) {
      if (this.active(g, f, id))
        this.thread({
          loading: false,
          error: chatError(e),
          ...(statusCode(e) === 403 || statusCode(e) === 404
            ? { messages: [], page: undefined }
            : {}),
        });
      this.authError(e, g);
    } finally {
      if (this.active(g, f, id)) {
        this.syncing = false;
        if (this.syncAgain) {
          this.syncAgain = false;
          void this.sync();
        }
      }
    }
  };
  loadOlder = async () => {
    const id = this.state.activeId,
      oldest = this.state.thread.messages[0]?.maTinNhan;
    if (
      !id ||
      !oldest ||
      !this.state.thread.hasMore ||
      this.state.thread.loadingOlder ||
      this.syncing ||
      !this.foreground
    )
      return;
    const g = this.generation,
      f = this.focusGeneration;
    this.thread({ loadingOlder: true });
    try {
      const page = await this.api.messages(id, oldest, this.focusAbort.signal);
      if (this.active(g, f, id))
        this.thread({
          messages: mergeMessages(page.messages, this.state.thread.messages),
          hasMore: page.hasMore,
          loadingOlder: false,
          error: undefined,
        });
    } catch (e) {
      if (this.active(g, f, id)) this.thread({ loadingOlder: false, error: chatError(e) });
      this.authError(e, g);
    }
  };
  private async markRead() {
    const id = this.state.activeId;
    if (!id || !this.session || !this.foreground) return;
    if (this.reading) {
      this.readAgain = true;
      return;
    }
    this.reading = true;
    const g = this.generation,
      f = this.focusGeneration;
    try {
      await this.api.read(id, this.focusAbort.signal);
      if (this.active(g, f, id)) {
        this.patch({
          conversations: this.state.conversations.map((c) =>
            c.maCuocTroChuyen === id ? { ...c, unreadCount: 0 } : c,
          ),
        });
        // Supersede list queries that captured unread counts before this write completed.
        void this.refreshList();
      }
    } catch (e) {
      if (this.active(g, f, id)) this.thread({ error: chatError(e) });
      this.authError(e, g);
    } finally {
      if (this.active(g, f, id)) {
        this.reading = false;
        if (this.readAgain) {
          this.readAgain = false;
          void this.markRead();
        }
      }
    }
  }
  async send(content: string): Promise<boolean> {
    const error = validateMessage(content);
    if (error) {
      this.thread({ sendError: error });
      return false;
    }
    const id = this.state.activeId,
      hub = this.hub;
    if (!id || !this.session || !this.foreground || this.state.status !== 'connected' || !hub) {
      this.thread({ sendError: 'Chưa kết nối. Tin nhắn chưa được gửi.' });
      return false;
    }
    if (this.state.thread.sending || this.state.thread.loading || this.state.thread.error)
      return false;
    const g = this.generation,
      f = this.focusGeneration;
    this.thread({ sending: true, sendError: undefined });
    try {
      const saved = await hub.invoke<ChatMessage>('SendMessage', id, content.trim());
      if (!saved?.maTinNhan || saved.maCuocTroChuyen !== id)
        throw new Error('Invalid acknowledgement');
      if (!this.active(g, f, id)) return false;
      this.thread({ sending: false, messages: mergeMessages(this.state.thread.messages, [saved]) });
      void this.refreshList();
      return true;
    } catch {
      if (this.active(g, f, id)) {
        this.thread({
          sending: false,
          sendError:
            'Chưa xác nhận kết quả gửi. Hãy tải lại lịch sử và kiểm tra trước khi tự gửi lại.',
        });
        void this.sync();
      }
      return false; // Never automatically retry a SendMessage invocation.
    }
  }
}
