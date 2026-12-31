import { addressPoint, unchangedAddressPoint, searchAddressLocations } from '../src/features/addresses/address-location';
import { addressFromApi } from '../src/features/addresses/mappers/addressMappers';
describe('Buyer-confirmed address location', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it('never replaces missing or invalid coordinates with a default', () => {
    for (const [lat, lng] of [[null,null],['',''],[91,100],[10,181],[NaN,100]]) expect(addressPoint(lat,lng)).toBeNull();
    expect(addressPoint(0,0)).toEqual({latitude:0,longitude:0});
  });
  it('drops old location when address text changes and preserves it for recipient-only edits', () => {
    const point={latitude:10.7,longitude:106.6};
    expect(unchangedAddressPoint('123 Road, City','456 Road, City',point)).toBeNull();
    expect(unchangedAddressPoint('123 Road, City',' 123 Road, City ',point)).toBe(point);
  });
  it('reads both PascalCase and camelCase coordinates consistently', () => {
    expect(addressFromApi({MaDiaChi:1,ViDo:10.7,KinhDo:106.6}).latitude).toBe(10.7);
    expect(addressFromApi({maDiaChi:1,viDo:10.7,kinhDo:106.6}).longitude).toBe(106.6);
    expect(addressFromApi({maDiaChi:1,viDo:999,kinhDo:106.6}).latitude).toBeNull();
  });
  it('returns selectable geocoding results without mutating address text or selecting a fallback', async () => {
    const query='123 Road, Ward, City';
    globalThis.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>[
      {display_name:'Candidate',lat:'10.7',lon:'106.6'}, {display_name:'Invalid',lat:'bad',lon:'106'}]});
    expect(await searchAddressLocations(query)).toEqual([{label:'Candidate',point:{latitude:10.7,longitude:106.6}}]);
    expect(query).toBe('123 Road, Ward, City');
  });
  it('distinguishes no matches from API failure without fabricating points', async () => {
    globalThis.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>[]});
    expect(await searchAddressLocations('123 Road, Ward, City')).toEqual([]);
    globalThis.fetch=jest.fn().mockResolvedValue({ok:false});
    await expect(searchAddressLocations('123 Road, Ward, City')).rejects.toThrow('Không tải được vị trí');
  });
});
