"use client";
import { PaginatedList } from "../../packages/shared/paginated-list";
import { useState } from "react";
import {
  Check,
  UserRound,
  ShieldCheck,
  KeyRound,
  Headset,
  ChevronRight,
  LogOut,
  MapPin,
  Plus,
  Store as StoreIcon,
  WalletCards,
  X,
} from "lucide-react";
import Link from "next/link";
import { Field } from "../../components/ui/field";
import {
  FieldError,
  money,
  num,
  request,
  sellerUrl,
  send,
  setSession,
  str,
} from "../../lib/api";
import { data } from "../../lib/form-data";
import {
  validateEmail,
  validateFullName,
  validatePhoneNumber,
} from "../../lib/validation";
import "./account.css";
import { AuthGate } from "../auth/auth-gate";
import { useMarketplace } from "../shared/marketplace-provider";
import { useWalletBalance } from "../wallet/use-wallet-balance";

export function AccountPage() {
  const [profileErrors, setProfileErrors] = useState<{
    fullName?: string;
    email?: string;
    phoneNumber?: string;
  }>({});
  const {
    session,
    setModal,
    busy,
    perform,
    updateSession,
    setCartRows,
    setOrders,
    setAddresses,
    setProfile,
    router,
    profile,
    refreshPrivate,
    setNotice,
    addresses,
  } = useMarketplace();
  const { balance: walletBalance } = useWalletBalance(
    session?.role === "Buyer",
  );
  return (
    <>
      {session ? (
        <div className="account-page">
          <header className="account-page__heading">
            <div>
              <span className="eyebrow">KHÔNG GIAN CÁ NHÂN</span>
              <h1>Tài khoản của tôi</h1>
            </div>
            <span className="account-security">
              <ShieldCheck size={16} /> Bảo mật thông tin
            </span>
          </header>
          <div className="account-grid">
            <aside className="panel account-sidebar">
              <div className="profile-badge">
                {session.fullName.slice(0, 1)}
              </div>
              <h2>
                {str(profile.hoVaTen ?? profile.HoVaTen) || session.fullName}
              </h2>
              <p className="account-role">
                {{
                  Buyer: "Người mua",
                  Seller: "Người bán",
                  Staff: "Nhân viên",
                  Admin: "Quản trị viên",
                }[session.role] || session.role}
              </p>
              <nav className="account-nav" aria-label="Quản lý tài khoản">
                <a
                  href="#account-profile"
                  className="account-nav__item account-nav__item--active"
                >
                  <UserRound size={18} /> Thông tin cá nhân{" "}
                  <ChevronRight size={16} />
                </a>
                {session.role === "Buyer" && (
                  <>
                    <Link href="/vi-stillgood" className="account-nav__item">
                      <WalletCards size={18} /> Ví StillGood{" "}
                      <b>{walletBalance == null ? "" : money(walletBalance)}</b>
                    </Link>
                    <a href="#account-addresses" className="account-nav__item">
                      <MapPin size={18} /> Địa chỉ nhận hàng{" "}
                      <ChevronRight size={16} />
                    </a>
                  </>
                )}
              </nav>
              {session.role === "Buyer" && (
                <a href={sellerUrl()} className="account-nav__item">
                  <StoreIcon size={18} />
                  Quản lý cửa hàng
                </a>
              )}
              <div className="account-sidebar__divider" />
              <Link className="account-nav__item" href="/ho-tro">
                <Headset size={18} /> Khiếu nại và hỗ trợ{" "}
                <ChevronRight size={16} />
              </Link>
              <button
                className="account-nav__item"
                onClick={() => setModal("password")}
              >
                <KeyRound size={18} /> Đổi mật khẩu
              </button>
              <button
                className="account-nav__item account-logout"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await send("/api/auth/logout", "POST", {});
                    setSession(null);
                    updateSession(null);
                    setCartRows([]);
                    setOrders([]);
                    setAddresses([]);
                    setProfile({});
                    router.push("/");
                  })
                }
              >
                <LogOut size={16} />
                Đăng xuất
              </button>
            </aside>
            <div className="account-content">
              <form
                id="account-profile"
                className="panel account-profile"
                noValidate
                key={str(profile.id)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = data(e);
                  const fullNameErr = validateFullName(
                    String(f.fullName ?? ""),
                  );
                  const emailErr = validateEmail(String(f.email ?? ""), true);
                  const phoneErr = validatePhoneNumber(
                    String(f.phoneNumber ?? ""),
                    false,
                  );

                  if (fullNameErr || emailErr || phoneErr) {
                    setProfileErrors({
                      fullName: fullNameErr || undefined,
                      email: emailErr || undefined,
                      phoneNumber: phoneErr || undefined,
                    });
                    return;
                  }
                  setProfileErrors({});
                  perform(async () => {
                    try {
                      await send("/api/profile", "PUT", f);
                      await refreshPrivate();
                      setNotice("Đã cập nhật hồ sơ.");
                    } catch (err: unknown) {
                      if (err instanceof FieldError) {
                        setProfileErrors(err.fields);
                      } else if (
                        err &&
                        typeof err === "object" &&
                        "fieldErrors" in err
                      ) {
                        setProfileErrors(
                          err.fieldErrors as Record<string, string>,
                        );
                      } else {
                        throw err;
                      }
                    }
                  });
                }}
              >
                <h2>Thông tin cá nhân</h2>
                <Field
                  label="Họ và tên"
                  name="fullName"
                  required
                  defaultValue={str(profile.hoVaTen) || session.fullName}
                  error={profileErrors.fullName}
                  onChange={() => {
                    if (profileErrors.fullName) {
                      setProfileErrors((prev) => ({
                        ...prev,
                        fullName: undefined,
                      }));
                    }
                  }}
                />
                <div className="form-grid">
                  <Field
                    label="Email"
                    name="email"
                    type="email"
                    required
                    defaultValue={str(profile.email)}
                    error={profileErrors.email}
                    onChange={() => {
                      if (profileErrors.email) {
                        setProfileErrors((prev) => ({
                          ...prev,
                          email: undefined,
                        }));
                      }
                    }}
                  />
                  <Field
                    label="Số điện thoại"
                    name="phoneNumber"
                    type="tel"
                    defaultValue={str(profile.sdt)}
                    error={profileErrors.phoneNumber}
                    onChange={() => {
                      if (profileErrors.phoneNumber) {
                        setProfileErrors((prev) => ({
                          ...prev,
                          phoneNumber: undefined,
                        }));
                      }
                    }}
                  />
                </div>
                <button className="primary" disabled={busy}>
                  Lưu thay đổi <Check size={17} />
                </button>
              </form>
              {session.role === "Buyer" && (
                <section
                  className="panel account-addresses"
                  id="account-addresses"
                >
                  <div className="section-heading compact">
                    <h2>Địa chỉ nhận hàng</h2>
                    <button
                      className="text-button"
                      onClick={() => setModal("address")}
                    >
                      <Plus size={16} />
                      Thêm địa chỉ
                    </button>
                  </div>
                  {(<PaginatedList items={addresses}>{(pageItems) => pageItems.map((a) => (
                    <div className="address" key={num(a.maDiaChi)}>
                      <MapPin size={20} />
                      <div>
                        <b>
                          {str(a.tenNguoiNhan)} · {str(a.sdt)}
                          {a.macDinh === true && (
                            <span className="address-default-badge">
                              Mặc định
                            </span>
                          )}
                        </b>
                        <p>{str(a.diaChi)}</p>
                        {a.macDinh !== true && (
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() =>
                              perform(async () => {
                                await send(
                                  `/api/addresses/${num(a.maDiaChi)}`,
                                  "PUT",
                                  {
                                    diaChi: a.diaChi,
                                    tenNguoiNhan: a.tenNguoiNhan,
                                    sdt: a.sdt,
                                    macDinh: true,
                                    kinhDo: a.kinhDo,
                                    viDo: a.viDo,
                                  },
                                );
                                await refreshPrivate();
                              })
                            }
                          >
                            Đặt làm mặc định
                          </button>
                        )}
                      </div>
                      <button
                        className="icon-button"
                        aria-label="Xóa địa chỉ"
                        disabled={busy}
                        onClick={() =>
                          perform(async () => {
                            await request(`/api/addresses/${num(a.maDiaChi)}`, {
                              method: "DELETE",
                            });
                            await refreshPrivate();
                          })
                        }
                      >
                        <X size={17} />
                      </button>
                    </div>
                  ))}</PaginatedList>)}
                  {!addresses.length && <p>Chưa có địa chỉ được lưu.</p>}
                </section>
              )}
            </div>
          </div>
        </div>
      ) : (
        <AuthGate />
      )}
    </>
  );
}
