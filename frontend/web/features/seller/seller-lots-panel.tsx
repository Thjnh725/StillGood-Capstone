"use client";
import { PaginatedList } from "../../packages/shared/paginated-list";
import { useState } from "react";
import { LotPriceDialog } from "./lot-price-dialog";
import { Plus, RefreshCw } from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Status } from "../../components/ui/status";
import { money, num, raw, send, str, formatApiDateTime } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
export function SellerLotsPanel() {
  const {
    busy,
    perform,
    refreshPrivate,
    sellerStore,
    setModal,
    sellerProducts,
    setNewLotProductId,
    setNotice,
    lots,
  } = useMarketplace();
  const [editingLot, setEditingLot] = useState(0);
  const selected = lots.find(l => num(l.maLo) === editingLot);
  const selectedProduct = selected && sellerProducts.find(p => num(p.maSanPham) === num(selected.maSanPham) && num(p.maCuaHang) === sellerStore);
  return (
    <>
      {selected && selectedProduct && <LotPriceDialog key={editingLot} lot={selected} product={selectedProduct} onClose={() => setEditingLot(0)} />}
      <div className="toolbar">
        <button
          className="primary"
          onClick={() => {
            setNewLotProductId(0);
            setModal("lot");
          }}
        >
          <Plus size={16} />
          Nhập lô hàng
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            perform(async () => {
              await send("/api/inventory/scan", "POST", {});
              await refreshPrivate();
              setNotice("Đã cập nhật cảnh báo hạn dùng.");
            })
          }
        >
          <RefreshCw size={16} />
          Quét hạn dùng
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Lô hàng</th>
              <th>Sản phẩm</th>
              <th>Đơn vị tính</th>
              <th>Ngày sản xuất</th>
              <th>Hạn dùng</th>
              <th>Tồn kho</th>
              <th>Giá bán</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(<PaginatedList items={lots
              .filter((l) =>
                sellerProducts.some(
                  (p) =>
                    num(p.maSanPham) === num(l.maSanPham) &&
                    num(p.maCuaHang) === sellerStore,
                ),
              )} table>{(pageItems) => pageItems.map((l) => (
                <tr key={num(l.maLo)}>
                  <td>{str(l.maLoCuaNguoiBan)}</td>
                  <td>
                    {str(
                      sellerProducts.find(
                        (p) => num(p.maSanPham) === num(l.maSanPham),
                      )?.tenSanPham,
                    )}
                  </td>
                  <td>{str(l.donViTinh) || "—"}</td>
                  <td>
                    {l.ngaySanXuat
                      ? new Date(str(l.ngaySanXuat)).toLocaleDateString(
                          "vi-VN",
                        )
                      : "—"}
                  </td>
                  <td>{formatApiDateTime(l.hanSuDung)}</td>
                  <td>{str(l.soLuongTon)}</td>
                  <td>
                    <b>{money(num(raw(l.price).giaBan))}</b>
                    <small className="table-subtext">
                      Giảm {num(raw(l.price).phanTramGiam)}%
                    </small>
                    <small className="table-subtext">{l.tuDongDieuChinhGia ? "Giá tự động" : "Giá thủ công"}</small>
                  </td>
                  <td>
                    <Status value={str(l.trangThai)} />
                  </td>
                  <td>
                    <button
                      className="text-button"
                      disabled={busy || l.trangThai !== "ACTIVE"}
                      onClick={() => setEditingLot(num(l.maLo))}
                    >Chỉnh giá</button>
                    <button
                      className="text-button"
                      disabled={busy || l.trangThai !== "ACTIVE"}
                      onClick={() =>
                        perform(async () => {
                          await send(`/api/lots/${num(l.maLo)}/price`, "PUT", {
                            tuDong: true,
                            lyDo: "Bật tự động điều chỉnh giá từ web",
                          });
                          await refreshPrivate();
                          setNotice("Đã bật giá tự động cho lô hàng.");
                        })
                      }
                    >
                      Giá tự động
                    </button>
                  </td>
                </tr>
              ))}</PaginatedList>)}
          </tbody>
        </table>
        {!lots.length && (
          <Empty
            title="Chưa có lô hàng"
            detail="Nhập số lượng và hạn sử dụng cho sản phẩm của bạn."
          />
        )}
      </div>
    </>
  );
}
