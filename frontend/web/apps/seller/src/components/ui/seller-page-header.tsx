import type { ReactNode, Ref } from "react";

export function SellerPageHeader({ title, children, titleRef, leading }: {
  title: string;
  description: string;
  children?: ReactNode;
  titleRef?: Ref<HTMLHeadingElement>;
  leading?: ReactNode;
}) {
  return (
    <>
      <h1 className="sr-only" ref={titleRef} tabIndex={titleRef ? -1 : undefined}>{title}</h1>
      {(leading || children) && (
        <div className="seller-page-actions">
          {leading}
          {children && <div className="seller-page-actions-end">{children}</div>}
        </div>
      )}
    </>
  );
}
