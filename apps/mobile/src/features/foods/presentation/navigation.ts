import { router } from 'expo-router';

export const openFood = (id: string) => router.push({ pathname: '/foods/[id]', params: { id } });
export const openFoodSearch = (params?: { cuisine: string }) => router.push(params ? { pathname: '/foods/search', params } : '/foods/search');
