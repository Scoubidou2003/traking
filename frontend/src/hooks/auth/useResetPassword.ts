import { useMutation } from '@tanstack/react-query';
import { authService } from '@/services/auth/authService';
import { toastService } from '@/lib/toast/toastService';

export function useResetPassword() {
  return useMutation({
    mutationFn: ({ token, password }: { token: string; password: string }) =>
      authService.resetPassword(token, password),
    onSuccess: data => {
      toastService.success(data.message);
    },
  });
}
