"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Check, ChevronDown, Package, Search, X } from "lucide-react";
import { apiBase, cdnBase, resolveImageUrl } from "../../lib/api";

export type SearchableOption = {
  value: string;
  label: string;
  subLabel?: string;
  image?: string;
};

export type SearchableSelectProps = {
  id?: string;
  name?: string;
  value: string;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  required?: boolean;
  hasError?: boolean;
  emptyText?: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  ariaRequired?: boolean;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
};

function normalizeVietnamese(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function OptionThumb({
  src,
  alt = "",
  className,
  size = 14,
}: {
  src?: string;
  alt?: string;
  className: string;
  size?: number;
}) {
  const [prevSrc, setPrevSrc] = useState(src);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const [fallbackSrc, setFallbackSrc] = useState<string | null>(null);

  if (prevSrc !== src) {
    setPrevSrc(src);
    setBrokenSrc(null);
    setFallbackSrc(null);
  }

  const resolved = fallbackSrc || (src ? resolveImageUrl(src) : "");
  const cdn = cdnBase();
  const base = apiBase();

  const handleError = () => {
    // Nếu ảnh tải từ CDN thất bại, tự động fallback về API proxy
    if (cdn && resolved.startsWith(cdn) && base) {
      const cleanKey = resolved.slice(cdn.length).replace(/^\/+/, "");
      const proxyUrl = `${base}/api/files/images/${cleanKey}`;
      if (proxyUrl !== resolved) {
        setFallbackSrc(proxyUrl);
        return;
      }
    }
    setBrokenSrc(resolved);
  };

  if (!resolved || brokenSrc === resolved) {
    return (
      <span className={`${className} is-fallback`} aria-hidden="true">
        <Package size={size} />
      </span>
    );
  }

  return (
    <img
      src={resolved}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={handleError}
    />
  );
}

export function SearchableSelect({
  id,
  name,
  value,
  options,
  placeholder = "Chọn…",
  searchPlaceholder = "Tìm kiếm…",
  disabled = false,
  required = false,
  hasError = false,
  emptyText = "Không tìm thấy kết quả phù hợp.",
  onChange,
  onBlur,
  ariaRequired,
  ariaInvalid,
  ariaDescribedBy,
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  // Filter options with Vietnamese diacritic-insensitive matching
  const filteredOptions = searchTerm.trim()
    ? options.filter((opt) => {
        const normSearch = normalizeVietnamese(searchTerm);
        const normLabel = normalizeVietnamese(opt.label);
        const normSub = opt.subLabel ? normalizeVietnamese(opt.subLabel) : "";
        return normLabel.includes(normSearch) || normSub.includes(normSearch);
      })
    : options;

  // Auto-focus search input when opening dropdown
  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  // Click outside listener to close dropdown
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event: globalThis.MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        onBlur?.();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onBlur]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (highlightedIndex >= 0 && listRef.current) {
      const activeEl = listRef.current.children[
        highlightedIndex
      ] as HTMLElement;
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [highlightedIndex]);

  function openDropdown() {
    setSearchTerm("");
    setHighlightedIndex(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    );
    setIsOpen(true);
  }

  function handleTriggerClick(e: MouseEvent) {
    e.preventDefault();
    if (disabled) return;
    if (isOpen) setIsOpen(false);
    else openDropdown();
  }

  function handleSelect(optionValue: string) {
    onChange(optionValue);
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function handleClear(e: MouseEvent) {
    e.stopPropagation();
    onChange("");
    setSearchTerm("");
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
        e.preventDefault();
        openDropdown();
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
      onBlur?.();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < filteredOptions.length - 1 ? prev + 1 : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : filteredOptions.length - 1,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        handleSelect(filteredOptions[highlightedIndex].value);
      }
    }
  }

  const dropdownId = id ? `${id}-listbox` : undefined;

  return (
    <div
      ref={containerRef}
      className={`searchable-select ${isOpen ? "is-open" : ""} ${
        disabled ? "is-disabled" : ""
      } ${hasError ? "has-error" : ""}`}
      onKeyDown={handleKeyDown}
    >
      <button
        ref={triggerRef}
        type="button"
        id={id}
        className="searchable-select-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={dropdownId}
        aria-required={ariaRequired || required ? "true" : undefined}
        aria-invalid={ariaInvalid || hasError ? "true" : undefined}
        aria-describedby={ariaDescribedBy}
        onClick={handleTriggerClick}
      >
        <span
          className={`searchable-select-label ${
            !selectedOption ? "is-placeholder" : ""
          }`}
        >
          {selectedOption ? (
            <span className="searchable-select-label-wrap">
              {selectedOption.image && (
                <OptionThumb
                  src={selectedOption.image}
                  className="searchable-select-thumb-tiny"
                  size={13}
                />
              )}
              <span className="searchable-select-label-text">
                {selectedOption.label}
              </span>
            </span>
          ) : (
            placeholder
          )}
        </span>
        <span className="searchable-select-icons">
          {selectedOption && selectedOption.value !== "0" && !disabled && (
            <span
              role="button"
              className="searchable-select-clear"
              title="Xóa lựa chọn"
              onClick={handleClear}
            >
              <X size={14} />
            </span>
          )}
          <ChevronDown size={16} className="searchable-select-chevron" />
        </span>
      </button>

      {/* Hidden input for native form serialization */}
      {name && <input type="hidden" name={name} value={value} />}

      {isOpen && !disabled && (
        <div
          className="searchable-select-dropdown"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="searchable-select-search-box">
            <Search size={15} className="searchable-select-search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              className="searchable-select-search-input"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setHighlightedIndex(0);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
            {searchTerm && (
              <button
                type="button"
                className="searchable-select-clear"
                onClick={() => {
                  setSearchTerm("");
                  searchInputRef.current?.focus();
                }}
                title="Xóa tìm kiếm"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <ul
            ref={listRef}
            id={dropdownId}
            role="listbox"
            className="searchable-select-options-list"
          >
            {filteredOptions.length === 0 ? (
              <li className="searchable-select-empty" role="status">
                {emptyText}
              </li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <li
                    key={opt.value}
                    role="option"
                    aria-selected={isSelected}
                    className={`searchable-select-option ${
                      isSelected ? "is-selected" : ""
                    } ${isHighlighted ? "is-highlighted" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelect(opt.value);
                    }}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                  >
                    <div className="searchable-select-option-content">
                      {opt.image && (
                        <OptionThumb
                          src={opt.image}
                          className="searchable-select-option-img"
                          size={18}
                        />
                      )}
                      <div className="searchable-select-option-text">
                        <span className="searchable-select-option-label">
                          {opt.label}
                        </span>
                        {opt.subLabel && (
                          <span className="searchable-select-option-sub">
                            {opt.subLabel}
                          </span>
                        )}
                      </div>
                    </div>
                    {isSelected && (
                      <Check
                        size={16}
                        className="searchable-select-option-check"
                      />
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
