"use client";
import { ShoppingBag } from "lucide-react";
import { type ReactNode } from "react";

export function Empty({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <ShoppingBag size={40} />
      <h2>{title}</h2>
      <p>{detail}</p>
      {children}
    </div>
  );
}
