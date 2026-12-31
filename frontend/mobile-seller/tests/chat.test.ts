import { ChatClient, mergeMessages, validateMessage } from '../src/features/chat/chatClient';
import type { ChatHubConnection } from '../src/features/chat/connection';
import type {
  ChatApi,
  ChatMessage,
  ChatSession,
  Conversation,
  MessagePage,
} from '../src/features/chat/types';

const session = (role = 'Buyer', userId = 1): ChatSession => ({
  role,
  userId,
  accessToken: `test-${role}-${userId}`,
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
});
const msg = (id: number, role: 'BUYER' | 'SELLER' = 'BUYER'): ChatMessage => ({
  maTinNhan: id,
  maCuocTroChuyen: 7,
  nguoiGuiLoai: role,
  nguoiGuiId: role === 'BUYER' ? 1 : 2,
  noiDung: `message ${id}`,
  thoiGian: '2026-11-08T06:00:00Z',
});
const row: Conversation = {
  maCuocTroChuyen: 7,
  maCuaHang: 9,
  maNguoiMua: 1,
  storeName: 'Cửa hàng',
  storeImage: null,
  buyerName: 'Người mua',
  lastMessage: 'Hello',
  lastMessageAt: '2026-11-08T06:00:00Z',
  updatedAt: '2026-11-08T06:00:00Z',
  unreadCount: 3,
};
const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

class Hub {
  handlers = new Map<string, Set<(m: ChatMessage) => void>>();
  reconnecting = () => {};
  reconnected = () => {};
  closed = () => {};
  start = jest.fn(async () => {});
  stop = jest.fn(async () => {});
  invoke = jest.fn(async (method: string, ...args: unknown[]): Promise<unknown> =>
    method === 'SendMessage'
      ? { ...msg(50), maCuocTroChuyen: args[0], noiDung: args[1] }
      : undefined,
  );
  on(name: string, fn: (m: ChatMessage) => void) {
    if (!this.handlers.has(name)) this.handlers.set(name, new Set());
    this.handlers.get(name)!.add(fn);
  }
  off(name: string, fn: (m: ChatMessage) => void) {
    this.handlers.get(name)?.delete(fn);
  }
  onreconnecting(fn: () => void) {
    this.reconnecting = fn;
  }
  onreconnected(fn: () => void) {
    this.reconnected = fn;
  }
  onclose(fn: () => void) {
    this.closed = fn;
  }
  emit(name: string, m: ChatMessage) {
    this.handlers.get(name)?.forEach((fn) => fn(m));
  }
}
function fixture(count = 0, startFails = false) {
  let messages = Array.from({ length: count }, (_, i) => msg(i + 1));
  let unread = 3;
  const api = {
    conversations: jest.fn(async () => [{ ...row, unreadCount: unread }]),
    start: jest.fn(async () => row),
    messages: jest.fn(async (id: number, before?: number): Promise<MessagePage> => {
      const matching = messages.filter((m) => m.maTinNhan < (before ?? Infinity));
      return {
        ...row,
        maCuocTroChuyen: id,
        messages: matching.slice(-30),
        hasMore: matching.length > 30,
      };
    }),
    read: jest.fn(async () => {
      unread = 0;
    }),
  };
  const hubs: Hub[] = [];
  const unauthorized = jest.fn();
  const tokenFactories: (() => string)[] = [];
  const client = new ChatClient(
    api as ChatApi,
    (token) => {
      tokenFactories.push(token);
      const hub = new Hub();
      if (startFails) {
        hub.start.mockRejectedValueOnce(new Error('offline'));
        startFails = false;
      }
      hubs.push(hub);
      return hub as unknown as ChatHubConnection;
    },
    unauthorized,
  );
  const login = async (role = 'Buyer', id = 1) => {
    client.setSession(session(role, id));
    await flush();
  };
  return {
    client,
    api,
    hubs,
    unauthorized,
    tokenFactories,
    login,
    setMessages: (next: ChatMessage[]) => {
      messages = next;
    },
  };
}

describe('chat lifecycle, history and delivery (mock network only)', () => {
  const clients: ChatClient[] = [];
  const setup = (count = 0, startFails = false) => {
    const f = fixture(count, startFails);
    clients.push(f.client);
    return f;
  };
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    clients.splice(0).forEach((c) => c.dispose());
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('validates empty, whitespace, boundary and overlong messages', () => {
    expect(validateMessage('')).toBeDefined();
    expect(validateMessage(' \n\t')).toBeDefined();
    expect(validateMessage('x'.repeat(2000))).toBeUndefined();
    expect(validateMessage('x'.repeat(2001))).toBeDefined();
  });
  it('deduplicates IDs and preserves chronological ID order', () => {
    expect(mergeMessages([msg(3), msg(1)], [msg(2), msg(3)]).map((m) => m.maTinNhan)).toEqual([
      1, 2, 3,
    ]);
  });
  it.each(['Buyer', 'Seller'])(
    '%s joins, sends only via hub and waits for server ack',
    async (role) => {
      const f = setup();
      await f.login(role);
      f.client.open(7);
      await flush();
      expect(f.hubs[0]!.invoke).toHaveBeenCalledWith('JoinConversation', 7);
      const ack = deferred<unknown>();
      f.hubs[0]!.invoke.mockImplementationOnce(() => ack.promise);
      const sending = f.client.send(' hello ');
      expect(f.client.snapshot().thread.sending).toBe(true);
      expect(f.client.snapshot().thread.messages).toHaveLength(0);
      ack.resolve({ ...msg(50, role === 'Buyer' ? 'BUYER' : 'SELLER'), noiDung: 'hello' });
      expect(await sending).toBe(true);
      expect(f.hubs[0]!.invoke).toHaveBeenLastCalledWith('SendMessage', 7, 'hello');
      expect(f.client.snapshot().thread.messages).toHaveLength(1);
      f.hubs[0]!.emit('ReceiveMessage', msg(50));
      f.hubs[0]!.emit('ConversationUpdated', msg(50));
      await flush();
      expect(f.client.snapshot().thread.messages).toHaveLength(1);
    },
  );
  it('receives realtime messages, clears unread only while open, and leaves on blur', async () => {
    const f = setup();
    await f.login();
    expect(f.api.read).not.toHaveBeenCalled();
    f.hubs[0]!.emit('ConversationUpdated', msg(2));
    await flush();
    expect(f.api.read).not.toHaveBeenCalled();
    f.client.open(7);
    await flush();
    expect(f.client.snapshot().conversations[0]!.unreadCount).toBe(0);
    f.hubs[0]!.emit('ReceiveMessage', msg(3, 'SELLER'));
    await flush();
    expect(f.client.snapshot().thread.messages.at(-1)?.maTinNhan).toBe(3);
    f.client.close();
    await flush();
    const reads = f.api.read.mock.calls.length;
    f.hubs[0]!.emit('ConversationUpdated', msg(4));
    await flush();
    expect(f.api.read.mock.calls).toHaveLength(reads);
    expect(f.hubs[0]!.invoke).toHaveBeenCalledWith('LeaveConversation', 7);
  });
  it('loads older history by before cursor without duplicates', async () => {
    const f = setup(65);
    await f.login();
    f.client.open(7);
    await flush();
    expect(f.client.snapshot().thread.messages[0]!.maTinNhan).toBe(36);
    await f.client.loadOlder();
    expect(f.api.messages).toHaveBeenLastCalledWith(7, 36, expect.anything());
    await f.client.loadOlder();
    expect(f.client.snapshot().thread.messages).toHaveLength(65);
    expect(f.client.snapshot().thread.hasMore).toBe(false);
  });
  it('rejoins and catches up more than 30 missed messages', async () => {
    const f = setup(30);
    await f.login();
    f.client.open(7);
    await flush();
    f.hubs[0]!.reconnecting();
    expect(f.client.snapshot().status).toBe('connecting');
    f.setMessages(Array.from({ length: 130 }, (_, i) => msg(i + 1)));
    f.hubs[0]!.reconnected();
    await flush();
    expect(f.client.snapshot().thread.messages).toHaveLength(130);
    expect(f.hubs[0]!.invoke.mock.calls.filter((c) => c[0] === 'JoinConversation')).toHaveLength(2);
  });
  it('does not poll while connected', async () => {
    const f = setup();
    await f.login();
    const requests = f.api.conversations.mock.calls.length;
    jest.advanceTimersByTime(60000);
    await flush();
    expect(f.api.conversations.mock.calls).toHaveLength(requests);
  });
  it('coalesces activity refresh and resets its timer after backgrounding', async () => {
    const f = setup();
    await f.login();
    f.hubs[0]!.emit('ConversationUpdated', msg(1));
    f.client.setForeground(false);
    f.client.setForeground(true);
    await flush();
    const requests = f.api.conversations.mock.calls.length;
    f.hubs[1]!.emit('ConversationUpdated', msg(2));
    f.hubs[1]!.emit('ConversationUpdated', msg(3));
    jest.advanceTimersByTime(151);
    await flush();
    expect(f.api.conversations.mock.calls).toHaveLength(requests + 1);
  });
  it('suspends reads and socket in background then rejoins on foreground', async () => {
    const f = setup(1);
    await f.login();
    f.client.open(7);
    await flush();
    const reads = f.api.read.mock.calls.length;
    f.client.setForeground(false);
    expect(f.hubs[0]!.stop).toHaveBeenCalled();
    await f.client.sync();
    expect(f.api.read.mock.calls).toHaveLength(reads);
    f.client.setForeground(true);
    await flush();
    expect(f.hubs[1]!.invoke).toHaveBeenCalledWith('JoinConversation', 7);
  });
  it('keeps failed send uncertain, never retries automatically', async () => {
    const f = setup();
    await f.login();
    f.client.open(7);
    await flush();
    f.hubs[0]!.invoke.mockImplementationOnce(async () => {
      throw new Error('connection lost after save');
    });
    expect(await f.client.send('hello')).toBe(false);
    expect(f.client.snapshot().thread.sendError).toContain('Chưa xác nhận');
    f.hubs[0]!.reconnected();
    jest.advanceTimersByTime(30000);
    await flush();
    expect(f.hubs[0]!.invoke.mock.calls.filter((c) => c[0] === 'SendMessage')).toHaveLength(1);
  });
  it('blocks sending offline, empty, overlong and concurrent sends', async () => {
    const f = setup();
    await f.login();
    f.client.open(7);
    await flush();
    expect(await f.client.send(' ')).toBe(false);
    expect(await f.client.send('x'.repeat(2001))).toBe(false);
    const wait = deferred<unknown>();
    f.hubs[0]!.invoke.mockImplementationOnce(() => wait.promise);
    const first = f.client.send('one');
    expect(await f.client.send('two')).toBe(false);
    wait.resolve(msg(50));
    await first;
    f.hubs[0]!.closed();
    expect(await f.client.send('offline')).toBe(false);
  });
  it('invalid ack cannot mark message as sent', async () => {
    const f = setup();
    await f.login();
    f.client.open(7);
    await flush();
    f.hubs[0]!.invoke.mockResolvedValueOnce({ ...msg(50), maCuocTroChuyen: 99 });
    expect(await f.client.send('hello')).toBe(false);
    expect(f.client.snapshot().thread.messages).toHaveLength(0);
  });
  it('cleans listeners and cache on logout, discards late HTTP data', async () => {
    const f = setup();
    await f.login();
    const wait = deferred<Conversation[]>();
    f.api.conversations.mockReturnValueOnce(wait.promise);
    const request = f.client.refreshList();
    const token = f.tokenFactories[0]!;
    f.client.setSession(null);
    wait.resolve([row]);
    await request;
    expect(f.client.snapshot().conversations).toHaveLength(0);
    expect(token()).toBe('');
    expect(f.hubs[0]!.handlers.get('ReceiveMessage')?.size).toBe(0);
  });
  it('switches account safely even with same user ID under different role', async () => {
    const f = setup(1);
    await f.login();
    f.client.open(7);
    await flush();
    await f.login('Seller', 1);
    expect(f.client.snapshot().thread.messages).toHaveLength(0);
    expect(f.hubs[0]!.stop).toHaveBeenCalled();
    expect(f.tokenFactories[0]!()).toBe('');
    expect(f.tokenFactories[1]!()).toBe('test-Seller-1');
  });
  it('expires tokens and handles HTTP 401 without inventing refresh logic', async () => {
    const f = setup();
    f.client.setSession({ ...session(), expiresAt: new Date(Date.now() + 31000).toISOString() });
    await flush();
    jest.advanceTimersByTime(1001);
    expect(f.unauthorized).toHaveBeenCalledTimes(1);
    expect(f.client.snapshot().status).toBe('signed-out');
    await f.login();
    f.api.conversations.mockRejectedValueOnce({ status: 401 });
    await f.client.refreshList();
    expect(f.client.snapshot().status).toBe('signed-out');
    expect(f.unauthorized).toHaveBeenCalledTimes(2);
  });
  it('denied history clears private messages and does not mark as read', async () => {
    const f = setup();
    await f.login();
    f.api.messages.mockRejectedValueOnce({ status: 403 });
    f.client.open(7);
    await flush();
    expect(f.client.snapshot().thread.error).toContain('quyền');
    expect(f.client.snapshot().thread.messages).toHaveLength(0);
    expect(f.api.read).not.toHaveBeenCalled();
  });
  it('a history response after blur cannot mark read or populate the next screen', async () => {
    const f = setup();
    await f.login();
    const wait = deferred<MessagePage>();
    f.api.messages.mockReturnValueOnce(wait.promise);
    f.client.open(7);
    await flush();
    f.client.close();
    wait.resolve({ ...row, hasMore: false, messages: [msg(1)] });
    await flush();
    expect(f.api.read).not.toHaveBeenCalled();
    expect(f.client.snapshot().thread.messages).toHaveLength(0);
  });
  it('Buyer may start a conversation; Seller cannot call buyer-only start', async () => {
    const f = setup();
    await f.login();
    expect((await f.client.start(9)).maCuocTroChuyen).toBe(7);
    await f.login('Seller', 2);
    await expect(f.client.start(9)).rejects.toThrow();
    expect(f.api.start).toHaveBeenCalledTimes(1);
  });
  it('connection startup failure allows manual reconnect', async () => {
    const f = setup(0, true);
    f.client.setSession(session());
    await flush();
    expect(f.client.snapshot().status).toBe('offline');
    await f.client.retry();
    expect(f.client.snapshot().status).toBe('connected');
  });

  it('denied JoinConversation never loads or marks history', async () => {
    const f = setup();
    await f.login();
    f.hubs[0]!.invoke.mockRejectedValueOnce(new Error('forbidden'));
    f.client.open(7);
    await flush();
    expect(f.client.snapshot().thread.error).toBeDefined();
    expect(f.api.messages).not.toHaveBeenCalled();
    expect(f.api.read).not.toHaveBeenCalled();
  });

  it('late send acknowledgement cannot repopulate a different account', async () => {
    const f = setup();
    await f.login();
    f.client.open(7);
    await flush();
    const ack = deferred<unknown>();
    f.hubs[0]!.invoke.mockImplementationOnce(() => ack.promise);
    const send = f.client.send('old account');
    await f.login('Buyer', 3);
    ack.resolve(msg(50));
    expect(await send).toBe(false);
    expect(f.client.snapshot().thread.messages).toHaveLength(0);
  });

  it('backgrounding during send clears the busy lock and preserves an uncertain result', async () => {
    const f = setup();
    await f.login();
    f.client.open(7);
    await flush();
    const ack = deferred<unknown>();
    f.hubs[0]!.invoke.mockImplementationOnce(() => ack.promise);
    const send = f.client.send('pending');
    f.client.setForeground(false);
    expect(f.client.snapshot().thread.sending).toBe(false);
    expect(f.client.snapshot().thread.sendError).toContain('Chưa xác nhận');
    ack.resolve(msg(50));
    expect(await send).toBe(false);
    f.client.setForeground(true);
    await flush();
    expect(f.client.snapshot().thread.sending).toBe(false);
  });
});
