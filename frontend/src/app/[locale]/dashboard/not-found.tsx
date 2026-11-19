import { NotFoundFallback } from '@/components/errors/NotFoundFallback';

export default function DashboardNotFound() {
  return (
    <NotFoundFallback
      title="Dashboard Not Found"
      description="The dashboard section you're looking for doesn't exist."
    />
  );
}
