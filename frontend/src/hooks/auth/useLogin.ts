import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { authService, type LoginOutcome } from '@/services/auth/authService';
import { useAuthStore } from '@/stores/auth.store';
import { queryKeys } from '@/lib/queryKeys';
import { homePathFor } from '@/lib/logistics/access';
import type { LoginDto } from '@/services/auth/dtos/loginDto';
import type { AuthUser } from '@/types/auth/authUser';
import { safeNext } from '@/lib/auth/safeNext';

export function useLogin() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { setUser } = useAuthStore();

  const enter = (user: AuthUser) => {
    setUser(user);
    queryClient.invalidateQueries({ queryKey: queryKeys.auth.all });
    const home = homePathFor(user);
    const next = safeNext(searchParams.get('next'));
    router.replace(user.mustChangePassword || !next ? home : next);
  };

  const login = useMutation({
    mutationFn: (dto: LoginDto) => authService.login(dto),
    onSuccess: (outcome: LoginOutcome) => {
      if (outcome.kind === 'session') enter(outcome.user);
    },
  });

  const mfa = useMutation({
    mutationFn: ({ mfaToken, code }: { mfaToken: string; code: string }) =>
      authService.completeMfa(mfaToken, code),
    onSuccess: enter,
  });

  return { login, mfa };
}
