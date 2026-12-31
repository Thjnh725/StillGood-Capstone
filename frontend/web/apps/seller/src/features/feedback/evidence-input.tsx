"use client";
export function EvidenceInput({ required = false }: { required?: boolean }) {
  return (
    <label className="field">
      Ảnh/video thực tế ({required ? "bắt buộc, ít nhất 1 tệp" : "không bắt buộc"})
      <input
        type="file"
        name="images"
        multiple
        required={required}
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
      />
      <span className="small">
        Tối đa 5 tệp/lần. Ảnh JPEG/PNG/WebP tối đa 10 MB, video MP4/WebM tối đa
        30 MB.
      </span>
    </label>
  );
}
