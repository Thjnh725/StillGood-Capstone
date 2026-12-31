import { TextField } from '@/shared/ui/TextField';

type Props = {
  manufacture: string; onManufacture: (value: string) => void;
  expiry: string; onExpiry: (value: string) => void;
  code: string; onCode: (value: string) => void;
};

export function LotDateFields(p: Props) {
  return <>
    <TextField label="Mã lô" value={p.code} onChangeText={p.onCode} maxLength={100} />
    <TextField label="Ngày sản xuất (YYYY-MM-DD, nếu có)" placeholder="2026-11-10"
      value={p.manufacture} onChangeText={p.onManufacture} />
    <TextField label="Hạn dùng (YYYY-MM-DDTHH:mm, giờ Việt Nam)" placeholder="2026-11-20T23:59"
      value={p.expiry} onChangeText={p.onExpiry} />
  </>;
}
