"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState, type ChangeEvent, type FocusEvent, type Ref } from "react";

// A number input with step 1 (or no step) only takes whole numbers; any other step takes multiples of it.
function stepMessage(control: Pick<HTMLInputElement, "step">): string {
  const step = Number(control.step);
  return !step || step === 1
    ? "Vui lòng nhập số nguyên, không có phần thập phân."
    : `Giá trị phải là bội số của ${step}.`;
}

export function Field({
  label: caption,
  name,
  type = "text",
  required = true,
  value,
  defaultValue,
  minLength,
  maxLength,
  pattern,
  title,
  autoComplete,
  step,
  max,
  multiline = false,
  rows = 4,
  placeholder,
  helperText,
  hint,
  error,
  id,
  disabled = false,
  readOnly = false,
  onChange,
  onBlur,
  inputRef,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  value?: string;
  defaultValue?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  title?: string;
  autoComplete?: string;
  step?: number | string;
  max?: string | number;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  helperText?: string;
  hint?: string;
  error?: string;
  id?: string;
  disabled?: boolean;
  readOnly?: boolean;
  onChange?: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onBlur?: (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [nativeError, setNativeError] = useState("");
  const [clearedPropError, setClearedPropError] = useState(false);
  const [prevError, setPrevError] = useState(error);

  if (error !== prevError) {
    setPrevError(error);
    setClearedPropError(false);
  }

  const activePropError = clearedPropError ? "" : error;
  const shownError = activePropError || nativeError;
  const activeHelper = helperText || hint;

  function validationMessage(
    control: HTMLInputElement | HTMLTextAreaElement,
  ): string {
    const rawVal = control.value;
    const trimmed = rawVal.trim();
    if (required && trimmed.length === 0) {
      return `Vui lòng nhập ${caption.toLocaleLowerCase("vi-VN")}.`;
    }
    const validity = control.validity;
    if (validity.valueMissing)
      return `Vui lòng nhập ${caption.toLocaleLowerCase("vi-VN")}.`;
    if (validity.typeMismatch && type === "email")
      return "Email không hợp lệ. Ví dụ: ten@example.com.";
    if (minLength && trimmed.length > 0 && trimmed.length < minLength)
      return `Vui lòng nhập ít nhất ${minLength} ký tự.`;
    if (maxLength && rawVal.length > maxLength)
      return `Chỉ được nhập tối đa ${maxLength} ký tự.`;
    if (validity.rangeUnderflow) return "Giá trị không được nhỏ hơn 0.";
    if (validity.rangeOverflow) return `Giá trị không được vượt quá ${max}.`;
    if (validity.stepMismatch) return stepMessage(control as HTMLInputElement);
    return validity.valid
      ? ""
      : `${caption} chưa đúng định dạng. Vui lòng kiểm tra lại.`;
  }

  function handleChange(
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    const msg = validationMessage(event.currentTarget);
    if (error && !msg) {
      setClearedPropError(true);
    }
    if (nativeError) {
      setNativeError(msg);
    }
    onChange?.(event);
  }

  function handleBlur(
    event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    const msg = validationMessage(event.currentTarget);
    setNativeError(msg);
    onBlur?.(event);
  }

  const password = type === "password";
  const inputId = id || `field-${name}`;
  const errorId = shownError ? `${inputId}-error` : undefined;
  const helperId = activeHelper ? `${inputId}-helper` : undefined;

  const valueProps =
    value !== undefined && onChange
      ? { value }
      : (defaultValue ?? value) !== undefined
        ? { defaultValue: defaultValue ?? value }
        : {};

  return (
    <label
      className={shownError ? "field field-invalid" : "field"}
      htmlFor={inputId}
    >
      <span className="field-label-text">
        {caption}
        {required ? (
          <span className="field-required-asterisk" aria-hidden="true">
            {" "}
            *
          </span>
        ) : (
          <span className="field-optional-badge"> (Không bắt buộc)</span>
        )}
      </span>
      <span className={password ? "password-input" : undefined}>
        {multiline ? (
          <textarea
            id={inputId}
            name={name}
            required={required}
            aria-required={required ? "true" : undefined}
            minLength={minLength}
            maxLength={maxLength}
            title={title}
            placeholder={placeholder}
            rows={rows}
            disabled={disabled}
            readOnly={readOnly}
            aria-invalid={shownError ? "true" : undefined}
            aria-describedby={errorId || helperId}
            onChange={handleChange}
            onInvalid={(event) => {
              event.preventDefault();
              setNativeError(validationMessage(event.currentTarget));
            }}
            onBlur={handleBlur}
            {...valueProps}
          />
        ) : (
          <input
            id={inputId}
            ref={inputRef}
            name={name}
            type={password && passwordVisible ? "text" : type}
            required={required}
            aria-required={required ? "true" : undefined}
            min={type === "number" ? 0 : undefined}
            step={type === "number" ? step : undefined}
            max={
              type === "number" || type === "date" || type === "datetime-local"
                ? max
                : undefined
            }
            minLength={minLength}
            maxLength={maxLength}
            pattern={pattern}
            title={title}
            placeholder={placeholder}
            autoComplete={autoComplete}
            disabled={disabled}
            readOnly={readOnly}
            aria-invalid={shownError ? "true" : undefined}
            aria-describedby={errorId || helperId}
            onChange={handleChange}
            onInvalid={(event) => {
              event.preventDefault();
              setNativeError(validationMessage(event.currentTarget));
            }}
            onBlur={handleBlur}
            {...valueProps}
          />
        )}
        {password && (
          <button
            type="button"
            className="password-toggle"
            aria-label={passwordVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            aria-pressed={passwordVisible}
            disabled={disabled}
            onPointerDown={(event) => {
              // Keep input focus so blur validation cannot move the button mid-click.
              event.preventDefault();
            }}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            {passwordVisible ? <Eye size={19} /> : <EyeOff size={19} />}
          </button>
        )}
      </span>
      {shownError ? (
        <span id={errorId} className="field-error" role="alert">
          {shownError}
        </span>
      ) : activeHelper ? (
        <span id={helperId} className="field-helper-text">
          {activeHelper}
        </span>
      ) : null}
    </label>
  );
}
