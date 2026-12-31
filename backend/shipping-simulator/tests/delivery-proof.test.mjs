import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

class Element {
  constructor(tag, attrs = {}, children = []) { this.tag = tag; this.attrs = attrs; this.textContent = attrs.text ?? ''; this.children = children.flat().filter(Boolean); this.isConnected = true; }
  replaceChildren(...nodes) { this.children = nodes; }
  remove() { this.isConnected = false; }
  querySelectorAll(tag) { return this.children.flatMap(n => n instanceof Element ? [...(n.tag === tag ? [n] : []), ...n.querySelectorAll(tag)] : []); }
}
function screen(proofs = [], failCompletion = false, cod = 0) {
  const source = fs.readFileSync(new URL('../wwwroot/portal.js', import.meta.url), 'utf8');
  const code = source.slice(source.indexOf('function deliverSheet('), source.indexOf('// Phone photos'));
  let modal, blobId = 0, completions = 0;
  const calls = [], loads = [];
  const shipment = { proofs, attempts: [{ maLanGiao: 10 }], soTienCOD: cod };
  const context = vm.createContext({
    AbortController, encodeURIComponent, Set, Date,
    FormData: class { values = new Map(); append(k, v) { this.values.set(k, v); } },
    URL: { createObjectURL: () => `blob:${++blobId}`, revokeObjectURL() {} },
    h: (tag, attrs, ...children) => new Element(tag, attrs, children),
    sheet: (title, ...children) => { modal = new Element('modal', { text: title }, children); return modal; },
    downscale: async file => file, money: String, toast() {},
    detail: { code: 'parcel-1' }, apiBase: 'https://fixture', session: { token: 'shipper-token' },
    fetch: async (url, options) => { loads.push({ url, options }); return { ok: true, blob: async () => ({}) }; },
    api: async (url, options) => { calls.push({ url, options }); return options.method === 'POST' ? { maBangChung: 11, maLanGiao: 10 } : null; },
    act: async () => { if (++completions === 1 && failCompletion) throw new Error('Retry completion'); },
    openDetail: async () => {},
  });
  vm.runInContext(code, context);
  context.deliverSheet(shipment);
  return {
    calls, loads, shipment, modal,
    input: modal.querySelectorAll('input')[0],
    confirm: modal.querySelectorAll('button').find(b => b.textContent === 'Xác nhận giao thành công'),
    choose: async file => { const input = modal.querySelectorAll('input')[0]; input.files = [file]; await input.attrs.onchange(); },
  };
}

test('choosing and replacing a mistaken photo only uploads the final selection on confirmation', async () => {
  const h = screen();
  assert.equal(h.confirm.disabled, true);
  await h.choose({ name: 'wrong.jpg' });
  await h.choose({ name: 'right.jpg' });
  assert.equal(h.calls.length, 0);
  assert.equal(h.confirm.disabled, false);
  await h.confirm.onclick();
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].options.form.values.get('file').name, 'right.jpg');
  assert.equal(h.shipment.proofs.length, 1);
  h.modal.cleanup();
});

test('existing photos load with shipper authorization and can be removed before confirming', async () => {
  const h = screen([{ maBangChung: 4, maLanGiao: 10 }]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.loads[0].options.headers.Authorization, 'Bearer shipper-token');
  assert.match(h.loads[0].url, /shipping\/proofs\/4$/);
  const remove = h.modal.querySelectorAll('button').find(b => b.textContent === 'Xóa ảnh này');
  await remove.attrs.onclick();
  assert.equal(h.calls[0].options.method, 'DELETE');
  assert.equal(h.shipment.proofs.length, 0);
  assert.equal(h.confirm.disabled, true);
  h.modal.cleanup();
});

test('retrying completion after a successful upload does not upload the same photo again', async () => {
  const h = screen([], true);
  await h.choose({ name: 'delivery.jpg' });
  await h.confirm.onclick();
  assert.equal(h.confirm.disabled, false);
  await h.confirm.onclick();
  assert.equal(h.calls.filter(c => c.options.method === 'POST').length, 1);
  assert.equal(h.shipment.proofs.length, 1);
  h.modal.cleanup();
});

test('selecting a photo does not bypass the COD collection confirmation', async () => {
  const h = screen([], false, 44343);
  await h.choose({ name: 'delivery.jpg' });
  assert.equal(h.confirm.disabled, true);
  const checkbox = h.modal.querySelectorAll('input').find(n => n.attrs.type === 'checkbox');
  checkbox.checked = true; checkbox.attrs.onchange();
  assert.equal(h.confirm.disabled, false);
  h.modal.cleanup();
});
