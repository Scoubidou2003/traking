'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, FileQuestion, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

interface NotFoundFallbackProps {
  title?: string;
  description?: string;
  showBackButton?: boolean;
}

/** 404 inside the signed-in areas (no public header/footer there). */
export function NotFoundFallback({
  title,
  description,
  showBackButton = true,
}: NotFoundFallbackProps) {
  const router = useRouter();
  const t = useTranslations('app.notFound');

  return (
    <div className="flex min-h-100 items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4">
            <FileQuestion className="h-12 w-12 text-muted-foreground" />
          </div>
          <CardTitle className="text-2xl">{title ?? t('title')}</CardTitle>
          <CardDescription className="text-base">{description ?? t('body')}</CardDescription>
        </CardHeader>

        <CardContent>
          <div className="rounded-md bg-muted p-4 text-center">
            <p className="text-sm text-muted-foreground">{t('code')}</p>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col gap-2 sm:flex-row">
          {showBackButton && (
            <Button onClick={() => router.back()} variant="outline" className="w-full sm:w-auto">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t('back')}
            </Button>
          )}
          <Button onClick={() => router.push('/')} className="w-full sm:w-auto">
            <Home className="mr-2 h-4 w-4" />
            {t('home')}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
