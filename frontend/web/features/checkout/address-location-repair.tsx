"use client";
import { useState } from 'react';
import { AddressMapPicker } from '../account/address-map-picker';
import { coordinates, type Coordinates } from '../stores/store-discovery';
import { num, send, str, type Raw } from '../../lib/api';

export function AddressLocationRepair({ address, onSaved }: { address: Raw; onSaved: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [point, setPoint] = useState<Coordinates | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (coordinates(address.viDo, address.kinhDo)) return null;
  async function save() {
    if (!point || busy) return;
    setBusy(true); setError('');
    try {
      await send(`/api/addresses/${num(address.maDiaChi)}`, 'PUT', {
        diaChi: str(address.diaChi), tenNguoiNhan: str(address.tenNguoiNhan), sdt: str(address.sdt),
        macDinh: address.macDinh === true, viDo: point.latitude, kinhDo: point.longitude,
      });
      await onSaved();
      window.dispatchEvent(new Event('stillgood:fulfillment-updated'));
      setEditing(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'Không lưu được vị trí. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  }
  return <div className="warning" role="status">
    <p>Địa chỉ này chưa có vị trí giao hàng. Chưa thể xác định thời gian giao để kiểm tra hạn sử dụng. Hãy xác nhận vị trí hoặc chọn nhận tại cửa hàng nếu có khung giờ phù hợp.</p>
    <button type="button" className="text-button" onClick={() => { setEditing(true); setPoint(null); }}>Xác nhận vị trí giao hàng</button>
    {editing && <div>
      <p>{str(address.diaChi)} — chọn đúng điểm giao trên bản đồ, rồi bấm lưu. Nội dung địa chỉ sẽ được giữ nguyên.</p>
      <AddressMapPicker point={point} onChange={setPoint} addressQuery={str(address.diaChi)} />
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={!point || busy} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu vị trí đã chọn'}</button>
      <button type="button" disabled={busy} onClick={() => setEditing(false)}>Đóng</button>
    </div>}
  </div>;
}
