import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StatusBadge, labelize } from '@/components/admin/status-badge';
import { EmptyState, ErrorState } from '@/components/admin/page-states';

describe('StatusBadge', () => {
  it('labelizes enum values', () => {
    expect(labelize('IN_CONSULTATION')).toBe('In Consultation');
    render(<StatusBadge status="NO_SHOW" />);
    expect(screen.getByText('No Show')).toBeTruthy();
  });
  it('falls back to a neutral tone for unknown status', () => {
    render(<StatusBadge status="WHATEVER" />);
    expect(screen.getByText('Whatever').className).toContain('bg-muted');
  });
});

describe('page states', () => {
  it('EmptyState shows title and description', () => {
    render(<EmptyState title="No patients" description="Add one" />);
    expect(screen.getByText('No patients')).toBeTruthy();
    expect(screen.getByText('Add one')).toBeTruthy();
  });
  it('ErrorState shows the message and retries', () => {
    const retry = vi.fn();
    render(<ErrorState message="Boom" onRetry={retry} />);
    expect(screen.getByText('Boom')).toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
