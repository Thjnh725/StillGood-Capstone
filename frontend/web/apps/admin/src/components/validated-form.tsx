import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

// A number input with step 1 (or no step) only takes whole numbers; any other step takes multiples of it.
function stepMessage(control: Pick<HTMLInputElement, "step">): string {
  const step = Number(control.step);
  return !step || step === 1
    ? "Vui lòng nhập số nguyên, không có phần thập phân."
    : `Giá trị phải là bội số của ${step}.`;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
function message(control: Control): string {
  const validity = control.validity;
  if (validity.valueMissing)
    return control instanceof HTMLSelectElement
      ? "Vui lòng chọn một giá trị."
      : "Vui lòng nhập thông tin này.";
  if (validity.typeMismatch)
    return control instanceof HTMLInputElement && control.type === "email"
      ? "Email không hợp lệ. Ví dụ: ten@example.com."
      : "Vui lòng nhập đúng định dạng.";
  if (validity.tooShort)
    return `Vui lòng nhập ít nhất ${(control as HTMLInputElement).minLength} ký tự.`;
  if (validity.tooLong)
    return `Chỉ được nhập tối đa ${(control as HTMLInputElement).maxLength} ký tự.`;
  if (validity.rangeUnderflow)
    return `Giá trị phải từ ${(control as HTMLInputElement).min} trở lên.`;
  if (validity.rangeOverflow)
    return `Giá trị không được vượt quá ${(control as HTMLInputElement).max}.`;
  if (validity.stepMismatch) return stepMessage(control as HTMLInputElement);
  return validity.valid
    ? ""
    : "Thông tin chưa đúng định dạng. Vui lòng kiểm tra lại.";
}

export function ValidatedForm({
  children,
  onInvalidCapture,
  onInputCapture,
  ...props
}: ComponentProps<"form">) {
  const prefix = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});
  function render(nodes: ReactNode): ReactNode {
    return Children.map(nodes, (child) => {
      if (!isValidElement<Record<string, unknown>>(child)) return child;
      const name = String(child.props.name ?? child.props.id ?? "");
      if (
        ["input", "select", "textarea"].includes(String(child.type)) &&
        name &&
        errors[name]
      ) {
        const errorId = `${prefix}-${name}-error`;
        return (
          <Fragment>
            {cloneElement(child, {
              "aria-invalid": true,
              "aria-describedby": [child.props["aria-describedby"], errorId]
                .filter(Boolean)
                .join(" "),
            })}
            <span id={errorId} className="admin-field-error" role="alert">
              {errors[name]}
            </span>
          </Fragment>
        );
      }
      return child.props.children
        ? cloneElement(child, {
            children: render(child.props.children as ReactNode),
          })
        : child;
    });
  }
  return (
    <form
      {...props}
      onInvalidCapture={(event) => {
        event.preventDefault();
        const control = event.target as Control;
        const name = control.name || control.id;
        if (name) setErrors((old) => ({ ...old, [name]: message(control) }));
        onInvalidCapture?.(event);
      }}
      onInputCapture={(event) => {
        const control = event.target as Control;
        const name = control.name || control.id;
        if (errors[name])
          setErrors((old) => ({ ...old, [name]: message(control) }));
        onInputCapture?.(event);
      }}
    >
      {render(children)}
    </form>
  );
}
