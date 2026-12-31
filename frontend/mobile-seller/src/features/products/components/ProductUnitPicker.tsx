import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { http } from '@/core/api/httpClient';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { TextField } from '@/shared/ui/TextField';
import { Button } from '@/shared/ui/Button';

type Unit = { value: string; label: string };
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase().trim();

export function ProductUnitPicker({ value, onChange }: { value: string; onChange: (unit: string) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const units = useQuery({ queryKey: ['product-units'], queryFn: async () => {
    const response = await http.get<{ items: Unit[] }>('/api/products/units');
    return response.data.items;
  }, staleTime: 300000 });
  const filtered = (units.data ?? []).filter(unit => normalize(unit.label).includes(normalize(search)));
  return <View>
    <Text style={styles.label}>Đơn vị tính *</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Chọn đơn vị tính" accessibilityState={{ expanded: open }}
      style={styles.trigger} onPress={() => { setSearch(''); setOpen(true); }}>
      <Text style={[styles.text, !value && { color: colors.textLight }]}>{value || 'Chọn đơn vị tính'}</Text>
      <Text style={styles.text}>⌄</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={styles.backdrop}><View style={styles.panel}>
        <Text style={styles.heading}>Chọn đơn vị tính</Text>
        <TextField label="Tìm đơn vị tính" placeholder="Tìm kiếm nhanh…" value={search} onChangeText={setSearch} />
        {units.isPending ? <Text style={styles.text}>Đang tải đơn vị tính…</Text> : units.isError ? <View>
          <Text style={styles.text}>Không tải được danh sách đơn vị tính.</Text>
          <Button label="Thử lại" onPress={() => void units.refetch()} />
        </View> : <ScrollView keyboardShouldPersistTaps="handled">
          {!filtered.length && <Text style={styles.text}>Không tìm thấy đơn vị phù hợp.</Text>}
          {filtered.map(unit => <Pressable key={unit.value} accessibilityRole="button" style={styles.option}
            onPress={() => { onChange(unit.value); setOpen(false); }}>
            <Text style={[styles.text, value === unit.value && { color: colors.primary }]}>{unit.label}{value === unit.value ? ' ✓' : ''}</Text>
          </Pressable>)}
        </ScrollView>}
        <Button label="Đóng" onPress={() => setOpen(false)} />
      </View></View>
    </Modal>
  </View>;
}
const styles = StyleSheet.create({
  label: { fontFamily: fonts.medium, color: colors.text, fontSize: 14, marginBottom: 8 },
  text: { fontFamily: fonts.regular, color: colors.text, fontSize: 14 },
  heading: { fontFamily: fonts.bold, color: colors.text, fontSize: 18 },
  trigger: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.surface },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 24 },
  panel: { maxHeight: '80%', backgroundColor: colors.surface, borderRadius: radius.md, padding: 20, gap: 16 },
  option: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
});
