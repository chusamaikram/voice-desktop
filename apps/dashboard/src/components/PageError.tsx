import { Button, Card, EmptyState } from './ui';
import { IconAlert, IconRefresh } from './ui/Icons';

/** Full-card error with a retry, for when a page's data fails to load. */
export function PageError({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <Card role="alert">
      <EmptyState
        icon={<IconAlert size={22} />}
        title="Couldn’t load this page"
        description={text}
        action={
          onRetry && (
            <Button icon={<IconRefresh size={16} />} onClick={onRetry}>
              Try again
            </Button>
          )
        }
      />
    </Card>
  );
}
