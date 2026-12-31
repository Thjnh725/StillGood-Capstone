"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Eye, Plus, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { resolveImageUrl } from "../../lib/api";

export type ImagePreviewFieldProps = {
  label: string;
  name: string;
  accept?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  initialUrl?: string | null;
  maxSizeMb?: number;
  variant?: "standard" | "card";
  onChangeFile?: (file: File | null) => void;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ImagePreviewField({
  label,
  name,
  accept = "image/jpeg,image/png,image/webp",
  required = false,
  hint,
  error,
  initialUrl = null,
  maxSizeMb = 10,
  variant = "standard",
  onChangeFile,
}: ImagePreviewFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(() =>
    initialUrl ? resolveImageUrl(initialUrl) : null,
  );
  const [fileName, setFileName] = useState<string>("");
  const [fileSize, setFileSize] = useState<string>("");
  const [isNewFile, setIsNewFile] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [internalError, setInternalError] = useState<string>("");

  const activeError = error || internalError;

  useEffect(() => {
    if (!isNewFile) {
      setPreviewUrl(initialUrl ? resolveImageUrl(initialUrl) : null);
    }
  }, [initialUrl, isNewFile]);

  // Cleanup object URLs to avoid memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setInternalError("");

    if (!file) {
      return;
    }

    if (maxSizeMb && file.size > maxSizeMb * 1024 * 1024) {
      setInternalError(`Ảnh vượt quá dung lượng tối đa ${maxSizeMb} MB.`);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }

    setFileName(file.name);
    setFileSize(formatFileSize(file.size));
    setIsNewFile(true);
    onChangeFile?.(file);

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result;
      if (typeof result === "string") {
        setPreviewUrl(result);
      }
    };
    reader.onerror = () => {
      try {
        const objectUrl = URL.createObjectURL(file);
        setPreviewUrl(objectUrl);
      } catch {
        setInternalError("Không thể hiển thị ảnh vừa chọn.");
      }
    };
    reader.readAsDataURL(file);
  }

  function handleRemove() {
    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setFileName("");
    setFileSize("");
    setIsNewFile(false);
    setInternalError("");
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    onChangeFile?.(null);
  }

  function handleChooseNew() {
    inputRef.current?.click();
  }

  if (variant === "card") {
    return (
      <div
        className={`identity-card-container ${activeError ? "has-error" : ""}`}
      >
        <span className="identity-card-label">
          {label}
          {required ? (
            <span className="field-required-asterisk" aria-hidden="true">
              {" "}
              *
            </span>
          ) : (
            <span className="field-optional-badge"> (Không bắt buộc)</span>
          )}
        </span>

        <input
          ref={inputRef}
          type="file"
          name={name}
          accept={accept}
          required={required && !previewUrl}
          onChange={handleFileChange}
          tabIndex={-1}
          style={{
            position: "absolute",
            width: "1px",
            height: "1px",
            opacity: 0,
          }}
        />

        {previewUrl ? (
          <div className="identity-preview-box">
            <img
              src={previewUrl}
              alt={label}
              className="identity-preview-img"
              onClick={() => setLightboxOpen(true)}
              title="Nhấn để xem phóng to ảnh"
              onError={(e) => {
                e.currentTarget.style.opacity = "0.7";
              }}
            />
            <div className="identity-preview-toolbar">
              <button
                type="button"
                className="identity-icon-btn"
                onClick={() => setLightboxOpen(true)}
                title="Xem toàn màn hình"
                aria-label="Xem ảnh lớn"
              >
                <Eye size={15} />
              </button>
              <button
                type="button"
                className="identity-icon-btn"
                onClick={handleChooseNew}
                title="Thay đổi ảnh khác"
                aria-label="Đổi ảnh"
              >
                <RefreshCw size={15} />
              </button>
              <button
                type="button"
                className="identity-icon-btn btn-danger"
                onClick={handleRemove}
                title="Xóa ảnh này"
                aria-label="Xóa ảnh"
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className="identity-preview-footer">
              <span className="identity-status-pill">
                Đã chọn ảnh {fileSize ? `(${fileSize})` : ""}
              </span>
            </div>
          </div>
        ) : (
          <div
            className="identity-upload-dropzone"
            onClick={handleChooseNew}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleChooseNew();
              }
            }}
            tabIndex={0}
            role="button"
            aria-label={`Chọn tải lên ${label}`}
          >
            <div className="identity-dropzone-content">
              <Upload size={28} className="identity-dropzone-icon" />
              <b className="identity-dropzone-title">Nhấn để tải ảnh lên</b>
              <span className="identity-dropzone-subtitle">
                JPEG, PNG hoặc WebP, tối đa 10 MB
              </span>
            </div>
          </div>
        )}

        {activeError ? (
          <span className="field-error" role="alert">
            {activeError}
          </span>
        ) : hint ? (
          <span className="field-helper-text text-muted">{hint}</span>
        ) : null}

        {lightboxOpen && previewUrl && (
          <div
            className="image-lightbox-backdrop"
            onClick={() => setLightboxOpen(false)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="image-lightbox-content"
              onClick={(e) => e.stopPropagation()}
            >
              <img src={previewUrl} alt={label} />
              <button
                type="button"
                className="image-lightbox-close"
                onClick={() => setLightboxOpen(false)}
                aria-label="Đóng"
              >
                <X size={20} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`field product-image-picker ${activeError ? "field-invalid" : ""}`}
    >
      <span className="field-label-text">
        {label}
        {required ? (
          <span className="field-required-asterisk" aria-hidden="true">
            {" "}
            *
          </span>
        ) : (
          <span className="field-optional-badge"> (Không bắt buộc)</span>
        )}
      </span>

      <input
        ref={inputRef}
        type="file"
        name={name}
        accept={accept}
        required={required && !previewUrl}
        onChange={handleFileChange}
        tabIndex={previewUrl ? -1 : 0}
        style={previewUrl ? { display: "none" } : undefined}
      />

      {previewUrl ? (
        <div className="image-preview-item">
          <div
            className="image-preview-thumb-wrapper"
            onClick={() => setLightboxOpen(true)}
            title="Nhấn để xem ảnh lớn"
          >
            <img
              src={previewUrl}
              alt={label}
              className="image-preview-thumb"
              onError={(e) => {
                e.currentTarget.style.opacity = "0.7";
              }}
            />
            <span className="image-preview-zoom-icon">
              <Eye size={16} />
            </span>
          </div>

          <div className="image-preview-meta">
            <span className="image-preview-filename" title={fileName || label}>
              {fileName || (isNewFile ? "Ảnh mới được chọn" : "Ảnh hiện tại")}
            </span>
            {fileSize && (
              <span className="image-preview-filesize">{fileSize}</span>
            )}
            <div className="image-preview-actions">
              <button
                type="button"
                className="image-preview-btn btn-change"
                onClick={handleChooseNew}
              >
                <RefreshCw size={13} />
                Đổi ảnh
              </button>
              <button
                type="button"
                className="image-preview-btn btn-remove"
                onClick={handleRemove}
              >
                <Trash2 size={13} />
                Xóa ảnh
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activeError ? (
        <span className="field-error" role="alert">
          {activeError}
        </span>
      ) : hint ? (
        <span className="field-helper-text">{hint}</span>
      ) : null}

      {lightboxOpen && previewUrl && (
        <div
          className="image-lightbox-backdrop"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="image-lightbox-content"
            onClick={(e) => e.stopPropagation()}
          >
            <img src={previewUrl} alt={label} />
            <button
              type="button"
              className="image-lightbox-close"
              onClick={() => setLightboxOpen(false)}
              aria-label="Đóng"
            >
              <X size={20} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
