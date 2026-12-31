import { useUpdateAddress } from '../src/features/addresses/hooks/useAddresses';
import { CheckoutAddressCard } from '../src/features/checkout/components/CheckoutAddressCard';
import type { Address } from '../src/features/addresses/types/address';
const mockInvalidate=jest.fn();
let mockSuccess: (()=>void) | undefined;
jest.mock('@tanstack/react-query',()=>({
  useQueryClient:()=>({invalidateQueries:mockInvalidate}),
  useMutation:(options:any)=>{mockSuccess=options.onSuccess;return {};},
}));
jest.mock('../src/core/auth/sessionStore',()=>({useSessionStore:jest.fn()}));
jest.mock('../src/features/addresses/api/addressApi',()=>({updateAddress:jest.fn()}));
describe('checkout address recovery',()=>{
  it('refreshes server decisions, legacy quotes and voucher fees after editing the same address ID',()=>{
    useUpdateAddress(); mockSuccess!();
    for(const key of [['addresses'],['checkout','fulfillment'],['checkout','legacy-quotes'],['checkout','voucher-stack']])
      expect(mockInvalidate).toHaveBeenCalledWith({queryKey:key});
  });
  it('shows a recovery action for missing location, without changing address or fulfillment automatically',()=>{
    const address:Address={id:1,buyerId:1,address:'123 Road, Ward, City',recipientName:'Test Buyer',phone:'0900000000',isDefault:false,latitude:null,longitude:null};
    const repair=jest.fn(), change=jest.fn();
    const tree=CheckoutAddressCard({address,onPressChange:change,onPressRepair:repair,isDeliveryNeeded:true});
    const nodes:any[]=[];
    function walk(n:any){if(Array.isArray(n))n.forEach(walk);else if(n&&typeof n==='object'){nodes.push(n);walk(n.props?.children);}}
    walk(tree);
    expect(repair).not.toHaveBeenCalled(); expect(change).not.toHaveBeenCalled();
    const action=nodes.find(n=>typeof n.props?.onPress==='function'&&JSON.stringify(n.props.children).includes('Sửa địa chỉ'));
    expect(action).toBeDefined();action.props.onPress();expect(repair).toHaveBeenCalledTimes(1);
    expect(address.latitude).toBeNull();expect(address.address).toBe('123 Road, Ward, City');
  });
});
