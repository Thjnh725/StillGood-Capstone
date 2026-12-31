"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
  error: Error | null;
};

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error in Seller App:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          className="app-main-centered"
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "2rem",
          }}
        >
          <div
            className="onboarding-card"
            style={{
              maxWidth: 520,
              width: "100%",
              textAlign: "center",
              padding: "2.5rem 2rem",
              borderRadius: 16,
              boxShadow: "0 10px 25px rgba(0,0,0,0.08)",
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                background: "#fee2e2",
                color: "#dc2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 1.5rem",
              }}
            >
              <AlertTriangle size={32} />
            </div>
            <h2
              style={{
                fontSize: "1.25rem",
                fontWeight: 700,
                marginBottom: "0.5rem",
                color: "#111827",
              }}
            >
              Đã xảy ra sự cố hiển thị
            </h2>
            <p
              style={{
                color: "#6b7280",
                fontSize: "0.95rem",
                marginBottom: "1.5rem",
                lineHeight: 1.5,
              }}
            >
              Hệ thống ghi nhận sự cố khi tải giao diện Kênh người bán. Vui lòng
              tải lại trang hoặc thử lại sau.
            </p>
            {this.state.error?.message && (
              <pre
                style={{
                  textAlign: "left",
                  background: "#f3f4f6",
                  padding: "0.75rem 1rem",
                  borderRadius: 8,
                  fontSize: "0.8rem",
                  color: "#4b5563",
                  overflowX: "auto",
                  marginBottom: "1.5rem",
                }}
              >
                {this.state.error.message}
              </pre>
            )}
            <div
              style={{ display: "flex", gap: "1rem", justifyContent: "center" }}
            >
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  window.location.reload();
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <RefreshCw size={16} /> Tải lại trang
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
