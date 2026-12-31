"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Leaf,
  MapPin,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import { useMarketplace } from "../shared/marketplace-provider";
import {
  AssistantRequestError,
  requestAssistant,
  type AssistantInput,
  type AssistantProduct,
  type AssistantReply,
} from "./assistant-api";

type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; reply: AssistantReply };

const suggestions: {
  title: string;
  caption: string;
  icon: typeof ShoppingBag;
  input: AssistantInput;
}[] = [
  {
    title: "Ăn sáng tiết kiệm",
    caption: "Gợi ý dưới 30.000đ",
    icon: ShoppingBag,
    input: {
      question: "Có sản phẩm nào cho bữa sáng dưới 30.000 đồng không?",
      max_price: 30000,
    },
  },
  {
    title: "Tìm món đang giảm giá",
    caption: "Khám phá giá tốt hôm nay",
    icon: Sparkles,
    input: {
      question: "Có sản phẩm nào đang giảm giá không?",
      discounted_only: true,
    },
  },
  {
    title: "Cùng giải cứu thực phẩm",
    caption: "Xem món còn hạn trong 3 ngày tới",
    icon: Leaf,
    input: {
      question: "Có sản phẩm nào sắp hết hạn trong 3 ngày tới không?",
      expires_within_days: 3,
    },
  },
];

const money = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});
const date = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

function ProductCard({
  product,
  onNavigate,
}: {
  product: AssistantProduct;
  onNavigate: () => void;
}) {
  return (
    <Link className="sg-ai-product" href={product.href} onClick={onNavigate}>
      <span className="sg-ai-product-icon">
        <ShoppingBag size={22} aria-hidden="true" />
      </span>
      <span className="sg-ai-product-info">
        <span className="sg-ai-product-name">{product.name}</span>
        <strong>{money.format(product.price)}</strong>
        {product.store && (
          <small className="sg-ai-store-info" style={{ display: "flex", alignItems: "center", gap: "4px", color: "#166534" }}>
            <MapPin size={12} aria-hidden="true" />
            {product.store.name}
            {product.store.distance_km !== null && product.store.distance_km !== undefined && (
              <span style={{ fontWeight: 600 }}> (~{product.store.distance_km} km)</span>
            )}
          </small>
        )}
        {product.expiry && (
          <small>
            <Clock3 size={12} aria-hidden="true" /> Hạn dùng lô:{" "}
            {date.format(new Date(product.expiry))}
          </small>
        )}
        <span className="sg-ai-product-link">
          Xem sản phẩm <ArrowUpRight size={13} aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
}

function AssistantDialog({
  onOpen,
  hasSellerChat,
}: {
  onOpen: () => void;
  hasSellerChat: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    input: AssistantInput;
  } | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<"idle" | "requesting" | "enabled" | "denied">("idle");
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const titleId = useId();
  const inputId = useId();
  const dialogId = useId();

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);
  useEffect(() => {
    if (transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, pending, failure]);
  useEffect(() => {
    if (!cooldown) return;
    const timeout = window.setTimeout(
      () => setCooldown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearTimeout(timeout);
  }, [cooldown]);

  function open() {
    onOpen();
    dialog.current?.showModal();
    setIsOpen(true);
    input.current?.focus();
  }

  function close() {
    dialog.current?.close();
  }

  function toggleLocation() {
    if (locationStatus === "enabled") {
      setUserLocation(null);
      setLocationStatus("idle");
      return;
    }
    requestLocation();
  }

  function requestLocation() {
    if (typeof window === "undefined" || !navigator.geolocation) {
      setLocationStatus("denied");
      return;
    }
    setLocationStatus("requesting");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        setUserLocation(coords);
        setLocationStatus("enabled");
      },
      () => {
        setLocationStatus("denied");
      },
      { timeout: 10000, enableHighAccuracy: false }
    );
  }

  async function send(payload: AssistantInput, retry = false) {
    const question = payload.question.trim();
    if (!question || question.length > 1000 || inFlight.current || cooldown)
      return;
    inFlight.current = true;
    controller.current = new AbortController();
    setPending(true);
    setFailure(null);
    setDraft("");
    if (!retry)
      setMessages((current) => [
        ...current,
        { id: ++sequence.current, role: "user", text: question },
      ]);
    try {
      const finalPayload: AssistantInput = {
        ...payload,
        question,
        ...(userLocation ? { user_location: userLocation } : {}),
      };
      const reply = await requestAssistant(
        finalPayload,
        controller.current.signal,
      );
      setMessages((current) => [
        ...current,
        { id: ++sequence.current, role: "assistant", reply },
      ]);
    } catch (error) {
      if (controller.current.signal.aborted) return;
      const message =
        error instanceof AssistantRequestError
          ? error.message
          : "Chưa kết nối được với trợ lý. Bạn thử lại sau một chút nhé.";
      setFailure({ message, input: { ...payload, question } });
      if (error instanceof AssistantRequestError && error.retryAfter)
        setCooldown(error.retryAfter);
    } finally {
      inFlight.current = false;
      setPending(false);
      window.requestAnimationFrame(() => {
        if (dialog.current?.open) input.current?.focus();
      });
    }
  }

  return (
    <>
      <button
        ref={launcher}
        type="button"
        className={`sg-ai-launcher${hasSellerChat ? " sg-ai-launcher-raised" : ""}`}
        aria-label="Mở trợ lý mua sắm StillGood"
        aria-haspopup="dialog"
        aria-controls={dialogId}
        aria-expanded={isOpen}
        onClick={open}
      >
        <span className="sg-ai-launcher-mark">
          <Sparkles size={20} aria-hidden="true" />
        </span>
        <span>Trợ lý AI</span>
      </button>

      <dialog
        ref={dialog}
        id={dialogId}
        aria-labelledby={titleId}
        className={`sg-ai-dialog${hasSellerChat ? " sg-ai-dialog-raised" : ""}`}
        onClose={() => {
          setIsOpen(false);
          launcher.current?.focus();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="sg-ai-shell">
          <div className="sg-ai-header">
            <span className="sg-ai-avatar">
              <Leaf size={25} aria-hidden="true" />
            </span>
            <div className="sg-ai-heading">
              <h2 id={titleId}>
                Trợ lý StillGood <span>AI</span>
              </h2>
              <p>Tìm đúng món, mua tiết kiệm</p>
            </div>
            <button
              type="button"
              className="sg-ai-icon-button"
              title="Bắt đầu cuộc trò chuyện mới"
              aria-label="Xóa cuộc trò chuyện"
              disabled={pending || messages.length === 0}
              onClick={() => {
                setMessages([]);
                setFailure(null);
                setDraft("");
                input.current?.focus();
              }}
            >
              <RotateCcw size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="sg-ai-icon-button"
              aria-label="Đóng trợ lý"
              onClick={close}
            >
              <X size={21} aria-hidden="true" />
            </button>
          </div>

          <div className="sg-ai-transcript" ref={transcript}>
            {messages.length === 0 && (
              <div className="sg-ai-welcome">
                <span className="sg-ai-welcome-art">
                  <ShoppingBag size={35} strokeWidth={1.5} aria-hidden="true" />
                  <Sparkles size={20} aria-hidden="true" />
                </span>
                <span className="sg-ai-eyebrow">
                  MUA SẮM CÓ THÊM BẠN ĐỒNG HÀNH
                </span>
                <h3>
                  Hôm nay bạn
                  <br />
                  muốn tìm món gì?
                </h3>
                <p>
                  Mình giúp bạn tìm sản phẩm, xem giá và hạn dùng để chọn món
                  phù hợp.
                </p>
                <div className="sg-ai-suggestions">
                  {suggestions.map(
                    ({ title, caption, icon: Icon, input: suggestion }) => (
                      <button
                        key={title}
                        type="button"
                        disabled={pending || cooldown > 0}
                        onClick={() => void send(suggestion)}
                      >
                        <span className="sg-ai-suggestion-icon">
                          <Icon size={18} aria-hidden="true" />
                        </span>
                        <span>
                          <b>{title}</b>
                          <small>{caption}</small>
                        </span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}
            <div
              className="sg-ai-messages"
              role="log"
              aria-label="Cuộc trò chuyện với trợ lý"
              aria-live="polite"
              aria-relevant="additions"
              aria-busy={pending}
            >
              {messages.map((message) =>
                message.role === "user" ? (
                  <div key={message.id} className="sg-ai-user-message">
                    <span className="sg-ai-sr-only">Bạn: </span>
                    {message.text}
                  </div>
                ) : (
                  <div key={message.id} className="sg-ai-assistant-message">
                    <div className="sg-ai-message-author">
                      <Leaf size={13} aria-hidden="true" /> StillGood
                    </div>
                    <p>{message.reply.answer}</p>
                    {message.reply.products.length > 0 && (
                      <div className="sg-ai-products">
                        {message.reply.products.map((product) => (
                          <ProductCard
                            key={product.id}
                            product={product}
                            onNavigate={close}
                          />
                        ))}
                        <span className="sg-ai-source-note">
                          <Check size={12} aria-hidden="true" /> Thông tin vừa
                          được kiểm tra từ cửa hàng
                        </span>
                      </div>
                    )}
                  </div>
                ),
              )}
            </div>
            {pending && (
              <div className="sg-ai-loading" role="status">
                <span>
                  <i />
                  <i />
                  <i />
                </span>{" "}
                Đang tìm món phù hợp cho bạn…
              </div>
            )}
            {failure && (
              <div className="sg-ai-error" role="alert">
                <p>{failure.message}</p>
                <button
                  type="button"
                  disabled={pending || cooldown > 0}
                  onClick={() => void send(failure.input, true)}
                >
                  <RotateCcw size={14} aria-hidden="true" />{" "}
                  {cooldown ? `Thử lại sau ${cooldown}s` : "Thử lại"}
                </button>
              </div>
            )}
          </div>

          <div className="sg-ai-footer">
            <div className="sg-ai-location-bar">
              <button
                type="button"
                className={`sg-ai-location-btn${locationStatus === "enabled" ? " is-active" : ""}`}
                onClick={toggleLocation}
                disabled={locationStatus === "requesting"}
                title={locationStatus === "enabled" ? "Nhấn để tắt vị trí" : "Bật vị trí để gợi ý cửa hàng gần nhất"}
              >
                <MapPin size={13} aria-hidden="true" />
                <span>
                  {locationStatus === "enabled"
                    ? "Đang dùng vị trí của bạn (bấm để tắt)"
                    : locationStatus === "requesting"
                    ? "Đang xác định vị trí…"
                    : locationStatus === "denied"
                    ? "Không thể lấy vị trí (thử lại)"
                    : "Sử dụng vị trí của tôi"}
                </span>
                {locationStatus === "enabled" && <X size={12} aria-hidden="true" />}
              </button>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void send({ question: draft });
              }}
            >
              <label htmlFor={inputId} className="sg-ai-sr-only">
                Câu hỏi cho trợ lý StillGood
              </label>
              <textarea
                ref={input}
                id={inputId}
                rows={2}
                value={draft}
                maxLength={1000}
                placeholder="Bạn đang tìm sản phẩm gì?"
                disabled={pending || cooldown > 0}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    void send({ question: draft });
                  }
                }}
              />
              <button
                type="submit"
                aria-label="Gửi câu hỏi"
                disabled={pending || cooldown > 0 || !draft.trim()}
              >
                <Send size={18} aria-hidden="true" />
              </button>
            </form>
            <p>
              {cooldown
                ? `Bạn có thể hỏi tiếp sau ${cooldown} giây.`
                : "Nhắc tên món trong mỗi câu hỏi để mình tìm chính xác nhé."}
            </p>
          </div>
        </div>
      </dialog>
    </>
  );
}

export function BuyerAssistant() {
  const { session, setChatOpen } = useMarketplace();
  return (
    <AssistantDialog
      hasSellerChat={Boolean(session && (session.role === "Buyer" || session.role === "Seller"))}
      onOpen={() => setChatOpen(false)}
    />
  );
}
