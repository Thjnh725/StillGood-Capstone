# Kiến trúc ứng dụng mobile

Expo SDK 58, React Native 0.88, TypeScript strict (kèm `noUncheckedIndexedAccess`), Expo Router, TanStack Query, Zustand, Axios, React Hook Form + Zod, SecureStore.

## Luồng dữ liệu

```
Screen → feature hook (TanStack Query) → api module → httpClient (Axios) → ASP.NET Core API V2
                                              └→ mapper (DTO V2 → model UI)
```

- Screen chỉ dựng UI và gọi hook.
- Không gọi Axios trong screen. Mọi request đi qua `core/api/httpClient.ts`.
- Mapper nằm trong từng feature (`mappers/`), nên UI không phụ thuộc tên trường backend.

## Cấu trúc thư mục

```
mobile/
├── src/
│   ├── app/                  Route của Expo Router (mỏng, chỉ nối vào screen của feature)
│   │   ├── _layout.tsx       Provider gốc: font, React Query, hydrate session
│   │   ├── (tabs)/           Trang chủ, giỏ hàng, đơn hàng, tài khoản
│   │   ├── login.tsx, register.tsx
│   │   ├── product/[id].tsx, orders/[id].tsx
│   ├── core/
│   │   ├── api/              httpClient, apiError (chuẩn hóa lỗi)
│   │   ├── auth/             session (kiểu + kiểm tra), sessionStore (Zustand + SecureStore)
│   │   ├── config/env.ts     EXPO_PUBLIC_API_URL
│   │   └── storage/          secureStorage
│   ├── features/
│   │   ├── auth, products, cart, orders, profile
│   │   │   └── api/ hooks/ mappers/ schemas/ screens/ components/ types/
│   └── shared/
│       ├── ui/               Button, TextField, Screen, StateViews, ExpiryBadge, RemoteImage, RequireLogin
│       ├── theme/tokens.ts   Token lấy từ web
│       └── utils/            datetime, format, expiry, parse, formErrors
├── tests/                    Jest (core + features)
└── docs/
```

Khác với bản thiết kế ban đầu: `src/app/navigation` và `src/app/providers` không tồn tại vì Expo Router dùng file system làm navigation, và provider gốc nằm trong `_layout.tsx`.

## Quyết định chính

| Vấn đề | Quyết định | Lý do |
|---|---|---|
| Phiên đăng nhập | `sessionStore` (Zustand) lưu vào SecureStore; HTTP client lấy token qua `configureAuthBridge` | Tránh vòng phụ thuộc `core/api` ↔ `core/auth` (đã kiểm bằng madge) |
| Hết phiên | Kiểm tra `expiresAt` (đệm 30 giây) khi khởi động; 401 trên request có token thì đăng xuất và xóa cache giỏ/đơn | V2 không có refresh token |
| 401 khi chưa có token | Không đăng xuất | Đăng nhập sai cũng trả 401 |
| Lỗi | `ApiError` thống nhất (status, code, fields, retryAfter) | UI chỉ làm việc với một kiểu lỗi |
| Giá, tồn kho, tổng tiền | Luôn dùng giá trị từ server; tổng giỏ chỉ để hiển thị | Server là nơi quyết định |
| Phí vận chuyển | Luôn gọi `POST /api/shipping/calculate-fee` theo trọng lượng và khoảng cách | Backend tính theo tọa độ GPS và bảng giá động |
| Voucher stack | Dùng `POST /api/vouchers/preview-stack` để server trừ chiết khấu | Tránh gian lận tiền tệ từ client |
| Chống đặt trùng | Tạo `maYeuCauThanhToan` (Idempotency key) duy nhất cho mỗi phiên gửi | Server kiểm tra trùng lặp giao dịch |
| Chính sách thanh toán | Lô hàng hạn < 7 ngày buộc trả trước (MOMO/WALLET), cấm COD | Bảo vệ bên bán khi hàng quá cận hạn |
| Danh sách sản phẩm | Thẻ lấy lô rẻ nhất qua `useProductDetail` (cache theo id) | V2 không trả giá ở danh sách |
| Thêm vào giỏ | Đọc giỏ hiện tại rồi `PUT` số lượng tuyệt đối | API đặt, không cộng dồn |
| Múi giờ | Chuỗi không có "Z" coi là UTC | Quy ước API, port từ web |
| Retry của Query | Không thử lại 4xx | Thử lại không đổi kết quả |
| Ảnh | `expo-image`, URL tuyệt đối giữ nguyên, khóa tương đối nối `/api/files/images/` | Giống web |

## Thiết kế phân hệ Checkout (`src/features/checkout`)

```
checkout/
├── api/checkoutApi.ts                 Client gọi API V2 (payment-options, shipping-fee, pickup-slots, vouchers, checkout, simulate)
├── components/
│   ├── CheckoutAddressCard.tsx        Hiển thị địa chỉ giao hàng & mở modal chọn nhanh
│   ├── CheckoutStoreGroup.tsx         Nhóm sản phẩm theo shop, phương thức nhận, phí ship, pickup slot, shop voucher, ghi chú shop
│   ├── CheckoutVoucherSection.tsx     Áp dụng voucher sàn (platform) & freeship với danh sách chip gợi ý
│   ├── CheckoutPaymentMethodSelector.tsx  Chọn COD, MoMo, Ví StillGood kèm cảnh báo chính sách
│   └── CheckoutSummaryFooter.tsx      Bảng tổng tiền server-authoritative, nút submit đơn với idempotency guard
├── hooks/useCheckout.ts               Hook điều phối toàn bộ trạng thái & truy vấn TanStack Query
├── screens/CheckoutScreen.tsx         Màn hình thanh toán chính, modal đổi địa chỉ & màn hình hoàn thành/mô phỏng
└── types/checkout.ts                  Định nghĩa DTO request/response chuẩn khớp API V2
```

## Thiết kế luồng thanh toán MoMo & Ví StillGood

1. **MoMo App-to-App & Deep Link**:
   - Khi chọn `phuongThucThanhToan: 'MOMO'`, đơn hàng khởi tạo ở trạng thái `PENDING_PAYMENT` / `UNPAID`.
   - Backend trả về `momoPaymentUrl` (deep link dạng `momo://app?...` hoặc web gateway).
   - Mobile mở URL qua `Linking.openURL(momoPaymentUrl)`.
   - Sau khi người dùng thanh toán trên MoMo App, MoMo redirect về ứng dụng theo Scheme: `stillgood://payment-callback?orderGroup={maNhomDonHang}&status={0|1}`.
   - MoMo gửi IPN (Instant Payment Notification) trực tiếp tới webhook backend để xác thực chữ ký HMAC SHA256 server-to-server.
   - Mobile gọi `GET /api/orders/{id}` để cập nhật trạng thái đơn mà không cần tin tưởng query param từ client.
2. **Bảo mật tuyệt đối**:
   - Mobile **không bao giờ lưu Secret Key, Access Key hoặc Partner Code**. Mọi chữ ký số và giao tiếp cổng thanh toán đều nằm tại backend ASP.NET Core API V2.
3. **Môi trường thử nghiệm / Mock Simulation**:
   - Tích hợp sẵn `POST /api/payments/mock-simulate` cho phép kiểm thử viên kích hoạt `DEMO_SUCCESS` (đổi sang `CONFIRMED` / `PAID`) hoặc `DEMO_CANCELLED` (đổi sang `CANCELLED` / `FAILED` và hoàn trả tồn kho `dbo.LoSanPham.SoLuongTon`).

## Ranh giới

- Không import từ web, không gọi Laravel, không có mock data trong màn hình.
- Feature gọi feature khác chỉ qua hook công khai (ví dụ `products` dùng `useAddToCart` của `cart`).

