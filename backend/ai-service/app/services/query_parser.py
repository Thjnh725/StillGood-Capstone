"""Query parsing, intent classification, and constraint extraction for StillGood AI Assistant."""
import re
from typing import NamedTuple


class QueryConstraints(NamedTuple):
    max_price: float | None
    discounted_only: bool
    clean_search_text: str
    fallback_keywords: list[str]
    has_location: bool = False
    is_nearest: bool = False
    primary_keyword: str | None = None
    detected_keywords: list[str] = []


def remove_accents(s: str) -> str:
    """Normalize Vietnamese diacritics for insensitive matching."""
    if not s:
        return ""
    accents = {
        'a': '[àáạảãâầấậẩẫăằắặẳẵ]',
        'e': '[èéẹẻẽêềếệểễ]',
        'i': '[ìíịỉĩ]',
        'o': '[òóọỏõôồốộổỗơờớợởỡ]',
        'u': '[ùúụủũưừứựửữ]',
        'y': '[ỳýỵỷỹ]',
        'd': '[đ]',
    }
    res = s.lower()
    for k, v in accents.items():
        res = re.sub(v, k, res)
    return res


def is_product_relevant(name: str, content: str = "", keyword: str | None = None) -> bool:
    """
    Strict product relevance checking:
    Ensures that generic tokens like 'bánh' in 'bánh quy' or 'bánh AFC' do NOT match 'bánh mì'.
    """
    if not keyword or not keyword.strip():
        return True

    clean_kw = keyword.strip().lower()
    kw_norm = remove_accents(clean_kw)

    # Generic request check: If query contains only generic words, everything is relevant
    generic_words = {'mon', 'an', 'ngon', 'do', 'thuc', 'pham', 'san', 're', 'tot', 'uong', 'moi', 'ban', 'shop', 'cua', 'hang', 'deal', 'uu', 'dai', 'giam', 'gia'}
    tokens = [w for w in kw_norm.split() if w]
    if tokens and all(w in generic_words for w in tokens):
        return True

    name_norm = remove_accents(name)
    content_norm = remove_accents(content) if content else ""

    # Special guard for bánh mì vs non-bread bakery (bánh quy, bánh afc, bánh gạo, bánh tráng)
    if kw_norm in ("banh mi", "banh my"):
        pattern = r'\b(banh\s+mi|banh\s+my)\b'
        if re.search(pattern, name_norm):
            return True
        if content_norm and re.search(pattern, content_norm):
            return True
        return False

    # Standard phrase check with word boundaries
    kw_pattern = rf'\b{re.escape(kw_norm)}\b'
    if re.search(kw_pattern, name_norm):
        return True
    if content_norm and re.search(kw_pattern, content_norm):
        return True

    # Fallback check on raw accented text
    kw_orig_pattern = rf'\b{re.escape(clean_kw)}\b'
    if re.search(kw_orig_pattern, name.lower()):
        return True
    if content and re.search(kw_orig_pattern, content.lower()):
        return True

    return False


def parse_price_constraint(text: str) -> float | None:
    t = text.lower()
    # Pattern 1: dưới/tầm/< 30.000 [đồng|đ|vnd]
    m1 = re.search(r'(?:dưới|<|không quá|tối đa|tầm|khoảng|giá)\s*(\d{1,3}(?:\.\d{3})+)\s*(?:đ|vnd|đồng)?', t)
    if m1:
        try:
            return float(m1.group(1).replace('.', ''))
        except ValueError:
            pass

    # Pattern 2: dưới/tầm/< 30 (k|nghìn|ngàn)
    m2 = re.search(r'(?:dưới|<|không quá|tối đa|tầm|khoảng|giá)\s*(\d+(?:[.,]\d+)?)\s*(?:k|nghìn|ngàn)\b', t)
    if m2:
        try:
            val = float(m2.group(1).replace(',', '.'))
            return val * 1000
        except ValueError:
            pass

    # Pattern 3: Explicit < 30000 or <= 30000
    m3 = re.search(r'(?:<=?)\s*(\d+)', t)
    if m3:
        try:
            val = float(m3.group(1))
            return val if val >= 1000 else val * 1000
        except ValueError:
            pass

    # Pattern 4: standalone 30k with boundary and budget keywords
    if any(w in t for w in ['dưới', '<', 'tầm', 'khoảng', 'không quá', 'tối đa', 'rẻ hơn']):
        m4 = re.search(r'\b(\d+(?:[.,]\d+)?)\s*k\b', t)
        if m4:
            try:
                return float(m4.group(1).replace(',', '.')) * 1000
            except ValueError:
                pass
        m5 = re.search(r'\b(\d{1,3}(?:\.\d{3})+)\b', t)
        if m5:
            try:
                return float(m5.group(1).replace('.', ''))
            except ValueError:
                pass

    return None


def parse_discount_constraint(text: str) -> bool:
    t = text.lower()
    discount_keywords = [
        'giảm giá', 'sale', 'khuyến mãi', 'khuyến mại',
        'ưu đãi', 'deal', 'giải cứu', 'down giá', 'chiết khấu', 'giam gia'
    ]
    return any(k in t for k in discount_keywords)


def parse_location_intent(text: str) -> tuple[bool, bool]:
    """
    Returns (has_location_intent, is_nearest_requested).
    """
    t = text.lower()
    location_patterns = [
        r'\bbán gần tôi nhất\b', r'\bgần tôi nhất\b', r'\bgần nhất\b',
        r'\bgần tôi không ạ\b', r'\bgần tôi không\b', r'\bgần đây không\b',
        r'\bgần tôi\b', r'\bgần đây\b', r'\bxung quanh\b', r'\bbán kính\b',
        r'\bở gần\b', r'\bkhu vực gần\b', r'\bcửa hàng gần\b', r'\bshop gần\b',
        r'\bcửa hàng gần nhất\b', r'\bở đâu\b', r'\bđịa chỉ\b'
    ]
    has_location = any(re.search(p, t) for p in location_patterns)
    is_nearest = bool(re.search(r'\b(gần nhất|bán gần tôi nhất|cửa hàng gần nhất)\b', t))
    return (has_location, is_nearest)


def classify_intent(text: str) -> tuple[str, str | None]:
    """
    Returns (intent_type, subtype).
    intent_type can be:
      - 'GENERAL_CONVERSATION' (GREETING, PERSONA, CAPABILITIES, PLATFORM, THANKS, BYE)
      - 'PRODUCT_SEARCH'
    """
    t = text.lower().strip('!?. ')

    # Exact or near-exact conversation matches
    greetings = ['xin chào', 'chào bạn', 'chào bot', 'chào trợ lý', 'chào shop', 'hi', 'hello', 'alo', 'halo', 'hé lô']
    persona = ['bạn là ai', 'bạn tên gì', 'mày là ai', 'cậu là ai', 'ai đấy', 'giới thiệu bản thân']
    capabilities = ['bạn giúp được gì', 'bạn làm được gì', 'chức năng của bạn', 'hướng dẫn', 'hướng dẫn sử dụng', 'sử dụng như thế nào']
    platform = ['stillgood là gì', 'still good là gì', 'web này là gì', 'sàn này là gì', 'giới thiệu stillgood', 'về stillgood', 'nền tảng này là gì']
    thanks = ['cảm ơn', 'cảm ơn bạn', 'thank you', 'thanks', 'cám ơn', 'tks']
    bye = ['tạm biệt', 'bye', 'goodbye', 'bye bye', 'hẹn gặp lại']

    # Food search indicators that override greetings if present together
    product_keywords = [
        'sản phẩm', 'món', 'bánh', 'sữa', 'thịt', 'cá', 'rau', 'cơm', 'bún', 'phở',
        'trứng', 'nước', 'đồ ăn', 'thực phẩm', 'trái cây', 'giá', 'tìm', 'mua', 'bán',
        'cửa hàng', 'shop'
    ]
    has_product_search = any(re.search(rf'\b{re.escape(k)}\b', t) for k in product_keywords)

    if any(p in t for p in persona):
        return ('GENERAL_CONVERSATION', 'PERSONA')
    if any(c in t for c in capabilities):
        return ('GENERAL_CONVERSATION', 'CAPABILITIES')
    if any(pl in t for pl in platform):
        return ('GENERAL_CONVERSATION', 'PLATFORM')
    if any(th in t for th in thanks):
        return ('GENERAL_CONVERSATION', 'THANKS')
    if any(b in t for b in bye):
        return ('GENERAL_CONVERSATION', 'BYE')

    if (t in greetings or any(t.startswith(g) for g in greetings)) and not has_product_search:
        return ('GENERAL_CONVERSATION', 'GREETING')

    return ('PRODUCT_SEARCH', None)


def get_general_conversation_response(subtype: str | None) -> str:
    intro = (
        "Xin chào! Tôi là trợ lý AI của StillGood — sàn thương mại điện tử chuyên kết nối thực phẩm cận hạn và giải cứu ẩm thực an toàn, chất lượng với mức giá ưu đãi từ các cửa hàng uy tín.\n\n"
        "Tôi có thể hỗ trợ bạn:\n"
        "• Tìm kiếm thực phẩm theo nhu cầu (bữa sáng, đồ ăn vặt, đồ khô, sữa, món tráng miệng...)\n"
        "• Lọc món theo ngân sách (ví dụ: món dưới 30.000đ) hoặc sản phẩm đang có ưu đãi giảm giá tốt\n"
        "• Tìm cửa hàng và sản phẩm gần bạn nhất khi bạn chia sẻ vị trí.\n\n"
        "Bạn đang muốn tìm món ăn hay thực phẩm gì hôm nay?"
    )

    if subtype in ('GREETING', 'PERSONA', 'CAPABILITIES', 'PLATFORM'):
        return intro
    if subtype == 'THANKS':
        return "Rất vui được hỗ trợ bạn! Nếu cần tìm thêm món ăn hay thông tin gì về sản phẩm tại StillGood, bạn cứ nhắn mình nhé."
    if subtype == 'BYE':
        return "Tạm biệt bạn! Chúc bạn một ngày tốt lành và có những bữa ăn ngon miệng, tiết kiệm cùng StillGood!"
    return intro


def clean_query_and_extract_keywords(text: str) -> tuple[str, list[str], bool, bool, str | None, list[str]]:
    """
    Separates product keywords from location intent, cleans framing noise,
    and returns (clean_search_text, fallback_keywords, has_location, is_nearest, primary_keyword, detected_keywords).
    """
    t = text.lower()
    is_discount = parse_discount_constraint(text)
    has_location, is_nearest = parse_location_intent(text)

    # Remove price specifications from search query string to avoid BM25 noise
    t_clean = re.sub(r'(?:dưới|<|không quá|tối đa|tầm|khoảng|giá)\s*\d{1,3}(?:\.\d{3})+\s*(?:đ|vnd|đồng)?', ' ', t)
    t_clean = re.sub(r'(?:dưới|<|không quá|tối đa|tầm|khoảng|giá)\s*\d+(?:[.,]\d+)?\s*(?:k|nghìn|ngàn)\b', ' ', t_clean)
    t_clean = re.sub(r'\b\d+k\b', ' ', t_clean)

    # Remove conversational framing, status queries, classifiers, and location framing
    framing = [
        r'\bcó sản phẩm nào cho\b', r'\bcó sản phẩm nào\b', r'\bcó món nào\b',
        r'\bcó món gì\b', r'\bcó gì\b', r'\bcó\b', r'\btìm giúp\b', r'\btìm kiếm\b',
        r'\btìm\b', r'\bmua\b', r'\bbán gần tôi nhất\b', r'\bgần tôi nhất\b', r'\bgần nhất\b',
        r'\bgần tôi không ạ\b', r'\bgần tôi không\b', r'\bgần đây không\b',
        r'\bgần tôi\b', r'\bgần đây\b', r'\bxung quanh\b', r'\bbán kính\b',
        r'\bcửa hàng gần nhất\b', r'\bcửa hàng gần\b', r'\bcửa hàng\b', r'\bshop\b',
        r'\bbán\b', r'\bở đâu\b', r'\bđịa chỉ\b',
        r'\bcòn bao nhiêu\b', r'\bbao nhiêu\b', r'\bkhi nào\b', r'\bhết hạn chưa\b', r'\bhết hạn\b',
        r'\bhạn dùng\b', r'\bcòn hàng không\b', r'\bcòn hàng\b', r'\bcòn không\b',
        r'\bcòn\b', r'\bkhông ạ\b', r'\bkhông\b', r'\bko\b', r'\bạ\b', r'\bvới\b',
        r'\bcho tôi\b', r'\bcho mình\b', r'\bnào\b', r'\bgì\b',
        r'\bchai\b', r'\bhộp\b', r'\bgói\b', r'\bbịch\b', r'\bcái\b', r'\blon\b', r'\bly\b', r'\bổ\b',
        r'\bđang giảm giá\b', r'\bgiảm giá\b'
    ]
    for pattern in framing:
        t_clean = re.sub(pattern, ' ', t_clean)

    # Strip punctuation
    t_clean = re.sub(r'[?!.,;:~_]+', ' ', t_clean)
    cleaned = ' '.join(t_clean.split())

    # Detect known food/product entities
    known_products = [
        'nước khoáng', 'nước suối', 'nước ép', 'nước ngọt', 'nước',
        'sữa tươi', 'sữa chua', 'sữa',
        'bánh mì', 'bánh mỳ', 'bánh ngọt', 'bánh quy', 'bánh',
        'trứng gà', 'trứng vịt', 'trứng',
        'thịt heo', 'thịt bò', 'thịt gà', 'thịt', 'cá',
        'rau củ', 'rau', 'cơm', 'phở', 'bún', 'mì', 'ngũ cốc',
        'đồ đóng hộp', 'trái cây', 'hoa quả', 'snack'
    ]
    detected_keywords = []
    for kp in known_products:
        if re.search(rf'\b{re.escape(kp)}\b', t):
            detected_keywords.append(kp)

    # Determine primary keyword
    primary_kw: str | None = None
    if detected_keywords:
        # Longest match first (e.g. "nước khoáng" > "nước", "bánh mì" > "bánh", "sữa chua" > "sữa")
        detected_keywords.sort(key=len, reverse=True)
        primary_kw = detected_keywords[0]
    elif cleaned:
        # Check if cleaned is purely generic (e.g. "món ngon", "món ăn", "thực phẩm")
        kw_norm = remove_accents(cleaned)
        generic_words = {'mon', 'an', 'ngon', 'do', 'thuc', 'pham', 'san', 're', 'tot', 'uong', 'moi', 'ban', 'shop', 'cua', 'hang'}
        tokens = [w for w in kw_norm.split() if w]
        if not (tokens and all(w in generic_words for w in tokens)):
            primary_kw = cleaned

    # Build fallback keywords
    keywords = []
    if primary_kw:
        keywords.append(primary_kw)
    for dk in detected_keywords:
        if dk not in keywords:
            keywords.append(dk)
    if is_discount:
        keywords.extend(['giảm giá', 'sale', 'ưu đãi', 'giải cứu'])
    if 'bữa sáng' in t or 'ăn sáng' in t:
        keywords.extend(['bánh mì', 'sữa', 'trứng', 'ngũ cốc', 'bữa sáng'])
    if 'ăn vặt' in t:
        keywords.extend(['snack', 'bánh', 'mứt', 'đồ ăn vặt'])

    if cleaned and cleaned not in keywords:
        kw_norm = remove_accents(cleaned)
        generic_words = {'mon', 'an', 'ngon', 'do', 'thuc', 'pham', 'san'}
        tokens = [w for w in kw_norm.split() if w]
        if not (tokens and all(w in generic_words for w in tokens)):
            keywords.insert(0, cleaned)

    final_search = primary_kw or (cleaned if cleaned else ('giảm giá ưu đãi' if is_discount else 'thực phẩm'))
    return (final_search, keywords, has_location, is_nearest, primary_kw, detected_keywords)


def extract_constraints(question: str, req_max_price: float | None = None, req_discounted: bool = False) -> QueryConstraints:
    parsed_price = req_max_price if req_max_price is not None else parse_price_constraint(question)
    parsed_discount = req_discounted or parse_discount_constraint(question)
    cleaned_text, fallback_kws, has_loc, is_near, prim_kw, det_kws = clean_query_and_extract_keywords(question)

    return QueryConstraints(
        max_price=parsed_price,
        discounted_only=parsed_discount,
        clean_search_text=cleaned_text,
        fallback_keywords=fallback_kws,
        has_location=has_loc,
        is_nearest=is_near,
        primary_keyword=prim_kw,
        detected_keywords=det_kws
    )
