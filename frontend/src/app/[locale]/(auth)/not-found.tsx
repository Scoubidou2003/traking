import { NotFoundFallback } from '@/components/errors/NotFoundFallback';

export default function AuthNotFound() {
  return (
    <NotFoundFallback
      title="Page Not Found"
      description="This authentication page doesn't exist."
      showBackButton={false}
    />
  );
}
