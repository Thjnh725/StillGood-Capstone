"use client";
import { PaginatedList } from "../../packages/shared/paginated-list";
import { Pencil, Plus } from "lucide-react";
import { Status } from "../../components/ui/status";
import { useMarketplace } from "../shared/marketplace-provider";
export function SellerStoresPanel() {
  const {
    sellerStores: stores,
    setModal,
    setEditingStoreId,
  } = useMarketplace();
  return (
    <>
      <div className="toolbar">
        <button
          className="primary"
          onClick={() => {
            setEditingStoreId(0);
            setModal("store");
          }}
        >
          <Plus size={16} />
          Tạo cửa hàng
        </button>
      </div>
      <div className="store-grid">
        {(<PaginatedList items={stores}>{(pageItems) => pageItems.map((s) => (
          <article className="panel" key={s.id}>
            <h2>{s.name}</h2>
            <p>{s.address}</p>
            <p>{s.description}</p>
            <Status value={s.status || "PENDING"} />
            {(s.status === "REJECTED" || s.status === "REQUIRES_UPDATE") && (
              <>
                {s.rejectionReason && (
                  <p className="warning" role="alert">
                    Lý do: {s.rejectionReason}
                  </p>
                )}
                <button
                  className="secondary"
                  onClick={() => {
                    setEditingStoreId(s.id);
                    setModal("store");
                  }}
                >
                  <Pencil size={15} />
                  Sửa và gửi lại
                </button>
              </>
            )}
          </article>
        ))}</PaginatedList>)}
      </div>
    </>
  );
}
