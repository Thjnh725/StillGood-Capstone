# Kiến trúc frontend StillGood

## Cách tổ chức

Dự án dùng **feature-based architecture với Next.js App Router**, chạy bằng vinext/Vite. Không áp dụng Clean Architecture nhiều tầng cho giao diện; các lớp được tách theo trách nhiệm thực tế.

```text
app/
  layout.tsx                 Metadata, provider và khung trang dùng chung
  page.tsx                   Trang chủ
  tim-kiem/page.tsx           Tìm kiếm
  san-pham/[id]/page.tsx      Chi tiết sản phẩm
  cua-hang/page.tsx           Danh sách cửa hàng
  gio-hang/page.tsx           Giỏ hàng và checkout
  don-hang/page.tsx           Đơn hàng
  tai-khoan/page.tsx          Tài khoản
  nguoi-ban/page.tsx          Kênh người bán
  not-found.tsx              Trang không tồn tại
  globals.css                Điểm nhập CSS, giữ thứ tự cascade
components/
  layout/                    Header, footer, shell và CSS tương ứng
  ui/                        Field, Modal, Photo, Empty, Status, ErrorBanner
features/
  auth/                      Đăng nhập, đăng ký, vòng đời phiên
  catalog/                   Danh sách, thẻ, chi tiết, bộ lọc, tải dữ liệu và cache
  cart/                      Giỏ hàng, state và action checkout
  orders/                    Danh sách, chi tiết, hủy và đổi trạng thái đơn
  account/                   Hồ sơ, địa chỉ, tải dữ liệu riêng của tài khoản
  stores/                    Màn hình cửa hàng công khai
  seller/                    Onboarding, từng panel quản lý và các hook người bán
  shared/                    Provider, ghép các hook và dialog dùng nhiều feature
lib/
  api.ts                     HTTP client, DTO và hàm chuyển đổi dữ liệu API V2
  catalog-cache.ts            Cache công khai có giới hạn dung lượng/thời gian
  expiry.ts                  Phân loại mức độ cận hạn
  form-data.ts               Đọc dữ liệu biểu mẫu
styles/
  base.css                   Token, reset, typography và thành phần nền
  commerce.css               Style màn hình cửa hàng, chi tiết, giỏ và tài khoản
  responsive.css             Quy tắc responsive chung
static/
  main.tsx                   Cùng provider và shell với App Router
  marketplace-router.tsx     Adapter route cho bản static
  next-link.tsx              Adapter Link
  next-navigation.ts         Adapter điều hướng
tests/                       API contract, cache, cận hạn và render route
```

## Trách nhiệm và luồng dữ liệu

- **Route:** chỉ chọn màn hình. Không đặt state hoặc xử lý HTTP trong `page.tsx`.
- **Màn hình/component:** hiển thị dữ liệu và nối sự kiện tương tác; các workflow nhiều bước nằm trong action hook. Một số cập nhật đơn giản trên biểu mẫu/panel vẫn gọi HTTP client qua `perform`.
- **Hook của feature:** giữ state, tải dữ liệu, thực hiện action và dọn timer/listener khi unmount. Các dependency của effect được khai báo rõ.
- **Provider:** `MarketplaceProvider` nằm ở root layout để phiên đăng nhập, giỏ và bộ lọc không bị khởi tạo lại khi chuyển route. `useMarketplaceState` ghép state theo feature; `useMarketplaceController` nối các hook và dữ liệu dẫn xuất, không chứa JSX.
- **HTTP/cache:** chỉ `lib/api.ts` quản lý HTTP/JWT và chuyển đổi DTO. Cache chỉ lưu catalog công khai, không lưu token hoặc dữ liệu đơn hàng. Danh sách cửa hàng công khai (`stores`) tách khỏi cửa hàng của seller (`sellerStores`).

Luồng thông thường: `route → feature view → useMarketplace → action/data hook → API client → backend`.

Provider hiện dùng một React Context để phối hợp các workflow liên quan nhau. Đây không phải hệ thống selector/subscription riêng: một thay đổi context vẫn có thể render lại các consumer. Nếu profiling cho thấy chi phí đáng kể, có thể tách context đọc theo feature mà không đổi cấu trúc route.

## Style và hai chế độ build

CSS được tách nhưng giữ selector và thứ tự cascade để bảo toàn giao diện. Các class hiện vẫn có phạm vi toàn cục; chưa chuyển toàn bộ sang CSS Modules. `globals.css` nhập base → header → catalog → footer → commerce → seller → dialog → responsive.

App Router có route thật, không dùng catch-all để render một component khổng lồ. Bản static dùng adapter route riêng và **cùng các feature view/provider**; khi thêm route cần cập nhật cả `app/` và `static/marketplace-router.tsx`. Root layout chỉ khai báo provider một lần; không bọc lại ở từng trang.

## Quy ước khi bổ sung chức năng

1. Thêm màn hình/component vào feature phù hợp; chỉ đưa vào `components/ui` nếu dùng chung.
2. Tách workflow, side effect và state khỏi JSX thành hook có tên theo chức năng. Tránh tạo lại component bên trong component cha.
3. Dữ liệu nội bộ feature không cần đưa vào provider nếu không phải chia sẻ hoặc giữ qua điều hướng.
4. Giữ hợp đồng API V2 và các khóa cache phiên bản hóa; không dùng dữ liệu cache để quyết định số tiền phải thanh toán.
5. Kiểm tra `npx tsc --noEmit`, `npm test`, `npm run build:static` và lint khi thay đổi cấu trúc. Test render kiểm tra các route trên Worker; không thay thế kiểm thử đăng nhập/checkout với backend thật.
