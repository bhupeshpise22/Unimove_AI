import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App';
import { DataQualityBadge } from '../core/components/DataQualityBadge';
import { EmptyStateView } from '../core/components/StateViews';
import { AppStateProvider } from '../core/state/AppStateContext';
import { ThemeProvider } from '../core/theme/ThemeContext';

describe('UniMove AI Web Foundation & 4-Tab Commuter Shell', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        const okJson = (data: unknown) =>
          Promise.resolve({
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: () => Promise.resolve(data),
          } as Response);

        if (url.includes('/users/me')) {
          return okJson({
            mode: 'guest',
            user_id: null,
            display_name: 'Sachin',
            email: null,
            precise_location_history_retained: false,
          });
        }
        if (url.includes('/preferences')) {
          return okJson({
            priority: 'reliable',
            max_budget_inr: 120,
            max_walk_m: 1200,
            require_accessible: false,
            location_consent: false,
            notifications_enabled: true,
            personal_walk_speed_factor: 1.25,
            personal_interchange_extra_min: 2,
          });
        }
        if (url.includes('/journeys/leave-by')) {
          return okJson({
            required_arrival_time: '09:30',
            typical_journey_min: 48,
            reliability_buffer_min: 14,
            personal_walk_extra_min: 3,
            desired_probability_pct: 90,
            achieved_probability_pct: 92.4,
            recommended_departure_time: '08:28',
            expected_arrival_time: '09:19',
            trials: 1000,
            observed_sample_count: 2,
            data_quality: 'simulated',
            note: 'Simulated 1000-run buffer.',
          });
        }
        return okJson({ commutes: [], disruptions: [], stops: [] });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('renders 4 commuter tabs (Home, Plan Trip, My Commutes, Insights) and switches tabs', async () => {
    render(
      <ThemeProvider>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/home']}>
            <AppRoutes />
          </MemoryRouter>
        </AppStateProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByText(/Hello, Sachin/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Plan Trip' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'My Commutes' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Insights' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Plan Trip' }));
    expect(
      await screen.findByText('Plan Your Trip'),
    ).toBeInTheDocument();
  });

  it('toggles between dark and light theme modes', async () => {
    render(
      <ThemeProvider>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/home']}>
            <AppRoutes />
          </MemoryRouter>
        </AppStateProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByText(/Hello, Sachin/i),
    ).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('renders DataQualityBadge and EmptyStateView semantic indicators', () => {
    render(
      <div>
        <DataQualityBadge quality="scheduled" />
        <DataQualityBadge quality="unavailable" />
        <EmptyStateView
          title="No commutes yet"
          subtitle="Save a daily route for departure advice."
        />
      </div>,
    );

    expect(screen.getByText('Scheduled')).toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('No commutes yet')).toBeInTheDocument();
  });
});
