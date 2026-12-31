"""Reviewed general guidance, independent of generative output or catalog data.

Source reviewed 2026-11-11. No product-specific shelf life is inferred.
"""
import re
import unicodedata

SOURCE = "https://www.fda.gov/consumers/consumer-updates/are-you-storing-food-safely"


def storage_answer(question: str) -> str | None:
    text = unicodedata.normalize("NFD", question.lower()).replace("đ", "d")
    text = "".join(char for char in text if unicodedata.category(char) != "Mn")
    if not re.search(r"\b(bao quan|tru dong|ra dong|ngan mat|ngan dong|food storage|refrigerat\w*)\b", text):
        return None
    return (
        "Với sản phẩm cụ thể, hãy làm theo điều kiện bảo quản và hướng dẫn sau khi mở bao bì trên nhãn của nhà sản xuất. "
        "Mình chưa có nhãn và lịch sử bảo quản của sản phẩm nên không xác nhận số ngày dùng sau mở nắp hoặc độ an toàn của món đó. "
        "Hướng dẫn chung của FDA: giữ tủ lạnh ở 4°C hoặc thấp hơn, ngăn đông ở −18°C hoặc thấp hơn; "
        "tách thực phẩm sống khỏi thực phẩm ăn ngay và đậy kín để tránh nhiễm chéo. "
        "Việc làm lạnh không phải căn cứ để tự gia hạn HSD ghi trên sản phẩm. "
        "Bạn có thể gửi nội dung nhãn hoặc hỏi người bán về điều kiện bảo quản cụ thể. "
        f"Nguồn: FDA — Are You Storing Food Safely? {SOURCE}"
    )
