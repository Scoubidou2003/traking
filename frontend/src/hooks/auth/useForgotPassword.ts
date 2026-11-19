import { useMutation } from '@tanstack/react-query';
import { authService } from '@/services/auth/authService';
import { toastService } from '@/lib/toast/toastService';

export function useForgotPassword() {
  return useMutation({
    mutationFn: (email: string) => authService.forgotPassword(email),
    onSuccess: data => {
      toastService.success(data.message);
    },
  });
}
