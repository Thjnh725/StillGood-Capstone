"use client";

import { useState, type ReactNode } from "react";
import { Pagination } from "./pagination";
import { paginate } from "./pagination-state";

function itemIdentity(item: unknown): unknown {
  if (!item || typeof item !== "object") return item;
  const row = item as Record<string, unknown>;
  const ids = Object.entries(row).filter(
    ([key]) => key === "id" || /^ma[A-Z]/.test(key),
  );
  if (ids.length) return ids;
  if (row.shop) return itemIdentity(row.shop);
  if (row.w) return itemIdentity(row.w);
  return item;
}

/** Apply after filtering and sorting; totals and summaries stay with the caller. */
export function PaginatedList<T>({
  items,
  children,
  table = false,
  list = false,
  label = "danh sách",
  resetKey = "",
}: {
  items: readonly T[];
  children: (items: T[]) => ReactNode;
  table?: boolean;
  list?: boolean;
  label?: string;
  resetKey?: string;
}) {
  // Compare ordered identities: polling may update a row without changing the selected page.
  const signature = resetKey + JSON.stringify(items.map(itemIdentity));
  const [state, setState] = useState({ signature, page: 1, size: 10 });
  const paged = paginate(
    items,
    state.signature === signature ? state.page : 1,
    state.size,
  );
  const controls = (
    <Pagination
      currentPage={paged.page}
      totalItems={items.length}
      pageSize={state.size}
      pageSizeOptions={[10, 20, 50]}
      ariaLabel={`Phân trang ${label}`}
      onPageChange={(page) => setState({ signature, page, size: state.size })}
      onPageSizeChange={(size) => setState({ signature, page: 1, size })}
    />
  );
  return (
    <>
      {children(paged.items)}
      {items.length > 0 &&
        (table ? (
          <tr className="sg-pagination-row">
            <td colSpan={100}>{controls}</td>
          </tr>
        ) : list ? (
          <li style={{ listStyle: "none", gridColumn: "1 / -1" }}>
            {controls}
          </li>
        ) : (
          controls
        ))}
    </>
  );
}
