import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { authService } from '@/services/auth/authService';
import { useAuthStore } from '@/stores/auth.store';
import { TokenManager } from '@/core/http/tokenManager';
import { clearCourierStorage } from '@/lib/courier/offlineQueue';

export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { logout: clearStore } = useAuthStore();

  return useMutation({
    mutationFn: () => authService.logout(),
    onSettled: () => {
      // Always clear state — even if the API call fails
      TokenManager.clearTokens();
      clearCourierStorage();
      clearStore();
      queryClient.clear();
      router.push('/login');
    },
  });
}
