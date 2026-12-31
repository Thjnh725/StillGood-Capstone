import Link from "next/link";
import { Empty } from "../components/ui/empty";
export default function NotFound() {
  return (
    <Empty
      title="Không tìm thấy trang"
      detail="Quay lại để khám phá những ưu đãi hôm nay."
    >
      <Link href="/">Về trang chủ</Link>
    </Empty>
  );
}
