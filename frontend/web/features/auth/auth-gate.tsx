"use client";
import { ArrowRight } from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { useMarketplace } from "../shared/marketplace-provider";

export function AuthGate() {
  const { setAuth } = useMarketplace();
  return (
    <Empty
      title="Đăng nhập để tiếp tục"
      detail="Theo dõi đơn hàng và quản lý tài khoản StillGood của bạn."
    >
      <button className="primary" onClick={() => setAuth("login")}>
        Đăng nhập
      </button>
    </Empty>
  );
}
