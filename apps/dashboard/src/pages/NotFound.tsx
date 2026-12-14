import { Link } from 'react-router';
import { Card, EmptyState } from '../components/ui';
import { IconCompass } from '../components/ui/Icons';

export function NotFound() {
  return (
    <Card>
      <EmptyState
        icon={<IconCompass size={22} />}
        title="Page not found"
        description="That page doesn’t exist or has moved."
        action={
          <Link
            to="/dashboard"
            className="inline-flex h-9 items-center rounded-lg bg-linear-to-r from-accent-from to-accent-to px-3.5 text-sm font-medium text-white hover:brightness-110"
          >
            Back to Overview
          </Link>
        }
      />
    </Card>
  );
}
