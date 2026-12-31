import { useState } from "react";
import { Clock3 } from "lucide-react";
import { VnDateInput } from "./vn-date-input";

function normalizeTime(text: string): string {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  if (!match || Number(match[1]) > 23) return "";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

export function VnDateTimeInput({ value, onChange, error }: {
  value: string; onChange: (value: string) => void; error?: string;
}) {
  const [date, setDate] = useState(value.split("T")[0] || "");
  const [time, setTime] = useState(value.split("T")[1]?.slice(0, 5) || "");
  const [touched, setTouched] = useState(false);
  const timeError = touched && !!time && !normalizeTime(time);
  function update(nextDate: string, nextTime: string) {
    const normalized = nextTime.trim() ? normalizeTime(nextTime) : "23:59";
    onChange(nextDate && normalized ? `${nextDate}T${normalized}` : "");
  }
  return <div className="field">
    <label className="field-label-text" htmlFor="lot-expiry-date">Hạn sử dụng trên nhãn<span className="field-required-asterisk"> *</span></label>
    <div className="vn-expiry-controls">
      <VnDateInput id="lot-expiry-date" label="Ngày hết hạn" value={date}
        onChange={(next) => { setDate(next); update(next, time); }} />
      <label className="vn-expiry-time">
        <Clock3 size={18} aria-hidden="true" />
        <input type="text" inputMode="numeric" autoComplete="off"
          aria-label="Giờ hết hạn (HH:mm)" placeholder="23:59" maxLength={5}
          pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]"
          title="Nhập giờ từ 00:00 đến 23:59, ví dụ 14:30."
          aria-invalid={timeError || undefined} aria-describedby="lot-expiry-help"
          value={time}
          onChange={(event) => {
            const raw = event.target.value;
            if (!/^[0-9:]*$/.test(raw)) return;
            const next = /^\d{3,4}$/.test(raw) ? `${raw.slice(0, 2)}:${raw.slice(2)}` : raw;
            setTime(next); update(date, next);
          }}
          onBlur={() => {
            setTouched(true);
            const normalized = normalizeTime(time);
            if (normalized) { setTime(normalized); update(date, normalized); }
          }} />
        <span>24 giờ</span>
      </label>
    </div>
    <input type="hidden" name="hanSuDung" value={value} />
    <span className="field-helper-text" id="lot-expiry-help">Nhập giờ trên nhãn (giờ Việt Nam). Để trống giờ sẽ mặc định 23:59 của ngày đã chọn.</span>
    {timeError && <span className="field-error" role="alert">Giờ không hợp lệ. Nhập từ 00:00 đến 23:59.</span>}
    {error && <span className="field-error" role="alert">{error}</span>}
  </div>;
}
