import { apiBase } from "../../lib/api.ts";
export type UserLocation = {
  latitude: number;
  longitude: number;
};

export type StoreSummary = {
  id: number;
  name: string;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distance_km?: number | null;
};

export type AssistantInput = {
  question: string;
  max_price?: number;
  store_id?: number;
  discounted_only?: boolean;
  expires_within_days?: number;
  user_location?: UserLocation;
  radius_km?: number;
};

export type AssistantProduct = {
  id: string;
  name: string;
  price: number;
  href: string;
  expiry: string | null;
  stock: number | null;
  checkedAt: string | null;
  store?: StoreSummary | null;
};

export type AssistantReply = { answer: string; products: AssistantProduct[] };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid object");
  return value as Record<string, unknown>;
}

export function normalizeAssistantInput(value: unknown): AssistantInput {
  const raw = record(value);
  if (typeof raw.question !== "string") throw Error("Missing question");
  const question = raw.question.trim();
  if (!question || question.length > 1000)
    throw Error("Invalid question length");
  const input: AssistantInput = { question };
  for (const key of ["max_price", "store_id", "expires_within_days"] as const) {
    const number = raw[key];
    if (number === undefined || number === null) continue;
    if (typeof number !== "number" || !Number.isFinite(number) || number < 0)
      throw Error("Invalid filter");
    if (key !== "max_price" && (!Number.isInteger(number) || number < 1))
      throw Error("Invalid filter");
    if (key === "expires_within_days" && number > 365)
      throw Error("Invalid expiry range");
    input[key] = number;
  }
  if (raw.discounted_only !== undefined && raw.discounted_only !== null) {
    if (typeof raw.discounted_only !== "boolean")
      throw Error("Invalid discount filter");
    input.discounted_only = raw.discounted_only;
  }
  if (raw.user_location !== undefined && raw.user_location !== null) {
    const loc = record(raw.user_location);
    const lat = loc.latitude;
    const lon = loc.longitude;
    if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
        typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw Error("Invalid user location");
    }
    input.user_location = { latitude: lat, longitude: lon };
  }
  if (raw.radius_km !== undefined && raw.radius_km !== null) {
    const rad = raw.radius_km;
    if (typeof rad !== "number" || !Number.isFinite(rad) || rad <= 0 || rad > 50) {
      throw Error("Invalid radius");
    }
    input.radius_km = rad;
  }
  return input;
}

function validDate(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? value
    : null;
}

export function parseAssistantReply(value: unknown): AssistantReply {
  const raw = record(value);
  if (
    typeof raw.answer !== "string" ||
    !raw.answer.trim() ||
    raw.answer.length > 16000 ||
    !Array.isArray(raw.products) ||
    raw.products.length > 10
  )
    throw Error("Invalid AI response");
  return {
    answer: raw.answer,
    products: raw.products.map((item: unknown) => {
      const product = record(item);
      if (
        typeof product.id !== "string" ||
        !/^product-[1-9]\d*$/.test(product.id) ||
        typeof product.name !== "string" ||
        !product.name.trim() ||
        typeof product.price !== "number" ||
        !Number.isFinite(product.price) ||
        product.price < 0
      ) {
        throw Error("Invalid product source");
      }
      const lot =
        Array.isArray(product.lots) && product.lots[0]
          ? record(product.lots[0])
          : {};
      const stock = lot.stock ?? product.stock;
      let store: StoreSummary | null = null;
      if (product.store && typeof product.store === "object") {
        const s = record(product.store);
        if (typeof s.id === "number" && typeof s.name === "string") {
          store = {
            id: s.id,
            name: s.name,
            address: typeof s.address === "string" ? s.address : null,
            latitude: typeof s.latitude === "number" ? s.latitude : null,
            longitude: typeof s.longitude === "number" ? s.longitude : null,
            distance_km: typeof s.distance_km === "number" ? s.distance_km : null,
          };
        }
      }

      return {
        id: product.id,
        name: product.name,
        price: product.price,
        href: `/san-pham/${product.id.slice("product-".length)}`,
        expiry: validDate(lot.expiry ?? product.expiry),
        stock:
          typeof stock === "number" && Number.isFinite(stock) && stock >= 0
            ? stock
            : null,
        checkedAt: validDate(product.checked_at ?? product.checkedAt),
        store,
      };
    }),
  };
}

export class AssistantRequestError extends Error {
  status: number;
  retryAfter: number;

  constructor(message: string, status: number, retryAfter = 0) {
    super(message);
    this.name = "AssistantRequestError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function aiChatEndpoint(): string {
  // A static host has no server routes. Use the .NET gateway configured for this deployment.
  // Local/SSR setups without a marketplace URL keep their existing same-origin proxy.
  return `${apiBase()}/api/ai-chat`;
}

export async function requestAssistant(
  input: AssistantInput,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<AssistantReply> {
  const response = await fetcher(aiChatEndpoint(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(normalizeAssistantInput(input)),
    signal,
  });
  if (!response.ok) {
    const retry = Number(response.headers.get("Retry-After"));
    const retryAfter = Number.isFinite(retry)
      ? Math.min(300, Math.max(0, retry))
      : 60;
    const message =
      response.status === 429
        ? `Mình đang nhận nhiều câu hỏi. Bạn thử lại sau ${retryAfter || 60} giây nhé.`
        : response.status === 422
          ? "Bạn thử viết câu hỏi ngắn hơn và nêu rõ sản phẩm nhé."
          : response.status === 503
            ? "Trợ lý chưa sẵn sàng. Bạn quay lại sau nhé."
            : "Chưa kết nối được với trợ lý. Bạn thử lại sau một chút nhé.";
    throw new AssistantRequestError(
      message,
      response.status,
      response.status === 429 ? retryAfter || 60 : 0,
    );
  }
  return parseAssistantReply(await response.json());
}
