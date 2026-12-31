import * as SecureStore from 'expo-secure-store';

// SecureStore không có trên web; khi đó chỉ giữ trong bộ nhớ (mất khi tải lại trang), không dùng localStorage cho token.
const memory = new Map<string, string>();

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export const secureStorage = {
  async get(key: string): Promise<string | null> {
    try {
      const val = await withTimeout(SecureStore.getItemAsync(key), 1200, null);
      return val ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },
  async set(key: string, value: string): Promise<void> {
    memory.set(key, value);
    try {
      await withTimeout(SecureStore.setItemAsync(key, value), 1200, undefined);
    } catch {
      // Memory already has the value
    }
  },
  async remove(key: string): Promise<void> {
    memory.delete(key);
    try {
      await withTimeout(SecureStore.deleteItemAsync(key), 1200, undefined);
    } catch {
      /* không có kho an toàn: đã xóa bản trong bộ nhớ */
    }
  },
};
