import { apiRequest } from '@/core/api/httpClient';

import { addressFromApi, addressesFromApi } from '../mappers/addressMappers';
import type { Address, AddressApiDto, AddressInput } from '../types/address';

export async function listAddresses(signal?: AbortSignal): Promise<Address[]> {
  const data = await apiRequest<AddressApiDto[]>({
    url: '/api/addresses',
    signal,
  });
  return addressesFromApi(data);
}

export async function createAddress(data: AddressInput): Promise<Address> {
  const res = await apiRequest<AddressApiDto>({
    url: '/api/addresses',
    method: 'POST',
    data,
  });
  return addressFromApi(res);
}

export async function updateAddress(id: number, data: AddressInput): Promise<Address> {
  const res = await apiRequest<AddressApiDto>({
    url: `/api/addresses/${id}`,
    method: 'PUT',
    data,
  });
  return addressFromApi(res);
}

export async function deleteAddress(id: number): Promise<void> {
  await apiRequest<void>({
    url: `/api/addresses/${id}`,
    method: 'DELETE',
  });
}
