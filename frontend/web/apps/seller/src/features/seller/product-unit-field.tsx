import { useEffect, useId, useRef, useState } from "react";
import { SearchableSelect, type SearchableOption } from "../../components/ui/searchable-select";
import { list, raw, request, str } from "../../lib/api";

export function ProductUnitField({ defaultValue = "" }: { defaultValue?: string }) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [options, setOptions] = useState<SearchableOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [touched, setTouched] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true); setLoadError("");
    request("/api/products/units").then(result => {
      if (alive) setOptions(list(raw(result).items).map(unit => ({ value: str(unit.value), label: str(unit.label) })));
    }).catch(error => { if (alive) setLoadError(error instanceof Error ? error.message : "Không tải được đơn vị tính."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [retry]);
  const legacy = !!defaultValue && !loading && !loadError && !options.some(option => option.value === defaultValue);
  const choices = legacy ? [{ value: defaultValue, label: defaultValue, subLabel: "Đơn vị cũ của sản phẩm này" }, ...options] : options;
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    const validate = (event: Event) => {
      if (!value || loading || loadError) {
        event.preventDefault(); event.stopImmediatePropagation(); setTouched(true);
        root.current?.querySelector<HTMLButtonElement>(".searchable-select-trigger")?.focus();
      }
    };
    form.addEventListener("submit", validate, true);
    return () => form.removeEventListener("submit", validate, true);
  }, [value, loading, loadError]);
  const error = touched && !value ? "Vui lòng chọn đơn vị tính." : "";
  return <div className="field product-unit-field" ref={root}>
    <label className="field-label-text" htmlFor={id}>Đơn vị tính <span className="field-required-asterisk" aria-hidden="true">*</span></label>
    <SearchableSelect id={id} name="donViTinh" value={value} options={choices}
      placeholder="Chọn đơn vị tính" searchPlaceholder="Tìm đơn vị tính…" emptyText="Không tìm thấy đơn vị phù hợp."
      disabled={loading || !!loadError} required hasError={!!error} ariaDescribedBy={`${id}-message`}
      onChange={next => { setValue(next); setTouched(true); }} onBlur={() => setTouched(true)} />
    <span id={`${id}-message`}>
      {loading && <small role="status">Đang tải đơn vị tính…</small>}
      {loadError && <span className="field-error" role="alert">{loadError} <button type="button" className="text-button" onClick={() => setRetry(v => v + 1)}>Thử lại</button></span>}
      {error && <span className="field-error" role="alert">{error}</span>}
      {legacy && <small>Đơn vị cũ “{defaultValue}” được giữ nguyên. Bạn có thể chọn đơn vị chuẩn trong danh sách.</small>}
    </span>
  </div>;
}
