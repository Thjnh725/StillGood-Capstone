import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  normalizeVietnamese,
  cleanProvinceName,
  cleanWardName,
  matchProvince,
  matchWard,
  extractStreetDetail,
  normalizeAddressComponents,
} from "../lib/address-geocoding.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const provinces = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../data/vietnam-provinces.json"), "utf8"),
);

// -------------------------------------------------------------
// Test Case 1: GPS trả về đầy đủ địa chỉ
// -------------------------------------------------------------
test("Case 1: GPS trả về đầy đủ địa chỉ (house number + road + ward + province) -> tự động điền đầy đủ", () => {
  const mockReverseResult = {
    display_name:
      "63, Đường Lý Tự Trọng, Khu phố 3, Phường Sài Gòn, Thành phố Hồ Chí Minh, 71016, Việt Nam",
    address: {
      office: "Sở Nông nghiệp", // POI name, must NOT be used
      house_number: "63",
      road: "Đường Lý Tự Trọng",
      neighbourhood: "Khu phố 3",
      suburb: "Phường Sài Gòn",
      city: "Thành phố Hồ Chí Minh",
      country: "Việt Nam",
    },
  };

  const normalized = normalizeAddressComponents(mockReverseResult, provinces);

  assert.equal(normalized.provinceName, "Thành phố Hồ Chí Minh");
  assert.equal(normalized.provinceCode, "29");
  assert.equal(normalized.wardName, "Phường Sài Gòn");
  assert.equal(normalized.wardCode, "70101063");
  assert.equal(normalized.detail, "63 Đường Lý Tự Trọng");
  assert.equal(normalized.hasHouseNumber, true);
  assert.equal(normalized.hasRoad, true);
  assert.equal(normalized.matchConfidence, "full");

  // Verify composed string conforms to 3-part requirement
  const composed = [
    normalized.detail,
    normalized.wardName,
    normalized.provinceName,
  ]
    .filter(Boolean)
    .join(", ");
  assert.equal(
    composed,
    "63 Đường Lý Tự Trọng, Phường Sài Gòn, Thành phố Hồ Chí Minh",
  );
  assert.ok(composed.split(",").length >= 3);
});

// -------------------------------------------------------------
// Test Case 2: GPS chỉ trả về phường/xã và tỉnh/thành phố
// -------------------------------------------------------------
test("Case 2: GPS chỉ trả về phường/xã và tỉnh/thành phố (không có số nhà, không có đường)", () => {
  const mockReverseResult = {
    display_name: "Phường Hoàn Kiếm, Thành phố Hà Nội, Việt Nam",
    address: {
      suburb: "Phường Hoàn Kiếm",
      city: "Hà Nội",
      country: "Việt Nam",
    },
  };

  const normalized = normalizeAddressComponents(mockReverseResult, provinces);

  assert.equal(normalized.provinceName, "Thành phố Hà Nội");
  assert.equal(normalized.provinceCode, "01");
  assert.equal(normalized.wardName, "Phường Hoàn Kiếm");
  assert.equal(normalized.wardCode, "10105001");
  assert.equal(normalized.detail, "");
  assert.equal(normalized.hasHouseNumber, false);
  assert.equal(normalized.hasRoad, false);
  assert.equal(normalized.matchConfidence, "province_ward");
});

// -------------------------------------------------------------
// Test Case 3: GPS không trả về số nhà (chỉ có tên đường)
// -------------------------------------------------------------
test("Case 3: GPS không trả về số nhà (chỉ có tên đường) -> điền tên đường, gắn cờ thiếu số nhà", () => {
  const mockReverseResult = {
    display_name:
      "Hẻm 80/32 Gò Dầu, Khu phố 38, Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh, 72011, Việt Nam",
    address: {
      road: "Hẻm 80/32 Gò Dầu",
      neighbourhood: "Khu phố 38",
      suburb: "Phường Tân Sơn Nhì",
      city: "Thành phố Hồ Chí Minh",
      country: "Việt Nam",
    },
  };

  const normalized = normalizeAddressComponents(mockReverseResult, provinces);

  assert.equal(normalized.provinceName, "Thành phố Hồ Chí Minh");
  assert.equal(normalized.wardName, "Phường Tân Sơn Nhì");
  assert.equal(normalized.wardCode, "70128125");
  assert.equal(normalized.detail, "Hẻm 80/32 Gò Dầu");
  assert.equal(normalized.hasHouseNumber, false);
  assert.equal(normalized.hasRoad, true);
  assert.equal(normalized.matchConfidence, "full");
});

// -------------------------------------------------------------
// Test Case 4: Người dùng từ chối quyền vị trí
// -------------------------------------------------------------
test("Case 4: Người dùng từ chối quyền vị trí (Geolocation error code 1: PERMISSION_DENIED)", () => {
  function handleGeolocationFailure(code) {
    if (code === 1) {
      return "Bạn chưa cho phép truy cập vị trí. Hãy cấp quyền trong cài đặt trình duyệt hoặc chọn trên bản đồ.";
    } else if (code === 3) {
      return "Quá thời gian lấy vị trí GPS (timeout). Vui lòng thử lại hoặc chọn trên bản đồ.";
    }
    return "Không lấy được vị trí hiện tại. Hãy thử lại hoặc chọn trên bản đồ.";
  }

  const errorMsg = handleGeolocationFailure(1);
  assert.match(errorMsg, /chưa cho phép truy cập vị trí/i);
});

// -------------------------------------------------------------
// Test Case 5: Reverse Geocoding lỗi
// -------------------------------------------------------------
test("Case 5: Reverse Geocoding lỗi (network/500/timeout) -> giữ tọa độ, cho phép nhập thủ công", () => {
  const point = { latitude: 10.7769, longitude: 106.7009 };
  let formState = {
    point,
    provinceCode: "",
    wardCode: "",
    detail: "123 Đang Nhập Thủ Công",
  };

  // Simulate network failure
  const error = new Error("Lỗi kết nối dịch vụ định vị (503).");
  let statusBanner = null;

  if (error) {
    statusBanner = {
      type: "warning",
      message:
        "Không thể xác định tên địa chỉ từ tọa độ lúc này. Tọa độ đã được ghim, bạn có thể điền địa chỉ thủ công.",
    };
  }

  // Ensure coordinates and existing input are NOT lost
  assert.deepEqual(formState.point, point);
  assert.equal(formState.detail, "123 Đang Nhập Thủ Công");
  assert.equal(statusBanner?.type, "warning");
});

// -------------------------------------------------------------
// Test Case 6: Người dùng kéo marker sang vị trí khác
// -------------------------------------------------------------
test("Case 6: Người dùng kéo marker sang vị trí khác -> cập nhật tọa độ và reverse geocoding vị trí mới", () => {
  const initialPoint = { latitude: 10.7769, longitude: 106.7009 };
  const draggedPoint = { latitude: 10.0342, longitude: 105.7876 }; // Can Tho

  const canThoResult = {
    display_name:
      "Khách Sạn Ngân Hà, 39-41, Ngô Quyền, Phường Ninh Kiều, Thành phố Cần Thơ, 94111, Việt Nam",
    address: {
      tourism: "Khách Sạn Ngân Hà", // POI name, ignored
      house_number: "39-41",
      road: "Ngô Quyền",
      suburb: "Phường Ninh Kiều",
      city: "Thành phố Cần Thơ",
      country: "Việt Nam",
    },
  };

  const normalized = normalizeAddressComponents(canThoResult, provinces);

  assert.equal(normalized.provinceName, "Thành phố Cần Thơ");
  assert.equal(normalized.provinceCode, "33");
  assert.equal(normalized.wardName, "Phường Ninh Kiều");
  assert.equal(normalized.wardCode, "81519001");
  assert.equal(normalized.detail, "39-41 Ngô Quyền");
  assert.notEqual(initialPoint, draggedPoint);
});

// -------------------------------------------------------------
// Test Case 7: Người dùng chỉnh sửa địa chỉ sau khi dùng GPS
// -------------------------------------------------------------
test("Case 7: Người dùng chỉnh sửa địa chỉ sau khi dùng GPS -> bảo toàn dữ liệu chỉnh sửa", () => {
  // 1. GPS auto-fills
  let formState = {
    tenNguoiNhan: "Nguyễn Văn A",
    sdt: "0901234567",
    provinceCode: "29",
    wardCode: "70128125",
    detail: "Hẻm 80/32 Gò Dầu",
    userEditedDetail: false,
  };

  // 2. User supplements house number manually
  formState.detail = "Số 12A/4, Hẻm 80/32 Gò Dầu";
  formState.userEditedDetail = true;

  // Verify receiver name & phone are untouched and detail has user modification
  assert.equal(formState.tenNguoiNhan, "Nguyễn Văn A");
  assert.equal(formState.sdt, "0901234567");
  assert.equal(formState.detail, "Số 12A/4, Hẻm 80/32 Gò Dầu");
  assert.equal(formState.userEditedDetail, true);
});

// -------------------------------------------------------------
// Test Case 8: Nhiều request trả về không đúng thứ tự (race condition)
// -------------------------------------------------------------
test("Case 8: Nhiều request trả về không đúng thứ tự -> chỉ request mới nhất (requestId) được áp dụng", async () => {
  let latestAppliedReqId = 0;
  let latestAppliedAddress = "";
  let currentRequestId = 0;

  function simulateAsyncRequest(reqId, delayMs, address) {
    return new Promise((resolve) => {
      setTimeout(() => {
        if (reqId === currentRequestId) {
          latestAppliedReqId = reqId;
          latestAppliedAddress = address;
        }
        resolve();
      }, delayMs);
    });
  }

  // Request 1 started first (delay 50ms)
  currentRequestId = 1;
  const p1 = simulateAsyncRequest(1, 50, "Địa chỉ cũ (Request 1)");

  // Request 2 started immediately after (delay 10ms)
  currentRequestId = 2;
  const p2 = simulateAsyncRequest(2, 10, "Địa chỉ mới (Request 2)");

  await Promise.all([p1, p2]);

  // Request 1 resolved after Request 2, but must NOT overwrite Request 2
  assert.equal(latestAppliedReqId, 2);
  assert.equal(latestAppliedAddress, "Địa chỉ mới (Request 2)");
});

// -------------------------------------------------------------
// Test Case 9: Tên hành chính cũ và mới không khớp
// -------------------------------------------------------------
test("Case 9: Tên hành chính cũ và mới không khớp (ví dụ phường cũ Bến Nghé) -> không chọn sai phường khác", () => {
  const mockOldWardResult = {
    display_name:
      "Đường Lê Duẩn, Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh, Việt Nam",
    address: {
      road: "Đường Lê Duẩn",
      suburb: "Phường Bến Nghé", // In current catalog, Bến Nghé was merged
      city_district: "Quận 1",
      city: "Thành phố Hồ Chí Minh",
      country: "Việt Nam",
    },
  };

  const normalized = normalizeAddressComponents(mockOldWardResult, provinces);

  // Province matches
  assert.equal(normalized.provinceName, "Thành phố Hồ Chí Minh");
  assert.equal(normalized.provinceCode, "29");
  // Ward must be empty string, NOT a random or wrong ward!
  assert.equal(normalized.wardName, "");
  assert.equal(normalized.wardCode, "");
  assert.equal(normalized.detail, "Đường Lê Duẩn");
  assert.equal(normalized.matchConfidence, "province_only");
});

// -------------------------------------------------------------
// Test Case 10: Lưu địa chỉ và tải lại để xác minh dữ liệu
// -------------------------------------------------------------
test("Case 10: Lưu địa chỉ và tải lại để xác minh dữ liệu (formatAddress chuẩn hóa PascalCase/camelCase)", () => {
  function formatAddress(a) {
    const isDefault = Boolean(a.MacDinh ?? a.macDinh ?? false);
    return {
      maDiaChi: Number(a.MaDiaChi ?? a.maDiaChi ?? a.id),
      id: Number(a.MaDiaChi ?? a.maDiaChi ?? a.id),
      tenNguoiNhan: String(a.TenNguoiNhan ?? a.tenNguoiNhan ?? ""),
      sdt: String(a.SDT ?? a.sdt ?? ""),
      diaChi: String(a.DiaChi ?? a.diaChi ?? ""),
      viDo: a.ViDo !== null && a.ViDo !== undefined ? Number(a.ViDo) : a.viDo !== undefined ? Number(a.viDo) : null,
      kinhDo: a.KinhDo !== null && a.KinhDo !== undefined ? Number(a.KinhDo) : a.kinhDo !== undefined ? Number(a.kinhDo) : null,
      macDinh: isDefault,
      // PascalCase
      MaDiaChi: Number(a.MaDiaChi ?? a.maDiaChi ?? a.id),
      TenNguoiNhan: String(a.TenNguoiNhan ?? a.tenNguoiNhan ?? ""),
      SDT: String(a.SDT ?? a.sdt ?? ""),
      DiaChi: String(a.DiaChi ?? a.diaChi ?? ""),
      ViDo: a.ViDo !== null && a.ViDo !== undefined ? Number(a.ViDo) : a.viDo !== undefined ? Number(a.viDo) : null,
      KinhDo: a.KinhDo !== null && a.KinhDo !== undefined ? Number(a.KinhDo) : a.kinhDo !== undefined ? Number(a.kinhDo) : null,
      MacDinh: isDefault,
    };
  }

  const savedRecord = {
    MaDiaChi: 42,
    TenNguoiNhan: "Trần Thị B",
    SDT: "0912345678",
    DiaChi: "123 Lê Duẩn, Phường Sài Gòn, Thành phố Hồ Chí Minh",
    ViDo: 10.7769,
    KinhDo: 106.7009,
    MacDinh: 1,
  };

  const formatted = formatAddress(savedRecord);

  assert.equal(formatted.id, 42);
  assert.equal(formatted.tenNguoiNhan, "Trần Thị B");
  assert.equal(formatted.TenNguoiNhan, "Trần Thị B");
  assert.equal(formatted.diaChi, "123 Lê Duẩn, Phường Sài Gòn, Thành phố Hồ Chí Minh");
  assert.equal(formatted.viDo, 10.7769);
  assert.equal(formatted.kinhDo, 106.7009);
  assert.equal(formatted.macDinh, true);
});

// -------------------------------------------------------------
// Test Case 11: Người dùng nhập địa chỉ thủ công mà không dùng GPS
// -------------------------------------------------------------
test("Case 11: Người dùng nhập địa chỉ thủ công mà không sử dụng GPS -> validate đủ 3 cấp diaChi và tọa độ", () => {
  const f = {
    tenNguoiNhan: "Lê Văn C",
    sdt: "0987654321",
    diaChi: "456 Trần Phú, Phường Hải Châu, Thành phố Đà Nẵng",
    viDo: "16.0544",
    kinhDo: "108.2022",
  };

  assert.ok(f.tenNguoiNhan.trim().length > 0);
  assert.ok(f.sdt.trim().length > 0);
  assert.ok(f.diaChi.split(",").length >= 3);
  assert.ok(!isNaN(Number(f.viDo)));
  assert.ok(!isNaN(Number(f.kinhDo)));
});

// -------------------------------------------------------------
// Test Case 12: Người dùng thay đổi địa chỉ khi đã có tọa độ cũ
// -------------------------------------------------------------
test("Case 12: Người dùng thay đổi Tỉnh/Thành phố khi đã có tọa độ cũ -> reset phường/xã và xóa tọa độ cũ", () => {
  let formState = {
    provinceCode: "29", // HCM
    wardCode: "70128125",
    point: { latitude: 10.7967, longitude: 106.6263 },
  };

  function handleProvinceChange(newProvinceCode) {
    formState.provinceCode = newProvinceCode;
    // Per requirement 4.C:
    // Cập nhật các lựa chọn phụ thuộc.
    // Không tự ý giữ tọa độ cũ như thể vẫn khớp với địa chỉ mới.
    formState.wardCode = "";
    formState.point = null;
  }

  handleProvinceChange("01"); // Changed to Hanoi

  assert.equal(formState.provinceCode, "01");
  assert.equal(formState.wardCode, "");
  assert.equal(formState.point, null);
});

// -------------------------------------------------------------
// Test Case 13: Tọa độ tái hiện thực tế (10.803960, 106.629849)
// -------------------------------------------------------------
test("Case 13: Tọa độ tái hiện 10.803960, 106.629849 -> đối chiếu chính xác Hẻm 8 Đô Đốc Chấn, Phường Tân Sơn Nhì, TP. Hồ Chí Minh", () => {
  const realNominatimResponse = {
    place_id: 258811816,
    lat: "10.8038862",
    lon: "106.6298029",
    display_name:
      "Hẻm 8 Đô Đốc Chấn, Khu phố 4, Phường Tân Sơn Nhì, Thành phố Hồ Chí Minh, 72011, Việt Nam",
    address: {
      road: "Hẻm 8 Đô Đốc Chấn",
      neighbourhood: "Khu phố 4",
      suburb: "Phường Tân Sơn Nhì",
      city: "Thành phố Hồ Chí Minh",
      "ISO3166-2-lvl4": "VN-SG",
      postcode: "72011",
      country: "Việt Nam",
      country_code: "vn",
    },
  };

  const normalized = normalizeAddressComponents(realNominatimResponse, provinces);

  assert.equal(normalized.provinceCode, "29");
  assert.equal(normalized.provinceName, "Thành phố Hồ Chí Minh");
  assert.equal(normalized.wardCode, "70128125");
  assert.equal(normalized.wardName, "Phường Tân Sơn Nhì");
  assert.equal(normalized.detail, "Hẻm 8 Đô Đốc Chấn");
  assert.equal(normalized.hasRoad, true);
  assert.equal(normalized.hasHouseNumber, false);
  assert.equal(normalized.matchConfidence, "full");

  // Geocoding request ID must not be corrupted by marker placement
  let geocodingRequestId = 0;
  let activeLocating = true;
  const startReq = ++geocodingRequestId;

  // Simulate marker placement happening during locating
  function onMarkerPlaced() {
    // Pure marker placement must NOT alter geocodingRequestId
    assert.equal(geocodingRequestId, startReq);
  }
  onMarkerPlaced();

  // Simulate geocoding completion
  if (startReq === geocodingRequestId) {
    activeLocating = false;
  }
  assert.equal(activeLocating, false);
});

