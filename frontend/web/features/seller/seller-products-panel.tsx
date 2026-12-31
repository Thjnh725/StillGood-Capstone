"use client";
import { Pagination } from "../../packages/shared/pagination";
import { Plus } from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Status } from "../../components/ui/status";
import { money, num, send, str } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
export function SellerProductsPanel() {
  const {
    busy,
    perform,
    refreshPrivate,
    sellerStore,
    setModal,
    sellerProducts,
    sellerProductTotal,
    sellerProductPage,
    setSellerProductPage,
  } = useMarketplace();
  return (
    <>
      <div className="toolbar">
        <button className="primary" onClick={() => setModal("product")}>
          <Plus size={16} />
          Thêm sản phẩm
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sản phẩm</th>
              <th>Giá gốc</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {sellerProducts
              .filter((p) => num(p.maCuaHang) === sellerStore)
              .map((p) => (
                <tr key={num(p.maSanPham)}>
                  <td>
                    <b>{str(p.tenSanPham)}</b>
                  </td>
                  <td>{money(num(p.giaGoc))}</td>
                  <td>
                    <Status value={str(p.trangThai)} />
                  </td>
                  <td>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() =>
                        perform(async () => {
                          await send(
                            `/api/products/${num(p.maSanPham)}/status`,
                            "PATCH",
                            {
                              trangThai:
                                p.trangThai === "ACTIVE"
                                  ? "INACTIVE"
                                  : "ACTIVE",
                            },
                          );
                          await refreshPrivate();
                        })
                      }
                    >
                      {p.trangThai === "ACTIVE" ? "Tạm ngưng" : "Mở bán"}
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {!sellerProducts.length && (
          <Empty
            title="Chưa có sản phẩm"
            detail="Thêm sản phẩm, rồi nhập lô hàng để bắt đầu bán."
          />
        )}
      </div>
      {sellerProductTotal > 50 && (
        <Pagination currentPage={sellerProductPage} totalItems={sellerProductTotal} pageSize={50} disabled={busy} unit="sản phẩm" onPageChange={(next) => perform(async () => { setSellerProductPage(next); await refreshPrivate(next); })} />
      )}
    </>
  );
}
