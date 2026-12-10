import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../App';
import { AppStateProvider } from '../core/state/AppStateContext';
import { ThemeProvider } from '../core/theme/ThemeContext';

const MOCK_JOURNEY = {
  journey_id: 'j-demo-1',
  city_code: 'pune',
  origin_label: 'Kothrud Depot',
  dest_label: 'COEP Technological University',
  rank_category: 'recommended',
  departure_time: '08:12',
  arrival_time: '09:00',
  total_duration_min: 48,
  total_walk_m: 420,
  estimated_fare_inr: 65,
  fare_data_quality: 'estimated',
  savings_vs_cab_inr: 175,
  monthly_savings_22_days_inr: 3850,
  transfer_count: 1,
  newcomer_difficulty_index: 2.4,
  difficulty_note: 'Visitor-friendly route.',
  reliability_note: 'Timetable buffer of 5 min applied.',
  monte_carlo_on_time_pct: null,
  simulated_on_time_pct: 94.0,
  probability_data_quality: 'simulated',
  crowding_level: 'Moderate',
  recommendation_reason: 'Best deadline reliability before 09:30.',
  data_quality: 'scheduled',
  backup_journey_id: null,
  legs: [
    {
      leg_index: 0,
      mode: 'bus',
      provider_code: 'pmpml',
      provider_name: 'PMPML Bus (108)',
      route_id: 'PMPML_108',
      trip_id: 'BUS108_0805',
      from_stop_id: 'KOTHR_B',
      to_stop_id: 'CIVIC',
      from_name: 'Kothrud Depot',
      to_name: 'Civil Court',
      departure_time: '08:12',
      arrival_time: '08:40',
      duration_min: 28,
      distance_m: 6200,
      fare_inr: 25,
      fare_is_estimated: true,
      data_quality: 'scheduled',
      coordinates: [
        [18.5074, 73.8077],
        [18.5293, 73.8565],
      ],
      instructions: 'Board 108 to Civil Court.',
    },
  ],
};

const MOCK_PLANS = [
  {
    plan_label: 'Plan A',
    title: 'Regular multimodal route',
    expected_arrival: '09:00',
    estimated_fare_inr: 65,
    condition: 'Normal service',
    journey_id: 'j-demo-1',
    data_quality: 'scheduled',
  },
  {
    plan_label: 'Plan B',
    title: 'Alternative transit backup',
    expected_arrival: '09:16',
    estimated_fare_inr: 50,
    condition: 'Missed connection',
    journey_id: 'j-demo-2',
    data_quality: 'scheduled',
  },
  {
    plan_label: 'Plan C',
    title: 'Direct Auto / Cab (Uber/Ola handoff)',
    expected_arrival: '08:52',
    estimated_fare_inr: 220,
    condition: 'Major disruption',
    journey_id: null,
    data_quality: 'estimated',
  },
];

describe('End-to-End Core Differentiator Flows', () => {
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
            desired_probability_pct: 95,
            achieved_probability_pct: 96.2,
            recommended_departure_time: '08:28',
            expected_arrival_time: '09:19',
            trials: 1000,
            observed_sample_count: 2,
            data_quality: 'simulated',
            note: 'Simulated 1000-run buffer.',
          });
        }
        if (url.includes('/journeys/plan')) {
          return okJson({
            request_id: 'req-1',
            city_code: 'pune',
            recommended_departure_time: '08:12',
            journeys: [MOCK_JOURNEY],
            precomputed_plans: MOCK_PLANS,
          });
        }
        if (url.includes('/journeys/j-demo-1')) {
          return okJson({
            journey: MOCK_JOURNEY,
            backup_journey: null,
            precomputed_plans: MOCK_PLANS,
          });
        }
        if (url.includes('/active-journeys') && !url.includes('recovery')) {
          return okJson({
            journey_id: 'j-demo-1',
            state: 'disrupted',
            current_leg_index: 0,
            simulated_delay_min: 15,
            expected_arrival_time: '09:15',
            transfer_at_risk: true,
            risk_reason: 'M = 08:45 - 08:42 - 6m = -3 min.',
            transfer_margin: {
              transfer_stop_name: 'Civil Court',
              interchange_arrival_time: '08:42',
              walk_time_min: 6,
              connecting_departure_time: '08:45',
              margin_min: -3,
              at_risk: true,
            },
            history: [],
            journey: MOCK_JOURNEY,
          });
        }
        if (url.includes('/recovery-options')) {
          return okJson({
            journey_id: 'j-demo-1',
            current_state: 'disrupted',
            transfer_at_risk: true,
            risk_reason: 'Connection likely to be missed (-3 min margin).',
            requires_user_confirmation: true,
            recovery_options: [
              {
                recovery_journey_id: 'j-rec-1',
                summary: 'Direct cab / auto: Auto',
                extra_fare_inr: 95,
                extra_duration_min: -5,
                expected_arrival: '08:55',
                total_fare_inr: 160,
                data_quality: 'estimated',
                journey: MOCK_JOURNEY,
              },
            ],
          });
        }
        if (url.includes('/insights/monthly')) {
          return okJson({
            month: '2026-12',
            total_journeys: 10,
            total_spend_inr: 650,
            total_duration_min: 516,
            total_hours: 8.6,
            avg_duration_min: 51.6,
            on_time_rate: 0.8,
            missed_connections: 2,
            estimated_savings_vs_cab_inr: 1750,
            estimated_co2_saved_kg: 14,
            mode_breakdown: { metro: 6, bus: 4 },
            weekday_averages: [
              { day: 'Mon', avg_duration_min: 49.5, trip_count: 2 },
              { day: 'Tue', avg_duration_min: 45.5, trip_count: 2 },
              { day: 'Wed', avg_duration_min: 53, trip_count: 2 },
              { day: 'Thu', avg_duration_min: 49, trip_count: 2 },
              { day: 'Fri', avg_duration_min: 63, trip_count: 2 },
            ],
            personalized_insight:
              'Your Fri commute takes ~18 minutes longer than Tue.',
            personal_learning_buffer_min: 3,
            personal_walk_comparison: {
              rows: [],
              generic_total_min: 15,
              personalized_total_min: 20,
            },
            data_quality: 'observed',
            note: 'Computed from logged trips.',
          });
        }
        if (url.includes('/providers/uber/handoff')) {
          return okJson({
            provider_code: 'uber',
            provider_name: 'Uber',
            handoff_type: 'deep_link',
            action_url: 'https://m.uber.com/ul/?action=setPickup',
            copyable_summary: 'Pickup: Kothrud -> Drop: COEP',
            instructions: 'Opens official Uber link.',
            data_quality: 'estimated',
            capabilities: {
              deep_link: true,
              schedule_support: false,
              live_status: false,
              fare_estimate: true,
              direct_booking_supported: false,
            },
          });
        }
        if (url.includes('/providers')) {
          return okJson({
            providers: [
              {
                code: 'uber',
                name: 'Uber',
                mode: 'cab_auto',
                is_enabled: true,
                capabilities: {
                  deep_link: true,
                  schedule_support: false,
                  live_status: false,
                  fare_estimate: true,
                  direct_booking_supported: false,
                },
              },
            ],
          });
        }
        return okJson({ commutes: [], disruptions: [], stops: [] });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('runs Smart Leave-By -> Route Comparison -> Plan A/B/C Details -> Transfer Margin -> Recovery', async () => {
    render(
      <ThemeProvider>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/preferences']}>
            <AppRoutes />
          </MemoryRouter>
        </AppStateProvider>
      </ThemeProvider>,
    );

    expect(await screen.findByText('08:28')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show Best Routes' }));
    expect(
      await screen.findByText('Choose How to Travel'),
    ).toBeInTheDocument();
    expect(screen.getByText('94% chance on time')).toBeInTheDocument();

    fireEvent.click(screen.getByText('48 min'));
    expect(await screen.findByText('Your Steps')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'If something changes (Backup Plans Ready)',
      }),
    );
    expect(
      screen.getByText(/Plan B: Alternative transit backup/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Start Trip' }));
    expect(
      await screen.findByText('You might miss your next connection'),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'See Backup Route (Plan B)' }),
    );
    expect(
      await screen.findByText('Choose a Backup Route'),
    ).toBeInTheDocument();
  });

  it('renders Mon-Fri Insights chart and personalized weekday insight', async () => {
    render(
      <ThemeProvider>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/insights']}>
            <AppRoutes />
          </MemoryRouter>
        </AppStateProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByText('Your Travel Summary'),
    ).toBeInTheDocument();
    expect(screen.getByText('₹650')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(
      screen.getByText('Your Fri commute takes ~18 minutes longer than Tue.'),
    ).toBeInTheDocument();
  });

  it('builds official Uber handoff on Booking Assistance', async () => {
    render(
      <ThemeProvider>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/booking']}>
            <AppRoutes />
          </MemoryRouter>
        </AppStateProvider>
      </ThemeProvider>,
    );

    fireEvent.click(await screen.findByText('Uber'));
    expect(await screen.findByText('Open Uber')).toHaveAttribute(
      'href',
      'https://m.uber.com/ul/?action=setPickup',
    );
  });

  it('opens Why UniMove AI vs. Standard Maps comparison from Home', async () => {
    render(
      <ThemeProvider>
        <AppStateProvider>
          <MemoryRouter initialEntries={['/home']}>
            <AppRoutes />
          </MemoryRouter>
        </AppStateProvider>
      </ThemeProvider>,
    );

    fireEvent.click(
      await screen.findByRole('button', {
        name: /How UniMove differs from standard maps/i,
      }),
    );
    expect(
      await screen.findByText('UniMove AI vs. Standard Maps'),
    ).toBeInTheDocument();
    expect(screen.getByText('When should I leave?')).toBeInTheDocument();
  });
});
